const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadModules } = require('./load.cjs');
const { VZ } = loadModules(['app-planform','app-equipment-passports','app-wiring','app-tail-linkage','app-ailerons',
  'app-gear-assembly','app-part-geometry','app-drive-passports','app-core','app-physics',
  'app-depth-renderer','app-render3d','app-field-ground','app-field-airframe','app-field-sweep','app-uch-dere-physics','app-field-control-model']);
const { uchDerePhysics:F, physics:P, fieldControlModel } = VZ;
const ground = { at:()=>0, contains:()=>true, course:{start:{x:0,y:0},target:{x:10,y:0},headingDegrees:0} };
const weather={speed:0,bearing:37,gust:0};
const schedule=axis=>({model:F.jamModel,axis,tick:193});
const arm=(model,jam)=>F.createRun(model,ground,'air',18,10,undefined,undefined,undefined,jam);
const axisState=(frame,axis)=>axis==='roll'?frame.ailerons:frame.linkages[axis];

test('paired runs feed identical commands, freeze the reached shaft and diverge in force and trajectory',()=>{
  const model=fieldControlModel.make();
  assert.deepEqual(F.availableJams(model),['pitch','yaw','roll']);
  for(const [axis,forcePart] of [['pitch','htail'],['yaw','vtail'],['roll','wingL']]){
    const jar=schedule(axis),records=[];
    const [free,stuck]=F.comparison(model,model,ground,weather,18,r=>records.push(r),jar);
    const [a,b]=records.map(r=>F.validateRecording(JSON.parse(JSON.stringify(r))));
    assert.deepEqual(a.model,b.model);assert.deepEqual(a.inputs,b.inputs);
    const event=b.events.find(row=>row.type==='jam');
    assert.equal(event.tick,jar.tick);assert.equal(event.axis,axis);
    assert.ok(Math.abs(event.shaftDeg)>2);
    assert.deepEqual(b.frames.find(f=>f.tick===192),a.frames.find(f=>f.tick===192));
    const captured=b.frames.find(f=>f.tick===193);
    const immediately=b.frames.find(f=>f.tick===194);
    assert.equal(axisState(captured,axis).command,.32);
    assert.equal(axisState(immediately,axis).command,-.32);
    assert.equal(axisState(captured,axis).shaftDeg,event.shaftDeg);
    assert.equal(captured.jam,undefined);
    assert.equal(immediately.jam.shaftDeg,event.shaftDeg);
    for(const f of b.frames.filter(f=>f.jam))assert.equal(axisState(f,axis).shaftDeg,event.shaftDeg);
    const healthy=a.frames.find(f=>f.tick===288),failed=b.frames.find(f=>f.tick===288);
    assert.equal(Math.sign(axisState(healthy,axis).shaftDeg),-Math.sign(axisState(failed,axis).shaftDeg));
    assert.ok(Math.abs(healthy.loads.controls[forcePart]-failed.loads.controls[forcePart])>.025);
    assert.ok(P.len(P.sub(free.state.pos,stuck.state.pos))>.05);
    if(axis==='yaw')assert.ok(Math.abs(P.qToEuler(free.state.q).yaw-P.qToEuler(stuck.state.q).yaw)>.09);
    assert.equal(F.recalculate(a,ground),true);assert.equal(F.recalculate(b,ground),true);
  }
});

test('a manual elevator lock keeps the actual hinge and rod pose while rudder still responds',()=>{
  const model=fieldControlModel.make(),spec=schedule('pitch'),flat={...ground,version:'uch-dere-surface/2',trianglesIn:()=>[]};
  const run=F.createRun(model,flat,'air',18,10,undefined,undefined,undefined,spec);
  assert.ok(run.airframe.pieces.some(piece=>piece.axis==='pitch'));
  const launch={start:'air',altitude:18,speed:10,limit:3,mode:'free'};
  const record=F.startRecording(run,launch);
  const advance=controls=>F.recordStep(record,run,{...F.neutral,...controls},weather);
  while(record.ticks<spec.tick)advance({pitch:.55});
  const group=run.airframe.pieces.find(piece=>piece.axis==='pitch');
  const pose=()=>VZ.fieldAirframe.worldPoints(run.airframe,group,P.v3(0,0,0),P.qIdentity(),run.actuation,run.ailerons);
  const rod=run.airframe.rods.get('custom-rod-pitch');
  const held=pose(),rodHeld=VZ.fieldAirframe.rodMotion(rod,run.actuation,run.ailerons);
  for(let i=0;i<70;i++)advance({pitch:-.55,yaw:.42});
  assert.equal(run.jam.axis,'pitch');assert.equal(run.actuation.pitch.command,-.55);
  assert.deepEqual(held,pose());
  assert.deepEqual(rodHeld,VZ.fieldAirframe.rodMotion(rod,run.actuation,run.ailerons));
  assert.ok(Math.abs(run.actuation.yaw.surfaceDeg)>5);
  assert.ok(Math.abs(run.info.controlLoads.vtail)>.02);
  F.finishRecording(record,run);
  const changed=JSON.parse(JSON.stringify(record));
  assert.equal(F.recalculate(F.validateRecording(changed),flat),true);
  changed.frames.at(-1).linkages.pitch.surfaceDeg+=.2;
  assert.throws(()=>F.validateRecording(changed));
});

test('absent or unpowered actuators cannot be armed and an early stop has no fault event',()=>{
  const model=fieldControlModel.make();
  model.wiring.open.push('pitch');
  assert.deepEqual(F.availableJams(model),['yaw','roll']);
  assert.throws(()=>arm(model,schedule('pitch')),/рабочий/);
  assert.throws(()=>arm(VZ.core.defaultModel(),schedule('pitch')),/рабочий/);
  const run=arm(model,schedule('roll'));
  const record=F.startRecording(run,{start:'air',altitude:18,speed:10,limit:null});
  while(record.ticks<193)F.recordStep(record,run,F.neutral,weather);
  F.finishRecording(record,run);
  assert.equal(record.result,'stopped');
  assert.equal(record.events.some(e=>e.type==='jam'),false);
  assert.equal(F.recalculate(F.validateRecording(record),ground),true);
});
