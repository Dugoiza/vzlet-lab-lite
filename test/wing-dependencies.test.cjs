const {test} = require('node:test');
const assert = require('node:assert/strict');
const {loadModules} = require('./load.cjs');

function setup() {
  const {VZ} = loadModules(['app-planform', 'app-part-geometry', 'app-core', 'app-physics', 'app-render3d', 'app-wing-dependencies']);
  return {VZ, model: VZ.core.defaultModel(), G: VZ.partGeometry, rebuild: VZ.wingDependencies.rebuild};
}
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, actual + ' vs ' + expected);

test('a hand-drawn right tip changes attached ribs by local chord and leaves the left and free rib alone', async () => {
  const {VZ, model, G, rebuild} = setup();
  model.wing.planform = VZ.planform.fromTrapezoid({halfSpan: 450, rootChord: 120, tipChord: 78});
  const inner = G.preset('rib-right', model, 'inner', .25);
  const outer = G.preset('rib-right', model, 'outer', .75);
  const left = G.preset('rib-left', model, 'left');
  const free = {...inner, id: 'free', mount: null};
  model.parts = [inner, outer, left, free];
  const candidate = structuredClone(model);
  candidate.wing.planform.nodes[2].x += 40;
  candidate.wing.planform.symmetric = false;
  const next = await rebuild(model, candidate);
  near(next.parts[0].size.x - inner.size.x, .01);
  near(next.parts[1].size.x - outer.size.x, .03);
  assert.equal(next.parts[0].size.z, inner.size.z);
  near(next.parts[1].attachPoints[1].position.x, next.parts[1].size.x * .15);
  assert.equal(next.parts[2], candidate.parts[2]);
  assert.equal(next.parts[3], candidate.parts[3]);
  assert.deepEqual(candidate.parts, model.parts);
});

test('changing the airfoil retains hand-edited offsets and stock gauge; span scales only the mounted panel', async () => {
  const {model, G, rebuild} = setup();
  const rib = G.preset('rib-right', model, 'rib');
  rib.sketch[6].y -= .03;
  rib.size.z = .0045;
  const spar = G.preset('spar-right', model, 'spar');
  const flap = G.preset('aileron-right', model, 'flap');
  const leftSpar = G.preset('spar-left', model, 'left-spar');
  model.parts = [rib, spar, flap, leftSpar];
  const candidate = {...model, wing: {...model.wing, rightSpanScale: .8, airfoil: 'cambered'}};
  const next = await rebuild(model, candidate);
  const expected = G.preset('rib-right', candidate, 'expected');
  near(next.parts[0].size.y, expected.size.y);
  near(next.parts[0].sketch[6].y, expected.sketch[6].y - .03);
  assert.equal(next.parts[0].size.z, .0045);
  for (const index of [1, 2]) {
    near(next.parts[index].size.y, model.parts[index].size.y * .8);
    near(next.parts[index].attachPoints[0].position.y, model.parts[index].attachPoints[0].position.y * .8);
  }
  assert.equal(next.parts[3], leftSpar);
});

function exact(G, part, holeRadiusM) {
  return {kind: 'airfoil-rib', schema: 1, signature: G.cadSignature(part, holeRadiusM), holeRadiusM,
    volumeM3: G.properties(part).volume * .8, centroidM: {x: 0, y: 0, z: 0},
    mesh: {vertices: [0,0,0,.001,0,0,0,.001,0], triangles: [0,1,2]}};
}

test('tip twist rotates each mounted exact rib by its station and retains the local cut body and gauge', async () => {
  const {model, G, rebuild} = setup();
  const rib = G.preset('rib-left', model, 'twisted', .75);
  rib.cad = exact(G, rib, .0017);
  const free = {...rib, id: 'detached', mount: null};
  model.parts = [rib, free];
  const rotated = await rebuild(model, {...model, wing: {...model.wing, twist: .1}});
  near(rotated.parts[0].rotation.y - rib.rotation.y, .075);
  assert.equal(rotated.parts[0].cad, rib.cad);
  assert.equal(rotated.parts[0].size, rib.size);
  assert.equal(rotated.parts[1], free);
});

test('existing exact recipe is forwarded once for a new shape and preserved verbatim for a moved wing', async () => {
  const {VZ, model, G, rebuild} = setup();
  const rib = G.preset('rib-left', model, 'exact');
  const radiusM = .0017, signal = new AbortController().signal;
  rib.cad = exact(G, rib, radiusM);
  model.parts = [rib];
  let calls = 0;
  VZ.cadBridge = {async rib(part, radius, receivedSignal, options) {
    calls++;
    assert.equal(receivedSignal, signal);
    assert.equal(radius, radiusM);
    assert.equal(options.preserve, true);
    assert.equal(part.cad, undefined);
    return {cad: exact(G, part, radius)};
  }};
  const moved = await rebuild(model, {...model, wing: {...model.wing, xOffset: .04}}, signal);
  assert.equal(calls, 0);
  assert.equal(moved.parts[0].cad, rib.cad);
  near(moved.parts[0].position.x - rib.position.x, .04);
  const resized = await rebuild(model, {...model, wing: {...model.wing, rootChord: .16}}, signal);
  assert.equal(calls, 1);
  assert.equal(G.activeCad(resized.parts[0]).holeRadiusM, radiusM);
  assert.notEqual(resized.parts[0].cad.signature, rib.cad.signature);
});

