// Writes a weapon's CSV into output/<game>/csv/, as spray_<weapon>.csv for a fixed pattern or spread_<weapon>.csv for
// sample sprays. The formats are in docs/outputs.md#the-csv-formats.

import fs from 'node:fs';
import path from 'node:path';
import type { Point } from '../model/punch.ts';
import type { WeaponPattern } from '../model/patterns.ts';

// The CSVs keep points to 6 decimals, far under a pixel. The GIFs draw those same rounded values, so both show the
// same points.
const DECIMALS = 6;

export function roundPoint(p: Point): Point {
  return { x: Number(p.x.toFixed(DECIMALS)), y: Number(p.y.toFixed(DECIMALS)) };
}

function formatPoint(p: Point) {
  return `${p.x.toFixed(DECIMALS)},${p.y.toFixed(DECIMALS)}`;
}

export const CSV_FILES_REGEX = /^(spray|spread)_.+\.csv$/;

export function writeCsvs(outputDir: string, weaponName: string, result: WeaponPattern): string[] {
  const write = (file: string, header: string, lines: string[]) => {
    fs.writeFileSync(path.join(outputDir, file), `${header}\n${lines.join('\n')}\n`);

    return [file];
  };

  if (result.kind === 'pattern') {
    const lines = result.points.map((point, shot) => `${shot},${formatPoint(point)}`);

    return write(`spray_${weaponName}.csv`, 'shot,x,y', lines);
  }

  if (result.kind === 'spread') {
    const lines = result.sprays.flatMap((spray, s) => spray.map((point, shot) => `${s},${shot},${formatPoint(point)}`));

    return write(`spread_${weaponName}.csv`, 'spray,shot,x,y', lines);
  }

  return [];
}
