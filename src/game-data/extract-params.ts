// Extracts per-weapon recoil parameters from CS2's weapons.vdata into params-cs2.json, and prints each weapon added,
// removed or changed since the previous file. Without a file, it downloads SteamDB's latest dump (see
// docs/game-data.md).
//
// It writes nothing when it finds no weapon, a field missing or of the wrong type, or a weapon gone since the previous
// file. The generator deletes the outputs of any weapon the file lacks, so a bad dump would wipe them. Pass
// --allow-removed when Valve removed a weapon.
//
// Usage:
// node src/game-data/extract-params.ts [weapons.vdata] [--allow-removed]

import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { format } from 'vite-plus/fmt';
import { parseCommandLine } from '../cli.ts';
import viteConfig from '../../vite.config.ts';

const VDATA_URL =
  'https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/pak01_dir/scripts/weapons.vdata';
const PARAMS_PATH = path.join(import.meta.dirname, 'params-cs2.json');

type Extracted = Record<string, Record<string, unknown>>;

const FIELDS: Record<string, string> = {
  m_nRecoilSeed: 'seed',
  m_flRecoilAngle: 'angle',
  m_flRecoilAngleVariance: 'angleVar',
  m_flRecoilMagnitude: 'mag',
  m_flRecoilMagnitudeVariance: 'magVar',
  m_flCycleTime: 'cycleTime',
  m_iMaxClip1: 'clipSize',
  m_bIsFullAuto: 'isFullAuto',
  // The next three tell what fire mode 1 is, if the weapon has one (see PerMode in params.ts).
  m_bHasBurstMode: 'hasBurstMode',
  m_eSilencerType: 'hasDetachableSilencer',
  m_nZoomLevels: 'zoomLevels',
};
const RECOIL_FIELDS = new Set(['angle', 'angleVar', 'mag', 'magVar']);
const BOOLEAN_FIELDS = new Set(['isFullAuto', 'hasBurstMode', 'hasDetachableSilencer']);

// KV3 scalars, plus `[ primary, secondary ]` arrays for the per-fire-mode values.
type Kv3Value = string | number | Kv3Value[];
type Kv3Block = Record<string, Kv3Value>;

function parseValue(raw: string): Kv3Value {
  const text = raw.trim();
  const array = text.match(/^\[\s*([^\]]*)\]$/);
  if (array) {
    return array[1].split(',').map((v) => parseValue(v));
  }

  if (text.startsWith('"')) {
    return text.slice(1, -1);
  }

  const num = Number(text);
  return Number.isNaN(num) ? text : num;
}

function parseBlocks(text: string): Record<string, Kv3Block> {
  const blocks: Record<string, Kv3Block> = {};
  const lines = text.split(/\r?\n/);
  let depth = 0;
  let current: Kv3Block | null = null;

  for (const line of lines) {
    const opening = line.match(/^\s*(\w+)\s*=\s*$/);
    if (depth === 1 && opening) {
      current = blocks[opening[1]] ??= {};
    }

    // The dump writes each array on one line. The parser would misread one split over lines, or take the _base value
    // instead.
    if (current && depth === 2 && line.includes('[') && !line.includes(']')) {
      throw new Error(
        `weapons.vdata splits an array over several lines, which the extractor does not read: ${line.trim()}`,
      );
    }

    const assignment = line.match(/^\s*(\w+)\s*=\s*(.+?)\s*$/);
    if (current && depth === 2 && assignment) {
      current[assignment[1]] = parseValue(assignment[2]);
    }

    for (const ch of line) {
      if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth <= 1) {
          current = null;
        }
      }
    }
  }

  return blocks;
}

// A weapon block may inherit through _base, so walk the chain for the fields it lacks.
function resolve(blocks: Record<string, Kv3Block>, name: string, field: string, depth = 0): Kv3Value | undefined {
  const block = blocks[name];
  if (!block || depth > 8) {
    return undefined;
  }

  if (block[field] !== undefined) {
    return block[field];
  }

  if (block._base) {
    return resolve(blocks, String(block._base), field, depth + 1);
  }

  return undefined;
}

