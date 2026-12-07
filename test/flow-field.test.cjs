"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ctx = vm.createContext({VZ: {}});
for (const file of ["app-section-flow.js", "app-flow-field.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../src", file), "utf8"), ctx);
}
const {flowField, sectionFlow} = ctx.VZ;
function near(actual, expected, tolerance) {
  assert.ok(Math.abs(actual - expected) <= tolerance, actual + " differs from " + expected);
}

test("free stream remains horizontal at infinity for either incidence", () => {
  for (const a of [-0.21, 0, 0.21]) {
    const field = flowField.create(0.035, a, false);
    for (const sign of [-1, 1]) {
      const v = field.velocityAt(sign * 1e5, 1e5);
      near(v.u, 1, 1e-5); near(v.v, 0, 1e-5);
    }
  }
});

test("symmetric profile reflects velocity and incidence across the chord", () => {
  for (const alpha of [0, 0.13]) {
    const upper = flowField.create(0, alpha, false), lower = flowField.create(0, -alpha, false);
    for (const x of [-3, -1.5, 0, 1.7, 3]) {
      const one = upper.velocityAt(x, 0.6), two = lower.velocityAt(x, -0.6);
      near(one.u, two.u, 1e-9); near(one.v, -two.v, 1e-9);
    }
  }
});

test("pressure from exterior velocity agrees with the surface solver along both sides", () => {
  for (const thin of [true, false]) {
    for (const a of [-0.15, 0, 0.14]) {
      const camber = 0.04, field = flowField.create(camber, a, thin);
      const pressure = sectionFlow.surface(camber, a, thin);
      pressure.forEach((p, i) => {
        const theta = field.trailingAngle + (i + 0.5) * 2 * Math.PI / pressure.length;
        const position = field.surfaceAt(theta), v = field.velocityAt(position.x, position.y);
        assert.ok(v);
        near(1 - v.ratio ** 2, p.cp, 1e-7);
        const aft = field.surfaceAt(theta + 1e-5), fore = field.surfaceAt(theta - 1e-5);
        const dx = aft.x - fore.x, dy = aft.y - fore.y;
        near((v.u * dy - v.v * dx) / Math.hypot(dx, dy), 0, 1e-7);
      });
    }
  }
});

test("points inside the section are rejected and velocity is finite at the trailing edge", () => {
  const field = flowField.create(0, 0, false);
  assert.equal(field.velocityAt(0, 0), null);
  assert.equal(field.velocityAt(-1, 0.05), null);
  const trailing = field.velocityAt(2, 0);
  assert.ok(trailing && Number.isFinite(trailing.ratio));
  near(trailing.ratio, field.velocityAt(2 + 1e-8, 0).ratio, 0.0001);
  near(trailing.v, 0, 1e-12);
});

test("deterministic RK4 streamlines conserve the circle streamfunction in physical coordinates", () => {
  const alpha = 0.11, camber = 0.024, field = flowField.create(camber, alpha, false);
  const bounds = {left: -4.2, right: 4.2, bottom: -2.8, top: 2.8};
  function psi(p) {
    const w = field.exterior(p.x, p.y);
    assert.ok(w, "streamline entered the body");
    const x = w.x + 0.09, y = w.y - 2 * camber, r = Math.hypot(x, y);
    const k = 2 * field.radius * Math.sin(alpha - field.trailingAngle);
    return (r - field.radius ** 2 / r) * Math.sin(Math.atan2(y, x) - alpha) + k * Math.log(r / field.radius);
  }
  for (const y of [-0.85, -0.22, 0.22, 0.85]) {
    const line = flowField.trace(field, bounds.left, y, bounds, 0.04);
    assert.deepEqual(line, flowField.trace(field, bounds.left, y, bounds, 0.04));
    assert.ok(line.at(-1).x >= bounds.right);
    const start = psi(line[0]);
    line.forEach(p => near(psi(p), start, 1e-5));
  }
});

test("canvas includes a textual scale for attached flow and a labelled fallback at stall", () => {
  const drawing = new Proxy({createLinearGradient: () => ({addColorStop() {}})}, {
    get(target, prop) {return prop in target ? target[prop] : () => {};}
  });
  ctx.VZ.ui = {fitCanvas: () => ({ctx: drawing, W: 380, H: 220})};
  const attrs = {}, canvas = {setAttribute: (k, v) => {attrs[k] = v;}};
  const options = {camber: 0.02, alpha: 0.1, stall: 0.2, speed: 8, thin: false, lowDetail: true};
  assert.equal(flowField.paint(canvas, options).mode, "attached");
  assert.equal(attrs.role, "img"); assert.match(attrs["aria-label"], /0,5/);
  assert.equal(flowField.paint(canvas, {...options, alpha: -0.2}).mode, "separated");
  assert.match(canvas.textContent, /до отрыва/);
  assert.equal(flowField.paint(canvas, {...options, speed: 0}).mode, "still");
});
