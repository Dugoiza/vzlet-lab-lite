const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load.cjs");
const scratchFoamGlider = require("./fixtures/scratch-foam-glider.cjs");
const { VZ } = loadModules([
  "app-planform", "app-equipment-passports", "app-wiring", "app-wiring-routing", "app-tail-linkage", "app-ailerons",
  "app-gear-retainers", "app-gear-sockets", "app-gear-webs", "app-gear-assembly", "app-part-geometry", "app-drive-passports",
  "app-core", "app-physics", "app-render3d", "app-drawing-sections", "app-paper-planes-data", "app-paper-planes", "app-studio-blender",
  "app-workshop-measurements", "app-fabrication", "app-project-views", "app-drawing"
]);
const F = VZ.fabrication;

test("the saved custom glider's lateral extent agrees with its three-view drawing", () => {
  const C = VZ.core, R = VZ.render3d;
  const reopen = model => C.readModel(JSON.parse(JSON.stringify(model)));
  let model = scratchFoamGlider(VZ);
  for (const widthMm of [360, 400]) {
    model.parts.find(part => part.id === "wing-sheet").size.y = widthMm / 1000;
    model = reopen(model);
    const lateral = R.lateralDimension(model, C.wingGeometry(model), null);
    assert.equal(lateral.isWingSpan, false);
    assert.ok(Math.abs(lateral.valueM * 1000 - widthMm) < 1e-6);
    assert.ok(Math.abs(VZ.projectViews.page(model, false, "A4").dimensions.y - widthMm) < 1e-6);
  }

  const original = model.parts.find(part => part.id === "wing-sheet");
  const yaw = Math.PI / 6;
  model.parts[model.parts.indexOf(original)] = {
    ...VZ.partGeometry.resolvedPart(original, model),
    joint: null,
    rotation: { x: 0, y: 0, z: yaw }
  };
  model = reopen(model);
  const expectedMm = 400 * Math.cos(yaw) + 68 * Math.sin(yaw);
  const rotated = R.lateralDimension(model, C.wingGeometry(model), null);
  assert.ok(Math.abs(rotated.valueM * 1000 - expectedMm) < 1e-6);
  assert.ok(Math.abs(VZ.projectViews.page(model, false, "A4").dimensions.y - expectedMm) < 1e-6);
});

test("profiled wings retain their span and an empty assembly has no span", () => {
  const C = VZ.core, R = VZ.render3d;
  const poisk = C.defaultModel();
  poisk.wing.span = 1.12;
  const span = R.lateralDimension(poisk, C.wingGeometry(poisk), null);
  assert.equal(span.isWingSpan, true);
  assert.ok(Math.abs(span.valueM * 1000 - 1120) < 1e-6);
  assert.ok(Math.abs(VZ.projectViews.page(poisk, false, "A4").dimensions.y - 1120) < 1e-6);

  const empty = VZ.studioBlender.createFromTemplate("empty");
  assert.deepEqual(R.lateralDimension(empty, C.wingGeometry(empty), null), { valueM: null, isWingSpan: true });
});
const zero = { x:0, y:0, z:0 };
function part(id, material, type = "box") {
  return { id, name:id, material, type, size:{x:.08,y:.025,z:.003},
    position:{x:.22,y:0,z:.04}, rotation:{...zero}, color:"#c2ab72", mass:material==="custom"?.01:null };
}

