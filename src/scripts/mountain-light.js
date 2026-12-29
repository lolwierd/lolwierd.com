// A patch of light on one part of the range, with the rest in shade. sky-v3 draws it,
// peaks.js moves it.

import { effects, lerp, motionMedia, smoothstep } from "./sky-shared.js";

const TRAVEL = 1100; // ms

let from = null;
let to = null;
let began = null;
let shown = null;

// `spot` is an ellipse in the photograph's pixels, { x, y, rx, ry }, or null for none.
// Its `lift`, 0 to 1, brightens dark ground at night.
export function lightOn(spot) {
  if (!spot && !shown) return;
  to = spot ? { ...spot, strength: 1 } : { ...shown, strength: 0 };
  from = shown || { ...spot, strength: 0 };
  began = null;
}

export function lightAt(now) {
  if (!to) return null;
  began ??= now;
  const t = motionMedia.matches || effects.frozen ? 1 : smoothstep(0, TRAVEL, now - began);
  shown = {};
  for (const key in to) shown[key] = lerp(from[key], to[key], t);
  if (t === 1 && !to.strength) to = shown = null;
  return shown;
}
