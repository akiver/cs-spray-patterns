// Generates a weapon's recoil table and picks the entry each shot kicks with, the same in CS2 and CS:GO. See
// docs/recoil-table.md.

import { UniformRandomStream } from './rng.ts';
import type { PerMode, WeaponParams } from '../game-data/params.ts';

export interface TableEntry {
  angle: number;
  magnitude: number;
}
export type RecoilTable = TableEntry[];

export const TABLE_ENTRIES = 64;

const SMOOTHING = 0.55;
const RAMP_STEP = 0.25;
const RAMP_BASE = 0.75;
const RAMP_ENTRIES = 4;

// The game does this arithmetic in 32-bit floats.
const f32 = Math.fround;

// A params value is a scalar, or [mode 0, mode 1] when the fire modes differ. The game stores it as a float.
function valueForMode(value: PerMode, mode: number): number {
  return f32(Array.isArray(value) ? value[Math.min(mode, value.length - 1)] : value);
}

// A port of the game's generator, which it has to match draw for draw (see docs/recoil-table.md).
export function generateRecoilTable(weapon: WeaponParams, mode = 0): RecoilTable {
  const random = new UniformRandomStream(weapon.seed);
  const angleBase = valueForMode(weapon.angle, mode);
  const angleVariance = valueForMode(weapon.angleVar, mode);
  const magnitudeBase = valueForMode(weapon.mag, mode);
  const magnitudeVariance = valueForMode(weapon.magVar, mode);
  const smooth = weapon.isFullAuto;

  const table: RecoilTable = [];
  let angleAccumulator = 0;
  let magnitudeAccumulator = 0;

  for (let i = 0; i < TABLE_ENTRIES; i++) {
    const angle = f32(angleBase + random.randomFloat(-angleVariance, angleVariance));
    const magnitude = f32(magnitudeBase + random.randomFloat(-magnitudeVariance, magnitudeVariance));

    if (smooth && i > 0) {
      angleAccumulator = f32(angleAccumulator + f32(f32(angle - angleAccumulator) * SMOOTHING));
      magnitudeAccumulator = f32(magnitudeAccumulator + f32(f32(magnitude - magnitudeAccumulator) * SMOOTHING));
    } else {
      angleAccumulator = angle;
      magnitudeAccumulator = magnitude;
    }

    // The first few shots of a full-auto spray are damped in, by a factor that grows from 0.75 to 0.9375.
    if (smooth && i < RAMP_ENTRIES) {
      magnitudeAccumulator = f32(magnitudeAccumulator * f32(f32(f32(i * RAMP_STEP) * RAMP_STEP) + RAMP_BASE));
    }

    table.push({ angle: angleAccumulator, magnitude: magnitudeAccumulator });
  }

  return table;
}

// Whether a shot kicks with the entry its recoil index picks (see tableEntryIndex) rather than a random one. See
// docs/recoil-table.md#which-table-entry-a-shot-uses.
export function usesRecoilIndex(weapon: WeaponParams, mode: number): boolean {
  const isBurstMode = weapon.hasBurstMode && mode === 1;

  return weapon.isFullAuto && !isBurstMode;
}

// The entry of a shot fired at `recoilIndex`. Truncated since the index can stop on a fraction between bursts, and
// masked with 0x3F by the accessor, so it wraps around instead of clamping.
export function tableEntryIndex(recoilIndex: number): number {
  return Math.trunc(recoilIndex) & (TABLE_ENTRIES - 1);
}
