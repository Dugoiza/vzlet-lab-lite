const assert = require('node:assert/strict');
const {isDeepStrictEqual} = require('node:util');
const {before, test} = require('node:test');
const {pathToFileURL} = require('node:url');

const base = {id: 1, kind: 'profile-solid', thicknessM: .01, holes: [],
  profile: [[-.02,-.015], [.02,-.015], [.02,.015], [-.02,.015]]};
const block = (kind, x, y, z, cx = 0, cy = 0, cz = 0) => ({kind,
  tool: {sizeM: {x,y,z}, centerM: {x:cx,y:cy,z:cz}}});
const cut = (axis, atM, keep) => ({kind:'split', axis, atM, keep});
const symmetry = (axis, atM, keep) => ({kind:'symmetry', axis, atM, keep});
const near = (actual, expected, tolerance = 1e-12) =>
  assert.ok(Math.abs(actual - expected) < tolerance, actual + ' differs from ' + expected);

let response;
before(async () => {
  global.self = {location: {href: pathToFileURL(require.resolve('replicad-opencascadejs/wasm')).href},
    postMessage: value => { response = value; }};
  await import('../src/app-cad-worker.mjs');
});

async function run(operations, holes = []) {
  response = null;
  const data = {...base, holes};
  if (operations !== undefined) data.operations = operations;
  await self.onmessage({data});
  assert.equal(response.id, base.id);
  return response;
}

function area(loop) {
  return Math.abs(loop.reduce((a, [x,y], i) => {
    const next = loop[(i + 1) % loop.length];
    return a + x * next[1] - y * next[0];
  }, 0)) / 2;
}

function meshVolume({vertices,triangles}) {
  let sixVolume=0;
  for(let i=0;i<triangles.length;i+=3){
    const [a,b,c]=triangles.slice(i,i+3).map(index=>vertices.slice(index*3,index*3+3));
    sixVolume+=a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]);
  }
  return sixVolume/6;
}

test('worker accepts legacy profiles and empty history; mesh and volume agree', async () => {
  for (const ops of [undefined, []]) {
    const r = await run(ops);
    assert.equal(r.ok, true, r.error);
    near(r.volumeM3, .04 * .03 * .01);
    near(meshVolume(r.mesh), .04 * .03 * .01);
    for(const [axis,extent] of [.04,.03,.01].entries()){
      const values=r.mesh.vertices.filter((_,index)=>index%3===axis);
      near(Math.max(...values)-Math.min(...values),extent);
    }
    near(r.inertiaM2.xx, (.03 ** 2 + .01 ** 2) / 12);
  }
});

test('OCCT splits both sides of each local axis and returns a section inside the retained body', async () => {
  for (const [axis, span] of [['x', .04], ['y', .03], ['z', .01]]) {
    for (const keep of ['positive', 'negative']) {
      const at = span / 4;
      const r = await run([cut(axis, at, keep)]);
      assert.equal(r.ok, true, r.error);
      assert.equal('cutSection' in r, false);
      const fraction = keep === 'positive' ? .25 : .75;
      near(r.volumeM3, .04 * .03 * .01 * fraction);
      near(r.centroidM[axis], (at + (keep === 'positive' ? 1 : -1) * span / 2) / 2);
      assert.equal(r.section.loops.length, 1);
      near(area(r.section.loops[0]), .04 * .03 * (axis === 'z' ? 1 : fraction));
      near(r.section.zM, axis === 'z' ? r.centroidM.z : 0);
    }
  }
});

