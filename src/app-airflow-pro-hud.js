/* ============================================================
   ВЗЛЁТ LAB · ПРОФЕССИОНАЛЬНЫЙ HUD АЭРОТРУБЫ (5–11 кл. / ВУЗ)
   Живые векторы сил (L, D, W, T), интерактивная поляра CL(α) и CL(CD),
   эпюра нагрузки по размаху L'(y) и аэродинамическая телеметрия ВУЗ-уровня
   (Re, Mach, q, запас устойчивости SM%, изгибающий момент в корне M_root).
   ============================================================ */
(function (root) {
  "use strict";
  const VZ = (root.VZ = root.VZ || {});

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round = (v, d = 2) => Number(Number(v || 0).toFixed(d));

  const TIERS = [
    { id: "start", label: "5–6 кл.", full: "Старт (5–6 кл.)", desc: "Понятные силы L/D/W и наглядный дым" },
    { id: "engineer", label: "7–9 кл.", full: "Инженер (7–9 кл.)", desc: "Поляра CL(α), профиль и нагрузка на крыло" },
    { id: "uni", label: "10–11 / ВУЗ", full: "Профи (10–11 кл. / ВУЗ)", desc: "Re, Mach, SM%, эпюра Прандтля и M_root" }
  ];

  let activeTier = "engineer";
  let showVectors = true;
  let wired = false;

  /**
   * Вычисляет реальные аэродинамические и прочностные показатели для текущего самолёта.
   */
  function computeUniversityMetrics(model, speedMs, alphaDeg) {
    const C = VZ.core;
    if (!C || !model) return null;
    const rho = C.RHO0 || 1.225;
    const nuAir = 1.48e-5; // кинематическая вязкость воздуха при 15°C, м²/с
    const aSound = 340.3; // скорость звука на уровне моря, м/с
    const g = C.wingGeometry(model);
    const ug = model.upperWing?.installed && C.upperWingGeometry ? C.upperWingGeometry(model) : null;
    const mp = C.massProps(model);
    const v = Math.max(0.5, Number(speedMs) || 12);
    const alpha = Number(alphaDeg) || 4;
    const aero = C.steadyAero(model, v, alpha, rho);
    const aeroUp = C.steadyAero(model, v, alpha + 2, rho);
    const aeroDn = C.steadyAero(model, v, alpha - 2, rho);

    const area = Math.max(1e-5, (g.installedArea || 0) + (ug?.installedArea || 0));
    const span = Math.max(0.05, g.installedSpan || model.wing.span || 0.9);
    const mac = Math.max(0.02, g.mac || model.wing.rootChord || 0.12);
    const ar = (span * span) / area;
    const q = 0.5 * rho * v * v;
    const reynolds = (v * mac) / nuAir;
    const mach = v / aSound;

    // Производная dCL/dAlpha (1/рад) и угол срыва с учётом угла установки, крутки и customFoil
    const dClRad = ((aeroUp.cl - aeroDn.cl) / (4 * Math.PI / 180));
    const foil = C.effectiveAirfoil ? C.effectiveAirfoil(model.wing) : (C.AIRFOILS?.[model.wing.airfoil] || C.AIRFOILS?.classic || { stall: 0.24 });
    const stallDeg = (foil.stall || 0.24) * 180 / Math.PI;
    const wingIncDeg = ((model.wing.incidence || 0) + 0.5 * (model.wing.twist || 0)) * 180 / Math.PI;
    const effAlpha = alpha + wingIncDeg;
    const stallMarginDeg = stallDeg - Math.abs(effAlpha);
    const stalled = Math.abs(effAlpha) >= stallDeg - 0.5 || (alpha > 6 && dClRad < 0.25);

    // Оценка запаса статической устойчивости SM% = (x_NP - x_CG) / MAC * 100
    // Нейтральная точка крыла ~25% MAC + вклад горизонтального оперения Vh * (a_t / a_w) * (1 - dε/dα)
    const wingAC = 0.25;
    let tailBoost = 0;
    if (model.tail?.installed) {
      const sTail = (model.tail.hSpan || 0.24) * (model.tail.hChord || 0.06);
      const lTail = Math.max(0.05, (model.fuselage.tailStation || 0.5) - (model.fuselage.wingStation || 0.2));
      const vh = (sTail * lTail) / (area * mac);
      tailBoost = vh * 0.58; // типовой фактор эффективности оперения с учётом скоса потока
    }
    const npPctMac = (wingAC + tailBoost) * 100;
    const cgPctMac = Number.isFinite(mp.cgPctMac) ? mp.cgPctMac : 28;
    const staticMarginPct = npPctMac - cgPctMac;

    // Эпюра распределения подъёмной силы по размаху L'(y) — 17 станций от -b/2 до +b/2
    const stations = [];
    const liftN = Math.max(0, aero.lift || 0);
    const taper = clamp((model.wing.tipChord || 0.07) / Math.max(0.02, model.wing.rootChord || 0.12), 0.25, 1.2);
    let sumWeight = 0;
    const rawW = [];
    const N = 17;
    for (let i = 0; i < N; i++) {
      const eta = -1 + (2 * i) / (N - 1); // -1..+1
      const absEta = Math.abs(eta);
      const ellip = Math.sqrt(Math.max(0, 1 - eta * eta));
      const chordFactor = 1 - (1 - taper) * absEta;
      // Комбинация эллиптического распределения Прандтля (60%) и местной хорды (40%)
      const sideInstalled = (eta < 0 && model.wing.leftInstalled) || (eta > 0 && model.wing.rightInstalled) || (eta === 0 && (model.wing.leftInstalled || model.wing.rightInstalled));
      const w = sideInstalled ? (0.62 * ellip + 0.38 * chordFactor * Math.sqrt(Math.max(0, 1 - absEta * absEta * 0.85))) : 0;
      rawW.push({ eta, w, ellip: sideInstalled ? ellip : 0 });
      sumWeight += w;
    }
    const dy = span / (N - 1);
    let rootMomentNm = 0;
    for (const st of rawW) {
      const localLoad = sumWeight > 0 ? (liftN * (st.w / sumWeight)) / dy : 0; // Н/м
      const ellipRef = sumWeight > 0 ? (liftN * (st.ellip / (rawW.reduce((s, r) => s + r.ellip, 0) || 1))) / dy : 0;
      stations.push({ eta: st.eta, loadNpm: localLoad, ellipNpm: ellipRef });
      if (st.eta > 0) {
        rootMomentNm += localLoad * dy * (st.eta * span * 0.5);
      }
    }

    const weightN = mp.total * (C.G0 || 9.80665);
    const loadFactor = weightN > 0 ? liftN / weightN : 0;
    const thrustN = model.prop?.installed ? C.propThrust(model.prop, 1) : 0;

    // Точки поляры CL(α) и CD(α) от -6° до +20°
    const polar = [];
    for (let a = -6; a <= 20; a += 2) {
      const r = C.steadyAero(model, v, a, rho);
      polar.push({ alpha: a, cl: r.cl || 0, cd: Math.max(0.005, r.cd || 0.02), ld: r.ld || 0 });
    }

    return {
      v, alpha, rho, q, reynolds, mach, ar, mac, span, area,
      cl: aero.cl || 0,
      cd: aero.cd || 0.02,
      ld: aero.ld || 0,
      liftN,
      dragN: Math.max(0, aero.drag || 0),
      weightN,
      thrustN,
      loadFactor,
      dClRad,
      stallDeg,
      stallMarginDeg,
      stalled,
      cgPctMac,
      npPctMac,
      staticMarginPct,
      rootMomentNm,
      wingLoadingNm2: weightN / area,
      stations,
      polar
    };
  }

  /**
   * Рисует живые понятные векторы аэродинамических сил (L, D, W, T) поверх холста CFD или 3D-трубы.
   */
  function drawForceVectors(ctx, width, height, model, speedMs, alphaDeg, cam) {
    if (!showVectors || !ctx || width < 120 || height < 80 || !model) return;
    const m = computeUniversityMetrics(model, speedMs, alphaDeg);
    if (!m) return;

    let cx = width * 0.34;
    let cy = height * 0.50;
    const maxArm = Math.min(width, height) * 0.27;
    const refForce = Math.max(m.weightN, m.liftN, m.thrustN, 1.5);
    const scaleArm = (f) => clamp((Math.abs(f) / refForce) * maxArm * 0.85, 22, maxArm);

    function arrow(x0, y0, x1, y1, color, label, valueText) {
      const dx = x1 - x0, dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      if (len < 12) return;
      const ux = dx / len, uy = dy / len;
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(8, 14, 20, 0.72)";
      ctx.lineWidth = 5.5;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();

      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();

      const head = 10;
      ctx.beginPath();
      ctx.moveTo(x1 + ux * 3, y1 + uy * 3);
      ctx.lineTo(x1 - ux * head - uy * 5.2, y1 - uy * head + ux * 5.2);
      ctx.lineTo(x1 - ux * head + uy * 5.2, y1 - uy * head - ux * 5.2);
      ctx.closePath();
      ctx.fill();

      // Компактная плашка с величиной силы (разнесена по направлению стрелки, чтобы T и D не перекрывались)
      const txt = label + " " + valueText;
      ctx.font = '650 11.5px "Inter V", system-ui, sans-serif';
      const tw = ctx.measureText(txt).width + 12;
      const isHoriz = Math.abs(ux) > Math.abs(uy);
      const rawLx = isHoriz
        ? (ux < 0 ? x1 - tw - 10 : x1 + 10)
        : (x1 - tw * 0.5);
      const rawLy = isHoriz
        ? (y1 - 10)
        : (uy < 0 ? y1 - 26 : y1 + 8);
      const lx = clamp(rawLx, 8, width - tw - 8);
      const ly = clamp(rawLy, 26, height - 24);
      ctx.fillStyle = "rgba(10, 18, 26, 0.86)";
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(lx, ly, tw, 20, 5) : ctx.rect(lx, ly, tw, 20);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f4f9ff";
      ctx.textBaseline = "middle";
      ctx.fillText(txt, lx + 6, ly + 10.5);
      ctx.restore();
    }

    if (cam && VZ.render3d?.project && VZ.core) {
      const g = VZ.core.wingGeometry(model);
      const origin = {
        x: model.fuselage.wingStation + (model.wing.xOffset || 0) + (g.mac || 0.12) * 0.28,
        y: 0,
        z: model.wing.mountZ || 0
      };
      const p0 = VZ.render3d.project(cam, origin, width, height);
      if (p0) {
        cx = p0.x;
        cy = p0.y;
        const armM = Math.max(0.16, model.fuselage.length * 0.32);
        const lenM = (f) => clamp((Math.abs(f) / refForce) * armM, 0.06, armM * 1.15);
        const projEnd = (dx, dy, dz) => VZ.render3d.project(cam, { x: origin.x + dx, y: origin.y + dy, z: origin.z + dz }, width, height);

        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.strokeStyle = "#0a131c";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();

        const pL = projEnd(0, 0, lenM(m.liftN));
        if (pL) arrow(cx, cy, pL.x, pL.y, m.stalled ? "#f59e0b" : "#22c55e", m.stalled ? "L (срыв!)" : "L подъём", m.liftN.toFixed(1) + " Н");
        const pW = projEnd(0, 0, -lenM(m.weightN));
        if (pW) arrow(cx, cy, pW.x, pW.y, "#60a5fa", "W вес", m.weightN.toFixed(1) + " Н");
        const pD = projEnd(clamp((m.dragN / Math.max(0.2, refForce)) * armM * 2.2, 0.07, armM), 0, 0);
        if (pD) arrow(cx, cy, pD.x, pD.y, "#f87171", "D сопр.", m.dragN.toFixed(2) + " Н");
        if (m.thrustN > 0.05) {
          const pT = projEnd(-lenM(m.thrustN), 0, 0);
          if (pT) arrow(cx, cy, pT.x, pT.y, "#fbbf24", "T тяга", m.thrustN.toFixed(1) + " Н");
        }
        return;
      }
    }

    // Точка приложения сил (центр давления / фокуса)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#0a131c";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    // 1. Подъёмная сила L (вверх — зелёная, при срыве — янтарная)
    const liftLen = scaleArm(m.liftN);
    const liftColor = m.stalled ? "#f59e0b" : "#22c55e";
    arrow(cx, cy, cx, cy - liftLen, liftColor, m.stalled ? "L (срыв!)" : "L подъём", m.liftN.toFixed(1) + " Н");

    // 2. Вес W (вниз — сине-голубая)
    const weightLen = scaleArm(m.weightN);
    arrow(cx, cy, cx, cy + weightLen, "#60a5fa", "W вес", m.weightN.toFixed(1) + " Н");

    // 3. Сопротивление D (вправо по потоку — кораллово-красная)
    const dragLen = clamp((m.dragN / Math.max(0.2, refForce)) * maxArm * 2.2, 26, maxArm * 0.9);
    arrow(cx, cy, cx + dragLen, cy, "#f87171", "D сопр.", m.dragN.toFixed(2) + " Н");

    // 4. Тяга T (влево навстречу потоку — золотая, если стоит мотор)
    if (m.thrustN > 0.05) {
      const thrustLen = scaleArm(m.thrustN);
      arrow(cx, cy, cx - thrustLen, cy, "#fbbf24", "T тяга", m.thrustN.toFixed(1) + " Н");
    }
  }

  function renderPolarSvg(m) {
    const W = 250, H = 104, padL = 28, padR = 10, padT = 10, padB = 20;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const minA = -6, maxA = 20;
    const minCl = -0.5, maxCl = 1.6;
    const sx = (a) => padL + ((a - minA) / (maxA - minA)) * plotW;
    const sy = (cl) => padT + plotH - ((clamp(cl, minCl, maxCl) - minCl) / (maxCl - minCl)) * plotH;

    const pts = m.polar.map((p) => `${sx(p.alpha).toFixed(1)},${sy(p.cl).toFixed(1)}`).join(" ");
    const curX = sx(clamp(m.alpha, minA, maxA)).toFixed(1);
    const curY = sy(m.cl).toFixed(1);
    const zeroY = sy(0).toFixed(1);
    const stallX = sx(clamp(m.stallDeg, minA, maxA)).toFixed(1);

    return (
      `<svg viewBox="0 0 ${W} ${H}" class="pro-hud-svg" role="img" aria-label="Поляра CL от угла атаки">` +
      `<line x1="${padL}" y1="${zeroY}" x2="${W - padR}" y2="${zeroY}" stroke="currentColor" stroke-opacity="0.2" stroke-dasharray="3 3"/>` +
      `<line x1="${stallX}" y1="${padT}" x2="${stallX}" y2="${H - padB}" stroke="#f59e0b" stroke-opacity="0.55" stroke-dasharray="3 2"/>` +
      `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="currentColor" stroke-opacity="0.35"/>` +
      `<line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="currentColor" stroke-opacity="0.35"/>` +
      `<polyline points="${pts}" fill="none" stroke="var(--blue, #195DD8)" stroke-width="2.1" stroke-linejoin="round"/>` +
      `<circle cx="${curX}" cy="${curY}" r="4.5" fill="${m.stalled ? "#f59e0b" : "#22c55e"}" stroke="#ffffff" stroke-width="1.6"/>` +
      `<text x="${padL - 4}" y="${padT + 6}" text-anchor="end" font-size="8.5" fill="currentColor" opacity="0.65">1.6</text>` +
      `<text x="${padL - 4}" y="${Number(zeroY) + 3}" text-anchor="end" font-size="8.5" fill="currentColor" opacity="0.65">0</text>` +
      `<text x="${padL}" y="${H - 5}" font-size="8.5" fill="currentColor" opacity="0.65">-6°</text>` +
      `<text x="${Number(stallX) - 3}" y="${H - padB - 4}" text-anchor="end" font-size="8" font-weight="600" fill="#d97706">срыв ${Math.round(m.stallDeg)}°</text>` +
      `<text x="${W - padR}" y="${H - 5}" text-anchor="end" font-size="8.5" fill="currentColor" opacity="0.65">+20°</text>` +
      `</svg>`
    );
  }

  function renderSpanLoadSvg(m) {
    const W = 250, H = 96, padL = 10, padR = 10, padT = 14, padB = 18;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const maxL = Math.max(0.5, ...m.stations.map((s) => Math.max(s.loadNpm, s.ellipNpm)));
    const sx = (eta) => padL + ((eta + 1) * 0.5) * plotW;
    const sy = (val) => padT + plotH - (val / maxL) * plotH;

    const actualPts = m.stations.map((s) => `${sx(s.eta).toFixed(1)},${sy(s.loadNpm).toFixed(1)}`).join(" ");
    const ellipPts = m.stations.map((s) => `${sx(s.eta).toFixed(1)},${sy(s.ellipNpm).toFixed(1)}`).join(" ");
    const fillPts = `${padL},${padT + plotH} ${actualPts} ${W - padR},${padT + plotH}`;

    return (
      `<svg viewBox="0 0 ${W} ${H}" class="pro-hud-svg" role="img" aria-label="Эпюра подъёмной силы по размаху крыла">` +
      `<polygon points="${fillPts}" fill="var(--blue, #195DD8)" fill-opacity="0.16"/>` +
      `<polyline points="${ellipPts}" fill="none" stroke="currentColor" stroke-opacity="0.35" stroke-width="1.2" stroke-dasharray="4 3"/>` +
      `<polyline points="${actualPts}" fill="none" stroke="var(--blue, #195DD8)" stroke-width="2"/>` +
      `<line x1="${W / 2}" y1="${padT}" x2="${W / 2}" y2="${padT + plotH}" stroke="currentColor" stroke-opacity="0.22" stroke-dasharray="2 2"/>` +
      `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="currentColor" stroke-opacity="0.35"/>` +
      `<text x="${padL}" y="${H - 4}" font-size="8.5" fill="currentColor" opacity="0.65">-b/2</text>` +
      `<text x="${W / 2}" y="${H - 4}" text-anchor="middle" font-size="8.5" fill="currentColor" opacity="0.65">Корень (0)</text>` +
      `<text x="${W - padR}" y="${H - 4}" text-anchor="end" font-size="8.5" fill="currentColor" opacity="0.65">+b/2</text>` +
      `<text x="${W - padR}" y="${padT - 3}" text-anchor="end" font-size="8" fill="currentColor" opacity="0.65">пунктир — эллипс Прандтля</text>` +
      `</svg>`
    );
  }

  function syncTierFromGrade() {
    const grade = VZ.ui?.State?.grade || 7;
    if (!wired) {
      activeTier = grade <= 6 ? "start" : grade <= 8 ? "engineer" : "uni";
    }
  }

  function renderPanel() {
    const doc = root.document;
    if (!doc) return;
    const labside = doc.querySelector("#scr-lab .labside");
    if (!labside) return;
    let host = doc.getElementById("airflow-pro-hud");
    if (!host) {
      host = doc.createElement("section");
      host.id = "airflow-pro-hud";
      host.className = "airflow-pro-hud";
      host.setAttribute("aria-label", "Уровень анализа и инженерные графики");
      const target = labside.querySelector(".airflow-task");
      if (target && target.nextSibling) labside.insertBefore(host, target.nextSibling);
      else labside.prepend(host);
    }

    const model = VZ.ui?.State?.model;
    const speed = Number(doc.getElementById("lab-speed")?.value) || 12;
    const alpha = Number(doc.getElementById("lab-aoa")?.value) || 4;
    const m = computeUniversityMetrics(model, speed, alpha);
    if (!m) return;

    const statusKind = m.stalled ? "warn" : m.liftN >= m.weightN ? "ok" : "info";
    const statusText = m.stalled
      ? "Срыв потока! Уменьши угол атаки"
      : m.liftN >= m.weightN
        ? "Подъёмная сила держит самолёт (" + m.loadFactor.toFixed(1) + " g)"
        : "Нужно больше скорости или угла атаки";

    const smStatus = m.staticMarginPct >= 6 && m.staticMarginPct <= 25 ? "ok" : "warn";

    let html =
      `<div class="pro-hud-tiers" role="group" aria-label="Уровень глубины анализа">` +
      TIERS.map((t) =>
        `<button type="button" data-pro-tier="${t.id}" aria-pressed="${activeTier === t.id}" title="${t.desc}">${t.label}</button>`
      ).join("") +
      `</div>` +
      `<div class="pro-hud-verdict pro-hud-${statusKind}">` +
      `<strong>${statusText}</strong>` +
      `<label class="pro-hud-vec-toggle"><input type="checkbox" id="pro-hud-vectors"${showVectors ? " checked" : ""}> Векторы сил L / D / W / T</label>` +
      `</div>`;

    if (activeTier === "start") {
      html +=
        `<div class="pro-hud-bars">` +
        `<div class="pro-bar"><span>Подъём L</span><b>${m.liftN.toFixed(1)} Н</b><i style="width:${clamp((m.liftN / Math.max(m.weightN * 1.5, 1)) * 100, 6, 100)}%;background:#22c55e"></i></div>` +
        `<div class="pro-bar"><span>Вес W</span><b>${m.weightN.toFixed(1)} Н</b><i style="width:${clamp((m.weightN / Math.max(m.weightN * 1.5, 1)) * 100, 6, 100)}%;background:#60a5fa"></i></div>` +
        `<div class="pro-bar"><span>Сопротивление D</span><b>${m.dragN.toFixed(2)} Н</b><i style="width:${clamp((m.dragN / Math.max(m.weightN * 0.5, 0.3)) * 100, 6, 100)}%;background:#f87171"></i></div>` +
        `</div>`;
    } else {
      html +=
        `<div class="pro-hud-chart-box">` +
        `<div class="pro-hud-chart-head"><span>Поляра крыла CL(α)</span><b>CL = ${m.cl.toFixed(2)} · CD = ${m.cd.toFixed(3)}</b></div>` +
        renderPolarSvg(m) +
        `</div>`;
    }

    if (activeTier === "uni") {
      html +=
        `<div class="pro-hud-chart-box">` +
        `<div class="pro-hud-chart-head"><span>Эпюра нагрузки L'(y)</span><b>M_корня = ${m.rootMomentNm.toFixed(2)} Н·м</b></div>` +
        renderSpanLoadSvg(m) +
        `</div>` +
        `<dl class="pro-hud-grid">` +
        `<div><dt>Число Re</dt><dd>${Math.round(m.reynolds).toLocaleString("ru-RU")}</dd></div>` +
        `<div><dt>Число Маха</dt><dd>${m.mach.toFixed(3)}</dd></div>` +
        `<div><dt>Напор q</dt><dd>${m.q.toFixed(1)} Па</dd></div>` +
        `<div><dt>Удлинение AR</dt><dd>${m.ar.toFixed(2)}</dd></div>` +
        `<div data-status="${smStatus}"><dt>Запас SM%</dt><dd>${m.staticMarginPct.toFixed(1)}%</dd></div>` +
        `<div><dt>dCL/dα</dt><dd>${m.dClRad.toFixed(2)} рад⁻¹</dd></div>` +
        `</dl>`;
    }

    host.innerHTML = html;
    host.querySelectorAll("[data-pro-tier]").forEach((btn) => {
      btn.onclick = () => {
        activeTier = btn.dataset.proTier;
        renderPanel();
      };
    });
    const cb = host.querySelector("#pro-hud-vectors");
    if (cb) {
      cb.onchange = () => {
        showVectors = cb.checked;
        VZ.airflowScene?.redraw?.();
      };
    }
  }

  function wire() {
    const doc = root.document;
    if (!doc || wired) return;
    wired = true;
    syncTierFromGrade();
    for (const id of ["lab-aoa", "lab-speed"]) {
      doc.getElementById(id)?.addEventListener("input", () => renderPanel());
    }
    doc.addEventListener("airflow-cfd-metrics", () => {
      if (doc.getElementById("scr-lab")?.classList.contains("on")) renderPanel();
    });
    // Обновляем при входе на экран трубы
    const observer = new MutationObserver(() => {
      if (doc.getElementById("scr-lab")?.classList.contains("on")) renderPanel();
    });
    const scrLab = doc.getElementById("scr-lab");
    if (scrLab) observer.observe(scrLab, { attributes: true, attributeFilter: ["class"] });
    if (scrLab?.classList.contains("on")) renderPanel();
  }

  if (root.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", wire);
    else wire();
  }

  VZ.airflowProHud = {
    TIERS,
    computeUniversityMetrics,
    drawForceVectors,
    renderPanel,
    setTier(id) { if (TIERS.some((t) => t.id === id)) { activeTier = id; renderPanel(); } },
    getTier: () => activeTier,
    setShowVectors(v) { showVectors = Boolean(v); },
    getShowVectors: () => showVectors
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
