const test = require("node:test");
const assert = require("node:assert/strict");
const {loadModules} = require("./load.cjs");
const {VZ} = loadModules(["app-planform", "app-part-geometry", "app-core", "app-physics", "app-uch-dere-physics"]);
const p = VZ.uchDerePhysics;
const ground = p.terrain(require("./fixtures/synthetic-heightfield.cjs"));

test("sub-sample manual commands and wind changes survive JSON round-trip and reproduce all measured channels", () => {
  const model = VZ.core.defaultModel();
  const config = { start: "air", altitude: 23, speed: 10, mode: "free", limit: null };
  const run = p.createRun(model, ground, config.start, config.altitude, config.speed);
  const record = p.startRecording(run, config);
  for (let tick = 0; tick < 123; tick++) {
    p.recordStep(record, run, {...p.neutral, roll: Number(tick === 17)}, {...p.courseWeather, gust: tick < 77 ? 1 : 2});
  }
  p.finishRecording(record, run);
  const reopened = p.validateRecording(JSON.parse(JSON.stringify(record)));
  assert.deepEqual(reopened.inputs.map(row => row.tick), [0,17,18,77]);
  assert.deepEqual(reopened.frames.map(row => row.tick), [0,48,96,123]);
  const last = reopened.frames.at(-1);
  assert.deepEqual(last.pos, run.state.pos);
  assert.deepEqual(last.q, run.state.q);
  assert.deepEqual(last.vel, run.state.vel);
  assert.deepEqual(last.loads.controls, run.info.controlLoads);
  assert.equal(p.recalculate(reopened, ground), true);
  reopened.inputs[1].controls.roll = 0;
  assert.equal(p.recalculate(reopened, ground), false);
  reopened.ticks += 1;
  assert.throws(() => p.validateRecording(reopened));
});

test("each automatic model retains its own result, exact terminal tick and events", () => {
  const a = VZ.core.defaultModel(), b = structuredClone(a);
  b.wing.span *= 0.85;
  const records = [];
  const runs = p.comparison(a, b, ground, p.courseWeather, 18, row => records.push(row));
  assert.notDeepEqual(runs[0].state.pos, runs[1].state.pos);
  records.forEach((r, i) => {
    assert.equal(p.recalculate(p.validateRecording(r), ground), true);
    assert.equal(r.frames.at(-1).tick, r.ticks);
    assert.equal(r.events.at(-1).tick, r.ticks);
    assert.equal(r.result, runs[i].result);
    assert.equal(r.inputs.length, 1);
  });
});
