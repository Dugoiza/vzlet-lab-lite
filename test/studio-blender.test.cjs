const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { loadModules, SRC } = require("./load.cjs");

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
    "app-paper-planes-data",
    "app-studio-blender"
  ]).VZ;
}

test("studio-blender loads without DOM and builds all 7 real/free templates validly", () => {
  const VZ = app();
  const B = VZ.studioBlender;
  assert.ok(B);
  assert.equal(B.TEMPLATES.length, 7);
  for (const t of B.TEMPLATES) {
    const model = B.createFromTemplate(t.id);
    assert.ok(model && model.wing && model.fuselage, t.id);
    const checked = VZ.core.readModel(model);
    const mp = VZ.core.massProps(checked);
    if (t.id === "empty") {
      assert.equal(checked.fuselage.installed, false);
      assert.equal(checked.parts.length, 0);
      assert.equal(mp.total, 0);
      assert.equal(VZ.render3d.buildMesh(checked).faces.length, 0);
      assert.throws(() => VZ.physics.simulate(checked), /Расчёт полёта для сборки с нуля/);
    } else {
      assert.ok(VZ.core.hasFuselage(checked), t.id);
      assert.ok(Number.isFinite(mp.total) && mp.total > 0, t.id);
    }
  }
});

test("every paper plane converts to a valid 3D model for Builder, Tunnel and Field", () => {
  const VZ = app();
  const B = VZ.studioBlender;
  assert.ok(VZ.paperPlanesData.length >= 10);
  for (const plane of VZ.paperPlanesData) {
    const m = B.paperPlaneToModel(plane, { gsm: 80, paperClip: true });
    const checked = VZ.core.readModel(m);
    assert.equal(checked.skin.id, "paper", plane.id);
    assert.equal(checked.wing.airfoil, "flat", plane.id);
    const wg = VZ.core.wingGeometry(checked);
    assert.ok(wg.installedArea > 0, plane.id);
    const mp = VZ.core.massProps(checked);
    assert.ok(Number.isFinite(mp.total) && mp.total > 0.002 && mp.total < 0.15, `${plane.id}: mass=${mp.total}`);
  }
});

