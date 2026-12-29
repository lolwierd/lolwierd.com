// The comets. Each leaves from one of sky-v3's stars, which this layer also makes twinkle
// and hides once a comet has used it.

import {
  clamp,
  smoothstep,
  randomBetween,
  hash,
  starSeats,
  baseState,
  addLayer,
  onFrame,
  sceneNow,
  motionMedia
} from "./sky-shared.js";

(function () {
  var FIXED_TIME = 1400;

  var canvas = null;
  var ctx = null;
  var state = null;
  var stars = [];
  var last = 0;
  var tries = 0;
  var resizeTimer = 0;

  var comet = {
    active: false,
    start: 0,
    launchDelay: 0,
    duration: 0,
    next: Infinity,
    x0: 0,
    y0: 0,
    dx: 1,
    dy: 0,
    distance: 0,
    tail: 0,
    seed: 0,
    originIndex: -1,
    headRadius: 0
  };

  // The same stars as sky-v3, so a comet leaves from one that is already there.
  function seedStars() {
    if (!state.dark) return [];
    var count = state.cssWidth < state.cssHeight ? 108 : 168;
    return starSeats(state, count + 24).slice(0, count);
  }

  // From 0 to 1 as a star that a comet has used comes back.
  function recoveryFactor(star, now) {
    if (!star.recoverEnd || now >= star.recoverEnd) return 1;
    if (now < star.recoverStart) return 0;
    return smoothstep(star.recoverStart, star.recoverEnd, now);
  }

  function cometHasLaunched(now) {
    return comet.active && now >= comet.start + comet.launchDelay;
  }

  function maskSpentStars(now) {
    var dpr = state.dpr;
    ctx.fillStyle = "#0b0e13";

    for (var i = 0; i < stars.length; i++) {
      var star = stars[i];
      var factor = recoveryFactor(star, now);
      var isOrigin = i === comet.originIndex && cometHasLaunched(now);
      if (!isOrigin && factor >= 0.999) continue;

      var mask = isOrigin ? 1 : 1 - factor;
      var radius = Math.ceil((star.bright ? 4.5 : 3.2) * dpr);
      ctx.globalAlpha = clamp(mask, 0, 1);
      ctx.fillRect(
        Math.round(star.x - radius),
        Math.round(star.y - radius),
        radius * 2 + 1,
        radius * 2 + 1
      );
    }
  }

  function drawRidgeClean() {
    var depth = Math.ceil(20 * state.dpr);
    ctx.fillStyle = "#0b0e13";
    ctx.globalAlpha = 1;

    for (var x = 0; x < state.width; x++) {
      var edge = state.skyline[x];
      if (edge <= 0 || edge >= state.height) continue;
      var top = Math.max(0, edge - depth);
      ctx.fillRect(x, top, 1, edge - top);
    }
  }

  function drawStars(now) {
    var dpr = state.dpr;
    var core = Math.max(1, Math.round(dpr));
    ctx.fillStyle = "#eee6d8";

    for (var i = 0; i < stars.length; i++) {
      if (i === comet.originIndex && cometHasLaunched(now)) continue;

      var star = stars[i];
      var recovery = recoveryFactor(star, now);
      if (recovery <= 0) continue;

      var primary = 0.5 + 0.5 * Math.sin((now / Math.max(1800, star.period * 0.92)) * Math.PI * 2 + star.phase);
      var secondary = 0.5 + 0.5 * Math.sin((now / Math.max(3000, star.period * 1.55)) * Math.PI * 2 + star.phase * 1.71);
      var pulse = primary * 0.68 + secondary * 0.32;
      var glint = Math.pow(pulse, 3.4);
      var alpha = (0.006 + glint * 0.105) * (0.62 + star.magnitude * 0.38) * recovery;

      var edge = state.skyline[clamp(Math.round(star.x), 0, state.width - 1)];
      var horizon = smoothstep(0, 40 * dpr, edge - star.y);
      alpha *= horizon;
      if (alpha < 0.008) continue;

      var sx = Math.round(star.x - core * 0.5);
      var sy = Math.round(star.y - core * 0.5);
      ctx.globalAlpha = clamp(alpha, 0, 0.15);
      ctx.fillRect(sx, sy, core, core);

      if (star.bright && pulse > 0.955) {
        var wink = smoothstep(0.955, 1, pulse) * 0.18 * horizon * recovery;
        ctx.globalAlpha = wink;
        ctx.fillRect(sx - core, sy, core, core);
        ctx.fillRect(sx + core, sy, core, core);
        ctx.fillRect(sx, sy - core, core, core);
        ctx.fillRect(sx, sy + core, core, core);
      }
    }
  }

  function pickOriginStar(now) {
    var candidates = [];
    var dpr = state.dpr;

    for (var i = 0; i < stars.length; i++) {
      var star = stars[i];
      if (recoveryFactor(star, now) < 0.999) continue;
      var x = clamp(Math.round(star.x), 0, state.width - 1);
      var clearance = state.skyline[x] - star.y;
      if (clearance < 100 * dpr) continue;
      if (star.x < state.width * 0.08 || star.x > state.width * 0.92) continue;
      if (star.magnitude < 0.48) continue;
      candidates.push(i);
    }

    if (!candidates.length) {
      for (i = 0; i < stars.length; i++) {
        if (recoveryFactor(stars[i], now) >= 0.999) candidates.push(i);
      }
    }

    if (!candidates.length) return -1;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  function traceTrajectory(origin, tail) {
    var best = null;
    var dpr = state.dpr;
    var step = Math.max(1, Math.round(1.5 * dpr));
    var maxDistance = Math.hypot(state.width, state.height) * 1.35;

    for (var attempt = 0; attempt < 18; attempt++) {
      var direction = Math.random() < 0.5 ? -1 : 1;
      var angle = randomBetween(14, 31) * Math.PI / 180;
      var dx = Math.cos(angle) * direction;
      var dy = Math.sin(angle);
      var collision = maxDistance;
      var kind = "screen";

      for (var distance = step; distance <= maxDistance; distance += step) {
        var x = origin.x + dx * distance;
        var y = origin.y + dy * distance;

        if (x < 0 || x >= state.width || y < 0 || y >= state.height) {
          collision = distance;
          break;
        }

        var ix = clamp(Math.round(x), 0, state.width - 1);
        if (y >= state.skyline[ix] - 1 * dpr) {
          collision = distance;
          kind = "mountain";
          break;
        }
      }

      if (!best || collision > best.collision) {
        best = { dx: dx, dy: dy, collision: collision, kind: kind };
      }

      if (collision > state.width * 0.34) break;
    }

    // Past the collision, so the tail follows the head behind the ridge.
    var followThrough = tail * (best.kind === "mountain" ? 0.92 : 1.05);
    best.distance = best.collision + followThrough;
    return best;
  }

  function scheduleNext(now, first) {
    comet.next = now + (first ? randomBetween(12000, 42000) : randomBetween(85000, 260000));
  }

  function scheduleComet(now) {
    var originIndex = pickOriginStar(now);
    if (originIndex < 0) {
      scheduleNext(now, false);
      return;
    }

    var origin = stars[originIndex];
    var tail = randomBetween(0.15, 0.23) * state.width;
    var trajectory = traceTrajectory(origin, tail);
    var mobile = state.cssWidth < 768;
    // Pixels a second. A crossing takes seven to nine seconds.
    var speed = randomBetween(mobile ? 75 : 105, mobile ? 105 : 145) * state.dpr;

    comet.active = true;
    comet.start = now;
    comet.launchDelay = randomBetween(500, 900);
    comet.duration = trajectory.distance / speed * 1000;
    comet.x0 = origin.x;
    comet.y0 = origin.y;
    comet.dx = trajectory.dx;
    comet.dy = trajectory.dy;
    comet.distance = trajectory.distance;
    comet.tail = tail;
    comet.seed = Math.floor(Math.random() * 2147483647);
    comet.originIndex = originIndex;
    comet.headRadius = randomBetween(2.7, 3.6) * state.dpr;
    comet.next = Infinity;
  }

  function finishComet(now) {
    var star = stars[comet.originIndex];
    star.recoverStart = now + randomBetween(18000, 52000);
    star.recoverEnd = star.recoverStart + randomBetween(9000, 18000);
    comet.active = false;
    comet.originIndex = -1;
    scheduleNext(now, false);
  }

  function armFirstComet(now) {
    comet.active = false;
    comet.originIndex = -1;
    scheduleNext(now, true);
  }

  function drawLaunchStar(now) {
    var progress = clamp((now - comet.start) / comet.launchDelay, 0, 1);
    var pulse = 0.5 + 0.5 * Math.sin(progress * Math.PI * 3.0);
    var unit = Math.max(1, Math.round(state.dpr));
    var alpha = 0.18 + smoothstep(0.05, 1, progress) * 0.42 + pulse * 0.10;

    ctx.fillStyle = "#eee6d8";
    ctx.globalAlpha = clamp(alpha, 0, 0.74);
    ctx.fillRect(Math.round(comet.x0), Math.round(comet.y0), unit, unit);
    ctx.globalAlpha *= 0.45;
    ctx.fillRect(Math.round(comet.x0 - unit), Math.round(comet.y0), unit, unit);
    ctx.fillRect(Math.round(comet.x0 + unit), Math.round(comet.y0), unit, unit);
    ctx.fillRect(Math.round(comet.x0), Math.round(comet.y0 - unit), unit, unit);
    ctx.fillRect(Math.round(comet.x0), Math.round(comet.y0 + unit), unit, unit);
  }

  function skyPixel(x, y) {
    if (x < 0 || x >= state.width || y < 0 || y >= state.height) return false;
    var ix = clamp(Math.round(x), 0, state.width - 1);
    return y < state.skyline[ix];
  }

  function drawCometHead(x, y, fade) {
    var radius = comet.headRadius;
    var minX = Math.floor(x - radius * 1.35);
    var maxX = Math.ceil(x + radius * 1.35);
    var minY = Math.floor(y - radius * 1.35);
    var maxY = Math.ceil(y + radius * 1.35);

    ctx.fillStyle = "#eee6d8";

    for (var py = minY; py <= maxY; py++) {
      for (var px = minX; px <= maxX; px++) {
        if (!skyPixel(px, py)) continue;
        var ox = (px - x) / radius;
        var oy = (py - y) / radius;
        var radial = Math.sqrt(ox * ox + oy * oy);
        if (radial > 1.18) continue;

        // Stretched back along the path.
        var behind = -(ox * comet.dx + oy * comet.dy);
        var envelope = clamp(1 - radial, 0, 1) + clamp(behind, 0, 0.7) * 0.16;
        var keep = 0.18 + envelope * 0.92;
        if (hash(comet.seed + px * 31 + py * 73) > keep) continue;

        ctx.globalAlpha = clamp(fade * (0.20 + envelope * 0.80), 0, 0.96);
        ctx.fillRect(px, py, 1, 1);
      }
    }

    if (skyPixel(x, y)) {
      ctx.globalAlpha = 0.98 * fade;
      ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
    }
  }

  function drawComet(now) {
    if (!comet.active) return;

    if (!cometHasLaunched(now)) {
      drawLaunchStar(now);
      return;
    }

    var progress = (now - (comet.start + comet.launchDelay)) / comet.duration;
    if (progress >= 1) {
      finishComet(now);
      return;
    }

    // Only the start fades. It ends by passing behind the ridge or out of the frame.
    var fade = smoothstep(0, 0.025, progress);
    var travelled = comet.distance * progress;
    var x = comet.x0 + comet.dx * travelled;
    var y = comet.y0 + comet.dy * travelled;
    var nx = -comet.dy;
    var ny = comet.dx;
    var dpr = state.dpr;
    var visibleTail = comet.tail * smoothstep(0, 0.12, progress);

    ctx.fillStyle = "#eee6d8";

    for (var distance = 0; distance <= visibleTail; distance++) {
      var t = visibleTail ? distance / visibleTail : 0;
      var tx = Math.round(x - comet.dx * distance);
      var ty = Math.round(y - comet.dy * distance);
      if (!skyPixel(tx, ty)) continue;

      var taper = Math.pow(1 - t, 1.48);
      var alpha = fade * taper * (0.15 + (1 - t) * 0.70);
      if (alpha < 0.01) continue;

      ctx.globalAlpha = clamp(alpha, 0, 0.88);
      ctx.fillRect(tx, ty, 1, 1);

      // Wider near the head, so that it shows on a phone.
      if (t < 0.24 && distance % Math.max(1, Math.round(dpr)) === 0) {
        var sideAlpha = alpha * (0.30 - t * 0.75);
        if (sideAlpha > 0.018) {
          ctx.globalAlpha = sideAlpha;
          var spread = Math.max(1, Math.round(dpr * 0.75));
          var ax = Math.round(tx + nx * spread);
          var ay = Math.round(ty + ny * spread);
          var bx = Math.round(tx - nx * spread);
          var by = Math.round(ty - ny * spread);
          if (skyPixel(ax, ay)) ctx.fillRect(ax, ay, 1, 1);
          if (skyPixel(bx, by)) ctx.fillRect(bx, by, 1, 1);
        }
      }

      if (t < 0.58 && hash(comet.seed + distance * 17) > 0.982) {
        var fray = randomBetween(1.2, 2.8) * dpr;
        var side = hash(comet.seed + distance * 23) > 0.5 ? 1 : -1;
        var fx = Math.round(tx + nx * fray * side);
        var fy = Math.round(ty + ny * fray * side);
        if (skyPixel(fx, fy)) {
          ctx.globalAlpha = alpha * 0.25;
          ctx.fillRect(fx, fy, 1, 1);
        }
      }
    }

    drawCometHead(x, y, fade);
  }

  function draw(now) {
    // Everything else in the snapshot holds until the next build.
    var live = baseState();
    state.veil = live.veil;
    state.dark = live.dark;

    ctx.clearRect(0, 0, state.width, state.height);
    if (!state.dark) return;

    // These paint night over what is there. On a sky still lit by twilight that is a black
    // line along the ridge, and a black box over every star a comet has used.
    if (state.veil <= 0.04) {
      drawRidgeClean();
      maskSpentStars(now);
    }
    drawStars(now);
    drawComet(now);
  }

  function tick(now) {
    if (!state || (last && now - last < 1000 / 30)) return;
    last = now;
    if (state.dark && !comet.active && now >= comet.next) scheduleComet(now);
    draw(now);
  }

  function build() {
    var next = baseState();
    if (!next) {
      if (tries++ < 80) window.setTimeout(build, 80);
      return;
    }

    if (!canvas) {
      canvas = addLayer("night-sky-tune", 0);
      ctx = canvas.getContext("2d");
    }
    tries = 0;
    state = next;
    canvas.width = state.width;
    canvas.height = state.height;

    stars = seedStars();
    armFirstComet(sceneNow());
    draw(motionMedia.matches ? FIXED_TIME : sceneNow());
    last = 0;
  }

  onFrame(tick);
  window.addEventListener("skyphasechange", build);
  motionMedia.addEventListener("change", build);

  window.addEventListener("resize", function () {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(build, 220);
  }, { passive: true });

  window.__nightSkyTune = {
    cometNow: function () {
      if (!state || !state.dark || motionMedia.matches || comet.active) return;
      scheduleComet(sceneNow());
    },
    state: function () {
      return { active: comet.active };
    }
  };

  build();
})();
