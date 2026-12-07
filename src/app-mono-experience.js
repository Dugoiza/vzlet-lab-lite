/* ============================================================
   ВЗЛЁТ LAB · MONO 1-BIT & CODROPS 3D PARTICLE EXPERIENCE
   Объединяет эстетику чёрно-белого раннего веба (1-битный дизеринг
   Байера 4×4, системные 1px-рамки, моноширинные координаты) с живой
   3D-поверхностью частиц в духе Codrops / Modular® / MONOLOG.
   ============================================================ */
(function (root) {
  "use strict";
  const VZ = (root.VZ = root.VZ || {});

  // Классическая матрица упорядоченного 1-битного дизеринга Байера 4×4 (ранний Mac / 1-bit Web)
  const BAYER4 = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5]
  ];

  let heroCanvas = null;
  let heroCtx = null;
  let rafId = 0;
  let mounted = false;
  let activeMorph = "plane";
  let pointer = { nx: 0, ny: 0, sx: -999, sy: -999, inside: false };
  let smoothPtr = { nx: 0, ny: 0 };
  let clickWave = { x: 0, y: 0, t0: -9999 };
  let morphParticles = [];
  let morphTargets = {};

  function isHalftone() {
    return (root.document?.documentElement?.dataset?.theme || "") === "halftone";
  }

  function reducedMotion() {
    return !!root.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  /* ---------------- 1-БИТНЫЙ БАЙЕР-ДИЗЕРИНГ ДЛЯ КАРТОЧЕК ---------------- */
  function ditherImageToCanvas(img, canvas, opts = {}) {
    if (!img || !canvas || !img.naturalWidth || !img.naturalHeight) return false;
    const scale = opts.pixelScale || 2;
    const tw = Math.max(64, Math.min(260, Math.round((canvas.clientWidth || 280) / scale)));
    const th = Math.max(40, Math.min(180, Math.round((canvas.clientHeight || 160) / scale)));
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return false;
    ctx.imageSmoothingEnabled = true;

    const ir = img.naturalWidth / img.naturalHeight;
    const cr = tw / th;
    let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
    if (ir > cr) {
      sw = img.naturalHeight * cr;
      sx = (img.naturalWidth - sw) * 0.5;
    } else {
      sh = img.naturalWidth / cr;
      sy = (img.naturalHeight - sh) * 0.5;
    }
    try {
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, tw, th);
      const imgData = ctx.getImageData(0, 0, tw, th);
      const d = imgData.data;
      const contrast = opts.contrast ?? 1.24;
      const bias = opts.bias ?? -12;
      const invert = !!opts.invert;
      const hi = opts.hi || [238, 242, 248];
      const lo = opts.lo || [7, 9, 12];

      for (let y = 0; y < th; y++) {
        const row = BAYER4[y & 3];
        for (let x = 0; x < tw; x++) {
          const idx = (y * tw + x) * 4;
          const rawLum = 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];
          let lum = (rawLum - 128) * contrast + 128 + bias;
          if (invert) lum = 255 - lum;
          const threshold = ((row[x & 3] + 0.5) / 16) * 255;
          const on = lum > threshold;
          const c = on ? hi : lo;
          const mix = opts.toneMix || 0;
          const tone = clamp(rawLum, 0, 255);
          d[idx] = Math.round(c[0] * (1 - mix) + tone * mix);
          d[idx + 1] = Math.round(c[1] * (1 - mix) + tone * mix);
          d[idx + 2] = Math.round(c[2] * (1 - mix) + tone * mix);
          d[idx + 3] = 255;
        }
      }
      ctx.putImageData(imgData, 0, 0);
      return true;
    } catch {
      return false;
    }
  }

  /* Идеально чистая 1-битная инженерная графика для карточек без шумных фото (EDU / LAB) */
  function drawProcedural1BitThumb(canvas, kind) {
    if (!canvas) return;
    const W = 280;
    const H = 152;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#07090d";
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "rgba(235, 240, 248, 0.22)";
    for (let y = 10; y < H; y += 12) {
      for (let x = 10; x < W; x += 12) {
        ctx.fillRect(x, y, 1.2, 1.2);
      }
    }

    ctx.strokeStyle = "#e6ebf4";
    ctx.fillStyle = "#e6ebf4";
    if (kind === "teacher") {
      // Изометрический профиль + угловая калибровка + иконка воспроизведения урока
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i <= 48; i++) {
        const u = i / 48;
        const x = 44 + u * 184;
        const t = 0.24 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1015 * u * u * u * u);
        const y = 78 - t * 145 - Math.sin(u * Math.PI) * 9;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (let i = 48; i >= 0; i--) {
        const u = i / 48;
        const x = 44 + u * 184;
        const t = 0.24 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1015 * u * u * u * u);
        const y = 78 + t * 95 - Math.sin(u * Math.PI) * 3;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();

      // Штриховая хорда и векторные линии урока
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = "rgba(230, 235, 244, 0.45)";
      ctx.beginPath();
      ctx.moveTo(28, 78);
      ctx.lineTo(252, 78);
      ctx.moveTo(92, 26);
      ctx.lineTo(92, 128);
      ctx.stroke();
      ctx.setLineDash([]);

      // Точки Байера по верхнему контуру
      for (let i = 2; i < 46; i += 4) {
        const u = i / 48;
        const x = 44 + u * 184;
        const t = 0.24 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1015 * u * u * u * u);
        const y = 78 - t * 145 - Math.sin(u * Math.PI) * 9;
        ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
      }

      // Мини-значок Play в стиле системного окна
      ctx.strokeStyle = "#f2f5fa";
      ctx.strokeRect(222, 18, 40, 26);
      ctx.beginPath();
      ctx.moveTo(238, 25);
      ctx.lineTo(238, 37);
      ctx.lineTo(249, 31);
      ctx.closePath();
      ctx.fill();
    } else {
      // Мастерская: чертежная схема крыла со шпангоутами/нервюрами и калибровочной линейкой
      ctx.lineWidth = 1.3;
      ctx.strokeRect(36, 40, 208, 52);
      for (let rx = 56; rx <= 224; rx += 24) {
        ctx.beginPath();
        ctx.moveTo(rx, 40);
        ctx.lineTo(rx, 92);
        ctx.stroke();
        ctx.fillRect(rx - 2, 54, 4, 4);
      }
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(36, 56);
      ctx.lineTo(244, 56);
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(230, 235, 244, 0.55)";
      ctx.beginPath();
      ctx.moveTo(36, 114);
      ctx.lineTo(244, 114);
      for (let tx = 36; tx <= 244; tx += 13) {
        ctx.moveTo(tx, 110);
        ctx.lineTo(tx, tx % 26 === 10 ? 121 : 117);
      }
      ctx.stroke();
    }
  }

  /* ---------------- ГЕНЕРАЦИЯ 3D-ФОРМ ДЛЯ МОРФИНГА ЧАСТИЦ ---------------- */
  function buildMorphTargets(count) {
    const plane = [];
    const builder = [];
    const lab = [];
    const workshop = [];
    const teacher = [];

    for (let i = 0; i < count; i++) {
      const u = i / count;
      if (u < 0.24) {
        const t = u / 0.24;
        const a = (i * 2.39996) % (Math.PI * 2);
        const rad = Math.sin(t * Math.PI) * 0.11;
        plane.push({ x: (t - 0.5) * 1.95, y: Math.cos(a) * rad, z: 0.42 + Math.sin(a) * rad * 0.72 });
      } else if (u < 0.76) {
        const t = (u - 0.24) / 0.52;
        const side = i % 2 === 0 ? 1 : -1;
        const span = Math.pow((t * 1.93) % 1, 0.85);
        const chordFrac = (i * 0.6180339) % 1;
        const sweep = span * 0.46;
        const chord = 0.40 * (1 - 0.58 * span);
        const x = -0.18 + sweep + (chordFrac - 0.25) * chord;
        const y = side * (0.08 + span * 1.18);
        const camber = Math.sin(chordFrac * Math.PI) * 0.065 * (1 - span * 0.4);
        plane.push({ x, y, z: 0.42 + span * 0.09 + camber });
      } else if (u < 0.88) {
        const t = (u - 0.76) / 0.12;
        const side = i % 2 === 0 ? 1 : -1;
        const span = (t * 2.7) % 1;
        plane.push({ x: 0.66 + span * 0.20, y: side * span * 0.44, z: 0.45 + (i % 5 === 0 ? span * 0.26 : 0) });
      } else {
        const t = (u - 0.88) / 0.12;
        const side = i % 2 === 0 ? 1 : -1;
        const ang = t * Math.PI * 6;
        plane.push({
          x: 0.38 + t * 1.25,
          y: side * (1.24 + Math.cos(ang) * 0.07 * t),
          z: 0.50 + Math.sin(ang) * 0.07 * t
        });
      }

      {
        const ribIdx = i % 9;
        const t = ((i / 9) / (count / 9)) % 1;
        const y = ((ribIdx - 4) / 4) * 1.05;
        const ang = t * Math.PI * 2;
        const x = Math.cos(ang) * 0.48;
        const z = 0.44 + Math.sin(ang) * 0.14 * (1 - Math.abs(y) * 0.25) + (ribIdx % 2 === 0 ? 0.05 : -0.05);
        builder.push({ x, y, z });
      }

      {
        if (u < 0.34) {
          const t = u / 0.34;
          const x = (t - 0.5) * 0.95;
          const c = Math.max(0, 1 - Math.abs(t - 0.3) * 1.4);
          const side = i % 2 === 0 ? 1 : -1;
          lab.push({ x, y: Math.sin(i * 1.7) * 0.45, z: 0.44 + side * c * 0.16 });
        } else {
          const t = (u - 0.34) / 0.66;
          const lane = (i % 10) - 4.5;
          const x = (t - 0.5) * 2.2;
          const defl = Math.exp(-x * x * 3.5) * (lane >= 0 ? 0.22 : -0.10);
          const wake = x > 0.35 ? Math.sin(x * 7 + lane) * 0.07 * (x - 0.35) : 0;
          lab.push({ x, y: lane * 0.22, z: 0.44 + defl + wake });
        }
      }

      {
        const phi = u * Math.PI * 2 * 13;
        const r = Math.sqrt(u) * 0.85;
        const blade = Math.abs(Math.sin(phi * 1.5)) < 0.28 ? 0.26 : 0;
        workshop.push({
          x: Math.cos(phi) * r * (0.4 + blade * 2.2),
          y: Math.sin(phi) * r * 1.15,
          z: 0.44 + Math.cos(r * 4) * 0.14
        });
      }

      {
        const phi = Math.acos(1 - 2 * u);
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;
        const rad = 0.62;
        teacher.push({
          x: Math.sin(phi) * Math.cos(theta) * rad,
          y: Math.sin(phi) * Math.sin(theta) * rad * 1.15,
          z: 0.46 + Math.cos(phi) * rad * 0.65
        });
      }
    }

    return { plane, builder, lab, workshop, teacher };
  }

  function initMorphParticles() {
    if (morphParticles.length) return;
    const N = 460;
    morphTargets = buildMorphTargets(N);
    morphParticles = morphTargets.plane.map((pt, i) => ({
      x: pt.x,
      y: pt.y,
      z: pt.z,
      phase: (i * 0.37) % (Math.PI * 2)
    }));
  }

  /* ---------------- 3D-ХОЛСТ ЧАСТИЦ (MODULAR® × CODROPS) ---------------- */
  function renderHeroFrame(now) {
    if (!heroCanvas || !heroCtx) return false;
    const home = root.document?.getElementById("scr-home");
    if (!home || !home.classList.contains("on") || !isHalftone()) return false;

    const W = heroCanvas.clientWidth || 1280;
    const H = heroCanvas.clientHeight || 520;
    const dpr = Math.min(root.devicePixelRatio || 1, 1.5);
    const bw = Math.max(1, Math.round(W * dpr));
    const bh = Math.max(1, Math.round(H * dpr));
    if (heroCanvas.width !== bw || heroCanvas.height !== bh) {
      heroCanvas.width = bw;
      heroCanvas.height = bh;
    }

    const ctx = heroCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const bg = ctx.createRadialGradient(W * 0.62, H * 0.42, 16, W * 0.56, H * 0.52, Math.max(W, H) * 0.85);
    bg.addColorStop(0, "#151820");
    bg.addColorStop(0.45, "#090b0f");
    bg.addColorStop(1, "#040507");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const reduced = reducedMotion();
    const t = reduced ? 1.4 : now * 0.00065;
    smoothPtr.nx += (pointer.nx - smoothPtr.nx) * 0.08;
    smoothPtr.ny += (pointer.ny - smoothPtr.ny) * 0.08;

    const yaw = 0.56 + smoothPtr.nx * 0.28 + (reduced ? 0 : Math.sin(t * 0.55) * 0.10);
    const pitch = 0.48 + smoothPtr.ny * 0.16;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);

    const centerX = W > 820 ? W * 0.56 : W * 0.50;
    const centerY = W > 820 ? H * 0.52 : H * 0.55;
    const camDist = 3.55;
    const focal = Math.min(W, H) * (W > 820 ? 1.18 : 1.05);

    function proj(x, y, z) {
      const rx = x * cy - y * sy;
      const ry = x * sy + y * cy;
      const rz = z * cp - ry * sp;
      const depth = ry * cp + z * sp + camDist;
      if (depth < 0.6) return null;
      const s = focal / depth;
      return { sx: centerX + rx * s, sy: centerY - rz * s, s, depth };
    }

    // 1. Скульптурная 3D-поверхность металлических точек (Modular® Particle Terrain)
    const NX = W < 640 ? 32 : 54;
    const NY = W < 640 ? 22 : 32;
    const rippleAge = (now - clickWave.t0) * 0.001;
    const hasRipple = !reduced && rippleAge >= 0 && rippleAge < 2.2;

    const buckets = Array.from({ length: 8 }, () => []);
    for (let j = 0; j < NY; j++) {
      const v = (j / (NY - 1)) * 2 - 1;
      const wy = v * 1.56;
      for (let i = 0; i < NX; i++) {
        const u = (i / (NX - 1)) * 2 - 1;
        const wx = u * 2.25;
        const r2 = wx * wx * 0.55 + wy * wy * 0.85;
        const env = Math.exp(-r2 * 0.62);
        let wz =
          (Math.sin(wx * 2.7 - t * 1.4) * Math.cos(wy * 2.5 + t * 1.05) * 0.28 +
            Math.cos(Math.sqrt(r2) * 4.2 - t * 1.8) * 0.14) *
          env -
          0.26;
        if (hasRipple) {
          const distR = Math.hypot(wx - clickWave.x, wy - clickWave.y);
          wz += Math.sin((distR - rippleAge * 2.2) * 8) * Math.exp(-Math.abs(distR - rippleAge * 2.2) * 2.6) * (1 - rippleAge / 2.2) * 0.22;
        }
        const p = proj(wx, wy, wz);
        if (!p || p.sx < -8 || p.sx > W + 8 || p.sy < -8 || p.sy > H + 8) continue;

        const shade = clamp(0.14 + (wz + 0.42) * 1.15 + env * 0.28, 0.08, 1.0);
        const rad = clamp((0.68 + shade * 1.65) * (p.s / (focal / camDist)), 0.55, 2.9);
        const bIdx = Math.min(7, Math.floor(shade * 7.99));
        buckets[bIdx].push(p.sx, p.sy, rad);
      }
    }

    for (let b = 0; b < 8; b++) {
      const pts = buckets[b];
      if (!pts.length) continue;
      const lum = Math.round(58 + b * 27);
      ctx.fillStyle = `rgb(${lum},${lum + 2},${lum + 6})`;
      ctx.globalAlpha = 0.24 + (b / 7) * 0.70;
      ctx.beginPath();
      for (let k = 0; k < pts.length; k += 3) {
        const px = pts[k], py = pts[k + 1], pr = pts[k + 2];
        ctx.moveTo(px + pr, py);
        ctx.arc(px, py, pr, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    // 2. Морфирующее созвездие частиц самолёта / инструмента поверх волны
    initMorphParticles();
    const targetList = morphTargets[activeMorph] || morphTargets.plane;
    const lerpK = reduced ? 1 : 0.11;
    const brightPts = [];
    const trailLines = [];

    for (let i = 0; i < morphParticles.length; i++) {
      const mp = morphParticles[i];
      const tg = targetList[i];
      mp.x += (tg.x - mp.x) * lerpK;
      mp.y += (tg.y - mp.y) * lerpK;
      mp.z += (tg.z - mp.z) * lerpK;

      const hoverBob = reduced ? 0 : Math.sin(t * 1.9 + mp.phase) * 0.018;
      const p = proj(mp.x, mp.y, mp.z + hoverBob);
      if (!p) continue;
      const pr = clamp(1.15 + (p.s / (focal / camDist)) * 1.15, 1.0, 2.75);
      brightPts.push(p.sx, p.sy, pr);

      if (i > morphParticles.length * 0.88 && !reduced) {
        const pTail = proj(mp.x - 0.14, mp.y, mp.z + hoverBob);
        if (pTail) trailLines.push(pTail.sx, pTail.sy, p.sx, p.sy);
      }
    }

    if (trailLines.length) {
      ctx.strokeStyle = "#e2e8f0";
      ctx.globalAlpha = 0.34;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      for (let k = 0; k < trailLines.length; k += 4) {
        ctx.moveTo(trailLines[k], trailLines[k + 1]);
        ctx.lineTo(trailLines[k + 2], trailLines[k + 3]);
      }
      ctx.stroke();
    }

    ctx.fillStyle = "#f8fafc";
    ctx.globalAlpha = 0.94;
    ctx.beginPath();
    for (let k = 0; k < brightPts.length; k += 3) {
      const px = brightPts[k], py = brightPts[k + 1], pr = brightPts[k + 2];
      ctx.moveTo(px + pr, py);
      ctx.arc(px, py, pr, 0, Math.PI * 2);
    }
    ctx.fill();

    // Координатная микро-разметка раннего инженерного веба по краям холста
    ctx.globalAlpha = 0.26;
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1;
    const cross = (cx, cy) => {
      ctx.beginPath();
      ctx.moveTo(cx - 5, cy); ctx.lineTo(cx + 5, cy);
      ctx.moveTo(cx, cy - 5); ctx.lineTo(cx, cy + 5);
      ctx.stroke();
    };
    cross(22, 22);
    cross(W - 22, 22);
    cross(22, H - 22);
    cross(W - 22, H - 22);
    ctx.globalAlpha = 1;

    return !reduced && !root.document.hidden;
  }

  function scheduleHero() {
    if (rafId || !root.requestAnimationFrame) return;
    rafId = root.requestAnimationFrame((now) => {
      rafId = 0;
      if (renderHeroFrame(now)) scheduleHero();
    });
  }

  /* ---------------- МОНТИРОВАНИЕ ГЛАВНОЙ СТРАНИЦЫ MONO 1-BIT ---------------- */
  function enhanceHomeSurface() {
    const doc = root.document;
    if (!doc) return;
    const home = doc.getElementById("scr-home");
    const hero = home?.querySelector(".home-hero");
    if (!home || !hero) return;

    if (!doc.getElementById("mono-hero-canvas")) {
      heroCanvas = doc.createElement("canvas");
      heroCanvas.id = "mono-hero-canvas";
      heroCanvas.className = "mono-hero-canvas";
      heroCanvas.setAttribute("aria-hidden", "true");
      hero.prepend(heroCanvas);
      heroCtx = heroCanvas.getContext("2d");

      hero.addEventListener("pointermove", (e) => {
        const r = hero.getBoundingClientRect();
        pointer.nx = clamp(((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1, -1, 1);
        pointer.ny = clamp(((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1, -1, 1);
        pointer.sx = e.clientX - r.left;
        pointer.sy = e.clientY - r.top;
        pointer.inside = true;
      }, { passive: true });

      hero.addEventListener("pointerdown", (e) => {
        const r = hero.getBoundingClientRect();
        clickWave = {
          x: (((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1) * 1.4,
          y: (((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1) * 1.1,
          t0: performance.now()
        };
        scheduleHero();
      }, { passive: true });
    }

    if (!hero.querySelector(".mono-seal")) {
      const seal = doc.createElement("div");
      seal.className = "mono-seal";
      seal.setAttribute("aria-hidden", "true");
      seal.innerHTML =
        `<svg viewBox="0 0 110 110" width="88" height="88">` +
        `<defs><path id="mono-seal-path" d="M55,55 m-38,0 a38,38 0 1,1 76,0 a38,38 0 1,1 -76,0"/></defs>` +
        `<circle cx="55" cy="55" r="46" fill="none" stroke="currentColor" stroke-opacity="0.28" stroke-width="1"/>` +
        `<circle cx="55" cy="55" r="24" fill="none" stroke="currentColor" stroke-opacity="0.22" stroke-width="1" stroke-dasharray="2 3"/>` +
        `<path d="M55 39 L63 63 L55 58 L47 63 Z" fill="currentColor"/>` +
        `<text font-size="8.2" letter-spacing="2.4" fill="currentColor" font-family="JetBrains M, JetBrains Mono, ui-monospace, monospace">` +
        `<textPath href="#mono-seal-path">ВЗЛЁТ LAB · 1-BIT MONO · CAD · CFD · 6-DOF · </textPath></text>` +
        `</svg>`;
      hero.appendChild(seal);
    }

    if (!hero.querySelector(".mono-wordmark-bg")) {
      const wm = doc.createElement("div");
      wm.className = "mono-wordmark-bg";
      wm.setAttribute("aria-hidden", "true");
      wm.innerHTML =
        `<span>ВЗЛ</span>` +
        `<svg class="mono-pixel-o" viewBox="0 0 40 48" aria-hidden="true">` +
        `<rect fill="currentColor" x="9" y="1" width="7" height="5"/><rect fill="currentColor" x="22" y="1" width="7" height="5"/>` +
        `<path fill="currentColor" d="M6 10h28v7H14v6h16v6H14v7h20v7H6V10z"/>` +
        `</svg>` +
        `<span>Т</span>`;
      hero.appendChild(wm);
    }

    const pathButtons = home.querySelectorAll(".home-path > div > button");
    const metaBadges = [
      ["01 // CAD", "builder"],
      ["02 // BUILD", "workshop"],
      ["03 // CFD", "lab"],
      ["04 // FLIGHT", "plane"]
    ];
    pathButtons.forEach((btn, idx) => {
      const [code, morphKey] = metaBadges[idx] || [`0${idx + 1}`, "plane"];
      if (!btn.querySelector(".mono-card-bar")) {
        const bar = doc.createElement("div");
        bar.className = "mono-card-bar";
        bar.innerHTML = `<span>${code}</span><i>↗</i>`;
        btn.prepend(bar);
      }
      const img = btn.querySelector("img");
      if (img && !btn.querySelector(".mono-dither-cv")) {
        const wrap = doc.createElement("div");
        wrap.className = "mono-thumb-wrap";
        img.parentNode.insertBefore(wrap, img);
        wrap.appendChild(img);
        const cv = doc.createElement("canvas");
        cv.className = "mono-dither-cv";
        cv.setAttribute("aria-hidden", "true");
        wrap.appendChild(cv);
        if (morphKey === "teacher" || morphKey === "workshop") {
          drawProcedural1BitThumb(cv, morphKey);
        } else {
          const runDither = () => ditherImageToCanvas(img, cv, { pixelScale: 1.65, contrast: 1.4, bias: -16, invert: true, hi: [242, 246, 252], lo: [8, 10, 14] });
          if (img.complete && img.naturalWidth) runDither();
          else img.addEventListener("load", runDither, { once: true });
        }
      }
      if (!btn.querySelector(".mono-card-title")) {
        for (const node of [...btn.childNodes]) {
          if (node.nodeType === 3 && node.textContent.trim()) {
            const strong = doc.createElement("strong");
            strong.className = "mono-card-title";
            strong.textContent = node.textContent.trim();
            btn.replaceChild(strong, node);
          }
        }
      }
      if (!btn.dataset.monoWired) {
        btn.dataset.monoWired = "1";
        btn.addEventListener("pointerenter", () => setMorphTarget(morphKey));
        btn.addEventListener("focus", () => setMorphTarget(morphKey));
        btn.addEventListener("pointerleave", () => setMorphTarget("plane"));
      }
    });

    const photoFig = home.querySelector(".home-photo");
    const photoImg = photoFig?.querySelector("img");
    if (photoFig && photoImg && !photoFig.querySelector(".mono-dither-cv")) {
      const cv = doc.createElement("canvas");
      cv.className = "mono-dither-cv mono-hero-dither";
      cv.setAttribute("aria-hidden", "true");
      photoFig.insertBefore(cv, photoFig.querySelector("figcaption") || null);
      const runHeroDither = () => ditherImageToCanvas(photoImg, cv, { pixelScale: 1.45, contrast: 1.24, bias: -8, toneMix: 0.30, hi: [216, 224, 236], lo: [6, 8, 11] });
      if (photoImg.complete && photoImg.naturalWidth) runHeroDither();
      else photoImg.addEventListener("load", runHeroDither, { once: true });
    }
  }

  function setMorphTarget(key) {
    if (!morphTargets[key] && key !== "plane") return;
    activeMorph = key;
    scheduleHero();
  }

  function sync() {
    if (!root.document) return;
    if (isHalftone() && !mounted) {
      mounted = true;
      enhanceHomeSurface();
    }
    if (isHalftone() && root.document.getElementById("scr-home")?.classList.contains("on")) {
      renderHeroFrame(performance.now());
      scheduleHero();
    } else if (rafId) {
      root.cancelAnimationFrame?.(rafId);
      rafId = 0;
    }
  }

  function init() {
    if (!root.document) return;
    sync();
    if (typeof MutationObserver !== "undefined") {
      const mo = new MutationObserver(sync);
      mo.observe(root.document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      const home = root.document.getElementById("scr-home");
      if (home) mo.observe(home, { attributes: true, attributeFilter: ["class"] });
    }
    root.addEventListener("resize", () => {
      if (isHalftone() && root.document.getElementById("scr-home")?.classList.contains("on")) {
        renderHeroFrame(performance.now());
      }
    });
  }

  if (root.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init);
    else init();
  }

  VZ.monoExperience = {
    bayer4x4: BAYER4,
    ditherImageToCanvas,
    setMorphTarget,
    sync,
    init
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
