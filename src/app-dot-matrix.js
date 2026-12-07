/* ============================================================
   ВЗЛЁТ LAB · INTERACTIVE DOT MATRIX & DIGITAL HALFTONE ENGINE
   4 живые вариации точечного дизайна (работают 60 FPS без нагрузки
   и автоматически успокаиваются внутри точных 3D/чертёжных холстов):
   1. dot-aero      — Aerospace Dot Matrix (графит + янтарное свечение у курсора + контур самолёта при переходах)
   2. halftone      — Digital Halftone (монохромный чёрно-белый IT-халфтон с объёмной волной радиуса точек)
   3. dot-wave      — Interactive Dot Grid (упругий отклик точек и затухающая круговая волна от клика)
   4. dot-chromatic — Chromatic Dot Matrix (светлый Shapr3D с цветной исчезающей к краям микро-сеткой)
   ============================================================ */
(function (root) {
  "use strict";
  const VZ = (root.VZ = root.VZ || {});
  const DOT_THEMES = new Set(["dot-aero", "halftone", "dot-wave", "dot-chromatic"]);

  let canvas = null;
  let ctx = null;
  let rafId = 0;
  let pointer = { x: -9999, y: -9999, overViewport: false };
  let ripples = [];
  let planePulseUntil = 0;

  function activeTheme() {
    return root.document?.documentElement?.dataset?.theme || "swiss";
  }

  function isDotTheme() {
    return DOT_THEMES.has(activeTheme());
  }

  function prefersReducedMotion() {
    return !!root.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  }

  // Силуэт стреловидного самолёта в нормализованных координатах [-1..1] для эффекта сборки точек при переходе экранов
  function insidePlaneSilhouette(nx, ny) {
    const ax = Math.abs(nx);
    // Фюзеляж вдоль вертикальной оси (нос вверх ny = -0.72, хвост ny = +0.72)
    if (ax < 0.065 * (1 - 0.55 * Math.max(0, -ny - 0.2)) && ny > -0.74 && ny < 0.72) return true;
    // Стреловидное крыло
    const wingY = -0.18 + ax * 0.52;
    const chord = 0.19 * (1 - ax * 0.62);
    if (ax <= 0.78 && Math.abs(ny - wingY) < chord * 0.5) return true;
    // Стабилизатор в хвосте
    const tailY = 0.52 + ax * 0.34;
    if (ax <= 0.30 && Math.abs(ny - tailY) < 0.065) return true;
    return false;
  }

  function ensureCanvas() {
    const doc = root.document;
    if (!doc || canvas) return canvas;
    canvas = doc.createElement("canvas");
    canvas.id = "vz-dot-matrix-canvas";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText =
      "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:0;opacity:0;transition:opacity 0.28s ease;";
    doc.body.prepend(canvas);
    ctx = canvas.getContext("2d");

    const onResize = () => {
      if (!canvas) return;
      const dpr = Math.min(root.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(root.innerWidth * dpr));
      canvas.height = Math.max(1, Math.round(root.innerHeight * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (isDotTheme()) renderFrame(performance.now());
    };
    root.addEventListener("resize", onResize);
    onResize();

    root.addEventListener(
      "pointermove",
      (e) => {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
        const t = e.target;
        pointer.overViewport = !!(t && t.closest && t.closest("#builder-canvas, #draw-canvas, #dr-sheet, #field-canvas, #lab-canvas"));
        if (isDotTheme() && !rafId) schedule();
      },
      { passive: true }
    );

    root.addEventListener(
      "pointerdown",
      (e) => {
        if (!isDotTheme() || prefersReducedMotion()) return;
        const t = e.target;
        if (t?.closest?.("#draw-canvas, #dr-sheet, #field-canvas")) return;
        ripples.push({ x: e.clientX, y: e.clientY, t0: performance.now() });
        if (ripples.length > 4) ripples.shift();
        schedule();
      },
      { passive: true }
    );

    return canvas;
  }

  function renderFrame(now) {
    if (!canvas || !ctx) return false;
    const theme = activeTheme();
    if (!DOT_THEMES.has(theme)) {
      canvas.style.opacity = "0";
      return false;
    }
    canvas.style.opacity = "1";
    const W = root.innerWidth || 1280;
    const H = root.innerHeight || 800;
    ctx.clearRect(0, 0, W, H);

    const reduced = prefersReducedMotion();
    const step = theme === "halftone" ? 20 : theme === "dot-chromatic" ? 22 : 18;
    const calm = pointer.overViewport ? 0.58 : 1.0;
    const pulseLeft = Math.max(0, (planePulseUntil - now) / 720);
    const hasPulse = !reduced && pulseLeft > 0.01;

    ripples = ripples.filter((rp) => now - rp.t0 < 1250);

    const cx = W * 0.5;
    const cy = H * 0.52;
    const scalePlane = Math.min(W, H) * 0.34;

    const buckets = new Map();
    for (let y = step * 0.5; y < H; y += step) {
      for (let x = step * 0.5; x < W; x += step) {
        const dx = x - pointer.x;
        const dy = y - pointer.y;
        const dist = Math.hypot(dx, dy);

        let drawX = x;
        let drawY = y;
        let radius = 1.05;
        let alpha = 0.24;
        let color = "#94a3b8";

        if (theme === "dot-aero") {
          // 1. Aerospace Dot Matrix: графит + мягкое янтарное свечение у курсора + ненавязчивость в редакторе
          const glow = !reduced ? Math.max(0, 1 - dist / 235) * calm : 0;
          if (glow > 0.02 && dist > 1) {
            const push = Math.sin(glow * Math.PI) * 3.4 * calm;
            drawX += (dx / dist) * push;
            drawY += (dy / dist) * push;
          }
          radius = 1.15 + glow * 1.75;
          if (hasPulse && insidePlaneSilhouette((x - cx) / scalePlane, (y - cy) / scalePlane)) {
            const pGlow = Math.sin(pulseLeft * Math.PI);
            radius = Math.max(radius, 1.45 + pGlow * 2.05);
            color = "#ff851b";
            alpha = 0.34 + pGlow * 0.58;
          } else if (glow > 0.04) {
            color = glow > 0.42 ? "#ff9f1c" : "#f59e0b";
            alpha = 0.28 + glow * 0.62;
          } else {
            color = "#94a3b8";
            alpha = 0.28;
          }
        } else if (theme === "halftone") {
          // 2. Digital Halftone: премиальный чёрно-белый растровый халфтон с объёмной 3D-формой из точек
          const nx = (x - cx) / (W * 0.5);
          const ny = (y - cy) / (H * 0.5);
          const wave =
            Math.sin(nx * 3.6 + (reduced ? 0 : now * 0.0007)) *
            Math.cos(ny * 3.1 - (reduced ? 0 : now * 0.0005));
          const cursorBoost = !reduced ? Math.max(0, 1 - dist / 210) * 0.72 * calm : 0;
          const level = Math.max(0, 0.48 + 0.42 * wave + cursorBoost);
          radius = 0.6 + level * 2.2;
          color = "#f8fafc";
          alpha = 0.10 + level * 0.28;
        } else if (theme === "dot-wave") {
          // 3. Interactive Dot Grid: упругий отклик от курсора + расходящиеся волны от клика
          let waveBoost = 0;
          if (!reduced) {
            if (dist < 215 && dist > 1) {
              const k = (1 - dist / 215) * calm;
              drawX += (dx / dist) * k * 9.0;
              drawY += (dy / dist) * k * 9.0;
              waveBoost += k * 0.95;
            }
            for (const rp of ripples) {
              const rDist = Math.hypot(x - rp.x, y - rp.y);
              const front = (now - rp.t0) * 0.36;
              const band = Math.max(0, 1 - Math.abs(rDist - front) / 62) * (1 - (now - rp.t0) / 1250);
              waveBoost += band * 1.25;
            }
          }
          radius = 1.15 + Math.min(2.4, waveBoost * 1.75);
          color = waveBoost > 0.16 ? "#38bdf8" : "#7c98b8";
          alpha = 0.27 + Math.min(0.68, waveBoost * 0.58);
        } else if (theme === "dot-chromatic") {
          // 4. Chromatic Dot Matrix: светлый Shapr3D с градиентными точками, исчезающими к центру/краям
          const edgeFade = Math.min(1, Math.hypot((x - cx) / (W * 0.54), (y - cy) / (H * 0.54)));
          const hover = !reduced ? Math.max(0, 1 - dist / 195) * calm : 0;
          const hueShift = ((x / W) * 210 + (y / H) * 70 + (reduced ? 0 : now * 0.02)) % 360;
          radius = 1.12 + hover * 1.55 + edgeFade * 0.58;
          color = hover > 0.10 ? `hsl(${Math.round(200 + (x / W) * 95)}, 88%, 48%)` : `hsl(${Math.round(205 + (hueShift % 75))}, 72%, 50%)`;
          alpha = 0.16 + edgeFade * 0.26 + hover * 0.40;
        }

        const qAlpha = Math.round(alpha * 25) / 25;
        const bKey = color + "|" + qAlpha;
        let bucket = buckets.get(bKey);
        if (!bucket) {
          bucket = { color, alpha: qAlpha, pts: [] };
          buckets.set(bKey, bucket);
        }
        bucket.pts.push(drawX, drawY, radius);
      }
    }

    for (const bucket of buckets.values()) {
      ctx.globalAlpha = bucket.alpha;
      ctx.fillStyle = bucket.color;
      ctx.beginPath();
      const pts = bucket.pts;
      for (let i = 0; i < pts.length; i += 3) {
        const px = pts[i], py = pts[i + 1], pr = pts[i + 2];
        ctx.moveTo(px + pr, py);
        ctx.arc(px, py, pr, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const needsNextFrame =
      !reduced &&
      !root.document.hidden &&
      (theme === "halftone" || ripples.length > 0 || hasPulse);
    return needsNextFrame;
  }

  let lastDrawAt = 0;
  function schedule() {
    if (rafId || !root.requestAnimationFrame) return;
    rafId = root.requestAnimationFrame((now) => {
      rafId = 0;
      const urgent = ripples.length > 0 || planePulseUntil > now;
      if (!urgent && activeTheme() === "halftone" && now - lastDrawAt < 48) {
        schedule();
        return;
      }
      lastDrawAt = now;
      if (renderFrame(now)) schedule();
    });
  }

  function sync() {
    ensureCanvas();
    if (!canvas) return;
    if (isDotTheme()) {
      renderFrame(performance.now());
      schedule();
    } else {
      canvas.style.opacity = "0";
      if (rafId) {
        root.cancelAnimationFrame?.(rafId);
        rafId = 0;
      }
    }
  }

  function triggerPlanePulse() {
    if (!isDotTheme() || prefersReducedMotion()) return;
    planePulseUntil = performance.now() + 720;
    schedule();
  }

  function init() {
    if (!root.document) return;
    ensureCanvas();
    sync();
    if (typeof MutationObserver !== "undefined") {
      const mo = new MutationObserver(sync);
      mo.observe(root.document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    }
  }

  if (root.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init);
    else setTimeout(init, 0);
  }

  VZ.dotMatrix = {
    themes: Array.from(DOT_THEMES),
    sync,
    triggerPlanePulse,
    init
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
