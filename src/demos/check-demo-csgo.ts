// Checks the CS:GO punch model against the aim punch recorded in CS:GO demos, frame by frame. See docs/demo-checks.md.
//
// Usage:
// node src/demos/check-demo-csgo.ts <frames.csv>... [--verbose] [--weapon name]

import { usesRecoilIndex, tableEntryIndex, TABLE_ENTRIES } from '../model/recoil-table.ts';
import type { TableEntry } from '../model/recoil-table.ts';
import { CsgoPunch } from '../model/punch-csgo.ts';
import type { Angles } from '../model/punch.ts';
import { GAMES } from '../model/games.ts';
import { weaponNameFromIndex } from '../game-data/weapons.ts';
import { parseCheckArgs, readCsv, getPlayerKey, groupBy, recoilTables, percent, median } from './shared.ts';
import type { CsvRow } from './shared.ts';

const { params } = GAMES.csgo;
const TOLERANCE = 2 / 32;
const MAX_GAP = 32; // in ticks, because a longer gap is a death, a disconnect or a hole in the demo
const MAX_SHOTS = 2; // shots per frame step worth searching, because more is never seen

const { files, verbose, only } = parseCheckArgs('src/demos/check-demo-csgo.ts', 'frames.csv');
const tableFor = recoilTables(params);

// One player's state in one demo frame.
interface Row {
  player: string; // demo/player
  tickrate: number;
  tickbase: number;
  weapon: string | null;
  recoilIndex: number;
  mode: number;
  fired: number; // shots since the previous frame
  hurt: boolean;
  onGround: boolean;
  punch: Angles;
  velocity: Angles;
}

// Mode 1 is the silencer on, burst fire, or scoped with a single zoom level.
function getWeaponFireMode(weapon: string | undefined, row: CsvRow): number {
  if (row.silencer === 'true' || row.burst === 'true') {
    return 1;
  }

  if (Number(row.zoom) > 0 && weapon && params[weapon]?.zoomLevels === 1) {
    return 1;
  }

  return 0;
}

function parseRow(row: CsvRow, demo: number): Row {
  const weapon = weaponNameFromIndex(row.item_def_index);
  return {
    player: getPlayerKey(demo, row.player),
    tickrate: Number(row.tickrate),
    tickbase: Number(row.tickbase),
    weapon: weapon && params[weapon]?.mag ? weapon : null, // null when it has no recoil, as with a knife or a grenade
    recoilIndex: Number(row.recoil_index),
    mode: getWeaponFireMode(weapon, row),
    fired: Number(row.fired),
    hurt: Number(row.hurt) > 0,
    onGround: row.on_ground === 'true',
    punch: [Number(row.punch_pitch), Number(row.punch_yaw)],
    velocity: [Number(row.vel_pitch), Number(row.vel_yaw)],
  };
}

// rows of each player, in frame order
const players = groupBy(
  files.flatMap((file, demo) => readCsv(file).map((row) => parseRow(row, demo))),
  (row) => row.player,
);

function stateError(state: { punch: Angles; velocity: Angles }, row: Row): number {
  return Math.max(
    Math.abs(state.punch[0] - row.punch[0]),
    Math.abs(state.punch[1] - row.punch[1]),
    Math.abs(state.velocity[0] - row.velocity[0]),
    Math.abs(state.velocity[1] - row.velocity[1]),
  );
}

// Replays one frame step, which is `ticks` steps from `from`, with shots at the given tick offsets (1..ticks) kicking
// with the given entries.
function replay(from: Row, ticks: number, shotTicks: number[], entries: TableEntry[]): CsgoPunch {
  const state = new CsgoPunch(from.tickrate);
  state.punch = from.punch;
  state.velocity = from.velocity;
  for (let tick = 1; tick <= ticks; tick++) {
    state.step();
    shotTicks.forEach((shotTick, j) => shotTick === tick && state.kickNow(entries[j]));
  }
  return state;
}

// Every tuple that takes one value from each list, in order.
function product(lists: number[][]): number[][] {
  return lists.reduce<number[][]>(
    (tuples, list) => tuples.flatMap((tuple) => list.map((value) => [...tuple, value])),
    [[]],
  );
}

// One frame step of one player, from the previous frame's state to this one.
interface Step {
  from: Row;
  to: Row;
  ticks: number;
  shots: number;
  weapon: string | null;
  mode: number;
  error: number;
  random?: boolean; // the shots kick with a random table entry
  shotTicks?: number[]; // the best fit's shot ticks and entries
  entryIndexes?: number[];
  exact?: boolean;
  external?: boolean;
}