test("current model determines stock, part numbers, real connection order and redraw revision", () => {
  const m = VZ.core.defaultModel();
  const plate = part("foam-panel", "foam"), rail = part("wood-rail", "balsa");
  plate.mount = {surface:"fuselage",station:.4,offset:{...zero}};
  rail.joint = {parentId:plate.id,offset:{x:0,y:0,z:.003},rotation:{...zero}};
  m.parts = [rail,plate];
  const guide = F.plan(m);
  const a = guide.parts.find(p=>p.id===plate.id), b = guide.parts.find(p=>p.id===rail.id);
  assert.equal(a.parent,"fuse");
  assert.equal(b.parent,a.id);
  assert(guide.steps.indexOf(a) < guide.steps.indexOf(b));
  assert.equal(a.recipe.thickness,3);
  assert.equal(a.recipe.medium,"foam");
  assert.equal(b.recipe.medium,"wood");
  assert.equal(a.number,F.numberOf(m,a.id));
  assert.equal(a.size.join("/"),"80/25/3");
  const cuts = F.cutContours(guide);
  assert.deepEqual(cuts.map(p=>p.id).sort(),["foam-panel","wood-rail"]);
  for (const cut of cuts) {
    assert.equal(cut.number,F.numberOf(m,cut.id));
    assert.equal(Math.max(...cut.points.map(p=>p[0]))-Math.min(...cut.points.map(p=>p[0])),80);
  }
  const rotated = structuredClone(m);
  rotated.parts[0].joint.rotation.x = Math.PI/6;
  assert.notEqual(F.plan(rotated).revision,guide.revision);
  rotated.parts.splice(0,1);
  assert(!F.cutContours(F.plan(rotated)).some(p=>p.id===rail.id));
  assert.equal(m.parts[0].joint.rotation.x,0);
});

