const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadModules}=require('./load.cjs');
const {VZ}=loadModules(['app-planform','app-equipment-passports','app-tail-linkage','app-part-geometry',
  'app-drive-passports','app-core','app-physics','app-render3d','app-uch-dere-physics']);
const {core:C,physics:P,partGeometry:G,tailLinkage:L,uchDerePhysics:F}=VZ;
const still={speed:0,bearing:0,gust:0};
const flat={at:()=>0,contains:()=>true,course:{start:{x:0,y:0},target:{x:10,y:0},headingDegrees:0}};
const neutral={pitch:0,yaw:0,roll:0,throttle:0};

function specimen(){
  const m=C.defaultModel();
  Object.assign(m.fuselage,{length:.62,width:.087,height:.095,tailStation:.521});
  Object.assign(m.tail,{installed:true,hSpan:.267,hChord:.081,vHeight:.099,vChord:.081,mountZ:.012,hIncidence:0});
  const servo=(id,x)=>({...G.preset('hitec-hs55-v1',m,id),mount:null,position:{x,y:0,z:0}});
  m.parts=[servo('servo-pitch',.398),servo('servo-yaw',.43)];
  const install=(model,axis)=>L.install(model,axis,{servoId:'servo-'+axis,armM:.0105,hornM:.012,travelDeg:20},()=>`rod-${axis}`);
  return install(install(m,'pitch'),'yaw');
}

function steps(model,controls,engine){
  const run=F.createRun(model,flat,'air',18,10,engine);
  for(let i=0;i<24;i++)F.stepRun(run,{...neutral,...controls},still);
  return run;
}

test('pitch and yaw angles drive aerodynamic moments and follow the servo transit rate',()=>{
  const model=specimen();
  const one=F.createRun(model,flat,'air',18,10);
  F.stepRun(one,{...neutral,pitch:1,yaw:1},still);
  assert.ok(Math.abs(one.actuation.pitch.shaftDeg+60/.17/240)<1e-9);
  const base=steps(model,{}),commanded=steps(model,{pitch:1,yaw:1});
  assert.equal(commanded.actuation.pitch.shaftDeg,-20);
  assert.ok(commanded.actuation.pitch.surfaceDeg<-15);
  assert.ok(commanded.info.controlLoads.htail<0);
  assert.ok(commanded.info.controlLoads.vtail>0);
  assert.ok(P.qToEuler(commanded.state.q).pitch>P.qToEuler(base.state.q).pitch);
  assert.ok(P.qToEuler(commanded.state.q).yaw>P.qToEuler(base.state.q).yaw);
  const reversed=steps(model,{pitch:-1,yaw:-1});
  assert.ok(reversed.info.controlLoads.htail>0&&reversed.info.controlLoads.vtail<0);
  const stationary=F.createRun(model,flat,'air',18,0);
  F.stepRun(stationary,{...neutral,pitch:1,yaw:1},still);
  assert.ok(stationary.actuation.pitch.surfaceDeg<0&&stationary.actuation.yaw.surfaceDeg<0);
  assert.equal(stationary.info.controlLoads.htail,0);assert.equal(stationary.info.controlLoads.vtail,0);
});

test('a broken linkage grants no pitch or yaw response to pilot demand',()=>{
  const built=specimen(),broken={...built,parts:built.parts.filter(p=>!p.controlRod)};
  const baseline=steps(broken,{}),full=steps(broken,{pitch:1,yaw:-1});
  assert.deepEqual(full.state,baseline.state);
  assert.equal(full.actuation.pitch.status,'fault');assert.equal(full.actuation.yaw.status,'fault');
  assert.equal(full.actuation.pitch.command,1);assert.equal(full.actuation.yaw.command,-1);
  assert.equal(full.info.controlLoads.htail,0);assert.equal(full.info.controlLoads.vtail,0);
});

test('new recordings carry actuation samples while legacy records with the same linked assembly use their original engine',()=>{
  const m=specimen(),launch={start:'air',altitude:18,speed:10,limit:null};
  const record=engine=>{
    const run=F.createRun(m,flat,'air',18,10,engine),row=F.startRecording(run,launch);
    for(let n=0;n<100;n++)F.recordStep(row,run,{...neutral,pitch:n<60?.8:0,yaw:n<35?.6:0},still);
    F.finishRecording(row,run);
    return F.validateRecording(JSON.parse(JSON.stringify(row)));
  };
  const legacy=record('vzlet-uch-dere/1'),linked=record();
  assert.equal(linked.engine,'vzlet-uch-dere/3-linkage');
  assert.equal(legacy.frames[1].linkages,undefined);
  assert.ok(linked.frames[1].linkages.pitch.surfaceDeg<-5);
  assert.notDeepEqual(legacy.frames[1].q,linked.frames[1].q);
  assert.equal(F.recalculate(legacy,flat),true);assert.equal(F.recalculate(linked,flat),true);
  const tampered=JSON.parse(JSON.stringify(linked));
  tampered.frames[1].linkages.pitch.surfaceDeg=50;
  assert.throws(()=>F.validateRecording(tampered),/Повреждена запись/);
});
