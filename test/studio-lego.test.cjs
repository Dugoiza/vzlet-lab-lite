const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load.cjs");

const STACK = [
  "app-planform",
  "app-equipment-passports",
  "app-gear-retainers",
  "app-gear-sockets",
  "app-gear-webs",
  "app-gear-assembly",
  "app-part-geometry",
  "app-drive-passports",
  "app-core",
  "app-physics",
  "app-studio-lego"
];

test("ручной редактор переживает смену класса и перезагрузку, автоматический следует классу", () => {
  const saved = new Map();
  const open = () => {
    const { VZ, sandbox } = loadModules(STACK);
    sandbox.localStorage = {getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key)};
    VZ.ui = {State:{editor:"cad"}};
    return VZ;
  };
  let app = open();
  app.studioLego.syncGradeDefault(6);
  assert.equal(app.ui.State.editor, "assembly");
  app.studioLego.setManualMode("assembly");
  app.studioLego.syncGradeDefault(7);
  assert.equal(app.ui.State.editor, "assembly");
  app = open();
  app.studioLego.syncGradeDefault(9);
  assert.equal(app.ui.State.editor, "assembly");
  app.studioLego.resetManualMode(9);
  assert.equal(app.ui.State.editor, "cad");
  app.studioLego.syncGradeDefault(5);
  assert.equal(app.ui.State.editor, "assembly");
  app = open();
  app.studioLego.syncGradeDefault(8);
  assert.equal(app.ui.State.editor, "cad");
});

test("app-studio-lego загружается в Node без DOM и не падает", () => {
  const { VZ } = loadModules(STACK);
  assert.ok(VZ.studioLego);
  assert.equal(typeof VZ.studioLego.flightCheck, "function");
  assert.equal(typeof VZ.studioLego.evaluateMissions, "function");
  assert.equal(typeof VZ.studioLego.socketsFor, "function");
  assert.equal(VZ.studioLego.BLOCKS.length, 8);
  assert.equal(VZ.studioLego.isSoundEnabled(), true);
});

test("flightCheck оценивает реальную геометрию, центровку и тяговооружённость", () => {
  const { VZ } = loadModules(STACK);
  const C = VZ.core;
  const { flightCheck } = VZ.studioLego;

  const base = C.defaultModel();
  const ok = flightCheck(base);
  assert.equal(ok.status, "ready");
  assert.equal(ok.issues.length, 0);
  assert.equal(ok.metrics.hasWing, true);
  assert.equal(ok.metrics.hasTail, true);
  assert.equal(ok.metrics.cgOk, true);
  assert.ok(ok.metrics.cgPctMac >= 18 && ok.metrics.cgPctMac <= 38);

  const noWing = structuredClone(base);
  noWing.wing.leftInstalled = false;
  noWing.wing.rightInstalled = false;
  const resNoWing = flightCheck(noWing);
  assert.equal(resNoWing.status, "grounded");
  assert.match(resNoWing.advice, /крыло/i);

  const oneWing = structuredClone(base);
  oneWing.wing.rightInstalled = false;
  const resOneWing = flightCheck(oneWing);
  assert.equal(resOneWing.status, "warn");
  assert.equal(resOneWing.metrics.bothWingHalves, false);

  const noTail = structuredClone(base);
  noTail.tail.installed = false;
  const resNoTail = flightCheck(noTail);
  assert.equal(resNoTail.status, "grounded");
  assert.equal(resNoTail.metrics.hasTail, false);

  const tailHeavy = structuredClone(base);
  tailHeavy.ballast.mass = 0.08;
  tailHeavy.ballast.x = 0.48;
  const resTailHeavy = flightCheck(tailHeavy);
  assert.equal(resTailHeavy.status, "warn");
  assert.ok(resTailHeavy.metrics.cgPctMac > 38);
  assert.match(resTailHeavy.advice, /ближе к носу/i);

  const noseHeavy = structuredClone(base);
  noseHeavy.ballast.mass = 0.12;
  noseHeavy.ballast.x = 0.03;
  const resNoseHeavy = flightCheck(noseHeavy);
  assert.equal(resNoseHeavy.status, "warn");
  assert.ok(resNoseHeavy.metrics.cgPctMac < 18);
  assert.match(resNoseHeavy.advice, /ближе к хвосту/i);

  const lowThrust = structuredClone(base);
  lowThrust.prop.installed = true;
  lowThrust.prop.maxThrust = 0.15;
  lowThrust.ballast.mass = 0.10;
  lowThrust.ballast.x = 0.2;
  const resLowThrust = flightCheck(lowThrust);
  assert.equal(resLowThrust.status, "warn");
  assert.ok(resLowThrust.metrics.twr < 0.22);
});

