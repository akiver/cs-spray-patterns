Generate spray pattern GIFs and CSVs for CS2 and CS:GO weapons, and publishes the recoil model as the npm package
`@akiver/cs-spray-patterns`. [README.md](README.md) describes the project purpose and links to the docs on how the model
works.

## Project structure

`src/` is split into these folders:

- `model/`: the recoil simulation, which turns a weapon's values into where each bullet of a spray lands
- `game-data/`: the weapon values in JSON files and the scripts that extract them from the game
- `render/`: writes the CSVs and GIFs
- `demos/`: the checks that compare the model with the aim punch recorded in demos

## Commands

- Check formatting, lint and types: `vp run check`
- Format: `vp run format`
- Lint: `vp run lint`
- Typecheck: `vp run typecheck`
- Regenerate `output/`: `vp run generate:gifs` (one game: `vp run generate:gifs:cs2` or `vp run generate:gifs:csgo`)
- Build the npm package into `dist/`: `vp run build`

## Demo checks and game updates

> [!IMPORTANT]
> The demo checks need [Go](https://go.dev), at the version in
> [`src/demos/demo-punch/go.mod`](src/demos/demo-punch/go.mod) or later.

- [Checked against demos](docs/demo-checks.md): the model against the aim punch recorded in CS2 and CS:GO matchmaking
  demos
- [Handling game updates](docs/game-updates.md): new weapon values and new guns, telling whether the recoil model
  changed, what a failed check points to, and finding the code in client.dll

## Contributing guidelines

- If the change affects the recoil model, the weapon data or the rendering, run `vp run generate:gifs` and commit the
  updated `output/` with it in a separate commit.
