---
name: update-game-data
description:
  Update the CS2 weapon data and regenerate the spray pattern GIFs after a Counter-Strike 2 game update. Use when asked
  to update for a new CS2 build or patch, refresh weapons.vdata or params-cs2.json, or check whether the weapon data is
  out of date.
---

# Update the CS2 game data

Run every command below from the repository root. CS:GO needs no update: it is frozen.

## 1. Run the update

```
vp run update:game-data
```

This downloads the latest `weapons.vdata` from SteamDB's GameTracking-CS2 and re-extracts
`src/game-data/params-cs2.json`. It prints each weapon that was added, removed or changed since the previous
`params-cs2.json`, then regenerates `output/cs2/`.

- If the output says `no weapon changed`, tell the user the data is already up to date, and stop.
- If the command fails with `not writing ... params-cs2.json` and lists removed weapons as its only problem, go to
  step 3.
- If the command fails for any other reason, report the error and stop.

## 2. Explain what changed

Read the printed list and summarise it for the user.

- An entry with `"mag": 0` (knives, grenades) has no recoil and gets no GIF. Mention entries like these in one line,
  without detail.
- For each gun whose values changed, say what changed in game terms:
  - `seed`, `angle`, `angleVar`, `mag` or `magVar`: the spray pattern itself.
  - `cycleTime`: the fire rate.
  - `clipSize`: the number of shots in the GIF.
- Run `git status output/cs2` and confirm that only those guns' CSVs (`csv/`) and GIFs (`gif/`) changed.

## 3. Handle new and removed guns

For a newly added gun with a non-zero `mag`, follow the steps in the "New weapon values" section of
`docs/game-updates.md`: add it to `weapons` in `src/game-data/weapons.ts` with the index from `items_game.txt`, then run
`vp run generate:gifs:cs2`.

When weapons disappear from the dump, the extractor stops without writing `params-cs2.json`, since regenerating would
delete their CSVs and GIFs. Tell the user which weapons are gone and ask whether Valve removed them. Run
`node src/game-data/extract-params.ts --allow-removed`, then `vp run generate:gifs:cs2`, only if they confirm. Leave the
removed guns' `weapons` entries, which do no harm.

## 4. Format

Run `vp run format`.

## 5. Report

Tell the user:

- which guns changed and how;
- which files changed.

Also tell them this update only picks up weapon values. If Valve changed the recoil model itself, the GIFs are now wrong
without any error, because that code is hard-coded in `src/model/recoil-table.ts` and the `src/model/punch*.ts` files.
After an update that touches weapons, suggest the demo check in `docs/game-updates.md`, which also says what each kind
of failure points to. If its "exact" rate drops well below 95%, the model changed.

Do not commit unless the user asks.
