import fs from 'node:fs';
import { parseCommandLine } from '../cli.ts';
import { generateRecoilTable } from '../model/recoil-table.ts';
import type { RecoilTable } from '../model/recoil-table.ts';
import type { Params } from '../game-data/params.ts';

interface CheckArgs {
  files: string[];
  verbose: boolean; // List the unexplained misses
  only?: string; // --weapon <name>: only that weapon's (implies --verbose)
}

// `<file.csv>... [--verbose] [--weapon name]` after the script's name.
export function parseCheckArgs(script: string, file: string): CheckArgs {
  const { positionals, values } = parseCommandLine(
    `node ${script} <${file}>... [--verbose] [--weapon name]`,
    { verbose: { type: 'boolean', short: 'v' }, weapon: { type: 'string' } },
    { min: 1 },
  );
  return { files: positionals, verbose: !!values.verbose || !!values.weapon, only: values.weapon };
}

export type CsvRow = Record<string, string>;

export function readCsv(file: string): CsvRow[] {
  const [header, ...lines] = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
  const columns = header.split(',');
  return lines.map((line) => Object.fromEntries(line.split(',').map((value, i) => [columns[i], value])));
}

export function getPlayerKey(demo: number, player: string) {
  return `${demo}/${player}`;
}

export function groupBy<T>(items: Iterable<T>, key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    let group = groups.get(k);
    if (!group) {
      groups.set(k, (group = []));
    }
    group.push(item);
  }

  return groups;
}

// The recoil table of a weapon in a fire mode, generated once.
export function recoilTables(params: Params): (weapon: string, mode: number) => RecoilTable {
  const tables = new Map<string, RecoilTable>();
  return (weapon, mode) => {
    const key = `${weapon}/${mode}`;
    let table = tables.get(key);
    if (!table) {
      tables.set(key, (table = generateRecoilTable(params[weapon], mode)));
    }

    return table;
  };
}

export function percent(n: number, total: number) {
  // Padded for the summary tables
  return `${((100 * n) / total).toFixed(1).padStart(5)}%`;
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? NaN;
}