test("4 мини-задания сборки обновляются по живому состоянию State.model", () => {
  const { VZ } = loadModules(STACK);
  const C = VZ.core;
  const { evaluateMissions } = VZ.studioLego;

  const m = C.defaultModel();
  let missions = evaluateMissions(m);
  assert.equal(missions.length, 4);
  const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]));

  let map = byId(missions);
  assert.equal(map["first-glider"].completed, true);
  assert.equal(map["biplane"].completed, false);
  assert.equal(map["motoglider-gear"].completed, false);
  assert.equal(map["payload-50g"].completed, false);

  // Биплан
  m.upperWing.installed = true;
  map = byId(evaluateMissions(m));
  assert.equal(map["biplane"].completed, true);

  // Мотопланер с шасси
  m.prop.installed = true;
  m.gear.installed = true;
  map = byId(evaluateMissions(m));
  assert.equal(map["motoglider-gear"].completed, true);

  // Подними 50 г груза ровно: при смещении в хвост задание не засчитывается
  const gliderPayload = C.defaultModel();
  gliderPayload.ballast.mass = 0.05;
  gliderPayload.ballast.x = 0.45;
  map = byId(evaluateMissions(gliderPayload));
  assert.equal(map["payload-50g"].completed, false);

  // Возвращаем груз в сбалансированную точку — задание выполнено
  gliderPayload.ballast.x = 0.285;
  map = byId(evaluateMissions(gliderPayload));
  assert.equal(map["payload-50g"].completed, true);
});

test("блоки и 3D-гнёзда покрывают все узлы и меняют модель без потери параметров", () => {
  const { VZ } = loadModules(STACK);
  const C = VZ.core;
  const { BLOCKS, socketsFor } = VZ.studioLego;

  const m = C.defaultModel();
  const sockets = socketsFor(m);
  assert.deepEqual(
    sockets.map((s) => s.label),
    ["Нос · мотор", "Фюзеляж · крыло", "Хвост · оперение", "Низ · шасси", "Отсек · груз"]
  );
  for (const s of sockets) {
    assert.ok(Number.isFinite(s.pos.x) && Number.isFinite(s.pos.y) && Number.isFinite(s.pos.z));
  }

  for (const block of BLOCKS) {
    assert.ok(Number.isFinite(block.massG(m)));
    if (block.id !== "skin") {
      const next = block.apply(structuredClone(m), true, { x: 0.22 });
      assert.equal(block.isInstalled(next), true, `block ${block.id} should install`);
      const removed = block.apply(structuredClone(next), false);
      assert.equal(block.isInstalled(removed), false, `block ${block.id} should remove`);
    }
  }
});

test("выделение детали в studio даёт заметную тонировку 0.28 с сохранением светотени", () => {
  const { VZ, sandbox } = loadModules([
    "app-planform",
    "app-core",
    "app-physics",
    "app-depth-renderer",
    "app-render3d"
  ]);
  const W = 240, H = 160;
  let imgNormal, imgSelected;
  const makeMockCtx = (capture) => ({
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1 }),
    drawImage: () => {},
    save: () => {},
    restore: () => {},
    clearRect: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    closePath: () => {},
    fill: () => {}
  });
  sandbox.document = {
    createElement: () => ({
      width: 1,
      height: 1,
      getContext: () => ({
        createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: (image) => { imgNormal = image; },
        setTransform: () => {},
        clearRect: () => {},
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        closePath: () => {},
        fill: () => {}
      })
    })
  };
  const m = VZ.core.defaultModel();
  const mesh = VZ.render3d.buildMesh(m);
  const cam = VZ.render3d.fitCamera(mesh, 0.76, 0.68, W, H, 22, 1.16);
  const ctx = makeMockCtx();

  VZ.render3d.render(ctx, W, H, mesh, cam, { studio: true, highlight: null, skin: "paper" });
  const basePixels = new Uint8ClampedArray(imgNormal.data);

  VZ.render3d.render(ctx, W, H, mesh, cam, { studio: true, highlight: "wing", skin: "paper" });
  imgSelected = imgNormal.data;

  // Суммарная разница по каналам (оранжевая тонировка 0.28 снижает B и G) и сохранение светотени
  let maxDeltaRGB = 0, minLum = 255, maxLum = 0;
  for (let i = 0; i < imgSelected.length; i += 4) {
    if (imgSelected[i + 3] > 0 && basePixels[i + 3] > 0) {
      const dr = Math.abs(imgSelected[i] - basePixels[i]);
      const dg = Math.abs(imgSelected[i + 1] - basePixels[i + 1]);
      const db = Math.abs(imgSelected[i + 2] - basePixels[i + 2]);
      maxDeltaRGB = Math.max(maxDeltaRGB, dr, dg, db);
      if (db > 15) {
        const lum = imgSelected[i] * 0.3 + imgSelected[i + 1] * 0.59 + imgSelected[i + 2] * 0.11;
        minLum = Math.min(minLum, lum);
        maxLum = Math.max(maxLum, lum);
      }
    }
  }
  assert.ok(maxDeltaRGB >= 30, `Expected visible studio highlight channel delta >= 30, got ${maxDeltaRGB}`);
  assert.ok(maxLum - minLum >= 12, `Expected shading variation preserved on selected wing, got ${maxLum - minLum}`);
});
