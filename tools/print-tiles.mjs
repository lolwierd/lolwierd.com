// Prints the still tiles in public/assets from the fields that animate them, at
// time zero. Run it after changing src/scripts/ink-fields.js:
//
//   node tools/print-tiles.mjs
//
// If the tiles and the fields disagree, the page jumps when the canvas takes over.

import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import {
  EDGE_HEIGHT, EDGE_TILE, EVENING_HEIGHT, EVENING_WIDTH,
  blueLevel, edgeOffset, edgeSway, eveningColumn, eveningThreshold, eveningTone, isPaper
} from "../src/scripts/ink-fields.js";

const assets = new URL("../public/assets/", import.meta.url);

for (const [name, scale] of [["seam.png", 1], ["seam-2x.png", 2]]) {
  const width = EDGE_TILE * scale;
  const height = EDGE_HEIGHT * scale;
  const offsets = Array.from({ length: width }, (_, x) => edgeOffset(x / scale, 0));
  print(name, width, height, (x, y) => {
    const at = (y + 0.5) / height;
    return isPaper(at, offsets[x] * edgeSway(at), blueLevel(x, y));
  });
}

const columns = Array.from({ length: EVENING_WIDTH }, (_, x) => eveningColumn(x, 0));
print("evening.png", EVENING_WIDTH, EVENING_HEIGHT, (x, y) =>
  eveningTone(columns[x], (y + 0.5) / EVENING_HEIGHT) * 255 > eveningThreshold(x, y)
);

// A one-bit PNG with a transparent zero, which is all a mask needs.
function print(name, width, height, isInk) {
  const stride = Math.ceil(width / 8) + 1;
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isInk(x, y)) rows[y * stride + 1 + (x >> 3)] |= 128 >> (x & 7);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([1, 3, 0, 0, 0], 8);
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("PLTE", Buffer.from([255, 255, 255, 0, 0, 0])),
    chunk("tRNS", Buffer.from([0, 255])),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0))
  ]);
  writeFileSync(new URL(name, assets), png);
  console.log(name, `${width}x${height}`, `${png.length} bytes`);
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc(body), body.length + 4);
  return out;
}

function crc(bytes) {
  let value = ~0;
  for (const byte of bytes) {
    value ^= byte;
    for (let k = 0; k < 8; k++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  }
  return ~value >>> 0;
}
