// The daytime range, printed in the photograph's colours. Two ridges traced from it
// divide the land into three depths, each with its own light and haze. DESIGN.md has
// the reasoning.

import { bayerThreshold, clamp, flickerOffset, smoothstep } from "./sky-shared.js";

const INKS = [
  // snow into shade
  "#f3f0e8", "#dbe3e6", "#bccdd8", "#96afc3", "#6e8ca8", "#4c6885", "#33475f", "#212c3a",
  // rock, earth and dry grass
  "#231e1c", "#40312a", "#66483a", "#8f5a32", "#b97f42", "#d9b47c",
  // scree, and the air
  "#857f7a", "#b1aaa0", "#6b6173", "#a7b4bd", "#7f909e"
];

// The far peaks, from shade to sunlit snow.
const FAR_INKS = ["#31415e", "#597294", "#90a4be", "#d5d1d2", "#f7e8d5"];

const toRgb = (ink) => [1, 3, 5].map((at) => parseInt(ink.slice(at, at + 2), 16));
const RGB = INKS.map(toRgb);
const FAR = FAR_INKS.map(toRgb);
const AIR = [203, 211, 217];

// For every colour at five bits a channel: the nearest ink, the runner-up, and whether
// it was close.
let lookup = null;

function inkTables() {
  if (lookup) return lookup;
  const first = new Uint8Array(32768);
  const second = new Uint8Array(32768);
  const close = new Uint8Array(32768);
  for (let i = 0; i < first.length; i++) {
    const r = ((i >> 10) & 31) * 8 + 4;
    const g = ((i >> 5) & 31) * 8 + 4;
    const b = (i & 31) * 8 + 4;
    let best = Infinity;
    let next = Infinity;
    for (let k = 0; k < RGB.length; k++) {
      const mean = (r + RGB[k][0]) / 2;
      const dr = r - RGB[k][0];
      const dg = g - RGB[k][1];
      const db = b - RGB[k][2];
      const far = (2 + mean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - mean) / 256) * db * db;
      if (far < best) {
        next = best;
        second[i] = first[i];
        best = far;
        first[i] = k;
      } else if (far < next) {
        next = far;
        second[i] = k;
      }
    }
    close[i] = next < best * 1.35 ? 1 : 0;
  }
  lookup = { first, second, close };
  return lookup;
}

// Everything that depends only on brightness, worked out once for 512 of them. There are
// millions of dots.
const STEPS = 511;

function exposure(lift, sun) {
  const curve = { light: [], gain: [], lit: [], shade: [], clear: [] };
  for (const name in curve) curve[name] = new Float32Array(STEPS + 1);
  for (let i = 0; i <= STEPS; i++) {
    const l = Math.max(i / STEPS, 0.004);
    const light = Math.pow(l, lift);
    curve.light[i] = light * 255;
    curve.gain[i] = light / Math.max(l, 0.03);
    curve.lit[i] = smoothstep(0.34, 0.75, light) * sun;
    curve.shade[i] = 1 - smoothstep(0.1, 0.36, light);
    curve.clear[i] = 1 - 0.72 * smoothstep(0.45, 0.95, light);
  }
  return curve;
}

// How quickly the haze behind a ridge thins with height above it.
function fade(reach) {
  return Float32Array.from({ length: Math.ceil(reach * 6) }, (_, d) => Math.exp(-d / reach));
}

// The near ground is close to plain ink, so that the colour is in the distance. form: how
// far to push light and dark apart locally. warm, cool: saturation of each.
const NEAR = { ...exposure(0.82, 0.35), form: 0.36, warm: 0.6, cool: 0.2 };
const ACROSS = { ...exposure(0.7, 0.45), form: 0.8, warm: 0.7, cool: 0.35 };