test("individual 1:1 section includes the chosen rotated part and a fresh revision", () => {
  const m=VZ.core.defaultModel();
  m.parts=[part("cut-panel","foam")];
  function section(model) {
    const mesh=VZ.render3d.buildMesh(model);
    const selection=VZ.sections.partSections(model,mesh).find(p=>p.id==="cut-panel");
    assert(selection);
    return VZ.sections.partSection(model,mesh,selection,.5);
  }
  const base=section(m);
  assert.match(base.svg,/data-part-id="cut-panel" data-part-number="21"/);
  assert.ok(Math.abs(Math.max(...base.segments.flat().map(p=>p[0])) - Math.min(...base.segments.flat().map(p=>p[0])) - 25) < .0001);
  m.parts[0].rotation.x=.62;
  const rotated=section(m);
  assert.notDeepEqual(rotated.segments,base.segments);
  assert.notEqual(rotated.svg.match(/data-revision="([^"]+)"/)[1],base.svg.match(/data-revision="([^"]+)"/)[1]);
  assert.match(rotated.svg,/h 100"/);
});

test("authored paper folding plan is withheld for changed shapes; unresolved joints are reported", () => {
  const plane=VZ.paperPlanesData.find(p=>p.id==="classic-dart");
  const paper=VZ.studioBlender.paperPlaneToModel(plane,{gsm:90,paperClip:true});
  const ready=F.plan(paper);
  assert.equal(ready.kind,"paper");
  assert.equal(ready.parts[0].number,F.numberOf(paper,"wingL"));
  assert.equal(ready.parts[0].size.join("/"),"210/297");
  assert.equal(ready.paperMass.clipMassG,.5);
  paper.wing.dihedral+=.05;
  assert(F.plan(paper).issues.some(x=>x.code==="no-folds"));
  const m=VZ.core.defaultModel(), a=part("a","custom"), b=part("b","balsa"), c=part("separate","foam","cylinder");
  a.joint={parentId:b.id,offset:{...zero},rotation:{...zero}};
  b.joint={parentId:a.id,offset:{...zero},rotation:{...zero}};
  m.parts=[a,b,c];
  const guide=F.plan(m);
  assert.deepEqual(guide.issues.filter(x=>x.code==="cycle").map(x=>x.id).sort(),["a","b"]);
  assert(guide.issues.some(x=>x.id===c.id&&x.code==="isolated"));
  assert(guide.issues.some(x=>x.id===a.id&&x.code==="unknown-material"));
  assert(!F.cutContours(guide).some(x=>x.id===c.id));
});

test("a from-scratch glider has physical flat stock, real joins, and no donor hull after reopening", () => {
  const { core: C, partGeometry: G, projectViews, render3d, sections } = VZ;
  const model = C.readModel(JSON.parse(JSON.stringify(scratchFoamGlider(VZ))));
  const guide = F.plan(model);
  const ids = ["fin-sheet", "spine-sheet", "tail-sheet", "wing-sheet"];
  assert.equal(C.hasFuselage(model), false);
  assert.deepEqual(Array.from(guide.parts, p => p.id).sort(), ids);
  assert.equal(guide.issues.length, 0);
  assert.equal(guide.baseId, "spine-sheet");
  assert.equal(guide.mass.fuseMass, 0);
  assert(!guide.mass.parts.some(part => part.id === "fuse"));
  assert(Math.abs(guide.mass.total - G.resolvedParts(model).reduce((sum, p) => sum + G.properties(p).mass, 0)) < 1e-12);
  assert.deepEqual([...new Set(Array.from(render3d.buildMesh(model).faces, f => f.part))].sort(),
    ids.map(id => "custom-" + id));
  assert.equal(G.mountPoint(model, { surface: "fuselage", station: .4 }), null);
  assert.throws(() => C.readModel({ ...model, fuselage: { ...model.fuselage, installed: "false" } }), /признак установки/);

  assert.deepEqual(Array.from(guide.steps, p => p.id), ["spine-sheet", "wing-sheet", "tail-sheet", "fin-sheet"]);
  assert(guide.parts.every(p => p.recipe.thickness === 3 && (p.id === guide.baseId || p.anchor)));
  assert.equal(guide.parts.filter(p => p.foamJoin).length, 3);
  const gap = structuredClone(model);
  gap.parts.find(part => part.id === "fin-sheet").joint.offset.z += .001;
  assert(F.plan(gap).issues.some(issue => issue.id === "fin-sheet" && issue.code === "contact-gap"));
  const cut = F.cutContours(guide), a4 = projectViews.page(model);
  const tiles = VZ.drawing.buildCutPages(cut, model.name, guide.revision);
  assert.equal(a4.revision, guide.revision);
  assert.equal(a4.dimensions.x.toFixed(3), "260.000");
  assert.equal(a4.dimensions.y.toFixed(3), "360.000");
  assert.equal(a4.dimensions.z.toFixed(3), "49.000");
  assert.equal((a4.svg.match(/data-overview-view=/g) || []).length, 3);
  assert(!a4.svg.includes('data-view-part="fuse"'));
  for (const part of guide.parts) {
    assert(a4.svg.includes('data-view-part="' + part.id + '" data-part-number="' + part.number + '"'));
    assert(tiles.html.includes('data-cut-id="' + part.id + '" data-part-number="' + part.number + '"'));
  }
  assert(tiles.html.includes('data-revision="' + a4.revision + '"'));
  const prepared = sections.prepareAssembly(model);
  assert(Math.abs(prepared.minXM + .020) < 1e-9);
  const x = sections.assemblyAtX(prepared, -.01);
  assert.equal(x.hull.length, 0);
  assert.deepEqual(Array.from(x.parts, p => p.id), ["spine-sheet"]);

  const fin = model.parts.find(part => part.id === "fin-sheet");
  model.parts = model.parts.map(p => p === fin ? G.detached(p, model) : p);
  const detached = F.plan(C.readModel(JSON.parse(JSON.stringify(model))));
  assert.notEqual(detached.revision, guide.revision);
  assert.equal(detached.baseId, guide.baseId);
  assert.deepEqual(Array.from(detached.issues, p => [p.id, p.code]), [["fin-sheet", "isolated"]]);
  assert.deepEqual(Array.from(detached.parts, p => p.number), Array.from(guide.parts, p => p.number));

  const trim = C.defaultModel();
  assert(C.hasFuselage(trim));
  assert(render3d.buildMesh(trim).faces.some(f => f.part === "fuse"));
  assert(F.plan(trim).parts.some(p => p.id === "fuse" && p.issues.some(x => x.code === "missing-stock")));
});
