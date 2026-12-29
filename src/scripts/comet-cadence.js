// Asks night-sky-v2 for a comet every minute or so, so that an ordinary visit sees one.

import { isNight, onSkyPhase, motionMedia, randomBetween } from "./sky-shared.js";

var timer = 0;

function arm(delay) {
  window.clearTimeout(timer);
  timer = window.setTimeout(run, delay);
}

function run() {
  // Only a page that was opened in the background gets here hidden.
  if (document.hidden) {
    arm(randomBetween(10000, 20000));
    return;
  }

  if (window.__nightSkyTune.state().active) {
    arm(randomBetween(7000, 14000));
    return;
  }

  window.__nightSkyTune.cometNow();
  arm(randomBetween(30000, 75000));
}

function restart() {
  window.clearTimeout(timer);
  if (!motionMedia.matches && isNight()) arm(randomBetween(5000, 12000));
}

onSkyPhase(restart);
motionMedia.addEventListener("change", restart);

document.addEventListener("visibilitychange", function () {
  if (document.hidden) window.clearTimeout(timer);
  else restart();
});

restart();
