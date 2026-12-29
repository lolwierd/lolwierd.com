// What twilight-sky.js draws over its cached sky: the moon, the constellations, the rings
// around whatever is pointed at, and the extras that take a typed word.

import { clamp, smoothstep, hashUnit, hash2, bayerThreshold, flickerOffset, effects } from "./sky-shared.js";

var flakes = null;
var flakeKey = "";

export function drawSnow(ctx, state, now) {
  var key = state.width + "x" + state.height;
  if (!flakes || flakeKey !== key) {
    flakeKey = key;
    flakes = [];
    var count = state.portrait ? 190 : 380;
    for (var i = 0; i < count; i++) {
      flakes.push({
        x: hashUnit(i * 3.7) * state.width,
        y: hashUnit(i * 8.1) * state.height,
        // 1 is nearest.
        depth: 0.35 + hashUnit(i * 1.9) * 0.65,
        sway: (6 + hashUnit(i * 5.3) * 22) * state.dpr,
        period: 3200 + hashUnit(i * 6.7) * 5200,
        phase: hashUnit(i * 2.3) * Math.PI * 2
      });
    }
  }

  var core = Math.max(1, Math.round(state.dpr));
  ctx.fillStyle = state.dark ? "#e4dac8" : "#5a5954";

  for (var f = 0; f < flakes.length; f++) {
    var flake = flakes[f];
    var fall = (flake.y + now * 0.034 * flake.depth * state.dpr) % state.height;
    var x = Math.round(flake.x + Math.sin(now / flake.period + flake.phase) * flake.sway);
    var y = Math.round(fall);
    if (x < 0 || x >= state.width) continue;

    ctx.globalAlpha = 0.12 + flake.depth * 0.34;
    var size = flake.depth > 0.8 ? core * 2 : core;
    ctx.fillRect(x, y, size, size);
  }
  ctx.globalAlpha = 1;
}

// Right ascension in hours, declination in degrees.
var STARS = {
  dubhe: [11.062, 61.75], merak: [11.031, 56.38], phecda: [11.897, 53.69],
  megrez: [12.257, 57.03], alioth: [12.900, 55.96], mizar: [13.399, 54.93],
  alkaid: [13.792, 49.31],

  betelgeuse: [5.919, 7.41], bellatrix: [5.418, 6.35], alnitak: [5.679, -1.94],
  alnilam: [5.604, -1.20], mintaka: [5.533, -0.30], saiph: [5.796, -9.67],
  rigel: [5.242, -8.20],

  schedar: [0.675, 56.54], caph: [0.153, 59.15], gamcas: [0.945, 60.72],
  ruchbah: [1.430, 60.24], segin: [1.906, 63.67],

  antares: [16.490, -26.43], graffias: [16.090, -19.81], dschubba: [16.005, -22.62],
  sargas: [17.622, -42.998], shaula: [17.560, -37.104], lesath: [17.513, -37.296],
  girtab: [17.708, -39.03],

  deneb: [20.690, 45.28], sadr: [20.370, 40.257], gienah: [20.770, 33.97],
  delcyg: [19.750, 45.13], albireo: [19.512, 27.96],

  regulus: [10.139, 11.97], denebola: [11.818, 14.57], algieba: [10.333, 19.84],
  zosma: [11.235, 20.52], adhafera: [10.278, 23.42]
};

var FIGURES = [
  {
    id: "ursa-major", name: "ursa major", gloss: "the great bear",
    ref: "https://en.wikipedia.org/wiki/Ursa_Major",
    lines: [["dubhe", "merak", "phecda", "megrez", "dubhe"], ["megrez", "alioth", "mizar", "alkaid"]]
  },
  {
    id: "orion", name: "orion", gloss: "the hunter",
    ref: "https://en.wikipedia.org/wiki/Orion_(constellation)",
    lines: [["betelgeuse", "bellatrix", "mintaka", "alnilam", "alnitak", "betelgeuse"],
            ["alnitak", "saiph"], ["mintaka", "rigel"]]
  },
  {
    id: "cassiopeia", name: "cassiopeia", gloss: "the seated queen",
    ref: "https://en.wikipedia.org/wiki/Cassiopeia_(constellation)",
    lines: [["caph", "schedar", "gamcas", "ruchbah", "segin"]]
  },
  {
    id: "scorpius", name: "scorpius", gloss: "the scorpion",
    ref: "https://en.wikipedia.org/wiki/Scorpius",
    lines: [["graffias", "dschubba", "antares", "sargas", "shaula", "lesath", "girtab"]]
  },
  {
    id: "cygnus", name: "cygnus", gloss: "the swan",
    ref: "https://en.wikipedia.org/wiki/Cygnus_(constellation)",
    lines: [["deneb", "sadr", "albireo"], ["delcyg", "sadr", "gienah"]]
  },
  {
    id: "leo", name: "leo", gloss: "the lion",
    ref: "https://en.wikipedia.org/wiki/Leo_(constellation)",
    lines: [["regulus", "algieba", "adhafera", "zosma", "denebola", "regulus"]]
  }
];

