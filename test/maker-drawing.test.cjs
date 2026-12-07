const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const runtime = vm.createContext({});
for (const file of ["assets/vendor/maker.js", "src/app-planform.js", "src/app-core.js", "src/app-maker-drawing.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), runtime, { filename: file });
}
const { core, makerDrawing } = runtime.VZ;

// Read the DXF group codes on their own, without Maker's drawing objects.
function readCutFile(text) {
  const tokens = text.trim().split(/\r?\n/);
  assert.equal(tokens.length % 2, 0);
  const records = [];
  let current;
  for (let i = 0; i < tokens.length; i += 2) {
    const code = Number(tokens[i]), value = tokens[i + 1].trim();
    if (code === 0) {
      current = { type: value, groups: [] };
      records.push(current);
    } else {
      current.groups.push([code, value]);
    }
  }
  const declared = [], loops = new Map();
  let section, units, line;
  for (const { type, groups } of records) {
    const field = code => groups.find(([key]) => key === code)?.[1];
    if (type === "SECTION") {
      section = field(2);
      if (section === "HEADER") {
        const index = groups.findIndex(([code, value]) => code === 9 && value === "$INSUNITS");
        if (index >= 0 && groups[index + 1]?.[0] === 70) units = Number(groups[index + 1][1]);
      }
    }
    if (type === "ENDSEC") { assert.ok(!line, "Unterminated DXF POLYLINE"); section = null; }
    if (section === "TABLES" && type === "LAYER") declared.push(field(2));
    if (section !== "ENTITIES") continue;
    if (type === "POLYLINE") {
      const layer = field(8);
      assert.ok(!line && !loops.has(layer), "Overlapping sequences or duplicate panel");
      assert.equal(Number(field(70)) & 1, 1, "Each part needs a closed cutting path");
      line = { layer, points: [] };
      loops.set(layer, line.points);
    } else if (type === "VERTEX") {
      assert.equal(field(8), line.layer);
      const point = [Number(field(10)), Number(field(20))];
      assert.ok(point.every(Number.isFinite));
      line.points.push(point);
    } else if (type === "SEQEND") {
      assert.ok(line && line.points.length >= 3);
      line = null;
    }
  }
  return { units, declared, loops };
}

function fixture(wing) {
  const project = core.defaultModel();
  Object.assign(project.wing, {
    span: 1, rootChord: .14, tipChord: .08, sweep: 4 * Math.PI / 180,
    leftInstalled: true, rightInstalled: true, leftSpanScale: 1, rightSpanScale: 1
  }, wing);
  return project;
}
function nearly(actual, expected) {
  assert.ok(Math.abs(actual - expected) < .001, "Expected " + expected + ", got " + actual);
}
for (const [name, changes, spans] of [
  ["full wing", {}, { CUT_LEFT: 500, CUT_RIGHT: 500 }],
  ["asymmetric wing", { leftSpanScale: .7 }, { CUT_LEFT: 350, CUT_RIGHT: 500 }],
  ["right panel only", { leftInstalled: false }, { CUT_RIGHT: 500 }],
  ["left panel only", { rightInstalled: false }, { CUT_LEFT: 500 }]
]) {
  test("Maker DXF in millimetres — " + name, () => {
    const { units, declared, loops } = readCutFile(makerDrawing.dxf(fixture(changes)));
    const expectedLayers = Object.keys(spans).sort();
    assert.equal(units, 4);
    assert.deepEqual(declared.sort(), expectedLayers);
    assert.deepEqual([...loops.keys()].sort(), expectedLayers);
    for (const [layer, points] of loops) {
      const xs = points.map(([x]) => x), min = Math.min(...xs), max = Math.max(...xs);
      nearly(max - min, spans[layer]);
      // The trapezoid has a 140 mm root and an 80 mm tip on either side.
      // Sweep shifts the tips longitudinally, preserving chord length and area.
      const chord = x => {
        const ys = points.filter(p => Math.abs(p[0] - x) < .001).map(p => p[1]);
        return Math.max(...ys) - Math.min(...ys);
      };
      nearly(chord(layer === "CUT_LEFT" ? max : min), 140);
      nearly(chord(layer === "CUT_LEFT" ? min : max), 80);
      const crossSum = points.reduce((acc, [x, y], i) => {
        const next = points[(i + 1) % points.length];
        return acc + x * next[1] - y * next[0];
      }, 0);
      nearly(Math.abs(crossSum) / 2, (140 + 80) * spans[layer] / 2);
    }
    if (loops.size === 2) {
      const leftRoot = Math.max(...loops.get("CUT_LEFT").map(([x]) => x));
      const rightRoot = Math.min(...loops.get("CUT_RIGHT").map(([x]) => x));
      nearly(rightRoot - leftRoot, 25);
    }
  });
}
test("Maker DXF explicitly rejects an assembly without either panel", () => {
  assert.throws(() => makerDrawing.dxf(fixture({ leftInstalled: false, rightInstalled: false })), /консоль/i);
});

test("downloaded DXF uses developed span and blocks an unsupported twist", async () => {
  const model = fixture({ leftInstalled: false, dihedral: .4 });
  let blob, clicks = 0, message;
  runtime.VZ.ui = { State: { model }, toast: text => { message = text; } };
  runtime.VZ.workshopMeasurements = { revisionKey: () => "rev-test" };
  runtime.document = { createElement: () => ({ click: () => { clicks++; } }), getElementById: () => null };
  runtime.URL = { createObjectURL: value => { blob = value; return "blob:dxf"; }, revokeObjectURL() {} };
  runtime.Blob = Blob;
  runtime.setTimeout = () => {};
  makerDrawing.downloadDxf();
  assert.equal(clicks, 1);
  const payload = await blob.text();
  assert.match(payload, /^0\nSECTION\n2\nHEADER\n999\nVZLET revision rev-test/);
  const { loops, units } = readCutFile(payload);
  const xs = loops.get("CUT_RIGHT").map(point => point[0]);
  nearly(Math.max(...xs) - Math.min(...xs), 500 / Math.cos(.4));
  assert.equal(units, 4);
  model.wing.twist = .1;
  makerDrawing.downloadDxf();
  assert.equal(clicks, 1);
  assert.match(message, /круткой/);
});
