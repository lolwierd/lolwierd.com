// "which mountain is this?" The headline gives way to one mountain at a time while the
// scene lights it. What each one says, and where it is, is in index.astro.

import { lightOn } from "./mountain-light.js";
import { lerp } from "./sky-shared.js";

const root = document.documentElement;
const hero = document.querySelector(".hero");
const stage = document.getElementById("sky-stage");
const intro = hero.querySelectorAll(".hero-copy > :not(.peaks)");
// In the order they stand, left to right.
const peaks = [...hero.querySelectorAll("[data-spot]")].map((element) => {
  const [x, y, rx, ry] = element.dataset.spot.split(" ").map(Number);
  const depth = element.dataset.depth ?? "behind";
  // The near slope is almost black at night, so there the light has to lift it.
  return { element, spot: { x, y, rx, ry, lift: depth === "near" ? 0.6 : 0 }, depth };
});
const first = peaks.find(({ element }) => "first" in element.dataset);
const open = hero.querySelector("[data-peaks-open]");
const next = hero.querySelector("[data-peaks-next]");
const close = hero.querySelector("[data-peaks-close]");
const watch = hero.querySelector("[data-watch-sky]");
let current = null;

// The crest of the snowy ridge in front of Purbung, in the photograph. It is white on
// white there, so the traced lines in annapurna-skyline.json do not follow it.
const CREST = [[0, 630], [200, 615], [320, 600], [430, 615], [500, 630], [600, 690], [710, 755], [820, 810], [910, 950]];

function underCrest({ x, y }) {
  const i = CREST.findIndex(([right]) => right > x);
  if (i < 1) return false;
  const [[x0, y0], [x1, y1]] = [CREST[i - 1], CREST[i]];
  return y > lerp(y0, y1, (x - x0) / (x1 - x0));
}

function show(peak) {
  if (peak === current) return;
  const hadFocus = next === document.activeElement || close === document.activeElement;
  current = peak;
  for (const { element } of peaks) element.hidden = element !== peak?.element;
  for (const element of intro) element.inert = !!peak;
  root.toggleAttribute("data-peaks", !!peak);
  open.hidden = watch.hidden = !!peak;
  next.hidden = close.hidden = !peak;
  if (!peak && hadFocus) open.focus({ preventScroll: true });
  lightOn(peak && peak.spot);
  // The loop is stopped under reduced motion and by the word "still".
  window.__portfolioSky?.step();
}

// A phone crops the photograph, so not every mountain is in the picture.
function inPicture({ spot }) {
  const sky = window.__portfolioSky;
  const edges = [spot.x - spot.rx / 2, spot.x + spot.rx / 2].map((x) => sky?.place(x, spot.y)?.x);
  return Math.max(...edges) > 0 && Math.min(...edges) < hero.clientWidth;
}

function step(direction) {
  const order = peaks.filter(inPicture);
  show(order.at((order.indexOf(current) + direction) % order.length));
}

open.addEventListener("click", () => {
  show(first);
  next.focus({ preventScroll: true });
});
next.addEventListener("click", () => step(1));
close.addEventListener("click", () => show(null));

// The mountains themselves are the other way in.
function peakUnder(event) {
  if (event.target.closest("a, button") || root.hasAttribute("data-sky-focus")) return null;
  // Not the hero's bounds: the scene lags behind it on a scroll.
  const bounds = stage.getBoundingClientRect();
  const land = window.__portfolioSky?.land(event.clientX - bounds.left, event.clientY - bounds.top);
  if (!land) return null;
  const depth = land.depth === "behind" && underCrest(land) ? "across" : land.depth;
  const away = ({ spot }) => Math.abs(spot.x - land.x);
  return peaks
    .filter((peak) => peak.depth === depth && inPicture(peak))
    .sort((a, b) => away(a) - away(b))[0];
}

hero.addEventListener("click", (event) => {
  const peak = getSelection().isCollapsed && peakUnder(event);
  if (peak) show(peak);
});
hero.addEventListener("pointermove", (event) => {
  hero.style.cursor = peakUnder(event) ? "pointer" : "";
}, { passive: true });

document.addEventListener("keydown", (event) => {
  if (!current || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === "Escape") show(null);
  if (event.key === "ArrowRight") step(1);
  if (event.key === "ArrowLeft") step(-1);
});

window.addEventListener("skyfocuschange", () => show(null));
window.addEventListener("skylayout", () => {
  if (current && !inPicture(current)) step(1);
});
