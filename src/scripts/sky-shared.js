// What the layers of the sky share: maths, the phase of the day, the one animation loop
// and its clock, and how the range is printed at night.

export var VADODARA = { latitude: 22.3072, longitude: 73.1812 };

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function smoothstep(a, b, value) {
  var t = clamp((value - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

// For integers: grid coordinates and seeds.
export function hash(value) {
  value = Math.imul(value ^ (value >>> 16), 2246822507);
  value = Math.imul(value ^ (value >>> 13), 3266489909);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

export function hash2(x, y, seed) {
  return hash(Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2246822519));
}

// For fractions, which the integer hash truncates.
export function hashUnit(n) {
  var v = Math.sin(n * 127.1) * 43758.5453;
  return v - Math.floor(v);
}

export function valueNoise(x, y, seed) {
  var ix = Math.floor(x);
  var iy = Math.floor(y);
  var fx = x - ix;
  var fy = y - iy;
  var ux = fx * fx * (3 - 2 * fx);
  var uy = fy * fy * (3 - 2 * fy);
  return lerp(
    lerp(hash2(ix, iy, seed), hash2(ix + 1, iy, seed), ux),
    lerp(hash2(ix, iy + 1, seed), hash2(ix + 1, iy + 1, seed), ux),
    uy
  );
}

function fbm(x, y, seed, octaves) {
  var value = 0;
  var amplitude = 0.58;
  var frequency = 1;
  var total = 0;

  for (var octave = 0; octave < octaves; octave++) {
    value += valueNoise(x * frequency, y * frequency, seed + octave * 97) * amplitude;
    total += amplitude;
    frequency *= 2.03;
    amplitude *= 0.47;
  }

  return value / total;
}

// Noise pushed around by more noise, so that it changes in place as time passes.
export function warpedField(x, y, time, seed, octaves) {
  var inner = fbm(x - time * 0.18, y + time * 0.11, seed, octaves);
  return fbm(
    x + inner * 0.72 + time * 0.16,
    y + inner * 0.48 - time * 0.10,
    seed + 211,
    octaves
  );
}

var BAYER_8 = [
  0,48,12,60,3,51,15,63,32,16,44,28,35,19,47,31,
  8,56,4,52,11,59,7,55,40,24,36,20,43,27,39,23,
  2,50,14,62,1,49,13,61,34,18,46,30,33,17,45,29,
  10,58,6,54,9,57,5,53,42,26,38,22,41,25,37,21
];

export function bayerThreshold(x, y) {
  var px = ((Math.floor(x) % 8) + 8) % 8;
  var py = ((Math.floor(y) % 8) + 8) % 8;
  return BAYER_8[py * 8 + px] / 64;
}

// sky-v3 owns the geometry. Null until it has laid out.
export function baseState() {
  return window.__portfolioSky ? window.__portfolioSky.state() : null;
}

// A canvas above sky-v3's. scene-stability.css places it and sets its size on the page.
export function addLayer(id, zIndex) {
  var canvas = document.createElement("canvas");
  canvas.id = id;
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.zIndex = zIndex;
  document.getElementById("sky-stage").appendChild(canvas);
  return canvas;
}

// One of the stylesheet's colours, as it is now.
export function cssColor(name, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

// Day and night follow the sun over Vadodara, not the visitor's theme. BaseLayout sets
// data-sky before first paint and sky-v3 corrects it.
export function isNight() {
  return document.documentElement.dataset.sky === "night";
}

export function onSkyPhase(handler) {
  window.addEventListener("skyphasechange", handler);
}

// Also keeps the browser's own chrome in step.
export function setSkyPhase(phase) {
  var root = document.documentElement;
  var changed = root.dataset.sky !== phase;
  root.dataset.sky = phase;

  document.querySelector('meta[name="theme-color"]')
    .setAttribute("content", phase === "night" ? "#0b0e13" : "#eee9df");

  if (changed) {
    markThemeShift();
    window.dispatchEvent(new Event("skyphasechange"));
  }
}

// The stylesheet cross-fades the page while this is set. No ink is readable on the greys
// half way, so it is short.
var shiftTimer = 0;

export function markThemeShift() {
  var root = document.documentElement;
  root.setAttribute("data-theme-shift", "");
  window.clearTimeout(shiftTimer);
  shiftTimer = window.setTimeout(function () {
    root.removeAttribute("data-theme-shift");
  }, 900);
}

export var motionMedia = window.matchMedia("(prefers-reduced-motion: reduce)");

// maxTouchPoints as well, because an iPad with a trackpad says it can hover.
var coarseMedia = window.matchMedia("(hover: none), (pointer: coarse)");

export function isCoarse() {
  return coarseMedia.matches || navigator.maxTouchPoints > 0;
}

// For the stylesheet.
document.documentElement.dataset.pointer = isCoarse() ? "coarse" : "fine";

// Nudges a dither threshold with slow noise, after dark.ronacher.eu. Nothing moves: only
// the cells near their threshold flip.
var FLICKER_STEP = 900;

export function flickerOffset(seed, now, amplitude) {
  var t = now / FLICKER_STEP + seed;
  var i = Math.floor(t);
  var f = t - i;
  var n1 = hashUnit(seed * 13.7 + i);
  var n2 = hashUnit(seed * 13.7 + i + 1);
  return (n1 + (n2 - n1) * (f * f * (3 - 2 * f)) - 0.5) * amplitude;
}

// Set by the typed commands and the readout, read by the layers that draw them.
export var effects = {
  snow: false,
  stars: false,
  hovered: null,
  bodyHover: null,
  bodyPulse: null,
  ridge: false,
  frozen: false,
  // The speed of scene time. 1 is real time.
  rate: 1
};

// Scene time. It accumulates, so a change of rate bends it instead of making it jump.
// Layers must not mix it with performance.now(), or they run backwards.
var sceneTime = 0;
var lastPumpAt = 0;

export function sceneNow() {
  return sceneTime;
}

// What the "budget" panel shows. Each layer reports its own counts.
export var budget = {
  fps: 0,
  frames: 0,
  since: 0,
  terrainCells: 0,
  sunCells: 0,
  wisps: 0,
  poolCells: 0,
  birds: 0
};

// One animation loop for every layer.
var callbacks = [];
var raf = 0;

// Painting a canvas during a scroll stutters on iOS, so the painters wait.
var scrolling = false;
var scrollStop = 0;

window.addEventListener("scroll", function () {
  scrolling = true;
  window.clearTimeout(scrollStop);
  scrollStop = window.setTimeout(function () { scrolling = false; }, 180);
}, { passive: true });

function pump(now) {
  raf = window.requestAnimationFrame(pump);

  // In real time: the scene may be running faster.
  budget.frames++;
  if (!budget.since) budget.since = now;
  else if (now - budget.since >= 1000) {
    budget.fps = Math.round((budget.frames * 1000) / (now - budget.since));
    budget.frames = 0;
    budget.since = now;
  }

  var step = lastPumpAt ? Math.min(250, now - lastPumpAt) * effects.rate : 0;
  lastPumpAt = now;

  if (effects.frozen) return;
  sceneTime += step;
  for (var i = 0; i < callbacks.length; i++) {
    if (!callbacks[i].area.near) continue;
    if (scrolling && !callbacks[i].whileScrolling) continue;
    callbacks[i].draw(sceneTime);
  }
}

function resume() {
  if (raf || !anyNear() || motionMedia.matches || document.hidden) return;
  raf = window.requestAnimationFrame(pump);
}

function halt() {
  // So the first frame after a resume does not count the time spent stopped.
  lastPumpAt = 0;
  if (!raf) return;
  window.cancelAnimationFrame(raf);
  raf = 0;
}

function anyNear() {
  return callbacks.some(function (callback) { return callback.area.near; });
}

// Whether an element is on screen or within `margin` of it. The loop runs only while
// something it draws is.
function watch(element, margin, near) {
  var area = { near: near };
  if (element) {
    new IntersectionObserver(function (entries) {
      area.near = entries[entries.length - 1].isIntersecting;
      if (anyNear()) resume();
      else halt();
    }, { rootMargin: margin }).observe(element);
  }
  return area;
}

var hero = watch(document.querySelector(".hero"), "120px", true);

// For the layers of the hero.
export function onFrame(draw, whileScrolling) {
  callbacks.push({ draw: draw, whileScrolling: !!whileScrolling, area: hero });
  resume();
}

// For anything else. Keeps going through a scroll, and starts well before `element` is
// reached. Returns a function that stops it.
export function onFrameNear(element, draw) {
  var callback = { draw: draw, whileScrolling: true, area: watch(element, "400px", false) };
  callbacks.push(callback);
  return function () {
    callbacks.splice(callbacks.indexOf(callback), 1);
    if (!anyNear()) halt();
  };
}

document.addEventListener("visibilitychange", function () {
  if (document.hidden) halt();
  else resume();
});

motionMedia.addEventListener("change", function () {
  if (motionMedia.matches) halt();
  else resume();
});

// How bright the range is after dark, from the moon and what is left of twilight. A look,
// not a measurement.
export function terrainExposure(celestial) {
  var twilight = smoothstep(-18, -6, celestial.sun.altitude);
  return clamp(0.22 + 0.70 * moonlight(celestial.moon) + 0.45 * twilight, 0.22, 0.92);
}

export function moonlight(moon) {
  return Math.pow(clamp(moon.fraction, 0, 1), 1.6) * smoothstep(0, 45, moon.altitude);
}

export function starCount(state) {
  return state.portrait ? 108 : 168;
}

// Where the stars stand, for a state from sky-v3. The same every time for one size, so
// night-sky-v2 can start a comet from a star that sky-v3 drew.
export function starSeats(state, seatCount) {
  var dpr = state.dpr;
  var seats = [];
  var seed = state.width * 41 + state.height * 73 + 1901;
  var minDistance = Math.sqrt((state.width * Math.max(1, state.ridgeTop)) / seatCount) * 0.33;
  var guard = 0;

  while (seats.length < seatCount && guard++ < seatCount * 1800) {
    var x = Math.floor(hash(seed++) * state.width);
    var maxY = Math.max(8 * dpr, state.skyline[x] - 34 * dpr);
    if (maxY <= 10 * dpr) continue;

    var vertical = hash(seed++);
    if (hash(seed++) > 0.54) vertical *= vertical;
    var y = Math.floor((0.04 + vertical * 0.88) * maxY);
    var clear = true;

    for (var i = 0; i < seats.length; i++) {
      var dx = seats[i].x - x;
      var dy = seats[i].y - y;
      if (dx * dx + dy * dy < minDistance * minDistance) {
        clear = false;
        break;
      }
    }
    if (!clear) continue;

    var bright = hash(seed++) > 0.78;
    seats.push({
      x: x,
      y: y,
      bright: bright,
      magnitude: bright ? 0.90 + hash(seed++) * 0.10 : 0.38 + hash(seed++) * 0.50,
      period: 1700 + hash(seed++) * 6800,
      phase: hash(seed++) * Math.PI * 2,
      breathePeriod: 9000 + hash(seed++) * 28000,
      breatheOffset: hash(seed++) * 110000,
      vanishPeriod: 26000 + hash(seed++) * 70000,
      vanishOffset: hash(seed++) * 170000,
      sparkle: bright ? 0.22 + hash(seed++) * 0.22 : 0.08 + hash(seed++) * 0.12
    });
  }

  return seats;
}

export var SKY_THEMES = {
  dark: {
    ink: "#e4dac8",
    // Lit snow, shadowed snow, rock.
    terrainRamp: [
      { ink: "#c6d2db", weight: 1.00 },
      { ink: "#94a2ad", weight: 0.95 },
      { ink: "#3c5470", weight: 0.46 }
    ],
    terrainAlpha: 0.91,
    dustAlpha: 0.23,
    star: "#eee6d8",
    starAlpha: 0.94,
    satelliteAlpha: 0.34
  },
  light: {
    ink: "#293039",
    dustAlpha: 0.18,
    star: "#293039",
    starAlpha: 0,
    satelliteAlpha: 0
  }
};

// Inks on the night plate, densest first. A tier of TERRAIN_TIERS is bare paper.
export var TERRAIN_TIERS = 3;

// Photographed luminance (0..255) to paper on the night plate: 1 is bare, 0 is full ink.
export function terrainPaper(luminance) {
  return 1 - clamp(0.035 + 0.965 * Math.pow(smoothstep(0.055, 0.95, luminance / 255), 1.27), 0, 1);
}

// Atkinson error diffusion to TERRAIN_TIERS + 1 tones. Returns the tier of each cell,
// with everything above the skyline left as paper.
export function atkinsonTiers(paper, skyline, width, height) {
  var work = new Float32Array(paper);
  var dots = new Uint8Array(width * height);

  function diffuse(x, y, error) {
    if (x < 0 || y < 0 || x >= width || y >= height || y < skyline[x]) return;
    work[y * width + x] += error;
  }

  for (var y = 0; y < height; y++) {
    for (var x = 0; x < width; x++) {
      var i = y * width + x;

      if (y < skyline[x]) {
        work[i] = 1;
        dots[i] = TERRAIN_TIERS;
        continue;
      }

      var old = work[i];
      var level = Math.round(clamp(old, 0, 1) * TERRAIN_TIERS);
      var quantized = level / TERRAIN_TIERS;
      dots[i] = level;
      var error = (old - quantized) * 0.125;
      if (!error) continue;

      diffuse(x + 1, y, error);
      diffuse(x + 2, y, error);
      diffuse(x - 1, y + 1, error);
      diffuse(x, y + 1, error);
      diffuse(x + 1, y + 1, error);
      diffuse(x, y + 2, error);
    }
  }

  return dots;
}

// The part of the photograph that fills a frame of this size.
export function terrainCrop(plateW, plateH, targetW, targetH, portrait) {
  var sourceAspect = plateW / plateH;
  var targetAspect = targetW / targetH;
  var sx = 0;
  var sy = 0;
  var sw = plateW;
  var sh = plateH;
  var focus = portrait ? 0.55 : 0.52;

  if (targetAspect > sourceAspect) {
    sh = sw / targetAspect;
    sy = clamp(plateH * 0.17, 0, Math.max(0, plateH - sh));
  } else {
    sw = sh * targetAspect;
    sx = clamp(plateW * focus - sw / 2, 0, Math.max(0, plateW - sw));
  }

  return { sx: sx, sy: sy, sw: sw, sh: sh };
}
