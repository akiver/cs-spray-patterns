# Handling game updates

CS:GO is frozen, so only CS2 updates matter. Most change weapon values, which the extractor picks up on its own. A few
may change the recoil code, and you have to check for that by hand with a demo.

## New weapon values

```
vp run update:game-data
```

This downloads the latest `weapons.vdata` dump, re-extracts `src/game-data/params-cs2.json`, prints each weapon added,
removed or changed, and regenerates `output/cs2/`. Knives and grenades show up with `"mag": 0`: they have no recoil and
get no GIF. Afterwards, `git status output/cs2` should show changes only for the guns the extractor listed.

A new gun with a non-zero `mag` also needs an entry in `weapons` in
[`src/game-data/weapons.ts`](../src/game-data/weapons.ts), with its item definition index and display name, for example
`weapon_ak47: { index: 7, displayName: 'AK-47' }`. Without it, its GIF shows the internal name and the demo checks do
not recognise it. You find the index in CS2's `items_game.txt`, which SteamDB also publishes:

1. Open
   [`items_game.txt`](https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/pak01_dir/scripts/items/items_game.txt)
   in a browser.
2. Search for the weapon's name in quotes, such as `"weapon_ak47"`, until you reach the line that starts with `"name"`.
3. The index is the number in quotes on the line above that block's `{`: `"7"` for the AK-47.

Then run `vp run generate:gifs:cs2` again.

When a gun disappears from the dump, the extractor stops without writing `params-cs2.json`, since the GIF generator
would delete that gun's CSV and GIFs. If Valve removed the gun, run
`node src/game-data/extract-params.ts --allow-removed`, then `vp run generate:gifs:cs2`. You can leave its `weapons`
entry.

The extractor also stops when it finds no weapon, or a weapon without one of its fields. Then Valve changed the
`weapons.vdata` format, or the download returned an error page instead of the dump. `src/game-data/extract-params.ts`
reads the KV3 text by field name (`m_nRecoilSeed`, `m_flRecoilAngle` and so on, listed at the top of the file), so look
for renamed fields or a changed block layout in the dump.

## Did the recoil model change?