for (const [mode, planeOperations] of [
  ['split', (y, side) => [cut('y', y, side)]],
  ['symmetry', (y, side) => [symmetry('y', y, side)]],
  ['symmetry after a boundary split', (y, side) => [cut('y', y, side), symmetry('y', y, side)]]
]) {
  test('focused ' + mode + ' returns the cap and angled bore rim at the requested Y station on both sides', async t => {
    const atM=.006, radiusM=.0015;
    const bore={kind:'drill',centerM:{x:0,y:0,z:.001},direction:{x:.6,y:.8,z:0},radiusM,lengthM:.08};
    for (const keep of ['positive','negative']) {
      await self.onmessage({data:{...base,operations:[bore,...planeOperations(atM,keep)],cutSection:true}});
      const r=response;
      assert.equal(r.ok,true,r.error);
      assert.equal(r.cutSection?.axis,'y');
      assert.equal(r.cutSection.atM,atM);
      assert.equal(r.cutSection.loops.length,2);
      const [outer,hole]=[...r.cutSection.loops].sort((a,b)=>area(b)-area(a));
      near(area(outer),.04*.01);
      near(area(hole),Math.PI*radiusM**2/.8,2e-8);
      const centers=hole[0].map((_,i)=>{
        const coords=hole.map(p=>p[i]);
        return (Math.max(...coords)+Math.min(...coords))/2;
      });
      near(centers[0],atM*.6/.8,1e-5);
      near(centers[1],.001,1e-5);
      t.diagnostic(JSON.stringify({keep,axis:r.cutSection.axis,atM,outerAreaM2:area(outer),holeCenterXZ:centers}));
    }
  });
}

test('focused split returns separate cap islands and rejects a request without a final plane operation', async () => {
  const slot=block('subtract',.01,.04,.012,0,0,.002);
  await self.onmessage({data:{...base,operations:[slot,cut('z',.001,'negative')],cutSection:true}});
  assert.equal(response.ok,true,response.error);
  assert.equal(response.cutSection?.loops.length,2);
  for (const loop of response.cutSection.loops) near(area(loop),.015*.03);
  await self.onmessage({data:{...base,operations:[slot],cutSection:true}});
  assert.equal(response.ok,false);
  assert.match(response.error,/разрез/i);
});

test('focused split joins coplanar cap patches at an existing shoulder', async () => {
  const boss=block('union',.02,.02,.006,0,0,.005);
  await self.onmessage({data:{...base,operations:[boss,cut('z',.005,'negative')],cutSection:true}});
  assert.equal(response.ok,true,response.error);
  assert.equal(response.cutSection.loops.length,1);
  near(area(response.cutSection.loops[0]),.04*.03);
});

test('union, subtraction and intersection propagate exact geometry in operation order', async () => {
  const add = block('union', .02,.03,.01, .02);
  const remove = block('subtract', .004,.006,.02);
  const clip = block('intersect', .02,.03,.02, .005);
  const holes = [{x:.006, y:0, radiusM:.001}];
  const disk = Math.PI * .001 ** 2;
  const ops = [];
  for (const [op, crossArea] of [[add,.05*.03-disk], [remove,.05*.03-.004*.006-disk],
    [clip,.02*.03-.004*.006-disk]]) {
    ops.push(op);
    const r = await run(ops, holes);
    assert.equal(r.ok, true, r.error);
    near(r.volumeM3, crossArea*.01);
    const areas = r.section.loops.map(area).sort((a,b) => b-a);
    assert.equal(areas.length, ops.length === 1 ? 2 : 3);
    near(areas[0] - areas.slice(1).reduce((a,b) => a+b, 0), crossArea, disk*.002);
    near(meshVolume(r.mesh),crossArea*.01,1e-8);
  }
  const r = await run([clip, remove, add], holes);
  assert.equal(r.ok, true, r.error);
  assert.ok(r.volumeM3 > (.02*.03 - .004*.006 - disk)*.01);
});

test('symmetry keeps the selected side and reflects its extent about each offset local plane', async () => {
  const volume = .04 * .03 * .01;
  for (const [i, [axis, span]] of [['x', .04], ['y', .03], ['z', .01]].entries()) {
    for (const keep of ['positive', 'negative']) {
      const at = (axis === 'y' ? -1 : 1) * span / 4;
      const halfWidth = span / 2 + (keep === 'negative' ? at : -at);
      const r = await run([symmetry(axis, at, keep)]);
      assert.equal(r.ok, true, r.error);
      assert.equal('cutSection' in r, false);
      const coordinates = r.mesh.vertices.filter((_, index) => index % 3 === i);
      near(Math.min(...coordinates), at - halfWidth);
      near(Math.max(...coordinates), at + halfWidth);
      near(r.centroidM[axis], at);
      near(r.volumeM3, volume * 2 * halfWidth / span);
      near(meshVolume(r.mesh), r.volumeM3);
    }
  }
});

