// The ink outside the hero, moving.
//
// Four places, and each moves for a reason that belongs to it. The edge of the
// range is loose ink with wind on it. The evening behind the screenshot is weather.
// The tally prints itself the way it would be printed, and then the machines that
// were running carry on running. Everything else on the page is type, and type
// holds still.
//
// All of it starts from the picture the stylesheet has already drawn: see
// ink-fields.js. All of it runs on the sky's clock, sleeps out of view, stands down
// while the page scrolls, and never starts under reduced motion.

import { hash2, listenMedia, motionMedia, onFrame, smoothstep } from "./sky-shared.js";
import {
  EDGE_HEIGHT, EDGE_TILE, EVENING_HEIGHT, EVENING_WIDTH,
  blueLevel, edgeOffset, edgeSway, eveningColumn, eveningThreshold, eveningTone, isPaper
} from "./ink-fields.js";

if (!motionMedia.matches) start();

function start() {
  const page = document.querySelector(".page");
  const ground = document.querySelector(".reading-ground");
  if (page) edge(page, "ink");
  if (ground) edge(ground, "paper");

  document.querySelectorAll(".plate a").forEach(evening);

  const tally = document.querySelector(".tally");
  if (tally) print(tally);
}

// --- shared ---------------------------------------------------------------

// Runs `draw` at its own rate, only while `target` is on screen, and hands it time it
// keeps itself. It starts at zero, so the first frame is the still tile. It advances
// only by frames that were drawn: the painters stand down during a scroll and the
// sky's clock does not, and catching up in one step is a jump at the very moment the
// reader's eye settles.
function play(target, rate, draw, whileScrolling) {
  let time = 0;
  let last = null;
  const loop = onFrame((now) => {
    if (last !== null) {
      if (now - last < 1000 / rate) return;
      time += Math.min(now - last, 2000 / rate) / 1000;
    }
    last = now;
    draw(time);
  }, whileScrolling);
  loop.sleep();
  new IntersectionObserver((entries) => {
    if (entries[entries.length - 1].isIntersecting) loop.wake();
    else loop.sleep();
  }, { rootMargin: "80px" }).observe(target);
  return loop;
}

function canvasIn(host, name) {
  const canvas = document.createElement("canvas");
  canvas.className = name;
  canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);
  return canvas;
}

// Colours stay in the stylesheet. Read off the element each frame, they follow the
// sky's phase change through its fade without knowing there was one.
const swatch = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
const seen = new Map();

function packed(color) {
  if (!seen.has(color)) {
    swatch.clearRect(0, 0, 1, 1);
    swatch.fillStyle = color;
    swatch.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = swatch.getImageData(0, 0, 1, 1).data;
    if (seen.size > 200) seen.clear();
    seen.set(color, ((a << 24) | (b << 16) | (g << 8) | r) >>> 0);
  }
  return seen.get(color);
}

// --- the edge -------------------------------------------------------------

// On a reading page the canvas is the ink and the paper is the page. On the front
// page the ink is the photograph, so the canvas is the paper lying over it. Same
// front, opposite dots.
function edge(host, printing) {
  const canvas = canvasIn(host, "ink-edge");
  const context = canvas.getContext("2d");
  let width = 0;
  let scale = 1;
  let image = null;
  let pixels = null;
  let top = 0;
  let grains = [];
  const blowing = wind();

  function measure() {
    const style = getComputedStyle(canvas);
    const wide = Math.round(canvas.clientWidth);
    const tall = Math.round(canvas.clientHeight);
    const next = window.devicePixelRatio >= 1.5 ? 2 : 1;
    if (!wide || !tall) return false;
    if (image && wide === width && next === scale && canvas.height === tall * next) return true;
    width = wide;
    scale = next;
    // How much of the tile is off the top: the reading pages show only its foot.
    top = parseFloat(style.getPropertyValue("--edge-top")) || 0;
    canvas.width = wide * scale;
    canvas.height = tall * scale;
    image = context.createImageData(canvas.width, canvas.height);
    pixels = new Uint32Array(image.data.buffer);
    grains = [];
    return true;
  }

  // The strip, not its host: the host is the whole page and is always on screen.
  play(canvas, 15, (seconds) => {
    if (!measure()) return;
    const style = getComputedStyle(canvas);
    const dot = packed(style.color);
    const loose = packed(style.getPropertyValue("--loose").trim());
    const w = canvas.width;
    const h = canvas.height;
    const rows = Math.min(h, (EDGE_HEIGHT - top) * scale);
    // The stylesheet centres the tile, so its zero is half the slack to the left.
    const origin = Math.floor(((width - EDGE_TILE) / 2) * scale);

    pixels.fill(0);
    const gust = blowing(seconds, width);
    const bend = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      bend[x] = edgeOffset((x - origin) / scale, seconds) - gust.lift(x / scale);
    }
    for (let y = 0; y < rows; y++) {
      const at = (y + top * scale + 0.5) / (EDGE_HEIGHT * scale);
      const sway = edgeSway(at);
      const row = y + top * scale;
      for (let x = 0; x < w; x++) {
        const paper = isPaper(at, bend[x] * sway, blueLevel(x - origin, row));
        if (paper === (printing === "paper")) pixels[y * w + x] = dot;
      }
    }

    blow(gust, seconds);
    for (const grain of grains) {
      const gx = Math.floor(grain.x) * scale;
      const gy = Math.floor(grain.y) * scale;
      for (let j = 0; j < scale; j++) {
        for (let i = 0; i < scale; i++) {
          if (gx + i >= 0 && gx + i < w && gy + j >= 0 && gy + j < h) pixels[(gy + j) * w + gx + i] = loose;
        }
      }
    }
    context.putImageData(image, 0, 0);
    host.setAttribute("data-inked", "");
  });

  // Loose ink. A gust lifts it off the front, carries it the way the clouds go and
  // drops it. It is a few specks and it is always going somewhere.
  let before = 0;
  function blow(gust, seconds) {
    const step = Math.min(0.2, seconds - before);
    before = seconds;
    if (gust.strength > 0.05) {
      const wanted = gust.strength * 15 * step;
      let count = Math.floor(wanted) + (Math.random() < wanted % 1 ? 1 : 0);
      while (count--) {
        const life = 1.1 + Math.random() * 1.9;
        grains.push({
          x: gust.x - Math.random() * 260,
          y: (0.62 + Math.random() * 0.26) * EDGE_HEIGHT - top,
          vx: 34 + Math.random() * 74,
          vy: 5 + Math.random() * 13,
          wobble: Math.random() * 6.3,
          until: seconds + life
        });
      }
    }
    grains = grains.filter((grain) => grain.until > seconds);
    for (const grain of grains) {
      grain.vx *= 1 - 0.5 * step;
      grain.x += grain.vx * step;
      grain.y += (grain.vy + 9 * Math.sin(grain.wobble + seconds * 3.1)) * step;
    }
  }
}