function extractCs2(vdata: string): Extracted {
  const blocks = parseBlocks(vdata);
  const out: Extracted = {};

  for (const name of Object.keys(blocks)) {
    const seed = resolve(blocks, name, 'm_nRecoilSeed');
    // A block with a seed of 0 or none is not a weapon that sprays.
    if (!seed) {
      continue;
    }

    // m_szName is the weapon's name, whereas _class is the shared C++ class that several weapons map to, as
    // weapon_mp5sd and weapon_mp7 both do with "weapon_mp7". Take the name off this block only, never an inherited one,
    // or derived weapons get filed under their parent.
    const className = blocks[name].m_szName || blocks[name]._class;
    if (typeof className !== 'string' || !className.startsWith('weapon_')) {
      continue;
    }

    // The first definition wins, because older dumps had a prefab block first.
    if (out[className]) {
      continue;
    }

    const weapon: Record<string, unknown> = {};
    for (const [field, key] of Object.entries(FIELDS)) {
      const value = resolve(blocks, name, field);
      if (value === undefined) {
        continue;
      }

      // Per-fire-mode values are [mode 0, mode 1] arrays. For the recoil fields keep both, because mode 1 is what a
      // silenced M4A1-S / USP-S or a burst Glock fires with, and CS2 demos confirm the table uses the second value.
      // Collapse to a scalar when both modes agree, to keep params-cs2.json readable. Everything else keeps mode 0.
      if (Array.isArray(value)) {
        const perMode = RECOIL_FIELDS.has(key) && !value.every((v) => v === value[0]);
        weapon[key] = perMode ? value : value[0];
      } else if (key === 'hasDetachableSilencer') {
        weapon[key] = value === 'WEAPONSILENCER_DETACHABLE';
      } else {
        weapon[key] = value === 'true' ? true : value === 'false' ? false : value;
      }
    }
    out[className] = weapon;
  }

  return out;
}

function isValidField(key: string, value: unknown): boolean {
  if (BOOLEAN_FIELDS.has(key)) {
    return typeof value === 'boolean';
  }

  if (RECOIL_FIELDS.has(key) && Array.isArray(value)) {
    return value.length > 0 && value.every(Number.isFinite);
  }

  return Number.isFinite(value);
}

function validate(params: Extracted, before: Extracted, allowRemoved: boolean) {
  const problems: string[] = [];
  if (Object.keys(params).length === 0) {
    problems.push('no weapon found: the download failed or the weapons.vdata layout changed');
  }

  for (const [name, weapon] of Object.entries(params)) {
    const invalid = Object.values(FIELDS).filter((key) => !isValidField(key, weapon[key]));
    if (invalid.length > 0) {
      problems.push(`${name}: ${invalid.map((key) => `${key} = ${JSON.stringify(weapon[key])}`).join(', ')}`);
    }
  }

  const removed = Object.keys(before).filter((name) => !params[name]);
  if (removed.length > 0 && !allowRemoved) {
    problems.push(`${removed.length} weapon(s) removed (listed above): if Valve removed them, pass --allow-removed`);
  }

  if (problems.length > 0) {
    throw new Error(`not writing ${PARAMS_PATH}:\n  ${problems.join('\n  ')}`);
  }
}

function readJson(file: string): Extracted {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

async function writeParams(file: string, params: Extracted) {
  const { code, errors } = await format(file, JSON.stringify(params, null, 2), viteConfig.fmt);
  if (errors.length > 0) {
    throw new Error(`failed to format ${file}:\n${errors.map((error) => error.message).join('\n')}`);
  }
  fs.writeFileSync(file, code);
  console.log(`wrote ${file} (${Object.keys(params).length} weapons)`);
}

function printChanges(before: Extracted, after: Extracted) {
  const lines: string[] = [];
  for (const [name, weapon] of Object.entries(after)) {
    if (!before[name]) {
      lines.push(`  added   ${name} ${JSON.stringify(weapon)}`);
      continue;
    }

    const keys = new Set([...Object.keys(before[name]), ...Object.keys(weapon)]);
    const changed = [...keys]
      .filter((key) => !isDeepStrictEqual(before[name][key], weapon[key]))
      .map((key) => `${key} ${JSON.stringify(before[name][key])} -> ${JSON.stringify(weapon[key])}`);

    if (changed.length > 0) {
      lines.push(`  changed ${name}: ${changed.join(', ')}`);
    }
  }

  for (const name of Object.keys(before)) {
    if (!after[name]) {
      lines.push(`  removed ${name}`);
    }
  }
  console.log(lines.length ? `${lines.length} weapon(s) differ:\n${lines.join('\n')}` : 'no weapon changed');
}

async function readSource(file: string | undefined): Promise<string> {
  if (file) {
    return fs.readFileSync(file, 'utf8');
  }

  console.log(`downloading ${VDATA_URL}`);
  const res = await fetch(VDATA_URL);
  if (!res.ok) {
    throw new Error(`download failed: ${res.status}`);
  }

  return res.text();
}

async function main() {
  const { values, positionals } = parseCommandLine(
    'node src/game-data/extract-params.ts [weapons.vdata] [--allow-removed]',
    { 'allow-removed': { type: 'boolean', default: false } },
    { max: 1 },
  );
  const vdata = await readSource(positionals[0]);
  const params = extractCs2(vdata);
  const before = readJson(PARAMS_PATH);
  printChanges(before, params);
  validate(params, before, values['allow-removed']);
  await writeParams(PARAMS_PATH, params);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
