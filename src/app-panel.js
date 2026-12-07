/* ВЗЛЁТ LAB · АЭРОДИНАМИКА ПРОФИЛЯ
   Панельный метод Hess–Smith для реальной геометрии профиля плюс
   интегральный пограничный слой (Твейтс → Майкель → турбулентный участок).

   Что считается честно:
   • безвихревое обтекание панелями с постоянной интенсивностью источников
     и общим вихрем, условие Кутты–Жуковского на задней кромке;
   • давление Cp в каждой панели, подъёмная сила и момент — интегрированием
     давления по контуру;
   • сопротивление — по дефекту импульса в пограничном слое (формула
     Скуайра–Янга), с переходом ламинарного слоя в турбулентный по критерию
     Майкеля и признаком отрыва по параметру Твейтса.

   Что не считается: вязкое взаимодействие, сжимаемость, трёхмерные эффекты
   на самом профиле. За срывом профиля работает эмпирическое продолжение
   Витерны — оно помечено в результате полем `empirical`.

   Соглашения: хорда = 1, скорость набегающего потока = 1. Угол атаки
   отсчитывается от хорды, положительный — на нос. */
(function (root) {
  "use strict";
  const VZ = (root.VZ = root.VZ || {});

  const D2R = Math.PI / 180;
  const EPS = 1e-12;

  /* ---------------------------------------------------------------- */
  /* Геометрия профиля                                                */
  /* ---------------------------------------------------------------- */

  // NACA 4 цифры: m — изгиб, p — положение максимума изгиба, t — толщина.
  function naca4(code, stations) {
    const m = Number(code[0]) / 100;
    const p = Math.max(0.05, Number(code[1]) / 10);
    const t = Number(code.slice(2)) / 100;
    const n = stations || 60;
    const closed = -0.1036; // закрытая задняя кромка
    const yt = (x) =>
      5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 + closed * x ** 4);
    const yc = (x) => (x < p ? (m / (p * p)) * (2 * p * x - x * x) : (m / (1 - p) ** 2) * (1 - 2 * p + 2 * p * x - x * x));
    const dyc = (x) => (x < p ? (2 * m) / (p * p) * (p - x) : (2 * m) / (1 - p) ** 2 * (p - x));

    const loop = [];
    for (let i = 0; i <= n; i++) {
      const x = 0.5 * (1 + Math.cos((Math.PI * i) / n));
      const th = Math.atan(dyc(x));
      loop.push([x - yt(x) * Math.sin(th), yc(x) + yt(x) * Math.cos(th)]);
    }
    for (let i = 1; i <= n; i++) {
      const x = 0.5 * (1 - Math.cos((Math.PI * i) / n));
      const th = Math.atan(dyc(x));
      loop.push([x + yt(x) * Math.sin(th), yc(x) - yt(x) * Math.cos(th)]);
    }
    return loop.map(([x, y]) => [Math.round(x * 1e6) / 1e6, Math.round(y * 1e6) / 1e6]);
  }

  const NACA_BY_PRESET = {
    flat: "0009",
    classic: "0012",
    cambered: "2412",
    laminar: "4412",
  };

  function library() {
    return (VZ.airfoilLibrary && VZ.airfoilLibrary.foils) || {};
  }

  // Контур по идентификатору: профиль из библиотеки, учебный пресет или NACA.
  function loop(id) {
    const lib = library();
    if (lib[id]) return lib[id].loop;
    if (NACA_BY_PRESET[id]) return naca4(NACA_BY_PRESET[id]);
    if (/^naca\d{4}$/i.test(id)) return naca4(id.slice(4));
    return naca4("0012");
  }

  function meta(id) {
    const lib = library();
    if (lib[id]) return lib[id];
    const code = NACA_BY_PRESET[id];
    if (code) {
      const t = Number(code.slice(2)) / 100, m = Number(code[0]) / 100;
      return { id, name: "NACA " + code, kind: "учебный", thickness: t, camber: m, note: "Сгенерирован по формуле NACA 4 цифр." };
    }
    return { id, name: id, kind: "профиль", thickness: 0.12, camber: 0.02, note: "" };
  }

  // Единый закрытый контур против часовой стрелки, кромки сведены в точку.
  function normalize(raw) {
    let pts = raw.map((p) => [p[0], p[1]]);
    // Задняя кромка может быть «тупой»: сводим две точки в середину.
    if (Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) > 1e-9) {
      const mid = [(pts[0][0] + pts[pts.length - 1][0]) / 2, (pts[0][1] + pts[pts.length - 1][1]) / 2];
      pts[0] = mid.slice();
      pts[pts.length - 1] = mid.slice();
      pts = pts.slice(0, -1); // замкнём при сборке панелей
    } else {
      pts = pts.slice(0, -1);
    }
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    if (area < 0) pts.reverse();
    return pts;
  }

  /* ---------------------------------------------------------------- */
  /* Панельный метод                                                  */
  /* ---------------------------------------------------------------- */

  // Влияние панели j в точке P: локальные координаты вдоль/поперёк панели.
  function panelVectors(P, A, B) {
    const dx = B[0] - A[0], dy = B[1] - A[1];
    const L = Math.hypot(dx, dy) || EPS;
    const tx = dx / L, ty = dy / L;
    const nx = -ty, ny = tx; // левая нормаль — локальная ось Y
    const rx = P[0] - A[0], ry = P[1] - A[1];
    return { L, tx, ty, nx, ny, X: rx * tx + ry * ty, Y: rx * nx + ry * ny };
  }

  // Скорость от единичного источника (sigma=1) и единичного вихря (gamma=1),
  // заданных на панели, в точке P. Возвращает глобальные компоненты.
  //
  // self=true — точка лежит на самой панели (середина). Формулы с логарифмом
  // в этой точке дают предел со стороны левой нормали, то есть изнутри тела.
  // Физическая поверхностная скорость — предел снаружи: источник даёт +1/2
  // по внешней нормали, вихрь +1/2 по касательной.
  function influence(P, A, B, self) {
    const dx = B[0] - A[0], dy = B[1] - A[1];
    const L = Math.hypot(dx, dy) || 1e-9;
    const tx = dx / L, ty = dy / L;
    if (self) {
      return {
        su: 0.5 * ty, sv: -0.5 * tx, // внешняя нормаль панели
        vu: 0.5 * tx, vv: 0.5 * ty,  // касательная
      };
    }
    const { nx, ny, X, Y } = panelVectors(P, A, B);
    const rA2 = X * X + Y * Y;
    const rB2 = (X - L) * (X - L) + Y * Y;
    const ln = 0.5 * Math.log((rA2 + EPS) / (rB2 + EPS)); // ln(rA/rB)
    const thA = Math.atan2(Y, X);
    const thB = Math.atan2(Y, X - L);
    const dth = thA - thB;
    const k = 1 / (2 * Math.PI);
    // источник
    const us = k * ln, vs = k * (thB - thA);
    // вихрь (поворот на -90°)
    const uv = k * dth, vv = k * ln;
    return {
      su: us * tx + vs * nx, sv: us * ty + vs * ny,
      vu: uv * tx + vv * nx, vv: uv * ty + vv * ny,
    };
  }

  function gauss(A, b) {
    const n = b.length;
    const M = A.map((row, i) => Array.from(row).concat([b[i]]));
    for (let col = 0; col < n; col++) {
      let piv = col;
      for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      if (Math.abs(M[piv][col]) < 1e-13) continue;
      if (piv !== col) { const t = M[piv]; M[piv] = M[col]; M[col] = t; }
      const d = M[col][col];
      for (let c = col; c <= n; c++) M[col][c] /= d;
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const f = M[r][col];
        if (!f) continue;
        for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
      }
    }
    return M.map((row) => row[n]);
  }

  // Решение для одного угла атаки. alpha в градусах.
  function solve(rawLoop, alphaDeg) {
    const pts = normalize(rawLoop);
    const N = pts.length;
    const a = (alphaDeg || 0) * D2R;
    const Ux = Math.cos(a), Uy = Math.sin(a);

    const panels = [];
    for (let i = 0; i < N; i++) {
      const A = pts[i], B = pts[(i + 1) % N];
      const dx = B[0] - A[0], dy = B[1] - A[1];
      const L = Math.hypot(dx, dy) || EPS;
      const tx = dx / L, ty = dy / L;
      panels.push({
        A, B, L, tx, ty, nx: ty, ny: -tx, // внешняя нормаль для обхода против часовой
        mx: (A[0] + B[0]) / 2, my: (A[1] + B[1]) / 2,
      });
    }

    // Матрица (N+1) x (N+1): N условий непротекания + условие Кутты.
    const size = N + 1;
    const M = [];
    for (let r = 0; r < size; r++) M.push(new Float64Array(size));
    const rhs = new Float64Array(size);

    for (let i = 0; i < N; i++) {
      const p = panels[i];
      for (let j = 0; j < N; j++) {
        const inf = influence([p.mx, p.my], panels[j].A, panels[j].B, j === i);
        M[i][j] = inf.su * p.nx + inf.sv * p.ny;
        M[i][N] += inf.vu * p.nx + inf.vv * p.ny;
      }
      rhs[i] = -(Ux * p.nx + Uy * p.ny);
    }

    // Кутта: касательная скорость на верхней панели у кромки равна
    // минус скорости на нижней панели у кромки. В столбце вихря должны
    // стоять вклады всех панелей: вихрь у нас один на весь контур.
    const p0 = panels[0], pN = panels[N - 1];
    for (let j = 0; j < N; j++) {
      const i0 = influence([p0.mx, p0.my], panels[j].A, panels[j].B, j === 0);
      const i1 = influence([pN.mx, pN.my], panels[j].A, panels[j].B, j === N - 1);
      M[N][j] =
        i0.su * p0.tx + i0.sv * p0.ty +
        i1.su * pN.tx + i1.sv * pN.ty;
      M[N][N] +=
        i0.vu * p0.tx + i0.vv * p0.ty +
        i1.vu * pN.tx + i1.vv * pN.ty;
    }
    rhs[N] = -(Ux * p0.tx + Uy * p0.ty) - (Ux * pN.tx + Uy * pN.ty);

    const sol = gauss(M, rhs);
    const sigma = sol.slice(0, N);
    const gamma = sol[N];

    let cl = 0, cm = 0;
    const cp = new Float64Array(N);
    const vt = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const p = panels[i];
      let u = Ux, v = Uy;
      for (let j = 0; j < N; j++) {
        const inf = influence([p.mx, p.my], panels[j].A, panels[j].B, j === i);
        u += inf.su * sigma[j] + inf.vu * gamma;
        v += inf.sv * sigma[j] + inf.vv * gamma;
      }
      const vtangent = u * p.tx + v * p.ty;
      vt[i] = vtangent;
      // На поверхности скорость касательна: нормальную составляющую даёт
      // скачок источника на собственной панели, а не физический поток.
      cp[i] = 1 - vtangent * vtangent;
      // Интегрирование давления: сила = -∮ Cp n ds.
      cl += -cp[i] * p.ny * p.L;
      cm += cp[i] * ((p.mx - 0.25) * p.ny - p.my * p.nx) * p.L;
    }

    // Точка торможения: панель с минимальной скоростью.
    let stag = 0;
    for (let i = 1; i < N; i++) if (Math.abs(vt[i]) < Math.abs(vt[stag])) stag = i;

    return {
      loop: pts, panels, sigma, gamma, vt, cp, cl, cm, alpha: alphaDeg || 0,
      stagnation: stag,
      cpMin: Math.min(...cp),
      cpMax: Math.max(...cp),
    };
  }

  // Скорость в точке поля (для линий тока и окраски).
  function velocity(sol, x, y) {
    const a = sol.alpha * D2R;
    let u = Math.cos(a), v = Math.sin(a);
    const { panels, sigma, gamma } = sol;
    for (let j = 0; j < panels.length; j++) {
      const inf = influence([x, y], panels[j].A, panels[j].B);
      u += inf.su * sigma[j] + inf.vu * gamma;
      v += inf.sv * sigma[j] + inf.vv * gamma;
    }
    return { u, v };
  }

  function inside(sol, x, y) {
    const pts = sol.loop;
    let hit = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  }

  /* ---------------------------------------------------------------- */
  /* Пограничный слой                                                 */
  /* ---------------------------------------------------------------- */

  function shapeFactor(lambda) {
    if (lambda >= 0) return 2.61 - 3.75 * lambda + 5.24 * lambda * lambda;
    return 2.088 + 0.0731 / (lambda + 0.14);
  }

  function skinFriction(lambda) {
    // Функция трения Твейтса l(λ): Cf = 2ν·l(λ)/(Ve·θ).
    return lambda >= 0
      ? 0.22 + 1.402 * lambda + 0.018 * lambda * lambda / (lambda + 0.107)
      : 0.22 + 1.57 * (-lambda) - 1.8 * lambda * lambda;
  }

  // Один борт профиля: от точки торможения до задней кромки.
  function march(sol, chain, opts) {
    const { U, chord, nu } = opts;
    const out = { points: [], theta: 0, H: 1, Ve: 0, xSep: null, xTr: null, turbulent: false };
    let s = 0;
    let integral = 0; // ∫ Ve^5 ds
    let theta2 = 0;
    let prevS = 0, prevVe = 0;
    let theta = 0, H = 2.6;
    let turbulent = false;
    let trX = null, sepX = null;
    const rows = [];

    for (let k = 0; k < chain.length; k++) {
      const p = sol.panels[chain[k]];
      const ds = p.L;
      const sMid = s + ds / 2;
      const Ve = Math.max(Math.abs(sol.vt[chain[k]]), 1e-4);
      if (k === 0) {
        integral += Math.pow(Ve, 5) * ds; // от точки торможения
        theta2 = (0.45 * nu * integral) / Math.pow(Ve, 6);
      } else {
        const dIn = Math.pow(Ve, 5) * ds;
        integral += dIn;
        theta2 = (0.45 * nu * integral) / Math.pow(Ve, 6);
      }
      const dVe = k === 0 ? 0 : (Ve - prevVe) / Math.max(sMid - prevS, EPS);
      const lambda = (theta2 / nu) * dVe;

      if (!turbulent) {
        theta = Math.sqrt(Math.max(theta2, 1e-16));
        H = Math.min(4.5, Math.max(1.1, shapeFactor(lambda)));
        const ReX = (U * sMid) / nu;
        const ReTheta = (Ve * theta) / nu;
        const michel = 1.174 * Math.pow(1 + 22400 / Math.max(ReX, 1), 0.46);
        if (ReTheta > michel && sMid > 0.02) {
          turbulent = true;
          trX = p.mx;
        }
        if (lambda < -0.09 && sMid > 0.02) {
          sepX = p.mx;
        }
      } else {
        // Турбулентный участок: dθ/dx = Cf/2, Cf по плоской пластине.
        const ReX = Math.max((U * sMid) / nu, 1e3);
        const cf = 0.0592 * Math.pow(ReX, -0.2);
        if (k === 0) theta = Math.max(theta, 1e-5);
        theta = Math.max(theta + (cf / 2) * ds, 1e-5);
        H = 1.35 + 0.35 * Math.exp(-0.2 * (sMid / Math.max(chord, EPS)) * 10);
      }

      rows.push({ x: p.mx, y: p.my, Ve, theta, H, lambda, s: sMid });
      prevS = sMid;
      prevVe = Ve;
      s += ds;
    }

    const last = rows[rows.length - 1];
    out.points = rows;
    out.theta = last ? last.theta : 0;
    out.H = last ? last.H : 1;
    out.Ve = last ? last.Ve : 0;
    out.xSep = sepX;
    out.xTr = trX;
    out.turbulent = turbulent;
    out.sepX = sepX;
    return out;
  }

  // Сопротивление по Скуайру–Янгу: Cd = 2θ_te (Ve/U)^((H+5)/2) на каждом борту.
  function drag(sol, opts) {
    const o = Object.assign({ U: 1, chord: 1, nu: 1.5e-5, speed: 10 }, opts);
    const U = o.U || 1;
    const chord = o.chord || 1;
    const nu = o.nu || 1.5e-5;
    const Re = (U * chord) / nu;
    const N = sol.panels.length;
    const stag = sol.stagnation;

    // Цепочки панелей от точки торможения к задней кромке по двум бортам.
    const chainA = [], chainB = [];
    for (let k = stag; k < N; k++) chainA.push(k);
    for (let k = stag; k >= 0; k--) chainB.push(k);

    const sideA = march(sol, chainA, { U, chord, nu });
    const sideB = march(sol, chainB, { U, chord, nu });

    let cd = 0;
    for (const side of [sideA, sideB]) {
      if (!side.theta) continue;
      cd += 2 * side.theta * Math.pow(side.Ve / U, (side.H + 5) / 2);
    }
    // Пол шероховатости: интегральный метод не знает про стыки, швы и
    // шероховатость обшивки учебной модели.
    const floor = 0.0038;
    const cdRaw = cd;
    cd = Math.max(cd, floor);

    const sepX = Math.min(
      sideA.xSep == null ? 1 : sideA.xSep,
      sideB.xSep == null ? 1 : sideB.xSep
    );
    const trX = Math.min(
      sideA.xTr == null ? 1 : sideA.xTr,
      sideB.xTr == null ? 1 : sideB.xTr
    );

    return {
      cd, cdRaw, Re, floor,
      xSep: sepX, xTr: trX,
      separated: sepX < 0.9,
      sides: { upper: sideA, lower: sideB },
    };
  }

  /* ---------------------------------------------------------------- */
  /* Поляра                                                           */
  /* ---------------------------------------------------------------- */

  const polarCache = new Map();

  function polar(id, opts) {
    const o = Object.assign({ re: 1e5, from: -8, to: 20, step: 1, chord: 0.12 }, opts);
    const key = id + "|" + Math.round(o.re) + "|" + o.from + "|" + o.to + "|" + o.step;
    if (polarCache.has(key)) return polarCache.get(key);

    const loopPts = loop(id);
    const rows = [];
    for (let a = o.from; a <= o.to + 1e-9; a += o.step) {
      const s = solve(loopPts, a);
      const d = drag(s, { U: 1, chord: 1, nu: 1 / o.re });
      rows.push({
        alpha: a, cl: s.cl, cd: d.cd, cm: s.cm,
        cpMin: s.cpMin, xTr: d.xTr, xSep: d.xSep,
        separated: d.separated, empirical: false,
      });
    }

    // Срыв: первая точка, где отрыв дошёл до середины хорды.
    let stallIdx = -1;
    const positive = rows.filter((r) => r.alpha >= 0);
    for (let i = 1; i < positive.length; i++) {
      if (positive[i].xSep < 0.55) { stallIdx = rows.indexOf(positive[i]); break; }
    }
    if (stallIdx < 0) {
      // если отрыв не поймали — по максимуму подъёмной силы
      let best = 0;
      positive.forEach((r) => { if (r.cl > best) { best = r.cl; stallIdx = rows.indexOf(r); } });
    }
    const stall = stallIdx >= 0 ? rows[stallIdx] : rows[rows.length - 1];
    const stallAlpha = stall.alpha;
    const clMax = Math.max(...rows.filter((r) => r.alpha <= stallAlpha + 0.01).map((r) => r.cl), 0);

    // За срывом — Витерна: продолжение, согласованное со срывной точкой.
    const vit = (alpha) => {
      const as = stallAlpha * D2R, aNew = alpha * D2R;
      const cdMax = 1.11;
      const A1 = cdMax / 2;
      const A2 = ((stall.cl > 0 ? stall.cl : clMax) - cdMax * Math.sin(as) * Math.cos(as)) * Math.sin(as) / Math.max(Math.cos(as) ** 2, 0.05);
      const B1 = cdMax;
      const B2 = (stall.cd - cdMax * Math.sin(as) ** 2) / Math.max(Math.cos(as), 0.05);
      return {
        cl: A1 * Math.sin(2 * aNew) + A2 * Math.cos(aNew) ** 2 / Math.max(Math.sin(aNew), 1e-3),
        cd: B1 * Math.sin(aNew) ** 2 + B2 * Math.cos(aNew),
      };
    };

    for (const r of rows) {
      if (r.alpha > stallAlpha + 0.01) {
        const v = vit(r.alpha);
        r.cl = v.cl;
        r.cd = Math.max(v.cd, 0.05);
        r.empirical = true;
        r.separated = true;
      }
    }

    // Производные в линейной зоне: по МНК на участке около нуля.
    const lin = rows.filter((r) => Math.abs(r.alpha) <= Math.min(6, Math.abs(stallAlpha)));
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const r of lin) { sx += r.alpha; sy += r.cl; sxx += r.alpha * r.alpha; sxy += r.alpha * r.cl; }
    const n = lin.length || 1;
    const slope = (n * sxy - sx * sy) / Math.max(n * sxx - sx * sx, 1e-9);
    const cl0 = (sy - slope * sx) / n;

    const result = {
      id, rows, stallAlpha, clMax, cl0, clSlope: slope,
      cm0: rows.find((r) => Math.abs(r.alpha) < 0.01)?.cm ?? 0,
      cdMin: Math.min(...rows.filter((r) => !r.empirical).map((r) => r.cd)),
      ldMax: Math.max(...rows.filter((r) => !r.empirical).map((r) => r.cl / r.cd)),
      ldMaxAlpha: 0,
      re: o.re,
    };
    result.ldMaxAlpha = rows.reduce((best, r) =>
      (!r.empirical && r.cl > 0 && r.cl / r.cd > best.ld) ? { ld: r.cl / r.cd, alpha: r.alpha } : best,
      { ld: 0, alpha: 0 }).alpha;

    polarCache.set(key, result);
    return result;
  }

  function clearCache() { polarCache.clear(); }

  /* ---------------------------------------------------------------- */
  /* Регистрация профилей библиотеки в таблице ядра                    */
  /* ---------------------------------------------------------------- */

  // Профили из библиотеки становятся доступны всему приложению: у них
  // коэффициенты не выдуманы, а сняты с посчитанной поляры.
  function register() {
    const core = VZ.core;
    if (!core || !core.AIRFOILS) return 0;
    let added = 0;
    for (const id of Object.keys(library())) {
      if (core.AIRFOILS[id]) continue;
      const m = meta(id);
      const p = polar(id, { re: 1.2e5, from: -10, to: 20, step: 1 });
      core.AIRFOILS[id] = {
        id,
        name: m.name,
        cl0: p.cl0,
        clSlope: p.clSlope,
        clMax: p.clMax,
        cd0: p.cdMin,
        stall: p.stallAlpha * D2R,
        camber: m.camber,
        cm0: p.cm0,
        note: m.note || (m.kind + ", координаты UIUC"),
        library: true,
      };
      added++;
    }
    return added;
  }

  VZ.panel = {
    naca4, loop, meta, library, normalize, solve, velocity, inside,
    drag, polar, clearCache, register, shapeFactor,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
