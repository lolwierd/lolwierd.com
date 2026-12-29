// What there is to see by day: fog lying in the passes and the valley, and griffons
// riding the thermals.

import {
  clamp,
  smoothstep,
  lerp,
  hash,
  hash2,
  valueNoise,
  warpedField,
  bayerThreshold,
  isNight,
  onSkyPhase,
  onFrame,
  sceneNow,
  motionMedia,
  budget,
  baseState,
  addLayer,
  cssColor
} from "./sky-shared.js";

(function () {
  var canvas = null;
  var ctx = null;
  var state = null;
  var width = 0;
  var height = 0;
  var dpr = 1;
  var reducedMotion = motionMedia.matches;

  // Reduced motion shows this one moment.
  var FIXED_TIME = 21437;

  var INK = "#293039";

  // The page colour. rebuild() reads it from the stylesheet.
  var paperInk = "";

  var pools = null;

  // The fog is worked out seven times a second and held in between: noise for every cell
  // is most of a frame.
  var POOL_FIELD_MS = 140;

  var POOL_PEAK = 0.34;
  var POOL_ALPHA_STEPS = 5;
  var lastPoolField = 0;
  var birds = [];
  var nextBird = Infinity;

  // A ceiling. They leave faster than they arrive, so it is seldom reached.
  var MAX_BIRDS = 4;

  // Birds keep their own clock. It follows the scene's hour, so they are carried along
  // when a whole day is run in thirty seconds.
  var flightClock = 0;
  var lastRealTime = 0;
  var lastSceneTime = 0;
  var timeScale = 1;
  var lastDraw = 0;

  // How high the ground stands on either side of a column. Fog collects where the skyline
  // falls below its shoulders. Measured from the highest peak instead, it would cover the
  // whole low side of the range.
  function shoulderOf(skyline, x, reach, stride) {
    var highest = skyline[x];
    for (var offset = -reach; offset <= reach; offset += stride) {
      var probe = x + offset;
      if (probe < 0 || probe >= width) continue;
      if (skyline[probe] < highest) highest = skyline[probe];
    }
    return highest;
  }

  // Ink disappears against dark rock, so whatever crosses it prints in paper.
  function paperAt(x, y) {
    var px = clamp(Math.round(x), 0, width - 1);
    var py = clamp(Math.round(y), 0, height - 1);
    if (py < state.skyline[px]) return false;
    return state.luminance[py * width + px] < 118;
  }

  // Fog is thickest at first light and burns off by mid-morning. It stops well short of
  // zero, because under a third no cell passes the dither and it vanishes all at once.
  function fogSeason() {
    return 0.40 + 0.60 * (1 - smoothstep(3, 30, state.celestial.sun.altitude));
  }

  // The valley floor only fills at the ends of the day.
  function valleySeason() {
    return 1 - smoothstep(1, 15, state.celestial.sun.altitude);
  }

  function pushCell(cells, x, y, weight, low, seed, rise) {
    cells.push({
      x: x,
      y: y,
      weight: weight,
      low: low,
      // Always paper on the valley floor, where mixed inks read as noise.
      paper: low || paperAt(x, y),
      // How far it climbs before it dissolves.
      rise: rise,
      phase: hash2(x, y, seed + 71),
      threshold: bayerThreshold(x, y),
      seed: hash2(x, y, seed + 53),
      lit: 0
    });
  }

  function buildPools() {
    var skyline = state.skyline;
    var cells = [];
    var seed = width * 11 + height * 23 + 6607;
    var step = Math.max(1, Math.round(dpr));
    var budgetCap = state.portrait ? 6500 : 15000;

    // Wide enough to find passes rather than notches in the trace.
    var reach = Math.round(width * 0.075);
    var stride = Math.max(1, Math.round(width * 0.004));
    var reference = height * 0.070;

    var x;
    var y;

    for (x = 0; x < width; x += step) {
      var edge = skyline[x];
      if (edge >= height) continue;

      var dip = edge - shoulderOf(skyline, x, reach, stride);
      var depth = smoothstep(0.10, 0.88, dip / reference);
      if (depth <= 0.02) continue;

      var fall = Math.round(height * (0.022 + depth * 0.085));
      var overtop = Math.round(depth * depth * height * 0.022);

      for (var d = -overtop; d <= fall; d++) {
        y = edge + d;
        if (y < 0 || y >= height) continue;

        // Densest at the surface, thinning into the basin and into the air above.
        var vertical = d < 0
          ? 1 - smoothstep(0, Math.max(1, overtop), -d)
          : 1 - smoothstep(0, fall, d) * 0.85;
        var weight = depth * vertical;
        if (weight <= 0.05) continue;
        if (hash2(x, y, seed) > weight * 0.62) continue;

        pushCell(cells, x, y, weight, false, seed, height * (0.010 + hash2(x, y, seed + 29) * 0.022));
      }
    }

    // The valley floor fills to a level, which wanders so that it never looks ruled.
    var valleyTop = state.ridgeTop + (height - state.ridgeTop) * 0.42;
    var deckBase = valleyTop + (height - valleyTop) * 0.34;
    var deckSoft = height * 0.045;

    for (x = 0; x < width; x += step) {
      var surface = deckBase +
        (valueNoise(x * 0.0016, 11.5, seed + 7) - 0.5) * height * 0.075 +
        (valueNoise(x * 0.0064, 27.5, seed + 9) - 0.5) * height * 0.028;

      var floorY = Math.min(height - 1, Math.round(surface + deckSoft + height * 0.30));

      for (y = Math.round(surface - deckSoft); y <= floorY; y += step) {
        if (y < 0 || y >= height) continue;
        if (y < skyline[x]) continue;

        var below = y - surface;
        var vWeight = smoothstep(-deckSoft, deckSoft * 0.55, below);

        // Thins again further down, or the bottom of the frame is a flat wall.
        vWeight *= 1 - smoothstep(deckSoft, height * 0.30, below) * 0.55;
        if (vWeight <= 0.06) continue;
        if (hash2(x, y, seed + 5) > vWeight * 0.78) continue;

        pushCell(cells, x, y, vWeight, true, seed, height * (0.016 + hash2(x, y, seed + 31) * 0.036));
      }
    }

    // A phone's crop may have no real pass in it. This few cells look like dust.
    if (cells.length < 600) return;

    // Sampled down, so the cost of a frame does not grow with the screen.
    var keepStep = Math.max(1, Math.ceil(cells.length / budgetCap));
    pools = [];
    for (var i = 0; i < cells.length; i += keepStep) pools.push(cells[i]);
    lastPoolField = 0;
  }

  function drawPools(now) {
    var season = fogSeason();
    var valley = valleySeason();
    var resolve = now - lastPoolField >= POOL_FIELD_MS;

    if (resolve) {
      lastPoolField = now;
      var t = now * 0.0000042;

      // The sample point moves and the cells do not, so the fog drifts and rises and
      // cannot leave the valley.
      var flow = now * 0.000042;
      var climb = now * 0.000027;

      for (var i = 0; i < pools.length; i++) {
        var cell = pools[i];
        var live = cell.low ? season * valley : season;
        if (live <= 0.02) {
          cell.lit = 0;
          continue;
        }

        var field = warpedField(
          cell.x * 0.0016 - flow,
          cell.y * 0.0042 - climb + cell.seed * 3,
          t,
          733,
          3
        );

        var swell = 0.5 + 0.5 * Math.sin(now * 0.000068 + cell.seed * 6.28);
        var density = cell.weight * live * (0.30 + field * 0.78 + swell * 0.16);
        cell.lit = density >= cell.threshold * 0.58
          ? clamp(density * 0.36, 0, POOL_PEAK)
          : 0;
      }
    }

    // The dots also climb, and thin out near the top.
    var lifting = 0.35 + 0.65 * (1 - smoothstep(2, 26, state.celestial.sun.altitude));

    var inkBuckets = [];
    var paperBuckets = [];
    var b;
    var unit = Math.max(1, Math.round(dpr));
    var drawn = 0;

    for (var k = 0; k < pools.length; k++) {
      var c = pools[k];
      if (c.lit < 0.005) continue;

      // A cycle of its own for each dot, so there is never a pulse.
      var span = c.phase * 0.55 + 0.45;
      var cycle = (now * 0.000045 * span + c.phase) % 1;
      var rise = Math.round(cycle * c.rise * lifting);
      var fade = 1 - smoothstep(0.62, 1, cycle);
      var alpha = c.lit * fade;
      if (alpha < 0.005) continue;

      var sy = c.y - rise;
      if (sy < 0) continue;

      b = clamp(Math.round((alpha / POOL_PEAK) * (POOL_ALPHA_STEPS - 1)), 0, POOL_ALPHA_STEPS - 1);
      var target = c.paper ? paperBuckets : inkBuckets;
      if (!target[b]) target[b] = new Path2D();
      target[b].rect(c.x, sy, unit, unit);
      drawn++;
    }

    for (b = 0; b < POOL_ALPHA_STEPS; b++) {
      var level = POOL_PEAK * ((b + 1) / POOL_ALPHA_STEPS);
      if (inkBuckets[b]) {
        ctx.globalAlpha = level;
        ctx.fillStyle = INK;
        ctx.fill(inkBuckets[b]);
      }
      if (paperBuckets[b]) {
        // Paper on rock is weaker than ink on paper.
        ctx.globalAlpha = Math.min(1, level * 1.5);
        ctx.fillStyle = paperInk;
        ctx.fill(paperBuckets[b]);
      }
    }

    budget.poolCells = drawn;
  }

  // A bird holds one long line across the valley and the air bends it: two slow sines on
  // its height. depth sets its size, speed, height and ink together, from 0 close by to 1
  // far off.
  function spawn(seed, count) {
    var ceiling = Math.max(1, state.ridgeTop);
    var rightward = hash(seed + 5) > 0.5;

    // The clear air above the range, and the slope in front of it.
    var skyTop = height * 0.07;
    var skyFloor = ceiling * 0.92;
    var slopeTop = ceiling * 1.04;
    var slopeFloor = Math.min(height * 0.80, ceiling + height * 0.30);

    for (var i = 0; i < count; i++) {
      var s = seed + i * 977;
      var depth = Math.pow(hash(s + 15), 0.72);
      var nearness = lerp(1, 0.34, depth);

      // Most keep to the open sky, some climb into it off the slope, some fly the face.
      var mode = hash(s + 17);
      var entry;
      var exit;

      if (mode < 0.52) {
        entry = lerp(skyTop, skyFloor, hash(s + 18));
        exit = lerp(skyTop, skyFloor, hash(s + 19));
      } else if (mode < 0.78) {
        entry = lerp(slopeTop, slopeFloor, hash(s + 18));
        exit = lerp(skyTop, skyFloor * 0.8, hash(s + 19));
      } else {
        entry = lerp(slopeTop, slopeFloor, hash(s + 18));
        exit = lerp(slopeTop, slopeFloor, hash(s + 19));
      }

      var margin = width * 0.10;

      birds.push({
        start: flightClock + i * (900 + hash(s + 2) * 2200),

        // Twenty seconds for a near one, a minute for a far one.
        duration: lerp(21000, 62000, depth) * (0.88 + hash(s + 3) * 0.26),

        depth: depth,
        x0: rightward ? -margin : width + margin,
        x1: rightward ? width + margin : -margin,
        entry: entry,
        exit: exit,

        // Under two long undulations over the crossing, and a shorter one on top.
        f1: (0.8 + hash(s + 6) * 1.0) * Math.PI * 2,
        f2: (2.0 + hash(s + 7) * 1.6) * Math.PI * 2,
        a1: height * (0.018 + hash(s + 8) * 0.030) * nearness,
        a2: height * (0.006 + hash(s + 9) * 0.012) * nearness,
        p1: hash(s + 20) * Math.PI * 2,
        p2: hash(s + 21) * Math.PI * 2,

        span: (7.0 + hash(s + 10) * 4.0) * dpr * nearness * 1.55,
        scale: 0.86 + hash(s + 12) * 0.30,
        sway: 0.6 + hash(s + 22) * 0.8
      });
    }
  }

  // Nothing soars before the sun has warmed the rock.
  function thermal() {
    return smoothstep(3, 32, state.celestial.sun.altitude);
  }

  function scheduleBird(now) {
    var lift = thermal();
    if (lift <= 0.02) {
      nextBird = now + 4000;
      return;
    }

    // One over a cool slope, all of them over a midday one.
    var most = Math.round(lerp(1, MAX_BIRDS, lift));
    if (birds.length >= most) {
      nextBird = now + 5000;
      return;
    }

    var seed = Math.floor(now) ^ (width * 3);
    // Squared, so one is usual and three are rare.
    var roll = hash(seed + 11);
    spawn(seed, Math.min(1 + Math.floor(roll * roll * 3), most - birds.length));

    nextBird = now + lerp(26000, 8000, lift) + hash(seed + 13) * lerp(14000, 9000, lift);
  }

  // Where a bird is once it has flown t of its crossing.
  function birdAt(bird, t) {
    var glide = smoothstep(0, 1, clamp(t, 0, 1));
    return {
      x: lerp(bird.x0, bird.x1, t),
      y: lerp(bird.entry, bird.exit, glide) +
        Math.sin(t * bird.f1 + bird.p1) * bird.a1 +
        Math.sin(t * bird.f2 + bird.p2) * bird.a2
    };
  }

  function drawBird(bird) {
    var age = flightClock - bird.start;
    if (age < 0) return;

    var life = age / bird.duration;
    var here = birdAt(bird, life);
    var cx = here.x;
    var cy = here.y;

    if (cx < -60 || cx > width + 60 || cy < 0 || cy > height) return;

    var presence = smoothstep(0, 0.09, life) * (1 - smoothstep(0.88, 1, life));
    if (presence <= 0.01) return;

    // Tilted along its own path. The absolute value keeps one flying left upright.
    var step = 0.006;
    var ahead = birdAt(bird, Math.min(1, life + step));
    var behind = birdAt(bird, Math.max(0, life - step));
    var tilt = Math.atan2(ahead.y - behind.y, Math.abs(ahead.x - behind.x) + 0.0001) * 0.62;

    var cosB = Math.cos(tilt);
    var sinB = Math.sin(tilt);

    var breathe = 0.78 + 0.22 * Math.sin(life * Math.PI * 2 * bird.sway + bird.p1);
    var spread = bird.span * bird.scale * breathe;
    var unit = Math.max(1, Math.round(dpr));
    var alpha = clamp(lerp(0.54, 0.26, bird.depth) * presence, 0, 0.56);

    ctx.fillStyle = paperAt(cx, cy) ? paperInk : INK;

    // The body.
    ctx.globalAlpha = alpha;
    ctx.fillRect(Math.round(cx), Math.round(cy), unit, unit * 2);

    // Wings in a shallow V, drooping at the tips.
    for (var side = -1; side <= 1; side += 2) {
      var cells = Math.max(3, Math.round(spread / unit));

      for (var c = 1; c <= cells; c++) {
        var along = c / cells;
        var wx = side * along * spread;
        var wy = -Math.pow(along, 0.78) * spread * 0.34;
        if (along > 0.86) wy += spread * 0.20;

        var rx = wx * cosB - wy * sinB;
        var ry = wx * sinB + wy * cosB;

        ctx.globalAlpha = alpha * (1 - along * 0.22);
        ctx.fillRect(Math.round(cx + rx), Math.round(cy + ry), unit, unit);
      }
    }
  }

  function drawBirds() {
    for (var i = birds.length - 1; i >= 0; i--) {
      if (flightClock - birds[i].start >= birds[i].duration) {
        birds.splice(i, 1);
        continue;
      }
      drawBird(birds[i]);
    }

    budget.birds = birds.length;
  }

  // Expects state to be the latest.
  function rebuild() {
    width = state.width;
    height = state.height;
    dpr = state.dpr;

    paperInk = cssColor("--page", "#eee9df");

    if (!canvas) {
      canvas = addLayer("day-atmosphere", 1);
      ctx = canvas.getContext("2d");
    }
    canvas.width = width;
    canvas.height = height;

    birds = [];
    pools = null;
    flightClock = 0;
    lastRealTime = 0;
    draw(reducedMotion ? FIXED_TIME : sceneNow());
  }

  // On the first daylight after a build, which may be long after it.
  function startDay() {
    buildPools();
    // Soon, because a visit is short.
    nextBird = flightClock + 2000 + hash2(width, height, 907) * 1000;
  }

  function draw(now) {
    ctx.clearRect(0, 0, width, height);

    if (isNight()) {
      budget.poolCells = 0;
      budget.birds = 0;
      return;
    }

    if (!pools) startDay();
    drawPools(now);
    drawBirds();
  }

  // Size only. A rebuild resets the flight clock, and a day run changes phase as it goes.
  function geometryChanged(next) {
    return !state || next.width !== width || next.height !== height;
  }

  // How fast the scene's hour moves against real time: 1 on an ordinary visit, thousands
  // during a day run.
  function measureTimeScale(now) {
    var hour = window.__portfolioSky.clock().getTime();

    if (!lastRealTime) {
      lastRealTime = now;
      lastSceneTime = hour;
      return;
    }

    var realStep = now - lastRealTime;
    var sceneStep = hour - lastSceneTime;
    lastRealTime = now;
    lastSceneTime = hour;

    if (realStep <= 0) return;

    // At the full speed of a day run they would only flicker.
    var rate = clamp(sceneStep / realStep, 1, 20);

    timeScale = lerp(timeScale, rate, 0.25);

    // Capped, so coming back to the tab does not send them all across.
    flightClock += Math.min(realStep, 120) * timeScale;
  }

  function tick(now) {
    var next = baseState();
    if (!next) return;

    var moved = geometryChanged(next);

    // Every frame, because the sun is in here as well as the geometry.
    state = next;
    if (moved) rebuild();
    measureTimeScale(now);

    if (isNight()) {
      // Dropped rather than paused, so daybreak starts with an empty sky.
      if (birds.length) {
        birds.length = 0;
        budget.birds = 0;
        draw(now);
      }
      return;
    }

    if (now - lastDraw < 1000 / 24) return;
    lastDraw = now;

    if (flightClock >= nextBird) scheduleBird(flightClock);
    draw(now);
  }

  motionMedia.addEventListener("change", function () {
    reducedMotion = motionMedia.matches;
    if (state) rebuild();
  });

  // The loop does not run under reduced motion, so a change of phase has to repaint.
  onSkyPhase(function () {
    window.setTimeout(function () {
      if (!state) return;
      if (isNight()) {
        birds.length = 0;
        budget.birds = 0;
      }
      draw(reducedMotion ? FIXED_TIME : sceneNow());
    }, 60);
  });

  function waitForScene() {
    var first = baseState();
    if (first) {
      state = first;
      rebuild();
      return;
    }
    window.setTimeout(waitForScene, 120);
  }

  // The loop may be stopped, so a new layout is taken from the events as well.
  function adopt() {
    var next = baseState();
    if (!next || !geometryChanged(next)) return;
    state = next;
    rebuild();
  }

  window.addEventListener("skylayout", adopt);
  window.addEventListener("resize", adopt, { passive: true });
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) adopt();
  });

  onFrame(tick);
  waitForScene();

  window.__dayAtmosphere = {
    birdNow: function () {
      // Whatever the slope is doing. Somebody asked for one.
      if (state && !isNight()) spawn(Math.floor(performance.now()) ^ (width * 7), 1);
    }
  };
})();
