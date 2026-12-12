import { UniformRandomStream } from './rng.ts';
import { simulate, toPoint } from './punch.ts';
import type { Point, Shot } from './punch.ts';
import { generateRecoilTable, usesRecoilIndex, TABLE_ENTRIES } from './recoil-table.ts';
import type { RecoilTable } from './recoil-table.ts';
import type { WeaponParams } from '../game-data/params.ts';
import { GAMES } from './games.ts';
import type { Game, GameModel } from './games.ts';

function spray(shotCount: number, cycleTime: number, entryFor: (shot: number) => number): Shot[] {
  if (!(cycleTime > 0)) {
    throw new Error('a spray needs the weapon cycleTime');
  }

  return Array.from({ length: shotCount }, (_, shot) => {
    return {
      time: shot * cycleTime,
      entryIndex: entryFor(shot),
    };
  });
}

// Fires a full-auto spray, where shot n kicks with table entry n.
function tableToPattern(game: GameModel, table: RecoilTable, shotCount: number, cycleTime: number): Point[] {
  const shots = spray(shotCount, cycleTime, (shot) => shot % TABLE_ENTRIES);

  return simulate(game.newPunch(), table, shots).map(toPoint);
}

const SAMPLE_SPRAYS = 256;

// Fires sample sprays of a semi-automatic, each shot with an entry drawn uniformly from the table. The entries stand
// in for the game's per-command seeds, uniform over 64 in both games, and come from a fixed-seed stream so the output
// is reproducible.
function tableToSpread(game: GameModel, table: RecoilTable, shotCount: number, cycleTime: number): Point[][] {
  const random = new UniformRandomStream(1);

  return Array.from({ length: SAMPLE_SPRAYS }, () => {
    const entries = Array.from({ length: shotCount }, () => {
      return Math.min(table.length - 1, Math.floor(random.randomFloat(0, table.length)));
    });
    const shots = spray(shotCount, cycleTime, (shot) => entries[shot]);

    return simulate(game.newPunch(), table, shots).map(toPoint);
  });
}

// A weapon whose shots all land within this many degrees of the crosshair counts as recovered and gets no output (see
// docs/outputs.md). It sits above the ~0.14 deg that CS:GO's decay, which has no cutoff, leaves on the shotguns.
export const MIN_SPREAD = 0.25;

function isRecovered(points: Point[]) {
  return points.every((p) => Math.hypot(p.x, p.y) < MIN_SPREAD);
}

// When every entry kicks the same way, a semi-automatic's random pick changes nothing and it has one fixed pattern.
function isConstant(table: RecoilTable) {
  return table.every((entry) => entry.angle === table[0].angle && entry.magnitude === table[0].magnitude);
}

// True when every shot of a spray kicks with a known table entry, so the weapon has one fixed pattern.
export function hasFixedPattern(weapon: WeaponParams, mode: number, table: RecoilTable): boolean {
  return usesRecoilIndex(weapon, mode) || isConstant(table);
}

/** 1 is the silencer on, burst fire, or a scoped AUG or SG 553. */
export type FireMode = 0 | 1;

// The fire mode a weapon starts in. See docs/recoil-table.md#the-second-fire-mode.
export function defaultMode(weapon: WeaponParams): FireMode {
  return weapon.hasDetachableSilencer ? 1 : 0;
}

// What a weapon's full magazine looks like, fired as fast as it can in its default fire mode. It is one fixed
// `pattern`, sample sprays (`spread`), or nothing because the recoil is gone before the next shot (`recovered`).
// weaponPattern() returns undefined for weapons without recoil, such as knives and grenades.
export type WeaponPattern =
  | {
      kind: 'pattern';
      points: Point[];
    }
  | {
      kind: 'spread';
      sprays: Point[][];
    }
  | {
      kind: 'recovered';
    };

export function weaponPattern(gameName: Game, weapon: WeaponParams): WeaponPattern | undefined {
  if (!weapon.mag || !weapon.clipSize) {
    return undefined;
  }

  const game = GAMES[gameName];
  const mode = defaultMode(weapon);
  const table = generateRecoilTable(weapon, mode);
  if (hasFixedPattern(weapon, mode, table)) {
    const points = tableToPattern(game, table, weapon.clipSize, weapon.cycleTime);
    if (isRecovered(points)) {
      return {
        kind: 'recovered',
      };
    }

    return {
      kind: 'pattern',
      points,
    };
  }

  const sprays = tableToSpread(game, table, weapon.clipSize, weapon.cycleTime);
  if (isRecovered(sprays.flat())) {
    return {
      kind: 'recovered',
    };
  }

  return {
    kind: 'spread',
    sprays,
  };
}
