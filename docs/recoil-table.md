# The recoil table

The game does not ship spray patterns. Each weapon has a recoil seed and four values per fire mode (see
[Where the weapon data comes from](game-data.md)), and the game generates a 64-entry table from them when it loads. Each
entry is a kick: an angle (the direction) and a magnitude (the strength). Every player in every match gets the same
table, and a full-auto spray steps through it in order, so you can learn the pattern. The code is
[`src/model/recoil-table.ts`](../src/model/recoil-table.ts).

## Printing a weapon's table

From the repository root, this prints the AK-47's first five entries, as an angle in degrees and a magnitude:

```
node --input-type=module -e "import { generateRecoilTable } from './src/model/recoil-table.ts'; import { paramsCs2 } from './src/game-data/params.ts'; console.table(generateRecoilTable(paramsCs2.weapon_ak47).slice(0, 5))"
```

```
┌─────────┬─────────────────────┬────────────────────┐
│ (index) │ angle               │ magnitude          │
├─────────┼─────────────────────┼────────────────────┤
│ 0       │ 27.330322265625     │ 22.5               │
│ 1       │ -17.830387115478516 │ 21.6328125         │
│ 2       │ 5.800779342651367   │ 22.955419540405273 │
│ 3       │ 1.6354007720947266  │ 25.15306854248047  │
│ 4       │ -15.53862190246582  │ 27.818880081176758 │
└─────────┴─────────────────────┴────────────────────┘
```

Change `weapon_ak47` for another weapon's name ([`src/game-data/weapons.ts`](../src/game-data/weapons.ts) maps them to
display names), `paramsCs2` for `paramsCsgo`, drop `.slice(0, 5)` for all 64 entries, or pass `1` after the weapon for
the second fire mode: `generateRecoilTable(paramsCs2.weapon_m4a1_silencer, 1)`.

## The generator

This pseudocode follows CS2's `client.dll`, with the constants copied from the binary.
[Finding the code in client.dll](game-updates.md#finding-the-code-in-clientdll) shows how to find it again. CS:GO and
CS2 generate the table the same way:

```c
for (int mode = 0; mode < 2; mode++) {
    // re-seeded per mode, so mode 1 repeats mode 0's draws
    // the stream is ran1 from Numerical Recipes, the algorithm behind Source's CUniformRandomStream (see src/model/rng.ts)
    CUniformRandomStream stream(vdata->m_nRecoilSeed);
    float angleAcc = 0.0f, magAcc = 0.0f;

    for (int i = 0; i < 64; i++) {
        // the angle is drawn before the magnitude, and a variance of 0 still consumes a draw
        float angle = vdata->m_flRecoilAngle[mode]
                    + stream.RandomFloat(-vdata->m_flRecoilAngleVariance[mode],
                                          vdata->m_flRecoilAngleVariance[mode]);
        float mag   = vdata->m_flRecoilMagnitude[mode]
                    + stream.RandomFloat(-vdata->m_flRecoilMagnitudeVariance[mode],
                                          vdata->m_flRecoilMagnitudeVariance[mode]);

        if (vdata->m_bIsFullAuto && i > 0) {
            angleAcc += (angle - angleAcc) * 0.55f;   // one-pole smoothing
            magAcc   += (mag   - magAcc)   * 0.55f;
        } else {
            angleAcc = angle;
            magAcc   = mag;
        }

        // the first four shots are damped in, by a factor that grows from 0.75 to 0.9375
        if (vdata->m_bIsFullAuto && i < 4)
            magAcc *= (i * 0.25f) * 0.25f + 0.75f;

        table[mode][i].angle     = angleAcc;
        table[mode][i].magnitude = magAcc;
    }
}
```

## Which table entry a shot uses

Both games use the same rule:

- A full-auto weapon not in burst mode kicks with entry `trunc(recoilIndex) & 63`. The recoil index decays between
  bursts and can stop on a fraction, so if you spray again before it resets, the spray starts partway into the pattern.
  Past the 64th shot (only the M249 and Negev get there), the index wraps around.
- Everything else (pistols, snipers, shotguns, burst fire) kicks with entry `predictionRandomSeed & 63`, from the
  per-command random seed. Each shot uses a random entry, so these weapons have no fixed spray pattern. Demos do not
  record that seed.

## The second fire mode

Mode 1 has its own recoil values. A silenced M4A1-S or USP-S, or a burst Glock or FAMAS, fires with it
(`params-cs2.json` keeps both values when they differ). In CS:GO, a scoped AUG or SG 553 does too, while the snipers
stay on mode 0 at both zoom levels. The silencer starts on, so `defaultMode()` picks mode 1 for the M4A1-S and USP-S.

The game data says which weapons have a second mode: `m_bHasBurstMode`, `m_eSilencerType` (only
`WEAPONSILENCER_DETACHABLE` switches modes; the MP5-SD's silencer is integrated) and `m_nZoomLevels` in CS2, and
`has burst mode`, `has silencer` (1 detachable, 2 integrated) and `zoom levels` in CS:GO. The CS:GO scope rule goes by
zoom levels: the AUG and SG 553 have one, the snipers two, and the snipers' scoped kicks match mode 0 and never mode 1.
Only the CS:GO demo check needs that rule (`getWeaponFireMode` in `src/demos/check-demo-csgo.ts`), because CS2 demos
record the mode.

CS2 treats the AWP and SSG 08 differently: when scoped, they kick with a blend of both modes. Before the kick, the code
that applies a shot's recoil reads the entry from both modes' tables and mixes the magnitudes by the zoom level:

```c
if (vdata->m_bUnzoomsAfterShot && vdata->m_nZoomLevels > 1) {
    t         = clamp((float)weapon->m_zoomLevel / vdata->m_nZoomLevels, 0, 1);
    magnitude = mode0.magnitude + t * (mode1.magnitude - mode0.magnitude);
}
```

Only the AWP and SSG 08 set `m_bUnzoomsAfterShot`. The G3SG1 and SCAR-20 also have two zoom levels, but take the usual
path, and their two modes are equal anyway. The angle is the same in both modes, because the game re-seeds the stream
per mode and their angle values are equal. The result:

| Zoom        | AWP magnitude    | SSG 08 magnitude |
| ----------- | ---------------- | ---------------- |
| unscoped    | 78 ± 15 (mode 0) | 33 ± 15 (mode 0) |
| first zoom  | 51.5 ± 8.5       | 29 ± 8.5         |
| second zoom | 25 ± 2 (mode 1)  | 25 ± 2 (mode 1)  |

The model does not implement the blend, and nothing depends on it: the AWP and SSG 08 get no GIF, the GIFs show unscoped
fire (where the blend gives mode 0), and their kick has decayed to zero by their next shot, so the CS2 demo check cannot
see it.
