(function (global) {
  "use strict";

  var FLIGHT_MS = 13200;
  var HOLD_MS = 1600;
  var FADE_MS = 550;

  var EARTH = { x: 188, y: 150, r: 40 };
  var EARTH_ORBIT = 58;
  var MOON = { x: 598, y: 150, r: 22 };
  var FLYBY = 42;
  var MOON_IN = Math.PI / 2 + 0.25;
  var MOON_OUT = -Math.PI / 2 - 0.28;

  var stage = null;
  var svg = null;
  var hotspot = null;
  var rafId = 0;
  var fadeTimer = 0;
  var fadeInTimer = 0;
  var holdTimer = 0;
  var startedAt = 0;
  var playing = false;
  var pathPoints = [];
  var pathLengths = [];
  var totalLength = 0;
  var phaseEnds = [0, 0, 0, 0, 0];

  function el(name, attrs) {
    var node = document.createElementNS("http://www.w3.org/2000/svg", name);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        node.setAttribute(key, attrs[key]);
      });
    }
    return node;
  }

  function addPoint(x, y) {
    if (pathPoints.length) {
      var prev = pathPoints[pathPoints.length - 1];
      var dx = x - prev[0];
      var dy = y - prev[1];
      totalLength += Math.sqrt(dx * dx + dy * dy);
    }
    pathPoints.push([x, y]);
    pathLengths.push(totalLength);
  }

  function orbitPoint(center, radius, theta) {
    return [
      center.x + radius * Math.cos(theta),
      center.y - radius * Math.sin(theta)
    ];
  }

  function cubic(p0, p1, p2, p3, steps) {
    for (var i = 1; i <= steps; i++) {
      var t = i / steps;
      var u = 1 - t;
      addPoint(
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]
      );
    }
  }

  function clockwiseTangent(theta) {
    return [Math.sin(theta), Math.cos(theta)];
  }

  function buildPath() {
    pathPoints = [];
    pathLengths = [];
    totalLength = 0;

    // Counterclockwise Earth orbit. At the bottom, that motion heads right, toward the Moon.
    var joinTheta = -Math.PI / 2;
    var join = orbitPoint(EARTH, EARTH_ORBIT, joinTheta);

    var launch = [
      EARTH.x + EARTH.r * Math.cos(-2.35),
      EARTH.y - EARTH.r * Math.sin(-2.35)
    ];
    addPoint(launch[0], launch[1]);
    cubic(
      launch,
      [launch[0] - 16, launch[1] + 16],
      [join[0] - 40, join[1]],
      join,
      28
    );
    phaseEnds[0] = totalLength;

    var steps = 96;
    for (var i = 1; i <= steps; i++) {
      var theta = joinTheta + (i / steps) * Math.PI * 2;
      var p = orbitPoint(EARTH, EARTH_ORBIT, theta);
      addPoint(p[0], p[1]);
    }
    phaseEnds[1] = totalLength;

    // Outbound leg: leave the bottom of Earth orbit, cross the Earth-Moon line,
    // and arrive on the Moon's leading side, heading into a clockwise far-side swing.
    var moonIn = orbitPoint(MOON, FLYBY, MOON_IN);
    var inTangent = clockwiseTangent(MOON_IN);
    cubic(
      join,
      [join[0] + 175, join[1] + 18],
      [moonIn[0] - inTangent[0] * 86, moonIn[1] - inTangent[1] * 86],
      moonIn,
      80
    );
    phaseEnds[2] = totalLength;

    // Clockwise swing around the far side. Opposite sense to the Earth orbit.
    var moonSteps = 56;
    for (var m = 1; m <= moonSteps; m++) {
      var mt = MOON_IN + (MOON_OUT - MOON_IN) * (m / moonSteps);
      var mp = orbitPoint(MOON, FLYBY, mt);
      addPoint(mp[0], mp[1]);
    }
    phaseEnds[3] = totalLength;

    // Return leg crosses the outbound leg closer to the Moon and comes back to Earth.
    var moonOut = orbitPoint(MOON, FLYBY, MOON_OUT);
    var outTangent = clockwiseTangent(MOON_OUT);
    var earthTop = orbitPoint(EARTH, EARTH_ORBIT, Math.PI / 2);
    cubic(
      moonOut,
      [moonOut[0] + outTangent[0] * 78, moonOut[1] + outTangent[1] * 78],
      [earthTop[0] + 200, earthTop[1]],
      earthTop,
      80
    );
    phaseEnds[4] = totalLength;
  }

  function pointAt(distance) {
    if (!pathPoints.length) return [0, 0, 0];
    if (distance <= 0) {
      var first = pathPoints[0];
      var second = pathPoints[1] || first;
      return [first[0], first[1], Math.atan2(second[1] - first[1], second[0] - first[0])];
    }
    if (distance >= totalLength) {
      var last = pathPoints[pathPoints.length - 1];
      var prev = pathPoints[pathPoints.length - 2] || last;
      return [last[0], last[1], Math.atan2(last[1] - prev[1], last[0] - prev[0])];
    }
    var i = 1;
    while (i < pathLengths.length && pathLengths[i] < distance) i++;
    var p0 = pathPoints[i - 1];
    var p1 = pathPoints[i];
    var span = pathLengths[i] - pathLengths[i - 1] || 1;
    var t = (distance - pathLengths[i - 1]) / span;
    var look = pathPoints[Math.min(pathPoints.length - 1, i + 2)];
    return [
      p0[0] + (p1[0] - p0[0]) * t,
      p0[1] + (p1[1] - p0[1]) * t,
      Math.atan2(look[1] - p0[1], look[0] - p0[0])
    ];
  }

  function pathUntil(distance) {
    var d = "M " + pathPoints[0][0].toFixed(1) + " " + pathPoints[0][1].toFixed(1);
    for (var i = 1; i < pathPoints.length; i++) {
      if (pathLengths[i] > distance) {
        var p = pointAt(distance);
        d += " L " + p[0].toFixed(1) + " " + p[1].toFixed(1);
        break;
      }
      d += " L " + pathPoints[i][0].toFixed(1) + " " + pathPoints[i][1].toFixed(1);
    }
    return d;
  }

  function label(text, x, y, size) {
    var node = el("text", {
      x: String(x),
      y: String(y),
      fill: "#f4fbff",
      "font-size": String(size),
      "font-weight": "600",
      "text-anchor": "middle",
      direction: "rtl"
    });
    node.textContent = text;
    return node;
  }

  function drawScene() {
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    var defs = el("defs");
    var earthClip = el("clipPath", { id: "earth-clip" });
    earthClip.appendChild(el("circle", { cx: String(EARTH.x), cy: String(EARTH.y), r: String(EARTH.r) }));
    defs.appendChild(earthClip);
    var moonClip = el("clipPath", { id: "moon-clip" });
    moonClip.appendChild(el("circle", { cx: String(MOON.x), cy: String(MOON.y), r: String(MOON.r) }));
    defs.appendChild(moonClip);

    var glow = el("radialGradient", { id: "engine-glow", cx: "50%", cy: "50%", r: "50%" });
    glow.appendChild(el("stop", { offset: "0%", "stop-color": "#fff4c8" }));
    glow.appendChild(el("stop", { offset: "45%", "stop-color": "#ffb347" }));
    glow.appendChild(el("stop", { offset: "100%", "stop-color": "rgba(255,120,40,0)" }));
    defs.appendChild(glow);
    svg.appendChild(defs);

    var stars = el("g", { opacity: "0.8" });
    [[28, 22], [86, 48], [140, 18], [250, 30], [340, 16], [430, 40], [510, 20], [700, 28], [730, 70], [40, 250], [720, 248], [360, 250], [500, 246]].forEach(function (s, i) {
      stars.appendChild(el("circle", {
        cx: String(s[0]),
        cy: String(s[1]),
        r: i % 3 === 0 ? "1.5" : "1",
        fill: "#d7ecff"
      }));
    });
    svg.appendChild(stars);

    svg.appendChild(el("circle", {
      cx: String(EARTH.x),
      cy: String(EARTH.y),
      r: String(EARTH.r + 5),
      fill: "none",
      stroke: "rgba(130, 200, 255, 0.35)",
      "stroke-width": "6"
    }));
    svg.appendChild(el("image", {
      href: "media/earth.jpg",
      x: String(EARTH.x - EARTH.r),
      y: String(EARTH.y - EARTH.r),
      width: String(EARTH.r * 2),
      height: String(EARTH.r * 2),
      "clip-path": "url(#earth-clip)",
      preserveAspectRatio: "xMidYMid slice"
    }));

    svg.appendChild(el("image", {
      href: "media/moon.jpg",
      x: String(MOON.x - MOON.r),
      y: String(MOON.y - MOON.r),
      width: String(MOON.r * 2),
      height: String(MOON.r * 2),
      "clip-path": "url(#moon-clip)",
      preserveAspectRatio: "xMidYMid slice"
    }));

    svg.appendChild(el("path", {
      id: "trajectory-trail",
      d: "",
      fill: "none",
      stroke: "#8fd8ff",
      "stroke-width": "2.6",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    }));

    var craft = el("g", { id: "trajectory-craft" });
    craft.appendChild(el("ellipse", {
      id: "trajectory-flame",
      cx: "-22",
      cy: "0",
      rx: "16",
      ry: "6",
      fill: "url(#engine-glow)"
    }));
    craft.appendChild(el("polygon", {
      points: "-8,-5 -16,-11 -6,-4",
      fill: "#d7e7f5"
    }));
    craft.appendChild(el("polygon", {
      points: "-8,5 -16,11 -6,4",
      fill: "#d7e7f5"
    }));
    craft.appendChild(el("rect", {
      x: "-10",
      y: "-5.5",
      width: "20",
      height: "11",
      rx: "4",
      fill: "#f7fbff",
      stroke: "#9fd4ff",
      "stroke-width": "1"
    }));
    craft.appendChild(el("polygon", {
      points: "10,-5.2 20,0 10,5.2",
      fill: "#eef6ff",
      stroke: "#9fd4ff",
      "stroke-width": "1"
    }));
    craft.appendChild(el("circle", { cx: "2", cy: "0", r: "2.4", fill: "#2f8fd0" }));
    craft.appendChild(el("rect", {
      x: "-12",
      y: "-3.2",
      width: "3",
      height: "6.4",
      rx: "1",
      fill: "#ffb347"
    }));
    svg.appendChild(craft);

    svg.appendChild(label("כדור הארץ", 78, 168, 22));
    svg.appendChild(label("הירח", 698, 168, 22));
    var phase = label("שיגור מכדור הארץ", 376, 30, 26);
    phase.setAttribute("id", "trajectory-phase");
    svg.appendChild(phase);
  }

  function phaseName(distance) {
    if (distance < phaseEnds[0]) return "שיגור מכדור הארץ";
    if (distance < phaseEnds[1]) return "מסלול סביב כדור הארץ";
    if (distance < phaseEnds[2]) return "בדרך אל הירח";
    if (distance < phaseEnds[3]) return "הקפת הירח";
    return "חזרה לכדור הארץ";
  }

  function render(progress) {
    var eased = Math.min(1, Math.max(0, progress));
    var distance = totalLength * eased;
    var trail = document.getElementById("trajectory-trail");
    var craft = document.getElementById("trajectory-craft");
    var flame = document.getElementById("trajectory-flame");
    var phase = document.getElementById("trajectory-phase");
    if (!trail || !craft) return;
    trail.setAttribute("d", pathUntil(distance));
    var p = pointAt(distance);
    craft.setAttribute(
      "transform",
      "translate(" + p[0].toFixed(1) + " " + p[1].toFixed(1) + ") rotate(" + (p[2] * 180 / Math.PI).toFixed(1) + ") scale(1.28)"
    );
    if (flame) flame.setAttribute("opacity", progress < 0.2 ? "1" : "0.72");
    if (phase) phase.textContent = phaseName(distance);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (fadeTimer) {
      clearTimeout(fadeTimer);
      fadeTimer = 0;
    }
    if (fadeInTimer) {
      clearTimeout(fadeInTimer);
      fadeInTimer = 0;
    }
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = 0;
    }
  }

  function hide() {
    stopLoop();
    playing = false;
    if (!stage) return;
    stage.classList.remove("is-fading");
    stage.classList.remove("is-on");
    stage.hidden = true;
  }

  function finish() {
    playing = false;
    if (!stage) return;
    stage.classList.remove("is-on");
    stage.classList.add("is-fading");
    fadeTimer = setTimeout(hide, FADE_MS);
  }

  function tick(now) {
    if (!playing) return;
    var progress = (now - startedAt) / FLIGHT_MS;
    if (progress >= 1) {
      render(1);
      playing = false;
      holdTimer = setTimeout(finish, HOLD_MS);
      return;
    }
    render(progress);
    rafId = requestAnimationFrame(tick);
  }

  function play() {
    if (!stage || !svg) return;
    stopLoop();
    playing = true;
    stage.hidden = false;
    stage.classList.remove("is-fading");
    stage.classList.remove("is-on");
    drawScene();
    render(0);
    fadeInTimer = setTimeout(function () {
      if (stage) stage.classList.add("is-on");
    }, 20);
    startedAt = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function bind() {
    stage = document.getElementById("trajectory-stage");
    svg = document.getElementById("trajectory-svg");
    hotspot = document.getElementById("earth-hotspot");
    if (!stage || !svg || !hotspot) return;
    buildPath();

    function onActivate(event) {
      event.preventDefault();
      event.stopPropagation();
      play();
    }

    hotspot.addEventListener("click", onActivate);
    stage.addEventListener("click", onActivate);
  }

  global.MoonTrajectory = {
    bind: bind,
    play: play,
    stop: hide,
    isPlaying: function () { return playing; }
  };
})(window);
