// Checks the CS2 punch model against the aim punch recorded in CS2 demos, shot by shot. See docs/demo-checks.md.
//
// Usage:
// node src/demos/check-demo-cs2.ts <shots.csv>... [--verbose] [--weapon name]

import { usesRecoilIndex, tableEntryIndex } from '../model/recoil-table.ts';
import { Cs2Punch, TICK_INTERVAL } from '../model/punch-cs2.ts';
import { RECOIL_SCALE } from '../model/punch.ts';
import type { Angles } from '../model/punch.ts';
import { GAMES } from '../model/games.ts';
import { weaponNameFromIndex } from '../game-data/weapons.ts';
import { parseCheckArgs, readCsv, getPlayerKey, groupBy, recoilTables, percent, median } from './shared.ts';

const { params } = GAMES.cs2;
const { files, verbose, only } = parseCheckArgs('src/demos/check-demo-cs2.ts', 'shots.csv');

// Only Valve matchmaking servers fill in the `extra` block, while other demos, from third-party servers or GOTV at
// events, record shots without it.
const rows = files.flatMap((file, demo) => readCsv(file).map((row) => ({ row, demo })));

interface Shot {
  player: string; // demo/player
  weapon: string;
  mode: number;
  time: number; // seconds
  recoilIndex: number;
  measured: Angles; // the aim punch the demo recorded
}

const shots = rows
  .filter(({ row }) => row.has_extra === 'true')
  .map(({ row, demo }): Shot => ({
    player: getPlayerKey(demo, row.player),
    weapon: weaponNameFromIndex(row.item_def_index) ?? `item_${row.item_def_index}`,
    mode: Number(row.mode),
    time: (Number(row.attack_tick) + Number(row.attack_frac)) * TICK_INTERVAL,
    recoilIndex: Number(row.recoil_index),
    measured: [Number(row.punch_pitch), Number(row.punch_yaw)],
  }));

// The recorded fire mode picks the recoil values, where mode 1 is a silenced M4A1-S / USP-S or a burst Glock.
const tableFor = recoilTables(params);

// The check skips shots from a weapon missing from params-cs2.json or weapons.ts, such as a gun Valve added since their
// last update. The player's punch then lacks those kicks, so their next shots can come out unexplained.
const unknownShots = shots.filter((shot) => !params[shot.weapon]);

// The punch belongs to the player and carries across weapons, so each player gets one state for all their shots.
const byPlayer = groupBy(
  shots.filter((shot) => params[shot.weapon]),
  (shot) => shot.player,
);

// Semi-automatics and burst fire kick with a random table entry chosen by the command's prediction seed, which demos do
// not record. For those, try all 64 entries and keep the one the player's next recorded shot agrees with. That still
// tests the dynamics exactly, with only the entry left free.
const randomEntry = (shot: Shot) => !usesRecoilIndex(params[shot.weapon], shot.mode);

interface Result extends Shot {
  predicted: Angles;
  previous: Result | undefined; // the player's shot before this one
  entryIndex: number;
  random: boolean;
  // filled in once every shot is replayed, below
  error: number;
  exact: boolean;
  pitchOnly: boolean;
  trailing: boolean;
}

const results: Result[] = [];
for (const playerShots of byPlayer.values()) {
  playerShots.sort((a, b) => a.time - b.time);

  const state = new Cs2Punch();

  playerShots.forEach((shot, i) => {
    const predicted = state.bulletPunch(shot.time);
    const table = tableFor(shot.weapon, shot.mode);
    let entryIndex!: number;
    const next = playerShots[i + 1];

    if (!randomEntry(shot)) {
      entryIndex = tableEntryIndex(shot.recoilIndex);
    } else if (next) {
      let bestError = Infinity;
      for (let k = 0; k < table.length; k++) {
        const trial = state.clone();
        trial.kick(shot.time, table[k]);
        const p = trial.bulletPunch(next.time);
        const error = Math.hypot(next.measured[0] - RECOIL_SCALE * p[0], next.measured[1] - RECOIL_SCALE * p[1]);
        if (error < bestError) {
          [bestError, entryIndex] = [error, k];
        }
      }
    } else {
      entryIndex = 0; // the last shot's kick is never observed, so any entry does
    }

    state.kick(shot.time, table[entryIndex]);
    const previous = i > 0 ? results.at(-1) : undefined;
    results.push({
      ...shot,
      predicted,
      previous,
      entryIndex,
      random: randomEntry(shot),
      error: NaN,
      exact: false,
      pitchOnly: false,
      trailing: false,
    });
  });
}

