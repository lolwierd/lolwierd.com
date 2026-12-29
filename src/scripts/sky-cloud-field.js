// The clouds: where each one is and what it is like. sky-clouds.js prints them. A cloud
// keeps its identity until it has left the frame, and then another takes its place.

import { randomBetween } from './sky-shared.js';

// band is a range of centres and ry of half-heights, in heights of the hero. rx is
// half-widths in widths of it, and speed is widths a second. smooth goes from 0, ragged,
// to 1, a lens. fibre is how far the body parts into strands. weight is how solid it
// prints. A form that settles may lie below the skyline, in front of the range.
const FORMS = {
  cirrus:     { band: [0.06, 0.17], rx: [0.20, 0.42], ry: [0.014, 0.028], speed: [0.020, 0.034], smooth: 0.35, fibre: 1,    weight: 0.85, settles: false },
  cumulus:    { band: [0.15, 0.33], rx: [0.09, 0.20], ry: [0.035, 0.070], speed: [0.008, 0.016], smooth: 0,    fibre: 0,    weight: 1,    settles: false },
  lenticular: { band: [0.27, 0.42], rx: [0.07, 0.14], ry: [0.021, 0.035], speed: [0.002, 0.005], smooth: 1,    fibre: 0,    weight: 1,    settles: true },
  bank:       { band: [0.42, 0.62], rx: [0.20, 0.40], ry: [0.018, 0.040], speed: [0.006, 0.013], smooth: 0.18, fibre: 0.45, weight: 0.9,  settles: true }
};

// Cumulus needs the sun. The rest come at any hour.
function pickForm(daylight) {
  const roll = Math.random();
  if (roll < 0.14) return 'lenticular';
  if (roll < 0.44 + daylight * 0.26) return 'cumulus';
  return Math.random() < 0.55 ? 'cirrus' : 'bank';
}

// Without an x it starts just out of the frame.
function spawn(daylight, x) {
  const kind = pickForm(daylight);
  const form = FORMS[kind];
  const rx = randomBetween(...form.rx);
  return {
    kind,
    x: x ?? -rx - 0.08,
    rx,
    // A heavy end and a slope. A long cloud that is symmetrical looks like a ruled line.
    lean: randomBetween(-0.5, 0.5),
    tilt: (Math.random() * 2 - 1) * (form.fibre ? 0.055 : 0.02),
    y: randomBetween(...form.band),
    ry: randomBetween(...form.ry),
    speed: randomBetween(...form.speed),
    seed: Math.random() * 100,
    smooth: form.smooth,
    fibre: form.fibre,
    weight: form.weight,
    settles: form.settles
  };
}

export function createCloudField() {
  const clouds = Array.from({ length: 5 }, (_, i) => spawn(1, -0.25 + i * 0.32));
  return {
    clouds,
    advance(seconds, daylight) {
      for (let i = 0; i < clouds.length; i++) {
        const cloud = clouds[i];
        cloud.x += seconds * cloud.speed;
        if (cloud.x - cloud.rx > 1.04) clouds[i] = spawn(daylight);
      }
    }
  };
}
