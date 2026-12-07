const {before,test}=require('node:test');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {loadModules}=require('./load.cjs');
const {VZ:{core:C,partGeometry:G,cadBridge:bridge}}=loadModules(['app-planform','app-part-geometry','app-core','app-cad-bridge']);
const vec=(x=0,y=0,z=0)=>({x,y,z});
const box=(id)=>({id,name:id,type:'box',size:vec(.04,.03,.01),position:vec(.32,.04,.02),
  rotation:vec(.3,.7,-.4),color:'#bd6363',mass:null,material:'balsa'});
const plane={axis:'x',atM:.004};
const stock=box('stock'),holes=[{x:.012,y:0,radiusM:.002}];
let response,caches={},uncut;
async function build(operations,source=stock,openings=holes){
  await self.onmessage({data:{id:1,kind:'profile-solid',...G.solidInput(source,openings,operations)}});
  assert.equal(response.ok,true,response.error);
  const {volumeM3,centroidM,inertiaM2,mesh,section}=response;
  return {kind:'profile-solid',schema:2,signature:G.solidSignature(source,openings,operations),
    holes:openings,operations,volumeM3,centroidM,inertiaM2,mesh,section};
}
before(async()=>{
  global.self={location:{href:pathToFileURL(require.resolve('replicad-opencascadejs/wasm')).href},
    postMessage:value=>{response=value;}};
  await import('../src/app-cad-worker.mjs');
  uncut=await build([]);
  for(const keep of ['negative','positive'])caches[keep]=await build([{kind:'split',...plane,keep}]);
});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-11,`${a} vs ${b}`);
const nearVec=(a,b)=>Object.keys(a).forEach(axis=>near(a[axis],b[axis]));
function split(model,source=model.parts[0],id='piece',consumed){
  return G.splitPairAssembly(model,source,caches,plane,id,consumed);
}

test('rotated stock assigns both faces, explicit points and offset joints, freezes a missing face, and round-trips',()=>{
  const model=C.defaultModel(),source={...stock,attachPoints:[-.011,plane.atM,.012].map((x,i)=>({id:'p'+i,position:vec(x)}))};
  const normal=vec(0,0,1);
  model.parts=[source];
  for(const [id,x,y] of [['left',-.01,0],['right',.014,.009],['hole',.012,0],['seam',plane.atM,.01]]){
    const face=G.worldFace(source,model,vec(x,y,.005),normal);
    model.parts.push(G.joinFace(box(id),model,source.id,face.point,face.normal));
  }
  model.parts.push({...box('offset'),joint:{parentId:source.id,offset:vec(.015),rotation:vec()}});
  const original=JSON.stringify(model),pair=split(model);
  const saved=C.readModel(JSON.parse(JSON.stringify({...model,parts:pair.parts})));
  const get=id=>saved.parts.find(p=>p.id===id);
  assert.equal(JSON.stringify(model),original);
  assert.equal(pair.reparented,2);
  for(const id of ['left','seam'])assert.equal(get(id).joint.parentId,'stock');
  for(const id of ['right','offset'])assert.equal(get(id).joint.parentId,'piece');
  assert.equal(get('offset').joint.anchor,undefined);
  assert.equal(get('hole').joint,null);
  assert.deepEqual(get('hole').supportConflict,{kind:'face-lost',parentId:'piece',parentName:pair.companion.name});
  assert.deepEqual(get('stock').attachPoints.map(p=>p.id),['p0','p1']);
  assert.deepEqual(get('piece').attachPoints.map(p=>p.id),['p2']);
  assert.deepEqual(get('piece').size,stock.size);
  assert.equal(get('piece').color,stock.color);
  for(const old of model.parts){
    const before=G.resolvedPart(old,model),after=G.resolvedPart(get(old.id),saved);
    nearVec(before.position,after.position);nearVec(before.rotation,after.rotation);
  }
  for(const p of [get('stock'),get('piece')])assert.equal(G.activeCad(p).operations.at(-1).kind,'split');
});