test('symmetry completes a split body on its boundary face, copies a hole, and is repeatable', async () => {
  const at = .003, radius = .002;
  const holes = [{x:-.01, y:.004, radiusM:radius}];
  const ops = [cut('x', at, 'negative'), symmetry('x', at, 'negative')];
  const expectedVolume = 2 * ((at + .02) * .03 - Math.PI * radius ** 2) * .01;
  for (const history of [ops, [...ops, symmetry('x', at, 'positive')]]) {
    const r = await run(history, holes);
    assert.equal(r.ok, true, r.error);
    near(r.volumeM3, expectedVolume);
    near(r.centroidM.x, at);
    assert.equal(r.section.loops.length, 3);
    const circles = r.section.loops.filter(loop => area(loop) < .0001);
    const centers = circles.map(loop => {
      const xs = loop.map(([x]) => x);
      return (Math.min(...xs) + Math.max(...xs)) / 2;
    }).sort((a, b) => a - b);
    assert.equal(centers.length, 2);
    near(centers[0], -.01, .00001);
    near(centers[1], 2 * at + .01, .00001);
  }
});

test('symmetry rejects a gap, an empty side, disconnected halves, invalid planes and excess extent', async () => {
  const slot = block('subtract', .03, .01, .02, -.01);
  const longBlock = block('union', 1.6, .03, .01, .8);
  for (const [ops, expected] of [
    [[symmetry('x', .021, 'negative')], /плоскост/i],
    [[symmetry('x', -.02, 'negative')], /материал|пуст/i],
    [[slot, symmetry('x', 0, 'negative')], /раздельные/i],
    [[longBlock, symmetry('x', 1.5, 'negative')], /2000/],
    [[symmetry('q', 0, 'negative')], /плоскост/i],
    [[symmetry('x', NaN, 'positive')], /плоскост/i],
    [[symmetry('y', 0, 'both')], /плоскост/i]
  ]) {
    const r = await run(ops);
    assert.equal(r.ok, false, JSON.stringify(ops));
    assert.match(r.error, expected);
    assert.deepEqual(Object.keys(r).sort(), ['error','id','ok']);
  }
});

test('the selected assembly operand retains its rotation and cylindrical hole', async () => {
  const tool = {
    sourceId:'tool', sourceName:'Инструмент',
    positionM:{x:.018,y:.004,z:0},rotationRad:{x:0,y:0,z:Math.PI/2},
    body:{thicknessM:.006,profile:[[-.006,-.004],[.006,-.004],[.006,.004],[-.006,.004]],
      holes:[{x:0,y:0,radiusM:.001}],operations:[]}
  };
  for (const [kind, volume] of [['union',12144],['subtract',11568+6*Math.PI],['intersect',432-6*Math.PI]]) {
    const r = await run([{kind,tool}]);
    assert.equal(r.ok,true,r.error);
    near(r.volumeM3*1e9,volume,1e-6);
    near(meshVolume(r.mesh)*1e9,volume,1);
  }
  const disjoint = {...tool,positionM:{...tool.positionM,x:.05}};
  const r = await run([{kind:'union',tool:disjoint}]);
  assert.equal(r.ok,false);
  assert.match(r.error,/раздельные тела/);
});

test('a single 3D solid can have disconnected contours at the chosen XY station', async () => {
  const r = await run([block('subtract', .01,.04,.012, 0,0,.002)]);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.section.loops.length, 2);
  near(r.section.zM, .0005);
  near(r.section.loops.reduce((sum, l) => sum + area(l),0), .03*.03);
});

