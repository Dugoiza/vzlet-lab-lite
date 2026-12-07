const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load.cjs");

test("airflowProHud computes finite university aero telemetry, polar, and Prandtl spanwise load", () => {
  const { VZ } = loadModules(["app-planform", "app-core", "app-drive-passports", "app-airflow-pro-hud"]);
  const m = VZ.core.defaultModel();
  m.prop.installed = true;
  const res = VZ.airflowProHud.computeUniversityMetrics(m, 14, 5);
  assert.ok(res);
  assert.ok(res.reynolds > 50000 && res.reynolds < 500000, "realistic RC Reynolds number");
  assert.ok(res.mach > 0.02 && res.mach < 0.1, "subsonic Mach");
  assert.ok(res.q > 100 && res.q < 140, "dynamic pressure ~120 Pa at 14 m/s");
  assert.ok(Number.isFinite(res.staticMarginPct), "static margin finite");
  assert.ok(res.rootMomentNm > 0, "positive root bending moment");
  assert.equal(res.stations.length, 17);
  assert.ok(res.polar.length >= 12);
  assert.equal(res.stalled, false);

  const stalled16 = VZ.airflowProHud.computeUniversityMetrics(m, 14, 16);
  assert.equal(stalled16.stalled, true, "16 deg post-stall must flag stalled: true");
  const stalled = VZ.airflowProHud.computeUniversityMetrics(m, 14, 20);
  assert.equal(stalled.stalled, true);
});

test("airframeAdvisor.autoBalanceCg balances an unbalanced plane into 24-32% MAC", () => {
  const { VZ } = loadModules(["app-planform", "app-core", "app-drive-passports", "app-part-geometry", "app-airframe-advisor"]);
  const m = VZ.core.defaultModel();
  m.ballast = { mass: 0.09, x: 0.52 }; // сильно задняя центровка
  const before = VZ.core.massProps(m);
  assert.ok(before.cgPctMac > 45);
  const balanced = VZ.airframeAdvisor.autoBalanceCg(m);
  const after = VZ.core.massProps(balanced);
  assert.ok(after.cgPctMac >= 24 && after.cgPctMac <= 32, `expected 24-32% MAC, got ${after.cgPctMac}`);
});
