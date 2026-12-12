# Counter-Strike spray patterns

Spray pattern GIFs for CS2 and CS:GO weapons.

<img src="output/cs2/gif/weapon_ak47_pattern.gif" alt="AK-47 spray pattern in CS2" height="400">

## The GIFs

The GIFs are in [`output/cs2/gif/`](output/cs2/gif/) and [`output/csgo/gif/`](output/csgo/gif/). A gun with a fixed
pattern gets a pattern and a compensation GIF, and a gun that kicks randomly gets a spread GIF:

| Pattern                                                                                  | Compensation                                                                                 | Spread                                                                                                    |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| <img src="output/cs2/gif/weapon_m4a1_pattern.gif" alt="M4A4 spray pattern" height="250"> | <img src="output/cs2/gif/weapon_m4a1_compensation.gif" alt="M4A4 compensation" height="250"> | <img src="output/cs2/gif/weapon_deagle_spread.gif" alt="Desert Eagle spread" height="250">                |
| Where each bullet lands, for guns with a fixed pattern                                   | The mouse movement that cancels that pattern                                                 | Where each shot lands over 256 sample sprays, for guns that kick randomly, with the average path in white |

Six guns get no GIF: the AWP, SSG 08, R8 Revolver, Nova, Sawed-Off and MAG-7. Their aim settles before the next shot, so
they have no spray to draw. [What each weapon gets](docs/outputs.md) has the full list.

The data behind the GIFs is in [`output/cs2/csv/`](output/cs2/csv/) and [`output/csgo/csv/`](output/csgo/csv/), in
degrees from the crosshair ([the CSV formats](docs/outputs.md#the-csv-formats)).

## Generating GIFs

Install [Vite+](https://viteplus.dev/guide/).

Then from the repository root:

```
vp install
vp run generate:gifs        # both games
vp run generate:gifs:cs2    # CS2 only
vp run generate:gifs:csgo   # CS:GO only
```

## Using the model in your code

Install the weapon values and the recoil model from npm:

```
npm install @akiver/cs-spray-patterns
```

`getWeapons` lists the weapons that have recoil:

```ts
import { getWeapons } from '@akiver/cs-spray-patterns';

for (const weapon of getWeapons('cs2')) {
  // { index: 7, name: 'weapon_ak47', displayName: 'AK-47', cycleTime: 0.1, clipSize: 30 }
  console.log(weapon);
}
```

`getSprayPattern` returns where each bullet of a full magazine lands, in degrees from the crosshair. It returns
`undefined` for a weapon without a fixed pattern.

```ts
import { getSprayPattern } from '@akiver/cs-spray-patterns';

// x is yaw (positive = left), y is pitch (positive = up).
const points = getSprayPattern('cs2', 'weapon_ak47');
```

`createRecoilTracker` rebuilds the recoil of shots a player fired, from a demo for example. Use one tracker for a
player's shots with a weapon, in time order:

```ts
import { createRecoilTracker } from '@akiver/cs-spray-patterns';

const tracker = createRecoilTracker('cs2', 'weapon_ak47', {
  tickrate: 64, // optional and CS:GO only, defaults to 64
});
for (const shot of shots) {
  // The point is where the bullet goes from where the player aims.
  const point = tracker.fire({
    time: shot.time, // in seconds
    recoilIndex: shot.recoilIndex, // the weapon's recoil index before the shot
    mode: shot.mode, // 1 with the silencer on, in burst fire, or with a scoped AUG or SG 553
  });
}
```

## How the model works

In the order the data flows:

- [Where the weapon data comes from](docs/game-data.md): the game files, and how the two games' values differ
- [The recoil table](docs/recoil-table.md): how the game generates it from the seed, which entry each shot kicks with,
  and the second fire mode (silencer, burst, scope)
- [The punch dynamics](docs/punch.md): how a table entry moves the aim, in CS2 and in CS:GO
- [What each weapon gets](docs/outputs.md): fixed patterns, spreads, and the CSV formats

## License

[MIT](LICENSE)