test('empty, disconnected, tangent, outside-plane and malformed histories return only an error', async () => {
  for (const [ops, expected] of [
    [[block('intersect', .02,.03,.01, .09)], /пуст/],
    [[block('intersect', .02,.03,.01, .03)], /пуст/],
    [[block('subtract', .1,.1,.1)], /пуст/],
    [[block('subtract', .01,.1,.1)], /раздельные/],
    [[block('union', .01,.01,.01, .04)], /раздельные/],
    [[cut('z',.005,'negative')], /внутри/],
    [[cut('x',.1,'positive')], /внутри/],
    [[cut('y',0,'positive'), block('subtract', .1,.1,.1)], /Операция 2/],
    [[block('union', -.01,.01,.01)], /размеры/],
    [[block('subtract', .1,.1,.1, 1.98)], /размеры/],
    [null, /16 операций/],
    [Array(17).fill(cut('z',0,'positive')), /16 операций/]
  ]) {
    const r = await run(ops);
    assert.equal(r.ok, false, JSON.stringify(ops));
    assert.match(r.error, expected);
    assert.deepEqual(Object.keys(r).sort(), ['error','id','ok']);
  }
});

const point = (x,y,z) => ({x,y,z});
const up = point(0,0,1);
const faceOffset = (pointM,normal,distanceM) => ({kind:'face-offset',pointM,normal,distanceM});
async function offsetRequest(operations, overrides={}) {
  await self.onmessage({data:{...base,operations,...overrides}});
  return response;
}

test('signed face offsets sweep the trimmed annulus, preserve its hole and export the exact solid', async t => {
  const radiusM=.003;
  const holes=[{x:0,y:0,radiusM}];
  for (const distance of [.004,-.003]) {
    const r=await offsetRequest([faceOffset(point(.01,0,.005),up,distance)],{holes,exportStep:true});
    assert.equal(r.ok,true,r.error);
    near(r.volumeM3,(.04*.03-Math.PI*radiusM**2)*(.01+distance));
    near(r.centroidM.z,distance/2);
    assert.equal(r.section.loops.length,2);
    assert.match(r.stepText,/CYLINDRICAL_SURFACE/);
    t.diagnostic(JSON.stringify({distanceM:distance,volumeM3:r.volumeM3,centroidZ:r.centroidM.z,sectionLoops:r.section.loops.length,stepBytes:r.stepText.length}));
  }
});

test('face offsets reject hole interiors, cylinder walls, stale or reverse picks, erased targets and excess extent', async () => {
  const holes=[{x:0,y:0,radiusM:.003}];
  for (const operation of [
    faceOffset(point(0,0,.005),up,.002),faceOffset(point(.003,0,0),point(-1,0,0),.002),
    faceOffset(point(.01,0,.006),up,.002),faceOffset(point(.01,0,.005),point(0,0,-1),.002),
    faceOffset(point(.01,0,.005),up,-.011),faceOffset(point(.01,0,.005),up,2),
    faceOffset(point(.01,0,.005),up,.00001),faceOffset(point(.01,0,.005),point(0,0,.9),.002)
  ]) {
    const r=await offsetRequest([operation],{holes});
    assert.equal(r.ok,false,JSON.stringify(operation));
    assert.match(r.error,/Операция 1/);
  }
});

