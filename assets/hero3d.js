/* Trensing hero: realistic 3D construction-site diorama (Three.js r128, global THREE).
   Textures are built at base resolution first; desktop then regenerates them at 2x in the background.
   Physically lit miniature: PBR materials, procedural canvas textures, PMREM environment, soft shadows.
   Progressive enhancement: adds .is-3d to .sheet only after a WebGL context exists.
   If anything fails, the inline SVG drawing stays visible. */
(function () {
  "use strict";
  var sheet = document.querySelector(".sheet");
  if (!sheet) return;
  var stage = sheet.querySelector(".stage3d");
  var canvas = sheet.querySelector(".hero3d-canvas");
  if (!stage || !canvas || typeof THREE === "undefined") return;

  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    if (!renderer.getContext()) throw new Error("no webgl");
  } catch (e) {
    return;
  }
  sheet.classList.add("is-3d");

  try {
    init();
  } catch (err) {
    sheet.classList.remove("is-3d");
    try { renderer.dispose(); } catch (e2) {}
    if (window.console) console.warn("hero3d disabled:", err);
  }

  function init() {
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var rad = Math.PI / 180, TAU = Math.PI * 2;

    /* ---------- renderer ---------- */
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.physicallyCorrectLights = true;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);
    var smallScreen = (window.innerWidth || 1200) < 700;
    var maxAniso = renderer.capabilities.getMaxAnisotropy();
    // quality tier: desktop gets 2x texture resolution, 4k shadows and denser meshes
    var hq = !smallScreen && (navigator.deviceMemory === undefined || navigator.deviceMemory >= 4);
    var Q = hq ? 2 : 1, SG = hq ? 2 : 1; // texture scale, mesh segment scale

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(30, 480 / 470, 0.1, 200);
    var camTarget = new THREE.Vector3(0, -1.2, 0);

    function lin(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }

    /* ---------- noise / helpers ---------- */
    function rng(seed) {
      return function () {
        seed |= 0; seed = seed + 0x6D2B79F5 | 0;
        var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
      };
    }
    function hsh(x, y, s) {
      var n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    }
    function vnoise(x, y, p, s) {
      var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
      var x0 = ((xi % p) + p) % p, x1 = (x0 + 1) % p, y0 = ((yi % p) + p) % p, y1 = (y0 + 1) % p;
      var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      var a = hsh(x0, y0, s), b = hsh(x1, y0, s), c = hsh(x0, y1, s), d = hsh(x1, y1, s);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    }
    function fbm(x, y, per, oct, s) {
      var t = 0, a = 0.5, f = 1, n = 0;
      for (var i = 0; i < oct; i++) { t += a * vnoise(x * f, y * f, per * f, s + i * 7); n += a; a *= 0.5; f *= 2; }
      return t / n;
    }
    function sstep(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
    function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
    function wv(u, s) { return Math.sin(u * TAU * 3 + s) * 0.5 + Math.sin(u * TAU * 7 + s * 2.1) * 0.3 + Math.sin(u * TAU * 13 + s * 3.7) * 0.2; }

    /* ---------- procedural textures (<=512px, bump derived from the same drawing) ---------- */
    // CPU-backed 2D canvases: we read most of them back (normal maps), which stalls on GPU canvases
    function cvs(s) { var c = document.createElement("canvas"); c.width = c.height = s; c.getContext("2d", { willReadFrequently: true }); return c; }
    function mkTex(c, srgb) {
      var t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = Math.min(16, maxAniso);
      if (srgb) t.encoding = THREE.sRGBEncoding;
      return t;
    }
    function rgbs(c, a) { return "rgba(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + "," + (a === undefined ? 1 : a) + ")"; }
    function lite(c, k) { return [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)]; }

    /* Texture builders return a list of steps: plain functions, or {n, fn(i)} loops.
       run() executes them at once (sync), or time-sliced in <=8 ms chunks so a hi-res
       upgrade can be generated in the background without stalling the page. */
    function run(steps, sync, done) {
      var si = 0, i = 0;
      function step() {
        var t0 = performance.now();
        while (si < steps.length) {
          var s = steps[si];
          if (typeof s === "function") { s(); si++; i = 0; }
          else {
            while (i < s.n) { s.fn(i++); if (!sync && performance.now() - t0 > 8) return void setTimeout(step, 0); }
            si++; i = 0;
          }
          if (!sync && performance.now() - t0 > 8) return void setTimeout(step, 0);
        }
        if (done) done();
      }
      step();
    }
    // draw near the left/right seam twice so horizontally tiling textures stay seamless
    function wrapX(S, x, m, fn) { fn(0); if (x < m) fn(S); if (x > S - m) fn(-S); }
    // tangent-space normal map from a height field (Sobel); far cleaner than bumpMap's screen derivatives
    function normalSteps(src, k, wrapY, out) {
      var S = src.width, h, d, img, c = cvs(S), g = c.getContext("2d");
      out.c = c;
      function at(x, y) { x = (x + S) % S; y = wrapY ? (y + S) % S : Math.max(0, Math.min(S - 1, y)); return h[y * S + x]; }
      return [
        function () {
          var sd = src.getContext("2d").getImageData(0, 0, S, S).data;
          h = new Float32Array(S * S);
          for (var i = 0; i < S * S; i++) h[i] = (sd[i * 4] * 0.3 + sd[i * 4 + 1] * 0.59 + sd[i * 4 + 2] * 0.11) / 255;
          img = g.createImageData(S, S); d = img.data;
        },
        { n: S, fn: function (y) {
          for (var x = 0; x < S; x++) {
            var dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
            var dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
            var nx = -dx * k, ny = dy * k, l = 1 / Math.sqrt(nx * nx + ny * ny + 1), i4 = (y * S + x) * 4;
            d[i4] = (nx * l * 0.5 + 0.5) * 255; d[i4 + 1] = (ny * l * 0.5 + 0.5) * 255; d[i4 + 2] = (l * 0.5 + 0.5) * 255; d[i4 + 3] = 255;
          }
        } },
        function () { g.putImageData(img, 0, 0); h = null; }
      ];
    }
    // per-pixel pass over an S x S canvas, one row per step
    function pixelSteps(c, hc, px) {
      var S = c.width, g = c.getContext("2d"), img = g.createImageData(S, S), d = img.data, hg, himg, hd, out = [0, 0, 0, 0];
      if (hc) { hg = hc.getContext("2d"); himg = hg.createImageData(S, S); hd = himg.data; }
      return [
        { n: S, fn: function (y) {
          for (var x = 0; x < S; x++) {
            px(x / S, y / S, out);
            var i4 = (y * S + x) * 4;
            d[i4] = out[0]; d[i4 + 1] = out[1]; d[i4 + 2] = out[2]; d[i4 + 3] = 255;
            if (hd) { hd[i4] = hd[i4 + 1] = hd[i4 + 2] = out[3]; hd[i4 + 3] = 255; }
          }
        } },
        function () { g.putImageData(img, 0, 0); if (hg) hg.putImageData(himg, 0, 0); }
      ];
    }

    var B = {}; // builders: (Q, out) -> steps; out.c = colour canvas, out.n = normal canvas

    B.strata = function (Q, out) {
      var S = 512 * Q, c = cvs(S), g = c.getContext("2d"), hc = cvs(S), hg = hc.getContext("2d"), no = {};
      var bT = 0.0774, bC = 0.29, bG = 0.542, e = 0.004;
      var cTop = [92, 68, 40], cHum = [38, 28, 20], cClay = [150, 108, 68], cClayD = [112, 78, 50], cGrav = [112, 100, 84];
      var r0 = rng(57);
      // bedrock: irregular bedding planes (thick sandstone / thin dark shale), sparse tilted joints, weathered rounded edges
      var beds = [bG + 0.01], v0 = beds[0];
      while (v0 < 1.05) { v0 += r0() < 0.3 ? 0.025 + r0() * 0.03 : 0.07 + r0() * 0.1; beds.push(v0); }
      var bedInfo = beds.map(function (b, i) {
        var js = [], u = r0() * 0.2, th = (beds[i + 1] || 1.1) - b;
        while (u < 1) { js.push(u); u += 0.12 + r0() * 0.3; }
        return { j: js, tilt: (r0() - 0.5) * 0.9, shale: th < 0.06, tone: r0() };
      });
      function rockAt(u, v, n1, n2, n3, o) {
        var vv = v + wv(u, 6.2) * 0.009 + (n1 - 0.5) * 0.022 + (n2 - 0.5) * 0.006, bi = 0;
        while (bi < beds.length - 2 && vv > beds[bi + 1]) bi++;
        var b0 = beds[bi], b1 = beds[bi + 1], I = bedInfo[bi], best = 1;
        var uu = u + (vv - b0) * I.tilt + (n2 - 0.5) * 0.012;
        for (var k = 0; k < I.j.length; k++) { var du = Math.abs(uu - I.j[k]); du = Math.min(du, 1 - du); if (du < best) best = du; }
        var dv = Math.min(vv - b0, b1 - vv);
        o.dv = dv + (n3 - 0.5) * 0.004; o.dj = best + (n3 - 0.5) * 0.004; o.I = I; o.t = (vv - b0) / (b1 - b0);
        return o;
      }
      var ro = {};
      var steps = pixelSteps(c, hc, function (u, v, out) {
        var n1 = fbm(u * 8, v * 8, 8, 4, 1), n2 = fbm(u * 24, v * 24, 24, 3, 2), n3 = fbm(u * 64, v * 64, 64, 2, 5);
        var bt = bT + wv(u, 1.3) * 0.0035, bc = bC + wv(u, 2.7) * 0.011, bg = bG + wv(u, 4.1) * 0.02 + (n2 - 0.5) * 0.012;
        var wTop = 1 - sstep(bt - e, bt + e, v);
        var wClay = sstep(bt - e, bt + e, v) * (1 - sstep(bc - e, bc + e, v));
        var wGrav = sstep(bc - e, bc + e, v) * (1 - sstep(bg - e, bg + e, v));
        var wRock = sstep(bg - e, bg + e, v);
        var r = 0, gg = 0, b = 0, hh = 0, col;
        if (wTop > 0) {
          col = lite(mixc(cTop, cHum, sstep(0.02, 0.055, v + (n2 - 0.5) * 0.03)), 0.75 + 0.5 * n2);
          r += col[0] * wTop; gg += col[1] * wTop; b += col[2] * wTop; hh += (100 + 50 * n2) * wTop;
        }
        if (wClay > 0) {
          var st = 0.5 + 0.5 * Math.sin(v * 210 + n1 * 11 + wv(u, 0.5) * 2.5);
          col = lite(mixc(cClay, cClayD, st * 0.42), 0.82 + 0.22 * n2 + 0.14 * n3);
          if (Math.sin(v * 52 + n1 * 5) > 0.82) col = mixc(col, [170, 124, 70], 0.22);
          r += col[0] * wClay; gg += col[1] * wClay; b += col[2] * wClay; hh += (112 + 10 * (st - 0.5) + 14 * n3) * wClay;
        }
        if (wGrav > 0) {
          col = lite(cGrav, 0.72 + 0.4 * n3 + 0.2 * n2);
          r += col[0] * wGrav; gg += col[1] * wGrav; b += col[2] * wGrav; hh += (80 + 30 * n3) * wGrav;
        }
        if (wRock > 0) {
          var q = rockAt(u, v, n1, n2, n3, ro), I = q.I;
          var base = I.shale ? mixc([82, 84, 90], [104, 102, 100], I.tone) : mixc([128, 124, 118], [162, 150, 130], I.tone);
          var lam = I.shale ? 0.9 + 0.12 * Math.sin(q.t * 40 + n2 * 6) : 0.96 + 0.05 * Math.sin(q.t * 18 + n1 * 9);
          col = lite(base, (0.78 + 0.3 * n3 + 0.18 * n1) * lam);
          col = mixc(col, [150, 112, 74], sstep(0.62, 0.78, fbm(u * 5 + 3, v * 5, 5, 3, 21)) * 0.35); // iron staining
          var edge = Math.min(q.dv * 1.2, q.dj), round = sstep(0, I.shale ? 0.006 : 0.016, edge);
          col = mixc([46, 46, 50], col, 0.35 + 0.65 * sstep(0, 0.005, edge));
          r += col[0] * wRock; gg += col[1] * wRock; b += col[2] * wRock;
          hh += (95 + 95 * round + 26 * n3 + 14 * n2) * wRock;
        }
        out[0] = r; out[1] = gg; out[2] = b; out[3] = hh;
      });
      var r = rng(11);
      steps.push(
        { n: 70 * Q, fn: function () { // roots in the humus
          var rx = r() * S, ry = (0.006 + r() * 0.06) * S, len = (8 + r() * 18) * Q, b1 = (r() - 0.5) * 6 * Q, b2 = (r() - 0.5) * 4 * Q;
          wrapX(S, rx, 30 * Q, function (dx) { g.strokeStyle = "rgba(150,120,80,.5)"; g.lineWidth = 0.8 * Q; g.beginPath(); g.moveTo(rx + dx, ry); g.quadraticCurveTo(rx + dx + len * 0.5, ry + b1, rx + dx + len, ry + b2); g.stroke(); });
        } },
        { n: 60 * Q, fn: function () { // small stones in the clay
          var sx = r() * S, sy = (bT + 0.02 + r() * (bC - bT - 0.04)) * S, sr = (1.2 + r() * 2.6) * Q, s0 = 150 + r() * 50;
          wrapX(S, sx, 6 * Q, function (dx) {
            g.fillStyle = "rgba(" + (s0 + 30 | 0) + "," + (s0 + 10 | 0) + "," + (s0 - 20 | 0) + ",.6)"; g.beginPath(); g.ellipse(sx + dx, sy, sr, sr * 0.8, 0, 0, TAU); g.fill();
            hg.fillStyle = "rgba(190,190,190,.8)"; hg.beginPath(); hg.ellipse(sx + dx, sy, sr, sr * 0.8, 0, 0, TAU); hg.fill();
          });
        } }
      );
      // gravel: dense rounded pebbles in a sandy matrix with soft contact shadows
      var pal = [[139, 131, 120], [111, 104, 94], [160, 150, 132], [93, 87, 80], [155, 138, 112], [118, 112, 106], [176, 165, 143], [120, 96, 78], [98, 100, 104]];
      var gy0 = (bC + 0.012) * S, gy1 = (bG - 0.008) * S;
      steps.push({ n: 1500 * Q * Q, fn: function () {
        var px = r() * S, py = gy0 + r() * (gy1 - gy0), rr = (1.1 + Math.pow(r(), 3) * 7) * Q, rot = r() * 3, col2 = lite(pal[(r() * pal.length) | 0], 0.9 + r() * 0.2), el = 0.6 + r() * 0.35;
        wrapX(S, px, rr * 2, function (dx) {
          var cx = px + dx;
          g.fillStyle = "rgba(30,24,18,.35)"; g.beginPath(); g.ellipse(cx + rr * 0.15, py + rr * 0.2, rr * 1.05, rr * el * 1.05, rot, 0, TAU); g.fill();
          var gr = g.createRadialGradient(cx - rr * 0.35, py - rr * 0.35, rr * 0.05, cx, py, rr * 1.05);
          gr.addColorStop(0, rgbs(lite(col2, 1.22))); gr.addColorStop(0.55, rgbs(col2)); gr.addColorStop(1, rgbs(lite(col2, 0.7)));
          g.fillStyle = gr; g.beginPath(); g.ellipse(cx, py, rr, rr * el, rot, 0, TAU); g.fill();
          var hr = hg.createRadialGradient(cx, py, 0, cx, py, rr);
          hr.addColorStop(0, "rgb(225,225,225)"); hr.addColorStop(0.7, "rgb(190,190,190)"); hr.addColorStop(1, "rgb(110,110,110)");
          hg.fillStyle = hr; hg.beginPath(); hg.ellipse(cx, py, rr, rr * el, rot, 0, TAU); hg.fill();
        });
      } });
      out.c = c;
      return steps.concat(normalSteps(hc, 2.2 * Q, false, no), function () { out.n = no.c; });
    };

    B.grass = function (Q, out) {
      var S = 256 * Q, c = cvs(S), g = c.getContext("2d"), no = {};
      var g1 = [64, 92, 40], g2 = [100, 124, 52], br = [104, 86, 54];
      var steps = pixelSteps(c, null, function (u, v, o) {
        var n = fbm(u * 6, v * 6, 6, 4, 3), m = fbm(u * 14, v * 14, 14, 3, 9);
        var col = mixc(mixc(g1, g2, n), br, sstep(0.52, 0.8, m) * 0.55), s = 0.78 + 0.45 * fbm(u * 30, v * 30, 30, 3, 4);
        o[0] = col[0] * s; o[1] = col[1] * s; o[2] = col[2] * s;
      });
      var r = rng(21), cols = ["rgba(150,180,80,.6)", "rgba(36,58,24,.55)", "rgba(110,140,60,.6)", "rgba(168,160,90,.5)", "rgba(190,200,110,.45)"];
      steps.push({ n: 2600 * Q * Q, fn: function () {
        var bx = r() * S, by = r() * S, len = (3 + r() * 6) * Q, a = -Math.PI / 2 + (r() - 0.5) * 1.0, m2 = 12 * Q;
        g.strokeStyle = cols[(r() * cols.length) | 0]; g.lineWidth = 0.6 * Q + 0.4;
        for (var ox = -1; ox <= 1; ox++) for (var oy = -1; oy <= 1; oy++) {
          if ((ox && Math.abs(bx - (ox > 0 ? 0 : S)) > m2) || (oy && Math.abs(by - (oy > 0 ? 0 : S)) > m2)) continue;
          g.beginPath(); g.moveTo(bx + ox * S, by + oy * S); g.lineTo(bx + ox * S + Math.cos(a) * len, by + oy * S + Math.sin(a) * len); g.stroke();
        }
      } });
      out.c = c;
      return steps.concat(normalSteps(c, 1.6 * Q, true, no), function () { out.n = no.c; });
    };

    B.dirt = function (Q, out) {
      var S = 256 * Q, c = cvs(S), g = c.getContext("2d"), no = {};
      var a = [92, 68, 46], b = [136, 104, 72];
      var steps = pixelSteps(c, null, function (u, v, o) {
        var n = fbm(u * 5, v * 5, 5, 4, 12), s = 0.8 + 0.3 * fbm(u * 36, v * 36, 36, 2, 5) + 0.12 * fbm(u * 96, v * 96, 96, 1, 8);
        var col = mixc(a, b, n);
        o[0] = col[0] * s; o[1] = col[1] * s; o[2] = col[2] * s;
      });
      var r = rng(33);
      steps.push({ n: 900 * Q * Q, fn: function () {
        var x0 = r() * S, y0 = r() * S, rr = (0.6 + r() * 1.8) * Q, dark = r() > 0.5;
        g.fillStyle = dark ? "rgba(40,28,20,.5)" : "rgba(190,160,120,.45)";
        g.beginPath(); g.arc(x0, y0, rr, 0, TAU); g.fill();
      } }, { n: 60 * Q * Q, fn: function () {
        var x1 = r() * S, y1 = r() * S, r1 = (1.6 + r() * 4) * Q, tc = [110 + r() * 50, 100 + r() * 40, 86 + r() * 30];
        g.fillStyle = "rgba(30,20,14,.35)"; g.beginPath(); g.ellipse(x1 + r1 * 0.2, y1 + r1 * 0.25, r1, r1 * 0.8, 0, 0, TAU); g.fill();
        var gr = g.createRadialGradient(x1 - r1 * 0.3, y1 - r1 * 0.3, 0, x1, y1, r1);
        gr.addColorStop(0, rgbs(lite(tc, 1.2))); gr.addColorStop(1, rgbs(lite(tc, 0.75)));
        g.fillStyle = gr; g.beginPath(); g.ellipse(x1, y1, r1, r1 * 0.8, r() * 3, 0, TAU); g.fill();
      } });
      out.c = c;
      return steps.concat(normalSteps(c, 1.4 * Q, true, no), function () { out.n = no.c; });
    };

    B.brick = function (Q, out) {
      var S = 256 * Q, c = cvs(S), hc = cvs(S), no = {};
      var rows = 12, chh = 1 / rows, bw = 0.25, mo0 = 1.5 / 256;
      var steps = pixelSteps(c, hc, function (u, v, o) {
        var row = Math.floor(v / chh), uo = u + (row % 2) * 0.125;
        var bx = (uo % bw), by = v - row * chh, bi = Math.floor(uo / bw);
        var md = Math.min(bx, bw - bx, by, chh - by) - mo0 + (fbm(u * 80, v * 80, 80, 2, 2) - 0.5) * 0.005;
        var inB = sstep(-0.002, 0.0024, md), rnd = hsh(bi % 4, row, 4);
        var base = mixc([150, 142, 128], [124 + rnd * 34, 66 + rnd * 18, 52 + rnd * 12], inB), bh = 70 + 115 * inB;
        var pl = sstep(0.43, 0.46, fbm(u * 3, v * 3, 3, 4, 5));
        var pc = lite([212, 202, 180], 0.88 + 0.2 * fbm(u * 18, v * 18, 18, 3, 8)), stain = 0.82 + 0.25 * fbm(u * 2, v * 9, 2, 3, 7);
        var col = mixc(lite(base, 0.82 + 0.3 * fbm(u * 24, v * 24, 24, 3, 3)), lite(pc, stain), pl);
        o[0] = col[0]; o[1] = col[1]; o[2] = col[2]; o[3] = bh * (1 - pl) + 200 * pl + 14 * fbm(u * 40, v * 40, 40, 2, 6);
      });
      out.c = c;
      return steps.concat(normalSteps(hc, 1.5 * Q, true, no), function () { out.n = no.c; });
    };

    B.concrete = function (Q, out) {
      var S = 256 * Q, c = cvs(S), g = c.getContext("2d"), no = {};
      var steps = pixelSteps(c, null, function (u, v, o) {
        var s = 0.8 + 0.3 * fbm(u * 8, v * 8, 8, 4, 2) + 0.12 * fbm(u * 48, v * 48, 48, 2, 6) + 0.06 * fbm(u * 128, v * 128, 128, 1, 9);
        if ((v * 4) % 1 < 2 / 256) s *= 0.9;
        o[0] = 150 * s; o[1] = 151 * s; o[2] = 148 * s;
      });
      var r = rng(5);
      steps.push({ n: 420 * Q * Q, fn: function () { g.fillStyle = "rgba(40,40,40," + (0.2 + r() * 0.3) + ")"; g.beginPath(); g.arc(r() * S, r() * S, (0.5 + r() * 1.1) * Q, 0, TAU); g.fill(); } });
      out.c = c;
      return steps.concat(normalSteps(c, 1.2 * Q, true, no), function () { out.n = no.c; });
    };

    // build every texture now at base resolution
    var tex = {};
    Object.keys(B).forEach(function (k) {
      var o = {};
      run(B[k](1, o), true);
      tex[k] = mkTex(o.c, true); tex[k + "N"] = mkTex(o.n, false);
    });
    tex.strata.wrapT = tex.strataN.wrapT = THREE.ClampToEdgeWrapping;
    // desktop: regenerate at 2x in the background, then swap the images in place
    function upgradeTextures(onEach) {
      var keys = Object.keys(B), ki = 0;
      (function next() {
        if (ki >= keys.length) return;
        var k = keys[ki++], o = {};
        run(B[k](Q, o), false, function () {
          tex[k].image = o.c; tex[k].needsUpdate = true;
          tex[k + "N"].image = o.n; tex[k + "N"].needsUpdate = true;
          onEach();
          setTimeout(next, 30);
        });
      })();
    }

    (function blob() {
      var S = 256, c = cvs(S), g = c.getContext("2d");
      var gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
      gr.addColorStop(0, "#fff"); gr.addColorStop(0.3, "#d8d8d8"); gr.addColorStop(0.62, "#505050"); gr.addColorStop(1, "#000");
      g.fillStyle = gr; g.fillRect(0, 0, S, S);
      tex.blob = new THREE.CanvasTexture(c);
    })();

    /* ---------- geometry helpers ---------- */
    function Tr(g, x, y, z, rx, ry, rz) {
      if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)));
      g.translate(x || 0, y || 0, z || 0);
      return g;
    }
    function mergeGeoms(arr) {
      var pos = [], nor = [], uv = [], idx = [], off = 0;
      arr.forEach(function (g) {
        var p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv, i;
        for (i = 0; i < p.count; i++) {
          pos.push(p.getX(i), p.getY(i), p.getZ(i));
          nor.push(n.getX(i), n.getY(i), n.getZ(i));
          uv.push(t ? t.getX(i) : 0, t ? t.getY(i) : 0);
        }
        if (g.index) for (i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
        else for (i = 0; i < p.count; i++) idx.push(off + i);
        off += p.count;
      });
      var m = new THREE.BufferGeometry();
      m.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      m.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      m.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      m.setIndex(idx);
      return m;
    }
    function rbox(w, h, d, r, b) {
      b = b || Math.min(0.03, d / 4);
      var ww = w - 2 * b, hh = h - 2 * b;
      r = Math.max(0.002, Math.min(r, ww / 2 - 0.001, hh / 2 - 0.001));
      var s = new THREE.Shape(), x = -ww / 2, y = -hh / 2;
      s.moveTo(x + r, y); s.lineTo(x + ww - r, y); s.quadraticCurveTo(x + ww, y, x + ww, y + r);
      s.lineTo(x + ww, y + hh - r); s.quadraticCurveTo(x + ww, y + hh, x + ww - r, y + hh);
      s.lineTo(x + r, y + hh); s.quadraticCurveTo(x, y + hh, x, y + hh - r);
      s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
      var g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2 * SG, curveSegments: 3 * SG, steps: 1 });
      g.translate(0, 0, -(d - 2 * b) / 2);
      return g;
    }
    function tintDirt(g, offY, hgt, str) {
      var p = g.attributes.position, c = new Float32Array(p.count * 3);
      for (var i = 0; i < p.count; i++) {
        var y = p.getY(i) + offY, k = Math.max(0, Math.min(1, 1 - y / hgt));
        k = k * k;
        var n = hsh(Math.round(p.getX(i) * 11), Math.round(p.getZ(i) * 11), 3);
        var s = 1 - str * k * (0.5 + 0.5 * n);
        c[i * 3] = s; c[i * 3 + 1] = s * (1 - 0.1 * k); c[i * 3 + 2] = s * (1 - 0.28 * k);
      }
      g.setAttribute("color", new THREE.BufferAttribute(c, 3));
      return g;
    }
    function put(geo, mat, x, y, z, parent) {
      var m = new THREE.Mesh(geo, mat);
      m.position.set(x || 0, y || 0, z || 0);
      if (parent) parent.add(m);
      return m;
    }
    function tube(p0, p1, r, mat, parent, seg) {
      var a = new THREE.Vector3().fromArray(p0), b = new THREE.Vector3().fromArray(p1), len = a.distanceTo(b);
      var m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, (seg || 8) * SG), mat);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      parent.add(m);
      return m;
    }

    /* ---------- materials ---------- */
    function std(o) { if (o.color !== undefined) o.color = lin(o.color); return new THREE.MeshStandardMaterial(o); }
    var MT = {
      grass: std({ color: 0xffffff, map: tex.grass, normalMap: tex.grassN, normalScale: new THREE.Vector2(0.9, 0.9), vertexColors: true, roughness: 0.97, metalness: 0 }),
      strata: std({ color: 0xffffff, map: tex.strata, normalMap: tex.strataN, normalScale: new THREE.Vector2(1, 1), roughness: 0.93, metalness: 0 }),
      dirt: std({ color: 0xffffff, map: tex.dirt, normalMap: tex.dirtN, roughness: 0.98, metalness: 0 }),
      dirtV: std({ color: 0xffffff, map: tex.dirt, normalMap: tex.dirtN, roughness: 0.98, metalness: 0, vertexColors: true }),
      brick: std({ color: 0xffffff, map: tex.brick, normalMap: tex.brickN, roughness: 0.92, metalness: 0 }),
      concrete: std({ color: 0xffffff, map: tex.concrete, normalMap: tex.concreteN, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.88, metalness: 0 }),
      concreteDark: std({ color: 0x9a9a98, map: tex.concrete, normalMap: tex.concreteN, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.92, metalness: 0 }),
      rubble: std({ color: 0xffffff, map: tex.concrete, normalMap: tex.concreteN, roughness: 0.96, metalness: 0 }),
      rebar: std({ color: 0x5a4636, roughness: 0.5, metalness: 0.85 }),
      wood: std({ color: 0x7d6747, roughness: 0.82, metalness: 0 }),
      woodDark: std({ color: 0x5a4328, roughness: 0.9, metalness: 0 }),
      plinth: std({ color: 0x0F2448, roughness: 0.26, metalness: 0.75 }),
      yel: std({ color: 0xEDB935, roughness: 0.42, metalness: 0.12, vertexColors: true }),
      yelWorn: std({ color: 0xD7A52B, roughness: 0.62, metalness: 0.1, vertexColors: true }),
      graphite: std({ color: 0x1d2128, roughness: 0.58, metalness: 0.55 }),
      steel: std({ color: 0x8c929b, roughness: 0.38, metalness: 0.9 }),
      chrome: std({ color: 0xe6eaf0, roughness: 0.1, metalness: 1.0 }),
      shoe: std({ color: 0x2c2f35, roughness: 0.72, metalness: 0.6 }),
      rubber: std({ color: 0x15171b, roughness: 0.9, metalness: 0.05 }),
      amber: new THREE.MeshStandardMaterial({ color: lin(0xff9a1f), emissive: lin(0xff7a00), emissiveIntensity: 1.2, roughness: 0.3 }),
      cone: std({ color: 0xff5a14, roughness: 0.5, metalness: 0 }),
      coneW: std({ color: 0xf2f2ee, roughness: 0.5, metalness: 0 }),
      glass: new THREE.MeshPhysicalMaterial({ color: lin(0x0b1424), roughness: 0.05, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.84, envMapIntensity: 1.8, side: THREE.DoubleSide })
    };

    /* ---------- environment (PMREM from a hand-made gradient studio) ---------- */
    function buildEnv() {
      var es = new THREE.Scene();
      var sg = new THREE.SphereGeometry(40, 24, 16), sp = sg.attributes.position, cl = [];
      var zen = lin(0x7f9fd6).multiplyScalar(1.0), hor = lin(0x26385e).multiplyScalar(0.8), gnd = lin(0x070d1a).multiplyScalar(0.5);
      for (var i = 0; i < sp.count; i++) {
        var y = sp.getY(i) / 40, c = y > 0 ? hor.clone().lerp(zen, Math.pow(y, 0.55)) : hor.clone().lerp(gnd, Math.pow(-y, 0.5));
        cl.push(c.r, c.g, c.b);
      }
      sg.setAttribute("color", new THREE.Float32BufferAttribute(cl, 3));
      es.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
      function panel(x, y, z, w, h, r, g, b) {
        var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(r, g, b), side: THREE.DoubleSide }));
        m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m);
      }
      panel(18, 20, 24, 16, 12, 9, 7, 5);       // warm key softbox
      panel(-26, 10, -14, 6, 20, 2.0, 3.0, 6);  // cool rim strip
      panel(-4, 8, 26, 24, 7, 1.6, 1.7, 2.0);   // front fill for glass
      panel(0, 34, 0, 20, 20, 2.2, 2.7, 3.6);   // overhead
      var pm = new THREE.PMREMGenerator(renderer);
      var rt = pm.fromScene(es, 0.03);
      pm.dispose();
      return rt.texture;
    }
    scene.environment = buildEnv();

    /* ---------- lights ---------- */
    scene.add(new THREE.HemisphereLight(0xa9c0ee, 0x1a2540, 0.35));
    var key = new THREE.DirectionalLight(0xffd9aa, 6.0);
    key.position.set(5, 12, 13);
    key.target.position.set(0, -2.5, 0);
    key.castShadow = true;
    var smap = smallScreen ? 1024 : hq ? 4096 : 2048;
    key.shadow.mapSize.set(smap, smap);
    var sc = key.shadow.camera;
    sc.left = -8; sc.right = 8; sc.top = 8; sc.bottom = -8; sc.near = 2; sc.far = 50;
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03;
    scene.add(key); scene.add(key.target);
    var rim = new THREE.DirectionalLight(0x7fa4ff, 1.6);
    rim.position.set(-12, 7, -10);
    scene.add(rim);

    /* ---------- model root ---------- */
    var pivot = new THREE.Group();
    pivot.position.set(0, -1.2, 0);
    scene.add(pivot);
    var model = new THREE.Group();
    model.position.set(0, 1.2, 0);
    pivot.add(model);

    /* ---------- dimensions ---------- */
    var W = 10, D = 6, HX = W / 2, HZ = D / 2;
    var H = 5, u0 = H / 310;
    var tTop = 24 * u0, tClay = 66 * u0, tGravel = 78 * u0;
    var yTop = -tTop, yClay = yTop - tClay, yGravel = yClay - tGravel, yBot = -H;
    var pitX0 = -2.0, pitX1 = 1.5, pitZ0 = -0.625, pitD = 150 * u0;
    var yPit = -pitD;
    var oW = 2.3, oD = 3.1, oH = 2.5, oX = -3.55, oZ = -0.4;
    var spoilC = [2.55, -1.55];

    /* ---------- stage: plinth, contact shadow, glow ---------- */
    var plinth = put(new THREE.BoxGeometry(W + 0.5, 0.22, D + 0.5), MT.plinth, 0, yBot - 0.11, 0, model);
    var stageY = yBot - 0.225;
    var shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.32 }));
    shadowPlane.rotation.x = -Math.PI / 2; shadowPlane.position.set(0, stageY - 0.01, 0); shadowPlane.receiveShadow = true;
    shadowPlane.userData.noCast = true;
    scene.add(shadowPlane);
    var glow = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 8.6), new THREE.MeshBasicMaterial({ color: lin(0x2a5cc0), alphaMap: tex.blob, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.rotation.x = -Math.PI / 2; glow.position.set(0, stageY - 0.005, 0.2); glow.userData.noCast = true; glow.userData.noRecv = true;
    scene.add(glow);
    var contact = new THREE.Mesh(new THREE.PlaneGeometry(12.6, 8.2), new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: tex.blob, transparent: true, opacity: 0.8, depthWrite: false }));
    contact.rotation.x = -Math.PI / 2; contact.position.set(0, stageY, 0.1); contact.userData.noCast = true; contact.userData.noRecv = true;
    scene.add(contact);

    /* ---------- soil block ---------- */
    var tw = (2 * (W + D)) / 6; // texture tile width so the cut texture wraps the block cleanly
    function perim(x, z) {
      if (Math.abs(z - HZ) < 1e-6) return x + HX;
      if (Math.abs(x - HX) < 1e-6) return W + (HZ - z);
      if (Math.abs(z + HZ) < 1e-6) return W + D + (HX - x);
      return 2 * W + D + (z + HZ);
    }
    function grid(o, ax, ay, lenU, lenV, su, sv, uvf, disp, mat) {
      var vx = su + 1, vz = sv + 1, pos = new Float32Array(vx * vz * 3), uv = new Float32Array(vx * vz * 2), idx = [];
      var nrm = new THREE.Vector3().crossVectors(ax, ay).normalize(), P = new THREE.Vector3();
      for (var j = 0; j < vz; j++) for (var i = 0; i < vx; i++) {
        P.copy(o).addScaledVector(ax, i / su * lenU).addScaledVector(ay, j / sv * lenV);
        var k = j * vx + i, dd = disp ? disp(i / su, j / sv, P) : 0;
        P.addScaledVector(nrm, dd);
        pos[k * 3] = P.x; pos[k * 3 + 1] = P.y; pos[k * 3 + 2] = P.z;
        var t = uvf(P);
        uv[k * 2] = t[0]; uv[k * 2 + 1] = t[1];
      }
      for (var jj = 0; jj < sv; jj++) for (var ii = 0; ii < su; ii++) {
        var a = jj * vx + ii, b = a + 1, c = a + vx, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      var m = new THREE.Mesh(g, mat || MT.strata);
      model.add(m);
      return m;
    }
    function cutUV(base, dir) { return function (P) { return [(base + dir * 0) / tw, 1 + P.y / H]; }; }
    var V3 = function (x, y, z) { return new THREE.Vector3(x, y, z); };
    var perimUV = function (P) { return [perim(P.x, P.z) / tw, 1 + P.y / H]; };
    // outer faces
    grid(V3(-HX, yBot, HZ), V3(1, 0, 0), V3(0, 1, 0), W, yPit - yBot, 1, 1, perimUV);
    grid(V3(-HX, yPit, HZ), V3(1, 0, 0), V3(0, 1, 0), pitX0 + HX, -yPit, 1, 1, perimUV);
    grid(V3(pitX1, yPit, HZ), V3(1, 0, 0), V3(0, 1, 0), HX - pitX1, -yPit, 1, 1, perimUV);
    grid(V3(HX, yBot, HZ), V3(0, 0, -1), V3(0, 1, 0), D, -yBot, 1, 1, perimUV);
    grid(V3(HX, yBot, -HZ), V3(-1, 0, 0), V3(0, 1, 0), W, -yBot, 1, 1, perimUV);
    // left face: perim() would map its z = +HZ corner to 0 (front-face start), squashing + mirroring the texture
    grid(V3(-HX, yBot, -HZ), V3(0, 0, 1), V3(0, 1, 0), D, -yBot, 1, 1, function (P) { return [(2 * W + D + (P.z + HZ)) / tw, 1 + P.y / H]; });
    // pit walls (rough, displaced into the pit)
    var wallAmp = 0.13;
    function rough(x, y, s) { return 0.35 + 0.65 * fbm(x * 1.7 + s, y * 2.2 + s, 512, 4, s | 0); }
    grid(V3(pitX0, yPit, pitZ0), V3(1, 0, 0), V3(0, 1, 0), pitX1 - pitX0, -yPit, 28 * SG, 18 * SG,
      function (P) { return [(P.x + HX) / tw, 1 + P.y / H]; },
      function (a, b, P) { return wallAmp * rough(P.x, P.y, 3) * sstep(0, 0.07, a) * sstep(0, 0.07, 1 - a) * sstep(0, 0.1, b < 1 ? (1 - b) : 0) * 1.0; });
    grid(V3(pitX0, yPit, HZ), V3(0, 0, -1), V3(0, 1, 0), HZ - pitZ0, -yPit, 30 * SG, 18 * SG,
      function (P) { return [((pitX0 + HX) + (HZ - P.z)) / tw, 1 + P.y / H]; },
      function (a, b, P) { return wallAmp * rough(P.z, P.y, 5) * sstep(0, 0.07, a) * sstep(0, 0.07, 1 - a) * sstep(0, 0.1, 1 - b); });
    grid(V3(pitX1, yPit, pitZ0), V3(0, 0, 1), V3(0, 1, 0), HZ - pitZ0, -yPit, 30 * SG, 18 * SG,
      function (P) { return [((pitX1 + HX) + (HZ - P.z)) / tw, 1 + P.y / H]; },
      function (a, b, P) { return wallAmp * rough(P.z, P.y, 8) * sstep(0, 0.07, a) * sstep(0, 0.07, 1 - a) * sstep(0, 0.1, 1 - b); });
    // pit floor
    var pf = new THREE.Mesh(new THREE.PlaneGeometry(pitX1 - pitX0, HZ - pitZ0), MT.dirt);
    pf.rotation.x = -Math.PI / 2; pf.position.set((pitX0 + pitX1) / 2, yPit, (HZ + pitZ0) / 2);
    pf.geometry.attributes.uv.array.forEach(function (_, i, a) { a[i] *= 2; });
    model.add(pf);

    // displaced grass top
    function pitDist(x, z) { var dx = Math.max(pitX0 - x, 0, x - pitX1), dz = Math.max(pitZ0 - z, 0); return Math.sqrt(dx * dx + dz * dz); }
    function gh(x, z) {
      var edge = Math.min(HX - Math.abs(x), HZ - Math.abs(z)), e1 = sstep(0, 0.45, edge), e2 = sstep(0, 0.3, pitDist(x, z));
      return (fbm(x * 0.55 + 40, z * 0.55 + 40, 512, 4, 9) - 0.5) * 0.2 * e1 * e2;
    }
    function dustW(x, z) {
      var w = 1 - sstep(0.55, 1.25, Math.sqrt(Math.pow((x + 3.45) / 2.4, 2) + Math.pow((z - 0.35) / 2.6, 2)));
      w = Math.max(w, 1 - sstep(0.3, 1.5, Math.sqrt(Math.pow(x - spoilC[0], 2) + Math.pow(z - spoilC[1], 2))));
      w = Math.max(w, (1 - sstep(0.05, 0.6, pitDist(x, z))) * 0.85);
      w = Math.max(w, (1 - sstep(0.5, 1.9, Math.sqrt(Math.pow((x - 3.35) / 1.0, 2) + Math.pow((z - 1.15) / 0.7, 2)))) * 0.7);
      return w;
    }
    (function top() {
      var nx = 80 * SG, nz = 48 * SG, vx = nx + 1, vz = nz + 1;
      var pos = new Float32Array(vx * vz * 3), uv = new Float32Array(vx * vz * 2), col = new Float32Array(vx * vz * 3), idx = [];
      for (var j = 0; j < vz; j++) for (var i = 0; i < vx; i++) {
        var x = -HX + i * W / nx, z = -HZ + j * D / nz, k = j * vx + i;
        pos[k * 3] = x; pos[k * 3 + 1] = gh(x, z); pos[k * 3 + 2] = z;
        uv[k * 2] = x / 1.7; uv[k * 2 + 1] = -z / 1.7;
        var s = 0.82 + 0.32 * fbm(x * 0.4 + 7, z * 0.4 + 7, 256, 3, 2), w = dustW(x, z);
        col[k * 3] = s * (1 + 0.5 * w); col[k * 3 + 1] = s * (1 - 0.17 * w); col[k * 3 + 2] = s * (1 - 0.3 * w);
      }
      var hx = W / nx, hz = D / nz;
      for (var jj = 0; jj < nz; jj++) for (var ii = 0; ii < nx; ii++) {
        var cx = -HX + (ii + 0.5) * hx, cz = -HZ + (jj + 0.5) * hz;
        if (cx > pitX0 && cx < pitX1 && cz > pitZ0) continue;
        var a = jj * vx + ii, b = a + 1, c = a + vx, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      model.add(new THREE.Mesh(g, MT.grass));
    })();

    /* ---------- instanced rebar ---------- */
    var bars = [], barGeo = new THREE.CylinderGeometry(0.02, 0.02, 1, hq ? 8 : 5);
    var Y = new THREE.Vector3(0, 1, 0);
    function barDir(cx, cy, cz, dx, dy, dz, len) { // centre + direction
      var d = new THREE.Vector3(dx, dy, dz).normalize();
      bars.push({ p: new THREE.Vector3(cx, cy, cz), q: new THREE.Quaternion().setFromUnitVectors(Y, d), l: len });
    }
    function barUp(x, y, z, len, tx, tz) { // from base point upward with tilt
      var d = new THREE.Vector3(tx, 1, tz).normalize();
      bars.push({ p: new THREE.Vector3(x, y, z).addScaledVector(d, len / 2), q: new THREE.Quaternion().setFromUnitVectors(Y, d), l: len });
    }

    /* ---------- foundation slab with formwork + rebar ---------- */
    var sx0 = pitX0 + 0.38, sx1 = pitX1 - 0.38, sz0 = pitZ0 + 0.4, sz1 = HZ - 0.07, slabH = 0.22;
    var slabTop = yPit + slabH;
    var slabMesh = put(new THREE.BoxGeometry(sx1 - sx0, slabH, sz1 - sz0), MT.concrete, (sx0 + sx1) / 2, yPit + slabH / 2, (sz0 + sz1) / 2, model);
    (function formwork() {
      var bh = 0.3, bt = 0.045, parts = [], st = [], r = rng(44);
      parts.push(Tr(new THREE.BoxGeometry(sx1 - sx0 + 2 * bt, bh, bt), 0, 0, 0)); parts[0].translate((sx0 + sx1) / 2, yPit + bh / 2, sz0 - bt / 2);
      var f = new THREE.BoxGeometry(sx1 - sx0 + 2 * bt, bh, bt); f.translate((sx0 + sx1) / 2, yPit + bh / 2, sz1 + bt / 2); parts.push(f);
      var l = new THREE.BoxGeometry(bt, bh, sz1 - sz0); l.translate(sx0 - bt / 2, yPit + bh / 2, (sz0 + sz1) / 2); parts.push(l);
      var rr = new THREE.BoxGeometry(bt, bh, sz1 - sz0); rr.translate(sx1 + bt / 2, yPit + bh / 2, (sz0 + sz1) / 2); parts.push(rr);
      var fm = put(mergeGeoms(parts), MT.wood, 0, 0, 0, model);
      for (var x = sx0 + 0.3; x < sx1; x += 0.8) { var s1 = new THREE.BoxGeometry(0.06, 0.62, 0.06); s1.translate(x, yPit + 0.2, sz0 - bt - 0.03); st.push(s1); var s2 = new THREE.BoxGeometry(0.06, 0.62, 0.06); s2.translate(x, yPit + 0.2, sz1 + bt + 0.03); st.push(s2); }
      for (var z = sz0 + 0.3; z < sz1; z += 0.8) { var s3 = new THREE.BoxGeometry(0.06, 0.62, 0.06); s3.translate(sx0 - bt - 0.03, yPit + 0.2, z); st.push(s3); var s4 = new THREE.BoxGeometry(0.06, 0.62, 0.06); s4.translate(sx1 + bt + 0.03, yPit + 0.2, z); st.push(s4); }
      put(mergeGeoms(st), MT.woodDark, 0, 0, 0, model);
      // rebar mat on spacers
      for (var bz = sz0 + 0.12; bz < sz1 - 0.05; bz += 0.24) barDir((sx0 + sx1) / 2, slabTop + 0.06, bz, 1, 0, 0, sx1 - sx0 - 0.1);
      for (var bx = sx0 + 0.12; bx < sx1 - 0.05; bx += 0.24) barDir(bx, slabTop + 0.1, (sz0 + sz1) / 2, 0, 0, 1, sz1 - sz0 - 0.1);
      // starter bars
      [sx0 + 0.3, (sx0 + sx1) / 2, sx1 - 0.3].forEach(function (x) {
        [sz0 + 0.3, sz0 + 1.3, sz1 - 0.5].forEach(function (z) {
          barUp(x - 0.05, slabTop + 0.1, z - 0.05, 0.5 + r() * 0.1, 0, 0); barUp(x + 0.05, slabTop + 0.1, z + 0.05, 0.5 + r() * 0.1, 0, 0);
        });
      });
    })();

    /* ---------- spoil heap ---------- */
    (function spoil() {
      var g = new THREE.SphereGeometry(1, 48 * SG, 22 * SG, 0, TAU, 0, Math.PI / 2), p = g.attributes.position, col = [];
      for (var i = 0; i < p.count; i++) {
        var x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        var n = fbm(x * 1.8 + 20, z * 1.8 + 20, 512, 4, 31), n2 = fbm(x * 6 + 5, z * 6 + 5, 512, 2, 17);
        var r = 1 + (n - 0.5) * 0.55;
        p.setXYZ(i, x * 1.45 * r, Math.max(-0.05, y * (0.95 + (n2 - 0.5) * 0.25) - 0.04), z * 1.15 * r);
        var s = 0.7 + 0.5 * n2 + y * 0.25;
        col.push(s * 1.0, s * 0.9, s * 0.8);
      }
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      var uvA = g.attributes.uv; // planar projection: sphere UVs pinch and streak the dirt at the top
      for (var j = 0; j < p.count; j++) uvA.setXY(j, p.getX(j) * 0.55 + p.getY(j) * 0.25, p.getZ(j) * 0.55 - p.getY(j) * 0.25);
      g.computeVertexNormals();
      var m = new THREE.Mesh(g, MT.dirtV);
      m.position.set(spoilC[0], -0.02, spoilC[1]); m.rotation.y = 0.5;
      model.add(m);
    })();

    /* ---------- old building (partly demolished) ---------- */
    var oldGrp = new THREE.Group();
    model.add(oldGrp);
    var wallT = 0.16;
    function topY(tops, x) {
      for (var i = 1; i < tops.length; i++) if (x <= tops[i][0]) { var a = tops[i - 1], b = tops[i], t = (x - a[0]) / (b[0] - a[0] || 1); return a[1] + (b[1] - a[1]) * t; }
      return tops[tops.length - 1][1];
    }
    function wall(len, tops, holes, rotY, px, pz) {
      var sh = new THREE.Shape();
      sh.moveTo(-len / 2, 0); sh.lineTo(len / 2, 0); sh.lineTo(len / 2, tops[tops.length - 1][1]);
      for (var i = tops.length - 2; i >= 0; i--) sh.lineTo(tops[i][0], tops[i][1]);
      sh.lineTo(-len / 2, 0);
      holes.forEach(function (h) {
        var p = new THREE.Path();
        p.moveTo(h[0] - h[2] / 2, h[1] - h[3] / 2); p.lineTo(h[0] - h[2] / 2, h[1] + h[3] / 2);
        p.lineTo(h[0] + h[2] / 2, h[1] + h[3] / 2); p.lineTo(h[0] + h[2] / 2, h[1] - h[3] / 2);
        sh.holes.push(p);
      });
      var g = new THREE.ExtrudeGeometry(sh, { depth: wallT, bevelEnabled: false });
      g.translate(0, 0, -wallT / 2);
      var m = put(g, MT.brick, px, 0.06, pz, oldGrp);
      m.rotation.y = rotY;
      // sills
      var sg = [];
      holes.forEach(function (h) { if (h[1] > 0.7) { var s = new THREE.BoxGeometry(h[2] + 0.1, 0.05, wallT + 0.1); s.translate(h[0], h[1] - h[3] / 2 - 0.02, 0); sg.push(s); } });
      if (sg.length) { var sm = put(mergeGeoms(sg), MT.concrete, px, 0.06, pz, oldGrp); sm.rotation.y = rotY; }
      return m;
    }
    var fT = [[-1.15, 2.45], [-0.85, 2.5], [-0.55, 2.28], [-0.3, 2.42], [0, 2.15], [0.2, 2.33], [0.45, 1.9], [0.7, 2.12], [0.88, 1.5], [1.02, 1.78], [1.15, 1.15]];
    var fZ = oZ + oD / 2 - wallT / 2;
    wall(oW, fT, [[-0.65, 1.75, 0.5, 0.45], [-0.65, 0.95, 0.5, 0.45], [0.65, 0.95, 0.5, 0.45], [0, 0.48, 0.5, 0.9]], 0, oX, fZ);
    var bT = [[-1.15, 2.3], [-0.7, 2.5], [-0.2, 2.35], [0.4, 2.5], [0.9, 2.2], [1.15, 2.45]];
    wall(oW, bT, [[-0.45, 1.7, 0.5, 0.45], [0.5, 1.7, 0.5, 0.45], [-0.45, 0.9, 0.5, 0.45]], 0, oX, oZ - oD / 2 + wallT / 2);
    var sl = oD - 2 * wallT;
    var lT = [[-1.39, 2.5], [-0.9, 2.4], [-0.4, 2.5], [0.3, 2.2], [0.8, 2.38], [1.39, 1.7]];
    wall(sl, lT, [[-0.6, 1.55, 0.5, 0.45], [0.4, 1.55, 0.5, 0.45], [-0.6, 0.8, 0.5, 0.45], [0.4, 0.8, 0.5, 0.45]], -Math.PI / 2, oX - oW / 2 + wallT / 2, oZ);
    var rT = [[-1.39, 0.45], [-1.1, 0.8], [-0.8, 0.6], [-0.4, 1.2], [0, 1.0], [0.4, 1.7], [0.8, 1.5], [1.1, 2.2], [1.39, 2.0]];
    wall(sl, rT, [[0.75, 0.95, 0.5, 0.45]], Math.PI / 2, oX + oW / 2 - wallT / 2, oZ);
    // foundation + broken floor + roof remnant
    put(new THREE.BoxGeometry(oW + 0.22, 0.06, oD + 0.22), MT.concreteDark, oX, 0.03, oZ, oldGrp);
    function slabPoly(pts, th, y, ox, oz, tilt, mat) {
      var sh = new THREE.Shape();
      pts.forEach(function (p, i) { if (i) sh.lineTo(p[0], -p[1]); else sh.moveTo(p[0], -p[1]); });
      var g = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      var m = put(g, mat, ox, y, oz, oldGrp);
      m.rotation.z = tilt || 0;
      return m;
    }
    var floorPts = [[-1.05, -1.4], [0.9, -1.4], [0.95, -0.8], [0.5, -0.4], [0.8, 0.2], [0.3, 0.7], [0.55, 1.1], [0.05, 1.35], [-1.05, 1.35]];
    slabPoly(floorPts, 0.12, 1.25, oX, oZ, -0.05, MT.concrete);
    var roofPts = [[-1.1, -1.4], [-0.1, -1.4], [0.15, -0.9], [-0.25, -0.4], [0.1, 0.1], [-0.35, 0.6], [-0.1, 1.0], [-1.1, 1.35]];
    slabPoly(roofPts, 0.12, 2.42, oX, oZ, 0.02, MT.concrete);
    // protruding rebar
    (function () {
      var r = rng(77), i;
      for (i = 0; i < 9; i++) { var x = -0.95 + i * 0.22 + r() * 0.08; barUp(oX + x, topY(fT, x) + 0.04, fZ, 0.25 + r() * 0.35, (r() - 0.5) * 0.6, (r() - 0.5) * 0.5); }
      for (i = 0; i < 6; i++) { var x2 = -1.0 + i * 0.4; barUp(oX + x2, topY(bT, x2) + 0.04, oZ - oD / 2 + wallT / 2, 0.2 + r() * 0.3, (r() - 0.5) * 0.4, (r() - 0.5) * 0.4); }
      for (i = 0; i < 9; i++) { var x3 = -1.3 + i * 0.3; barUp(oX + oW / 2 - wallT / 2, topY(rT, x3) + 0.06, oZ - x3, 0.2 + r() * 0.35, (r() - 0.5) * 0.4, (r() - 0.5) * 0.5); }
      for (i = 0; i < 6; i++) { var x4 = -1.3 + i * 0.5; barUp(oX - oW / 2 + wallT / 2, topY(lT, x4) + 0.06, oZ + x4, 0.2 + r() * 0.3, (r() - 0.5) * 0.4, (r() - 0.5) * 0.4); }
      // bars poking out of the broken floor edge and roof edge
      floorPts.slice(1, 8).forEach(function (p) { barDir(oX + p[0] + 0.12, 1.19 - 0.05, oZ + p[1], 1, -0.35, (r() - 0.5) * 0.5, 0.3 + r() * 0.15); });
      roofPts.slice(1, 7).forEach(function (p) { barDir(oX + p[0] + 0.12, 2.42 + 0.06, oZ + p[1], 1, -0.5, (r() - 0.5) * 0.5, 0.3 + r() * 0.15); });
    })();

    /* ---------- rubble pile (instanced chunks) ---------- */
    (function rubble() {
      var r = rng(91), g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position;
      var seen = {};
      for (var i = 0; i < p.count; i++) {
        var key = p.getX(i).toFixed(2) + p.getY(i).toFixed(2) + p.getZ(i).toFixed(2);
        if (!seen[key]) seen[key] = 0.72 + r() * 0.5;
        p.setXYZ(i, p.getX(i) * seen[key], p.getY(i) * seen[key], p.getZ(i) * seen[key]);
      }
      g.computeVertexNormals();
      var N = 230, im = new THREE.InstancedMesh(g, MT.rubble, N), dm = new THREE.Object3D(), c = new THREE.Color();
      var pal = [0xb8654a, 0xa9573f, 0xd8d0bd, 0xc9c1ae, 0x9a9a96, 0x77746e, 0xcdbfa0, 0x8a4a38];
      for (var n = 0; n < N; n++) {
        var x, z, y, s;
        if (n < 175) {
          var ang = r() * TAU, rr = Math.pow(r(), 0.7);
          x = -2.95 + Math.cos(ang) * rr * 1.45; z = 1.62 + Math.sin(ang) * rr * 0.72;
          y = 0.02 + (1 - rr) * 0.3 * (0.6 + r() * 0.6);
          s = 0.05 + Math.pow(r(), 2.2) * 0.17;
          if (x > pitX0 - 0.1) x = pitX0 - 0.1 - r() * 0.2;
        } else {
          x = oX - 0.95 + r() * 1.8; z = oZ - 1.2 + r() * 2.2; y = 0.07 + r() * 0.06; s = 0.05 + r() * 0.12;
        }
        dm.position.set(x, y + s * 0.4, z);
        dm.rotation.set(r() * 3, r() * 3, r() * 3);
        dm.scale.set(s * (0.8 + r() * 0.8), s * (0.5 + r() * 0.6), s * (0.8 + r() * 0.8));
        dm.updateMatrix();
        im.setMatrixAt(n, dm.matrix);
        im.setColorAt(n, c.set(pal[(r() * pal.length) | 0]).convertSRGBToLinear());
      }
      im.instanceColor.needsUpdate = true;
      model.add(im);
    })();

    /* ---------- rebar instanced mesh (all bars in one draw call) ---------- */
    (function () {
      var im = new THREE.InstancedMesh(barGeo, MT.rebar, bars.length), dm = new THREE.Object3D();
      bars.forEach(function (b, i) {
        dm.position.copy(b.p); dm.quaternion.copy(b.q); dm.scale.set(1, b.l, 1); dm.updateMatrix(); im.setMatrixAt(i, dm.matrix);
      });
      model.add(im);
    })();

    /* ---------- props: traffic cones ---------- */
    (function props() {
      var cg = [], wg = [];
      [[-1.3, -0.95], [-0.2, -1.0], [0.9, -0.98]].forEach(function (p) {
        var a = new THREE.CylinderGeometry(0.035, 0.1, 0.5, 14 * SG); a.translate(p[0], 0.28, p[1]); cg.push(a);
        var b = new THREE.CylinderGeometry(0.058, 0.07, 0.07, 14 * SG); b.translate(p[0], 0.36, p[1]); wg.push(b);
        var c = new THREE.CylinderGeometry(0.044, 0.052, 0.07, 14 * SG); c.translate(p[0], 0.48, p[1]); wg.push(c);
      });
      put(mergeGeoms(cg), MT.cone, 0, 0, 0, model);
      put(mergeGeoms(wg), MT.coneW, 0, 0, 0, model);
      var bg = [];
      [[-1.3, -0.95], [-0.2, -1.0], [0.9, -0.98]].forEach(function (p) { var b = new THREE.BoxGeometry(0.28, 0.035, 0.28); b.translate(p[0], 0.02, p[1]); bg.push(b); });
      put(mergeGeoms(bg), MT.rubber, 0, 0, 0, model);
    })();

    /* ---------- excavator ---------- */
    var exc = new THREE.Group();
    exc.position.set(3.35, 0.01, 1.15);
    model.add(exc);

    function yel(geo, x, y, z, parent, worn, offY) {
      tintDirt(geo, (offY || 0) + y, 1.3, worn ? 0.55 : 0.4);
      return put(geo, worn ? MT.yelWorn : MT.yel, x, y, z, parent);
    }
    // tracks
    var shoeG = mergeGeoms([new THREE.BoxGeometry(0.12, 0.035, 0.4), Tr(new THREE.BoxGeometry(0.035, 0.03, 0.4), 0.0, 0.03, 0)]);
    var trackLoop = (function () {
      var c = 0.95, r = 0.235, straight = 2 * c, arc = Math.PI * r, P = 2 * straight + 2 * arc, n = 38, pts = [];
      for (var i = 0; i < n; i++) {
        var s = i / n * P, x, y, a;
        if (s < straight) { x = -c + s; y = 0.235 + r; a = 0; }
        else if (s < straight + arc) { var t = (s - straight) / r; x = c + Math.sin(t) * r; y = 0.235 + Math.cos(t) * r; a = -t; }
        else if (s < 2 * straight + arc) { x = c - (s - straight - arc); y = 0.235 - r; a = Math.PI; }
        else { var t2 = (s - 2 * straight - arc) / r; x = -c - Math.sin(t2) * r; y = 0.235 - Math.cos(t2) * r; a = -Math.PI - t2; }
        pts.push([x, y, a]);
      }
      return pts;
    })();
    [-0.62, 0.62].forEach(function (z) {
      var sm = new THREE.InstancedMesh(shoeG, MT.shoe, trackLoop.length), dm = new THREE.Object3D();
      trackLoop.forEach(function (p, i) { dm.position.set(p[0], p[1], 0); dm.rotation.set(0, 0, p[2]); dm.updateMatrix(); sm.setMatrixAt(i, dm.matrix); });
      sm.position.z = z; exc.add(sm);
      put(rbox(2.0, 0.26, 0.3, 0.06), MT.graphite, 0, 0.25, z, exc);
      [-0.95, 0.95].forEach(function (x) {
        var wg = new THREE.CylinderGeometry(0.2, 0.2, 0.32, 20 * SG); wg.rotateX(Math.PI / 2);
        put(wg, MT.rubber, x, 0.235, z, exc);
        var hg = new THREE.CylinderGeometry(0.1, 0.1, 0.4, 14 * SG); hg.rotateX(Math.PI / 2);
        put(hg, MT.steel, x, 0.235, z, exc);
      });
      [-0.5, 0, 0.5].forEach(function (x) {
        var rg = new THREE.CylinderGeometry(0.075, 0.075, 0.34, 12 * SG); rg.rotateX(Math.PI / 2);
        put(rg, MT.steel, x, 0.1, z, exc);
      });
      var cg = new THREE.CylinderGeometry(0.05, 0.05, 0.3, 10 * SG); cg.rotateX(Math.PI / 2); put(cg, MT.steel, 0, 0.47, z, exc);
    });
    put(rbox(1.5, 0.18, 1.0, 0.05), MT.graphite, 0, 0.42, 0, exc);
    put(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 28 * SG), MT.steel, 0, 0.55, 0, exc);

    // upper structure
    var turret = new THREE.Group(); turret.position.y = 0.6; exc.add(turret);
    put(rbox(1.85, 0.12, 1.34, 0.05), MT.graphite, 0.05, 0.06, 0, turret);
    var hY = 0.12;
    yel(rbox(0.95, 0.5, 1.22, 0.09), 0.38, hY + 0.25, 0, turret, false, 0.6);           // engine hood
    yel(rbox(0.4, 0.62, 1.34, 0.17), 0.93, hY + 0.31, 0, turret, true, 0.6);            // counterweight
    put(rbox(0.38, 0.1, 1.34, 0.03), MT.graphite, 0.93, hY + 0.04, 0, turret);
    yel(rbox(0.72, 0.4, 0.44, 0.07), -0.4, hY + 0.2, -0.5, turret, false, 0.6);        // tool / tank box
    // vents + grille on hood
    var vg = [];
    for (var vi = 0; vi < 6; vi++) { var v1 = new THREE.BoxGeometry(0.05, 0.012, 0.5); v1.translate(0.12 + vi * 0.1, hY + 0.5 + 0.004, 0); vg.push(v1); }
    for (var vj = 0; vj < 5; vj++) { var v2 = new THREE.BoxGeometry(0.46, 0.016, 0.012); v2.translate(0.38, hY + 0.1 + vj * 0.07, 0.615); vg.push(v2); }
    put(mergeGeoms(vg), MT.graphite, 0, 0, 0, turret);
    put(new THREE.BoxGeometry(0.5, 0.36, 0.01), MT.rubber, 0.38, hY + 0.26, 0.612, turret);
    tube([0.72, hY + 0.5, -0.4], [0.72, hY + 0.92, -0.4], 0.035, MT.graphite, turret, 10);       // exhaust
    var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.035, 0.04, 10 * SG), MT.graphite); cap.position.set(0.72, hY + 0.93, -0.4); turret.add(cap);
    // handrails
    [0.56, -0.56].forEach(function (z) {
      tube([0.1, hY + 0.5, z], [0.1, hY + 0.78, z], 0.016, MT.graphite, turret, 6);
      tube([0.7, hY + 0.5, z], [0.7, hY + 0.78, z], 0.016, MT.graphite, turret, 6);
      tube([0.1, hY + 0.78, z], [0.7, hY + 0.78, z], 0.016, MT.graphite, turret, 6);
    });
    // cab
    var cabX = -0.22, cabZ = 0.4, cabW = 0.74, cabD = 0.6, cabH = 0.86, cy0 = hY;
    put(rbox(cabW + 0.04, 0.06, cabD + 0.04, 0.02), MT.graphite, cabX, cy0 + 0.03, cabZ, turret);
    yel(rbox(cabW + 0.1, 0.06, cabD + 0.1, 0.03), cabX, cy0 + cabH, cabZ, turret, false, 0.6);   // roof
    var px = [cabX - cabW / 2 + 0.02, cabX + cabW / 2 - 0.02], pz = [cabZ - cabD / 2 + 0.02, cabZ + cabD / 2 - 0.02];
    px.forEach(function (x) { pz.forEach(function (z) { yel(new THREE.BoxGeometry(0.05, cabH - 0.04, 0.05), x, cy0 + cabH / 2, z, turret, false, 0.6); }); });
    var gm = MT.glass, gz = cabZ + cabD / 2 - 0.02, gf = cabX - cabW / 2 + 0.02;
    put(new THREE.PlaneGeometry(cabW - 0.07, cabH - 0.12), gm, cabX, cy0 + cabH / 2 + 0.02, gz, turret);            // +z side
    var fgl = put(new THREE.PlaneGeometry(cabD - 0.07, cabH - 0.12), gm, gf, cy0 + cabH / 2 + 0.02, cabZ, turret); fgl.rotation.y = -Math.PI / 2; // front
    var rgl = put(new THREE.PlaneGeometry(cabD - 0.07, cabH - 0.12), gm, cabX + cabW / 2 - 0.02, cy0 + cabH / 2 + 0.02, cabZ, turret); rgl.rotation.y = Math.PI / 2;
    var ogl = put(new THREE.PlaneGeometry(cabW - 0.07, cabH - 0.12), gm, cabX, cy0 + cabH / 2 + 0.02, cabZ - cabD / 2 + 0.02, turret);
    put(rbox(0.26, 0.3, 0.3, 0.04), MT.rubber, cabX + 0.16, cy0 + 0.22, cabZ, turret);      // seat
    put(rbox(0.06, 0.4, 0.26, 0.02), MT.rubber, cabX + 0.3, cy0 + 0.4, cabZ, turret);
    put(new THREE.CylinderGeometry(0.045, 0.06, 0.07, 12 * SG), MT.amber, cabX + 0.1, cy0 + cabH + 0.065, cabZ - 0.15, turret); // beacon
    tube([cabX - cabW / 2 - 0.04, cy0 + 0.1, cabZ + cabD / 2 + 0.06], [cabX - cabW / 2 - 0.04, cy0 + 0.6, cabZ + cabD / 2 + 0.06], 0.014, MT.graphite, turret, 6); // grab handle

    // boom / stick / bucket
    var boomP = new THREE.Group(); boomP.position.set(-0.72, 0.4, -0.1); turret.add(boomP);
    var BL = 2.35, AL = 2.15;
    yel(rbox(0.34, 0.5, 0.42, 0.06), -0.62, 0.0, -0.1, turret, true, 0.6).position.set(-0.62, 0.3, -0.1); // boom foot
    (function boomShape() {
      var s = new THREE.Shape();
      s.moveTo(0.16, -0.14); s.lineTo(0.16, 0.12); s.bezierCurveTo(-0.2, 0.34, -0.6, 0.46, -1.15, 0.42);
      s.bezierCurveTo(-1.7, 0.38, -2.1, 0.22, -BL, 0.14); s.lineTo(-BL, -0.13);
      s.bezierCurveTo(-1.8, -0.12, -1.3, -0.06, -0.9, -0.12); s.bezierCurveTo(-0.5, -0.2, -0.1, -0.2, 0.16, -0.14);
      var g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelSegments: 2 * SG, curveSegments: 10 * SG });
      g.translate(0, 0, -0.1);
      yel(g, 0, 0, 0, boomP, false, 0.6);
    })();
    var armP = new THREE.Group(); armP.position.x = -BL; boomP.add(armP);
    (function armShape() {
      var s = new THREE.Shape();
      s.moveTo(0.14, -0.1); s.lineTo(0.14, 0.12); s.bezierCurveTo(-0.1, 0.27, -0.5, 0.24, -0.9, 0.17);
      s.lineTo(-AL, 0.1); s.lineTo(-AL, -0.09); s.bezierCurveTo(-1.4, -0.12, -0.6, -0.14, 0.14, -0.1);
      var g = new THREE.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 2 * SG, curveSegments: 10 * SG });
      g.translate(0, 0, -0.09);
      yel(g, 0, 0, 0, armP, false, 0.6);
    })();
    var bucketP = new THREE.Group(); bucketP.position.x = -AL; armP.add(bucketP);
    (function bucketShape() {
      var s = new THREE.Shape();
      s.moveTo(0.14, 0.2); s.lineTo(-0.1, 0.34); s.bezierCurveTo(-0.5, 0.4, -0.66, 0.1, -0.64, -0.12);
      s.lineTo(-0.52, -0.3); s.quadraticCurveTo(-0.26, -0.3, -0.02, -0.18); s.lineTo(0.14, 0.2);
      var g = new THREE.ExtrudeGeometry(s, { depth: 0.52, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02, bevelSegments: 2 * SG, curveSegments: 10 * SG });
      g.translate(0, 0, -0.26);
      put(g, MT.steel, 0, 0, 0, bucketP).material = std({ color: 0x6d737c, roughness: 0.55, metalness: 0.75 });
      // lip + teeth
      var tg = [], dir = new THREE.Vector3(-0.73, -0.68, 0).normalize(), q = new THREE.Quaternion().setFromUnitVectors(Y, dir);
      for (var i = -2; i <= 2; i++) {
        var t = new THREE.ConeGeometry(0.04, 0.14, 5);
        t.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(-0.58 + dir.x * 0.07, -0.21 + dir.y * 0.07, i * 0.1), q, new THREE.Vector3(1, 1, 1)));
        tg.push(t);
      }
      put(mergeGeoms(tg), MT.graphite, 0, 0, 0, bucketP);
      var lip = new THREE.BoxGeometry(0.04, 0.24, 0.52); lip.rotateZ(0.55); lip.translate(-0.585, -0.2, 0);
      put(lip, MT.graphite, 0, 0, 0, bucketP);
    })();
    [boomP.position, armP.position, bucketP.position].forEach(function (p) {
      var cg = new THREE.CylinderGeometry(0.09, 0.09, 0.36, 14 * SG); cg.rotateX(Math.PI / 2);
      var pin = new THREE.Mesh(cg, MT.steel); pin.position.copy(p);
      (p === boomP.position ? turret : p === armP.position ? boomP : armP).add(pin);
    });

    // hydraulic cylinders (follow the pose)
    var zAxis = new THREE.Vector3(0, 0, 1);
    function makeHyd(R, rr, a, b) {
      var g = new THREE.Group();
      var bg = new THREE.CylinderGeometry(R, R, 1, 12 * SG); bg.rotateX(Math.PI / 2); bg.translate(0, 0, 0.5);
      var barrel = new THREE.Mesh(bg, MT.graphite); g.add(barrel);
      var rg = new THREE.CylinderGeometry(rr, rr, 1, 10 * SG); rg.rotateX(Math.PI / 2); rg.translate(0, 0, 0.5);
      var rod = new THREE.Mesh(rg, MT.chrome); g.add(rod);
      var cap = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.25, R * 1.25, 0.05, 12 * SG), MT.steel); cap.rotation.x = Math.PI / 2; g.add(cap);
      turret.add(g);
      var A = new THREE.Vector3(), B = new THREE.Vector3(), dv = new THREE.Vector3(), bl = 0;
      return {
        update: function () {
          a(A); b(B);
          dv.copy(B).sub(A); var d = dv.length();
          if (!bl) bl = d * 0.52;
          g.position.copy(A); g.quaternion.setFromUnitVectors(zAxis, dv.multiplyScalar(1 / d));
          barrel.scale.z = bl; cap.position.z = bl;
          var rl = Math.max(0.05, d - bl * 0.5); rod.position.z = bl * 0.5; rod.scale.z = rl;
        }
      };
    }
    var hyds = [];
    [-0.16, 0.16].forEach(function (s) {
      hyds.push(makeHyd(0.055, 0.03,
        function (o) { o.set(-0.5, 0.2, -0.1 + s); },
        function (o) { o.set(-0.88, -0.14, s).applyMatrix4(boomP.matrix); }));
    });
    hyds.push(makeHyd(0.06, 0.032,
      function (o) { o.set(-1.1, 0.5, 0).applyMatrix4(boomP.matrix); },
      function (o) { o.set(-0.25, 0.22, 0).applyMatrix4(armP.matrix).applyMatrix4(boomP.matrix); }));
    hyds.push(makeHyd(0.05, 0.028,
      function (o) { o.set(-0.62, 0.24, 0).applyMatrix4(armP.matrix).applyMatrix4(boomP.matrix); },
      function (o) { o.set(0.1, 0.18, 0).applyMatrix4(bucketP.matrix).applyMatrix4(armP.matrix).applyMatrix4(boomP.matrix); }));

    var boomBase = -0.62, armBase = 2.05, bucketBase = 0.95;
    function pose(time) {
      var a = Math.sin(time * 0.9), b = Math.sin(time * 0.9 + 1.3);
      boomP.rotation.z = boomBase + 0.05 * a;
      armP.rotation.z = armBase + 0.22 * a;
      bucketP.rotation.z = bucketBase + 0.38 * b;
      boomP.updateMatrix(); armP.updateMatrix(); bucketP.updateMatrix();
      for (var i = 0; i < hyds.length; i++) hyds[i].update();
    }
    pose(0);

    /* ---------- shadows / env tuning ---------- */
    Object.keys(MT).forEach(function (k) { if (k !== "glass" && k !== "chrome" && k !== "steel" && k !== "plinth") MT[k].envMapIntensity = 0.5; });
    model.traverse(function (o) {
      if (o.isMesh && !o.userData.noCast) { o.castShadow = true; o.receiveShadow = true; }
    });
    plinth.castShadow = true;
    glass_noShadow();
    function glass_noShadow() { [MT.glass].forEach(function () {}); turret.traverse(function (o) { if (o.isMesh && o.material === MT.glass) o.castShadow = false; }); }

    /* ---------- labels ---------- */
    var labelEls = {};
    [].forEach.call(sheet.querySelectorAll(".hero3d-labels .h3l"), function (el) { labelEls[el.getAttribute("data-k")] = el; });
    var zN = new THREE.Vector3(0, 0, 1);
    var pitMid = (pitX0 + pitX1) / 2;
    var labelDefs = [
      { k: "top", p: [HX - 0.3, yTop / 2, HZ], n: zN, align: "r" },
      { k: "clay", p: [HX - 0.3, (yTop + yClay) / 2, HZ], n: zN, align: "r" },
      { k: "gravel", p: [HX - 0.3, (yClay + yGravel) / 2, HZ], n: zN, align: "r" },
      { k: "rock", p: [HX - 0.3, (yGravel + yBot) / 2, HZ], n: zN, align: "r" },
      { k: "pit", p: [pitMid + 0.45, yTop - 0.75, pitZ0 + 0.2], n: zN, align: "c" },
      { k: "slab", p: [pitMid, slabTop + 0.05, sz1 - 0.55], n: zN, align: "c" },
      { k: "old", p: [oX, oH + 0.42, oZ], n: null, align: "c" }
    ];
    labelDefs.forEach(function (d) { d.el = labelEls[d.k]; d.v = new THREE.Vector3(d.p[0], d.p[1], d.p[2]); d.w = new THREE.Vector3(); });
    var wn = new THREE.Vector3(), toCam = new THREE.Vector3(), nm = new THREE.Matrix3();

    function updateLabels() {
      var w = cw, h = ch;
      model.updateMatrixWorld(true);
      nm.getNormalMatrix(model.matrixWorld);
      for (var i = 0; i < labelDefs.length; i++) {
        var d = labelDefs[i];
        if (!d.el) continue;
        d.w.copy(d.v).applyMatrix4(model.matrixWorld);
        var show = true;
        if (d.n) {
          wn.copy(d.n).applyMatrix3(nm).normalize();
          toCam.copy(camera.position).sub(d.w).normalize();
          show = wn.dot(toCam) > 0.28;
        }
        d.w.project(camera);
        var x = (d.w.x * 0.5 + 0.5) * w, y = (-d.w.y * 0.5 + 0.5) * h;
        if (x < 4 || x > w - 4 || y < 4 || y > h - 4 || d.w.z > 1) show = false;
        d.el.style.opacity = show ? "1" : "0";
        if (show) {
          d.el.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px) translate(" + (d.align === "r" ? "-100%" : "-50%") + ",-50%)";
        }
      }
    }

    /* ---------- sizing ---------- */
    var cw = 480, ch = 470;
    function resize() {
      var r = stage.getBoundingClientRect();
      if (r.width < 2) return;
      cw = Math.round(r.width); ch = Math.round(r.height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, (window.innerWidth || 1200) < 700 ? 1.5 : 2));
      renderer.setSize(cw, ch, false);
      camera.aspect = cw / ch;
      var dist = 23.5 * Math.max(1, (480 / 470) / camera.aspect);
      camera.position.set(0, dist * 0.29, dist * 0.957);
      camera.lookAt(camTarget);
      camera.updateProjectionMatrix();
      dirty = true; wake();
    }

    /* ---------- interaction state ---------- */
    var userYaw = 0, userPitch = 0, velYaw = 0, swayW = 1, lastInteract = -1e9;
    var hoverYaw = 0, hoverPitch = 0, hoverTX = 0, hoverTY = 0;
    var dragging = false, lastX = 0, lastY = 0, lastT = 0, pid = null;
    var YAW_MAX = 70 * rad, PITCH_MAX = 7 * rad, SWAY = 18 * rad;
    var dirty = true, visible = true, tabVisible = !document.hidden, running = false, last = 0, clock = 0;

    canvas.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      dragging = true; pid = e.pointerId; lastX = e.clientX; lastY = e.clientY; lastT = performance.now(); velYaw = 0;
      try { canvas.setPointerCapture(pid); } catch (x) {}
      canvas.classList.add("drag");
      wake();
    });
    canvas.addEventListener("pointermove", function (e) {
      if (dragging && e.pointerId === pid) {
        var dx = e.clientX - lastX, dy = e.clientY - lastY, now = performance.now(), dt = Math.max(1, now - lastT);
        var k = 0.0085;
        userYaw = Math.max(-YAW_MAX, Math.min(YAW_MAX, userYaw + dx * k));
        if (e.pointerType !== "touch") userPitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, userPitch + dy * k * 0.35));
        velYaw = (dx * k) / dt * 16;
        lastX = e.clientX; lastY = e.clientY; lastT = now; lastInteract = clock;
        dirty = true;
      } else if (e.pointerType === "mouse") {
        var r = stage.getBoundingClientRect();
        hoverTX = ((e.clientX - r.left) / r.width - 0.5) * 2;
        hoverTY = ((e.clientY - r.top) / r.height - 0.5) * 2;
        wake();
      }
    });
    function endDrag(e) {
      if (!dragging || (e && e.pointerId !== pid)) return;
      dragging = false; canvas.classList.remove("drag");
      try { canvas.releasePointerCapture(pid); } catch (x) {}
      if (performance.now() - lastT > 90) velYaw = 0;
      lastInteract = clock; wake();
    }
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    sheet.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") { hoverTX = hoverTY = 0; wake(); } });

    /* ---------- loop ---------- */
    function frame(now) {
      running = false;
      if (!visible || !tabVisible) { last = 0; return; }
      var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      if (!reduced) clock += dt;
      var moving = false;

      if (!dragging && Math.abs(velYaw) > 0.00004) {
        userYaw = Math.max(-YAW_MAX, Math.min(YAW_MAX, userYaw + velYaw));
        velYaw *= Math.pow(0.92, dt * 60);
        moving = true;
      }
      if (dragging) moving = true;

      // idle sway fades out while the user interacts, then eases back in
      var target = (dragging || clock - lastInteract < 2.5) ? 0 : 1;
      var sw0 = swayW;
      swayW += (target - swayW) * Math.min(1, dt * 1.6);
      if (Math.abs(swayW - sw0) > 1e-5) moving = true;

      var sway = reduced ? 0 : Math.sin(clock * 0.32) * SWAY * swayW;
      var hy0 = hoverYaw, hp0 = hoverPitch;
      hoverYaw += (hoverTX * 3.5 * rad - hoverYaw) * Math.min(1, dt * 4);
      hoverPitch += (hoverTY * 1.8 * rad - hoverPitch) * Math.min(1, dt * 4);
      if (Math.abs(hoverYaw - hy0) + Math.abs(hoverPitch - hp0) > 1e-6) moving = true;

      model.parent.rotation.y = Math.max(-YAW_MAX, Math.min(YAW_MAX, userYaw + sway + hoverYaw));
      model.parent.rotation.x = userPitch + hoverPitch;
      if (!reduced) { pose(clock); }

      renderer.render(scene, camera);
      updateLabels();
      dirty = false;
      if (!reduced || moving || dragging || dirty) wake();
    }
    function wake() {
      if (running || !visible || !tabVisible) return;
      running = true;
      requestAnimationFrame(frame);
    }

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) { dirty = true; wake(); } }, { threshold: 0 }).observe(sheet);
    }
    document.addEventListener("visibilitychange", function () { tabVisible = !document.hidden; if (tabVisible) { last = 0; dirty = true; wake(); } });
    if ("ResizeObserver" in window) new ResizeObserver(resize).observe(stage); else window.addEventListener("resize", resize);
    canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); sheet.classList.remove("is-3d"); visible = false; });

    resize();
    wake();
    if (hq) setTimeout(function () { upgradeTextures(function () { dirty = true; wake(); }); }, 700);
  }
})();
