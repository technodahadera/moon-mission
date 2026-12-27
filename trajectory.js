(function (global) {
  "use strict";

  var DURATION_MS = 12500;
  var FADE_MS = 450;

  var stage = null;
  var svg = null;
  var hotspot = null;
  var rafId = 0;
  var fadeTimer = 0;
  var startedAt = 0;
  var playing = false;
  var pathPoints = [];
  var pathLengths = [];
  var totalLength = 0;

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

  function buildPath() {
    pathPoints = [];
    pathLengths = [];
    totalLength = 0;

    var earth = { x: 196, y: 162 };
    var moon = { x: 592, y: 136 };

    // Launch: climb off Earth toward a short parking orbit.
    for (var i = 0; i <= 18; i++) {
      var t = i / 18;
      addPoint(
        earth.x + 46 + t * 18,
        earth.y + 8 - t * 52
      );
    }

    // Short Earth orbit, about one and a quarter turns.
    for (var a = 0; a <= 78; a++) {
      var ang = -Math.PI / 2 + (a / 78) * Math.PI * 2.25;
      addPoint(
        earth.x + Math.cos(ang) * 78,
        earth.y + Math.sin(ang) * 52
      );
    }

    // Curved transfer toward the Moon.
    var start = pathPoints[pathPoints.length - 1];
    var end = [moon.x - 46, moon.y + 8];
    for (var s = 1; s <= 70; s++) {
      var u = s / 70;
      var cx = 390;
      var cy = 42;
      var x = (1 - u) * (1 - u) * start[0] + 2 * (1 - u) * u * cx + u * u * end[0];
      var y = (1 - u) * (1 - u) * start[1] + 2 * (1 - u) * u * cy + u * u * end[1];
      addPoint(x, y);
    }

    // Enter lunar orbit and circle the Moon.
    for (var b = 0; b <= 64; b++) {
      var mang = Math.PI + (b / 64) * Math.PI * 2.15;
      addPoint(
        moon.x + Math.cos(mang) * 48,
        moon.y + Math.sin(mang) * 34
      );
    }
  }

  function pointAt(distance) {
    if (!pathPoints.length) return [0, 0, 0];
    if (distance <= 0) return [pathPoints[0][0], pathPoints[0][1], 0];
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
    return [
      p0[0] + (p1[0] - p0[0]) * t,
      p0[1] + (p1[1] - p0[1]) * t,
      Math.atan2(p1[1] - p0[1], p1[0] - p0[0])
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

  function label(text, x, y) {
    var node = el("text", {
      x: String(x),
      y: String(y),
      fill: "#d7ecff",
      "font-size": "15",
      "font-weight": "500",
      "text-anchor": "middle",
      direction: "rtl"
    });
    node.textContent = text;
    return node;
  }

  function drawScene() {
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    var defs = el("defs");
    var earthGrad = el("radialGradient", { id: "earth-grad", cx: "35%", cy: "32%", r: "70%" });
    earthGrad.appendChild(el("stop", { offset: "0%", "stop-color": "#7ec8ff" }));
    earthGrad.appendChild(el("stop", { offset: "55%", "stop-color": "#1d78c8" }));
    earthGrad.appendChild(el("stop", { offset: "100%", "stop-color": "#0b3d78" }));
    defs.appendChild(earthGrad);
    var moonGrad = el("radialGradient", { id: "moon-grad", cx: "35%", cy: "30%", r: "75%" });
    moonGrad.appendChild(el("stop", { offset: "0%", "stop-color": "#f4f7fb" }));
    moonGrad.appendChild(el("stop", { offset: "70%", "stop-color": "#c5ced8" }));
    moonGrad.appendChild(el("stop", { offset: "100%", "stop-color": "#8e99a6" }));
    defs.appendChild(moonGrad);
    svg.appendChild(defs);

    var stars = el("g", { opacity: "0.75" });
    var starSeed = [
      [36, 24], [90, 48], [140, 18], [250, 32], [330, 16], [410, 42],
      [470, 22], [540, 36], [700, 26], [730, 70], [48, 268], [712, 274],
      [28, 150], [742, 188], [300, 286], [500, 278], [180, 40], [640, 250]
    ];
    starSeed.forEach(function (s, i) {
      stars.appendChild(el("circle", {
        cx: String(s[0]),
        cy: String(s[1]),
        r: i % 4 === 0 ? "1.6" : "1.1",
        fill: "#d7ecff"
      }));
    });
    svg.appendChild(stars);

    svg.appendChild(el("circle", { cx: "196", cy: "162", r: "52", fill: "none", stroke: "rgba(120,200,255,0.28)", "stroke-width": "8" }));
    svg.appendChild(el("circle", { cx: "196", cy: "162", r: "44", fill: "url(#earth-grad)" }));
    svg.appendChild(el("ellipse", { cx: "182", cy: "150", rx: "16", ry: "11", fill: "#3f9a62", opacity: "0.95" }));
    svg.appendChild(el("ellipse", { cx: "214", cy: "172", rx: "13", ry: "9", fill: "#2f8a56", opacity: "0.9" }));
    svg.appendChild(el("ellipse", { cx: "188", cy: "180", rx: "10", ry: "7", fill: "#57b56f", opacity: "0.85" }));
    svg.appendChild(el("circle", { cx: "196", cy: "162", r: "44", fill: "none", stroke: "#b7e2ff", "stroke-width": "1.6" }));

    svg.appendChild(el("circle", { cx: "592", cy: "136", r: "23", fill: "url(#moon-grad)" }));
    svg.appendChild(el("circle", { cx: "584", cy: "130", r: "4.5", fill: "#9aa6b2" }));
    svg.appendChild(el("circle", { cx: "600", cy: "144", r: "3.2", fill: "#8d99a6" }));
    svg.appendChild(el("circle", { cx: "596", cy: "126", r: "2.2", fill: "#a7b1bc" }));
    svg.appendChild(el("circle", { cx: "592", cy: "136", r: "23", fill: "none", stroke: "#eef4fa", "stroke-width": "1.4" }));

    var trail = el("path", {
      id: "trajectory-trail",
      d: "",
      fill: "none",
      stroke: "#7fd0ff",
      "stroke-width": "2.4",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    });
    svg.appendChild(trail);

    var craft = el("g", { id: "trajectory-craft" });
    craft.appendChild(el("polygon", {
      id: "trajectory-flame",
      points: "-8,-3 -16,0 -8,3",
      fill: "#ffb347"
    }));
    craft.appendChild(el("polygon", {
      points: "12,0 -8,-5.5 -5,0 -8,5.5",
      fill: "#f7fbff",
      stroke: "#8fd4ff",
      "stroke-width": "1"
    }));
    craft.appendChild(el("circle", { cx: "1", cy: "0", r: "1.8", fill: "#3aa0e0" }));
    svg.appendChild(craft);

    svg.appendChild(label("כדור הארץ", 196, 228));
    svg.appendChild(label("הירח", 592, 180));
    var phase = label("שיגור", 380, 32);
    phase.setAttribute("id", "trajectory-phase");
    phase.setAttribute("font-size", "18");
    svg.appendChild(phase);
  }

  function phaseName(progress) {
    if (progress < 0.16) return "שיגור";
    if (progress < 0.40) return "מסלול סביב כדור הארץ";
    if (progress < 0.74) return "מסלול אל הירח";
    return "מסלול סביב הירח";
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
    craft.setAttribute("transform", "translate(" + p[0].toFixed(1) + " " + p[1].toFixed(1) + ") rotate(" + (p[2] * 180 / Math.PI).toFixed(1) + ")");
    if (flame) flame.setAttribute("opacity", progress < 0.18 ? "1" : "0.25");
    if (phase) phase.textContent = phaseName(progress);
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
  }

  function hide() {
    stopLoop();
    playing = false;
    if (!stage) return;
    stage.classList.remove("is-fading");
    stage.hidden = true;
    stage.style.opacity = "";
  }

  function finish() {
    playing = false;
    if (!stage) return;
    stage.classList.add("is-fading");
    fadeTimer = setTimeout(hide, FADE_MS);
  }

  function tick(now) {
    if (!playing) return;
    var progress = (now - startedAt) / DURATION_MS;
    if (progress >= 1) {
      render(1);
      finish();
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
    stage.style.opacity = "1";
    drawScene();
    render(0);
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