test('only anchors on the selected trimmed face and surviving cap move', async t => {
  const slot=block('subtract',.006,.04,.006,0,0,.005);
  const select=faceOffset(point(-.01,.004,.005),up,.003);
  const anchor=(id,x,y,z,normal=up)=>({id,pointM:point(x,y,z),normal});
  const faceAnchors=[anchor('selected',-.01,.009,.005),anchor('other coplanar face',.01,0,.005),
    anchor('slot',0,0,.005),anchor('hole',-.01,0,.005),anchor('reverse',-.015,0,.005,point(0,0,-1))];
  const options={holes:[{x:-.01,y:0,radiusM:.002}],faceAnchors};
  const r=await offsetRequest([slot,select],options);
  assert.equal(r.ok,true,r.error);
  assert.deepEqual(r.movedAnchors,[{id:'selected',pointM:point(-.01,.009,.008)}]);
  t.diagnostic(JSON.stringify(r.movedAnchors));
  const earlier=await offsetRequest([slot,select,cut('x',.015,'negative')],options);
  assert.equal(earlier.ok,true,earlier.error);
  assert.equal('movedAnchors' in earlier,false);
  const overflow=await offsetRequest([select],{faceAnchors:Array(65).fill(faceAnchors[0])});
  assert.equal(overflow.ok,false);
  assert.match(overflow.error,/64/);

  // The right half of the upper surface overhangs an open pocket.
  const pocket=block('subtract',.021,.04,.006,.01,0,0);
  const inward=faceOffset(point(-.01,0,.005),up,-.004);
  const clipped=await offsetRequest([pocket,inward],{faceAnchors:[
    anchor('material',-.01,0,.005),anchor('overhang',.01,0,.005)]});
  assert.equal(clipped.ok,true,clipped.error);
  assert.deepEqual(clipped.movedAnchors,[{id:'material',pointM:point(-.01,0,.001)},{id:'overhang',pointM:null}]);

  const middlePocket=block('subtract',.005,.04,.006);
  const splitCap=await offsetRequest([middlePocket,inward],{faceAnchors:[
    anchor('left',-.01,0,.005),anchor('gap',0,0,.005),anchor('right',.01,0,.005)]});
  assert.equal(splitCap.ok,true,splitCap.error);
  assert.deepEqual(splitCap.movedAnchors.map(({id,pointM})=>[id,pointM!==null]),
    [['left',true],['gap',false],['right',true]]);
});

test('a sloped profile side offsets along its true outward normal',async t=>{
  const profile=[[0,0],[.02,0],[0,.02]];
  const n=point(Math.SQRT1_2,Math.SQRT1_2,0);
  const witness=point(.01,.01,0);
  const select=faceOffset(witness,n,.003);
  const r=await offsetRequest([select],{profile,faceAnchors:[{id:'angle',pointM:witness,normal:n}]});
  assert.equal(r.ok,true,r.error);
  near(r.volumeM3,.5*.02**2*.01+Math.sqrt(2)*.02*.01*.003);
  near(r.movedAnchors[0].pointM.x,.01+.003*Math.SQRT1_2);
  near(r.movedAnchors[0].pointM.y,.01+.003*Math.SQRT1_2);
  t.diagnostic(JSON.stringify({volumeM3:r.volumeM3,moved:r.movedAnchors[0]}));
});

async function edgeList(operations=[], options={}) {
  const r=await offsetRequest(operations,{...options,kind:'profile-edges'});
  assert.equal(r.ok,true,r.error);
  assert.deepEqual(Object.keys(r).sort(),['edges','id','ok']);
  return r.edges;
}
const treatment=(edge,mode='chamfer',sizeM=.002)=>({kind:'edge-treatment',mode,sizeM,edge});
const topFront=e=>e.witnessM.every(p=>Math.abs(p.y+.015)<1e-10 && Math.abs(p.z-.005)<1e-10);

async function inspectContours(operations, edge, options={}) {
  const r=await offsetRequest(operations,{...options,edge,kind:'profile-edge-contours'});
  assert.equal(r.ok,true,r.error);
  assert.deepEqual(Object.keys(r).sort(),['contours','id','ok']);
  return r.contours;
}

