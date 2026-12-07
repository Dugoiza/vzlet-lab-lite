const { test } = require('node:test');
const assert = require('node:assert/strict');
const openCascade = require('replicad-opencascadejs');
const { loadModules } = require('./load.cjs');

const { VZ } = loadModules(['app-planform', 'app-part-geometry', 'app-core', 'app-cad-bridge']);
const geometry = VZ.partGeometry;
const part = {
  id: 'plate', name: 'Пластина', type: 'box',
  size: { x: .04, y: .03, z: .005 }, position: { x: 0, y: .1, z: 0 },
  rotation: { x: 0, y: 0, z: 0 }, mass: null, material: 'plastic', color: '#264433'
};
const union = {
  kind: 'union', tool: { sizeM: { x: .01, y: .01, z: .01 }, centerM: { x: .0225, y: 0, z: 0 } }
};
const split = { kind: 'split', axis: 'y', atM: .003, keep: 'negative' };

test('the measured union and asymmetric split survive project serialization and mirror', async () => {
  const replicad = await import('replicad');
  const { buildOperatedSolid, profileEdges, profileEdgeContours, sectionXY } = await import('../src/solid-operations.mjs');
  const { unitInertiaM2 } = await import('../src/solid-profile.mjs');
  replicad.setOC(await openCascade({ locateFile: () => require.resolve('replicad-opencascadejs/wasm') }));
  function derive(operations,holes=[]) {
    const shape = buildOperatedSolid(geometry.solidInput(part, holes, operations));
    const properties = replicad.measureShapeVolumeProperties(shape);
    try {
      const section = sectionXY(shape);
      const [x, y, z] = properties.centerOfMass.map(value => value/1000);
      const mesh = shape.mesh({ tolerance: .08, angularTolerance: 12 });
      return {
        schema: 2, kind: 'profile-solid', holes, operations,
        signature: geometry.solidSignature(part, holes, operations), volumeM3: properties.volume/1e9,
        centroidM: { x, y, z }, inertiaM2: unitInertiaM2(properties), section,
        mesh: { vertices: Array.from(mesh.vertices, value => value/1000), triangles: Array.from(mesh.triangles) }
      };
    } finally {
      properties.delete();
      shape.delete();
    }
  }
  const reopen = cad => VZ.core.readModel(JSON.parse(JSON.stringify({
    ...VZ.core.defaultModel(), parts: [{ ...part, cad }]
  })));
  const united = reopen(derive([union]));
  assert.ok(Math.abs(geometry.properties(united.parts[0]).volume*1e9-6875)<1e-5);
  const model = reopen(derive([union, split])), saved = model.parts[0], cad = geometry.activeCad(saved);
  assert.ok(Math.abs(geometry.properties(saved).volume*1e9-4300)<1e-5);
  assert.deepEqual(cad.operations,[union,split]);

  const mirror = geometry.mirror(saved,model);
  geometry.validate([mirror]);
  assert.deepEqual(geometry.activeCad(mirror).operations[1], { ...split, atM: -.003, keep: 'positive' });
  const bounds = cad.section.loops.flat().map(point=>point[1]);
  const reflected = geometry.activeCad(mirror).section.loops.flat().map(point=>point[1]);
  assert.equal(Math.min(...reflected),-Math.max(...bounds));
  assert.deepEqual(VZ.cadBridge.cutContours(saved).loops[0][0],cad.section.loops[0][0].map(value=>value*1000));
  assert.equal(geometry.activeCad({...saved,cad:{...cad,operations:[union,{...split,atM:0}]}}),null);
  assert.throws(()=>reopen({...cad,section:{zM:0,loops:[[[0,0],[0,1]]]}}),/сечение точного тела/);

  const enlarged=geometry.scaleGroup(model,new Set([saved.id]),1.5).model.parts[0];
  const scaledCad=geometry.activeCad(enlarged);
  assert.ok(Math.abs(scaledCad.operations[1].atM-.0045)<1e-12);
  const resized=buildOperatedSolid(geometry.solidInput(enlarged,scaledCad.holes,scaledCad.operations));
  const measured=replicad.measureShapeVolumeProperties(resized);
  try{
    assert.ok(Math.abs(measured.volume-14512.5)<1e-5);
    assert.ok(Math.abs(scaledCad.volumeM3*1e9-measured.volume)<1e-5);
    const inertia=unitInertiaM2(measured);
    for(const key of Object.keys(inertia)) assert.ok(Math.abs(inertia[key]-scaledCad.inertiaM2[key])<1e-11,key);
  }finally{measured.delete();resized.delete();}

  const symmetry={kind:'symmetry',axis:'y',atM:.003,keep:'negative'};
  const doubled=reopen(derive([union,symmetry]));
  const symmetric=doubled.parts[0];
  assert.ok(Math.abs(geometry.properties(symmetric).volume*1e9-8600)<1e-5);
  assert.deepEqual(geometry.activeCad(symmetric).operations,[union,symmetry]);
  const reflectedCopy=geometry.mirror(symmetric,doubled);
  assert.deepEqual(geometry.activeCad(reflectedCopy).operations[1],{...symmetry,atM:-.003,keep:'positive'});
  const scaled=geometry.scaleGroup(doubled,new Set([symmetric.id]),1.5).model.parts[0];
  assert.ok(Math.abs(geometry.activeCad(scaled).operations[1].atM-.0045)<1e-12);
  for(const [item,volume,center] of [[reflectedCopy,8600,-.003],[scaled,29025,.0045]]){
    const saved=geometry.activeCad(item),body=buildOperatedSolid(geometry.solidInput(item,saved.holes,saved.operations));
    const measured=replicad.measureShapeVolumeProperties(body);
    try{
      assert.ok(Math.abs(measured.volume-volume)<1e-5);
      assert.ok(Math.abs(measured.centerOfMass[1]/1000-center)<1e-10);
    }finally{measured.delete();body.delete();}
  }
  const offset={kind:'face-offset',pointM:{x:0,y:.015,z:0},normal:{x:0,y:1,z:0},distanceM:.005};
  const reshaped=reopen(derive([offset])),straight=reshaped.parts[0];
  assert.ok(Math.abs(geometry.activeCad(straight).volumeM3*1e9-7000)<1e-5);
  const mirrorOffset=geometry.mirror(straight,reshaped);
  assert.deepEqual(mirrorOffset.cad.operations[0],{...offset,pointM:{x:0,y:-.015,z:0},normal:{x:0,y:-1,z:0}});
  const resizedOffset=geometry.scaleGroup(reshaped,new Set([straight.id]),2).model.parts[0];
  assert.deepEqual(resizedOffset.cad.operations[0],{...offset,pointM:{x:0,y:.03,z:0},distanceM:.01});
  for(const [item,mm3] of [[mirrorOffset,7000],[resizedOffset,56000]]){
    const cad=geometry.activeCad(item),shape=buildOperatedSolid(geometry.solidInput(item,cad.holes,cad.operations));
    const measured=replicad.measureShapeVolumeProperties(shape);
    try{assert.ok(Math.abs(measured.volume-mm3)<1e-5);}finally{measured.delete();shape.delete();}
  }
  const edgeTreatment={kind:'edge-treatment',mode:'chamfer',sizeM:.001,
    edge:{curveType:'LINE',lengthM:.005,witnessM:[-.0025,-.00125,0,.00125,.0025].map(z=>({x:.02,y:.015,z}))}};
  const beveled=reopen(derive([edgeTreatment])),savedEdge=beveled.parts[0];
  assert.deepEqual(savedEdge.cad.operations,[edgeTreatment]);
  const mirroredEdge=geometry.mirror(savedEdge,beveled);
  assert.ok(mirroredEdge.cad.operations[0].edge.witnessM.every(point=>point.y===-.015));
  const scaledEdge=geometry.scaleGroup(beveled,new Set([savedEdge.id]),2).model.parts[0];
  assert.equal(scaledEdge.cad.operations[0].edge.lengthM,.01);
  for(const [item,expected] of [[savedEdge,5997.5],[mirroredEdge,5997.5],[scaledEdge,47980]]){
    const cad=geometry.activeCad(item),shape=buildOperatedSolid(geometry.solidInput(item,cad.holes,cad.operations));
    const measured=replicad.measureShapeVolumeProperties(shape);
    try{assert.ok(Math.abs(measured.volume-expected)<1e-5);}finally{measured.delete();shape.delete();}
  }
  const holes=[{x:.004,y:.002,radiusM:.003}];
  const drilled=buildOperatedSolid(geometry.solidInput(part,holes,[]));
  let chain,edge;
  try{
    edge=profileEdges(drilled).find(({edge})=>edge.curveType==='CIRCLE'&&edge.witnessM[0].z>.0024).edge;
    chain=profileEdgeContours(drilled,edge).chamfer.map(row=>row.edge);
  }finally{drilled.delete();}
  const operation={kind:'edge-treatment',mode:'chamfer',sizeM:.001,edge,chain};
  const linked=reopen(derive([operation],holes)),savedChain=linked.parts[0];
  assert.deepEqual(savedChain.cad.operations,[operation]);
  const mirroredChain=geometry.mirror(savedChain,linked);
  const scaledChain=geometry.scaleGroup(linked,new Set([savedChain.id]),2).model.parts[0];
  for(const [item,factor] of [[mirroredChain,1],[scaledChain,8]]){
    const cad=geometry.activeCad(item),shape=buildOperatedSolid(geometry.solidInput(item,cad.holes,cad.operations));
    const measured=replicad.measureShapeVolumeProperties(shape);
    try{assert.ok(Math.abs(measured.volume-savedChain.cad.volumeM3*1e9*factor)<1e-5);}
    finally{measured.delete();shape.delete();}
  }
});

