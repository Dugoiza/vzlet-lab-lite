const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load.cjs");

function app() {
  return loadModules([
    "app-lucide",
    "app-planform",
    "app-equipment-passports",
    "app-wiring",
    "app-wiring-routing",
    "app-tail-linkage",
    "app-ailerons",
    "app-gear-retainers",
    "app-gear-sockets",
    "app-gear-webs",
    "app-gear-assembly",
    "app-part-geometry",
    "app-drive-passports",
    "app-core",
    "app-physics",
    "app-render3d",
    "app-airframe-advisor",
    "app-paper-planes-data",
    "app-studio-blender"
  ]).VZ;
}

test("analyzeAirframe computes real rootMomentNm, spar/ribs, plywood firewall, gear plate & dihedral joiner", () => {
  const VZ = app();
  const A = VZ.airframeAdvisor;
  const C = VZ.core;

  // 1. Default glider (span 0.90 m > 0.72 m, no motor, no gear)
  const glider = C.defaultModel();
  const rGlider = A.analyzeAirframe(glider);
  assert.equal(rGlider.nMax, 4.0);
  assert.ok(Number.isFinite(rGlider.rootMomentNm) && rGlider.rootMomentNm > 0);
  assert.ok(rGlider.ribs.perHalfSpan >= 6 && rGlider.ribs.perHalfSpan <= 16);
  assert.ok(rGlider.ribs.spacingMm >= 60 && rGlider.ribs.spacingMm <= 100);
  assert.equal(rGlider.ribs.hasPlywoodRootRibs, true); // span 0.9m > 0.85m
  assert.ok(rGlider.plywoodZones.some((z) => z.id === "dihedral-joiner"));
  assert.ok(!rGlider.plywoodZones.some((z) => z.id === "firewall"));
  assert.ok(!rGlider.plywoodZones.some((z) => z.id === "gear-plate"));
  assert.ok(rGlider.massBreakdown.totalEstimateG > 0);

  // 2. Motor plane with A2212 passport + landing gear + heavier wing (high root moment)
  const motorPlane = C.defaultModel();
  motorPlane.wing.span = 1.25;
  motorPlane.wing.rootChord = 0.17;
  motorPlane.prop.installed = true;
  motorPlane.prop.passportId = "a2212-10t-1400-8040-v1";
  motorPlane.prop.batteryMass = 0.14;
  motorPlane.gear.installed = true;
  motorPlane.ballast.mass = 0.18;
  const rMotor = A.analyzeAirframe(motorPlane);

  assert.ok(rMotor.rootMomentNm > rGlider.rootMomentNm);
  assert.ok(rMotor.rootMomentNm > 0.95, `expected heavy moment > 0.95, got ${rMotor.rootMomentNm}`);
  assert.equal(rMotor.spar.tier, "heavy");
  assert.match(rMotor.spar.title, /6×6/);
  assert.ok(rMotor.plywoodZones.some((z) => z.id === "firewall" && z.thicknessMm === 3 && /M3 16×19/.test(z.detail)));
  assert.ok(rMotor.plywoodZones.some((z) => z.id === "gear-plate" && z.thicknessMm === 3));
  assert.ok(rMotor.plywoodZones.some((z) => z.id === "battery-tray" && z.thicknessMm === 2));
  assert.ok(rMotor.plywoodZones.some((z) => z.id === "dihedral-joiner"));
  assert.ok(rMotor.thrustN > 5);
  assert.ok(rMotor.massBreakdown.electronicsG > 150);

  // 3. Light small-span glider (span 0.56 m <= 0.72 m -> light spar, no dihedral joiner if moment <= 0.55)
  const mini = C.defaultModel();
  mini.wing.span = 0.56;
  mini.wing.rootChord = 0.09;
  mini.fuselage.length = 0.42;
  const rMini = A.analyzeAirframe(mini);
  assert.ok(rMini.rootMomentNm < 0.35, `expected light moment < 0.35, got ${rMini.rootMomentNm}`);
  assert.equal(rMini.spar.tier, "light");
  assert.match(rMini.spar.title, /Бальза 4×4/);
  assert.ok(!rMini.plywoodZones.some((z) => z.id === "dihedral-joiner"));
  assert.equal(rMini.ribs.hasPlywoodRootRibs, false);
});

