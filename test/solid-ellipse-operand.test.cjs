const assert = require('node:assert/strict');
const {before, test} = require('node:test');
const {pathToFileURL} = require('node:url');

const plate = {id: 1, kind: 'profile-solid', thicknessM: .01, holes: [],
  profile: [[-.02,-.015], [.02,-.015], [.02,.015], [-.02,.015]]};
const plateVolume = .04 * .03 * .01;
const zero = {x:0, y:0, z:0};
const washer = {ellipse: {outerM:[.004,.006], innerM:[.002,.001]}, thicknessM:.0005,
  holes:[], operations:[]};
const washerVolume = Math.PI * (.004 * .006 - .002 * .001) * .0005;
const operation = (kind, body, positionM = zero, rotationRad = zero) =>
  ({kind, tool:{body, positionM, rotationRad}});
let response;

before(async () => {
  global.self = {location:{href:pathToFileURL(require.resolve('replicad-opencascadejs/wasm')).href},
    postMessage: value => { response = value; }};
  await import('../src/app-cad-worker.mjs');
});

async function run(operations, extra = {}) {
  response = null;
  await self.onmessage({data:{...plate, operations, ...extra}});
  return response;
}

function near(actual, expected, tolerance = 1e-14) {
  assert.ok(Math.abs(actual - expected) < tolerance, actual + ' differs from ' + expected);
}

test('off-axis annular blind cut retains its central island and rebuilds in a mixed history', async t => {
  const position = {x:.007, y:-.004, z:.00475};
  const history = [operation('subtract', washer, position),
    {kind:'split',axis:'x',atM:-.015,keep:'positive'}];
  const r = await run(history, {exportStep:true});
  assert.equal(r.ok, true, r.error);
  near(r.volumeM3, .035 * .03 * .01 - washerVolume);
  assert.match(r.stepText, /ELLIPSE\s*\(/);
  const edges = await run(JSON.parse(JSON.stringify(history)), {kind:'profile-edges'});
  assert.equal(edges.ok, true, edges.error);
  const top = edges.edges.filter(({edge}) => edge.curveType === 'ELLIPSE' &&
    edge.witnessM.every(p => Math.abs(p.z - .005) < 1e-9));
  assert.equal(top.length, 2);
  const replay = await run(JSON.parse(JSON.stringify(history)));
  assert.equal(replay.ok, true, replay.error);
  near(replay.volumeM3, r.volumeM3);
  t.diagnostic('Rebuilt solid volume ' + replay.volumeM3 + ' m³, elliptic top rims ' + top.length);
});

test('union of a circular washer and intersection with a rotated elliptic ring', async t => {
  const circle = {...washer, ellipse:{outerM:[.004,.004], innerM:[.001,.001]}};
  const united = await run([operation('union', circle, {x:.006, y:0, z:.005})], {exportStep:true});
  assert.equal(united.ok, true, united.error);
  near(united.volumeM3, plateVolume + Math.PI * (.004**2 - .001**2) * .00025);
  assert.match(united.stepText, /CYLINDRICAL_SURFACE\s*\(/);

  const pos = {x:.003, y:-.002, z:0};
  const clipped = await run([operation('intersect', washer, pos, {...zero, z:Math.PI/2})]);
  assert.equal(clipped.ok, true, clipped.error);
  near(clipped.volumeM3, washerVolume);
  for (const key of Object.keys(pos)) near(clipped.centroidM[key], pos[key]);
  for (const [i, half] of [.006, .004, .00025].entries()) {
    const values = clipped.mesh.vertices.filter((_, n) => n % 3 === i);
    const c = Object.values(pos)[i];
    near(Math.min(...values), c - half, .00008);
    near(Math.max(...values), c + half, .00008);
  }
  const pin = await run([operation('intersect', {...washer, ellipse:{outerM:[.0005,.0005]}, thicknessM:.0001})]);
  assert.equal(pin.ok, true, pin.error);
  near(pin.volumeM3, Math.PI * .0005**2 * .0001);
  t.diagnostic('Union ' + united.volumeM3 + ' m³, rotated ring ' + clipped.volumeM3 + ' m³, minimum pin ' + pin.volumeM3 + ' m³');
});

test('worker rejects invalid dimensions and conflicting or unsupported recipes', async () => {
  for (const fields of [
    {ellipse:null}, {ellipse:{outerM:[NaN,.001]}}, {ellipse:{outerM:[.001,Infinity]}},
    {ellipse:{outerM:[.00049,.001]}}, {ellipse:{outerM:[1.01,.001]}},
    {ellipse:{outerM:[.004,.006],innerM:[.004,.002]}}, {ellipse:{outerM:[.004,.006],innerM:[.001,.007]}},
    {ellipse:{outerM:[.004,.006],innerM:null}}, {thicknessM:.00009}, {thicknessM:2.001}, {thicknessM:'0.01'},
    {profile:plate.profile}, {brep:'invalid'}, {holes:[{x:0,y:0,radiusM:.001}]},
    {operations:[{kind:'split',axis:'x',atM:0,keep:'positive'}]}
  ]) {
    const r = await run([operation('intersect', {...washer, ...fields})]);
    assert.equal(r.ok, false, JSON.stringify(fields));
    assert.match(r.error, /детали-инструмента/);
  }
});