// Fills `image` and returns the dots that were a close call between two inks. `dot` is the
// size of the far peaks' dots.
export function printRange({ pixels, width, height, skyline, near, spur, image, dot, budget }) {
  const { first, second, close } = inkTables();
  const out = image.data;
  const around = neighbourhood(pixels, width, height);
  const stride = (width + 4) * 3;
  // Atkinson reaches two rows down, so three rows of error is all it needs.
  let here = new Float32Array(stride);
  let below = new Float32Array(stride);
  let beyond = new Float32Array(stride);
  const loose = [];
  const behindNear = fade(height * 0.045);
  const far = farPeaks({ pixels, width, height, skyline, near, spur, around, dot });
  const depth = height * 0.34;

  for (let y = 0; y < height; y++) {
    const peak = far.row(y);
    const ground = around.row(y);
    for (let x = 0; x < width; x++) {
      if (y < skyline[x]) continue;
      const p = (y * width + x) * 4;
      if (y < near[x] && y < spur[x]) {
        const ink = peak(x);
        out[p] = ink[0];
        out[p + 1] = ink[1];
        out[p + 2] = ink[2];
        out[p + 3] = 255;
        continue;
      }

      const r = pixels[p];
      const g = pixels[p + 1];
      const b = pixels[p + 2];
      const raw = 0.3 * r + 0.59 * g + 0.11 * b;

      let land = NEAR;
      let air = 0;
      if (y < near[x]) {
        land = ACROSS;
        const down = (y - spur[x]) / depth;
        air = 0.05 + (down < 1 ? 0.2 * (1 - down) * (1 - down) : 0) + 0.2 * (behindNear[near[x] - y] || 0);
      }

      let at = ((raw + (raw - ground(x)) * land.form) * STEPS / 255) | 0;
      at = at < 0 ? 0 : at > STEPS ? STEPS : at;
      const light = land.light[at];
      const chroma = land.gain[at] * (r > b ? land.warm : land.cool);
      const lit = land.lit[at];
      const shade = land.shade[at];
      const haze = air * land.clear[at];

      let red = light + (r - raw) * chroma + 20 * lit - 3 * shade;
      let green = light + (g - raw) * chroma + 7 * lit;
      let blue = light + (b - raw) * chroma - 16 * lit + 9 * shade;
      const e = (x + 2) * 3;
      red += (AIR[0] - red) * haze + here[e];
      green += (AIR[1] - green) * haze + here[e + 1];
      blue += (AIR[2] - blue) * haze + here[e + 2];
      red = red < 0 ? 0 : red > 255 ? 255 : red;
      green = green < 0 ? 0 : green > 255 ? 255 : green;
      blue = blue < 0 ? 0 : blue > 255 ? 255 : blue;

      const key = ((red >> 3) << 10) | ((green >> 3) << 5) | (blue >> 3);
      const ink = RGB[first[key]];
      out[p] = ink[0];
      out[p + 1] = ink[1];
      out[p + 2] = ink[2];
      out[p + 3] = 255;
      if (close[key]) loose.push(y * width + x, second[key]);

      const er = (red - ink[0]) / 8;
      const eg = (green - ink[1]) / 8;
      const eb = (blue - ink[2]) / 8;
      here[e + 3] += er; here[e + 4] += eg; here[e + 5] += eb;
      here[e + 6] += er; here[e + 7] += eg; here[e + 8] += eb;
      below[e - 3] += er; below[e - 2] += eg; below[e - 1] += eb;
      below[e] += er; below[e + 1] += eg; below[e + 2] += eb;
      below[e + 3] += er; below[e + 4] += eg; below[e + 5] += eb;
      beyond[e] += er; beyond[e + 1] += eg; beyond[e + 2] += eb;
    }
    const spent = here;
    here = below;
    below = beyond;
    beyond = spent.fill(0);
  }

  const step = Math.max(1, Math.ceil(loose.length / 2 / budget));
  const count = Math.floor(loose.length / 2 / step);
  const shimmer = { cells: new Int32Array(count), inks: new Uint8Array(count) };
  for (let k = 0; k < count; k++) {
    shimmer.cells[k] = loose[k * step * 2];
    shimmer.inks[k] = loose[k * step * 2 + 1];
  }
  return shimmer;
}

