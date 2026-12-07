const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const {loadModules}=require('./load.cjs');
const {VZ}=loadModules(['app-planform','app-gear-retainers','app-gear-assembly','app-part-geometry','app-core','app-physics','app-render3d']);
const G=VZ.partGeometry, C=VZ.core;
const v=(x=0,y=0,z=0)=>({x,y,z});
const box={id:'blank',name:'Blank',type:'box',size:v(.04,.03,.005),position:v(),rotation:v(),mass:null,material:'plastic',color:'#446655'};
const near=(actual,expected,tolerance)=>assert.ok(Math.abs(actual-expected)<tolerance,actual+' vs '+expected);

test('catalogue snapshots retain actual cross sections, installed poses and function assignments',()=>{
  const model=C.defaultModel();
  const target={...box,position:v(.1,-.03,.02),rotation:v(.2,.4,.3)};
  model.parts=[target];
  function snapshot(id){
    const source=G.preset(id,model,'source');
    if(id==='gear-hub')source.gearBoreM=.005;
    assert.equal(G.canBuildSolid(source),false,id);
    assert.equal(G.canUseSolidOperand(source),true,id);
    assert.equal(G.canConsumeSolidOperand(source,model),true,id);
    const tool=G.solidOperand(source,model,target.id),detached=G.detached(source,model);
    assert.deepEqual(tool,G.solidOperand(detached,model,target.id));
    G.solidInput(target,[],[{kind:'subtract',tool}]);
    return {source,body:tool.body};
  }
  for(const id of ['gear-hub','gear-tire','gear-shim-624303065','gear-axle','frame']){
    const {source,body}=snapshot(id),{x,y,z}=source.size;
    assert.deepEqual(body.ellipse.outerM,[x/2,y/2]);
    assert.equal(body.thicknessM,z);
    const bore=VZ.gearAssembly.bore(source);
    assert.deepEqual(body.ellipse.innerM,id==='frame'?[.78*x/2,.78*y/2]:bore?[bore/2,bore/2]:undefined);
  }
  assert.equal(snapshot('gear-leg').body.profile.length,4);
  for(const id of ['wheel-left','gear-collar-623003006','spar-left','propeller']){
    const source=G.preset(id,model,'denied');
    assert.equal(G.canUseSolidOperand(source),false);
    assert.throws(()=>G.solidOperand(source,model,target.id));
  }
  let seq=0;
  const installed=VZ.gearAssembly.install(model,.18,()=>'gear-'+(++seq));
  for(const part of installed.parts.filter(VZ.gearAssembly.isPart)){
    assert.equal(G.canConsumeSolidOperand(part,installed),false);
    assert.equal(G.canUseSolidOperand(part),true);
  }
  const rod={...box,type:'cylinder',id:'rod'};
  assert.equal(G.canConsumeSolidOperand(rod,{...model,tail:{linkages:{yaw:{rodId:'rod'}}}}),false);
  assert.equal(G.canConsumeSolidOperand(rod,{...model,aileronDrive:{rods:{left:'rod',right:'other'}}}),false);
  assert.equal(G.canConsumeSolidOperand(rod,model),true);
});

test('ellipse validation rejects malformed nested solids while preserving the old box recipe',()=>{
  const model={parts:[box]},source={...box,type:'cylinder',id:'source'};
  const tool=G.solidOperand(source,model,box.id);
  assert.deepEqual(tool.body.ellipse,{outerM:[.02,.015]});
  const check=body=>G.solidInput(box,[],[{kind:'intersect',tool:{...tool,body}}]);
  for(const ellipse of [null,{outerM:[0,.01]},{outerM:[.01,1.1]},{outerM:[.01,.02],innerM:[.009,.02]},
    {outerM:[NaN,.02]},{outerM:[.01,.02],innerM:[.0004,.001]}])assert.throws(()=>check({...tool.body,ellipse}));
  for(const extra of [{holes:[{x:0,y:0,radiusM:.001}]},{operations:[{kind:'split'}]},{profile:[[0,0]]},{thicknessM:.00009}])
    assert.throws(()=>check({...tool.body,...extra}));
  assert.deepEqual(G.solidOperand({...box,id:'other'},model,box.id).body,{
    profile:[[-.02,-.015],[.02,-.015],[.02,.015],[-.02,.015]],thicknessM:.005,holes:[],operations:[]});
});