test('exact branch volumes preserve explicit and density-derived mass, centroid and parallel-axis inertia',()=>{
  for(const mass of [.125,null]){
    const source={...stock,cad:uncut,mass},model={...C.defaultModel(),parts:[source]};
    const {parts}=split(model),before=G.properties(source),after=parts.map(G.properties);
    near(after[0].mass+after[1].mass,before.mass);
    near(after[0].mass/after[1].mass,caches.negative.volumeM3/caches.positive.volumeM3);
    for(const a of ['x','y','z']){
      near(after.reduce((sum,p)=>sum+p.center[a]*p.mass,0)/before.mass,before.center[a]);
      const orthogonal=['x','y','z'].filter(b=>a!==b);
      near(after.reduce((sum,p)=>sum+p.inertia[a+a]+p.mass*orthogonal.reduce((d,b)=>d+(p.center[b]-before.center[b])**2,0),0),before.inertia[a+a]);
    }
  }
});

test('serialized sketch and imported STEP halves rebuild from their original stock and common operation history',async()=>{
  const sketch={...stock,type:'sketch',sketch:[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:.8}]};
  const cad=await import('replicad'),solid=cad.makeBox([20,40,60],[60,70,70]);
  let bytes;
  try{bytes=await solid.blobSTEP().arrayBuffer();}finally{solid.delete();}
  await self.onmessage({data:{id:2,kind:'step-import',stepBytes:bytes}});
  assert.equal(response.ok,true,response.error);
  const {sizeM:size,brepText:text,volumeM3,centroidM,inertiaM2,mesh,section}=response;
  const imported={...stock,type:'brep',size,brep:{name:'stock.step',text,mirrored:false}};
  imported.cad={kind:'profile-solid',schema:2,operations:[],holes:[],
    signature:G.solidSignature(imported,[],[]),volumeM3,centroidM,inertiaM2,mesh,section};
  const prefix={kind:'split',axis:'y',atM:.008,keep:'negative'};
  for(const source of [sketch,imported]){
    const model={...C.defaultModel(),parts:[source]},branches={};
    for(const keep of ['negative','positive'])branches[keep]=await build([prefix,{kind:'split',...plane,keep}],source,[]);
    const result=G.splitPairAssembly(model,source,branches,plane,'piece');
    const saved=C.readModel(JSON.parse(JSON.stringify({...model,parts:result.parts})));
    for(const part of saved.parts){
      assert.deepEqual(part.sketch,source.sketch);
      assert.deepEqual(part.brep,source.brep);
      assert.deepEqual(part.size,source.size);
      assert.deepEqual(part.cad.operations[0],prefix);
      const rebuilt=await build(part.cad.operations,part,part.cad.holes);
      near(rebuilt.volumeM3,part.cad.volumeM3);nearVec(rebuilt.centroidM,part.cad.centroidM);
    }
  }
});

test('incoming mount and incoming face witness keep original ID on the positive side; companion is free at the resolved pose',()=>{
  const model=C.defaultModel();
  const source={...stock,rotation:vec(),mount:{surface:'fuselage',station:.4,offset:vec(-.012)}};
  model.parts=[source];
  function verify(s){
    const {primary,companion}=split(model,s);
    assert.equal(primary.cad.operations.at(-1).keep,'positive');
    assert.equal(primary.joint,s.joint);
    assert.equal(primary.mount,s.mount);
    assert.equal(companion.mount,null);assert.equal(companion.joint,null);
    nearVec(companion.position,G.resolvedPart(s,model).position);
    nearVec(companion.rotation,G.resolvedPart(s,model).rotation);
  }
  verify(source);
  const parent={...box('base'),rotation:vec()};
  const jointed={...stock,rotation:vec(),joint:{parentId:parent.id,offset:vec(-.01),
    rotation:vec(),anchor:{point:vec(0,0,.005),normal:vec(0,0,1)}}};
  model.parts=[parent,jointed];verify(jointed);
  assert.throws(()=>split(model,jointed,'piece',new Set(['base'])),/ведущую/);
  model.parts=[jointed];assert.throws(()=>split(model,jointed),/ведущую/);
});

