// The moving ink edge: under the mountain on the front page, across the top of the
// reading pages. The stylesheet draws a still one, which stays if there is no WebGL or
// the visitor prefers reduced motion.

import { motionMedia, onFrameNear } from "./sky-shared.js";
import { HEIGHT, LEVELS, NOISE, TILE, WAVES } from "./ink-front.js";

const VERTEX = "attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }";

// tools/print-tiles.mjs has the same equation. Change them together, or the edge jumps
// when the canvas takes over.
const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float scale, top, origin, paper;
uniform vec4 ink;
uniform float phase[${WAVES.length}];
uniform sampler2D noise;
void main() {
  vec2 dot = vec2(gl_FragCoord.x - origin, size.y - gl_FragCoord.y + top * scale);
  float depth = dot.y / (${HEIGHT.toFixed(1)} * scale);
  float turn = (dot.x - 0.5) / scale * ${((Math.PI * 2) / TILE).toFixed(8)};
  float front = ${WAVES.map(([f, a], i) => `${a.toFixed(3)} * sin(${f.toFixed(1)} * turn + phase[${i}])`).join(" + ")};
  float t = clamp((depth + 0.1 * front * sin(3.14159265 * depth)) / 0.87, 0.0, 1.0);
  float tone = smoothstep(0.0, 1.0, pow(t, 1.35));
  float level = floor(texture2D(noise, dot / ${NOISE.toFixed(1)}).r * 255.0 + 0.5);
  bool isPaper = tone >= (level + 0.5) / 64.0;
  gl_FragColor = depth < 1.0 && isPaper == (paper > 0.5) ? ink : vec4(0.0);
}`;

if (!motionMedia.matches) {
  const page = document.querySelector(".page");
  const ground = document.querySelector(".reading-ground");
  if (page) start(page, false);
  // On the front page the ink is the photograph, so the canvas is the paper over it.
  if (ground) start(ground, true);
}

function start(host, paper) {
  const canvas = document.createElement("canvas");
  canvas.className = "ink-edge";
  canvas.setAttribute("aria-hidden", "true");

  const gl = canvas.getContext("webgl", { antialias: false, failIfMajorPerformanceCaveat: true });
  const uniform = gl && setUp(gl);
  if (!uniform) return;
  gl.uniform1f(uniform("paper"), paper ? 1 : 0);
  host.prepend(canvas);

  const style = getComputedStyle(canvas);
  let specks = [];
  let began = null;
  let before = 0;

  const stop = onFrameNear(canvas, (now) => {
    began ??= now;
    const seconds = (now - began) / 1000;
    const scale = window.devicePixelRatio >= 1.5 ? 2 : 1;
    const width = canvas.clientWidth;
    const top = parseFloat(style.getPropertyValue("--edge-top"));
    if (canvas.width !== width * scale || canvas.height !== canvas.clientHeight * scale) {
      canvas.width = width * scale;
      canvas.height = canvas.clientHeight * scale;
      gl.viewport(0, 0, canvas.width, canvas.height);
    }

    gl.uniform2f(uniform("size"), canvas.width, canvas.height);
    gl.uniform1f(uniform("scale"), scale);
    gl.uniform1f(uniform("top"), top);
    gl.uniform1f(uniform("origin"), Math.floor(((width - TILE) / 2) * scale));
    gl.uniform4fv(uniform("ink"), rgba(style.color));
    gl.uniform1fv(uniform("phase"), WAVES.map(([, , phase, speed]) => (phase + speed * seconds) % (Math.PI * 2)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    specks = drift(specks, seconds, Math.min(seconds - before, 0.1), width, top);
    before = seconds;
    gl.enable(gl.SCISSOR_TEST);
    gl.clearColor(...rgba(style.fill));
    for (const speck of specks) {
      gl.scissor(Math.round(speck.x * scale), canvas.height - Math.round(speck.y * scale) - scale, scale, scale);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.disable(gl.SCISSOR_TEST);

    host.setAttribute("data-inked", "");
  });

  canvas.addEventListener("webglcontextlost", () => {
    stop();
    host.removeAttribute("data-inked");
    canvas.remove();
  });
}

function setUp(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  // One triangle, larger than the canvas.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, NOISE, NOISE, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, LEVELS);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  const locations = {};
  return (name) => (locations[name] ??= gl.getUniformLocation(program, name));
}

// Computed colours are always rgb() or rgba().
function rgba(color) {
  const [r, g, b, a = 1] = color.match(/[\d.]+/g).map(Number);
  return [r / 255, g / 255, b / 255, a];
}

// A few specks are always coming off the front, going the way the clouds go.
function drift(specks, seconds, step, width, top) {
  const live = specks.filter((speck) => speck.until > seconds);
  if (Math.random() < (width / 230) * step) {
    live.push({
      x: Math.random() * (width + 60) - 60,
      y: (0.6 + Math.random() * 0.24) * HEIGHT - top,
      vx: 26 + Math.random() * 44,
      vy: 5 + Math.random() * 12,
      sway: Math.random() * 6.3,
      until: seconds + 1.2 + Math.random() * 2
    });
  }
  for (const speck of live) {
    speck.vx *= 1 - 0.5 * step;
    speck.x += speck.vx * step;
    speck.y += (speck.vy + 9 * Math.sin(speck.sway + seconds * 3.1)) * step;
  }
  return live;
}
