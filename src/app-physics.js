/* ============================================================
   ВЗЛЁТ LAB · ФИЗИКА ПОЛЁТА: жёсткое тело, 6 степеней свободы
   ------------------------------------------------------------
   Оси тела: x — вперёд (к носу), y — вправо, z — вверх.
   Мировые оси: X — на восток, Y — на север, Z — вверх.

   Состояние: положение, скорость (мировая), кватернион ориентации,
   угловая скорость (в осях тела).

   Силы считаются по поверхностям: крыло (две половины), стабилизатор,
   киль. Для каждой поверхности берётся локальная скорость с учётом
   вращения (v + ω×r), из неё угол атаки, CL(α) с срывом и CD(CL).
   Подъёмная сила направлена перпендикулярно потоку в плоскости
   нормали поверхности; сопротивление — вдоль потока.

   Интегратор: полуявный Эйлер с фиксированным шагом и подшагами.
   Это осознанное упрощение по точности, но уравнения движения —
   настоящие (Ньютон–Эйлер), а не «анимация по кривой».
   ============================================================ */
(function (root) {
  "use strict";
  const C = root.VZ.core;
  const { RHO0, G0, D2R, R2D } = C;

  /* ---------------- векторы ---------------- */
  const v3 = (x, y, z) => ({ x, y, z });
  const add = (a, b) => v3(a.x + b.x, a.y + b.y, a.z + b.z);
  const sub = (a, b) => v3(a.x - b.x, a.y - b.y, a.z - b.z);
  const mul = (a, s) => v3(a.x * s, a.y * s, a.z * s);
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a, b) => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  const len = (a) => Math.hypot(a.x, a.y, a.z);
  const norm = (a) => { const l = len(a); return l > 1e-12 ? mul(a, 1 / l) : v3(0, 0, 0); };

  /* ---------------- кватернион ---------------- */
  const qIdentity = () => ({ w: 1, x: 0, y: 0, z: 0 });
  function qMul(a, b) {
    return {
      w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
      x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
      y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
      z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w
    };
  }
  function qNorm(q) {
    const l = Math.hypot(q.w, q.x, q.y, q.z) || 1;
    return { w: q.w / l, x: q.x / l, y: q.y / l, z: q.z / l };
  }
  function qRotate(q, v) {
    // v' = q v q*
    const t = qMul(qMul(q, { w: 0, x: v.x, y: v.y, z: v.z }), { w: q.w, x: -q.x, y: -q.y, z: -q.z });
    return v3(t.x, t.y, t.z);
  }
  /**
   * Углы Эйлера. ВАЖНО: оси тела (x вперёд, y вправо, z вверх) образуют
   * левую тройку, а стандартные формулы кватерниона — правую. Поэтому
   * тангаж и рыскание входят со знаком минус: так «положительный тангаж»
   * означает нос ВВЕРХ, как ждёт и школьник, и подпись на приборе.
   * До этого исправления положительный тангаж опускал нос, из-за чего
   * модель кувыркалась через хвост (проверено расчётом траектории).
   */
  function qFromEuler(roll, pitch, yaw) {
    const p = -pitch, y = -yaw;
    const cr = Math.cos(roll / 2), sr = Math.sin(roll / 2);
    const cp = Math.cos(p / 2), sp = Math.sin(p / 2);
    const cy = Math.cos(y / 2), sy = Math.sin(y / 2);
    return qNorm({
      w: cr * cp * cy + sr * sp * sy,
      x: sr * cp * cy - cr * sp * sy,
      y: cr * sp * cy + sr * cp * sy,
      z: cr * cp * sy - sr * sp * cy
    });
  }
  function qToEuler(q) {
    const { w, x, y, z } = q;
    const sinr = 2 * (w * x + y * z);
    const cosr = 1 - 2 * (x * x + y * y);
    const roll = Math.atan2(sinr, cosr);
    const sinp = 2 * (w * y - z * x);
    const pitchRaw = Math.abs(sinp) >= 1 ? Math.sign(sinp) * Math.PI / 2 : Math.asin(sinp);
    const siny = 2 * (w * z + x * y);
    const cosy = 1 - 2 * (y * y + z * z);
    const yawRaw = Math.atan2(siny, cosy);
    return { roll, pitch: -pitchRaw, yaw: -yawRaw };
  }

  /* ---------------- аэродинамические поверхности ---------------- */
  /**
   * Описание поверхности в осях тела.
   * pos — центр давления, normal — нормаль (куда действует подъёмная сила),
   * chordDir — направление хорды (обычно +x), spanDir — размах.
   */
  function buildSurfaces(m) {
    const g = C.wingGeometry(m);
    const ug = m.upperWing?.installed ? C.upperWingGeometry(m) : null;
    const interference = C.biplaneInterference(m,g,ug);
    const out = [];
    if (g.left && g.left.area > 0) {
      out.push({
        id: "wingL", name: "Левое крыло", kind: "wing",
        area: g.left.area,
        pos: v3(m.fuselage.wingStation + m.wing.xOffset + g.mac * 0.25, -g.left.reach * 0.5, (m.wing.mountZ||0)+g.left.reach * Math.tan(m.wing.dihedral) * 0.5),
        normal: v3(0, 0, 1), chord: v3(1, 0, 0), span: v3(0, -1, 0),
        incidence: m.wing.incidence + .5*(m.wing.twist||0), airfoil: m.wing.airfoil, foilObj: C.effectiveAirfoil?.(m.wing), ar: g.installedAr,
        liftScale:interference
      });
    }
    if (g.right && g.right.area > 0) {
      out.push({
        id: "wingR", name: "Правое крыло", kind: "wing",
        area: g.right.area,
        pos: v3(m.fuselage.wingStation + m.wing.xOffset + g.mac * 0.25, g.right.reach * 0.5, (m.wing.mountZ||0)+g.right.reach * Math.tan(m.wing.dihedral) * 0.5),
        normal: v3(0, 0, 1), chord: v3(1, 0, 0), span: v3(0, 1, 0),
        incidence: m.wing.incidence + .5*(m.wing.twist||0), airfoil: m.wing.airfoil, foilObj: C.effectiveAirfoil?.(m.wing), ar: g.installedAr,
        liftScale:interference
      });
    }
    if(m.wing.spanSections)for(const s of out){
      const left=s.id==="wingL",mean=C.spanMean(m.wing,g,left?"left":"right");
      if(mean){
        s.pos=v3(mean.x,mean.y,mean.z);
        s.incidence=mean.pitch;
        s.normal=norm(v3(0,(left?1:-1)*mean.verticalSlope,1));
      }
    }
    if (m.upperWing?.installed) {
      const u = m.upperWing;
      for (const [id, side, sign] of [["upperWingL",ug.left,-1],["upperWingR",ug.right,1]]) {
        if (!side || side.area <= 0) continue;
        out.push({
          id, name: sign < 0 ? "Верхнее левое крыло" : "Верхнее правое крыло", kind:"wing",
          area:side.area,
          pos:v3(ug.rootLE.x + ug.mac*.25, sign*side.reach*.5,
            (u.mountZ||0) + side.reach*Math.tan(u.dihedral||0)*.5),
          normal:v3(0,0,1), chord:v3(1,0,0), span:v3(0,sign,0),
          incidence:u.incidence||0, airfoil:u.airfoil||"classic",
          foilObj: C.effectiveAirfoil ? C.effectiveAirfoil(u) : undefined,
          ar:ug.installedAr,
          liftScale:interference
        });
      }
    }
    if (m.tail.installed) {
      out.push({
        id: "htail", name: "Стабилизатор", kind: "htail",
        area: m.tail.hSpan * m.tail.hChord,
        pos: v3(m.fuselage.tailStation + m.tail.hChord * 0.5, 0, 0.01+(m.tail.mountZ||0)),
        normal: v3(0, 0, 1), chord: v3(1, 0, 0), span: v3(0, 1, 0),
        incidence: m.tail.hIncidence, airfoil: "classic", ar: 4.2,
        downwash: 3.6 * D2R
      });
      out.push({
        id: "vtail", name: "Киль", kind: "vtail",
        area: m.tail.vHeight * m.tail.vChord,
        pos: v3(m.fuselage.tailStation + m.tail.vChord * 0.5, 0, 0.03),
        normal: v3(0, 1, 0), chord: v3(1, 0, 0), span: v3(0, 0, 1),
        incidence: 0, airfoil: "classic", ar: 1.6
      });
    }
    return out;
  }

  /** Сила одной поверхности в осях тела. */
  function surfaceForce(s, vLocal, rho) {
    const foil = s.foilObj || C.AIRFOILS[s.airfoil] || C.AIRFOILS.classic;
    const speed = len(vLocal);
    if (speed < 1e-6) return { F: v3(0, 0, 0), alpha: 0, cl: 0, cd: 0, q: 0, lift: 0, drag: 0, stalled: false };

    const vhat = mul(vLocal, 1 / speed);
    // компоненты скорости в осях поверхности
    const vc = dot(vLocal, s.chord);
    const vn = dot(vLocal, s.normal);
    // угол атаки: поток, идущий на поверхность снизу, даёт положительный α
    let alpha = Math.atan2(-vn, Math.max(Math.abs(vc), 1e-6)) + s.incidence;
    if (vc < 0) alpha = Math.atan2(-vn, vc) + s.incidence;
    // Скос потока от крыла: стабилизатор обдувается уже повёрнутым потоком,
    // поэтому «видит» меньший угол атаки. Без этого оперение создаёт
    // слишком большой пикирующий момент и модель клюёт носом.
    if (s.downwash) alpha -= s.downwash;

    const cl = C.liftCoeff(foil, alpha);
    const cd = C.dragCoeff(foil, cl, s.ar);
    const q = 0.5 * rho * speed * speed;
    const L = q * s.area * cl * (s.liftScale ?? 1);
    const D = q * s.area * cd;

    // направление подъёмной силы: нормаль, очищенная от компоненты вдоль потока
    let liftDir = sub(s.normal, mul(vhat, dot(s.normal, vhat)));
    if (len(liftDir) < 1e-6) liftDir = s.normal;
    liftDir = norm(liftDir);
    // CL already carries the sign of the aerodynamic load.

    const dragDir = mul(vhat, -1);
    const F = add(mul(liftDir, L), mul(dragDir, D));
    return { F, alpha, cl, cd, q, lift: L, drag: D, stalled: Math.abs(alpha) > foil.stall };
  }

  // The stick changes the effective incidence of the actual installed
  // surfaces. With no corresponding surface there is no control authority.
  // An aileron pair changes the two half-wing loads in opposite directions;
  // the elevator and rudder act at the stabilizer and fin positions. These
  // angles represent the effective section incidence after flap effectiveness,
  // rather than the full mechanical hinge travel.
  function controlledSurface(s, controls, incidence) {
    const roll = Math.max(-1,Math.min(1,Number(controls?.roll)||0));
    const pitch = Math.max(-1,Math.min(1,Number(controls?.pitch)||0));
    const yaw = Math.max(-1,Math.min(1,Number(controls?.yaw)||0));
    const offset = s.id === "wingL" || s.id === "upperWingL" ? roll * .005
      : s.id === "wingR" || s.id === "upperWingR" ? -roll * .005
      : s.id === "htail" ? (incidence?.pitch ?? -pitch * .006)
      : s.id === "vtail" ? (incidence?.yaw ?? -yaw * .01) : 0;
    return offset ? {...s, incidence:s.incidence+offset} : s;
  }

  /* ---------------- состояние и шаг ---------------- */
  function initialState(opts) {
    const o = opts || {};
    return {
      pos: o.pos || v3(0, 0, o.alt !== undefined ? o.alt : 12),
      vel: o.vel || v3(o.speed !== undefined ? o.speed : 9, 0, 0),
      q: qFromEuler(0, (o.pitch || 0) * D2R, 0),
      omega: v3(0, 0, 0),
      t: 0
    };
  }

  /**
   * Один шаг физики.
   * controls: { pitch, roll, yaw, throttle } — по −1..1, throttle 0..1
   */
  function step(m, mp, surfaces, st, controls, dt, env) {
    const rho = env?.rho ?? RHO0;
    const g = env?.gravity ?? G0;
    const wind = (env && env.wind) || v3(0, 0, 0);

    // скорость в осях тела
    const vBody = qRotate({ w: st.q.w, x: -st.q.x, y: -st.q.y, z: -st.q.z }, st.vel);
    // воздух: относительная скорость (ветер в мировых → в тело)
    const windBody = qRotate({ w: st.q.w, x: -st.q.x, y: -st.q.y, z: -st.q.z }, wind);
    const vAir = sub(vBody, windBody);

    let Fbody = v3(0, 0, 0);
    let Mbody = v3(0, 0, 0);
    let liftSum = 0, dragSum = 0;
    const controlLoads = {wingL:0,wingR:0,upperWingL:0,upperWingR:0,htail:0,vtail:0};
    let anyStall = false;

    // Stored geometry measures x from the nose toward the tail, while the
    // flight body frame points +x forward. Convert longitudinal lever arms
    // before computing local velocity and the physical r × F moment.
    const surfaceControls=env?.aileronPanels?{...controls,roll:0}:controls;
    for (const s of surfaces) {
      const r = v3(mp.cgX-s.pos.x,s.pos.y-(mp.cgY||0),s.pos.z-(mp.cgZ||0));
      const vLocal = add(vAir, cross(st.omega, r));
      const adjusted=controlledSurface(s,surfaceControls,env?.linkageIncidence);
      const res = surfaceForce(adjusted, vLocal, rho);
      if(adjusted!==s)controlLoads[s.id]=res.lift-surfaceForce(s,vLocal,rho).lift;
      Fbody = add(Fbody, res.F);
      Mbody = add(Mbody, cross(r, res.F));
      liftSum += res.lift;
      dragSum += res.drag;
      if (res.stalled) anyStall = true;
    }

    // Replace only the local strip's neutral load; the existing whole-wing
    // load remains the baseline. Moments use each strip's own pressure centre.
    for(const panel of env?.aileronPanels??[]){
      const angle=env.aileronAngles[panel.side].surfaceDeg*panel.radiansPerDegree;
      if(!angle)continue;
      const s=panel.surface,r=v3(mp.cgX-s.pos.x,s.pos.y-(mp.cgY||0),s.pos.z-(mp.cgZ||0));
      const vLocal=add(vAir,cross(st.omega,r));
      const base=surfaceForce(s,vLocal,rho),deflected=surfaceForce({...s,incidence:s.incidence+angle},vLocal,rho);
      const force=sub(deflected.F,base.F),lift=deflected.lift-base.lift;
      Fbody=add(Fbody,force);
      Mbody=add(Mbody,cross(r,force));
      controlLoads[s.id]+=lift;
      liftSum+=lift;
      dragSum+=deflected.drag-base.drag;
      if(deflected.stalled)anyStall=true;
    }

    // Match the steady test's explicitly approximate strut and junction drag.
    // It acts at the CG, so it adds no invented pitch or roll torque.
    const bothPlanes=surfaces.some(s=>s.id==="upperWingL"||s.id==="upperWingR")&&
      surfaces.some(s=>s.id==="wingL"||s.id==="wingR");
    if(bothPlanes){
      const area=surfaces.filter(s=>s.kind==="wing").reduce((sum,s)=>sum+s.area,0);
      const junctionDrag=.5*rho*dot(vAir,vAir)*area*C.BIPLANE_JUNCTION_CD;
      Fbody=add(Fbody,mul(norm(vAir),-junctionDrag));
      dragSum+=junctionDrag;
    }

    // тяга
    let thrust = 0;
    if (m.prop.installed) {
      thrust=C.propThrust(m.prop,controls?.throttle)*(env?.thrustFraction??1);
      const rProp = v3(mp.cgX-m.prop.x, -(mp.cgY||0), -(mp.cgZ||0));
      Fbody = add(Fbody, v3(thrust, 0, 0));
      Mbody = add(Mbody, cross(rProp, v3(thrust, 0, 0)));
    }

    // вес (в осях тела)
    const gBody = qRotate({ w: st.q.w, x: -st.q.x, y: -st.q.y, z: -st.q.z }, v3(0, 0, -g * mp.total));
    Fbody = add(Fbody, gBody);

    // Демпфирование вращения. Это не «костыль», а модель аэродинамического
    // демпфирования: вращающаяся модель обдувается неравномерно, и момент
    // сопротивления растёт с угловой скоростью. Без него даже малое
    // возмущение раскачивает аппарат до кувырка (проверено расчётом:
    // при коэффициенте 1.9 модель уходила в тангаж −55° за 0.75 с).
    // Для учебной модели берём завышенное демпфирование — иначе полёт
    // нечитаем для школьника.
    const damp = 7.5;
    Mbody = add(Mbody, v3(
      -st.omega.x * mp.I.xx * damp,
      -st.omega.y * mp.I.yy * damp * 1.15,
      -st.omega.z * mp.I.zz * damp
    ));


    // Статическая устойчивость по тангажу: восстанавливающий момент,
    // если центр масс ушёл вперёд/назад относительно фокуса.
    // Фокус учебной схемы — 30 % САХ; запас устойчивости = (фокус − ЦМ).
    const lower = env?.wing || C.wingGeometry(m);
    const upper = m.upperWing?.installed ? (env?.upperWing || C.upperWingGeometry(m)) : null;
    const lowerArea = lower.installedArea || 0, upperArea = upper?.installedArea || 0;
    const area = lowerArea + upperArea;
    const mac = area > 0 ? (lowerArea*lower.mac + upperArea*(upper?.mac||0))/area : 0;
    const lowerFocus = m.fuselage.wingStation + m.wing.xOffset + .30*lower.mac;
    const upperFocus = upper ? m.fuselage.wingStation + m.upperWing.xOffset + .30*upper.mac : 0;
    const focusX = area > 0 ? (lowerArea*lowerFocus + upperArea*upperFocus)/area : lowerFocus;
    const staticMargin = (focusX - mp.cgX) / Math.max(mac, 1e-6); // доля САХ
    // Демпфирование по углу атаки (производная Cm_q + Cm_α·dα/dt).
    // Без него модель входит в длиннопериодное колебание — фугоид
    // с размахом в несколько метров, который на экране выглядит как
    // «самолёт качается сам по себе». Реально фугоид есть, но он должен
    // быть хорошо задемпфирован.
    const alphaNow = Math.atan2(-vAir.z, Math.max(vAir.x, 0.5));
    if (st._alphaPrev === undefined) st._alphaPrev = alphaNow;
    const alphaRate = (alphaNow - st._alphaPrev) / Math.max(dt, 1e-6);
    st._alphaPrev = alphaNow;
    const qA = 0.5 * rho * (vAir.x * vAir.x + vAir.z * vAir.z);
    // In this quaternion convention positive body-y moment lowers the nose.
    // A rising angle of attack therefore requires a positive restoring moment.
    const cmQ = 6.5 * Math.max(0, Math.min(0.4, (m.fuselage.length - mp.cgX) / m.fuselage.length));
    Mbody = add(Mbody, v3(0, qA * area * mac * cmQ * alphaRate * dt * 12, 0));
    const alphaBody = Math.atan2(-vAir.z, Math.max(vAir.x, 0.5));
    const qDyn = 0.5 * rho * (vAir.x * vAir.x + vAir.z * vAir.z);
    // Момент = q·S·c·Cm; положительный α при положительном запасе
    // устойчивости должен опускать нос (плюс вклад оперения уже в силах).
    const cmAlpha = 1.15 * Math.max(0, Math.min(0.35, staticMargin)) * 4;
    const momentPitch = qDyn * area * mac * cmAlpha * alphaBody;
    Mbody = add(Mbody, v3(0, momentPitch, 0));

    // ускорения
    const Fworld = qRotate(st.q, Fbody);
    const acc = mul(Fworld, 1 / mp.total);

    const Iw = v3(mp.I.xx * st.omega.x, mp.I.yy * st.omega.y, mp.I.zz * st.omega.z);
    const gyro = cross(st.omega, Iw);
    const angAcc = v3(
      (Mbody.x - gyro.x) / mp.I.xx,
      (Mbody.y - gyro.y) / mp.I.yy,
      (Mbody.z - gyro.z) / mp.I.zz
    );

    // интегрирование
    st.vel = add(st.vel, mul(acc, dt));
    st.pos = add(st.pos, mul(st.vel, dt));
    st.omega = add(st.omega, mul(angAcc, dt));

    const dq = qMul(st.q, { w: 0, x: st.omega.x * 0.5 * dt, y: st.omega.y * 0.5 * dt, z: st.omega.z * 0.5 * dt });
    st.q = qNorm({ w: st.q.w + dq.w, x: st.q.x + dq.x, y: st.q.y + dq.y, z: st.q.z + dq.z });
    st.t += dt;

    return {
      lift: liftSum, drag: dragSum, thrust, controlLoads,
      stall: anyStall,
      speed: len(vAir),
      aoa: Math.atan2(-vAir.z, Math.max(vAir.x, 1e-6)) * R2D,
      beta: Math.atan2(vAir.y, Math.max(vAir.x, 1e-6)) * R2D,
      grounded: st.pos.z <= 0
    };
  }

  /* ---------------- запись полёта ---------------- */
  /**
   * Предел шага интегрирования. Схема явная (Эйлер), и при шаге крупнее
   * 1/240 с она теряет устойчивость: при 1/120 модель уже кувыркалась
   * через хвост, при 1/60 скорость улетала до 200 м/с за секунду.
   * Поэтому любой запрошенный dt дробим на подшаги — результат перестаёт
   * зависеть от того, какой шаг передал вызывающий.
   */
  const DT_MAX = 1 / 240;

  function flightIssue(model) {
    return C.hasFuselage(model) ? "" : "Расчёт полёта для сборки с нуля пока недоступен.";
  }

  function simulate(m, opts) {
    const issue = flightIssue(m);
    if (issue) throw Error(issue);
    const o = opts || {};
    const mp = C.massProps(m);
    const surfaces = buildSurfaces(m);
    let st = initialState(o);
    const dtReq = o.dt || DT_MAX;
    const sub = Math.max(1, Math.ceil(dtReq / DT_MAX - 1e-9));
    const dt = dtReq / sub;
    const duration = o.duration || 12;
    const controls = o.controls || { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
    const env = {...(o.env || { rho: RHO0, gravity: G0, wind: v3(0, 0, 0) })};
    env.wing ||= C.wingGeometry(m);
    if(m.upperWing?.installed) env.upperWing ||= C.upperWingGeometry(m);
    const sampleEvery = Math.max(1, Math.round(1 / (dtReq * 25)));

    const log = [];
    let last = null;
    let grounded = false, crashed = false, landed = false;
    let maxAlt = st.pos.z;
    let maxSpeed = 0;
    const steps = Math.round(duration / dtReq);

    for (let i = 0; i < steps; i++) {
      for (let k = 0; k < sub; k++) {
        last = step(m, mp, surfaces, st, controls, dt, env);
        maxAlt = Math.max(maxAlt, st.pos.z);
        maxSpeed = Math.max(maxSpeed, last.speed);
        if (st.pos.z <= 0) break;
      }

      if (st.pos.z <= 0) {
        grounded = true;
        crashed = last.speed > 6.5;
        landed = !crashed;
        st.pos.z = 0;
        log.push(sample(st, last));
        break;
      }
      if (i % sampleEvery === 0) log.push(sample(st, last));
    }

    return {
      log, final: st, grounded, landed, crashed, maxAlt, maxSpeed,
      flightTime: st.t,
      distance: Math.hypot(st.pos.x, st.pos.y),
      landingSpeed: last ? last.speed : 0,
      stallSeen: log.some((l) => l.stall)
    };
  }

  function sample(st, last) {
    const e = qToEuler(st.q);
    return {
      t: st.t,
      x: st.pos.x, y: st.pos.y, z: Math.max(0, st.pos.z),
      v: last ? last.speed : 0,
      vz: st.vel.z,
      aoa: last ? last.aoa : 0,
      roll: e.roll * R2D, pitch: e.pitch * R2D, yaw: e.yaw * R2D,
      lift: last ? last.lift : 0,
      drag: last ? last.drag : 0,
      stall: last ? last.stall : false
    };
  }

  root.VZ.physics = {
    v3, add, sub, mul, dot, cross, len, norm,
    qIdentity, qMul, qNorm, qRotate, qFromEuler, qToEuler,
    buildSurfaces, surfaceForce, controlledSurface, initialState, step, simulate, flightIssue
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
