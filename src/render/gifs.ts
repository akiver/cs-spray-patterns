// Draws a weapon's GIFs into output/<game>/gif/, which are _pattern and _compensation for a fixed pattern, or _spread
// for sample sprays. See docs/outputs.md.

import path from 'node:path';
import fs from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import type { SKRSContext2D } from '@napi-rs/canvas';
import gifenc from 'gifenc'; // CommonJS without named exports
import type { Point } from '../model/punch.ts';
import type { WeaponPattern } from '../model/patterns.ts';
import { displayName } from '../game-data/weapons.ts';
import { roundPoint } from './csv.ts';

const { GIFEncoder, quantize, applyPalette } = gifenc;

const canvasWidth = 420;
const canvasHeight = 700;
const plot = {
  left: 36,
  top: 36,
  right: canvasWidth - 36,
  bottom: canvasHeight - 84,
};
const holdDelay = 1000; // ms the last shot stays on screen before the GIF loops

const colors = {
  background: 'rgb(23, 25, 28)',
  axis: 'rgb(65, 67, 69)',
  history: 'rgba(143, 146, 149, 0.6)', // shots before the previous one
  previous: 'rgb(231, 232, 234)',
  current: 'rgb(255, 70, 85)',
  name: 'rgb(231, 232, 234)',
  counter: 'rgb(143, 146, 149)',
  watermark: 'rgba(143, 146, 149, 0.6)',
};
const fontFamily = 'Candara, "Segoe UI", "Helvetica Neue", Arial, sans-serif';

interface Weapon {
  name: string;
  displayName: string;
  delay: number; // ms between shots
  outputDir: string;
}

// The patterns are in degrees from the crosshair, with x as yaw (positive left) and y as pitch (positive up). Canvas
// pixels grow right and down, so a `flip` of -1 shows where the bullets go and +1 the mouse movement that cancels them.
// Returns a function mapping a point to canvas pixels, fitting every point and the crosshair (0, 0) into the plot area
// at one scale for both axes.
function fitToPlot(points: Point[], flip: 1 | -1): (p: Point) => Point {
  let minX = 0;
  let maxX = 0;
  let minY = 0;
  let maxY = 0;
  for (const p of points) {
    minX = Math.min(minX, flip * p.x);
    maxX = Math.max(maxX, flip * p.x);
    minY = Math.min(minY, flip * p.y);
    maxY = Math.max(maxY, flip * p.y);
  }

  // A pattern can stay still on one axis (the generated Negev never moves sideways), so scale only by the axes that
  // have a range. With no range at all (every shot on the crosshair), any finite scale centers everything.
  const width = plot.right - plot.left;
  const height = plot.bottom - plot.top;
  const fitScale = Math.min(
    maxX > minX ? width / (maxX - minX) : Infinity,
    maxY > minY ? height / (maxY - minY) : Infinity,
  );
  const scale = Number.isFinite(fitScale) ? fitScale : 1;
  const offsetX = plot.left + (width - (maxX - minX) * scale) / 2 - minX * scale;
  const offsetY = plot.top + (height - (maxY - minY) * scale) / 2 - minY * scale;

  return (p) => {
    return { x: flip * p.x * scale + offsetX, y: flip * p.y * scale + offsetY };
  };
}

function buildGifEncoder(file: string) {
  const gif = GIFEncoder();

  return {
    addFrame(context: SKRSContext2D, delay: number) {
      const { data } = context.getImageData(0, 0, canvasWidth, canvasHeight);
      const palette = quantize(data, 256);
      // GIF stores delays in centiseconds, so gifenc rounds to the nearest 10 ms.
      gif.writeFrame(applyPalette(data, palette), canvasWidth, canvasHeight, { palette, delay, repeat: 0 });
    },
    finish() {
      gif.finish();
      fs.writeFileSync(file, gif.bytes());
    },
  };
}

function drawFrame(context: SKRSContext2D, weapon: Weapon, origin: Point, shot: number, shotCount: number) {
  context.fillStyle = colors.background;
  context.fillRect(0, 0, canvasWidth, canvasHeight);

  context.strokeStyle = colors.axis;
  context.lineWidth = 1;
  context.beginPath();
  const x = Math.round(origin.x) + 0.5; // on a pixel, so the line stays 1px sharp
  const y = Math.round(origin.y) + 0.5;
  context.moveTo(x, 0);
  context.lineTo(x, canvasHeight);
  context.moveTo(0, y);
  context.lineTo(canvasWidth, y);
  context.stroke();

  context.textBaseline = 'alphabetic';
  context.font = `bold 21px ${fontFamily}`;
  context.fillStyle = colors.name;
  context.textAlign = 'left';
  context.fillText(weapon.displayName, 18, canvasHeight - 20);
  context.font = `20px ${fontFamily}`;
  context.fillStyle = colors.counter;
  context.textAlign = 'right';
  context.fillText(`${shot + 1} / ${shotCount}`, canvasWidth - 18, canvasHeight - 20);

  // Drawn before the shots, so a shot near the corner covers it
  context.textBaseline = 'top';
  context.font = `13px ${fontFamily}`;
  context.fillStyle = colors.watermark;
  context.textAlign = 'left';
  context.fillText('by AkiVer', 12, 12);
}

