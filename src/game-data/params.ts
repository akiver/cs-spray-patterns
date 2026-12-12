import cs2 from './params-cs2.json' with { type: 'json' };
import csgo from './params-csgo.json' with { type: 'json' };

// A recoil value is a scalar, or [mode 0, mode 1] when the weapon's two fire modes differ.
// See docs/recoil-table.md#the-second-fire-mode.
export type PerMode = number | number[];

export interface WeaponParams {
  seed: number;
  angle: PerMode;
  angleVar: PerMode;
  mag: PerMode;
  magVar: PerMode;
  cycleTime: number;
  clipSize: number;
  isFullAuto: boolean;
  hasBurstMode: boolean;
  // Whether the gun has a silencer mode that changes its recoil. The MP5-SD is the only gun whose silencer cannot come
  // off, so it has none.
  hasDetachableSilencer: boolean;
  zoomLevels: number;
}

// Keyed by weapon name, such as weapon_ak47.
export type Params = Record<string, WeaponParams>;

export const paramsCs2: Params = cs2;
export const paramsCsgo: Params = csgo;
