// The numbers behind the ink edge, shared by the shader in ink-edge.js and the still
// version printed by tools/print-tiles.mjs.

export const TILE = 960;
export const HEIGHT = 64;

// The front is a sum of sines that repeats every TILE pixels. Half run backwards, so it
// changes shape in place instead of sliding. [frequency, amplitude, phase, speed]
export const WAVES = [
  [2, 0.867, 2.86, 0.24],
  [3, 0.694, 2.29, -0.4],
  [5, 0.524, 4.59, 0.56],
  [7, 0.435, 2.47, -0.73],
  [11, 0.339, 1.44, 0.89],
  [17, 0.267, 0.53, -1.05],
  [23, 0.226, 1.89, 1.21],
  [37, 0.174, 4.97, -1.38],
  [53, 0.143, 3.85, 1.54],
  [71, 0.122, 2.78, -1.7]
];

// 64 levels of blue noise, NOISE dots square, one base64 digit a dot.
export const NOISE = 64;
const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export const LEVELS = Uint8Array.from(
  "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",
  (digit) => DIGITS.indexOf(digit)
);