function dot(context: SKRSContext2D, p: Point, radius: number, color: string) {
  context.fillStyle = color;
  context.beginPath();
  context.arc(p.x, p.y, radius, 0, 2 * Math.PI);
  context.fill();
}

function writeGif(
  weapon: Weapon,
  gifFileName: string,
  shotCount: number,
  origin: Point,
  drawShot: (context: SKRSContext2D, shot: number) => void,
): string {
  const encoder = buildGifEncoder(path.join(weapon.outputDir, gifFileName));
  const canvas = createCanvas(canvasWidth, canvasHeight);
  const context = canvas.getContext('2d');

  for (let shot = 0; shot < shotCount; shot++) {
    drawFrame(context, weapon, origin, shot, shotCount);
    drawShot(context, shot);
    const last = shot === shotCount - 1;
    encoder.addFrame(context, last ? weapon.delay + holdDelay : weapon.delay);
  }

  encoder.finish();
  console.log(`GIF created: ${gifFileName}`);

  return gifFileName;
}

function generatePointsGif(weapon: Weapon, vectors: Point[]) {
  const toCanvas = fitToPlot(vectors, -1);
  const points = vectors.map(toCanvas);

  return writeGif(weapon, `${weapon.name}_pattern.gif`, points.length, toCanvas({ x: 0, y: 0 }), (context, shot) => {
    for (let i = 0; i < shot - 1; i++) {
      dot(context, points[i], 8.5, colors.history);
    }

    if (shot > 0) {
      dot(context, points[shot - 1], 8.5, colors.previous);
    }

    dot(context, points[shot], 11, colors.current);
  });
}

function generateRecoilCompensationGif(weapon: Weapon, vectors: Point[]) {
  const toCanvas = fitToPlot(vectors, 1);
  const points = vectors.map(toCanvas);

  return writeGif(
    weapon,
    `${weapon.name}_compensation.gif`,
    points.length,
    toCanvas({ x: 0, y: 0 }),
    (context, shot) => {
      context.strokeStyle = colors.previous;
      context.lineWidth = 2;
      context.lineJoin = 'round';
      context.beginPath();
      context.moveTo(points[0].x, points[0].y);
      // Curving through the midpoints between shots smooths the path, which ends on the current shot.
      for (let i = 1; i < shot; i++) {
        const next = points[i + 1];
        context.quadraticCurveTo(points[i].x, points[i].y, (points[i].x + next.x) / 2, (points[i].y + next.y) / 2);
      }
      context.lineTo(points[shot].x, points[shot].y);
      context.stroke();
      dot(context, points[shot], 7, colors.current);
    },
  );
}

// Each shot of a semi-automatic kicks with a random table entry, so instead of one path this draws where each shot
// lands across many sample sprays. The current shot's cloud is red, the previous one white and earlier ones grey, with
// the average path so far on top.
function generateSpreadGif(weapon: Weapon, sprays: Point[][]) {
  const toCanvas = fitToPlot(sprays.flat(), -1);
  const shotCount = sprays[0].length;
  const byShot = Array.from({ length: shotCount }, (_, shot) => {
    return sprays.map((spray) => toCanvas(spray[shot]));
  });
  const means = byShot.map((cloud) => {
    return {
      x: cloud.reduce((sum, p) => sum + p.x, 0) / cloud.length,
      y: cloud.reduce((sum, p) => sum + p.y, 0) / cloud.length,
    };
  });

  return writeGif(weapon, `${weapon.name}_spread.gif`, shotCount, toCanvas({ x: 0, y: 0 }), (context, shot) => {
    for (let i = 0; i <= shot; i++) {
      const color =
        i === shot
          ? 'rgba(255, 70, 85, 0.55)'
          : i === shot - 1
            ? 'rgba(231, 232, 234, 0.35)'
            : 'rgba(143, 146, 149, 0.2)';

      for (const p of byShot[i]) {
        dot(context, p, 2.5, color);
      }
    }

    context.strokeStyle = colors.previous;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(means[0].x, means[0].y);
    for (let i = 1; i <= shot; i++) {
      context.lineTo(means[i].x, means[i].y);
    }
    context.stroke();
    for (let i = 0; i < shot; i++) {
      dot(context, means[i], 3, colors.previous);
    }
    dot(context, means[shot], 7, colors.current);
  });
}

export const GIF_FILES_REGEX = /^weapon_.+_(pattern|compensation|spread)\.gif$/;

export function writeGifs(outputDir: string, weaponName: string, cycleTime: number, result: WeaponPattern): string[] {
  const weapon: Weapon = {
    name: weaponName,
    displayName: displayName(weaponName),
    delay: cycleTime * 1000,
    outputDir,
  };

  if (result.kind === 'spread') {
    return [
      generateSpreadGif(
        weapon,
        result.sprays.map((spray) => {
          return spray.map(roundPoint);
        }),
      ),
    ];
  }

  if (result.kind === 'pattern') {
    const points = result.points.map(roundPoint);

    return [generateRecoilCompensationGif(weapon, points), generatePointsGif(weapon, points)];
  }

  return [];
}
