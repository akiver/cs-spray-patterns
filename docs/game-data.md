# Where the weapon data comes from

The values are in `src/game-data/params-cs2.json`, which `src/game-data/extract-params.ts` writes, and
`src/game-data/params-csgo.json`.

Each weapon has five recoil values: a seed, an angle, an angle variance, a magnitude and a magnitude variance. Neither
game ships a recoil table in its install, VPKs included: the game generates it from the seed at load time.

Each JSON key comes from one field in each game:

| JSON key                | CS2 (`weapons.vdata`)         | CS:GO (`items_game.txt`)    |
| ----------------------- | ----------------------------- | --------------------------- |
| `seed`                  | `m_nRecoilSeed`               | `recoil seed`               |
| `angle`                 | `m_flRecoilAngle`             | `recoil angle`              |
| `angleVar`              | `m_flRecoilAngleVariance`     | `recoil angle variance`     |
| `mag`                   | `m_flRecoilMagnitude`         | `recoil magnitude`          |
| `magVar`                | `m_flRecoilMagnitudeVariance` | `recoil magnitude variance` |
| `cycleTime`             | `m_flCycleTime`               | `cycletime`                 |
| `clipSize`              | `m_iMaxClip1`                 | `primary clip size`         |
| `isFullAuto`            | `m_bIsFullAuto`               | `is full auto`              |
| `hasBurstMode`          | `m_bHasBurstMode`             | `has burst mode`            |
| `hasDetachableSilencer` | `m_eSilencerType`             | `has silencer`              |
| `zoomLevels`            | `m_nZoomLevels`               | `zoom levels`               |

Every weapon has the same values in both games except the MP9, whose recoil magnitude is 19 in CS:GO and 21 in CS2.

## CS2

The values are in `scripts/weapons.vdata_c`, a compiled file inside the game's main VPK archive. There are two ways to
read it.

### Online

SteamDB decompiles the file after every game update and publishes it as plain text:
[`weapons.vdata` on GitHub](https://github.com/SteamDatabase/GameTracking-CS2/blob/master/game/csgo/pak01_dir/scripts/weapons.vdata).
Each weapon is a top-level block named after it. Search the page for `weapon_ak47 =` and its fields follow:

```
weapon_ak47 =
{
    _class = "weapon_ak47"
    ...
    m_flRecoilAngle = [ 0.0, 0.0 ]
    m_flRecoilAngleVariance = [ 70.0, 70.0 ]
    m_flRecoilMagnitude = [ 30.0, 30.0 ]
    m_flRecoilMagnitudeVariance = [ 0.0, 0.0 ]
    ...
    m_nRecoilSeed = 223
```

A pair like `[ 30.0, 30.0 ]` holds one value per fire mode: the first is the normal mode, the second the silenced, burst
or scoped mode. `params-cs2.json` keeps both only when they differ, so the AK-47 above becomes `"mag": 30`.

### From your own install

1. In Steam, right-click Counter-Strike 2, then Manage > Browse local files. The default folder is
   `C:\Program Files (x86)\Steam\steamapps\common\Counter-Strike Global Offensive\`.
2. Open `game\csgo\pak01_dir.vpk` in [Source 2 Viewer](https://valveresourceformat.github.io/).
3. Browse to `scripts/weapons.vdata_c`, right-click it and choose Decompile & export. SteamDB makes its dump with the
   same tool, so you get the same text.

### Updating `params-cs2.json`

```
vp run update:game-data
```

This downloads SteamDB's latest dump, re-extracts `params-cs2.json`, prints each weapon whose values changed and
regenerates the CS2 outputs. To extract from a file you exported yourself instead:

```
node src/game-data/extract-params.ts "<path to weapons.vdata>"
```

[Handling game updates](game-updates.md) covers what to do with the result.

## CS:GO

CS:GO is frozen, so the repo has no extractor for it; `params-csgo.json` holds a one-time extraction. The values are in
a plain text file, `csgo\scripts\items\items_game.txt`, loose on disk in the CS:GO install. To get that install:

1. Install the standalone
   [Counter-Strike: Global Offensive](https://store.steampowered.com/app/4465480/CounterStrikeGlobal_Offensive/) app. It
   is unlisted, so Steam search does not find it.
2. In Steam, right-click it, then Manage > Browse local files.
3. Open `csgo\scripts\items\items_game.txt` in a text editor.

The values take more digging than in CS2, because most weapons' item blocks do not hold them. A block names a `prefab`,
which can name another, and the recoil values sit in the `attributes` block of one of them. To read the AK-47, search
for `"weapon_ak47"` until you reach the line that starts with `"name"`; the file separates keys from values with tabs,
so a search for `"name" "weapon_ak47"` finds nothing. Note the `prefab` on the next line, search for that prefab's
block, and repeat until you reach an `attributes` block with `"recoil seed"`. If two blocks in the chain set the same
attribute, the one closer to the weapon wins.

The second fire mode is a separate attribute with ` alt` appended: `recoil angle alt`, `recoil magnitude alt` and so on.
`has silencer` is 1 for a detachable silencer and 2 for the MP5-SD's integrated one.

## Weapon names

Each weapon in CS2's `weapons.vdata` has two names: `_class`, its C++ class, and `m_szName`, its own name. Several
weapons can share a class; the MP5-SD and MP7 are both `weapon_mp7`. The extractor files each weapon under its
`m_szName`, read from the weapon's own block. A block can inherit fields from another through `_base`, and an inherited
`m_szName` would be the parent's. When a block has no `m_szName`, the extractor uses `_class`.

Some weapons share a recoil seed: the MP5-SD and MP7, the M4A1-S and M4A4, and the CZ75-Auto and P250. The last two
pairs differ in their other values. The MP5-SD and MP7 have identical values.
