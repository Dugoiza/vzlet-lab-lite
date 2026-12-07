/* ============================================================
   ВЗЛЁТ LAB · ИНТЕРАКТИВНЫЕ ЛАБОРАТОРИИ ДЛЯ ВСЕХ ТЕМ УРОКОВ
   Единый движок живых физических, геометрических, 3D и лётных
   стендов для экрана «Занятия» и «Презентаций для учителя».
   ============================================================ */
(function (root) {
  "use strict";
  root.VZ = root.VZ || {};
  const VZ = root.VZ;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[ch]));
  }

  function themeColors() {
    const cs = typeof getComputedStyle === "function" && typeof document !== "undefined"
      ? getComputedStyle(document.documentElement)
      : null;
    const get = (name, fallback) => {
      const v = cs ? cs.getPropertyValue(name).trim() : "";
      return v || fallback;
    };
    return {
      paper: get("--paper", "#F4F6F8"),
      sheet: get("--sheet", "#FFFFFF"),
      ink: get("--ink", "#17212B"),
      ink2: get("--ink-2", "#556575"),
      ink3: get("--ink-3", "#8494A4"),
      rule: get("--rule", "#DCE3EA"),
      rule2: get("--rule-2", "#C6D2DE"),
      blue: get("--blue", "#195DD8"),
      blueT: get("--blue-t", "#E8EFFC"),
      orange: get("--orange", "#E87832"),
      orangeT: get("--orange-t", "#FCEDE3"),
      green: get("--green", "#17845B"),
      greenT: get("--green-t", "#F1FAF5"),
      red: get("--red", "#C2410C")
    };
  }

  const TOPIC_META = {
    parts: {
      labTitle: "3D-инспектор конструкции",
      badge: "3D-разборка",
      icon: "cube",
      summary: "Вращайте модель мышью, разберите узлы и проверьте роль каждой детали."
    },
    geometry: {
      labTitle: "Стенд геометрии и удлинения",
      badge: "План крыла",
      icon: "grid",
      summary: "Сравнивайте исходный контур крыла с изменённым: размах, площадь, сужение и удлинение."
    },
    drawing: {
      labTitle: "Интерактивный чертёж с линейкой",
      badge: "3 вида + линейка",
      icon: "ruler",
      summary: "Переключайте масштаб и измеряйте реальные размеры модели на ортогональных проекциях."
    },
    assembly: {
      labTitle: "Стапель сборки и симметрии",
      badge: "Сборка и контроль",
      icon: "wrench",
      summary: "Разнесите узлы сборки, проверьте симметрию консолей и баланс масс деталей."
    },
    balance: {
      labTitle: "Весы и стенд центровки ЦМ",
      badge: "Центр масс",
      icon: "scale",
      summary: "Двигайте балласт вдоль фюзеляжа и наблюдайте, как центр масс входит в зелёную зону САХ."
    },
    flow: {
      labTitle: "Живая аэротруба профиля",
      badge: "Поток и срыв",
      icon: "wind",
      summary: "Меняйте угол атаки и профиль крыла: живые линии тока, подъёмная сила и точка срыва."
    },
    forces: {
      labTitle: "Стенд четырёх сил полёта",
      badge: "Векторы сил",
      icon: "vectors",
      summary: "Увеличивайте скорость потока и смотрите, как подъёмная сила растёт пропорционально квадрату скорости."
    },
    flight: {
      labTitle: "Симулятор планирования A / Б",
      badge: "Траектория полёта",
      icon: "flight",
      summary: "Запустите два планирования на одних осях и сравните дальность, время и угол снижения."
    },
    test: {
      labTitle: "Лаборатория серии испытаний",
      badge: "Серия опытов",
      icon: "chart",
      summary: "Проведите серию повторов, найдите среднее, медиану и разброс на числовой прямой."
    },
    project: {
      labTitle: "Инженерное сравнение A / Б",
      badge: "Матрица выбора",
      icon: "compare",
      summary: "Сравните исходный самолёт (А) с модификацией (Б) по пяти расчётным показателям."
    }
  };

  const PART_INFO = {
    "": {
      name: "Вся сборка",
      role: "Единая аэродинамическая система: крыло создаёт подъёмную силу, оперение стабилизирует полёт, фюзеляж соединяет узлы и задаёт плечо."
    },
    wing: {
      name: "Крыло",
      role: "Главная несущая поверхность. Размах и профиль определяют подъёмную силу, удлинение и качество планирования L/D."
    },
    fuse: {
      name: "Фюзеляж",
      role: "Несущая балка корпуса: держит крыло, оперение, оборудование и балласт, задавая положение центра масс."
    },
    tail: {
      name: "Хвостовое оперение",
      role: "Стабилизатор и киль создают возвращающие моменты по тангажу и рысканию — без них планер теряет устойчивость."
    }
  };

  function cloneModel(model) {
    return JSON.parse(JSON.stringify(model));
  }

  function airfoilUpperLower(profileKey, x) {
    // NACA 4-digit approximation matched to VZ.core.AIRFOILS camber/thickness feel
    const cfg = {
      flat: { t: 0.04, m: 0.0, p: 0.4 },
      classic: { t: 0.12, m: 0.025, p: 0.4 },
      highlift: { t: 0.14, m: 0.055, p: 0.4 },
      reflex: { t: 0.10, m: 0.015, p: 0.35 }
    }[profileKey] || { t: 0.12, m: 0.025, p: 0.4 };
    const yt = 5 * cfg.t * (0.2969 * Math.sqrt(Math.max(0, x)) - 0.126 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1015 * x * x * x * x);
    let yc = 0;
    if (cfg.m > 0) {
      if (x < cfg.p) yc = (cfg.m / (cfg.p * cfg.p)) * (2 * cfg.p * x - x * x);
      else yc = (cfg.m / ((1 - cfg.p) * (1 - cfg.p))) * ((1 - 2 * cfg.p) + 2 * cfg.p * x - x * x);
      if (profileKey === "reflex" && x > 0.65) {
        const u = (x - 0.65) / 0.35;
        yc -= 0.02 * u * u;
      }
    }
    return { yu: yc + yt, yl: yc - yt, yc };
  }

  function computeGlide(model, speed, heightM) {
    const C = VZ.core;
    const aero = C.steadyAero(model, speed, 4, C.RHO0);
    const mp = C.massProps(model);
    const ld = Math.max(2.2, Math.min(28, aero.ld || aero.ldMax || 8));
    const vRef = Math.max(4, speed);
    const glideAngleRad = Math.atan(1 / ld);
    const vx = vRef * Math.cos(glideAngleRad);
    const vz = Math.max(0.25, vRef * Math.sin(glideAngleRad));
    const time = heightM / vz;
    const dist = vx * time;
    return {
      speed: vRef,
      height: heightM,
      ld,
      lift: aero.lift,
      drag: aero.drag,
      weight: mp.total * 9.81,
      vx,
      vz,
      time,
      dist,
      glideDeg: (glideAngleRad * 180) / Math.PI
    };
  }

  function computeForcesState(model, speed, alpha, motorOn) {
    const C = VZ.core;
    const aero = C.steadyAero(model, speed, alpha, C.RHO0);
    const mp = C.massProps(model);
    const weight = mp.total * 9.81;
    const q = 0.5 * C.RHO0 * speed * speed;
    const thrust = motorOn ? Math.max(aero.drag * 1.15, weight * 0.32) : 0;
    const ratio = weight > 0 ? aero.lift / weight : 0;
    let verdict = "Горизонтальный полёт";
    if (ratio < 0.92) verdict = "Снижение (L < G)";
    else if (ratio > 1.08) verdict = "Набор высоты (L > G)";
    return {
      speed,
      alpha,
      q,
      lift: aero.lift,
      drag: aero.drag,
      weight,
      thrust,
      cl: aero.cl,
      cd: aero.cd,
      ratio,
      verdict,
      stalled: aero.stalled
    };
  }

  function computeBalanceState(model, posPct, ballastG) {
    const C = VZ.core;
    const m = cloneModel(model);
    m.ballast = {
      mass: Math.max(0, ballastG) / 1000,
      x: m.fuselage.length * (Math.max(0, Math.min(100, posPct)) / 100)
    };
    const mp = C.massProps(m);
    const g = C.wingGeometry(m);
    let zone = "Норма (устойчивый полёт)";
    let tone = "ok";
    if (mp.cgPctMac < 22) {
      zone = "Передняя центровка (клюёт носом)";
      tone = "warn";
    } else if (mp.cgPctMac > 40) {
      zone = "Задняя центровка (неустойчив по тангажу)";
      tone = "danger";
    }
    return {
      posPct,
      ballastG,
      cgMm: mp.cgX * 1000,
      cgPctMac: mp.cgPctMac,
      totalG: mp.total * 1000,
      fuseMm: m.fuselage.length * 1000,
      macMm: g.mac * 1000,
      safeLoMm: (m.fuselage.wingStation + m.wing.xOffset + 0.25 * g.mac) * 1000,
      safeHiMm: (m.fuselage.wingStation + m.wing.xOffset + 0.38 * g.mac) * 1000,
      zone,
      tone
    };
  }

  function computeGeometryCompare(model, spanPct, taperPct) {
    const C = VZ.core;
    const baseG = C.wingGeometry(model);
    const baseAero = C.steadyAero(model, 10, 4, C.RHO0);
    const m = cloneModel(model);
    C.setWingSpan(m, model.wing.span * (spanPct / 100));
    if (Number.isFinite(taperPct)) {
      m.wing.tipChord = Math.max(0.03, m.wing.rootChord * (taperPct / 100));
    }
    const g = C.wingGeometry(m);
    const aero = C.steadyAero(m, 10, 4, C.RHO0);
    const arBase = baseG.installedArea > 0 ? (baseG.installedSpan * baseG.installedSpan) / baseG.installedArea : 0;
    const arCur = g.installedArea > 0 ? (g.installedSpan * g.installedSpan) / g.installedArea : 0;
    return {
      model: m,
      baseSpanMm: baseG.installedSpan * 1000,
      spanMm: g.installedSpan * 1000,
      baseArea: baseG.installedArea,
      area: g.installedArea,
      arBase,
      arCur,
      taper: m.wing.rootChord > 0 ? m.wing.tipChord / m.wing.rootChord : 1,
      macMm: g.mac * 1000,
      ldBase: baseAero.ldMax || baseAero.ld || 8,
      ldCur: aero.ldMax || aero.ld || 8
    };
  }

  function computeTrialSeries(baseValue, scatterPct, seedOffset) {
    // Deterministic pseudo-random scatter around realistic base value so classroom demos are reproducible
    const offsets = [-0.82, 0.45, -0.18, 0.96, -0.31];
    const trials = offsets.map((k, i) => {
      const s = Math.sin((seedOffset + 1) * 12.7 + i * 3.1) * 0.45 + k * 0.55;
      return Math.max(0.1, baseValue * (1 + (scatterPct / 100) * s));
    });
    const sorted = trials.slice().sort((a, b) => a - b);
    const mean = trials.reduce((acc, v) => acc + v, 0) / trials.length;
    const median = sorted[Math.floor(sorted.length / 2)];
    const spread = sorted[sorted.length - 1] - sorted[0];
    return { trials, mean, median, spread, min: sorted[0], max: sorted[sorted.length - 1] };
  }

  function computeProjectComparison(model, variantBSpec) {
    const C = VZ.core;
    const b = cloneModel(model);
    const spanPct = variantBSpec.spanPct ?? 115;
    const airfoil = variantBSpec.airfoil || model.wing.airfoil;
    const ballastG = variantBSpec.ballastG ?? Math.round((model.ballast?.mass || 0) * 1000);
    C.setWingSpan(b, model.wing.span * (spanPct / 100));
    if (C.AIRFOILS[airfoil]) b.wing.airfoil = airfoil;
    b.ballast = { ...(b.ballast || { x: b.fuselage.length * 0.25 }), mass: ballastG / 1000 };

    const summarize = (m) => {
      const g = C.wingGeometry(m);
      const mp = C.massProps(m);
      const aero = C.steadyAero(m, 10, 4, C.RHO0);
      const glide = computeGlide(m, 10, 5);
      return {
        spanMm: g.installedSpan * 1000,
        area: g.installedArea,
        ar: g.installedArea > 0 ? (g.installedSpan * g.installedSpan) / g.installedArea : 0,
        massG: mp.total * 1000,
        cgPct: mp.cgPctMac,
        ldMax: aero.ldMax || aero.ld || 8,
        glideDist: glide.dist,
        airfoil: C.AIRFOILS[m.wing.airfoil]?.name || m.wing.airfoil
      };
    };
    return { a: summarize(model), b: summarize(b), modelB: b };
  }

  function drawDotGrid(ctx, w, h, color) {
    ctx.fillStyle = color;
    for (let y = 12; y < h; y += 20) {
      for (let x = 12; x < w; x += 20) {
        ctx.fillRect(x, y, 1.2, 1.2);
      }
    }
  }

  function drawArrow(ctx, x1, y1, x2, y2, color, width, label) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 3) return;
    const ang = Math.atan2(dy, dx);
    const head = Math.min(11, Math.max(6, len * 0.28));
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width || 2.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - head * Math.cos(ang - 0.42), y2 - head * Math.sin(ang - 0.42));
    ctx.lineTo(x2 - head * Math.cos(ang + 0.42), y2 - head * Math.sin(ang + 0.42));
    ctx.closePath();
    ctx.fill();
    if (label) {
      ctx.font = "600 12px var(--mono, monospace)";
      const lx = x2 + (dx >= 0 ? 7 : -7);
      const ly = y2 + (dy >= 0 ? 13 : -6);
      ctx.textAlign = dx >= 0 ? "left" : "right";
      ctx.fillText(label, lx, ly);
    }
    ctx.restore();
  }

  function setupCanvas(cv, heightPx) {
    const dpr = Math.min(root.devicePixelRatio || 1, 2);
    const w = Math.max(240, cv.clientWidth || 560);
    const h = heightPx || cv.clientHeight || 250;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const ctx = cv.getContext("2d");
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  /**
   * Монтирует интерактивную лабораторию по теме урока в контейнер host.
   * Возвращает контроллер { setValue(v), getValue(), destroy(), redraw() }.
   */
  function mount(host, opts) {
    if (!host) return null;
    const C = VZ.core;
    const F = C.F;
    const topic = opts.topic || "flow";
    const model = opts.model || VZ.ui?.State?.model || C.defaultModel();
    const spec = opts.spec || { kind: "angle", label: "Угол атаки", min: -8, max: 24, step: 1, value: 4, unit: "°" };
    const assessment = opts.assessment || null;
    const onValueChange = typeof opts.onValueChange === "function" ? opts.onValueChange : null;
    const onMeasureLog = typeof opts.onMeasureLog === "function" ? opts.onMeasureLog : null;
    const compact = !!opts.compact;
    const canvasHeight = opts.height || (compact ? 235 : 270);
    const meta = TOPIC_META[topic] || TOPIC_META.flow;

    let rafId = 0;
    let alive = true;
    let primaryValue = opts.initialValue != null ? Number(opts.initialValue) : Number(spec.value);
    let animPhase = 0;

    // Topic-specific interactive state
    const state = {
      airfoil: model.wing?.airfoil || "classic",
      speed: spec.kind === "speed" ? primaryValue : 10,
      alpha: spec.kind === "angle" ? primaryValue : 4,
      motorOn: true,
      ballastG: 20,
      ballastPos: spec.kind === "balance" ? primaryValue : 35,
      spanPct: spec.kind === "span" ? primaryValue : 100,
      taperPct: Math.round(((model.wing?.tipChord || 0.12) / Math.max(0.04, model.wing?.rootChord || 0.18)) * 100),
      drawScale: 10,
      drawMeasure: "span",
      drawView: "all",
      heightA: 4,
      heightB: 8,
      speedA: spec.kind === "speed" ? primaryValue : 9,
      speedB: Math.min(20, (spec.kind === "speed" ? primaryValue : 9) + 3),
      flightProgress: 1,
      flightRunning: false,
      rotYaw: -38,
      rotPitch: 0.36,
      selectedPart: "",
      explode: spec.kind === "explode" ? primaryValue : 0,
      viewMode: spec.kind === "view" ? primaryValue : 0,
      scatterPct: 8,
      trialRun: 0,
      variantB: { spanPct: 116, airfoil: model.wing?.airfoil === "highlift" ? "classic" : "highlift", ballastG: 25 },
      priority: "distance"
    };

    const reducedMotion = typeof root.matchMedia === "function" && root.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function syncPrimaryFromControls(val, emitCommit) {
      primaryValue = Number(val);
      if (spec.kind === "angle") state.alpha = primaryValue;
      else if (spec.kind === "speed") { state.speed = primaryValue; state.speedA = primaryValue; }
      else if (spec.kind === "balance") state.ballastPos = primaryValue;
      else if (spec.kind === "span") state.spanPct = primaryValue;
      else if (spec.kind === "explode") state.explode = primaryValue;
      else if (spec.kind === "view") state.viewMode = primaryValue;
      if (onValueChange) onValueChange(primaryValue, !!emitCommit);
    }

    // Build preset A/B buttons if assessment has numeric/view A & B
    const abButtonsHtml = assessment ? (
      '<div class="llab-presets" role="group" aria-label="Быстрые условия опыта">' +
      '<button type="button" class="llab-chip" data-llab-preset="a">Условие А (' + esc(assessment.a) + (spec.unit ? " " + esc(spec.unit) : "") + ')</button>' +
      '<button type="button" class="llab-chip" data-llab-preset="b">Условие Б (' + esc(assessment.b) + (spec.unit ? " " + esc(spec.unit) : "") + ')</button>' +
      (onMeasureLog ? '<button type="button" class="llab-chip llab-chip-accent" data-llab-log>Записать замер</button>' : '') +
      '</div>'
    ) : '';

    function secondaryControlsHtml() {
      if (topic === "flow") {
        const foils = Object.entries(C.AIRFOILS || {}).map(([k, f]) =>
          '<option value="' + esc(k) + '"' + (k === state.airfoil ? " selected" : "") + '>' + esc(f.name) + '</option>'
        ).join("");
        return '<label class="llab-ctl"><span>Профиль крыла</span><select data-llab-ctl="airfoil">' + foils + '</select></label>' +
          '<label class="llab-ctl"><span>Скорость потока <output data-llab-out="speed">' + state.speed + ' м/с</output></span>' +
          '<input type="range" data-llab-ctl="speed" min="4" max="22" step="1" value="' + state.speed + '"></label>';
      }
      if (topic === "forces") {
        return '<label class="llab-ctl"><span>Угол атаки <output data-llab-out="alpha">' + state.alpha + '°</output></span>' +
          '<input type="range" data-llab-ctl="alpha" min="-4" max="18" step="1" value="' + state.alpha + '"></label>' +
          '<div class="llab-toggle-group" role="group" aria-label="Режим тяги">' +
          '<button type="button" class="llab-seg" data-llab-motor="1" aria-pressed="true">Моторный</button>' +
          '<button type="button" class="llab-seg" data-llab-motor="0" aria-pressed="false">Планер (без тяги)</button></div>';
      }
      if (topic === "balance") {
        return '<label class="llab-ctl"><span>Масса груза <output data-llab-out="ballastG">' + state.ballastG + ' г</output></span>' +
          '<input type="range" data-llab-ctl="ballastG" min="0" max="120" step="5" value="' + state.ballastG + '"></label>';
      }
      if (topic === "geometry") {
        return '<label class="llab-ctl"><span>Концевая хорда <output data-llab-out="taperPct">' + state.taperPct + '%</output></span>' +
          '<input type="range" data-llab-ctl="taperPct" min="40" max="100" step="5" value="' + state.taperPct + '"></label>';
      }
      if (topic === "drawing") {
        return '<div class="llab-toggle-group" role="group" aria-label="Масштаб отображения">' +
          [5, 10, 20].map((sc) => '<button type="button" class="llab-seg" data-llab-scale="' + sc + '" aria-pressed="' + (state.drawScale === sc) + '">М 1:' + sc + '</button>').join("") +
          '</div><label class="llab-ctl"><span>Измерить размер</span><select data-llab-ctl="drawMeasure">' +
          '<option value="span">Размах крыла</option>' +
          '<option value="root">Корневая хорда</option>' +
          '<option value="tip">Концевая хорда</option>' +
          '<option value="fuse">Длина фюзеляжа</option>' +
          '<option value="ref100">Контрольный отрезок 100 мм</option>' +
          '</select></label>';
      }
      if (topic === "flight") {
        return '<label class="llab-ctl"><span>Высота А <output data-llab-out="heightA">' + state.heightA + ' м</output></span>' +
          '<input type="range" data-llab-ctl="heightA" min="2" max="14" step="1" value="' + state.heightA + '"></label>' +
          '<label class="llab-ctl"><span>Высота Б <output data-llab-out="heightB">' + state.heightB + ' м</output></span>' +
          '<input type="range" data-llab-ctl="heightB" min="2" max="14" step="1" value="' + state.heightB + '"></label>' +
          '<button type="button" class="btn btn-primary btn-sm" data-llab-launch>Запустить A и Б</button>';
      }
      if (topic === "parts" || topic === "assembly") {
        const cams = [
          ["iso", "3D"],
          ["side", "Сбоку"],
          ["top", "Сверху"],
          ["front", "Спереди"]
        ];
        const parts = [
          ["", "Вся сборка"],
          ["wing", "Крыло"],
          ["fuse", "Фюзеляж"],
          ["tail", "Оперение"]
        ];
        return '<div class="llab-toggle-group" role="group" aria-label="Камера">' +
          cams.map(([id, lbl]) => '<button type="button" class="llab-seg" data-llab-cam="' + id + '" aria-pressed="' + (id === "iso") + '">' + lbl + '</button>').join("") +
          '</div><div class="llab-toggle-group" role="group" aria-label="Узел модели">' +
          parts.map(([id, lbl]) => '<button type="button" class="llab-seg" data-llab-part="' + id + '" aria-pressed="' + (id === state.selectedPart) + '">' + lbl + '</button>').join("") +
          '</div>';
      }
      if (topic === "test") {
        return '<label class="llab-ctl"><span>Разброс условий <output data-llab-out="scatterPct">' + state.scatterPct + '%</output></span>' +
          '<input type="range" data-llab-ctl="scatterPct" min="0" max="20" step="2" value="' + state.scatterPct + '"></label>' +
          '<button type="button" class="btn btn-primary btn-sm" data-llab-run-trials>Повторить серию (5 опытов)</button>';
      }
      if (topic === "project") {
        const foils = Object.entries(C.AIRFOILS || {}).map(([k, f]) =>
          '<option value="' + esc(k) + '"' + (k === state.variantB.airfoil ? " selected" : "") + '>' + esc(f.name) + '</option>'
        ).join("");
        return '<label class="llab-ctl"><span>Размах Б <output data-llab-out="bSpan">' + state.variantB.spanPct + '%</output></span>' +
          '<input type="range" data-llab-ctl="bSpan" min="80" max="135" step="5" value="' + state.variantB.spanPct + '"></label>' +
          '<label class="llab-ctl"><span>Профиль Б</span><select data-llab-ctl="bAirfoil">' + foils + '</select></label>';
      }
      return "";
    }

    const primaryControlHtml = spec.kind === "view"
      ? '<div class="llab-toggle-group" role="group" aria-label="Сравнить ракурсы">' +
        '<button type="button" class="llab-seg" data-llab-view="0" aria-pressed="' + (primaryValue === 0) + '">Вид сбоку</button>' +
        '<button type="button" class="llab-seg" data-llab-view="1" aria-pressed="' + (primaryValue === 1) + '">Вид сверху</button></div>'
      : '<label class="llab-ctl llab-ctl-main"><span>' + esc(spec.label) +
        ' <output data-llab-primary-out>' + esc(primaryValue) + (spec.unit ? " " + esc(spec.unit) : "") + '</output></span>' +
        '<input type="range" data-llab-primary min="' + spec.min + '" max="' + spec.max + '" step="' + spec.step + '" value="' + primaryValue + '"></label>';

    host.innerHTML =
      '<div class="llab-box' + (compact ? " llab-compact" : "") + '" data-llab-topic="' + esc(topic) + '">' +
        '<div class="llab-head">' +
          '<div class="llab-head-title"><span class="llab-badge">' + esc(meta.badge) + '</span><strong>' + esc(meta.labTitle) + '</strong></div>' +
          abButtonsHtml +
        '</div>' +
        '<div class="llab-stage">' +
          '<canvas class="llab-canvas" style="height:' + canvasHeight + 'px" aria-label="' + esc(meta.labTitle) + '"></canvas>' +
          '<div class="llab-metrics" data-llab-metrics></div>' +
        '</div>' +
        '<div class="llab-controls">' +
          primaryControlHtml +
          secondaryControlsHtml() +
        '</div>' +
        '<div class="llab-foot" data-llab-foot>' + esc(meta.summary) + '</div>' +
      '</div>';

    const canvas = host.querySelector(".llab-canvas");
    const metricsEl = host.querySelector("[data-llab-metrics]");
    const footEl = host.querySelector("[data-llab-foot]");
    const primaryInput = host.querySelector("[data-llab-primary]");
    const primaryOut = host.querySelector("[data-llab-primary-out]");

    // Pointer drag-to-rotate on 3D topics
    if (topic === "parts" || topic === "assembly") {
      let dragging = false;
      let startX = 0;
      let startY = 0;
      canvas.style.cursor = "grab";
      canvas.addEventListener("pointerdown", (e) => {
        dragging = true;
        startX = e.clientX;
        startY = e.clientY;
        canvas.style.cursor = "grabbing";
        canvas.setPointerCapture?.(e.pointerId);
      });
      canvas.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        startX = e.clientX;
        startY = e.clientY;
        state.rotYaw = ((state.rotYaw + dx * 0.7 + 180) % 360 + 360) % 360 - 180;
        state.rotPitch = Math.max(-0.4, Math.min(1.54, state.rotPitch + dy * 0.008));
        redraw();
      });
      const stopDrag = () => { dragging = false; canvas.style.cursor = "grab"; };
      canvas.addEventListener("pointerup", stopDrag);
      canvas.addEventListener("pointercancel", stopDrag);
    }

    function setPrimaryUI(v, commit) {
      const clamped = Math.max(spec.min, Math.min(spec.max, Number(v)));
      syncPrimaryFromControls(clamped, commit);
      if (primaryInput) primaryInput.value = String(clamped);
      if (primaryOut) primaryOut.textContent = clamped + (spec.unit ? " " + spec.unit : "");
      if (spec.kind === "view") {
        host.querySelectorAll("[data-llab-view]").forEach((btn) => {
          btn.setAttribute("aria-pressed", String(Number(btn.dataset.llabView) === clamped));
        });
      }
      redraw();
    }

    if (primaryInput) {
      primaryInput.addEventListener("input", () => setPrimaryUI(primaryInput.value, false));
      primaryInput.addEventListener("change", () => setPrimaryUI(primaryInput.value, true));
    }

    host.querySelectorAll("[data-llab-view]").forEach((btn) => {
      btn.addEventListener("click", () => setPrimaryUI(Number(btn.dataset.llabView), true));
    });

    host.querySelectorAll("[data-llab-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!assessment) return;
        const which = btn.dataset.llabPreset;
        const raw = which === "a" ? assessment.a : assessment.b;
        const num = spec.kind === "view" ? (which === "a" ? 0 : 1) : Number(raw);
        if (Number.isFinite(num)) setPrimaryUI(num, true);
      });
    });

    const logBtn = host.querySelector("[data-llab-log]");
    if (logBtn && onMeasureLog) {
      logBtn.addEventListener("click", () => {
        onMeasureLog({
          topic,
          value: primaryValue,
          unit: spec.unit,
          summary: footEl?.textContent || ""
        });
      });
    }

    // Bind secondary controls
    host.querySelectorAll("[data-llab-ctl]").forEach((el) => {
      const key = el.dataset.llabCtl;
      const update = () => {
        const val = el.tagName === "SELECT" ? el.value : Number(el.value);
        if (key === "bSpan") {
          state.variantB.spanPct = val;
          const o = host.querySelector('[data-llab-out="bSpan"]');
          if (o) o.textContent = val + "%";
        } else if (key === "bAirfoil") {
          state.variantB.airfoil = val;
        } else {
          state[key] = val;
          const o = host.querySelector('[data-llab-out="' + key + '"]');
          if (o) {
            const units = { speed: " м/с", alpha: "°", ballastG: " г", taperPct: "%", heightA: " м", heightB: " м", scatterPct: "%" };
            o.textContent = val + (units[key] || "");
          }
        }
        redraw();
      };
      el.addEventListener("input", update);
      el.addEventListener("change", update);
    });

    host.querySelectorAll("[data-llab-motor]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.motorOn = btn.dataset.llabMotor === "1";
        host.querySelectorAll("[data-llab-motor]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        redraw();
      });
    });

    host.querySelectorAll("[data-llab-scale]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.drawScale = Number(btn.dataset.llabScale);
        host.querySelectorAll("[data-llab-scale]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        redraw();
      });
    });

    host.querySelectorAll("[data-llab-cam]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const c = btn.dataset.llabCam;
        if (c === "iso") { state.rotYaw = -38; state.rotPitch = 0.36; }
        else if (c === "side") { state.rotYaw = 90; state.rotPitch = 0.04; }
        else if (c === "top") { state.rotYaw = 90; state.rotPitch = 1.53; }
        else if (c === "front") { state.rotYaw = 0; state.rotPitch = 0.05; }
        host.querySelectorAll("[data-llab-cam]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        redraw();
      });
    });

    host.querySelectorAll("[data-llab-part]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedPart = btn.dataset.llabPart;
        host.querySelectorAll("[data-llab-part]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        redraw();
      });
    });

    const launchBtn = host.querySelector("[data-llab-launch]");
    if (launchBtn) {
      launchBtn.addEventListener("click", () => {
        state.flightProgress = reducedMotion ? 1 : 0.02;
        state.flightRunning = !reducedMotion;
        redraw();
      });
    }

    const trialsBtn = host.querySelector("[data-llab-run-trials]");
    if (trialsBtn) {
      trialsBtn.addEventListener("click", () => {
        state.trialRun += 1;
        redraw();
      });
    }

    function setMetrics(cells) {
      if (!metricsEl) return;
      metricsEl.innerHTML = cells.map((c) =>
        '<div class="llab-metric' + (c.tone ? " tone-" + c.tone : "") + '"><span>' + esc(c.label) + '</span><b>' + esc(c.value) + '</b></div>'
      ).join("");
    }

    function renderFlow(ctx, w, h, pal) {
      const m = cloneModel(model);
      if (C.AIRFOILS[state.airfoil]) m.wing.airfoil = state.airfoil;
      const aero = C.steadyAero(m, state.speed, state.alpha, C.RHO0);
      const foil = C.AIRFOILS[state.airfoil] || C.AIRFOILS.classic;
      const a = (state.alpha * Math.PI) / 180;
      const stalled = aero.stalled || Math.abs(a) > foil.stall;

      ctx.fillStyle = pal.sheet;
      ctx.fillRect(0, 0, w, h);
      drawDotGrid(ctx, w, h, pal.rule);

      const cx = w * 0.36;
      const cy = h * 0.54;
      const chordPx = Math.min(w * 0.38, h * 0.92);

      // Animated streamlines + particles
      const rows = 13;
      for (let r = 0; r < rows; r++) {
        const yOff = (r / (rows - 1) - 0.5) * 1.9;
        ctx.beginPath();
        for (let i = 0; i <= 72; i++) {
          const xx = -0.85 + (i / 72) * 2.4;
          let yy = yOff;
          const dist = Math.hypot((xx - 0.3) * 1.05, yOff * 1.55);
          const infl = Math.exp(-dist * dist * 2.2);
          yy += (yOff > 0 ? 1 : -1) * infl * 0.17;
          yy -= Math.sin(a) * 0.52 * infl;
          if (stalled && yOff > -0.1 && yOff < 0.65 && xx > 0.25) {
            yy += Math.sin(xx * 9 - animPhase * 0.16 + r) * 0.08 * Math.min(1, (xx - 0.25) * 1.2);
          }
          const sx = cx + xx * chordPx;
          const sy = cy - yy * chordPx;
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        const nearUpper = yOff > 0 && yOff < 0.45;
        ctx.strokeStyle = stalled && nearUpper ? pal.red : nearUpper ? pal.blue : pal.ink3;
        ctx.globalAlpha = stalled && nearUpper ? 0.85 : nearUpper ? 0.72 : 0.35;
        ctx.lineWidth = nearUpper ? 1.6 : 1.1;
        ctx.stroke();

        // Moving flow particle dot
        const pNorm = ((animPhase * (0.011 + (nearUpper ? 0.004 : 0)) + r * 0.17) % 1);
        const px = -0.85 + pNorm * 2.4;
        const pDist = Math.hypot((px - 0.3) * 1.05, yOff * 1.55);
        const pInfl = Math.exp(-pDist * pDist * 2.2);
        let py = yOff + (yOff > 0 ? 1 : -1) * pInfl * 0.17 - Math.sin(a) * 0.52 * pInfl;
        if (stalled && yOff > -0.1 && yOff < 0.65 && px > 0.25) {
          py += Math.sin(px * 9 - animPhase * 0.16 + r) * 0.08;
        }
        ctx.fillStyle = stalled && nearUpper ? pal.red : pal.blue;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(cx + px * chordPx, cy - py * chordPx, nearUpper ? 2.4 : 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Chord line reference & angle arc
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = pal.ink3;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 0.5 * chordPx, cy);
      ctx.lineTo(cx + 0.75 * chordPx, cy);
      ctx.stroke();
      ctx.restore();

      // Airfoil shape
      ctx.beginPath();
      const N = 48;
      for (let i = 0; i <= N; i++) {
        const x = i / N;
        const { yu } = airfoilUpperLower(state.airfoil, x);
        const rx = (x - 0.35) * Math.cos(a) + yu * Math.sin(a);
        const ry = -(x - 0.35) * Math.sin(a) + yu * Math.cos(a);
        const sx = cx + rx * chordPx;
        const sy = cy - ry * chordPx;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      for (let i = N; i >= 0; i--) {
        const x = i / N;
        const { yl } = airfoilUpperLower(state.airfoil, x);
        const rx = (x - 0.35) * Math.cos(a) + yl * Math.sin(a);
        const ry = -(x - 0.35) * Math.sin(a) + yl * Math.cos(a);
        ctx.lineTo(cx + rx * chordPx, cy - ry * chordPx);
      }
      ctx.closePath();
      ctx.fillStyle = stalled ? pal.orangeT : pal.blueT;
      ctx.fill();
      ctx.strokeStyle = stalled ? pal.red : pal.ink;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Lift & Drag vectors
      const liftLen = Math.max(-55, Math.min(72, aero.cl * 46));
      drawArrow(ctx, cx, cy, cx, cy - liftLen, stalled ? pal.red : pal.green, 2.8, "L");
      const dragLen = Math.max(12, Math.min(62, aero.cd * 260));
      drawArrow(ctx, cx, cy, cx + dragLen, cy, pal.orange, 2.4, "D");

      // Live visual stall & lift gauge on right (no dry graph!)
      const pw = Math.min(168, w * 0.28);
      const ph = h - 36;
      const px0 = w - pw - 14;
      const py0 = 18;
      ctx.fillStyle = pal.paper;
      ctx.fillRect(px0, py0, pw, ph);
      ctx.strokeStyle = stalled ? pal.red : pal.rule2;
      ctx.lineWidth = stalled ? 2 : 1;
      ctx.strokeRect(px0, py0, pw, ph);

      ctx.fillStyle = pal.ink2;
      ctx.font = "600 10.5px var(--font, sans-serif)";
      ctx.textAlign = "left";
      ctx.fillText("ИНДИКАТОР ПОЛЁТА", px0 + 10, py0 + 17);

      const barH = Math.max(40, ph - 82);
      const liftRatio = Math.max(0, Math.min(1, (aero.cl + 0.3) / 1.75));
      ctx.fillStyle = pal.rule;
      ctx.fillRect(px0 + 14, py0 + 28, 22, barH);
      ctx.fillStyle = stalled ? pal.red : pal.green;
      ctx.fillRect(px0 + 14, py0 + 28 + barH * (1 - liftRatio), 22, barH * liftRatio);

      ctx.fillStyle = stalled ? pal.red : pal.green;
      ctx.font = "700 13px var(--mono, monospace)";
      ctx.fillText(stalled ? "СРЫВ!" : "ПОЛЁТ", px0 + 46, py0 + 48);
      ctx.fillStyle = pal.ink;
      ctx.font = "700 14px var(--mono, monospace)";
      ctx.fillText(F.d2(aero.lift) + " Н", px0 + 46, py0 + 70);
      ctx.fillStyle = pal.ink2;
      ctx.font = "11px var(--font, sans-serif)";
      ctx.fillText("Подъёмная сила", px0 + 46, py0 + 85);
      ctx.fillStyle = pal.ink3;
      ctx.fillText("Угол срыва: ~" + Math.round((foil.stall * 180) / Math.PI) + "°", px0 + 10, py0 + ph - 12);

      setMetrics([
        { label: "Угол атаки", value: state.alpha + "°" },
        { label: "Подъёмная сила", value: F.d2(aero.lift) + " Н", tone: stalled ? "danger" : "ok" },
        { label: "Коэф. подъёма", value: F.d2(aero.cl) },
        { label: "Состояние потока", value: stalled ? "Срыв потока!" : "Плавное обтекание", tone: stalled ? "danger" : "ok" }
      ]);
      if (footEl) {
        footEl.textContent = stalled
          ? "Критический угол превышен: поток срывается с верхней поверхности, сопротивление резко растёт."
          : "Поток плавно обтекает профиль " + foil.name + ": ускорение над крылом создаёт подъёмную силу L = " + F.d2(aero.lift) + " Н.";
      }
    }

    function renderForces(ctx, w, h, pal) {
      const f = computeForcesState(model, state.speed, state.alpha, state.motorOn);
      ctx.fillStyle = pal.sheet;
      ctx.fillRect(0, 0, w, h);
      drawDotGrid(ctx, w, h, pal.rule);

      const cx = w * 0.44;
      const cy = h * 0.52;

      // Subtle wind streaks moving right-to-left (relative airflow)
      ctx.strokeStyle = pal.rule2;
      ctx.lineWidth = 1.1;
      for (let i = 0; i < 6; i++) {
        const y = 26 + i * ((h - 52) / 5);
        const shift = ((animPhase * (state.speed * 0.45) + i * 73) % (w + 80));
        const x = w + 40 - shift;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 34, y);
        ctx.stroke();
      }

      // Clean geometric side silhouette of aircraft at angle alpha
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((-state.alpha * Math.PI) / 180 * 0.6);
      ctx.fillStyle = pal.paper;
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(64, 0);
      ctx.lineTo(14, -7);
      ctx.lineTo(-56, -4);
      ctx.lineTo(-68, -22);
      ctx.lineTo(-56, -22);
      ctx.lineTo(-42, -5);
      ctx.lineTo(-62, 4);
      ctx.lineTo(14, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Wing chord marker
      ctx.fillStyle = pal.blue;
      ctx.fillRect(-10, -10, 32, 6);
      ctx.restore();

      const maxF = Math.max(f.weight, f.lift, f.drag, f.thrust, 1);
      const scale = (Math.min(w, h) * 0.34) / maxF;

      drawArrow(ctx, cx, cy, cx, cy - Math.min(92, f.lift * scale), pal.green, 3, "L " + F.d2(f.lift) + " Н");
      drawArrow(ctx, cx, cy, cx, cy + Math.min(92, f.weight * scale), pal.ink, 3, "G " + F.d2(f.weight) + " Н");
      const dragLen = Math.min(110, Math.max(24, f.drag * scale * 2.2));
      drawArrow(ctx, cx, cy + 8, cx - dragLen, cy + 8, pal.orange, 2.8, "D " + F.d2(f.drag) + " Н");
      if (state.motorOn) {
        drawArrow(ctx, cx, cy - 8, cx + Math.min(110, Math.max(24, f.thrust * scale * 2.2)), cy - 8, pal.blue, 2.8, "T " + F.d2(f.thrust) + " Н");
      }

      // v^2 scaling bar on right
      const bx = w - 148;
      const by = 22;
      ctx.fillStyle = pal.paper;
      ctx.fillRect(bx, by, 134, h - 44);
      ctx.strokeStyle = pal.rule2;
      ctx.strokeRect(bx, by, 134, h - 44);
      ctx.fillStyle = pal.ink2;
      ctx.font = "600 10.5px var(--mono, monospace)";
      ctx.fillText("L ~ v² (напор q)", bx + 10, by + 18);
      const barMax = h - 98;
      const qNorm = Math.min(1, f.q / 300);
      ctx.fillStyle = pal.blueT;
      ctx.fillRect(bx + 24, by + 32, 34, barMax);
      ctx.fillStyle = pal.blue;
      ctx.fillRect(bx + 24, by + 32 + barMax * (1 - qNorm), 34, barMax * qNorm);
      ctx.fillStyle = pal.ink;
      ctx.font = "700 12px var(--mono, monospace)";
      ctx.fillText(F.d1(f.q) + " Па", bx + 66, by + 56);
      ctx.fillStyle = pal.ink2;
      ctx.font = "11px var(--mono, monospace)";
      ctx.fillText("L/G = " + F.d2(f.ratio), bx + 66, by + 76);

      setMetrics([
        { label: "Скорость v", value: state.speed + " м/с" },
        { label: "Напор q = ½ρv²", value: F.d1(f.q) + " Па" },
        { label: "Подъёмная сила L", value: F.d2(f.lift) + " Н", tone: f.ratio >= 0.92 ? "ok" : "warn" },
        { label: "Баланс сил", value: f.verdict, tone: f.ratio >= 0.92 ? "ok" : "warn" }
      ]);
      if (footEl) {
        footEl.textContent = "Вес всегда направлен вертикально вниз (" + F.d2(f.weight) + " Н). При удвоении скорости динамический напор и подъёмная сила растут в 4 раза.";
      }
    }

    function renderBalance(ctx, w, h, pal) {
      const b = computeBalanceState(model, state.ballastPos, state.ballastG);
      ctx.fillStyle = pal.sheet;
      ctx.fillRect(0, 0, w, h);
      drawDotGrid(ctx, w, h, pal.rule);

      const x0 = w * 0.14;
      const x1 = w * 0.86;
      const spanX = x1 - x0;
      const cy = h * 0.56;
      const X = (mm) => x0 + (mm / Math.max(1, b.fuseMm)) * spanX;
      const safeMid = (b.safeLoMm + b.safeHiMm) / 2;
      const tiltRad = Math.max(-0.22, Math.min(0.22, ((b.cgMm - safeMid) / Math.max(40, b.macMm)) * 0.16));

      // Fulcrum triangle at safe wing aerodynamic center
      const fx = X(safeMid);
      ctx.fillStyle = pal.ink2;
      ctx.beginPath();
      ctx.moveTo(fx, cy + 8);
      ctx.lineTo(fx - 14, cy + 34);
      ctx.lineTo(fx + 14, cy + 34);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = pal.ink3;
      ctx.font = "11px var(--mono, monospace)";
      ctx.textAlign = "center";
      ctx.fillText("Опора САХ (31%)", fx, cy + 50);

      // Tilting fuselage beam
      ctx.save();
      ctx.translate(fx, cy);
      ctx.rotate(tiltRad);
      ctx.translate(-fx, -cy);

      // Safe zone band
      ctx.fillStyle = pal.greenT;
      ctx.strokeStyle = pal.green;
      ctx.lineWidth = 1.5;
      const loX = X(b.safeLoMm);
      const hiX = X(b.safeHiMm);
      ctx.fillRect(loX, cy - 16, Math.max(12, hiX - loX), 32);
      ctx.strokeRect(loX, cy - 16, Math.max(12, hiX - loX), 32);

      // Fuselage line
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x0, cy);
      ctx.lineTo(x1, cy);
      ctx.stroke();

      // Nose & tail markers
      ctx.fillStyle = pal.ink;
      ctx.font = "600 11px var(--mono, monospace)";
      ctx.textAlign = "left";
      ctx.fillText("НОС (0 мм)", x0, cy - 22);
      ctx.textAlign = "right";
      ctx.fillText("ХВОСТ (" + F.int(b.fuseMm) + " мм)", x1, cy - 22);

      // Ballast weight block
      const bx = X(b.fuseMm * (state.ballastPos / 100));
      const bw = 18 + (state.ballastG / 120) * 14;
      ctx.fillStyle = pal.blue;
      ctx.fillRect(bx - bw / 2, cy - 26, bw, 18);
      ctx.fillStyle = "#fff";
      ctx.font = "700 10px var(--mono, monospace)";
      ctx.textAlign = "center";
      ctx.fillText(state.ballastG + "г", bx, cy - 13);

      // CG indicator pin
      const cgx = X(b.cgMm);
      const cgColor = b.tone === "ok" ? pal.green : b.tone === "warn" ? pal.orange : pal.red;
      ctx.strokeStyle = cgColor;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(cgx, cy - 36);
      ctx.lineTo(cgx, cy + 28);
      ctx.stroke();
      ctx.fillStyle = cgColor;
      ctx.beginPath();
      ctx.arc(cgx, cy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = "700 11.5px var(--mono, monospace)";
      ctx.fillText("ЦМ " + F.d1(b.cgPctMac) + "%", cgx, cy - 42);
      ctx.restore();

      setMetrics([
        { label: "Координата ЦМ", value: F.int(b.cgMm) + " мм от носа" },
        { label: "Центровка", value: F.d1(b.cgPctMac) + " % САХ", tone: b.tone },
        { label: "Общая масса", value: F.int(b.totalG) + " г" },
        { label: "Устойчивость", value: b.zone, tone: b.tone }
      ]);
      if (footEl) {
        footEl.textContent = "Допустимая зона центровки: 25–38% САХ (" + F.int(b.safeLoMm) + "–" + F.int(b.safeHiMm) + " мм от носа).";
      }
    }

    function renderGeometry(ctx, w, h, pal) {
      const cmp = computeGeometryCompare(model, state.spanPct, state.taperPct);
      const gBase = C.wingGeometry(model);
      const gCur = C.wingGeometry(cmp.model);

      ctx.fillStyle = pal.sheet;
      ctx.fillRect(0, 0, w, h);
      drawDotGrid(ctx, w, h, pal.rule);

      const maxSpan = Math.max(gBase.installedSpan, gCur.installedSpan, 0.5);
      const maxLen = Math.max(model.fuselage.length, 0.5);
      const scale = Math.min((h * 0.78) / maxSpan, (w * 0.52) / maxLen);
      const cx = w * 0.44;
      const cy = h * 0.5;
      const X = (x) => cx - (maxLen * scale) * 0.45 + x * scale;
      const Y = (y) => cy + y * scale;

      const traceWing = (g) => {
        ctx.beginPath();
        ctx.moveTo(X(g.rootLE.x), Y(0));
        ctx.lineTo(X(g.tipLE.x), Y(g.half));
        ctx.lineTo(X(g.tipTE.x), Y(g.half));
        ctx.lineTo(X(g.rootTE.x), Y(0));
        ctx.lineTo(X(g.tipTE.x), Y(-g.half));
        ctx.lineTo(X(g.tipLE.x), Y(-g.half));
        ctx.closePath();
      };

      // Baseline dashed ghost
      ctx.save();
      ctx.setLineDash([5, 4]);
      traceWing(gBase);
      ctx.strokeStyle = pal.ink3;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();

      // Current modified wing
      traceWing(gCur);
      ctx.fillStyle = pal.blueT;
      ctx.fill();
      ctx.strokeStyle = pal.blue;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Fuselage axis
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(X(0), Y(0));
      ctx.lineTo(X(model.fuselage.length), Y(0));
      ctx.stroke();

      // Dimension arrow for span
      const dimX = X(gCur.tipLE.x) - 18;
      ctx.strokeStyle = pal.orange;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(dimX, Y(-gCur.half));
      ctx.lineTo(dimX, Y(gCur.half));
      ctx.stroke();
      ctx.fillStyle = pal.orange;
      ctx.font = "700 11.5px var(--mono, monospace)";
      ctx.textAlign = "right";
      ctx.fillText(F.int(cmp.spanMm) + " мм", dimX - 6, cy + 4);

      const dArea = cmp.baseArea > 0 ? ((cmp.area - cmp.baseArea) / cmp.baseArea) * 100 : 0;
      const dAr = cmp.arBase > 0 ? ((cmp.arCur - cmp.arBase) / cmp.arBase) * 100 : 0;

      setMetrics([
        { label: "Размах крыла", value: F.int(cmp.spanMm) + " мм" },
        { label: "Площадь S", value: F.d3(cmp.area) + " м² (" + (dArea >= 0 ? "+" : "") + F.int(dArea) + "%)" },
        { label: "Удлинение AR = b²/S", value: F.d1(cmp.arCur) + " (" + (dAr >= 0 ? "+" : "") + F.int(dAr) + "%)", tone: dAr >= 0 ? "ok" : "warn" },
        { label: "Качество L/D макс", value: F.d1(cmp.ldCur) }
      ]);
      if (footEl) {
        footEl.textContent = "Пунктир — исходное крыло (" + F.int(cmp.baseSpanMm) + " мм, AR " + F.d1(cmp.arBase) + "). Большее удлинение снижает индуктивное сопротивление.";
      }
    }

    function renderDrawing(ctx, w, h, pal) {
      const m = cloneModel(model);
      if (spec.kind === "span") C.setWingSpan(m, model.wing.span * (state.spanPct / 100));
      const g = C.wingGeometry(m);
      const fuseMm = m.fuselage.length * 1000;
      const spanMm = g.installedSpan * 1000;
      const rootMm = m.wing.rootChord * 1000;
      const tipMm = m.wing.tipChord * 1000;

      ctx.fillStyle = pal.sheet;
      ctx.fillRect(0, 0, w, h);
      drawDotGrid(ctx, w, h, pal.rule);

      // Visual scale responds to M 1:5 / 1:10 / 1:20 while true dimension text stays invariant!
      const pxPerMm = (Math.min(w * 0.42, h * 0.72) / Math.max(spanMm, fuseMm, 400)) * (10 / state.drawScale);
      const clampScale = Math.min(pxPerMm, (h * 0.78) / Math.max(spanMm, 300));

      // Left panel: Top orthographic view
      const topCx = w * 0.34;
      const topCy = h * 0.5;
      const TX = (xM) => topCx - (m.fuselage.length * 1000 * clampScale) * 0.45 + xM * 1000 * clampScale;
      const TY = (yM) => topCy + yM * 1000 * clampScale;

      ctx.fillStyle = pal.ink3;
      ctx.font = "600 10.5px var(--mono, monospace)";
      ctx.textAlign = "left";
      ctx.fillText("ВИД СВЕРХУ · М 1:" + state.drawScale, 12, 18);

      // Centerline dash-dot
      ctx.save();
      ctx.setLineDash([10, 4, 2, 4]);
      ctx.strokeStyle = pal.ink3;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(TX(-0.05), topCy);
      ctx.lineTo(TX(m.fuselage.length + 0.05), topCy);
      ctx.stroke();
      ctx.restore();

      // Wing top contour
      ctx.beginPath();
      ctx.moveTo(TX(g.rootLE.x), TY(0));
      ctx.lineTo(TX(g.tipLE.x), TY(g.half));
      ctx.lineTo(TX(g.tipTE.x), TY(g.half));
      ctx.lineTo(TX(g.rootTE.x), TY(0));
      ctx.lineTo(TX(g.tipTE.x), TY(-g.half));
      ctx.lineTo(TX(g.tipLE.x), TY(-g.half));
      ctx.closePath();
      ctx.fillStyle = pal.paper;
      ctx.fill();
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Fuselage body
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(TX(0), topCy);
      ctx.lineTo(TX(m.fuselage.length), topCy);
      ctx.stroke();

      // Highlight selected measurement caliper
      const measured = {
        span: { label: "Размах крыла", val: F.int(spanMm) + " мм", x1: TX(g.tipLE.x) - 10, y1: TY(-g.half), x2: TX(g.tipLE.x) - 10, y2: TY(g.half) },
        root: { label: "Корневая хорда", val: F.int(rootMm) + " мм", x1: TX(g.rootLE.x), y1: topCy - 18, x2: TX(g.rootTE.x), y2: topCy - 18 },
        tip: { label: "Концевая хорда", val: F.int(tipMm) + " мм", x1: TX(g.tipLE.x), y1: TY(g.half) + 12, x2: TX(g.tipTE.x), y2: TY(g.half) + 12 },
        fuse: { label: "Длина фюзеляжа", val: F.int(fuseMm) + " мм", x1: TX(0), y1: h - 22, x2: TX(m.fuselage.length), y2: h - 22 },
        ref100: { label: "Контрольный отрезок", val: "100 мм", x1: 14, y1: h - 22, x2: 14 + 100 * clampScale, y2: h - 22 }
      }[state.drawMeasure] || { label: "Размах крыла", val: F.int(spanMm) + " мм", x1: TX(g.tipLE.x) - 10, y1: TY(-g.half), x2: TX(g.tipLE.x) - 10, y2: TY(g.half) };

      ctx.strokeStyle = pal.orange;
      ctx.fillStyle = pal.orange;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(measured.x1, measured.y1);
      ctx.lineTo(measured.x2, measured.y2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(measured.x1, measured.y1, 3.5, 0, Math.PI * 2);
      ctx.arc(measured.x2, measured.y2, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Right panel: Side + Front views
      const divX = w * 0.64;
      ctx.strokeStyle = pal.rule2;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(divX, 10);
      ctx.lineTo(divX, h - 10);
      ctx.stroke();

      ctx.fillStyle = pal.ink3;
      ctx.fillText("ВИД СБОКУ", divX + 12, 18);
      const sx0 = divX + 20;
      const sy = h * 0.36;
      const sideScale = Math.min((w - divX - 40) / fuseMm, clampScale);
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(sx0, sy);
      ctx.lineTo(sx0 + fuseMm * sideScale, sy);
      ctx.lineTo(sx0 + fuseMm * sideScale - 16, sy - 20);
      ctx.lineTo(sx0 + fuseMm * sideScale - 26, sy);
      ctx.stroke();

      ctx.fillStyle = pal.ink3;
      ctx.fillText("ВИД СПЕРЕДИ", divX + 12, h * 0.62);
      const fcx = divX + (w - divX) * 0.5;
      const fcy = h * 0.8;
      const frontHalf = Math.min((w - divX - 36) * 0.45, (spanMm * 0.5) * sideScale);
      const dih = Math.tan(((m.wing.dihedral || 4) * Math.PI) / 180) * frontHalf;
      ctx.strokeStyle = pal.blue;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(fcx - frontHalf, fcy - dih);
      ctx.lineTo(fcx, fcy);
      ctx.lineTo(fcx + frontHalf, fcy - dih);
      ctx.stroke();

      setMetrics([
        { label: "Выбранный размер", value: measured.label },
        { label: "Истинное значение", value: measured.val, tone: "ok" },
        { label: "Масштаб листа", value: "1 : " + state.drawScale },
        { label: "Длина на экране", value: F.int(Math.hypot(measured.x2 - measured.x1, measured.y2 - measured.y1)) + " px" }
      ]);
      if (footEl) {
        footEl.textContent = "При смене масштаба (1:5 / 1:10 / 1:20) меняется размер рисунка на экране, но размерная надпись по ГОСТ всегда показывает истинную величину (" + measured.val + ").";
      }
    }

    function renderFlight(ctx, w, h, pal) {
      const gA = computeGlide(model, state.speedA, state.heightA);
      const gB = computeGlide(model, state.speedB, state.heightB);

      ctx.fillStyle = pal.sheet;
      ctx.fillRect(0, 0, w, h);
      drawDotGrid(ctx, w, h, pal.rule);

      const padL = 42;
      const padR = 24;
      const padT = 22;
      const padB = 30;
      const maxX = Math.max(gA.dist, gB.dist, 20) * 1.08;
      const maxY = Math.max(gA.height, gB.height, 6) * 1.15;
      const X = (d) => padL + (d / maxX) * (w - padL - padR);
      const Y = (z) => h - padB - (z / maxY) * (h - padT - padB);

      // Axes & ground
      ctx.strokeStyle = pal.rule2;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(padL, padT);
      ctx.lineTo(padL, h - padB);
      ctx.lineTo(w - padR, h - padB);
      ctx.stroke();

      ctx.fillStyle = pal.ink3;
      ctx.font = "10.5px var(--mono, monospace)";
      ctx.textAlign = "right";
      ctx.fillText(F.int(maxY) + " м", padL - 6, padT + 6);
      ctx.fillText("0 м", padL - 6, h - padB + 4);
      ctx.textAlign = "center";
      ctx.fillText(F.int(maxX * 0.5) + " м", X(maxX * 0.5), h - 10);
      ctx.fillText(F.int(maxX) + " м", X(maxX), h - 10);

      const drawPath = (g, color, tag) => {
        const prog = state.flightProgress;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        const steps = 40;
        const limit = Math.max(1, Math.round(steps * prog));
        let lastX = X(0);
        let lastY = Y(g.height);
        for (let i = 0; i <= limit; i++) {
          const t = i / steps;
          // Initial slight flare + steady glide
          const flare = Math.sin(Math.min(1, t * 4) * Math.PI) * (g.height * 0.04);
          const x = g.dist * t;
          const y = Math.max(0, g.height * (1 - t) + flare);
          lastX = X(x);
          lastY = Y(y);
          if (i === 0) ctx.moveTo(lastX, lastY);
          else ctx.lineTo(lastX, lastY);
        }
        ctx.stroke();

        // Glider icon dot at current position
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(lastX, lastY, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = "700 11px var(--mono, monospace)";
        ctx.textAlign = "left";
        ctx.fillText(tag + " · " + F.d1(g.dist * prog) + " м", Math.min(w - 92, lastX + 8), Math.max(18, lastY - 6));
      };

      drawPath(gA, pal.blue, "А");
      drawPath(gB, pal.orange, "Б");

      setMetrics([
        { label: "Запуск А (" + gA.height + " м)", value: F.d1(gA.dist) + " м · " + F.d1(gA.time) + " с" },
        { label: "Запуск Б (" + gB.height + " м)", value: F.d1(gB.dist) + " м · " + F.d1(gB.time) + " с", tone: "ok" },
        { label: "Качество L/D", value: F.d1(gA.ld) },
        { label: "Угол снижения", value: F.d1(gA.glideDeg) + "°" }
      ]);
      if (footEl) {
        footEl.textContent = "На одних координатных осях видно: при одинаковом качестве L/D = " + F.d1(gA.ld) + " дальность планирования пропорциональна высоте старта.";
      }
    }

    function render3DParts(ctx, w, h, pal) {
      const m = cloneModel(model);
      const r3 = VZ.render3d;
      const explodeRatio = spec.kind === "explode" ? state.explode / 100 : 0;
      const options = {
        lite: typeof document !== "undefined" && document.documentElement.classList.contains("low-detail"),
        explode: explodeRatio
      };
      ctx.fillStyle = pal.sheet;
      ctx.fillRect(0, 0, w, h);
      drawDotGrid(ctx, w, h, pal.rule);

      const yawRad = spec.kind === "view" ? Math.PI / 2 : (state.rotYaw * Math.PI) / 180;
      const pitchRad = spec.kind === "view" ? (state.viewMode === 1 ? 1.53 : 0.04) : state.rotPitch;

      const mesh = r3.buildMesh(m, options);
      const cam = r3.fitCamera(mesh, yawRad, pitchRad, w, h, 34, 1.18);
      r3.render(ctx, w, h, mesh, cam, {
        accent: m.skin?.accent || pal.blue,
        highlight: state.selectedPart || null
      });

      const g = C.wingGeometry(m);
      const mp = C.massProps(m);
      const partMeta = PART_INFO[state.selectedPart] || PART_INFO[""];
      const bounds = r3.meshBounds(mesh);

      setMetrics([
        { label: "Выбранный узел", value: partMeta.name, tone: state.selectedPart ? "ok" : "" },
        { label: "Размах крыла", value: F.mm(g.installedSpan) + " мм" },
        { label: "Масса сборки", value: F.int(mp.total * 1000) + " г" },
        { label: spec.kind === "view" ? "Ракурс" : "Габарит по Y", value: spec.kind === "view" ? (state.viewMode === 1 ? "Сверху" : "Сбоку") : F.int(bounds.size.y * 1000) + " мм" }
      ]);
      if (footEl) {
        footEl.textContent = partMeta.role + " (Перетащите сцену мышью или пальцем для вращения 3D-модели.)";
      }
    }

    function renderTestSeries(ctx, w, h, pal) {
      const m = cloneModel(model);
      if (spec.kind === "span") C.setWingSpan(m, model.wing.span * (state.spanPct / 100));
      const glide = computeGlide(m, 9, 4);
      const series = computeTrialSeries(glide.dist, state.scatterPct, state.trialRun);

      ctx.fillStyle = pal.sheet;
      ctx.fillRect(0, 0, w, h);
      drawDotGrid(ctx, w, h, pal.rule);

      const padL = 44;
      const padR = 24;
      const barY0 = 28;
      const barH = h * 0.44;
      const maxVal = Math.max(...series.trials, 1) * 1.15;
      const barW = Math.min(48, (w - padL - padR - 48) / series.trials.length);
      const gap = (w - padL - padR - barW * series.trials.length) / (series.trials.length + 1);

      // Bar chart of 5 trials
      series.trials.forEach((v, idx) => {
        const bx = padL + gap + idx * (barW + gap);
        const bh = (v / maxVal) * barH;
        const by = barY0 + barH - bh;
        ctx.fillStyle = pal.blueT;
        ctx.fillRect(bx, by, barW, bh);
        ctx.strokeStyle = pal.blue;
        ctx.lineWidth = 1.8;
        ctx.strokeRect(bx, by, barW, bh);
        ctx.fillStyle = pal.ink;
        ctx.font = "600 11px var(--mono, monospace)";
        ctx.textAlign = "center";
        ctx.fillText(F.d1(v) + "м", bx + barW / 2, by - 5);
        ctx.fillStyle = pal.ink3;
        ctx.fillText("№" + (idx + 1), bx + barW / 2, barY0 + barH + 14);
      });

      // Mean dashed line
      const meanY = barY0 + barH - (series.mean / maxVal) * barH;
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = pal.orange;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(padL, meanY);
      ctx.lineTo(w - padR, meanY);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = pal.orange;
      ctx.font = "600 10.5px var(--mono, monospace)";
      ctx.textAlign = "right";
      ctx.fillText("Среднее " + F.d1(series.mean) + " м", w - padR, meanY - 4);

      // Number line with median below
      const nlY = h - 36;
      const nlX0 = padL + 10;
      const nlX1 = w - padR - 10;
      const lo = Math.max(0, series.min * 0.9);
      const hi = Math.max(lo + 1, series.max * 1.1);
      const NX = (v) => nlX0 + ((v - lo) / (hi - lo)) * (nlX1 - nlX0);

      ctx.strokeStyle = pal.rule2;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(nlX0, nlY);
      ctx.lineTo(nlX1, nlY);
      ctx.stroke();

      series.trials.forEach((v) => {
        ctx.fillStyle = pal.blue;
        ctx.beginPath();
        ctx.arc(NX(v), nlY, 4.5, 0, Math.PI * 2);
        ctx.fill();
      });
      // Median diamond
      const mx = NX(series.median);
      ctx.fillStyle = pal.green;
      ctx.beginPath();
      ctx.moveTo(mx, nlY - 8);
      ctx.lineTo(mx + 6, nlY);
      ctx.lineTo(mx, nlY + 8);
      ctx.lineTo(mx - 6, nlY);
      ctx.closePath();
      ctx.fill();
      ctx.font = "600 10.5px var(--mono, monospace)";
      ctx.textAlign = "center";
      ctx.fillText("Медиана " + F.d1(series.median) + " м", mx, nlY + 22);

      setMetrics([
        { label: "Среднее (5 опытов)", value: F.d1(series.mean) + " м" },
        { label: "Медиана", value: F.d1(series.median) + " м", tone: "ok" },
        { label: "Размах (max−min)", value: F.d1(series.spread) + " м", tone: series.spread > 4 ? "warn" : "ok" },
        { label: "Разброс условий", value: state.scatterPct + "%" }
      ]);
      if (footEl) {
        footEl.textContent = state.scatterPct === 0
          ? "При 0% разбросе цифровой опыт повторяется точно — это эталон воспроизводимости."
          : "Даже при одинаковом самолёте ветер и бросок дают разброс " + F.d1(series.spread) + " м. Для честного вывода нужна серия и медиана.";
      }
    }

    function renderProjectCompare(ctx, w, h, pal) {
      const cmp = computeProjectComparison(model, state.variantB);
      ctx.fillStyle = pal.sheet;
      ctx.fillRect(0, 0, w, h);
      drawDotGrid(ctx, w, h, pal.rule);

      const rows = [
        { label: "Дальность планирования", a: cmp.a.glideDist, b: cmp.b.glideDist, unit: "м", fmt: (v) => F.d1(v) },
        { label: "Качество L/D макс", a: cmp.a.ldMax, b: cmp.b.ldMax, unit: "", fmt: (v) => F.d1(v) },
        { label: "Удлинение AR", a: cmp.a.ar, b: cmp.b.ar, unit: "", fmt: (v) => F.d1(v) },
        { label: "Масса (меньше — легче)", a: cmp.a.massG, b: cmp.b.massG, unit: "г", fmt: (v) => F.int(v), lowerBetter: true },
        { label: "Площадь крыла", a: cmp.a.area * 100, b: cmp.b.area * 100, unit: "дм²", fmt: (v) => F.d1(v) }
      ];

      const padL = Math.min(185, w * 0.36);
      const padR = 82;
      const barArea = Math.max(90, w - padL - padR);
      const rowH = (h - 44) / rows.length;

      // Legend
      ctx.font = "600 11px var(--mono, monospace)";
      ctx.fillStyle = pal.blue;
      ctx.fillRect(padL, 12, 12, 8);
      ctx.fillStyle = pal.ink;
      ctx.textAlign = "left";
      ctx.fillText("Вариант А (исходный)", padL + 18, 20);
      ctx.fillStyle = pal.orange;
      ctx.fillRect(padL + 168, 12, 12, 8);
      ctx.fillStyle = pal.ink;
      ctx.fillText("Вариант Б (модификация)", padL + 186, 20);

      rows.forEach((r, idx) => {
        const y = 34 + idx * rowH;
        const maxV = Math.max(r.a, r.b, 0.01) * 1.12;
        ctx.fillStyle = pal.ink2;
        ctx.font = "500 12px var(--font, sans-serif)";
        ctx.textAlign = "left";
        ctx.fillText(r.label, 12, y + 18);

        const wa = (r.a / maxV) * barArea;
        const wb = (r.b / maxV) * barArea;
        ctx.fillStyle = pal.blue;
        ctx.fillRect(padL, y + 4, wa, 10);
        ctx.fillStyle = pal.orange;
        ctx.fillRect(padL, y + 17, wb, 10);

        ctx.font = "600 10.5px var(--mono, monospace)";
        ctx.fillStyle = pal.ink;
        ctx.fillText(r.fmt(r.a) + " → " + r.fmt(r.b) + (r.unit ? " " + r.unit : ""), padL + barArea + 8, y + 18);
      });

      const dDist = cmp.a.glideDist > 0 ? ((cmp.b.glideDist - cmp.a.glideDist) / cmp.a.glideDist) * 100 : 0;
      const dMass = cmp.a.massG > 0 ? ((cmp.b.massG - cmp.a.massG) / cmp.a.massG) * 100 : 0;

      setMetrics([
        { label: "Выигрыш дальности", value: (dDist >= 0 ? "+" : "") + F.d1(dDist) + "%", tone: dDist >= 0 ? "ok" : "warn" },
        { label: "Изменение массы", value: (dMass >= 0 ? "+" : "") + F.d1(dMass) + "%", tone: dMass <= 5 ? "ok" : "warn" },
        { label: "Профиль Б", value: cmp.b.airfoil },
        { label: "ЦМ Б", value: F.d1(cmp.b.cgPct) + "% САХ" }
      ]);
      if (footEl) {
        footEl.textContent = "Инженерный вывод всегда учитывает компромисс: увеличение размаха повышает L/D, но добавляет массу и требует проверки центровки.";
      }
    }

    function redraw() {
      if (!alive || !canvas || !canvas.isConnected) return;
      const { ctx, w, h } = setupCanvas(canvas, canvasHeight);
      if (!ctx) return;
      const pal = themeColors();
      if (topic === "flow") renderFlow(ctx, w, h, pal);
      else if (topic === "forces") renderForces(ctx, w, h, pal);
      else if (topic === "balance") renderBalance(ctx, w, h, pal);
      else if (topic === "geometry") renderGeometry(ctx, w, h, pal);
      else if (topic === "drawing") renderDrawing(ctx, w, h, pal);
      else if (topic === "flight") renderFlight(ctx, w, h, pal);
      else if (topic === "parts" || topic === "assembly") render3DParts(ctx, w, h, pal);
      else if (topic === "test") renderTestSeries(ctx, w, h, pal);
      else renderProjectCompare(ctx, w, h, pal);
    }

    const needsAnim = !reducedMotion && (topic === "flow" || topic === "forces" || topic === "flight");
    function tick() {
      if (!alive || !canvas.isConnected) {
        rafId = 0;
        return;
      }
      if (topic === "flow" || topic === "forces") {
        animPhase += 1;
        redraw();
        rafId = root.requestAnimationFrame(tick);
      } else if (topic === "flight" && state.flightRunning) {
        state.flightProgress = Math.min(1, state.flightProgress + 0.024);
        redraw();
        if (state.flightProgress >= 1) state.flightRunning = false;
        rafId = root.requestAnimationFrame(tick);
      } else if (topic === "flight") {
        rafId = root.requestAnimationFrame(tick);
      }
    }

    redraw();
    if (needsAnim && typeof root.requestAnimationFrame === "function") {
      rafId = root.requestAnimationFrame(tick);
    }

    const onResize = () => redraw();
    if (typeof root.addEventListener === "function") {
      root.addEventListener("resize", onResize);
    }

    return {
      setValue(v, commit) { setPrimaryUI(v, !!commit); },
      getValue() { return primaryValue; },
      redraw,
      destroy() {
        alive = false;
        if (rafId && typeof root.cancelAnimationFrame === "function") root.cancelAnimationFrame(rafId);
        if (typeof root.removeEventListener === "function") root.removeEventListener("resize", onResize);
      }
    };
  }

  VZ.lessonLabs = {
    TOPIC_META,
    mount,
    computeGlide,
    computeForcesState,
    computeBalanceState,
    computeGeometryCompare,
    computeTrialSeries,
    computeProjectComparison
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
