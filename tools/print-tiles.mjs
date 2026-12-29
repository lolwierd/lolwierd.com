// Prints the still ink edge into public/assets. Run `node tools/print-tiles.mjs` after
// changing the equation here and in src/scripts/ink-edge.js.

import sharp from "sharp";
import { HEIGHT, LEVELS, NOISE, TILE, WAVES } from "../src/scripts/ink-front.js";

for (const [name, scale] of [["seam.png", 1], ["seam-2x.png", 2]]) {
  const width = TILE * scale;
  const height = HEIGHT * scale;
  const pixels = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isPaper(x, y, scale)) pixels[(y * width + x) * 4 + 3] = 255;
    }
  }
  await sharp(pixels, { raw: { width, height, channels: 4 } })
    .png({ palette: true, colours: 2, compressionLevel: 9 })
    .toFile(new URL(`../public/assets/${name}`, import.meta.url).pathname);
}

function isPaper(x, y, scale) {
  const depth = (y + 0.5) / (HEIGHT * scale);
  const turn = ((x / scale) * Math.PI * 2) / TILE;
  const front = WAVES.reduce((sum, [f, a, phase]) => sum + a * Math.sin(f * turn + phase), 0);
  const t = Math.min(1, Math.max(0, (depth + 0.1 * front * Math.sin(Math.PI * depth)) / 0.87));
  const s = Math.pow(t, 1.35);
  return s * s * (3 - 2 * s) >= (LEVELS[(y % NOISE) * NOISE + (x % NOISE)] + 0.5) / 64;
}
