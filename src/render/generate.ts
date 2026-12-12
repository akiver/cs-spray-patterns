// Writes every weapon's CSV into output/<game>/csv/ and its GIFs into output/<game>/gif/, and removes the files an
// earlier run wrote for a weapon that no longer gets them.
//
// Usage:
// node src/render/generate.ts [cs2|csgo]

import fs from 'node:fs';
import path from 'node:path';
import { parseCommandLine } from '../cli.ts';
import { GAMES } from '../model/games.ts';
import type { Game, GameModel } from '../model/games.ts';
import { weaponPattern, MIN_SPREAD } from '../model/patterns.ts';
import { writeCsvs, CSV_FILES_REGEX } from './csv.ts';
import { writeGifs, GIF_FILES_REGEX } from './gifs.ts';

function removeStaleFiles(dir: string, pattern: RegExp, keep: Set<string>): string[] {
  const stale = fs.readdirSync(dir).filter((file) => pattern.test(file) && !keep.has(file));
  for (const file of stale) {
    fs.rmSync(path.join(dir, file));
  }

  return stale;
}

function isValidGameName(name: string): name is Game {
  return Object.hasOwn(GAMES, name);
}

function getGameFromArg(arg: string | undefined): GameModel {
  const name = arg ?? 'cs2';
  if (!isValidGameName(name)) {
    console.error(`unknown game "${name}", expected one of: ${Object.keys(GAMES).join(', ')}`);
    process.exit(1);
  }

  return GAMES[name];
}

const { positionals } = parseCommandLine('node src/render/generate.ts [cs2|csgo]', {}, { max: 1 });
const game = getGameFromArg(positionals[0]);
const outputDir = path.join(import.meta.dirname, '..', '..', 'output', game.name);
const csvDir = path.join(outputDir, 'csv');
const gifDir = path.join(outputDir, 'gif');
fs.mkdirSync(csvDir, { recursive: true });
fs.mkdirSync(gifDir, { recursive: true });

const patterns: string[] = [];
const spreads: string[] = [];
const recovered: string[] = [];
const written = new Set<string>();
for (const [weaponName, weapon] of Object.entries(game.params)) {
  const result = weaponPattern(game.name, weapon);
  if (!result) {
    continue;
  }

  if (result.kind === 'recovered') {
    recovered.push(weaponName);
    continue;
  }

  (result.kind === 'pattern' ? patterns : spreads).push(weaponName);
  const files = [...writeCsvs(csvDir, weaponName, result), ...writeGifs(gifDir, weaponName, weapon.cycleTime, result)];
  for (const file of files) {
    written.add(file);
  }
}
const stale = [
  ...removeStaleFiles(csvDir, CSV_FILES_REGEX, written),
  ...removeStaleFiles(gifDir, GIF_FILES_REGEX, written),
];

console.log(`wrote ${patterns.length} fixed patterns (spray_*.csv, _pattern and _compensation GIFs) to ${outputDir}`);
console.log(`wrote ${spreads.length} semi-automatic spreads (spread_*.csv and _spread GIFs): ${spreads.join(', ')}`);
if (recovered.length > 0) {
  console.log(`skipped ${recovered.join(', ')}: the recoil is gone before the next shot (under ${MIN_SPREAD} deg)`);
}
if (stale.length > 0) {
  console.log(`removed stale ${stale.join(', ')}`);
}
console.log(`${game.label} patterns, in degrees from the crosshair (x = yaw, positive left; y = pitch, positive up),`);
console.log('firing as fast as the cycle time allows.');
