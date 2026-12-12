# The punch dynamics

A [recoil table](recoil-table.md) entry moves the aim through the aim punch (the game's `m_aimPunchAngle`, "punch" for
short): the [pitch, yaw] offset recoil adds on top of where the player is looking. The code is
[`src/model/punch.ts`](../src/model/punch.ts) (what both games share), [`punch-cs2.ts`](../src/model/punch-cs2.ts) and
[`punch-csgo.ts`](../src/model/punch-csgo.ts).

A table entry kicks the aim punch velocity. The punch angle integrates that velocity while both decay, and the bullet
leaves along `eyes + 2 * punch`. CS2 and CS:GO share these equations and constants, and differ only in how they step
them through time. CS2 hard-codes the constants, and the table names them after the CS:GO console variables they used to
be. The last column shows the form they take in CS2's binary, which you search for to find the code again
([Finding the code in client.dll](game-updates.md#finding-the-code-in-clientdll)):

| Constant           | Value  | Name                       | In CS2's binary                                 |
| ------------------ | ------ | -------------------------- | ----------------------------------------------- |
| punch exp decay    | 8 /s   | `weapon_recoil_decay2_exp` | `exp(-0.0625)` per 1/128 s sample               |
| punch linear decay | 18 /s  | `weapon_recoil_decay2_lin` | `0.140625` per sample                           |
| velocity decay     | 4.5 /s | `weapon_recoil_vel_decay`  | `exp(-4.5 * ticks * 0.015625)`                  |
| bullet scale       | 2      | `weapon_recoil_scale`      | a flag on the reader that doubles it            |
| cutoff             | 1/32   | none                       | a velocity or punch shorter than this becomes 0 |

## CS2

Each shot has an exact sub-tick time. The bullet reads the punch at that time, before the shot's own kick, and then the
kick re-bases the state with the table entry's `angle` and `magnitude`:

```c
bullet    = eyeAngles + 2 * PunchAt(lastPunch, lastVel, shotTime - lastTime);

punch     = PunchAt(lastPunch, lastVel, shotTime + 1 tick - lastTime);
velocity  = lastVel * expf(-4.5 * (shotTime + 0.5 tick - lastTime));  // 0 if < 1/32
velocity -= { cos(DEG2RAD(angle)) * magnitude,     // pitch (negative is up)
              sin(DEG2RAD(angle)) * magnitude };   // yaw
lastTime  = shotTime + 0.5 tick;
```

Nothing runs every tick: the state is a punch and a velocity at a base time, and `PunchAt` computes the punch at any
later time from them. For a shot at sub-tick time t (`bulletPunch()` and `kick()` in `Cs2Punch`):

```
time  ---+------------------------+---------------+---------------+------->
     base time                    t         t + 1/2 tick     t + 1 tick
                                  |               |               |
bullet                           (A)              |               |
kick                                             (B)             (C)
```

- (A) the bullet's punch: `PunchAt` from the base state to t
- (B) the velocity, decayed to t + 1/2 tick, plus the shot's kick
- (C) the punch, `PunchAt` from the old base state to t + 1 tick

(C) and (B) then become the new base state, at base time t + 1/2 tick. The game computes the punch a full tick ahead but
stores it half a tick ahead, so the punch jumps forward by half a tick at each shot. That looks like a bug, but the
demos match it to about 1e-6 degrees.

`PunchAt` steps on a fixed 128 Hz grid from `lastTime`, independent of the tick rate, and caches up to one second of
samples:

```c
for each sample i:
    p  = sample[i-1] * expf(-1/16);                          // exponential decay
    p  = |p| > 0.140625 ? p * (1 - 0.140625/|p|) : 0;        // linear decay
    p += (V(i-1) + V(i)) / 256;      // trapezoid, where V(i) = vel * exp(-4.5 i/128), 0 if < 1/32
```

For a time between samples, `PunchAt` interpolates (the game slerps quaternions; at these angles that is a lerp). It
clamps each component to +/-89, and past one second it applies the exponential decay alone.

During a standing spray nothing else writes the punch. Jumping and landing kick it through a separate path, and the
bullet also sums in a second punch channel (it looks like flinch from being hit). The [demo checks](demo-checks.md)
count both as misses from outside the model.

The game computes all this in 32-bit floats and `punch-cs2.ts` in doubles, which differ by about 1e-6 degrees.

## CS:GO

CS:GO runs the same equations stepped once per tick instead, in this order (`step()`, `bulletPunch()` and `kick()` in
`CsgoPunch`):

```
every tick     1. decay the punch
               2. move the punch by half a tick of velocity
               3. decay the velocity
               4. move the punch by half a tick of the decayed velocity
                   |
if a shot          v
fires this     the bullet reads the punch as the step left it
tick           the shot's table entry is added to the velocity
                   |
                   v
next tick      the punch starts moving with the new velocity
```

A shot fires on the first tick at or after its time, so its own kick never moves its own bullet. There is no 1/32
cutoff. The export runs it at 64 tick, like matchmaking.
