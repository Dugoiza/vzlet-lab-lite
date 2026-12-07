/* ============================================================
   ВЗЛЁТ LAB · СТУДИЯ 3D (режим в духе Blender)
   Единая модель проекта: свободное создание реальных и бумажных
   самолётов с нуля, 3D-гизмо (Move/Rotate/Scale), горячие клавиши
   G/R/S/X/Y/Z/Shift+A/Shift+D/H/Tab/Z и стек модификаторов.
   ============================================================ */
(function (root) {
  "use strict";
  const V = (root.VZ = root.VZ || {});
  const C = V.core;
  const U = C?.U || { mm: (m) => m * 1000, m: (v) => v / 1000, deg: (r) => (r * 180) / Math.PI, rad: (d) => (d * Math.PI) / 180, D2R: Math.PI / 180 };

  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const round = (n, k = 2) => Number(Number(n).toFixed(k));
  const copy = (v) => JSON.parse(JSON.stringify(v));
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  /* ---------------- 1. ШАБЛОНЫ РЕАЛЬНЫХ И СВОБОДНЫХ СХЕМ ---------------- */
  const TEMPLATES = [
    {
      id: "empty",
      name: "Пустая сцена (с нуля)",
      kind: "Свободная сборка",
      hint: "Чистый стапель без ограничений: стройте из примитивов, контуров и любых узлов.",
      build() {
        const m = C.defaultModel();
        m.name = "Свой проект с нуля";
        m.fuselage.installed = false;
        m.wing.leftInstalled = false;
        m.wing.rightInstalled = false;
        m.tail.installed = false;
        m.prop.installed = false;
        m.gear.installed = false;
        m.skin = { id: "foam", color: "#F1F1EC", accent: "#E8590C" };
        return C.readModel(m);
      }
    },
    {
      id: "glider",
      name: "Планер «Поиск»",
      kind: "Учебный планер",
      hint: "Классический лёгкий планер для первых опытов.",
      build() {
        return C.readModel(C.defaultModel());
      }
    },
    {
      id: "biplane",
      name: "Биплан «Стриж»",
      kind: "Два крыла",
      hint: "Два несущих крыла, стойки и высокая подъёмная сила.",
      build() {
        const m = C.defaultModel();
        m.name = "Биплан «Стриж»";
        m.upperWing.installed = true;
        m.skin = { id: "balsa", color: "#E6C9A2", accent: "#B4561B" };
        return C.readModel(m);
      }
    },
    {
      id: "motor",
      name: "Мотопланер с шасси",
      kind: "С двигателем",
      hint: "Готов к разбегу с полосы стадиона школы № 86.",
      build() {
        const m = C.defaultModel();
        m.name = "Учебный мотопланер";
        m.prop.installed = true;
        m.prop.maxThrust = 1.26;
        m.gear.installed = true;
        m.skin = { id: "foam", color: "#F2F0E5", accent: "#236AA9" };
        return C.readModel(m);
      }
    },
    {
      id: "supersonic",
      name: "Сверхзвуковая дельта",
      kind: "Эксперимент",
      hint: "Треугольное крыло большой стреловидности в духе Ту-144.",
      build() {
        const m = C.defaultModel();
        m.name = "Дельта-самолёт";
        m.fuselage = { length: 0.86, width: 0.036, height: 0.044, noseFrac: 0.22, tailFrac: 0.14, wingStation: 0.32, tailStation: 0.78 };
        m.wing = {
          ...m.wing,
          span: 0.56,
          rootChord: 0.36,
          tipChord: 0.055,
          sweep: 44 * U.D2R,
          dihedral: 0,
          incidence: 2.5 * U.D2R,
          airfoil: "laminar"
        };
        m.tail.installed = false;
        m.prop.installed = true;
        m.prop.maxThrust = 1.45;
        m.prop.x = 0.04;
        m.skin = { id: "foam", color: "#F8FAFC", accent: "#195DD8" };
        return C.readModel(m);
      }
    },
    {
      id: "ekranoplan",
      name: "Экраноплан «КМ»",
      kind: "Экранный эффект",
      hint: "Низкое широкое крыло и высокий Т-образный хвост для полёта над водой.",
      build() {
        const m = C.defaultModel();
        m.name = "Модель экраноплана";
        m.fuselage = { length: 0.78, width: 0.056, height: 0.062, noseFrac: 0.18, tailFrac: 0.18, wingStation: 0.24, tailStation: 0.71 };
        m.wing = {
          ...m.wing,
          span: 0.68,
          rootChord: 0.19,
          tipChord: 0.14,
          sweep: 4 * U.D2R,
          dihedral: -2 * U.D2R,
          incidence: 3 * U.D2R,
          mountZ: -0.022,
          airfoil: "cambered"
        };
        m.tail = { ...m.tail, hSpan: 0.32, hChord: 0.075, vHeight: 0.11, vChord: 0.08, mountZ: 0.085, installed: true };
        m.prop.installed = true;
        m.prop.maxThrust = 1.35;
        m.skin = { id: "balsa", color: "#DCE3EA", accent: "#C2410C" };
        return C.readModel(m);
      }
    },
    {
      id: "flying-wing",
      name: "Летающее крыло",
      kind: "Бесхвостка",
      hint: "Стреловидное крыло без хвостового оперения: лёгкое и манёвренное.",
      build() {
        const m = C.defaultModel();
        m.name = "Летающее крыло";
        m.fuselage = { length: 0.34, width: 0.024, height: 0.028, noseFrac: 0.20, tailFrac: 0.20, wingStation: 0.10, tailStation: 0.30 };
        m.wing = {
          ...m.wing,
          span: 0.88,
          rootChord: 0.17,
          tipChord: 0.085,
          sweep: 22 * U.D2R,
          dihedral: 4 * U.D2R,
          incidence: 2 * U.D2R,
          airfoil: "cambered"
        };
        m.tail.installed = false;
        m.skin = { id: "foam", color: "#FFFDF7", accent: "#E8590C" };
        return C.readModel(m);
      }
    }
  ];

  function createFromTemplate(id) {
    const t = TEMPLATES.find((x) => x.id === id) || TEMPLATES[0];
    return t.build();
  }

  /* ---------------- 2. КОНВЕРТЕР БУМАЖНОГО САМОЛЁТА В 3D ---------------- */
  function paperPlaneToModel(plane, opts = {}) {
    const pfMod = V.planform;
    const base = C.defaultModel();
    const g = plane?.geometry || {};
    const spanMm = clamp(Number(g.spanMm) || 140, 60, 400);
    const lengthMm = clamp(Number(g.lengthMm) || 280, 120, 420);
    const areaCm2 = clamp(Number(g.wingAreaCm2) || 190, 40, 620);
    const sweepDeg = clamp(Number(g.sweepDeg) || 52, 0, 75);
    const halfMm = spanMm / 2;
    const meanChordMm = clamp((areaCm2 * 100) / spanMm, 25, lengthMm);
    const rootChordMm = clamp(Math.round(meanChordMm * 1.45), 40, Math.round(lengthMm * 0.96));
    const tipChordMm = clamp(Math.round(2 * meanChordMm - rootChordMm), 16, rootChordMm);

    const wingStationM = clamp((lengthMm - rootChordMm) / 1000, 0.008, (lengthMm / 1000) * 0.48);
    const planform = pfMod
      ? pfMod.fromTrapezoid({ halfSpan: halfMm, rootChord: rootChordMm, tipChord: tipChordMm, sweep: sweepDeg })
      : null;

    const gsm = clamp(Number(opts.gsm) || 80, 45, 250);
    const hasClip = Boolean(opts.paperClip);
    const lengthM = lengthMm / 1000;
    const keelHeightM = clamp((opts.keelHeightMm || 26) / 1000, 0.014, 0.06);
    const paperThicknessM = 0.0055; // эффективная объёмная толщина сложенного киля для реалистичной массы ~5 г через fVol*190

    // Профиль сложенного бумажного киля: острый нос и высокий клиновидный киль к середине/хвосту
    const sections = [
      { t: 0, w: 0.18, h: 0.18 },
      { t: 0.16, w: 0.55, h: 0.45 },
      { t: 0.45, w: 0.95, h: 0.95 },
      { t: 0.85, w: 0.90, h: 0.85 },
      { t: 1, w: 0.30, h: 0.45 }
    ];

    const m = {
      ...base,
      name: "Бумажный · " + (plane?.name || "Свой А4"),
      fuselage: {
        length: lengthM,
        width: paperThicknessM,
        height: keelHeightM,
        noseFrac: 0.18,
        tailFrac: 0.12,
        wingStation: wingStationM,
        tailStation: clamp(lengthM - 0.04, wingStationM + 0.02, lengthM - 0.005),
        sections
      },
      wing: {
        ...base.wing,
        span: spanMm / 1000,
        rootChord: rootChordMm / 1000,
        tipChord: tipChordMm / 1000,
        sweep: clamp(sweepDeg, -10, 45) * U.D2R,
        dihedral: clamp(Number(opts.dihedralDeg ?? 6), -5, 18) * U.D2R,
        incidence: clamp(Number(g.defaultElevatorDeg ?? 2), -4, 8) * U.D2R,
        airfoil: "flat",
        leftInstalled: true,
        rightInstalled: true,
        leftSpanScale: 1,
        rightSpanScale: 1,
        xOffset: 0,
        mountZ: keelHeightM * 0.32,
        ...(planform ? { planform } : {})
      },
      upperWing: { ...base.upperWing, installed: false },
      tail: {
        ...base.tail,
        hSpan: 0.08,
        hChord: 0.03,
        vHeight: 0.03,
        vChord: 0.03,
        installed: false
      },
      prop: { ...base.prop, installed: false },
      gear: { ...base.gear, installed: false },
      ballast: { mass: hasClip ? 0.0005 : 0, x: Math.max(0.015, lengthM * 0.08) },
      skin: { id: "paper", color: "#FFFFFF", accent: "#195DD8" },
      paperSourceId: plane?.id || "custom-a4",
      paperGsm: gsm,
      parts: []
    };

    if (plane?.id === "ring-wing") {
      // Кольцевое крыло: добавим характерный бумажный лист-цилиндр сверху для визуальной узнаваемости
      m.parts.push({
        id: "paper-ring",
        name: "Бумажное кольцо",
        type: "cylinder",
        size: { x: 0.075, y: 0.075, z: 0.06 },
        position: { x: wingStationM + 0.04, y: 0, z: keelHeightM * 0.65 + 0.038 },
        rotation: { x: 0, y: Math.PI / 2, z: 0 },
        material: "custom",
        mass: (0.210 * 0.075 * gsm) / 1000,
        color: "#f4f6f8"
      });
    }

    return C.readModel(m);
  }

  /* ---------------- 3. МАТЕМАТИКА МОДАЛЬНЫХ ТРАНСФОРМАЦИЙ ---------------- */
  function parseModalNumber(buf) {
    if (typeof buf !== "string") return null;
    const s = buf.trim().replace(",", ".");
    if (!s || s === "-" || s === "." || s === "-.") return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function snapValue(val, step) {
    if (!step || step <= 0 || !Number.isFinite(step)) return val;
    return Math.round(val / step) * step;
  }

  function applyTransformDelta(part, mode, axis, delta, snapStep = 0) {
    if (!part) return null;
    const next = copy(part);
    const axes = axis === "all" ? ["x", "y", "z"] : [axis];
    if (mode === "move") {
      const stepM = snapStep ? snapStep / 1000 : 0;
      for (const ax of axes) {
        const val = next.position[ax] + delta;
        next.position[ax] = clamp(stepM ? snapValue(val, stepM) : val, -2.95, 2.95);
      }
      next.mount = null;
    } else if (mode === "rotate") {
      const stepRad = snapStep ? U.rad(snapStep) : 0;
      for (const ax of axes) {
        const val = next.rotation[ax] + delta;
        next.rotation[ax] = clamp(stepRad ? snapValue(val, stepRad) : val, -2 * Math.PI, 2 * Math.PI);
      }
    } else if (mode === "scale") {
      if (next.type === "brep") return next;
      const factor = Math.max(0.1, 1 + delta);
      for (const ax of axes) {
        const val = next.size[ax] * factor;
        next.size[ax] = clamp(val, 0.002, 1.95);
      }
      delete next.cad;
    }
    return next;
  }

  /* ---------------- 4. СОСТОЯНИЕ СТУДИИ BLENDER ---------------- */
  const TOOLS = [
    { id: "select", label: "Выбор", key: "W", icon: "mouse-pointer-2" },
    { id: "move", label: "Двигать", key: "G", icon: "move", title: "Переместить деталь" },
    { id: "rotate", label: "Поворот", key: "R", icon: "rotate-cw", title: "Повернуть деталь" },
    { id: "scale", label: "Масштаб", key: "S", icon: "scaling", title: "Масштабировать деталь" },
    { id: "extrude", label: "Грань", key: "E", icon: "arrow-up-from-line", title: "Выдавить грань" },
    { id: "bevel", label: "Фаска", key: "Ctrl+B", icon: "diamond" },
    { id: "cut", label: "Разрез", key: "Ctrl+R", icon: "scissors" },
    { id: "mirror", label: "Зеркало", key: "M", icon: "flip-horizontal-2" },
    { id: "edit", label: "Вершины", key: "Tab", icon: "spline-pointer" },
    { id: "add", label: "Добавить", key: "Shift+A", icon: "plus" }
  ];

  const PRIMITIVE_GROUPS = [
    {
      id: "aero",
      title: "Аэродинамика",
      items: [
        { id: "winglet", name: "Винглет / Законцовка", shortName: "Винглет", badge: "Пена · 12°", desc: "Стреловидная законцовка крыла под углом 12°" },
        { id: "canard", name: "ПГО / Стабилизатор", shortName: "ПГО", badge: "Профиль", desc: "Трапециевидный контур горизонтального оперения" },
        { id: "fin", name: "Киль / Гребень", shortName: "Киль", badge: "Пена · 4 мм", desc: "Вертикальный киль для путевой устойчивости" },
        { id: "canopy", name: "Фонарь кабины", shortName: "Фонарь", badge: "Пластик", desc: "Аэродинамический каплевидный обтекатель" },
        { id: "nacelle", name: "Мотогондола / Обтекатель", shortName: "Гондола", badge: "Обтекатель", desc: "Обтекаемый корпус силовой установки" }
      ]
    },
    {
      id: "frame",
      title: "Каркас и конструкция",
      items: [
        { id: "rib", name: "Нервюра крыла", shortName: "Нервюра", badge: "Бальза 3 мм", desc: "Выпуклый аэродинамический профиль (Clark-Y)" },
        { id: "spar", name: "Лонжерон (рейка)", shortName: "Лонжерон", badge: "Рейка 6×6", desc: "Бальзовая/сосновая рейка 6×6 мм по размаху" },
        { id: "bulkhead", name: "Шпангоут / Моторама", shortName: "Моторама", badge: "Фанера 3 мм", desc: "Силовой шпангоут сечения фюзеляжа" }
      ]
    },
    {
      id: "elec",
      title: "Электроника (реальная масса)",
      items: [
        { id: "lipo3s", name: "Аккумулятор LiPo 3S", shortName: "LiPo 3S", badge: "110 г · ЦМ", desc: "72×34×22 мм · 110 г (влияет на ЦМ)" },
        { id: "esc30", name: "Регулятор ESC 30A", shortName: "ESC 30A", badge: "25 г", desc: "45×24×9 мм · 25 г" },
        { id: "servo9g", name: "Сервопривод SG90", shortName: "Серво 9 г", badge: "9 г · SG90", desc: "23×12×29 мм · 9 г" },
        { id: "wheel", name: "Колесо шасси", shortName: "Колесо", badge: "15 г · Ø45", desc: "Ø45×12 мм · 15 г" }
      ]
    },
    {
      id: "free",
      title: "Свободный контур",
      items: [
        { id: "sketch", name: "Свободный контур (Edit)", shortName: "Контур", badge: "Вершины", desc: "Открывает редактор вершин произвольного профиля" },
        { id: "sheet", name: "Пластина / Депрон", shortName: "Лист 4 мм", badge: "Депрон", desc: "Лист 160×120×4 мм для крыльев и оперения" }
      ]
    }
  ];

  const PRIMITIVES = PRIMITIVE_GROUPS.flatMap((g) => g.items);

  const MOTOR_MOUNT_MODES = [
    { id: "nose-recessed", label: "Вшить в нос (моторама)", short: "В нос", hint: "Утопленный мотор в обтекателе + берёзовая фанера 3 мм с крестом M3" },
    { id: "wing-embedded", label: "Вшить в крыло (в плоскость)", short: "В крыло", hint: "Силовой фанерный короб в передней кромке и плоскости крыла до лонжерона" },
    { id: "pylon-top", label: "На пилоне сверху", short: "На пилоне", hint: "Аэродинамический пилон и обтекаемая гондола над фюзеляжем/крылом" }
  ];

  const QUICK_AVIATION_PARTS = [
    { id: "rib", label: "Нервюра", badge: "Бальза" },
    { id: "spar", label: "Лонжерон", badge: "Рейка" },
    { id: "bulkhead", label: "Моторама", badge: "Фанера 3 мм" },
    { id: "winglet", label: "Винглет", badge: "Законцовка" },
    { id: "lipo3s", label: "LiPo 3S", badge: "110 г" },
    { id: "servo9g", label: "Серво SG90", badge: "9 г" }
  ];

  const aviationPartIcons = {
    winglet: "corner-up-right",
    canard: "move-horizontal",
    fin: "triangle-right",
    canopy: "shield",
    nacelle: "cylinder",
    rib: "spline",
    spar: "rectangle-horizontal",
    bulkhead: "circle",
    lipo3s: "battery-charging",
    esc30: "circuit-board",
    servo9g: "settings",
    wheel: "disc",
    sketch: "pen-tool",
    sheet: "layers"
  };

  function partThumbSvg(kind) {
    return V.lucide.svg(aviationPartIcons[kind] || "layers", 28);
  }

  const state = {
    tool: "move",
    shading: "solid", // solid | xray | wire
    editMode: false,
    snapMm: 5,
    snapDeg: 15,
    hiddenIds: new Set(),
    modal: null, // { mode, axis, buffer, basePart, startClientX, startClientY, currentDelta }
    gizmoHitBoxes: [], // [{ kind, axis, x, y, r, x2, y2 }]
    gizmoDrag: null,   // { mode, axis, basePart, startX, startY, originScreen, axisVec, pointerId }
    addMenuOpen: false
  };

  function isBlender() {
    return V.ui?.State?.screen === "builder" && V.ui?.State?.editor === "blender";
  }

  function selectedCustomPart(m = V.ui?.State?.model) {
    const sel = V.ui?.State?.selection;
    if (!m || !sel || !sel.startsWith("custom-")) return null;
    const raw = m.parts?.find((p) => "custom-" + p.id === sel);
    return raw ? V.partGeometry.resolvedPart(raw, m) : null;
  }

  function isHidden(selId) {
    return state.hiddenIds.has(selId);
  }

  function toggleHidden(selId) {
    if (!selId) return;
    if (state.hiddenIds.has(selId)) state.hiddenIds.delete(selId);
    else state.hiddenIds.add(selId);
    V.ui?.renderTree?.();
    V.ui?.drawBuilder?.();
  }

  function showAllHidden() {
    state.hiddenIds.clear();
    V.ui?.renderTree?.();
    V.ui?.drawBuilder?.();
    V.ui?.toast?.("Показаны все скрытые детали");
  }

  function filterVisibleMesh(mesh) {
    if (!mesh?.faces) return mesh;
    let verts = mesh.verts;
    let faces = mesh.faces;

    // Внедряем внутренний силовой каркас (нервюры, лонжерон, фанерные шпангоуты), если включён тумблер Автокаркаса
    if (V.airframeAdvisor?.showFrame && V.ui?.State?.model && !faces.some((f) => f.part === "internal-frame")) {
      const internal = V.airframeAdvisor.buildInternalStructureMesh(V.ui.State.model);
      if (internal?.verts?.length && internal?.faces?.length) {
        const off = verts.length;
        verts = [...verts, ...internal.verts];
        faces = [...faces, ...internal.faces.map((f) => ({ ...f, v: f.v.map((i) => i + off), part: "internal-frame" }))];
      }
    }

    if (!state.hiddenIds.size) {
      return verts === mesh.verts && faces === mesh.faces ? mesh : { ...mesh, verts, faces };
    }
    const hidden = state.hiddenIds;
    const filtered = faces.filter((f) => {
      const p = f.part;
      if (hidden.has(p)) return false;
      if (p === "fuse" && hidden.has("fuselage")) return false;
      if ((p === "upperWingL" || p === "upperWingR" || p === "struts") && hidden.has("upperWing")) return false;
      if ((p === "wingL" || p === "wingR") && hidden.has("wing")) return false;
      return true;
    });
    return { ...mesh, verts, faces: filtered };
  }

  /* ---------------- 5. РАБОТА С МОДЕЛЬЮ И ДОБАВЛЕНИЕ ОБЪЕКТОВ ---------------- */
  function loadTemplate(id) {
    const m = createFromTemplate(id);
    const ui = V.ui;
    if (!ui) return;
    V.editor?.remember?.(ui.State.model);
    ui.State.model = m;
    ui.State.selection = C.hasFuselage(m) ? (m.wing.leftInstalled ? "wing" : "fuselage") : "new-part";
    ui.State.editor = "blender";
    state.hiddenIds.clear();
    state.modal = null;
    ui.save();
    ui.renderAll();
    ui.toast("Загружен шаблон: " + m.name);
  }

  function loadPaperPlane(planeId, opts = {}) {
    const list = Array.isArray(V.paperPlanesData) ? V.paperPlanesData : [];
    const plane = list.find((p) => p.id === planeId) || list[0] || { id: "custom-a4", name: "Лист А4" };
    const m = paperPlaneToModel(plane, opts);
    const ui = V.ui;
    if (!ui) return m;
    V.editor?.remember?.(ui.State.model);
    ui.State.model = m;
    ui.State.selection = "wing";
    ui.State.editor = "blender";
    state.hiddenIds.clear();
    state.modal = null;
    ui.save();
    if (ui.State.screen !== "builder") ui.go("builder");
    else ui.renderAll();
    ui.toast("Бумажный самолёт в 3D: " + plane.name);
    return m;
  }

  function buildAviationPart(kind, m, index) {
    const n = index ?? ((m.parts?.length || 0) + 1);
    const id = "bl-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
    const wingX = Number(m?.fuselage?.wingStation ?? 0.26);
    const fuseL = Number(m?.fuselage?.length ?? 0.62);
    const fuseW = Number(m?.fuselage?.width ?? 0.034);
    const fuseH = Number(m?.fuselage?.height ?? 0.046);
    const wingZ = Number(m?.wing?.mountZ ?? 0);
    const wingSpan = Number(m?.wing?.span ?? 0.9);
    const rootChord = Number(m?.wing?.rootChord ?? 0.12);
    const xBase = clamp(wingX + ((n % 5) - 2) * 0.04, 0.02, 2.5);
    const palette = ["#e8590c", "#2563eb", "#2d8a56", "#bb8452", "#7c65a8"];
    const color = palette[n % palette.length];
    const foamOrBalsa = m?.skin?.id === "balsa" ? "balsa" : "foam";

    if (kind === "winglet") {
      return {
        id,
        name: "Винглет " + n,
        type: "sketch",
        size: { x: 0.09, y: 0.075, z: 0.004 },
        position: { x: clamp(wingX + rootChord * 0.4, 0.04, 2.5), y: clamp(wingSpan * 0.48, 0.12, 1.4), z: wingZ + 0.036 },
        rotation: { x: Math.PI / 2 - 12 * U.D2R, y: 0, z: 0 },
        material: foamOrBalsa,
        mass: null,
        color: "#e8590c",
        sketch: [
          { x: 0.04, y: 0.02 },
          { x: 0.96, y: 0.02 },
          { x: 0.86, y: 0.44 },
          { x: 0.74, y: 0.96 },
          { x: 0.38, y: 0.98 },
          { x: 0.18, y: 0.48 }
        ]
      };
    }
    if (kind === "canard") {
      return {
        id,
        name: "ПГО " + n,
        type: "sketch",
        size: { x: 0.075, y: 0.24, z: 0.005 },
        position: { x: clamp(fuseL * 0.16, 0.04, 2.5), y: 0, z: 0.012 },
        rotation: { x: 0, y: 0, z: 0 },
        material: foamOrBalsa,
        mass: null,
        color: "#2563eb",
        sketch: [
          { x: 0.02, y: 0.50 },
          { x: 0.18, y: 0.18 },
          { x: 0.42, y: 0.02 },
          { x: 0.88, y: 0.08 },
          { x: 0.98, y: 0.50 },
          { x: 0.88, y: 0.92 },
          { x: 0.42, y: 0.98 },
          { x: 0.18, y: 0.82 }
        ]
      };
    }
    if (kind === "fin") {
      return {
        id,
        name: "Киль " + n,
        type: "sketch",
        size: { x: 0.095, y: 0.09, z: 0.004 },
        position: { x: clamp(m?.fuselage?.tailStation ?? fuseL * 0.86, 0.08, 2.5), y: 0, z: 0.052 },
        rotation: { x: Math.PI / 2, y: 0, z: 0 },
        material: foamOrBalsa,
        mass: null,
        color: "#dc2626",
        sketch: [
          { x: 0.02, y: 0.02 },
          { x: 0.96, y: 0.02 },
          { x: 0.92, y: 0.55 },
          { x: 0.84, y: 0.96 },
          { x: 0.44, y: 0.98 },
          { x: 0.22, y: 0.32 }
        ]
      };
    }
    if (kind === "canopy") {
      return {
        id,
        name: "Фонарь " + n,
        type: "sketch",
        size: { x: 0.13, y: 0.036, z: 0.032 },
        position: { x: clamp(fuseL * 0.28, 0.06, 2.5), y: 0, z: fuseH * 0.42 },
        rotation: { x: Math.PI / 2, y: 0, z: 0 },
        material: "plastic",
        mass: null,
        color: "#38bdf8",
        sketch: [
          { x: 0.02, y: 0.04 },
          { x: 0.98, y: 0.04 },
          { x: 0.84, y: 0.34 },
          { x: 0.68, y: 0.66 },
          { x: 0.50, y: 0.92 },
          { x: 0.34, y: 0.98 },
          { x: 0.20, y: 0.90 },
          { x: 0.10, y: 0.68 },
          { x: 0.04, y: 0.36 }
        ]
      };
    }
    if (kind === "nacelle") {
      return {
        id,
        name: "Мотогондола " + n,
        type: "sketch",
        size: { x: 0.098, y: 0.038, z: 0.036 },
        position: { x: clamp(wingX, 0.04, 2.5), y: 0.14, z: wingZ - 0.004 },
        rotation: { x: Math.PI / 2, y: 0, z: 0 },
        material: "plastic",
        mass: null,
        color: "#475569",
        sketch: [
          { x: 0.02, y: 0.22 },
          { x: 0.14, y: 0.06 },
          { x: 0.46, y: 0.02 },
          { x: 0.80, y: 0.14 },
          { x: 0.98, y: 0.38 },
          { x: 0.98, y: 0.62 },
          { x: 0.80, y: 0.86 },
          { x: 0.46, y: 0.98 },
          { x: 0.14, y: 0.94 },
          { x: 0.02, y: 0.78 }
        ]
      };
    }
    if (kind === "rib") {
      return {
        id,
        name: "Нервюра " + n,
        type: "sketch",
        size: { x: clamp(rootChord, 0.06, 0.35), y: 0.022, z: 0.003 },
        position: { x: clamp(wingX + rootChord * 0.5, 0.05, 2.5), y: clamp(wingSpan * 0.18, 0.04, 0.8), z: wingZ },
        rotation: { x: Math.PI / 2, y: 0, z: 0 },
        material: "balsa",
        mass: null,
        color: "#e8cfa1",
        sketch: [
          { x: 0.0, y: 0.28 },
          { x: 0.05, y: 0.58 },
          { x: 0.14, y: 0.82 },
          { x: 0.27, y: 0.96 },
          { x: 0.27, y: 0.64 },
          { x: 0.36, y: 0.64 },
          { x: 0.36, y: 0.97 },
          { x: 0.54, y: 0.88 },
          { x: 0.78, y: 0.58 },
          { x: 1.0, y: 0.24 },
          { x: 0.72, y: 0.12 },
          { x: 0.35, y: 0.08 },
          { x: 0.08, y: 0.14 }
        ]
      };
    }
    if (kind === "spar") {
      return {
        id,
        name: "Лонжерон " + n,
        type: "box",
        size: { x: 0.006, y: clamp(wingSpan * 0.85, 0.2, 1.2), z: 0.006 },
        position: { x: clamp(wingX + rootChord * 0.28, 0.04, 2.5), y: 0, z: wingZ },
        rotation: { x: 0, y: 0, z: 0 },
        material: "balsa",
        mass: null,
        color: "#c69c6d"
      };
    }
    if (kind === "bulkhead") {
      return {
        id,
        name: "Моторама / Шпангоут " + n,
        type: "sketch",
        size: { x: clamp(fuseW, 0.024, 0.14), y: clamp(fuseH, 0.024, 0.16), z: 0.003 },
        position: { x: clamp(fuseL * 0.14, 0.02, 2.5), y: 0, z: 0 },
        rotation: { x: Math.PI / 2, y: 0, z: Math.PI / 2 },
        material: "balsa",
        mass: null,
        color: "#d6ad78",
        sketch: [
          { x: 0.34, y: 0.02 },
          { x: 0.66, y: 0.02 },
          { x: 0.66, y: 0.14 },
          { x: 0.88, y: 0.16 },
          { x: 0.98, y: 0.34 },
          { x: 0.98, y: 0.74 },
          { x: 0.76, y: 0.98 },
          { x: 0.24, y: 0.98 },
          { x: 0.02, y: 0.74 },
          { x: 0.02, y: 0.34 },
          { x: 0.12, y: 0.16 },
          { x: 0.34, y: 0.14 }
        ]
      };
    }
    if (kind === "lipo3s") {
      return {
        id,
        name: "LiPo 3S " + n,
        type: "box",
        size: { x: 0.072, y: 0.034, z: 0.022 },
        position: { x: clamp(fuseL * 0.22, 0.04, 2.5), y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        material: "custom",
        mass: 0.11,
        color: "#1e293b"
      };
    }
    if (kind === "esc30") {
      return {
        id,
        name: "ESC 30A " + n,
        type: "box",
        size: { x: 0.045, y: 0.024, z: 0.009 },
        position: { x: clamp(fuseL * 0.14, 0.03, 2.5), y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        material: "custom",
        mass: 0.025,
        color: "#d97706"
      };
    }
    if (kind === "servo9g") {
      return {
        id,
        name: "Серво SG90 " + n,
        type: "sketch",
        size: { x: 0.032, y: 0.029, z: 0.012 },
        position: { x: clamp(wingX + 0.05, 0.04, 2.5), y: 0.018, z: 0 },
        rotation: { x: Math.PI / 2, y: 0, z: 0 },
        material: "custom",
        mass: 0.009,
        color: "#2563eb",
        sketch: [
          { x: 0.16, y: 0.02 },
          { x: 0.84, y: 0.02 },
          { x: 0.84, y: 0.60 },
          { x: 0.98, y: 0.60 },
          { x: 0.98, y: 0.70 },
          { x: 0.84, y: 0.70 },
          { x: 0.84, y: 0.84 },
          { x: 0.66, y: 0.84 },
          { x: 0.62, y: 0.98 },
          { x: 0.34, y: 0.98 },
          { x: 0.30, y: 0.84 },
          { x: 0.16, y: 0.84 },
          { x: 0.16, y: 0.70 },
          { x: 0.02, y: 0.70 },
          { x: 0.02, y: 0.60 },
          { x: 0.16, y: 0.60 }
        ]
      };
    }
    if (kind === "wheel") {
      return {
        id,
        name: "Колесо шасси " + n,
        type: "cylinder",
        size: { x: 0.045, y: 0.045, z: 0.012 },
        position: { x: clamp(wingX - 0.04, 0.04, 2.5), y: 0.055, z: -0.055 },
        rotation: { x: Math.PI / 2, y: 0, z: 0 },
        material: "custom",
        mass: 0.015,
        color: "#1f2937"
      };
    }
    if (kind === "sketch") {
      return {
        id,
        name: "Контур " + n,
        type: "sketch",
        size: { x: 0.14, y: 0.08, z: 0.012 },
        position: { x: xBase, y: 0, z: 0.03 },
        rotation: { x: 0, y: 0, z: 0 },
        material: "foam",
        mass: null,
        color,
        sketch: [{ x: 0, y: 0.2 }, { x: 0.75, y: 0 }, { x: 1, y: 0.5 }, { x: 0.75, y: 1 }, { x: 0, y: 0.8 }]
      };
    }
    if (kind === "sheet") {
      return {
        id,
        name: "Пластина " + n,
        type: "box",
        size: { x: 0.16, y: 0.12, z: 0.004 },
        position: { x: xBase, y: 0, z: 0.025 },
        rotation: { x: 0, y: 0, z: 0 },
        material: foamOrBalsa,
        mass: null,
        color
      };
    }
    if (kind === "wedge") {
      return {
        id,
        name: "Клин " + n,
        type: "sketch",
        size: { x: 0.14, y: 0.08, z: 0.018 },
        position: { x: xBase, y: 0, z: 0.03 },
        rotation: { x: 0, y: 0, z: 0 },
        material: "balsa",
        mass: null,
        color,
        sketch: [{ x: 0, y: 0.5 }, { x: 1, y: 0.08 }, { x: 1, y: 0.92 }]
      };
    }
    if (kind === "cylinder") {
      return {
        id,
        name: "Цилиндр " + n,
        type: "cylinder",
        size: { x: 0.06, y: 0.06, z: 0.09 },
        position: { x: xBase, y: 0, z: 0.03 },
        rotation: { x: 0, y: Math.PI / 2, z: 0 },
        material: "plastic",
        mass: null,
        color
      };
    }
    if (kind === "sphere") {
      return {
        id,
        name: "Обтекатель " + n,
        type: "sphere",
        size: { x: 0.07, y: 0.07, z: 0.07 },
        position: { x: xBase, y: 0, z: 0.03 },
        rotation: { x: 0, y: 0, z: 0 },
        material: "foam",
        mass: null,
        color
      };
    }
    return {
      id,
      name: "Брус " + n,
      type: "box",
      size: { x: 0.08, y: 0.08, z: 0.05 },
      position: { x: xBase, y: 0, z: 0.03 },
      rotation: { x: 0, y: 0, z: 0 },
      material: "foam",
      mass: null,
      color
    };
  }

  function addPrimitive(kind) {
    const ui = V.ui;
    const m = ui?.State?.model;
    if (!m) return null;
    if ((m.parts?.length || 0) >= 64) {
      ui.toast?.("Достигнут предел 64 деталей в модели");
      return null;
    }
    const part = buildAviationPart(kind, m);
    V.partGeometry.validate([...(m.parts || []), part]);
    V.customParts.writeParts([...(m.parts || []), part], part.id);
    ui.State.selection = "custom-" + part.id;
    ui.save();
    ui.renderTree?.();
    ui.renderInspector?.();
    ui.drawBuilder?.();
    closeAddMenu();
    ui.toast?.("Добавлено: " + part.name);
    if (kind === "sketch" && root.document && V.partContour?.open) {
      const fresh = selectedCustomPart(V.ui.State.model);
      if (fresh) V.partContour.open(fresh);
    }
    return part;
  }

  function duplicateSelected() {
    const ui = V.ui;
    const m = ui?.State?.model;
    const part = selectedCustomPart(m);
    if (!part) {
      ui?.toast?.("Выберите свою деталь (или добавьте примитив Shift+A) для дублирования");
      return;
    }
    if ((m.parts?.length || 0) >= 64) {
      ui.toast("В модели уже 64 детали");
      return;
    }
    const clone = copy(part);
    clone.id = "bl-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
    clone.name = (part.name.slice(0, 68) + " · копия").trim();
    clone.mount = null;
    clone.joint = null;
    delete clone.supportConflict;
    clone.position.y = clamp(clone.position.y + (clone.position.y > 2.5 ? -0.06 : 0.06), -2.9, 2.9);
    V.customParts.writeParts([...(m.parts || []), clone], clone.id);
    ui.State.selection = "custom-" + clone.id;
    ui.save();
    ui.renderTree();
    ui.renderInspector();
    ui.drawBuilder();
    ui.toast("Создана копия: " + clone.name);
  }

  function deleteSelected() {
    const ui = V.ui;
    const m = ui?.State?.model;
    if (!m) return;
    const sel = ui.State.selection;
    if (sel?.startsWith("custom-")) {
      const id = sel.slice(7);
      const next = (m.parts || []).filter((p) => p.id !== id);
      V.customParts.writeParts(next, next.at(-1)?.id || null);
      ui.State.selection = next.at(-1) ? "custom-" + next.at(-1).id : C.hasFuselage(m) ? "fuselage" : "new-part";
      ui.save();
      ui.renderAll();
      ui.toast("Деталь удалена (Ctrl+Z — вернуть)");
      return;
    }
    const toggleMap = {
      wing: () => { m.wing.leftInstalled = false; m.wing.rightInstalled = false; },
      wingL: () => { m.wing.leftInstalled = false; },
      wingR: () => { m.wing.rightInstalled = false; },
      upperWing: () => { m.upperWing.installed = false; },
      htail: () => { m.tail.installed = false; },
      vtail: () => { m.tail.installed = false; },
      prop: () => { m.prop.installed = false; },
      gear: () => { m.gear.installed = false; }
    };
    if (toggleMap[sel]) {
      V.editor?.remember?.(copy(m));
      toggleMap[sel]();
      ui.touch();
      ui.save();
      ui.renderAll();
      ui.toast("Узел снят (Ctrl+Z — вернуть)");
    }
  }

  function commitPart(nextPart, toastMsg) {
    const ui = V.ui;
    const m = ui?.State?.model;
    if (!m || !nextPart) return;
    const fixed = nextPart.joint
      ? V.partGeometry.jointFromWorld({ ...nextPart, joint: null }, m, nextPart.joint.parentId, nextPart.joint.anchor)
      : nextPart;
    const nextParts = (m.parts || []).map((p) => (p.id === fixed.id ? fixed : p));
    V.partGeometry.validate(nextParts);
    V.customParts.writeParts(nextParts, fixed.id);
    ui.save();
    ui.renderTree();
    ui.renderInspector();
    ui.drawBuilder();
    if (toastMsg) ui.toast(toastMsg);
  }

  function convertBoxToSketch(part) {
    if (!part || part.type === "sketch") return part;
    const next = copy(part);
    next.type = "sketch";
    next.sketch = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 }
    ];
    delete next.cad;
    return next;
  }

  function triggerTool(toolId) {
    const ui = V.ui;
    const m = ui?.State?.model;
    if (!ui || !m) return;

    if (toolId === "add") {
      toggleAddMenu();
      return;
    }
    if (toolId === "edit") {
      const part = selectedCustomPart(m);
      if (!part) {
        if (ui.State.selection === "wing") {
          ui.go("draw");
          return;
        }
        ui.toast("Выберите свою деталь (или крыло) для редактирования вершин/рёбер");
        return;
      }
      if (part.type === "sketch") {
        V.partContour?.open?.(part);
      } else if (part.type === "box" || part.type === "cylinder") {
        const converted = convertBoxToSketch(part);
        commitPart(converted, "Деталь переведена в редактируемый контур");
        const fresh = selectedCustomPart(V.ui.State.model);
        if (fresh) V.partContour?.open?.(fresh);
      } else {
        V.studioSolid?.open?.();
      }
      return;
    }
    if (["extrude", "bevel", "cut", "mirror"].includes(toolId)) {
      const part = selectedCustomPart(m);
      if (!part) {
        ui.toast("Сначала выберите пользовательскую деталь для модификатора");
        return;
      }
      const btnMap = { extrude: "face", bevel: "chamfer", cut: "split", mirror: "symmetry" };
      ui.State.editor = "cad";
      ui.renderInspector();
      const opBtn = root.document?.querySelector?.(`[data-solid-op="${btnMap[toolId]}"]`) ||
        root.document?.querySelector?.(".studio-solid summary");
      if (opBtn) opBtn.click();
      return;
    }

    state.tool = toolId;
    syncShelf();
    ui.drawBuilder();
  }

  /* ---------------- 6. МОДАЛЬНЫЕ G / R / S И 3D-ГИЗМО ---------------- */
  function startModal(mode) {
    const part = selectedCustomPart();
    if (!part) {
      V.ui?.toast?.("Выберите свою деталь, чтобы применить " + ({ move: "G (перемещение)", rotate: "R (поворот)", scale: "S (масштаб)" }[mode]));
      return false;
    }
    if (mode === "scale" && part.type === "brep") {
      V.ui?.toast?.("Импортированный STEP масштабируется через операции тела");
      return false;
    }
    state.tool = mode;
    state.modal = {
      mode,
      axis: mode === "scale" ? "all" : "x",
      buffer: "",
      basePart: copy(part),
      currentDelta: 0,
      anchorClient: null
    };
    syncShelf();
    updateModalBanner();
    V.ui?.drawBuilder();
    return true;
  }

  function applyModalPreview(deltaRaw) {
    if (!state.modal) return;
    const { mode, axis, basePart } = state.modal;
    const snap = mode === "move" ? state.snapMm : mode === "rotate" ? state.snapDeg : 0;
    const next = applyTransformDelta(basePart, mode, axis, deltaRaw, snap);
    if (!next) return;
    const m = V.ui.State.model;
    V.ui.State.model = { ...m, parts: (m.parts || []).map((p) => (p.id === next.id ? next : p)) };
    state.modal.currentDelta = deltaRaw;
    updateModalBanner();
    V.ui.drawBuilder();
  }

  function commitModal() {
    if (!state.modal) return;
    const { basePart } = state.modal;
    const current = selectedCustomPart();
    state.modal = null;
    updateModalBanner();
    if (!current) return;
    const m = V.ui.State.model;
    // Восстановить базу в модели перед commit, чтобы undo запомнил исходник
    V.ui.State.model = { ...m, parts: (m.parts || []).map((p) => (p.id === basePart.id ? basePart : p)) };
    commitPart(current, "Трансформация применена");
  }

  function cancelModal() {
    if (!state.modal) return;
    const { basePart } = state.modal;
    const m = V.ui.State.model;
    V.ui.State.model = { ...m, parts: (m.parts || []).map((p) => (p.id === basePart.id ? basePart : p)) };
    state.modal = null;
    updateModalBanner();
    V.ui.drawBuilder();
  }

  function updateModalBanner() {
    const doc = root.document;
    const stage = doc?.querySelector?.("#scr-builder .stagewrap");
    if (!stage) return;
    let bar = doc.getElementById("bl-modal-bar");
    if (!state.modal) {
      if (bar) bar.hidden = true;
      return;
    }
    if (!bar) {
      bar = doc.createElement("div");
      bar.id = "bl-modal-bar";
      bar.className = "bl-modal-bar";
      bar.setAttribute("role", "status");
      stage.append(bar);
    }
    bar.hidden = false;
    const names = { move: "Перемещение (G)", rotate: "Поворот (R)", scale: "Масштаб (S)" };
    const axName = state.modal.axis === "all" ? "Все оси" : "Ось " + state.modal.axis.toUpperCase();
    let valText = "";
    if (state.modal.buffer) valText = state.modal.buffer;
    else if (state.modal.mode === "move") valText = round(state.modal.currentDelta * 1000, 1) + " мм";
    else if (state.modal.mode === "rotate") valText = round(U.deg(state.modal.currentDelta), 1) + "°";
    else valText = round((1 + state.modal.currentDelta) * 100, 0) + "%";
    bar.innerHTML =
      `<strong>${names[state.modal.mode]}</strong>` +
      `<span class="bl-ax bl-ax-${state.modal.axis}">${axName}</span>` +
      `<code>${esc(valText)}</code>` +
      `<span class="bl-hint">Нажмите X / Y / Z, введите число, Enter — ОК, Esc — отмена</span>`;
  }

  /* ---------------- 6Б. ЖИВОЕ РЕДАКТИРОВАНИЕ ШТАТНЫХ УЗЛОВ И ИХ 3D-ГИЗМО ---------------- */
  function assemblyGizmoSpec(sel, m) {
    if (!m || !sel || sel.startsWith("custom-")) return null;
    const w = m.wing, f = m.fuselage;
    if (sel === "wing" && (w.leftInstalled || w.rightInstalled)) {
      return { sel, axes: ["x", "z"], origin: { x: f.wingStation + (w.xOffset || 0) + w.rootChord * 0.25, y: 0, z: w.mountZ || 0 } };
    }
    if (sel === "wingL" && w.leftInstalled) {
      return { sel, axes: ["x", "z"], origin: { x: f.wingStation + (w.xOffset || 0) + w.rootChord * 0.25, y: -(w.span * (w.leftSpanScale || 1)) * 0.25, z: w.mountZ || 0 } };
    }
    if (sel === "wingR" && w.rightInstalled) {
      return { sel, axes: ["x", "z"], origin: { x: f.wingStation + (w.xOffset || 0) + w.rootChord * 0.25, y: (w.span * (w.rightSpanScale || 1)) * 0.25, z: w.mountZ || 0 } };
    }
    if (sel === "upperWing" && m.upperWing?.installed) {
      return { sel, axes: ["x", "z"], origin: { x: f.wingStation + (m.upperWing.xOffset || 0) + m.upperWing.rootChord * 0.25, y: 0, z: m.upperWing.mountZ || 0.095 } };
    }
    if ((sel === "htail" || sel === "vtail") && m.tail?.installed) {
      return { sel, axes: ["x", "z"], origin: { x: f.tailStation, y: 0, z: m.tail.mountZ || 0 } };
    }
    if (sel === "prop" && m.prop?.installed) {
      const mode = m.prop.mountMode || "nose-flush";
      const g = C.wingGeometry(m);
      const wingLeadX = Number.isFinite(g?.rootLE?.x) ? g.rootLE.x : f.wingStation;
      const customNearWing = Number.isFinite(m.prop.x) && Math.abs(m.prop.x - wingLeadX) < 0.08;
      const xProp =
        mode === "wing-embedded"
          ? (customNearWing ? m.prop.x : wingLeadX)
          : (m.prop.x ?? 0.03);
      const zProp =
        mode === "wing-embedded"
          ? (m.wing?.mountZ || 0)
          : mode === "pylon-top"
            ? Math.max(m.wing?.mountZ || 0, (f.height || 0.046) * 0.48) + 0.055
            : 0;
      return { sel, axes: ["x"], origin: { x: xProp, y: 0, z: zProp } };
    }
    if (sel === "ballast") {
      return { sel, axes: ["x"], origin: { x: m.ballast?.x ?? 0.2, y: 0, z: 0 } };
    }
    return null;
  }

  function applyAssemblyGizmoDelta(baseModel, sel, axis, delta, snapMm = 0) {
    if (!baseModel || !sel) return null;
    const next = copy(baseModel);
    const stepM = snapMm ? snapMm / 1000 : 0;
    const snapM = (val) => (stepM ? snapValue(val, stepM) : val);
    if (sel === "wing" || sel === "wingL" || sel === "wingR") {
      if (axis === "x") next.fuselage.wingStation = clamp(snapM(next.fuselage.wingStation + delta), 0.02, Math.max(0.1, next.fuselage.length - 0.04));
      else if (axis === "z") next.wing.mountZ = clamp(snapM((next.wing.mountZ || 0) + delta), -0.12, 0.18);
    } else if (sel === "upperWing") {
      if (axis === "x") next.upperWing.xOffset = clamp(snapM((next.upperWing.xOffset || 0) + delta), -0.25, 0.25);
      else if (axis === "z") next.upperWing.mountZ = clamp(snapM((next.upperWing.mountZ || 0) + delta), 0.02, 0.35);
    } else if (sel === "htail" || sel === "vtail") {
      if (axis === "x") {
        next.fuselage.tailStation = clamp(snapM(next.fuselage.tailStation + delta), 0.08, Math.max(0.2, next.fuselage.length - 0.005));
        next.tail.arm = clamp(next.fuselage.tailStation - next.fuselage.wingStation, 0.03, 1.5);
      } else if (axis === "z") {
        next.tail.mountZ = clamp(snapM((next.tail.mountZ || 0) + delta), -0.05, 0.22);
      }
    } else if (sel === "prop" && axis === "x") {
      next.prop.x = clamp(snapM((next.prop.x ?? 0.03) + delta), 0, next.fuselage.length);
    } else if (sel === "ballast" && axis === "x") {
      next.ballast.x = clamp(snapM((next.ballast.x ?? 0.2) + delta), 0, next.fuselage.length);
    } else {
      return null;
    }
    return next;
  }

  function editStandardAssembly(model, sel, field, value) {
    const next = copy(model);
    const maxLenMm = Math.max(200, Math.round((next.fuselage?.length || 0.62) * 1000));
    if (sel === "wing" || sel === "wingL" || sel === "wingR") {
      if (field === "spanMm") C.setWingSpan(next, clamp(Number(value), 100, 3000) / 1000);
      else if (field === "rootChordMm") next.wing.rootChord = clamp(Number(value), 20, 600) / 1000;
      else if (field === "tipChordMm") next.wing.tipChord = clamp(Number(value), 10, 500) / 1000;
      else if (field === "sweepDeg") next.wing.sweep = clamp(Number(value), -30, 60) * U.D2R;
      else if (field === "dihedralDeg") next.wing.dihedral = clamp(Number(value), -15, 25) * U.D2R;
      else if (field === "incidenceDeg") next.wing.incidence = clamp(Number(value), -10, 15) * U.D2R;
      else if (field === "wingStationMm") next.fuselage.wingStation = clamp(Number(value), 10, maxLenMm - 20) / 1000;
      else if (field === "mountZMm") next.wing.mountZ = clamp(Number(value), -150, 200) / 1000;
      else if (field === "xOffsetMm") next.wing.xOffset = clamp(Number(value), -200, 200) / 1000;
      else if (field === "leftSpanScalePct") next.wing.leftSpanScale = clamp(Number(value), 1, 200) / 100;
      else if (field === "rightSpanScalePct") next.wing.rightSpanScale = clamp(Number(value), 1, 200) / 100;
      else if (field === "leftInstalled") next.wing.leftInstalled = Boolean(value);
      else if (field === "rightInstalled") next.wing.rightInstalled = Boolean(value);
      else if (field === "airfoil" && C.AIRFOILS?.[value]) next.wing.airfoil = value;
    } else if (sel === "upperWing") {
      if (field === "installed") next.upperWing.installed = Boolean(value);
      else if (field === "spanMm") next.upperWing.span = clamp(Number(value), 100, 3000) / 1000;
      else if (field === "rootChordMm") next.upperWing.rootChord = clamp(Number(value), 20, 600) / 1000;
      else if (field === "tipChordMm") next.upperWing.tipChord = clamp(Number(value), 10, 500) / 1000;
      else if (field === "sweepDeg") next.upperWing.sweep = clamp(Number(value), -30, 60) * U.D2R;
      else if (field === "dihedralDeg") next.upperWing.dihedral = clamp(Number(value), -15, 25) * U.D2R;
      else if (field === "incidenceDeg") next.upperWing.incidence = clamp(Number(value), -10, 15) * U.D2R;
      else if (field === "xOffsetMm") next.upperWing.xOffset = clamp(Number(value), -250, 250) / 1000;
      else if (field === "mountZMm") next.upperWing.mountZ = clamp(Number(value), 20, 350) / 1000;
      else if (field === "airfoil" && C.AIRFOILS?.[value]) next.upperWing.airfoil = value;
    } else if (sel === "fuselage") {
      if (field === "length") next.fuselage.length = clamp(Number(value), 150, 2500) / 1000;
      else if (field === "width") next.fuselage.width = clamp(Number(value), 5, 300) / 1000;
      else if (field === "height") next.fuselage.height = clamp(Number(value), 10, 300) / 1000;
      else if (field === "wingStationMm") next.fuselage.wingStation = clamp(Number(value), 10, maxLenMm - 20) / 1000;
      else if (field === "tailStationMm") next.fuselage.tailStation = clamp(Number(value), 50, maxLenMm - 5) / 1000;
      else if (field === "skinId" && ["paper", "foam", "balsa"].includes(value)) next.skin.id = value;
    } else if (sel === "htail" || sel === "vtail") {
      if (field === "installed") next.tail.installed = Boolean(value);
      else if (field === "hSpan") next.tail.hSpan = clamp(Number(value), 40, 1000) / 1000;
      else if (field === "hChord") next.tail.hChord = clamp(Number(value), 20, 350) / 1000;
      else if (field === "vHeight") next.tail.vHeight = clamp(Number(value), 15, 400) / 1000;
      else if (field === "vChord") next.tail.vChord = clamp(Number(value), 20, 350) / 1000;
      else if (field === "armMm") {
        const arm = clamp(Number(value), 40, 1000) / 1000;
        next.fuselage.tailStation = clamp(next.fuselage.tailStation + (arm - next.tail.arm), 0.05, 2.4);
        next.tail.arm = arm;
      } else if (field === "hIncidenceDeg") next.tail.hIncidence = clamp(Number(value), -12, 12) * U.D2R;
      else if (field === "mountZMm") next.tail.mountZ = clamp(Number(value), -50, 250) / 1000;
    } else if (sel === "ballast") {
      if (field === "massG") next.ballast.mass = clamp(Number(value), 0, 1000) / 1000;
      else if (field === "xMm") next.ballast.x = clamp(Number(value), 0, maxLenMm) / 1000;
    } else if (sel === "prop") {
      if (field === "installed") next.prop.installed = Boolean(value);
      else if (field === "maxThrust") next.prop.maxThrust = clamp(Number(value), 0, 15);
      else if (field === "xMm") next.prop.x = clamp(Number(value), 0, maxLenMm) / 1000;
      else if (field === "motorMassG") next.prop.motorMass = clamp(Number(value), 0, 500) / 1000;
      else if (field === "batteryMassG") next.prop.batteryMass = clamp(Number(value), 0, 1000) / 1000;
      else if (field === "blades") next.prop.blades = clamp(Math.round(Number(value)), 2, 5);
      else if (field === "mountMode" && ["nose-flush", "nose-recessed", "wing-embedded", "pylon-top"].includes(value)) {
        next.prop.mountMode = value;
        next.prop.installed = true;
        const wingLE = clamp((next.fuselage?.wingStation ?? 0.26) + (next.wing?.xOffset || 0), 0.02, next.fuselage.length - 0.02);
        if (value === "wing-embedded") next.prop.x = wingLE;
        else if (value === "pylon-top") next.prop.x = clamp(wingLE + 0.02, 0.03, next.fuselage.length - 0.02);
        else next.prop.x = clamp(0.03, 0.01, next.fuselage.length * 0.25);
      }
    } else if (sel === "gear") {
      if (field === "installed") next.gear.installed = Boolean(value);
      else if (field === "massG") next.gear.mass = clamp(Number(value), 0, 500) / 1000;
    } else if (sel === "skin") {
      if (field === "skinId" && ["paper", "foam", "balsa"].includes(value)) next.skin.id = value;
      else if (field === "airfoil" && C.AIRFOILS?.[value]) next.wing.airfoil = value;
    }
    return C.readModel(next);
  }

  function commitAssemblyEdit(sel, field, value) {
    const ui = V.ui;
    const m = ui?.State?.model;
    if (!ui || !m) return null;
    const prev = copy(m);
    try {
      const validated = editStandardAssembly(m, sel, field, value);
      V.editor?.remember?.(prev);
      ui.State.model = validated;
      V.editor?.remember?.(validated);
      ui.save();
      ui.renderAll();
      return validated;
    } catch (err) {
      ui.toast?.(err.message);
      return null;
    }
  }

  /* ---------------- 7. ОТРИСОВКА ГИЗМО И ОВЕРЛЕЯ НА 3D-СЦЕНЕ ---------------- */
  const AXIS_COLOR = { x: "#E04F33", y: "#2D8A56", z: "#2563EB" };

  function drawOverlay(ctx, cam, w, h, m) {
    state.gizmoHitBoxes = [];
    if (!isBlender() || !ctx || !cam) return;

    // 1. Каркас (Wireframe) при Z = wire
    if (state.shading === "wire") {
      const R = V.render3d;
      const mesh = filterVisibleMesh(R.buildMesh(m, { webVsp: false, explode: V.ui.State.explode }));
      ctx.save();
      ctx.strokeStyle = "rgba(32, 48, 40, 0.36)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      const proj = mesh.verts.map((v) => R.project(cam, v, w, h));
      for (let i = 0; i < mesh.faces.length; i += 2) {
        const f = mesh.faces[i];
        const pts = f.v.map((idx) => proj[idx]);
        if (pts.some((p) => !p)) continue;
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
        ctx.closePath();
      }
      ctx.stroke();
      ctx.restore();
    }

    // 2. Бесконечная направляющая ось при модальном режиме G/R/S
    const part = selectedCustomPart(m);
    const asmGizmo = !part ? assemblyGizmoSpec(V.ui?.State?.selection, m) : null;
    if (!part && !asmGizmo) return;
    const R = V.render3d;
    const origin = part ? part.position : asmGizmo.origin;
    const center = R.project(cam, origin, w, h);
    if (!center) return;

    if (part && state.modal && state.modal.axis !== "all") {
      const ax = state.modal.axis;
      const p1 = R.project(cam, { ...origin, [ax]: origin[ax] - 1.5 }, w, h);
      const p2 = R.project(cam, { ...origin, [ax]: origin[ax] + 1.5 }, w, h);
      if (p1 && p2) {
        ctx.save();
        ctx.strokeStyle = AXIS_COLOR[ax];
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 3. 3D-Гизмо Move / Rotate / Scale
    const mode = part ? (state.modal?.mode || state.tool) : (state.tool === "move" ? "move" : null);
    if (!mode || !["move", "rotate", "scale"].includes(mode)) return;
    const armLen = Math.max(0.06, Math.min(0.16, cam.dist * 0.14));
    const axes = part ? ["x", "y", "z"] : asmGizmo.axes;

    ctx.save();
    ctx.lineCap = "round";
    if (mode === "rotate") {
      const steps = 28;
      for (const ax of axes) {
        const pts = [];
        for (let i = 0; i <= steps; i++) {
          const a = (i / steps) * Math.PI * 2;
          const ca = Math.cos(a) * armLen * 0.85;
          const sa = Math.sin(a) * armLen * 0.85;
          const pt3 =
            ax === "x" ? { x: origin.x, y: origin.y + ca, z: origin.z + sa } :
            ax === "y" ? { x: origin.x + ca, y: origin.y, z: origin.z + sa } :
              { x: origin.x + ca, y: origin.y + sa, z: origin.z };
          const p = R.project(cam, pt3, w, h);
          if (p) pts.push(p);
        }
        if (pts.length > 4) {
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
          ctx.strokeStyle = "rgba(255,255,255,0.72)";
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.strokeStyle = AXIS_COLOR[ax];
          ctx.lineWidth = 2.2;
          ctx.stroke();
          const handle = pts[Math.floor(pts.length / 4)];
          state.gizmoHitBoxes.push({ mode: "rotate", axis: ax, x: handle.x, y: handle.y, r: 16 });
        }
      }
    } else {
      for (const ax of axes) {
        const tip3 = { ...origin, [ax]: origin[ax] + armLen };
        const tip = R.project(cam, tip3, w, h);
        if (!tip) continue;
        const dx = tip.x - center.x;
        const dy = tip.y - center.y;
        const len = Math.hypot(dx, dy);
        if (len < 6) continue;
        const ux = dx / len;
        const uy = dy / len;

        ctx.beginPath();
        ctx.moveTo(center.x, center.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.strokeStyle = "rgba(255,255,255,0.8)";
        ctx.lineWidth = 4.6;
        ctx.stroke();
        ctx.strokeStyle = AXIS_COLOR[ax];
        ctx.lineWidth = 2.6;
        ctx.stroke();

        ctx.fillStyle = AXIS_COLOR[ax];
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.4;
        if (mode === "move") {
          ctx.beginPath();
          ctx.moveTo(tip.x + ux * 9, tip.y + uy * 9);
          ctx.lineTo(tip.x - uy * 5, tip.y + ux * 5);
          ctx.lineTo(tip.x + uy * 5, tip.y - ux * 5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillRect(tip.x - 5, tip.y - 5, 10, 10);
          ctx.strokeRect(tip.x - 5, tip.y - 5, 10, 10);
        }
        ctx.font = '700 11px "JetBrains M", monospace';
        ctx.fillStyle = AXIS_COLOR[ax];
        ctx.fillText(ax.toUpperCase(), tip.x + ux * 13 - 3, tip.y + uy * 13 + 3);

        state.gizmoHitBoxes.push({
          kind: part ? "part" : "assembly",
          sel: asmGizmo?.sel || null,
          mode,
          axis: ax,
          x: tip.x,
          y: tip.y,
          x0: center.x,
          y0: center.y,
          ux,
          uy,
          len,
          r: 15
        });
      }
    }
    ctx.restore();
  }

  function hitGizmo(x, y) {
    if (!isBlender()) return null;
    for (const box of state.gizmoHitBoxes) {
      if (Math.hypot(x - box.x, y - box.y) <= box.r) return box;
      if (box.x0 != null && box.len > 10) {
        const t = clamp(((x - box.x0) * box.ux + (y - box.y0) * box.uy) / box.len, 0.15, 1);
        const px = box.x0 + box.ux * box.len * t;
        const py = box.y0 + box.uy * box.len * t;
        if (Math.hypot(x - px, y - py) <= 9) return box;
      }
    }
    return null;
  }

  function handlePointerDown(e, canvas) {
    if (!isBlender()) return false;
    if (state.modal) {
      if (e.button === 2) cancelModal();
      else commitModal();
      return true;
    }
    if (e.button !== 0) return false;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = hitGizmo(x, y);
    if (!hit) return false;
    const part = selectedCustomPart();
    const m = V.ui?.State?.model;
    if (!part && !(hit.kind === "assembly" && m)) return false;

    state.gizmoDrag = {
      kind: part ? "part" : "assembly",
      sel: hit.sel || V.ui?.State?.selection,
      mode: hit.mode,
      axis: hit.axis,
      basePart: part ? copy(part) : null,
      baseModel: !part ? copy(m) : null,
      startX: e.clientX,
      startY: e.clientY,
      ux: hit.ux ?? 1,
      uy: hit.uy ?? 0,
      pxPerM: hit.len ? hit.len / Math.max(0.06, Math.min(0.16, (V.studio?.camera?.()?.dist || 1) * 0.14)) : 450,
      pointerId: e.pointerId
    };
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    return true;
  }

  function handlePointerMove(e) {
    if (state.modal) {
      if (!state.modal.anchorClient) state.modal.anchorClient = { x: e.clientX, y: e.clientY };
      const dx = e.clientX - state.modal.anchorClient.x;
      const dy = e.clientY - state.modal.anchorClient.y;
      const raw = state.modal.mode === "move"
        ? (dx - dy) * 0.0012
        : state.modal.mode === "rotate"
          ? dx * 0.015
          : (dx - dy) * 0.005;
      if (!state.modal.buffer) applyModalPreview(raw);
      return true;
    }
    if (!state.gizmoDrag) return false;
    const d = state.gizmoDrag;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    const along = d.mode === "rotate" ? dx * 0.015 : (dx * d.ux + dy * d.uy) / d.pxPerM;
    const delta = d.mode === "scale" ? along * 3.5 : along;
    const snap = e.ctrlKey ? (d.mode === "move" ? state.snapMm : d.mode === "rotate" ? state.snapDeg : 0) : 0;
    if (d.kind === "assembly") {
      const next = applyAssemblyGizmoDelta(d.baseModel, d.sel, d.axis, delta, snap);
      if (next) {
        V.ui.State.model = next;
        V.ui.drawBuilder();
      }
      return true;
    }
    const next = applyTransformDelta(d.basePart, d.mode, d.axis, delta, snap);
    if (next) {
      const m = V.ui.State.model;
      V.ui.State.model = { ...m, parts: (m.parts || []).map((p) => (p.id === next.id ? next : p)) };
      V.ui.drawBuilder();
    }
    return true;
  }

  function handlePointerUp(e, canvas) {
    if (!state.gizmoDrag) return false;
    const d = state.gizmoDrag;
    state.gizmoDrag = null;
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
    if (d.kind === "assembly") {
      const current = V.ui?.State?.model;
      if (current && JSON.stringify(current) !== JSON.stringify(d.baseModel)) {
        try {
          const validated = C.readModel(current);
          V.editor?.remember?.(d.baseModel);
          V.ui.State.model = validated;
          V.editor?.remember?.(validated);
          V.ui.save();
          V.ui.renderAll();
        } catch (err) {
          V.ui.State.model = d.baseModel;
          V.ui.drawBuilder();
          V.ui.toast?.(err.message);
        }
      }
      return true;
    }
    const basePart = d.basePart;
    const current = selectedCustomPart();
    if (current && JSON.stringify(current) !== JSON.stringify(basePart)) {
      const m = V.ui.State.model;
      V.ui.State.model = { ...m, parts: (m.parts || []).map((p) => (p.id === basePart.id ? basePart : p)) };
      commitPart(current);
    }
    return true;
  }

  /* ---------------- 8. МЕНЮ SHIFT+A И ПАНЕЛЬ ИНСТРУМЕНТОВ ---------------- */
  function syncShelf() {
    const doc = root.document;
    if (!doc) return;
    const stage = doc.querySelector("#scr-builder .stagewrap");
    if (!stage) return;
    let shelf = doc.getElementById("bl-shelf");
    if (!isBlender()) {
      if (shelf) shelf.hidden = true;
      closeAddMenu();
      return;
    }
    if (!shelf) {
      shelf = doc.createElement("div");
      shelf.id = "bl-shelf";
      shelf.className = "bl-shelf";
      shelf.setAttribute("role", "toolbar");
      shelf.setAttribute("aria-label", "Инструменты 3D-студии");
      shelf.innerHTML = TOOLS.map((t) =>
        `<button type="button" data-bl-tool="${t.id}" title="${t.title || t.label} (${t.key})" aria-label="${t.title || t.label} (${t.key})" aria-pressed="${state.tool === t.id}">` +
        `${V.lucide.svg(t.icon, 18)}` +
        `<span>${t.label}</span></button>`
      ).join("") +
      `<button type="button" data-bl-shading title="Режим вида: Сплошной / Рентген / Каркас (Z)" aria-label="Режим отображения (Z)">` +
      `${V.lucide.svg("contrast", 18)}` +
      `<span data-bl-shade-label>Вид</span></button>`;
      stage.append(shelf);
      shelf.addEventListener("click", (ev) => {
        const b = ev.target.closest("button");
        if (!b) return;
        if (b.dataset.blTool) triggerTool(b.dataset.blTool);
        else if ("blShading" in b.dataset) cycleShading();
      });
    }
    shelf.hidden = false;
    shelf.querySelectorAll("[data-bl-tool]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.blTool === state.tool));
    });
    const sl = shelf.querySelector("[data-bl-shade-label]");
    if (sl) sl.textContent = ({ solid: "Тело", xray: "Рентген", wire: "Сетка" })[state.shading];
  }

  function cycleShading() {
    const order = ["solid", "xray", "wire"];
    state.shading = order[(order.indexOf(state.shading) + 1) % order.length];
    const interior = root.document?.getElementById?.("studio-interior");
    if (interior) interior.setAttribute("aria-pressed", String(state.shading === "xray"));
    syncShelf();
    V.ui?.drawBuilder?.();
    V.ui?.toast?.("Вид: " + ({ solid: "Сплошной", xray: "Сквозь обшивку", wire: "Проволочный каркас" })[state.shading]);
  }

  function closeAddMenu() {
    state.addMenuOpen = false;
    const menu = root.document?.getElementById?.("bl-add-menu");
    if (menu) menu.hidden = true;
  }

  function toggleAddMenu() {
    const doc = root.document;
    const stage = doc?.querySelector?.("#scr-builder .stagewrap");
    if (!stage) return;
    let menu = doc.getElementById("bl-add-menu");
    if (!menu) {
      menu = doc.createElement("section");
      menu.id = "bl-add-menu";
      menu.className = "bl-add-menu";
      menu.setAttribute("aria-label", "Добавить объект или шаблон");
      stage.append(menu);
    }
    state.addMenuOpen = !state.addMenuOpen;
    menu.hidden = !state.addMenuOpen;
    if (!state.addMenuOpen) return;

    const papers = Array.isArray(V.paperPlanesData) ? V.paperPlanesData : [];
    const groupedParts = PRIMITIVE_GROUPS.map((grp) =>
      `<div class="bl-add-group"><h5>${grp.title}</h5><div class="bl-card-grid">` +
      grp.items
        .map(
          (p) =>
            `<button type="button" class="bl-part-card" data-bl-prim="${p.id}" title="${esc(p.desc)}">` +
            `<span class="bl-part-thumb">${partThumbSvg(p.id)}</span>` +
            `<b>${esc(p.shortName || p.name)}</b>` +
            `<span class="bl-part-badge">${esc(p.badge || "")}</span></button>`
        )
        .join("") +
      `</div></div>`
    ).join("");
    menu.innerHTML =
      `<header><strong>Добавить (Shift+A)</strong><button type="button" data-bl-add-close aria-label="Закрыть меню деталей" title="Закрыть">${V.lucide.svg("x", 16)}</button></header>` +
      `<div class="bl-add-cols">` +
      `<div><h4>Авиационные узлы и детали</h4>${groupedParts}` +
      `</div><div><h4>Стартовые схемы самолётов</h4>` +
      TEMPLATES.map((t) => `<button type="button" data-bl-tpl="${t.id}"><b>${t.name}</b><small>${t.kind} · ${t.hint}</small></button>`).join("") +
      `</div><div><h4>Бумажные самолёты в 3D</h4>` +
      papers.map((p) => `<button type="button" data-bl-paper="${p.id}"><b>${esc(p.name)}</b><small>${esc(p.category)} · ${p.geometry.spanMm}×${p.geometry.lengthMm} мм</small></button>`).join("") +
      `</div></div>`;

    menu.querySelector("[data-bl-add-close]").onclick = closeAddMenu;
    menu.querySelectorAll("[data-bl-prim]").forEach((b) => { b.onclick = () => addPrimitive(b.dataset.blPrim); });
    menu.querySelectorAll("[data-bl-tpl]").forEach((b) => { b.onclick = () => { closeAddMenu(); loadTemplate(b.dataset.blTpl); }; });
    menu.querySelectorAll("[data-bl-paper]").forEach((b) => { b.onclick = () => { closeAddMenu(); loadPaperPlane(b.dataset.blPaper); }; });
  }

  /* ---------------- 9. ИНСПЕКТОР СТУДИИ 3D (BLENDER) ---------------- */
  function renderMotorMountSelector(m) {
    const active = m?.prop?.mountMode || "nose-flush";
    const btns = MOTOR_MOUNT_MODES.map(
      (mode) =>
        `<button type="button" class="bl-mount-btn${active === mode.id ? " is-active" : ""}" ` +
        `data-bl-mount-mode="${mode.id}" aria-pressed="${active === mode.id}" title="${esc(mode.hint)}">` +
        `${esc(mode.label)}</button>`
    ).join("");
    return `<div class="bl-mount-block"><span class="bl-mount-label">Способ вшивки мотора (фанерная моторама)</span><div class="bl-mount-grid">${btns}</div></div>`;
  }

  function renderQuickPartCards() {
    const cards = QUICK_AVIATION_PARTS.map(
      (q) =>
        `<button type="button" class="bl-part-card" data-bl-prim="${q.id}" title="Добавить: ${esc(q.label)}">` +
        `<span class="bl-part-thumb">${partThumbSvg(q.id)}</span>` +
        `<b>${esc(q.label)}</b>` +
        `<span class="bl-part-badge">${esc(q.badge)}</span></button>`
    ).join("");
    return `<section class="bl-box"><h3>Добавить деталь в модель</h3><div class="bl-quick-adds bl-card-grid">${cards}</div></section>`;
  }

  function setMotorMountMode(mode) {
    const updated = commitAssemblyEdit("prop", "mountMode", mode);
    if (updated) {
      const spec = MOTOR_MOUNT_MODES.find((x) => x.id === mode);
      V.ui?.toast?.("Моторама: " + (spec ? spec.label : mode));
    }
    return updated;
  }

  function renderStandardAssemblyBox(sel, m) {
    const deg = (r) => round(U.deg(r), 1);
    const mm = (v) => round(U.mm(v), 1);
    const numField = (field, label, val, min, max, step = 1) =>
      `<label class="bl-asm-field"><span>${label}</span><input type="number" step="${step}" min="${min}" max="${max}" data-bl-asm-field="${field}" value="${val}"></label>`;
    const tglField = (field, label, on, disabled = false) =>
      `<label class="bl-asm-toggle"><input type="checkbox" data-bl-asm-toggle="${field}"${on ? " checked" : ""}${disabled ? " disabled" : ""}><span>${label}</span></label>`;
    const airfoilSelect = (field, val) =>
      `<label class="bl-asm-field bl-asm-wide"><span>Профиль</span><select data-bl-asm-select="${field}">` +
      Object.values(C.AIRFOILS || {}).map((a) => `<option value="${a.id}"${val === a.id ? " selected" : ""}>${esc(a.name)}</option>`).join("") +
      `</select></label>`;
    const skinSelect = (val) =>
      `<label class="bl-asm-field bl-asm-wide"><span>Обшивка</span><select data-bl-asm-select="skinId">` +
      [["paper", "Бумага и рейка (360 г/м²)"], ["foam", "Пенокартон (300 г/м²)"], ["balsa", "Бальза (420 г/м²)"]]
        .map(([v, t]) => `<option value="${v}"${val === v ? " selected" : ""}>${t}</option>`).join("") +
      `</select></label>`;

    let title = "Узел самолёта";
    let bodyHtml = "";
    if (sel === "wing" || sel === "wingL" || sel === "wingR") {
      title = sel === "wingL" ? "Крыло · Левая консоль" : sel === "wingR" ? "Крыло · Правая консоль" : "Крыло (основное)";
      bodyHtml += `<div class="bl-asm-toggles">` +
        tglField("leftInstalled", "Левая консоль", m.wing.leftInstalled) +
        tglField("rightInstalled", "Правая консоль", m.wing.rightInstalled) + `</div>`;
      bodyHtml += `<div class="bl-asm-grid">`;
      if (sel === "wingL") bodyHtml += numField("leftSpanScalePct", "Длина лев., %", round(m.wing.leftSpanScale * 100, 0), 1, 200, 1);
      if (sel === "wingR") bodyHtml += numField("rightSpanScalePct", "Длина прав., %", round(m.wing.rightSpanScale * 100, 0), 1, 200, 1);
      bodyHtml += numField("spanMm", "Размах, мм", mm(m.wing.span), 200, 2400, 5);
      if (!m.wing.planform) {
        bodyHtml += numField("rootChordMm", "Хорда корня, мм", mm(m.wing.rootChord), 30, 500, 1);
        bodyHtml += numField("tipChordMm", "Хорда конца, мм", mm(m.wing.tipChord), 15, 400, 1);
        bodyHtml += numField("sweepDeg", "Стреловидн., °", deg(m.wing.sweep), -20, 55, 0.5);
      }
      bodyHtml += numField("dihedralDeg", "Поперечное V, °", deg(m.wing.dihedral), -10, 20, 0.5);
      bodyHtml += numField("incidenceDeg", "Угол уст., °", deg(m.wing.incidence), -6, 12, 0.5);
      bodyHtml += numField("wingStationMm", "От носа, мм", mm(m.fuselage.wingStation), 20, Math.round(m.fuselage.length * 1000) - 20, 5);
      bodyHtml += numField("mountZMm", "Высота Z, мм", mm(m.wing.mountZ), -100, 140, 1);
      bodyHtml += airfoilSelect("airfoil", m.wing.airfoil);
      bodyHtml += `</div>`;
      if (m.wing.planform) bodyHtml += `<p class="bl-muted" style="margin-top:6px">Хорды заданы контуром (изменяются в «Рисовании»).</p>`;
    } else if (sel === "upperWing") {
      title = "Верхнее крыло (биплан)";
      bodyHtml += `<div class="bl-asm-toggles">` + tglField("installed", "Установлено", m.upperWing.installed) + `</div>`;
      bodyHtml += `<div class="bl-asm-grid">` +
        numField("spanMm", "Размах, мм", mm(m.upperWing.span), 200, 2400, 5) +
        numField("rootChordMm", "Хорда корня, мм", mm(m.upperWing.rootChord), 30, 500, 1) +
        numField("tipChordMm", "Хорда конца, мм", mm(m.upperWing.tipChord), 15, 400, 1) +
        numField("sweepDeg", "Стреловидн., °", deg(m.upperWing.sweep), -20, 55, 0.5) +
        numField("dihedralDeg", "Поперечное V, °", deg(m.upperWing.dihedral), -10, 20, 0.5) +
        numField("incidenceDeg", "Угол уст., °", deg(m.upperWing.incidence), -6, 12, 0.5) +
        numField("xOffsetMm", "Сдвиг X, мм", mm(m.upperWing.xOffset), -200, 200, 1) +
        numField("mountZMm", "Высота Z, мм", mm(m.upperWing.mountZ), 25, 300, 1) +
        airfoilSelect("airfoil", m.upperWing.airfoil) + `</div>`;
    } else if (sel === "fuselage") {
      title = "Корпус (фюзеляж)";
      bodyHtml += `<div class="bl-asm-grid">` +
        numField("length", "Длина, мм", mm(m.fuselage.length), 200, 2000, 10) +
        numField("width", "Ширина, мм", mm(m.fuselage.width), 6, 200, 1) +
        numField("height", "Высота, мм", mm(m.fuselage.height), 10, 200, 1) +
        numField("wingStationMm", "Крыло X, мм", mm(m.fuselage.wingStation), 20, Math.round(m.fuselage.length * 1000) - 20, 5) +
        numField("tailStationMm", "Хвост X, мм", mm(m.fuselage.tailStation), 50, Math.round(m.fuselage.length * 1000) - 5, 5) +
        skinSelect(m.skin.id) + `</div>`;
    } else if (sel === "htail" || sel === "vtail") {
      title = sel === "htail" ? "Стабилизатор (ГО)" : "Киль (ВО)";
      bodyHtml += `<div class="bl-asm-toggles">` + tglField("installed", "Оперение установлено", m.tail.installed) + `</div>`;
      bodyHtml += `<div class="bl-asm-grid">` +
        numField("hSpan", "Размах ГО, мм", mm(m.tail.hSpan), 60, 800, 5) +
        numField("hChord", "Хорда ГО, мм", mm(m.tail.hChord), 25, 250, 1) +
        numField("vHeight", "Высота киля, мм", mm(m.tail.vHeight), 20, 300, 5) +
        numField("vChord", "Хорда киля, мм", mm(m.tail.vChord), 25, 250, 1) +
        numField("armMm", "Плечо, мм", mm(m.tail.arm), 50, 700, 5) +
        numField("hIncidenceDeg", "Угол ГО, °", deg(m.tail.hIncidence), -8, 8, 0.5) +
        numField("mountZMm", "Высота Z, мм", mm(m.tail.mountZ), -30, 200, 1) + `</div>`;
    } else if (sel === "prop") {
      title = "Силовая установка";
      bodyHtml += `<div class="bl-asm-toggles">` + tglField("installed", "Мотор установлен", m.prop.installed) + `</div>`;
      bodyHtml += renderMotorMountSelector(m);
      bodyHtml += `<div class="bl-asm-grid">` +
        numField("maxThrust", "Тяга, Н", round(m.prop.maxThrust, 2), 0, 12, 0.05) +
        numField("xMm", "Позиция X, мм", mm(m.prop.x), 0, Math.round(m.fuselage.length * 1000), 1) +
        numField("motorMassG", "Масса мотора, г", round(m.prop.motorMass * 1000, 1), 0, 300, 1) +
        numField("batteryMassG", "Батарея, г", round(m.prop.batteryMass * 1000, 1), 0, 500, 1) +
        numField("blades", "Лопастей, шт", m.prop.blades, 2, 5, 1) + `</div>`;
    } else if (sel === "gear") {
      title = "Шасси";
      const detailed = V.gearAssembly?.active?.(m);
      bodyHtml += `<div class="bl-asm-toggles">` + tglField("installed", detailed ? "Собрано из деталей" : "Шасси установлено", m.gear.installed || detailed, !!detailed) + `</div>`;
      bodyHtml += `<div class="bl-asm-grid">` +
        numField("massG", "Масса шасси, г", round(m.gear.mass * 1000, 1), 0, 300, 1) + `</div>`;
    } else if (sel === "ballast") {
      title = "Груз (балансировка ЦМ)";
      bodyHtml += `<div class="bl-asm-grid">` +
        numField("massG", "Масса груза, г", round(m.ballast.mass * 1000, 1), 0, 500, 1) +
        numField("xMm", "От носа X, мм", mm(m.ballast.x), 0, Math.round(m.fuselage.length * 1000), 5) + `</div>`;
    } else if (sel === "skin") {
      title = "Обшивка и профиль";
      bodyHtml += `<div class="bl-asm-grid">` +
        skinSelect(m.skin.id) +
        airfoilSelect("airfoil", m.wing.airfoil) + `</div>`;
    } else {
      return "";
    }

    return `<section class="bl-box"><h3>${title}</h3>${bodyHtml}</section>` + renderQuickPartCards();
  }

  function renderInspector(body, tabs) {
    if (!body) return false;
    syncShelf();
    if (tabs) {
      tabs.querySelectorAll("[data-itab]").forEach((el) => el.remove());
    }
    const m = V.ui.State.model;
    const part = selectedCustomPart(m);
    const papers = Array.isArray(V.paperPlanesData) ? V.paperPlanesData : [];
    const flight = V.studioLego?.flightCheck?.(m);

    const tplOptions = TEMPLATES.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join("");
    const paperOptions = papers.map((p) => `<option value="${p.id}"${m.paperSourceId === p.id ? " selected" : ""}>${esc(p.name)} (${p.geometry.spanMm} мм)</option>`).join("");

    let html = `<div class="bl-inspector">`;
    html += `<section class="bl-box"><h3>Быстрый старт: любой самолёт</h3>` +
      `<div class="bl-quick-row"><select id="bl-tpl-pick" aria-label="Схема самолёта"><option value="">Выбрать схему…</option>${tplOptions}</select>` +
      `<button type="button" class="btn btn-sm" id="bl-add-open">+ Объект</button></div>` +
      `<div class="bl-quick-row"><select id="bl-paper-pick" aria-label="Бумажный самолёт в 3D"><option value="">Бумажный в 3D…</option>${paperOptions}</select>` +
      `<button type="button" class="btn btn-sm" id="bl-open-pp">Складка</button></div></section>`;

    if (flight) {
      const cls = flight.status === "ready" ? "ok" : flight.status === "grounded" ? "bad" : "warn";
      html += `<div class="bl-flight bl-flight-${cls}"><strong>${esc(flight.headline || "")}</strong><span>${esc(flight.advice || "")}</span></div>`;
    }

    if (part) {
      const deg = (r) => round(U.deg(r), 1);
      const mm = (v) => round(U.mm(v), 1);
      const vecRow = (prop, label, vals, step) =>
        `<div class="bl-vec"><span>${label}</span><div>` +
        ["x", "y", "z"].map((ax, i) => `<label><b>${ax.toUpperCase()}</b><input type="number" step="${step}" data-bl-vec="${prop}-${ax}" value="${vals[i]}"></label>`).join("") +
        `</div></div>`;
      html += `<section class="bl-box"><h3>Трансформация: ${esc(part.name)}</h3>` +
        vecRow("position", "Позиция, мм", [mm(part.position.x), mm(part.position.y), mm(part.position.z)], 1) +
        vecRow("rotation", "Поворот, °", [deg(part.rotation.x), deg(part.rotation.y), deg(part.rotation.z)], 1) +
        vecRow("size", "Размер, мм", [mm(part.size.x), mm(part.size.y), mm(part.size.z)], 1) +
        `<div class="bl-snap-row"><label>Шаг сетки <select id="bl-snap-mm"><option value="0"${state.snapMm === 0 ? " selected" : ""}>Без</option><option value="1"${state.snapMm === 1 ? " selected" : ""}>1 мм</option><option value="5"${state.snapMm === 5 ? " selected" : ""}>5 мм</option><option value="10"${state.snapMm === 10 ? " selected" : ""}>10 мм</option></select></label>` +
        `<label>Материал <select id="bl-part-mat"><option value="foam"${part.material === "foam" ? " selected" : ""}>Пена</option><option value="balsa"${part.material === "balsa" ? " selected" : ""}>Бальза</option><option value="plastic"${part.material === "plastic" ? " selected" : ""}>Пластик</option><option value="custom"${part.material === "custom" ? " selected" : ""}>Бумага / Свой</option></select></label></div>` +
        `<div class="bl-op-grid">` +
        `<button type="button" data-bl-act="edit">${part.type === "sketch" ? "Вершины контура" : "В контур (Edit)"}</button>` +
        `<button type="button" data-bl-act="dup">Копия (Shift+D)</button>` +
        `<button type="button" data-bl-act="mirror">Зеркало (M)</button>` +
        `<button type="button" data-bl-act="cut">Разрез (Ctrl+R)</button>` +
        `<button type="button" data-bl-act="bevel">Фаска / Скругл.</button>` +
        `<button type="button" data-bl-act="del" class="danger">Удалить (X)</button>` +
        `</div></section>`;
    } else {
      html += renderStandardAssemblyBox(V.ui.State.selection, m);
    }

    if (V.airframeAdvisor?.renderAdvisorMarkup) {
      html += `<div class="bl-advisor-host">${V.airframeAdvisor.renderAdvisorMarkup(m)}</div>`;
      if (m.prop?.installed && V.ui.State.selection !== "prop") {
        html += `<section class="bl-box"><h3>Вшивка мотора и моторама</h3>${renderMotorMountSelector(m)}</section>`;
      }
    }

    html += `<details class="bl-keys"><summary>Горячие клавиши Blender</summary>` +
      `<ul><li><kbd>G</kbd> / <kbd>R</kbd> / <kbd>S</kbd> — переместить, повернуть, масштаб</li>` +
      `<li><kbd>X</kbd> / <kbd>Y</kbd> / <kbd>Z</kbd> (во время G/R/S) — фиксация оси + ввод числа</li>` +
      `<li><kbd>Shift+A</kbd> — добавить деталь/шаблон, <kbd>Shift+D</kbd> — копия</li>` +
      `<li><kbd>Tab</kbd> — вершины/рёбра, <kbd>H</kbd>/<kbd>Alt+H</kbd> — скрыть/показать</li>` +
      `<li><kbd>Z</kbd> — тело / рентген / каркас, <kbd>1</kbd>/<kbd>3</kbd>/<kbd>7</kbd>/<kbd>0</kbd> — виды</li></ul></details>`;
    html += `</div>`;
    body.innerHTML = html;

    body.querySelector("#bl-tpl-pick").onchange = (e) => { if (e.target.value) loadTemplate(e.target.value); };
    body.querySelector("#bl-paper-pick").onchange = (e) => { if (e.target.value) loadPaperPlane(e.target.value); };
    body.querySelector("#bl-add-open").onclick = toggleAddMenu;
    body.querySelector("#bl-open-pp").onclick = () => V.ui.go("paper-planes");

    body.querySelectorAll("[data-bl-prim]").forEach((b) => { b.onclick = () => addPrimitive(b.dataset.blPrim); });
    body.querySelectorAll("[data-bl-mount-mode]").forEach((b) => {
      b.onclick = () => setMotorMountMode(b.dataset.blMountMode);
    });
    if (V.airframeAdvisor?.wireAdvisorEvents) {
      V.airframeAdvisor.wireAdvisorEvents(body);
    }
    const sel = V.ui.State.selection;
    body.querySelectorAll("[data-bl-asm-field]").forEach((inp) => {
      inp.onchange = () => {
        if (!Number.isFinite(inp.valueAsNumber)) return;
        commitAssemblyEdit(sel, inp.dataset.blAsmField, inp.valueAsNumber);
      };
    });
    body.querySelectorAll("[data-bl-asm-toggle]").forEach((chk) => {
      chk.onchange = () => commitAssemblyEdit(sel, chk.dataset.blAsmToggle, chk.checked);
    });
    body.querySelectorAll("[data-bl-asm-select]").forEach((s) => {
      s.onchange = () => commitAssemblyEdit(sel, s.dataset.blAsmSelect, s.value);
    });
    if (part) {
      body.querySelectorAll("[data-bl-vec]").forEach((inp) => {
        inp.onchange = () => {
          const v = inp.valueAsNumber;
          if (!Number.isFinite(v)) return;
          const [prop, ax] = inp.dataset.blVec.split("-");
          const next = copy(part);
          if (prop === "position") { next.position[ax] = clamp(U.m(v), -2.95, 2.95); next.mount = null; }
          else if (prop === "rotation") { next.rotation[ax] = clamp(U.rad(v), -2 * Math.PI, 2 * Math.PI); }
          else if (prop === "size" && next.type !== "brep") { next.size[ax] = clamp(U.m(v), 0.002, 1.95); delete next.cad; }
          commitPart(next);
        };
      });
      body.querySelector("#bl-snap-mm").onchange = (e) => { state.snapMm = Number(e.target.value) || 0; };
      body.querySelector("#bl-part-mat").onchange = (e) => {
        const next = copy(part);
        if (e.target.value === "custom" && next.mass === null) {
          next.mass = clamp(V.partGeometry.properties(next).mass, 0.00001, 5);
        }
        next.material = e.target.value;
        commitPart(next);
      };
      body.querySelectorAll("[data-bl-act]").forEach((b) => {
        b.onclick = () => {
          const a = b.dataset.blAct;
          if (a === "edit") triggerTool("edit");
          else if (a === "dup") duplicateSelected();
          else if (a === "del") deleteSelected();
          else if (a === "mirror") triggerTool("mirror");
          else if (a === "cut") triggerTool("cut");
          else if (a === "bevel") triggerTool("bevel");
        };
      });
    }
    V.wingShaper?.mountInspectorCard?.(body);
    return true;
  }

  /* ---------------- 10. ГЛОБАЛЬНАЯ КЛАВИАТУРА BLENDER ---------------- */
  function wireKeyboard() {
    const doc = root.document;
    if (!doc || state.keyWired) return;
    state.keyWired = true;
    doc.addEventListener("keydown", (e) => {
      if (!isBlender()) return;
      if (doc.querySelector("dialog[open]")) return;
      if (e.target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable=false])")) return;

      if (state.modal) {
        const k = e.key.toLowerCase();
        if (k === "escape") { e.preventDefault(); cancelModal(); return; }
        if (k === "enter") { e.preventDefault(); commitModal(); return; }
        if (k === "x" || k === "y" || k === "z") {
          e.preventDefault();
          state.modal.axis = k;
          const n = parseModalNumber(state.modal.buffer);
          applyModalPreview(n !== null ? (state.modal.mode === "move" ? n / 1000 : state.modal.mode === "rotate" ? U.rad(n) : n / 100 - 1) : state.modal.currentDelta);
          return;
        }
        if (k === "backspace") {
          e.preventDefault();
          state.modal.buffer = state.modal.buffer.slice(0, -1);
          const n = parseModalNumber(state.modal.buffer);
          if (n !== null) applyModalPreview(state.modal.mode === "move" ? n / 1000 : state.modal.mode === "rotate" ? U.rad(n) : n / 100 - 1);
          else updateModalBanner();
          return;
        }
        if (/^[0-9.,-]$/.test(e.key)) {
          e.preventDefault();
          state.modal.buffer += e.key;
          const n = parseModalNumber(state.modal.buffer);
          if (n !== null) applyModalPreview(state.modal.mode === "move" ? n / 1000 : state.modal.mode === "rotate" ? U.rad(n) : n / 100 - 1);
          else updateModalBanner();
          return;
        }
        return;
      }

      if (state.addMenuOpen && e.key === "Escape") { e.preventDefault(); closeAddMenu(); return; }
      if (e.ctrlKey || e.metaKey) {
        if (e.code === "KeyB") { e.preventDefault(); triggerTool("bevel"); }
        else if (e.code === "KeyR") { e.preventDefault(); triggerTool("cut"); }
        return;
      }
      if (e.shiftKey && e.code === "KeyA") { e.preventDefault(); toggleAddMenu(); return; }
      if (e.shiftKey && e.code === "KeyD") { e.preventDefault(); duplicateSelected(); return; }
      if (e.altKey && e.code === "KeyH") { e.preventDefault(); showAllHidden(); return; }
      if (e.altKey || e.shiftKey) return;

      switch (e.code) {
        case "KeyG": e.preventDefault(); startModal("move"); break;
        case "KeyR": e.preventDefault(); startModal("rotate"); break;
        case "KeyS": e.preventDefault(); startModal("scale"); break;
        case "KeyW": e.preventDefault(); triggerTool("select"); break;
        case "KeyE": e.preventDefault(); triggerTool("extrude"); break;
        case "KeyM": e.preventDefault(); triggerTool("mirror"); break;
        case "KeyH": e.preventDefault(); if (V.ui.State.selection) toggleHidden(V.ui.State.selection); break;
        case "KeyZ": e.preventDefault(); cycleShading(); break;
        case "KeyX":
        case "Delete": e.preventDefault(); deleteSelected(); break;
        case "Tab": e.preventDefault(); triggerTool("edit"); break;
        case "Digit1": case "Numpad1": e.preventDefault(); V.ui.setBuilderView("front"); V.ui.drawBuilder(); break;
        case "Digit3": case "Numpad3": e.preventDefault(); V.ui.setBuilderView("side"); V.ui.drawBuilder(); break;
        case "Digit7": case "Numpad7": e.preventDefault(); V.ui.setBuilderView("top"); V.ui.drawBuilder(); break;
        case "Digit0": case "Numpad0": e.preventDefault(); V.ui.setBuilderView("iso"); V.ui.drawBuilder(); break;
      }
    });
  }

  function init() {
    wireKeyboard();
    syncShelf();
  }

  if (root.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init);
    else init();
  }

  V.studioBlender = {
    TEMPLATES,
    TOOLS,
    PRIMITIVES,
    PRIMITIVE_GROUPS,
    MOTOR_MOUNT_MODES,
    partThumbSvg,
    setMotorMountMode,
    createFromTemplate,
    paperPlaneToModel,
    loadTemplate,
    loadPaperPlane,
    buildAviationPart,
    addPrimitive,
    assemblyGizmoSpec,
    applyAssemblyGizmoDelta,
    editStandardAssembly,
    commitAssemblyEdit,
    parseModalNumber,
    snapValue,
    applyTransformDelta,
    isBlender,
    isHidden,
    toggleHidden,
    showAllHidden,
    filterVisibleMesh,
    drawOverlay,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    renderInspector,
    syncShelf,
    startModal,
    commitModal,
    cancelModal,
    state,
    init
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