test("buildInternalStructureMesh generates valid finite 3D faces across default glider, motor plane & biplane", () => {
  const VZ = app();
  const A = VZ.airframeAdvisor;
  const C = VZ.core;

  const glider = C.defaultModel();

  const motorPlane = C.defaultModel();
  motorPlane.prop.installed = true;
  motorPlane.prop.mountMode = "wing-embedded";
  motorPlane.gear.installed = true;

  const biplane = C.defaultModel();
  biplane.upperWing.installed = true;
  biplane.prop.installed = true;
  biplane.prop.mountMode = "nose-recessed";

  for (const [label, model] of [["glider", glider], ["motorPlane", motorPlane], ["biplane", biplane]]) {
    const frame = A.buildInternalStructureMesh(model);
    assert.ok(frame.verts.length > 100, `${label}: expected rich internal vertices`);
    assert.ok(frame.faces.length > 60, `${label}: expected rich internal faces`);
    for (const v of frame.verts) {
      assert.ok(Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z), `${label}: finite vertex`);
    }
    for (const f of frame.faces) {
      assert.equal(f.part, "internal-frame", `${label}: part tag`);
      assert.ok(f.v.length >= 3 && f.v.every((idx) => idx >= 0 && idx < frame.verts.length), `${label}: valid face indices`);
      assert.match(f.color, /^#[\da-f]{6}$/i, `${label}: valid hex color`);
    }

    // Opt-in via buildMesh(..., { showInternalFrame: true }) preserves default buildMesh without flag
    const baseMesh = VZ.render3d.buildMesh(model);
    assert.ok(!baseMesh.faces.some((f) => f.part === "internal-frame"), `${label}: default buildMesh unchanged`);
    const withFrame = VZ.render3d.buildMesh(model, { showInternalFrame: true });
    assert.ok(withFrame.faces.some((f) => f.part === "internal-frame"), `${label}: opt-in frame included`);
    assert.equal(withFrame.verts.length, baseMesh.verts.length + frame.verts.length);
  }

  // applyPlywoodAndSparParts adds valid partGeometry birch plywood & spar parts into model.parts
  const applied = A.applyPlywoodAndSparParts(motorPlane);
  assert.ok(applied.count >= 2);
  VZ.partGeometry.validate(applied.model.parts);
  assert.ok(applied.model.parts.some((p) => p.id === "adv-ply-firewall"));
  assert.ok(applied.model.parts.some((p) => p.id === "adv-main-spar"));
});

test("propMesh supports nose-recessed, wing-embedded & pylon-top cleanly with finite vertices", () => {
  const VZ = app();
  const C = VZ.core;

  const base = C.defaultModel();
  base.prop.installed = true;
  base.prop.maxThrust = 1.6;
  const legacyMesh = VZ.render3d.propMesh(base);

  const modes = ["nose-recessed", "wing-embedded", "pylon-top"];
  const centersZ = {};

  for (const mode of modes) {
    const m = C.defaultModel();
    m.prop.installed = true;
    m.prop.maxThrust = 1.6;
    m.prop.mountMode = mode;
    if (mode === "wing-embedded") m.prop.x = m.fuselage.wingStation;
    if (mode === "pylon-top") m.prop.x = m.fuselage.wingStation + 0.02;

    const pm = VZ.render3d.propMesh(m);
    assert.ok(pm.verts.length > legacyMesh.verts.length, `${mode}: includes plywood cradle & fairing geometry`);
    assert.ok(pm.faces.some((f) => f.color === "#d4ad7a"), `${mode}: includes birch plywood mount faces`);
    for (const v of pm.verts) {
      assert.ok(Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z), `${mode}: finite vertex`);
    }
    for (const f of pm.faces) {
      assert.ok(f.v.length >= 3 && f.v.every((idx) => idx >= 0 && idx < pm.verts.length), `${mode}: valid face indices`);
    }

    const propVerts = pm.faces.filter((f) => f.group === "prop").flatMap((f) => f.v.map((i) => pm.verts[i]));
    centersZ[mode] = propVerts.reduce((s, v) => s + v.z, 0) / propVerts.length;

    // Also verify full buildMesh succeeds cleanly
    const full = VZ.render3d.buildMesh(m);
    assert.ok(full.verts.every((v) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)));
  }

  // Pylon-top thrust line is clearly elevated above nose/wing-embedded
  assert.ok(centersZ["pylon-top"] > centersZ["wing-embedded"] + 0.03, `pylonZ=${centersZ["pylon-top"]} vs wingZ=${centersZ["wing-embedded"]}`);

  // studioBlender editStandardAssembly switches mountMode and repositions prop.x cleanly
  const switched = VZ.studioBlender.editStandardAssembly(base, "prop", "mountMode", "wing-embedded");
  assert.equal(switched.prop.mountMode, "wing-embedded");
  assert.ok(Math.abs(switched.prop.x - base.fuselage.wingStation) < 1e-6);
});

