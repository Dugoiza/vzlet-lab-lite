const assert=require('node:assert/strict');
const {before,test}=require('node:test');
const {pathToFileURL}=require('node:url');
const {loadModules}=require('./load.cjs');
const {VZ}=loadModules(['app-planform','app-equipment-passports','app-gear-retainers','app-gear-assembly','app-part-geometry',
  'app-drive-passports','app-core','app-physics','app-render3d']);
const {core:C,gearAssembly:A,gearRetainers:R,partGeometry:G}=VZ;
const near=(actual,expected,tolerance=1e-11)=>assert.ok(Math.abs(actual-expected)<tolerance,`${actual} ≠ ${expected}`);

let result;
before(async()=>{
  global.self={location:{href:pathToFileURL(require.resolve('replicad-opencascadejs/wasm')).href},postMessage:value=>{result=value;}};
  await import('../src/app-cad-worker.mjs');
});

async function worker(part,operations,exportStep=false){
  await self.onmessage({data:{kind:'profile-solid',...G.solidInput(part,[],operations),exportStep}});
  return result;
}

async function exact(part,operations){
  const r=await worker(part,operations,true);
  assert.equal(r.ok,true,r.error);
  return {...part,cad:{schema:2,kind:'profile-solid',signature:G.solidSignature(part,[],operations),holes:[],operations,
    volumeM3:r.volumeM3,centroidM:r.centroidM,inertiaM2:r.inertiaM2,mesh:r.mesh,section:r.section}};
}

function aircraft(){
  const model=C.defaultModel();let id=0;
  model.fuselage.width=.085;
  model.prop.installed=true;
  model.prop.passportId='tmotor-at2308-1450-apc86-v1';
  return A.install(model,C.massProps(model).cgX,()=>`drill-test-${++id}`);
}

test('oblique drill removes a predictable cylindrical volume and rejects zero or missed cuts',async()=>{
  const part={id:'block',name:'Брусок',type:'box',size:{x:.04,y:.03,z:.01},position:{x:0,y:0,z:0},
    rotation:{x:0,y:0,z:0},material:'plastic',mass:null,color:'#708090'};
  const op={kind:'drill',centerM:{x:0,y:0,z:0},direction:{x:.6,y:.8,z:0},radiusM:.002,lengthM:.06};
  const r=await worker(part,[op],true);
  assert.equal(r.ok,true,r.error);
  near(r.volumeM3,.04*.03*.01-Math.PI*.002**2*.03/.8);
  assert.match(r.stepText,/CYLINDRICAL_SURFACE/);
  assert.throws(()=>G.solidInput(part,[],[{...op,direction:{x:0,y:0,z:0}}]),/направление/);
  const missed=await worker(part,[{...op,centerM:{x:0,y:0,z:.026}}]);
  assert.equal(missed.ok,false);
  assert.match(missed.error,/не удаляет материал/);
});

test('the bore uses the installed shaft and its physical exits; mirror rebuild reverses the oblique feature',async()=>{
  const original=aircraft();
  for(const {leg,axle} of A.mountedAxles(original)){
    const minimum=A.drillPlan(leg,axle,.0031,true);
    near(minimum.operations.at(-1).radiusM,.00155);
  }
  const fitting=A.mountedAxles(original)[0],{leg,axle}=fitting;
  const short={...axle,size:{...axle.size,z:.009}};
  assert.throws(()=>A.drillPlan(leg,short,.0032),/длина оси/);
  assert.throws(()=>A.drillPlan(leg,axle,.0028,true),/превышать диаметр/);
  const {part,operations,axle:fitted}=A.drillPlan(leg,short,.0032,true);
  const precise=await exact(part,operations),drill=operations.at(-1),stock=operations[0].tool;
  const extension=-leg.size.z/2-(stock.centerM.z-stock.sizeM.z/2);
  const volume=(leg.size.z+extension)*leg.size.x*leg.size.y-Math.PI*drill.radiusM**2*leg.size.y/Math.abs(drill.direction.y);
  near(G.properties(precise).volume,volume);
  near(G.properties(precise).mass,volume*G.densities.plastic);
  const model=C.readModel({...original,parts:original.parts.map(p=>p.id===leg.id?precise:p.id===axle.id?fitted:p)});
  const check=state=>A.inspect(state,C.massProps(state));
  const report=check(model);
  assert.equal(report.roll,true,JSON.stringify(report.issues));
  assert.equal(check(C.readModel(JSON.parse(JSON.stringify(model)))).roll,true);
  const moved=G.resolvedParts(model).find(p=>p.id===fitted.id),before=G.resolvedPart(axle,original);
  assert.deepEqual(moved.position,before.position);
  const mismatches=[
    {part:{...fitted,joint:{...fitted.joint,offset:{...fitted.joint.offset,x:.00045}}},id:fitted.id},
    {part:{...fitted,joint:{...fitted.joint,rotation:{...fitted.joint.rotation,x:fitted.joint.rotation.x+.08}}},id:fitted.id},
    {part:short,id:fitted.id},
    {part:{...precise,cad:undefined},id:precise.id},
  ];
  for(const {part,id} of mismatches){
    const invalid={...model,parts:model.parts.map(p=>p.id===id?part:p)};
    assert.equal(check(invalid).roll,false);
  }
  const mirror=G.mirror(precise,model),mirrored=await exact({...mirror,cad:undefined},mirror.cad.operations);
  near(mirrored.cad.operations.at(-1).direction.y,-precise.cad.operations.at(-1).direction.y);
  near(mirrored.cad.inertiaM2.yz,-precise.cad.inertiaM2.yz);
  near(mirrored.cad.volumeM3,precise.cad.volumeM3);
  const back=G.mirror(mirrored,{...model,parts:[mirrored]});
  const restored=await exact({...back,cad:undefined},back.cad.operations);
  near(restored.cad.inertiaM2.yz,precise.cad.inertiaM2.yz);
  near(restored.cad.volumeM3,precise.cad.volumeM3);
});