test("modal numeric parser and 3D transform delta respect axis locks, snapping and bounds", () => {
  const VZ = app();
  const B = VZ.studioBlender;
  assert.equal(B.parseModalNumber("25"), 25);
  assert.equal(B.parseModalNumber("-12,5"), -12.5);
  assert.equal(B.parseModalNumber("-"), null);
  assert.equal(B.snapValue(17.4, 5), 15);

  const part = {
    id: "test-1",
    name: "Куб",
    type: "box",
    size: { x: 0.1, y: 0.08, z: 0.05 },
    position: { x: 0.2, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    material: "foam",
    mass: null,
    color: "#e47d40"
  };

  const moved = B.applyTransformDelta(part, "move", "x", 0.023, 5);
  assert.ok(Math.abs(moved.position.x - 0.225) < 1e-6);
  assert.equal(moved.position.y, 0);

  const rotated = B.applyTransformDelta(part, "rotate", "z", (22 * Math.PI) / 180, 15);
  assert.ok(Math.abs((rotated.rotation.z * 180) / Math.PI - 15) < 1e-6);

  const scaled = B.applyTransformDelta(part, "scale", "all", 0.5, 0);
  assert.ok(Math.abs(scaled.size.x - 0.15) < 1e-6);
  assert.ok(Math.abs(scaled.size.y - 0.12) < 1e-6);
});

test("aviation CAD parts (rib, lipo3s, servo9g, winglet, etc.) build validly and update CG", () => {
  const VZ = app();
  const B = VZ.studioBlender;
  const C = VZ.core;
  const m = C.defaultModel();
  const baseCgX = C.massProps(m).cgX;

  const expectedKinds = ["winglet", "canard", "fin", "canopy", "nacelle", "rib", "spar", "bulkhead", "lipo3s", "esc30", "servo9g", "wheel", "sketch", "sheet"];
  assert.deepEqual(B.PRIMITIVES.map((p) => p.id), expectedKinds);

  for (const kind of expectedKinds) {
    const part = B.buildAviationPart(kind, m, 1);
    assert.ok(part && part.id && part.name, kind);
    VZ.partGeometry.validate([part]);
    const mesh = VZ.partGeometry.mesh(part);
    assert.ok(mesh.verts.length >= 6 && mesh.faces.length >= 4, `${kind} mesh`);
  }

  // Electronics have realistic masses and shift aircraft CG when placed near nose
  const lipo = B.buildAviationPart("lipo3s", m, 1);
  assert.equal(lipo.material, "custom");
  assert.equal(lipo.mass, 0.11);
  lipo.position.x = 0.06;

  const esc = B.buildAviationPart("esc30", m, 2);
  assert.equal(esc.mass, 0.025);

  const servo = B.buildAviationPart("servo9g", m, 3);
  assert.equal(servo.mass, 0.009);

  const withElec = C.readModel({ ...m, parts: [lipo, esc, servo] });
  const newCgX = C.massProps(withElec).cgX;
  assert.ok(newCgX < baseCgX, `expected forward electronics to move CG forward: ${newCgX} < ${baseCgX}`);

  // Winglet & rib are sketch profiles that triangulate and build cleanly
  const rib = B.buildAviationPart("rib", m, 4);
  assert.equal(rib.type, "sketch");
  assert.ok(rib.sketch.length >= 8);
  const winglet = B.buildAviationPart("winglet", m, 5);
  assert.equal(winglet.type, "sketch");
  assert.ok(Math.abs(winglet.rotation.x - (Math.PI / 2 - (12 * Math.PI) / 180)) < 1e-6);
});

test("standard-assembly live editing and 3D Move gizmo commit through editor.remember -> readModel -> save -> renderAll", () => {
  const VZ = app();
  const B = VZ.studioBlender;
  const C = VZ.core;

  let remembered = [];
  let saved = 0;
  let rendered = 0;
  let drawn = 0;
  let model = C.defaultModel();

  VZ.editor = {
    remember: (snap) => remembered.push(JSON.parse(JSON.stringify(snap)))
  };
  VZ.ui = {
    State: { model, selection: "wing", screen: "builder", editor: "blender" },
    save: () => { saved++; return true; },
    renderAll: () => { rendered++; },
    renderTree: () => {},
    renderInspector: () => {},
    drawBuilder: () => { drawn++; },
    toast: () => {}
  };

  // Wing edit
  const updatedWing = B.commitAssemblyEdit("wing", "spanMm", 1120);
  assert.ok(updatedWing);
  assert.ok(Math.abs(VZ.ui.State.model.wing.span - 1.12) < 1e-6);
  assert.equal(remembered.length, 2);
  assert.equal(saved, 1);
  assert.equal(rendered, 1);

  // Fuselage, tail, ballast, prop, gear, upperWing live edits
  B.commitAssemblyEdit("fuselage", "length", 740);
  assert.ok(Math.abs(VZ.ui.State.model.fuselage.length - 0.74) < 1e-6);

  B.commitAssemblyEdit("htail", "hSpan", 320);
  assert.ok(Math.abs(VZ.ui.State.model.tail.hSpan - 0.32) < 1e-6);

  B.commitAssemblyEdit("ballast", "massG", 45);
  assert.ok(Math.abs(VZ.ui.State.model.ballast.mass - 0.045) < 1e-6);

  B.commitAssemblyEdit("prop", "installed", true);
  B.commitAssemblyEdit("prop", "maxThrust", 1.65);
  assert.equal(VZ.ui.State.model.prop.installed, true);
  assert.ok(Math.abs(VZ.ui.State.model.prop.maxThrust - 1.65) < 1e-6);

  B.commitAssemblyEdit("gear", "installed", true);
  assert.equal(VZ.ui.State.model.gear.installed, true);

  B.commitAssemblyEdit("upperWing", "installed", true);
  B.commitAssemblyEdit("upperWing", "mountZMm", 125);
  assert.equal(VZ.ui.State.model.upperWing.installed, true);
  assert.ok(Math.abs(VZ.ui.State.model.upperWing.mountZ - 0.125) < 1e-6);

  // 3D Move gizmo specs & delta math for standard assemblies
  const wingSpec = B.assemblyGizmoSpec("wing", VZ.ui.State.model);
  assert.deepEqual(wingSpec.axes, ["x", "z"]);
  const movedWing = B.applyAssemblyGizmoDelta(VZ.ui.State.model, "wing", "z", 0.032, 5);
  assert.ok(Math.abs(movedWing.wing.mountZ - 0.03) < 1e-6);

  const propSpec = B.assemblyGizmoSpec("prop", VZ.ui.State.model);
  assert.deepEqual(propSpec.axes, ["x"]);
  const movedProp = B.applyAssemblyGizmoDelta(VZ.ui.State.model, "prop", "x", 0.04, 0);
  assert.ok(Math.abs(movedProp.prop.x - 0.07) < 1e-6);

  // Inspector renders live standard assembly inputs instead of a dead placeholder
  const fakeNodes = [];
  const fakeBody = {
    innerHTML: "",
    querySelector: (sel) => ({ onchange: null, onclick: null, value: "" }),
    querySelectorAll: (sel) => fakeNodes
  };
  VZ.ui.State.selection = "wing";
  B.renderInspector(fakeBody, null);
  assert.match(fakeBody.innerHTML, /data-bl-asm-field="spanMm"/);
  assert.match(fakeBody.innerHTML, /data-bl-asm-field="mountZMm"/);
  assert.doesNotMatch(fakeBody.innerHTML, /перейдите во вкладку/);
});

test("unlockAll state defaults to true, unlocks grade-gated options/tabs, and persists vzlet_unlock_all", () => {
  const storage = new Map();
  const makeNode = (tag = "div", attrs = {}) => {
    const node = {
      tagName: tag.toUpperCase(),
      dataset: { ...attrs },
      style: { setProperty: () => {} },
      classList: {
        _set: new Set(),
        toggle(c, force) { if (force === undefined) force = !this._set.has(c); if (force) this._set.add(c); else this._set.delete(c); return force; },
        add(...cs) { cs.forEach((c) => this._set.add(c)); },
        remove(...cs) { cs.forEach((c) => this._set.delete(c)); },
        contains(c) { return this._set.has(c); }
      },
      attributes: {},
      children: [],
      textContent: "",
      innerHTML: "",
      value: "",
      disabled: false,
      hidden: false,
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return this.attributes[k] ?? null; },
      addEventListener() {},
      querySelectorAll() { return []; },
      querySelector() { return null; },
      append(...xs) { this.children.push(...xs); },
      replaceChildren(...xs) { this.children = [...xs]; },
      closest() { return null; },
      getBoundingClientRect: () => ({ width: 800, height: 600, top: 0, left: 0, right: 800, bottom: 600 })
    };
    return node;
  };

  const option7 = makeNode("option", { minGrade: "7" });
  const option9 = makeNode("option", { minGrade: "9" });
  const analysisEl = {
    value: "airplane",
    selectedOptions: [{ disabled: false }],
    _options: [option7, option9]
  };
  const levelsEl = makeNode("div");
  levelsEl.querySelectorAll = (sel) => {
    if (sel === "[data-grade]") return [5, 6, 7, 8, 9].map((g) => makeNode("button", { grade: String(g) }));
    return [];
  };
  const unlockBtn = makeNode("button");
  const gradePicker = makeNode("select");
  const byId = new Map([
    ["tabs", makeNode("div")],
    ["levels", levelsEl],
    ["unlock-all-btn", unlockBtn],
    ["grade-picker", gradePicker],
    ["lab-analysis", analysisEl],
    ["scr-builder", makeNode("section")],
    ["builder-canvas", makeNode("canvas")],
    ["studio-edge-camera", makeNode("div")],
    ["studio-assembly-cancel", makeNode("button")],
    ["savechip", makeNode("div")],
    ["savetext", makeNode("span")]
  ]);

  const docEl = { dataset: {} };
  const ctx = {
    VZ: {},
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v))
    },
    location: { hash: "" },
    history: { replaceState: () => {} },
    addEventListener: () => {},
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    document: {
      readyState: "loading",
      documentElement: docEl,
      getElementById: (id) => byId.get(id) || null,
      querySelectorAll: (sel) => {
        if (sel === "#levels [data-grade]") return levelsEl.querySelectorAll("[data-grade]");
        if (sel === "#lab-analysis option[data-min-grade]") return [option7, option9];
        return [];
      },
      querySelector: () => null,
      addEventListener: () => {},
      createElement: (tag) => makeNode(tag)
    },
    window: null
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);

  for (const name of ["app-planform", "app-part-geometry", "app-core", "app-physics", "app-render3d"]) {
    vm.runInContext(fs.readFileSync(path.join(SRC, name + ".js"), "utf8"), ctx);
  }
  ctx.VZ.home = { init: () => {} };
  ctx.VZ.tools = { initLab: () => {}, leaveLab: () => {} };
  ctx.VZ.studio = { endGroup: () => {}, renderGroupInspector: () => false, filterTree: () => {}, syncGroup: () => {}, icon: () => "" };
  ctx.VZ.studioParts = { cancelPlacement: () => {}, stopFacePick: () => {}, isPlacing: () => false, isMoving: () => false, isPickingSupport: () => false };
  ctx.VZ.studioSolid = { close: () => {}, isEdgeOperation: () => false, isPlaneOperation: () => false, isSymmetryOperation: () => false, isWorkbench: () => false };
  ctx.VZ.drivePassportUI = { cancelMount: () => {} };
  ctx.VZ.equipmentUI = { cancel: () => {} };
  ctx.VZ.gearUI = { cancelPreview: () => {} };
  ctx.VZ.gearAssembly = { active: () => false };

  vm.runInContext(fs.readFileSync(path.join(SRC, "app-ui.js"), "utf8"), ctx);

  // Default unlockAll is true
  const ui = ctx.VZ.ui;
  assert.equal(ui.State.unlockAll, true);
  ui.State.inspTab = "pos";
  ui.setGrade(5);
  assert.equal(docEl.dataset.unlockAll, "true");
  assert.equal(docEl.dataset.grade, "5");
  assert.equal(option7.disabled, false);
  assert.equal(option9.disabled, false);
  assert.equal(ui.State.inspTab, "pos");

  // Switching unlockAll off persists "0" and re-enables grade gates
  ui.setUnlockAll(false);
  assert.equal(storage.get("vzlet_unlock_all"), "0");
  assert.equal(docEl.dataset.unlockAll, "false");
  assert.equal(option7.disabled, true);
  assert.equal(option9.disabled, true);
  assert.equal(ui.State.inspTab, "geo");

  // Turning unlockAll back on persists "1" and unlocks again
  ui.setUnlockAll(true);
  assert.equal(storage.get("vzlet_unlock_all"), "1");
  assert.equal(docEl.dataset.unlockAll, "true");
  assert.equal(option7.disabled, false);
  assert.equal(option9.disabled, false);
});

