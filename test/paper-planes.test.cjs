/**
 * Проверка раздела «Бумажные самолёты»: каталог моделей, развёртки А4 1:1,
 * расчёт массы, центровки со скрепкой, аэродинамики малого AR и RK4-симуляции.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load.cjs");

const { VZ } = loadModules(["app-paper-planes-data", "app-paper-planes"]);
const PP = VZ.paperPlanes;
const DATA = VZ.paperPlanesData;

test("каталог содержит не менее 10 моделей и все обязательные схемы", () => {
  assert.ok(Array.isArray(DATA), "paperPlanesData должен быть массивом");
  assert.ok(DATA.length >= 10, `ожидалось ≥ 10 моделей, получено ${DATA.length}`);

  const requiredIds = [
    "classic-dart",
    "wide-glider",
    "nakamura-lock",
    "suzanne",
    "bulldog",
    "hammer",
    "ring-wing",
    "delta-interceptor",
    "soaring-hawk",
    "boomerang"
  ];
  const ids = new Set(DATA.map((p) => p.id));
  for (const id of requiredIds) {
    assert.ok(ids.has(id), `отсутствует обязательная модель: ${id}`);
  }

  const suzanne = DATA.find((p) => p.id === "suzanne");
  assert.ok(/69[,.]14/.test(suzanne.history + " " + suzanne.sourceLabel), "у «Сюзанны» должен быть указан рекорд 69,14 м");
  assert.ok(/2012/.test(suzanne.author + " " + suzanne.sourceLabel), "у «Сюзанны» должен быть указан 2012 год");
});

test("у каждой модели заполнены https-источник, геометрия А4, шаги сгиба и шаблон", () => {
  for (const p of DATA) {
    assert.ok(typeof p.sourceUrl === "string" && p.sourceUrl.startsWith("https://"), `${p.id}: некорректный sourceUrl`);
    assert.ok([1, 2, 3].includes(p.difficulty), `${p.id}: некорректная сложность`);

    const g = p.geometry;
    assert.ok(g.spanMm > 50 && g.spanMm <= 297, `${p.id}: некорректный размах`);
    assert.ok(g.meanChordMm > 50 && g.meanChordMm <= 297, `${p.id}: некорректная хорда`);
    assert.ok(g.wingAreaCm2 > 80 && g.wingAreaCm2 <= 623.7, `${p.id}: площадь больше листа А4`);

    const arCalc = (g.spanMm * g.spanMm) / (g.wingAreaCm2 * 100);
    assert.ok(Math.abs(g.aspectRatio - arCalc) < 0.02, `${p.id}: AR не согласован с b²/S`);

    assert.ok(Array.isArray(p.steps) && p.steps.length >= 5, `${p.id}: минимум 5 шагов складки`);
    assert.ok(p.template && Array.isArray(p.template.lines) && p.template.lines.length >= 4, `${p.id}: мало линий в шаблоне`);
  }
});

test("точный расчёт массы листа А4 (80 г/м² ≈ 4,9896 г) и сдвиг ЦТ от скрепки (+0,5 г)", () => {
  const m80 = PP.calcMass(80, false);
  assert.ok(Math.abs(m80.paperMassG - 4.9896) < 1e-4, `ожидалось 4.9896 г, получено ${m80.paperMassG}`);
  assert.equal(m80.clipMassG, 0);
  assert.ok(Math.abs(m80.totalMassG - 4.9896) < 1e-4);

  const m80Clip = PP.calcMass(80, true);
  assert.equal(m80Clip.clipMassG, 0.5);
  assert.ok(Math.abs(m80Clip.totalMassG - 5.4896) < 1e-4);

  const dart = DATA.find((p) => p.id === "classic-dart");
  const trimNoClip = PP.calcTrim(dart, { gsm: 80, paperClip: false });
  const trimWithClip = PP.calcTrim(dart, { gsm: 80, paperClip: true });

  assert.ok(trimWithClip.xcgFrac < trimNoClip.xcgFrac, "скрепка на нос должна сдвигать ЦТ вперёд");
  assert.ok(trimWithClip.staticMargin > trimNoClip.staticMargin, "скрепка должна увеличивать запас устойчивости");
});

test("дальность полёта монотонно растёт с увеличением высоты старта", () => {
  const heights = [0.8, 1.4, 2.0, 3.0];
  for (const plane of DATA) {
    let prevRange = -Infinity;
    for (const h of heights) {
      const sim = PP.simulateFlight(plane, { launchHeight: h });
      assert.ok(Number.isFinite(sim.rangeM) && sim.rangeM > 0, `${plane.id}: дальность не положительна при h=${h}`);
      assert.ok(sim.rangeM > prevRange, `${plane.id}: нарушена монотонность дальности при h=${h} (${sim.rangeM} <= ${prevRange})`);
      prevRange = sim.rangeM;
    }
  }
});

test("сходимость численного интегратора RK4 (dt = 0,01 с против dt = 0,0025 с)", () => {
  for (const plane of DATA) {
    const coarse = PP.simulateFlight(plane, { dt: 0.01 });
    const fine = PP.simulateFlight(plane, { dt: 0.0025 });
    const relErr = Math.abs(coarse.rangeM - fine.rangeM) / fine.rangeM;
    assert.ok(relErr < 0.005, `${plane.id}: ошибка RK4 ${(relErr * 100).toFixed(3)}% >= 0.5%`);
    const last = coarse.points[coarse.points.length - 1];
    assert.equal(last.z, 0, `${plane.id}: конечная точка должна лежать на z = 0`);
  }
});

test("ветер физично влияет на путевую дальность полёта", () => {
  const suzanne = DATA.find((p) => p.id === "suzanne");
  const head = PP.simulateFlight(suzanne, { windMs: -2 });
  const calm = PP.simulateFlight(suzanne, { windMs: 0 });
  const tail = PP.simulateFlight(suzanne, { windMs: 2 });
  assert.ok(head.rangeM < calm.rangeM && calm.rangeM < tail.rangeM, "попутный ветер должен увеличивать дальность, встречный — уменьшать");
});

test("печатный шаблон templateSvg содержит viewBox 0 0 210 297, масштаб 1:1 и отрезок 100 мм", () => {
  for (const plane of DATA) {
    const svg = PP.templateSvg(plane, { gsm: 80 });
    assert.ok(svg.includes('width="210mm"'), `${plane.id}: отсутствует width="210mm"`);
    assert.ok(svg.includes('height="297mm"'), `${plane.id}: отсутствует height="297mm"`);
    assert.ok(svg.includes('viewBox="0 0 210 297"'), `${plane.id}: отсутствует viewBox="0 0 210 297"`);
    assert.ok(svg.includes("control-scale-100mm") && svg.includes("100 мм"), `${plane.id}: отсутствует 100-мм контрольный отрезок`);
    assert.ok(svg.includes("100 % без подгонки"), `${plane.id}: отсутствует предупреждение о печати без подгонки`);

    // Проверяем все деления 0, 10, ..., 100 мм (11 меток на контрольном отрезке)
    const scaleMatch = svg.match(/<g id="control-scale-100mm">[\s\S]*?<\/g>/);
    assert.ok(scaleMatch, "не найдена группа контрольного отрезка");
    const tickCount = (scaleMatch[0].match(/<line /g) || []).length;
    assert.ok(tickCount >= 12, `ожидалась базовая линия + 11 делений (≥ 12 line), найдено ${tickCount}`);
  }
});

test("stepSvg, renderTrajectorySvg и analyzeRealThrow формируют корректные результаты", () => {
  const dart = DATA[0];
  for (let i = 0; i < dart.steps.length; i++) {
    const s = PP.stepSvg(dart, i, { board: i === 0 });
    assert.ok(s.startsWith("<svg ") && s.endsWith("</svg>"));
  }

  const runs = DATA.slice(0, 3).map((p) => PP.simulateFlight(p));
  const chart = PP.renderTrajectorySvg(runs);
  assert.ok(chart.startsWith("<svg ") && chart.includes("График траектории"));

  const under = PP.analyzeRealThrow({ actualRangeM: 5, condition: "улица" }, runs[0]);
  assert.ok(under.diffM < 0 && under.reasons.length >= 2);
  const over = PP.analyzeRealThrow({ actualRangeM: runs[0].rangeM * 1.4, condition: "зал / коридор" }, runs[0]);
  assert.ok(over.diffM > 0 && over.reasons.length >= 2);
});

test("UI-модуль VZ.paperPlanes.init() работает без ошибок и переключает вкладки и шаги", () => {
  function makeEl(tag) {
    return {
      tagName: tag || "DIV",
      dataset: {},
      style: { setProperty() {} },
      classList: {
        _set: new Set(["on"]),
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        contains(c) { return this._set.has(c); }
      },
      _html: "",
      _listeners: {},
      set innerHTML(v) { this._html = String(v); },
      get innerHTML() { return this._html; },
      addEventListener(ev, fn) { (this._listeners[ev] = this._listeners[ev] || []).push(fn); },
      querySelectorAll(sel) {
        if (sel === "[data-pp-tab]") {
          return ["fold", "flight", "template", "log"].map((t) => {
            const b = makeEl("BUTTON");
            b.dataset.ppTab = t;
            return b;
          });
        }
        return [];
      },
      querySelector() { return null; }
    };
  }
  const scr = makeEl("SECTION");
  scr.id = "scr-paper-planes";
  const storage = new Map();
  const { loadModules: lm } = require("./load.cjs");
  const { VZ: VZ2, sandbox } = lm(["app-paper-planes-data", "app-paper-planes"]);
  sandbox.document = {
    getElementById(id) { return id === "scr-paper-planes" ? scr : null; },
    body: makeEl("BODY")
  };
  sandbox.window = {
    addEventListener() {}
  };
  sandbox.localStorage = {
    getItem(k) { return storage.has(k) ? storage.get(k) : null; },
    setItem(k, v) { storage.set(k, String(v)); }
  };

  VZ2.paperPlanes.init();
  assert.ok(scr.innerHTML.includes("Классическая «Стрела»"), "должна отрисоваться первая модель");
  assert.ok(scr.innerHTML.includes("Режим доски"), "должна быть кнопка режима доски");
  assert.ok(scr.innerHTML.includes("Шаг 1 из"), "должен быть показан первый шаг складки");

  // Переключение вкладок через зарегистрированные обработчики
  const tabBtns = [];
  const origQSA = scr.querySelectorAll;
  scr.querySelectorAll = function (sel) {
    if (sel === "[data-pp-tab]") {
      const list = ["fold", "flight", "template", "log"].map((t) => {
        const b = makeEl("BUTTON");
        b.dataset.ppTab = t;
        tabBtns.push(b);
        return b;
      });
      return list;
    }
    return origQSA.call(this, sel);
  };
  VZ2.paperPlanes.init();

  const flightBtn = tabBtns.find((b) => b.dataset.ppTab === "flight");
  flightBtn._listeners.click[0]();
  assert.ok(scr.innerHTML.includes("Шпаргалка с формулами"), "должна отрисоваться вкладка полёта");
  assert.ok(scr.innerHTML.includes("A/B сравнение"), "должен быть блок A/B сравнения");

  const tplBtn = tabBtns.find((b) => b.dataset.ppTab === "template");
  tplBtn._listeners.click[0]();
  assert.ok(scr.innerHTML.includes('viewBox="0 0 210 297"'), "должен отрисоваться шаблон А4 1:1");

  const logBtn = tabBtns.find((b) => b.dataset.ppTab === "log");
  logBtn._listeners.click[0]();
  assert.ok(scr.innerHTML.includes("Факт vs Расчёт"), "должен отрисоваться журнал бросков");

  assert.equal(VZ2.paperPlanes.saveLog([{ modelId: "suzanne", gsm: 80, paperClip: false, actualRangeM: 21.4 }]), true);
  const loaded = VZ2.paperPlanes.loadLog();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].actualRangeM, 21.4);
});