// One gust at a time, crossing left to right like everything else in this weather. It
// arrives sharply, tears the front down as it passes and lets it settle behind. The
// air then rests before the next, and the rest is counted from when the last one has
// left, not from a timetable: on a wide screen a crossing takes longer than any
// timetable that suits a phone, and it would be cut off half way over. The first
// comes early enough to be seen by someone who does not linger.
const GUST_SPEED = 380;
const GUST_TAIL = 700;

function wind() {
  let gust = null;
  let next = 2.2;
  return (seconds, width) => {
    if (gust && -160 + (seconds - gust.began) * GUST_SPEED > width + GUST_TAIL) {
      gust = null;
      next = seconds + 7 + Math.random() * 3;
    }
    if (!gust && seconds >= next) {
      gust = { began: seconds, force: 0.55 + 0.45 * Math.random(), seed: Math.random() * 6.3 };
    }
    if (!gust) return { x: 0, strength: 0, lift: () => 0 };

    const { began, force, seed } = gust;
    const x = -160 + (seconds - began) * GUST_SPEED;
    return {
      x,
      strength: x > width + 260 ? 0 : force,
      lift(at) {
        const behind = x - at;
        if (behind < -110 || behind > GUST_TAIL) return 0;
        const shape = behind < 0 ? smoothstep(-110, 0, behind) : 1 - smoothstep(0, GUST_TAIL, behind);
        const torn = 0.7 + 0.3 * Math.sin(at * 0.061 + seed) * Math.sin(at * 0.023 - seconds * 2.3);
        return 0.36 * force * shape * shape * torn;
      }
    };
  };
}

// --- the evening ----------------------------------------------------------

function evening(host) {
  const canvas = canvasIn(host, "ink-evening");
  const context = canvas.getContext("2d");
  let image = null;
  let pixels = null;
  let limits = null;

  play(host, 10, (seconds) => {
    const style = getComputedStyle(canvas);
    const cell = parseFloat(style.getPropertyValue("--cell")) || 2;
    const w = Math.ceil(host.clientWidth / cell);
    const h = Math.min(EVENING_HEIGHT, Math.ceil(host.clientHeight / cell));
    if (!w || !h) return;
    if (!image || image.width !== w || image.height !== h || canvas.style.width !== w * cell + "px") {
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = w * cell + "px";
      canvas.style.height = h * cell + "px";
      image = context.createImageData(w, h);
      pixels = new Uint32Array(image.data.buffer);
      limits = new Float32Array(w * h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) limits[y * w + x] = eveningThreshold(x % EVENING_WIDTH, y);
      }
    }
    const dot = packed(style.color);
    for (let x = 0; x < w; x++) {
      const column = eveningColumn(x, seconds);
      for (let y = 0; y < h; y++) {
        const i = y * w + x;
        pixels[i] = eveningTone(column, (y + 0.5) / EVENING_HEIGHT) > limits[i] ? dot : 0;
      }
    }
    context.putImageData(image, 0, 0);
    host.setAttribute("data-inked", "");
  });
}

// --- the tally ------------------------------------------------------------