test('real CAD bridge retains annulus openings, independent copies and precise rib bores through Boolean operations',async t=>{
  const scope={VZ:{partGeometry:G},URL,setTimeout,clearTimeout,document:{baseURI:'http://localhost/'},location:{protocol:'http:'}};
  let transport;
  scope.Worker=class {
    constructor(){transport=this}
    postMessage(data){const copy=structuredClone(data);queueMicrotask(()=>self.onmessage({data:copy}));}
    terminate(){}
  };
  const previousSelf=global.self;
  global.self={location:{href:pathToFileURL(require.resolve('replicad-opencascadejs/wasm')).href},
    postMessage:data=>transport.onmessage({data})};
  t.after(()=>{if(previousSelf===undefined)delete global.self;else global.self=previousSelf;});
  await import('../src/app-cad-worker.mjs');
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/app-cad-bridge.js'),'utf8'),scope);
  const bridge=scope.VZ.cadBridge, model=C.defaultModel();
  const hub=VZ.gearAssembly.base('gear-hub','hub');
  hub.gearBoreM=.005;hub.size.y=.018;hub.position=v(.003,.002,0);
  model.parts=[box,hub];
  const tool=G.solidOperand(hub,model,box.id);
  const cut={kind:'intersect',tool},original=JSON.parse(JSON.stringify(cut));
  const pending=bridge.solid(box,[],undefined,[cut]);
  tool.body.ellipse.outerM[0]=.4;tool.body.ellipse.innerM[0]=.2;
  const cad=await pending;
  const reopened=C.readModel(JSON.parse(JSON.stringify({...model,parts:[{...box,cad}]})));
  const saved=reopened.parts[0],volume=Math.PI*(.0105*.009-.0025**2)*box.size.z;
  assert.deepEqual(G.activeCad(saved).operations,[original]);
  near(cad.volumeM3,volume,volume*2e-6);
  const changed=structuredClone(original);
  changed.tool.body.ellipse.innerM[0]*=1.2;
  assert.equal(G.activeCad({...saved,cad:{...cad,operations:[changed]}}),null);
  const oldBox={kind:'subtract',tool:{sizeM:v(.002,.002,.01),centerM:v(.015,0,0)}};
  const united=await bridge.solid(box,[],undefined,[{...original,kind:'union'},oldBox]);
  const expected=box.size.x*box.size.y*box.size.z+volume*(hub.size.z/box.size.z-1)-.002**2*box.size.z;
  near(united.volumeM3,expected,expected*2e-6);
  const oversized={...united,volumeM3:.0001};
  assert.throws(()=>G.validate([{...box,cad:oversized}]),/CAD-геометрия/);
  const mirrored=G.mirror(saved,reopened),scaled=G.scaleGroup(reopened,new Set([saved.id]),2).model.parts[0];
  for(const [item,factor,sign] of [[mirrored,1,-1],[scaled,2,1]]){
    const rebuilt=await bridge.solid(item,[],undefined,item.cad.operations);
    near(rebuilt.volumeM3,volume*factor**3,1e-11);
    near(rebuilt.centroidM.y,sign*hub.position.y*factor,1e-8);
  }
  for(const side of ['left','right']){
    const rib=G.preset('rib-'+side,model,'rib-'+side);
    const target={...box,size:v(.5,.5,.5),position:{...G.resolvedPart(rib,model).position},rotation:{...rib.rotation}};
    model.parts=[target,rib];
    const plain=G.solidOperand(rib,model,target.id);
    assert.equal(plain.body.holes.length,0);
    rib.cad=(await bridge.rib(rib,.002,undefined,{preserve:true})).cad;
    const precise=G.solidOperand(rib,model,target.id);
    assert.equal(precise.body.holes[0].radiusM,.002);
    const result=await bridge.solid(target,[],undefined,[{kind:'intersect',tool:precise}]);
    near(result.volumeM3,rib.cad.volumeM3,1e-12);
    for(const axis of ['x','y','z'])near(result.centroidM[axis],rib.cad.centroidM[axis],1e-9);
  }
});
