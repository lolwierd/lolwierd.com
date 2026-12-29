// Prints the clouds of sky-cloud-field.js at 12 frames a second. They travel through a fixed
// dither, which never slides with them. Low cloud also lies in front of the far peaks, so
// there are two plates: one for the sky, and one for the land, where cloud has to print bright.

import { createCloudField } from './sky-cloud-field.js';
import { smoothstep, lerp, bayerThreshold, hash2, motionMedia, effects, terrainExposure } from './sky-shared.js';

const skyPlate = document.createElement('canvas');
const skyBrush = skyPlate.getContext('2d');
const landPlate = document.createElement('canvas');
const landBrush = landPlate.getContext('2d');
let landImage = null;
let landPixels = null;
let landDirty = null;

let lastFrame = 0;
let lastBuild = -Infinity;
let elapsed = 0;
let signature = '';

// CSS pixels to a cell of the density field.
const CELL = 2;
// Dots across a cell on the land plate, for the pitch of the terrain. Isolated two-pixel
// squares on dark rock look like lit LEDs.
const LAND_SPLIT = 2;
// Cloud on the range is thinned, so the ridge reads through it.
const LAND_DENSITY = 0.42;

// How much of the threshold is ordered. At 1 the clouds are a checkerboard at night, and
// at 0 they are television static.
const LATTICE = 0.88;

function threshold(x, y) {
  return bayerThreshold(x, y) * LATTICE + hash2(x, y, 9173) * (1 - LATTICE);
}

const field = createCloudField();