test('open tangent contour includes both straight runs and their arc, with exact per-member previews',async t=>{
  const {printMesh}=require('./load.cjs').loadModules(['app-print-mesh']).VZ;
  const edges=await edgeList();
  const vertical=edges.find(({edge})=>Math.abs(edge.lengthM-.01)<1e-10 && edge.witnessM[0].y<0).edge;
  const rounded=treatment(vertical,'fillet',.003);
  const prefix=await run([rounded]);
  const choices=await edgeList([rounded]);
  const selected=choices.find(({edge})=>edge.curveType==='LINE' && topFront(edge)).edge;
  const ordinary=edges.find(({edge})=>topFront(edge));
  const single=await inspectContours([],ordinary.edge);
  for (const mode of ['chamfer','fillet']) assert.deepEqual(single[mode],[ordinary]);
  const contours=await inspectContours([rounded],selected);
  for (const mode of ['chamfer','fillet']) {
    const members=contours[mode];
    assert.deepEqual(members.map(m=>m.edge.curveType).sort(),['CIRCLE','LINE','LINE']);
    for (const record of members) assert.ok(choices.some(choice=>isDeepStrictEqual(choice,record)));
    const chain=members.toReversed().map(({edge})=>({...edge,witnessM:edge.witnessM.toReversed()}));
    const op={...treatment(selected,mode,.0005),chain};
    const result=await offsetRequest([rounded,op],{exportPrint:true});
    assert.equal(result.ok,true,result.error);
    assert.ok(result.volumeM3<prefix.volumeM3);
    const stl=Buffer.from(printMesh.toSTL(result.mesh));
    assert.equal(stl.length,84+50*result.mesh.triangles.length/3);
    t.diagnostic(JSON.stringify({mode,members:members.length,volumeM3:result.volumeM3,stlBytes:stl.length}));
    const foreign=choices.find(({edge})=>edge.witnessM.every(p=>Math.abs(p.z+.005)<1e-10)).edge;
    for (const bad of [chain.slice(1),[chain[0],chain[0],chain[2]],[foreign,...chain.slice(1)],
        [],null,Array(33).fill(chain[0])]) {
      const rejected=await run([rounded,{...op,chain:bad}]);
      assert.equal(rejected.ok,false);
      assert.match(rejected.error,/цепочк/);
      assert.deepEqual(Object.keys(rejected).sort(),['error','id','ok']);
    }
    const prior=await offsetRequest([rounded,op],{previousEdgeTreatment:{...op,chain:[foreign,...chain.slice(1)]},
      faceAnchors:[{id:'top',pointM:point(0,0,.005),normal:up}]});
    assert.equal(prior.ok,false);
    assert.match(prior.error,/цепочк/);
  }
});

test('two-arc sketch hole accepts mirrored saved contour, preserves the opposite lip and prints a manifold',async t=>{
  const {printMesh}=require('./load.cjs').loadModules(['app-print-mesh']).VZ;
  const radiusM=.003,sizeM=.0007;
  const hole={x:.002,y:.004,radiusM};
  const original=await edgeList([],{holes:[hole]});
  const seed=original.find(({edge})=>edge.curveType==='CIRCLE' && edge.witnessM[0].z>0).edge;
  const contours=await inspectContours([],seed,{holes:[hole]});
  const mirror=e=>({...e,witnessM:e.witnessM.map(p=>({...p,y:-p.y})).reverse()});
  const holes=[{...hole,y:-hole.y}];
  for (const mode of ['chamfer','fillet']) {
    assert.equal(contours[mode].length,2);
    const chain=contours[mode].map(({edge})=>mirror(edge)).reverse();
    const op={...treatment(mirror(seed),mode,sizeM),chain};
    const r=await offsetRequest([op],{holes,exportPrint:true,exportStep:true});
    assert.equal(r.ok,true,r.error);
    const initial=(.04*.03-Math.PI*radiusM**2)*.01;
    assert.ok(r.volumeM3<initial);
    const removed=mode==='chamfer' ? Math.PI*(radiusM*sizeM**2+sizeM**3/3) :
      Math.PI*(2*radiusM*sizeM**2*(1-Math.PI/4)+sizeM**3*(5/3-Math.PI/2));
    near(r.volumeM3,initial-removed);
    assert.match(r.stepText,mode==='chamfer'?/CONICAL_SURFACE/:/TOROIDAL_SURFACE/);
    const after=await edgeList([op],{holes});
    assert.equal(after.filter(({edge})=>edge.curveType==='CIRCLE' && Math.abs(edge.lengthM-seed.lengthM)<1e-10 &&
      edge.witnessM.every(p=>Math.abs(p.z+.005)<1e-10)).length,2);
    const stl=Buffer.from(printMesh.toSTL(r.mesh));
    assert.equal(stl.length,84+50*r.mesh.triangles.length/3);
    t.diagnostic(JSON.stringify({mode,members:chain.length,volumeM3:r.volumeM3,stlBytes:stl.length}));
  }
});