test('the complete local tool must fit the supported coordinate space', () => {
  const outside = { ...union, tool: { ...union.tool, centerM: { x: 2, y: 0, z: 0 } } };
  assert.throws(()=>geometry.solidInput(part,[],[outside]),/должен помещаться/);
});

test('a bore resize keeps its original rim through preview, JSON reload, mirror and scale', async t => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const { pathToFileURL } = require('node:url');
  const bridgeScope = { VZ: { partGeometry: geometry }, URL, setTimeout, clearTimeout,
    document: {baseURI: 'http://localhost/'}, location: {protocol: 'http:'} };
  let transport;
  bridgeScope.Worker = class {
    constructor(){ transport = this; }
    postMessage(data){ queueMicrotask(() => self.onmessage({data: structuredClone(data)})); }
    terminate(){}
  };
  const previousSelf = global.self;
  global.self = {location: {href: pathToFileURL(require.resolve('replicad-opencascadejs/wasm')).href},
    postMessage: data => transport.onmessage({data})};
  t.after(() => { if(previousSelf === undefined) delete global.self; else global.self = previousSelf; });
  await import('../src/app-cad-worker.mjs');
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/app-cad-bridge.js'), 'utf8'), bridgeScope);
  const bridge = bridgeScope.VZ.cadBridge;
  const holes = [{x: .004, y: .002, radiusM: .003}];
  const drilled = {...part, cad: await bridge.solid(part, holes)};
  const {edge} = (await bridge.solidEdges(drilled)).find(({edge}) =>
    edge.curveType === 'CIRCLE' && edge.witnessM[0].z > 0);
  const {bore} = await bridge.solidBoreInfo(drilled, edge);
  assert.ok(Math.abs(bore.diameterM - .006) < 1e-9);
  assert.ok(Math.abs(bore.depthM - part.size.z) < 1e-9);
  const operation = {kind: 'bore-resize', edge, diameterM: .008};
  for(const diameterM of [.00039, 1.001, NaN])
    assert.throws(() => geometry.solidInput(drilled, holes, [{...operation, diameterM}]), /диаметр/i);
  for(const invalid of [{...edge, curveType: 'LINE'}, {...edge, witnessM: edge.witnessM.slice(1)}])
    assert.throws(() => geometry.solidInput(drilled, holes, [{...operation, edge: invalid}]), /ребр/i);
  const capAnchor = (id,x) => ({id, pointM: {x,y:.002,z:part.size.z/2}, normal: {x:0,y:0,z:1}});
  const {cad,movedAnchors} = await bridge.solidPreview(drilled, holes, undefined, [operation],
    [capAnchor('removed', .0075), capAnchor('retained', .015)]);
  assert.equal(movedAnchors.get('removed'), null);
  assert.equal(movedAnchors.has('retained'), false);
  assert.notEqual(cad.operations[0].edge.witnessM[0], edge.witnessM[0]);
  assert.equal(geometry.activeCad({...drilled, cad: {...cad, operations: [{...operation, diameterM: .009}]}}), null);
  const reload = model => VZ.core.readModel(JSON.parse(JSON.stringify(model)));
  const model = reload({...VZ.core.defaultModel(), parts: [{...part, cad}]});
  const saved = model.parts[0];
  assert.deepEqual(saved.cad.operations, [operation]);
  const wallAnchor = {id:'wall', pointM:{x:.008,y:.002,z:0}, normal:{x:-1,y:0,z:0}};
  const shrunk = await bridge.solidPreview(saved, holes, undefined, [{...operation, diameterM: .004}],
    [wallAnchor], undefined, {previousBoreResize: operation});
  assert.equal(shrunk.movedAnchors.get('wall'), null);
  const smaller = shrunk.cad;
  assert.deepEqual(smaller.operations[0].edge.witnessM.map(p => p.x), edge.witnessM.map(p => p.x));
  assert.ok(Math.abs(smaller.volumeM3 -
    (part.size.x * part.size.y - Math.PI * .002**2) * part.size.z) < 1e-12);
  const regrown = await bridge.solidPreview({...saved, cad:smaller}, holes, undefined, [operation],
    [capAnchor('added-cap', .0065)], undefined, {previousBoreResize: smaller.operations[0]});
  assert.equal(regrown.movedAnchors.get('added-cap'), null);
  const mirror = geometry.mirror(saved, model);
  const scaled = geometry.scaleGroup(model, new Set([saved.id]), 2).model.parts[0];
  for(const [item, factor, ySign] of [[saved,1,1], [mirror,1,-1], [scaled,2,1]]){
    const reopened = reload({...model, parts: [item]}).parts[0];
    const recipe = geometry.activeCad(reopened);
    const resize = recipe.operations[0];
    assert.equal(resize.diameterM, operation.diameterM * factor);
    assert.equal(resize.edge.lengthM, edge.lengthM * factor);
    assert.deepEqual(resize.edge.witnessM, edge.witnessM.map(({x,y,z}) =>
      ({x: x*factor, y: y*factor*ySign, z: z*factor})));
    const rebuilt = await bridge.solid(reopened, recipe.holes, undefined, recipe.operations);
    const expectedM3 = (part.size.x * part.size.y - Math.PI * (operation.diameterM/2)**2) * part.size.z * factor**3;
    assert.ok(Math.abs(rebuilt.volumeM3 - expectedM3) < 1e-12);
  }
});