test('guards specialized identities, capacity, duplicate IDs, incomplete branches and unrepresentable mass',()=>{
  const model={...C.defaultModel(),parts:[stock]};
  for(const fields of [{axleDrilled:true},{gearUpperSocket:true},{gearFrameWeb:'front'},{batteryTray:true},{mount:{surface:'motorRear'}}])
    assert.ok(G.splitPairIssue({...stock,...fields},model));
  assert.match(G.splitPairIssue(stock,{...model,aileronDrive:{servoId:stock.id}}),/управления/);
  assert.equal(G.splitPairIssue(stock,model),'');
  assert.throws(()=>split(model,stock,'STOCK'),/идентификатор/);
  assert.throws(()=>split(model,stock,'piece',new Set(['stock'])),/отсутствует/);
  assert.throws(()=>G.splitPairAssembly(model,stock,{negative:caches.negative},plane,'piece'),/точных тела/);
  assert.throws(()=>G.splitPairAssembly(model,stock,{...caches,positive:caches.negative},plane,'piece'),/точных тела/);
  const light={...stock,mass:.00002};assert.throws(()=>split({...model,parts:[light]}),/0,01 г/);
  model.parts.push(...Array.from({length:63},(_,i)=>box('extra-'+i)));
  assert.match(G.splitPairIssue(stock,model),/64/);
  assert.equal(split(model,stock,'piece',new Set(['extra-0'])).parts.length,64);
});

