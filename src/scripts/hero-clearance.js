// Lifts the hero copy clear of the ridge on short screens, and lets it fade in once the
// scene has arrived.

import { baseState } from "./sky-shared.js";

(function () {
  "use strict";

  var canvas = document.getElementById("sky");
  var copy = document.querySelector(".hero-copy");
  var topbar = document.querySelector(".topbar");
  if (!canvas || !copy || !topbar) return;

  // CSS pixels to keep between the copy and the ridge, and between it and the masthead.
  var GAP = 22;
  var TOPBAR_GAP = 34;
  var lift = 0;
  var scheduled = 0;

  function ridgeFromPixels(x0, x1) {
    var ctx;
    try {
      ctx = canvas.getContext("2d", { willReadFrequently: true });
    } catch (error) {
      return Infinity;
    }
    if (!ctx) return Infinity;

    var span = x1 - x0;
    var data;
    try {
      data = ctx.getImageData(x0, 0, span, canvas.height).data;
    } catch (error) {
      return Infinity; // tainted canvas; leave the layout alone
    }

    var stride = span * 4;
    var needed = Math.max(3, Math.round(span * 0.06));
    var streak = 0;

    for (var y = 0; y < canvas.height; y++) {
      var row = y * stride;
      var hits = 0;
      for (var i = 3; i < stride; i += 4) {
        if (data[row + i] > 110) hits++;
      }
      if (hits >= needed) {
        if (++streak >= 4) return y - streak + 1;
      } else {
        streak = 0;
      }
    }
    return Infinity;
  }

  function ridgeTopUnder(left, right) {
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height || !canvas.width || !canvas.height) return Infinity;

    var scaleX = canvas.width / rect.width;
    var scaleY = canvas.height / rect.height;
    var x0 = Math.max(0, Math.floor((left - rect.left) * scaleX));
    var x1 = Math.min(canvas.width, Math.ceil((right - rect.left) * scaleX));
    if (x1 <= x0) return Infinity;

    var y = Infinity;
    var state = baseState();
    var skyline = state && state.skyline;

    if (skyline && skyline.length) {
      for (var x = x0; x < x1 && x < skyline.length; x++) {
        if (skyline[x] > 0 && skyline[x] < y) y = skyline[x];
      }
    } else {
      y = ridgeFromPixels(x0, x1);
    }

    return y === Infinity ? Infinity : rect.top + y / scaleY;
  }

  function apply() {
    scheduled = 0;

    // From the unlifted position, or each run would add to the last.
    var rect = copy.getBoundingClientRect();
    var naturalTop = rect.top + lift;
    var naturalBottom = rect.bottom + lift;

    var ridge = ridgeTopUnder(rect.left, rect.right);
    var wanted = ridge === Infinity ? 0 : Math.max(0, naturalBottom + GAP - ridge);

    // The masthead wins: better a small overlap with the ridge than copy under the nav.
    var headroom = Math.max(0, naturalTop - topbar.getBoundingClientRect().bottom - TOPBAR_GAP);
    var next = Math.round(Math.min(wanted, headroom));

    // Not worth a layout shift.
    if (Math.abs(next - lift) <= 1) return true;
    lift = next;
    copy.style.setProperty("--hero-copy-lift", lift + "px");
    return false;
  }

  function release() {
    document.documentElement.removeAttribute("data-hero-hold");
  }

  // The mountain first, then the words.
  function releaseAfterScene() {
    if (document.documentElement.hasAttribute("data-scene-ready")) {
      window.setTimeout(release, 260);
      return true;
    }
    return false;
  }

  if (!releaseAfterScene()) {
    var sceneWatch = window.setInterval(function () {
      if (releaseAfterScene()) window.clearInterval(sceneWatch);
    }, 60);
  }

  window.setTimeout(release, 1000);

  function schedule() {
    if (scheduled) return;
    scheduled = window.setTimeout(apply, 120);
  }

  // The scene paints when it can, so measure until the answer holds still.
  var stableTicks = 0;
  var ticks = 0;
  var poll = window.setInterval(function () {
    if (apply()) stableTicks++;
    else stableTicks = 0;
    if (stableTicks >= 3 || ++ticks >= 24) {
      window.clearInterval(poll);
      release();
    }
  }, 200);

  window.addEventListener("resize", schedule, { passive: true });
  window.addEventListener("orientationchange", schedule, { passive: true });

  window.addEventListener("skyphasechange", schedule);
  window.addEventListener("skylayout", schedule);

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
})();
