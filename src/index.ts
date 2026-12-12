import { displayName, weaponIndexFromName } from './game-data/weapons.ts';
import { GAMES } from './model/games.ts';
import type { Game } from './model/games.ts';
import { defaultMode, hasFixedPattern, weaponPattern } from './model/patterns.ts';
import type { FireMode } from './model/patterns.ts';
import { toPoint } from './model/punch.ts';
import type { Point } from './model/punch.ts';
import { Cs2Punch } from './model/punch-cs2.ts';
import { CsgoPunch } from './model/punch-csgo.ts';
import { generateRecoilTable, tableEntryIndex } from './model/recoil-table.ts';

export type { FireMode, Game, Point };

export interface Weapon {
  /** Unique item definition index. */
  index: number;
  /** Name in the game files, such as weapon_ak47. */
  name: string;
  /** AK-47, Desert Eagle, etc. */
  displayName: string;
  /** Seconds between two shots. */
  cycleTime: number;
  /** Bullets in a magazine. */
  clipSize: number;
}

export function getWeapons(game: Game): Weapon[] {
  const weapons: Weapon[] = [];
  for (const [name, params] of Object.entries(GAMES[game].params)) {
    const index = weaponIndexFromName(name);
    if (index === undefined || !params.mag || !params.clipSize) {
      continue;
    }

    weapons.push({
      index,
      name,
      displayName: displayName(name),
      cycleTime: params.cycleTime,
      clipSize: params.clipSize,
    });
  }

  return weapons;
}

/**
 * Where each bullet of a full magazine lands when the weapon fires as fast as it can without moving the mouse, in
 * degrees from the crosshair. x is yaw (positive = left), y is pitch (positive = up). The mouse movement that cancels
 * the pattern is the opposite of each point.
 * Returns undefined for a weapon that has no fixed pattern, because its shots kick at random table entries or its
 * recoil is gone before the next shot.
 */
export function getSprayPattern(game: Game, weaponName: string): Point[] | undefined {
  const params = GAMES[game].params[weaponName];
  if (params === undefined) {
    return undefined;
  }

  const result = weaponPattern(game, params);

  return result?.kind === 'pattern' ? result.points : undefined;
}

export interface Shot {
  /** When the shot was fired, in seconds. */
  time: number;
  /** The weapon's recoil index before the shot. */
  recoilIndex: number;
  /** Defaults to the weapon's starting mode. */
  mode?: FireMode;
}

export interface RecoilTracker {
  /**
   * Fires a shot and returns where its bullet goes from where the player aims, in degrees. Shots must come in time
   * order.
   * Returns undefined for a shot that kicks with a random table entry, as semi-automatics and burst fire do.
   */
  fire(shot: Shot): Point | undefined;
}

export interface RecoilTrackerOptions {
  /** Used for CS:GO only, because its recoil depends on the server's tickrate. Defaults to 64. */
  tickrate?: number;
}

/**
 * Follows the recoil of one player's weapon through the shots they fired, from a demo for example. It starts at rest
 * and keeps the recoil left by the earlier shots, so use one tracker for all the shots of a player with a weapon.
 */
export function createRecoilTracker(game: Game, weaponName: string, options: RecoilTrackerOptions = {}): RecoilTracker {
  const params = GAMES[game].params[weaponName];
  if (params === undefined) {
    throw new Error(`unknown ${game} weapon "${weaponName}"`);
  }

  const hasRecoil = Boolean(params.mag);
  const modes = ([0, 1] as const).map((mode) => {
    const table = generateRecoilTable(params, mode);

    return {
      table,
      // Whether the tracker can compute the kick of a shot in this mode. It cannot when the weapon has no recoil, or
      // when the shot kicks with a random table entry, as semi-automatics and burst fire do.
      tracked: hasRecoil && hasFixedPattern(params, mode, table),
    };
  });

  const { tickrate = 64 } = options;
  if (game === 'csgo' && (!Number.isFinite(tickrate) || tickrate <= 0)) {
    throw new Error(`invalid tickrate ${tickrate}, expected a positive number`);
  }

  const punch = game === 'cs2' ? new Cs2Punch() : new CsgoPunch(tickrate);

  return {
    fire({ time, recoilIndex, mode = defaultMode(params) }) {
      const { table, tracked } = modes[mode];
      if (!tracked) {
        return undefined;
      }

      const point = toPoint(punch.bulletPunch(time));
      punch.kick(time, table[tableEntryIndex(recoilIndex)]);

      return point;
    },
  };
}