test('explicitly restoring a removed wing mount refits its saved exact rib to the edited wing', async () => {
  const {VZ, model, G, rebuild} = setup();
  const rib = G.preset('rib-left', model, 'restore-rib', .4);
  rib.size.z = .004;
  rib.sketch[6].y -= .025;
  rib.cad = exact(G, rib, .0017);
  model.parts = [rib];
  const lost = G.reconcileSupports(model, {...model, wing: {...model.wing, leftInstalled: false}});
  const parked = VZ.core.readModel(JSON.parse(JSON.stringify(lost)));
  const moved = {...parked, wing: {...parked.wing, leftInstalled: true, rootChord: .17, twist: .11, airfoil: 'cambered'}};
  const candidate = {...moved, parts: [G.restoreMount(moved.parts[0], moved)]};
  const frozen = structuredClone(moved);
  VZ.cadBridge = {async rib() {throw Error('Отверстие не помещается');}};
  await assert.rejects(rebuild(moved, candidate), /Отверстие не помещается/);
  assert.deepEqual(moved, frozen);
  let calls = 0;
  VZ.cadBridge = {async rib(part, radius) {calls++; return {cad: exact(G, part, radius)};}};
  const restored = (await rebuild(moved, candidate)).parts[0];
  const nominalBefore = G.preset('rib-left', model, 'original', .4);
  const nominalAfter = G.preset('rib-left', moved, 'target', .4);
  near(restored.size.x, nominalAfter.size.x);
  near(restored.size.y, nominalAfter.size.y);
  near(restored.sketch[6].y - nominalAfter.sketch[6].y, rib.sketch[6].y - nominalBefore.sketch[6].y);
  near(restored.rotation.y - rib.rotation.y, .044);
  assert.equal(restored.size.z, rib.size.z);
  assert.equal(G.activeCad(restored).holeRadiusM, .0017);
  assert.notEqual(restored.cad.signature, rib.cad.signature);
  assert.equal(restored.supportConflict, undefined);
  assert.equal(calls, 1);
  assert.equal(moved.parts[0].supportConflict.kind, 'mount-lost');
  assert.deepEqual(moved.parts[0].position, G.resolvedPart(rib, model).position);
});

test('an explicitly restored rib with outdated tessellation rebuilds its stored hole even at the same station', async () => {
  const {VZ, model, G, rebuild} = setup();
  const rib = G.preset('rib-left', model, 'old-rib', .4);
  rib.cad = {...exact(G, rib, .0017), signature: 'older signature'};
  model.parts = [rib];
  const lost = G.reconcileSupports(model, {...model, wing: {...model.wing, leftInstalled: false}});
  const moved = {...lost, wing: {...lost.wing, leftInstalled: true}};
  const candidate = {...moved, parts: [G.restoreMount(moved.parts[0], moved)]};
  let called = false;
  VZ.cadBridge = {async rib(part, radius, signal, options) {
    called = options.preserve;
    return {cad: exact(G, part, radius)};
  }};
  const actual = (await rebuild(moved, candidate)).parts[0];
  assert.equal(called, true);
  assert.equal(G.activeCad(actual).holeRadiusM, .0017);
  const legacy = structuredClone(moved);
  delete legacy.parts[0].supportConflict.wingFrame;
  assert.doesNotThrow(() => VZ.core.readModel(legacy));
  legacy.parts[0].supportConflict.wingFrame = {chordM: .1, reachM: 0, airfoil: 'flat', pitchRad: 0};
  assert.throws(() => VZ.core.readModel(legacy), /повреждены/);
});

test('infeasible or cancelled exact cut cannot publish a partially resized pair of ribs', async () => {
  const {VZ, model, G, rebuild} = setup();
  const first = G.preset('rib-right', model, 'first');
  const second = G.preset('rib-right', model, 'second');
  second.cad = exact(G, second, .005);
  model.parts = [first, second];
  const candidate = {...model, wing: {...model.wing, airfoil: 'flat'}};
  const before = structuredClone(candidate);
  VZ.cadBridge = {async rib() {throw Error('Отверстие слишком велико');}};
  await assert.rejects(rebuild(model, candidate), /Нервюра.*Отверстие слишком велико/);
  assert.deepEqual(candidate, before);
  const controller = new AbortController();
  VZ.cadBridge.rib = async () => {controller.abort(); return {cad: second.cad};};
  await assert.rejects(rebuild(model, candidate, controller.signal), {name: 'AbortError'});
  assert.deepEqual(candidate, before);
});