// The demo records the punch the bullet uses, which is the model's punch doubled by weapon_recoil_scale. The
// least-squares ratio of measured to predicted confirms the factor. It comes out a little over 2, because kicks from
// outside the recoil system add to the measured punch only.
let dot = 0;
let norm = 0;
for (const r of results) {
  dot += r.predicted[0] * r.measured[0] + r.predicted[1] * r.measured[1];
  norm += r.predicted[0] ** 2 + r.predicted[1] ** 2;
}
console.log(
  `${results.length} shots from ${byPlayer.size} players in ${files.length} demo(s)` +
    ` (${rows.length - shots.length} shots without the extra block skipped)`,
);
if (unknownShots.length > 0) {
  const weapons = [...new Set(unknownShots.map((shot) => shot.weapon))].join(', ');
  console.log(
    `${unknownShots.length} shots from weapons without recoil values skipped: ${weapons} (to add a gun, see docs/game-updates.md#new-weapon-values)`,
  );
}
console.log(`least-squares measured/predicted ratio: ${(dot / norm).toFixed(5)} (expected ${RECOIL_SCALE})`);

for (const r of results) {
  r.error = Math.hypot(r.measured[0] - RECOIL_SCALE * r.predicted[0], r.measured[1] - RECOIL_SCALE * r.predicted[1]);
}

// Misses come from kicks outside the recoil system, and look one of two ways:
//  - a pitch-only miss is an extra kick, from the second punch channel the bullet's punch reader sums in on top of the
//    recoil punch, or the start of one that went into the main punch (the jump/landing kick)
//  - a trailing miss is the decaying tail of such a kick in the main punch, which the model's state does not have, so
//    it always follows another miss
// Any other miss is one the model cannot account for, and counts as unexplained.
for (const r of results) {
  r.exact = r.error < 1e-3;
  r.pitchOnly = !r.exact && Math.abs(r.measured[1] - RECOIL_SCALE * r.predicted[1]) < 1e-3;
}

for (const r of results) {
  r.trailing = !r.exact && !r.pitchOnly && !!r.previous && !r.previous.exact;
}

function summarize(label: string, rows: Result[]) {
  const count = (key: 'pitchOnly' | 'trailing') => String(rows.filter((r) => r[key]).length).padStart(4);
  const unexplained = rows.filter((r) => !r.exact && !r.pitchOnly && !r.trailing).length;
  const exact = rows.filter((r) => r.exact).length;
  console.log(
    `${label.padEnd(22)} ${String(rows.length).padStart(5)} shots  exact ${String(exact).padStart(5)}` +
      ` (${percent(exact, rows.length)})  pitch-only ${count('pitchOnly')}` +
      `  trailing ${count('trailing')}  unexplained ${String(unexplained).padStart(3)}` +
      `  median err ${median(rows.map((r) => r.error)).toExponential(1)}`,
  );
}

console.log(`comparing measured against ${RECOIL_SCALE} x predicted; exact = within 0.001 degrees\n`);
summarize('all', results);
const weapons = [...new Set(results.map((r) => r.weapon))].sort();
for (const weapon of weapons)
  summarize(
    weapon,
    results.filter((r) => r.weapon === weapon),
  );

// --verbose / --weapon <name>: list the unexplained misses
if (verbose) {
  const misses = results.filter((r) => !r.exact && !r.pitchOnly && !r.trailing && (!only || r.weapon === only));
  console.log(`\nunexplained misses${only ? ` (${only})` : ''}: ${misses.length}`);
  for (const r of misses.sort((a, b) => b.error - a.error).slice(0, 25)) {
    const gap = r.previous ? ((r.time - r.previous.time) / TICK_INTERVAL).toFixed(3) : '-';
    console.log(
      `  ${r.weapon.padEnd(22)} t ${(r.time / TICK_INTERVAL).toFixed(3).padStart(10)} gap ${gap.padStart(8)}` +
        ` idx ${r.recoilIndex.toFixed(3).padStart(7)} mode ${r.mode}` +
        `  measured ${r.measured.map((v) => v.toFixed(4)).join(',')}` +
        `  predicted ${r.predicted.map((v) => (RECOIL_SCALE * v).toFixed(4)).join(',')}  err ${r.error.toFixed(4)}` +
        `  prev ${r.previous ? `${r.previous.weapon} ${r.previous.exact ? 'exact' : 'MISS'}` : '-'}`,
    );
  }
}
