/**
 * Проверка полёта: кватернионы, устойчивость счёта, физический смысл.
 *
 * Тесты гоняют настоящее ядро полёта из src/app-physics.js в Node.
 * Проверяются связи величин (во сколько раз вырастет скорость сваливания
 * при росте нагрузки на крыло), а не конкретные «эталонные» числа полёта:
 * иначе любая законная правка аэродинамики ломала бы тест.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load.cjs");

const { VZ } = loadModules(["app-planform", "app-core", "app-physics"]);
const C = VZ.core;
const P = VZ.physics;

const D2R = Math.PI / 180;

test("на симметричном крыле сила меняет знак вместе с углом атаки", () => {
  const wing=P.buildSurfaces(C.defaultModel())[0];
  const s={...wing,incidence:0,airfoil:"classic"};
  const above=P.surfaceForce(s,P.v3(10,0,-1),C.RHO0);
  const below=P.surfaceForce(s,P.v3(10,0,1),C.RHO0);
  assert(above.F.z>0 && below.F.z<0);
  assert(Math.abs(above.F.z+below.F.z)<1e-9);
});

test("физика объявила публичный API", () => {
  for (const key of ["v3", "qIdentity", "qMul", "qRotate", "simulate", "buildSurfaces"]) {
    assert.ok(P && P[key], "нет VZ.physics." + key);
  }
});

test("кватернионы: +90° рыскания ведёт нос влево (y < 0), как на приборе", () => {
  // Оси тела левые (x вперёд, y вправо, z вверх), поэтому положительное
  // рыскание уводит нос влево — в сторону −y. Это соглашение приложения,
  // и оно проверяется здесь, чтобы его не перевернули молча.
  const q = P.qFromEuler(0, 0, Math.PI / 2);
  const r = P.qRotate(q, P.v3(1, 0, 0));
  assert.ok(Math.abs(r.x) < 1e-9, "x = " + r.x);
  assert.ok(Math.abs(r.y + 1) < 1e-9, "y = " + r.y);
  assert.ok(Math.abs(r.z) < 1e-9, "z = " + r.z);
});

test("кватернионы: +90° тангажа поднимает нос (z > 0)", () => {
  const q = P.qFromEuler(0, Math.PI / 2, 0);
  const r = P.qRotate(q, P.v3(1, 0, 0));
  assert.ok(r.z > 0.99, "нос не поднялся: z = " + r.z);
});

test("кватернионы: 360° — то же вращение, что и 0°", () => {
  const v = P.v3(3, -2, 5);
  const a = P.qRotate(P.qFromEuler(0.3, 2 * Math.PI, -0.7), v);
  const b = P.qRotate(P.qFromEuler(0.3, 0, -0.7), v);
  assert.ok(Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9 && Math.abs(a.z - b.z) < 1e-9);
});

test("произведение кватернионов сохраняет длину единичного", () => {
  const a = P.qFromEuler(0.2, 0.4, -0.1);
  const b = P.qFromEuler(-0.5, 0.1, 0.9);
  const c = P.qNorm(P.qMul(a, b));
  const len = Math.hypot(c.w, c.x, c.y, c.z);
  assert.ok(Math.abs(len - 1) < 1e-9, "длина произведения " + len);
});

test("нормаль к плоскости крыла: нулевой размах не даёт NaN", () => {
  const m = C.defaultModel();
  m.wing.span = 0.02; // вырожденное, но ещё допустимое крыло
  const surfaces = P.buildSurfaces(m);
  for (const s of surfaces) {
    for (const key of ["n", "c"]) {
      const v = s[key];
      if (!v) continue;
      assert.ok(
        Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z),
        "NaN в поверхности " + (s.name || s.id) + "." + key
      );
    }
  }
});

test("планирование: модель летит, теряет высоту, не падает мгновенно", () => {
  const m = C.defaultModel();
  // A hand-launched glider can trade speed for a short initial climb. Over
  // twelve seconds it must spend that kinetic energy and descend.
  const r = P.simulate(m, { alt: 30, speed: 10, duration: 12 });

  assert.ok(r.log.length > 10, "журнал полёта почти пуст: " + r.log.length + " точек");
  assert.ok(r.flightTime > 3, "полёт оборвался через " + r.flightTime.toFixed(2) + " с");
  assert.ok(r.maxSpeed > 5 && r.maxSpeed < 40, "макс. скорость " + r.maxSpeed.toFixed(1) + " м/с");

  const first = r.log[0];
  const last = r.log[r.log.length - 1];
  assert.ok(last.z < first.z, "высота не убывает при планировании");
  assert.ok(last.x > first.x, "модель не продвигается вперёд");
});

test("в журнале полёта нет NaN ни в одной точке", () => {
  const m = C.defaultModel();
  const r = P.simulate(m, { alt: 25, speed: 9, duration: 10 });
  for (const p of r.log) {
    for (const key of ["t", "x", "y", "z", "v", "vz", "aoa", "roll", "pitch", "yaw", "lift", "drag"]) {
      assert.ok(Number.isFinite(p[key]), "NaN/Inf в " + key + " на t=" + p.t.toFixed(2));
    }
    assert.ok(p.z >= 0, "высота ниже земли: " + p.z);
  }
});

test("нагрузка на крыло: скорость сваливания растёт как корень из массы", () => {
  // Физический закон: Vсв ∝ √(m/S). Удвоение массы даёт рост в √2 раза,
  // если площадь крыла не меняется.
  const light = C.defaultModel();
  const heavy = C.defaultModel();
  heavy.ballast.mass = C.massProps(light).total; // балласт на всю массу — итого вдвое

  const s1 = C.steadyAero(light, 10, 4, C.RHO0);
  const s2 = C.steadyAero(heavy, 10, 4, C.RHO0);
  const ratio = s2.vStall / s1.vStall;

  assert.ok(ratio > 1.3 && ratio < 1.55, "отношение скоростей сваливания " + ratio.toFixed(3) + ", ожидалось ≈√2");
});

test("размах в два раза — индуктивное сопротивление падает", () => {
  const short = C.defaultModel();
  const long = C.defaultModel();
  long.wing.span = short.wing.span * 2;
  long.wing.area = short.wing.area; // та же площадь, больше удлинение

  const a = C.steadyAero(short, 10, 4, C.RHO0);
  const b = C.steadyAero(long, 10, 4, C.RHO0);
  assert.ok(b.cd < a.cd, "большее удлинение не снизило сопротивление");
  assert.ok(b.ldMax > a.ldMax, "качество не выросло с удлинением");
});

test("шаг физики устойчив: результат не зависит от запрошенного dt", () => {
  // Регрессия: явная схема при dt = 1/60 разлеталась до 200 м/с за секунду,
  // а при 1/120 модель кувыркалась. simulate() дробит шаг на подшаги.
  const m = C.defaultModel();
  const coarse = P.simulate(m, { alt: 20, speed: 10, duration: 4, dt: 1 / 60 });
  const fine = P.simulate(m, { alt: 20, speed: 10, duration: 4, dt: 1 / 480 });

  assert.equal(coarse.crashed, false, "крупный шаг уронил модель");
  assert.ok(coarse.maxSpeed < 40, "крупный шаг разогнал модель до " + coarse.maxSpeed.toFixed(0) + " м/с");

  // Сравниваем высоту на одном и том же времени полёта.
  const at = (r, t) => {
    let best = r.log[0];
    for (const p of r.log) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
    return best;
  };
  const a = at(coarse, 3);
  const b = at(fine, 3);
  const diff = Math.abs(a.z - b.z);
  assert.ok(diff < 1.0, "высота на 3 с расходится на " + diff.toFixed(2) + " м при разном dt");
});