var RAD = Math.PI / 180;
var LAT = 22.3072;
var LON = 73.1812;

function localSiderealDegrees(date) {
  var d = date.valueOf() / 86400000 - 10957.5;
  return (((18.697374558 + 24.06570982441908 * d) % 24) * 15 + LON + 360) % 360;
}

// Equatorial to horizontal, in degrees.
function altAz(raHours, decDegrees, lst) {
  var ha = (lst - raHours * 15) * RAD;
  var dec = decDegrees * RAD;
  var lat = LAT * RAD;
  var sinAlt = Math.sin(dec) * Math.sin(lat) + Math.cos(dec) * Math.cos(lat) * Math.cos(ha);
  var alt = Math.asin(clamp(sinAlt, -1, 1));
  var az = Math.atan2(
    Math.sin(ha),
    Math.cos(ha) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)
  );
  return { alt: alt / RAD, az: ((az / RAD + 180) % 360 + 360) % 360 };
}

// The frame looks due south. East and west are where the sun rises and sets, and anything
// behind the camera is left out.
var VIEW_BEARING = 180;
var VIEW_EAST_X = 0.13;
var VIEW_WEST_X = 0.87;
var VIEW_HALF = 105;

function project(pos, state) {
  var offset = pos.az - VIEW_BEARING;
  if (offset > 180) offset -= 360;
  if (offset < -180) offset += 360;

  var quarter = (VIEW_WEST_X - VIEW_EAST_X) / 2;
  return {
    x: (0.5 + (offset / 90) * quarter) * state.width,
    y: state.height * (0.52 - clamp(pos.alt, 0, 90) / 90 * 0.46),
    up: pos.alt > 1 && Math.abs(offset) <= VIEW_HALF
  };
}

// For the readout, in CSS pixels.
export var figureHits = [];

export function drawConstellations(ctx, state, date, highlight, hovered) {
  var lst = localSiderealDegrees(date);
  var points = {};
  for (var name in STARS) {
    points[name] = project(altAz(STARS[name][0], STARS[name][1], lst), state);
  }

  var core = Math.max(1, Math.round(state.dpr));
  var scale = state.dpr;
  figureHits = [];
  ctx.save();

  for (var f = 0; f < FIGURES.length; f++) {
    var figure = FIGURES[f];
    var isHovered = hovered === figure.id;
    // Faint enough to be found rather than seen.
    var lineAlpha = isHovered ? 0.5 : highlight ? 0.26 : 0.1;
    var starAlpha = isHovered ? 1 : highlight ? 0.8 : 0.5;

    ctx.strokeStyle = "#8f9bb3";
    ctx.lineWidth = Math.max(1, state.dpr * (isHovered ? 0.9 : 0.7));
    ctx.globalAlpha = lineAlpha;

    var seen = {};
    var pts = [];

    for (var g = 0; g < figure.lines.length; g++) {
      var run = figure.lines[g];
      for (var i = 0; i < run.length - 1; i++) {
        var a = points[run[i]];
        var b = points[run[i + 1]];
        if (!a || !b || !a.up || !b.up) continue;
        if (a.y >= state.skyline[clamp(Math.round(a.x), 0, state.width - 1)]) continue;
        if (b.y >= state.skyline[clamp(Math.round(b.x), 0, state.width - 1)]) continue;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        seen[run[i]] = a; seen[run[i + 1]] = b;
      }
    }

    ctx.globalAlpha = starAlpha;
    ctx.fillStyle = "#eee6d8";
    for (var key in seen) {
      var p = seen[key];
      var sx = Math.round(p.x), sy = Math.round(p.y);
      if (sx < 0 || sx >= state.width) continue;
      ctx.fillRect(sx - core, sy, core * 3, core);
      ctx.fillRect(sx, sy - core, core, core * 3);
      pts.push(sx / scale, sy / scale);
    }

    // Its stars, not a box around them: Scorpius is a third of the sky wide.
    if (pts.length) {
      figureHits.push({
        id: figure.id, name: figure.name, gloss: figure.gloss, ref: figure.ref, pts: pts
      });
    }
  }

  ctx.restore();
}

