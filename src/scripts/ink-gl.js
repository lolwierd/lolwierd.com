// The two fields in ink-fields.js, printed by the graphics card.
//
// They used to be printed a dot at a time in the page's own thread, which could only
// be afforded fifteen times a second, and fifteen times a second is visible: the
// specks hopped, and it was all competing with the scroll it was sitting under. Here
// a frame costs the page a handful of numbers.
//
// Without a real graphics card nothing here starts, and the still tile stays.

import {
  EDGE_HEIGHT, EDGE_REACH, EDGE_TILE, EVENING_HEIGHT, EVENING_WIDTH, NOISE,
  bank, blueLevel, body, eveningThreshold, front, horizon
} from "./ink-fields.js";

const QUAD = "attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }";

// A table of waves as one line of shader. The amplitudes and frequencies are
// constants; where each wave has got to is worked out in the page and handed over,
// so that nothing loses precision on a tab left open all day.
function sum(field, name) {
  return field.list
    .map((w, i) => `${w.amplitude.toFixed(6)} * sin(${w.frequency.toFixed(1)} * turn + ${name}[${i}])`)
    .join(" + ");
}

const EDGE = `
precision highp float;
uniform vec2 size;
uniform float scale, top, origin, paper;
uniform vec4 ink;
uniform float front[${front.list.length}];
uniform sampler2D noise;
void main() {
  vec2 p = vec2(gl_FragCoord.x - 0.5, size.y - gl_FragCoord.y - 0.5);
  float row = p.y + top * scale;
  float at = (row + 0.5) / (${EDGE_HEIGHT.toFixed(1)} * scale);
  gl_FragColor = vec4(0.0);
  if (at >= 1.0) return;
  float turn = (p.x - origin) / scale / ${EDGE_TILE.toFixed(1)} * 6.283185307;
  float bend = (${sum(front, "front")}) * ${EDGE_REACH.toFixed(4)};
  float t = clamp((at + bend * sin(3.141592654 * at)) / 0.87, 0.0, 1.0);
  float tone = smoothstep(0.0, 1.0, pow(t, 1.35));
  float level = floor(texture2D(noise, (vec2(p.x - origin, row) + 0.5) / ${NOISE.toFixed(1)}).r * 255.0 + 0.5);
  float isPaper = step((level + 0.5) / 64.0, tone);
  if (isPaper == paper) gl_FragColor = ink;
}`;

const SPECKS = {
  vertex: `
attribute vec2 at;
uniform vec2 size;
uniform float scale;
void main() {
  vec2 p = (at + scale * 0.5) / size * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  gl_PointSize = scale;
}`,
  fragment: "precision mediump float; uniform vec4 ink; void main() { gl_FragColor = ink; }"
};

const EVENING = `
precision highp float;
uniform vec2 size;
uniform vec4 ink;
uniform float horizon[${horizon.list.length}], bank[${bank.list.length}], body[${body.list.length}];
uniform sampler2D noise;
void main() {
  float x = mod(gl_FragCoord.x - 0.5, ${EVENING_WIDTH.toFixed(1)});
  float y = size.y - gl_FragCoord.y - 0.5;
  float at = (y + 0.5) / ${EVENING_HEIGHT.toFixed(1)};
  float turn = x / ${EVENING_WIDTH.toFixed(1)} * 6.283185307;
  float low = (${sum(horizon, "horizon")}) * 0.07;
  float middle = 0.42 - (${sum(bank, "bank")}) * 0.05;
  float weight = 0.13 * clamp(1.0 + 0.75 * (${sum(body, "body")}), 0.1, 2.2);
  float sky = pow(clamp((at + low * (1.0 - at) - 0.1) / 0.9, 0.0, 1.0), 1.25) * 0.62;
  float away = (at - middle) / 0.09;
  float tone = min(0.72, sky + weight * exp(-away * away));
  float threshold = floor(texture2D(noise, (vec2(x, y) + 0.5) / ${NOISE.toFixed(1)}).r * 255.0 + 0.5);
  gl_FragColor = tone * 255.0 > threshold ? ink : vec4(0.0);
}`;