export function paintClouds(ctx, state, now) {
  const still = motionMedia.matches || effects.frozen;
  const dt = lastFrame && !still ? Math.min(250, now - lastFrame) / 1000 : 0;
  elapsed += dt;
  lastFrame = now;
  const sun = state.celestial.sun;
  const night = 1 - smoothstep(-12, -3, sun.altitude);
  const low = (1 - smoothstep(8, 32, sun.altitude)) * (1 - night);
  const high = 1 - night - low;
  const morning = sun.azimuth < 180;
  field.advance(dt, high);
  const w = Math.ceil(state.cssWidth / CELL);
  const h = Math.ceil(state.cssHeight / CELL);
  const scale = CELL * state.dpr;
  const key = [w, h, Math.round(sun.altitude), morning, document.documentElement.hasAttribute('data-sky-focus')].join(':');
  if (key !== signature || (!still && now - lastBuild >= 83)) {
    signature = key;
    lastBuild = now;
    if (skyPlate.width !== w || skyPlate.height !== h) {
      skyPlate.width = w;
      skyPlate.height = h;
      landPlate.width = w * LAND_SPLIT;
      landPlate.height = h * LAND_SPLIT;
      landImage = landBrush.createImageData(landPlate.width, landPlate.height);
      landPixels = new Uint32Array(landImage.data.buffer);
      landDirty = null;
    }
    skyBrush.clearRect(0, 0, w, h);

    // Only where the last deck was. Most builds have no cloud on the range at all.
    const landStride = w * LAND_SPLIT;
    const wasDirty = landDirty;
    if (wasDirty) {
      for (let sy = wasDirty.y0 * LAND_SPLIT; sy < wasDirty.y1 * LAND_SPLIT; sy++) {
        landPixels.fill(0, sy * landStride + wasDirty.x0 * LAND_SPLIT, sy * landStride + wasDirty.x1 * LAND_SPLIT);
      }
    }
    let lx0 = w;
    let ly0 = h;
    let lx1 = 0;
    let ly1 = 0;

    const light = morning ? [244, 237, 216] : [230, 173, 144];
    const rgb = [0, 1, 2].map(i => Math.round([247, 244, 228][i] * high + light[i] * low + [48, 60, 72][i] * night));
    skyBrush.fillStyle = `rgb(${rgb.join(',')})`;
    // Paper by day, and after dark the snow of the terrain ramp.
    const landInk = [0, 1, 2].map(i => Math.round(lerp(lerp([238, 233, 223][i], light[i], low), [198, 210, 219][i], night)));
    // RGBA bytes, so a little-endian word is ABGR.
    const landDot = ((255 << 24) | (landInk[2] << 16) | (landInk[1] << 8) | landInk[0]) >>> 0;

    for (const bank of field.clouds) {
      const centre = bank.x;
      const startX = Math.max(0, Math.floor((centre - bank.rx) * w));
      const endX = Math.min(w, Math.ceil((centre + bank.rx) * w));
      const centreY = (state.portrait ? 0.35 + bank.y * 0.5 : bank.y + low * 0.10) * state.cssHeight / CELL;
      const ry = bank.ry * (bank.kind === 'cumulus' ? 0.65 + high * 0.65 : 1) * state.cssHeight / CELL;
      const { smooth, fibre } = bank;
      const slope = bank.tilt * state.cssHeight / CELL;
      const wobble = 1 - smooth * 0.88;
      const base = 1 - smooth * 0.38;
      for (let x = startX; x < endX; x++) {
        const nx = (x / w - centre) / bank.rx;
        // The folds are in cloud-relative units, so a wide sheet needs more of them. Beyond
        // about twice as many they read as vertical bands.
        const grain = Math.min(2.2, bank.rx / 0.18);
        // Two slow waves beaten together and clipped at zero, which parts the body into
        // strands along its length.
        const strands = fibre
          ? 1 - fibre + fibre * Math.max(0, 0.34 + 1.15
              * Math.sin(nx * 6.1 + bank.seed)
              * Math.cos(nx * 2.7 + bank.seed * 0.6))
          : 1;
        const ruffle = (Math.sin(nx * 8 * grain + elapsed * 0.09 + bank.seed) * 0.19 + Math.sin(nx * 19 * grain - elapsed * 0.055) * 0.10) * wobble;
        const spine = centreY + slope * nx;
        const startY = Math.max(0, Math.floor(spine - ry * (1.3 + ruffle)));
        const endY = Math.min(h, Math.ceil(spine + ry * (1.3 - ruffle)));
        const heft = Math.max(0, 1 + bank.lean * nx);
        // A ridge at 0 would put the whole column on the land plate.
        const column = Math.min(state.width - 1, Math.max(0, Math.round(x * scale)));
        const ridge = state.skyline[column] || Infinity;
        // It stays behind the near slopes. On dark ground up close it looks like spilt salt.
        const front = Math.min(state.near[column], state.spur[column]);
        for (let y = startY; y < endY; y++) {
          const onLand = y * scale >= ridge;
          if (onLand && (!bank.settles || y * scale >= front)) continue;
          // A lens is domed on top and flat underneath, so its lower half is squashed.
          const drop = (y - spine) / ry + ruffle;
          const ny = drop > 0 ? drop / base : drop;
          const fill = Math.max(0, 1 - nx * nx - ny * ny);
          if (!fill) continue;
          const edge = smooth ? Math.min(1, fill * (1 + smooth * 0.45)) : fill;
          const folds = lerp(0.65 + 0.2 * Math.sin(nx * 13 + ny * 4 + elapsed * 0.07 + bank.seed), 0.8, smooth);
          const density = edge * folds * strands * heft * (0.86 - 0.34 * night) * bank.weight * (onLand ? LAND_DENSITY : 1);
          if (!onLand) {
            if (density > threshold(x, y)) skyBrush.fillRect(x, y, 1, 1);
            continue;
          }
          if (x < lx0) lx0 = x;
          if (x >= lx1) lx1 = x + 1;
          if (y < ly0) ly0 = y;
          if (y >= ly1) ly1 = y + 1;
          for (let sy = y * LAND_SPLIT, row = sy + LAND_SPLIT; sy < row; sy++) {
            for (let sx = x * LAND_SPLIT, col = sx + LAND_SPLIT; sx < col; sx++) {
              if (density > threshold(sx, sy)) landPixels[sy * landStride + sx] = landDot;
            }
          }
        }
      }
    }

    landDirty = lx1 > lx0 ? { x0: lx0, y0: ly0, x1: lx1, y1: ly1 } : null;
    if (wasDirty || landDirty) {
      // Upload what was wiped and what was drawn, and nothing else.
      const a = wasDirty || landDirty;
      const b = landDirty || wasDirty;
      const ux0 = Math.min(a.x0, b.x0);
      const uy0 = Math.min(a.y0, b.y0);
      const ux1 = Math.max(a.x1, b.x1);
      const uy1 = Math.max(a.y1, b.y1);
      landBrush.putImageData(landImage, 0, 0,
        ux0 * LAND_SPLIT, uy0 * LAND_SPLIT, (ux1 - ux0) * LAND_SPLIT, (uy1 - uy0) * LAND_SPLIT);
    }
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(skyPlate, 0, 0, w * scale, h * scale);
  if (landDirty) {
    ctx.globalAlpha = lerp(1, terrainExposure(state.celestial), night);
    ctx.drawImage(landPlate, 0, 0, w * scale, h * scale);
  }
  ctx.restore();
}

export function invalidateClouds() {
  signature = '';
}
