"use strict";

const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { loadModules } = require("./load.cjs");

const SITE = path.join(__dirname, "..");

function parseGlbJson(relPath) {
  const full = path.join(SITE, relPath);
  assert.ok(fs.existsSync(full), "GLB файл должен существовать: " + relPath);
  const buf = fs.readFileSync(full);
  assert.ok(buf.length > 50_000, "GLB файл слишком мал: " + relPath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, "Некорректная сигнатура glTF 2.0: " + relPath);
  assert.equal(buf.readUInt32LE(4), 2, "Ожидается версия glTF 2.0: " + relPath);
  const jsonLen = buf.readUInt32LE(12);
  const jsonStr = buf.subarray(20, 20 + jsonLen).toString("utf8");
  return JSON.parse(jsonStr);
}

test("Все PBR 3D-ассеты и HDRI присутствуют на диске, не требуют внешнего Draco-декодера и содержат реальные узлы", () => {
  const hdrPath = path.join(SITE, "assets/models/pbr/aircraft_workshop_01_1k.hdr");
  assert.ok(fs.existsSync(hdrPath) && fs.statSync(hdrPath).size > 1_000_000, "HDRI ангара должен быть на диске");

  const cessna = parseGlbJson("assets/models/c172p/museum.glb");
  assert.deepEqual(new Set(cessna.nodes.map(node => node.name)), new Set(["body","cabin","power","left","right","tail","gear"]));
  const flyer = parseGlbJson("assets/models/pbr/smithsonian-wright-flyer.glb");
  assert.ok(!flyer.extensionsRequired?.includes("KHR_draco_mesh_compression"));
  assert.ok(flyer.images?.length && flyer.meshes.length === 1);

  const pd14 = parseGlbJson("assets/models/pbr/turbofan-pd14.glb");
  const pdNodes = new Set((pd14.nodes || []).map((n) => n.name));
  for (const req of ["Nacelle_Left", "Nacelle_Right", "Rotor_N1_Fan_Booster_LPT", "Rotor_N2_HPC_HPT", "Combustor_Annular", "Core_Exhaust_Nozzle"]) {
    assert.ok(pdNodes.has(req), "В ТРДД ПД-14 отсутствует узел: " + req);
  }

  for (const extRel of [
    "assets/models/pbr/nasa-ingenuity.glb",
    "assets/models/pbr/nasa-global-hawk.glb",
    "assets/models/pbr/smithsonian-wright-engine.glb",
    "assets/models/pbr/cesium-twin-prop.glb",
    "assets/models/pbr/airbus-a320-shell.glb"
  ]) {
    const gltf = parseGlbJson(extRel);
    assert.ok(!(gltf.extensionsRequired || []).includes("KHR_draco_mesh_compression"), "Draco не должен требоваться в " + extRel);
    assert.ok((gltf.meshes || []).length >= 1, "Должны быть меши в " + extRel);
  }
});

test("Каталог VZ.pbrHangar3d честно разделяет полные разборные сборки и внешние оболочки, а расчёт аэротрубы физически корректен", () => {
  const { VZ } = loadModules(["app-planform", "app-core", "app-pbr-hangar3d"]);
  const pbr = VZ.pbrHangar3d;
  assert.ok(pbr && Array.isArray(pbr.FLEET) && pbr.FLEET.length >= 6);

  const cessna = pbr.FLEET.find((f) => f.id === "cessna-172");
  const student = pbr.FLEET.find((f) => f.id === "student-project");
  const a320 = pbr.FLEET.find((f) => f.id === "airbus-a320");
  const hawk = pbr.FLEET.find((f) => f.id === "nasa-global-hawk");

  assert.equal(cessna.url, "assets/models/c172p/museum.glb");
  assert.equal(pbr.FLEET.find(f => f.id === "wright-flyer").shellOnly, true);
  assert.equal(cessna.shellOnly, false);
  assert.equal(student.shellOnly, false);
  assert.equal(a320.shellOnly, true, "Однооболочечная внешняя модель обязана иметь shellOnly=true");
  assert.equal(hawk.shellOnly, true, "Внешняя модель обязана иметь shellOnly=true");

  pbr.syncConditions({ speed: 45, aoa: 0, rho: 1.225, flap: 0 });
  const a0 = pbr.computeTunnelAero();
  pbr.syncConditions({ speed: 45, aoa: 8, rho: 1.225, flap: 0 });
  const a8 = pbr.computeTunnelAero();
  pbr.syncConditions({ speed: 45, aoa: 19, rho: 1.225, flap: 0 });
  const aStall = pbr.computeTunnelAero();

  assert.ok(a8.liftN > a0.liftN && a8.liftN > 1000, "Подъёмная сила должна расти с углом атаки до срыва");
  assert.equal(a8.stalled, false);
  assert.equal(aStall.stalled, true, "На закритическом угле атаки должен фиксироваться срыв потока");
  assert.ok(aStall.cd > a8.cd, "Сопротивление при срыве должно резко возрастать");

  const licenses = fs.readFileSync(path.join(SITE, "THIRD_PARTY_LICENSES.md"), "utf8");
  assert.match(licenses, /Poly Haven/);
  assert.match(licenses, /Smithsonian/);
  assert.match(licenses, /NASA \/ JPL-Caltech/);
});
