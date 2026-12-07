"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load.cjs");

const { VZ } = loadModules(["app-planform", "app-core", "app-airflow-lbm"]);

test("mass conservation and zero NaNs over 100 steps at aoaDeg = 5 and aoaDeg = 18", () => {
  for (const aoaDeg of [5, 18]) {
    const solver = VZ.airflowLbm.createSolver({
      airfoil: "classic",
      aoaDeg,
      windMs: 12,
      backend: "cpu"
    });
    const m0 = solver.metrics();
    assert.equal(m0.hasNaN, false);
    assert.ok(m0.solidCells > 30, "airfoil obstacle should occupy solid cells");
    const t0 = performance.now();
    solver.step(100);
    const elapsedMs = performance.now() - t0;
    const m100 = solver.metrics();
    assert.equal(m100.hasNaN, false, `no NaNs after 100 steps at aoa=${aoaDeg}`);
    assert.equal(m100.stepCount, 100);
    const relMassDrift = Math.abs(m100.massSum - m0.massSum) / m0.massSum;
    assert.ok(relMassDrift < 0.03, `mass drift ${relMassDrift.toFixed(5)} too large at aoa=${aoaDeg}`);
    assert.ok(m100.meanSpeed > 0.01 && m100.maxSpeed > m100.meanSpeed);
    assert.ok(elapsedMs < 1500, `100 steps took ${elapsedMs.toFixed(1)}ms`);
  }
});

test("obstacle bounce-back produces zero velocity inside solid airfoil cells", () => {
  const solver = VZ.airflowLbm.createSolver({
    airfoil: "cambered",
    aoaDeg: 10,
    windMs: 15,
    hasUpperWing: true,
    backend: "cpu"
  });
  solver.step(80);
  const m = solver.metrics();
  assert.equal(m.hasNaN, false);
  assert.ok(m.solidCells > 60);

  // Every solid obstacle cell must have exact zero velocity due to bounce-back
  let checkedSolid = 0;
  let checkedFluid = 0;
  for (let idx = 0; idx < solver.solid.length; idx++) {
    if (solver.solid[idx]) {
      checkedSolid++;
      assert.equal(solver.ux[idx], 0, `solid cell ${idx} ux must be 0`);
      assert.equal(solver.uy[idx], 0, `solid cell ${idx} uy must be 0`);
    } else if (Math.hypot(solver.ux[idx], solver.uy[idx]) > 1e-4) {
      checkedFluid++;
    }
  }
  assert.equal(checkedSolid, m.solidCells);
  assert.ok(checkedFluid > 1000);

  // Check metrics invariants and inspect solid vs fluid boundaries directly
  // Render to a mock canvas context to ensure vector/HUD rendering path runs cleanly without errors
  const cmds = [];
  const mockCtx = {
    canvas: { ownerDocument: null },
    save() {}, restore() {},
    fillRect() { cmds.push("fillRect"); },
    strokeRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {},
    fill() {}, stroke() {},
    fillText() { cmds.push("fillText"); },
    measureText(t) { return { width: t.length * 6 }; },
    createLinearGradient() { return { addColorStop() {} }; }
  };
  solver.render(mockCtx, 640, 320, "vorticity");
  assert.ok(cmds.includes("fillText"));
});

test("high AoA (18 deg) produces significantly higher wakeTurbulence and maxVorticity than 0 deg", () => {
  const s0 = VZ.airflowLbm.createSolver({ airfoil: "classic", aoaDeg: 0, windMs: 14, backend: "cpu" });
  const s18 = VZ.airflowLbm.createSolver({ airfoil: "classic", aoaDeg: 18, windMs: 14, backend: "cpu" });
  s0.step(220);
  s18.step(220);
  const m0 = s0.metrics();
  const m18 = s18.metrics();
  assert.equal(m0.hasNaN, false);
  assert.equal(m18.hasNaN, false);
  assert.ok(
    m18.wakeTurbulence > m0.wakeTurbulence * 2.0,
    `expected aoa 18 wakeTurbulence (${m18.wakeTurbulence.toFixed(4)}) > 2x aoa 0 (${m0.wakeTurbulence.toFixed(4)})`
  );
  assert.ok(
    m18.maxVorticity > m0.maxVorticity * 1.4,
    `expected aoa 18 maxVorticity (${m18.maxVorticity.toFixed(4)}) > 1.4x aoa 0 (${m0.maxVorticity.toFixed(4)})`
  );
});

test("different airfoils (flat vs cambered) produce measurably different flow and vorticity fields", () => {
  const sFlat = VZ.airflowLbm.createSolver({ airfoil: "flat", aoaDeg: 4, windMs: 12, backend: "cpu" });
  const sCambered = VZ.airflowLbm.createSolver({ airfoil: "cambered", aoaDeg: 4, windMs: 12, backend: "cpu" });
  sFlat.step(140);
  sCambered.step(140);
  const mFlat = sFlat.metrics();
  const mCambered = sCambered.metrics();
  assert.equal(mFlat.hasNaN, false);
  assert.equal(mCambered.hasNaN, false);
  assert.notEqual(mFlat.solidCells, mCambered.solidCells);
  assert.ok(
    Math.abs(mCambered.maxVorticity - mFlat.maxVorticity) > 1e-3 ||
    Math.abs(mCambered.wakeTurbulence - mFlat.wakeTurbulence) > 1e-3,
    "flat vs cambered should produce measurably different vorticity/wake fields"
  );

  // Live setFlow + injectDye stability check
  sCambered.injectDye(0.25, 0.4, 0.04, 1.2);
  sCambered.setFlow({ aoaDeg: 16, hasUpperWing: true, windMs: 18 });
  sCambered.step(40);
  const mUpdated = sCambered.metrics();
  assert.equal(mUpdated.hasNaN, false);
  assert.ok(mUpdated.solidCells > mCambered.solidCells);
});
