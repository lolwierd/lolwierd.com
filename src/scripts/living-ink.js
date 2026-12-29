// The edge of the range, moving: loose ink that changes shape slowly, with a few
// specks always coming away from it. It is under the mountain on the front page and
// across the top of the reading pages, and nothing else outside the hero moves.
//
// It starts from the picture the stylesheet has already drawn, runs on the sky's
// loop, sleeps out of view, and never starts under reduced motion.

import { motionMedia, onFrameAnywhere } from "./sky-shared.js";
import { EDGE_HEIGHT, EDGE_TILE } from "./ink-fields.js";
import { edgePrinter } from "./ink-gl.js";

function start() {
  const page = document.querySelector(".page");
  const ground = document.querySelector(".reading-ground");
  if (page) edge(page, "ink");
  if (ground) edge(ground, "paper");
}

// --- shared ---------------------------------------------------------------

// Runs `draw` every frame that `target` is on screen or nearly, and hands it time it
// keeps itself, in seconds. It starts at zero, so the first frame is the still tile,
// and advances only by frames that were drawn, so it never has to catch up.
//
// Nearly, because nothing should be caught starting: by the time it is scrolled to,
// it has been going for a while. And every frame, scrolling or not. The sky's
// painters stand down while the page moves, because each is a canvas the size of the
// screen, but these are what you are looking at when you scroll, and a thing that
// freezes under a moving hand and then lurches is worse than a thing that is still.
function play(target, draw) {
  let time = 0;
  let last = null;
  const loop = onFrameAnywhere((now) => {
    if (last !== null) time += Math.min(now - last, 100) / 1000;
    last = now;
    draw(time);
  });
  new IntersectionObserver((entries) => {
    if (entries[entries.length - 1].isIntersecting) loop.wake();
    else loop.sleep();
  }, { rootMargin: "400px" }).observe(target);
  return loop;
}

function canvasIn(host, name) {
  const canvas = document.createElement("canvas");
  canvas.className = name;
  canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);
  return canvas;
}

// Colours stay in the stylesheet. They are looked up a couple of times a second, and
// on every frame while the sky is changing phase, so they go through its fade with
// the rest of the page.
const swatch = document.createElement("canvas").getContext("2d", { willReadFrequently: true });

function rgba(color) {
  swatch.clearRect(0, 0, 1, 1);
  swatch.fillStyle = color;
  swatch.fillRect(0, 0, 1, 1);
  return Float32Array.from(swatch.getImageData(0, 0, 1, 1).data, (value) => value / 255);
}

function inks(element, read) {
  let found = null;
  let due = 0;
  return () => {
    const now = performance.now();
    if (now >= due || document.documentElement.hasAttribute("data-theme-shift")) {
      found = read(getComputedStyle(element));
      due = now + 500;
    }
    return found;
  };
}

// The size of a thing, without asking the page to lay itself out on every frame.
function sizeOf(element) {
  const size = { width: element.clientWidth, height: element.clientHeight };
  new ResizeObserver(() => {
    size.width = element.clientWidth;
    size.height = element.clientHeight;
  }).observe(element);
  return size;
}

// If the card gives the context up, so do we: the still tile is under there.
function orStill(canvas, host) {
  canvas.addEventListener("webglcontextlost", () => {
    host.removeAttribute("data-inked");
    canvas.remove();
  });
}

// --- the edge -------------------------------------------------------------

// On a reading page the canvas is the ink and the paper is the page. On the front
// page the ink is the photograph, so the canvas is the paper lying over it. Same
// front, opposite dots.
const MOST_GRAINS = 64;

function edge(host, printing) {
  const canvas = canvasIn(host, "ink-edge");
  const print = edgePrinter(canvas, printing);
  if (!print) return canvas.remove();
  orStill(canvas, host);

  const size = sizeOf(canvas);
  const colors = inks(canvas, (style) => ({
    ink: rgba(style.color),
    speck: rgba(style.getPropertyValue("--loose").trim()),
    // How much of the tile is off the top: the reading pages show only its foot.
    top: parseFloat(style.getPropertyValue("--edge-top")) || 0
  }));
  const spots = new Float32Array(MOST_GRAINS * 2);
  let grains = [];
  let before = 0;

  // The strip, not its host: the host is the whole page and is always on screen.
  play(canvas, (seconds) => {
    const { width, height } = size;
    if (!width || !height) return;
    // One dot to a device pixel up to two, which is where the terrain stops as well.
    const scale = window.devicePixelRatio >= 1.5 ? 2 : 1;
    if (canvas.width !== width * scale || canvas.height !== height * scale) {
      canvas.width = width * scale;
      canvas.height = height * scale;
    }
    const { ink, speck, top } = colors();
    drift(seconds, width, top);
    grains.forEach((grain, i) => {
      spots[i * 2] = Math.round(grain.x * scale);
      spots[i * 2 + 1] = Math.round(grain.y * scale);
    });
    // The stylesheet centres the tile, so its zero is half the slack to the left.
    const origin = Math.floor(((width - EDGE_TILE) / 2) * scale);
    print({ scale, top, origin, seconds, ink, speck, grains: spots, count: grains.length });
    host.setAttribute("data-inked", "");
  });

  // Loose ink. A few specks are always coming away from the front, going the way the
  // clouds go and dropping. It is a breeze and not a gust: gusts were tried, and one
  // tearing the whole front down as it crossed was an event, usually timed for the
  // moment somebody first scrolled to it.
  function drift(seconds, width, top) {
    const step = seconds - before;
    before = seconds;
    grains = grains.filter((grain) => grain.until > seconds);
    if (Math.random() < (width / 230) * step && grains.length < MOST_GRAINS) {
      grains.push({
        x: Math.random() * (width + 60) - 60,
        y: (0.6 + Math.random() * 0.24) * EDGE_HEIGHT - top,
        vx: 26 + Math.random() * 44,
        vy: 5 + Math.random() * 12,
        wobble: Math.random() * 6.3,
        until: seconds + 1.2 + Math.random() * 2
      });
    }
    for (const grain of grains) {
      grain.vx *= 1 - 0.5 * step;
      grain.x += grain.vx * step;
      grain.y += (grain.vy + 9 * Math.sin(grain.wobble + seconds * 3.1)) * step;
    }
  }
}

if (!motionMedia.matches) start();
