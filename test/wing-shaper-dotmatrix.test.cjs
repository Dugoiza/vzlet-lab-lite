const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load.cjs");

function loadWingStack() {
  return loadModules([
    "app-planform",
    "app-drive-passports",
    "app-core",
    "app-physics",
    "app-part-geometry",
    "app-render3d",
    "app-airflow-volume",
    "app-wing-shaper",
    "app-shapr-flow",
    "app-dot-matrix"
  ]);
}

test("customFoil teardrop parameters change 3D section thickness, camber, and steadyAero physics", () => {
  const { VZ } = loadWingStack();
  const thin = VZ.core.defaultModel();
  thin.wing.customFoil = { thickness: 0.04, camber: 0.0, maxThickPos: 0.30, leRadius: 0.55 };
  const validatedThin = VZ.core.readModel(thin);

  const thickTeardrop = VZ.core.defaultModel();
  thickTeardrop.wing.customFoil = { thickness: 0.16, camber: 0.06, maxThickPos: 0.25, leRadius: 1.35 };
  const validatedThick = VZ.core.readModel(thickTeardrop);

  const secThin = VZ.render3d.airfoilSection(validatedThin.wing, 0.28);
  const secThick = VZ.render3d.airfoilSection(validatedThick.wing, 0.28);
  assert.ok((secThick.upper - secThick.lower) > (secThin.upper - secThin.lower) * 3, "16% teardrop is >3x thicker than 4% blade");
  assert.ok(0.5 * (secThick.upper + secThick.lower) > 0.03, "6% camber shifts midline upward");

  const aeroThin = VZ.core.steadyAero(validatedThin, 12, 4, 1.225);
  const aeroThick = VZ.core.steadyAero(validatedThick, 12, 4, 1.225);
  assert.ok(aeroThick.lift > aeroThin.lift * 1.4, "cambered teardrop produces higher low-speed lift");
  assert.ok(aeroThick.vStall < aeroThin.vStall, "thick cambered teardrop has lower stall speed");
});

test("wingShaper presets including an elliptical wing produce valid analytic 3D meshes", () => {
  const { VZ } = loadWingStack();
  let m = VZ.core.defaultModel();
  for (const preset of VZ.wingShaper.presets) {
    m = VZ.wingShaper.applyPreset(preset.id, m);
    assert.ok(m && m.wing.customFoil);
    const mesh = VZ.render3d.buildMesh(m);
    assert.ok(mesh.verts.length > 60 && mesh.faces.length > 40, `mesh valid for preset ${preset.id}`);
  }
  assert.equal(VZ.wingShaper.applyUiucProfile("clarky", m), null);
  const handles = VZ.wingShaper.computeWing3DHandles(m);
  assert.equal(handles.length, 4, "4 Flyout 3D handles computed on wing");
});

test("dotMatrix and shaprFlow expose 4 Dot Matrix themes and 12 curated multi-node real GLBs", () => {
  const { VZ } = loadWingStack();
  assert.deepEqual(VZ.dotMatrix.themes, ["dot-aero", "halftone", "dot-wave", "dot-chromatic"]);
  assert.equal(VZ.shaprFlow.featuredRealGlbs.length, 12);
  assert.ok(VZ.shaprFlow.featuredRealGlbs.some((a) => a.nodes === 261 && a.name.includes("Cessna 152")));
});

test("analytic zero-camber section, upperWing isolation, 3D vortex-panel coupling, and 7-arg unprojectToPlane", () => {
  const { VZ } = loadWingStack();

  // A symmetric analytic section keeps its midline at zero.
  const zeroCamberWing = {
    airfoil: "camber",
    customFoil: { thickness: 0.12, camber: 0, maxThickPos: 0.30, leRadius: 1.0 }
  };
  const secMid = VZ.render3d.airfoilSection(zeroCamberWing, 0.50);
  const midCamber = 0.5 * (secMid.upper + secMid.lower);
  assert.ok(Math.abs(midCamber) < 1e-12);

  // 2. Biplane upperWing does not inherit lower wing customFoil unless explicitly set
  const biplane = VZ.core.defaultModel();
  biplane.upperWing.installed = true;
  biplane.upperWing.airfoil = "flat";
  biplane.wing.customFoil = { thickness: 0.22, camber: 0.08, maxThickPos: 0.28, leRadius: 1.3 };
  const meshBi = VZ.render3d.buildMesh(VZ.core.readModel(biplane));
  const upFaces = meshBi.faces.filter((f) => f.part === "upperWingR");
  const loFaces = meshBi.faces.filter((f) => f.part === "wingR");
  const zSpanOf = (faces) => {
    let zMin = Infinity, zMax = -Infinity;
    for (const f of faces) for (const idx of f.v) {
      zMin = Math.min(zMin, meshBi.verts[idx].z);
      zMax = Math.max(zMax, meshBi.verts[idx].z);
    }
    return zMax - zMin;
  };
  assert.ok(zSpanOf(loFaces) > zSpanOf(upFaces) * 2.5, "lower 22% customFoil does not leak into flat upperWing");

  // 3. 3D vortex-panel solver (airflowVolume.solve) responds to sculpted teardrop camber
  const sym = VZ.core.defaultModel();
  sym.wing.customFoil = { thickness: 0.12, camber: 0.0, maxThickPos: 0.30, leRadius: 1.0 };
  const cambered = VZ.core.defaultModel();
  cambered.wing.customFoil = { thickness: 0.12, camber: 0.07, maxThickPos: 0.30, leRadius: 1.0 };
  const solSym = VZ.airflowVolume.solve(VZ.core.readModel(sym), { speed: 12, alpha: 0, streamlines: false });
  const solCam = VZ.airflowVolume.solve(VZ.core.readModel(cambered), { speed: 12, alpha: 0, streamlines: false });
  const gammaSym = solSym.panels.filter((p) => p.surface === "wingR").reduce((s, p) => s + p.circulation, 0);
  const gammaCam = solCam.panels.filter((p) => p.surface === "wingR").reduce((s, p) => s + p.circulation, 0);
  assert.ok(gammaCam > gammaSym + 0.05, `3D vortex-panel circulation responds to customFoil camber (${gammaCam} > ${gammaSym})`);

  // 4. 3D wing handles separate tipSpanSweep and tipChord and unproject with 7-arg signature
  const handles = VZ.wingShaper.computeWing3DHandles(VZ.core.readModel(cambered));
  const hSpan = handles.find((h) => h.id === "tipSpanSweep");
  const hTipChord = handles.find((h) => h.id === "tipChord");
  assert.ok(Math.abs(hTipChord.world.x - hSpan.world.x) > 0.04, "tipSpanSweep and tipChord handles are spatially separated");
  const cam = VZ.render3d.makeCamera(0.75, 0.45, 1.4, { x: 0.25, y: 0, z: 0 });
  const screenPt = VZ.render3d.project(cam, hSpan.world, 800, 600);
  const worldBack = VZ.render3d.unprojectToPlane(cam, screenPt.x, screenPt.y, 800, 600, "z", hSpan.world.z);
  assert.ok(worldBack && Math.abs(worldBack.y - hSpan.world.y) < 1e-4, "7-arg unprojectToPlane round-trips wingtip handle");
});
