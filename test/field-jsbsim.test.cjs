const test = require("node:test");
const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { resolve } = require("node:path");
const { loadModules } = require("./load.cjs");

const { VZ } = loadModules(["app-planform", "app-part-geometry", "app-core", "app-physics", "app-field-jsbsim"]);

test("the real JSBSim solver uses project mass, longitudinal coefficients and added ballast", async () => {
  const [{ JSBSimSdk }, { default: factory }, wasmBinary] = await Promise.all([
    import("../assets/vendor/jsbsim/sdk.mjs"), import("../assets/vendor/jsbsim/engine.mjs"),
    readFile(resolve(__dirname, "../assets/vendor/jsbsim/engine.wasm"))
  ]);
  const create = () => JSBSimSdk.create({
    moduleFactory: options => factory({ ...options, wasmBinary }),
    persistence: { enabled: false }, log: { console: false }
  });
  for (const upperSpan of [0, .82, .984]) {
    const model = VZ.core.defaultModel();
    model.upperWing.installed = upperSpan > 0;
    if (upperSpan) model.upperWing.span = upperSpan;
    const original = structuredClone(model);
    const [a, b] = await VZ.fieldJsbsim.compare(model, create);
    const expected = VZ.core.steadyAero(model, 9, 4, VZ.core.RHO0);
    assert.ok(Math.abs(a.massKg - VZ.core.massProps(model).total) < 1e-7);
    assert.ok(Math.abs(a.cl - expected.cl) < 1e-5);
    assert.ok(Math.abs(a.cd - expected.cd) < 1e-5);
    assert.ok(Math.abs(b.massKg - a.massKg - .05) < 1e-7);
    assert.ok(b.cgM < a.cgM && b.heightChangeM < a.heightChangeM);
    if (upperSpan === .82) assert.ok(Math.abs(a.heightChangeM - 1.60747) < .001);
    if (upperSpan === .984) assert.ok(Math.abs(a.heightChangeM - 1.760) < .002);
    assert.deepEqual(model, original);
  }
});

test("powered and asymmetric models are rejected before the solver starts", async () => {
  const model = VZ.core.defaultModel();
  const create = () => assert.fail("solver should not start");
  model.prop.installed = true;
  await assert.rejects(VZ.fieldJsbsim.compare(model, create), /двигателя/);
  model.prop.installed = false;
  model.wing.leftSpanScale = .8;
  await assert.rejects(VZ.fieldJsbsim.compare(model, create), /симметричное/);
});