const steps: Step[] = [];
for (const rows of players.values()) {
  // A shot event can arrive one frame before the player state that has its kick, so such shots are carried over to the
  // next frame step.
  let deferred = 0;
  for (let i = 1; i < rows.length; i++) {
    const from = rows[i - 1];
    const to = rows[i];
    const ticks = to.tickbase - from.tickbase;
    if (ticks <= 0 || ticks > MAX_GAP || to.tickrate !== from.tickrate) {
      deferred = 0;
      continue;
    }

    const shots = to.weapon ? to.fired + deferred : 0;
    deferred = 0;
    const step: Step = { from, to, ticks, shots, weapon: to.weapon, mode: to.mode, error: Infinity };
    if (shots === 0) {
      step.error = stateError(replay(from, ticks, [], []), to);
    } else if (shots > MAX_SHOTS) {
      continue;
    } else {
      const weapon = to.weapon!; // shots > 0 only with a weapon, above
      const table = tableFor(weapon, to.mode);
      step.random = !usesRecoilIndex(params[weapon], to.mode);
      // the recorded recoil index is after this frame's shots
      const candidates = Array.from({ length: shots }, (_, j) =>
        step.random
          ? Array.from({ length: TABLE_ENTRIES }, (__, k) => k)
          : [tableEntryIndex(Math.trunc(to.recoilIndex) - shots + j)],
      );
      const entryTuples = product(candidates);
      // a weapon fires at most once per tick, so the shots take increasing ticks out of 1..ticks
      const stepTicks = Array.from({ length: ticks }, (_, t) => t + 1);
      const tickTuples = product(Array.from({ length: shots }, () => stepTicks)).filter((tuple) =>
        tuple.every((t, j) => j === 0 || t > tuple[j - 1]),
      );
      for (const shotTicks of tickTuples) {
        for (const entryIndexes of entryTuples) {
          const error = stateError(
            replay(
              from,
              ticks,
              shotTicks,
              entryIndexes.map((k) => table[k]),
            ),
            to,
          );
          if (error < step.error) Object.assign(step, { error, shotTicks, entryIndexes });
        }
      }
      const withoutKick = stateError(replay(from, ticks, [], []), to);
      if (step.error > TOLERANCE && withoutKick <= TOLERANCE) {
        deferred = shots;
        Object.assign(step, { shots: 0, error: withoutKick });
      }
    }
    step.exact = step.error <= TOLERANCE;
    // Damage, jumping and landing kick from outside the recoil system.
    step.external = !step.exact && (to.hurt || from.onGround !== to.onGround);
    steps.push(step);
  }
}

const decay = steps.filter((s) => s.shots === 0);
const kicks = steps.filter((s) => s.shots > 0);

function summarize(label: string, rows: Step[]) {
  const exact = rows.filter((r) => r.exact).length;
  const external = rows.filter((r) => r.external).length;
  const unexplained = rows.length - exact - external;
  console.log(
    `${label.padEnd(24)} ${String(rows.length).padStart(6)}  exact ${String(exact).padStart(6)} (${percent(exact, rows.length)})` +
      `  damage/jump ${String(external).padStart(4)}  unexplained ${String(unexplained).padStart(4)} (${percent(unexplained, rows.length)})` +
      `  median err ${median(rows.map((r) => r.error)).toFixed(4)}`,
  );
}

const tickrates = [...new Set(steps.map((s) => s.from.tickrate))].join('/');
console.log(`${players.size} players in ${files.length} demo(s), ${tickrates} tick`);
console.log(`exact = punch and velocity within ${TOLERANCE} deg (the demo truncates both to 1/32)\n`);
summarize('frame steps, no shot', decay);
summarize('frame steps with shots', kicks);
summarize(
  '  full-auto (entry known)',
  kicks.filter((s) => !s.random),
);
summarize(
  '  random entry (fitted)',
  kicks.filter((s) => s.random),
);
console.log('');
const label = (s: Step) => `${s.weapon}${s.mode ? ' (mode 1)' : ''}`;
for (const name of [...new Set(kicks.map(label))].sort())
  summarize(
    name,
    kicks.filter((s) => label(s) === name),
  );

// --verbose / --weapon <name>: list the worst unexplained kicks
if (verbose) {
  const misses = kicks.filter((s) => !s.exact && !s.external && (!only || s.weapon === only));
  console.log(`\nunexplained kicks${only ? ` (${only})` : ''}: ${misses.length}`);
  for (const s of misses.sort((a, b) => b.error - a.error).slice(0, 25)) {
    console.log(
      `  ${label(s).padEnd(30)} tickbase ${s.to.tickbase} +${s.ticks} shots ${s.shots} index ${s.to.recoilIndex}` +
        ` entries ${s.entryIndexes?.join(',')} at ${s.shotTicks?.join(',')}  err ${s.error.toFixed(4)}` +
        `  from ${s.from.punch.join(',')},${s.from.velocity.join(',')}` +
        ` to ${s.to.punch.join(',')},${s.to.velocity.join(',')}`,
    );
  }
}
