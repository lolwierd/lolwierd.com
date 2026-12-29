// Dots on the range itself: glints on the snow, and shadow shifting in the valleys.

import {
  clamp,
  smoothstep,
  hash2,
  bayerThreshold,
  baseState,
  addLayer,
  terrainExposure,
  onFrame,
  sceneNow,
  motionMedia
} from "./sky-shared.js";

(function () {
  var FIXED_TIME = 1400;
  var FRAME_MS = 1000 / 30;

  var canvas = null;
  var ctx = null;
  var state = null;

  var snowCrystals = [];
  var shadowDots = [];

  var mouse = { x: -1000, y: -1000, speed: 0, lastX: 0, lastY: 0, lastT: 0 };
  var last = 0;
  var tries = 0;
  var resizeTimer = 0;
  var width = 0;
  var height = 0;
  var dpr = 1;

  window.addEventListener("pointermove", function (e) {
    var now = performance.now();
    var dt = Math.max(1, now - (mouse.lastT || now));
    var dx = e.clientX * dpr - mouse.lastX;
    var dy = e.clientY * dpr - mouse.lastY;
    mouse.x = e.clientX * dpr;
    mouse.y = e.clientY * dpr;
    mouse.speed = Math.min(3.0, Math.hypot(dx / dt, dy / dt));
    mouse.lastX = mouse.x;
    mouse.lastY = mouse.y;
    mouse.lastT = now;
  }, { passive: true });

  // Interfering waves, 0 to 1, so the dots do not change as one sheet.
  function ditherWave(x, y, t, freq, seed) {
    var u = x * freq + ((seed & 255) * 0.031);
    var v = y * freq + (((seed >> 8) & 255) * 0.047);

    var w1 = Math.sin(u * 1.6 + t * 0.28 + Math.cos(v * 2.2 + t * 0.19));
    var w2 = Math.cos(v * 1.8 - t * 0.23 + Math.sin(u * 1.4 + t * 0.16));
    var w3 = Math.sin((u + v) * 1.1 + t * 0.35);

    return (w1 * 0.45 + w2 * 0.40 + w3 * 0.15) * 0.5 + 0.5;
  }

  // Both of these swap x and y in the dither matrix, on purpose: it is used transposed here.
  function seedSnowCrystals() {
    snowCrystals = [];

    var step = Math.max(2, Math.round(2.0 * dpr));
    var seed = width * 23 + height * 41 + 50101;

    for (var y = 0; y < height; y += step) {
      for (var x = 0; x < width; x += step) {
        var ridgeY = state.skyline[x];
        if (y < ridgeY + 3 * dpr) continue;

        var lum = state.luminance[y * width + x];
        if (lum < 135) continue;

        var snowWeight = smoothstep(135, 250, lum);
        var cellX = Math.floor(x / step);
        var cellY = Math.floor(y / step);

        if (hash2(cellX, cellY, seed) > 0.04 + snowWeight * 0.22) continue;

        snowCrystals.push({
          x: x,
          y: y,
          weight: snowWeight,
          phase: hash2(cellX, cellY, seed + 11) * Math.PI * 2,
          bayerCut: bayerThreshold(cellY, cellX),
          sparkleSpeed: 0.6 + hash2(cellX, cellY, seed + 17) * 0.8
        });
      }
    }
  }

  function seedShadowCouloirs() {
    shadowDots = [];

    var step = Math.max(3, Math.round(2.8 * dpr));
    var seed = width * 17 + height * 31 + 60201;

    for (var y = 0; y < height; y += step) {
      for (var x = 0; x < width; x += step) {
        var ridgeY = state.skyline[x];
        if (y < ridgeY + 4 * dpr) continue;

        var lum = state.luminance[y * width + x];
        if (lum > 115) continue;

        var shadowWeight = smoothstep(115, 20, lum);
        var cellX = Math.floor(x / step);
        var cellY = Math.floor(y / step);

        if (hash2(cellX, cellY, seed) > 0.03 + shadowWeight * 0.18) continue;

        shadowDots.push({
          x: x,
          y: y,
          weight: shadowWeight,
          bayerCut: bayerThreshold(cellY, cellX)
        });
      }
    }
  }

  function build() {
    var next = baseState();
    if (!next) {
      if (tries++ < 80) window.setTimeout(build, 80);
      return;
    }

    if (!canvas) {
      canvas = addLayer("sky-life", 0);
      ctx = canvas.getContext("2d");
    }
    state = next;
    width = state.width;
    height = state.height;
    dpr = state.dpr;
    canvas.width = width;
    canvas.height = height;

    seedSnowCrystals();
    seedShadowCouloirs();
    draw(motionMedia.matches ? FIXED_TIME : sceneNow());
    last = 0;
  }

  function drawSnowCrystals(now) {
    var exposure = state.dark ? terrainExposure(baseState().celestial) : 1;
    var t = now * 0.0005;
    ctx.fillStyle = state.dark ? "#c6d2db" : "#293039";

    for (var i = 0; i < snowCrystals.length; i++) {
      var dot = snowCrystals[i];

      var mdist = Math.hypot(dot.x - mouse.x, dot.y - mouse.y);
      var cursorGlint = mdist < 140 * dpr ? (1 - mdist / (140 * dpr)) * mouse.speed * 0.60 : 0;

      var wave = ditherWave(dot.x, dot.y, t * dot.sparkleSpeed, 0.004, 50501);
      var sparkle = 0.5 + 0.5 * Math.sin(dot.phase + t * 2.2 * dot.sparkleSpeed);

      var intensity = dot.weight * (0.20 + wave * 0.50 + sparkle * 0.30 + cursorGlint);

      if (intensity < dot.bayerCut * (state.dark ? 0.60 : 0.55)) continue;

      var alpha = (state.dark ? 0.28 : 0.22) * dot.weight * smoothstep(0.10, 0.70, intensity) + cursorGlint * 0.35;
      if (alpha < 0.02) continue;

      ctx.globalAlpha = clamp(alpha, 0, state.dark ? 0.45 : 0.38) * exposure;
      ctx.fillRect(dot.x, dot.y, 1, 1);
    }
  }

  function drawShadowCouloirs(now) {
    var t = now * 0.0002;
    var daylight = 0.85 + 0.15 * Math.sin(t * 0.3 + 1.1);
    ctx.fillStyle = state.dark ? "#0b0e13" : "#eee9df";

    for (var i = 0; i < shadowDots.length; i++) {
      var dot = shadowDots[i];

      var wave = ditherWave(dot.x, dot.y, t, 0.0025, 60601);
      var density = dot.weight * (0.15 + wave * 0.85) * daylight;

      if (density < dot.bayerCut * 0.48) continue;

      ctx.globalAlpha = clamp((state.dark ? 0.12 : 0.16) + density * 0.18, 0, state.dark ? 0.28 : 0.35);
      ctx.fillRect(dot.x, dot.y, 1, 1);
    }
  }

  function draw(now) {
    ctx.clearRect(0, 0, width, height);
    drawShadowCouloirs(now);
    drawSnowCrystals(now);
  }

  function tick(now) {
    if (!state || (last && now - last < FRAME_MS)) return;
    last = now;
    draw(now);
  }

  onFrame(tick);
  window.addEventListener("skyphasechange", build);
  // sky-v3 also lays out without a window resize.
  window.addEventListener("skylayout", build);
  motionMedia.addEventListener("change", build);
  window.addEventListener("resize", function () {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(build, 90);
  }, { passive: true });

  build();
})();
