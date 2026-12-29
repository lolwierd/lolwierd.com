// Type a word anywhere and the sky answers. The words for an hour move the renderer's
// clock, so the sun is where it really would be.

import { isNight, effects, budget, motionMedia } from "./sky-shared.js";

(function () {
  "use strict";

  var CHEATS = [
    ["dawn / sunrise", "the sun coming up over vadodara"],
    ["blue", "the blue hour, before either of them"],
    ["dusk / sunset", "and going back down"],
    ["night", "the small hours"],
    ["moon", "next hour the moon is actually up"],
    ["noon / day", "overhead"],
    ["now / reset", "back to the real hour"],
    ["comet", "throw one, if it is dark enough"],
    ["birb / bird", "put one up, if the sun is"],
    ["stars", "light up the constellations"],
    ["snow", "weather"],
    ["ridge", "show the skyline the page computed"],
    ["budget", "what this scene actually costs"],
    ["still", "stop every moving thing"],
    ["fast", "run it at double, then triple"],
    ["↑↑↓↓←→←→ba", "a whole day in thirty seconds"],
    ["?", "this list"]
  ];

  var toast = null;
  var toastTimer = 0;
  var sheet = null;
  var buffer = "";
  var arrows = [];
  var KONAMI = "uuddlrlrba";

  function sky() {
    return window.__portfolioSky;
  }

  function say(text, dwell) {
    if (!toast) {
      toast = document.createElement("p");
      toast.className = "sky-toast";
      toast.setAttribute("role", "status");
      document.body.appendChild(toast);
    }
    toast.textContent = text;
    toast.setAttribute("data-visible", "");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.removeAttribute("data-visible");
    }, dwell || 2400);
  }

  function setClock(moment, message) {
    var api = sky();
    if (!api || !api.setClock) return;
    toTop();
    api.setClock(moment);
    say(message);
  }

  function toggleSheet(force) {
    if (!sheet) {
      sheet = document.createElement("div");
      sheet.className = "sky-sheet";
      sheet.setAttribute("role", "dialog");
      sheet.setAttribute("aria-label", "Typed sky commands");
      var rows = CHEATS.map(function (row) {
        return "<dt>" + row[0] + "</dt><dd>" + row[1] + "</dd>";
      }).join("");
      sheet.innerHTML =
        '<p class="sky-sheet-label">type anywhere</p><dl>' + rows + "</dl>" +
        '<p class="sky-sheet-foot">? or esc to close</p>';
      document.body.appendChild(sheet);
    }
    var open = force == null ? !sheet.hasAttribute("data-open") : force;
    if (open) sheet.setAttribute("data-open", "");
    else sheet.removeAttribute("data-open");
  }

  function toTop() {
    if (window.scrollY <= 4) return;
    window.scrollTo({ top: 0, behavior: motionMedia.matches ? "auto" : "smooth" });
  }

  var dayRun = 0;

  // A step repaints the whole sky, which is too much for every frame.
  var DAY_MS = 30000;
  var STEP_MS = 140;

  // Most of a day looks the same, and twilight, where everything changes, is a few
  // minutes of it. So the run slows down through twilight, and a little at golden hour.
  var PACE_STOPS = 240;

  function paceArc(api, arc) {
    var weights = new Array(PACE_STOPS + 1);
    var cumulative = new Array(PACE_STOPS + 1);

    for (var i = 0; i <= PACE_STOPS; i++) {
      var at = new Date(arc.from + (arc.to - arc.from) * (i / PACE_STOPS));
      var altitude = api.sunAltitudeAt(at);
      var twilight = (altitude + 13.5) / 6;
      var golden = (altitude - 1) / 7;
      weights[i] = 0.04 + 1.4 * Math.exp(-twilight * twilight) + 0.35 * Math.exp(-golden * golden);
    }

    var total = 0;
    cumulative[0] = 0;
    for (var j = 1; j <= PACE_STOPS; j++) {
      total += (weights[j - 1] + weights[j]) / 2;
      cumulative[j] = total;
    }
    if (!total) return null;
    for (var k = 0; k <= PACE_STOPS; k++) cumulative[k] /= total;
    return cumulative;
  }

  // How far along the day the run is, given how much of its time it has spent.
  function arcAt(cumulative, spent) {
    if (!cumulative) return spent;
    var lo = 0;
    var hi = PACE_STOPS;
    while (lo + 1 < hi) {
      var mid = (lo + hi) >> 1;
      if (cumulative[mid] <= spent) lo = mid;
      else hi = mid;
    }
    var span = cumulative[hi] - cumulative[lo];
    return (lo + (span > 0 ? (spent - cumulative[lo]) / span : 0)) / PACE_STOPS;
  }

  function putBirdUp() {
    toTop();
    if (isNight()) {
      say("birds want daylight. try 'noon'");
      return;
    }
    if (window.__dayAtmosphere && window.__dayAtmosphere.birdNow) {
      window.__dayAtmosphere.birdNow();
      say("look up");
    }
  }

  // Whether the run opened watch mode, and so should close it.
  var runOpenedWatch = false;

  // A run started during another keeps its answer. The mode is already open by then, and
  // asking again would strand the visitor in it.
  function beginRun(handover) {
    if (!handover) runOpenedWatch = !document.documentElement.hasAttribute("data-sky-focus");
    window.dispatchEvent(new Event("skywatchstart"));
  }

  function endRun(api) {
    api.setClock(null);
    say("back to the real hour");
    if (runOpenedWatch) window.dispatchEvent(new Event("skywatchfinish"));
  }

  function runTheDay() {
    var handover = !!(dayRun || monthRun);
    if (monthRun) { window.clearInterval(monthRun); monthRun = 0; }
    var api = sky();
    if (!api || !api.stepClock || !api.dayArc) return;
    if (dayRun) window.clearInterval(dayRun);

    beginRun(handover);
    toTop();
    var arc = api.dayArc();
    var pacing = api.sunAltitudeAt ? paceArc(api, arc) : null;
    var started = performance.now();
    say("a whole day, thirty seconds");

    dayRun = window.setInterval(function () {
      var t = (performance.now() - started) / DAY_MS;
      if (t >= 1) {
        window.clearInterval(dayRun);
        dayRun = 0;
        endRun(api);
        return;
      }
      var eased = t * t * (3 - 2 * t);
      api.stepClock(new Date(arc.from + (arc.to - arc.from) * arcAt(pacing, eased)));
    }, STEP_MS);
  }

  // A day at a time, so the hour of the night stays the same and only the moon changes.
  var monthRun = 0;
  var MONTH_STEPS = 30;
  var MONTH_MS = 8000;

  function runTheMonth() {
    var handover = !!(dayRun || monthRun);
    if (dayRun) { window.clearInterval(dayRun); dayRun = 0; }
    var api = sky();
    if (!api || !api.stepClock || !api.clock) return;
    if (monthRun) window.clearInterval(monthRun);

    beginRun(handover);
    var from = api.clock().getTime();
    var step = 0;
    say("a lunar month, eight seconds");

    monthRun = window.setInterval(function () {
      step++;
      if (step > MONTH_STEPS) {
        window.clearInterval(monthRun);
        monthRun = 0;
        endRun(api);
        return;
      }
      api.stepClock(new Date(from + step * 86400000));
    }, MONTH_MS / MONTH_STEPS);
  }

  window.addEventListener("skywatchend", function () {
    window.clearInterval(dayRun); window.clearInterval(monthRun);
    dayRun = 0; monthRun = 0;
    var api = sky(); if (api && api.setClock) api.setClock(null);
  });

  window.addEventListener("skyrunday", function () { runTheDay(); });
  window.addEventListener("skyrunmonth", function () {
    if (!isNight()) {
      say("the month only shows in the dark. try 'night'");
      return;
    }
    runTheMonth();
  });

  var WORDS = {
    timelapse: function () { window.dispatchEvent(new Event("skyrunday")); },
    month: function () { window.dispatchEvent(new Event("skyrunmonth")); },
    dawn: function () { setClock("dawn", "dawn over vadodara"); },
    sunrise: function () { setClock("dawn", "dawn over vadodara"); },
    dusk: function () { setClock("dusk", "dusk over vadodara"); },
    sunset: function () { setClock("dusk", "dusk over vadodara"); },
    night: function () { setClock("night", "night over vadodara"); },
    noon: function () { setClock("noon", "noon over vadodara"); },
    day: function () { setClock("noon", "noon over vadodara"); },
    blue: function () { setClock("blue", "the blue hour, forty minutes before sunrise"); },
    bluehour: function () { setClock("blue", "the blue hour, forty minutes before sunrise"); },
    now: function () { setClock(null, "back to the real hour"); },
    reset: function () { setClock(null, "back to the real hour"); },

    moon: function () {
      var api = sky();
      if (!api || !api.setClock) return;
      toTop();
      api.setClock("moon");
      // For much of the month it is down all night.
      say(api.moonUp && api.moonUp() ? "moonrise over vadodara" : "the moon is down tonight");
    },

    comet: function () {
      toTop();
      if (!isNight()) {
        say("comets want a dark sky. try 'night'");
        return;
      }
      if (window.__nightSkyTune && window.__nightSkyTune.cometNow) {
        window.__nightSkyTune.cometNow();
        say("watch the sky");
      }
    },

    birb: putBirdUp,
    bird: putBirdUp,

    stars: function () {
      toTop();
      if (!isNight()) {
        say("stars want a dark sky. try 'night'");
        return;
      }
      effects.stars = !effects.stars;
      say(effects.stars ? "the figures, lit" : "figures dimmed");
    },

    snow: function () {
      toTop();
      effects.snow = !effects.snow;
      say(effects.snow ? "snow" : "snow stopped");
    },

    still: function () {
      effects.frozen = !effects.frozen;
      say(effects.frozen ? "everything holds still" : "moving again");
    },

    fast: function () {
      if (motionMedia.matches) {
        say("your system asks for less motion, so there is none to speed up");
        return;
      }
      effects.frozen = false;
      effects.rate = effects.rate >= 3 ? 1 : effects.rate >= 2 ? 3 : 2;
      say(effects.rate === 1 ? "back to real time"
        : effects.rate === 2 ? "double speed"
        : "triple speed");
    },

    ridge: function () {
      toTop();
      effects.ridge = !effects.ridge;
      say(effects.ridge ? "the line everything else is measured from" : "ridge hidden");
    },

    budget: function () {
      toggleBudget();
    }
  };

  var budgetPanel = null;
  var budgetTimer = 0;

  function toggleBudget() {
    if (budgetPanel) {
      window.clearInterval(budgetTimer);
      budgetPanel.remove();
      budgetPanel = null;
      say("meter off");
      return;
    }
    budgetPanel = document.createElement("div");
    budgetPanel.className = "sky-budget";
    document.body.appendChild(budgetPanel);
    say("what the sky costs");

    var tick = function () {
      var layers = document.querySelectorAll("#sky-stage canvas").length;
      budgetPanel.innerHTML =
        '<p class="sky-budget-label">this scene</p>' +
        "<dl>" +
        "<dt>frame rate</dt><dd>" + budget.fps + " fps</dd>" +
        "<dt>canvas layers</dt><dd>" + layers + "</dd>" +
        "<dt>animation loops</dt><dd>1</dd>" +
        "<dt>terrain cells lit</dt><dd>" + budget.terrainCells + "</dd>" +
        "<dt>corona cells</dt><dd>" + budget.sunCells + "</dd>" +
        "<dt>ridge wisps</dt><dd>" + budget.wisps + "</dd>" +
        "<dt>saddle fog cells</dt><dd>" + (budget.poolCells || 0) + "</dd>" +
        "<dt>birds aloft</dt><dd>" + (budget.birds || 0) + "</dd>" +
        "</dl>";
    };
    tick();
    budgetTimer = window.setInterval(tick, 500);
  }

  // Longest first, because "snow" ends in "now".
  var ORDER = Object.keys(WORDS).sort(function (a, b) { return b.length - a.length; });
  var LONGEST = ORDER[0].length;

  document.addEventListener("keydown", function (event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    var target = event.target;
    var tag = target && target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || (target && target.isContentEditable)) return;

    if (event.key === "Escape") {
      toggleSheet(false);
      return;
    }
    if (event.key === "?") {
      toggleSheet();
      return;
    }

    // The arrow-key code has a buffer of its own.
    var arrow = { ArrowUp: "u", ArrowDown: "d", ArrowLeft: "l", ArrowRight: "r" }[event.key];
    if (arrow || event.key === "b" || event.key === "a") {
      arrows.push(arrow || event.key);
      if (arrows.length > KONAMI.length) arrows.shift();

      // Taken from scrolling only once the code is clearly being typed.
      var typed = arrows.join("");
      var progress = 0;
      while (progress < typed.length && KONAMI.startsWith(typed.slice(typed.length - progress - 1))) progress++;
      if (arrow && progress >= 3) event.preventDefault();

      if (typed === KONAMI) {
        arrows = [];
        buffer = "";
        window.dispatchEvent(new Event("skyrunday"));
        return;
      }
    }

    if (event.key.length !== 1 || !/[a-z]/i.test(event.key)) return;

    buffer = (buffer + event.key.toLowerCase()).slice(-LONGEST);
    for (var i = 0; i < ORDER.length; i++) {
      if (buffer.endsWith(ORDER[i])) {
        WORDS[ORDER[i]]();
        buffer = "";
        return;
      }
    }
  });
})();
