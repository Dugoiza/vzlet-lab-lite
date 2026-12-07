/* ============================================================
   ВЗЛЁТ LAB · АВТОКАРКАС И УСИЛЕНИЯ ИЗ ФАНЕРЫ (Airframe Advisor)
   Инженерный расчёт силовой конструкции авиамодели (лонжерон,
   нервюры, фанерные усиления 2–3 мм, обшивка и весовая сводка)
   + процедурный 3D-каркас для рентген-просмотра.
   ============================================================ */
(function (root) {
  "use strict";

  const V = (root.VZ = root.VZ || {});
  const G0 = 9.80665;
  const N_MAX = 4.0; // Расчётная эксплуатационная перегрузка 4g (учебный манёвр)

  const COLORS = Object.freeze({
    plywood: "#d6ad78",
    plywoodEdge: "#b88c56",
    wood: "#e8cfa1",
    woodDark: "#cfb07e",
    carbon: "#2d343b",
    battery: "#1e293b",
    esc: "#d97706",
    bolt: "#334155"
  });

  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const round = (n, d = 2) => Number(Number(n).toFixed(d));
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  function resolveDrive(model) {
    if (!model?.prop?.installed) return null;
    if (model.prop.passportId && V.drivePassports?.get) {
      return V.drivePassports.get(model.prop.passportId) || null;
    }
    return null;
  }

  function resolveThrustN(model, drive) {
    if (!model?.prop?.installed) return 0;
    if (drive && V.drivePassports?.staticThrust) {
      return V.drivePassports.staticThrust(drive, 1);
    }
    return Math.max(0, Number(model.prop.maxThrust) || 0);
  }

  function mountPatternText(drive) {
    const rm = drive?.rearMount;
    if (!rm) return "M3 16×19 мм (стандарт A2212 / AT2308)";
    if (rm.threads === 0 || rm.id === "clamp-8.5mm") return "зажим Ø8,5 мм (микромотор)";
    if (rm.thread === "M2") return `M2 ${rm.horizontalMm}×${rm.verticalMm} мм`;
    return `${rm.thread || "M3"} ${rm.horizontalMm}×${rm.verticalMm} мм`;
  }

  /**
   * Полный структурный расчёт силовой схемы и фанерных усилений модели.
   * Опирается на реальные wingGeometry(), massProps() и drivePassports.
   */
  function analyzeAirframe(model) {
    const C = V.core;
    if (!C || !model) {
      throw new Error("VZ.core и модель самолёта обязательны для расчёта каркаса.");
    }
    const g = C.wingGeometry(model);
    const upper = model.upperWing?.installed && C.upperWingGeometry ? C.upperWingGeometry(model) : null;
    const mp = C.massProps(model);
    const drive = resolveDrive(model);

    const massKg = Math.max(0.005, Number(mp.total) || 0.05);
    const flightWeightN = massKg * G0;
    const spanM = Math.max(0, Number(g.installedSpan) || 0);
    const effectiveSpanM = spanM > 0 ? spanM : Math.max(0.1, Number(model.wing?.span) || 0.9);
    const bHalf = effectiveSpanM / 2;
    const totalAreaM2 = Math.max(0, (g.installedArea || 0) + (upper?.installedArea || 0));

    // Изгибающий момент в корне консоли при манёвре nMax = 4g:
    // M_root = 0.25 * nMax * W * (b/2) (эллиптически-трапециевидная эпюра)
    const rootMomentNm = 0.25 * N_MAX * flightWeightN * bHalf;
    const wingLoadingNm2 = totalAreaM2 > 1e-6 ? flightWeightN / totalAreaM2 : 0;
    const wingLoadingGdm2 = totalAreaM2 > 1e-6 ? (massKg * 1000) / (totalAreaM2 * 100) : 0;
    const thrustN = resolveThrustN(model, drive);
    const twr = flightWeightN > 1e-6 ? thrustN / flightWeightN : 0;

    // 1. Силовой лонжерон крыла (дерево / карбон)
    let spar;
    const sparLenM = Math.max(0.16, effectiveSpanM * 0.92);
    if (rootMomentNm < 0.35) {
      spar = {
        tier: "light",
        title: "Бальза 4×4 мм или карбоновая полоса 3×0,8 мм",
        sectionMm: "4×4 мм",
        widthM: 0.004,
        heightM: 0.004,
        webMm: 0,
        material: "balsa",
        carbonAlt: "Карбоновая полоса 3×0,8 мм",
        chordFraction: 0.30,
        lengthMm: Math.round(sparLenM * 1000),
        massG: round(0.004 * 0.004 * sparLenM * 160 * 1000 * (upper ? 1.8 : 1), 1),
        reason: `Корневой момент M = ${round(rootMomentNm, 2)} Н·м при ${N_MAX}g — лёгкая полка с запасом держит изгиб.`
      };
    } else if (rootMomentNm <= 0.95) {
      spar = {
        tier: "medium",
        title: "Сосновая рейка 5×5 мм (полка верх/низ) или карбоновая трубка Ø5 мм",
        sectionMm: "2× (5×5 мм)",
        widthM: 0.005,
        heightM: 0.005,
        webMm: 0,
        material: "pine",
        carbonAlt: "Карбоновая трубка Ø5 мм",
        chordFraction: 0.30,
        lengthMm: Math.round(sparLenM * 1000),
        massG: round(2 * 0.005 * 0.005 * sparLenM * 500 * 1000 * (upper ? 1.75 : 1), 1),
        reason: `Корневой момент M = ${round(rootMomentNm, 2)} Н·м при ${N_MAX}g — требуется разнесённый пояс (верх/низ) или карбон Ø5.`
      };
    } else {
      spar = {
        tier: "heavy",
        title: "Двойной сосновый лонжерон 6×6 мм + фанерная стенка 1,5 мм или карбон Ø6–8 мм",
        sectionMm: "2× (6×6 мм) + стенка 1,5 мм",
        widthM: 0.006,
        heightM: 0.006,
        webMm: 1.5,
        material: "pine-ply",
        carbonAlt: "Карбоновая трубка Ø6–8 мм",
        chordFraction: 0.30,
        lengthMm: Math.round(sparLenM * 1000),
        massG: round((2 * 0.006 * 0.006 * 500 + 0.0015 * 0.012 * 680) * sparLenM * 1000 * (upper ? 1.7 : 1), 1),
        reason: `Высокий корневой момент M = ${round(rootMomentNm, 2)} Н·м при ${N_MAX}g — замкнутый короб со стенкой из фанеры 1,5 мм исключит скручивание.`
      };
    }

    // 2. Нервюры крыла (6..16 на полуразмах, шаг 65..95 мм)
    const targetSpacingMm = effectiveSpanM > 1.15 ? 88 : effectiveSpanM < 0.65 ? 68 : 76;
    let perHalfSpan = clamp(Math.round((bHalf * 1000) / targetSpacingMm) + 1, 6, 16);
    let rawSpacingMm = bHalf > 1e-4 ? (bHalf * 1000) / Math.max(1, perHalfSpan - 1) : 75;
    if (rawSpacingMm > 95 && perHalfSpan < 16) {
      perHalfSpan = clamp(Math.ceil((bHalf * 1000) / 90) + 1, 6, 16);
      rawSpacingMm = (bHalf * 1000) / Math.max(1, perHalfSpan - 1);
    } else if (rawSpacingMm < 65 && perHalfSpan > 6) {
      perHalfSpan = clamp(Math.floor((bHalf * 1000) / 68) + 1, 6, 16);
      rawSpacingMm = (bHalf * 1000) / Math.max(1, perHalfSpan - 1);
    }
    const spacingMm = Math.round(rawSpacingMm);
    const activeHalves = (model.wing?.leftInstalled ? 1 : 0) + (model.wing?.rightInstalled ? 1 : 0);
    const totalRibs = perHalfSpan * Math.max(1, activeHalves) + (upper ? Math.max(6, Math.round(perHalfSpan * 0.85)) * 2 : 0);

    const isLightFoamy = model.skin?.id === "foam" && massKg < 0.35;
    const ribThicknessMm = isLightFoamy ? 4 : 2;
    const ribMaterial = isLightFoamy ? "Потолочка / депрон 4 мм" : "Бальза 2 мм";
    const ribDensity = isLightFoamy ? 35 : 150;
    const hasPlywoodRootRibs = effectiveSpanM > 0.85;
    const rootRibNote = hasPlywoodRootRibs
      ? "2 корневые нервюры — берёзовая фанера 2 мм (принимают нагрузку стыка)"
      : "Корневые нервюры — бальза 3 мм";

    const meanChord = Math.max(0.05, g.mac || model.wing?.rootChord || 0.11);
    const ribProfileAreaM2 = meanChord * (meanChord * 0.095) * 0.72;
    const ribWoodG = round(
      Math.max(0, totalRibs - (hasPlywoodRootRibs ? 2 : 0)) * ribProfileAreaM2 * (ribThicknessMm / 1000) * ribDensity * 1000,
      1
    );
    const rootRibPlyG = hasPlywoodRootRibs
      ? round(2 * ribProfileAreaM2 * 0.002 * 680 * 1000, 1)
      : 0;

    const ribs = {
      perHalfSpan,
      totalCount: totalRibs,
      spacingMm,
      material: ribMaterial,
      thicknessMm: ribThicknessMm,
      hasPlywoodRootRibs,
      rootRibNote,
      massG: round(ribWoodG + rootRibPlyG, 1)
    };

    // 3. Фанерные усиления (берёзовая фанера 2–3 мм) — ГДЕ и ПОЧЕМУ
    const plywoodZones = [];
    const fuseW = Math.max(0.02, model.fuselage?.width || 0.034);
    const fuseH = Math.max(0.024, model.fuselage?.height || 0.046);
    const mountMode = model.prop?.mountMode || "nose-flush";

    if (model.prop?.installed) {
      const boltPattern = mountPatternText(drive);
      const fwAreaM2 = Math.max(0.0008, fuseW * fuseH * 0.92);
      const gussetAreaM2 = 2 * 0.5 * 0.028 * 0.022;
      const fwMassG = round((fwAreaM2 + gussetAreaM2) * 0.003 * 680 * 1000, 1);
      const modeDetail =
        mountMode === "wing-embedded"
          ? `Силовой фанерный короб в плоскости крыла + шпангоут с разметкой ${boltPattern} и связью на лонжерон.`
          : mountMode === "pylon-top"
            ? `Фанерная моторама в гондоле пилона (${boltPattern}) + опорная фанерная площадка в основании пилона.`
            : `Разметка под винты ${boltPattern} + боковые треугольные фанерные косынки в борта фюзеляжа.`;
      plywoodZones.push({
        id: "firewall",
        title: "Носовой шпангоут-моторама (фанера 3 мм)",
        thicknessMm: 3,
        zone: mountMode === "wing-embedded" ? "Короб в передней кромке крыла" : mountMode === "pylon-top" ? "Гондола и основание пилона" : "Нос фюзеляжа",
        why: `Принимает тягу ${round(thrustN, 2)} Н, крутящий момент мотора и вибрацию без вырывания из пены/бальзы.`,
        detail: modeDetail,
        boltPattern,
        massG: fwMassG,
        critical: true
      });
    }

    if (effectiveSpanM > 0.72 || rootMomentNm > 0.55) {
      const joinerThkMm = rootMomentNm > 0.95 ? 3 : 2;
      const joinerLenM = clamp(effectiveSpanM * 0.18, 0.10, 0.24);
      const joinerH = clamp((g.rootChord || 0.12) * 0.085, 0.008, 0.018);
      const joinerMassG = round(joinerLenM * joinerH * (joinerThkMm / 1000) * 680 * 1000, 1);
      plywoodZones.push({
        id: "dihedral-joiner",
        title: `V-образный соединитель крыла (фанера ${joinerThkMm} мм)`,
        thicknessMm: joinerThkMm,
        zone: "Центроплан крыла (30 % хорды)",
        why: `Берёт корневой изгибающий момент ${round(rootMomentNm, 2)} Н·м и фиксирует угол поперечного V (${round(((model.wing?.dihedral || 0) * 180) / Math.PI, 1)}°).`,
        detail: `Полоса длиной ${Math.round(joinerLenM * 1000)} мм вклеивается между полками лонжерона левой и правой консолей.`,
        massG: joinerMassG,
        critical: true
      });
    }

    if (model.gear?.installed) {
      const gearPlateW = Math.max(0.032, fuseW * 1.15);
      const gearPlateL = Math.max(0.045, (model.fuselage?.length || 0.62) * 0.09);
      const gearMassG = round(gearPlateW * gearPlateL * 0.003 * 680 * 1000, 1);
      plywoodZones.push({
        id: "gear-plate",
        title: "Площадка крепления шасси (фанера 3 мм)",
        thicknessMm: 3,
        zone: "Днище фюзеляжа в зоне стоек",
        why: "Распределяет удар жёсткой посадки на борта фюзеляжа и не даёт стойке проломить обшивку.",
        detail: `Пластина ${Math.round(gearPlateL * 1000)}×${Math.round(gearPlateW * 1000)}×3 мм с вклейкой в боковые стенки фюзеляжа.`,
        massG: gearMassG,
        critical: true
      });
    }

    if (model.prop?.installed) {
      const trayW = Math.max(0.026, fuseW * 0.88);
      const trayL = clamp((model.fuselage?.length || 0.62) * 0.16, 0.075, 0.13);
      const trayMassG = round(trayW * trayL * 0.002 * 680 * 1000, 1);
      plywoodZones.push({
        id: "battery-tray",
        title: "Батарейная площадка под LiPo (фанера 2 мм)",
        thicknessMm: 2,
        zone: "Носовой отсек (под ЦМ)",
        why: "Удерживает тяжёлый аккумулятор при резкой посадке, чтобы он не вырвал пенопласт и не сбил центровку.",
        detail: `Лоток ${Math.round(trayL * 1000)}×${Math.round(trayW * 1000)}×2 мм с прорезями под ремешок-липучку Velcro.`,
        massG: trayMassG,
        critical: false
      });
    }

    {
      const tailZone = model.tail?.installed ? "Хвостовая балка, стабилизатор и руль высоты" : "Задняя кромка элевонов";
      const tailMassG = round(0.0008 * 0.0015 * 680 * 1000 + 1.4, 1);
      plywoodZones.push({
        id: "tail-horns",
        title: "Хвостовое усиление / кабанчики (фанера 1,5 мм / стеклотекстолит)",
        thicknessMm: 1.5,
        zone: tailZone,
        why: "Исключает продавливание рулей тягами и сохраняет точный угол установки стабилизатора.",
        detail: "Накладка 1,5 мм под площадку стабилизатора + кабанчики руля высоты и направления.",
        massG: tailMassG,
        critical: false
      });
    }

    // 4. Обшивка и весовая сводка
    let skin;
    const totalWettedAreaM2 = Math.max(
      0.04,
      totalAreaM2 * 2.08 +
        (model.tail?.installed ? ((model.tail.hSpan || 0.24) * (model.tail.hChord || 0.06) + (model.tail.vHeight || 0.08) * (model.tail.vChord || 0.06)) * 2 : 0) +
        Math.PI * ((fuseW + fuseH) / 2) * (model.fuselage?.length || 0.62) * 0.85
    );

    if (model.skin?.id === "balsa") {
      skin = {
        primary: "Бальза 1,5 мм + лавсановая плёнка",
        alternative: "Потолочная плитка 3–4 мм / Депрон",
        arealDensityGm2: 195,
        wettedAreaM2: round(totalWettedAreaM2, 3),
        note: "Жёсткий лобик из бальзы 1,5 мм + термоусадочная/лавсановая плёнка для гладкого профиля."
      };
    } else if (model.skin?.id === "foam" || wingLoadingNm2 < 28) {
      skin = {
        primary: "Потолочная плитка 3–4 мм / Депрон",
        alternative: "Пеноплекс + цветной скотч",
        arealDensityGm2: 145,
        wettedAreaM2: round(totalWettedAreaM2, 3),
        note: "Оптимально по цене и ремонтопригодности: режется ножом, клеится на Титан/УХУ-Пор."
      };
    } else {
      skin = {
        primary: "Пеноплекс + цветной скотч",
        alternative: "Бальза 1,5 мм + лавсановая плёнка",
        arealDensityGm2: 175,
        wettedAreaM2: round(totalWettedAreaM2, 3),
        note: "Высокая нагрузка на крыло — армирование цветным скотчем защитит обшивку при посадке на траву."
      };
    }

    // Сводка масс по категориям (граммы)
    const fuseFormersG = round(4 * fuseW * fuseH * 0.7 * 0.0025 * 160 * 1000 + (model.fuselage?.length || 0.62) * 4 * 0.003 * 0.003 * 480 * 1000, 1);
    const woodG = round(spar.massG + ribWoodG + fuseFormersG, 1);
    const plywoodG = round(rootRibPlyG + plywoodZones.reduce((s, z) => s + z.massG, 0), 1);
    const skinG = round(totalWettedAreaM2 * skin.arealDensityGm2, 1);

    let electronicsG = 0;
    if (model.prop?.installed) {
      const motorG = (drive ? drive.motorKg : model.prop.motorMass || 0.028) * 1000;
      const battG = (model.prop.batteryMass || 0.065) * 1000;
      const escAndServosG = (drive?.escMinA >= 20 ? 24 : 12) + 2 * 9 + 6; // ESC + 2xSG90 + RX
      electronicsG = round(motorG + battG + escAndServosG, 1);
    } else {
      // Даже на радиопланере — микро-приёмник + 2 серво или балласт
      electronicsG = round((model.ballast?.mass || 0) * 1000, 1);
    }
    const totalEstimateG = round(woodG + plywoodG + skinG + electronicsG, 1);

    return {
      nMax: N_MAX,
      massKg: round(massKg, 4),
      modelMassG: round(massKg * 1000, 1),
      flightWeightN: round(flightWeightN, 3),
      spanM: round(effectiveSpanM, 3),
      bHalfM: round(bHalf, 3),
      areaM2: round(totalAreaM2, 4),
      rootMomentNm: round(rootMomentNm, 3),
      wingLoadingNm2: round(wingLoadingNm2, 2),
      wingLoadingGdm2: round(wingLoadingGdm2, 2),
      thrustN: round(thrustN, 3),
      twr: round(twr, 2),
      spar,
      ribs,
      plywoodZones,
      skin,
      massBreakdown: {
        woodG,
        plywoodG,
        skinG,
        electronicsG,
        totalEstimateG
      }
    };
  }

  /* ---------------- 3D-ГЕОМЕТРИЯ ВНУТРЕННЕГО КАРКАСА ---------------- */
  function pushBox(verts, faces, cx, cy, cz, dx, dy, dz, color, edgeColor) {
    const hx = dx / 2, hy = dy / 2, hz = dz / 2;
    const base = verts.length;
    const pts = [
      { x: cx - hx, y: cy - hy, z: cz - hz },
      { x: cx + hx, y: cy - hy, z: cz - hz },
      { x: cx + hx, y: cy + hy, z: cz - hz },
      { x: cx - hx, y: cy + hy, z: cz - hz },
      { x: cx - hx, y: cy - hy, z: cz + hz },
      { x: cx + hx, y: cy - hy, z: cz + hz },
      { x: cx + hx, y: cy + hy, z: cz + hz },
      { x: cx - hx, y: cy + hy, z: cz + hz }
    ];
    for (const p of pts) verts.push(p);
    const side = edgeColor || color;
    faces.push(
      { v: [base, base + 3, base + 2, base + 1], group: "internal", part: "internal-frame", color: side },
      { v: [base + 4, base + 5, base + 6, base + 7], group: "internal", part: "internal-frame", color },
      { v: [base, base + 1, base + 5, base + 4], group: "internal", part: "internal-frame", color: side },
      { v: [base + 2, base + 3, base + 7, base + 6], group: "internal", part: "internal-frame", color: side },
      { v: [base + 1, base + 2, base + 6, base + 5], group: "internal", part: "internal-frame", color },
      { v: [base + 3, base, base + 4, base + 7], group: "internal", part: "internal-frame", color }
    );
  }

  function pushBeam(verts, faces, a, b, halfW, halfH, color) {
    const base = verts.length;
    for (const p of [a, b]) {
      verts.push(
        { x: p.x - halfW, y: p.y, z: p.z - halfH },
        { x: p.x + halfW, y: p.y, z: p.z - halfH },
        { x: p.x + halfW, y: p.y, z: p.z + halfH },
        { x: p.x - halfW, y: p.y, z: p.z + halfH }
      );
    }
    faces.push(
      { v: [base, base + 3, base + 2, base + 1], group: "internal", part: "internal-frame", color },
      { v: [base + 4, base + 5, base + 6, base + 7], group: "internal", part: "internal-frame", color }
    );
    for (let k = 0; k < 4; k++) {
      const n = (k + 1) % 4;
      faces.push({ v: [base + k, base + n, base + 4 + n, base + 4 + k], group: "internal", part: "internal-frame", color });
    }
  }

  function pushOvalFormer(verts, faces, x, halfW, halfH, zc, thickness, color, edgeColor) {
    const N = 12;
    const x0 = x - thickness / 2;
    const x1 = x + thickness / 2;
    const front = [], back = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const y = halfW * Math.cos(a);
      const z = zc + halfH * Math.sin(a) * (Math.sin(a) < 0 ? 0.86 : 1);
      front.push(verts.push({ x: x0, y, z }) - 1);
      back.push(verts.push({ x: x1, y, z }) - 1);
    }
    faces.push(
      { v: front.slice().reverse(), group: "internal", part: "internal-frame", color },
      { v: back, group: "internal", part: "internal-frame", color }
    );
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      faces.push({ v: [front[i], front[j], back[j], back[i]], group: "internal", part: "internal-frame", color: edgeColor || color });
    }
  }

  function fuselageProfileAt(m, t) {
    const L = m.fuselage.length;
    const w = m.fuselage.width / 2;
    const h = m.fuselage.height / 2;
    const sections = m.fuselage.sections;
    if (sections && sections.length >= 2) {
      let hi = sections.findIndex((s) => s.t >= t);
      if (hi <= 0) hi = 1;
      const a = sections[hi - 1], b = sections[hi];
      const k = clamp((t - a.t) / Math.max(1e-6, b.t - a.t), 0, 1);
      return {
        x: t * L,
        halfW: w * (a.w + (b.w - a.w) * k) * 0.88,
        halfH: h * (a.h + (b.h - a.h) * k) * 0.88,
        zc: 0
      };
    }
    let prof;
    if (t < 0.16) prof = Math.sin((t / 0.16) * Math.PI / 2) * 0.62 + 0.38 * (t / 0.16);
    else if (t > 0.72) prof = 1 - 0.80 * Math.pow((t - 0.72) / 0.28, 1.25);
    else prof = 1;
    prof = Math.max(0.12, prof);
    const zc = h * 0.10 * Math.sin(Math.PI * Math.min(1, t * 1.15)) - h * 0.06 * t;
    return { x: t * L, halfW: w * prof * 0.88, halfH: h * prof * 0.88, zc };
  }

  function airfoilUpperLower(wingOrFoil, u) {
    if (V.render3d?.airfoilSection) return V.render3d.airfoilSection(wingOrFoil, u);
    const foilId = typeof wingOrFoil === "object" ? wingOrFoil?.airfoil : wingOrFoil;
    const camber = (V.core?.AIRFOILS?.[foilId] || { camber: 0 }).camber || 0;
    const ratio = foilId === "flat" ? 0.014 : 0.105;
    const th = 5 * ratio * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4);
    const c = 4 * camber * u * (1 - u);
    return { upper: c + th, lower: c - th };
  }

  function addWingStructure(verts, faces, wing, g, mountZ, ribCount, hasPlywoodRoot, sparTier, includeLeft, includeRight) {
    const stations = Math.max(4, Math.min(16, ribCount));
    const uPts = [0.02, 0.12, 0.28, 0.48, 0.72, 0.96];
    const ribHalfThk = 0.0012;
    const sparColor = sparTier === "light" ? COLORS.woodDark : COLORS.carbon;
    const sparHalf = sparTier === "heavy" ? 0.003 : sparTier === "medium" ? 0.0025 : 0.002;

    for (const [side, installed, panel] of [[-1, includeLeft, g.left], [1, includeRight, g.right]]) {
      const scale = panel?.scale ?? (installed ? 1 : 0);
      if (!installed || scale <= 0) continue;
      const halfSpan = (g.half || wing.span / 2) * scale;
      if (halfSpan <= 1e-4) continue;

      const sparPoints = [];
      for (let i = 0; i < stations; i++) {
        const t = i / (stations - 1);
        const y = side * (0.008 + t * Math.max(0.01, halfSpan - 0.014));
        const rel = Math.min(1, Math.abs(y) / Math.max(1e-6, g.half || wing.span / 2));
        let le = g.rootLE.x + rel * (g.tipLE.x - g.rootLE.x);
        let chord = Math.max(0.025, g.rootChord + rel * (g.tipChord - g.rootChord));
        if (wing.planform && panel?.outline?.length >= 3 && V.planform?.chordAt) {
          const bounds = V.planform.chordAt(panel.outline, y / scale);
          if (bounds && bounds[1] - bounds[0] > 0.015) {
            le = bounds[0];
            chord = bounds[1] - bounds[0];
          }
        }
        const pitch = (wing.incidence || 0) + rel * (wing.twist || 0);
        const zBase = mountZ + Math.abs(y) * Math.tan(wing.dihedral || 0);

        const isRootPly = i === 0 && hasPlywoodRoot;
        const color = isRootPly ? COLORS.plywood : COLORS.wood;
        const edge = isRootPly ? COLORS.plywoodEdge : COLORS.woodDark;

        // Строим профиль нервюры (верхняя и нижняя кромки) с реальной толщиной и customFoil
        const loop = [];
        for (const u of uPts) {
          const prof = airfoilUpperLower(wing, u);
          loop.push({
            x: le + u * chord,
            z: zBase + chord * (prof.upper * 0.88 - (u - 0.25) * Math.sin(pitch))
          });
        }
        for (let k = uPts.length - 1; k >= 0; k--) {
          const u = uPts[k];
          const prof = airfoilUpperLower(wing, u);
          loop.push({
            x: le + u * chord,
            z: zBase + chord * (prof.lower * 0.88 - (u - 0.25) * Math.sin(pitch))
          });
        }
        const leftRing = [];
        const rightRing = [];
        for (const p of loop) {
          leftRing.push(verts.push({ x: p.x, y: y - ribHalfThk, z: p.z }) - 1);
          rightRing.push(verts.push({ x: p.x, y: y + ribHalfThk, z: p.z }) - 1);
        }
        // Заливаем нервюру трапециями между верхней и нижней дугами (всегда выпукло!)
        const mPts = uPts.length;
        for (let k = 0; k < mPts - 1; k++) {
          const uA = k, uB = k + 1;
          const lA = 2 * mPts - 1 - k, lB = 2 * mPts - 2 - k;
          faces.push(
            { v: [leftRing[uA], leftRing[uB], leftRing[lB], leftRing[lA]], group: "internal", part: "internal-frame", color },
            { v: [rightRing[lA], rightRing[lB], rightRing[uB], rightRing[uA]], group: "internal", part: "internal-frame", color }
          );
        }
        for (let k = 0; k < loop.length; k++) {
          const n = (k + 1) % loop.length;
          faces.push({
            v: [leftRing[k], leftRing[n], rightRing[n], rightRing[k]],
            group: "internal",
            part: "internal-frame",
            color: edge
          });
        }

        // Точка прохождения лонжерона на 30 % хорды
        const spProf = airfoilUpperLower(wing, 0.30);
        const spMid = (spProf.upper + spProf.lower) * 0.5;
        sparPoints.push({
          x: le + 0.30 * chord,
          y,
          z: zBase + chord * (spMid - 0.05 * Math.sin(pitch))
        });
      }

      // Главный лонжерон вдоль всей консоли по 30 % хорды
      for (let i = 0; i < sparPoints.length - 1; i++) {
        pushBeam(verts, faces, sparPoints[i], sparPoints[i + 1], sparHalf, sparHalf * 1.15, sparColor);
      }
    }
  }

  /**
   * Генерирует процедурный 3D-меш внутреннего силового каркаса:
   * нервюры крыла, лонжероны, фанерный V-соединитель, шпангоуты фюзеляжа,
   * фанерная моторама, батарейный лоток с LiPo/ESC и площадка шасси.
   */
  function buildInternalStructureMesh(model) {
    const C = V.core;
    const verts = [];
    const faces = [];
    if (!C || !model) return { verts, faces };

    const report = analyzeAirframe(model);
    const g = C.wingGeometry(model);
    const upper = model.upperWing?.installed && C.upperWingGeometry ? C.upperWingGeometry(model) : null;
    const mountZ = model.wing?.mountZ || 0;

    // 1. Нервюры и лонжерон основного крыла
    if (g.installedArea > 0) {
      addWingStructure(
        verts,
        faces,
        model.wing,
        g,
        mountZ,
        report.ribs.perHalfSpan,
        report.ribs.hasPlywoodRootRibs,
        report.spar.tier,
        !!model.wing.leftInstalled,
        !!model.wing.rightInstalled
      );
    }

    // 2. Нервюры и лонжерон верхнего крыла (биплан)
    if (upper?.installedArea > 0) {
      addWingStructure(
        verts,
        faces,
        model.upperWing,
        upper,
        model.upperWing.mountZ || 0.095,
        Math.max(5, Math.round(report.ribs.perHalfSpan * 0.85)),
        report.spanM > 0.85,
        report.spar.tier,
        true,
        true
      );
    }

    // 3. Фанерный V-образный соединитель крыла в центроплане
    if (g.installedArea > 0 && (report.spanM > 0.72 || report.rootMomentNm > 0.55)) {
      const joinerHalfSpan = clamp(report.spanM * 0.09, 0.045, 0.11);
      const joinerX = g.rootLE.x + 0.30 * (g.rootChord || 0.12);
      const joinerH = clamp((g.rootChord || 0.12) * 0.075, 0.006, 0.014);
      const dih = Math.tan(model.wing.dihedral || 0);
      const centerPt = { x: joinerX, y: 0, z: mountZ };
      const leftPt = { x: joinerX, y: -joinerHalfSpan, z: mountZ + joinerHalfSpan * dih };
      const rightPt = { x: joinerX, y: joinerHalfSpan, z: mountZ + joinerHalfSpan * dih };
      pushBeam(verts, faces, leftPt, centerPt, 0.0022, joinerH * 0.5, COLORS.plywood);
      pushBeam(verts, faces, centerPt, rightPt, 0.0022, joinerH * 0.5, COLORS.plywood);
    }

    // 4. Шпангоуты и стрингеры фюзеляжа
    const L = model.fuselage.length;
    const formersT = [0.18, 0.38, 0.58, 0.78];
    const formerSpecs = formersT.map((t) => fuselageProfileAt(model, t));
    for (const f of formerSpecs) {
      pushOvalFormer(verts, faces, f.x, f.halfW, f.halfH, f.zc, 0.0028, COLORS.wood, COLORS.woodDark);
    }
    // 2 продольных сосновых стрингера (верх/низ) по фюзеляжу
    for (let i = 0; i < formerSpecs.length - 1; i++) {
      const a = formerSpecs[i], b = formerSpecs[i + 1];
      pushBeam(
        verts,
        faces,
        { x: a.x, y: 0, z: a.zc + a.halfH * 0.85 },
        { x: b.x, y: 0, z: b.zc + b.halfH * 0.85 },
        0.0018,
        0.0018,
        COLORS.woodDark
      );
      pushBeam(
        verts,
        faces,
        { x: a.x, y: 0, z: a.zc - a.halfH * 0.75 },
        { x: b.x, y: 0, z: b.zc - b.halfH * 0.75 },
        0.0018,
        0.0018,
        COLORS.woodDark
      );
    }

    // 5. Берёзовая фанерная моторама + треугольные косынки + LiPo/ESC (если установлен мотор)
    if (model.prop?.installed) {
      const mountMode = model.prop.mountMode || "nose-flush";
      if (mountMode === "wing-embedded") {
        // Силовой фанерный короб в передней кромке крыла, опирающийся на лонжерон
        const boxX0 = g.rootLE.x + 0.004;
        const boxX1 = g.rootLE.x + 0.30 * (g.rootChord || 0.12);
        const boxW = Math.max(0.032, model.fuselage.width * 0.95);
        const boxH = Math.max(0.016, (g.rootChord || 0.12) * 0.11);
        pushBox(verts, faces, boxX0, 0, mountZ, 0.0035, boxW, boxH, COLORS.plywood, COLORS.plywoodEdge);
        const boxLen = Math.max(0.018, boxX1 - boxX0);
        pushBox(verts, faces, boxX0 + boxLen * 0.5, -boxW * 0.45, mountZ, boxLen, 0.003, boxH * 0.85, COLORS.plywood, COLORS.plywoodEdge);
        pushBox(verts, faces, boxX0 + boxLen * 0.5, boxW * 0.45, mountZ, boxLen, 0.003, boxH * 0.85, COLORS.plywood, COLORS.plywoodEdge);
      } else {
        // Носовой фанерный шпангоут-моторама (3 мм) + боковые косынки
        const fwT = clamp((model.prop.x || 0.03) / Math.max(0.1, L), 0.05, 0.20);
        const fw = fuselageProfileAt(model, fwT);
        pushOvalFormer(verts, faces, fw.x, fw.halfW * 1.02, fw.halfH * 1.02, fw.zc, 0.0035, COLORS.plywood, COLORS.plywoodEdge);
        for (const side of [-1, 1]) {
          pushBox(
            verts,
            faces,
            fw.x + 0.016,
            side * fw.halfW * 0.82,
            fw.zc,
            0.028,
            0.003,
            fw.halfH * 0.72,
            COLORS.plywood,
            COLORS.plywoodEdge
          );
        }
      }

      // Фанерная батарейная площадка + LiPo + ESC в переднем отсеке
      const trayT = clamp(model.prop.batteryStation ?? 0.26, 0.18, 0.42);
      const traySpec = fuselageProfileAt(model, trayT);
      const trayL = clamp(L * 0.15, 0.055, 0.11);
      const trayW = Math.max(0.016, traySpec.halfW * 1.5);
      const trayZ = traySpec.zc - traySpec.halfH * 0.58;
      pushBox(verts, faces, traySpec.x, 0, trayZ, trayL, trayW, 0.0025, COLORS.plywood, COLORS.plywoodEdge);
      // LiPo блок
      const battH = Math.max(0.009, traySpec.halfH * 0.82);
      pushBox(verts, faces, traySpec.x, 0, trayZ + 0.0015 + battH * 0.5, trayL * 0.78, trayW * 0.82, battH, COLORS.battery, "#0f172a");
      // ESC перед батареей
      const escX = Math.max(L * 0.12, traySpec.x - trayL * 0.55);
      pushBox(verts, faces, escX, 0, trayZ + 0.005, 0.028, trayW * 0.65, 0.006, COLORS.esc, "#b45309");
    }

    // 6. Фанерная площадка крепления шасси (3 мм)
    if (model.gear?.installed) {
      for (const stationT of [0.16, 0.46]) {
        const gs = fuselageProfileAt(model, stationT);
        pushBox(
          verts,
          faces,
          gs.x,
          0,
          gs.zc - gs.halfH * 0.78,
          Math.max(0.032, L * 0.075),
          Math.max(0.018, gs.halfW * 1.7),
          0.0032,
          COLORS.plywood,
          COLORS.plywoodEdge
        );
      }
    }

    // 7. Хвостовое фанерное усиление под стабилизатором
    if (model.tail?.installed) {
      const tailT = clamp((model.fuselage.tailStation || L * 0.86) / Math.max(0.1, L), 0.65, 0.96);
      const ts = fuselageProfileAt(model, tailT);
      pushBox(
        verts,
        faces,
        model.fuselage.tailStation + (model.tail.hChord || 0.06) * 0.35,
        0,
        (model.tail.mountZ || 0) - 0.002,
        Math.max(0.028, (model.tail.hChord || 0.06) * 0.7),
        Math.max(0.018, ts.halfW * 1.6),
        0.002,
        COLORS.plywood,
        COLORS.plywoodEdge
      );
    }

    return { verts, faces };
  }

  /* ---------------- 1-КЛИК: ДОБАВИТЬ ФАНЕРНУЮ МОТОРАМУ И ЛОНЖЕРОН ---------------- */
  function buildPlywoodAndSparParts(model) {
    const report = analyzeAirframe(model);
    const g = V.core.wingGeometry(model);
    const fuseL = Number(model.fuselage?.length || 0.62);
    const fuseW = clamp(Number(model.fuselage?.width || 0.034), 0.022, 0.14);
    const fuseH = clamp(Number(model.fuselage?.height || 0.046), 0.024, 0.16);
    const wingZ = Number(model.wing?.mountZ || 0);
    const wingX = g.rootLE.x;
    const rootChord = Number(g.rootChord || model.wing?.rootChord || 0.12);
    const spanM = Math.max(0.22, report.spanM);

    const added = [];

    // 1. Берёзовая фанерная моторама 3 мм (или носовой шпангоут)
    const fwThk = 0.003;
    const fwMass = clamp(round(fuseW * fuseH * 0.88 * fwThk * 680, 5), 0.0005, 0.5);
    const mountMode = model.prop?.mountMode || "nose-flush";
    const fwX =
      mountMode === "wing-embedded"
        ? clamp(wingX + 0.005, 0.015, fuseL - 0.02)
        : clamp(model.prop?.installed ? (model.prop.x || 0.03) + 0.014 : fuseL * 0.12, 0.015, fuseL * 0.45);
    const fwZ = mountMode === "wing-embedded" ? wingZ : 0;

    added.push({
      id: "adv-ply-firewall",
      name: model.prop?.installed ? "Моторама (фанера 3 мм)" : "Носовой шпангоут (фанера 3 мм)",
      type: "sketch",
      size: { x: fuseW, y: fuseH, z: fwThk },
      position: { x: fwX, y: 0, z: fwZ },
      rotation: { x: Math.PI / 2, y: 0, z: Math.PI / 2 },
      material: "custom",
      mass: fwMass,
      color: COLORS.plywood,
      sketch: [
        { x: 0.24, y: 0.02 },
        { x: 0.76, y: 0.02 },
        { x: 0.98, y: 0.24 },
        { x: 0.98, y: 0.76 },
        { x: 0.76, y: 0.98 },
        { x: 0.24, y: 0.98 },
        { x: 0.02, y: 0.76 },
        { x: 0.02, y: 0.24 }
      ]
    });

    // 2. Главный силовой лонжерон крыла по 30 % хорды
    const sparW = report.spar.widthM;
    const sparH = report.spar.heightM;
    const sparSpan = clamp(spanM * 0.9, 0.18, 1.9);
    const sparDensity = report.spar.material === "balsa" ? 160 : 500;
    const sparMass = clamp(round(sparW * sparH * sparSpan * sparDensity, 5), 0.0005, 1.5);
    added.push({
      id: "adv-main-spar",
      name: `Лонжерон ${report.spar.sectionMm}`,
      type: "box",
      size: { x: sparW, y: sparSpan, z: sparH },
      position: { x: clamp(wingX + rootChord * 0.30, 0.03, 2.5), y: 0, z: wingZ },
      rotation: { x: 0, y: 0, z: 0 },
      material: report.spar.material === "balsa" ? "balsa" : "custom",
      mass: report.spar.material === "balsa" ? null : sparMass,
      color: report.spar.material === "balsa" ? "#c69c6d" : "#b88c56"
    });

    // 3. Фанерный V-образный соединитель крыла (если span > 0.72 м)
    if (report.spanM > 0.72 || report.rootMomentNm > 0.55) {
      const jLen = clamp(spanM * 0.18, 0.10, 0.24);
      const jH = clamp(rootChord * 0.08, 0.008, 0.016);
      const jThk = report.rootMomentNm > 0.95 ? 0.003 : 0.002;
      const jMass = clamp(round(jLen * jH * jThk * 680, 5), 0.0005, 0.4);
      added.push({
        id: "adv-ply-joiner",
        name: `V-соединитель крыла (фанера ${Math.round(jThk * 1000)} мм)`,
        type: "box",
        size: { x: jThk, y: jLen, z: jH },
        position: { x: clamp(wingX + rootChord * 0.30 + sparW, 0.03, 2.5), y: 0, z: wingZ },
        rotation: { x: 0, y: 0, z: 0 },
        material: "custom",
        mass: jMass,
        color: COLORS.plywood
      });
    }

    return added;
  }

  function applyPlywoodAndSparParts(model) {
    const target = model || V.ui?.State?.model;
    if (!target) return null;
    const generated = buildPlywoodAndSparParts(target);
    const existing = (target.parts || []).filter((p) => !generated.some((g) => g.id === p.id));
    if (existing.length + generated.length > 64) {
      throw new Error("Недостаточно свободных слотов деталей (лимит 64).");
    }
    const nextParts = [...existing, ...generated];
    if (V.partGeometry?.validate) V.partGeometry.validate(nextParts);

    if (!model && V.ui?.State?.model) {
      if (V.customParts?.writeParts) {
        V.customParts.writeParts(nextParts, generated[0].id);
      } else {
        V.editor?.remember?.(JSON.parse(JSON.stringify(V.ui.State.model)));
        V.ui.State.model = V.core.readModel({ ...V.ui.State.model, parts: nextParts });
        V.editor?.remember?.(JSON.parse(JSON.stringify(V.ui.State.model)));
      }
      V.ui.State.selection = "custom-" + generated[0].id;
      V.ui.save?.();
      V.ui.renderAll?.();
      V.ui.toast?.(`Добавлено в сборку: ${generated.map((p) => p.name).join(", ")}`);
      return { model: V.ui.State.model, addedParts: generated, count: generated.length };
    }

    const updated = V.core.readModel({ ...target, parts: nextParts });
    return { model: updated, addedParts: generated, count: generated.length };
  }

  /* ---------------- UI-ПАНЕЛЬ СОВЕТНИКА АВТОКАРКАСА ---------------- */
  function toggleShowFrame(on) {
    const next = on === undefined ? !api.showFrame : Boolean(on);
    api.showFrame = next;
    const doc = root.document;
    const interior = doc?.getElementById?.("studio-interior");
    if (interior) {
      if (next) {
        interior.setAttribute("aria-pressed", "true");
        if (V.studioBlender?.state) V.studioBlender.state.shading = "xray";
      } else if (V.studioBlender?.state?.shading === "xray") {
        interior.setAttribute("aria-pressed", "false");
        V.studioBlender.state.shading = "solid";
      }
    }
    V.studioBlender?.syncShelf?.();
    V.ui?.drawBuilder?.();
    V.ui?.toast?.(next ? "Внутренний каркас и фанерные усиления показаны в 3D" : "Внутренний каркас скрыт");
    return api.showFrame;
  }

  /**
   * Автоматическая балансировка ЦМ в оптимальную точку 28% САХ подбором груза/положения батареи.
   */
  function autoBalanceCg(model) {
    const C = V.core;
    const ui = V.ui;
    const targetModel = model || ui?.State?.model;
    if (!C || !targetModel) return null;
    const g = C.wingGeometry(targetModel);
    if (!g || g.installedArea <= 0) return null;
    const targetCgX = (g.macLeX ?? (targetModel.fuselage.wingStation + (targetModel.wing.xOffset || 0))) + 0.28 * g.mac;
    const next = JSON.parse(JSON.stringify(targetModel));
    // Проверяем массу и ЦМ без балласта
    next.ballast = { mass: 0, x: Math.max(0.02, targetModel.fuselage.length * 0.12) };
    const bare = C.massProps(next);
    const L = targetModel.fuselage.length;
    if (Math.abs(bare.cgX - targetCgX) > 0.002) {
      // Ставим балласт/батарею в нос или в хвост так, чтобы ЦМ попал ровно в 28% САХ
      const needForward = bare.cgX > targetCgX;
      const bx = needForward ? clamp(L * 0.08, 0.015, Math.max(0.02, targetCgX - 0.04)) : clamp(L * 0.85, Math.min(L - 0.02, targetCgX + 0.04), L - 0.015);
      const denom = Math.abs(targetCgX - bx);
      if (denom > 0.015) {
        const massNeeded = clamp((bare.total * Math.abs(bare.cgX - targetCgX)) / denom, 0.002, 0.25);
        next.ballast = { mass: Number(massNeeded.toFixed(4)), x: Number(bx.toFixed(4)) };
      }
    }
    const balanced = C.readModel(next);
    if (!model && ui) {
      V.editor?.remember?.(ui.State.model);
      ui.State.model = balanced;
      ui.save();
      ui.renderAll();
      const mp2 = C.massProps(balanced);
      ui.toast(`Центровка выведена в ${mp2.cgPctMac.toFixed(1)}% САХ (груз ${Math.round(balanced.ballast.mass * 1000)} г)`);
    }
    return balanced;
  }

  function renderAdvisorMarkup(model) {
    const r = analyzeAirframe(model);
    const C = V.core;
    const g = C?.wingGeometry?.(model);
    const mp = C?.massProps?.(model);
    const cgFromLeMm = g && mp ? Math.round((mp.cgX - (g.macLeX ?? model.fuselage.wingStation)) * 1000) : 34;
    const optFromLeMm = g ? Math.round(0.28 * g.mac * 1000) : 34;
    const zonesHtml = r.plywoodZones
      .map(
        (z) =>
          `<li class="af-ply-item${z.critical ? " is-critical" : ""}">` +
          `<div class="af-ply-head"><span class="af-swatch af-swatch-ply" aria-hidden="true"></span>` +
          `<strong>${esc(z.title)}</strong><span class="af-mass-pill">~${z.massG} г</span></div>` +
          `<div class="af-ply-zone">Где: ${esc(z.zone)}</div>` +
          `<div class="af-ply-why">${esc(z.why)}</div>` +
          `<div class="af-ply-detail">${esc(z.detail)}</div></li>`
      )
      .join("");

    const m = r.massBreakdown;
    return (
      `<details class="af-panel" open>` +
      `<summary class="af-summary"><span>Автокаркас и усиления из фанеры</span>` +
      `<span class="af-badge">4g · ${r.rootMomentNm.toFixed(2)} Н·м</span></summary>` +
      `<div class="af-body">` +
      `<label class="af-frame-toggle">` +
      `<input type="checkbox" data-af-toggle-frame${api.showFrame ? " checked" : ""}>` +
      `<span>Показать внутренний каркас в 3D (рентген)</span></label>` +
      `<div class="af-legend">` +
      `<span><i class="af-dot" style="background:${COLORS.plywood}"></i>Фанера 2–3 мм</span>` +
      `<span><i class="af-dot" style="background:${COLORS.wood}"></i>Нервюры/рейки</span>` +
      `<span><i class="af-dot" style="background:${COLORS.carbon}"></i>Лонжерон</span>` +
      `<span><i class="af-dot" style="background:${COLORS.battery}"></i>LiPo/ESC</span>` +
      `</div>` +
      `<div class="af-metrics">` +
      `<div><small>Момент корня (4g)</small><b>${r.rootMomentNm.toFixed(2)} Н·м</b></div>` +
      `<div><small>Нагрузка на крыло</small><b>${r.wingLoadingNm2.toFixed(1)} Н/м²</b></div>` +
      `<div><small>Тяга / Вес</small><b>${r.thrustN > 0 ? r.twr.toFixed(2) : "Планер"}</b></div>` +
      `</div>` +
      `<div class="af-card"><h4>1. Силовой лонжерон крыла</h4>` +
      `<p class="af-main">${esc(r.spar.title)}</p>` +
      `<p class="af-sub">По 30 % хорды · длина ~${r.spar.lengthMm} мм · ${esc(r.spar.reason)}</p></div>` +
      `<div class="af-card"><h4>2. Нервюры крыла</h4>` +
      `<p class="af-main">${r.ribs.perHalfSpan} шт. на полуразмах (шаг ~${r.ribs.spacingMm} мм) · ${esc(r.ribs.material)}</p>` +
      `<p class="af-sub">${esc(r.ribs.rootRibNote)}</p></div>` +
      `<div class="af-card"><h4>3. Куда ставить берёзовую фанеру 2–3 мм</h4>` +
      `<ul class="af-ply-list">${zonesHtml}</ul></div>` +
      `<div class="af-card"><h4>4. Обшивка и оценка массы</h4>` +
      `<p class="af-main">${esc(r.skin.primary)}</p>` +
      `<p class="af-sub">Альтернатива: ${esc(r.skin.alternative)}. ${esc(r.skin.note)}</p>` +
      `<div class="af-mass-grid">` +
      `<span>Дерево: <b>${m.woodG} г</b></span>` +
      `<span>Фанера: <b>${m.plywoodG} г</b></span>` +
      `<span>Обшивка: <b>${m.skinG} г</b></span>` +
      `<span>Электроника: <b>${m.electronicsG} г</b></span>` +
      `<span class="af-mass-total">Оценка сборки: <b>${m.totalEstimateG} г</b></span>` +
      `</div></div>` +
      `<div class="af-card"><h4>5. Балансировка пальцами и запуск</h4>` +
      `<p class="af-main">Поставь пальцы под крыло в <b>${optFromLeMm} мм</b> от передней кромки (сейчас ЦМ: ${cgFromLeMm} мм).</p>` +
      `<p class="af-sub">Чеклист: 1) симметрия спереди · 2) баланс на отметке ЦМ · 3) рули с пульта · 4) первый планирующий бросок без газа в траву.</p>` +
      `<button type="button" class="af-apply-btn" data-af-autobalance style="margin-top:6px">Отбалансировать ЦМ автоматически (28% САХ)</button></div>` +
      `<button type="button" class="af-apply-btn" data-af-apply-parts>Добавить фанерную мотораму и лонжерон в сборку</button>` +
      `</div></details>`
    );
  }

  function wireAdvisorEvents(container) {
    if (!container?.querySelector) return;
    const chk = container.querySelector("[data-af-toggle-frame]");
    if (chk) {
      chk.onchange = () => {
        toggleShowFrame(chk.checked);
      };
    }
    const balBtn = container.querySelector("[data-af-autobalance]");
    if (balBtn) {
      balBtn.onclick = () => autoBalanceCg();
    }
    const applyBtn = container.querySelector("[data-af-apply-parts]");
    if (applyBtn) {
      applyBtn.onclick = () => {
        try {
          applyPlywoodAndSparParts();
        } catch (err) {
          V.ui?.toast?.(err.message);
        }
      };
    }
  }

  function renderAdvisorPanel(container, model) {
    if (!container || !model) return null;
    container.innerHTML = renderAdvisorMarkup(model);
    wireAdvisorEvents(container);
    return container;
  }

  const api = {
    COLORS,
    showFrame: false,
    analyzeAirframe,
    buildInternalStructureMesh,
    buildPlywoodAndSparParts,
    applyPlywoodAndSparParts,
    autoBalanceCg,
    toggleShowFrame,
    renderAdvisorMarkup,
    wireAdvisorEvents,
    renderAdvisorPanel
  };

  V.airframeAdvisor = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
