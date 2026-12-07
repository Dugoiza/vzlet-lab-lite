/**
 * Проверка ядра: единицы, геометрия, масса, аэродинамика.
 *
 * Принцип: проверяем физические инварианты, а не «магические» числа.
 * Если модель поменяется, тест не станет красным из-за другой константы —
 * он покраснеет, только если сломается сама связь величин.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load.cjs");

const { VZ } = loadModules(["app-planform", "app-core"]);
const C = VZ.core;

test("ядро объявило публичный API", () => {
  for (const key of ["U", "F", "AIRFOILS", "defaultModel", "wingGeometry", "massProps", "steadyAero"]) {
    assert.ok(C && C[key], "нет VZ.core." + key);
  }
});

test("переводы единиц обратимы", () => {
  const { U } = C;
  for (const mm of [0, 1, 250, 1500, 3750]) {
    assert.ok(Math.abs(U.mm(U.m(mm)) - mm) < 1e-9, "мм ↔ м ломается на " + mm);
  }
  for (const g of [0, 3, 189, 2400]) {
    assert.ok(Math.abs(U.kg(U.g(g)) - g) < 1e-9, "граммы ↔ кг ломаются на " + g);
  }
  for (const deg of [0, 30, 90, 180, -45]) {
    assert.ok(Math.abs(U.rad(U.deg(deg)) - deg) < 1e-9, "градусы ↔ радианы ломаются на " + deg);
  }
});

test("граница экрана: СИ → мм/г/градусы, а не наоборот", () => {
  // U.* переводит наружу, к человеку: 1 м → 1000 мм, 1 г → 0,001 кг.
  // Внутри по-прежнему СИ, и U.m/U.rad возвращают обратно.
  assert.equal(C.U.mm(1), 1000);
  assert.equal(C.U.kg(1), 0.001);
  assert.equal(C.U.deg(Math.PI / 2), 90);
  assert.ok(Math.abs(C.U.m(1) - 0.001) < 1e-12);
  assert.ok(Math.abs(C.U.rad(90) - Math.PI / 2) < 1e-12);
});

test("геометрия крыла согласована: площадь, удлинение, САХ", () => {
  const m = C.defaultModel();
  const g = C.wingGeometry(m);
  const w = m.wing;

  const expectedArea = ((w.rootChord + w.tipChord) / 2) * w.span;
  assert.ok(Math.abs(g.area - expectedArea) < 1e-9, "площадь расходится с трапецией");

  // AR = b²/S — определение удлинения, проверяется независимо от кода.
  assert.ok(Math.abs(g.ar - (w.span * w.span) / g.area) < 1e-9, "удлинение не b²/S");

  assert.ok(g.mac > w.tipChord && g.mac < w.rootChord, "САХ вне диапазона хорд");
  assert.ok(Math.abs(g.half - w.span / 2) < 1e-12, "полуразмах");
});

test("массовые характеристики положительны и конечны", () => {
  const m = C.defaultModel();
  const mp = C.massProps(m);

  assert.ok(Number.isFinite(mp.total) && mp.total > 0, "масса модели не посчитана");
  assert.ok(mp.total > 0.05 && mp.total < 2, "масса " + mp.total.toFixed(2) + " кг неправдоподобна");
  assert.ok(Number.isFinite(mp.cgX), "центр масс не посчитан");
  assert.ok(Number.isFinite(mp.cgPctMac), "центровка в % САХ не посчитана");
  assert.ok(mp.cgPctMac > -20 && mp.cgPctMac < 60, "центровка " + mp.cgPctMac.toFixed(1) + "% САХ вне реального диапазона");

  for (const axis of ["xx", "yy", "zz"]) {
    assert.ok(Number.isFinite(mp.I[axis]) && mp.I[axis] > 0, "момент инерции I" + axis + " не положителен");
  }
  // Главные моменты инерции удовлетворяют неравенству треугольника.
  assert.ok(mp.I.xx + mp.I.yy >= mp.I.zz - 1e-12, "Ixx+Iyy < Izz — тензор инерции невозможен");
  assert.ok(mp.I.yy + mp.I.zz >= mp.I.xx - 1e-12, "Iyy+Izz < Ixx — тензор инерции невозможен");
  assert.ok(mp.I.zz + mp.I.xx >= mp.I.yy - 1e-12, "Izz+Ixx < Iyy — тензор инерции невозможен");
});

test("аэродинамика: CL растёт на малых углах, качества реалистичны", () => {
  const m = C.defaultModel();
  const v = 10;

  const a0 = C.steadyAero(m, v, 0, C.RHO0);
  const a4 = C.steadyAero(m, v, 4, C.RHO0);
  assert.ok(a4.cl > a0.cl, "CL не растёт с углом атаки");

  const s = C.steadyAero(m, v, 4, C.RHO0);
  assert.ok(s.lift > 0, "подъёмная сила не положительна");
  assert.ok(s.drag > 0, "сопротивление не положительно");
  assert.ok(s.ldMax > 5 && s.ldMax < 60, "макс. качество " + s.ldMax.toFixed(1) + " вне реального диапазона");
  assert.ok(s.vStall > 2 && s.vStall < 20, "скорость сваливания " + s.vStall.toFixed(1) + " м/с неправдоподобна");
  assert.ok(Math.abs(s.weight - C.massProps(m).total * C.G0) < 1e-6, "вес не равен m·g");
});

test("на всём диапазоне углов нет NaN и разрывов", () => {
  const m = C.defaultModel();
  for (let alpha = -8; alpha <= 24; alpha += 0.5) {
    for (const v of [4, 8, 12, 20]) {
      const s = C.steadyAero(m, v, alpha, C.RHO0);
      for (const key of ["cl", "cd", "lift", "drag", "ld"]) {
        assert.ok(Number.isFinite(s[key]), "NaN в " + key + " при α=" + alpha + ", v=" + v);
      }
      assert.ok(s.cd > 0, "отрицательное сопротивление при α=" + alpha);
    }
  }
});

test("срыв наступает выше критического угла, а не раньше", () => {
  const m = C.defaultModel();
  const low = C.steadyAero(m, 10, 2, C.RHO0);
  const high = C.steadyAero(m, 10, 22, C.RHO0);
  assert.equal(low.stalled, false, "срыв на 2°");
  assert.equal(high.stalled, true, "нет срыва на 22°");
});

test("форматирование: одна запятая, без NaN на экране", () => {
  const { F } = C;
  assert.equal(F.d1(1.25), "1,3");
  assert.equal(F.int(1234).replace(/\s/g, " "), "1 234");
  for (const bad of [NaN, Infinity, -Infinity, undefined, null]) {
    const out = F.d1(bad);
    assert.ok(typeof out === "string" && out.length > 0, "пустой вывод для " + String(bad));
    assert.ok(!/NaN|Infinity|undefined|null/.test(out), "на экран просочилось " + out);
  }
});
