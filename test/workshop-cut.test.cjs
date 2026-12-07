const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const runtime = vm.createContext({});
for (const file of ["assets/vendor/maker.js", "src/app-planform.js", "src/app-core.js", "src/app-maker-drawing.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), runtime, { filename: file });
}
runtime.VZ.edu = {};
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "src/app-workshop.js"), "utf8"), runtime);

function paths(svg) {
  return new Map([...svg.matchAll(/<path d="([^"]+)" id="([^"]+)"/g)].map(([, geometry, layer]) => [layer, geometry]));
}
function localShape(pathData) {
  const numbers = pathData.match(/-?\d+(?:\.\d+)?/g).map(Number);
  const points = [];
  for (let i = 0; i < numbers.length; i += 2) points.push([numbers[i], numbers[i + 1]]);
  const x0 = Math.min(...points.map(point => point[0]));
  const y0 = Math.min(...points.map(point => point[1]));
  return points.map(([x, y]) => [Math.round((x - x0) * 100) / 100, Math.round((y - y0) * 100) / 100]);
}

test("workshop's physical blank includes both wings and a 100 mm reference", () => {
  const model = runtime.VZ.core.defaultModel();
  model.upperWing.installed = true;
  const svg = runtime.VZ.workshop.cutSvg(model);
  const p = paths(svg);
  assert.match(svg, /^<svg width="[\d.]+mm" height="[\d.]+mm" viewBox="0 0 [\d.]+ [\d.]+"/);
  assert.deepEqual([...p.keys()].sort(), ["CUT_LEFT", "CUT_RIGHT", "CUT_UPPER_LEFT", "CUT_UPPER_RIGHT", "REFERENCE_100MM"].sort());
  assert.match(p.get("REFERENCE_100MM"), /M ([\d.]+) ([\d.]+) ([\d.]+) \2/);
  const [, x0, , x1] = p.get("REFERENCE_100MM").match(/M ([\d.]+) ([\d.]+) ([\d.]+) [\d.]+/);
  assert.equal(Number(x1) - Number(x0), 100);
  assert.match(svg, /Контроль 100 мм · Печатать 100 %/);
  assert.doesNotMatch(svg, /NaN|Infinity/);
});

test("upper wing changes its physical blank without changing lower wing", () => {
  const model = runtime.VZ.core.defaultModel();
  model.upperWing.installed = true;
  const before = paths(runtime.VZ.workshop.cutSvg(model));
  model.upperWing.span = 1.06;
  const after = paths(runtime.VZ.workshop.cutSvg(model));
  assert.notEqual(after.get("CUT_UPPER_LEFT"), before.get("CUT_UPPER_LEFT"));
  assert.deepEqual(localShape(after.get("CUT_LEFT")), localShape(before.get("CUT_LEFT")));
});

test("workshop preview shows both installed wing sets", () => {
  const model = runtime.VZ.core.defaultModel();
  model.upperWing.installed = true;
  const preview = runtime.VZ.workshop.sketch(model);
  assert.match(preview, /Нижнее · 900 мм/);
  assert.match(preview, /Верхнее · 820 мм/);
  for (const layer of ["CUT_LEFT", "CUT_RIGHT", "CUT_UPPER_LEFT", "CUT_UPPER_RIGHT"])
    assert(preview.includes(`id="${layer}"`), `Preview omitted ${layer}`);
});

test("monoplane physical blank has two lower panels", () => {
  const svg = runtime.VZ.workshop.cutSvg(runtime.VZ.core.defaultModel());
  assert.deepEqual([...paths(svg).keys()].sort(), ["CUT_LEFT", "CUT_RIGHT", "REFERENCE_100MM"].sort());
});
