// The two pieces of printed tone that live outside the hero: the ragged edge where
// the range runs out of ink, and the evening the screenshot stands on.
//
// Only the arithmetic is here, with no DOM in it, because it is run twice. The
// still tiles in public/assets are these functions at time zero, printed to PNG by
// tools/print-tiles.mjs. living-ink.js runs them forward from zero, on the graphics
// card, from the same wave tables: the shaders in ink-gl.js are these functions in
// the other language. Change one and change the other.
// So the page is finished before any script arrives, reduced motion keeps exactly
// that picture, and when the canvas takes over there is nothing to see happen.
//
// In both, the threshold under each dot never changes and the tone above it does.
// A dot flips only when the tone crosses it. That is why the edge can move without
// the grain swimming, and why it is a threshold tile and not the error diffusion
// the terrain uses: diffused error depends on every dot before it, so nudging one
// end of a row reshuffles the other.

import { bayerThreshold, clamp, hash2, smoothstep } from "./dither-math.js";

// Blue noise, 64 by 64, six bits a cell. Void and cluster. It scatters the way
// diffused dots scatter, with none of the lattice an ordered tile would show.
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BLUE_NOISE =
  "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";

export const NOISE = 64;
const LEVELS = 64;
const threshold = Uint8Array.from(BLUE_NOISE, (letter) => ALPHABET.indexOf(letter));

export function blueLevel(x, y) {
  return threshold[(y & (NOISE - 1)) * NOISE + (x & (NOISE - 1))];
}

// A sum of sines that repeats every TILE pixels. Each wave runs at its own speed
// and half of them run backwards, so the line keeps changing shape and never slides
// along as one piece, which would read as a picture being dragged.
function waves(frequencies, seed, slowest, fastest) {
  const list = frequencies.map((frequency, i) => ({
    frequency,
    amplitude: Math.pow(frequency, -0.55),
    phase: hash2(frequency, i, seed) * Math.PI * 2,
    speed: (i % 2 ? -1 : 1) * (slowest + (fastest - slowest) * (i / Math.max(1, frequencies.length - 1)))
  }));
  const power = Math.sqrt(list.reduce((sum, w) => sum + (w.amplitude * w.amplitude) / 2, 0));
  return {
    list: list.map((w) => ({ ...w, amplitude: w.amplitude / power })),
    at(turn, seconds) {
      let value = 0;
      for (const w of this.list) {
        value += w.amplitude * Math.sin(w.frequency * turn + w.phase + w.speed * seconds);
      }
      return value;
    }
  };
}

// --- the edge -------------------------------------------------------------

export const EDGE_TILE = 960;
export const EDGE_HEIGHT = 64;

export const front = waves([2, 3, 5, 7, 11, 17, 23, 37, 53, 71], 11, 0.24, 1.7);

export const EDGE_REACH = 0.1;

// How far the front sits from its mean at x, as a fraction of the tile's height.
export function edgeOffset(x, seconds) {
  return front.at((x / EDGE_TILE) * Math.PI * 2, seconds) * EDGE_REACH;
}

// Tone of the paper from the top of the tile to the foot, before the front bends it.
// It eases out at both ends and is finished with ink well before the last row. Ink
// that lasts to the foot stops there in a ruled line, and the ruled line is what the
// eye finds; ink that gives out where the front is still free to bend is ragged.
function paperTone(t) {
  return smoothstep(0, 1, Math.pow(t / 0.87, 1.35));
}

// The same curve backwards: for each threshold, the height at which paper wins.
// It turns every dot on every frame into one multiply and one comparison.
const paperAt = Float32Array.from({ length: LEVELS }, (_, level) => {
  const wanted = (level + 0.5) / LEVELS;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 30; i++) {
    const middle = (low + high) / 2;
    if (paperTone(middle) > wanted) high = middle;
    else low = middle;
  }
  return high;
});

// The front swings freely in the middle of the tile and is pinned at both ends, so
// it can never tear a hole in the top or run off the foot.
export function edgeSway(height) {
  return Math.sin(Math.PI * height);
}

export function isPaper(height, bend, level) {
  return height + bend > paperAt[level];
}

// --- the evening ----------------------------------------------------------

export const EVENING_WIDTH = 480;
export const EVENING_HEIGHT = 320;

export const horizon = waves([1, 2, 3], 4, 0.13, 0.34);
export const bank = waves([2, 3, 5], 9, 0.18, 0.45);
export const body = waves([2, 5, 7], 23, 0.25, 0.55);

// Per column, because nothing in it depends on the row.
export function eveningColumn(x, seconds) {
  const turn = (x / EVENING_WIDTH) * Math.PI * 2;
  return {
    horizon: horizon.at(turn, seconds) * 0.07,
    bank: 0.42 - bank.at(turn, seconds) * 0.05,
    weight: 0.13 * clamp(1 + 0.75 * body.at(turn, seconds), 0.1, 2.2)
  };
}

export function eveningTone(column, height) {
  const sky = Math.pow(clamp((height + column.horizon * (1 - height) - 0.1) / 0.9, 0, 1), 1.25) * 0.62;
  const away = (height - column.bank) / 0.09;
  return Math.min(0.72, sky + column.weight * Math.exp(-away * away));
}

// The sky's own ordered dither, with the eighth of noise the clouds have in it. In
// 255ths, because that is what a texture holds and both printers have to agree.
export function eveningThreshold(x, y) {
  return Math.round((bayerThreshold(x, y) * 0.875 + ((blueLevel(x, y) + 0.5) / LEVELS) * 0.125) * 255);
}
