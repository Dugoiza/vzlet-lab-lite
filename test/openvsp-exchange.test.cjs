const assert = require("node:assert/strict");
const test = require("node:test");
for (const name of ["planform", "core", "physics", "render3d", "openvsp-exchange"]) {
  require("../src/app-" + name + ".js");
}
const {buildScript} = VZ.openVspExchange;

test("custom and asymmetric wings report the unsupported geometry", () => {
  const m = VZ.core.defaultModel();
  m.wing.leftSpanScale = .8;
  assert.throws(() => buildScript(m), /обе консоли/);
  m.wing.rightSpanScale = .8;
  m.wing.planform = VZ.core.planformOf(m.wing);
  assert.throws(() => buildScript(m), /трапециевидный/);
});

test("missing lower wing still permits the installed upper wing", () => {
  const m = VZ.core.defaultModel();
  m.wing.leftInstalled = m.wing.rightInstalled = false;
  assert.throws(() => buildScript(m), /Установите крыло/);
  m.upperWing.installed = true;
  const script = buildScript(m);
  assert.match(script, /Upper wing/);
  assert.doesNotMatch(script, /Lower wing/);
});

test("export rejects angles that would reverse the projected span", () => {
  const m = VZ.core.defaultModel();
  m.wing.dihedral = Math.PI;
  assert.throws(() => buildScript(m), /диапазон OpenVSP/);
});