export var PULSE_MS = 620;

// A dithered rim around the body under the pointer. Narrow and dense, or it is lost in
// the sun's corona.
export function drawBodyHalo(ctx, state, body, ink, strength, now) {
  if (!body || strength <= 0.01) return;
  var core = Math.max(1, Math.round(state.dpr));
  var inner = body.r * 1.02;
  var outer = body.r * (1.02 + 0.16 * strength);
  var step = core;

  ctx.save();
  ctx.fillStyle = ink;
  for (var y = Math.floor(body.y - outer); y <= body.y + outer; y += step) {
    for (var x = Math.floor(body.x - outer); x <= body.x + outer; x += step) {
      if (x < 0 || x >= state.width || y < 0 || y >= state.skyline[clamp(Math.round(x), 0, state.width - 1)]) continue;
      var dx = x - body.x;
      var dy = y - body.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d < inner || d > outer) continue;
      var band = 1 - (d - inner) / Math.max(1, outer - inner);
      if (hashUnit(x * 0.31 + y * 0.57 + Math.floor(now / 220)) > 0.35 + band * 0.55) continue;
      ctx.globalAlpha = clamp((0.45 + band * 0.5) * strength, 0, 0.95);
      ctx.fillRect(x, y, core, core);
    }
  }
  ctx.restore();
}

// A ring travelling outward once, on a click. False once it is over.
export function drawBodyPulse(ctx, state, body, ink, pulse, now) {
  if (!body || !pulse) return false;
  var t = (now - pulse.start) / PULSE_MS;
  if (t < 0 || t > 1) return false;

  var core = Math.max(1, Math.round(state.dpr));
  var radius = body.r * (1.1 + t * 1.5);
  var fade = 1 - t;

  ctx.save();
  ctx.fillStyle = ink;
  var steps = Math.max(48, Math.round(radius * 1.6));
  for (var i = 0; i < steps; i++) {
    var angle = (i / steps) * Math.PI * 2;
    var x = Math.round(body.x + Math.cos(angle) * radius);
    var y = Math.round(body.y + Math.sin(angle) * radius);
    if (x < 0 || x >= state.width || y < 0 || y >= state.skyline[clamp(x, 0, state.width - 1)]) continue;
    if (hashUnit(i * 1.7 + Math.floor(now / 90)) > 0.72) continue;
    ctx.globalAlpha = clamp(fade * 0.75, 0, 0.8);
    ctx.fillRect(x, y, core, core);
  }
  ctx.restore();
  return true;
}