The extractor reads values and nothing else. If Valve changed how the game generates the table, picks a shot's entry or
decays the punch, the GIFs come out wrong with no error. After an update that touches weapons, download a few
matchmaking demos played since the update ([which demos](demo-checks.md#which-demos)) and run the CS2 check:

```
go -C src/demos/demo-punch run . "<full path to match730_....dem>" > shots.csv
node src/demos/check-demo-cs2.ts shots.csv --verbose
```

Compare the result with a healthy run, described in [Checked against demos](demo-checks.md#cs2): about 96% of shots
exact, and almost every miss labelled pitch-only or trailing. A rate well below 95%, or many unexplained misses, means
the recoil model changed.

If `demo-punch` itself fails or the check finds no shots with the `extra` block, the demo format changed instead: update
`demoinfocs-golang` in `src/demos/demo-punch/go.mod` and check the `CMsgTEFireBullets` fields it reads.

## Reading a failed check

Run with `--verbose` and `--weapon` to look at one weapon at a time, then match the misses against this table:

| What the check shows                                        | Look at                                                                        |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------ |
| full-auto shots miss from the second shot on                | the generator: draw order, smoothing, the first-shots ramp, the seed field     |
| every shot is off by the same factor                        | the bullet scale (the ratio line should say 2), or the fire mode a weapon uses |
| the error grows with the time between shots                 | the decay constants or the 128 Hz sampler                                      |
| full-auto shots with a fractional recoil index miss         | how the recoil index picks the entry (truncated, then `& 63`)                  |
| only semi-automatics miss, even with the best of 64 entries | the entry rule, or their table                                                 |
| only silenced, burst or scoped shots miss                   | the second fire mode's values, or which weapons have one (`params.ts`)         |
| one weapon misses and the rest pass                         | its values: a balance change the extractor missed, or a renamed entity         |

The generator is `src/model/recoil-table.ts`, the punch `src/model/punch.ts` and `punch-cs2.ts`, and the entry rule
`tableEntryIndex` and `usesRecoilIndex` in `recoil-table.ts`. [The recoil table](recoil-table.md) and
[The punch dynamics](punch.md) describe each one.

## Finding the code in client.dll

If the check says the model changed, read the new code and compare it with the pseudocode in
[The recoil table](recoil-table.md) and [The punch dynamics](punch.md).

### Setup

The code is in `game\csgo\bin\win64\client.dll`, in the CS2 install (in Steam, right-click Counter-Strike 2, then
Manage > Browse local files). Copy it out first, so a game update does not change it under you, then open the copy in a
disassembler such as [Binary Ninja](https://binary.ninja/), [Ghidra](https://ghidra-sre.org/) or
[IDA](https://hex-rays.com/ida-free), and let the analysis finish.

Addresses change with each build, so the clues below are constants and calls. To find the code that uses a constant:

1. Search the binary for the constant's bytes, as hex. A float is 4 bytes, stored little-endian: `0.55f` is
   `0x3F0CCCCD`, so search for `CD CC 0C 3F`.
2. List all the matches, not the first one alone. Most are stray bytes that happen to line up, such as the end of one
   pointer and the start of the next. A real float constant sits at an address that is a multiple of 4, ending in `0`,
   `4`, `8` or `C`, so skip the others.
3. For each remaining match, list its cross references (the code that reads it). Most copies have none; the code you
   want reads one of them. The disassembler may label the match as an integer rather than a float.

The constants this section uses, with their bytes:

| Constant    | Bytes         | Where it is used                          |
| ----------- | ------------- | ----------------------------------------- |
| `0.55f`     | `CD CC 0C 3F` | the generator's smoothing                 |
| `-4.5f`     | `00 00 90 C0` | the velocity decay                        |
| `0.015625f` | `00 00 80 3C` | 1/64 of a second, one tick                |
| `0.140625f` | `00 00 10 3E` | the linear punch decay per 128 Hz sample  |
| `-0.0625f`  | `00 00 80 BD` | the exponent of the exponential decay     |
| `π/180`     | `35 FA 8E 3C` | degrees to radians, when a kick is turned |

### The table generator

Search for `0.55f`. Several functions read it. The generator is the only one that also reads `0.25f` and `0.75f` (the
first-shots ramp), and it runs a 64-step loop. It creates a `CUniformRandomStream`, whose constructor takes the seed,
then calls its `RandomFloat`. Both come from `tier0.dll`, and the disassembler shows their names.

Compare it with [the generator's pseudocode](recoil-table.md#the-generator). The port is `generateRecoilTable` in
[`src/model/recoil-table.ts`](../src/model/recoil-table.ts).

### The table accessor and the entry rule

The generator has one caller, a per-weapon cache that generates the table for both fire modes. Of the functions that
call that cache, the table accessor is the one that masks the entry number with `& 63` (`(entry & 0x3f)...` in the
decompiled code).

The entry rule decides which entry a shot uses. It is a virtual function of the weapon that returns `m_bIsFullAuto` and
not burst mode. If it returns true, the shot uses the recoil index; otherwise it uses the global prediction random seed.
To find it, go one level up from the table accessor (not the cache) and list the accessor's own callers. They all sit in
one function: the one that applies a shot's recoil, which ends by calling the kick applier (see
[The punch](#the-punch)). Near its start, that function sets the entry number with a call through the weapon's vtable:

```c
if (weapon->vtable[...](...) == 0)
    entry = predictionRandomSeed;        // a global
else
    entry = (int)weapon->m_flRecoilIndex;
```

That virtual call is the entry rule. To read its code, find the weapon's vtable (its symbol names `C_CSWeaponBase` and
`vftable`) and follow the entry at the call's offset. Compare with
[Which table entry a shot uses](recoil-table.md#which-table-entry-a-shot-uses); the port is `usesRecoilIndex` and
`tableEntryIndex` in `recoil-table.ts`.

### The punch

Three functions read both `-4.5f` and `0.015625f`. Tell them apart by what else they read:

- `PunchAt`, which computes the punch at a given time, also reads `0.140625f` and `-0.0625f`. It is the one with the 128
  Hz loop, and the other two call it.
- The kick applier, which adds a table entry to the punch velocity, reads `π/180` to turn the entry's angle into a
  direction.
- The remaining one advances the punch to the current time.

Compare them with [the CS2 punch](punch.md#cs2). The port is [`src/model/punch-cs2.ts`](../src/model/punch-cs2.ts):
`punchAfter` for `PunchAt`, and `kick` for the kick applier.

### The bullet's punch

The bullet reads the punch through a function that takes a flag; with the flag set, the function doubles the result (the
bullet scale). It also adds a second punch channel on top. It is one of the other functions that call `PunchAt`. Compare
with the table of constants in [The punch dynamics](punch.md); the port is `bulletPunch` in `punch-cs2.ts`.

### Other tips

To tell which field a read such as `[rcx+0x5a0]` loads, search the strings for the recoil field names (`m_nRecoilSeed`,
`m_flRecoilAngle` and so on) and follow their cross references to the code that registers each field: it gives the
field's offset in the weapon's data.

To find ran1, the random stream's algorithm, search for the constant `0x834E0B5F` rather than 127773: the compiler turns
the division by 127773 into a multiplication by that constant. client.dll has its own copy of ran1, but nothing calls
it, so it does not lead to the generator; the generator uses `tier0.dll`'s.

Without a disassembler, `dumpbin` will do. It comes with Visual Studio's C++ tools; run it from the "Developer Command
Prompt for VS". It cannot disassemble a byte range of a DLL, so wrap the function's bytes in a minimal x64 COFF object
(a 20-byte header, one 40-byte `.text` section header, then the bytes) and disassemble that:

```
dumpbin /DISASM:NOBYTES wrapped.obj
```

dumpbin shows branch and call targets relative to a zero base. To get a real address, read the displayed value as signed
and add it to the function's address: `functionVA + displayedValue`.