test('exactly one straight edge receives the requested triangular or circular cross section',async t=>{
  const edges=await edgeList();
  assert.equal(edges.length,12);
  for (const {edge,segmentsM} of edges) {
    assert.equal(edge.curveType,'LINE');
    assert.equal(edge.witnessM.length,5);
    assert.equal(segmentsM.length%6,0);
    assert.ok(segmentsM.length>=6 && segmentsM.every(Number.isFinite));
    near(Math.hypot(...segmentsM.slice(-3).map((v,i)=>v-segmentsM[i])),edge.lengthM);
  }
  const {edge}=edges.find(({edge})=>topFront(edge));
  for (const [mode,factor] of [['chamfer',.5],['fillet',1-Math.PI/4]]) {
    const op=treatment({...edge,witnessM:edge.witnessM.toReversed()},mode);
    const r=await offsetRequest([op],{exportStep:true});
    assert.equal(r.ok,true,r.error);
    near(r.volumeM3,.04*.03*.01-factor*.002**2*.04);
    assert.match(r.stepText,mode==='fillet'?/CYLINDRICAL_SURFACE/:/PLANE/);
    const resultEdges=await edgeList([op]);
    assert.ok(!resultEdges.some(({edge})=>topFront(edge)));
    t.diagnostic(JSON.stringify({mode,volumeM3:r.volumeM3,edgeCount:resultEdges.length,stepBytes:r.stepText.length}));
  }
});

const throughHole=({x,y,radiusM})=>({kind:'drill',centerM:point(x,y,0),direction:up,radiusM,lengthM:.02});

test('a mirrored circular hole lip resolves across a changed periodic seam and leaves the opposite lip intact',async t=>{
  const radiusM=.003, sizeM=.001;
  const hole={x:.002,y:.004,radiusM};
  const edges=await edgeList([throughHole(hole)]);
  assert.equal(edges.length,14); // 12 box edges and two rims, excluding the cylinder seam.
  const {edge,segmentsM}=edges.find(({edge})=>edge.curveType==='CIRCLE' && edge.witnessM[0].z>0);
  assert.ok(segmentsM.length>24);
  near(edge.lengthM,2*Math.PI*radiusM);
  const mirrored={...hole,y:-hole.y};
  const phase=.42, c=Math.cos(phase), s=Math.sin(phase);
  const witnessM=edge.witnessM.map(p=>({x:hole.x+(p.x-hole.x)*c-(p.y-hole.y)*s,
    y:-hole.y-(p.x-hole.x)*s-(p.y-hole.y)*c,z:p.z})).reverse();
  const op=treatment({...edge,witnessM},'chamfer',sizeM);
  const history=[throughHole(mirrored),op];
  const r=await offsetRequest(history,{exportStep:true});
  assert.equal(r.ok,true,r.error);
  near(r.volumeM3,(.04*.03-Math.PI*radiusM**2)*.01 - Math.PI*(radiusM*sizeM**2+sizeM**3/3));
  assert.match(r.stepText,/CONICAL_SURFACE/);
  const after=await edgeList(history);
  assert.ok(after.some(({edge:e})=>e.curveType==='CIRCLE' && Math.abs(e.lengthM-edge.lengthM)<1e-10 &&
    e.witnessM.every(p=>Math.abs(p.z+.005)<1e-10)));
  t.diagnostic(JSON.stringify({volumeM3:r.volumeM3,lipSegments:segmentsM.length/6}));
});