test('an assembly operand captures the resolved frame under a rotated parent', () => {
  const parent={...part,id:'parent',position:{x:.4,y:.1,z:.2},rotation:{x:.2,y:-.6,z:.9}};
  const target={...part,joint:{parentId:parent.id,offset:{x:.04,y:-.01,z:0},rotation:{x:0,y:0,z:0}}};
  const source={...part,id:'source',size:{x:.012,y:.008,z:.006},joint:{parentId:parent.id,
    offset:{x:.058,y:-.006,z:0},rotation:{x:0,y:0,z:Math.PI/2}}};
  const model={...VZ.core.defaultModel(),parts:[parent,target,source]};
  const tool=geometry.solidOperand(source,model,target.id);
  assert.ok(Math.abs(tool.positionM.x-.018)<1e-12);
  assert.ok(Math.abs(tool.positionM.y-.004)<1e-12);
  assert.ok(Math.abs(tool.positionM.z)<1e-12);
  assert.ok(Math.abs(tool.rotationRad.z-Math.PI/2)<1e-12);
  assert.equal(tool.body.thicknessM,.006);
  source.size.z=.005;
  assert.equal(tool.body.thicknessM,.006);
  let nested={kind:'union',tool};
  for(let i=0;i<4;i++)nested={kind:'union',tool:{...tool,body:{...tool.body,operations:[nested]}}};
  assert.throws(()=>geometry.solidInput(part,[],[nested]),/Упростите историю/);
});

