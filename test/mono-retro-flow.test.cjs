const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadModules } = require("./load.cjs");

test("monoExperience exposes valid 4x4 Bayer matrix and safe headless API", () => {
  const { VZ } = loadModules(["app-mono-experience"]);
  assert.ok(VZ.monoExperience);
  const m = VZ.monoExperience.bayer4x4;
  assert.equal(m.length, 4);
  const flat = m.flat().sort((a, b) => a - b);
  assert.deepEqual(flat, Array.from({ length: 16 }, (_, i) => i));
  assert.doesNotThrow(() => VZ.monoExperience.setMorphTarget("lab"));
});

test("shaprFlow provides aircraft previews for all 12 real GLBs and vector icons for Layer Flow bar", () => {
  const { VZ } = loadModules(["app-lucide", "app-shapr-flow"]);
  assert.equal(VZ.shaprFlow.featuredRealGlbs.length, 12);
  for (const item of VZ.shaprFlow.featuredRealGlbs) {
    const thumb = fs.readFileSync(path.join(__dirname, "..", item.thumbnail));
    assert.equal(thumb.toString("ascii", 8, 12), "WEBP", item.name);
  }
  assert.equal(VZ.shaprFlow.layerMeta.length, 4);
  for (const layer of VZ.shaprFlow.layerMeta) {
    assert.match(VZ.lucide.svg(layer.icon), /^<svg /);
  }
});

test("app-shell opens the unified workbench and airflow supports particles flow mode", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "src", "app-shell.html"), "utf8");
  assert.match(html, /<html[^>]+data-theme="bench"/);

  const controlsSrc = fs.readFileSync(path.join(__dirname, "..", "src", "app-airflow-controls.js"), "utf8");
  assert.ok(controlsSrc.includes('"particles","Частицы · Поток"'));

  const sceneSrc = fs.readFileSync(path.join(__dirname, "..", "src", "app-airflow-scene.js"), "utf8");
  assert.ok(sceneSrc.includes("function drawCodropsParticles("));
});
