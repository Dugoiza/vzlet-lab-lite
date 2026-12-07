/* ============================================================
   ВЗЛЁТ LAB · БУМАЖНЫЕ САМОЛЁТЫ
   Интерактивная складка, шаблоны А4 1:1, физика RK4 и журнал бросков
   ============================================================ */
(function (root) {
  "use strict";
  root.VZ = root.VZ || {};

  const RHO = 1.225;
  const G = 9.81;
  const DEG = Math.PI / 180;
  const A4_AREA_M2 = 0.210 * 0.297; // 0.06237 м²
  const CLIP_MASS_KG = 0.0005;      // 0.5 г скрепка
  const CLIP_X_FRAC = 0.02;         // скрепка крепится у самого носа
  const LOG_LS_KEY = "vzlet_paper_planes_log_v1";

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const num = (v, fb) => (Number.isFinite(Number(v)) ? Number(v) : fb);

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function planes() {
    return Array.isArray(root.VZ.paperPlanesData) ? root.VZ.paperPlanesData : [];
  }

  function findPlane(id) {
    const list = planes();
    return list.find((p) => p.id === id) || list[0] || null;
  }

  /* ---------------- 1. МАССА И ЦЕНТРОВКА ---------------- */
  function calcMass(gsm, paperClip) {
    const g = clamp(num(gsm, 80), 40, 300);
    const paperMassKg = (A4_AREA_M2 * g) / 1000;
    const clipMassKg = paperClip ? CLIP_MASS_KG : 0;
    const totalMassKg = paperMassKg + clipMassKg;
    return {
      gsm: g,
      areaM2: A4_AREA_M2,
      paperMassKg,
      paperMassG: paperMassKg * 1000,
      clipMassKg,
      clipMassG: clipMassKg * 1000,
      totalMassKg,
      totalMassG: totalMassKg * 1000
    };
  }

  /* ---------------- 2. АЭРОДИНАМИКА МАЛОГО УДЛИНЕНИЯ ---------------- */
  function calcAero(plane, alphaRad) {
    const g = plane.geometry;
    const AR = Math.max(0.3, g.aspectRatio);
    const kv = num(g.kv, 1.6);
    const cd0 = num(g.cd0, 0.032);
    const e = clamp(num(g.oswaldE, 0.74), 0.35, 0.98);
    const stallDeg = num(g.stallDeg, 20);

    const aDeg = alphaRad / DEG;
    const absDeg = Math.abs(aDeg);

    // Линейная подъёмная сила крыла малого удлинения + вихревая добавка Поламуса
    const clAttached = (2 * Math.PI * alphaRad) / (1 + 2 / AR) + kv * Math.sin(alphaRad) ** 2 * Math.cos(alphaRad);
    // Плавный переход через угол срыва для устойчивости RK4
    const wStall = 1 / (1 + Math.exp((absDeg - stallDeg) / 2.5));
    const clPost = 1.15 * Math.sin(2 * alphaRad);
    const cl = wStall * clAttached + (1 - wStall) * clPost;

    const cdInduced = (cl * cl) / (Math.PI * e * AR);
    const cdSep = (1 - wStall) * 1.2 * Math.sin(alphaRad) ** 2;
    const cd = cd0 + cdInduced + cdSep;

    return {
      cl,
      cd,
      ld: cd > 1e-6 ? cl / cd : 0,
      stalled: absDeg > stallDeg
    };
  }

  /* ---------------- 3. БАЛАНСИРОВКА И УСТОЙЧИВОСТЬ ---------------- */
  function calcTrim(plane, params) {
    const p = params || {};
    const g = plane.geometry;
    const mass = calcMass(p.gsm, Boolean(p.paperClip));

    // Сдвиг ЦТ вперёд при установке скрепки на нос
    const xcgFrac = (mass.paperMassKg * g.xcgFrac + mass.clipMassKg * CLIP_X_FRAC) / mass.totalMassKg;
    const xacFrac = g.xacFrac;
    const staticMargin = xacFrac - xcgFrac;

    let stabilityStatus = "устойчив";
    let stabilityTone = "ok";
    if (staticMargin < -0.005) {
      stabilityStatus = "неустойчив";
      stabilityTone = "bad";
    } else if (staticMargin < 0.025) {
      stabilityStatus = "нейтральный";
      stabilityTone = "warn";
    }

    const elevatorDeg = clamp(num(p.elevatorDeg, g.defaultElevatorDeg), -12, 20);
    const a0 = (2 * Math.PI) / (1 + 2 / Math.max(0.3, g.aspectRatio));
    const cm0 = 0.004;
    const cmDe = 0.0045;
    const cmTotal = cm0 + cmDe * elevatorDeg;

    let alphaTrimRad;
    if (staticMargin >= 0.02) {
      alphaTrimRad = clamp(cmTotal / (a0 * staticMargin), -8 * DEG, (g.stallDeg + 8) * DEG);
    } else if (staticMargin >= 0.002) {
      alphaTrimRad = clamp(cmTotal / (a0 * 0.02), -8 * DEG, (g.stallDeg + 10) * DEG);
    } else {
      // При отрицательном запасе устойчивости самолёт задирает нос к срыву
      alphaTrimRad = clamp((g.stallDeg + 8) * DEG, 12 * DEG, 34 * DEG);
    }

    const aero = calcAero(plane, alphaTrimRad);
    const areaM2 = g.wingAreaCm2 * 1e-4;
    const clForSpeed = Math.max(0.08, aero.cl);
    const glideSpeedMs = Math.sqrt((2 * mass.totalMassKg * G) / (RHO * areaM2 * clForSpeed));

    return {
      mass,
      xcgFrac,
      xacFrac,
      staticMargin,
      stabilityStatus,
      stabilityTone,
      elevatorDeg,
      alphaTrimRad,
      alphaTrimDeg: alphaTrimRad / DEG,
      clTrim: aero.cl,
      cdTrim: aero.cd,
      ldTrim: aero.ld,
      glideSpeedMs,
      stalled: aero.stalled
    };
  }

  /* ---------------- 4. ЧИСЛЕННЫЙ ИНТЕГРАТОР RK4 ---------------- */
  function simulateFlight(plane, params) {
    if (!plane) return null;
    const p = params || {};
    const g = plane.geometry;
    const trim = calcTrim(plane, p);

    const m = trim.mass.totalMassKg;
    const S = g.wingAreaCm2 * 1e-4;
    const v0 = clamp(num(p.launchSpeed, g.defaultLaunchSpeedMs), 2, 30);
    const gamma0 = clamp(num(p.launchAngleDeg, g.defaultLaunchAngleDeg), -25, 75) * DEG;
    const z0 = clamp(num(p.launchHeight, 1.6), 0.2, 20);
    const windMs = clamp(num(p.windMs, 0), -10, 10);
    const dt = clamp(num(p.dt, 0.01), 0.0005, 0.05);
    const maxTime = clamp(num(p.maxTime, 45), 5, 120);

    const unstable = trim.staticMargin < 0.002;
    const alphaAt = (t) => {
      if (!unstable) return trim.alphaTrimRad;
      // Неустойчивое раскачивание по тангажу вокруг закритических углов
      return clamp(trim.alphaTrimRad + 6 * DEG * Math.sin(3.4 * t), -6 * DEG, 38 * DEG);
    };

    const deriv = (state, t) => {
      const v = Math.max(0.25, state[2]);
      const gamma = state[3];
      const alpha = alphaAt(t);
      const aero = calcAero(plane, alpha);
      const qS = 0.5 * RHO * v * v * S;
      const lift = qS * aero.cl;
      const drag = qS * aero.cd;

      const dx = v * Math.cos(gamma) + windMs;
      const dz = v * Math.sin(gamma);
      const dv = -drag / m - G * Math.sin(gamma);
      const dgamma = clamp((lift / m - G * Math.cos(gamma)) / v, -20, 20);
      return [dx, dz, dv, dgamma];
    };

    let t = 0;
    let state = [0, z0, v0, gamma0];
    let maxHeightM = z0;
    let maxSpeedMs = v0;
    let stalledEver = trim.stalled;

    const rawPoints = [{
      t: 0,
      x: 0,
      z: z0,
      v: v0,
      gammaDeg: gamma0 / DEG,
      alphaDeg: alphaAt(0) / DEG
    }];

    const maxSteps = Math.ceil(maxTime / dt);
    for (let step = 0; step < maxSteps; step++) {
      const k1 = deriv(state, t);
      const s2 = [state[0] + 0.5 * dt * k1[0], state[1] + 0.5 * dt * k1[1], state[2] + 0.5 * dt * k1[2], state[3] + 0.5 * dt * k1[3]];
      const k2 = deriv(s2, t + 0.5 * dt);
      const s3 = [state[0] + 0.5 * dt * k2[0], state[1] + 0.5 * dt * k2[1], state[2] + 0.5 * dt * k2[2], state[3] + 0.5 * dt * k2[3]];
      const k3 = deriv(s3, t + 0.5 * dt);
      const s4 = [state[0] + dt * k3[0], state[1] + dt * k3[1], state[2] + dt * k3[2], state[3] + dt * k3[3]];
      const k4 = deriv(s4, t + dt);

      const next = [
        state[0] + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
        state[1] + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
        Math.max(0.25, state[2] + (dt / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2])),
        state[3] + (dt / 6) * (k1[3] + 2 * k2[3] + 2 * k3[3] + k4[3])
      ];
      const nextT = t + dt;

      if (next[1] <= 0 && step >= 0) {
        // Линейная интерполяция точного момента касания земли z = 0
        const denom = state[1] - next[1];
        const frac = denom > 1e-9 ? clamp(state[1] / denom, 0, 1) : 1;
        const tLand = t + frac * dt;
        const xLand = state[0] + frac * (next[0] - state[0]);
        const vLand = state[2] + frac * (next[2] - state[2]);
        const gLand = state[3] + frac * (next[3] - state[3]);
        rawPoints.push({
          t: tLand,
          x: xLand,
          z: 0,
          v: vLand,
          gammaDeg: gLand / DEG,
          alphaDeg: alphaAt(tLand) / DEG
        });
        t = tLand;
        state = [xLand, 0, vLand, gLand];
        break;
      }

      state = next;
      t = nextT;
      if (state[1] > maxHeightM) maxHeightM = state[1];
      if (state[2] > maxSpeedMs) maxSpeedMs = state[2];
      const curAlpha = alphaAt(t);
      if (Math.abs(curAlpha / DEG) > g.stallDeg) stalledEver = true;

      rawPoints.push({
        t,
        x: state[0],
        z: state[1],
        v: state[2],
        gammaDeg: state[3] / DEG,
        alphaDeg: curAlpha / DEG
      });
    }

    // Прореживание траектории до ~140 точек для быстрого SVG-рендера без потери касания
    let points = rawPoints;
    if (rawPoints.length > 160) {
      const stride = Math.ceil(rawPoints.length / 150);
      points = rawPoints.filter((_, idx) => idx === 0 || idx === rawPoints.length - 1 || idx % stride === 0);
    }

    return {
      planeId: plane.id,
      planeName: plane.name,
      massG: trim.mass.totalMassG,
      paperMassG: trim.mass.paperMassG,
      clipMassG: trim.mass.clipMassG,
      xcgFrac: trim.xcgFrac,
      xacFrac: trim.xacFrac,
      staticMargin: trim.staticMargin,
      stabilityStatus: trim.stabilityStatus,
      stabilityTone: trim.stabilityTone,
      alphaTrimDeg: trim.alphaTrimDeg,
      clTrim: trim.clTrim,
      cdTrim: trim.cdTrim,
      ldMax: trim.ldTrim,
      glideSpeedMs: trim.glideSpeedMs,
      rangeM: state[0],
      flightTimeS: t,
      maxHeightM,
      maxSpeedMs,
      impactSpeedMs: state[2],
      stalled: stalledEver,
      points
    };
  }

  /* ---------------- 5. SVG-ДИАГРАММА ШАГА СКЛАДКИ ---------------- */
  function arrowPath(a) {
    const [x1, y1] = a.from;
    const [x2, y2] = a.to;
    if (a.ctrl) {
      return `M ${x1} ${y1} Q ${a.ctrl[0]} ${a.ctrl[1]} ${x2} ${y2}`;
    }
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }

  function stepSvg(plane, stepIdx, opts) {
    if (!plane || !plane.steps || !plane.steps.length) return "";
    const idx = clamp(Math.floor(num(stepIdx, 0)), 0, plane.steps.length - 1);
    const step = plane.steps[idx];
    const vb = step.viewBox || [0, 0, 210, 297];
    const pad = 12;
    const vx = vb[0] - pad;
    const vy = vb[1] - pad;
    const vw = vb[2] + pad * 2;
    const vh = vb[3] + pad * 2;
    const board = Boolean(opts && opts.board);
    const idPrefix = "pp-s-" + plane.id + "-" + idx + (board ? "-b" : "");

    const fillColor = (fill) => {
      if (fill === "back") return board ? "#DCE8FF" : "#E6EEFA";
      if (fill === "shade") return board ? "#C4D5F3" : "#D3E0F4";
      return "#FFFFFF";
    };

    let svg = `<svg class="pp-step-svg" viewBox="${vx} ${vy} ${vw} ${vh}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(plane.name)}: шаг ${idx + 1} — ${esc(step.title)}">`;
    svg += `<defs>`;
    svg += `<marker id="${idPrefix}-arr" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#0B0B0C"/></marker>`;
    svg += `<marker id="${idPrefix}-flip" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#E8590C"/></marker>`;
    svg += `</defs>`;

    // Контуры бумаги
    for (const p of step.polys || []) {
      const pts = p.points.map((pt) => pt[0] + "," + pt[1]).join(" ");
      svg += `<polygon points="${pts}" fill="${fillColor(p.fill)}" stroke="#17212B" stroke-width="${board ? 1.8 : 1.3}" stroke-linejoin="round"/>`;
    }

    // Уже сделанные сгибы (бледно-серые ориентиры)
    for (const c of step.creases || []) {
      const dash = c.type === "center" ? ' stroke-dasharray="6 2.5 1.5 2.5"' : ' stroke-dasharray="2 2"';
      svg += `<line x1="${c.x1}" y1="${c.y1}" x2="${c.x2}" y2="${c.y2}" stroke="#8494A4" stroke-width="0.9"${dash}/>`;
    }

    // Активные линии сгиба текущего шага
    for (const f of step.folds || []) {
      const isMountain = f.type === "mountain";
      const color = isMountain ? "#E8590C" : "#1652D8";
      const dash = isMountain ? "7 2.5 1.5 2.5" : "5 3";
      svg += `<line x1="${f.x1}" y1="${f.y1}" x2="${f.x2}" y2="${f.y2}" stroke="${color}" stroke-width="${board ? 2.3 : 1.7}" stroke-dasharray="${dash}" stroke-linecap="round"/>`;
      if (f.label) {
        const lx = (f.x1 + f.x2) / 2;
        const ly = (f.y1 + f.y2) / 2 - 3;
        svg += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" font-family="Inter, sans-serif" font-size="${board ? 7.5 : 6.2}" font-weight="600" fill="${color}" text-anchor="middle">${esc(f.label)}</text>`;
      }
    }

    // Стрелки движения сгиба
    for (const a of step.arrows || []) {
      const isFlip = a.type === "flip";
      const stroke = isFlip ? "#E8590C" : "#0B0B0C";
      const marker = isFlip ? `url(#${idPrefix}-flip)` : `url(#${idPrefix}-arr)`;
      svg += `<path d="${arrowPath(a)}" fill="none" stroke="${stroke}" stroke-width="${board ? 2 : 1.5}" stroke-linecap="round" marker-end="${marker}"/>`;
    }

    svg += `</svg>`;
    return svg;
  }

  /* ---------------- 6. ПЕЧАТНЫЙ ШАБЛОН А4 1:1 ---------------- */
  function templateSvg(plane, opts) {
    if (!plane) return "";
    const gsm = clamp(num(opts && opts.gsm, 80), 40, 300);
    const tpl = plane.template || { lines: [], zones: [], notes: "" };
    const lines = tpl.lines || [];
    const zones = tpl.zones || [];

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297" class="pp-template-svg" role="img" aria-label="Печатный шаблон А4 1:1 для модели ${esc(plane.name)}">`;
    svg += `<rect x="0" y="0" width="210" height="297" fill="#FFFFFF"/>`;
    // Внешняя и внутренняя рамки листа А4
    svg += `<rect x="0.2" y="0.2" width="209.6" height="296.6" fill="none" stroke="#CBD5E1" stroke-width="0.4"/>`;
    svg += `<rect x="5" y="5" width="200" height="287" fill="none" stroke="#94A3B8" stroke-width="0.3" stroke-dasharray="2 2"/>`;

    // Верхний предупреждающий штамп масштаба
    svg += `<rect x="8" y="7" width="194" height="10" fill="#F8FAFC" stroke="#17212B" stroke-width="0.4"/>`;
    svg += `<text x="11" y="13.4" font-family="Inter, sans-serif" font-size="3.7" font-weight="700" fill="#0B0B0C">Печатать в масштабе 100 % без подгонки (отключите «По размеру страницы»)</text>`;
    svg += `<text x="199" y="13.4" font-family="JetBrains Mono, monospace" font-size="3.4" font-weight="600" fill="#1652D8" text-anchor="end">А4 · 210×297 мм · М 1:1</text>`;

    // Линии сгибов развёртки
    lines.forEach((ln, idx) => {
      let color = "#1652D8";
      let dash = "5 2.5";
      let width = 0.7;
      if (ln.type === "mountain") {
        color = "#E8590C";
        dash = "7 2 1.5 2";
        width = 0.75;
      } else if (ln.type === "center") {
        color = "#475569";
        dash = "8 2 1.5 2";
        width = 0.5;
      } else if (ln.type === "cut") {
        color = "#B3261E";
        dash = "2 1.5";
        width = 0.8;
      }
      svg += `<line x1="${ln.x1}" y1="${ln.y1}" x2="${ln.x2}" y2="${ln.y2}" stroke="${color}" stroke-width="${width}" stroke-dasharray="${dash}"/>`;

      if (ln.label) {
        const mx = (ln.x1 + ln.x2) / 2;
        const my = (ln.y1 + ln.y2) / 2;
        const angle = (Math.atan2(ln.y2 - ln.y1, ln.x2 - ln.x1) * 180) / Math.PI;
        const rot = angle > 90 || angle < -90 ? angle + 180 : angle;
        svg += `<g transform="translate(${mx.toFixed(1)},${my.toFixed(1)}) rotate(${rot.toFixed(1)})">`;
        svg += `<rect x="-24" y="-4.6" width="48" height="4.2" fill="#FFFFFF" fill-opacity="0.86"/>`;
        svg += `<text x="0" y="-1.5" font-family="Inter, sans-serif" font-size="2.9" font-weight="600" fill="${color}" text-anchor="middle">${idx + 1}. ${esc(ln.label)}</text>`;
        svg += `</g>`;
      }
    });

    // Подписи зон на листе
    for (const z of zones) {
      const tr = z.rotate ? ` transform="rotate(${z.rotate} ${z.x} ${z.y})"` : "";
      svg += `<text x="${z.x}" y="${z.y}"${tr} font-family="Inter, sans-serif" font-size="3.6" font-weight="600" fill="#556575" text-anchor="middle">${esc(z.text)}</text>`;
    }

    // Нижняя панель: контрольный отрезок 100 мм + легенда + паспорт модели
    svg += `<rect x="8" y="256" width="194" height="33" fill="#FFFFFF" fill-opacity="0.94" stroke="#17212B" stroke-width="0.45"/>`;

    // Контрольный отрезок ровно 100 мм с делениями по 10 мм
    const sx = 13;
    const sy = 271;
    svg += `<g id="control-scale-100mm">`;
    svg += `<text x="${sx}" y="263" font-family="Inter, sans-serif" font-size="3.3" font-weight="700" fill="#0B0B0C">Контрольный отрезок: ровно 100 мм (проверьте линейкой)</text>`;
    svg += `<line x1="${sx}" y1="${sy}" x2="${sx + 100}" y2="${sy}" stroke="#0B0B0C" stroke-width="0.7"/>`;
    for (let mm = 0; mm <= 100; mm += 10) {
      const tickH = mm % 50 === 0 ? 4.2 : 2.6;
      const tx = sx + mm;
      svg += `<line x1="${tx}" y1="${sy - tickH}" x2="${tx}" y2="${sy + 1.2}" stroke="#0B0B0C" stroke-width="${mm % 50 === 0 ? 0.65 : 0.4}"/>`;
      if (mm % 20 === 0 || mm === 50 || mm === 100) {
        svg += `<text x="${tx}" y="${sy + 5.2}" font-family="JetBrains Mono, monospace" font-size="2.8" fill="#0B0B0C" text-anchor="middle">${mm}</text>`;
      }
    }
    svg += `</g>`;

    // Легенда линий сгиба
    svg += `<line x1="13" y1="283" x2="25" y2="283" stroke="#1652D8" stroke-width="0.8" stroke-dasharray="4 2"/>`;
    svg += `<text x="27" y="284" font-family="Inter, sans-serif" font-size="2.9" fill="#1652D8">Долина (на себя)</text>`;
    svg += `<line x1="60" y1="283" x2="72" y2="283" stroke="#E8590C" stroke-width="0.8" stroke-dasharray="6 1.5 1.2 1.5"/>`;
    svg += `<text x="74" y="284" font-family="Inter, sans-serif" font-size="2.9" fill="#E8590C">Гора (от себя)</text>`;

    // Штамп справа
    svg += `<line x1="122" y1="256" x2="122" y2="289" stroke="#17212B" stroke-width="0.4"/>`;
    svg += `<text x="125" y="263" font-family="Inter, sans-serif" font-size="4.0" font-weight="700" fill="#0B0B0C">${esc(plane.name)}</text>`;
    svg += `<text x="125" y="268.5" font-family="Inter, sans-serif" font-size="2.9" fill="#556575">${esc(plane.author)}</text>`;
    svg += `<text x="125" y="274" font-family="JetBrains Mono, monospace" font-size="2.9" fill="#0B0B0C">b=${plane.geometry.spanMm} мм · S=${plane.geometry.wingAreaCm2} см² · AR=${plane.geometry.aspectRatio}</text>`;
    svg += `<text x="125" y="279.5" font-family="JetBrains Mono, monospace" font-size="2.9" fill="#556575">Бумага: ${gsm} г/м² (${calcMass(gsm, false).paperMassG.toFixed(2)} г)</text>`;
    svg += `<text x="125" y="285" font-family="Inter, sans-serif" font-size="2.7" fill="#556575">ВЗЛЁТ LAB · Масштаб 1:1</text>`;

    svg += `</svg>`;
    return svg;
  }

  /* ---------------- 7. ГРАФИК ТРАЕКТОРИЙ И A/B СРАВНЕНИЯ ---------------- */
  const SERIES_COLORS = ["#1652D8", "#E8590C", "#0B6B44"];

  function renderTrajectorySvg(runs) {
    const valid = (runs || []).filter(Boolean);
    const W = 760;
    const H = 310;
    const padL = 52;
    const padR = 24;
    const padT = 22;
    const padB = 38;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    let maxX = 10;
    let maxZ = 3.5;
    for (const r of valid) {
      for (const pt of r.points || []) {
        if (pt.x > maxX) maxX = pt.x;
        if (pt.z > maxZ) maxZ = pt.z;
      }
    }
    maxX = Math.ceil((maxX * 1.08) / 5) * 5;
    maxZ = Math.max(2, Math.ceil((maxZ * 1.15) * 2) / 2);

    const sx = (x) => padL + (x / maxX) * plotW;
    const sy = (z) => padT + plotH - (z / maxZ) * plotH;

    let svg = `<svg class="pp-traj-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="График траектории полёта и A/B сравнения">`;
    svg += `<rect x="0" y="0" width="${W}" height="${H}" fill="#FFFFFF"/>`;

    // Сетка X
    const xSteps = 6;
    for (let i = 0; i <= xSteps; i++) {
      const xv = (maxX * i) / xSteps;
      const px = sx(xv);
      svg += `<line x1="${px.toFixed(1)}" y1="${padT}" x2="${px.toFixed(1)}" y2="${padT + plotH}" stroke="#E6E8E2" stroke-width="1"/>`;
      svg += `<text x="${px.toFixed(1)}" y="${H - 15}" font-family="JetBrains Mono, monospace" font-size="11" fill="#53534E" text-anchor="middle">${xv.toFixed(0)} м</text>`;
    }

    // Сетка Z
    const zSteps = 4;
    for (let i = 0; i <= zSteps; i++) {
      const zv = (maxZ * i) / zSteps;
      const py = sy(zv);
      svg += `<line x1="${padL}" y1="${py.toFixed(1)}" x2="${W - padR}" y2="${py.toFixed(1)}" stroke="${i === 0 ? "#0B0B0C" : "#E6E8E2"}" stroke-width="${i === 0 ? 1.5 : 1}"/>`;
      svg += `<text x="${padL - 8}" y="${(py + 4).toFixed(1)}" font-family="JetBrains Mono, monospace" font-size="11" fill="#53534E" text-anchor="end">${zv.toFixed(1)}</text>`;
    }

    svg += `<text x="${padL + 4}" y="${padT - 7}" font-family="Inter, sans-serif" font-size="11" fill="#53534E">Высота z, м</text>`;
    svg += `<text x="${W - padR}" y="${H - 3}" font-family="Inter, sans-serif" font-size="11" fill="#53534E" text-anchor="end">Дальность x, м</text>`;

    // Линии траекторий
    valid.forEach((run, idx) => {
      const color = SERIES_COLORS[idx % SERIES_COLORS.length];
      const dash = idx === 0 ? "" : idx === 1 ? ' stroke-dasharray="7 4"' : ' stroke-dasharray="2.5 3"';
      const d = (run.points || [])
        .map((pt, i) => `${i === 0 ? "M" : "L"} ${sx(pt.x).toFixed(1)} ${sy(pt.z).toFixed(1)}`)
        .join(" ");
      if (d) {
        svg += `<path d="${d}" fill="none" stroke="${color}" stroke-width="${idx === 0 ? 2.6 : 2.1}"${dash} stroke-linecap="round"/>`;
      }
      const last = run.points && run.points[run.points.length - 1];
      if (last) {
        const lx = sx(last.x);
        const ly = sy(last.z);
        svg += `<circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="4.5" fill="${color}" stroke="#FFFFFF" stroke-width="1.5"/>`;
        const labelX = clamp(lx, padL + 34, W - padR - 36);
        const labelY = sy(0) - 10 - idx * 14;
        svg += `<rect x="${(labelX - 30).toFixed(1)}" y="${(labelY - 10).toFixed(1)}" width="60" height="13" rx="2" fill="#FFFFFF" fill-opacity="0.9" stroke="${color}" stroke-width="0.7"/>`;
        svg += `<text x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700" fill="${color}" text-anchor="middle">${run.rangeM.toFixed(1)} м</text>`;
      }
    });

    svg += `</svg>`;
    return svg;
  }

  /* ---------------- 8. ЖУРНАЛ РЕАЛЬНЫХ БРОСКОВ И АНАЛИЗ ---------------- */
  function getStorage() {
    try {
      return root.localStorage || null;
    } catch {
      return null;
    }
  }

  function loadLog() {
    try {
      const ls = getStorage();
      if (!ls) return [];
      const raw = ls.getItem(LOG_LS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveLog(entries) {
    try {
      const ls = getStorage();
      if (!ls) return false;
      ls.setItem(LOG_LS_KEY, JSON.stringify((entries || []).slice(0, 100)));
      return true;
    } catch {
      return false;
    }
  }

  function analyzeRealThrow(entry, simResult) {
    if (!entry || !simResult) {
      return { diffM: 0, diffPct: 0, timeDiffS: null, verdict: "Нет данных для расчёта", reasons: [] };
    }
    const factM = num(entry.actualRangeM, 0);
    const calcM = simResult.rangeM;
    const diffM = factM - calcM;
    const diffPct = calcM > 0.01 ? (diffM / calcM) * 100 : 0;
    const timeDiffS = Number.isFinite(Number(entry.actualTimeS)) && Number(entry.actualTimeS) > 0
      ? Number(entry.actualTimeS) - simResult.flightTimeS
      : null;

    const reasons = [];
    let verdict = "Близко к расчёту (отклонение до 15 %)";

    if (diffPct < -15) {
      verdict = "Фактическая дальность меньше расчётной";
      reasons.push("Неточность броска: скорость или угол вылета могли быть ниже расчётных.");
      reasons.push("Асимметрия крыльев или скручивание фюзеляжа уводят самолёт в вираж и сокращают дистанцию по прямой.");
      reasons.push("Недогнутый или помятый нос уменьшает запас устойчивости или увеличивает сопротивление C_D0.");
      if (entry.condition === "улица") {
        reasons.push("Встречный или боковой порыв ветра на улице сбивает лёгкую модель.");
      }
    } else if (diffPct > 15) {
      verdict = "Модель улетела дальше расчёта";
      reasons.push("Бросок получился сильнее заданной скорости или под более выгодным углом.");
      reasons.push("В помещении или на улице мог помочь тёплый восходящий поток или попутный сквозняк.");
      reasons.push("Удачная подкрутка кромок (лёгкий изгиб крыла вверх) повысила реальное качество L/D.");
    } else {
      reasons.push("Геометрия сгибов, центровка и параметры броска хорошо совпали с математической моделью.");
      reasons.push("Небольшое расхождение объясняется точностью сгиба по кромкам и микропотоками воздуха.");
    }

    return { diffM, diffPct, timeDiffS, verdict, reasons };
  }

  /* ---------------- 9. ИНТЕРФЕЙС ЭКРАНА ---------------- */
  const STATE = {
    wired: false,
    planeId: "classic-dart",
    compareB: "wide-glider",
    compareC: "suzanne",
    category: "all",
    tab: "fold",
    stepIdx: 0,
    boardMode: false,
    gsm: 80,
    paperClip: false,
    elevatorDeg: 2,
    launchSpeed: 11,
    launchAngleDeg: 10,
    launchHeight: 1.6,
    windMs: 0,
    log: []
  };

  function iconSvg(pathD, size) {
    const s = size || 16;
    return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${pathD}</svg>`;
  }

  const ICONS = {
    prev: '<path d="M15 18l-6-6 6-6"/>',
    next: '<path d="M9 18l6-6-6-6"/>',
    board: '<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M8 20h8M12 16v4"/>',
    print: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    download: '<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    flight: '<path d="M2 12l20-8-8 20-3-9-9-3z"/>',
    template: '<rect x="5" y="2" width="14" height="20" rx="1"/><path d="M9 6h6M9 10h6M9 14h4"/>',
    clip: '<path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
    ext: '<path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>'
  };

  function difficultyDots(level) {
    let out = '<span class="pp-diff" aria-label="Сложность ' + level + ' из 3">';
    for (let i = 1; i <= 3; i++) {
      out += `<svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><circle cx="4" cy="4" r="3.2" fill="${i <= level ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.2"/></svg>`;
    }
    return out + "</span>";
  }

  function selectPlane(id, syncDefaults) {
    const plane = findPlane(id);
    if (!plane) return;
    STATE.planeId = plane.id;
    STATE.stepIdx = 0;
    if (syncDefaults !== false) {
      STATE.elevatorDeg = plane.geometry.defaultElevatorDeg;
      STATE.launchSpeed = plane.geometry.defaultLaunchSpeedMs;
      STATE.launchAngleDeg = plane.geometry.defaultLaunchAngleDeg;
    }
  }

  function currentParams() {
    return {
      gsm: STATE.gsm,
      paperClip: STATE.paperClip,
      elevatorDeg: STATE.elevatorDeg,
      launchSpeed: STATE.launchSpeed,
      launchAngleDeg: STATE.launchAngleDeg,
      launchHeight: STATE.launchHeight,
      windMs: STATE.windMs
    };
  }

  function renderFoldTab(plane) {
    const list = planes();
    const filtered = STATE.category === "all"
      ? list
      : list.filter((p) => p.category === STATE.category);
    const steps = plane.steps || [];
    const idx = clamp(STATE.stepIdx, 0, Math.max(0, steps.length - 1));
    STATE.stepIdx = idx;
    const step = steps[idx] || { title: "", text: "" };
    const g = plane.geometry;
    const trim = calcTrim(plane, currentParams());

    const catButtons = [
      ["all", "Все (" + list.length + ")"],
      ["Дальность", "Дальность"],
      ["Парение", "Парение"],
      ["Точность и трюки", "Точность и трюки"]
    ].map(([id, label]) => `<button type="button" class="pp-cat-btn" data-cat="${esc(id)}" aria-pressed="${STATE.category === id}">${esc(label)}</button>`).join("");

    const modelListHtml = filtered.map((p) => {
      const active = p.id === plane.id;
      return `<button type="button" class="pp-model-row" data-plane="${esc(p.id)}" aria-pressed="${active}">
        <span class="pp-model-top">
          <strong>${esc(p.name)}</strong>
          ${difficultyDots(p.difficulty)}
        </span>
        <span class="pp-model-meta">${esc(p.wingType)} · AR ${p.geometry.aspectRatio} · ${esc(p.gradeRange)}</span>
      </button>`;
    }).join("");

    const stepDots = steps.map((s, i) =>
      `<button type="button" class="pp-step-dot" data-step="${i}" aria-pressed="${i === idx}" aria-label="Шаг ${i + 1}: ${esc(s.title)}">${i + 1}</button>`
    ).join("");

    const boardClass = STATE.boardMode ? " pp-board-active" : "";

    return `
      <div class="pp-fold-layout">
        <aside class="pp-catalog" aria-label="Каталог моделей">
          <div class="pp-cats" role="group" aria-label="Фильтр по назначению">${catButtons}</div>
          <div class="pp-model-list scroll">${modelListHtml}</div>
        </aside>

        <section class="pp-stage-col${boardClass}" aria-label="Интерактивная складка">
          <div class="pp-plane-head">
            <div>
              <h2>${esc(plane.name)}</h2>
              <p class="pp-plane-sub">${esc(plane.author)} · ${esc(plane.history)}</p>
              <a class="pp-source-link" href="${esc(plane.sourceUrl)}" target="_blank" rel="noopener noreferrer">
                Источник: ${esc(plane.sourceLabel)} ${iconSvg(ICONS.ext, 13)}
              </a>
            </div>
            <div class="pp-head-actions">
              <button type="button" class="btn btn-ghost btn-sm" id="pp-board-toggle" aria-pressed="${STATE.boardMode}">
                ${iconSvg(ICONS.board, 15)} ${STATE.boardMode ? "Закрыть режим доски" : "Режим доски"}
              </button>
            </div>
          </div>

          <div class="pp-fold-player">
            <div class="pp-fold-canvas">
              ${stepSvg(plane, idx, { board: STATE.boardMode })}
            </div>
            <div class="pp-fold-legend" aria-label="Условные обозначения линий сгиба">
              <span><i class="pp-leg-valley"></i> Синий штрих — сгиб «долина» (на себя)</span>
              <span><i class="pp-leg-mountain"></i> Оранжевый штрихпунктир — сгиб «гора» (от себя)</span>
              <span><i class="pp-leg-arrow"></i> Стрелка — направление движения</span>
            </div>
            <div class="pp-step-bar">
              <button type="button" class="btn btn-ghost" id="pp-step-prev" ${idx === 0 ? "disabled" : ""}>
                ${iconSvg(ICONS.prev, 16)} Назад
              </button>
              <div class="pp-step-center">
                <div class="pp-step-count">Шаг ${idx + 1} из ${steps.length} · ${esc(step.title)}</div>
                <div class="pp-step-dots" role="group" aria-label="Переход по шагам">${stepDots}</div>
              </div>
              <button type="button" class="btn btn-primary" id="pp-step-next" ${idx >= steps.length - 1 ? "disabled" : ""}>
                Вперёд ${iconSvg(ICONS.next, 16)}
              </button>
            </div>
            <p class="pp-step-text">${esc(step.text)}</p>
            <p class="pp-key-hint">Клавиши ← и → листают шаги${STATE.boardMode ? " · Esc закрывает режим доски" : ""}</p>
          </div>

          <div class="pp-passport">
            <div class="pp-passport-grid">
              <div><span>Размах b</span><strong>${g.spanMm} мм</strong></div>
              <div><span>Средняя хорда c</span><strong>${g.meanChordMm} мм</strong></div>
              <div><span>Площадь S</span><strong>${g.wingAreaCm2} см²</strong></div>
              <div><span>Удлинение AR</span><strong>${g.aspectRatio}</strong></div>
              <div><span>Стреловидность</span><strong>${g.sweepDeg}°</strong></div>
              <div><span>ЦТ / фокус (САХ)</span><strong>${Math.round(trim.xcgFrac * 100)}% / ${Math.round(trim.xacFrac * 100)}%</strong></div>
            </div>
            <p class="pp-aero-note"><strong>Аэродинамика:</strong> ${esc(plane.aeroNote)} <strong>Запуск:</strong> ${esc(plane.throwTip)}</p>
            <div class="pp-passport-actions">
              <button type="button" class="btn btn-primary" data-pp-go="flight">${iconSvg(ICONS.flight, 15)} Проверить в полёте и A/B</button>
              <button type="button" class="btn btn-ghost" data-pp-go="template">${iconSvg(ICONS.template, 15)} Открыть шаблон А4 1:1</button>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  function renderFlightTab(plane) {
    const list = planes();
    const params = currentParams();
    const planeB = STATE.compareB && STATE.compareB !== "none" ? findPlane(STATE.compareB) : null;
    const planeC = STATE.compareC && STATE.compareC !== "none" ? findPlane(STATE.compareC) : null;

    const runA = simulateFlight(plane, params);
    const runB = planeB && planeB.id !== plane.id ? simulateFlight(planeB, params) : null;
    const runC = planeC && planeC.id !== plane.id && (!runB || planeC.id !== planeB.id) ? simulateFlight(planeC, params) : null;
    const runs = [runA, runB, runC].filter(Boolean);

    const optList = (selected, includeNone) => {
      let html = includeNone ? `<option value="none"${selected === "none" ? " selected" : ""}>Не выбрано</option>` : "";
      html += list.map((p) => `<option value="${esc(p.id)}"${p.id === selected ? " selected" : ""}>${esc(p.name)}</option>`).join("");
      return html;
    };

    const tableRows = runs.map((r, i) => {
      const m = findPlane(r.planeId);
      const color = SERIES_COLORS[i % SERIES_COLORS.length];
      return `<tr>
        <td><span class="pp-swatch" style="background:${color}"></span>${esc(r.planeName)}</td>
        <td>${r.massG.toFixed(2)} г</td>
        <td>${m.geometry.aspectRatio}</td>
        <td>${(r.staticMargin * 100).toFixed(1)}% (${esc(r.stabilityStatus)})</td>
        <td>${r.ldMax.toFixed(2)}</td>
        <td><strong>${r.rangeM.toFixed(1)} м</strong></td>
        <td>${r.flightTimeS.toFixed(2)} с</td>
      </tr>`;
    }).join("");

    const stabBadgeTone = runA.stabilityTone;

    return `
      <div class="pp-flight-layout">
        <div class="pp-flight-main">
          <div class="pp-hud" aria-label="Показатели выбранной модели">
            <div class="pp-hud-cell"><span>Дальность</span><strong>${runA.rangeM.toFixed(1)} м</strong></div>
            <div class="pp-hud-cell"><span>Время в воздухе</span><strong>${runA.flightTimeS.toFixed(2)} с</strong></div>
            <div class="pp-hud-cell"><span>Макс. высота</span><strong>${runA.maxHeightM.toFixed(2)} м</strong></div>
            <div class="pp-hud-cell"><span>Качество L/D</span><strong>${runA.ldMax.toFixed(2)}</strong></div>
            <div class="pp-hud-cell"><span>Масса листа + скрепки</span><strong>${runA.massG.toFixed(2)} г</strong></div>
            <div class="pp-hud-cell"><span>Центровка / запас</span><strong class="pp-tone-${stabBadgeTone}">${(runA.staticMargin * 100).toFixed(1)}% · ${esc(runA.stabilityStatus)}</strong></div>
          </div>

          <div class="pp-chart-card">
            <div class="pp-chart-head">
              <strong>Траектория полёта и A/B сравнение (RK4, Δt = 0,01 с)</strong>
              <div class="pp-legend">
                ${runs.map((r, i) => `<span><i style="background:${SERIES_COLORS[i % SERIES_COLORS.length]}"></i>${esc(r.planeName)} (${r.rangeM.toFixed(1)} м)</span>`).join("")}
              </div>
            </div>
            <div class="pp-chart-wrap">${renderTrajectorySvg(runs)}</div>
          </div>

          <div class="pp-compare-wrap">
            <table class="pp-compare-table">
              <caption>Сравнение моделей при одинаковых условиях броска (V₀ = ${STATE.launchSpeed.toFixed(1)} м/с, θ = ${STATE.launchAngleDeg}°, h₀ = ${STATE.launchHeight.toFixed(1)} м)</caption>
              <thead>
                <tr>
                  <th>Модель</th><th>Масса</th><th>AR</th><th>Запас устойчивости</th><th>L/D</th><th>Дальность</th><th>Время</th>
                </tr>
              </thead>
              <tbody>${tableRows}</tbody>
            </table>
          </div>

          <details class="pp-formulas">
            <summary>Шпаргалка с формулами для 8–9 классов (аэродинамика пластины и RK4)</summary>
            <div class="pp-formulas-body">
              <p><b>1. Масса и центровка:</b> лист А4 (0,210 × 0,297 м = 0,06237 м²) при плотности <i>gsm</i> имеет массу <code>m = 0,06237 · gsm</code> (г). Скрепка (+0,5 г) у носа сдвигает центр тяжести вперёд: <code>x_cg = (m_бум · x_cg0 + 0,5 · 0,02) / m_общ</code>.</p>
              <p><b>2. Запас устойчивости:</b> <code>SM = (x_ac − x_cg) / c</code>. Устойчивый полёт при <code>SM ≥ 2,5 %</code>. Отгиб задней кромки <code>δ_e</code> вверх балансирует модель на углу атаки <code>α_trim ≈ (C_m0 + C_mδ · δ_e) / (a₀ · SM)</code>.</p>
              <p><b>3. Подъёмная сила и сопротивление пластины малого AR:</b> <code>C_L = 2π·α / (1 + 2/AR) + K_v·sin²α·cosα</code> (с плавным срывом за <code>α_stall</code>), <code>C_D = C_D0 + C_L² / (π·e·AR)</code>.</p>
              <p><b>4. Уравнения движения (RK4, Δt = 0,01 с):</b> <code>dx/dt = V·cosγ + W</code>, <code>dz/dt = V·sinγ</code>, <code>dV/dt = −D/m − g·sinγ</code>, <code>dγ/dt = (L/m − g·cosγ) / V</code> до касания <code>z = 0</code>.</p>
            </div>
          </details>
        </div>

        <aside class="pp-flight-controls" aria-label="Параметры расчёта и A/B сравнения">
          <div class="pp-ctrl-group">
            <h3>Сравнение моделей A/B/C</h3>
            <label>Модель A (основная)
              <select id="pp-sel-a">${optList(plane.id, false)}</select>
            </label>
            <label>Модель B (сравнение)
              <select id="pp-sel-b">${optList(STATE.compareB, true)}</select>
            </label>
            <label>Модель C (сравнение)
              <select id="pp-sel-c">${optList(STATE.compareC, true)}</select>
            </label>
          </div>

          <div class="pp-ctrl-group">
            <h3>Бумага и балансировка</h3>
            <div class="field">
              <div class="field-top"><label for="pp-gsm">Плотность бумаги</label><output id="pp-gsm-o">${STATE.gsm}<small> г/м²</small></output></div>
              <input id="pp-gsm" type="range" min="60" max="160" step="5" value="${STATE.gsm}">
              <div class="pp-presets">
                ${[70, 80, 100, 120].map((g) => `<button type="button" class="btn btn-ghost btn-sm" data-gsm="${g}" aria-pressed="${STATE.gsm === g}">${g} г/м²</button>`).join("")}
              </div>
            </div>

            <div class="switch">
              <span>${iconSvg(ICONS.clip, 14)} Скрепка на нос (+0,5 г)</span>
              <button type="button" class="tgl" id="pp-clip" aria-pressed="${STATE.paperClip}" aria-label="Скрепка на нос"></button>
            </div>

            <div class="field">
              <div class="field-top"><label for="pp-elev">Рули высоты (задняя кромка)</label><output id="pp-elev-o">${STATE.elevatorDeg.toFixed(1)}<small>°</small></output></div>
              <input id="pp-elev" type="range" min="-6" max="14" step="0.5" value="${STATE.elevatorDeg}">
            </div>
          </div>

          <div class="pp-ctrl-group">
            <h3>Параметры броска</h3>
            <div class="field">
              <div class="field-top"><label for="pp-v0">Скорость броска</label><output id="pp-v0-o">${STATE.launchSpeed.toFixed(1)}<small> м/с</small></output></div>
              <input id="pp-v0" type="range" min="4" max="22" step="0.5" value="${STATE.launchSpeed}">
            </div>
            <div class="field">
              <div class="field-top"><label for="pp-ang">Угол броска</label><output id="pp-ang-o">${STATE.launchAngleDeg}<small>°</small></output></div>
              <input id="pp-ang" type="range" min="-10" max="60" step="1" value="${STATE.launchAngleDeg}">
            </div>
            <div class="field">
              <div class="field-top"><label for="pp-h0">Высота старта</label><output id="pp-h0-o">${STATE.launchHeight.toFixed(1)}<small> м</small></output></div>
              <input id="pp-h0" type="range" min="0.5" max="5.0" step="0.1" value="${STATE.launchHeight}">
            </div>
            <div class="field">
              <div class="field-top"><label for="pp-wind">Ветер (+ попутный / − встречный)</label><output id="pp-wind-o">${STATE.windMs.toFixed(1)}<small> м/с</small></output></div>
              <input id="pp-wind" type="range" min="-4" max="4" step="0.5" value="${STATE.windMs}">
            </div>
            <button type="button" class="btn btn-ghost btn-sm" id="pp-reset-params">Сбросить под штатный бросок модели</button>
          </div>
        </aside>
      </div>
    `;
  }

  function renderTemplateTab(plane) {
    const list = planes();
    const opts = list.map((p) => `<option value="${esc(p.id)}"${p.id === plane.id ? " selected" : ""}>${esc(p.name)}</option>`).join("");
    const svg = templateSvg(plane, { gsm: STATE.gsm });
    return `
      <div class="pp-template-layout">
        <div class="pp-template-bar">
          <label>Модель для печати
            <select id="pp-tpl-plane">${opts}</select>
          </label>
          <div class="pp-template-actions">
            <button type="button" class="btn btn-primary" id="pp-print-a4">${iconSvg(ICONS.print, 16)} Печать А4 (1:1)</button>
            <button type="button" class="btn btn-ghost" id="pp-download-svg">${iconSvg(ICONS.download, 16)} Скачать SVG</button>
          </div>
        </div>
        <div class="pp-template-notice">
          <strong>Проверка масштаба после печати:</strong> приложите обычную линейку к контрольному отрезку внизу листа — он должен быть ровно <strong>100 мм</strong>. В настройках печати отключите «По размеру страницы» и выберите «Реальный размер / 100 %».
        </div>
        <div class="pp-template-sheet-wrap scroll">
          <div class="pp-template-sheet">${svg}</div>
        </div>
      </div>
    `;
  }

  function renderLogTab(plane) {
    const list = planes();
    const entries = STATE.log;
    const opts = list.map((p) => `<option value="${esc(p.id)}"${p.id === plane.id ? " selected" : ""}>${esc(p.name)}</option>`).join("");

    const rowsHtml = entries.length
      ? entries.map((e, i) => {
          const m = findPlane(e.modelId);
          const sim = simulateFlight(m, {
            gsm: e.gsm,
            paperClip: e.paperClip,
            elevatorDeg: m.geometry.defaultElevatorDeg,
            launchSpeed: STATE.launchSpeed,
            launchAngleDeg: STATE.launchAngleDeg,
            launchHeight: STATE.launchHeight,
            windMs: STATE.windMs
          });
          const analysis = analyzeRealThrow(e, sim);
          const sign = analysis.diffM >= 0 ? "+" : "";
          return `
            <article class="pp-log-item">
              <div class="pp-log-top">
                <div>
                  <strong>${esc(m.name)}</strong>
                  <span class="pp-log-meta">${e.gsm} г/м² · ${e.paperClip ? "со скрепкой +0,5 г" : "без скрепки"} · ${esc(e.condition)}</span>
                </div>
                <button type="button" class="btn btn-quiet btn-sm" data-del-log="${i}" aria-label="Удалить запись">${iconSvg(ICONS.trash, 15)}</button>
              </div>
              <div class="pp-log-compare">
                <div><span>Факт</span><strong>${Number(e.actualRangeM).toFixed(1)} м</strong>${e.actualTimeS ? `<small>${Number(e.actualTimeS).toFixed(2)} с</small>` : ""}</div>
                <div><span>Расчёт</span><strong>${sim.rangeM.toFixed(1)} м</strong><small>${sim.flightTimeS.toFixed(2)} с</small></div>
                <div><span>Разница</span><strong>${sign}${analysis.diffM.toFixed(1)} м</strong><small>${sign}${analysis.diffPct.toFixed(0)} %</small></div>
              </div>
              <p class="pp-log-verdict"><strong>${esc(analysis.verdict)}.</strong> ${esc(analysis.reasons[0] || "")}</p>
              ${e.note ? `<p class="pp-log-note">Заметка: ${esc(e.note)}</p>` : ""}
            </article>
          `;
        }).join("")
      : `<div class="pp-empty">Пока нет записей бросков. Сложите самолёт по инструкции, запустите его в коридоре или зале и запишите измеренную рулеткой дальность — программа сравнит факт с расчётом RK4.</div>`;

    return `
      <div class="pp-log-layout">
        <form class="pp-log-form" id="pp-log-form">
          <h2>Записать реальный бросок</h2>
          <label>Модель самолёта
            <select name="modelId">${opts}</select>
          </label>
          <div class="pp-log-grid2">
            <label>Плотность бумаги, г/м²
              <input name="gsm" type="number" min="40" max="250" step="5" value="${STATE.gsm}" required>
            </label>
            <label>Условия запуска
              <select name="condition">
                <option value="зал / коридор">Зал / коридор (штиль)</option>
                <option value="улица">Улица (возможен ветер)</option>
              </select>
            </label>
          </div>
          <div class="pp-log-grid2">
            <label>Фактическая дальность, м
              <input name="actualRangeM" type="number" min="0.1" max="150" step="0.1" placeholder="Например, 14.5" required>
            </label>
            <label>Время в воздухе, с (необяз.)
              <input name="actualTimeS" type="number" min="0.1" max="60" step="0.1" placeholder="Например, 2.8">
            </label>
          </div>
          <label class="pp-check-inline">
            <input type="checkbox" name="paperClip" ${STATE.paperClip ? "checked" : ""}>
            <span>Установлена скрепка на нос (+0,5 г)</span>
          </label>
          <label>Наблюдения и заметка
            <textarea name="note" rows="2" placeholder="Например: ушёл чуть вправо, после отгиба кромки спланировал ровнее"></textarea>
          </label>
          <button type="submit" class="btn btn-primary">Добавить в журнал</button>
        </form>

        <section class="pp-log-list-col" aria-label="Сравнение Факт и Расчёт">
          <div class="pp-log-list-head">
            <h2>Факт vs Расчёт (${entries.length})</h2>
            ${entries.length ? `<button type="button" class="btn btn-ghost btn-sm" id="pp-log-clear">Очистить журнал</button>` : ""}
          </div>
          <div class="pp-log-items">${rowsHtml}</div>
        </section>
      </div>
    `;
  }

  function render() {
    const doc = root.document;
    if (!doc) return;
    const host = doc.getElementById("scr-paper-planes");
    if (!host) return;
    const plane = findPlane(STATE.planeId);
    if (!plane) return;

    const tabs = [
      ["fold", "Выбор и складка"],
      ["flight", "Проверка полёта и A/B"],
      ["template", "Шаблон А4 1:1"],
      ["log", "Журнал бросков"]
    ].map(([id, label]) =>
      `<button type="button" role="tab" class="pp-tab" data-pp-tab="${id}" aria-selected="${STATE.tab === id}">${esc(label)}</button>`
    ).join("");

    let bodyHtml = "";
    if (STATE.tab === "fold") bodyHtml = renderFoldTab(plane);
    else if (STATE.tab === "flight") bodyHtml = renderFlightTab(plane);
    else if (STATE.tab === "template") bodyHtml = renderTemplateTab(plane);
    else bodyHtml = renderLogTab(plane);

    host.innerHTML = `
      <div class="pp-page scroll">
        <header class="pp-header">
          <div class="pp-header-title">
            <h1>Бумажные самолёты</h1>
            <p>Сборка из листа А4 (210 × 297 мм), печатный шаблон 1:1 и физика полёта</p>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <nav class="pp-tabs" role="tablist" aria-label="Разделы бумажных самолётов">${tabs}</nav>
            <button type="button" class="btn btn-primary btn-sm" id="pp-open-3d">Открыть в 3D-Конструкторе →</button>
          </div>
        </header>
        <div class="pp-body">${bodyHtml}</div>
      </div>
    `;

    bindEvents(host, plane);
  }

  function updateRangeFill(el) {
    if (!el || el.type !== "range") return;
    const min = Number(el.min);
    const max = Number(el.max);
    const val = Number(el.value);
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    el.style.setProperty("--pct", pct + "%");
  }

  function bindEvents(host, plane) {
    host.querySelectorAll('input[type="range"]').forEach(updateRangeFill);

    host.querySelectorAll("[data-pp-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        STATE.tab = btn.dataset.ppTab;
        STATE.boardMode = false;
        render();
      });
    });

    host.querySelectorAll("[data-pp-go]").forEach((btn) => {
      btn.addEventListener("click", () => {
        STATE.tab = btn.dataset.ppGo;
        STATE.boardMode = false;
        render();
      });
    });

    const open3d = host.querySelector("#pp-open-3d");
    if (open3d) {
      open3d.addEventListener("click", () => {
        root.VZ.studioBlender?.loadPaperPlane?.(plane.id, { gsm: STATE.gsm, paperClip: STATE.paperClip });
      });
    }

    host.querySelectorAll("[data-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        STATE.category = btn.dataset.cat;
        const filtered = STATE.category === "all" ? planes() : planes().filter((p) => p.category === STATE.category);
        if (filtered.length && !filtered.some((p) => p.id === STATE.planeId)) {
          selectPlane(filtered[0].id);
        }
        render();
      });
    });

    host.querySelectorAll("[data-plane]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectPlane(btn.dataset.plane);
        render();
      });
    });

    const prevBtn = host.querySelector("#pp-step-prev");
    const nextBtn = host.querySelector("#pp-step-next");
    if (prevBtn) prevBtn.addEventListener("click", () => { if (STATE.stepIdx > 0) { STATE.stepIdx--; render(); } });
    if (nextBtn) nextBtn.addEventListener("click", () => { if (STATE.stepIdx < plane.steps.length - 1) { STATE.stepIdx++; render(); } });

    host.querySelectorAll("[data-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        STATE.stepIdx = Number(btn.dataset.step);
        render();
      });
    });

    const boardBtn = host.querySelector("#pp-board-toggle");
    if (boardBtn) {
      boardBtn.addEventListener("click", () => {
        STATE.boardMode = !STATE.boardMode;
        render();
      });
    }

    // Вкладка полёта и A/B
    const selA = host.querySelector("#pp-sel-a");
    if (selA) selA.addEventListener("change", () => { selectPlane(selA.value); render(); });
    const selB = host.querySelector("#pp-sel-b");
    if (selB) selB.addEventListener("change", () => { STATE.compareB = selB.value; render(); });
    const selC = host.querySelector("#pp-sel-c");
    if (selC) selC.addEventListener("change", () => { STATE.compareC = selC.value; render(); });

    const bindSlider = (id, key) => {
      const el = host.querySelector("#" + id);
      if (!el) return;
      el.addEventListener("input", () => {
        STATE[key] = Number(el.value);
        render();
        // Возвращаем фокус ползунку после перерисовки для плавного управления клавиатурой и мышью
        const nextEl = host.querySelector("#" + id);
        if (nextEl) nextEl.focus();
      });
    };
    bindSlider("pp-gsm", "gsm");
    bindSlider("pp-elev", "elevatorDeg");
    bindSlider("pp-v0", "launchSpeed");
    bindSlider("pp-ang", "launchAngleDeg");
    bindSlider("pp-h0", "launchHeight");
    bindSlider("pp-wind", "windMs");

    host.querySelectorAll("[data-gsm]").forEach((btn) => {
      btn.addEventListener("click", () => {
        STATE.gsm = Number(btn.dataset.gsm);
        render();
      });
    });

    const clipBtn = host.querySelector("#pp-clip");
    if (clipBtn) {
      clipBtn.addEventListener("click", () => {
        STATE.paperClip = !STATE.paperClip;
        render();
      });
    }

    const resetBtn = host.querySelector("#pp-reset-params");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        STATE.gsm = 80;
        STATE.paperClip = false;
        STATE.elevatorDeg = plane.geometry.defaultElevatorDeg;
        STATE.launchSpeed = plane.geometry.defaultLaunchSpeedMs;
        STATE.launchAngleDeg = plane.geometry.defaultLaunchAngleDeg;
        STATE.launchHeight = 1.6;
        STATE.windMs = 0;
        render();
      });
    }

    // Вкладка шаблона А4
    const tplPlane = host.querySelector("#pp-tpl-plane");
    if (tplPlane) tplPlane.addEventListener("change", () => { selectPlane(tplPlane.value); render(); });

    const dlBtn = host.querySelector("#pp-download-svg");
    if (dlBtn) {
      dlBtn.addEventListener("click", () => {
        const doc = root.document;
        const svg = templateSvg(plane, { gsm: STATE.gsm });
        const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = doc.createElement("a");
        a.href = url;
        a.download = `${plane.id}-a4-1to1.svg`;
        doc.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      });
    }

    const printBtn = host.querySelector("#pp-print-a4");
    if (printBtn) {
      printBtn.addEventListener("click", () => {
        const doc = root.document;
        const win = root.window;
        let holder = doc.getElementById("pp-print-holder");
        if (!holder) {
          holder = doc.createElement("div");
          holder.id = "pp-print-holder";
          doc.body.appendChild(holder);
        }
        holder.innerHTML = templateSvg(plane, { gsm: STATE.gsm });
        doc.body.classList.add("pp-printing");
        const cleanup = () => {
          doc.body.classList.remove("pp-printing");
        };
        win?.addEventListener?.("afterprint", cleanup, { once: true });
        setTimeout(cleanup, 3000);
        win?.print?.();
      });
    }

    // Вкладка журнала бросков
    const logForm = host.querySelector("#pp-log-form");
    if (logForm) {
      logForm.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const fd = new FormData(logForm);
        const rangeM = Number(fd.get("actualRangeM"));
        if (!Number.isFinite(rangeM) || rangeM <= 0) return;
        const timeVal = fd.get("actualTimeS");
        const entry = {
          id: Date.now(),
          modelId: String(fd.get("modelId") || plane.id),
          gsm: clamp(Number(fd.get("gsm")) || 80, 40, 250),
          paperClip: fd.get("paperClip") === "on",
          actualRangeM: rangeM,
          actualTimeS: timeVal ? Number(timeVal) : null,
          condition: String(fd.get("condition") || "зал / коридор"),
          note: String(fd.get("note") || "").trim(),
          createdAt: new Date().toISOString()
        };
        STATE.log.unshift(entry);
        saveLog(STATE.log);
        render();
      });
    }

    host.querySelectorAll("[data-del-log]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.delLog);
        STATE.log.splice(idx, 1);
        saveLog(STATE.log);
        render();
      });
    });

    const clearBtn = host.querySelector("#pp-log-clear");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        STATE.log = [];
        saveLog(STATE.log);
        render();
      });
    }
  }

  function wireGlobalKeys() {
    const win = root.window;
    const doc = root.document;
    if (STATE.wired || !win || !doc) return;
    STATE.wired = true;
    win.addEventListener("keydown", (e) => {
      const scr = doc.getElementById("scr-paper-planes");
      if (!scr || !scr.classList.contains("on")) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const tag = e.target && e.target.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;

      if (e.key === "Escape" && STATE.boardMode) {
        STATE.boardMode = false;
        render();
        return;
      }
      if (STATE.tab === "fold") {
        const plane = findPlane(STATE.planeId);
        if (!plane) return;
        if (e.key === "ArrowLeft" && STATE.stepIdx > 0) {
          e.preventDefault();
          STATE.stepIdx--;
          render();
        } else if (e.key === "ArrowRight" && STATE.stepIdx < plane.steps.length - 1) {
          e.preventDefault();
          STATE.stepIdx++;
          render();
        }
      }
    });
  }

  function init() {
    if (!STATE.log.length) STATE.log = loadLog();
    if (!findPlane(STATE.planeId) && planes().length) {
      selectPlane(planes()[0].id);
    }
    wireGlobalKeys();
    render();
  }

  root.VZ.paperPlanes = {
    init,
    calcMass,
    calcAero,
    calcTrim,
    simulateFlight,
    stepSvg,
    templateSvg,
    renderTrajectorySvg,
    analyzeRealThrow,
    loadLog,
    saveLog
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
