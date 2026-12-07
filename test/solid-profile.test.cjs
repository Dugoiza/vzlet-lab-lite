const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
const openCascade = require('replicad-opencascadejs');
const {loadModules, SRC} = require('./load.cjs');

const {VZ} = loadModules(['app-planform', 'app-part-geometry', 'app-core']);
const geometry = VZ.partGeometry;
const size = {x: .04, y: .03, z: .005};
const part = {id: 'plate', name: 'Пластина', type: 'box', size,
  position: {x: .2, y: .05, z: 0}, rotation: {x: 0, y: 0, z: 0},
  mass: null, material: 'plastic', color: '#334455'};
const holes = [{x: -.01, y: -.005, radiusM: .002}, {x: .006, y: .003, radiusM: .003}];
const close = (actual, expected, epsilon) => assert.ok(
  Math.abs(actual - expected) < epsilon, 'expected ' + expected + ', got ' + actual);

test('OCCT perforations update physical properties and reflect in the saved assembly', async () => {
  const replicad = await import('replicad');
  const {buildProfileSolid, unitInertiaM2} = await import('../src/solid-profile.mjs');
  replicad.setOC(await openCascade({locateFile: () => require.resolve('replicad-opencascadejs/wasm')}));
  const shape = buildProfileSolid(geometry.solidInput(part, holes));
  const properties = replicad.measureShapeVolumeProperties(shape);
  try {
    const {vertices, triangles} = shape.mesh({tolerance: .08, angularTolerance: 12});
    const [x, y, z] = properties.centerOfMass.map(v => v / 1000);
    const volume = properties.volume / 1e9;
    const cad = {schema: 2, kind: 'profile-solid', holes, signature: geometry.solidSignature(part, holes),
      volumeM3: volume, centroidM: {x,y,z}, inertiaM2: unitInertiaM2(properties),
      mesh: {vertices: Array.from(vertices, v => v / 1000), triangles: Array.from(triangles)}};
    const model = VZ.core.readModel(JSON.parse(JSON.stringify({...VZ.core.defaultModel(), parts: [{...part, cad}]})));
    const body = geometry.properties(model.parts[0]);
    const originalVolume = size.x * size.y * size.z;
    const removed = holes.map(h => Math.PI * h.radiusM ** 2 * size.z);
    const expectedVolume = originalVolume - removed[0] - removed[1];
    const cx = -holes.reduce((sum,h,i) => sum + removed[i] * h.x, 0) / expectedVolume;
    const cy = -holes.reduce((sum,h,i) => sum + removed[i] * h.y, 0) / expectedVolume;
    const spent = holes.reduce((sum,h,i) => sum + removed[i] * (h.y ** 2 + h.radiusM ** 2 / 4 + size.z ** 2 / 12), 0);
    const inertiaX = (originalVolume * (size.y ** 2 + size.z ** 2) / 12 - spent) / expectedVolume - cy ** 2;
    close(body.volume, expectedVolume, 1e-13);
    close(body.mass, expectedVolume * geometry.densities.plastic, 1e-10);
    close(body.center.x, part.position.x + cx, 1e-10);
    close(body.center.y, part.position.y + cy, 1e-10);
    close(body.inertia.xx / body.mass, inertiaX, 1e-10);
    assert.throws(() => buildProfileSolid(geometry.solidInput(part, [holes[0], {...holes[0], x: -.009}])), /пересекает другое/);
    const mirror = geometry.mirror(model.parts[0], model);
    close(geometry.properties(mirror).center.y, -body.center.y, 1e-10);
    assert.deepEqual(geometry.activeCad(mirror).holes.map(h => h.y), holes.map(h => -h.y));
    const turned = geometry.properties({...model.parts[0], rotation: {x: 0, y: 0, z: Math.PI / 2}});
    close(turned.inertia.yy, body.inertia.xx, 1e-12);
  } finally {
    properties.delete();
    shape.delete();
  }
});

test('the CAD bridge rejects the request whose timeout stops the worker', async () => {
  let timeout;
  const scope = {VZ, URL, location: {protocol: 'http:'}, document: {baseURI: 'http://localhost/'},
    Worker: class { postMessage(){} terminate(){} },
    setTimeout: callback => {timeout = callback;}, clearTimeout: () => {}};
  vm.runInNewContext(fs.readFileSync(path.join(SRC, 'app-cad-bridge.js'), 'utf8'), scope);
  const request = VZ.cadBridge.solid(part, holes);
  const rejected = assert.rejects(request, /превысил 30 секунд/);
  timeout();
  await rejected;
});
