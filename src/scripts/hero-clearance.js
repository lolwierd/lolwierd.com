// Lifts the hero copy clear of the ridge on short screens, and lets it fade in once the
// scene has arrived.

import { baseState } from "./sky-shared.js";

(function () {
  var canvas = document.getElementById("sky");
  var copy = document.querySelector(".hero-copy");
  var topbar = document.querySelector(".topbar");

  // CSS pixels to keep between the copy and the ridge, and between it and the masthead.
  var GAP = 22;
  var TOPBAR_GAP = 34;
  var lift = 0;
  var scheduled = 0;

  // On the page, between two edges on the page. Infinity where there is no ridge yet.
  function ridgeTopUnder(left, right) {
    var state = baseState();
    var rect = canvas.getBoundingClientRect();
    if (!state || !rect.width || !rect.height) return Infinity;

    var scaleX = state.width / rect.width;
    var scaleY = state.height / rect.height;
    var x0 = Math.max(0, Math.floor((left - rect.left) * scaleX));
    var x1 = Math.min(state.width, Math.ceil((right - rect.left) * scaleX));
    var y = Infinity;

    for (var x = x0; x < x1; x++) {
      if (state.skyline[x] > 0) y = Math.min(y, state.skyline[x]);
    }

    return rect.top + y / scaleY;
  }

  // Returns whether the copy was already in the right place.
  function apply() {
    scheduled = 0;

    // From the unlifted position, or each run would add to the last.
    var rect = copy.getBoundingClientRect();
    var naturalTop = rect.top + lift;
    var naturalBottom = rect.bottom + lift;

    var wanted = Math.max(0, naturalBottom + GAP - ridgeTopUnder(rect.left, rect.right));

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
  var sceneWatch = window.setInterval(function () {
    if (!document.documentElement.hasAttribute("data-scene-ready")) return;
    window.clearInterval(sceneWatch);
    window.setTimeout(release, 260);
  }, 60);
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

  document.fonts.ready.then(schedule);
})();
