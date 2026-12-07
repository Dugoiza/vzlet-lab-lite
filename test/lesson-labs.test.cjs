"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load.cjs");

function app() {
  return loadModules([
    "app-planform",
    "app-core",
    "app-physics",
    "app-part-geometry",
    "app-render3d",
    "app-curriculum",
    "app-lesson-labs"
  ]).VZ;
}

test("lessonLabs defines metadata for every curriculum topic", () => {
  const V = app();
  for (const topic of Object.keys(V.curriculum.topics)) {
    const meta = V.lessonLabs.TOPIC_META[topic];
    assert.ok(meta, "missing TOPIC_META for " + topic);
    assert.ok(meta.labTitle && meta.badge && meta.summary, topic);
  }
});

test("forces lab obeys quadratic airspeed scaling for dynamic pressure and lift", () => {
  const V = app();
  const model = V.core.defaultModel();
  const low = V.lessonLabs.computeForcesState(model, 8, 4, true);
  const high = V.lessonLabs.computeForcesState(model, 16, 4, true);
  assert.ok(Math.abs(high.q / low.q - 4) < 1e-6);
  assert.ok(Math.abs(high.lift / low.lift - 4) < 1e-3);
  const glider = V.lessonLabs.computeForcesState(model, 10, 4, false);
  assert.equal(glider.thrust, 0);
});

test("balance lab moves CG aft monotonically as ballast shifts toward tail", () => {
  const V = app();
  const model = V.core.defaultModel();
  const nose = V.lessonLabs.computeBalanceState(model, 5, 40);
  const mid = V.lessonLabs.computeBalanceState(model, 45, 40);
  const tail = V.lessonLabs.computeBalanceState(model, 95, 40);
  assert.ok(nose.cgMm < mid.cgMm && mid.cgMm < tail.cgMm);
  assert.ok(nose.cgPctMac < tail.cgPctMac);
  assert.ok(Number.isFinite(nose.totalG) && Math.abs(nose.totalG - tail.totalG) < 1e-6);
});

test("geometry lab increases wing area and aspect ratio when span grows", () => {
  const V = app();
  const model = V.core.defaultModel();
  const narrow = V.lessonLabs.computeGeometryCompare(model, 80, 70);
  const wide = V.lessonLabs.computeGeometryCompare(model, 125, 70);
  assert.ok(wide.spanMm > narrow.spanMm);
  assert.ok(wide.area > narrow.area);
  assert.ok(wide.arCur > narrow.arCur);
});

test("glide lab doubles distance and flight time when launch height doubles", () => {
  const V = app();
  const model = V.core.defaultModel();
  const g1 = V.lessonLabs.computeGlide(model, 10, 4);
  const g2 = V.lessonLabs.computeGlide(model, 10, 8);
  assert.ok(Math.abs(g2.dist / g1.dist - 2) < 1e-6);
  assert.ok(Math.abs(g2.time / g1.time - 2) < 1e-6);
  assert.ok(g1.glideDeg > 0 && g1.glideDeg < 45);
});

test("trial series computes exact zero spread at 0% scatter and bounded statistics with scatter", () => {
  const V = app();
  const exact = V.lessonLabs.computeTrialSeries(24.5, 0, 0);
  assert.equal(exact.spread, 0);
  assert.ok(Math.abs(exact.mean - 24.5) < 1e-9);
  assert.ok(Math.abs(exact.median - 24.5) < 1e-9);

  const noisy = V.lessonLabs.computeTrialSeries(24.5, 10, 2);
  assert.equal(noisy.trials.length, 5);
  assert.ok(noisy.spread > 0);
  assert.ok(noisy.median >= noisy.min && noisy.median <= noisy.max);
});

test("project comparison calculates finite A vs B trade-offs", () => {
  const V = app();
  const model = V.core.defaultModel();
  const cmp = V.lessonLabs.computeProjectComparison(model, { spanPct: 120, airfoil: "highlift", ballastG: 20 });
  assert.ok(cmp.b.spanMm > cmp.a.spanMm);
  assert.ok(Number.isFinite(cmp.a.glideDist) && Number.isFinite(cmp.b.glideDist));
  assert.ok(cmp.b.ar > cmp.a.ar);
});
