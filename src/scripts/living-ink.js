// The ink outside the hero, moving.
//
// Four places, and each moves for a reason that belongs to it. The edge of the
// range is loose ink in a breeze. The evening behind the screenshot is weather.
// The tally prints itself the way it would be printed, and then the machines that
// were running carry on running. Everything else on the page is type, and type
// holds still.
//
// All of it starts from the picture the stylesheet has already drawn: see
// ink-fields.js. All of it runs on the sky's loop, sleeps out of view, and never
// starts under reduced motion.

import { hash2, listenMedia, motionMedia, onFrameAnywhere } from "./sky-shared.js";
import { EDGE_HEIGHT, EDGE_TILE, EVENING_HEIGHT } from "./ink-fields.js";
import { edgePrinter, eveningPrinter } from "./ink-gl.js";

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

// --- the evening ----------------------------------------------------------

function evening(host) {
  const canvas = canvasIn(host, "ink-evening");
  const print = eveningPrinter(canvas);
  if (!print) return canvas.remove();
  orStill(canvas, host);

  const size = sizeOf(host);
  const colors = inks(canvas, (style) => ({
    ink: rgba(style.color),
    cell: parseFloat(style.getPropertyValue("--cell")) || 2
  }));

  play(host, (seconds) => {
    const { ink, cell } = colors();
    const w = Math.ceil(size.width / cell);
    const h = Math.min(EVENING_HEIGHT, Math.ceil(size.height / cell));
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h || canvas.style.width !== `${w * cell}px`) {
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${w * cell}px`;
      canvas.style.height = `${h * cell}px`;
    }
    print({ seconds, ink });
    host.setAttribute("data-inked", "");
  });
}

// --- the tally ------------------------------------------------------------

// Every plate prints at the same number of dots a second. Twenty land at once, a
// hundred and forty in a blink, and four thousand take long enough to notice, so
// the wait says the same thing the area does.
const DOTS_A_SECOND = 1900;

function print(tally) {
  const plates = [...tally.querySelectorAll(".dots")].map((plate) => ({
    plate,
    live: !!plate.closest(".tally-live"),
    canvas: null,
    // Looked up now and then and not once, because the stylesheet stands the big
    // plate on its shorter side on a narrow phone, and a phone can be turned.
    look: inks(plate, (style) => ({
      cols: parseInt(style.getPropertyValue("--cols"), 10),
      rows: parseInt(style.getPropertyValue("--rows"), 10),
      pitch: parseFloat(style.getPropertyValue("--pitch")) || 4,
      color: style.getPropertyValue("--tally-ink")
    }))
  }));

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

  play(tally, (seconds) => {
    if (began === null) return;
    if (began === "next") began = seconds;
    const count = (seconds - began) * DOTS_A_SECOND;
    for (const item of plates) {
      if (item.settled) continue;
      const { cols, rows } = item.look();
      if (item.live || count < cols * rows) draw(item, count, seconds);
      else settle(item);
    }
  });

  function settle(item) {
    if (item.canvas) item.canvas.remove();
    item.canvas = null;
    item.settled = !item.live;
    item.plate.removeAttribute("data-inked");
  }

  // Only ever the dots that changed: the ones that have just landed, and on the live
  // plate the ones that are busy.
  function draw(item, count, seconds) {
    const look = item.look();
    const { cols, rows, pitch, color } = look;
    const scale = Math.max(1, Math.round(window.devicePixelRatio || 1));
    if (!item.canvas) {
      item.canvas = canvasIn(item.plate, "ink-dots");
      item.context = item.canvas.getContext("2d");
      item.plate.setAttribute("data-inked", "");
      item.drawn = null;
    }
    const drawnAs = [cols, rows, pitch, color, scale].join();
    if (item.drawn !== drawnAs) {
      item.drawn = drawnAs;
      item.landed = 0;
      item.order = printOrder(cols, rows);
      item.strength = new Float32Array(cols * rows).fill(1);
      item.canvas.width = ((cols - 1) * pitch + 2) * scale;
      item.canvas.height = ((rows - 1) * pitch + 2) * scale;
      item.context.fillStyle = getComputedStyle(item.canvas).color;
    }

    const { context, order, strength } = item;
    const dot = (cell, alpha) => {
      const x = (cell % cols) * pitch * scale;
      const y = Math.floor(cell / cols) * pitch * scale;
      if (alpha !== 1 || strength[cell] !== 1) context.clearRect(x, y, 2 * scale, 2 * scale);
      context.globalAlpha = alpha;
      context.fillRect(x, y, 2 * scale, 2 * scale);
      strength[cell] = alpha;
    };

    const upTo = Math.min(order.length, Math.floor(count));
    while (item.landed < upTo) dot(order[item.landed++], 1);
    if (!item.live) return;
    for (let i = 0; i < item.landed; i++) {
      const alpha = working(order[i], seconds);
      if (alpha !== strength[order[i]]) dot(order[i], alpha);
    }
  }
}

// Left to right like the rule under a link, with the front of it ragged.
function printOrder(cols, rows) {
  const cells = Array.from({ length: cols * rows }, (_, i) => i);
  const when = cells.map((i) => (i % cols) + hash2(i % cols, Math.floor(i / cols), 31) * Math.max(3, cols * 0.22));
  return cells.sort((a, b) => when[a] - when[b]);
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

if (!motionMedia.matches) start();