export function edgePrinter(canvas, printing) {
  const gl = open(canvas);
  const plate = gl && program(gl, QUAD, EDGE);
  const specks = plate && program(gl, SPECKS.vertex, SPECKS.fragment);
  if (!specks) return null;
  const quad = buffer(gl, new Float32Array([-1, -1, 3, -1, -1, 3]));
  const loose = buffer(gl, null);
  texture(gl, blueLevel);

  return ({ scale, top, origin, seconds, ink, speck, grains, count }) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(plate.id);
    gl.uniform2f(plate.at("size"), canvas.width, canvas.height);
    gl.uniform1f(plate.at("scale"), scale);
    gl.uniform1f(plate.at("top"), top);
    gl.uniform1f(plate.at("origin"), origin);
    gl.uniform1f(plate.at("paper"), printing === "paper" ? 1 : 0);
    gl.uniform4fv(plate.at("ink"), ink);
    gl.uniform1fv(plate.at("front"), phases(front, seconds));
    draw(gl, plate, quad, gl.TRIANGLES, 3);
    if (!count) return;

    gl.useProgram(specks.id);
    gl.uniform2f(specks.at("size"), canvas.width, canvas.height);
    gl.uniform1f(specks.at("scale"), scale);
    gl.uniform4fv(specks.at("ink"), speck);
    gl.bindBuffer(gl.ARRAY_BUFFER, loose);
    gl.bufferData(gl.ARRAY_BUFFER, grains, gl.DYNAMIC_DRAW);
    draw(gl, specks, loose, gl.POINTS, count);
  };
}

export function eveningPrinter(canvas) {
  const gl = open(canvas);
  const plate = gl && program(gl, QUAD, EVENING);
  if (!plate) return null;
  const quad = buffer(gl, new Float32Array([-1, -1, 3, -1, -1, 3]));
  texture(gl, eveningThreshold);

  return ({ seconds, ink }) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(plate.id);
    gl.uniform2f(plate.at("size"), canvas.width, canvas.height);
    gl.uniform4fv(plate.at("ink"), ink);
    gl.uniform1fv(plate.at("horizon"), phases(horizon, seconds));
    gl.uniform1fv(plate.at("bank"), phases(bank, seconds));
    gl.uniform1fv(plate.at("body"), phases(body, seconds));
    draw(gl, plate, quad, gl.TRIANGLES, 3);
  };
}

// --- the usual ------------------------------------------------------------

function open(canvas) {
  return canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
    failIfMajorPerformanceCaveat: true
  });
}

function program(gl, vertex, fragment) {
  const id = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(id, shader);
  }
  gl.linkProgram(id);
  if (!gl.getProgramParameter(id, gl.LINK_STATUS)) return null;
  const places = {};
  return {
    id,
    vertex: gl.getAttribLocation(id, "at"),
    at: (name) => (name in places ? places[name] : (places[name] = gl.getUniformLocation(id, name)))
  };
}

function buffer(gl, data) {
  const id = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, id);
  if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  return id;
}

function texture(gl, value) {
  const cells = new Uint8Array(NOISE * NOISE);
  for (let y = 0; y < NOISE; y++) for (let x = 0; x < NOISE; x++) cells[y * NOISE + x] = value(x, y);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, NOISE, NOISE, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, cells);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
}

function draw(gl, printer, from, kind, count) {
  gl.bindBuffer(gl.ARRAY_BUFFER, from);
  gl.enableVertexAttribArray(printer.vertex);
  gl.vertexAttribPointer(printer.vertex, 2, gl.FLOAT, false, 0, 0);
  gl.drawArrays(kind, 0, count);
}

function phases(field, seconds) {
  return Float32Array.from(field.list, (w) => (w.phase + w.speed * seconds) % (Math.PI * 2));
}
