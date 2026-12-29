// Keeps the scene still while a phone's browser bars come and go, and lets it lag behind
// the page on a scroll.

import { onFrame, motionMedia, isCoarse } from "./sky-shared.js";

(function () {
  "use strict";

  var hero = document.querySelector(".hero");
  if (!hero) return;

  var root = document.documentElement;
  var last = null;

  function measure() {
    var rect = hero.getBoundingClientRect();
    return {
      width: Math.max(1, Math.round(rect.width)),
      height: Math.max(1, Math.round(rect.height)),
      dpr: Math.round((window.devicePixelRatio || 1) * 100) / 100
    };
  }

  function apply(next) {
    last = next;
    root.style.setProperty("--hero-scene-height", next.height + "px");
  }

  function layoutChanged(next) {
    return !last ||
      Math.abs(next.width - last.width) > 1 ||
      Math.abs(next.height - last.height) > 1 ||
      Math.abs(next.dpr - last.dpr) > 0.01;
  }

  apply(measure());

  // Safari resizes the window as its bars collapse. The hero is sized in svh and does not
  // change, so the event stops here unless the hero did.
  window.addEventListener("resize", function (event) {
    var next = measure();
    if (!layoutChanged(next)) {
      event.stopImmediatePropagation();
      return;
    }

    apply(next);
  }, { capture: true, passive: true });

  // Viewport units can settle after the resize event.
  new ResizeObserver(function () {
    var next = measure();
    if (!layoutChanged(next)) return;
    apply(next);
    if (window.__portfolioSky) window.__portfolioSky.build();
  }).observe(hero);

  // The scene lags behind the scroll. Capped, so the ridge never climbs into the page.
  var DRIFT = 0.26;
  var scrolled = 0;
  var applied = -1;

  window.addEventListener("scroll", function () {
    scrolled = window.scrollY || window.pageYOffset || 0;
  }, { passive: true });

  var stage = null;

  // Not on touch: iOS composites a full-screen layer badly during a scroll.
  onFrame(function () {
    if (motionMedia.matches || isCoarse()) return;
    if (!stage) {
      stage = document.getElementById("sky-stage");
      if (!stage) return;
    }
    var limit = (last ? last.height : window.innerHeight) * 0.42;
    var shift = Math.round(Math.min(scrolled * DRIFT, limit));
    if (shift === applied) return;
    applied = shift;
    // On the element. A custom property on :root restyles the whole document every frame.
    stage.style.transform = "translate3d(0," + shift + "px,0)";
  }, true);
})();
