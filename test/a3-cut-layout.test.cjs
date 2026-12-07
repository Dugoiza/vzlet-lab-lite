const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load.cjs");

test("A3 section follows a moved component, retains a manual station and shares print provenance", () => {
  const { VZ } = loadModules(["app-planform", "app-part-geometry", "app-core", "app-physics",
    "app-render3d", "app-drawing-sections", "app-workshop-measurements", "app-drawing"]);
  const model = VZ.core.defaultModel();
  VZ.ui = { State: { model } };
  const frame = VZ.partGeometry.preset("frame", model, "frame-1");
  model.parts = [frame];
  const drawing = VZ.drawing;
  drawing.cutSelection.partId = frame.id;
  const first = drawing.build();
  const original = drawing.latestCut;
  const name = drawing.sheetName();
  assert.match(first, /width="420mm" height="297mm"/);
  assert.match(first, /data-cut-part-id="frame-1"/);
  assert.match(first, /data-cut-mark="A-A"/);
  assert.match(first, /fill="url\(#cut-sheet-hatch\)" fill-rule="evenodd"/);
  assert.ok(first.includes(original.previewSvg.slice(original.previewSvg.indexOf("<g "), -6)
    .replaceAll("cut-preview-hatch", "cut-sheet-hatch")));
  assert.ok(name.includes(original.revisionId.slice(0,8)));
  frame.mount.offset.x += .05;
  const second = drawing.build();
  assert.notEqual(drawing.sheetName(), name);
  assert.ok(Math.abs(drawing.latestCut.data.xM-original.data.xM-.05)<1e-8);
  assert.notEqual(drawing.latestCut.revisionId, original.revisionId);
  assert.match(second, /data-cut-part-id="frame-1"/);
  model.parts = [];
  drawing.view = "top";
  const third = drawing.build();
  assert.equal(drawing.latestCut.selectedId, null);
  assert.equal(drawing.latestCut.missingPartId, frame.id);
  assert.match(third, /data-cut-mark="A-A"/);
  assert.doesNotMatch(third, /data-cut-part-id=/);
  assert.equal(drawing.cutSelection.stationM, drawing.latestCut.data.xM);
  drawing.cutSelection.stationM = model.fuselage.length * 2;
  drawing.build();
  assert.equal(drawing.latestCut.data.xM, model.fuselage.length);
});