test("partThumbSvg returns valid non-empty SVG strings for every aviation part in PRIMITIVES", () => {
  const VZ = app();
  const B = VZ.studioBlender;
  assert.ok(Array.isArray(B.PRIMITIVES) && B.PRIMITIVES.length >= 14);

  const seen = new Set();
  for (const item of B.PRIMITIVES) {
    const svg = B.partThumbSvg(item.id);
    assert.equal(typeof svg, "string", item.id);
    assert.ok(svg.startsWith("<svg") && svg.includes("</svg>"), `${item.id}: valid <svg> wrapper`);
    assert.ok(svg.includes("viewBox="), `${item.id}: has viewBox`);
    assert.ok(svg.includes("data-lucide="), item.id + ": upstream Lucide artwork");
    seen.add(svg);
  }
  assert.equal(seen.size, B.PRIMITIVES.length, "each named aviation part has a distinct Lucide glyph");

  // Sculpted aviation parts use real sketch silhouettes (not plain boxes for nacelle, servo9g, rib, canopy, bulkhead)
  const m = VZ.core.defaultModel();
  for (const kind of ["canopy", "nacelle", "rib", "winglet", "canard", "fin", "bulkhead", "servo9g"]) {
    const part = B.buildAviationPart(kind, m, 1);
    assert.equal(part.type, "sketch", `${kind} should use sculpted sketch profile`);
    VZ.partGeometry.validate([part]);
    const mesh = VZ.partGeometry.mesh(part);
    assert.ok(mesh.verts.length >= 12 && mesh.faces.length >= 8, `${kind} produces solid 3D mesh`);
  }

  // Studio 3D inspector renders Auto-Airframe card, motor mount selector, and visual SVG part cards; filterVisibleMesh injects internal frame when showFrame=true
  m.prop.installed = true;
  VZ.ui = { State: { model: m, selection: "prop", screen: "builder", editor: "blender" }, save: () => {}, renderAll: () => {}, drawBuilder: () => {}, toast: () => {} };
  const fakeBody = {
    innerHTML: "",
    querySelector: () => ({ onchange: null, onclick: null, value: "" }),
    querySelectorAll: () => []
  };
  B.renderInspector(fakeBody, null);
  assert.match(fakeBody.innerHTML, /Автокаркас и усиления из фанеры/);
  assert.match(fakeBody.innerHTML, /data-af-toggle-frame/);
  assert.match(fakeBody.innerHTML, /data-af-apply-parts/);
  assert.match(fakeBody.innerHTML, /data-bl-mount-mode="nose-recessed"/);
  assert.match(fakeBody.innerHTML, /data-bl-mount-mode="wing-embedded"/);
  assert.match(fakeBody.innerHTML, /data-bl-mount-mode="pylon-top"/);
  assert.match(fakeBody.innerHTML, /class="bl-part-thumb"><svg/);

  const baseMesh = VZ.render3d.buildMesh(m);
  VZ.airframeAdvisor.showFrame = false;
  assert.equal(B.filterVisibleMesh(baseMesh).faces.some((f) => f.part === "internal-frame"), false);
  VZ.airframeAdvisor.showFrame = true;
  assert.equal(B.filterVisibleMesh(baseMesh).faces.some((f) => f.part === "internal-frame"), true);
  VZ.airframeAdvisor.showFrame = false;
});
