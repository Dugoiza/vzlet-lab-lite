const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const context = vm.createContext({});
for (const file of [
  "assets/vendor/maker.js", "src/app-planform.js", "src/app-part-geometry.js",
  "src/app-core.js", "src/app-physics.js", "src/app-render3d.js",
  "src/app-drawing.js", "src/app-maker-drawing.js"
]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), context, { filename: file });
const { VZ } = context;

function cutLoops(dxf) {
  const entries = dxf.trim().split(/\r?\n/);
  const loops = new Map();
  let section, active;
  for (let i = 0; i < entries.length; i += 2) {
    const code = Number(entries[i]), value = entries[i + 1].trim();
    if (code === 0 && value === "SECTION") section = "pending";
    else if (code === 2 && section === "pending") section = value;
    else if (code === 0 && value === "ENDSEC") section = undefined;
    else if (section === "ENTITIES" && code === 0 && value === "POLYLINE") active = { layer: "", points: [] };
    else if (section === "ENTITIES" && active && code === 8 && !active.layer) {
      active.layer = value;
      loops.set(value, active.points);
    } else if (section === "ENTITIES" && active && code === 0 && value === "VERTEX") {
      active.points.push([]);
    } else if (section === "ENTITIES" && active && active.points.length && code === 10) {
      active.points.at(-1)[0] = Number(value);
    } else if (section === "ENTITIES" && active && active.points.length && code === 20) {
      active.points.at(-1)[1] = Number(value);
    } else if (section === "ENTITIES" && active && code === 0 && value === "SEQEND") active = undefined;
  }
  return loops;
}
const width = points => Math.max(...points.map(p => p[0])) - Math.min(...points.map(p => p[0]));
const extentY = points => [Math.min(...points.map(p => p[1])), Math.max(...points.map(p => p[1]))];
const nearly = (actual, expected) => assert.ok(Math.abs(actual - expected) < .001, `${actual} vs ${expected}`);

test("upper wing appears on all three A3 views and as two separate 1:1 DXF panels", () => {
  const model = VZ.core.defaultModel();
  model.upperWing.installed = true;
  VZ.ui = { State: { model } };
  const svg = VZ.drawing.build();
  for (const view of ["top", "side", "front"]) {
    assert.equal(svg.split(`data-wing="upper" data-view="${view}"`).length - 1, 1);
  }
  assert.match(svg, /Верхнее крыло/);
  assert.match(svg, /ВЕРХН\. 820 мм/);
  assert.doesNotMatch(svg, /NaN|Infinity/);

  const loops = cutLoops(VZ.makerDrawing.dxf(model));
  assert.deepEqual([...loops.keys()].sort(), ["CUT_LEFT", "CUT_RIGHT", "CUT_UPPER_LEFT", "CUT_UPPER_RIGHT"]);
  for (const side of ["LEFT", "RIGHT"]) {
    nearly(width(loops.get(`CUT_${side}`)), 450);
    nearly(width(loops.get(`CUT_UPPER_${side}`)), 410);
  }
  const lowerTop = Math.max(...["CUT_LEFT", "CUT_RIGHT"].map(layer => extentY(loops.get(layer))[1]));
  const upperBottom = Math.min(...["CUT_UPPER_LEFT", "CUT_UPPER_RIGHT"].map(layer => extentY(loops.get(layer))[0]));
  assert.ok(upperBottom - lowerTop >= 24.999, "manufacturing contours have a 25 mm gap");
});

test("editing upper wing updates SVG and DXF from one model while lower cutting paths stay fixed", () => {
  const model = VZ.core.defaultModel();
  model.upperWing.installed = true;
  VZ.ui = { State: { model } };
  const beforeSvg = VZ.drawing.build();
  const before = cutLoops(VZ.makerDrawing.dxf(model));
  model.upperWing.span = 1.06;
  model.upperWing.mountZ = .14;
  model.upperWing.xOffset = .06;
  const afterSvg = VZ.drawing.build();
  const after = cutLoops(VZ.makerDrawing.dxf(model));
  assert.notEqual(afterSvg, beforeSvg);
  assert.match(afterSvg, /ВЕРХН\. 1\s?060 мм/);
  nearly(width(after.get("CUT_UPPER_LEFT")), 530);
  nearly(width(after.get("CUT_UPPER_RIGHT")), 530);
  assert.deepEqual(after.get("CUT_LEFT"), before.get("CUT_LEFT"));
  assert.deepEqual(after.get("CUT_RIGHT"), before.get("CUT_RIGHT"));
  assert.doesNotMatch(afterSvg, /NaN|Infinity/);
});

test("legacy monoplane omits upper wing from both SVG and DXF", () => {
  const model = VZ.core.defaultModel();
  VZ.ui = { State: { model } };
  assert.doesNotMatch(VZ.drawing.build(), /data-wing="upper"/);
  assert.deepEqual([...cutLoops(VZ.makerDrawing.dxf(model)).keys()].sort(), ["CUT_LEFT", "CUT_RIGHT"]);
});
