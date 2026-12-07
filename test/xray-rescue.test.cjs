"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadModules } = require("./load.cjs");

function app() {
  return loadModules([
    "app-planform",
    "app-core",
    "app-physics",
    "app-part-geometry",
    "app-render3d",
    "app-curriculum",
    "app-stories-data",
    "app-stories",
    "app-xray-cutaway",
    "app-rescue-sim",
    "app-lesson-labs",
    "app-lessons"
  ]).VZ;
}

test("all 8 X-ray aircraft have real bundled photos, hotspots, layers, and fault scenarios", () => {
  const V = app();
  assert.equal(V.xray.AIRCRAFT.length, 8);
  assert.equal(V.xray.LAYERS.length, 5);
  for (const ac of V.xray.AIRCRAFT) {
    assert.ok(ac.id && ac.name && ac.summary, ac.id);
    assert.ok(ac.hotspots.length >= 4, ac.id + " hotspots");
    assert.ok(ac.faults.length >= 2, ac.id + " faults");
    const photoPath = path.join(__dirname, "..", ac.photo);
    assert.ok(fs.existsSync(photoPath) && fs.statSync(photoPath).size > 2000, "missing photo: " + ac.photo);
  }
});

test("all 6 rescue scenarios have real photos, realistic map physics, and ATC Gander 9/11 safety mode", () => {
  const V = app();
  assert.equal(V.rescueSim.SCENARIOS.length, 6);
  for (const sc of V.rescueSim.SCENARIOS) {
    const photoPath = path.join(__dirname, "..", sc.photo);
    assert.ok(fs.existsSync(photoPath) && fs.statSync(photoPath).size > 2000, "missing photo: " + sc.photo);
    assert.ok(sc.title && sc.brief && sc.realOutcome && sc.physicsLesson, sc.id);
  }

  // Test Hudson flight physics step
  const hudson = V.rescueSim.getScenario("hudson-1549");
  V.rescueSim.resetScenario(hudson);
  const alt0 = V.rescueSim._state.alt;
  V.rescueSim._state.running = true;
  V.rescueSim.stepFlightPhysics(hudson, 0.5);
  assert.ok(V.rescueSim._state.alt < alt0, "unpowered A320 must lose altitude");
  assert.ok(V.rescueSim._state.trail.length >= 1);

  // Test United 232 asymmetric differential thrust steering
  const su = V.rescueSim.getScenario("sioux-232");
  V.rescueSim.resetScenario(su);
  const h0 = V.rescueSim._state.headingDeg;
  V.rescueSim._state.thrustL = 80;
  V.rescueSim._state.thrustR = 20;
  V.rescueSim.stepFlightPhysics(su, 0.5);
  assert.notEqual(V.rescueSim._state.headingDeg, h0, "asymmetric thrust must steer DC-10");

  // Test Gander 9/11 ATC radar simulation
  const gander = V.rescueSim.getScenario("gander-911");
  V.rescueSim.resetScenario(gander);
  assert.equal(V.rescueSim._state.planes.length, 6);
  const x0 = V.rescueSim._state.planes[0].x;
  V.rescueSim.stepAtcPhysics(1.0);
  assert.notEqual(V.rescueSim._state.planes[0].x, x0, "ATC aircraft must advance across radar");
});

test("stories expanded to 6 USSR/USA/NASA dossiers with real archival photos and HTTPS sources", () => {
  const V = app();
  assert.equal(V.storiesData.length, 6);
  for (const st of V.storiesData) {
    assert.ok(Array.isArray(st.photos) && st.photos.length >= 1, st.id + " photos");
    for (const ph of st.photos) {
      const p = path.join(__dirname, "..", ph.src);
      assert.ok(fs.existsSync(p) && fs.statSync(p).size > 2000, "missing story photo: " + ph.src);
    }
    for (const src of st.sources) {
      assert.match(src.url, /^https:\/\//, st.id + " HTTPS source");
    }
  }
});
