/* ВЗЛЁТ LAB · LEGO-режим сборки («Сборка · Блоки») и проверка лётной годности */
(function (root) {
  "use strict";

  const VZ = root.VZ = root.VZ || {};
  const LS_SOUND = "vzlet_lego_sound";
  const SNAP_RADIUS_PX = 76;

  const blockIcons = {
    wing: "plane",
    upperWing: "layers",
    htail: "move-horizontal",
    vtail: "triangle-right",
    prop: "fan",
    gear: "disc",
    ballast: "weight",
    skin: "layers",
    custom: "box",
    soundOn: "volume-2",
    soundOff: "volume-x",
    check: "check",
    warn: "triangle-alert",
    grip: "grip-vertical"
  };
  function svgIcon(name, size = 20) {
    return VZ.lucide.svg(blockIcons[name] || "box", size);
  }

  function skinDensity(m) {
    return m?.skin?.id === "balsa" ? 0.42 : m?.skin?.id === "foam" ? 0.30 : 0.36;
  }

  function skinLabel(id) {
    return ({ paper: "Бумага", foam: "Пенокартон", balsa: "Бальза" })[id] || "Бумага";
  }

  function estimatePropMassKg(m) {
    const C = VZ.core;
    const mp = C.massProps(m);
    if (m.prop?.installed) return mp.propMass;
    const passport = m.prop?.passportId && VZ.drivePassports?.get?.(m.prop.passportId);
    if (passport) return (passport.motorKg || 0) + (m.prop.batteryMass || 0);
    return (m.prop?.motorMass || 0) + (m.prop?.batteryMass || 0);
  }

  function estimateUpperWingMassKg(m) {
    const C = VZ.core;
    if (m.upperWing?.installed) {
      const mp = C.massProps(m);
      return mp.upperWingMass + mp.strutMass;
    }
    const probe = { ...m, upperWing: { ...m.upperWing, installed: true } };
    const ug = C.upperWingGeometry ? C.upperWingGeometry(probe) : { installedArea: 0, half: 0 };
    const g = C.wingGeometry(m);
    const wingMass = (ug.installedArea || 0) * skinDensity(m);
    const strutCount = (m.wing?.leftInstalled ? 2 : 0) + (m.wing?.rightInstalled ? 2 : 0);
    const strutH = Math.max(0.015, Math.abs((m.upperWing?.mountZ || 0.115) - (m.wing?.mountZ || 0)));
    const strutLen = Math.hypot(strutH, Math.abs((ug.half || 0) - (g.half || 0)) * 0.16);
    return wingMass + strutCount * 0.006 * 0.004 * strutLen * 180;
  }

  function estimateWingMassKg(m) {
    const C = VZ.core;
    if (m.wing?.leftInstalled && m.wing?.rightInstalled) return C.massProps(m).wingMass;
    const g = C.wingGeometry(m);
    const fullArea = (g.left?.area || 0) + (g.right?.area || 0);
    if (fullArea > 0) return fullArea * skinDensity(m);
    const half = (m.wing?.span || 0.9) * 0.5;
    return half * ((m.wing?.rootChord || 0.11) + (m.wing?.tipChord || 0.07)) * skinDensity(m);
  }

  const BLOCKS = [
    {
      id: "wing",
      name: "Крыло",
      selection: "wing",
      socket: "wing",
      hint: "Две консоли дают подъёмную силу",
      isInstalled: (m) => !!(m.wing?.leftInstalled && m.wing?.rightInstalled),
      statusText: (m) => {
        if (m.wing?.leftInstalled && m.wing?.rightInstalled) return "На месте";
        if (m.wing?.leftInstalled || m.wing?.rightInstalled) return "Одна консоль";
        return "Не стоит";
      },
      massG: (m) => Math.round(estimateWingMassKg(m) * 1000),
      apply: (next, on) => {
        next.wing = { ...next.wing, leftInstalled: on, rightInstalled: on };
        return next;
      }
    },
    {
      id: "upperWing",
      name: "Верхнее крыло биплана",
      selection: "upperWing",
      socket: "wing",
      hint: "Второй ярус на стойках для биплана",
      isInstalled: (m) => !!m.upperWing?.installed,
      statusText: (m) => (m.upperWing?.installed ? "На месте" : "Не стоит"),
      massG: (m) => Math.round(estimateUpperWingMassKg(m) * 1000),
      apply: (next, on) => {
        next.upperWing = { ...next.upperWing, installed: on };
        return next;
      }
    },
    {
      id: "htail",
      name: "Стабилизатор",
      selection: "htail",
      socket: "tail",
      hint: "Горизонтальное оперение держит тангаж",
      isInstalled: (m) => !!m.tail?.installed,
      statusText: (m) => (m.tail?.installed ? "На месте" : "Не стоит"),
      massG: (m) => Math.round(((m.tail?.hSpan || 0.24) * (m.tail?.hChord || 0.06)) * skinDensity(m) * 1.4 * 1000),
      apply: (next, on) => {
        next.tail = { ...next.tail, installed: on };
        return next;
      }
    },
    {
      id: "vtail",
      name: "Киль",
      selection: "vtail",
      socket: "tail",
      hint: "Вертикальный плавник держит курс",
      isInstalled: (m) => !!m.tail?.installed,
      statusText: (m) => (m.tail?.installed ? "На месте" : "Не стоит"),
      massG: (m) => Math.round(((m.tail?.vHeight || 0.09) * (m.tail?.vChord || 0.06)) * skinDensity(m) * 1.4 * 1000),
      apply: (next, on) => {
        next.tail = { ...next.tail, installed: on };
        return next;
      }
    },
    {
      id: "prop",
      name: "Мотор и винт",
      selection: "prop",
      socket: "prop",
      hint: "Тянет самолёт вперёд",
      isInstalled: (m) => !!m.prop?.installed,
      statusText: (m) => (m.prop?.installed ? "На месте" : "Не стоит"),
      massG: (m) => Math.round(estimatePropMassKg(m) * 1000),
      apply: (next, on) => {
        next.prop = { ...next.prop, installed: on };
        return next;
      }
    },
    {
      id: "gear",
      name: "Шасси",
      selection: "gear",
      socket: "gear",
      hint: "Три опоры для разбега по полосе",
      isInstalled: (m) => !!(m.gear?.installed || VZ.gearAssembly?.active?.(m)),
      statusText: (m) => {
        if (VZ.gearAssembly?.active?.(m)) return "Сборное";
        return m.gear?.installed ? "На месте" : "Не стоит";
      },
      massG: (m) => {
        const mp = VZ.core.massProps(m);
        return Math.round((m.gear?.installed || VZ.gearAssembly?.active?.(m) ? mp.gearMass : (m.gear?.mass || 0.018)) * 1000);
      },
      apply: (next, on) => {
        next.gear = { ...next.gear, installed: on };
        if (!on && VZ.gearAssembly?.active?.(next) && Array.isArray(next.parts)) {
          next.parts = next.parts.filter((p) => !VZ.gearAssembly.isPart(p));
        }
        return next;
      }
    },
    {
      id: "ballast",
      name: "Груз / АКБ",
      selection: "ballast",
      socket: "ballast",
      hint: "Балансирует центр тяжести модели",
      isInstalled: (m) => (m.ballast?.mass || 0) > 0,
      statusText: (m) => ((m.ballast?.mass || 0) > 0 ? "На месте" : "Не стоит"),
      massG: (m) => ((m.ballast?.mass || 0) > 0 ? Math.round(m.ballast.mass * 1000) : 50),
      apply: (next, on, dropPos) => {
        const prevMass = next.ballast?.mass > 0 ? next.ballast.mass : 0.05;
        const len = next.fuselage?.length || 0.56;
        const bayX = Math.min(len * 0.85, (next.fuselage?.wingStation || 0.26) + 0.025);
        const curX = Number.isFinite(next.ballast?.x) ? next.ballast.x : bayX;
        const defaultX = !next.ballast?.mass && Math.abs(curX - 0.2) < 1e-6 ? bayX : curX;
        const x = dropPos && Number.isFinite(dropPos.x)
          ? Math.max(0.03, Math.min(len * 0.85, dropPos.x))
          : defaultX;
        next.ballast = { ...next.ballast, mass: on ? prevMass : 0, x };
        return next;
      }
    },
    {
      id: "skin",
      name: "Обшивка",
      selection: "skin",
      socket: "wing",
      hint: "Материал планера и крыла",
      isInstalled: () => true,
      statusText: (m) => skinLabel(m.skin?.id),
      massG: (m) => {
        const mp = VZ.core.massProps(m);
        return Math.round((mp.wingMass + mp.upperWingMass + mp.tailMass) * 1000);
      },
      apply: (next) => next
    }
  ];

  function socketsFor(m) {
    const C = VZ.core;
    const g = C.wingGeometry(m);
    const L = m.fuselage?.length || 0.56;
    return [
      { id: "prop", label: "Нос · мотор", pos: { x: Math.max(0.012, m.prop?.x || 0.015), y: 0, z: 0 } },
      { id: "wing", label: "Фюзеляж · крыло", pos: { x: (m.fuselage?.wingStation || 0.18) + (m.wing?.xOffset || 0) + 0.25 * (g.mac || 0.1), y: 0, z: m.wing?.mountZ || 0 } },
      { id: "tail", label: "Хвост · оперение", pos: { x: (m.fuselage?.tailStation || 0.48) + (m.tail?.hChord || 0.06) * 0.5, y: 0, z: m.tail?.mountZ || 0 } },
      { id: "gear", label: "Низ · шасси", pos: { x: (m.fuselage?.wingStation || 0.18) + 0.04, y: 0, z: -(m.fuselage?.height || 0.044) * 0.72 } },
      { id: "ballast", label: "Отсек · груз", pos: { x: Number.isFinite(m.ballast?.x) ? m.ballast.x : L * 0.28, y: 0, z: 0 } }
    ];
  }

  function flightCheck(m) {
    const C = VZ.core;
    if (!m || !m.wing || !m.fuselage) {
      return {
        status: "grounded",
        headline: "Модель не готова",
        advice: "Загрузите модель самолёта для проверки.",
        metrics: { hasWing: false, bothWingHalves: false, hasTail: false, hasProp: false, cgPctMac: null, cgOk: false, wingAreaM2: 0, massG: 0, wingLoadingN: null, twr: null, vStall: null, ld: null },
        checks: [],
        issues: ["Нет геометрии модели"]
      };
    }

    const g = C.wingGeometry(m);
    const ug = C.upperWingGeometry ? C.upperWingGeometry(m) : { installedArea: 0 };
    const mp = C.massProps(m);
    const aero = C.steadyAero(m, 10, 4, C.RHO0);
    const totalArea = (g.installedArea || 0) + (ug?.installedArea || 0);
    const hasWing = totalArea > 0;
    const bothWingHalves = !!(m.wing.leftInstalled && m.wing.rightInstalled) || (ug?.installedArea > 0 && !m.wing.leftInstalled && !m.wing.rightInstalled);
    const hasTail = !!m.tail?.installed;
    const isTaillessDesign = Boolean(m.paperSourceId);
    const tailOk = hasTail || isTaillessDesign;
    const cgPctMac = Number.isFinite(mp.cgPctMac) ? mp.cgPctMac : null;
    const cgOk = cgPctMac !== null && (isTaillessDesign ? (cgPctMac >= 12 && cgPctMac <= 45) : (cgPctMac >= 18 && cgPctMac <= 38));
    const weightN = mp.total * C.G0;
    const wingLoadingN = totalArea > 0 ? weightN / totalArea : null;
    const loadingOk = wingLoadingN !== null && wingLoadingN <= 65;
    const hasProp = !!m.prop?.installed;
    const thrustN = hasProp ? C.propThrust(m.prop, 1) : 0;
    const twr = hasProp && weightN > 0 ? thrustN / weightN : null;
    const twrOk = !hasProp || (twr !== null && twr >= 0.22);

    const issues = [];
    if (!hasWing) issues.push("Не установлено крыло");
    else if (!bothWingHalves) issues.push("Не установлена одна из консолей крыла");
    if (!tailOk) issues.push("Не установлено хвостовое оперение");
    if (hasWing && cgPctMac === null) issues.push("Невозможно вычислить центровку");
    else if (hasWing && cgPctMac > (isTaillessDesign ? 45 : 38)) issues.push("Задняя центровка (" + C.F.d1(cgPctMac) + "% САХ)");
    else if (hasWing && cgPctMac < (isTaillessDesign ? 12 : 18)) issues.push("Передняя центровка (" + C.F.d1(cgPctMac) + "% САХ)");
    if (hasWing && !loadingOk) issues.push("Высокая нагрузка на крыло (" + C.F.d1(wingLoadingN) + " Н/м²)");
    if (hasProp && !twrOk) issues.push("Недостаточная тяговооружённость (" + C.F.d2(twr) + ")");

    let status = "ready";
    if (!hasWing || !tailOk) status = "grounded";
    else if (!bothWingHalves || !cgOk || !loadingOk || !twrOk) status = "warn";

    let advice;
    if (!hasWing) advice = "Поставь крыло в гнездо «Фюзеляж · крыло» — оно создаёт подъёмную силу.";
    else if (!bothWingHalves) advice = "Поставь обе консоли крыла для симметрии, иначе самолёт завалится на бок.";
    else if (!tailOk) advice = "Поставь стабилизатор и киль в хвостовое гнездо — они стабилизируют полёт.";
    else if (cgPctMac === null) advice = "Проверь размеры крыла — не удаётся рассчитать среднюю аэродинамическую хорду.";
    else if (cgPctMac > (isTaillessDesign ? 45 : 38)) advice = "Сдвинь груз ближе к носу или добавь балласт в нос: центровка " + C.F.d1(cgPctMac) + "% САХ.";
    else if (cgPctMac < (isTaillessDesign ? 12 : 18)) advice = (m.ballast?.mass > 0
      ? "Сдвинь груз ближе к хвосту или уменьши балласт: центровка "
      : "Поставь груз ближе к хвосту или сдвинь крыло вперёд в CAD: центровка ") + C.F.d1(cgPctMac) + "% САХ.";
    else if (!loadingOk) advice = "Нагрузка на крыло высокая (" + C.F.d1(wingLoadingN) + " Н/м²). Уменьши груз или добавь верхнее крыло.";
    else if (!twrOk) advice = "Тяги не хватает для уверенного разгона. Облегчи груз или переключись в CAD для мощного мотора.";
    else advice = isTaillessDesign && !hasTail
      ? "Бесхвостая дельта / бумажный планер: центровка (" + C.F.d1(cgPctMac) + "% САХ) в допуске — можно запускать!"
      : "Крыло, оперение и центровка (" + C.F.d1(cgPctMac) + "% САХ) в норме — модель готова к Трубе и Полигону.";

    const headline = status === "ready" ? "Полетит!" : status === "warn" ? "Нужна регулировка" : "Не взлетит";

    const checks = [
      {
        id: "wing",
        label: "Крыло",
        ok: hasWing && bothWingHalves,
        value: !hasWing ? "нет" : !bothWingHalves ? "1 консоль" : C.F.d3(totalArea) + " м²"
      },
      {
        id: "tail",
        label: "Оперение",
        ok: tailOk,
        value: hasTail ? "на месте" : isTaillessDesign ? "дельта / бесхвостка" : "нет"
      },
      {
        id: "cg",
        label: "Центровка",
        ok: cgOk,
        value: cgPctMac !== null ? C.F.d1(cgPctMac) + "% САХ" : "—"
      },
      {
        id: "loading",
        label: "Нагрузка на крыло",
        ok: loadingOk,
        value: wingLoadingN !== null ? C.F.d1(wingLoadingN) + " Н/м²" : "—"
      },
      {
        id: "thrust",
        label: "Тяговооружённость",
        ok: twrOk,
        value: hasProp && twr !== null ? C.F.d2(twr) : "планер"
      }
    ];

    return {
      status,
      headline,
      advice,
      metrics: {
        hasWing,
        bothWingHalves,
        hasTail,
        hasProp,
        cgPctMac,
        cgOk,
        wingAreaM2: totalArea,
        massG: Math.round(mp.total * 1000),
        wingLoadingN,
        twr,
        vStall: Number.isFinite(aero.vStall) ? aero.vStall : null,
        ld: Number.isFinite(aero.ld) ? aero.ld : null
      },
      checks,
      issues
    };
  }

  function evaluateMissions(m) {
    const fc = flightCheck(m);
    const C = VZ.core;
    const aero = C.steadyAero(m, 10, 4, C.RHO0);
    const wingBoth = !!(m?.wing?.leftInstalled && m?.wing?.rightInstalled);
    const tailOn = !!m?.tail?.installed;
    const upperOn = !!m?.upperWing?.installed;
    const propOn = !!m?.prop?.installed;
    const gearOn = !!(m?.gear?.installed || VZ.gearAssembly?.active?.(m));
    const ballastOn = (m?.ballast?.mass || 0) >= 0.05 - 1e-6;
    const cgOk = fc.metrics.cgOk;
    const liftOk = aero.area > 0 && aero.lift >= aero.weight * 0.95;

    const list = [
      {
        id: "first-glider",
        title: "Первый планер",
        goal: "Собери базовый планер с устойчивой центровкой",
        steps: [
          { label: "Крыло установлено", done: wingBoth },
          { label: "Оперение установлено", done: tailOn },
          { label: "Центровка 18–38% САХ", done: cgOk }
        ]
      },
      {
        id: "biplane",
        title: "Биплан",
        goal: "Добавь верхнее крыло на стойках",
        steps: [
          { label: "Нижнее крыло установлено", done: wingBoth },
          { label: "Верхнее крыло биплана стоит", done: upperOn },
          { label: "Оперение установлено", done: tailOn }
        ]
      },
      {
        id: "motoglider-gear",
        title: "Мотопланер с шасси",
        goal: "Подготовь модель к разбегу по полосе",
        steps: [
          { label: "Крыло и оперение на месте", done: wingBoth && tailOn },
          { label: "Мотор и винт установлены", done: propOn },
          { label: "Шасси установлено", done: gearOn }
        ]
      },
      {
        id: "payload-50g",
        title: "Подними 50 г груза ровно",
        goal: "Установи 50 г груза и сбалансируй модель",
        steps: [
          { label: "Груз ≥ 50 г установлен", done: ballastOn },
          { label: "Крыло и оперение на месте", done: wingBoth && tailOn },
          { label: "Центровка 18–38% САХ", done: cgOk },
          { label: "Подъёмная сила ≥ веса (10 м/с)", done: liftOk }
        ]
      }
    ];

    for (const mission of list) {
      mission.doneCount = mission.steps.filter((s) => s.done).length;
      mission.completed = mission.doneCount === mission.steps.length;
    }
    return list;
  }

  /* ---------------- WebAudio тихий щелчок ---------------- */
  let audioCtx = null;
  function isSoundEnabled() {
    try { return root.localStorage?.getItem(LS_SOUND) !== "0"; } catch { return true; }
  }
  function setSoundEnabled(on) {
    try { root.localStorage?.setItem(LS_SOUND, on ? "1" : "0"); } catch {}
  }
  function playSnapSound(attach = true) {
    if (!isSoundEnabled()) return;
    try {
      const AC = root.AudioContext || root.webkitAudioContext;
      if (typeof AC !== "function") return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(attach ? 620 : 420, now);
      osc.frequency.exponentialRampToValueAtTime(attach ? 980 : 240, now + 0.028);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.04);
    } catch {}
  }

  /* ---------------- 3D-гнёзда и анимация защёлкивания ---------------- */
  let activeDrag = null;
  let hoveredBlockId = null;
  let hoveredSocketId = null;
  let snapPulse = null;
  let pulseRAF = 0;
  let lastAutoGrade = null;
  let userChoseMode = false;
  const modeKey = "vzlet_builder_editor";
  const modes = ["assembly", "cad", "blender"];
  let activeMissionId = "first-glider";

  function reducedMotion() {
    return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function triggerSnapPulse(socketId) {
    if (reducedMotion()) return;
    snapPulse = { socketId, start: performance.now(), duration: 360 };
    if (pulseRAF) root.cancelAnimationFrame?.(pulseRAF);
    const step = () => {
      if (!snapPulse) return;
      const elapsed = performance.now() - snapPulse.start;
      if (elapsed >= snapPulse.duration) { snapPulse = null; pulseRAF = 0; VZ.ui?.drawBuilder?.(); return; }
      VZ.ui?.drawBuilder?.();
      pulseRAF = root.requestAnimationFrame?.(step) || 0;
    };
    pulseRAF = root.requestAnimationFrame?.(step) || 0;
  }

  function currentHighlightSocket() {
    if (hoveredSocketId) return hoveredSocketId;
    if (activeDrag) return activeDrag.socket;
    const block = BLOCKS.find((b) => b.id === hoveredBlockId);
    if (block) return block.socket;
    const sel = VZ.ui?.State?.selection;
    if (sel === "prop") return "prop";
    if (sel === "wing" || sel === "wingL" || sel === "wingR" || sel === "upperWing" || sel === "skin") return "wing";
    if (sel === "htail" || sel === "vtail") return "tail";
    if (sel === "gear") return "gear";
    if (sel === "ballast") return "ballast";
    return null;
  }

  function drawOverlay(ctx, cam, w, h, m) {
    if (!VZ.ui || VZ.ui.State.editor !== "assembly" || VZ.ui.State.screen !== "builder") return;
    if (VZ.studioSolid?.isWorkbench?.() || VZ.studio?.groupActive?.()) return;
    const showAll = !!(activeDrag || hoveredBlockId);
    const activeSocket = currentHighlightSocket();
    if (!showAll && !snapPulse) return;

    const R = VZ.render3d;
    const sockets = socketsFor(m);
    const tNow = typeof performance !== "undefined" ? performance.now() : Date.now();
    const pulseWave = reducedMotion() ? 0.5 : 0.5 + 0.5 * Math.sin(tNow * 0.008);

    ctx.save();
    for (const s of sockets) {
      const isTarget = s.id === activeSocket;
      const isPulse = snapPulse && snapPulse.socketId === s.id;
      if (!showAll && !isPulse) continue;
      const p = R.project(cam, s.pos, w, h);
      if (!p) continue;

      if (isPulse) {
        const k = Math.min(1, (tNow - snapPulse.start) / snapPulse.duration);
        const radius = 12 + k * 28;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(232, 89, 12, " + (1 - k).toFixed(3) + ")";
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      if (showAll) {
        const ringR = isTarget ? 14 + pulseWave * 4 : 9;
        ctx.beginPath();
        ctx.arc(p.x, p.y, ringR, 0, Math.PI * 2);
        ctx.fillStyle = isTarget ? "rgba(232, 89, 12, 0.16)" : "rgba(36, 44, 38, 0.08)";
        ctx.fill();
        ctx.strokeStyle = isTarget ? "#E8590C" : "rgba(36, 44, 38, 0.45)";
        ctx.lineWidth = isTarget ? 2.4 : 1.3;
        if (!isTarget) ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.arc(p.x, p.y, isTarget ? 4 : 2.5, 0, Math.PI * 2);
        ctx.fillStyle = isTarget ? "#E8590C" : "#3a463c";
        ctx.fill();

        if (isTarget || activeDrag) {
          ctx.font = (isTarget ? "600 12px " : "500 11px ") + '"Inter V", sans-serif';
          const tw = ctx.measureText(s.label).width + 12;
          const lx = Math.max(6, Math.min(w - tw - 6, p.x - tw / 2));
          const ly = p.y - ringR - 24 < 6 ? p.y + ringR + 6 : p.y - ringR - 24;
          ctx.fillStyle = isTarget ? "#242c26" : "rgba(255, 253, 248, 0.92)";
          ctx.beginPath();
          ctx.roundRect(lx, ly, tw, 20, 4);
          ctx.fill();
          if (!isTarget) {
            ctx.strokeStyle = "rgba(36, 44, 38, 0.3)";
            ctx.lineWidth = 1;
            ctx.stroke();
          }
          ctx.fillStyle = isTarget ? "#fff" : "#242c26";
          ctx.textBaseline = "middle";
          ctx.fillText(s.label, lx + 6, ly + 10);
        }
      }
    }
    ctx.restore();
  }

  /* ---------------- Применение изменений к State.model ---------------- */
  let busy = false;
  async function applyBlockChange(block, install, dropWorldPos) {
    if (!block || busy) return false;
    const ui = VZ.ui;
    const base = ui.State.model;
    if (block.id === "gear" && VZ.gearAssembly?.active?.(base) && install) {
      setManualMode("cad");
      ui.selectBuilderPart("gear");
      return false;
    }
    busy = true;
    try {
      const next = block.apply(structuredClone(base), install, dropWorldPos);
      if (JSON.stringify(next) === JSON.stringify(base)) return false;
      const ok = await ui.applyAssembly(base, next, block.selection);
      if (ok) {
        playSnapSound(install);
        if (install) triggerSnapPulse(block.socket);
        ui.renderTree();
        ui.renderInspector();
        ui.drawBuilder();
        ui.toast(block.name + (install ? " · поставлено" : " · снято"));
      }
      return ok;
    } catch (error) {
      ui.toast(error.message);
      return false;
    } finally {
      busy = false;
    }
  }

  async function mutateModel(mutator, selection, toastMsg, attachSound = true) {
    if (busy) return false;
    const ui = VZ.ui;
    const base = ui.State.model;
    busy = true;
    try {
      const next = structuredClone(base);
      mutator(next);
      if (JSON.stringify(next) === JSON.stringify(base)) return false;
      const ok = await ui.applyAssembly(base, next, selection || ui.State.selection);
      if (ok) {
        playSnapSound(attachSound);
        ui.renderTree();
        ui.renderInspector();
        ui.drawBuilder();
        if (toastMsg) ui.toast(toastMsg);
      }
      return ok;
    } catch (error) {
      ui.toast(error.message);
      return false;
    } finally {
      busy = false;
    }
  }

  /* ---------------- Drag & Drop на 3D-сцену ---------------- */
  function findSnapSocket(x, y, preferredSocketId) {
    const cam = VZ.studio?.camera?.();
    const cv = root.document?.getElementById("builder-canvas");
    const m = VZ.ui?.State?.model;
    if (!cam || !cv || !m) return null;
    const rect = cv.getBoundingClientRect();
    const sockets = socketsFor(m);
    let best = null, bestDist = Infinity;
    for (const s of sockets) {
      const p = VZ.render3d.project(cam, s.pos, rect.width, rect.height);
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      const bonus = s.id === preferredSocketId ? 0.72 : 1;
      if (d * bonus < bestDist) {
        bestDist = d * bonus;
        best = { socket: s, dist: d, matched: s.id === preferredSocketId };
      }
    }
    return best && best.dist <= SNAP_RADIUS_PX ? best : null;
  }

  function wireCanvasDrop() {
    const cv = root.document?.getElementById("builder-canvas");
    if (!cv || cv.dataset.legoDropWired) return;
    cv.dataset.legoDropWired = "1";

    cv.addEventListener("dragover", (e) => {
      if (!activeDrag && !e.dataTransfer?.types?.includes("application/x-vzlet-lego")) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      cv.classList.add("accept-part");
      const rect = cv.getBoundingClientRect();
      const snap = findSnapSocket(e.clientX - rect.left, e.clientY - rect.top, activeDrag?.socket);
      const nextSocket = snap?.matched ? snap.socket.id : (activeDrag?.socket || null);
      if (nextSocket !== hoveredSocketId) {
        hoveredSocketId = nextSocket;
        VZ.ui.drawBuilder();
      }
    });

    cv.addEventListener("dragleave", () => {
      cv.classList.remove("accept-part");
      if (hoveredSocketId) { hoveredSocketId = null; VZ.ui.drawBuilder(); }
    });

    cv.addEventListener("drop", (e) => {
      cv.classList.remove("accept-part");
      const id = activeDrag?.id || e.dataTransfer?.getData("application/x-vzlet-lego");
      const block = BLOCKS.find((b) => b.id === id);
      activeDrag = null;
      hoveredSocketId = null;
      if (!block) return;
      e.preventDefault();

      const rect = cv.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const snap = findSnapSocket(x, y, block.socket);
      let dropPos = null;
      if (block.id === "ballast") {
        const cam = VZ.studio?.camera?.();
        if (cam) dropPos = VZ.render3d.unprojectToPlane(cam, x, y, rect.width, rect.height, "z", 0);
      }
      if (snap && !snap.matched && block.id !== "skin") {
        VZ.ui.toast(block.name + " крепится в гнездо «" + socketsFor(VZ.ui.State.model).find((s) => s.id === block.socket)?.label + "»");
      }
      applyBlockChange(block, true, dropPos);
    });
  }

  /* ---------------- Рендер LEGO-панели в инспекторе ---------------- */
  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function render(body) {
    if (!body) return false;
    wireCanvasDrop();
    const m = VZ.ui.State.model;
    const sel = VZ.ui.State.selection;
    const fc = flightCheck(m);
    const missions = evaluateMissions(m);
    const activeMission = missions.find((item) => item.id === activeMissionId) || missions[0];
    const soundOn = isSoundEnabled();
    const ballastG = Math.round((m.ballast?.mass || 0) * 1000);
    const ballastXmm = Math.round((m.ballast?.x ?? 0.2) * 1000);
    const maxFuseMm = Math.round((m.fuselage?.length || 0.56) * 1000);

    const blocksHtml = BLOCKS.map((block) => {
      const on = block.isInstalled(m);
      const status = block.statusText(m);
      const mass = block.massG(m);
      const isSelected = sel === block.selection || (block.id === "wing" && (sel === "wingL" || sel === "wingR"));
      const isSkin = block.id === "skin";
      const isBallast = block.id === "ballast";

      let footerHtml = "";
      if (isSkin) {
        footerHtml =
          '<div class="lego-skin-pills" role="group" aria-label="Выбор обшивки">' +
          [["paper", "Бумага"], ["foam", "Пенокартон"], ["balsa", "Бальза"]].map(([id, label]) =>
            '<button type="button" data-lego-skin="' + id + '" aria-pressed="' + (m.skin?.id === id) + '">' + label + "</button>"
          ).join("") +
          "</div>";
      } else {
        footerHtml =
          '<button type="button" class="lego-toggle-btn" data-lego-toggle="' + block.id + '" aria-pressed="' + on + '">' +
          (on ? "Снять" : "Поставить") +
          "</button>";
      }

      const ballastControls = isBallast && on
        ? '<div class="lego-ballast-tune">' +
            '<div class="lego-ballast-presets" role="group" aria-label="Масса груза">' +
              [20, 50, 80].map((g) => '<button type="button" data-lego-ballast-g="' + g + '" aria-pressed="' + (Math.abs(ballastG - g) <= 2) + '">' + g + ' г</button>').join("") +
            "</div>" +
            '<label class="lego-ballast-pos"><span>От носа: <b>' + ballastXmm + ' мм</b></span>' +
              '<input type="range" data-lego-ballast-x min="20" max="' + Math.max(100, maxFuseMm - 30) + '" step="5" value="' + ballastXmm + '">' +
            "</label>" +
          "</div>"
        : "";

      return (
        '<article class="lego-block" data-lego-block="' + block.id + '" data-installed="' + on + '" data-selected="' + isSelected + '" draggable="' + (!isSkin) + '">' +
          '<div class="lego-block-main">' +
            '<button type="button" class="lego-block-select" data-lego-select="' + block.id + '" aria-label="Выбрать ' + escapeHtml(block.name) + '">' +
              '<span class="lego-block-icon">' + svgIcon(block.id, 22) + "</span>" +
              '<span class="lego-block-info">' +
                '<span class="lego-block-name">' + escapeHtml(block.name) + "</span>" +
                '<span class="lego-block-meta">' +
                  '<span class="lego-status" data-on="' + on + '">' + escapeHtml(status) + "</span>" +
                  '<span class="lego-mass">' + mass + " г</span>" +
                "</span>" +
              "</span>" +
            "</button>" +
            '<div class="lego-block-actions">' +
              (!isSkin ? '<span class="lego-drag-tip" title="Перетащите на 3D-самолёт" aria-hidden="true">' + svgIcon("grip", 16) + "</span>" : "") +
              footerHtml +
            "</div>" +
          "</div>" +
          ballastControls +
        "</article>"
      );
    }).join("");

    const checkRows = fc.checks.map((c) =>
      '<li data-ok="' + c.ok + '">' +
        '<span class="lego-check-mark" aria-hidden="true">' + svgIcon(c.ok ? "check" : "warn", 14) + "</span>" +
        '<span class="lego-check-name">' + escapeHtml(c.label) + "</span>" +
        '<span class="lego-check-val">' + escapeHtml(c.value) + "</span>" +
      "</li>"
    ).join("");

    const missionTabs = missions.map((ms) =>
      '<button type="button" data-lego-mission="' + ms.id + '" aria-pressed="' + (ms.id === activeMission.id) + '" data-done="' + ms.completed + '">' +
        '<span class="lego-m-title">' + escapeHtml(ms.title) + "</span>" +
        '<span class="lego-m-count">' + ms.doneCount + "/" + ms.steps.length + "</span>" +
      "</button>"
    ).join("");

    const missionSteps = activeMission.steps.map((st) =>
      '<li data-done="' + st.done + '">' +
        '<span class="lego-step-dot" aria-hidden="true">' + (st.done ? svgIcon("check", 13) : "") + "</span>" +
        "<span>" + escapeHtml(st.label) + "</span>" +
      "</li>"
    ).join("");

    body.innerHTML =
      '<div class="lego-workspace">' +
        '<div class="lego-top-bar">' +
          '<p class="lego-lead">Нажмите «Поставить» или перетащите блок на нужное гнездо модели.</p>' +
          '<button type="button" class="lego-sound-btn" data-lego-sound aria-pressed="' + soundOn + '" title="Щелчок при креплении детали">' +
            svgIcon(soundOn ? "soundOn" : "soundOff", 16) +
            "<span>Звук</span>" +
          "</button>" +
        "</div>" +

        '<section class="lego-flight-card" data-status="' + fc.status + '" aria-label="Проверка: полетит ли модель">' +
          '<div class="lego-flight-head">' +
            '<span class="lego-flight-badge">' + svgIcon(fc.status === "ready" ? "check" : "warn", 17) + "</span>" +
            '<div><h3>Полетит ли? · ' + escapeHtml(fc.headline) + '</h3><p>' + escapeHtml(fc.advice) + "</p></div>" +
          "</div>" +
          '<ul class="lego-flight-checks">' + checkRows + "</ul>" +
        "</section>" +

        '<section class="lego-missions" aria-label="Мини-задания сборки">' +
          '<div class="lego-section-head"><h3>Задания сборки</h3><span>' + missions.filter((x) => x.completed).length + " из " + missions.length + "</span></div>" +
          '<div class="lego-mission-tabs" role="tablist">' + missionTabs + "</div>" +
          '<div class="lego-mission-card" data-done="' + activeMission.completed + '">' +
            '<p class="lego-mission-goal">' + escapeHtml(activeMission.goal) + "</p>" +
            '<ul class="lego-mission-steps">' + missionSteps + "</ul>" +
          "</div>" +
        "</section>" +

        '<section class="lego-palette-wrap" aria-label="Блоки деталей">' +
          '<div class="lego-section-head"><h3>Детали-блоки</h3><span>' + fc.metrics.massG + " г всего</span></div>" +
          '<div class="lego-palette">' + blocksHtml + "</div>" +
          '<button type="button" class="lego-custom-btn" data-lego-custom>' +
            svgIcon("custom", 18) +
            '<span>Своя деталь (CAD)</span>' +
            '<span aria-hidden="true">→</span>' +
          "</button>" +
        "</section>" +
      "</div>";

    wireBody(body);
    return true;
  }

  function wireBody(body) {
    body.querySelector("[data-lego-sound]")?.addEventListener("click", (e) => {
      const next = !isSoundEnabled();
      setSoundEnabled(next);
      if (next) playSnapSound(true);
      render(body);
    });

    body.querySelectorAll("[data-lego-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const block = BLOCKS.find((b) => b.id === btn.dataset.legoToggle);
        if (!block) return;
        const on = !block.isInstalled(VZ.ui.State.model);
        applyBlockChange(block, on);
      });
    });

    body.querySelectorAll("[data-lego-select]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const block = BLOCKS.find((b) => b.id === btn.dataset.legoSelect);
        if (!block) return;
        VZ.ui.State.selection = block.selection;
        VZ.ui.renderTree();
        render(body);
        VZ.ui.drawBuilder();
      });
    });

    body.querySelectorAll("[data-lego-skin]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.legoSkin;
        mutateModel((next) => { next.skin = { ...next.skin, id }; }, "skin", "Обшивка · " + skinLabel(id), true);
      });
    });

    body.querySelectorAll("[data-lego-ballast-g]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const g = Number(btn.dataset.legoBallastG);
        mutateModel((next) => { next.ballast = { ...next.ballast, mass: g / 1000 }; }, "ballast", "Груз · " + g + " г", true);
      });
    });

    const ballastX = body.querySelector("[data-lego-ballast-x]");
    if (ballastX) {
      ballastX.addEventListener("input", () => {
        const label = body.querySelector(".lego-ballast-pos b");
        if (label) label.textContent = ballastX.value + " мм";
      });
      ballastX.addEventListener("change", () => {
        const mm = Number(ballastX.value);
        mutateModel((next) => { next.ballast = { ...next.ballast, x: mm / 1000 }; }, "ballast", "Груз · " + mm + " мм от носа", true);
      });
    }

    body.querySelectorAll("[data-lego-mission]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeMissionId = btn.dataset.legoMission;
        render(body);
      });
    });

    body.querySelector("[data-lego-custom]")?.addEventListener("click", () => {
      setManualMode("cad");
      VZ.ui.selectBuilderPart("new-part");
    });

    body.querySelectorAll(".lego-block").forEach((card) => {
      const id = card.dataset.legoBlock;
      const block = BLOCKS.find((b) => b.id === id);
      if (!block) return;

      card.addEventListener("mouseenter", () => {
        if (hoveredBlockId !== id) { hoveredBlockId = id; VZ.ui.drawBuilder(); }
      });
      card.addEventListener("mouseleave", () => {
        if (hoveredBlockId === id) { hoveredBlockId = null; VZ.ui.drawBuilder(); }
      });
      card.addEventListener("focusin", () => {
        if (hoveredBlockId !== id) { hoveredBlockId = id; VZ.ui.drawBuilder(); }
      });
      card.addEventListener("focusout", (e) => {
        if (!card.contains(e.relatedTarget) && hoveredBlockId === id) { hoveredBlockId = null; VZ.ui.drawBuilder(); }
      });

      if (card.draggable) {
        card.addEventListener("dragstart", (e) => {
          activeDrag = { id: block.id, socket: block.socket };
          hoveredBlockId = block.id;
          if (e.dataTransfer) {
            e.dataTransfer.setData("application/x-vzlet-lego", block.id);
            e.dataTransfer.effectAllowed = "copy";
          }
          VZ.ui.drawBuilder();
        });
        card.addEventListener("dragend", () => {
          activeDrag = null;
          hoveredBlockId = null;
          hoveredSocketId = null;
          root.document?.getElementById("builder-canvas")?.classList.remove("accept-part");
          VZ.ui.drawBuilder();
        });
      }
    });
  }

  function syncGradeDefault(grade) {
    if (!VZ.ui?.State) return;
    if (lastAutoGrade === null && !userChoseMode) {
      try {
        const saved = root.localStorage?.getItem(modeKey);
        if (modes.includes(saved)) {
          VZ.ui.State.editor = saved;
          userChoseMode = true;
        }
      } catch {}
    }
    if (!userChoseMode && lastAutoGrade !== grade) VZ.ui.State.editor = grade <= 6 ? "assembly" : "cad";
    lastAutoGrade = grade;
  }

  function setManualMode(mode) {
    if (!modes.includes(mode)) return;
    userChoseMode = true;
    if (VZ.ui?.State) VZ.ui.State.editor = mode;
    try { root.localStorage?.setItem(modeKey, mode); } catch {}
  }

  function resetManualMode(grade) {
    try { root.localStorage?.removeItem(modeKey); } catch {}
    userChoseMode = false;
    lastAutoGrade = grade;
    VZ.ui.State.editor = grade <= 6 ? "assembly" : "cad";
  }

  VZ.studioLego = {
    BLOCKS,
    socketsFor,
    flightCheck,
    evaluateMissions,
    drawOverlay,
    render,
    syncGradeDefault,
    setManualMode,
    resetManualMode,
    get manualMode() { return userChoseMode; },
    isSoundEnabled,
    setSoundEnabled
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
