// The mountain, its loose edge, the lamps in the valley, and the night sky behind it.
// Owns the scene's geometry and its hour, and publishes both on window.__portfolioSky.

import * as SunCalc from "suncalc";
import {
  clamp,
  smoothstep,
  lerp,
  hash,
  hash2,
  bayerThreshold,
  isNight,
  onSkyPhase,
  setSkyPhase,
  markThemeShift,
  listenMedia,
  onFrame,
  sceneNow,
  flickerOffset,
  SKY_THEMES,
  TERRAIN_TIERS,
  atkinsonTiers,
  terrainCrop,
  terrainPaper,
  terrainExposure,
  budget,
  effects,
  motionMedia
} from "./sky-shared.js";
import { lightAt } from "./mountain-light.js";
import { drawShimmer, printRange } from "./terrain-colour.js";

(function () {
  "use strict";

  var canvas = document.getElementById("sky");
  if (!canvas) return;

  var ctx = canvas.getContext("2d", { alpha: true });
  var plate = new Image();
  var buffer = document.createElement("canvas");
  var bufferCtx = buffer.getContext("2d", { willReadFrequently: true });

  // Full size and in colour on purpose. As a 2000px AVIF the terrain prints almost black,
  // and greyscale only saves a little and softens the dither.
  var SOURCE = "/assets/annapurna-circuit.jpg";
  var SKYLINE_SOURCE = "/assets/annapurna-skyline.json?v=20261229b";
  var MAX_DPR = 2;
  var FIXED_TIME = 21437;
  var VADODARA = { latitude: 22.3072, longitude: 73.1812 };
  var CELESTIAL_REFRESH_MS = 60000;

  var THEMES = SKY_THEMES;

  var skylineData = null;
  var state = null;
  var terrainImage = null;

  // Baked once per layout and drawn each frame: putImageData every frame is far slower.
  var terrainCanvas = null;
  var terrainShape = null;
  var terrainLight = 1;
  var terrainInk = [];
  var terrainFlickerAlpha = [];

  // The dots close enough to a boundary between inks to flip. Only these change from
  // frame to frame.
  var terrainFlicker = null;
  var dayShimmer = null;

  var TERRAIN_BAND = 0.14;
  var TERRAIN_AMP = 0.15;
  var TERRAIN_BUDGET = 7000;

  var edgeDots = [];
  var celestial = null;
  var lastCelestialUpdate = 0;

  var stars = [];
  var wanderers = [];

  var comet = {
    active: false,
    start: 0,
    duration: 0,
    next: Infinity,
    x0: 0,
    y0: 0,
    x1: 0,
    y1: 0,
    tail: 0
  };

  var satellite = {
    active: false,
    start: 0,
    duration: 0,
    next: Infinity,
    x0: 0,
    y0: 0,
    x1: 0,
    y1: 0,
    magnitude: 0
  };

  var dpr = 1;
  var width = 0;
  var height = 0;
  // Height of the first viewport. The canvas is taller by the seam on the front page,
  // and the picture is composed to this.
  var frame = 0;
  var resizeTimer = 0;
  var lastDraw = 0;
  var reducedMotion = motionMedia.matches;
  var visible = !document.hidden;

  function valueNoise(x, y, seed) {
    var ix = Math.floor(x);
    var iy = Math.floor(y);
    var fx = x - ix;
    var fy = y - iy;
    var ux = fx * fx * (3 - 2 * fx);
    var uy = fy * fy * (3 - 2 * fy);
    var a = hash2(ix, iy, seed);
    var b = hash2(ix + 1, iy, seed);
    var c = hash2(ix, iy + 1, seed);
    var d = hash2(ix + 1, iy + 1, seed);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
  }

  function fbm(x, y, seed) {
    var value = 0;
    var amplitude = 0.58;
    var frequency = 1;
    var normalizer = 0;

    for (var octave = 0; octave < 4; octave++) {
      value += valueNoise(x * frequency, y * frequency, seed + octave * 97) * amplitude;
      normalizer += amplitude;
      frequency *= 2.03;
      amplitude *= 0.47;
    }

    return normalizer ? value / normalizer : 0;
  }

  function warpedField(x, y, time, seed) {
    var inner = fbm(x - time * 0.18, y + time * 0.11, seed);
    return fbm(
      x + inner * 0.72 + time * 0.16,
      y + inner * 0.48 - time * 0.10,
      seed + 211
    );
  }

  function theme() {
    return isNight() ? THEMES.dark : THEMES.light;
  }

  function sourceCrop(targetW, targetH, portrait) {
    return terrainCrop(plate.naturalWidth, plate.naturalHeight, targetW, targetH, portrait);
  }

  // Drawn mirrored: the photograph's highest ground is on its left, where the writing
  // goes. The plate and the traces have to mirror together.
  var MIRRORED = true;

  function sourceXAt(x, crop) {
    var across = (x + 0.5) / width;
    if (MIRRORED) across = 1 - across;
    return crop.sx + across * crop.sw - 0.5;
  }

  // How far down the photograph a traced line is at sourceX, or null if it is not there.
  function traceAt(points, sourceX) {
    var position = clamp(sourceX / skylineData.step, 0, points.length - 1);
    var left = Math.floor(position);
    var right = Math.min(points.length - 1, left + 1);
    if (points[left] == null || points[right] == null) return null;
    return lerp(points[left], points[right], position - left);
  }

  // The same line in the canvas's pixels. Where there is none it is the bottom.
  function renderTrace(points, crop, bandTop, drawH) {
    var line = new Int32Array(width).fill(height);
    for (var x = 0; x < width; x++) {
      var sourceY = traceAt(points, sourceXAt(x, crop));
      if (sourceY == null) continue;
      line[x] = clamp(Math.round(bandTop + ((sourceY - crop.sy) / crop.sh) * drawH), 0, height);
    }
    return line;
  }

  // The inks are baked into the plate, so it is printed again when day turns to night.
  function plateIsStale() {
    return !!state && state.dark !== isNight();
  }

  function bakeTerrain() {
    if (!terrainCanvas) terrainCanvas = document.createElement("canvas");
    terrainCanvas.width = width;
    terrainCanvas.height = height;
    terrainCanvas.getContext("2d").putImageData(terrainImage, 0, 0);
  }

  function makeDayTerrain(pixels, skyline, crop, bandTop, drawH) {
    terrainImage = ctx.createImageData(width, height);
    dayShimmer = printRange({
      pixels: pixels,
      width: width,
      height: height,
      skyline: skyline,
      near: renderTrace(skylineData.near, crop, bandTop, drawH),
      spur: renderTrace(skylineData.spur, crop, bandTop, drawH),
      image: terrainImage,
      budget: TERRAIN_BUDGET
    });
    bakeTerrain();
  }

  function makeNightTerrain(luminance, skyline) {
    var total = width * height;
    var paper = new Float32Array(total);
    var activeTheme = theme();

    for (var y = 0; y < height; y++) {
      for (var x = 0; x < width; x++) {
        var i = y * width + x;
        if (y < skyline[x]) {
          paper[i] = 1;
          continue;
        }

        paper[i] = terrainPaper(luminance[i]);
      }
    }

    var dots = atkinsonTiers(paper, skyline, width, height);
    terrainImage = ctx.createImageData(width, height);
    var output = terrainImage.data;
    var ramp = activeTheme.terrainRamp;
    var rampRed = [];
    var rampGreen = [];
    var rampBlue = [];

    for (var t = 0; t < TERRAIN_TIERS; t++) {
      var rgb = parseInt(ramp[t].ink.replace("#", ""), 16);
      rampRed[t] = (rgb >> 16) & 255;
      rampGreen[t] = (rgb >> 8) & 255;
      rampBlue[t] = rgb & 255;
    }

    var edgeDepth = Math.max(3, Math.round(4 * dpr));
    var seed = width * 13 + height * 29 + 701;

    var candidates = [];

    for (var index = 0; index < dots.length; index++) {
      var tierIndex = dots[index];
      if (tierIndex >= TERRAIN_TIERS) continue;

      var py = Math.floor(index / width);
      var px = index - py * width;
      var distance = py - skyline[px];
      var edgeMix = smoothstep(0, edgeDepth, distance);

      if (distance < edgeDepth && hash2(px, py, seed) < (1 - edgeMix) * 0.10) continue;

      var p = index * 4;
      var alpha = Math.round(
        activeTheme.terrainAlpha * 255 * ramp[tierIndex].weight * (0.78 + edgeMix * 0.22)
      );
      output[p] = rampRed[tierIndex];
      output[p + 1] = rampGreen[tierIndex];
      output[p + 2] = rampBlue[tierIndex];
      output[p + 3] = alpha;

      // Only tones close to a boundary between tiers can flip, which keeps the ridge and
      // the snow still.
      var tone = paper[index];
      var boundary = Math.floor(tone * TERRAIN_TIERS);
      if (boundary >= TERRAIN_TIERS) boundary = TERRAIN_TIERS - 1;
      var edgeTone = (boundary + 0.5) / TERRAIN_TIERS;
      if (Math.abs(tone - edgeTone) < TERRAIN_BAND / TERRAIN_TIERS) {
        candidates.push(index, 0.78 + edgeMix * 0.22, boundary);
      }
    }

    // Sampled down, so the cost of a frame does not grow with the screen.
    var triples = candidates.length / 3;
    var step = Math.max(1, Math.ceil(triples / TERRAIN_BUDGET));
    var kept = Math.floor(triples / step);
    terrainFlicker = kept ? {
      index: new Int32Array(kept),
      tone: new Float32Array(kept),
      boundary: new Uint8Array(kept)
    } : null;

    var edgeSum = 0;
    for (var k = 0, c = 0; k < kept; k++, c += step) {
      var src = c * 3;
      var cell = candidates[src];
      terrainFlicker.index[k] = cell;
      terrainFlicker.tone[k] = paper[cell];
      terrainFlicker.boundary[k] = candidates[src + 2];
      edgeSum += candidates[src + 1];
      // Baked without these cells, so a frame only has to add the ones that are lit.
      output[cell * 4 + 3] = 0;
    }

    // One alpha for each tier, so that each goes down in a single fill.
    var edgeAverage = kept ? edgeSum / kept : 1;
    terrainFlickerAlpha = [];
    terrainInk = [];

    for (t = 0; t < TERRAIN_TIERS; t++) {
      terrainFlickerAlpha[t] = activeTheme.terrainAlpha * ramp[t].weight * edgeAverage;
      terrainInk[t] = ramp[t].ink;
    }

    bakeTerrain();
  }

  // Decides the loose cells again. One path a tier: a fill for every cell is far slower.
  function flickerTerrain(now) {
    if (!terrainFlicker) return;
    var idx = terrainFlicker.index;
    var tone = terrainFlicker.tone;
    var boundary = terrainFlicker.boundary;
    var paths = [];
    var drew = false;

    for (var i = 0; i < idx.length; i++) {
      // Without the nudge this is exactly the baked tier, for reduced motion.
      var edge = boundary[i];
      var threshold = (edge + 0.5) / TERRAIN_TIERS;
      if (!reducedMotion) {
        threshold += flickerOffset(idx[i] * 0.0137, now, TERRAIN_AMP / TERRAIN_TIERS);
      }

      var tier = tone[i] < threshold ? edge : edge + 1;
      if (tier >= TERRAIN_TIERS) continue;
      if (!paths[tier]) paths[tier] = new Path2D();

      var cell = idx[i];
      var y = (cell / width) | 0;
      paths[tier].rect(cell - y * width, y, 1, 1);
      drew = true;
    }

    if (!drew) return;

    for (var t = 0; t < TERRAIN_TIERS; t++) {
      if (!paths[t]) continue;
      ctx.globalAlpha = terrainFlickerAlpha[t] * terrainLight;
      ctx.fillStyle = terrainInk[t];
      ctx.fill(paths[t]);
    }

    ctx.globalAlpha = 1;
  }

  function makeEdgeDots() {
    edgeDots = [];
    var reach = Math.max(9, Math.round((state.dark ? 15 : 38) * dpr));
    var xStep = Math.max(1, Math.round(dpr * 0.70));
    var seed = width * 17 + height * 31 + 811;

    for (var x = 0; x < width; x += xStep) {
      var edge = state.skyline[x];
      if (edge >= height) continue;
      if (!state.dark && edge > state.ridgeTop + height * 0.14) continue;

      for (var distance = 1; distance <= reach; distance++) {
        var y = edge - distance;
        if (y < 0) break;

        var envelope = 1 - distance / (reach + 1);
        var keep = state.dark
          ? 0.014 + envelope * envelope * 0.084
          : 0.045 + envelope * envelope * 0.22;
        if (hash2(x, y, seed) > keep) continue;

        edgeDots.push({
          x: x,
          y: y,
          envelope: envelope,
          phase: hash2(x, y, seed + 3) * Math.PI * 2,
          threshold: bayerThreshold(x, y),
          strength: 0.48 + hash2(x, y, seed + 7) * 0.62,
          drift: 0.45 + hash2(x, y, seed + 13) * 0.78
        });
      }
    }
  }

  function drawEdge(now) {
    var activeTheme = theme();
    var t = now * 0.0000095;
    var gustPhase = ((now % 18000) + 18000) % 18000 / 18000;
    var gust = state.dark ? 0 : smoothstep(0.14, 0.19, gustPhase) * (1 - smoothstep(0.30, 0.38, gustPhase));
    ctx.fillStyle = activeTheme.ink;

    for (var i = 0; i < edgeDots.length; i++) {
      var dot = edgeDots[i];
      var field = warpedField(dot.x * 0.0021, dot.y * 0.0025 + dot.phase, t, 991);
      var longPulse = 0.5 + 0.5 * Math.sin(dot.phase + t * 0.28);
      var density = dot.envelope * (0.24 + field * 0.60 + longPulse * 0.16);
      if (density < dot.threshold * 0.60) continue;

      var detach = smoothstep(0.54, 0.84, field) * dot.drift;
      var lift = Math.round(detach * (1.2 + (1 - dot.envelope) * (state.dark ? 2.0 : 8.0)) * dpr);
      var wind = state.dark ? 0 : Math.round(gust * detach * (7 + (1 - dot.envelope) * 18) * dpr);
      var alpha =
        activeTheme.dustAlpha *
        dot.envelope *
        dot.strength *
        smoothstep(0.17, 0.78, density);

      if (alpha < 0.005) continue;
      ctx.globalAlpha = clamp(alpha * (state.dark ? 1 : 0.7 + gust * 1.9), 0, state.dark ? 0.23 : 0.26);
      ctx.fillRect(dot.x + wind, dot.y - lift, Math.max(1, Math.round(dpr)), Math.max(1, Math.round(dpr)));
    }
  }

  function projectAltitude(altitude) {
    return frame * (0.80 - (clamp(altitude, -6, 90) / 90) * 0.70);
  }

  function updateCelestial(date) {
    var sunPosition = SunCalc.getPosition(date, VADODARA.latitude, VADODARA.longitude);
    var moonPosition = SunCalc.getMoonPosition(date, VADODARA.latitude, VADODARA.longitude);
    var moonLight = SunCalc.getMoonIllumination(date);
    var sunTimes = SunCalc.getTimes(date, VADODARA.latitude, VADODARA.longitude);
    var sunrise = sunTimes.sunrise && sunTimes.sunrise.getTime();
    var sunset = sunTimes.sunset && sunTimes.sunset.getTime();
    var daylightProgress = sunrise && sunset && sunset > sunrise
      ? clamp((date.getTime() - sunrise) / (sunset - sunrise), 0, 1)
      : clamp(sunPosition.azimuth / 360, 0, 1);

    celestial = {
      sun: {
        altitude: sunPosition.altitude,
        azimuth: sunPosition.azimuth,
        visible: sunPosition.altitude > -6,
        x: width * (0.13 + daylightProgress * 0.74),
        y: projectAltitude(sunPosition.altitude)
      },
      moon: {
        altitude: moonPosition.altitude,
        azimuth: moonPosition.azimuth,
        visible: moonPosition.altitude > -1 && moonLight.fraction > 0.015,
        x: width * (0.10 + clamp(moonPosition.azimuth / 360, 0, 1) * 0.80),
        y: projectAltitude(moonPosition.altitude),
        fraction: moonLight.fraction,
        phase: moonLight.phase,
        waxing: moonLight.waxing,
        limbAngle: (moonLight.angle - moonPosition.parallacticAngle) * Math.PI / 180
      }
    };

    lastCelestialUpdate = Date.now();

    // Corrects the estimate BaseLayout made before first paint.
    setSkyPhase(celestial.sun.altitude > -6 ? "day" : "night");

    // How much twilight is still painted over the night. The page turns at -6, the sky
    // goes on fading until -18.
    twilightVeil = celestial.sun.altitude > -6 ? 1 : clamp((celestial.sun.altitude + 18) / 12, 0, 1);
    root_veil(twilightVeil);
    document.documentElement.dataset.moonPhase = celestial.moon.phase.toFixed(3);
  }

  // The hour a typed command has moved the scene to, in ms. Null follows the clock.
  var clockOverride = null;
  var twilightVeil = 1;

  function root_veil(value) {
    var root = document.documentElement;
    root.style.setProperty("--sky-veil", value.toFixed(3));
    // The hero sits on that fading sky, so the stylesheet has inks for each band of it.
    var band = value > 0.62 ? "lit" : value > 0.30 ? "edge" : value > 0.04 ? "dim" : "";
    if (root.getAttribute("data-sky-veil") === (band || null)) return;
    if (band) root.setAttribute("data-sky-veil", band);
    else root.removeAttribute("data-sky-veil");
    markThemeShift();
  }

  function skyNow() {
    return clockOverride == null ? new Date() : new Date(clockOverride);
  }

  // When the moon is highest over the next day while it is dark, trying the darkest sky
  // first: at -6 it is still bright twilight. Null if the moon stays down.
  function bestMoonMoment(from) {
    return searchMoon(from, -18) || searchMoon(from, -12) || searchMoon(from, -6);
  }

  function searchMoon(from, sunBelow) {
    var best = null;
    var bestAlt = -90;
    for (var minutes = 0; minutes < 1440; minutes += 10) {
      var when = new Date(from.getTime() + minutes * 60000);
      if (SunCalc.getPosition(when, VADODARA.latitude, VADODARA.longitude).altitude > sunBelow) continue;
      var moon = SunCalc.getMoonPosition(when, VADODARA.latitude, VADODARA.longitude);
      if (moon.altitude > bestAlt) {
        bestAlt = moon.altitude;
        best = when;
      }
    }
    return bestAlt > 3 ? best : null;
  }

  function updateSky() {
    updateCelestial(skyNow());
  }

  function makeStars() {
    stars = [];
    wanderers = [];
    if (!state.dark) return;

    var count = state.portrait ? 108 : 168;
    var seatCount = count + 24;
    var seats = [];
    var seed = width * 41 + height * 73 + 1901;
    var minDistance = Math.sqrt((width * Math.max(1, state.ridgeTop)) / seatCount) * 0.33;
    var guard = 0;

    while (seats.length < seatCount && guard++ < seatCount * 1800) {
      var x = Math.floor(hash(seed++) * width);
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
        size: 1,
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

    stars = seats.slice(0, count);
    for (var w = 0; w < Math.min(7, seats.length - count - 7); w++) {
      wanderers.push({
        first: seats[count + w],
        second: seats[count + w + 8],
        period: 34000 + w * 9000,
        offset: 7000 + w * 11000
      });
    }
  }

  function starAlpha(star, now) {
    var primary = Math.sin((now / star.period) * Math.PI * 2 + star.phase);
    var secondary = Math.sin((now / (star.period * 1.91)) * Math.PI * 2 + star.phase * 1.7);
    var shimmer = Math.sin((now / Math.max(7000, star.period * 0.34)) * Math.PI * 2 + star.phase * 2.3);
    var twinkle = 0.70 + primary * 0.21 + secondary * 0.10 + shimmer * star.sparkle;
    var breathe = 0.72 + 0.28 * Math.sin(((now + star.breatheOffset) / star.breathePeriod) * Math.PI * 2);

    var vanishPhase = (((now + star.vanishOffset) % star.vanishPeriod) + star.vanishPeriod) % star.vanishPeriod / star.vanishPeriod;
    var visibleFactor = 1;
    if (vanishPhase > 0.80) {
      var p = (vanishPhase - 0.80) / 0.20;
      visibleFactor = p < 0.40
        ? 1 - smoothstep(0, 0.40, p)
        : smoothstep(0.60, 1, p);
    }

    var edge = state.skyline[clamp(Math.round(star.x), 0, width - 1)];
    var horizonFade = smoothstep(0, 30 * dpr, edge - star.y);
    var alpha = theme().starAlpha * star.magnitude * twinkle * breathe * visibleFactor * horizonFade;
    return star.bright ? Math.max(alpha, theme().starAlpha * star.magnitude * 0.34 * horizonFade) : alpha;
  }

  function drawOneStar(star, now, multiplier) {
    var alpha = starAlpha(star, now) * multiplier;
    if (alpha < 0.008) return;
    var core = Math.max(1, Math.round(dpr));
    var x = Math.round(star.x - core * 0.5);
    var y = Math.round(star.y - core * 0.5);
    ctx.globalAlpha = clamp(alpha, 0, 0.96);
    ctx.fillRect(x, y, core, core);
    if (star.bright && alpha > 0.72) {
      ctx.globalAlpha = (alpha - 0.72) * 0.72;
      ctx.fillRect(x - core, y, core * 3, core);
      ctx.fillRect(x, y - core, core, core * 3);
    }
  }

  function drawStars(now) {
    if (!state.dark) return;
    ctx.fillStyle = theme().star;

    for (var i = 0; i < stars.length; i++) drawOneStar(stars[i], now, 1);

    for (var w = 0; w < wanderers.length; w++) {
      var wanderer = wanderers[w];
      var phase = ((((now - wanderer.offset) % wanderer.period) + wanderer.period) % wanderer.period) / wanderer.period;
      var oldAlpha = 1;
      var newAlpha = 0;

      if (phase < 0.62) {
        oldAlpha = 1;
      } else if (phase < 0.72) {
        oldAlpha = 1 - smoothstep(0.62, 0.72, phase);
      } else if (phase < 0.82) {
        oldAlpha = 0;
      } else {
        oldAlpha = 0;
        newAlpha = smoothstep(0.82, 1, phase);
      }

      drawOneStar(wanderer.first, now, oldAlpha);
      drawOneStar(wanderer.second, now, newAlpha);
    }
  }

  function scheduleComet(now) {
    if (!state.dark) return;
    var seed = Math.floor(now / 1000) + width * 3 + height * 5;
    var direction = hash(seed) > 0.5 ? 1 : -1;

    comet.active = true;
    comet.start = now;
    comet.duration = 1250 + hash(seed + 1) * 1350;
    comet.x0 = (0.13 + hash(seed + 2) * 0.72) * width;
    comet.y0 = (0.06 + hash(seed + 3) * 0.25) * Math.max(state.ridgeTop, 1);
    comet.x1 = comet.x0 + direction * (0.09 + hash(seed + 4) * 0.14) * width;
    comet.y1 = comet.y0 + (0.055 + hash(seed + 5) * 0.09) * Math.max(state.ridgeTop, 1);
    comet.tail = (0.013 + hash(seed + 6) * 0.020) * width;
    comet.next = now + comet.duration + 18000 + hash(seed + 7) * 32000;
  }

  function drawComet(now) {
    if (!state.dark || !comet.active) return;
    var progress = (now - comet.start) / comet.duration;
    if (progress >= 1) {
      comet.active = false;
      return;
    }
    if (progress < 0) return;

    var fade = smoothstep(0, 0.12, progress) * (1 - smoothstep(0.73, 1, progress));
    var x = lerp(comet.x0, comet.x1, progress);
    var y = lerp(comet.y0, comet.y1, progress);
    var dx = comet.x1 - comet.x0;
    var dy = comet.y1 - comet.y0;
    var length = Math.sqrt(dx * dx + dy * dy) || 1;
    dx /= length;
    dy /= length;
    ctx.fillStyle = theme().star;

    for (var step = comet.tail; step > 0; step -= Math.max(1, dpr)) {
      var tx = Math.round(x - dx * step);
      var ty = Math.round(y - dy * step);
      if (tx < 0 || tx >= width || ty < 0 || ty >= height) continue;
      if (ty >= state.skyline[tx] - 14 * dpr) continue;
      var alpha = fade * Math.pow(1 - step / comet.tail, 1.55) * 0.62;
      if (alpha < 0.008) continue;
      ctx.globalAlpha = alpha;
      ctx.fillRect(tx, ty, 1, 1);
    }
  }

  function scheduleSatellite(now) {
    if (!state.dark) return;
    var seed = Math.floor(now / 1000) + width * 11 + height * 17;
    var direction = hash(seed) > 0.5 ? 1 : -1;
    satellite.active = true;
    satellite.start = now;
    satellite.duration = 30000 + hash(seed + 1) * 26000;
    satellite.x0 = direction > 0 ? -10 * dpr : width + 10 * dpr;
    satellite.x1 = direction > 0 ? width + 10 * dpr : -10 * dpr;
    satellite.y0 = (0.12 + hash(seed + 2) * 0.28) * state.ridgeTop;
    satellite.y1 = satellite.y0 + (hash(seed + 3) - 0.5) * state.ridgeTop * 0.08;
    satellite.magnitude = 0.48 + hash(seed + 4) * 0.32;
    satellite.next = now + satellite.duration + 30000 + hash(seed + 5) * 48000;
  }

  function drawSatellite(now) {
    if (!state.dark || !satellite.active) return;
    var progress = (now - satellite.start) / satellite.duration;
    if (progress >= 1) {
      satellite.active = false;
      return;
    }
    if (progress < 0) return;

    var x = Math.round(lerp(satellite.x0, satellite.x1, progress));
    var y = Math.round(lerp(satellite.y0, satellite.y1, progress));
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    if (y >= state.skyline[x] - 18 * dpr) return;

    var fade = smoothstep(0, 0.12, progress) * (1 - smoothstep(0.88, 1, progress));
    var glint = 0.78 + 0.22 * Math.sin(now * 0.0016 + satellite.y0);
    ctx.fillStyle = theme().star;
    ctx.globalAlpha = theme().satelliteAlpha * satellite.magnitude * fade * glint;
    ctx.fillRect(x, y, 1, 1);
  }

  // Low sun on the range. The shadow climbs it, rather than the whole range dimming: the
  // line between warm and cool goes from the foot at +6 to the highest ridge at -6. An
  // overlay, so the snow takes the light and shadowed rock only takes the hue.
  function drawAlpenglow() {
    // After dark the moon sets the exposure instead.
    if (!terrainShape || state.dark) return;

    var altitude = celestial.sun.altitude;
    var glow = (1 - smoothstep(0, 6, altitude)) * smoothstep(-8, -2, altitude);
    if (glow <= 0.01) return;

    var top = state.ridgeTop;
    var span = height - top;
    if (span <= 0) return;

    var shadowLine = lerp(top, height, smoothstep(-6, 6, altitude));
    var at = clamp((shadowLine - top) / span, 0.04, 0.96);

    var wash = ctx.createLinearGradient(0, top, 0, height);
    wash.addColorStop(0, "rgba(247, 152, 110, " + (0.90 * glow).toFixed(3) + ")");
    wash.addColorStop(at * 0.55, "rgba(236, 143, 112, " + (0.52 * glow).toFixed(3) + ")");
    wash.addColorStop(at, "rgba(128, 128, 128, 0)");
    wash.addColorStop(1, "rgba(78, 100, 142, " + (0.46 * glow).toFixed(3) + ")");

    ctx.save();
    ctx.clip(terrainShape);
    ctx.globalCompositeOperation = "overlay";
    ctx.fillStyle = wash;
    ctx.fillRect(0, top, width, span);

    // Overlay cannot tint white, so the snow needs a multiply.
    var tint = ctx.createLinearGradient(0, top, 0, height);
    tint.addColorStop(0, "rgba(255, 186, 150, " + (0.50 * glow).toFixed(3) + ")");
    tint.addColorStop(at * 0.8, "rgba(255, 196, 164, " + (0.42 * glow).toFixed(3) + ")");
    tint.addColorStop(Math.min(at + 0.12, 0.99), "rgba(150, 166, 200, " + (0.50 * glow).toFixed(3) + ")");
    tint.addColorStop(1, "rgba(150, 166, 200, " + (0.50 * glow).toFixed(3) + ")");
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = tint;
    ctx.fillRect(0, top, width, span);

    // Toward the night plate, which takes over at -6.
    var dusk = 1 - smoothstep(-6, -0.5, altitude);
    if (dusk > 0.01) {
      ctx.fillStyle = "rgba(78, 94, 138, " + (0.66 * dusk).toFixed(3) + ")";
      ctx.fillRect(0, top, width, span);
    }
    ctx.restore();
  }

  // Two lit windows in the valley after dark, for scale. In the photograph's pixels, on
  // the benches above the moraine where the trail runs, so they stay on that ground at
  // every crop.
  var LODGES = [
    { sx: 1480, sy: 1452, seed: 0.37 },
    { sx: 1845, sy: 1385, seed: 0.81 }
  ];

  function screenXOf(sourceX, crop) {
    var across = (sourceX + 0.5 - crop.sx) / crop.sw;
    if (MIRRORED) across = 1 - across;
    return across * width - 0.5;
  }

  function screenYOf(sourceY, crop) {
    return state.bandTop + ((sourceY - crop.sy) / crop.sh) * state.drawHeight;
  }

  // Shades the land around the light. By night the whole range has been drawn brighter
  // first, and `kept` is how much of that everything outside the light keeps.
  function shadeAround(light, kept) {
    var crop = state.crop;
    var rx = (light.rx / crop.sw) * width;
    var ry = (light.ry / crop.sh) * state.drawHeight;
    var ink = state.dark ? "11, 16, 23" : "58, 72, 112";
    // A full moon lights the rest of the range too well to let it keep that much.
    var night = Math.min(kept * (1 - 0.4 * light.strength), 1 - 0.7 * light.strength);
    var depth = state.dark ? 1 - night : 0.8 * light.strength;
    var shade = ctx.createRadialGradient(0, 0, rx * 0.35, 0, 0, rx);
    shade.addColorStop(0, "rgba(" + ink + ", 0)");
    shade.addColorStop(0.55, "rgba(" + ink + ", " + (depth * 0.18).toFixed(3) + ")");
    shade.addColorStop(1, "rgba(" + ink + ", " + depth.toFixed(3) + ")");

    ctx.save();
    ctx.clip(terrainShape);
    ctx.translate(screenXOf(light.x, crop), screenYOf(light.y, crop));
    ctx.scale(1, ry / rx);
    var fill = function (mode, style) {
      ctx.globalCompositeOperation = mode;
      ctx.fillStyle = style;
      ctx.fillRect(-2 * width, (-2 * height * rx) / ry, 4 * width, (4 * height * rx) / ry);
    };
    if (state.dark && light.lift) {
      var lift = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      var grey = Math.round(255 * light.lift * light.strength);
      lift.addColorStop(0, "rgb(" + grey + ", " + grey + ", " + grey + ")");
      lift.addColorStop(1, "rgb(0, 0, 0)");
      fill("color-dodge", lift);
    }
    fill(state.dark ? "source-over" : "multiply", shade);
    ctx.restore();
  }

  function drawLodges(now) {
    if (!state.dark) return;

    // A lamp this far off does not show until twilight is nearly over.
    var night = 1 - smoothstep(-13, -7, celestial.sun.altitude);
    if (night <= 0.01) return;

    // A full moon washes them out a little, on the same curve as terrainExposure.
    var moon = celestial.moon;
    var moonlight = Math.pow(clamp(moon.fraction, 0, 1), 1.6) * smoothstep(0, 45, moon.altitude);
    night *= lerp(1, 0.62, moonlight);

    var crop = state.crop;
    var bandTop = state.bandTop;
    var drawH = state.drawHeight;
    if (!crop || !crop.sh || !drawH) return;

    var core = Math.max(1, Math.round(dpr));
    var halo = core * 6;

    for (var i = 0; i < LODGES.length; i++) {
      var lodge = LODGES[i];
      if (lodge.sy < crop.sy || lodge.sy > crop.sy + crop.sh) continue;

      var x = Math.round(screenXOf(lodge.sx, crop));
      var y = Math.round(screenYOf(lodge.sy, crop));
      if (x < 0 || x >= width || y < 0 || y >= height) continue;
      if (y <= state.skyline[x]) continue;

      var shimmer = reducedMotion
        ? 1
        : 0.72 + 0.28 * Math.sin(now / (2600 + lodge.seed * 1700) + lodge.seed * 11);
      var alpha = night * shimmer;

      var glow = ctx.createRadialGradient(x, y, 0, x, y, halo);
      glow.addColorStop(0, "rgba(255, 184, 112, " + (0.46 * alpha).toFixed(3) + ")");
      glow.addColorStop(1, "rgba(255, 184, 112, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, halo, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(255, 212, 162, " + alpha.toFixed(3) + ")";
      ctx.fillRect(x, y, core, core);
    }
  }

  function drawFrame(now) {
    if (!state || !terrainCanvas) return;
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, width, height);
    var ambient = state.dark ? terrainExposure(celestial) : 1;
    var light = lightAt(now);
    terrainLight = light ? lerp(ambient, 1, light.strength) : ambient;
    if (terrainShape) {
      ctx.fillStyle = state.dark ? "#0b1017" : "#f3f0e8";
      ctx.fill(terrainShape);
    }
    ctx.globalAlpha = terrainLight;
    if (terrainCanvas) ctx.drawImage(terrainCanvas, 0, 0);
    if (state.dark) flickerTerrain(now);
    else if (!reducedMotion) drawShimmer(ctx, dayShimmer, width, now);
    ctx.globalAlpha = 1;
    drawAlpenglow();
    if (light) shadeAround(light, ambient / terrainLight);
    terrainLight = ambient;
    ctx.globalAlpha = terrainLight;
    drawEdge(now);
    ctx.globalAlpha = 1;
    drawLodges(now);
    ctx.globalAlpha = terrainLight;
    drawStars(now);
    drawSatellite(now);
    drawComet(now);
    ctx.globalAlpha = 1;
    var shimmering = state.dark ? terrainFlicker && terrainFlicker.index : dayShimmer.cells;
    budget.terrainCells = shimmering ? shimmering.length : 0;
  }

  function layoutPlate() {
    var hero = document.querySelector(".hero");
    var bounds = hero && hero.getBoundingClientRect();
    var cssW = bounds ? Math.round(bounds.width) : window.innerWidth;
    var cssH = bounds ? Math.round(bounds.height) : window.innerHeight;

    // A hidden or restoring pane measures nothing. Building at that size stretches a
    // single column across the frame, and no event is sure to follow, so ask again.
    if (cssW < 8 || cssH < 8) {
      onResize();
      return false;
    }

    dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    width = Math.round(cssW * dpr);
    height = Math.round(cssH * dpr);
    var frameBox = hero && hero.querySelector(".hero-frame");
    var cssFrame = frameBox ? Math.min(cssH, Math.round(frameBox.getBoundingClientRect().height)) : cssH;
    frame = Math.round(cssFrame * dpr);

    canvas.width = width;
    canvas.height = height;
    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";
    buffer.width = width;
    buffer.height = height;
    bufferCtx.clearRect(0, 0, width, height);
    bufferCtx.imageSmoothingEnabled = true;
    bufferCtx.imageSmoothingQuality = "high";

    var portrait = cssW < cssFrame;
    var visibleBandH = Math.round(frame * (portrait ? 0.86 : 0.82));
    var overscan = Math.max(Math.round(frame * (portrait ? 0.14 : 0.10)), height - frame);
    var drawH = visibleBandH + overscan;
    var bandTop = frame - visibleBandH;
    var crop = sourceCrop(width, drawH, portrait);

    if (MIRRORED) {
      bufferCtx.save();
      bufferCtx.translate(width, 0);
      bufferCtx.scale(-1, 1);
    }
    bufferCtx.drawImage(plate, crop.sx, crop.sy, crop.sw, crop.sh, 0, bandTop, width, drawH);
    if (MIRRORED) bufferCtx.restore();
    var pixels = bufferCtx.getImageData(0, 0, width, height).data;
    var luminance = new Uint8Array(width * height);

    for (var i = bandTop * width; i < luminance.length; i++) {
      var p = i * 4;
      luminance[i] = Math.round(pixels[p] * 0.2126 + pixels[p + 1] * 0.7152 + pixels[p + 2] * 0.0722);
    }

    var skyline = renderTrace(skylineData.y, crop, bandTop, drawH);
    var ridgeTop = height;
    var ridgeLow = 0;
    for (i = 0; i < skyline.length; i++) {
      if (skyline[i] < ridgeTop) ridgeTop = skyline[i];
      if (skyline[i] < height && skyline[i] > ridgeLow) ridgeLow = skyline[i];
    }

    state = {
      width: width,
      height: height,
      cssWidth: cssW,
      cssHeight: cssH,
      dpr: dpr,
      dark: isNight(),
      portrait: portrait,
      skyline: skyline,
      luminance: luminance,
      ridgeTop: ridgeTop,
      ridgeLow: ridgeLow,
      crop: crop,
      bandTop: bandTop,
      drawHeight: drawH
    };

    terrainShape = new Path2D();
    terrainShape.moveTo(0, height);
    for (var x = 0; x < width; x++) terrainShape.lineTo(x, skyline[x]);
    terrainShape.lineTo(width, skyline[width - 1]);
    terrainShape.lineTo(width, height);
    terrainShape.closePath();
    if (state.dark) makeNightTerrain(luminance, skyline);
    else makeDayTerrain(pixels, skyline, crop, bandTop, drawH);
    makeEdgeDots();
    makeStars();
    updateSky();

    var now = sceneNow();
    comet.active = false;
    satellite.active = false;
    comet.next = state.dark ? now + 4500 + hash2(width, height, 901) * 3000 : Infinity;
    satellite.next = state.dark ? now + 9000 + hash2(width, height, 903) * 5000 : Infinity;
    drawFrame(reducedMotion ? FIXED_TIME : now);

    // The stylesheet fades the scene up on this, and the copy waits for it.
    document.documentElement.setAttribute("data-scene-ready", "");
    window.dispatchEvent(new Event("skylayout"));
    return true;
  }

  function tick(now) {
    if (!state || reducedMotion || !visible || now - lastDraw < 1000 / 24) return;
    lastDraw = now;

    if (Date.now() - lastCelestialUpdate >= CELESTIAL_REFRESH_MS) {
      updateSky();

      if (plateIsStale()) {
        var wasDark = state.dark;
        layoutPlate();
        if (state.dark !== wasDark) window.dispatchEvent(new Event("skyphasechange"));
      }
    }

    if (state.dark && !comet.active && now >= comet.next) scheduleComet(now);
    if (state.dark && !satellite.active && now >= satellite.next) scheduleSatellite(now);
    drawFrame(now);
  }

  function build() {
    if (!plate.complete || !plate.naturalWidth || !skylineData) return;
    layoutPlate();
  }

  // A pane being restored measures zero for a frame or two and sends no resize event.
  if (window.ResizeObserver) {
    var watched = document.querySelector(".hero");
    if (watched) new window.ResizeObserver(onResize).observe(watched);
  }

  function onResize() {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(rebuild, 180);
  }

  // A ResizeObserver fires once on being attached, and a phase change can follow a
  // layout that already took it into account.
  function rebuild() {
    var hero = document.querySelector(".hero");
    var bounds = hero && hero.getBoundingClientRect();
    if (
      state && bounds &&
      Math.round(bounds.width) === state.cssWidth &&
      Math.round(bounds.height) === state.cssHeight &&
      Math.min(window.devicePixelRatio || 1, MAX_DPR) === state.dpr &&
      state.dark === isNight()
    ) return;
    build();
  }

  onSkyPhase(function () {
    window.setTimeout(rebuild, 0);
  });

  listenMedia(motionMedia, function (event) {
    reducedMotion = event.matches;
    build();
  });

  window.addEventListener("resize", onResize, { passive: true });
  document.addEventListener("visibilitychange", function () {
    visible = !document.hidden;
  });

  onFrame(tick);

  window.__portfolioSky = {
    build: build,
    step: function (now) {
      drawFrame(reducedMotion ? FIXED_TIME : now == null ? sceneNow() : now);
    },
    // Where a point of the photograph is, in the hero's css pixels.
    place: function (sourceX, sourceY) {
      if (!state) return null;
      return { x: screenXOf(sourceX, state.crop) / dpr, y: screenYOf(sourceY, state.crop) / dpr };
    },
    // The other way round: where in the photograph a point of the hero is, and which of
    // its three depths. Null in the sky.
    land: function (cssX, cssY) {
      if (!state) return null;
      var x = sourceXAt(cssX * dpr, state.crop);
      var y = state.crop.sy + ((cssY * dpr - state.bandTop) / state.drawHeight) * state.crop.sh;
      var below = function (points) {
        var line = traceAt(points, x);
        return line != null && y > line;
      };
      if (!below(skylineData.y)) return null;
      return { x: x, y: y, depth: below(skylineData.near) ? "near" : below(skylineData.spur) ? "across" : "behind" };
    },
    clock: skyNow,
    moonUp: function () {
      return !!(celestial && celestial.moon && celestial.moon.visible);
    },
    // Cheap enough to animate: it only prints the plate again when day turns to night.
    stepClock: function (date) {
      clockOverride = date.getTime();
      var wasDark = state && state.dark;
      updateSky();

      // updateSky announced the phase before there was a plate to match it, and the
      // layers above keep what they build. Lay out, then tell them again.
      if (plateIsStale()) {
        layoutPlate();
        if (state.dark !== wasDark) window.dispatchEvent(new Event("skyphasechange"));
      }

      window.dispatchEvent(new Event("skyclockstep"));
      drawFrame(reducedMotion ? FIXED_TIME : sceneNow());
    },

    sunAltitudeAt: function (date) {
      return SunCalc.getPosition(date, VADODARA.latitude, VADODARA.longitude).altitude;
    },

    // From forty minutes before sunrise to a little past the moon's highest point.
    dayArc: function () {
      var base = new Date();
      var times = SunCalc.getTimes(base, VADODARA.latitude, VADODARA.longitude);
      var from = times.sunrise ? times.sunrise.getTime() - 40 * 60000 : base.getTime();
      var moon = bestMoonMoment(base);
      var to = (moon || times.nadir || base).getTime() + 75 * 60000;
      if (to <= from) to = from + 18 * 3600000;
      return { from: from, to: to };
    },

    // "dawn", "blue", "noon", "dusk", "night", "moon", or null for the real hour.
    setClock: function (moment) {
      var base = new Date();
      var times = SunCalc.getTimes(base, VADODARA.latitude, VADODARA.longitude);
      var target = null;

      if (moment === "dawn") target = times.sunrise;
      else if (moment === "dusk") target = times.sunset;
      else if (moment === "night" || moment === "moon") target = bestMoonMoment(base) || times.nadir;
      else if (moment === "noon") target = times.solarNoon;
      // The sun is about 9 degrees down here.
      else if (moment === "blue") target = times.sunrise ? new Date(times.sunrise.getTime() - 40 * 60000) : null;
      else if (moment instanceof Date) target = moment;

      clockOverride = target ? target.getTime() : null;
      updateSky();
      layoutPlate();
      // The layers cache by phase, and noon to dusk is no change of phase.
      window.dispatchEvent(new Event("skyphasechange"));
      drawFrame(reducedMotion ? FIXED_TIME : sceneNow());
      return clockOverride;
    },
    cometNow: function (now) {
      var time = reducedMotion ? FIXED_TIME : now == null ? sceneNow() : now;
      if (state && state.dark) scheduleComet(time);
      drawFrame(time);
    },
    satelliteNow: function (now) {
      var time = reducedMotion ? FIXED_TIME : now == null ? sceneNow() : now;
      if (state && state.dark) scheduleSatellite(time);
      drawFrame(time);
    },
    state: function () {
      if (!state) return null;
      return {
        width: state.width,
        height: state.height,
        cssWidth: state.cssWidth,
        cssHeight: state.cssHeight,
        dpr: state.dpr,
        dark: state.dark,
        portrait: state.portrait,
        veil: twilightVeil,
        skyline: state.skyline,
        luminance: state.luminance,
        ridgeTop: state.ridgeTop,
        ridgeLow: state.ridgeLow,
        edgeDots: edgeDots.length,
        stars: stars.length,
        wanderers: wanderers.length,
        comet: { active: comet.active, next: comet.next },
        satellite: { active: satellite.active, next: satellite.next },
        celestial: celestial && {
          sun: {
            altitude: celestial.sun.altitude,
            azimuth: celestial.sun.azimuth,
            visible: celestial.sun.visible,
            x: celestial.sun.x,
            y: celestial.sun.y
          },
          moon: {
            altitude: celestial.moon.altitude,
            azimuth: celestial.moon.azimuth,
            visible: celestial.moon.visible,
            fraction: celestial.moon.fraction,
            phase: celestial.moon.phase,
            waxing: celestial.moon.waxing,
            x: celestial.moon.x,
            y: celestial.moon.y,
            limbAngle: celestial.moon.limbAngle
          }
        },
        motion: { reduced: reducedMotion, visible: visible }
      };
    }
  };

  Promise.all([
    new Promise(function (resolve, reject) {
      plate.decoding = "async";
      plate.fetchPriority = "high";
      plate.onload = resolve;
      plate.onerror = reject;
      plate.src = SOURCE;
    }),
    fetch(SKYLINE_SOURCE, { cache: "reload" }).then(function (response) {
      if (!response.ok) throw new Error("failed to load skyline");
      return response.json();
    })
  ])
    .then(function (values) {
      skylineData = values[1];
      build();
    })
    .catch(function () {
      document.documentElement.setAttribute("data-plate-error", "1");
    });
})();
