// The night ink and the moon are the same bone, and the charcoal is lost on the sun.
// Where a disc crosses part of the copy, that part gets data-knockout, and the stylesheet
// cuts a hairline of ground around its letters.

import { onFrame, motionMedia } from "./sky-shared.js";

(function () {
  "use strict";

  var canvas = document.getElementById("sky");
  var copy = document.querySelector(".hero-copy");
  if (!canvas || !copy) return;

  var parts = copy.querySelectorAll("h1, h2, p, .hero-action");
  var range = document.createRange();
  // The corona and the moon's rim reach a little past the disc.
  var REACH = 6;
  var INTERVAL = 250;
  var last = -Infinity;

  function touches(body, origin, rect) {
    if (!body) return false;
    var cx = origin.left + body.x;
    var cy = origin.top + body.y;
    var dx = Math.max(rect.left - cx, 0, cx - rect.right);
    var dy = Math.max(rect.top - cy, 0, cy - rect.bottom);
    var r = body.r + REACH;
    return dx * dx + dy * dy < r * r;
  }

  function check() {
    var bodies = window.__skyBodies;
    if (!bodies) return;
    // Measured now: the stage may have moved since the bodies were published.
    var origin = canvas.getBoundingClientRect();
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      range.selectNodeContents(part);
      // A rect for each line, so a disc beside a short last line is not a hit.
      var lines = range.getClientRects();
      var hit = false;
      for (var j = 0; j < lines.length && !hit; j++) {
        hit = touches(bodies.sun, origin, lines[j]) || touches(bodies.moon, origin, lines[j]);
      }
      part.toggleAttribute("data-knockout", hit);
    }
  }

  onFrame(function (now) {
    if (now - last < INTERVAL) return;
    last = now;
    check();
  });

  // The loop does not run under reduced motion, but the bodies still move. twilight-sky
  // repaints 180ms after a layout.
  function checkSoon() {
    window.clearTimeout(checkSoon.timer);
    checkSoon.timer = window.setTimeout(check, 260);
  }
  window.addEventListener("skylayout", checkSoon);
  window.addEventListener("skyclockstep", checkSoon);
  window.addEventListener("resize", checkSoon, { passive: true });
  window.setInterval(function () {
    if (motionMedia.matches && !document.hidden) check();
  }, 2000);
})();