test('edge treatments reject excessive size, stale witnesses, a cylinder seam and tangent-chain propagation',async()=>{
  const edges=await edgeList();
  const {edge}=edges.find(({edge})=>topFront(edge));
  const vertical=edges.find(({edge})=>Math.abs(edge.lengthM-.01)<1e-10 && edge.witnessM[0].y<0).edge;
  const rounded=treatment(vertical,'fillet',.002);
  const tangent=(await edgeList([rounded])).find(({edge})=>edge.curveType==='LINE' && topFront(edge)).edge;
  const hole={x:0,y:0,radiusM:.003};
  const splitLip=(await edgeList([],{holes:[hole]})).find(({edge})=>edge.curveType==='CIRCLE').edge;
  const seam={curveType:'LINE',lengthM:.01,witnessM:[-.005,-.0025,0,.0025,.005].map(z=>point(.003,0,z))};
  const unsupported=await inspectContours([throughHole(hole)],seam);
  assert.deepEqual(unsupported,{chamfer:null,fillet:null});
  for (const [ops,pattern,holes] of [
    [[treatment(edge,'fillet',.1)],/размер|радиус/],
    [[treatment(edge,'chamfer',.00001)],/размер/i],
    [[treatment(edge),treatment(edge)],/найти/],
    [[treatment({...edge,witnessM:edge.witnessM.map(p=>({...p,z:p.z+.000002}))})],/найти/],
    [[throughHole(hole),treatment(seam)],/ребр/i],
    [[treatment(splitLip)],/цепочка/,[hole]],
    [[rounded,treatment(tangent)],/цепочка/],
    [[rounded,treatment(tangent,'fillet')],/цепочка/]
  ]) {
    const r=await run(ops,holes);
    assert.equal(r.ok,false);
    assert.match(r.error,pattern);
    assert.deepEqual(Object.keys(r).sort(),['error','id','ok']);
  }
});

test('a reentrant shoulder fillet adds the analytic amount of material',async t=>{
  const notch=block('subtract',.024,.04,.006,.012,0,.005);
  const shoulder=(await edgeList([notch])).find(({edge})=>edge.witnessM.every(p=>
    Math.abs(p.x)<1e-10 && Math.abs(p.z-.002)<1e-10)).edge;
  const r=await run([notch,treatment(shoulder,'fillet',.001)]);
  assert.equal(r.ok,true,r.error);
  near(r.volumeM3,.04*.03*.01-.02*.03*.003+(1-Math.PI/4)*.001**2*.03);
  t.diagnostic(JSON.stringify({concaveFilletVolumeM3:r.volumeM3}));
});

test('minimum-size chamfer reports only lost planar support, preserving the same nearby point and normal',async t=>{
  const {edge}=(await edgeList()).find(({edge})=>topFront(edge));
  const faceAnchors=[['lost',-.015+.00005],['survives',-.015+.00011],['unsupported',-.016]]
    .map(([id,y])=>({id,pointM:point(0,y,.005),normal:up}));
  const r=await offsetRequest([treatment(edge,'chamfer',.0001)],{faceAnchors});
  assert.equal(r.ok,true,r.error);
  assert.deepEqual(r.movedAnchors,[{id:'lost',pointM:null}]);
  near(r.volumeM3,.04*.03*.01-.5*.0001**2*.04);
  t.diagnostic(JSON.stringify(r.movedAnchors));
});

test('editing a final edge treatment checks anchors on the previously committed chamfer slope',async t=>{
  const edges=await edgeList();
  const {edge}=edges.find(({edge})=>topFront(edge));
  const old=treatment(edge,'chamfer',.001);
  const edited=treatment(edge,'chamfer',.00105);
  const faceAnchors=[
    {id:'slope',pointM:point(0,-.0145,.0045),normal:point(0,-Math.SQRT1_2,Math.SQRT1_2)},
    {id:'top',pointM:point(0,0,.005),normal:up}
  ];
  for (const [op,expected] of [[old,[]],[edited,[{id:'slope',pointM:null}]]]) {
    const r=await offsetRequest([op],{previousEdgeTreatment:old,faceAnchors});
    assert.equal(r.ok,true,r.error);
    assert.deepEqual(r.movedAnchors,expected);
    t.diagnostic(JSON.stringify({sizeM:op.sizeM,slopeSeparationM:(op.sizeM-old.sizeM)*Math.SQRT1_2,
      movedAnchors:r.movedAnchors}));
  }
  const other=edges.find(({edge})=>!topFront(edge)).edge;
  const mismatch=await offsetRequest([edited],{previousEdgeTreatment:treatment(other),faceAnchors});
  assert.equal(mismatch.ok,false);
  assert.match(mismatch.error,/ребр/);
});