// The far peaks are printed the way the sky is, in ordered dots of its kind. In the finer
// print of the near ground they came out as flat patches and looked cut out.
function farPeaks({ pixels, width, height, skyline, near, spur, around, dot }) {
  const inks = new Array(Math.ceil(width / dot));
  const haze = fade(height * 0.075);
  const read = (x) => inks[(x / dot) | 0];
  let done = -1;

  return {
    row(y) {
      const cy = Math.floor(y / dot);
      if (cy === done) return read;
      done = cy;
      const ground = around.row(y);
      for (let cx = 0; cx < inks.length; cx++) {
        const x = Math.min(cx * dot, width - 1);
        let ridge = height;
        let foot = 0;
        for (let i = x; i < Math.min(x + dot, width); i++) {
          ridge = Math.min(ridge, skyline[i]);
          foot = Math.max(foot, Math.min(near[i], spur[i]));
        }
        if (y + dot <= ridge || y >= foot) continue;

        // The photograph's sky shows in the first pixels under the ridge, so read below them.
        const top = Math.max(cy * dot, ridge + 2 * dot);
        let sum = 0;
        for (let j = 0; j < dot; j++) {
          for (let i = 0; i < dot; i++) {
            const p = (Math.min(top + j, height - 1) * width + Math.min(x + i, width - 1)) * 4;
            sum += 0.3 * pixels[p] + 0.59 * pixels[p + 1] + 0.11 * pixels[p + 2];
          }
        }
        const raw = sum / (dot * dot);
        const light = Math.pow(clamp((raw + (raw - ground(x)) * 0.78) / 255, 0.002, 1), 0.84);
        const air = 0.13 + 0.2 * (haze[Math.max(0, foot - y)] || 0);
        const tone = light + (0.6 - light) * air * (1 - 0.72 * smoothstep(0.45, 0.95, light));
        const at = tone * (FAR.length - 1);
        inks[cx] = FAR[Math.min(FAR.length - 1, Math.floor(at) + (at % 1 > bayerThreshold(cx, cy) ? 1 : 0))];
      }
      return read;
    }
  };
}

// Those dots take their second ink now and then. The first is already baked, so only the
// ones showing their second are drawn.
export function drawShimmer(ctx, { cells, inks }, width, now) {
  const paths = new Map();
  for (let i = 0; i < cells.length; i++) {
    if (flickerOffset(cells[i] * 0.0137, now, 1) < 0.24) continue;
    if (!paths.has(inks[i])) paths.set(inks[i], new Path2D());
    paths.get(inks[i]).rect(cells[i] % width, Math.floor(cells[i] / width), 1, 1);
  }
  for (const [ink, path] of paths) {
    ctx.fillStyle = INKS[ink];
    ctx.fill(path);
  }
}

// Local average brightness, from a coarse grid.
function neighbourhood(pixels, width, height) {
  const cell = Math.max(8, Math.round(width / 60));
  const w = Math.ceil(width / cell) + 1;
  const h = Math.ceil(height / cell) + 1;
  const sum = new Float32Array(w * h);
  const seen = new Float32Array(w * h);
  for (let y = 0; y < height; y += 3) {
    for (let x = 0; x < width; x += 3) {
      const p = (y * width + x) * 4;
      const c = Math.floor(y / cell) * w + Math.floor(x / cell);
      sum[c] += 0.3 * pixels[p] + 0.59 * pixels[p + 1] + 0.11 * pixels[p + 2];
      seen[c]++;
    }
  }
  for (let c = 0; c < sum.length; c++) sum[c] = seen[c] ? sum[c] / seen[c] : 0;

  const line = new Float32Array(w);
  const read = (x) => {
    const u = clamp(x / cell - 0.5, 0, w - 2);
    const a = u | 0;
    return line[a] + (line[a + 1] - line[a]) * (u - a);
  };
  return {
    row(y) {
      const v = clamp(y / cell - 0.5, 0, h - 2);
      const b = v | 0;
      for (let a = 0; a < w; a++) line[a] = sum[b * w + a] + (sum[(b + 1) * w + a] - sum[b * w + a]) * (v - b);
      return read;
    }
  };
}
