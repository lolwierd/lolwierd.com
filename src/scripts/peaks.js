// "which mountain is this?" The headline gives way to one mountain at a time while the
// scene lights it. What each one says, and where it is, is in index.astro.

import { lightOn } from "./mountain-light.js";

const root = document.documentElement;
const hero = document.querySelector(".hero");
const intro = hero.querySelectorAll(".hero-copy > :not(.peaks)");
const peaks = [...hero.querySelectorAll("[data-spot]")].map((element) => {
  const [x, y, rx, ry] = element.dataset.spot.split(" ").map(Number);
  return { element, spot: { x, y, rx, ry } };
});
const open = hero.querySelector("[data-peaks-open]");
const next = hero.querySelector("[data-peaks-next]");
const close = hero.querySelector("[data-peaks-close]");
const watch = hero.querySelector("[data-watch-sky]");
let current = null;

function show(peak) {
  if (peak === current) return;
  current = peak;
  for (const { element } of peaks) element.hidden = element !== peak?.element;
  for (const element of intro) element.inert = !!peak;
  root.toggleAttribute("data-peaks", !!peak);
  open.hidden = watch.hidden = !!peak;
  next.hidden = close.hidden = !peak;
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
  const visible = peaks.filter(inPicture);
  const at = visible.indexOf(current);
  show(visible.at((at + direction) % visible.length));
}

open.addEventListener("click", () => {
  show(peaks.find(inPicture) ?? peaks[0]);
  next.focus({ preventScroll: true });
});
next.addEventListener("click", () => step(1));
close.addEventListener("click", () => {
  show(null);
  open.focus({ preventScroll: true });
});

// The mountains themselves are the other way in.
hero.addEventListener("click", (event) => {
  if (event.target.closest("a, button") || root.hasAttribute("data-sky-focus")) return;
  const bounds = hero.getBoundingClientRect();
  const x = event.clientX - bounds.left;
  const y = event.clientY - bounds.top;
  const hit = peaks.find(({ spot }) => window.__portfolioSky?.covers(spot, x, y));
  if (hit) show(hit);
});

document.addEventListener("keydown", (event) => {
  if (!current) return;
  if (event.key === "Escape") show(null);
  if (event.key === "ArrowRight") step(1);
  if (event.key === "ArrowLeft") step(-1);
});

window.addEventListener("skyfocuschange", () => show(null));
window.addEventListener("skylayout", () => {
  if (current && !inPicture(current)) step(1);
});
