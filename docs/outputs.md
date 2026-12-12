# What each weapon gets

The repository includes the outputs. Regenerate them after you change the model or the weapon values. Each game has its
own command, run from the repository root, its own folder and its own weapon values ([how they differ](game-data.md)):

| Game  | Command                     | Writes into                                  | Weapon values                                           |
| ----- | --------------------------- | -------------------------------------------- | ------------------------------------------------------- |
| CS2   | `vp run generate:gifs:cs2`  | [`output/cs2/`](../output/cs2/)              | [`params-cs2.json`](../src/game-data/params-cs2.json)   |
| CS:GO | `vp run generate:gifs:csgo` | [`output/csgo/`](../output/csgo/) at 64 tick | [`params-csgo.json`](../src/game-data/params-csgo.json) |

Each folder has the CSVs in `csv/` and the GIFs in `gif/`, named after the weapon's name in the game files. The M4A4 for
example is `weapon_m4a1`, and the M4A1-S `weapon_m4a1_silencer`, so the M4A4's files are `csv/spray_weapon_m4a1.csv`,
`gif/weapon_m4a1_pattern.gif` and `gif/weapon_m4a1_compensation.gif`.

A weapon's outputs depend on [which table entry a shot uses](recoil-table.md#which-table-entry-a-shot-uses). The model
fires each weapon as fast as its cycle time allows, in its default mode:

- Full-auto weapons get `spray_<weapon>.csv`, their one fixed pattern, as `shot,x,y` rows, drawn as the `_pattern` and
  `_compensation` GIFs.
- Semi-automatics whose table is constant get a fixed pattern too. The P2000 and USP-S have no angle or magnitude
  variance, so any entry of their table gives the same kick.
- The other semi-automatics (Glock, Tec-9, P250, Five-SeveN, Dual Berettas, Desert Eagle) get `spread_<weapon>.csv`: 256
  sample sprays with entries drawn uniformly at random (`tableToSpread`), as `spray,shot,x,y` rows. The `_spread` GIF
  draws each shot's cloud and the average path.
- The slowest weapons (AWP, SSG 08, Nova, Sawed-Off, MAG-7, and the R8 Revolver, full-auto but at 0.5 s per shot) get
  nothing. Their punch has recovered before they can fire again, so every shot leaves from the crosshair. CS:GO's decay
  has no cutoff and leaves up to 0.14° on the shotguns, so the export counts anything under 0.25° as recovered.

## The CSV formats

There are two kinds of CSV: `spray_<weapon>.csv` for a fixed pattern and `spread_<weapon>.csv` for a random spread. They
have a header line, and count shots and sprays from 0. Points are in degrees from the crosshair to 6 decimals: `x` is
yaw (positive left) and `y` pitch (positive up), where the bullet lands. The GIFs draw these same rounded values.

```
spray_weapon_ak47.csv      spread_weapon_deagle.csv
shot,x,y                   spray,shot,x,y
0,0.000000,0.000000        0,0,0.000000,0.000000
1,-0.108520,0.209980       0,1,-2.341681,1.458711
...                        ...
```

A run removes the CSVs and GIFs an earlier run wrote for a weapon that no longer gets them.
