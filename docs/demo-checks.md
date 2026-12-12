# Checked against demos

Matchmaking demos record the punch the game computed, so you can test the model against them without fitting any of its
values. After a game update, run the checks to see whether the model matches the new build (see
[Handling game updates](game-updates.md)).

## Which demos

Both checks (CS2 and CS:GO) need matchmaking demos (Premier or Competitive).  
FACEIT, community server and tournament demos do not carry the data the checks read. For CS:GO, that means old demos,
since Valve shut down its matchmaking.

## Running the checks

You need [Go](https://go.dev), at the version in [`src/demos/demo-punch/go.mod`](../src/demos/demo-punch/go.mod) or
later, and [Node.js](https://nodejs.org/). Run both steps from the repository root.

1. Dump the punch the demo recorded into a CSV. `demo-punch` is a Go tool built on `demoinfocs-golang`. `go -C` runs it
   from its own folder, so give the demo's full path:

   ```
   # A CS2 demo gives one row per bullet fired
   go -C src/demos/demo-punch run . "C:\...\cs2_match.dem" > shots.csv

   # A CS:GO demo gives one row per demo frame while a player's aim punch is moving
   go -C src/demos/demo-punch run . "C:\...\csgo_match.dem" > frames.csv
   ```

2. Compare the model with it:

   ```
   node src/demos/check-demo-cs2.ts shots.csv
   node src/demos/check-demo-csgo.ts frames.csv
   ```

   Pass several CSVs to check several demos at once. `--verbose` lists the misses the check cannot explain, and
   `--weapon weapon_ak47` lists only that weapon's. Weapons go by their names in the game files, which
   [`src/game-data/weapons.ts`](../src/game-data/weapons.ts) maps to display names.

The CS2 check prints one line for all shots, then one per weapon. With made-up numbers, a line looks like this:

```
all                    12345 shots  exact 11850 ( 96.0%)  pitch-only  310  trailing  170  unexplained  15  median err 1.2e-6
```

## CS2

Every shot is a `CMsgTEFireBullets` message (one per shot, not per shotgun pellet). On Valve matchmaking servers, its
`extra` block carries the aim punch the bullet left with and the shot's exact sub-tick time, next to the recoil index
and fire mode.

`check-demo-cs2.ts` replays each player's shots through `Cs2Punch`, the model's CS2 aim punch described in
[The punch dynamics](punch.md#cs2). The check compares the predicted punch with the punch the demo recorded, bullet by
bullet.  
A semi-automatic's entry comes from a seed the demo does not record, so for those the check picks whichever of the 64
entries the player's next shot agrees with, which still tests the dynamics.

A healthy run, over a few matchmaking demos:

- About 96% of shots are exact (within 0.001 degrees), with a median error around 1e-6 degrees.
- The misses are almost all kicks from outside the recoil system. The checker labels them "pitch-only" (an extra kick,
  gone by the next shot) or "trailing" (the decaying tail of one). Unexplained misses should be a handful at most.
- The least-squares ratio of measured to predicted punch comes out a little over 2 (the outside kicks push it up), which
  confirms `weapon_recoil_scale`.

A full-auto shot's recoil index fixes its table entry, so a wrong seed, draw order or smoothing would miss every shot
after the first. A match to 1e-6 degrees means the table, the timing and the decay are all correct.

## CS:GO

CS:GO has no per-shot message, but GOTV records every player's `m_aimPunchAngle` and `m_aimPunchAngleVel` each demo
frame, with the tick base and the active weapon's recoil index, silencer, burst mode and zoom level. `demo-punch` writes
those while a player's punch is moving, with the shots fired and damage taken since the previous frame.  
`check-demo-csgo.ts` replays each frame step from the recorded state with `CsgoPunch`, the model's CS:GO aim punch
described in [The punch dynamics](punch.md#csgo).

The recording limits the check:

- GOTV truncates both values to 1/32 of a degree, at a step's start and at its end, so a correct model lands within
  2/32, the check's tolerance.
- The demo does not record which tick of a frame a shot fired on, so the check tries each one. Full-auto weapons kick
  with the entry their recoil index picks, but semi-automatics and burst fire take a random one, so the check tries all
  64 entries for those too, which makes their part of the check weaker.
- The checked demos ran at 128 tick. The export uses 64 tick, matchmaking's rate: the same model at a different step,
  which these demos do not test.

A healthy run lands about 99% of frame steps within 2/32, and the misses are mostly damage taken or jumps and landings.

Use demos from after 2015. Older demos predate a balance change: the CZ75-Auto, MAG-7 and Nova fail, and the scoped AUG
fits only with a different magnitude. 2022 demos match the current values for all four.
