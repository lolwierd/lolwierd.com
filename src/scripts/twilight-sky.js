// The sky: its colour, the afterglow, the sun and the moon, and wisps coming off the
// ridge. While there is any light in it, it is opaque and hides sky-v3's sky.

import { paintClouds, invalidateClouds } from "./sky-clouds.js";
import {
  clamp,
  smoothstep,
  lerp,
  hashUnit as hash,
  bayerThreshold,
  baseState,
  isNight,
  onSkyPhase,
  onFrame,
  sceneNow,
  flickerOffset,
  effects,
  budget,
  motionMedia
} from "./sky-shared.js";
import { drawSnow, drawConstellations, figureHits, drawRidge, drawBodyHalo, drawBodyPulse, buildMoon, paintMoonSolids, drawMoon } from "./sky-effects.js";

(function () {
  "use strict";

  var canvas = null;
  var ctx = null;
  var tries = 0;

  // The sky is painted once into this and copied back each frame.
  var base = null;
  var baseCtx = null;
  var sunScene = null;
  var ridgeScene = null;
  var moonScene = null;
  var sunPaused = false;
  var lastSunFrame = 0;

  var PALETTES = {
    day: { top: "#e2e7e5", horizon: "#ead7bb" },
    gold: { top: "#eaded8", horizon: "#dfa27c" },
    civil: { top: "#d8d7dc", horizon: "#d89373" },
    nautical: { top: "#c9cdd6", horizon: "#d6b2a2" },
    night: { top: "#dadbe0", horizon: "#e4dbd4" }
  };

  function rgb(hex) {
    var value = hex.replace("#", "");
    var number = parseInt(value, 16);
    return {
      r: (number >> 16) & 255,
      g: (number >> 8) & 255,
      b: number & 255
    };
  }

  function color(value) {
    return "rgb(" + value.r + "," + value.g + "," + value.b + ")";
  }

  function mixColor(a, b, t) {
    var left = rgb(a);
    var right = rgb(b);
    return color({
      r: Math.round(lerp(left.r, right.r, t)),
      g: Math.round(lerp(left.g, right.g, t)),
      b: Math.round(lerp(left.b, right.b, t))
    });
  }

  function palette(altitude) {
    if (altitude >= 12) return PALETTES.day;
    if (altitude >= 0) {
      var dayToGold = 1 - altitude / 12;
      return {
        top: mixColor(PALETTES.day.top, PALETTES.gold.top, dayToGold),
        horizon: mixColor(PALETTES.day.horizon, PALETTES.gold.horizon, dayToGold)
      };
    }
    if (altitude >= -6) {
      var goldToCivil = -altitude / 6;
      return {
        top: mixColor(PALETTES.gold.top, PALETTES.civil.top, goldToCivil),
        horizon: mixColor(PALETTES.gold.horizon, PALETTES.civil.horizon, goldToCivil)
      };
    }
    if (altitude >= -12) {
      var civilToNautical = (-altitude - 6) / 6;
      return {
        top: mixColor(PALETTES.civil.top, PALETTES.nautical.top, civilToNautical),
        horizon: mixColor(PALETTES.civil.horizon, PALETTES.nautical.horizon, civilToNautical)
      };
    }

    var nauticalToNight = clamp((-altitude - 12) / 8, 0, 1);
    return {
      top: mixColor(PALETTES.nautical.top, PALETTES.night.top, nauticalToNight),
      horizon: mixColor(PALETTES.nautical.horizon, PALETTES.night.horizon, nauticalToNight)
    };
  }

  function ensureCanvas() {
    if (canvas) return;
    canvas = document.createElement("canvas");
    canvas.id = "twilight-sky";
    canvas.setAttribute("aria-hidden", "true");
    Object.assign(canvas.style, {
      position: "absolute",
      inset: "0 auto auto 0",
      zIndex: "0",
      width: "100%",
      height: "var(--hero-scene-height, 100svh)",
      pointerEvents: "none",
      display: "block"
    });
    (document.getElementById("sky-stage") || document.body).appendChild(canvas);
    ctx = canvas.getContext("2d", { alpha: true });
  }

  function clipSky(state) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(state.width, 0);
    ctx.lineTo(state.width, state.skyline[state.width - 1]);
    for (var x = state.width - 1; x >= 0; x--) ctx.lineTo(x, state.skyline[x]);
    ctx.closePath();
    ctx.clip();
  }

  function drawDitheredSky(state, colors) {
    ctx.fillStyle = colors.top;
    ctx.fillRect(0, 0, state.width, state.height);

    var step = Math.max(2, Math.round(1.7 * state.dpr));
    var horizonReach = state.height * 0.42;
    ctx.fillStyle = colors.horizon;

    for (var y = 0; y < state.ridgeLow; y += step) {
      for (var x = 0; x < state.width; x += step) {
        var ridge = state.skyline[x];
        if (y >= ridge) continue;
        var distance = ridge - y;
        var envelope = 1 - clamp(distance / horizonReach, 0, 1);
        var density = envelope * envelope * 0.86;
        if (density <= bayerThreshold(x / step, y / step)) continue;
        ctx.fillRect(x, y, step, step);
      }
    }
  }

  function drawAfterglow(state, altitude, valleyX) {
    if (altitude > 10 || altitude < -16) return;

    var peak = 1 - clamp(Math.abs(altitude + 2) / 14, 0, 1);
    var radiusX = state.width * (state.portrait ? 0.34 : 0.24);
    var radiusY = state.height * 0.19;
    var centerY = state.skyline[valleyX] - radiusY * 0.14;
    var step = Math.max(2, Math.round(2 * state.dpr));
    ctx.fillStyle = altitude >= -6 ? "#cb7758" : "#c89886";

    for (var y = Math.max(0, Math.floor(centerY - radiusY)); y < centerY + radiusY; y += step) {
      for (var x = Math.max(0, Math.floor(valleyX - radiusX)); x < Math.min(state.width, valleyX + radiusX); x += step) {
        if (y >= state.skyline[x]) continue;
        var nx = (x - valleyX) / radiusX;
        var ny = (y - centerY) / radiusY;
        var distance = nx * nx + ny * ny;
        if (distance >= 1) continue;
        var density = (1 - distance) * peak * 0.42;
        if (density <= bayerThreshold(x / step, y / step)) continue;
        ctx.fillRect(x, y, step, step);
      }
    }
  }

  // A wisp goes from dot to plus to cross and back: the shapes an ordered dither makes as
  // it thickens.
  var GLYPHS = [
    [[0, 0]],
    [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]],
    [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]],
    [[0, 0]]
  ];

  function drawGlyph(x, y, core, life, width, skyline) {
    var cells = GLYPHS[Math.min(3, Math.floor(life * 4))];
    for (var i = 0; i < cells.length; i++) {
      var gx = x + cells[i][0] * core;
      var gy = y + cells[i][1] * core;
      if (gx < 0 || gx >= width || gy < 0 || gy >= skyline[gx]) continue;
      ctx.fillRect(gx, gy, core, core);
    }
  }

  function buildRidge(state, tint, night) {
    var dpr = state.dpr;
    var core = Math.max(1, Math.round(dpr));
    var count = state.portrait ? 52 : 94;
    var motes = [];

    for (var i = 0; i < count; i++) {
      var x = Math.round(hash(i * 5.13) * (state.width - 1));
      var ridge = state.skyline[x];
      if (!ridge || ridge <= 0 || ridge >= state.height) continue;
      motes.push({
        x: x,
        y: ridge - core,
        rise: (28 + hash(i * 2.7) * 62) * dpr,
        sway: (4 + hash(i * 9.1) * 13) * dpr,
        period: 9000 + hash(i * 4.4) * 11000,
        phase: hash(i * 1.9),
        // Any stronger and they are the busiest thing in a warm sky.
        alpha: night ? 0.065 + hash(i * 6.6) * 0.115 : 0.105 + hash(i * 6.6) * 0.16
      });
    }

    ridgeScene = {
      motes: motes,
      core: core,
      width: state.width,
      skyline: state.skyline,
      tint: tint
    };
  }

  function renderRidge(now) {
    if (!ridgeScene || motionMedia.matches) return;
    ctx.fillStyle = ridgeScene.tint;

    for (var i = 0; i < ridgeScene.motes.length; i++) {
      var m = ridgeScene.motes[i];
      var life = (now / m.period + m.phase) % 1;
      var y = Math.round(m.y - life * m.rise);
      var x = Math.round(m.x + Math.sin(life * Math.PI * 1.6 + m.phase * 6.28) * m.sway);
      ctx.globalAlpha = clamp(m.alpha * Math.sin(Math.PI * life), 0, 1);
      if (ctx.globalAlpha < 0.01) continue;
      drawGlyph(x, y, ridgeScene.core, life, ridgeScene.width, ridgeScene.skyline);
    }
    ctx.globalAlpha = 1;
  }

  // Cells this close to their threshold are decided again each frame. The rest are baked
  // into the cached sky.
  var FLICKER_BAND = 0.13;
  var FLICKER_AMP = 0.15;

  function buildSun(state, altitude) {
    sunScene = null;
    if (altitude <= -0.83) return;

    var dpr = state.dpr;
    var radius = Math.round((state.portrait ? 30 : 44) * dpr);
    var core = Math.max(1, Math.round(dpr));

    // Tight at noon, spreading as the sun drops.
    var blaze = 1 - smoothstep(2, 55, altitude);
    var coronaR = radius * (1.35 + blaze * 0.55);
    var spread = 0.5 + blaze * 0.42;
    // The low sun's corona has three times the area, so less of it may flicker.
    var band = FLICKER_BAND * (1 - blaze * 0.66);
    var amp = FLICKER_AMP * (1 - blaze * 0.5);

    var sunX = Math.round(state.celestial.sun.x);
    var sunY = Math.round(state.celestial.sun.y);

    var solid = [];
    var marginal = [];

    for (var cy = Math.floor(sunY - coronaR); cy <= sunY + coronaR; cy += core) {
      for (var cx = Math.floor(sunX - coronaR); cx <= sunX + coronaR; cx += core) {
        if (cx < 0 || cx >= state.width || cy < 0 || cy >= state.skyline[cx]) continue;
        var dx = cx - sunX;
        var dy = cy - sunY;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d > coronaR) continue;

        var bayer = bayerThreshold(cx / core, cy / core);
        var density;
        var alpha;

        if (d <= radius) {
          density = 1;
          alpha = 1;
        } else {
          // Both reach 1 at the rim. A step there reads as a pale ring around the sun.
          var falloff = 1 - (d - radius) / (coronaR - radius);
          density = Math.pow(falloff, 1.9) * spread + Math.pow(falloff, 14) * (1 - spread);
          alpha = 0.05 + Math.pow(falloff, 1.15) * 0.95;
        }

        // The disc is solid. None of it may flicker.
        var margin = density >= 0.98 ? 1 : density - bayer;
        if (margin > band) solid.push(cx, cy, alpha);
        else if (margin > -band) marginal.push({ x: cx, y: cy, a: alpha, d: density, b: bayer, s: hash(cx * 0.37 + cy * 0.71) });
      }
    }

    sunScene = {
      solid: solid,
      marginal: marginal,
      amp: amp,
      disc: { x: sunX, y: sunY, radius: radius },
      core: core,
      accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#9d4429"
    };
  }

  function paintSunSolids() {
    if (!sunScene) return;
    ctx.fillStyle = sunScene.accent;
    var core = sunScene.core;
    var solid = sunScene.solid;
    for (var i = 0; i < solid.length; i += 3) {
      ctx.globalAlpha = solid[i + 2];
      ctx.fillRect(solid[i], solid[i + 1], core, core);
    }
    ctx.globalAlpha = 1;
  }

  function renderSun(now) {
    if (!sunScene || !ctx) return;
    var core = sunScene.core;
    var still = motionMedia.matches;
    ctx.fillStyle = sunScene.accent;

    for (var i = 0; i < sunScene.marginal.length; i++) {
      var m = sunScene.marginal[i];
      var threshold = still ? m.b : m.b + flickerOffset(m.s, now, sunScene.amp);
      if (m.d <= threshold) continue;
      ctx.globalAlpha = m.a;
      ctx.fillRect(m.x, m.y, core, core);
    }
    ctx.globalAlpha = 1;
  }

  // For the readout and hero-knockout.js, in CSS pixels.
  function publishBodies(state) {
    var scale = state.dpr;
    var rect = canvas.getBoundingClientRect();
    window.__skyBodies = {
      top: rect.top,
      left: rect.left,
      sun: sunScene && sunScene.disc
        ? { x: sunScene.disc.x / scale, y: sunScene.disc.y / scale, r: sunScene.disc.radius / scale }
        : null,
      moon: moonScene && moonScene.centre
        ? { x: moonScene.centre.x / scale, y: moonScene.centre.y / scale, r: moonScene.centre.r / scale }
        : null,
      // figureHits still holds the last dark frame's list by day.
      figures: state.dark ? figureHits : []
    };
  }

  function skyDate() {
    var api = window.__portfolioSky;
    return api && api.clock ? api.clock() : new Date();
  }

  var accentCache = "";
  var accentPhase = null;

  function pageInk() {
    return getComputedStyle(document.documentElement).getPropertyValue("--page").trim() || "#eee9df";
  }

  function accentInk() {
    var phase = document.documentElement.dataset.sky;
    if (phase !== accentPhase || !accentCache) {
      accentPhase = phase;
      accentCache = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#9d4429";
    }
    return accentCache;
  }

  function moonInk(night) {
    return night ? "#e4dac8" : "#f7f1e4";
  }

  function renderScene(now) {
    if (!base || !base.width || !base.height || !ctx) return;
    // Copying the whole sky is cheaper than tracking what moved.
    ctx.clearRect(0, 0, base.width, base.height);
    ctx.drawImage(base, 0, 0);
    renderRidge(now);
    drawMoon(ctx, moonScene, moonInk(isNight()), now, motionMedia.matches);
    renderSun(now);

    var state = baseState();
    if (!state) return;
    if (state.dark) drawConstellations(ctx, state, skyDate(), effects.stars, effects.hovered);
    paintClouds(ctx, state, now);
    var sunDisc = sunScene && sunScene.disc;
    var moonDisc = moonScene && moonScene.centre;
    var moonTone = moonInk(state.dark);
    var accent = accentInk();

    // The sun's is in the page colour, to cut through its own corona.
    if (effects.bodyHover === "sun") drawBodyHalo(ctx, state, sunDisc, pageInk(), 1, now);
    if (effects.bodyHover === "moon") drawBodyHalo(ctx, state, moonDisc, moonTone, 1, now);

    if (effects.bodyPulse) {
      var disc = effects.bodyPulse.kind === "sun" ? sunDisc : moonDisc;
      var ink = effects.bodyPulse.kind === "sun" ? accent : moonTone;
      if (!disc || !drawBodyPulse(ctx, state, disc, ink, effects.bodyPulse, now)) effects.bodyPulse = null;
    }

    if (effects.snow) drawSnow(ctx, state, now);
    if (effects.ridge) drawRidge(ctx, state);
    publishBodies(state);
    budget.sunCells = sunScene ? sunScene.marginal.length : 0;
    budget.wisps = ridgeScene ? ridgeScene.motes.length : 0;
  }

  function sunFrame(now) {
    if (sunPaused) return;
    if (now - lastSunFrame < 1000 / 24) return;
    lastSunFrame = now;
    renderScene(now);
  }

  function stopSunLoop() {
    sunPaused = true;
  }

  function startSunLoop() {
    sunPaused = false;
  }

  function snapshotBase(state) {
    if (!base) {
      base = document.createElement("canvas");
      baseCtx = base.getContext("2d", { alpha: true });
    }
    if (base.width !== state.width || base.height !== state.height) {
      base.width = state.width;
      base.height = state.height;
    }
    baseCtx.clearRect(0, 0, state.width, state.height);
    baseCtx.drawImage(canvas, 0, 0);
  }

  function draw() {
    var state = baseState();
    if (!state || !state.skyline || !state.celestial || !state.celestial.sun) {
      if (tries++ < 80) window.setTimeout(draw, 80);
      return;
    }

    ensureCanvas();
    tries = 0;

    if (canvas.width !== state.width || canvas.height !== state.height) {
      canvas.width = state.width;
      canvas.height = state.height;
      canvas.style.width = state.cssWidth + "px";
      canvas.style.height = state.cssHeight + "px";
    }

    invalidateClouds();
    ctx.clearRect(0, 0, state.width, state.height);
    stopSunLoop();
    sunScene = null;
    ridgeScene = null;
    moonScene = null;

    // In degrees, unlike older versions of suncalc.
    var altitude = state.celestial.sun.altitude;
    var night = isNight();
    var colors = palette(altitude);
    var glowX = clamp(Math.round(state.celestial.sun.x), 0, state.width - 1);

    // The page turns at -6, but the sky fades until -18 and lets the stars out slowly.
    var veil = typeof state.veil === "number" ? state.veil : (altitude > -6 ? 1 : clamp((altitude + 18) / 12, 0, 1));

    if (veil > 0.01) {
      ctx.save();
      clipSky(state);
      ctx.globalAlpha = veil;
      drawDitheredSky(state, colors);
      drawAfterglow(state, altitude, glowX);

      ctx.globalAlpha = 1;
      ctx.restore();
    }

    buildRidge(state, night ? "#e4dac8" : colors.top, night);
    moonScene = buildMoon(state);
    buildSun(state, altitude);
    paintSunSolids();
    paintMoonSolids(ctx, moonScene, moonInk(night));
    snapshotBase(state);
    renderScene(sceneNow());
    startSunLoop();
  }

  function redrawSoon() {
    window.clearTimeout(redrawSoon.timer);
    redrawSoon.timer = window.setTimeout(draw, 180);
  }

  onFrame(sunFrame);
  onSkyPhase(redrawSoon);
  window.addEventListener("skylayout", redrawSoon);
  window.addEventListener("skyclockstep", draw);
  if (motionMedia.addEventListener) motionMedia.addEventListener("change", redrawSoon);
  else if (motionMedia.addListener) motionMedia.addListener(redrawSoon);
  window.addEventListener("resize", redrawSoon, { passive: true });

  // sky-v3 stops while the tab is hidden, so by now the sun is out of date.
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) redrawSoon();
  });

  // The sun moves about a pixel a minute, and a redraw costs 23ms.
  window.setInterval(draw, 30000);

  draw();
})();
