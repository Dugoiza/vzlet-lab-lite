/* ============================================================
   ВЗЛЁТ LAB · ЯДРО: единицы, модель, геометрия, масса
   Внутренняя система: СИ (м, кг, с, рад). В мм/граммы переводим
   только на границе отображения.
   ============================================================ */
(function (root) {
  "use strict";

  // Геометрия контура живёт в отдельном модуле и подключается раньше ядра.
  const VZ = root.VZ;

  const MM = 1000;
  const D2R = Math.PI / 180;
  const R2D = 180 / Math.PI;
  const RHO0 = 1.225;
  const G0 = 9.80665;

  /* ---------------- единицы ---------------- */
  const U = {
    MM, D2R, R2D,
    mm: (m) => m * MM,
    m: (v) => v / MM,
    g: (kg) => kg * MM,
    kg: (g) => g / MM,
    deg: (rad) => rad * R2D,
    rad: (d) => d * D2R
  };

  /* ---------------- форматирование (ru) ---------------- */
  const nfInt = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const nf2 = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const nf3 = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

  const F = {
    int: (v) => (Number.isFinite(v) ? nfInt.format(Math.round(v)) : "—"),
    d1: (v) => (Number.isFinite(v) ? nf1.format(v) : "—"),
    d2: (v) => (Number.isFinite(v) ? nf2.format(v) : "—"),
    d3: (v) => (Number.isFinite(v) ? nf3.format(v) : "—"),
    mm: (metres) => (Number.isFinite(metres) ? nfInt.format(Math.round(metres * MM)) : "—"),
    pct: (v) => (Number.isFinite(v) ? nfInt.format(Math.round(v * 100)) + " %" : "—")
  };

  /* ---------------- модель ---------------- */
  const AIRFOILS = {
    flat: { id: "flat", name: "Плоская пластина", cl0: 0.0, clSlope: 3.6, clMax: 1.0, cd0: 0.018, stall: 12 * D2R, camber: 0, thickness: 0.018, maxThickPos: 0.3, leRadius: 0.45, note: "Лист материала. Резко срывается и почти не даёт качества." },
    classic: { id: "classic", name: "Симметричный", cl0: 0.0, clSlope: 5.9, clMax: 1.35, cd0: 0.0095, stall: 16 * D2R, camber: 0, thickness: 0.12, maxThickPos: 0.3, leRadius: 1.0, note: "Симметричный профиль: держит и вверх ногами, срыв на 16°." },
    cambered: { id: "cambered", name: "Выпуклый несущий", cl0: 0.42, clSlope: 5.6, clMax: 1.62, cd0: 0.0115, stall: 15 * D2R, camber: 0.04, thickness: 0.12, maxThickPos: 0.3, leRadius: 1.05, note: "Несёт даже при нулевом угле: так летают планеры." },
    laminar: { id: "laminar", name: "Ламинарный", cl0: 0.22, clSlope: 6.2, clMax: 1.45, cd0: 0.0062, stall: 13 * D2R, camber: 0.02, thickness: 0.095, maxThickPos: 0.42, leRadius: 0.72, note: "Малое сопротивление, но резкий срыв — для точной сборки." }
  };

  // Keep IDs in imported projects so they round-trip back to the full app.
  const liteLegacyFoils = new Set([
    "ag25", "clarky", "dae11", "e214", "e387", "fx63137",
    "mh32", "naca2412", "naca4412", "s1223", "sg6043"
  ]);
  const liteFoilNote = "Профиль из полного комплекта. Здесь используется учебное приближение.";
  function acceptsAirfoil(id) {
    if (Object.hasOwn(AIRFOILS, id)) return true;
    if (!VZ.sourceProfile || !liteLegacyFoils.has(id)) return false;
    Object.defineProperty(AIRFOILS, id, {
      value: { ...AIRFOILS.classic, id, name: "Учебное приближение · " + id.toUpperCase(),
        note: liteFoilNote, liteApproximation: true }
    });
    return true;
  }

  function validateCustomFoil(cf, label) {
    if (cf === undefined || cf === null) return undefined;
    if (typeof cf !== "object" || Array.isArray(cf)) throw Error("Неверный профиль-капля: " + label);
    const thickness = Number(cf.thickness);
    const camber = Number(cf.camber);
    const maxThickPos = cf.maxThickPos === undefined ? 0.30 : Number(cf.maxThickPos);
    const leRadius = cf.leRadius === undefined ? 1.0 : Number(cf.leRadius);
    if (![thickness, camber, maxThickPos, leRadius].every(Number.isFinite)) {
      throw Error("Нечисловой параметр профиля: " + label);
    }
    if (thickness < 0.015 || thickness > 0.26) throw Error("Толщина профиля вне диапазона 1,5–26 %");
    if (camber < -0.04 || camber > 0.11) throw Error("Изгиб профиля вне диапазона −4…+11 %");
    if (maxThickPos < 0.15 || maxThickPos > 0.55) throw Error("Положение макс. толщины вне диапазона 15–55 %");
    if (leRadius < 0.35 || leRadius > 1.85) throw Error("Радиус носка вне допустимого диапазона");
    const out = { thickness, camber, maxThickPos, leRadius };
    if (typeof cf.uiucId === "string" && cf.uiucId) {
      if (!/^[a-z0-9_-]{2,24}$/i.test(cf.uiucId)) throw Error("Некорректный код профиля UIUC");
      out.uiucId = cf.uiucId;
    }
    if (typeof cf.presetId === "string" && /^[a-z0-9_-]{2,32}$/i.test(cf.presetId)) {
      out.presetId = cf.presetId;
    }
    return out;
  }

  function effectiveAirfoil(wingOrId) {
    if (!wingOrId || typeof wingOrId === "string") {
      return AIRFOILS[wingOrId] || AIRFOILS.classic;
    }
    const base = AIRFOILS[wingOrId.airfoil] || AIRFOILS.classic;
    const cf = wingOrId.customFoil;
    if (!cf) return base;
    const t = Math.max(0.015, Math.min(0.26, Number(cf.thickness) || base.thickness || 0.12));
    const c = Math.max(-0.04, Math.min(0.11, Number(cf.camber) || 0));
    const xt = Math.max(0.15, Math.min(0.55, Number(cf.maxThickPos) || 0.30));
    const le = Math.max(0.35, Math.min(1.85, Number(cf.leRadius) || 1.0));
    const uiuc = cf.uiucId && VZ.airfoilLibrary?.foils?.[cf.uiucId];
    const liteApproximation = !!(VZ.sourceProfile && (base.liteApproximation || (cf.uiucId && !uiuc)));
    const cl0 = 2 * Math.PI * c * 1.68;
    const clSlope = 2 * Math.PI * (0.89 + 0.36 * Math.min(0.18, t)) * (t < 0.03 ? 0.68 : 1);
    const laminarBonus = xt > 0.36 && Math.abs(c) < 0.035 ? -0.0018 : 0;
    const cd0 = Math.max(0.0052, 0.0058 + 0.34 * t * t + 0.92 * c * c + (t < 0.032 ? 0.0105 : 0) + laminarBonus);
    const stallDeg = Math.max(8.5, Math.min(19.5,
      9.4 + 50 * Math.min(0.16, t) * Math.sqrt(le) - 18 * Math.max(0, xt - 0.32) + 18 * Math.max(0, c)
    ));
    const clMax = Math.max(0.75, Math.min(1.98,
      0.84 + 4.5 * Math.min(0.15, t) * Math.sqrt(le) + 5.4 * Math.max(0, c)
    ));
    return {
      id: cf.uiucId || "custom",
      name: uiuc ? `${uiuc.name} (UIUC)` : `${liteApproximation ? "Учебное приближение" : "Капля"} ${Math.round(t * 100)}% · изгиб ${Math.round(c * 100)}%`,
      cl0,
      clSlope,
      clMax,
      cd0,
      stall: stallDeg * D2R,
      camber: c,
      thickness: t,
      maxThickPos: xt,
      leRadius: le,
      uiucId: cf.uiucId || null,
      custom: true,
      ...(liteApproximation ? { liteApproximation: true } : {}),
      note: uiuc ? uiuc.note : liteApproximation ? liteFoilNote : "Пользовательский каплевидный профиль крыла."
    };
  }

  function defaultModel() {
    return {
      schema: 2,
      name: "Планер «Поиск»",
      fuselage: { length: 0.62, width: 0.034, height: 0.046, noseFrac: 0.14, tailFrac: 0.16, wingStation: 0.26, tailStation: 0.56 },
      wing: {
        span: 0.9, rootChord: 0.12, tipChord: 0.078,
        sweep: 3 * D2R, dihedral: 5 * D2R, incidence: 2 * D2R,
        airfoil: "classic",
        leftInstalled: true, rightInstalled: true,
        leftSpanScale: 1, rightSpanScale: 1,
        xOffset: 0, mountZ: 0
      },
      // An optional second lifting surface. Keeping it disabled by default
      // makes existing single-wing projects load without a visual or mass change.
      upperWing: {
        installed: false, span: 0.82, rootChord: 0.105, tipChord: 0.078,
        sweep: 3 * D2R, dihedral: 2 * D2R, incidence: 2 * D2R,
        airfoil: "classic", xOffset: -0.014, mountZ: 0.095
      },
      tail: {
        arm: 0.18, hSpan: 0.26, hChord: 0.062, vHeight: 0.085, vChord: 0.06,
        hIncidence: 0, installed: true, mountZ: 0
      },
      prop: { installed: false, motorMass: 0.028, batteryMass: 0.032, maxThrust: 0.9, x: 0.03, blades: 2 },
      gear: { installed: false, mass: 0.02 },
      ballast: { mass: 0, x: 0.2 },
      skin: { id: "paper", color: "#E9EDF2", accent: "#195DD8" },
      parts: []
    };
  }

  /* ---------------- геометрия ---------------- */

  // Legacy models omit this flag. A from-scratch model keeps the stations
  // as a coordinate datum even when no physical fuselage is installed.
  const hasFuselage = model => model.fuselage.installed !== false;

  function readModel(raw) {
    if (!raw || !raw.wing || !raw.fuselage) throw Error("Отсутствуют крыло или фюзеляж");
    const defaults=defaultModel(), model={...raw};
    for(const [key,shape] of Object.entries(defaults)){
      if(typeof shape!=="object"||Array.isArray(shape))continue;
      const source=raw[key];
      if(source!=null && (typeof source!=="object"||Array.isArray(source))) throw Error("Неверный раздел модели: "+key);
      const result={...shape,...source};
      for(const [field,base] of Object.entries(shape)){
        const value=result[field];
        if(typeof base==="number"&&!Number.isFinite(value))throw Error("Неверное число: "+key+"."+field);
        if(typeof value!==typeof base)throw Error("Неверный параметр: "+key+"."+field);
      }
      model[key]=result;
    }
    if (model.fuselage.installed !== undefined && typeof model.fuselage.installed !== "boolean")
      throw Error("Неверный признак установки фюзеляжа");
    if (!acceptsAirfoil(model.wing.airfoil)) throw Error("Неизвестный профиль крыла");
    if (!acceptsAirfoil(model.upperWing.airfoil)) throw Error("Неизвестный профиль верхнего крыла");
    if(!Number.isInteger(model.prop.blades)||model.prop.blades<2||model.prop.blades>5)throw Error("Недопустимое число лопастей");
    if (!["paper","foam","balsa"].includes(model.skin.id)) throw Error("Неизвестный материал");
    if ([model.fuselage.length,model.fuselage.width,model.fuselage.height,model.wing.span,model.wing.rootChord,model.wing.tipChord,model.upperWing.span,model.upperWing.rootChord,model.upperWing.tipChord,model.tail.hSpan,model.tail.hChord].some(v=>v<=0)) throw Error("Размеры должны быть положительными");
    if(model.upperWing.span>8||model.upperWing.rootChord>2||model.upperWing.tipChord>2||Math.abs(model.upperWing.incidence)>.5||Math.abs(model.upperWing.dihedral)>.7||Math.abs(model.upperWing.sweep)>.9||Math.abs(model.upperWing.xOffset)>2||Math.abs(model.upperWing.mountZ)>2)throw Error("Недопустимая геометрия верхнего крыла");
    const pf=model.wing.planform;
    if(pf && (!Array.isArray(pf.nodes) || pf.nodes.length<3 || !pf.nodes.every(n=>n && [n,n.in,n.out].every(p=>p && Number.isFinite(p.x)&&Number.isFinite(p.y))))) throw Error("Неверные узлы контура крыла");
    model.name=typeof raw.name==="string" ? raw.name : defaults.name;
    model.parts=raw.parts===undefined?[]:raw.parts;
    if(model.workshopRevision!=null){
      const {id,label,measurementId,designKey}=model.workshopRevision;
      const valid=value=>typeof value==="string"&&/^[A-Za-z0-9-]{1,80}$/.test(value);
      if(!valid(id)||!valid(measurementId)||typeof label!=="string"||!label.trim()||label.length>130||
        (designKey!==undefined&&(typeof designKey!=="string"||!/^[\da-f]{16}$/.test(designKey))))
        throw Error("Повреждена редакция по замеру.");
    }
    if(!Array.isArray(model.parts))throw Error("Список собственных деталей повреждён");
    if(model.gear.detail!==undefined&&!VZ.gearAssembly?.active(model))throw Error("Неизвестная сборка шасси.");
    if(model.gear.retention!==undefined&&!(VZ.gearAssembly?.active(model)&&VZ.gearRetainers?.active(model)))
      throw Error("Неизвестный комплект крепежа шасси.");
    if(model.gear.upperMounts!==undefined&&!(VZ.gearAssembly?.active(model)&&VZ.gearSockets?.active(model)))
      throw Error("Неизвестное верхнее крепление шасси.");
    if(model.gear.frameSupport!==undefined&&!(VZ.gearAssembly?.active(model)&&VZ.gearSockets?.active(model)&&VZ.gearWebs?.active(model)))
      throw Error("Неизвестные опоры каркаса шасси.");
    if(model.parts.length)VZ.partGeometry.validate(model.parts);
    VZ.tailLinkage?.validate(model);
    VZ.wiring?.validate(model);
    VZ.ailerons?.validate(model);
    if(model.prop.passportId!==undefined||model.prop.batteryAccounting!==undefined)VZ.drivePassports.validate(model);
    model.schema=2;
    if(model.wing.twist!=null && (!Number.isFinite(model.wing.twist)||Math.abs(model.wing.twist)>.5)) throw Error("Недопустимая крутка крыла");
    if (raw.wing.customFoil !== undefined) {
      const cf = validateCustomFoil(raw.wing.customFoil, "wing.customFoil");
      if (cf) model.wing.customFoil = cf; else delete model.wing.customFoil;
    }
    if (raw.upperWing?.customFoil !== undefined) {
      const ucf = validateCustomFoil(raw.upperWing.customFoil, "upperWing.customFoil");
      if (ucf) model.upperWing.customFoil = ucf; else delete model.upperWing.customFoil;
    }
    const sectionIssue=spanSectionsIssue(model);
    if(sectionIssue)throw Error(sectionIssue);
    if(model.fuselage.sections){
      const s=model.fuselage.sections;
      if(!Array.isArray(s)||s.length<2||s.length>80||s[0].t!==0||s.at(-1).t!==1||!s.every((p,i)=>p&&[p.t,p.w,p.h].every(Number.isFinite)&&p.w>0&&p.h>0&&p.w<=3&&p.h<=3&&(!i||s[i-1].t<p.t)))throw Error("Недопустимые сечения корпуса");
    }
    if(model.attachment){
      const a=model.attachment;
      if(!Array.isArray(a.vertices)||a.vertices.length<3||a.vertices.length>12000||!a.vertices.every(p=>p&&[p.x,p.y,p.z].every(n=>Number.isFinite(n)&&Math.abs(n)<10))||!Array.isArray(a.faces)||!a.faces.length||a.faces.length>20000||!a.faces.every(f=>Array.isArray(f)&&f.length>=3&&f.length<=64&&f.every(i=>Number.isInteger(i)&&i>=0&&i<a.vertices.length))||![a.mass,a.x].every(Number.isFinite)||a.mass<0||a.mass>2)throw Error("Некорректная геометрия компонента OBJ");
    }
    return model;
  }

  /**
   * Контур крыла в миллиметрах. Если пользователь нарисовал свою форму —
   * она и есть правда; иначе крыло описывается трапецией из ползунков.
   */
  function planformOf(w) {
    const pf = VZ.planform;
    if (w.planform && Array.isArray(w.planform.nodes) && w.planform.nodes.length >= 3) {
      return w.planform;
    }
    return pf.fromTrapezoid({
      halfSpan: (w.span / 2) * 1000,
      rootChord: w.rootChord * 1000,
      tipChord: w.tipChord * 1000,
      sweep: (w.sweep * 180) / Math.PI
    });
  }

  /**
   * Геометрия крыла. Всё считается по контуру — площадь, САХ, удлинение,
   * стреловидность, — поэтому нарисованная форма сама собой доезжает до
   * физики, рендера и чертежа, а не только до картинки в редакторе.
   */
  function wingGeometry(m) {
    const w = m.wing;
    const P = VZ.planform;
    const pf = planformOf(w);
    const s = P.summary(pf);
    const rootX = m.fuselage.wingStation + w.xOffset;

    if (!s) {
      // Контур вырожден: держим прежнее поведение, чтобы приложение жило.
      const half = w.span / 2;
      return {
        half: half, area: 0, mac: 0, ar: NaN, planform: pf,
        left: {outline:[],scale:0,area:0,reach:0}, right: {outline:[],scale:0,area:0,reach:0},
        installedArea:0,installedSpan:0,installedAr:0,rootChord:0,tipChord:0,
        rootLE: { x: rootX, y: 0 }, tipLE: { x: rootX, y: half },
        rootTE: { x: rootX, y: 0 }, tipTE: { x: rootX, y: half },
        rise: half * Math.tan(w.dihedral), tipShift: 0, outline: []
      };
    }

    const half = s.half;
    const rootChord = w.planform ? s.rootChord : w.rootChord;
    const tipChord = w.planform ? s.tipChord : w.tipChord;
    const leTip = w.planform ? s.leTip : half*Math.tan(w.sweep);
    const rootLE = { x: rootX + s.leRoot, y: 0 };
    const tipLE = { x: rootX + leTip, y: half };
    const rootTE = { x: rootLE.x + rootChord, y: 0 };
    const tipTE = { x: tipLE.x + tipChord, y: half };
    const rise = half * Math.tan(w.dihedral);

    const outline = s.outline.map((p) => ({ x: p.x + rootX, y: p.y }));
    function halfWing(sign, scale) {
      const points = [];
      let a = outline[outline.length - 1];
      for (const b of outline) {
        if (a.y * b.y < 0) {
          points.push({ x: a.x + (b.x-a.x) * (-a.y)/(b.y-a.y), y: 0 });
        }
        if (sign * b.y >= 0) points.push(b);
        a = b;
      }
      let twiceArea = 0, reach = 0;
      for (let i = 0; i < points.length; i++) {
        const p = points[i], q = points[(i + 1) % points.length];
        twiceArea += p.x*q.y - q.x*p.y;
        reach = Math.max(reach, Math.abs(p.y));
      }
      return { outline: points, scale, area: Math.abs(twiceArea) * .5 * scale, reach: reach*scale };
    }
    const left = halfWing(-1, w.leftInstalled ? w.leftSpanScale : 0);
    const right = halfWing(1, w.rightInstalled ? w.rightSpanScale : 0);
    const installedArea = left.area + right.area, installedSpan = left.reach + right.reach;
    return {
      half: half,
      left, right, installedArea, installedSpan,
      installedAr: installedArea > 0 ? installedSpan*installedSpan/installedArea : 0,
      area: s.area,
      mac: s.mac,
      ar: s.ar,
      sweep: w.planform ? s.sweep : w.sweep,
      rootChord: rootChord,
      tipChord: tipChord,
      rootLE: rootLE,
      tipLE: tipLE,
      rootTE: rootTE,
      tipTE: tipTE,
      rise: rise,
      tipShift: leTip - s.leRoot,
      planform: pf,
      // Контур в координатах модели (метры): нужен рендеру и чертежу.
      outline
    };
  }

  /** Same wing-geometry contract as the lower wing, with an independent
   * trapezoid. Never inherit the lower wing's edited planform or half-panel
   * scale: that would silently double an arbitrary custom contour. */
  function upperWingGeometry(m) {
    const u = {...defaultModel().upperWing,...m.upperWing};
    const wing = {
      span:u.span, rootChord:u.rootChord, tipChord:u.tipChord,
      sweep:u.sweep, dihedral:u.dihedral, incidence:u.incidence,
      airfoil:u.airfoil, xOffset:u.xOffset, mountZ:u.mountZ,
      leftInstalled:!!u.installed, rightInstalled:!!u.installed,
      leftSpanScale:1, rightSpanScale:1
    };
    const geometry = wingGeometry({...m,wing});
    return {...geometry,totalArea:geometry.installedArea};
  }

  function spanSectionsIssue(model) {
    const spec=model.wing.spanSections;
    if(spec===undefined)return "";
    if(!spec||typeof spec!=="object"||Object.keys(spec).length!==2)return "Задайте сечения левой и правой консолей.";
    const g=wingGeometry(model);
    for(const side of ["left","right"]){
      const rows=spec[side],name=side==="left"?"Левая консоль":"Правая консоль";
      if(!Array.isArray(rows)||rows.length<2||rows.length>16||rows[0]?.t!==0||rows.at(-1)?.t!==1||
        !rows.every((p,i)=>p&&[p.t,p.riseM,p.twist].every(Number.isFinite)&&Math.abs(p.riseM)<=1&&Math.abs(p.twist)<=.5&&
          Math.abs(model.wing.incidence+p.twist)<=.7&&(!i||p.t-rows[i-1].t>=.001-1e-12))||rows[0].riseM!==0||rows[0].twist!==0)
        return name+". Нужны сечения от 0 до 100 % с шагом не меньше 0,1 %. У корня подъём и крутка равны нулю.";
      const outline=g[side].outline;
      if(outline.length<3)return name+". Контур должен доходить от корня до законцовки.";
      const levels=[...new Set(outline.map(p=>p.y))].sort((a,b)=>a-b);
      for(let j=1;j<levels.length;j++){
        if(levels[j]-levels[j-1]<1e-8)continue;
        const y=(levels[j-1]+levels[j])/2;
        let count=0;
        for(let k=0;k<outline.length;k++)if((outline[k].y>y)!==(outline[(k+1)%outline.length].y>y))count++;
        if(count!==2)return name+". Для сечений нужна одна непрерывная хорда в каждой точке размаха.";
      }
    }
    return "";
  }

  function spanSection(wing,geometry,side,t){
    const rows=wing.spanSections?.[side],panel=geometry[side];
    if(!rows||!panel?.reach)return null;
    t=Math.max(0,Math.min(1,t));
    const sign=side==="left"?-1:1;
    const raw=sign*(t===1?Math.max(...panel.outline.map(p=>Math.abs(p.y))):t*panel.reach/panel.scale);
    const bounds=VZ.planform.chordAt(panel.outline,raw);
    if(!bounds)return null;
    const index=Math.max(1,rows.findIndex(row=>row.t>=t));
    const a=rows[index-1],b=rows[index],k=(t-a.t)/(b.t-a.t);
    const [le,te]=bounds,pitch=wing.incidence+a.twist+k*(b.twist-a.twist);
    return {le,te,chord:te-le,y:sign*panel.reach*t,z:(wing.mountZ||0)+a.riseM+k*(b.riseM-a.riseM),pitch,
      sin:Math.sin(pitch),cos:Math.cos(pitch),slope:Math.tan(pitch),verticalSlope:(b.riseM-a.riseM)/((b.t-a.t)*panel.reach)};
  }

  function spanPoint(section,fraction,height=0){
    const dx=(fraction-.25)*section.chord;
    return {x:section.le+.25*section.chord+dx*section.cos+height*section.sin,y:section.y,
      z:section.z-dx*section.sin+height*section.cos};
  }

  function spanStations(wing,geometry,side,steps=8){
    const panel=geometry[side],values=wing.spanSections[side].map(row=>row.t);
    const samples=[...Array.from({length:steps-1},(_,i)=>(i+1)/steps),
      ...panel.outline.map(point=>Math.abs(point.y)*panel.scale/panel.reach)];
    for(const t of samples)if(values.every(value=>Math.abs(value-t)>1e-9))values.push(t);
    return values.sort((a,b)=>a-b);
  }

  function spanMean(wing,g,side){
    const reach=g[side].reach;
    if(!wing.spanSections||!reach)return null;
    const grid=spanStations(wing,g,side),total={x:0,y:0,z:0,pitch:0,verticalSlope:0};
    let area=0;
    for(let i=1;i<grid.length;i++){
      const s=spanSection(wing,g,side,(grid[i]+grid[i-1])/2);
      if(!s)continue;
      const stripArea=s.chord*reach*(grid[i]-grid[i-1]);
      const values={...s,x:s.le+.25*s.chord};
      for(const key of Object.keys(total))total[key]+=values[key]*stripArea;
      area+=stripArea;
    }
    return area>0?Object.fromEntries(Object.entries(total).map(([key,sum])=>[key,sum/area])):null;
  }

  function spanMaxAngle(wing,g,alpha){
    const root=alpha+wing.incidence;
    if(!wing.spanSections)return Math.max(Math.abs(root),Math.abs(root+(wing.twist||0)));
    let peak=0;
    for(const side of ["left","right"])if(g[side].reach){
      for(const row of wing.spanSections[side])peak=Math.max(peak,Math.abs(root+row.twist));
    }
    return peak;
  }

  /**
   * Размах. Меняет только поперечный размер: форма в плане сохраняется,
   * а не сбрасывается в трапецию — иначе правка ползунком стирала бы
   * нарисованное крыло.
   */
  function setWingSpan(m, spanM) {
    const w = m.wing;
    const want = Math.max(0.1, spanM);
    if (w.planform && Array.isArray(w.planform.nodes)) {
      const s = VZ.planform.summary(w.planform);
      if (s && s.span > 1e-6) {
        const k = want / s.span;
        for (const n of w.planform.nodes) {
          n.y *= k;
          n.in.y *= k;
          n.out.y *= k;
        }
      }
    }
    w.span = want;
    return w;
  }

  function massProps(m) {
    const g = wingGeometry(m);
    const ug = upperWingGeometry(m);
    const upper = {...defaultModel().upperWing,...m.upperWing};

    // Крыло: поверхностная плотность с учётом материала обшивки
    const skinDensity = m.skin.id === "balsa" ? 0.42 : m.skin.id === "foam" ? 0.30 : 0.36; // кг/м², обшивка
    // Масса крыла = обшивка + лонжерон/нервюры: у учебной модели каркас
    // весит сопоставимо с обшивкой, иначе модель выходит нереально лёгкой
    // (189 г на 0.9 м — это уже не пенокартон, а папиросная бумага).
    const wingMass = (g.installedArea || 0) * skinDensity;
    const measuredSpan=m.wing.spanSections&&g.installedArea>0&&["left","right"].flatMap(side=>{
      const mean=spanMean(m.wing,g,side);return mean?[{...mean,area:g[side].area}]:[];
    });
    const wingCenter=measuredSpan?Object.fromEntries(["x","y","z"].map(axis=>[axis,
      measuredSpan.reduce((sum,side)=>sum+side.area*side[axis],0)/g.installedArea])):
      {x:m.fuselage.wingStation+m.wing.xOffset+.25*g.mac,z:m.wing.mountZ};
    const wingCGx=wingCenter.x;
    const upperWingMass = ug.installedArea * skinDensity;
    const upperWingCGx = m.fuselage.wingStation + upper.xOffset + 0.25 * ug.mac;
    // Four balsa interplane struts, two per supported side. The dimensions
    // are explicitly model-scale material volumes, not a decorative fixed fee.
    const strutCount = (upper.installed && m.wing.leftInstalled ? 2 : 0) +
      (upper.installed && m.wing.rightInstalled ? 2 : 0);
    const strutHeight = Math.max(0.015,Math.abs(upper.mountZ-m.wing.mountZ));
    const strutLength = Math.hypot(strutHeight,Math.abs(ug.half-g.half)*0.16);
    const strutMass = strutCount * 0.006 * 0.004 * strutLength * 180;
    const strutCGx = (wingCGx + upperWingCGx) * 0.5;
    const strutCGz = (m.wing.mountZ + upper.mountZ) * 0.5;

    // Фюзеляж: масса от объёма (учебная плотность).
    // Центр масс корпуса смещён вперёд (0.42 L), а не в середину: у реального
    // планера нос тяжелее хвоста, иначе центровка уходит за аэродинамический
    // фокус и модель становится неустойчивой. Проверено расчётом: при 0.46 L
    // центровка получалась 45 % САХ — за пределом устойчивости.
    const fVol = Math.PI * (m.fuselage.width / 2) * (m.fuselage.height / 2) * m.fuselage.length;
    const physicalFuselage = hasFuselage(m);
    let fuseMass = physicalFuselage ? Math.max(0.06, fVol * 190) : 0;
    let fuseCGx = m.fuselage.length * 0.42;
    if(physicalFuselage && m.fuselage.sections){
      let integral=0, moment=0;
      const sections=m.fuselage.sections;
      for(let i=1;i<sections.length;i++){
        const a=sections[i-1], b=sections[i], dt=b.t-a.t;
        const midArea=(a.w+b.w)*(a.h+b.h)/4;
        integral+=dt*(a.w*a.h+4*midArea+b.w*b.h)/6;
        moment+=dt*(a.t*a.w*a.h+2*(a.t+b.t)*midArea+b.t*b.w*b.h)/6;
      }
      fuseMass=fVol*190*integral;
      fuseCGx=m.fuselage.length*moment/integral;
    }

    // Оперение
    const hArea = m.tail.hSpan * m.tail.hChord;
    const vArea = m.tail.vHeight * m.tail.vChord;
    const tailMass = m.tail.installed ? (hArea + vArea) * skinDensity * 1.4 : 0;
    const tailCGx = m.fuselage.tailStation + m.tail.hChord * 0.5;

    // Силовая установка
    // A catalog electric drive is already counted as a measured, positioned
    // physical part. The legacy aggregate motor+battery estimate is excluded.
    const hasCatalogDrive=(m.parts||[]).some(part=>part.catalogId==="electric-drive");
    const hasPassportBattery=(m.parts||[]).some(part=>VZ.equipmentPassports?.get(part.catalogId)?.kind==="battery");
    const hasSeparateBattery=hasPassportBattery||(m.parts||[]).some(part=>part.catalogId==="battery");
    const passport=m.prop.passportId&&VZ.drivePassports.get(m.prop.passportId);
    const motorMass=passport&&m.prop.installed?passport.motorKg:0;
    const batteryEstimate=m.prop.installed&&passport&&!hasSeparateBattery?m.prop.batteryMass:0;
    const batteryReplacesEstimate=hasPassportBattery||hasSeparateBattery&&m.prop.batteryAccounting===VZ.drivePassports?.batteryAccounting&&m.prop.batteryAccounting!==undefined;
    const manualDriveMass=m.prop.installed&&!passport&&!hasCatalogDrive?m.prop.motorMass+(batteryReplacesEstimate?0:m.prop.batteryMass):0;
    const propMass=motorMass+batteryEstimate+manualDriveMass;
    const propCGx = m.prop.x;

    // Груз (балласт) — учебная центровка
    const ballastMass = m.ballast.mass;
    const ballastCGx = m.ballast.x;

    // Колёса/шасси
    const estimatedGear = VZ.gearAssembly ? VZ.gearAssembly.estimated(m) : m.gear.installed;
    const gearMass = estimatedGear ? m.gear.mass : 0;
    const gearCGx = m.fuselage.wingStation + 0.04;

    const parts = [
      { id: "wing", m: wingMass, ...wingCenter },
      { id: "upperWing", m: upperWingMass, x: upperWingCGx, z:upper.mountZ },
      { id: "interplaneStruts", m: strutMass, x: strutCGx, z:strutCGz },
      ...(physicalFuselage ? [{ id: "fuse", m: fuseMass, x: fuseCGx }] : []),
      { id: "tail", m: tailMass, x: tailCGx },
      { id: "prop", m: motorMass+manualDriveMass, x: propCGx },
      { id: "ballast", m: ballastMass, x: ballastCGx },
      { id: "gear", m: gearMass, x: gearCGx }
    ];
    if(passport)parts.push({id:"prop-battery-estimate",m:batteryEstimate,x:m.fuselage.length*(m.prop.batteryStation??.23)});
    if(m.attachment)parts.push({id:"attachment",m:m.attachment.mass,x:m.attachment.x});
    const baseMass=parts.reduce((sum,p)=>sum+p.m,0);
    const baseX=baseMass?parts.reduce((sum,p)=>sum+p.m*p.x,0)/baseMass:0;
    const baseZ=baseMass?parts.reduce((sum,p)=>sum+p.m*(p.z||0),0)/baseMass:0;
    const internalZ=parts.reduce((sum,p)=>sum+p.m*((p.z||0)-baseZ)**2,0);
    const custom=(m.parts?.length?VZ.partGeometry.resolvedParts(m):[]).map(part=>{
      const p=VZ.partGeometry.properties(part);
      return {id:"custom-"+part.id,m:p.mass,...p.center,inertia:p.inertia};
    });
    parts.push(...custom);
    const total = parts.reduce((s, p) => s + p.m, 0);
    const cgX = total > 1e-9 ? parts.reduce((s, p) => s + p.m * p.x, 0) / total : 0;
    const cgY=total?custom.reduce((s,p)=>s+p.y*p.m,0)/total:0;
    const cgZ=total?parts.reduce((s,p)=>s+(p.z||0)*p.m,0)/total:0;
    const extra={xx:baseMass*(cgY**2+(baseZ-cgZ)**2)+internalZ,yy:baseMass*((baseX-cgX)**2+(baseZ-cgZ)**2)+internalZ,zz:baseMass*((baseX-cgX)**2+cgY**2)};
    for(const p of custom){
      const dx=p.x-cgX,dy=p.y-cgY,dz=p.z-cgZ;
      extra.xx+=p.inertia.xx+p.m*(dy*dy+dz*dz);
      extra.yy+=p.inertia.yy+p.m*(dx*dx+dz*dz);
      extra.zz+=p.inertia.zz+p.m*(dx*dx+dy*dy);
    }

    // Моменты инерции (упрощённые твёрдые тела вокруг ЦМ)
    const L = m.fuselage.length;
    const Ixx = wingMass * (g.half * g.half) / 3 + upperWingMass * (ug.half * ug.half) / 3 + strutMass*(ug.half*.55)**2 + fuseMass * (m.fuselage.height ** 2) / 12 + tailMass * (m.tail.hSpan ** 2) / 12;
    const Iyy = fuseMass * (L * L) / 12 + wingMass * (g.mac * g.mac) / 12 + upperWingMass * (ug.mac * ug.mac) / 12 + strutMass*strutHeight**2/12 + tailMass * ((L - m.fuselage.wingStation) ** 2);
    const Izz = fuseMass * (L * L) / 12 + wingMass * (g.half * g.half) / 3 + upperWingMass * (ug.half * ug.half) / 3 + strutMass*(ug.half*.55)**2 + tailMass * ((L - m.fuselage.wingStation) ** 2) + (m.tail.installed ? tailMass * (m.tail.vHeight ** 2) / 3 : 0);

    const cgPctMac = g.installedArea > 0 && g.mac > 1e-9 ? ((cgX - m.fuselage.wingStation - m.wing.xOffset) / g.mac) * 100 : NaN;

    return {
      total, cgX, cgY, cgZ, cgPctMac, parts,
      I: { xx: Math.max(Ixx+extra.xx, 1e-7), yy: Math.max(Iyy+extra.yy + (m.attachment?m.attachment.mass*(m.attachment.x-baseX)**2:0), 1e-7), zz: Math.max(Izz+extra.zz + (m.attachment?m.attachment.mass*(m.attachment.x-baseX)**2:0), 1e-7) },
      wingMass, upperWingMass, strutMass, fuseMass, tailMass, propMass, ballastMass, gearMass,
      // Проверенный для этой схемы диапазон центровки (25–38 % САХ)
      cgRange: [25, 38]
    };
  }

  /* ---------------- аэродинамика ---------------- */
  /**
   * CL(α). Линейный участок: CL = CL0 + a·α. За критическим углом —
   * падение до нуля на больших углах (а не «полка»: раньше при α=20°
   * подъёмная сила оставалась максимальной, чего не бывает).
   * Знак: при отрицательном α подъёмная сила тоже отрицательная.
   */
  function liftCoeff(foil, alpha) {
    const a = alpha;
    const mag = Math.abs(a);
    const sgn = a < 0 ? -1 : 1;

    if (mag <= foil.stall) {
      const cl = foil.cl0 + foil.clSlope * a;
      return Math.max(-foil.clMax, Math.min(foil.clMax, cl));
    }

    // Пик на критическом угле — по модулю, знак добавляем один раз.
    const peak = Math.min(foil.clMax, Math.abs(foil.cl0 + sgn * foil.clSlope * foil.stall));
    const over = Math.min(1, (mag - foil.stall) / (12 * D2R));
    // после срыва CL падает до ~20 % пика на 28° и дальше ведёт себя как пластина
    const fall = 1 - 0.8 * over;
    return sgn * peak * Math.max(0.15, fall);
  }

  function dragCoeff(foil, cl, ar) {
    const k = ar > 0.6 ? 1 / (Math.PI * ar * 0.82) : 0.09;
    return foil.cd0 + k * cl * cl;
  }

  const BIPLANE_JUNCTION_CD = .006;
  function biplaneInterference(m,lower,upperGeometry) {
    const upper={...defaultModel().upperWing,...m.upperWing};
    const lowerArea=lower.installedArea||0, upperArea=upperGeometry?.installedArea||0;
    if(lowerArea<=0||upperArea<=0)return 1;
    const gapRatio=Math.abs(upper.mountZ-m.wing.mountZ)/Math.max(.01,(lower.mac+upperGeometry.mac)*.5);
    // Shared airflow at a small gap reduces useful lift on both planes.
    // This is the same teaching approximation in live flight and steadyAero.
    return Math.min(.96,Math.max(.80,.82+.10*Math.min(1.4,gapRatio)));
  }

  /** Мгновенные силы при заданных условиях (для лаборатории/трубы). */
  function steadyAero(m, speed, alphaDeg, rho) {
    const g = wingGeometry(m);
    const ug = upperWingGeometry(m);
    const upper = {...defaultModel().upperWing,...m.upperWing};
    const mp = massProps(m);
    const foil = effectiveAirfoil(m.wing);
    const custom=m.wing.spanSections&&["left","right"].flatMap(side=>{
      const s=spanMean(m.wing,g,side);return s?[{area:g[side].area,pitch:s.pitch}]:[];
    });
    const alpha = alphaDeg * D2R + (custom&&g.installedArea>0?
      custom.reduce((sum,s)=>sum+s.pitch*s.area,0)/g.installedArea-m.wing.incidence:.5*(m.wing.twist||0));
    const upperFoil = effectiveAirfoil(upper);
    const lowerArea = g.installedArea || 0, upperArea = ug.installedArea || 0;
    const area = lowerArea + upperArea;
    const both = lowerArea>0 && upperArea>0;
    const interference = biplaneInterference(m,g,ug);
    const lowerAlpha = alpha + (m.wing.incidence||0);
    const upperAlpha = alphaDeg*D2R + (upper.incidence||0);
    function coefficients(a){
      const clLower=custom?(lowerArea?custom.reduce((sum,s)=>sum+s.area*liftCoeff(foil,a+s.pitch),0)/lowerArea:0):
        liftCoeff(foil,a+.5*(m.wing.twist||0)+(m.wing.incidence||0));
      const clUpper=liftCoeff(upperFoil,a+(upper.incidence||0));
      const clArea=interference*(lowerArea*clLower+upperArea*clUpper);
      const cdArea=lowerArea*dragCoeff(foil,clLower,g.installedAr)+
        upperArea*dragCoeff(upperFoil,clUpper,ug.installedAr)+
        (both ? area*BIPLANE_JUNCTION_CD : 0); // four interplane struts and junctions
      return {clLower,clUpper,clArea,cdArea};
    }
    const terms=coefficients(alphaDeg*D2R);
    const cl=area>0?terms.clArea/area:0;
    const cd=area>0?terms.cdArea/area:0;
    const q = 0.5 * (rho || RHO0) * speed * speed;
    const lift = q * terms.clArea;
    const drag = q * terms.cdArea;
    const weight = mp.total * G0;
    let maxLiftArea=0;
    if(area>0){
      for(let deg=-4;deg<=26;deg+=.25)maxLiftArea=Math.max(maxLiftArea,coefficients(deg*D2R).clArea);
    }
    const vStall=maxLiftArea>0?Math.sqrt((2*weight)/((rho||RHO0)*maxLiftArea)):NaN;
    const ar=area>0?Math.max(g.installedSpan,ug.installedSpan)**2/area:0;
    let ldMax=NaN;
    if(area>0){
      if(both||custom){
        ldMax=0;
        for(let deg=-4;deg<=25;deg+=.25){
          const t=coefficients(deg*D2R);
          if(t.cdArea>0)ldMax=Math.max(ldMax,t.clArea/t.cdArea);
        }
      }else{
        const activeFoil=upperArea>0?upperFoil:foil;
        const activeAr=upperArea>0?ug.installedAr:g.installedAr;
        ldMax=1/(2*Math.sqrt(activeFoil.cd0*(activeAr>0.6?1/(Math.PI*activeAr*.82):.09)));
      }
    }
    return {
      alpha, cl, cd, q, lift, drag, weight, area, ar,
      ld: drag > 1e-9 ? lift / drag : NaN,
      vStall,
      stalled: (lowerArea>0&&(custom?spanMaxAngle(m.wing,g,alphaDeg*D2R):Math.abs(lowerAlpha))>foil.stall) ||
        (upperArea>0 && Math.abs(upperAlpha)>upperFoil.stall),
      ldMax,
      interference,
      surfaces:{lower:{area:lowerArea,cl:terms.clLower,alpha:lowerAlpha},upper:{area:upperArea,cl:terms.clUpper,alpha:upperAlpha}}
    };
  }

  function propThrust(prop,throttle){
    if(!prop.installed)return 0;
    const input=Math.max(0,Math.min(1,Number(throttle)||0));
    const passport=prop.passportId&&VZ.drivePassports.get(prop.passportId);
    return passport?VZ.drivePassports.staticThrust(passport,input):input*prop.maxThrust;
  }

  const API = { U, F, AIRFOILS, effectiveAirfoil, defaultModel, readModel, hasFuselage, wingGeometry, upperWingGeometry, spanSectionsIssue, spanSection, spanPoint, spanStations, spanMean, spanMaxAngle, planformOf, setWingSpan, massProps, propThrust, liftCoeff, dragCoeff, biplaneInterference, BIPLANE_JUNCTION_CD, steadyAero, RHO0, G0, D2R, R2D, MM };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  root.VZ = root.VZ || {};
  root.VZ.core = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
