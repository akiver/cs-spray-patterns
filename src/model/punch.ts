import type { RecoilTable, TableEntry } from './recoil-table.ts';

// Read out of client.dll (see docs/punch.md).
export const PUNCH_DECAY_EXP = 8; //    weapon_recoil_decay2_exp, which scales the punch by exp(-8 dt)
export const PUNCH_DECAY_LIN = 18; //   weapon_recoil_decay2_lin, which then shortens the punch by 18 dt, down to 0
export const VELOCITY_DECAY = 4.5; //   weapon_recoil_vel_decay, which scales the velocity by exp(-4.5 dt)
export const VELOCITY_CUTOFF = 1 / 32; // a velocity or punch shorter than this is zeroed, in CS2 only
export const RECOIL_SCALE = 2; //       weapon_recoil_scale, so the bullet goes along eyes + 2 * punch
export const PUNCH_LIMIT = 89; //       each punch component is clamped to +/-89 degrees, in CS2 only

// In degrees, or in degrees per second for a velocity.
export type Angles = [pitch: number, yaw: number];

/**
 * Where a bullet goes relative to the crosshair, in degrees. x is yaw (positive = left), y is pitch (positive = up).
 */
export interface Point {
  x: number;
  y: number;
}

// One player's aim punch state, in either game. Shots must come in time order.
export interface PunchModel {
  // Returns the punch at the moment a bullet is fired at `time` seconds, which decides where it lands.
  bulletPunch(time: number): Angles;
  // Applies the recoil of the shot fired at `time` seconds by adding the table entry to the punch velocity, in the
  // entry's direction with its magnitude as the speed, on top of what the punch still has from earlier shots. The punch
  // then drifts with that velocity, so the next bullets land further off. Call it after that shot's bulletPunch().
  kick(time: number, entry: TableEntry): void;
}

export interface Shot {
  time: number;
  entryIndex: number;
}

// The velocity kick of one table entry, as [pitch, yaw] in degrees per second. Negative pitch is up, so an angle of 0
// kicks straight up.
export function recoilImpulse(entry: TableEntry): Angles {
  const degToRad = Math.PI / 180;
  const radians = entry.angle * degToRad;

  return [-Math.cos(radians) * entry.magnitude, -Math.sin(radians) * entry.magnitude];
}

export function decayPunch(punch: Angles, expScale: number, linearAmount: number): Angles {
  const pitch = punch[0] * expScale;
  const yaw = punch[1] * expScale;
  const length = Math.hypot(pitch, yaw);
  if (length <= linearAmount) {
    return [0, 0];
  }
  const scale = 1 - linearAmount / length;

  return [pitch * scale, yaw * scale];
}

// Fires `shots` through `punch`, from rest. Returns the punch each bullet was fired with.
export function simulate(punch: PunchModel, table: RecoilTable, shots: Shot[]): Angles[] {
  return shots.map((shot) => {
    const bullet = punch.bulletPunch(shot.time);
    punch.kick(shot.time, table[shot.entryIndex]);

    return bullet;
  });
}

// Where a bullet fired with `punch` lands relative to the crosshair.
export function toPoint([pitch, yaw]: Angles): Point {
  // Adding 0 turns the -0 of a punch at rest into 0.
  return {
    x: RECOIL_SCALE * yaw + 0,
    y: -RECOIL_SCALE * pitch + 0,
  };
}
