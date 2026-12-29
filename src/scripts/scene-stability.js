// Keeps the scene still while a phone's browser bars come and go, and lets it lag behind
// the page on a scroll.

import { onFrame, isCoarse } from "./sky-shared.js";

(function () {
  var hero = document.querySelector(".hero");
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
    document.documentElement.style.setProperty("--hero-scene-height", next.height + "px");
  }

  function layoutChanged(next) {
    return Math.abs(next.width - last.width) > 1 ||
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
    window.__portfolioSky.build();
  }).observe(hero);

  // The scene lags behind the scroll. Capped, so the ridge never climbs into the page.
  var DRIFT = 0.26;
  var stage = document.getElementById("sky-stage");
  var scrolled = 0;
  var applied = -1;

  window.addEventListener("scroll", function () {
    scrolled = window.scrollY;
  }, { passive: true });

  // Not on touch: iOS composites a full-screen layer badly during a scroll.
  onFrame(function () {
    if (isCoarse()) return;
    var shift = Math.round(Math.min(scrolled * DRIFT, last.height * 0.42));
    if (shift === applied) return;
    applied = shift;
    // On the element. A custom property on :root restyles the whole document every frame.
    stage.style.transform = "translate3d(0," + shift + "px,0)";
  }, true);
})();
