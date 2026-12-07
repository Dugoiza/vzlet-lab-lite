/* ============================================================
   ВЗЛЁТ LAB · МАСТЕР КРЫЛА (app-wing-shaper.js)
   1. Живой редактор сечения крыла «Капля в разрезе» (толщина, изгиб,
      положение максимальной толщины и радиус носка).
   2. Два уровня понятности: «Просто · Капля» (для 5–7 кл., без перегруза)
      и «Инженер» (для 8–11 кл. и ВУЗа).
   3. Интерактивные 3D-точки управления прямо на крыле в сцене (в духе Flyout):
      размах/стреловидность, хорда корня, хорда конца, поперечное V.
   ============================================================ */
(function (root) {
  "use strict";
  const VZ = (root.VZ = root.VZ || {});
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round = (v, d = 1) => {
    const k = 10 ** d;
    return Math.round(v * k) / k;
  };

  const PRESETS = [
    {
      id: "teardrop-trainer",
      title: "Капля-тренер",
      sub: "Легко взлететь · 13 %",
      foil: { thickness: 0.135, camber: 0.034, maxThickPos: 0.28, leRadius: 1.22, presetId: "teardrop-trainer" },
      airfoil: "cambered",
      plan: { kind: "trapezoid", spanRatio: 1.0, taper: 0.68, sweepDeg: 3, dihedralDeg: 5, twistDeg: -1.5 }
    },
    {
      id: "bird-soarer",
      title: "Крыло птицы",
      sub: "Долго парит · купол 6 %",
      foil: { thickness: 0.115, camber: 0.058, maxThickPos: 0.26, leRadius: 1.15, presetId: "bird-soarer" },
      airfoil: "cambered",
      plan: { kind: "trapezoid", spanRatio: 1.24, taper: 0.48, sweepDeg: 4, dihedralDeg: 6, twistDeg: -2 }
    },
    {
      id: "spitfire-ellipse",
      title: "Эллипс «Спитфайр»",
      sub: "Учебный профиль · толщина 12 %",
      foil: { thickness: 0.12, camber: 0.02, maxThickPos: 0.30, leRadius: 1.0, presetId: "spitfire-ellipse" },
      airfoil: "classic",
      plan: { kind: "elliptical", spanRatio: 1.04, sweepDeg: 2, dihedralDeg: 4.5, twistDeg: -2 }
    },
    {
      id: "swept-jet",
      title: "Стрела лайнера",
      sub: "Стреловидность 25°",
      foil: { thickness: 0.102, camber: 0.022, maxThickPos: 0.37, leRadius: 0.88, presetId: "swept-jet" },
      airfoil: "laminar",
      plan: { kind: "trapezoid", spanRatio: 0.98, taper: 0.38, sweepDeg: 25, dihedralDeg: 3.5, twistDeg: -2.5 }
    },
    {
      id: "supersonic-delta",
      title: "Острая дельта",
      sub: "Треугольное 44° · 5 %",
      foil: { thickness: 0.052, camber: 0.008, maxThickPos: 0.44, leRadius: 0.52, presetId: "supersonic-delta" },
      airfoil: "laminar",
      plan: { kind: "delta", spanRatio: 0.78, taper: 0.16, sweepDeg: 44, dihedralDeg: 0, twistDeg: -1 }
    },
    {
      id: "aerobatic-sym",
      title: "Пилотаж 3D",
      sub: "Симметричная капля · 12 %",
      foil: { thickness: 0.125, camber: 0.0, maxThickPos: 0.28, leRadius: 1.18, presetId: "aerobatic-sym" },
      airfoil: "classic",
      plan: { kind: "trapezoid", spanRatio: 0.94, taper: 0.72, sweepDeg: 2, dihedralDeg: 1, twistDeg: 0 }
    }
  ];

  const state = {
    tier: "simple", // "simple" | "pro"
    handlesEnabled: true,
    dragging3d: null,
    hover3d: null,
    handlesScreen: [],
    canvasWired: false
  };

  function makeEllipticalPlanform(halfSpanMm, rootChordMm) {
    const PF = VZ.planform;
    const h = Math.max(80, halfSpanMm);
    const c = Math.max(40, rootChordMm);
    // Гладкий замкнутый эллиптический контур с ручками Безье (обе консоли симметричны)
    const leX = 0;
    const teX = c;
    const tipX = c * 0.36;
    const kY = h * 0.56;
    const kC = c * 0.34;
    return {
      unit: "mm",
      symmetric: true,
      closed: true,
      nodes: [
        PF.makeNode(leX, 0, "smooth", 0, -kY, 0, kY),
        PF.makeNode(tipX, h, "smooth", -kC, -h * 0.14, kC * 0.9, -h * 0.10),
        PF.makeNode(teX, 0, "smooth", 0, kY * 1.05, 0, -kY * 1.05),
        PF.makeNode(tipX, -h, "smooth", kC * 0.9, h * 0.10, -kC, h * 0.14)
      ]
    };
  }

  function currentFoilParams(wing) {
    const C = VZ.core;
    const base = C.AIRFOILS[wing.airfoil] || C.AIRFOILS.classic;
    const cf = wing.customFoil;
    return {
      thickness: cf?.thickness ?? base.thickness ?? (wing.airfoil === "flat" ? 0.018 : 0.12),
      camber: cf?.camber ?? base.camber ?? 0,
      maxThickPos: cf?.maxThickPos ?? base.maxThickPos ?? 0.30,
      leRadius: cf?.leRadius ?? base.leRadius ?? 1.0,
      uiucId: cf?.uiucId || "",
      presetId: cf?.presetId || ""
    };
  }

  function refreshLiveCard(m) {
    if (!root.document || !m?.wing) return;
    const card = root.document.querySelector(".ws-card");
    if (!card) return;
    const C = VZ.core;
    const p = currentFoilParams(m.wing);
    const aero = C.steadyAero(m, 11, 4, C.RHO0);
    const foilEff = C.effectiveAirfoil(m.wing);
    const kid = kidExplanation(m.wing, aero);
    const cv = card.querySelector(".ws-canvas");
    if (cv) drawTeardropCanvas(cv, m.wing);

    const exp = card.querySelector(".ws-explain");
    if (exp) exp.innerHTML = `${kid.summary} <span>Сваливание: <b>${kid.vStall}</b> · Качество: <b>${kid.ld}</b></span>`;

    const setSliderLabel = (key, text, val) => {
      const inp = card.querySelector(`[data-ws-slider="${key}"]`);
      if (!inp) return;
      const b = inp.closest(".ws-row")?.querySelector("b");
      if (b) b.textContent = text;
      if (root.document.activeElement !== inp && val !== undefined) inp.value = String(val);
    };
    setSliderLabel("thickness", `${Math.round(p.thickness * 100)} %`, round(p.thickness * 100, 1));
    setSliderLabel("camber", `${round(p.camber * 100, 1)} %`, round(p.camber * 100, 1));
    setSliderLabel("leRadius", `${round(p.leRadius, 2)}×`, round(p.leRadius, 2));
    setSliderLabel("maxThickPos", `${Math.round(p.maxThickPos * 100)} %`, Math.round(p.maxThickPos * 100));
    setSliderLabel("twistDeg", `${round((m.wing.twist || 0) * C.R2D, 1)}°`, round((m.wing.twist || 0) * C.R2D, 1));

    const tel = card.querySelectorAll(".ws-telemetry b");
    if (tel.length === 4) {
      tel[0].textContent = C.F.d2(foilEff.cl0);
      tel[1].textContent = C.F.d2(foilEff.clMax);
      tel[2].textContent = C.F.d3(foilEff.cd0);
      tel[3].textContent = C.F.d1(foilEff.stall * C.R2D) + "°";
    }
    card.querySelectorAll("[data-ws-preset]").forEach((btn) => {
      btn.classList.toggle("is-on", btn.dataset.wsPreset === p.presetId);
    });
  }

  function applyFoilPatch(model, patch, commitHistory = true) {
    const C = VZ.core;
    const ui = VZ.ui;
    const baseModel = model || ui?.State?.model;
    if (!baseModel) return null;
    const next = JSON.parse(JSON.stringify(baseModel));
    const cur = currentFoilParams(next.wing);
    const merged = {
      thickness: clamp(Number(patch.thickness ?? cur.thickness), 0.02, 0.24),
      camber: clamp(Number(patch.camber ?? cur.camber), -0.03, 0.10),
      maxThickPos: clamp(Number(patch.maxThickPos ?? cur.maxThickPos), 0.16, 0.50),
      leRadius: clamp(Number(patch.leRadius ?? cur.leRadius), 0.40, 1.80)
    };
    const uiucId = patch.uiucId !== undefined ? patch.uiucId : cur.uiucId;
    if (uiucId && (VZ.airfoilLibrary?.foils?.[uiucId] || (VZ.sourceProfile && uiucId === cur.uiucId))) {
      merged.uiucId = uiucId;
    }
    const presetId = patch.presetId !== undefined ? patch.presetId : "";
    if (presetId) merged.presetId = presetId;
    next.wing.customFoil = merged;
    if (patch.airfoil && C.AIRFOILS[patch.airfoil]) next.wing.airfoil = patch.airfoil;
    if (patch.twistDeg !== undefined && Number.isFinite(Number(patch.twistDeg))) {
      next.wing.twist = clamp(Number(patch.twistDeg), -10, 8) * C.D2R;
    }
    const validated = C.readModel(next);
    if (ui?.State && !model) {
      if (commitHistory) {
        VZ.editor?.remember?.(baseModel);
        ui.State.model = validated;
        VZ.editor?.remember?.(validated);
        ui.save?.();
        ui.renderAll?.();
      } else {
        ui.State.model = validated;
        refreshLiveCard(validated);
        ui.drawBuilder?.();
        VZ.studio?.profile?.(validated);
      }
    }
    return validated;
  }

  function applyPreset(presetId, targetModel) {
    const preset = PRESETS.find((p) => p.id === presetId);
    const C = VZ.core;
    const ui = VZ.ui;
    const baseModel = targetModel || ui?.State?.model;
    if (!preset || !baseModel) return null;

    const next = JSON.parse(JSON.stringify(baseModel));
    const refSpan = clamp((baseModel.fuselage?.length || 0.62) * 1.45, 0.42, 1.8);
    const span = clamp(refSpan * preset.plan.spanRatio, 0.34, 2.1);
    const rootChord = preset.plan.kind === "delta"
      ? clamp(span * 0.58, 0.16, 0.44)
      : clamp(span * 0.145, 0.085, 0.24);
    const taper = preset.plan.taper ?? 0.65;

    next.wing.span = span;
    next.wing.rootChord = rootChord;
    next.wing.tipChord = clamp(rootChord * taper, 0.028, rootChord);
    next.wing.sweep = (preset.plan.sweepDeg || 0) * C.D2R;
    next.wing.dihedral = (preset.plan.dihedralDeg || 0) * C.D2R;
    next.wing.twist = (preset.plan.twistDeg || 0) * C.D2R;
    next.wing.airfoil = preset.airfoil;
    next.wing.customFoil = { ...preset.foil };
    delete next.wing.spanSections;

    if (preset.plan.kind === "elliptical") {
      next.wing.planform = makeEllipticalPlanform((span / 2) * 1000, rootChord * 1000);
    } else {
      delete next.wing.planform;
    }

    const validated = C.readModel(next);
    if (ui?.State && !targetModel) {
      VZ.editor?.remember?.(baseModel);
      ui.State.model = validated;
      VZ.editor?.remember?.(validated);
      ui.save?.();
      ui.renderAll?.();
      ui.toast?.("Форма крыла: " + preset.title);
    }
    return validated;
  }

  function applyUiucProfile(uiucId, targetModel) {
    const foil = VZ.airfoilLibrary?.foils?.[uiucId];
    if (!foil) return null;
    return applyFoilPatch(targetModel, {
      thickness: clamp(foil.thickness || 0.12, 0.02, 0.24),
      camber: clamp(foil.camber || 0, -0.03, 0.10),
      maxThickPos: clamp(foil.thicknessAt || 0.30, 0.16, 0.50),
      leRadius: 1.0,
      uiucId,
      presetId: ""
    }, true);
  }

  function kidExplanation(wing, aero) {
    const p = currentFoilParams(wing);
    const tPct = Math.round(p.thickness * 100);
    const cPct = round(p.camber * 100, 1);
    const vStall = Number.isFinite(aero?.vStall) ? `${VZ.core.F.d1(aero.vStall)} м/с` : "—";
    const ld = Number.isFinite(aero?.ldMax) ? VZ.core.F.d1(aero.ldMax) : "—";

    let summary;
    if (tPct <= 5) {
      summary = `Очень тонкое крыло (${tPct} %) — режет воздух на высокой скорости, но на малой может резко сорваться.`;
    } else if (tPct >= 15) {
      summary = `Пухлая капля (${tPct} %) — мощный каркас под лонжерон и очень мягкая посадка без резкого сваливания.`;
    } else if (cPct >= 4.5) {
      summary = `Изогнутый купол (+${cPct} %) — тянет самолёт вверх даже на малой скорости, как крыло парящей птицы.`;
    } else if (Math.abs(cPct) < 0.6) {
      summary = `Симметричная капля (${tPct} %) — одинаково ровно летит и в обычном полёте, и вверх шасси.`;
    } else {
      summary = `Классическая капля (${tPct} %, изгиб ${cPct} %) — надёжно держит поток и прощает ошибки пилотирования.`;
    }
    return { summary, vStall, ld };
  }

  /* ---------------- 2D ХОЛСТ «КАПЛЯ В РАЗРЕЗЕ» С ТОЧКАМИ ---------------- */
  function drawTeardropCanvas(canvas, wing) {
    if (!canvas || !VZ.render3d?.airfoilSection) return null;
    const dpr = Math.min(root.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(230, Math.round(rect.width || 268));
    const H = Math.max(118, Math.round(rect.height || 128));
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isDark = /techno|blueprint|cockpit|dot-aero|halftone|dot-wave/.test(
      root.document?.documentElement?.dataset?.theme || ""
    );
    ctx.fillStyle = isDark ? "#0d1420" : "#f6f8fc";
    ctx.fillRect(0, 0, W, H);

    // Мягкая миллиметровая точечная сетка
    ctx.fillStyle = isDark ? "rgba(148, 176, 208, 0.16)" : "rgba(30, 52, 84, 0.13)";
    for (let gx = 14; gx < W; gx += 16) {
      for (let gy = 12; gy < H; gy += 16) ctx.fillRect(gx, gy, 1.1, 1.1);
    }

    const padX = 28;
    const chordPx = W - padX * 2;
    const midY = H * 0.56;
    const scaleY = chordPx * 1.12; // лёгкое вертикальное усиление (×1.12) для наглядности тонких профилей
    const toScreen = (xc, zc) => ({ x: padX + xc * chordPx, y: midY - zc * scaleY });

    // Деликатные линии обтекания сверху и снизу капли
    const p = currentFoilParams(wing);
    ctx.save();
    for (const [offset, alpha] of [[0.14, 0.30], [0.085, 0.45], [-0.08, 0.32], [-0.135, 0.22]]) {
      ctx.beginPath();
      for (let i = 0; i <= 44; i++) {
        const u = -0.10 + (i / 44) * 1.20;
        let z = offset;
        if (u >= 0 && u <= 1) {
          const sec = VZ.render3d.airfoilSection(wing, u);
          const bump = offset > 0 ? sec.upper * 0.85 : sec.lower * 0.85;
          z = offset + bump * Math.sin(Math.PI * clamp(u, 0, 1));
        } else {
          const dist = u < 0 ? -u : u - 1;
          z = offset + (offset > 0 ? p.camber * 0.3 : -p.camber * 0.1) * Math.exp(-dist * 8);
        }
        const pt = toScreen(u, z);
        if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
      }
      ctx.strokeStyle = offset > 0
        ? (isDark ? `rgba(56, 189, 248, ${alpha})` : `rgba(25, 93, 216, ${alpha * 0.75})`)
        : (isDark ? `rgba(110, 231, 183, ${alpha * 0.8})` : `rgba(16, 145, 102, ${alpha * 0.65})`);
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
    ctx.restore();

    // Хорда (пунктир от 0 до 1)
    const lePt = toScreen(0, 0), tePt = toScreen(1, 0);
    ctx.save();
    ctx.strokeStyle = isDark ? "rgba(148, 163, 184, 0.36)" : "rgba(71, 85, 105, 0.30)";
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(lePt.x, lePt.y); ctx.lineTo(tePt.x, tePt.y); ctx.stroke();
    ctx.restore();

    // Контур капли
    const N = 56;
    const upper = [], lower = [], camberPts = [];
    for (let i = 0; i <= N; i++) {
      const xc = (i / N) ** 1.25; // сгущение точек у носка капли
      const sec = VZ.render3d.airfoilSection(wing, xc);
      upper.push(toScreen(xc, sec.upper));
      lower.push(toScreen(xc, sec.lower));
      camberPts.push(toScreen(xc, 0.5 * (sec.upper + sec.lower)));
    }

    ctx.save();
    ctx.beginPath();
    upper.forEach((pt, idx) => (idx ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)));
    for (let i = lower.length - 1; i >= 0; i--) ctx.lineTo(lower[i].x, lower[i].y);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, midY - 36, 0, midY + 26);
    if (isDark) {
      grad.addColorStop(0, "rgba(56, 189, 248, 0.34)");
      grad.addColorStop(1, "rgba(245, 158, 11, 0.20)");
    } else {
      grad.addColorStop(0, "rgba(37, 99, 235, 0.20)");
      grad.addColorStop(1, "rgba(234, 88, 12, 0.12)");
    }
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = isDark ? "#7dd3fc" : "#195dd8";
    ctx.lineWidth = 2.1;
    ctx.stroke();

    // Средняя линия изгиба (дужка)
    ctx.beginPath();
    camberPts.forEach((pt, idx) => (idx ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)));
    ctx.strokeStyle = isDark ? "#fbbf24" : "#d97706";
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.restore();

    // 3 перетаскиваемые точки на капле:
    // 1) Носок (leRadius) · 2) Спинка в maxThickPos (thickness + maxThickPos) · 3) Свод на 45% (camber)
    const secPeak = VZ.render3d.airfoilSection(wing, p.maxThickPos);
    const secMid = VZ.render3d.airfoilSection(wing, 0.45);
    const secNose = VZ.render3d.airfoilSection(wing, 0.035);
    const handles = [
      {
        id: "nose",
        pt: toScreen(0.035, secNose.upper * 0.85),
        color: "#0ea5e9",
        title: "Носок"
      },
      {
        id: "thick",
        pt: toScreen(p.maxThickPos, secPeak.upper),
        color: "#16a34a",
        title: `Толщина ${Math.round(p.thickness * 100)}%`
      },
      {
        id: "camber",
        pt: toScreen(0.45, 0.5 * (secMid.upper + secMid.lower)),
        color: "#ea580c",
        title: `Изгиб ${round(p.camber * 100, 1)}%`
      }
    ];

    for (const h of handles) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(h.pt.x, h.pt.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = h.color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = isDark ? "#cbd5e1" : "#334155";
    ctx.font = '600 10.5px "Inter V", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.fillText("Носок (поток →)", 8, 15);
    ctx.textAlign = "right";
    ctx.fillText(`Капля ${Math.round(p.thickness * 100)}% · свод ${round(p.camber * 100, 1)}%`, W - 8, 15);

    return { W, H, padX, chordPx, midY, scaleY, handles };
  }

  function wireTeardropDrag(canvas) {
    if (!canvas || canvas.dataset.wsWired) return;
    canvas.dataset.wsWired = "1";
    let active = null;
    let startModel = null;

    const getPos = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    canvas.addEventListener("pointerdown", (e) => {
      const m = VZ.ui?.State?.model;
      if (!m) return;
      const layout = drawTeardropCanvas(canvas, m.wing);
      if (!layout) return;
      const pos = getPos(e);
      let best = null, minD = 16;
      for (const h of layout.handles) {
        const d = Math.hypot(pos.x - h.pt.x, pos.y - h.pt.y);
        if (d < minD) { minD = d; best = h; }
      }
      if (!best) return;
      e.preventDefault();
      canvas.setPointerCapture?.(e.pointerId);
      startModel = JSON.parse(JSON.stringify(m));
      active = { id: best.id, layout };
    });

    canvas.addEventListener("pointermove", (e) => {
      const m = VZ.ui?.State?.model;
      if (!m) return;
      const pos = getPos(e);
      if (!active) {
        const layout = drawTeardropCanvas(canvas, m.wing);
        const hit = layout?.handles?.some((h) => Math.hypot(pos.x - h.pt.x, pos.y - h.pt.y) < 15);
        canvas.style.cursor = hit ? "grab" : "crosshair";
        return;
      }
      canvas.style.cursor = "grabbing";
      const { layout, id } = active;
      const xc = clamp((pos.x - layout.padX) / layout.chordPx, 0.16, 0.50);
      const zc = (layout.midY - pos.y) / layout.scaleY;
      const cur = currentFoilParams(m.wing);
      const patch = { presetId: "", uiucId: "" };
      if (id === "thick") {
        patch.thickness = clamp((zc - cur.camber) * 2.0, 0.025, 0.24);
        if (state.tier === "pro") patch.maxThickPos = xc;
      } else if (id === "camber") {
        patch.camber = clamp(zc, -0.03, 0.10);
      } else if (id === "nose") {
        patch.leRadius = clamp(0.45 + clamp(zc, 0.005, 0.09) * 16, 0.42, 1.80);
      }
      applyFoilPatch(null, patch, false);
    });

    const finish = () => {
      if (!active) return;
      active = null;
      canvas.style.cursor = "grab";
      const cur = VZ.ui?.State?.model;
      if (startModel && cur) {
        VZ.editor?.remember?.(startModel);
        VZ.editor?.remember?.(cur);
        VZ.ui?.save?.();
        VZ.ui?.renderAll?.();
      }
      startModel = null;
    };
    canvas.addEventListener("pointerup", finish);
    canvas.addEventListener("pointercancel", finish);
  }

  /* ---------------- ПАНЕЛЬ В ИНСПЕКТОРЕ КРЫЛА ---------------- */
  function presetThumbSvg(preset) {
    const t = preset.foil.thickness * 130;
    const c = preset.foil.camber * 160;
    return `<svg viewBox="0 0 64 26" width="56" height="22" aria-hidden="true">` +
      `<path d="M5,16 Q16,${(16 - t - c).toFixed(1)} 59,16 Q24,${(16 + t * 0.65 - c * 0.7).toFixed(1)} 5,16 Z" ` +
      `fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>` +
      `</svg>`;
  }

  function mountInspectorCard(host, afterProfile) {
    const ui = VZ.ui;
    const sel = ui?.State?.selection;
    if (!host || !ui?.State?.model || !["wing", "wingL", "wingR"].includes(sel)) return;
    if (host.querySelector(".ws-card")) return;

    const m = ui.State.model;
    const C = VZ.core;
    const p = currentFoilParams(m.wing);
    const aero = C.steadyAero(m, 11, 4, C.RHO0);
    const foilEff = C.effectiveAirfoil(m.wing);
    const kid = kidExplanation(m.wing, aero);
    const uiucList = Object.values(VZ.airfoilLibrary?.foils || {});

    const card = root.document.createElement("section");
    card.className = "ws-card";
    card.setAttribute("aria-label", "Форма крыла и профиль-капля в разрезе");

    const presetCards = PRESETS.map(
      (pr) =>
        `<button type="button" class="ws-preset${p.presetId === pr.id ? " is-on" : ""}" data-ws-preset="${pr.id}">` +
        `<span class="ws-preset-svg">${presetThumbSvg(pr)}</span>` +
        `<b>${pr.title}</b><small>${pr.sub}</small></button>`
    ).join("");

    const uiucOptions =
      `<option value="">Своя гладкая капля (NACA)</option>` +
      uiucList
        .map(
          (f) =>
            `<option value="${f.id}"${p.uiucId === f.id ? " selected" : ""}>${f.name} · ${f.kind} (${Math.round(f.thickness * 100)}%)</option>`
        )
        .join("");

    card.innerHTML =
      `<div class="ws-head">` +
      `<div><h3>Профиль-капля и форма крыла</h3><p>Тяните точки на разрезе или прямо на 3D-крыле</p></div>` +
      `<div class="ws-tier" role="group" aria-label="Уровень настроек крыла">` +
      `<button type="button" data-ws-tier="simple" aria-pressed="${state.tier === "simple"}">Просто</button>` +
      `<button type="button" data-ws-tier="pro" aria-pressed="${state.tier === "pro"}">Инженер</button>` +
      `</div></div>` +
      `<div class="ws-canvas-wrap">` +
      `<canvas class="ws-canvas" width="268" height="128" aria-label="Поперечный разрез крыла в форме капли"></canvas>` +
      `</div>` +
      (VZ.sourceProfile ? `<p class="hint" data-ws-profile-source>${foilEff.liteApproximation ? foilEff.note : "Учебное сечение вычисляется из параметров."}</p>` : "") +
      `<p class="ws-explain">${kid.summary} <span>Сваливание: <b>${kid.vStall}</b> · Качество: <b>${kid.ld}</b></span></p>` +
      `<div class="ws-presets">${presetCards}</div>` +
      `<div class="ws-sliders">` +
      `<label class="ws-row"><span>Толщина капли <b>${Math.round(p.thickness * 100)} %</b></span>` +
      `<input type="range" min="2" max="24" step="0.5" value="${round(p.thickness * 100, 1)}" data-ws-slider="thickness"></label>` +
      `<label class="ws-row"><span>Изгиб свода (подъём) <b>${round(p.camber * 100, 1)} %</b></span>` +
      `<input type="range" min="-3" max="10" step="0.5" value="${round(p.camber * 100, 1)}" data-ws-slider="camber"></label>` +
      `<label class="ws-row"><span>Круглость носка <b>${round(p.leRadius, 2)}×</b></span>` +
      `<input type="range" min="0.45" max="1.75" step="0.05" value="${round(p.leRadius, 2)}" data-ws-slider="leRadius"></label>` +
      (state.tier === "pro"
        ? `<label class="ws-row"><span>Позиция «пуза» капли x/c <b>${Math.round(p.maxThickPos * 100)} %</b></span>` +
          `<input type="range" min="16" max="50" step="1" value="${Math.round(p.maxThickPos * 100)}" data-ws-slider="maxThickPos"></label>` +
          `<label class="ws-row"><span>Крутка конца крыла <b>${round((m.wing.twist || 0) * C.R2D, 1)}°</b></span>` +
          `<input type="range" min="-8" max="6" step="0.5" value="${round((m.wing.twist || 0) * C.R2D, 1)}" data-ws-slider="twistDeg"></label>` +
          (uiucList.length ? `<label class="ws-row ws-select-row"><span>Эталонный профиль UIUC</span><select data-ws-uiuc>${uiucOptions}</select></label>` : "") +
          `<div class="ws-telemetry">` +
          `<div><small>CL₀</small><b>${C.F.d2(foilEff.cl0)}</b></div>` +
          `<div><small>CL max</small><b>${C.F.d2(foilEff.clMax)}</b></div>` +
          `<div><small>CD₀</small><b>${C.F.d3(foilEff.cd0)}</b></div>` +
          `<div><small>α срыва</small><b>${C.F.d1(foilEff.stall * C.R2D)}°</b></div>` +
          `</div>`
        : "") +
      `</div>` +
      `<div class="ws-foot">` +
      `<label class="ws-check"><input type="checkbox" data-ws-3dhandles${state.handlesEnabled ? " checked" : ""}> <span>Точки Flyout на 3D-крыле</span></label>` +
      `<button type="button" class="ws-contour-btn" data-ws-draw>Контур Безье ↗</button>` +
      `</div>`;

    if (afterProfile) afterProfile.after(card);
    else host.prepend(card);

    const cv = card.querySelector(".ws-canvas");
    drawTeardropCanvas(cv, m.wing);
    wireTeardropDrag(cv);

    card.querySelectorAll("[data-ws-tier]").forEach((btn) => {
      btn.onclick = () => {
        state.tier = btn.dataset.wsTier;
        ui.renderAll?.();
      };
    });
    card.querySelectorAll("[data-ws-preset]").forEach((btn) => {
      btn.onclick = () => applyPreset(btn.dataset.wsPreset);
    });

    let sliderStartModel = null;
    card.querySelectorAll("[data-ws-slider]").forEach((inp) => {
      const captureStart = () => {
        if (!sliderStartModel) sliderStartModel = JSON.parse(JSON.stringify(ui.State.model));
      };
      inp.addEventListener("pointerdown", captureStart);
      inp.addEventListener("keydown", captureStart);
      inp.addEventListener("input", () => {
        captureStart();
        const key = inp.dataset.wsSlider;
        const val = Number(inp.value);
        const patch = { presetId: "" };
        if (key === "thickness") patch.thickness = val / 100;
        else if (key === "camber") patch.camber = val / 100;
        else if (key === "maxThickPos") patch.maxThickPos = val / 100;
        else if (key === "leRadius") patch.leRadius = val;
        else if (key === "twistDeg") patch.twistDeg = val;
        applyFoilPatch(null, patch, false);
      });
      inp.addEventListener("change", () => {
        const cur = ui.State.model;
        if (sliderStartModel && cur) {
          VZ.editor?.remember?.(sliderStartModel);
          VZ.editor?.remember?.(cur);
          ui.save?.();
        }
        sliderStartModel = null;
        refreshLiveCard(cur);
      });
    });

    const uiucSel = card.querySelector("[data-ws-uiuc]");
    if (uiucSel) {
      uiucSel.onchange = () => {
        if (uiucSel.value) applyUiucProfile(uiucSel.value);
        else applyFoilPatch(null, { uiucId: "", presetId: "" }, true);
      };
    }

    const chk = card.querySelector("[data-ws-3dhandles]");
    if (chk) {
      chk.onchange = () => {
        state.handlesEnabled = chk.checked;
        ui.drawBuilder?.();
      };
    }
    const drawBtn = card.querySelector("[data-ws-draw]");
    if (drawBtn) drawBtn.onclick = () => ui.go?.("draw");
  }

  /* ---------------- 3D-ТОЧКИ УПРАВЛЕНИЯ FLYOUT НА КРЫЛЕ ---------------- */
  function computeWing3DHandles(m) {
    const C = VZ.core;
    if (!m?.wing || (!m.wing.leftInstalled && !m.wing.rightInstalled)) return [];
    const g = C.wingGeometry(m);
    const side = m.wing.rightInstalled ? 1 : -1;
    const scale = side > 0 ? (m.wing.rightSpanScale || 1) : (m.wing.leftSpanScale || 1);
    const yTip = side * g.half * scale;
    const zRoot = m.wing.mountZ || 0;
    const zTip = zRoot + Math.abs(yTip) * Math.tan(m.wing.dihedral || 0);
    const xTipLE = g.tipLE.x + g.tipChord * 0.08;

    return [
      {
        id: "tipSpanSweep",
        world: { x: xTipLE, y: yTip, z: zTip },
        color: "#0ea5e9",
        label: `Размах ${Math.round(m.wing.span * 1000)} мм · Стрела ${round(m.wing.sweep * C.R2D, 1)}°`
      },
      {
        id: "rootChord",
        world: { x: g.rootTE.x, y: side * Math.min(0.045, g.half * 0.16), z: zRoot },
        color: "#16a34a",
        label: `Хорда корня ${Math.round(g.rootChord * 1000)} мм`
      },
      {
        id: "tipChord",
        world: { x: g.tipTE.x, y: yTip * 0.96, z: zTip },
        color: "#f59e0b",
        label: `Хорда конца ${Math.round(g.tipChord * 1000)} мм`
      },
      {
        id: "dihedral",
        world: { x: g.tipLE.x + g.tipChord * 0.12, y: yTip * 0.72, z: zRoot + Math.abs(yTip * 0.72) * Math.tan(m.wing.dihedral || 0) + 0.018 },
        color: "#a855f7",
        label: `Угол V ${round(m.wing.dihedral * C.R2D, 1)}°`
      }
    ];
  }

  function draw3DWingHandles(ctx, cam, w, h, m) {
    state.handlesScreen = [];
    const ui = VZ.ui;
    if (!state.handlesEnabled || !ctx || !cam || !ui?.State) return;
    const sel = ui.State.selection;
    if (!["wing", "wingL", "wingR"].includes(sel)) return;
    if (ui.State.editor === "lego") return;
    if (VZ.studioSolid?.hasActiveOverlay?.()) return;

    const R = VZ.render3d;
    const handles = computeWing3DHandles(m);
    ctx.save();
    for (const hd of handles) {
      const sp = R.project(cam, hd.world, w, h);
      if (!sp || sp.x < 12 || sp.x > w - 12 || sp.y < 12 || sp.y > h - 24) continue;
      state.handlesScreen.push({ ...hd, sx: sp.x, sy: sp.y });
      const active = state.dragging3d?.id === hd.id || state.hover3d === hd.id;
      const r = active ? 7.5 : 5.8;

      // Мягкий ореол Flyout-точки
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r + 4, 0, Math.PI * 2);
      ctx.fillStyle = active ? "rgba(14, 165, 233, 0.28)" : "rgba(15, 23, 42, 0.18)";
      ctx.fill();

      // Основной маркер
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      ctx.fillStyle = hd.color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();

      if (active) {
        ctx.font = '600 11px "JetBrains M", ui-monospace, monospace';
        const tw = ctx.measureText(hd.label).width;
        const bx = clamp(sp.x - tw / 2 - 8, 8, w - tw - 24);
        const by = clamp(sp.y - 30, 10, h - 32);
        ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
        ctx.strokeStyle = hd.color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx, by, tw + 16, 21, 6);
        else ctx.rect(bx, by, tw + 16, 21);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#f8fafc";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(hd.label, bx + 8, by + 10.5);
      }
    }
    ctx.restore();
  }

  function wireBuilder3DHandles() {
    if (state.canvasWired || !root.document) return;
    const cv = root.document.getElementById("builder-canvas");
    if (!cv) return;
    state.canvasWired = true;

    const posOf = (e) => {
      const r = cv.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
    };

    cv.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button !== 0 || !state.handlesScreen.length) return;
        const pos = posOf(e);
        let hit = null, best = 14;
        for (const hd of state.handlesScreen) {
          const d = Math.hypot(pos.x - hd.sx, pos.y - hd.sy);
          if (d < best) { best = d; hit = hd; }
        }
        if (!hit) return;
        e.stopPropagation();
        e.preventDefault();
        cv.setPointerCapture?.(e.pointerId);
        state.dragging3d = {
          id: hit.id,
          startX: pos.x,
          startY: pos.y,
          baseModel: JSON.parse(JSON.stringify(VZ.ui.State.model))
        };
      },
      true // capture phase: перехватываем до вращения камеры, только когда попали точно в 3D-ручку
    );

    cv.addEventListener(
      "pointermove",
      (e) => {
        const pos = posOf(e);
        if (!state.dragging3d) {
          let hov = null, best = 14;
          for (const hd of state.handlesScreen) {
            const d = Math.hypot(pos.x - hd.sx, pos.y - hd.sy);
            if (d < best) { best = d; hov = hd.id; }
          }
          if (hov !== state.hover3d) {
            state.hover3d = hov;
            VZ.ui?.drawBuilder?.();
          }
          return;
        }
        e.stopPropagation();
        e.preventDefault();
        const { id, baseModel } = state.dragging3d;
        const dx = pos.x - state.dragging3d.startX;
        const dy = state.dragging3d.startY - pos.y;
        if (Math.hypot(dx, dy) < 2) return;
        const cam = VZ.studio?.camera?.() || VZ.builderStudio?.currentCamera?.();
        const R = VZ.render3d;
        const C = VZ.core;
        const next = JSON.parse(JSON.stringify(baseModel));
        const zPlane = baseModel.wing.mountZ || 0;
        const worldPt = cam && R?.unprojectToPlane
          ? R.unprojectToPlane(cam, pos.x, pos.y, pos.w, pos.h, "z", zPlane)
          : null;

        let applied = false;
        if (worldPt && id !== "dihedral") {
          if (id === "tipSpanSweep") {
            const halfSpan = clamp(Math.abs(worldPt.y), 0.14, 1.25);
            next.wing.span = halfSpan * 2;
            const rootX = next.fuselage.wingStation + (next.wing.xOffset || 0);
            const tipLEx = worldPt.x - next.wing.tipChord * 0.08;
            next.wing.sweep = clamp(Math.atan2(tipLEx - rootX, halfSpan), -20 * C.D2R, 52 * C.D2R);
            applied = true;
          } else if (id === "rootChord") {
            const rootLEx = next.fuselage.wingStation + (next.wing.xOffset || 0);
            next.wing.rootChord = clamp(worldPt.x - rootLEx, 0.04, 0.48);
            applied = true;
          } else if (id === "tipChord") {
            const g0 = C.wingGeometry(baseModel);
            next.wing.tipChord = clamp(worldPt.x - g0.tipLE.x, 0.02, 0.38);
            applied = true;
          }
        }
        if (!applied) {
          if (id === "tipSpanSweep") {
            next.wing.span = clamp(baseModel.wing.span + dx * 0.003, 0.28, 2.4);
            next.wing.sweep = clamp(baseModel.wing.sweep - dy * 0.003, -20 * C.D2R, 52 * C.D2R);
          } else if (id === "rootChord") {
            next.wing.rootChord = clamp(baseModel.wing.rootChord + dx * 0.0015, 0.04, 0.48);
          } else if (id === "tipChord") {
            next.wing.tipChord = clamp(baseModel.wing.tipChord + dx * 0.0015, 0.02, 0.38);
          } else if (id === "dihedral") {
            next.wing.dihedral = clamp((baseModel.wing.dihedral || 0) + dy * 0.0045, -10 * C.D2R, 20 * C.D2R);
          }
        }
        if (id !== "dihedral") delete next.wing.planform;

        try {
          VZ.ui.State.model = C.readModel(next);
          VZ.ui.drawBuilder?.();
        } catch {}
      },
      true
    );

    const endDrag = async (e) => {
      if (!state.dragging3d) return;
      e.stopPropagation();
      const base = state.dragging3d.baseModel;
      state.dragging3d = null;
      const cur = VZ.ui?.State?.model;
      if (base && cur && JSON.stringify(base.wing) !== JSON.stringify(cur.wing)) {
        if (typeof VZ.ui?.applyAssembly === "function") {
          VZ.ui.State.model = base;
          try {
            await VZ.ui.applyAssembly(base, cur);
          } catch {
            VZ.ui.State.model = cur;
            VZ.editor?.remember?.(base);
            VZ.editor?.remember?.(cur);
            VZ.ui?.save?.();
          }
          VZ.ui?.renderAll?.();
        } else {
          VZ.editor?.remember?.(base);
          VZ.editor?.remember?.(cur);
          VZ.ui?.save?.();
          VZ.ui?.renderAll?.();
        }
      }
    };
    cv.addEventListener("pointerup", endDrag, true);
    cv.addEventListener("pointercancel", endDrag, true);
  }

  function init() {
    wireBuilder3DHandles();
  }

  if (root.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init);
    else init();
  }

  VZ.wingShaper = {
    presets: PRESETS,
    state,
    currentFoilParams,
    applyFoilPatch,
    applyPreset,
    applyUiucProfile,
    makeEllipticalPlanform,
    kidExplanation,
    mountInspectorCard,
    refreshLiveCard,
    drawTeardropCanvas,
    computeWing3DHandles,
    draw3DWingHandles,
    init
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
