"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load.cjs");
const grid = require("./fixtures/synthetic-heightfield.cjs");

function loadLite() {
  const { VZ } = loadModules([
    "app-planform", "app-core", "app-panel", "app-physics", "app-render3d",
    "app-uch-dere-physics"
  ]);
  VZ.sourceProfile = { cad: false, webvsp: false, jsbsim: false };
  return VZ;
}

test("the analytic library yields finite closed and symmetric educational sections", () => {
  const VZ = loadLite();
  assert.deepEqual(Object.keys(VZ.panel.library()), []);
  const foil = VZ.panel.loop("classic");
  const first = foil[0], last = foil.at(-1);
  assert.ok(Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-12);
  assert.ok(foil.length > 100 && foil.flat().every(Number.isFinite));
  for (let i = 0; i < foil.length; i++) {
    assert.ok(Math.abs(foil[i][1] + foil[foil.length - 1 - i][1]) < 1e-12);
  }
  assert.ok(VZ.panel.loop("cambered").some((point, i) => point[1] > foil[i][1] + 0.01));
});

test("Lite imports known library IDs without replacing them in the saved model", () => {
  const VZ = loadLite();
  const raw = VZ.core.defaultModel();
  raw.wing.airfoil = "clarky";
  raw.upperWing.airfoil = "e387";
  raw.upperWing.installed = true;
  const model = VZ.core.readModel(raw);
  assert.equal(model.wing.airfoil, "clarky");
  assert.equal(model.upperWing.airfoil, "e387");
  assert.deepEqual(VZ.core.readModel(JSON.parse(JSON.stringify(model))), model);
  assert.equal(VZ.core.effectiveAirfoil(model.wing).liteApproximation, true);
  assert.equal(VZ.core.effectiveAirfoil(model.upperWing).liteApproximation, true);
  assert.deepEqual(Object.keys(VZ.core.AIRFOILS), ["flat", "classic", "cambered", "laminar"]);
  assert.deepEqual(VZ.render3d.airfoilSection(model.wing, .25), VZ.render3d.airfoilSection("classic", .25));
  raw.wing.airfoil = "unknown-layout";
  assert.throws(() => VZ.core.readModel(raw), /Неизвестный профиль/);
});

test("custom shape parameters remain editable when their legacy profile is unavailable", () => {
  const VZ = loadLite();
  const raw = VZ.core.defaultModel();
  raw.wing.customFoil = { uiucId: "ag25", thickness: .16, camber: .04, maxThickPos: .28, leRadius: 1.2 };
  const original = VZ.core.readModel(raw);
  assert.deepEqual(original.wing.customFoil, raw.wing.customFoil);
  assert.equal(VZ.core.effectiveAirfoil(original.wing).liteApproximation, true);
  const plain = { ...original.wing, customFoil: { ...original.wing.customFoil } };
  delete plain.customFoil.uiucId;
  assert.deepEqual(VZ.render3d.airfoilSection(original.wing, .3), VZ.render3d.airfoilSection(plain, .3));
  const thin = { ...plain, customFoil: { ...plain.customFoil, thickness: .08 } };
  const a = VZ.render3d.airfoilSection(plain, .3);
  const b = VZ.render3d.airfoilSection(thin, .3);
  assert.ok(a.upper - a.lower > 1.9 * (b.upper - b.lower));
});

test("the synthetic test strip provides interpolated local terrain without geographic data", () => {
  const VZ = loadLite();
  const terrain = VZ.uchDerePhysics.terrain(grid);
  assert.equal(grid.heights.length, grid.width * grid.height);
  assert.equal(terrain.at(-40, 0), 3);
  assert.ok(Math.abs(terrain.at(50, 37.5) - 3.15) < 1e-12);
  assert.ok(terrain.at(150, 0) > terrain.at(50, 0));
  assert.equal(terrain.contains(401, 0), false);
  assert.deepEqual(Object.keys(grid), ["minX", "minY", "step", "width", "height", "heights", "course"]);
});