// The skyline that everything else is measured from.
export function drawRidge(ctx, state) {
  var skyline = state.skyline;
  if (!skyline) return;
  var accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#9d4429";

  ctx.save();
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(1, state.dpr);
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  var started = false;
  for (var x = 0; x < state.width; x++) {
    var y = skyline[x];
    if (y <= 0 || y >= state.height) continue;
    if (!started) { ctx.moveTo(x, y); started = true; }
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}

var MOON_BAND = 0.11;
var MOON_AMP = 0.12;

export function buildMoon(state) {
  var moon = state.celestial && state.celestial.moon;
  if (!moon || !moon.visible) return null;

  var dpr = state.dpr;
  var core = Math.max(1, Math.round(dpr));
  var radius = Math.round((state.portrait ? 20 : 27) * dpr);
  var x = moon.x;
  var y = moon.y;

  var cos = Math.cos(moon.limbAngle);
  var sin = Math.sin(moon.limbAngle);
  var seed = state.width * 47 + state.height * 61 + 4409;

  // Not drawn in full daylight, when it is only a smudge behind the text.
  var reveal = 1 - smoothstep(-4, 4, state.celestial.sun.altitude);
  if (reveal < 0.03) return null;
  var strength = 0.45 + reveal * 0.55;
  var discStrength = strength;

  var solid = [];
  var marginal = [];

  for (var dy = -radius; dy <= radius; dy += core) {
    for (var dx = -radius; dx <= radius; dx += core) {
      var distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > radius) continue;

      // Turned, so the crescent points the way it does at this hour.
      var rx = dx * cos - dy * sin;
      var ry = dx * sin + dy * cos;
      var rowHalf = Math.sqrt(Math.max(0, radius * radius - ry * ry));
      var terminator = rowHalf * (1 - 2 * moon.fraction);
      var lit = moon.waxing ? rx >= terminator : rx <= -terminator;
      if (!lit) continue;

      var px = Math.round(x + dx);
      var py = Math.round(y + dy);
      if (px < 0 || px >= state.width || py < 0 || py >= state.skyline[px]) continue;

      var edge = smoothstep(radius * 0.84, radius, distance);
      var density = 1 - edge * 0.76;
      if (hash2(dx, dy, seed) < 0.035 + edge * 0.08) continue;

      var alpha = (0.66 + (1 - edge) * 0.24) * discStrength;
      var bayer = bayerThreshold(px / core, py / core);
      var margin = density >= 0.98 ? 1 : density - bayer;

      if (margin > MOON_BAND) solid.push(px, py, alpha);
      else if (margin > -MOON_BAND) {
        marginal.push({ x: px, y: py, a: alpha, d: density, b: bayer, s: hashUnit(px * 0.29 + py * 0.53) });
      }
    }
  }

  // Motes around the limb, brighter on the lit side.
  var aura = [];
  var rays = state.portrait ? 68 : 92;
  for (var ray = 0; ray < rays; ray++) {
    var angle = (ray / rays) * Math.PI * 2;
    var ux = Math.cos(angle);
    var uy = Math.sin(angle);
    var ex = ux * radius * 0.94;
    var ey = uy * radius * 0.94;
    var rotX = ex * cos - ey * sin;
    var rotY = ex * sin + ey * cos;
    var half = Math.sqrt(Math.max(0, radius * radius - rotY * rotY));
    var illuminated = moon.waxing
      ? rotX >= half * (1 - 2 * moon.fraction)
      : rotX <= -half * (1 - 2 * moon.fraction);
    if (hash2(ray, radius, seed + 31) > (illuminated ? 0.66 : 0.38)) continue;

    aura.push({
      x: x + ex,
      y: y + ey,
      ux: ux,
      uy: uy,
      reach: (illuminated ? 3 + hash2(ray, radius, seed + 37) * 8 : 2 + hash2(ray, radius, seed + 37) * 5) * dpr,
      alpha: (illuminated
        ? 0.075 + hash2(ray, radius, seed + 41) * 0.095
        : 0.035 + hash2(ray, radius, seed + 41) * 0.045) *
        strength,
      phase: hash2(ray, radius, seed + 43) * Math.PI * 2,
      phase2: hash2(ray, radius, seed + 45) * Math.PI * 2,
      tangent: (0.25 + hash2(ray, radius, seed + 46) * 0.75) * dpr,
      period: 4600 + hash2(ray, radius, seed + 47) * 7200
    });
  }

  return { solid: solid, marginal: marginal, aura: aura, core: core, width: state.width, skyline: state.skyline, centre: { x: x, y: y, r: radius } };
}

export function paintMoonSolids(ctx, scene, ink) {
  if (!scene) return;
  ctx.fillStyle = ink;
  for (var i = 0; i < scene.solid.length; i += 3) {
    ctx.globalAlpha = scene.solid[i + 2];
    ctx.fillRect(scene.solid[i], scene.solid[i + 1], scene.core, scene.core);
  }
  ctx.globalAlpha = 1;
}

export function drawMoon(ctx, scene, ink, now, still) {
  if (!scene) return;
  ctx.fillStyle = ink;

  for (var i = 0; i < scene.marginal.length; i++) {
    var m = scene.marginal[i];
    var threshold = still ? m.b : m.b + flickerOffset(m.s, now, MOON_AMP);
    if (m.d <= threshold) continue;
    ctx.globalAlpha = m.a;
    ctx.fillRect(m.x, m.y, scene.core, scene.core);
  }

  for (var a = 0; a < scene.aura.length; a++) {
    var mote = scene.aura[a];
    var release = still ? 0.5 : 0.5 + 0.5 * Math.sin((now / mote.period) * Math.PI * 2 + mote.phase);
    var wobble = still ? 0 : Math.sin((now / (mote.period * 0.41)) * Math.PI * 2 + mote.phase2) * mote.tangent;
    var ax = Math.round(mote.x + mote.ux * mote.reach * release - mote.uy * wobble);
    var ay = Math.round(mote.y + mote.uy * mote.reach * release + mote.ux * wobble);
    if (ax < 0 || ax >= scene.width || ay < 0 || ay >= scene.skyline[ax]) continue;
    ctx.globalAlpha = mote.alpha * (0.36 + (1 - release) * 0.64);
    ctx.fillRect(ax, ay, scene.core, scene.core);
  }
  ctx.globalAlpha = 1;
}