test('a consumed STEP operand survives project reload and exact mirrored reconstruction', async () => {
  const replicad = await import('replicad');
  const { readStep } = await import('../src/solid-step.mjs');
  const { buildOperatedSolid, sectionXY } = await import('../src/solid-operations.mjs');
  const { unitInertiaM2 } = await import('../src/solid-profile.mjs');
  replicad.setOC(await openCascade({locateFile:()=>require.resolve('replicad-opencascadejs/wasm')}));
  function measure(part,shape,holes=[],operations=[]){
    const properties=replicad.measureShapeVolumeProperties(shape);
    try{
      const [x,y,z]=properties.centerOfMass.map(mm=>mm/1000);
      const mesh=shape.mesh({tolerance:.08,angularTolerance:.15});
      return {schema:2,kind:'profile-solid',holes,operations,
        signature:geometry.solidSignature(part,holes,operations),centroidM:{x,y,z},volumeM3:properties.volume/1e9,
        inertiaM2:unitInertiaM2(properties),section:sectionXY(shape),
        mesh:{vertices:Array.from(mesh.vertices,mm=>mm/1000),triangles:Array.from(mesh.triangles)}};
    }finally{properties.delete();shape.delete();}
  }
  const model={...VZ.core.defaultModel(),parts:[]};
  const stock=replicad.makeBox([10,20,30],[30,32,42]);
  const stepBuffer=await stock.blobSTEP().arrayBuffer();stock.delete();
  const imported=readStep(stepBuffer);
  const tool={...part,id:'step-tool',type:'brep',size:imported.sizeM,position:{...part.position,y:.104},
    brep:{name:'source.stp',sourceSha256:null,text:imported.brepText,mirrored:false}};
  tool.cad=measure(tool,imported.shape);
  model.parts=[part,tool];
  const cut={kind:'subtract',tool:geometry.solidOperand(tool,model,part.id)};
  const exact=buildOperatedSolid(geometry.solidInput(part,[],[cut]));
  const loaded=VZ.core.readModel(JSON.parse(JSON.stringify({...model,parts:[{...part,cad:measure(part,exact,[],[cut])}]})));
  const saved=loaded.parts[0], mirror=geometry.mirror(saved,loaded);
  assert.equal(saved.cad.operations[0].tool.body.brep.text,tool.brep.text);
  assert.equal(mirror.cad.operations[0].tool.body.brep.mirrored,true);
  assert.ok(Math.abs(geometry.properties(saved).volume*1e9-4800)<1e-6);
  const rebuilt=measure(mirror,buildOperatedSolid(geometry.solidInput(mirror,[],mirror.cad.operations)),[],mirror.cad.operations);
  assert.ok(Math.abs(rebuilt.volumeM3-saved.cad.volumeM3)<1e-12);
  assert.ok(Math.abs(rebuilt.centroidM.y+saved.cad.centroidM.y)<1e-12);
  assert.ok(Math.abs(saved.cad.centroidM.y)>1e-6);
  const scaled=geometry.scaleGroup({...loaded,parts:[saved,tool]},new Set([saved.id,tool.id]),2).model;
  const [scaledPlate,scaledTool]=VZ.core.readModel(JSON.parse(JSON.stringify(scaled))).parts;
  assert.equal(scaledTool.brep.scale,2);
  assert.equal(scaledPlate.cad.operations[0].tool.body.brep.scale,2);
  const rebuild=p=>measure(p,buildOperatedSolid(geometry.solidInput(p,p.cad.holes,p.cad.operations)),p.cad.holes,p.cad.operations);
  assert.ok(Math.abs(rebuild(scaledPlate).volumeM3*1e9-38400)<1e-5);
  assert.ok(Math.abs(rebuild(scaledTool).volumeM3*1e9-23040)<1e-5);
  const scaledMirror=geometry.mirror(scaledTool,scaled);
  assert.ok(Math.abs(rebuild(scaledMirror).volumeM3*1e9-23040)<1e-5);
  const tampered=structuredClone(loaded);
  tampered.parts[0].cad.operations[0].tool.body.brep.text+='\n';
  assert.throws(()=>VZ.core.readModel(tampered),/Повреждены параметры точного тела/);
});
