import { recoilImpulse, decayPunch, PUNCH_DECAY_EXP, PUNCH_DECAY_LIN, VELOCITY_DECAY } from './punch.ts';
import type { Angles, PunchModel } from './punch.ts';
import type { TableEntry } from './recoil-table.ts';

// One player's CS:GO aim punch state, stepped once per tick. docs/punch.md#csgo shows the order of step(),
// bulletPunch() and kick() within a tick.
export class CsgoPunch implements PunchModel {
  tickInterval: number;
  expScale: number;
  velocityScale: number;
  linearAmount: number;
  punch: Angles = [0, 0];
  velocity: Angles = [0, 0];
  ticks = 0; // how many ticks bulletPunch() and kick() have stepped

  constructor(tickrate = 64) {
    this.tickInterval = 1 / tickrate;
    this.expScale = Math.exp(-PUNCH_DECAY_EXP * this.tickInterval);
    this.velocityScale = Math.exp(-VELOCITY_DECAY * this.tickInterval);
    this.linearAmount = PUNCH_DECAY_LIN * this.tickInterval;
  }

  step(): void {
    const { tickInterval } = this;
    let punch = decayPunch(this.punch, this.expScale, this.linearAmount);
    let velocity = this.velocity;
    punch = [punch[0] + velocity[0] * tickInterval * 0.5, punch[1] + velocity[1] * tickInterval * 0.5];
    velocity = [velocity[0] * this.velocityScale, velocity[1] * this.velocityScale];
    punch = [punch[0] + velocity[0] * tickInterval * 0.5, punch[1] + velocity[1] * tickInterval * 0.5];
    this.punch = punch;
    this.velocity = velocity;
  }

  // Steps through the tick a shot at `time` fires on, which is the first at or after it, so a shot's own kick never
  // moves its own bullet. Tick 0 is the first step.
  private advanceTo(time: number): void {
    const tick = Math.ceil(time / this.tickInterval - 1e-6);
    // At rest (no punch, no velocity) step() is a no-op because decay keeps a zero punch at zero and a zero velocity
    // adds nothing. So jump over the ticks before the first shot instead of stepping each one.
    if (this.punch[0] === 0 && this.punch[1] === 0 && this.velocity[0] === 0 && this.velocity[1] === 0) {
      this.ticks = Math.max(this.ticks, tick + 1);
      return;
    }

    for (; this.ticks <= tick; this.ticks++) {
      this.step();
    }
  }

  bulletPunch(time: number): Angles {
    this.advanceTo(time);

    return this.punch;
  }

  kick(time: number, entry: TableEntry): void {
    this.advanceTo(time);
    this.kickNow(entry);
  }

  kickNow(entry: TableEntry): void {
    const impulse = recoilImpulse(entry);
    this.velocity = [this.velocity[0] + impulse[0], this.velocity[1] + impulse[1]];
  }
}