// Every plate prints at the same number of dots a second. Twenty land at once, a
// hundred and forty in a blink, and four thousand take long enough to notice, so
// the wait says the same thing the area does.
const DOTS_A_SECOND = 1900;

function print(tally) {
  const plates = [...tally.querySelectorAll(".dots")].map((plate) => {
    return { plate, live: !!plate.closest(".tally-live"), canvas: null };
  });

  // Asked for each time, because the stylesheet stands the big plate on its shorter
  // side on a narrow phone, and a phone can be turned.
  function shape(item) {
    const style = getComputedStyle(item.plate);
    const cols = parseInt(style.getPropertyValue("--cols"), 10);
    const rows = parseInt(style.getPropertyValue("--rows"), 10);
    if (cols !== item.cols || rows !== item.rows) {
      Object.assign(item, { cols, rows, order: printOrder(cols, rows) });
    }
    return cols * rows;
  }

  // Blanked only as it is about to come into view, never at load: until then, and
  // for anything that reads the page without scrolling it, the dots are all there.
  // Someone can stop scrolling anywhere, so any of it showing is enough to start, and
  // nobody is left looking at an empty plate.
  const box = tally.getBoundingClientRect();
  let began = box.top > window.innerHeight ? null : -Infinity;
  if (began === null) {
    const near = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      near.disconnect();
      if (began === null) plates.forEach((item) => draw(item, 0, 0));
    }, { rootMargin: "0px 0px 30% 0px" });
    near.observe(tally);

    // At once when it is properly in view, and shortly after if only a sliver is and
    // the reader has stopped there.
    const list = tally.querySelector("ul");
    let waiting = 0;
    const begin = () => {
      window.clearTimeout(waiting);
      proper.disconnect();
      sliver.disconnect();
      if (began === null) began = "next";
    };
    const proper = new IntersectionObserver((entries) => {
      if (entries[entries.length - 1].isIntersecting) begin();
    }, { rootMargin: "0px 0px -8% 0px" });
    const sliver = new IntersectionObserver((entries) => {
      window.clearTimeout(waiting);
      if (entries[entries.length - 1].isIntersecting) waiting = window.setTimeout(begin, 500);
    });
    proper.observe(list);
    sliver.observe(list);

    // Blank is a state to pass through, never one to be left in.
    window.addEventListener("beforeprint", () => plates.forEach(settle));
    listenMedia(motionMedia, () => plates.forEach(settle));
  }

  play(tally, 30, (seconds) => {
    if (began === null) return;
    if (began === "next") began = seconds;
    const count = (seconds - began) * DOTS_A_SECOND;
    for (const item of plates) {
      const total = shape(item);
      if (count < total) draw(item, count, seconds);
      else if (item.live) draw(item, total, seconds);
      else if (item.canvas) settle(item);
    }
  }, true);

  function settle(item) {
    if (item.canvas) item.canvas.remove();
    item.canvas = null;
    item.plate.removeAttribute("data-inked");
  }

  function draw(item, count, seconds) {
    if (!item.canvas) {
      item.canvas = canvasIn(item.plate, "ink-dots");
      shape(item);
      item.plate.setAttribute("data-inked", "");
    }
    const { canvas, cols, rows, order } = item;
    const style = getComputedStyle(canvas);
    const pitch = parseFloat(style.getPropertyValue("--pitch")) || 4;
    const scale = Math.max(1, Math.round(window.devicePixelRatio || 1));
    const w = ((cols - 1) * pitch + 2) * scale;
    const h = ((rows - 1) * pitch + 2) * scale;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, w, h);
    context.fillStyle = style.color;
    for (let i = 0; i < cols * rows; i++) {
      if (order[i] >= count) continue;
      const x = i % cols;
      const y = (i - x) / cols;
      context.globalAlpha = item.live ? working(i, seconds) : 1;
      context.fillRect(x * pitch * scale, y * pitch * scale, 2 * scale, 2 * scale);
    }
    context.globalAlpha = 1;
  }
}

// Left to right like the rule under a link, with the front of it ragged.
function printOrder(cols, rows) {
  const cells = Array.from({ length: cols * rows }, (_, i) => i);
  const when = cells.map((i) => (i % cols) + hash2(i % cols, Math.floor(i / cols), 31) * Math.max(3, cols * 0.22));
  cells.sort((a, b) => when[a] - when[b]);
  const order = new Uint16Array(cells.length);
  cells.forEach((cell, place) => { order[cell] = place; });
  return order;
}

// A machine doing work. Each keeps its own hours: idle for several seconds, busy for
// a moment, idle again, so about one in eight is working at any time and the plate
// stays a plate. It dims and never goes out, because it is one of 380 and the count
// has to stay true.
function working(index, seconds) {
  const period = 4 + hash2(index, 3, 41) * 8;
  const at = (seconds / period + hash2(index, 5, 41)) % 1;
  if (at > 0.12) return 1;
  return 1 - 0.6 * Math.sin((at / 0.12) * Math.PI);
}
