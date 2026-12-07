/* ============================================================
   ВЗЛЁТ LAB · PHOTOREALISTIC 3D PRODUCTION ENGINE (WebGL PBR)
   Единый интерактивный 3D-движок с HDRI-освещением (Poly Haven CC0),
   мягкими контактными тенями, физически корректными PBR-материалами,
   единой параметрической сборкой ученика и реальными GLB-моделями.

   Четыре обязательных интерактивных сценария на реальных 3D-узлах:
     А. Кинематографичная презентация (плавный облёт в освещённом ангаре)
     Б. Инженерная разборка (снятие обшивки по траекториям, выбор и возврат узлов)
     В. Аэродинамическая труба 3D (испытательная камера, вентилятор, тысячи частиц,
        вихревой след, коэффициенты давления и силы по расчётной модели)
     Г. Работающие механизмы (винт/роторы, элероны, закрылки, РВ, РН, двери, стойка)
   ============================================================ */
(function (root) {
  "use strict";
  root.VZ = root.VZ || {};
  const VZ = root.VZ;

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[ch]));
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  /* ============================================================
     КАТАЛОГ РЕАЛЬНЫХ 3D-АССЕТОВ И ЕДИНОЙ СБОРКИ ПРОЕКТА
     Координаты glTF (Three.js Y-up после Blender export_yup=True):
       X: от носа (-X) к хвосту (+X)
       Y: вертикально вверх (+Y)
       Z: правое полукрыло (-Z), левое полукрыло (+Z)
     ============================================================ */
  const FLEET = [
    {
      id: "cessna-172",
      name: "Cessna 172P Skyhawk · наружная компоновка",
      shortName: "Cessna 172P Skyhawk",
      url: "assets/models/c172p/museum.glb",
      license: "FlightGear · C172P team и соавторы · GPL-2.0",
      source: "https://github.com/c172p-team/c172p/tree/63ba85273b7f44637eb4683dcdc8f97af7821653",
      assemblyLabel: "Наружные группы",
      shellOnly: false,
      spanM: 10.97, lengthM: 8.2, wingAreaM2: 16.2, aspectRatio: 7.43, massKg: 1089,
      camRadius: 13, mechanisms: {},
      parts: {
        body: {title: "Фюзеляж", explode: [0,0,0]},
        gear: {title: "Шасси", explode: [0,-1,0]},
        power: {title: "Мотоустановка и винт", explode: [-1.4,0,0]},
        tail: {title: "Оперение", explode: [1.4,0.5,0]},
        cabin: {title: "Кабина", explode: [0,1.4,0]},
        right: {title: "Правая консоль", explode: [0,0.5,-1.8]},
        left: {title: "Левая консоль", explode: [0,0.5,1.8]}
      }
    },
    {
      id: "student-project",
      name: "Текущий проект ученика · Единая сборка лаборатории",
      shortName: "Мой проект (Единая сборка)",
      url: null,
      license: "Параметрическая инженерная PBR-сборка текущего проекта ВЗЛЁТ LAB",
      shellOnly: false,
      isStudentModel: true,
      mechanisms: { prop: true, aileron: true, flap: false, elevator: true, rudder: true, doors: false, noseSteer: false }
    },
    {
      id: "wright-flyer",
      name: "Wright Flyer I · музейный скан 1903 года",
      shortName: "Wright Flyer I (1903)",
      url: "assets/models/pbr/smithsonian-wright-flyer.glb",
      source: "https://www.si.edu/object/3d/d8c62e5e-4ebc-11ea-b77f-2e728ce88125",
      license: "Smithsonian Institution · National Air and Space Museum · CC0 1.0",
      shellOnly: true, spanM: 12.29, lengthM: 6.43, wingAreaM2: 47.4, aspectRatio: 3.19,
      massKg: 338, camRadius: 13, mechanisms: {},
      parts: { Optimized_Joined_Default_OBJ: {
        title: "Wright Flyer I",
        mat: "Деревянный каркас, обтяжка из муслина",
        desc: "Наружная поверхность самолёта из собрания Национального музея авиации и космонавтики США."
      } }
    },
    {
      id: "nasa-ingenuity",
      name: "NASA Ingenuity · Марсианский вертолёт (JPL CAD)",
      shortName: "NASA Ingenuity (JPL)",
      url: "assets/models/pbr/nasa-ingenuity.glb",
      license: "NASA / JPL-Caltech · Public Domain (общественное достояние)",
      shellOnly: false,
      groundY: -0.52,
      spanM: 1.20,
      lengthM: 1.20,
      wingAreaM2: 0.45,
      aspectRatio: 6.4,
      massKg: 1.80,
      camRadius: 2.35,
      target: [0.0, 0.05, 0.0],
      mechanisms: { prop: true, aileron: false, flap: false, elevator: false, rudder: false, doors: false, noseSteer: false },
      chapters: [
        { title: "Общий план · 72 полёта на Марсе", yaw: -0.75, pitch: 0.28, dist: 2.35, target: [0.0, 0.05, 0.0], note: "Первый в истории аппарат тяжелее воздуха, совершивший управляемый полёт в атмосфере другой планеты (ρ ≈ 0,015 кг/м³ — 1% земной!)." },
        { title: "Соосные углепластиковые винты", yaw: -0.40, pitch: 0.36, dist: 1.45, target: [0.0, 0.18, 0.0], note: "Два встречно вращающихся ротора диаметром 1,2 м раскручиваются до 2400–2800 об/мин, компенсируя реактивный момент без рулевого винта." },
        { title: "Солнечная батарея и автомат перекоса", yaw: -1.20, pitch: 0.42, dist: 1.35, target: [0.0, 0.32, 0.0], note: "Арсенид-галлиевая солнечная панель над винтами подзаряжает 6 литий-ионных аккумуляторов для обогрева марсианской ночью (−90 °C)." },
        { title: "Гермобокс авионики и 4 карбоновые опоры", yaw: -0.85, pitch: -0.05, dist: 1.55, target: [0.0, -0.18, 0.0], note: "Ультралёгкие углепластиковые стойки шасси и теплоизолированный корпус с навигационной камерой и лазерным высотомером." }
      ]
    },
    {
      id: "cesium-twin",
      name: "Двухмоторный винтовой самолёт · Cesium Air",
      shortName: "Двухмоторный самолёт",
      url: "assets/models/pbr/cesium-twin-prop.glb",
      license: "Analytical Graphics / Cesium · Apache-2.0",
      shellOnly: true,
      groundY: -1.45,
      spanM: 13.4,
      lengthM: 10.8,
      wingAreaM2: 21.5,
      aspectRatio: 8.3,
      massKg: 2150,
      camRadius: 14.0,
      target: [0.0, 0.6, 0.0],
      mechanisms: { prop: true, aileron: false, flap: false, elevator: false, rudder: false, doors: false, noseSteer: false }
    },
    {
      id: "wright-engine-1903",
      name: "Двигатель «Флайера» братьев Райт 1903 · Музейный 3D-скан",
      shortName: "Мотор Райтов 1903 (Скан)",
      url: "assets/models/pbr/smithsonian-wright-engine.glb",
      license: "Smithsonian National Air and Space Museum (NASM) · CC0 1.0",
      shellOnly: true,
      groundY: -1.15,
      spanM: 3.2,
      lengthM: 3.2,
      wingAreaM2: 1.2,
      aspectRatio: 2.0,
      massKg: 82,
      camRadius: 4.8,
      target: [0.0, 0.0, 0.0],
      mechanisms: { prop: false, aileron: false, flap: false, elevator: false, rudder: false, doors: false, noseSteer: false }
    },
    {
      id: "nasa-global-hawk",
      name: "NASA RQ-4 Global Hawk · Стратосферная лаборатория",
      shortName: "NASA Global Hawk",
      url: "assets/models/pbr/nasa-global-hawk.glb",
      license: "NASA 3D Resources · Public Domain",
      shellOnly: true,
      groundY: -1.35,
      spanM: 39.9,
      lengthM: 14.5,
      wingAreaM2: 63.1,
      aspectRatio: 25.0,
      massKg: 14628,
      camRadius: 12.5,
      target: [0.0, 0.2, 0.0],
      mechanisms: { prop: false, aileron: false, flap: false, elevator: false, rudder: false, doors: false, noseSteer: false }
    },
    {
      id: "airbus-a320",
      name: "Airbus A320 · Внешняя аэродинамическая модель",
      shortName: "Airbus A320 (Внешняя)",
      url: "assets/models/pbr/airbus-a320-shell.glb",
      license: "AeroMaps / amvlab · CC BY 4.0",
      shellOnly: true,
      groundY: -1.65,
      spanM: 34.1,
      lengthM: 37.6,
      wingAreaM2: 122.6,
      aspectRatio: 9.5,
      massKg: 73500,
      camRadius: 15.0,
      target: [0.0, 0.5, 0.0],
      mechanisms: { prop: false, aileron: false, flap: false, elevator: false, rudder: false, doors: false, noseSteer: false }
    }
  ];

  /* ============================================================
     НАСТРОЙКИ КАЧЕСТВА ДЛЯ ШКОЛЬНЫХ ПК
     ============================================================ */
  const QUALITY_PRESETS = {
    ultra: { id: "ultra", label: "Ультра PBR", dpr: 2.0, shadows: true, shadowSize: 2048, hdri: true, particles: 3200 },
    standard: { id: "standard", label: "Стандарт", dpr: 1.5, shadows: true, shadowSize: 1024, hdri: true, particles: 1800 },
    school: { id: "school", label: "Школьный ПК", dpr: 1.0, shadows: false, shadowSize: 512, hdri: false, particles: 720 }
  };

  function readSavedQuality() {
    try {
      const saved = localStorage.getItem("vzlet_pbr_quality");
      if (saved && QUALITY_PRESETS[saved]) return saved;
      if (localStorage.getItem("vzlet_low_detail") === "1") return "school";
    } catch {}
    return "standard";
  }

  /* ============================================================
     ЕДИНАЯ ПАРАМЕТРИЧЕСКАЯ PBR-СБОРКА САМОЛЁТА УЧЕНИКА
     Строит гладкие NACA-крылья, внутренние нервюры, лонжероны,
     шпангоуты фюзеляжа, навесные рули и винт из VZ.ui.State.model!
     ============================================================ */
  function nacaSection2D(camber, pos, thick, n = 26) {
    const up = [], lo = [];
    for (let i = 0; i <= n; i++) {
      const x = 0.5 * (1 - Math.cos((i / n) * Math.PI));
      const yt = 5 * thick * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1015 * x * x * x * x);
      if (camber > 0.001 && pos > 0.05) {
        const yc = x < pos
          ? (camber / (pos * pos)) * (2 * pos * x - x * x)
          : (camber / Math.pow(1 - pos, 2)) * ((1 - 2 * pos) + 2 * pos * x - x * x);
        up.push([x, yc + yt]);
        lo.push([x, yc - yt]);
      } else {
        up.push([x, yt]);
        lo.push([x, -yt]);
      }
    }
    return up.concat(lo.slice(1, -1).reverse());
  }

  function createLoftedBufferGeometry(T, rings, capEnds = true) {
    const pos = [];
    const idx = [];
    const rCount = rings.length;
    const pCount = rings[0].length;
    for (let r = 0; r < rCount; r++) {
      for (let p = 0; p < pCount; p++) {
        pos.push(rings[r][p][0], rings[r][p][1], rings[r][p][2]);
      }
    }
    for (let r = 0; r < rCount - 1; r++) {
      const a0 = r * pCount;
      const b0 = (r + 1) * pCount;
      for (let p = 0; p < pCount; p++) {
        const pn = (p + 1) % pCount;
        idx.push(a0 + p, b0 + p, b0 + pn, a0 + p, b0 + pn, a0 + pn);
      }
    }
    if (capEnds && pCount >= 3) {
      const cStart = pos.length / 3;
      let sx = 0, sy = 0, sz = 0;
      for (const pt of rings[0]) { sx += pt[0]; sy += pt[1]; sz += pt[2]; }
      pos.push(sx / pCount, sy / pCount, sz / pCount);
      for (let p = 0; p < pCount; p++) idx.push(cStart, (p + 1) % pCount, p);

      const cEnd = pos.length / 3;
      let ex = 0, ey = 0, ez = 0;
      const lastOff = (rCount - 1) * pCount;
      for (const pt of rings[rCount - 1]) { ex += pt[0]; ey += pt[1]; ez += pt[2]; }
      pos.push(ex / pCount, ey / pCount, ez / pCount);
      for (let p = 0; p < pCount; p++) idx.push(cEnd, lastOff + p, lastOff + ((p + 1) % pCount));
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  function buildStudentPBRScene(T, modelInput) {
    const C = VZ.core;
    const m = modelInput || (VZ.ui && VZ.ui.State && VZ.ui.State.model) || C.defaultModel();
    // Scale student RC/bench model (typically 0.8..1.5 m span) by 4.0x into hangar world meters for crisp lighting & shadows,
    // while displaying its EXACT true physical dimensions (mm / g / N) in UI!
    const S = 4.0;
    const root = new T.Group();
    root.name = "StudentAircraft_Root";

    const skinId = (m.skin && m.skin.id) || "foam";
    const skinNamesRu = {
      paper: "плотная бумага / ватман",
      foam: "авиамодельный пенокартон",
      balsa: "бальзовый шпон и рейки",
      plastic: "формованный стеклопластик",
      carbon: "углепластик (карбон)",
      dural: "авиационный дюралюминий"
    };
    const skinLabelRu = skinNamesRu[skinId] || "композитная обшивка";
    const accentHex = (m.skin && m.skin.accent) || "#195dd8";
    const skinPresets = {
      paper:  { color: 0xf6f7f9, metalness: 0.02, roughness: 0.48, clearcoat: 0.20 },
      foam:   { color: 0xf4f6f9, metalness: 0.04, roughness: 0.42, clearcoat: 0.35 },
      balsa:  { color: 0xd9b382, metalness: 0.02, roughness: 0.58, clearcoat: 0.25 },
      plastic:{ color: 0xf8fafc, metalness: 0.08, roughness: 0.18, clearcoat: 0.88 },
      carbon: { color: 0x1e242d, metalness: 0.45, roughness: 0.24, clearcoat: 0.82 },
      dural:  { color: 0xcbd5e1, metalness: 0.88, roughness: 0.24, clearcoat: 0.30 }
    };
    const sp = skinPresets[skinId] || skinPresets.foam;

    const matSkin = new T.MeshPhysicalMaterial({
      color: sp.color, metalness: sp.metalness, roughness: sp.roughness,
      clearcoat: sp.clearcoat, clearcoatRoughness: 0.1, side: T.DoubleSide
    });
    const matAccent = new T.MeshPhysicalMaterial({
      color: new T.Color(accentHex), metalness: 0.18, roughness: 0.22, clearcoat: 0.82, side: T.DoubleSide
    });
    const matRibWood = new T.MeshPhysicalMaterial({
      color: skinId === "carbon" ? 0x334155 : 0xcfa36e,
      metalness: skinId === "carbon" ? 0.5 : 0.05, roughness: 0.52, side: T.DoubleSide
    });
    const matSparCarbon = new T.MeshPhysicalMaterial({ color: 0x262f3d, metalness: 0.58, roughness: 0.28 });
    const matCanopy = new T.MeshPhysicalMaterial({
      color: 0x93c5fd, metalness: 0.0, roughness: 0.05, transparent: true, opacity: 0.38, transmission: 0.72, ior: 1.49
    });
    const matMotor = new T.MeshPhysicalMaterial({ color: 0xd97706, metalness: 0.86, roughness: 0.26 });
    const matProp = new T.MeshPhysicalMaterial({ color: 0x181c24, metalness: 0.28, roughness: 0.28, clearcoat: 0.5 });
    const matRubber = new T.MeshPhysicalMaterial({ color: 0x14171c, metalness: 0.03, roughness: 0.84 });

    const partsMeta = {};
    function reg(obj, name, title, matDesc, desc, explodeVec, isSkin) {
      obj.name = name;
      obj.castShadow = true;
      obj.receiveShadow = true;
      root.add(obj);
      partsMeta[name] = { title, mat: matDesc, desc, explode: explodeVec, skin: !!isSkin };
      return obj;
    }

    const L = m.fuselage.length * S;
    const fW = m.fuselage.width * S * 0.5;
    const fH = m.fuselage.height * S * 0.5;
    const xShift = -L * 0.42;

    // 1. Fuselage Left & Right Smooth Lofted Skins + Canopy
    const nSt = 24;
    for (const [sName, sgn, labelRu] of [["Student_Fuselage_L", 1, "Левая обшивка фюзеляжа"], ["Student_Fuselage_R", -1, "Правая обшивка фюзеляжа"]]) {
      const rings = [];
      for (let i = 0; i <= nSt; i++) {
        const t = i / nSt;
        const prof = t < 0.18 ? Math.pow(Math.sin((t / 0.18) * Math.PI * 0.5), 0.75)
          : t > 0.65 ? Math.max(0.12, 1 - 0.86 * Math.pow((t - 0.65) / 0.35, 1.25)) : 1.0;
        const x = xShift + t * L;
        const ring = [];
        for (let k = 0; k <= 16; k++) {
          const ang = -Math.PI * 0.5 + (k / 16) * Math.PI;
          const zz = sgn * Math.cos(ang) * fW * prof;
          const yy = Math.sin(ang) * fH * prof + (t > 0.18 && t < 0.46 && Math.sin(ang) > 0.3 ? fH * 0.22 * Math.sin(((t - 0.18) / 0.28) * Math.PI) : 0);
          ring.push([x, yy, zz]);
        }
        rings.push(sgn > 0 ? ring : ring.slice().reverse());
      }
      const geo = createLoftedBufferGeometry(T, rings, false);
      const mesh = new T.Mesh(geo, matSkin);
      reg(mesh, sName, labelRu + " («" + m.name + "»)", skinLabelRu, "Формирует удобообтекаемый контур корпуса и соединяет крыло с хвостовым оперением.", [0, 0.22, sgn * 0.85], true);
    }

    // Internal Fuselage Bulkheads (Шпангоуты) + Keel Longeron + CG Ballast
    const frameGrp = new T.Group();
    for (let i = 1; i <= 7; i++) {
      const t = i / 8;
      const prof = t < 0.18 ? Math.sin((t / 0.18) * Math.PI * 0.5) : t > 0.65 ? Math.max(0.16, 1 - 0.82 * ((t - 0.65) / 0.35)) : 0.94;
      const ringGeo = new T.RingGeometry(Math.max(0.02, Math.min(fW, fH) * prof * 0.58), Math.max(0.035, Math.max(fW, fH) * prof * 0.93), 24);
      const ringMesh = new T.Mesh(ringGeo, matRibWood);
      ringMesh.rotation.y = Math.PI / 2;
      ringMesh.position.set(xShift + t * L, 0, 0);
      frameGrp.add(ringMesh);
    }
    const keel = new T.Mesh(new T.BoxGeometry(L * 0.92, fH * 0.16, fW * 0.14), matSparCarbon);
    keel.position.set(xShift + L * 0.48, -fH * 0.35, 0);
    frameGrp.add(keel);
    if (m.ballast && m.ballast.mass > 0.001) {
      const bal = new T.Mesh(new T.BoxGeometry(0.14, 0.09, 0.11), matMotor);
      bal.position.set(xShift + clamp(m.ballast.x, 0.04, m.fuselage.length - 0.04) * S, 0, 0);
      frameGrp.add(bal);
    }
    reg(frameGrp, "Student_Frames", "Внутренние шпангоуты, килевая балка и центровочный груз", "Фанера / бальза / карбоновый стрингер", "Внутренний силовой каркас вашей модели и балансировочный груз центровки.", [0, -0.15, 0], false);

    // Translucent Canopy Bubble
    const canGeo = new T.SphereGeometry(1, 24, 16);
    canGeo.scale(L * 0.15, fH * 0.62, fW * 0.86);
    const canopy = new T.Mesh(canGeo, matCanopy);
    canopy.position.set(xShift + L * 0.30, fH * 0.55, 0);
    reg(canopy, "Student_Canopy", "Фонарь кабины / отсек электроники", "Формованный ПЭТ / поликарбонат", "Защищает приёмник, регулятор хода и аккумулятор от встречного потока.", [-0.15, 0.68, 0], true);

    // 2. Main Wing (NACA / Airfoil Lofted Skins + Real Internal Ribs & Carbon Tube Spar + Hinged Ailerons!)
    const g = C.wingGeometry(m);
    const foilInfo = C.AIRFOILS[m.wing.airfoil] || C.AIRFOILS.classic;
    const foilPts = nacaSection2D(foilInfo.camber || 0.02, 0.4, m.wing.airfoil === "flat" ? 0.03 : 0.11, 28);
    const halfSpan = (g.installedSpan * 0.5) * S;
    const rootC = g.rootChord * S;
    const tipC = g.tipChord * S;
    const wingX = xShift + m.fuselage.wingStation * S;
    const wingY = (m.wing.mountZ || 0) * S;
    const dih = m.wing.dihedral || 0;
    const swp = m.wing.sweep || 0;

    function wingSecAt(u, sgnZ, clipMax = 1.0) {
      const z = sgnZ * (fW * 0.75 + u * Math.max(0.05, halfSpan - fW * 0.75));
      const c = lerp(rootC, tipC, u);
      const leX = wingX + u * halfSpan * Math.tan(swp);
      const y0 = wingY + u * halfSpan * Math.tan(dih);
      const inc = (m.wing.incidence || 0) + u * (m.wing.twist || 0);
      const ci = Math.cos(inc), si = Math.sin(inc);
      return foilPts.map(([fx, fy]) => {
        const fxc = Math.min(fx, clipMax);
        const lx = fxc * c;
        const ly = fy * c * (fx > clipMax ? 0.35 : 1);
        return [leX + lx * ci + ly * si, y0 - lx * si + ly * ci, z];
      });
    }

    const ribsGrp = new T.Group();
    for (const [wName, aName, sgnZ, sideRu] of [
      ["Student_Wing_L", "Student_Aileron_L", 1, "Левая"],
      ["Student_Wing_R", "Student_Aileron_R", -1, "Правая"]
    ]) {
      const installed = sgnZ > 0 ? m.wing.leftInstalled !== false : m.wing.rightInstalled !== false;
      if (!installed) continue;
      const wRings = [];
      for (let s = 0; s <= 10; s++) {
        const u = s / 10;
        const clip = u > 0.52 && u < 0.94 ? 0.74 : 1.0;
        const pts = wingSecAt(u, sgnZ, clip);
        wRings.push(sgnZ > 0 ? pts : pts.slice().reverse());
      }
      const wMesh = new T.Mesh(createLoftedBufferGeometry(T, wRings, true), matSkin);
      reg(wMesh, wName, sideRu + " консоль крыла (" + foilInfo.name + ")", skinLabelRu, "Создаёт подъёмную силу по выбранному в конструкторе профилю и размаху (" + Math.round(g.installedSpan * 1000) + " мм).", [0, 0.75, sgnZ * 0.55], true);

      // 7 Internal Airfoil Ribs per wing + Carbon Tubular Main Spar!
      for (let r = 0; r <= 6; r++) {
        const u = 0.06 + (r / 6) * 0.88;
        const pts = wingSecAt(u, sgnZ, 0.73);
        const shape = new T.Shape();
        pts.forEach(([px, py], idx) => { if (idx === 0) shape.moveTo(px, py); else shape.lineTo(px, py); });
        shape.closePath();
        const ribGeo = new T.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false });
        const ribMesh = new T.Mesh(ribGeo, matRibWood);
        ribMesh.position.z = pts[0][2] - 0.006;
        ribsGrp.add(ribMesh);
      }

      // Hinged Aileron (u = 0.53 .. 0.93)
      const uMid = 0.73;
      const pivZ = sgnZ * (fW * 0.75 + uMid * Math.max(0.05, halfSpan - fW * 0.75));
      const pivC = lerp(rootC, tipC, uMid);
      const pivX = wingX + uMid * halfSpan * Math.tan(swp) + 0.75 * pivC;
      const pivY = wingY + uMid * halfSpan * Math.tan(dih);

      const aRings = [];
      for (const u of [0.53, 0.73, 0.93]) {
        const zz = sgnZ * (fW * 0.75 + u * Math.max(0.05, halfSpan - fW * 0.75)) - pivZ;
        const cc = lerp(rootC, tipC, u);
        const hx = wingX + u * halfSpan * Math.tan(swp) + 0.75 * cc - pivX;
        const tx = hx + 0.25 * cc;
        const hy = wingY + u * halfSpan * Math.tan(dih) - pivY;
        const ring = [[hx, hy + cc * 0.032, zz], [tx, hy, zz], [hx, hy - cc * 0.028, zz], [hx - 0.012, hy, zz]];
        aRings.push(sgnZ > 0 ? ring : ring.slice().reverse());
      }
      const ailMesh = new T.Mesh(createLoftedBufferGeometry(T, aRings, true), matAccent);
      ailMesh.position.set(pivX, pivY, pivZ);
      reg(ailMesh, aName, (sgnZ > 0 ? "Левый" : "Правый") + " элерон управления креном", "Навесной руль на шарнире 75% хорды", "Отклоняется противоположно на левой и правой консолях для создания кренящего момента.", [0.32, 0.1, sgnZ * 0.35], false);
    }

    const sparLen = Math.max(0.2, halfSpan * 1.92);
    const sparCyl = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, sparLen, 16), matSparCarbon);
    sparCyl.rotation.x = Math.PI / 2;
    sparCyl.position.set(wingX + rootC * 0.28, wingY, 0);
    ribsGrp.add(sparCyl);
    reg(ribsGrp, "Student_Wing_Ribs_Spar", "Силовой набор крыла: 14 нервюр и трубчатый карбоновый лонжерон", "Лазерная резка фанеры/бальзы + углепластиковая трубка", "Задаёт точную кривизну профиля крыла и воспринимает изгибающую нагрузку.", [0, 0.18, 0], false);

    // Optional Biplane Upper Wing if installed!
    if (m.upperWing && m.upperWing.installed) {
      const ugSpan = m.upperWing.span * 0.5 * S;
      const uC = m.upperWing.rootChord * S;
      const uX = wingX + (m.upperWing.xOffset || 0) * S;
      const uY = (m.upperWing.mountZ || 0.11) * S;
      const uRings = [];
      const uPts = nacaSection2D(0.025, 0.4, 0.11, 22);
      for (const sgnZ of [-1, 1]) {
        const z = sgnZ * ugSpan;
        uRings.push(uPts.map(([fx, fy]) => [uX + fx * uC, uY + fy * uC, z]));
      }
      const uwMesh = new T.Mesh(createLoftedBufferGeometry(T, uRings, true), matSkin);
      reg(uwMesh, "Student_UpperWing", "Верхнее крыло бипланной коробки", skinLabelRu, "Увеличивает суммарную несущую площадь при компактном размахе.", [0, 1.05, 0], true);
    }

    // 3. Empennage: Stabilizer, Hinged Elevator, Vertical Fin & Hinged Rudder
    if (m.tail && m.tail.installed !== false) {
      const tX = xShift + m.fuselage.tailStation * S;
      const tY = (m.tail.mountZ || 0) * S;
      const hHalf = m.tail.hSpan * 0.5 * S;
      const hC = m.tail.hChord * S;
      const vH = m.tail.vHeight * S;
      const vC = m.tail.vChord * S;
      const symPts = nacaSection2D(0, 0, 0.09, 18);

      const hRings = [];
      for (const u of [-1, -0.4, 0.4, 1]) {
        const c = hC * (1 - 0.28 * Math.abs(u));
        const lx = tX + Math.abs(u) * hC * 0.22;
        hRings.push(symPts.map(([fx, fy]) => [lx + Math.min(fx, 0.65) * c, tY + fy * c, u * hHalf]));
      }
      const vRings = [];
      for (const u of [0, 0.5, 1]) {
        const c = vC * (1 - 0.35 * u);
        const lx = tX + u * vC * 0.42;
        vRings.push(symPts.map(([fx, fy]) => [lx + Math.min(fx, 0.64) * c, tY + u * vH, fy * c]));
      }
      const tailGrp = new T.Group();
      tailGrp.add(new T.Mesh(createLoftedBufferGeometry(T, hRings, true), matSkin));
      tailGrp.add(new T.Mesh(createLoftedBufferGeometry(T, vRings, true), matSkin));
      reg(tailGrp, "Student_Tail", "Стабилизатор и киль хвостового оперения", "Профиль NACA 0009 · " + skinLabelRu, "Создаёт восстанавливающие моменты по тангажу и рысканию на плече хвостовой балки.", [0.55, 0.25, 0], false);

      // Hinged Elevator
      const elHingeX = tX + hC * 0.68;
      const elRings = [];
      for (const u of [-0.96, 0.96]) {
        const zz = u * hHalf;
        elRings.push([[0, hC * 0.032, zz], [hC * 0.34, 0, zz], [0, -hC * 0.032, zz], [-0.01, 0, zz]]);
      }
      const elevMesh = new T.Mesh(createLoftedBufferGeometry(T, elRings, true), matAccent);
      elevMesh.position.set(elHingeX, tY, 0);
      reg(elevMesh, "Student_Elevator", "Руль высоты", "Навесной руль тангажа", "Отклоняется вверх/вниз вокруг оси шарнира стабилизатора для управления углом атаки.", [0.85, 0.12, 0], false);

      // Hinged Rudder
      const rudHingeX = tX + vC * 0.72;
      const rudRings = [];
      for (const u of [0.05, 0.98]) {
        const yy = u * vH;
        rudRings.push([[0, yy, vC * 0.032], [vC * 0.34, yy, 0], [0, yy, -vC * 0.032], [-0.01, yy, 0]]);
      }
      const rudMesh = new T.Mesh(createLoftedBufferGeometry(T, rudRings, true), matAccent);
      rudMesh.position.set(rudHingeX, tY, 0);
      reg(rudMesh, "Student_Rudder", "Руль направления", "Навесной руль рыскания", "Поворачивается влево/вправо вокруг оси лонжерона киля.", [0.92, 0.35, 0], false);
    }

    // 4. Electric Outrunner Motor + Spinning Airfoil Propeller
    let groundY = -fH * 1.05;
    if (m.prop && m.prop.installed) {
      const motorMesh = new T.Mesh(new T.CylinderGeometry(fH * 0.42, fH * 0.42, 0.12, 24), matMotor);
      motorMesh.rotation.z = Math.PI / 2;
      motorMesh.position.set(xShift - 0.04, 0, 0);
      reg(motorMesh, "Student_Motor", "Бесколлекторный электродвигатель (BLDC)", "Медная обмотка статора + ротор с магнитами NdFeB", "Преобразует энергию аккумулятора во вращение воздушного винта.", [-0.45, 0, 0], false);

      const propGrp = new T.Group();
      propGrp.position.set(xShift - 0.12, 0, 0);
      const spinner = new T.Mesh(new T.ConeGeometry(fH * 0.36, 0.16, 24), matAccent);
      spinner.rotation.z = Math.PI / 2;
      spinner.position.x = -0.06;
      propGrp.add(spinner);

      const nBlades = clamp(m.prop.blades || 2, 2, 4);
      const pRad = Math.max(0.28, fH * 2.15);
      for (let b = 0; b < nBlades; b++) {
        const blade = new T.Mesh(new T.BoxGeometry(0.018, pRad * 0.94, 0.058), matProp);
        const ang = (b / nBlades) * Math.PI * 2;
        blade.position.set(-0.02, Math.cos(ang) * pRad * 0.48, Math.sin(ang) * pRad * 0.48);
        blade.rotation.x = ang;
        blade.rotation.y = 0.34;
        propGrp.add(blade);
      }
      reg(propGrp, "Student_Propeller", "Воздушный винт (" + nBlades + "-лопастный)", "Углепластик / стеклонаполненный полиамид", "Создаёт расчётную тягу до " + (m.prop.maxThrust || 1.4).toFixed(1) + " Н.", [-0.88, 0, 0], false);
    }

    // 5. Landing Gear + Rubber Wheels
    if (m.gear && m.gear.installed) {
      const gearGrp = new T.Group();
      const gX = wingX + rootC * 0.25;
      const gDrop = fH + 0.34;
      groundY = -gDrop - 0.11;
      for (const sgnZ of [-1, 1]) {
        const strut = new T.Mesh(new T.CylinderGeometry(0.014, 0.012, 0.42, 12), matSparCarbon);
        strut.position.set(gX, -fH * 0.6 - 0.14, sgnZ * (fW + 0.14));
        strut.rotation.x = sgnZ * 0.42;
        gearGrp.add(strut);
        const tire = new T.Mesh(new T.TorusGeometry(0.085, 0.032, 14, 28), matRubber);
        tire.position.set(gX, -gDrop, sgnZ * (fW + 0.24));
        gearGrp.add(tire);
      }
      reg(gearGrp, "Student_Gear", "Шасси с пневматиками", "Углепластиковая рессора + пористая резина", "Амортизирует посадку и обеспечивает разбег на полосе полигона.", [0, -0.45, 0], false);
    }

    const mp = C.massProps(m);
    return {
      scene: root,
      meta: {
        id: "student-project",
        name: m.name + " · Единая 3D PBR-сборка",
        shortName: m.name + " (Мой проект)",
        license: "Ваш проект ВЗЛЁТ LAB · Синхронизирован между Ангаром, Конструктором и Трубой",
        shellOnly: false,
        isStudentModel: true,
        groundY,
        spanM: g.installedSpan,
        lengthM: m.fuselage.length,
        wingAreaM2: Math.max(0.01, g.installedArea),
        aspectRatio: Math.max(2, g.aspect || 6),
        massKg: mp.total,
        camRadius: Math.max(2.8, halfSpan * 2.15),
        target: [0.05, 0.05, 0.0],
        mechanisms: {
          prop: !!(m.prop && m.prop.installed),
          aileron: true,
          flap: false,
          elevator: m.tail?.installed !== false,
          rudder: m.tail?.installed !== false,
          doors: false,
          noseSteer: false
        },
        chapters: [
          { title: "Ваш проект в ангаре", yaw: -0.72, pitch: 0.26, dist: Math.max(2.9, halfSpan * 2.15), target: [0.05, 0.05, 0], note: "Сборка «" + m.name + "»: размах " + Math.round(g.installedSpan * 1000) + " мм, масса " + Math.round(mp.total * 1000) + " г." },
          { title: "Крыло и нервюры", yaw: -1.12, pitch: 0.32, dist: Math.max(2.1, halfSpan * 1.45), target: [wingX, wingY, -halfSpan * 0.45], note: "Профиль «" + foilInfo.name + "» с реальным внутренним набором нервюр и карбоновым лонжероном." },
          { title: "Фюзеляж и центровка", yaw: -0.42, pitch: 0.16, dist: Math.max(1.9, L * 0.9), target: [xShift + L * 0.3, 0.05, 0], note: "Центр масс расположен на " + Math.round(mp.cgX * 1000) + " мм от носа." },
          { title: "Хвостовое оперение и рули", yaw: -2.28, pitch: 0.22, dist: Math.max(1.8, L * 0.85), target: [xShift + L * 0.85, 0.08, 0], note: "Навесные рули высоты и направления готовы к проверке отклонений." }
        ],
        parts: partsMeta
      }
    };
  }

  /* ============================================================
     ЯДРО WebGL PBR РЕНДЕРЕРА И 4 СЦЕНАРИЕВ
     ============================================================ */
  const Engine = {
    renderer: null,
    scene: null,
    camera: null,
    envMap: null,
    envLoaded: false,
    glbCache: new Map(),
    activeHost: null,
    rootEl: null,
    canvas: null,
    rafId: 0,
    lastTs: 0,
    resizeObs: null,

    // Hangar & Wind Tunnel 3D world groups
    hangarGroup: null,
    tunnelGroup: null,
    tunnelFanMesh: null,
    aircraftHolder: null,
    contactShadowMesh: null,
    forceArrowsGroup: null,
    particlesPoints: null,
    particleData: null,

    // Current loaded model state
    fleetId: "cessna-172",
    activeMeta: FLEET[0],
    nodeRecords: [],
    selectedNodeName: null,
    studentModelHash: "",

    // Interactive state
    scenario: "cinema", // "cinema" | "explode" | "tunnel" | "mechanisms"
    quality: readSavedQuality(),
    cinemaPlaying: true,
    cinemaTime: 0,
    cinemaChapter: 0,

    explodeTarget: 0,
    explodeCurrent: 0,
    hideSkins: false,

    // Mechanisms state
    mechAuto: false,
    rpm: 1150,
    aileronDeg: 0,
    flapDeg: 0,
    elevatorDeg: 0,
    rudderDeg: 0,
    doorDeg: 0,
    propPhase: 0,

    // Wind tunnel state
    tunnelSpeed: 42, // m/s (or student scale)
    tunnelAlpha: 5.0, // deg
    tunnelRho: 1.225,
    tunnelShowPressure: false,
    tunnelShowVectors: true,

    // Smooth damped orbit camera
    camYaw: -0.72,
    camPitch: 0.24,
    camDist: 10.2,
    camTarget: [1.1, 0.1, 0.0],
    curYaw: -0.72,
    curPitch: 0.24,
    curDist: 10.2,
    curTarget: [1.1, 0.1, 0.0],

    contextMode: "full", // "full" | "hangar" | "builder" | "lab"
    onExternalSync: null
  };

  function ensureRenderer() {
    const T = root.VZField3D;
    if (!T) return false;
    if (Engine.renderer) return true;

    const canvas = document.createElement("canvas");
    canvas.className = "vz-pbr-canvas";
    canvas.tabIndex = 0;
    canvas.setAttribute("aria-label", "Интерактивная 3D PBR-сцена самолёта: вращение мышью, масштаб колесом, выбор узлов щелчком");

    let renderer;
    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
    } catch {
      return false;
    }

    const q = QUALITY_PRESETS[Engine.quality] || QUALITY_PRESETS.standard;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.dpr));
    renderer.toneMapping = T.AgXToneMapping || T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = q.shadows;
    renderer.shadowMap.type = T.PCFShadowMap;

    const scene = new T.Scene();
    scene.background = new T.Color(0x101722);
    scene.fog = new T.FogExp2(0x101722, 0.012);

    const camera = new T.PerspectiveCamera(40, 16 / 9, 0.08, 240);

    // Key hangar skylight + warm tungsten rim + cool bounce fill
    const hemi = new T.HemisphereLight(0xdbeafe, 0x1e293b, 0.85);
    scene.add(hemi);

    const keyLight = new T.DirectionalLight(0xfff7ed, 2.25);
    keyLight.position.set(-8.5, 13.0, 9.5);
    keyLight.castShadow = q.shadows;
    keyLight.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 42;
    const d = 9.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);
    Engine.keyLight = keyLight;

    const rimLight = new T.DirectionalLight(0x93c5fd, 1.15);
    rimLight.position.set(11.0, 6.5, -10.0);
    scene.add(rimLight);

    // 1. Illuminated 3D Hangar Environment Architecture
    const hangarGroup = new T.Group();
    const floorMat = new T.MeshPhysicalMaterial({
      color: 0x1b2432, metalness: 0.16, roughness: 0.34, clearcoat: 0.42, clearcoatRoughness: 0.26
    });
    const floor = new T.Mesh(new T.CircleGeometry(36, 64), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    hangarGroup.add(floor);

    // Painted aviation hangar safety ring & centerline markings
    const lineMat = new T.MeshBasicMaterial({ color: 0xeab308, transparent: true, opacity: 0.55 });
    const ringMark = new T.Mesh(new T.RingGeometry(6.8, 6.92, 72), lineMat);
    ringMark.rotation.x = -Math.PI / 2;
    ringMark.position.y = 0.004;
    hangarGroup.add(ringMark);

    const centerStripe = new T.Mesh(new T.PlaneGeometry(24, 0.12), lineMat);
    centerStripe.rotation.x = -Math.PI / 2;
    centerStripe.position.y = 0.005;
    hangarGroup.add(centerStripe);

    // Overhead illuminated hangar light bay panels (reflected in clearcoat & glass!)
    const lampMat = new T.MeshBasicMaterial({ color: 0xf8fafc });
    for (const lx of [-5, 1.5, 8]) {
      for (const lz of [-4.5, 4.5]) {
        const panel = new T.Mesh(new T.PlaneGeometry(3.2, 0.75), lampMat);
        panel.rotation.x = Math.PI / 2;
        panel.position.set(lx, 9.5, lz);
        hangarGroup.add(panel);
      }
    }
    scene.add(hangarGroup);

    // Soft Ground Contact Shadow Shader Plane
    const shadowMat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uOpacity: { value: 0.52 } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: [
        "varying vec2 vUv;",
        "uniform float uOpacity;",
        "void main() {",
        "  vec2 p = (vUv - 0.5) * 2.0;",
        "  float r = length(vec2(p.x * 0.82, p.y * 1.15));",
        "  float a = smoothstep(1.0, 0.12, r) * uOpacity;",
        "  gl_FragColor = vec4(0.02, 0.04, 0.07, a);",
        "}"
      ].join("\n")
    });
    const contactShadow = new T.Mesh(new T.PlaneGeometry(13, 11), shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.008;
    scene.add(contactShadow);

    // 2. 3D Closed-Return Wind-Tunnel Test Chamber + Rotating Intake Fan + Flow Particles!
    const tunnelGroup = new T.Group();
    tunnelGroup.visible = false;
    const chamberWallMat = new T.MeshPhysicalMaterial({
      color: 0x16202e, metalness: 0.72, roughness: 0.35, transparent: true, opacity: 0.42, side: T.BackSide
    });
    const chamberCyl = new T.Mesh(new T.CylinderGeometry(8.2, 8.2, 28, 40, 1, true), chamberWallMat);
    chamberCyl.rotation.z = Math.PI / 2;
    chamberCyl.position.set(1.0, 1.8, 0);
    tunnelGroup.add(chamberCyl);

    // Structural tunnel rings
    const ribRingMat = new T.MeshPhysicalMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.28 });
    for (const rx of [-12.5, -6.5, 0.5, 7.5, 14.5]) {
      const tr = new T.Mesh(new T.TorusGeometry(8.22, 0.12, 12, 48), ribRingMat);
      tr.rotation.y = Math.PI / 2;
      tr.position.set(rx, 1.8, 0);
      tunnelGroup.add(tr);
    }

    // Giant 12-Blade Wind-Tunnel Fan Assembly at X = -12.5 m!
    const fanGroup = new T.Group();
    fanGroup.position.set(-12.5, 1.8, 0);
    const fanHub = new T.Mesh(new T.ConeGeometry(1.45, 2.6, 28), ribRingMat);
    fanHub.rotation.z = Math.PI / 2;
    fanGroup.add(fanHub);
    const fanBladeMat = new T.MeshPhysicalMaterial({ color: 0x60a5fa, metalness: 0.78, roughness: 0.22 });
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const bl = new T.Mesh(new T.BoxGeometry(0.16, 6.3, 0.92), fanBladeMat);
      bl.position.set(0, Math.cos(ang) * 4.4, Math.sin(ang) * 4.4);
      bl.rotation.x = ang;
      bl.rotation.y = 0.48;
      fanGroup.add(bl);
    }
    tunnelGroup.add(fanGroup);
    scene.add(tunnelGroup);

    // 3D Flow Particles (advected through real velocity + vortex field!)
    const maxPts = 3200;
    const pPos = new Float32Array(maxPts * 3);
    const pCol = new Float32Array(maxPts * 3);
    const pSeed = new Float32Array(maxPts * 3);
    for (let i = 0; i < maxPts; i++) {
      const x = -11.5 + Math.random() * 25.0;
      const y = -2.2 + Math.random() * 6.4;
      const z = (Math.random() - 0.5) * 13.5;
      pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
      pSeed[i * 3] = x; pSeed[i * 3 + 1] = y; pSeed[i * 3 + 2] = z;
      pCol[i * 3] = 0.35; pCol[i * 3 + 1] = 0.75; pCol[i * 3 + 2] = 1.0;
    }
    const pGeo = new T.BufferGeometry();
    pGeo.setAttribute("position", new T.BufferAttribute(pPos, 3));
    pGeo.setAttribute("color", new T.BufferAttribute(pCol, 3));

    // Soft radial Gaussian smoke/droplet sprite so flow particles look silky instead of square pixels!
    const sprCv = document.createElement("canvas");
    sprCv.width = 64;
    sprCv.height = 64;
    const sprCtx = sprCv.getContext("2d");
    const grad = sprCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0.0, "rgba(255,255,255,1)");
    grad.addColorStop(0.35, "rgba(220,240,255,0.75)");
    grad.addColorStop(1.0, "rgba(180,220,255,0)");
    sprCtx.fillStyle = grad;
    sprCtx.fillRect(0, 0, 64, 64);
    const sprTex = new T.CanvasTexture(sprCv);

    const pMat = new T.PointsMaterial({
      size: 0.22,
      map: sprTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.90,
      depthWrite: false,
      blending: T.AdditiveBlending
    });
    const particlesPoints = new T.Points(pGeo, pMat);
    particlesPoints.frustumCulled = false;
    tunnelGroup.add(particlesPoints);

    // 18 Continuous 3D Smoke Streamline Ribbons flowing over fuselage/wings and coiling into wingtip vortices!
    const streamLines = [];
    for (let s = 0; s < 18; s++) {
      const lGeo = new T.BufferGeometry();
      const lPts = new Float32Array(56 * 3);
      lGeo.setAttribute("position", new T.BufferAttribute(lPts, 3));
      const isTip = s === 0 || s === 17;
      const lMat = new T.LineBasicMaterial({
        color: isTip ? 0x38bdf8 : 0x93c5fd,
        transparent: true,
        opacity: isTip ? 0.85 : 0.42
      });
      const line = new T.Line(lGeo, lMat);
      line.frustumCulled = false;
      tunnelGroup.add(line);
      streamLines.push({ line, pts: lPts, frac: (s / 17) * 2 - 1 });
    }
    Engine.streamLines = streamLines;

    // 3D Force Vectors Group (Lift, Drag, Thrust, Weight)
    const forceArrows = new T.Group();
    forceArrows.visible = false;
    function makeForceArrow(hex) {
      const g = new T.Group();
      const m = new T.MeshBasicMaterial({ color: hex });
      const shaft = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 1, 12), m);
      shaft.position.y = 0.5;
      const head = new T.Mesh(new T.ConeGeometry(0.13, 0.34, 16), m);
      head.position.y = 1.12;
      g.add(shaft, head);
      return g;
    }
    forceArrows.userData = {
      lift: makeForceArrow(0x22c55e),
      drag: makeForceArrow(0xef4444),
      weight: makeForceArrow(0x94a3b8),
      thrust: makeForceArrow(0xf59e0b)
    };
    Object.values(forceArrows.userData).forEach((a) => forceArrows.add(a));
    scene.add(forceArrows);

    const aircraftHolder = new T.Group();
    scene.add(aircraftHolder);

    // Load Poly Haven CC0 Hangar HDRI via HDRLoader + PMREMGenerator (with RoomEnvironment fallback)
    try {
      const pmrem = new T.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      if (T.RoomEnvironment) {
        const fallbackEnv = pmrem.fromScene(new T.RoomEnvironment(), 0.04).texture;
        scene.environment = fallbackEnv;
        Engine.fallbackEnv = fallbackEnv;
      }
      if (T.HDRLoader) {
        new T.HDRLoader().load(
          "assets/models/pbr/aircraft_workshop_01_1k.hdr",
          (hdrTex) => {
            hdrTex.mapping = T.EquirectangularReflectionMapping;
            const envMap = pmrem.fromEquirectangular(hdrTex).texture;
            hdrTex.dispose();
            Engine.envMap = envMap;
            Engine.envLoaded = true;
            if ((QUALITY_PRESETS[Engine.quality] || QUALITY_PRESETS.standard).hdri) {
              scene.environment = envMap;
              scene.environmentIntensity = 1.15;
            }
          },
          undefined,
          () => { /* Offline file:// fallback already covered by RoomEnvironment */ }
        );
      }
    } catch {}

    Object.assign(Engine, {
      renderer, scene, camera, canvas, hangarGroup, tunnelGroup,
      tunnelFanMesh: fanGroup, aircraftHolder, contactShadowMesh: contactShadow,
      forceArrowsGroup: forceArrows, particlesPoints,
      particleData: { pos: pPos, col: pCol, seed: pSeed, max: maxPts }
    });

    wireCanvasInteractions(canvas);
    return true;
  }

  /* ============================================================
     ЗАГРУЗКА И ИНДЕКСАЦИЯ GLB / ЕДИНОЙ СБОРКИ УЧЕНИКА
     ============================================================ */
  let loadGeneration = 0;
  function loadFleetModel(fleetId) {
    const T = root.VZField3D;
    if (!ensureRenderer()) return Promise.resolve();
    const spec = FLEET.find((f) => f.id === fleetId) || FLEET[0];
    const generation = ++loadGeneration;
    Engine.fleetId = spec.id;
    Engine.activeMeta = spec;
    Engine.nodeRecords = [];
    Engine.aircraftHolder.clear();
    refreshUI();
    setLoaderVisible(true, "Загрузка 3D PBR-сборки «" + spec.shortName + "»…");

    if (spec.isStudentModel) {
      const built = buildStudentPBRScene(T, VZ.ui?.State?.model);
      Engine.studentModelHash = JSON.stringify(VZ.ui?.State?.model || {});
      mountModelInstance(built.scene, built.meta);
      setLoaderVisible(false);
      return Promise.resolve();
    }

    if (Engine.glbCache.has(spec.id)) {
      const cached = Engine.glbCache.get(spec.id);
      mountModelInstance(cached.clone(true), spec);
      setLoaderVisible(false);
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      const fail = () => {
        if (generation === loadGeneration) {
          setLoaderVisible(true, "Не удалось открыть «" + spec.shortName + "». Проверьте файлы комплекта или выберите другой экспонат.");
        }
        resolve();
      };
      if (!T.GLTFLoader) return fail();
      const loader = new T.GLTFLoader();
      const loaded = (gltf) => {
          if (generation !== loadGeneration) return resolve();
          const modelRoot = gltf.scene || gltf.scenes[0];
          // Upgrade materials for rich clearcoat/glass/shadow response
          modelRoot.traverse((n) => {
            if (n.isMesh) {
              n.castShadow = true;
              n.receiveShadow = true;
              const mats = Array.isArray(n.material) ? n.material : [n.material];
              mats.forEach((m) => {
                if (!m) return;
                if (/Glass|Canopy|Windshield/i.test(m.name || n.name)) {
                  m.transparent = true;
                  m.opacity = Math.min(m.opacity || 0.34, 0.38);
                  m.roughness = 0.04;
                  m.depthWrite = false;
                }
                m.envMapIntensity = 1.2;
                m.needsUpdate = true;
              });
            }
          });
          Engine.glbCache.set(spec.id, modelRoot);
          mountModelInstance(modelRoot.clone(true), spec);
          setLoaderVisible(false);
          resolve();
      };
      const embedded = spec.id === "cessna-172" ? VZ.museumData?.museum :
        document.getElementById("exhibit-" + spec.id)?.textContent;
      if (embedded) {
        try {
          loader.parse(Uint8Array.from(atob(embedded), c => c.charCodeAt(0)).buffer, "", loaded, fail);
        } catch { fail(); }
      } else {
        loader.load(spec.url, loaded, undefined, fail);
      }
    });
  }

  function mountModelInstance(modelScene, meta) {
    const T = root.VZField3D;
    while (Engine.aircraftHolder.children.length) {
      Engine.aircraftHolder.remove(Engine.aircraftHolder.children[0]);
    }
    Engine.activeMeta = meta;
    Engine.hideSkins = false;
    Engine.selectedNodeName = null;

    // Normalize placement so wheels kiss the hangar floor at Y = 0!
    modelScene.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(modelScene);
    const size = new T.Vector3();
    const center = new T.Vector3();
    box.getSize(size);
    box.getCenter(center);

    // Auto-scale external models whose raw units are huge or tiny
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    if (!meta.isStudentModel && (maxDim > 22 || maxDim < 0.8)) {
      const s = 9.5 / maxDim;
      modelScene.scale.multiplyScalar(s);
      modelScene.updateMatrixWorld(true);
      box.setFromObject(modelScene);
      box.getSize(size);
      box.getCenter(center);
    }

    const liftY = -box.min.y;
    modelScene.position.y += liftY;
    modelScene.updateMatrixWorld(true);

    const newBox = new T.Box3().setFromObject(modelScene);
    const newCenter = new T.Vector3();
    const newSize = new T.Vector3();
    newBox.getCenter(newCenter);
    newBox.getSize(newSize);

    Engine.contactShadowMesh.scale.set(
      clamp(newSize.x * 0.95, 2.2, 16) / 13,
      clamp(newSize.z * 0.95, 2.2, 16) / 11,
      1
    );
    Engine.contactShadowMesh.position.set(newCenter.x, 0.008, newCenter.z);

    // Index selectable & movable nodes with cloned materials so highlight never bleeds across parts!
    const records = [];
    const worldCenter = newCenter.clone();
    modelScene.traverse((node) => {
      if (!node.isMesh && !(meta.parts && meta.parts[node.name])) return;
      if (node.isMesh) {
        node.material = Array.isArray(node.material)
          ? node.material.map((m) => (m ? m.clone() : m))
          : (node.material ? node.material.clone() : node.material);
      }
      // Record top-level named engineering part (avoid duplicating child glass/blades if parent is registered)
      const parentRegistered = node.parent && meta.parts && meta.parts[node.parent.name];
      if (parentRegistered && !(meta.parts && meta.parts[node.name] && node.name === "Propeller_Blades")) {
        node.userData.pickOwner = node.parent.name;
        return;
      }
      node.userData.pickOwner = node.name;
      const nBox = new T.Box3().setFromObject(node);
      const nCenter = new T.Vector3();
      nBox.getCenter(nCenter);

      const partSpec = (meta.parts && meta.parts[node.name]) || null;
      let explodeVec;
      if (partSpec && partSpec.explode) {
        explodeVec = new T.Vector3(partSpec.explode[0], partSpec.explode[1], partSpec.explode[2]);
      } else if (!meta.shellOnly) {
        const dir = nCenter.clone().sub(worldCenter);
        if (dir.lengthSq() < 0.001) dir.set(0, 0.5, 0);
        explodeVec = dir.multiplyScalar(0.65);
      } else {
        explodeVec = new T.Vector3(0, 0, 0);
      }

      records.push({
        name: node.name,
        node,
        basePos: node.position.clone(),
        baseQuat: node.quaternion.clone(),
        worldCenter: nCenter,
        explodeVec,
        skin: !!(partSpec && partSpec.skin),
        title: (partSpec && partSpec.title) || humanizeNodeName(node.name),
        mat: (partSpec && partSpec.mat) || "Конструкционный авиационный материал (PBR)",
        desc: (partSpec && partSpec.desc) || (meta.shellOnly
          ? "Внешний узел 3D-модели. Внутренний силовой набор в этом внешнем ассете не содержится."
          : "Отдельный конструктивный 3D-узел инженерной сборки. Щёлкните для фокусировки камеры.")
      });
    });

    Engine.aircraftHolder.add(modelScene);
    Engine.nodeRecords = records;

    // Frame camera cleanly onto the loaded aircraft
    const fitDist = clamp(Math.max(newSize.x, newSize.z) * 1.05, 2.2, 18.0);
    Engine.camTarget = [newCenter.x, newCenter.y, newCenter.z];
    Engine.curTarget = Engine.camTarget.slice();
    Engine.camDist = meta.camRadius || fitDist;
    Engine.curDist = Engine.camDist;
    Engine.camYaw = -0.72;
    Engine.camPitch = 0.24;
    Engine.cinemaChapter = 0;
    Engine.cinemaTime = 0;

    if (meta.shellOnly && Engine.scenario === "explode") {
      Engine.explodeTarget = 0;
      Engine.explodeCurrent = 0;
    }

    refreshUI();
  }

  function humanizeNodeName(raw) {
    const s = String(raw || "");
    const map = {
      rotors_01: "Верхний несущий углепластиковый винт (2400 об/мин)",
      rotors_02: "Нижний встречный соосный винт (2400 об/мин)",
      solar_panel: "Солнечная панель подзарядки (GaAs)",
      bus: "Теплоизолированный фюзеляж-бокс авионики",
      cams: "Навигационная и цветная камеры + лазерный высотомер",
      parts_01: "Верхний автомат перекоса и втулка вала",
      parts_02: "Сервоприводы управления шагом лопастей",
      leg_01: "Передняя левая углепластиковая стойка шасси",
      leg_02: "Передняя правая углепластиковая стойка шасси",
      leg_03: "Задняя левая углепластиковая стойка шасси",
      leg_04: "Задняя правая углепластиковая стойка шасси",
      Prop: "Левый воздушный винт",
      Prop__2_: "Правый воздушный винт",
      airplane: "Несущий планер лайнера Airbus A320"
    };
    if (map[s]) return map[s];
    if (/ROTOR/i.test(s)) return "Лопасть соосного несущего ротора (углепластик)";
    if (/SOLAR/i.test(s)) return "Панель солнечных элементов питания";
    if (/LEG|FOOT|LANDING/i.test(s)) return "Углепластиковая амортизирующая опора шасси";
    if (/Cube012/i.test(s)) return "Кронштейн крепления стойки шасси (карбон)";
    if (/Cube002/i.test(s)) return "Силовой узел подвески фюзеляжа";
    if (/Cylinder|Tube|Shaft/i.test(s)) return "Приводной вал и колонка несущих винтов";
    if (/Sphere|Cam|Sensor/i.test(s)) return "Оптический модуль навигации и высотомер";
    if (/Mesh|Object|Node|Cube/i.test(s)) {
      const num = (s.match(/\d+/) || [""])[0];
      return "Конструктивный элемент сборки" + (num ? " №" + num : "");
    }
    return s.replace(/_/g, " ");
  }

  /* ============================================================
     ФИЗИЧЕСКАЯ МОДЕЛЬ АЭРОТРУБЫ 3D И ПРИМЕНЕНИЕ МЕХАНИЗМОВ
     ============================================================ */
  function computeTunnelAero() {
    const C = VZ.core;
    const meta = Engine.activeMeta;
    const V = Engine.tunnelSpeed;
    const alphaDeg = Engine.tunnelAlpha + Engine.flapDeg * 0.18;
    const alphaRad = (alphaDeg * Math.PI) / 180;
    const rho = Engine.tunnelRho;

    if (meta.isStudentModel && C && C.steadyAero) {
      const m = VZ.ui?.State?.model || C.defaultModel();
      const vUse = Engine.contextMode === "lab" ? clamp(V, 3, 40) : clamp(V * 0.35, 3, 35);
      const st = C.steadyAero(m, vUse, Engine.tunnelAlpha, rho);
      return {
        speedMs: vUse,
        alphaDeg: Engine.tunnelAlpha,
        cl: st.cl,
        cd: st.cd,
        ld: st.ld,
        liftN: st.lift,
        dragN: st.drag,
        stalled: !!st.stalled,
        qPa: st.q,
        method: "Расчёт проекта: VZ.core.steadyAero (несущее крыло + индуктивное сопротивление)"
      };
    }

    // Finite-wing Prandtl lifting-line polar for full-scale aircraft (e.g. Cessna 172P NACA 2412)
    const AR = meta.aspectRatio || 7.32;
    const S = meta.wingAreaM2 || 16.2;
    const e = 0.80;
    const a0 = (2 * Math.PI * AR) / (AR + 2);
    const alpha0 = (-2.1 - Engine.flapDeg * 0.22) * (Math.PI / 180);
    const stallDeg = 15.5 + (Engine.flapDeg > 10 ? 1.5 : 0);
    const stalled = Math.abs(Engine.tunnelAlpha) > stallDeg;

    let cl = a0 * ((Engine.tunnelAlpha * Math.PI) / 180 - alpha0);
    if (stalled) {
      const over = Math.abs(Engine.tunnelAlpha) - stallDeg;
      cl = Math.sign(cl) * Math.max(0.42, 1.48 - over * 0.09);
    } else {
      cl = clamp(cl, -1.35, 1.68);
    }
    const cd0 = 0.031 + (Engine.flapDeg / 30) * 0.024;
    const cdi = (cl * cl) / (Math.PI * AR * e);
    const cdStall = stalled ? Math.pow((Math.abs(Engine.tunnelAlpha) - stallDeg) * 0.06, 2) + 0.065 : 0;
    const cd = cd0 + cdi + cdStall;
    const qPa = 0.5 * rho * V * V;
    const liftN = qPa * S * cl;
    const dragN = qPa * S * cd;
    return {
      speedMs: V,
      alphaDeg: Engine.tunnelAlpha,
      cl,
      cd,
      ld: cd > 1e-4 ? cl / cd : 0,
      liftN,
      dragN,
      stalled,
      qPa,
      method: "Аналитическая модель крыла конечного размаха (поляра Прандтля, не сеточный CFD)"
    };
  }

  function stepMechanismsAndDisassembly(dt) {
    const T = root.VZField3D;
    if (!T || !Engine.nodeRecords.length) return;

    // Smoothly approach target explode factor
    const targetExp = Engine.scenario === "explode" ? Engine.explodeTarget : 0;
    Engine.explodeCurrent += (targetExp - Engine.explodeCurrent) * Math.min(1, dt * 6.5);
    const expEased = easeInOutCubic(clamp(Engine.explodeCurrent, 0, 1));

    // Optional automatic mechanism sweep
    if (Engine.mechAuto && (Engine.scenario === "mechanisms" || Engine.scenario === "cinema")) {
      const t = performance.now() * 0.0015;
      Engine.aileronDeg = Math.sin(t * 1.3) * 18;
      Engine.elevatorDeg = Math.cos(t * 1.0) * 20;
      Engine.rudderDeg = Math.sin(t * 0.85) * 20;
      Engine.flapDeg = (0.5 + 0.5 * Math.sin(t * 0.55)) * 28;
      syncMechanismReadouts();
    }

    const effectiveRpm = Engine.scenario === "tunnel"
      ? 900 + Engine.tunnelSpeed * 28
      : Engine.rpm;
    Engine.propPhase = (Engine.propPhase + ((effectiveRpm * 2 * Math.PI) / 60) * dt) % (Math.PI * 200);

    const ailRad = (Engine.aileronDeg * Math.PI) / 180;
    const flapRad = (Engine.flapDeg * Math.PI) / 180;
    const elevRad = (Engine.elevatorDeg * Math.PI) / 180;
    const rudRad = (Engine.rudderDeg * Math.PI) / 180;
    const doorRad = (Engine.doorDeg * Math.PI) / 180;

    // Inclined Cessna rudder spar axis in glTF Y-up space
    const sweptFinAxis = new T.Vector3(0.34, 0.94, 0).normalize();

    for (const rec of Engine.nodeRecords) {
      const n = rec.node;
      // 1. Disassembly trajectory offset
      n.position.copy(rec.basePos).addScaledVector(rec.explodeVec, expEased);
      n.quaternion.copy(rec.baseQuat);

      // Hide outer skins if user toggled "Скрыть обшивку"
      n.visible = !(Engine.hideSkins && rec.skin);

      // 2. Real mechanical articulations around exact hinge origins!
      const nm = rec.name;
      if (nm === "Propeller_Assembly" || nm === "Student_Propeller" || nm === "Prop" || nm === "Prop__2_") {
        n.rotateX(Engine.propPhase * (nm === "Prop__2_" ? -1 : 1));
      } else if (nm === "Rotor_N1_Fan_Booster_LPT") {
        n.rotateX(Engine.propPhase * 0.65);
      } else if (nm === "Rotor_N2_HPC_HPT") {
        n.rotateX(-Engine.propPhase * 1.15);
      } else if (nm === "rotors_01") {
        n.rotateY(Engine.propPhase * 1.4);
      } else if (nm === "rotors_02") {
        n.rotateY(-Engine.propPhase * 1.4);
      } else if (nm === "Aileron_Left" || nm === "Student_Aileron_L") {
        n.rotateZ(ailRad);
      } else if (nm === "Aileron_Right" || nm === "Student_Aileron_R") {
        // Real differential Frise aileron ratio (upward deflection > downward deflection)
        n.rotateZ(-ailRad * (ailRad > 0 ? 0.75 : 1.15));
      } else if (nm === "Flap_Left" || nm === "Flap_Right") {
        n.position.x += Math.sin(flapRad) * 0.045;
        n.position.y -= Math.sin(flapRad) * 0.018;
        n.rotateZ(-flapRad);
      } else if (nm === "Elevator_Left" || nm === "Elevator_Right" || nm === "Student_Elevator") {
        n.rotateZ(elevRad);
      } else if (nm === "Rudder") {
        n.rotateOnAxis(sweptFinAxis, rudRad);
      } else if (nm === "Student_Rudder") {
        n.rotateY(rudRad);
      } else if (nm === "Gear_Nose") {
        n.rotateY(rudRad * 0.65);
      } else if (nm === "Door_Left") {
        n.rotateY(-doorRad);
      } else if (nm === "Door_Right") {
        n.rotateY(doorRad);
      } else if (nm === "Nacelle_Right" && doorRad > 0.01) {
        n.position.z -= Math.sin(doorRad) * 1.1;
        n.position.y += Math.sin(doorRad) * 0.45;
      }
    }

    // Pitch aircraft slightly by angle of attack in 3D Wind Tunnel mode!
    const targetPitch = Engine.scenario === "tunnel" ? (-Engine.tunnelAlpha * Math.PI) / 180 : 0;
    Engine.aircraftHolder.rotation.z += (targetPitch - Engine.aircraftHolder.rotation.z) * Math.min(1, dt * 6);
    Engine.aircraftHolder.position.y += ((Engine.scenario === "tunnel" ? 1.55 : 0.0) - Engine.aircraftHolder.position.y) * Math.min(1, dt * 6);
  }

  function stepWindTunnelParticles(dt) {
    const isTunnel = Engine.scenario === "tunnel";
    Engine.tunnelGroup.visible = isTunnel;
    Engine.hangarGroup.visible = !isTunnel;
    Engine.contactShadowMesh.visible = !isTunnel;
    Engine.forceArrowsGroup.visible = isTunnel && Engine.tunnelShowVectors;
    if (!isTunnel || !Engine.particleData) return;

    const aero = computeTunnelAero();
    const V = clamp(aero.speedMs, 4, 85);
    Engine.tunnelFanMesh.rotation.x += dt * (2.5 + V * 0.22);

    const qPreset = QUALITY_PRESETS[Engine.quality] || QUALITY_PRESETS.standard;
    const activeCount = Math.min(Engine.particleData.max, qPreset.particles);
    Engine.particlesPoints.geometry.setDrawRange(0, activeCount);

    const pos = Engine.particleData.pos;
    const col = Engine.particleData.col;
    const halfSpan = clamp((Engine.activeMeta.spanM || 10) * 0.48, 1.5, 6.2);
    const wingY = 1.95;
    const wingX = 0.85;
    const gamma = aero.cl * 1.85;
    const alphaRad = (Engine.tunnelAlpha * Math.PI) / 180;
    const stepScale = dt * (3.2 + V * 0.16);

    for (let i = 0; i < activeCount; i++) {
      const i3 = i * 3;
      let x = pos[i3];
      let y = pos[i3 + 1];
      let z = pos[i3 + 2];

      let vx = 1.0;
      let vy = Math.sin(alphaRad) * 0.28;
      let vz = 0.0;

      // 1. Potential doublet deflection around fuselage nose & cabin
      const dxF = x - 0.6;
      const dyF = y - 1.65;
      const r2F = dxF * dxF + dyF * dyF * 2.2 + z * z * 2.2 + 0.45;
      if (r2F < 5.5) {
        const push = 0.68 / (r2F * r2F);
        vy += dyF * push;
        vz += z * push;
        vx += (0.18 - dxF * 0.12) * push;
      }

      // 2. Bound-vortex circulation over finite wing (faster over upper surface, downwash aft!)
      if (Math.abs(z) < halfSpan * 1.08) {
        const dxW = x - wingX;
        const dyW = y - wingY;
        const r2W = dxW * dxW + dyW * dyW + 0.22;
        vx += (gamma * dyW) / (2.4 * r2W);
        vy -= (gamma * dxW) / (2.8 * r2W);
        if (aero.stalled && dxW > 0.1 && dyW > 0 && dyW < 1.3) {
          // Separated stall wake turbulence!
          vx *= 0.38;
          vy += Math.sin(x * 7.5 + i) * 0.55;
          vz += Math.cos(x * 6.2 + i) * 0.42;
        }
      }

      // 3. Trailing counter-rotating wingtip vortices behind x > wingX!
      if (x > wingX) {
        for (const sgn of [-1, 1]) {
          const dzT = z - sgn * halfSpan;
          const dyT = y - wingY + 0.12 * (x - wingX) * 0.15;
          const r2T = dzT * dzT + dyT * dyT + 0.18;
          const swirl = (sgn * gamma * 0.52) / r2T;
          vy += -dzT * swirl;
          vz += dyT * swirl;
        }
      }

      x += vx * stepScale;
      y += vy * stepScale;
      z += vz * stepScale;

      if (x > 13.5 || y < -2.5 || y > 7.2 || Math.abs(z) > 7.4) {
        x = -11.8 - Math.random() * 1.5;
        // Concentrate streamlines near wing, fuselage & wingtips for crisp physical readability
        const band = i % 5;
        if (band < 2) {
          z = (Math.random() - 0.5) * halfSpan * 2.15;
          y = wingY + (Math.random() - 0.5) * 1.55;
        } else if (band === 2) {
          z = (i % 2 === 0 ? 1 : -1) * halfSpan * (0.88 + Math.random() * 0.24);
          y = wingY + (Math.random() - 0.5) * 0.85;
        } else {
          z = (Math.random() - 0.5) * 11.0;
          y = -0.6 + Math.random() * 4.8;
        }
      }

      pos[i3] = x;
      pos[i3 + 1] = y;
      pos[i3 + 2] = z;

      // Color particle by local speed ratio |v|/U_inf (or Cp pressure coefficient!)
      const speedRatio = Math.hypot(vx, vy, vz);
      const tCol = clamp((speedRatio - 0.72) / 0.62, 0, 1);
      if (Engine.tunnelShowPressure) {
        // Cp = 1 - (V/V_inf)^2: Negative suction (blue/cyan) on top, positive stagnation (orange/red) below!
        col[i3] = lerp(0.95, 0.12, tCol);
        col[i3 + 1] = lerp(0.38, 0.72, tCol);
        col[i3 + 2] = lerp(0.16, 1.0, tCol);
      } else {
        col[i3] = lerp(0.18, 0.98, tCol);
        col[i3 + 1] = lerp(0.58, 0.62, Math.sin(tCol * Math.PI));
        col[i3 + 2] = lerp(0.98, 0.20, tCol);
      }
    }

    Engine.particlesPoints.geometry.attributes.position.needsUpdate = true;
    Engine.particlesPoints.geometry.attributes.color.needsUpdate = true;

    // Update 18 continuous 3D smoke ribbons (coiling behind wingtips at high CL!)
    if (Engine.streamLines) {
      const phase = performance.now() * 0.004;
      for (let s = 0; s < Engine.streamLines.length; s++) {
        const sl = Engine.streamLines[s];
        const zBase = sl.frac * halfSpan * 1.02;
        const isTip = Math.abs(sl.frac) > 0.90;
        for (let k = 0; k < 56; k++) {
          const u = k / 55;
          const x = -11.0 + u * 23.5;
          let y = wingY + (s % 2 === 0 ? 0.24 : -0.18);
          let z = zBase;
          // Upwash ahead, camber arch over wing, downwash behind!
          const dx = x - wingX;
          y += (gamma * 0.22) * Math.exp(-(dx * dx) / 2.2);
          if (dx > 0) {
            y -= clamp(dx * 0.08 * aero.cl, -0.8, 1.4);
            if (isTip) {
              const rad = Math.min(0.45, 0.06 + dx * 0.035);
              const swirlAng = dx * 1.45 * Math.sign(sl.frac) - phase;
              y += Math.sin(swirlAng) * rad;
              z += Math.cos(swirlAng) * rad;
            }
          }
          sl.pts[k * 3] = x;
          sl.pts[k * 3 + 1] = y;
          sl.pts[k * 3 + 2] = z;
        }
        sl.line.geometry.attributes.position.needsUpdate = true;
      }
    }

    // Position & scale 3D aerodynamic force vectors around CG!
    if (Engine.tunnelShowVectors) {
      const cg = Engine.forceArrowsGroup;
      cg.position.set(0.85, 1.95, 0);
      const u = cg.userData;
      const liftScale = clamp(Math.abs(aero.liftN) / (Engine.activeMeta.isStudentModel ? 6 : 6500), 0.35, 2.8);
      const dragScale = clamp(aero.dragN / (Engine.activeMeta.isStudentModel ? 2.5 : 1800), 0.25, 2.2);
      u.lift.scale.set(1, liftScale, 1);
      u.lift.rotation.set(0, 0, aero.liftN >= 0 ? 0 : Math.PI);
      u.drag.scale.set(1, dragScale, 1);
      u.drag.rotation.set(0, 0, -Math.PI / 2);
      u.weight.scale.set(1, 1.35, 1);
      u.weight.rotation.set(0, 0, Math.PI);
      u.thrust.visible = !!(Engine.activeMeta.mechanisms && Engine.activeMeta.mechanisms.prop);
      u.thrust.scale.set(1, clamp(dragScale * 1.15, 0.4, 2.1), 1);
      u.thrust.rotation.set(0, 0, Math.PI / 2);
    }
  }

  /* ============================================================
     КАМЕРА: ПЛАВНАЯ ПРЕЗЕНТАЦИЯ И СВОБОДНАЯ ОРБИТА 360°
     ============================================================ */
  function stepCamera(dt) {
    if (Engine.scenario === "cinema" && Engine.cinemaPlaying) {
      const chaps = Engine.activeMeta.chapters;
      if (chaps && chaps.length) {
        Engine.cinemaTime += dt;
        const dur = 5.5;
        const idx = Math.floor(Engine.cinemaTime / dur) % chaps.length;
        const nextIdx = (idx + 1) % chaps.length;
        const localT = easeInOutCubic((Engine.cinemaTime % dur) / dur);
        const c0 = chaps[idx];
        const c1 = chaps[nextIdx];
        Engine.camYaw = lerp(c0.yaw, c1.yaw, localT);
        Engine.camPitch = lerp(c0.pitch, c1.pitch, localT);
        Engine.camDist = lerp(c0.dist, c1.dist, localT);
        Engine.camTarget = [
          lerp(c0.target[0], c1.target[0], localT),
          lerp(c0.target[1], c1.target[1], localT),
          lerp(c0.target[2], c1.target[2], localT)
        ];
        if (idx !== Engine.cinemaChapter) {
          Engine.cinemaChapter = idx;
          updateChapterHighlight();
        }
      } else {
        Engine.camYaw += dt * 0.24;
      }
    }

    const damp = Math.min(1, dt * 8.5);
    Engine.curYaw += (Engine.camYaw - Engine.curYaw) * damp;
    Engine.curPitch += (Engine.camPitch - Engine.curPitch) * damp;
    Engine.curDist += (Engine.camDist - Engine.curDist) * damp;
    for (let k = 0; k < 3; k++) {
      Engine.curTarget[k] += (Engine.camTarget[k] - Engine.curTarget[k]) * damp;
    }

    const cp = Math.cos(Engine.curPitch);
    const sp = Math.sin(Engine.curPitch);
    const cy = Math.cos(Engine.curYaw);
    const sy = Math.sin(Engine.curYaw);
    const tx = Engine.curTarget[0];
    const ty = Engine.curTarget[1] + (Engine.scenario === "tunnel" ? 1.55 : 0);
    const tz = Engine.curTarget[2];

    Engine.camera.position.set(
      tx + Engine.curDist * cp * Math.cos(Engine.curYaw),
      Math.max(Engine.scenario === "tunnel" ? -1.8 : 0.16, ty + Engine.curDist * sp),
      tz + Engine.curDist * cp * sy
    );
    Engine.camera.lookAt(tx, ty, tz);
  }

  function tick(ts) {
    if (!Engine.activeHost || !document.body.contains(Engine.activeHost)) {
      Engine.rafId = 0;
      return;
    }
    Engine.rafId = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.001, (ts - (Engine.lastTs || ts)) * 0.001));
    Engine.lastTs = ts;

    // Auto-sync if student modified their aircraft in Constructor!
    if (Engine.fleetId === "student-project" && VZ.ui?.State?.model) {
      const h = JSON.stringify(VZ.ui.State.model);
      if (h !== Engine.studentModelHash) {
        loadFleetModel("student-project");
      }
    }

    fitRendererToStage();
    stepMechanismsAndDisassembly(dt);
    stepWindTunnelParticles(dt);
    stepCamera(dt);
    Engine.renderer.render(Engine.scene, Engine.camera);
  }

  function fitRendererToStage() {
    if (!Engine.rootEl || !Engine.renderer) return;
    const stage = Engine.rootEl.querySelector(".vz-pbr-stage");
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const w = Math.max(64, Math.round(rect.width));
    const h = Math.max(64, Math.round(rect.height));
    const q = QUALITY_PRESETS[Engine.quality] || QUALITY_PRESETS.standard;
    const dpr = Math.min(window.devicePixelRatio || 1, q.dpr);
    if (Engine.canvas.width !== Math.round(w * dpr) || Engine.canvas.height !== Math.round(h * dpr)) {
      Engine.renderer.setPixelRatio(dpr);
      Engine.renderer.setSize(w, h, false);
      Engine.camera.aspect = w / h;
      Engine.camera.updateProjectionMatrix();
    }
  }

  /* ============================================================
     ВЫБОР РЕАЛЬНЫХ 3D-УЗЛОВ МЫШЬЮ (RAYCASTER) И УПРАВЛЕНИЕ ОРБИТОЙ
     ============================================================ */
  function wireCanvasInteractions(canvas) {
    const T = root.VZField3D;
    const raycaster = new T.Raycaster();
    const ndc = new T.Vector2();
    let dragging = false;
    let moved = false;
    let sx = 0, sy = 0;

    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      dragging = true;
      moved = false;
      sx = e.clientX;
      sy = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      moved = true;
      sx = e.clientX;
      sy = e.clientY;
      if (Engine.scenario === "cinema" && Engine.cinemaPlaying) {
        Engine.cinemaPlaying = false;
        const playBtn = Engine.rootEl?.querySelector("[data-pbr-cinema-toggle]");
        if (playBtn) {
          playBtn.setAttribute("aria-pressed", "false");
          playBtn.textContent = "▶ Продолжить облёт";
        }
      }
      Engine.camYaw += dx * 0.0075;
      Engine.camPitch = clamp(Engine.camPitch + dy * 0.0065, -0.45, 1.38);
    });

    canvas.addEventListener("pointerup", (e) => {
      if (!dragging) return;
      dragging = false;
      if (!moved) {
        const rect = canvas.getBoundingClientRect();
        ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(ndc, Engine.camera);
        const hits = raycaster.intersectObjects(Engine.aircraftHolder.children, true);
        const hit = hits.find((h) => h.object && h.object.visible);
        if (hit) {
          let cur = hit.object;
          while (cur && !cur.userData.pickOwner && cur.parent) cur = cur.parent;
          const owner = (cur && cur.userData.pickOwner) || hit.object.name;
          selectPartByName(owner, true);
        }
      }
    });

    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (Engine.scenario === "cinema" && Engine.cinemaPlaying) Engine.cinemaPlaying = false;
      Engine.camDist = clamp(Engine.camDist * (1 + Math.sign(e.deltaY) * 0.11), 1.15, 28.0);
    }, { passive: false });

    canvas.addEventListener("keydown", (e) => {
      const map = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.09], ArrowDown: [0, -0.09] };
      if (!map[e.key]) return;
      e.preventDefault();
      Engine.cinemaPlaying = false;
      Engine.camYaw += map[e.key][0];
      Engine.camPitch = clamp(Engine.camPitch + map[e.key][1], -0.4, 1.35);
    });
  }

  function selectPartByName(name, focusCamera) {
    const T = root.VZField3D;
    Engine.selectedNodeName = name;
    for (const rec of Engine.nodeRecords) {
      const active = rec.name === name;
      rec.node.traverse((m) => {
        if (!m.isMesh || !m.material) return;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => {
          if (!mat.emissive) return;
          if (mat.userData.baseEmissive === undefined) {
            mat.userData.baseEmissive = mat.emissive.getHex();
            mat.userData.baseEmissiveInt = mat.emissiveIntensity || 0;
          }
          if (active) {
            mat.emissive.setHex(0x2563eb);
            mat.emissiveIntensity = 0.38;
          } else {
            mat.emissive.setHex(mat.userData.baseEmissive);
            mat.emissiveIntensity = mat.userData.baseEmissiveInt;
          }
        });
      });
      if (active && focusCamera && T) {
        Engine.cinemaPlaying = false;
        const box = new T.Box3().setFromObject(rec.node);
        const c = new T.Vector3();
        const sz = new T.Vector3();
        box.getCenter(c);
        box.getSize(sz);
        Engine.camTarget = [c.x, c.y - (Engine.scenario === "tunnel" ? 1.55 : 0), c.z];
        Engine.camDist = clamp(Math.max(sz.x, sz.y, sz.z) * 2.15, 1.45, 9.5);
      }
    }
    renderInspectorPanel();
  }

  function resetCameraFraming() {
    const T = root.VZField3D;
    if (!T || !Engine.aircraftHolder.children.length) return;
    const box = new T.Box3().setFromObject(Engine.aircraftHolder);
    const c = new T.Vector3();
    const sz = new T.Vector3();
    box.getCenter(c);
    box.getSize(sz);
    Engine.camTarget = [c.x, c.y - (Engine.scenario === "tunnel" ? 1.55 : 0), c.z];
    Engine.camDist = Engine.activeMeta.camRadius || clamp(Math.max(sz.x, sz.z) * 1.05, 2.4, 16);
    Engine.camYaw = -0.72;
    Engine.camPitch = 0.24;
    selectPartByName(null, false);
  }

  function applyQualityPreset(qId) {
    const q = QUALITY_PRESETS[qId] || QUALITY_PRESETS.standard;
    Engine.quality = q.id;
    try {
      localStorage.setItem("vzlet_pbr_quality", q.id);
    } catch {}
    if (!Engine.renderer) return;
    Engine.renderer.shadowMap.enabled = q.shadows;
    if (Engine.keyLight) Engine.keyLight.castShadow = q.shadows;
    Engine.scene.environment = q.hdri && Engine.envMap ? Engine.envMap : (Engine.fallbackEnv || null);
    fitRendererToStage();
  }

  /* ============================================================
     ПОСТРОЕНИЕ РУССКОЯЗЫЧНОГО ИНЖЕНЕРНОГО UI СЦЕНЫ
     ============================================================ */
  function setLoaderVisible(show, text) {
    const loader = Engine.rootEl?.querySelector(".vz-pbr-loader");
    if (!loader) return;
    loader.hidden = !show;
    if (text) loader.textContent = text;
  }

  function ensureShellDOM() {
    if (Engine.rootEl) return Engine.rootEl;
    ensureRenderer();
    const wrap = document.createElement("div");
    wrap.className = "vz-pbr-root";
    wrap.innerHTML = [
      '<div class="vz-pbr-stage">',
      '  <div class="vz-pbr-topbar">',
      '    <div class="vz-pbr-bar-group">',
      '      <select class="vz-pbr-select" data-pbr-fleet aria-label="Выбор 3D-самолёта"></select>',
      '      <span class="vz-pbr-chip" data-pbr-badge></span>',
      "    </div>",
      '    <div class="vz-pbr-bar-group" role="group" aria-label="Сценарии 3D-лаборатории">',
      '      <button type="button" class="vz-pbr-scenebtn" data-pbr-scenario="cinema">Презентация</button>',
      '      <button type="button" class="vz-pbr-scenebtn" data-pbr-scenario="explode">Разборка</button>',
      '      <button type="button" class="vz-pbr-scenebtn" data-pbr-scenario="tunnel">Аэротруба 3D</button>',
      '      <button type="button" class="vz-pbr-scenebtn" data-pbr-scenario="mechanisms">Механизмы</button>',
      "    </div>",
      '    <div class="vz-pbr-bar-group">',
      '      <select class="vz-pbr-select" data-pbr-quality aria-label="Настройки качества графики">',
      '        <option value="ultra">Графика: Ультра PBR</option>',
      '        <option value="standard">Графика: Стандарт</option>',
      '        <option value="school">Школьный ПК</option>',
      "      </select>",
      '      <button type="button" class="vz-pbr-scenebtn" data-pbr-fit title="Сбросить камеру на общий план">Общий план</button>',
      "    </div>",
      "  </div>",
      '  <div class="vz-pbr-dock" data-pbr-dock></div>',
      '  <div class="vz-pbr-inspector" data-pbr-inspector></div>',
      '  <div class="vz-pbr-loader" hidden>Загрузка 3D-сборки…</div>',
      "</div>"
    ].join("\n");

    wrap.querySelector(".vz-pbr-stage").prepend(Engine.canvas);

    const fleetSel = wrap.querySelector("[data-pbr-fleet]");
    fleetSel.innerHTML = FLEET.map((f) => `<option value="${esc(f.id)}">${esc(f.shortName)}</option>`).join("");
    fleetSel.addEventListener("change", () => {
      loadFleetModel(fleetSel.value);
    });

    const qualSel = wrap.querySelector("[data-pbr-quality]");
    qualSel.value = Engine.quality;
    qualSel.addEventListener("change", () => applyQualityPreset(qualSel.value));

    wrap.querySelectorAll("[data-pbr-scenario]").forEach((btn) => {
      btn.addEventListener("click", () => setScenario(btn.dataset.pbrScenario));
    });

    wrap.querySelector("[data-pbr-fit]").addEventListener("click", resetCameraFraming);

    Engine.rootEl = wrap;
    return wrap;
  }

  function setScenario(sc) {
    Engine.scenario = sc;
    if (sc === "cinema") {
      Engine.cinemaPlaying = true;
      Engine.explodeTarget = 0;
      Engine.hideSkins = false;
    } else if (sc === "explode") {
      Engine.cinemaPlaying = false;
      if (!Engine.activeMeta.shellOnly) {
        if (Engine.explodeTarget < 0.15) Engine.explodeTarget = 0.85;
        Engine.camYaw = -0.78;
        Engine.camPitch = 0.28;
        Engine.camDist = clamp((Engine.activeMeta.camRadius || 8.5) * 1.24, 3.4, 15.5);
        Engine.camTarget = (Engine.activeMeta.target || [0.8, 0.2, 0]).slice();
      }
    } else if (sc === "tunnel") {
      Engine.cinemaPlaying = false;
      Engine.explodeTarget = 0;
      Engine.hideSkins = false;
      Engine.camYaw = -0.62;
      Engine.camPitch = 0.20;
      Engine.camDist = clamp((Engine.activeMeta.camRadius || 9) * 1.12, 3.6, 16);
    } else if (sc === "mechanisms") {
      Engine.cinemaPlaying = false;
      Engine.explodeTarget = 0;
      Engine.hideSkins = false;
    }
    refreshUI();
  }

  function refreshUI() {
    const wrap = Engine.rootEl;
    if (!wrap) return;
    const meta = Engine.activeMeta;

    const fleetSel = wrap.querySelector("[data-pbr-fleet]");
    if (fleetSel && fleetSel.value !== Engine.fleetId) fleetSel.value = Engine.fleetId;

    const badge = wrap.querySelector("[data-pbr-badge]");
    if (badge) {
      badge.dataset.shellOnly = meta.shellOnly ? "1" : "0";
      badge.textContent = meta.shellOnly
        ? "Внешняя оболочка · " + Engine.nodeRecords.length + " узл."
        : (meta.assemblyLabel || "Сборка") + " · " + Engine.nodeRecords.length + " узл.";
    }

    const hasMechanisms = Object.values(meta.mechanisms || {}).some(Boolean);
    if ((Engine.scenario === "explode" && meta.shellOnly) || (Engine.scenario === "mechanisms" && !hasMechanisms)) {
      Engine.scenario = "cinema";
    }
    wrap.querySelectorAll("[data-pbr-scenario]").forEach((b) => {
      const scenario = b.dataset.pbrScenario;
      b.disabled = (scenario === "explode" && meta.shellOnly) || (scenario === "mechanisms" && !hasMechanisms);
      b.title = b.disabled ? "В исходной модели нет отдельных деталей для этого режима" : "";
      b.setAttribute("aria-pressed", String(scenario === Engine.scenario));
    });

    renderScenarioDock();
    renderInspectorPanel();
  }

  function renderScenarioDock() {
    const dock = Engine.rootEl?.querySelector("[data-pbr-dock]");
    if (!dock) return;
    const meta = Engine.activeMeta;
    const sc = Engine.scenario;

    if (sc === "cinema") {
      const chaps = meta.chapters || [];
      dock.innerHTML = [
        '<div class="vz-pbr-dock-head"><h3>Кинематографичная презентация в ангаре</h3><span>HDRI · PBR</span></div>',
        `<p class="vz-pbr-desc">${esc((chaps[Engine.cinemaChapter] && chaps[Engine.cinemaChapter].note) || meta.license) + (meta.source ? ` · <a href="${esc(meta.source)}" target="_blank" rel="noopener noreferrer">Источник</a>` : "")}</p>`,
        chaps.length ? '<div class="vz-pbr-chapters">' + chaps.map((c, idx) =>
          `<button type="button" class="vz-pbr-chap" data-chap="${idx}" aria-current="${idx === Engine.cinemaChapter}">${idx + 1}. ${esc(c.title)}</button>`
        ).join("") + "</div>" : "",
        '<div class="vz-pbr-btn-row">',
        `  <button type="button" class="vz-pbr-btn primary" data-pbr-cinema-toggle aria-pressed="${Engine.cinemaPlaying}">${Engine.cinemaPlaying ? "⏸ Пауза облёта" : "▶ Продолжить облёт"}</button>`,
        meta.shellOnly ? "" : '  <button type="button" class="vz-pbr-btn" data-pbr-go-explode>Разобрать по узлам</button>',
        meta.id === "cessna-172" ? '  <button type="button" class="vz-pbr-btn" data-pbr-to-builder>Взять в Конструктор</button>' : "",
        "</div>"
      ].join("\n");

      dock.querySelector("[data-pbr-cinema-toggle]")?.addEventListener("click", (e) => {
        Engine.cinemaPlaying = !Engine.cinemaPlaying;
        e.currentTarget.setAttribute("aria-pressed", String(Engine.cinemaPlaying));
        e.currentTarget.textContent = Engine.cinemaPlaying ? "⏸ Пауза облёта" : "▶ Продолжить облёт";
      });
      dock.querySelector("[data-pbr-go-explode]")?.addEventListener("click", () => setScenario("explode"));
      dock.querySelector("[data-pbr-to-builder]")?.addEventListener("click", () => {
        if (VZ.aircraft && VZ.aircraft.studyModel && VZ.ui) {
          VZ.ui.State.model = VZ.aircraft.studyModel({ id: "skyhawk", name: "Cessna 172P Skyhawk", length: 8.20, span: 10.97, height: 2.68, bladeCount: 2, highWing: true });
          VZ.ui.touch();
          VZ.ui.go("builder");
          VZ.ui.toast("Учебная модель Cessna 172P перенесена в Конструктор");
        }
      });
      dock.querySelectorAll("[data-chap]").forEach((b) => {
        b.addEventListener("click", () => {
          const i = Number(b.dataset.chap);
          const ch = meta.chapters[i];
          if (!ch) return;
          Engine.cinemaChapter = i;
          Engine.cinemaTime = i * 5.5;
          Engine.cinemaPlaying = false;
          Engine.camYaw = ch.yaw;
          Engine.camPitch = ch.pitch;
          Engine.camDist = ch.dist;
          Engine.camTarget = ch.target.slice();
          renderScenarioDock();
        });
      });
      return;
    }

    if (sc === "explode") {
      if (meta.shellOnly) {
        dock.innerHTML = [
          '<div class="vz-pbr-dock-head"><h3>Инженерная разборка недоступна</h3><span>Внешняя модель</span></div>',
          '<p class="vz-pbr-desc">Исходный файл содержит наружную поверхность. Чтобы разнести отдельные узлы, откройте Cessna 172P или свой проект.</p>',
          '<div class="vz-pbr-btn-row">',
          '  <button type="button" class="vz-pbr-btn primary" data-pbr-pick-cessna>Открыть разборную Cessna 172P</button>',
          '  <button type="button" class="vz-pbr-btn" data-pbr-pick-student>Открыть Мой проект</button>',
          "</div>"
        ].join("\n");
        dock.querySelector("[data-pbr-pick-cessna]")?.addEventListener("click", () => loadFleetModel("cessna-172"));
        dock.querySelector("[data-pbr-pick-student]")?.addEventListener("click", () => loadFleetModel("student-project"));
        return;
      }

      const pct = Math.round(Engine.explodeTarget * 100);
      dock.innerHTML = [
        '<div class="vz-pbr-dock-head"><h3>Группы модели</h3><span>' + Engine.nodeRecords.length + ' узлов</span></div>',
        '<p class="vz-pbr-desc">Раздвиньте группы модели. Выберите деталь, чтобы рассмотреть её крупнее.</p>',
        '<div class="vz-pbr-controls-grid">',
        '  <div class="vz-pbr-slider-row full">',
        `    <div class="vz-pbr-slider-top"><label for="pbr-exp-range">Раздвижка конструктивных узлов</label><output id="pbr-exp-out">${pct}%</output></div>`,
        `    <input id="pbr-exp-range" type="range" min="0" max="100" step="1" value="${pct}">`,
        "  </div>",
        "</div>",
        '<div class="vz-pbr-btn-row">',
        '  <button type="button" class="vz-pbr-btn primary" data-exp-set="100">Разобрать полностью</button>',
        '  <button type="button" class="vz-pbr-btn" data-exp-set="0">Собрать на место</button>',
        Engine.nodeRecords.some(r => r.skin) ? `  <button type="button" class="vz-pbr-btn" data-toggle-skins aria-pressed="${Engine.hideSkins}">${Engine.hideSkins ? "Вернуть обшивку" : "Снять обшивку и капот"}</button>` : "",
        "</div>"
      ].join("\n");

      const rng = dock.querySelector("#pbr-exp-range");
      const out = dock.querySelector("#pbr-exp-out");
      rng?.addEventListener("input", () => {
        Engine.explodeTarget = Number(rng.value) / 100;
        out.textContent = rng.value + "%";
      });
      dock.querySelectorAll("[data-exp-set]").forEach((b) => {
        b.addEventListener("click", () => {
          Engine.explodeTarget = Number(b.dataset.expSet) / 100;
          if (rng) rng.value = b.dataset.expSet;
          if (out) out.textContent = b.dataset.expSet + "%";
        });
      });
      dock.querySelector("[data-toggle-skins]")?.addEventListener("click", (e) => {
        Engine.hideSkins = !Engine.hideSkins;
        e.currentTarget.setAttribute("aria-pressed", String(Engine.hideSkins));
        e.currentTarget.textContent = Engine.hideSkins ? "Вернуть обшивку" : "Снять обшивку и капот";
      });
      return;
    }

    if (sc === "tunnel") {
      const aero = computeTunnelAero();
      dock.innerHTML = [
        '<div class="vz-pbr-dock-head"><h3>Испытательная камера аэротрубы 3D</h3><span>Поток + Вихри</span></div>',
        `<p class="vz-pbr-desc">${esc(aero.method)}. Частицы ускоряются над верхней дужкой крыла, сходят с задней кромки и закручиваются в концевые жгуты.</p>`,
        '<div class="vz-pbr-controls-grid">',
        '  <div class="vz-pbr-slider-row">',
        `    <div class="vz-pbr-slider-top"><label for="pbr-tun-v">Скорость потока</label><output id="pbr-tun-vo">${Math.round(aero.speedMs)} м/с</output></div>`,
        `    <input id="pbr-tun-v" type="range" min="12" max="85" step="1" value="${Math.round(Engine.tunnelSpeed)}">`,
        "  </div>",
        '  <div class="vz-pbr-slider-row">',
        `    <div class="vz-pbr-slider-top"><label for="pbr-tun-a">Угол атаки α</label><output id="pbr-tun-ao">${Engine.tunnelAlpha.toFixed(1)}°</output></div>`,
        `    <input id="pbr-tun-a" type="range" min="-6" max="21" step="0.5" value="${Engine.tunnelAlpha}">`,
        "  </div>",
        "</div>",
        '<div class="vz-pbr-telemetry" data-pbr-aero-cards>',
        renderTunnelCardsHTML(aero),
        "</div>",
        '<div class="vz-pbr-btn-row">',
        `  <button type="button" class="vz-pbr-btn" data-tun-cp aria-pressed="${Engine.tunnelShowPressure}">Окраска по давлению Cₚ</button>`,
        `  <button type="button" class="vz-pbr-btn" data-tun-vec aria-pressed="${Engine.tunnelShowVectors}">Векторы сил L, D, T, mg</button>`,
        "</div>"
      ].join("\n");

      const vIn = dock.querySelector("#pbr-tun-v");
      const aIn = dock.querySelector("#pbr-tun-a");
      const updateTunnelLive = () => {
        Engine.tunnelSpeed = Number(vIn.value);
        Engine.tunnelAlpha = Number(aIn.value);
        const cur = computeTunnelAero();
        dock.querySelector("#pbr-tun-vo").textContent = Math.round(cur.speedMs) + " м/с";
        dock.querySelector("#pbr-tun-ao").textContent = Engine.tunnelAlpha.toFixed(1) + "°";
        dock.querySelector("[data-pbr-aero-cards]").innerHTML = renderTunnelCardsHTML(cur);
        if (Engine.onExternalSync) Engine.onExternalSync({ speed: cur.speedMs, aoa: Engine.tunnelAlpha });
      };
      vIn?.addEventListener("input", updateTunnelLive);
      aIn?.addEventListener("input", updateTunnelLive);
      dock.querySelector("[data-tun-cp]")?.addEventListener("click", (e) => {
        Engine.tunnelShowPressure = !Engine.tunnelShowPressure;
        e.currentTarget.setAttribute("aria-pressed", String(Engine.tunnelShowPressure));
      });
      dock.querySelector("[data-tun-vec]")?.addEventListener("click", (e) => {
        Engine.tunnelShowVectors = !Engine.tunnelShowVectors;
        e.currentTarget.setAttribute("aria-pressed", String(Engine.tunnelShowVectors));
      });
      return;
    }

    if (sc === "mechanisms") {
      const m = meta.mechanisms || {};
      const sliders = [];
      if (m.prop) {
        sliders.push(`<div class="vz-pbr-slider-row"><div class="vz-pbr-slider-top"><label for="pbr-m-rpm">Обороты винта / роторов</label><output data-m-out="rpm">${Math.round(Engine.rpm)} об/мин</output></div><input id="pbr-m-rpm" data-m-in="rpm" type="range" min="0" max="2500" step="25" value="${Engine.rpm}"></div>`);
      }
      if (m.aileron) {
        sliders.push(`<div class="vz-pbr-slider-row"><div class="vz-pbr-slider-top"><label for="pbr-m-ail">Элероны (крен)</label><output data-m-out="ail">${Math.round(Engine.aileronDeg)}°</output></div><input id="pbr-m-ail" data-m-in="ail" type="range" min="-20" max="20" step="1" value="${Engine.aileronDeg}"></div>`);
      }
      if (m.flap) {
        sliders.push(`<div class="vz-pbr-slider-row"><div class="vz-pbr-slider-top"><label for="pbr-m-flp">Щелевые закрылки</label><output data-m-out="flp">${Math.round(Engine.flapDeg)}°</output></div><input id="pbr-m-flp" data-m-in="flp" type="range" min="0" max="30" step="1" value="${Engine.flapDeg}"></div>`);
      }
      if (m.elevator) {
        sliders.push(`<div class="vz-pbr-slider-row"><div class="vz-pbr-slider-top"><label for="pbr-m-elv">Руль высоты (тангаж)</label><output data-m-out="elv">${Math.round(Engine.elevatorDeg)}°</output></div><input id="pbr-m-elv" data-m-in="elv" type="range" min="-24" max="24" step="1" value="${Engine.elevatorDeg}"></div>`);
      }
      if (m.rudder) {
        sliders.push(`<div class="vz-pbr-slider-row"><div class="vz-pbr-slider-top"><label for="pbr-m-rud">РН и передняя стойка</label><output data-m-out="rud">${Math.round(Engine.rudderDeg)}°</output></div><input id="pbr-m-rud" data-m-in="rud" type="range" min="-24" max="24" step="1" value="${Engine.rudderDeg}"></div>`);
      }
      if (m.doors) {
        sliders.push(`<div class="vz-pbr-slider-row"><div class="vz-pbr-slider-top"><label for="pbr-m-dor">Двери кабины / створки</label><output data-m-out="dor">${Math.round(Engine.doorDeg)}°</output></div><input id="pbr-m-dor" data-m-in="dor" type="range" min="0" max="55" step="1" value="${Engine.doorDeg}"></div>`);
      }

      dock.innerHTML = [
        '<div class="vz-pbr-dock-head"><h3>Проверка работающих 3D-механизмов</h3><span>Точные шарниры</span></div>',
        sliders.length
          ? '<p class="vz-pbr-desc">Каждый орган управления является отдельным 3D-объектом и вращается вокруг своей истинной оси навески (элероны — дифференциально, закрылки — со сдвигом по направляющим).</p><div class="vz-pbr-controls-grid">' + sliders.join("") + "</div>"
          : '<p class="vz-pbr-desc">В выбранном внешнем музейном скане / оболочке отсутствуют разделённые подвижные рулевые поверхности. Откройте «Мой проект» для исследования рулей.</p>',
        '<div class="vz-pbr-btn-row">',
        sliders.length ? `  <button type="button" class="vz-pbr-btn primary" data-mech-auto aria-pressed="${Engine.mechAuto}">${Engine.mechAuto ? "⏹ Остановить автотест" : "▶ Автотест всех рулей"}</button>` : "",
        sliders.length ? '  <button type="button" class="vz-pbr-btn" data-mech-zero>Нейтраль рулей</button>' : "",
        "</div>"
      ].join("\n");

      dock.querySelectorAll("[data-m-in]").forEach((inp) => {
        inp.addEventListener("input", () => {
          Engine.mechAuto = false;
          const k = inp.dataset.mIn;
          const v = Number(inp.value);
          if (k === "rpm") Engine.rpm = v;
          if (k === "ail") Engine.aileronDeg = v;
          if (k === "flp") Engine.flapDeg = v;
          if (k === "elv") Engine.elevatorDeg = v;
          if (k === "rud") Engine.rudderDeg = v;
          if (k === "dor") Engine.doorDeg = v;
          syncMechanismReadouts();
        });
      });

      dock.querySelector("[data-mech-auto]")?.addEventListener("click", (e) => {
        Engine.mechAuto = !Engine.mechAuto;
        e.currentTarget.setAttribute("aria-pressed", String(Engine.mechAuto));
        e.currentTarget.textContent = Engine.mechAuto ? "⏹ Остановить автотест" : "▶ Автотест всех рулей";
      });
      dock.querySelector("[data-mech-zero]")?.addEventListener("click", () => {
        Engine.mechAuto = false;
        Engine.aileronDeg = 0; Engine.flapDeg = 0; Engine.elevatorDeg = 0; Engine.rudderDeg = 0; Engine.doorDeg = 0;
        renderScenarioDock();
      });
    }
  }

  function renderTunnelCardsHTML(aero) {
    const fForce = (n) => (Math.abs(n) >= 1000 ? (n / 1000).toFixed(2) + " кН" : n.toFixed(1) + " Н");
    return [
      `<div class="vz-pbr-tcell"><b>${fForce(aero.liftN)}</b><span>Подъёмная сила L · Cʟ ${aero.cl.toFixed(2)}</span></div>`,
      `<div class="vz-pbr-tcell"><b>${fForce(aero.dragN)}</b><span>Сопротивление D · Cᴅ ${aero.cd.toFixed(3)}</span></div>`,
      `<div class="vz-pbr-tcell"><b>${aero.ld.toFixed(1)}</b><span>Аэродинамическое качество K</span></div>`,
      `<div class="vz-pbr-tcell"><b style="color:${aero.stalled ? "#fca5a5" : "#86efac"}">${aero.stalled ? "СРЫВ ПОТОКА" : "Безотрывное"}</b><span>Напор q = ${Math.round(aero.qPa)} Па</span></div>`
    ].join("");
  }

  function syncMechanismReadouts() {
    const dock = Engine.rootEl?.querySelector("[data-pbr-dock]");
    if (!dock) return;
    const setOut = (k, val, unit) => {
      const o = dock.querySelector(`[data-m-out="${k}"]`);
      const i = dock.querySelector(`[data-m-in="${k}"]`);
      if (o) o.textContent = Math.round(val) + unit;
      if (i && document.activeElement !== i) i.value = String(Math.round(val));
    };
    setOut("rpm", Engine.rpm, " об/мин");
    setOut("ail", Engine.aileronDeg, "°");
    setOut("flp", Engine.flapDeg, "°");
    setOut("elv", Engine.elevatorDeg, "°");
    setOut("rud", Engine.rudderDeg, "°");
    setOut("dor", Engine.doorDeg, "°");
  }

  function updateChapterHighlight() {
    const dock = Engine.rootEl?.querySelector("[data-pbr-dock]");
    if (!dock || Engine.scenario !== "cinema") return;
    const chaps = Engine.activeMeta.chapters || [];
    const desc = dock.querySelector(".vz-pbr-desc");
    if (desc && chaps[Engine.cinemaChapter]) desc.textContent = chaps[Engine.cinemaChapter].note;
    dock.querySelectorAll("[data-chap]").forEach((b) => {
      b.setAttribute("aria-current", String(Number(b.dataset.chap) === Engine.cinemaChapter));
    });
  }

  function renderInspectorPanel() {
    const insp = Engine.rootEl?.querySelector("[data-pbr-inspector]");
    if (!insp) return;
    insp.classList.toggle("has-selection", !!Engine.selectedNodeName);
    const rec = Engine.nodeRecords.find((r) => r.name === Engine.selectedNodeName) || Engine.nodeRecords[0];
    if (!rec) {
      insp.innerHTML = "";
      return;
    }
    const pills = Engine.nodeRecords.slice(0, 18).map((r) =>
      `<button type="button" class="vz-pbr-part-pill" data-pick-node="${esc(r.name)}" aria-current="${r.name === rec.name}">${esc(r.title.split(" (")[0])}</button>`
    ).join("");

    insp.innerHTML = [
      `<span class="vz-pbr-part-badge">${Engine.selectedNodeName ? "ВЫБРАННЫЙ 3D-УЗЕЛ" : "ИНСПЕКТОР УЗЛОВ СБОРКИ"}</span>`,
      `<h4>${esc(rec.title)}</h4>`,
      `<p>${esc(rec.desc)}</p>`,
      `<div class="vz-pbr-part-mat"><b>Материал:</b> ${esc(rec.mat)}<br><b>Лицензия модели:</b> ${esc(Engine.activeMeta.license)}</div>`,
      Engine.selectedNodeName ? '<div class="vz-pbr-btn-row"><button type="button" class="vz-pbr-btn" data-reset-pick>Показать весь самолёт</button></div>' : "",
      `<div class="vz-pbr-part-list" aria-label="Конструктивные элементы модели">${pills}</div>`
    ].join("\n");

    insp.querySelector("[data-reset-pick]")?.addEventListener("click", resetCameraFraming);
    insp.querySelectorAll("[data-pick-node]").forEach((b) => {
      b.addEventListener("click", () => selectPartByName(b.dataset.pickNode, true));
    });
  }

  /* ============================================================
     ПУБЛИЧНЫЙ API МОНТИРОВАНИЯ В АНГАР, РАЗБОРКУ, КОНСТРУКТОР И ТРУБУ
     ============================================================ */
  function mount(hostEl, opts = {}) {
    if (!hostEl) return false;
    const wrap = ensureShellDOM();
    if (!Engine.renderer) return false;

    Engine.activeHost = hostEl;
    Engine.contextMode = opts.mode || "full";
    Engine.onExternalSync = opts.onSync || null;

    wrap.classList.toggle("is-compact", !!opts.compact);
    wrap.classList.toggle("is-fullscreen-screen", !!opts.fullscreen);

    if (wrap.parentElement !== hostEl) {
      hostEl.appendChild(wrap);
    }

    if (opts.scenario && opts.scenario !== Engine.scenario) {
      Engine.scenario = opts.scenario;
    }
    if (typeof opts.speed === "number") Engine.tunnelSpeed = opts.speed;
    if (typeof opts.aoa === "number") Engine.tunnelAlpha = opts.aoa;
    if (typeof opts.rho === "number") Engine.tunnelRho = opts.rho;

    const desiredFleet = opts.fleetId || Engine.fleetId || "cessna-172";
    if (!Engine.nodeRecords.length || desiredFleet !== Engine.fleetId || desiredFleet === "student-project") {
      loadFleetModel(desiredFleet);
    } else {
      refreshUI();
    }

    if (Engine.resizeObs) Engine.resizeObs.disconnect();
    if (typeof ResizeObserver !== "undefined") {
      Engine.resizeObs = new ResizeObserver(() => fitRendererToStage());
      Engine.resizeObs.observe(hostEl);
    }

    if (!Engine.rafId) {
      Engine.lastTs = performance.now();
      Engine.rafId = requestAnimationFrame(tick);
    }
    return true;
  }

  function syncConditions(cond = {}) {
    if (typeof cond.speed === "number") Engine.tunnelSpeed = cond.speed;
    if (typeof cond.aoa === "number") Engine.tunnelAlpha = cond.aoa;
    if (typeof cond.rho === "number") Engine.tunnelRho = cond.rho;
    if (typeof cond.flap === "number") Engine.flapDeg = cond.flap;
    if (typeof cond.aileron === "number") Engine.aileronDeg = cond.aileron;
    if (typeof cond.elevator === "number") Engine.elevatorDeg = cond.elevator;
    if (typeof cond.rudder === "number") Engine.rudderDeg = cond.rudder;
    if (typeof cond.explode === "number") {
      Engine.scenario = cond.explode > 0 ? "explode" : Engine.scenario;
      Engine.explodeTarget = cond.explode;
    }
    if (typeof cond.hideSkins === "boolean") Engine.hideSkins = cond.hideSkins;
    if (Engine.scenario === "tunnel") {
      const cards = Engine.rootEl?.querySelector("[data-pbr-aero-cards]");
      if (cards) cards.innerHTML = renderTunnelCardsHTML(computeTunnelAero());
    }
  }

  function unmountIfInside(containerEl) {
    if (Engine.rootEl && containerEl && containerEl.contains(Engine.rootEl)) {
      Engine.rootEl.remove();
      Engine.activeHost = null;
      if (Engine.rafId) {
        cancelAnimationFrame(Engine.rafId);
        Engine.rafId = 0;
      }
    }
  }

  VZ.pbrHangar3d = {
    FLEET,
    QUALITY_PRESETS,
    mount,
    syncConditions,
    unmountIfInside,
    setScenario,
    loadFleetModel,
    selectPartByName,
    computeTunnelAero,
    getState: () => ({
      fleetId: Engine.fleetId,
      scenario: Engine.scenario,
      quality: Engine.quality,
      nodeCount: Engine.nodeRecords.length,
      shellOnly: !!Engine.activeMeta.shellOnly
    })
  };
})(globalThis);
