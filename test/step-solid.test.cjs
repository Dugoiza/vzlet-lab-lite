const {before, test} = require('node:test');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');

let cad, response, cylinder, box;
const zero = {x:0,y:0,z:0};
const near = (n, expected, tol = 1e-11) => assert.ok(Math.abs(n - expected) < tol, n + ' vs ' + expected);
async function run(data) {
  response = null;
  await self.onmessage({data:{id:1, ...data}});
  assert.equal(response.id, 1);
  return response;
}
async function ok(data) {
  const result = await run(data);
  assert.equal(result.ok, true, result.error);
  return result;
}
const step = text => ({kind:'step-import', stepBytes:new TextEncoder().encode(text).buffer});
const recipe = result => ({brep:{text:result.brepText, mirrored:false}, sizeM:result.sizeM, holes:[], operations:[]});
const profile = {profile:[[-.02,-.02],[.02,-.02],[.02,.02],[-.02,.02]], thicknessM:.02, holes:[]};

before(async () => {
  cad = await import('replicad');
  global.self = {location:{href:pathToFileURL(require.resolve('replicad-opencascadejs/wasm')).href},
    postMessage:value => { response = value; }};
  await import('../src/app-cad-worker.mjs');
  await ok({kind:'profile-solid', ...profile});
  const translated = cad.makeBox([35,44,65], [75,74,75]);
  const stock = cad.makeCylinder(8, 6, [31, 22, 11]);
  try {
    box = await translated.blobSTEP().text();
    cylinder = await stock.blobSTEP().text();
  } finally { translated.delete(); stock.delete(); }
});

test('STEP offset box is centered; dimensions, inertia, volume, mesh and section are in SI', async () => {
  const r = await ok(step(box));
  for (const [axis,size] of Object.entries({x:.04,y:.03,z:.01})) {
    near(r.sizeM[axis], size);
    near(r.centroidM[axis], 0);
  }
  near(r.volumeM3, .04*.03*.01);
  near(r.inertiaM2.xx, (.03**2 + .01**2)/12);
  assert.ok(r.mesh.triangles.length >= 36);
  assert.equal(r.section.loops.length, 1);
  assert.match(r.brepText, /^\s*CASCADE Topology V3/);
});

test('declared inch units translate through OCCT and preserve physical scale', async () => {
  const inch = box.replace(/\( LENGTH_UNIT\(\) NAMED_UNIT\(\*\) SI_UNIT\(\.MILLI\.,\.METRE\.\) \)/,
    "( CONVERSION_BASED_UNIT('INCH',#9902) LENGTH_UNIT() NAMED_UNIT(#9901) )")
    .replace(/ENDSEC;\s*END-ISO/, '#9901=DIMENSIONAL_EXPONENTS(1.,0.,0.,0.,0.,0.,0.);\n' +
      '#9902=LENGTH_MEASURE_WITH_UNIT(LENGTH_MEASURE(25.4),#9903);\n' +
      '#9903=(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.));\nENDSEC;\nEND-ISO');
  const r = await ok(step(inch));
  near(r.sizeM.x, 40 * .0254);
  near(r.volumeM3, 40 * 30 * 10 * .0254**3);
});

test('cylindrical base and exact drill survive STEP re-export and restore; mirror flips center of mass', async () => {
  const stock = await ok(step(cylinder));
  const body = recipe(stock);
  body.holes = [{x:0,y:.003,radiusM:.001}];
  const drilled = await ok({kind:'profile-solid', ...body, exportStep:true});
  near(drilled.volumeM3, Math.PI * (.008**2 - .001**2) * .006, 1e-14);
  near(drilled.centroidM.y, -.003 / 63);
  assert.equal(drilled.section.loops.length, 2);
  const restored = await ok(step(drilled.stepText));
  near(restored.volumeM3, drilled.volumeM3, 1e-14);
  const mirrored = recipe(restored);
  mirrored.brep.mirrored = true;
  const r = await ok({kind:'profile-solid', ...mirrored});
  near(r.centroidM.y, -drilled.centroidM.y);
  for (const holes of [[...body.holes,...body.holes],[{x:.03,y:0,radiusM:.001}],[{x:0,y:0,radiusM:.01}]]) {
    const failed = await run({kind:'profile-solid', ...body, holes});
    assert.equal(failed.ok, false);
  }
});

test('profile and imported recipes work as both target and nested operand', async () => {
  const imported = recipe(await ok(step(cylinder)));
  const tool = body => ({positionM:zero,rotationRad:zero,body});
  const r = await ok({kind:'profile-solid', ...profile, operations:[{kind:'subtract',tool:tool(imported)}]});
  near(r.volumeM3, .04**2*.02 - Math.PI*.008**2*.006);
  const inside = await ok({kind:'profile-solid', ...imported, operations:[{kind:'intersect',tool:tool(profile)},
    {kind:'split',axis:'x',atM:0,keep:'positive'}]});
  near(inside.volumeM3, Math.PI*.008**2*.006/2);
});

test('STEP rejects incomplete input, malformed transfer, excessive bytes, open face and multiple solids', async () => {
  const a = cad.makeBox([0,0,0],[5,5,5]), b = cad.makeBox([20,0,0],[25,5,5]);
  const faces = a.faces;
  const compound = cad.makeCompound([a.clone(),b.clone()]);
  try {
    for (const input of [step('hello'), step('ISO-10303-21;HEADER;ENDSEC;DATA;ENDSEC;END-ISO-10303-21;'),
      step(box.slice(0,-20)), step(' '.repeat(512*1024+1)), step(await faces[0].blobSTEP().text()),
      step(await compound.blobSTEP().text())]) {
      assert.equal((await run(input)).ok, false);
    }
    assert.equal((await run(step(box))).ok, true);
  } finally { faces.forEach(f => f.delete()); compound.delete(); b.delete(); a.delete(); }
});

test('restored B-Rep rejects tampered dimensions, displaced base, and per-node or recipe byte overruns', async () => {
  const body = recipe(await ok(step(box)));
  const shifted = cad.makeBox([5,0,0],[45,30,10]);
  try {
    for (const input of [{...body,sizeM:{...body.sizeM,x:.2}},
      {...body,brep:{mirrored:false,text:shifted.serialize()}},
      {...body,brep:{mirrored:false,text:body.brep.text.padEnd(256*1024+1)}}]) {
      assert.equal((await run({kind:'profile-solid',...input})).ok, false);
    }
    const large = {...body,brep:{...body.brep,text:body.brep.text.padEnd(180*1024)}};
    const op = {kind:'intersect',tool:{body:large,positionM:zero,rotationRad:zero}};
    const exceeded = await run({kind:'profile-solid', ...large,operations:[op,op]});
    assert.equal(exceeded.ok, false);
    assert.match(exceeded.error, /512/);
  } finally { shifted.delete(); }
});
