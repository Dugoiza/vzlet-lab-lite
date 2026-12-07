const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load.cjs");

function loadStack() {
  return loadModules([
    "app-planform",
    "app-drive-passports",
    "app-core",
    "app-physics",
    "app-part-geometry",
    "app-render3d",
    "app-museum-data",
    "app-aircraft-evolution",
    "app-aircraft",
    "app-curriculum",
    "app-stories-data",
    "app-stories"
  ]);
}

function partCentroid(mesh, partId) {
  const ids = new Set(mesh.faces.filter((f) => f.part === partId).flatMap((f) => f.v));
  assert.ok(ids.size > 0, `expected faces for part "${partId}"`);
  let x = 0, y = 0, z = 0;
  for (const i of ids) {
    const v = mesh.verts[i];
    x += v.x / ids.size;
    y += v.y / ids.size;
    z += v.z / ids.size;
  }
  return { x, y, z };
}

test("Эволюционный атлас содержит 10 самолётов в строгом хронологическом порядке 1903→2025 с HTTPS-источниками", () => {
  const { VZ } = loadStack();
  const list = VZ.aircraftEvolution.list;
  const expectedIds = [
    "wright-1903",
    "sopwith-1917",
    "u2-1928",
    "i16-1937",
    "an2-1947",
    "skyhawk-1956",
    "ekranoplan-km-1966",
    "tu144-1968",
    "an225-1988",
    "school86-rc-2025"
  ];
  assert.deepEqual(list.map((a) => a.id), expectedIds);

  let prevYear = 0;
  for (const a of list) {
    assert.ok(a.year > prevYear, `year must increase strictly: ${a.id}`);
    prevYear = a.year;
    assert.ok(a.name.length > 5 && a.breakthrough.length > 20);
    assert.ok(a.length > 0 && a.span > 0 && a.height > 0 && a.mtow > 0);
    assert.match(a.source, /^https:\/\//, `HTTPS source required for ${a.id}`);
    const parts = VZ.aircraftEvolution.partsFor(a);
    for (const p of parts) {
      assert.ok(a.partsInfo[p.id] && a.partsInfo[p.id].what && a.partsInfo[p.id].evo, `missing partsInfo.${p.id} for ${a.id}`);
    }
  }
});

test("Многокомпонентный 3D-разбор, внутренние нервюры и поэтапная хореография разноса инвариантны для всех 10 самолётов", () => {
  const { VZ } = loadStack();
  const ev = VZ.aircraftEvolution;

  for (const a of ev.list) {
    const m0 = ev.buildEvolutionMesh(a.id, 0);
    const mEarly = ev.buildEvolutionMesh(a.id, 0.20);
    const mMid = ev.buildEvolutionMesh(a.id, 0.55);
    const m1 = ev.buildEvolutionMesh(a.id, 1.0);

    assert.ok(m0.verts.length > 50 && m0.faces.length > 30, `${a.id} must have substantial geometry`);
    assert.ok(m0.verts.every((v) => [v.x, v.y, v.z].every(Number.isFinite)), `${a.id} finite vertices`);
    assert.ok(m0.faces.every((f) => f.v.length >= 3 && f.v.every((i) => i >= 0 && i < m0.verts.length)), `${a.id} valid face indices`);

    assert.equal(m0.verts.length, m1.verts.length, `${a.id} vertex count invariant across explode`);
    assert.equal(m0.faces.length, m1.faces.length, `${a.id} face count invariant across explode`);
    assert.equal(m0.guideLines.length, 0, `${a.id} no guide lines at explode=0`);
    assert.ok(m1.guideLines.length >= 7, `${a.id} guide lines present at explode=1`);

    const requiredParts = ["fuselage", "frame_ribs", "wingL", "wingR", "tail", "engines", "cabin", "gear"];
    if (a.biplane) requiredParts.push("upperWing");
    const presentParts = new Set(m0.faces.map((f) => f.part));
    for (const part of requiredParts) {
      assert.ok(presentParts.has(part), `${a.id} missing sub-assembly ${part}`);
    }

    // Проверка наличия внутренних нервюр и силового каркаса внутри габаритов самолёта
    const ribFaces = m0.faces.filter((f) => f.part === "frame_ribs" && f.rib);
    assert.ok(ribFaces.length >= 10, `${a.id} must contain internal ribs & spar geometry`);

    // Проверка строгих направлений разноса при explode = 1
    const c0Fuse = partCentroid(m0, "fuselage");
    const c1Fuse = partCentroid(m1, "fuselage");
    assert.ok(Math.hypot(c1Fuse.x - c0Fuse.x, c1Fuse.y - c0Fuse.y, c1Fuse.z - c0Fuse.z) < 1e-9, `${a.id} fuselage stays anchored`);

    const c0Cab = partCentroid(m0, "cabin"), c1Cab = partCentroid(m1, "cabin");
    assert.ok(c1Cab.z > c0Cab.z, `${a.id} cabin lifts up (+Z)`);

    const c0WL = partCentroid(m0, "wingL"), c1WL = partCentroid(m1, "wingL");
    assert.ok(c1WL.y < c0WL.y, `${a.id} wingL slides left (-Y)`);

    const c0WR = partCentroid(m0, "wingR"), c1WR = partCentroid(m1, "wingR");
    assert.ok(c1WR.y > c0WR.y, `${a.id} wingR slides right (+Y)`);

    const c0Eng = partCentroid(m0, "engines"), c1Eng = partCentroid(m1, "engines");
    assert.ok(c1Eng.x < c0Eng.x, `${a.id} engines pull forward (-X)`);

    const c0Tail = partCentroid(m0, "tail"), c1Tail = partCentroid(m1, "tail");
    assert.ok(c1Tail.x > c0Tail.x, `${a.id} tail pulls back (+X)`);

    const c0Gear = partCentroid(m0, "gear"), c1Gear = partCentroid(m1, "gear");
    assert.ok(c1Gear.z < c0Gear.z, `${a.id} gear drops down (-Z)`);

    const c0Ribs = partCentroid(m0, "frame_ribs"), cEarlyRibs = partCentroid(mEarly, "frame_ribs"), c1Ribs = partCentroid(m1, "frame_ribs");
    assert.ok(c1Ribs.z > c0Ribs.z, `${a.id} internal ribs reveal upward (+Z) at explode=1`);

    // Поэтапная (staggered) хореография: при explode=0.20 кабина уже сдвинулась, а frame_ribs ещё не стартовали
    const cEarlyCab = partCentroid(mEarly, "cabin");
    assert.ok(cEarlyCab.z > c0Cab.z, `${a.id} staggered: cabin already moving at explode=0.20`);
    assert.ok(Math.abs(cEarlyRibs.z - c0Ribs.z) < 1e-9, `${a.id} staggered: frame_ribs still anchored at explode=0.20`);
    assert.ok(partCentroid(mMid, "wingR").y > c0WR.y && partCentroid(mMid, "wingR").y < c1WR.y, `${a.id} wingR intermediate at 0.55`);

    // Изоляция одного узла (solo)
    const soloMesh = ev.buildEvolutionMesh(a.id, 0.5, { solo: "frame_ribs" });
    assert.ok(soloMesh.faces.length > 0 && soloMesh.faces.every((f) => f.part === "frame_ribs"));
  }
});

test("toEditableModel переводит все 10 самолётов в валидные лётные модели VZ.core.readModel и steadyAero", () => {
  const { VZ } = loadStack();
  const ev = VZ.aircraftEvolution;

  for (const a of ev.list) {
    const raw = ev.toEditableModel(a.id);
    const model = VZ.core.readModel(raw);
    assert.equal(model.referenceAircraft.id, a.id);
    assert.equal(Boolean(model.upperWing.installed), Boolean(a.biplane), `${a.id} upperWing match`);

    const aero = VZ.core.steadyAero(model, 14, 5);
    assert.ok(Number.isFinite(aero.lift) && aero.lift > 0, `${a.id} positive lift`);
    assert.ok(Number.isFinite(aero.drag) && aero.drag > 0, `${a.id} positive drag`);
    assert.ok(Number.isFinite(aero.vStall) && aero.vStall > 0, `${a.id} finite vStall`);
    assert.ok(Number.isFinite(aero.ldMax) && aero.ldMax > 1, `${a.id} valid ldMax`);

    const mesh = VZ.render3d.buildMesh(model);
    assert.ok(mesh.verts.length > 20 && mesh.faces.length > 20, `${a.id} builder 3D mesh ok`);
  }
});

test("Истории авиации привязаны к соответствующим 3D-моделям эволюции, а контракт VZ.aircraft не нарушен", () => {
  const { VZ } = loadStack();
  assert.deepEqual(VZ.stories.storyAircraftIds("tu144-concorde"), ["tu144-1968"]);
  assert.deepEqual(VZ.stories.storyAircraftIds("an225-mriya"), ["an225-1988"]);
  assert.deepEqual(VZ.stories.storyAircraftIds("ekranoplan-km"), ["ekranoplan-km-1966"]);
  assert.deepEqual(VZ.stories.storyAircraftIds("wood-fabric-wing"), ["wright-1903", "school86-rc-2025"]);
  assert.deepEqual(VZ.stories.storyAircraftIds("miyazaki-craft"), ["wright-1903", "school86-rc-2025"]);

  assert.equal(VZ.aircraft.aircraft[0].id, "skyhawk");
  assert.equal(VZ.aircraft.aircraft[1].id, "da40");
});
