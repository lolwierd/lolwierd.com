// The clouds: where each one is and what it is like. sky-clouds.js prints them. A cloud
// keeps its identity until it has left the frame, and then another takes its place.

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

export function createCloudField(random = Math.random) {
  let serial = 0;

  function between(range) {
    return range[0] + random() * (range[1] - range[0]);
  }

  // Cumulus needs the sun. The rest come at any hour.
  function pickForm(daylight) {
    const roll = random();
    if (roll < 0.14) return 'lenticular';
    if (roll < 0.44 + daylight * 0.26) return 'cumulus';
    return random() < 0.55 ? 'cirrus' : 'bank';
  }

  function spawn(x, daylight = 1) {
    const kind = pickForm(daylight);
    const form = FORMS[kind];
    const rx = between(form.rx);
    // A heavy end and a slope. A long cloud that is symmetrical looks like a ruled line.
    const lean = (random() * 2 - 1) * 0.5;
    const tilt = (random() * 2 - 1) * (form.fibre ? 0.055 : 0.02);
    return { id: serial++, x: x ?? -rx - 0.08, rx, y: between(form.band),
      ry: between(form.ry), speed: between(form.speed),
      seed: random() * 100, kind, smooth: form.smooth, fibre: form.fibre,
      lean, tilt, weight: form.weight, settles: form.settles };
  }

  const clouds = Array.from({length:5}, (_, i) => spawn(-0.25 + i * 0.32));
  return {
    clouds,
    advance(seconds, daylight) {
      for (let i = 0; i < clouds.length; i++) {
        const cloud = clouds[i];
        cloud.x += seconds * cloud.speed;
        if (cloud.x - cloud.rx > 1.04) clouds[i] = spawn(undefined, daylight);
      }
    }
  };
}