test('U cut routes two same-side faces and points to their actual meshes, freezes lost support and replays transformed fragments',async t=>{
  t.mock.method(self,'postMessage',data=>worker.onmessage({data}));
  // Exercise the public bridge and serialize requests through the real worker entry point in Node.
  let worker;
  class LocalWorker{
    constructor(){worker=this;}
    postMessage(data){queueMicrotask(()=>self.onmessage({data}));}
    terminate(){}
  }
  global.Worker=LocalWorker;
  global.document={baseURI:'http://localhost/'};
  global.location={protocol:'http:'};
  t.after(()=>{bridge.stop();delete global.Worker;delete global.document;delete global.location;});
  const source={...stock,type:'sketch',mass:.04,
    sketch:[[0,0],[1,0],[1,1],[.75,1],[.75,1/3],[.25,1/3],[.25,1],[0,1]].map(([x,y])=>({x,y})),
    attachPoints:[{id:'left-pin',position:vec(-.015,.012)},{id:'right-pin',position:vec(.015,.012)}]};
  const model={...C.defaultModel(),parts:[source]},station={axis:'y',atM:.0075};
  for(const [name,x,y] of [['base',0,-.008],['left',-.015,.012],['right',.015,.012],['seam',.015,.0075]]){
    const face=G.worldFace(source,model,vec(x,y,.005),vec(0,0,1));
    model.parts.push(G.joinFace(box(name),model,source.id,face.point,face.normal));
  }
  model.parts.push({...box('gap'),joint:{parentId:source.id,offset:vec(0,.012),rotation:vec()}});
  const {fragments}=await bridge.splitFragments(source,[],undefined,[],station,3);
  const original=JSON.stringify(model);
  let counter=0;
  const split=(m,s=source)=>G.splitFragmentsAssembly(m,s,fragments,station,()=>"new-"+(++counter));
  const assembly=split(model),saved=C.readModel(JSON.parse(JSON.stringify({...model,parts:assembly.parts})));
  assert.equal(JSON.stringify(model),original);
  assert.equal(assembly.primary.id,source.id);
  assert.equal(assembly.reparented,2);
  const find=id=>saved.parts.find(p=>p.id===id);
  for(const side of ['left','right']){
    const branch=find(find(side).joint.parentId);
    assert.equal(branch.cad.operations.at(-1).keep,'positive');
    assert.equal(Math.sign(branch.cad.centroidM.x),side==='left'?-1:1);
    assert.deepEqual(branch.attachPoints.map(p=>p.id),[side+'-pin']);
  }
  for(const id of ['base','seam'])assert.equal(find(id).joint.parentId,source.id);
  assert.equal(find('gap').supportConflict.kind,'face-lost');
  for(const part of model.parts){
    const before=G.resolvedPart(part,model),after=G.resolvedPart(find(part.id),saved);
    nearVec(before.position,after.position);nearVec(before.rotation,after.rotation);
  }
  for(const branch of [assembly.primary,...assembly.companions]){
    const p=find(branch.id);
    near(G.properties(p).mass,p.id===source.id ? .03 : .005);
    const scaled=G.scaleGroup(saved,new Set([p.id]),2).model.parts.find(part=>part.id===p.id);
    for(const transformed of [p,G.mirror(p,saved),scaled]){
      const rebuilt=await bridge.solid(transformed,[],undefined,transformed.cad.operations);
      near(rebuilt.volumeM3,transformed.cad.volumeM3);
      nearVec(rebuilt.centroidM,transformed.cad.centroidM);
    }
  }
  const tool=find(find('left').joint.parentId),blank=box('blank');
  const nestedModel={...saved,parts:[...saved.parts,blank]};
  const operand=G.solidOperand(tool,nestedModel,blank.id);
  const nested={...blank,cad:await bridge.solid(blank,[],undefined,[{kind:'intersect',tool:operand}])};
  nestedModel.parts=[nested];
  const enlarged=G.scaleGroup(nestedModel,new Set([blank.id]),2).model.parts[0];
  for(const part of [nested,G.mirror(nested,nestedModel),enlarged]){
    const rebuilt=await bridge.solid(part,[],undefined,part.cad.operations);
    near(rebuilt.volumeM3,part.cad.volumeM3);nearVec(rebuilt.centroidM,part.cad.centroidM);
  }
  // The two arms above a V-notch touch at its tip on the cut. The top-face anchor sees both arms.
  const fork={...source,attachPoints:[],sketch:[[0,0],[1,0],[1,1],[.5,.3],[0,1]].map(([x,y])=>({x,y}))};
  const forkPlane={axis:'y',atM:G.solidInput(fork,[],[]).profile[3][1]};
  const forkModel={...model,parts:[fork]},tip=vec(0,forkPlane.atM,.005);
  const face=G.worldFace(fork,forkModel,tip,vec(0,0,1));
  forkModel.parts.push(G.joinFace(box('tip'),forkModel,fork.id,face.point,face.normal));
  const forkResult=await bridge.splitFragments(fork,[],undefined,[],forkPlane,3);
  assert.equal(forkResult.fragments.length,3);
  const forkAssembly=G.splitFragmentsAssembly(forkModel,fork,forkResult.fragments,forkPlane,()=>"fork-"+(++counter));
  const lost=forkAssembly.parts.find(p=>p.id==='tip');
  assert.equal(lost.supportConflict.kind,'face-lost');
  nearVec(lost.position,G.resolvedPart(forkModel.parts[1],forkModel).position);
  assert.throws(()=>G.splitFragmentsAssembly(forkModel,{...fork,attachPoints:[{id:'tip',position:tip}]},
    forkResult.fragments,forkPlane,()=>"tip-"+(++counter)),/«tip»/);
  assert.throws(()=>split({...model,parts:[...model.parts,...Array.from({length:57},(_,i)=>box('filled-'+i))]}),/64/);
  assert.throws(()=>split(model,{...source,attachPoints:[{id:'empty',position:vec(0,.012)}]}),/empty/);
  const mounted={...source,mount:{surface:'fuselage',station:.4,offset:vec()}};
  assert.throws(()=>split({...model,parts:[mounted]},mounted),/опоры/);
  t.diagnostic(JSON.stringify({parts:[assembly.primary,...assembly.companions].map(p=>({id:p.id,grams:p.mass*1000,
    volumeMm3:p.cad.volumeM3*1e9})),left:find('left').joint.parentId,right:find('right').joint.parentId,
    missing:find('gap').supportConflict.kind,ambiguousVTip:lost.supportConflict.kind,
    nestedToolWitness:operand.body.operations.at(-1).fragmentPointM,nestedScaledVolumeMm3:enlarged.cad.volumeM3*1e9}));
});
