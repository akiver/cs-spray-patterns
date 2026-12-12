import {
  recoilImpulse,
  decayPunch,
  PUNCH_DECAY_EXP,
  PUNCH_DECAY_LIN,
  VELOCITY_DECAY,
  VELOCITY_CUTOFF,
  PUNCH_LIMIT,
} from './punch.ts';
import type { Angles, PunchModel } from './punch.ts';
import type { TableEntry } from './recoil-table.ts';

// PunchAt's 128 Hz grid is independent of the tick rate (see docs/punch.md#cs2).
export const TICK_INTERVAL = 1 / 64;
const SAMPLE_INTERVAL = 1 / 128;
const SAMPLES_CACHED = 128;

function velocityAfter(velocity: Angles, t: number): Angles {
  const scale = Math.exp(-VELOCITY_DECAY * Math.max(0, t));
  const decayed: Angles = [velocity[0] * scale, velocity[1] * scale];

  return Math.hypot(decayed[0], decayed[1]) < VELOCITY_CUTOFF ? [0, 0] : decayed;
}

// A port of the game's PunchAt function (see docs/punch.md#cs2).
// Given the punch angle and velocity right after the last kick, returns the punch angle `elapsed` seconds later.
function punchAfter(punch: Angles, velocity: Angles, elapsed: number): Angles {
  const position = Math.max(0, elapsed) / SAMPLE_INTERVAL;
  const index = Math.floor(position);
  const fraction = position - index;
  const expScale = Math.exp(-PUNCH_DECAY_EXP * SAMPLE_INTERVAL);
  const linearAmount = PUNCH_DECAY_LIN * SAMPLE_INTERVAL;

  const samples: Angles[] = [punch];
  for (let i = 1; i <= Math.min(index + 1, SAMPLES_CACHED); i++) {
    const decayed = decayPunch(samples[i - 1], expScale, linearAmount);
    const start = velocityAfter(velocity, (i - 1) * SAMPLE_INTERVAL);
    const end = velocityAfter(velocity, i * SAMPLE_INTERVAL);
    samples.push([
      decayed[0] + (start[0] + end[0]) * SAMPLE_INTERVAL * 0.5,
      decayed[1] + (start[1] + end[1]) * SAMPLE_INTERVAL * 0.5,
    ]);
  }
  const sampleAt = (i: number): Angles => {
    if (i < samples.length) {
      return samples[i];
    }

    const last = samples[samples.length - 1];
    const scale = expScale ** (i - samples.length + 1);

    return [last[0] * scale, last[1] * scale];
  };

  const a = sampleAt(index);
  const b = sampleAt(index + 1);
  const at = (axis: 0 | 1) => {
    const value = a[axis] + (b[axis] - a[axis]) * fraction;

    return Math.max(-PUNCH_LIMIT, Math.min(PUNCH_LIMIT, value));
  };
  const result: Angles = [at(0), at(1)];

  return Math.hypot(result[0], result[1]) < VELOCITY_CUTOFF ? [0, 0] : result;
}

// One player's CS2 aim punch state, a punch and a velocity at a base time. See docs/punch.md#cs2.
export class Cs2Punch implements PunchModel {
  punch: Angles = [0, 0];
  velocity: Angles = [0, 0];
  baseTime = 0;

  clone(): Cs2Punch {
    return Object.assign(new Cs2Punch(), this);
  }

  bulletPunch(time: number): Angles {
    return punchAfter(this.punch, this.velocity, time - this.baseTime);
  }

  kick(time: number, entry: TableEntry): void {
    const rebasedPunch = punchAfter(this.punch, this.velocity, time + TICK_INTERVAL - this.baseTime);
    const decayedVelocity = velocityAfter(this.velocity, time + TICK_INTERVAL / 2 - this.baseTime);
    const impulse = recoilImpulse(entry);
    this.punch = rebasedPunch;
    this.velocity = [decayedVelocity[0] + impulse[0], decayedVelocity[1] + impulse[1]];
    this.baseTime = time + TICK_INTERVAL / 2;
  }
}