test("studio builder hides group toggle for <2 custom parts and renders ground shadow, silhouette & cobalt wash", () => {
  const mkEl = (id) => ({
    id,
    hidden: false,
    disabled: false,
    textContent: "",
    innerHTML: "",
    attributes: {},
    classList: {
      _s: new Set(),
      toggle(c, f) { if (f === undefined) f = !this._s.has(c); if (f) this._s.add(c); else this._s.delete(c); },
      add(c) { this._s.add(c); },
      remove(c) { this._s.delete(c); },
      contains(c) { return this._s.has(c); }
    },
    dataset: {},
    setAttribute(k, v) { this.attributes[k] = String(v); },
    getAttribute(k) { return this.attributes[k] ?? null; },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 })
  });

  const ids = new Map([
    ["scr-builder", mkEl("scr-builder")],
    ["studio-group-toggle", mkEl("studio-group-toggle")],
    ["studio-group-done", mkEl("studio-group-done")],
    ["studio-interior", mkEl("studio-interior")],
    ["tree", mkEl("tree")],
    ["studio-name", mkEl("studio-name")],
    ["studio-span-label", mkEl("studio-span-label")],
    ["studio-span", mkEl("studio-span")],
    ["studio-span-unit", mkEl("studio-span-unit")],
    ["studio-area", mkEl("studio-area")],
    ["studio-area-unit", mkEl("studio-area-unit")],
    ["studio-mass", mkEl("studio-mass")],
    ["studio-undo", mkEl("studio-undo")],
    ["studio-redo", mkEl("studio-redo")],
    ["studio-measure", mkEl("studio-measure")],
    ["studio-axis", mkEl("studio-axis")],
    ["builder-canvas", mkEl("builder-canvas")]
  ]);

  let roundRectCalls = [];
  const make2dCtx = (onFill = () => {}) => ({
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    shadowColor: "",
    shadowBlur: 0,
    shadowOffsetY: 0,
    textBaseline: "",
    textAlign: "",
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1 }),
    setTransform: () => {},
    save: () => {},
    restore: () => {},
    translate: () => {},
    scale: () => {},
    transform: () => {},
    clearRect: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    closePath: () => {},
    arc: () => {},
    roundRect: (...args) => roundRectCalls.push(args),
    fill: onFill,
    stroke: () => {},
    fillText: () => {},
    measureText: (t) => ({ width: String(t).length * 7 }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
    drawImage: () => {},
    setLineDash: () => {}
  });

  const ctxObj = {
    VZ: {},
    document: {
      documentElement: { dataset: {} },
      getElementById: (id) => ids.get(id) || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      createElement: () => ({ width: 1, height: 1, getContext: () => make2dCtx() })
    },
    window: null
  };
  ctxObj.globalThis = ctxObj;
  ctxObj.window = ctxObj;
  vm.createContext(ctxObj);
  for (const name of ["app-planform", "app-part-geometry", "app-core", "app-physics", "app-depth-renderer", "app-render3d", "app-builder-studio"]) {
    vm.runInContext(fs.readFileSync(path.join(SRC, name + ".js"), "utf8"), ctxObj);
  }

  const m = ctxObj.VZ.core.defaultModel();
  ctxObj.VZ.ui = { State: { model: m, selection: "wing", screen: "builder", viewMode: "iso", explode: 0 } };
  ctxObj.VZ.studioSolid = { isWorkbench: () => false, edgePreviewZoom: () => null, showMeasurements: () => false, faceMark: () => null };
  ctxObj.VZ.studioParts = { isPlacing: () => false, isPickingSupport: () => false, isPickingSolidFace: () => false, isMoving: () => false };
  ctxObj.VZ.editor = { canUndo: () => false, canRedo: () => false };

  // 0 custom parts -> hidden = true, disabled = true
  ctxObj.VZ.studio.syncGroup();
  assert.equal(ids.get("studio-group-toggle").hidden, true);
  assert.equal(ids.get("studio-group-toggle").disabled, true);

  // 1 custom part -> still hidden = true (< 2 parts), disabled = false
  m.parts = [{ id: "p1", name: "Нервюра", type: "box", size: { x: 0.1, y: 0.02, z: 0.003 }, position: { x: 0.25, y: 0.1, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, material: "balsa", mass: null, color: "#d4a373" }];
  ctxObj.VZ.studio.syncGroup();
  assert.equal(ids.get("studio-group-toggle").hidden, true);
  assert.equal(ids.get("studio-group-toggle").disabled, false);

  // 2 custom parts -> visible
  m.parts.push({ id: "p2", name: "Лонжерон", type: "box", size: { x: 0.006, y: 0.4, z: 0.006 }, position: { x: 0.28, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, material: "balsa", mass: null, color: "#c69c6d" });
  ctxObj.VZ.studio.syncGroup();
  assert.equal(ids.get("studio-group-toggle").hidden, false);

  // Render in iso view -> ground shadow + silhouette + callout pill
  const mesh = ctxObj.VZ.render3d.buildMesh(m);
  const cam = ctxObj.VZ.render3d.fitCamera(mesh, 0.76, 0.68, 800, 600, 22, 1.16);
  let drawCtxFills = 0;
  const drawCtx = make2dCtx(() => { drawCtxFills++; });
  ctxObj.VZ.studio.renderModel(drawCtx, mesh, cam, 800, 600, { studio: true, highlight: "wing", skin: "paper" });
  assert.equal(drawCtxFills, 1, "expected ground contact shadow fill on main ctx in iso view");
  ctxObj.VZ.studio.frame(drawCtx, mesh, cam, 800, 600, m, ctxObj.VZ.core.wingGeometry(m));
  assert.ok(roundRectCalls.length >= 1, "expected floating part callout pill in frame()");

  // Top view -> no ground contact shadow fill on main ctx
  drawCtxFills = 0;
  ctxObj.VZ.ui.State.viewMode = "top";
  ctxObj.VZ.studio.renderModel(drawCtx, mesh, cam, 800, 600, { studio: true, highlight: "wing", skin: "paper" });
  assert.equal(drawCtxFills, 0, "top view should not draw ground contact shadow on main ctx");
});