test('wheel retention uses the purchased parts, reports the required edits, and replaces only a missing shim',async()=>{
  const initial=aircraft(),replacement=new Map();
  for(const {leg,axle} of A.mountedAxles(initial)){
    const plan=A.drillPlan(leg,axle,.0032,true);
    replacement.set(leg.id,await exact(plan.part,plan.operations));
    replacement.set(axle.id,plan.axle);
  }
  const drilled={...initial,parts:initial.parts.map(p=>replacement.get(p.id)??p)};
  const before=JSON.stringify(drilled),mass=C.massProps(drilled);
  let sequence=0;
  const nextId=()=>`retainer-test-${++sequence}`;
  assert.throws(()=>R.plan(drilled,mass,{move:false,extend:false},nextId),/сместить колесо.*удлинить ось/);
  assert.equal(JSON.stringify(drilled),before);
  const {assembly,added}=R.plan(drilled,mass,{move:true,extend:true},nextId);
  assert.equal(added,15);
  const hardware=assembly.parts.filter(p=>p.retainerSlot);
  near(hardware.reduce((s,p)=>s+p.mass,0),.01161);
  const deltaAxles=old=>C.massProps(assembly).parts.filter(p=>assembly.parts.some(a=>a.catalogId==='gear-axle'&&'custom-'+a.id===p.id))
    .reduce((delta,p)=>delta+p.m-old.parts.find(q=>q.id===p.id).m,0);
  near(C.massProps(assembly).total-mass.total-hardware.reduce((s,p)=>s+p.mass,0),deltaAxles(mass));
  const check=m=>A.inspect(m,C.massProps(m));
  const reopened=C.readModel(JSON.parse(JSON.stringify(assembly)));
  assert.equal(check(reopened).roll,true,JSON.stringify(check(reopened).issues));
  const repeat=R.plan(reopened,C.massProps(reopened),{},nextId);
  assert.equal(JSON.stringify(repeat.assembly),JSON.stringify(reopened));
  const shim=hardware.find(p=>p.retainerSlot==='shim-out'),collar=hardware.find(p=>p.retainerSlot==='wheel-out');
  const missing={...assembly,parts:assembly.parts.filter(p=>p.id!==shim.id)};
  assert.ok(check(missing).issues.some(row=>/Шайба · снаружи/.test(row.text)));
  const repair=R.plan(missing,C.massProps(missing),{},nextId);
  assert.equal(repair.added,1);
  assert.equal(check(repair.assembly).roll,true);
  assert.ok(hardware.filter(p=>p!==shim).every(p=>repair.assembly.parts.some(r=>r.id===p.id)));
  const loose={...assembly,parts:assembly.parts.map(p=>p.id===collar.id?{...p,retainerTight:false}:p)};
  assert.ok(check(loose).issues.some(row=>/Затяните /.test(row.text)));
  const offset={...assembly,parts:assembly.parts.map(p=>p.id===collar.id?
    {...p,joint:{...p.joint,offset:{...p.joint.offset,x:.0002}}}:p)};
  assert.ok(check(offset).issues.some(row=>/Совместите ось/.test(row.text)));
});
