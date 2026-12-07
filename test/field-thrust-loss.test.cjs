const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadModules}=require('./load.cjs');
const {VZ}=loadModules(['app-planform','app-equipment-passports','app-wiring','app-tail-linkage','app-ailerons',
  'app-gear-assembly','app-part-geometry','app-drive-passports','app-core','app-physics',
  'app-render3d','app-uch-dere-physics','app-field-control-model']);
const {uchDerePhysics:F,core:C,physics:P}=VZ;
const ground={at:()=>0,contains:()=>true,course:{start:{x:0,y:0},target:{x:10,y:0},headingDegrees:0}};
const weather={speed:0,bearing:0,gust:0};
const spec=(delayTicks,remaining=0)=>({model:F.thrustLossModel,delayTicks,remaining});
const launch=(start,altitude=18)=>({start,altitude,speed:10,limit:null});
const arm=(model,start,failure,jam,altitude=18)=>F.createRun(model,ground,start,altitude,10,undefined,undefined,undefined,jam,failure);
const full={...F.neutral,throttle:1};
function replay(record){
  const reopened=F.validateRecording(JSON.parse(JSON.stringify(record)));
  assert.equal(F.recalculate(reopened,ground),true);
}

test('U-83 identical full throttle at 3 s, cutoff leaves a descending glide with less mechanical energy',t=>{
  const model=VZ.fieldControlModel.make(),records=[],failure=spec(720);
  const [a,b]=F.thrustComparison(model,ground,weather,18,r=>records.push(r),failure);
  const [normal,cut]=records;
  assert.deepEqual(normal.inputs,cut.inputs);
  assert.deepEqual(normal.model,cut.model);
  assert.deepEqual(normal.inputs,[{tick:0,controls:full,weather}]);
  assert.equal(normal.launch.thrustLoss,undefined);
  assert.deepEqual(cut.launch.thrustLoss,failure);
  assert.deepEqual(cut.frames.filter(f=>f.tick<=720),normal.frames.filter(f=>f.tick<=720));
  assert.deepEqual(cut.events.filter(e=>e.type==='thrust-loss'),[{type:'thrust-loss',tick:720,remaining:0}]);
  assert.equal(normal.frames.at(-1).loads.thrust,C.propThrust(model.prop,1));
  assert.equal(cut.frames.find(f=>f.tick===721).loads.thrust,0);
  assert.equal(b.commandedThrottle,1);
  assert.ok(b.state.vel.z<0&&P.len(b.state.vel)>0);
  assert.equal(b.result,'time');assert.equal(a.result,'time');
  assert.equal(normal.ticks,cut.ticks);
  const energy=run=>run.mass.total*(C.G0*run.state.pos.z+P.len(run.state.vel)**2/2);
  assert.ok(energy(b)<energy(a));assert.ok(b.state.pos.z<a.state.pos.z);
  t.diagnostic(JSON.stringify({ticks:cut.ticks,cutAtSeconds:3,normalEnergyJ:energy(a),cutEnergyJ:energy(b),cutVerticalSpeedMps:b.state.vel.z}));
  records.forEach(replay);
  const free=F.thrustComparison(model,ground,weather,18,undefined,failure);
  assert.deepEqual(free.map(r=>r.state),[a.state,b.state]);
});

test('passport loss scales calculated force and moment, rudder remains live, concurrent jam holds only elevator',()=>{
  const m=VZ.fieldControlModel.make(),cut=spec(97,.35),jam={model:F.jamModel,axis:'pitch',tick:97};
  const r=arm(m,'air',cut,jam),normal=arm(m,'air',undefined,jam),rec=F.startRecording(r,launch('air'));
  const controls={...full,throttle:.86,pitch:.25};
  while(rec.ticks<98){
    F.recordStep(rec,r,controls,weather);
    F.stepRun(normal,controls,weather);
  }
  const thrust=C.propThrust(m.prop,controls.throttle)*cut.remaining;
  assert.notEqual(thrust,C.propThrust(m.prop,controls.throttle*cut.remaining));
  assert.equal(r.info.thrust,thrust);assert.equal(r.commandedThrottle,.86);
  assert.notDeepEqual(r.state.omega,normal.state.omega);
  assert.equal(rec.frames.filter(f=>f.tick===97).length,1);
  assert.equal(rec.frames.find(f=>f.tick===97).thrustLoss,undefined);
  assert.deepEqual(rec.frames.find(f=>f.tick===98).thrustLoss,{tick:97,remaining:.35});
  const held=r.actuation.pitch.shaftDeg;
  for(let i=0;i<70;i++)F.recordStep(rec,r,{...full,yaw:.6,pitch:-.5},weather);
  assert.equal(r.actuation.pitch.shaftDeg,held);
  assert.ok(Math.abs(r.actuation.yaw.surfaceDeg)>5&&Math.abs(r.info.controlLoads.vtail)>.02);
  F.finishRecording(rec,r);replay(rec);
  for(const tamper of [r=>r.events.find(e=>e.type==='thrust-loss').tick++,
    r=>delete r.frames.at(-1).thrustLoss,r=>r.frames.find(f=>f.tick===98).loads.thrust++,
    r=>r.frames.splice(r.frames.findIndex(f=>f.tick===97),1),r=>delete r.launch.thrustLoss]){
    const copy=structuredClone(rec);tamper(copy);assert.throws(()=>F.validateRecording(copy));
  }
});

test('runway timer starts at liftoff; a short hand flight and a landing before activation have no event',()=>{
  const m=C.defaultModel();Object.assign(m.prop,{installed:true,maxThrust:4});m.gear.installed=true;
  const failure=spec(48),run=arm(m,'roll',failure),rec=F.startRecording(run,launch('roll'));
  while(!run.result&&rec.ticks<1000&&!run.thrustLoss)F.recordStep(rec,run,{...full,pitch:.7},weather);
  const takeoff=rec.events.find(e=>e.type==='air');
  assert.ok(takeoff.tick>failure.delayTicks);assert.equal(run.thrustLoss.tick,takeoff.tick+48);
  F.finishRecording(rec,run);replay(rec);
  for(const n of [48,49]){
    const hand=arm(m,'hand',failure),record=F.startRecording(hand,launch('hand'));
    for(let i=0;i<n;i++)F.recordStep(record,hand,full,weather);
    assert.equal(record.events.some(e=>e.type==='thrust-loss'),n===49);
    F.finishRecording(record,hand);replay(record);
  }
  const landing=arm(m,'air',failure,undefined,.01);
  const record=F.startRecording(landing,launch('air',.01));
  while(record.ticks<300&&!landing.result)F.recordStep(record,landing,F.neutral,weather);
  assert.ok(record.events.some(e=>e.phase==='braking'));
  assert.ok(record.ticks>48);assert.equal(landing.thrustLoss,null);
  F.finishRecording(record,landing);replay(record);
});

test('requires powered installed drive, validates schedule boundaries, and leaves legacy runs free of fault metadata',()=>{
  const m=C.defaultModel();
  assert.equal(F.canLoseThrust(m),false);
  Object.assign(m.prop,{installed:true,maxThrust:0});assert.equal(F.canLoseThrust(m),false);
  m.prop.maxThrust=1;assert.equal(F.canLoseThrust(m),true);
  for(const bad of [spec(47),spec(49.5),spec(4801),spec(48,1),spec(48,-.1),spec(48,NaN),{...spec(48),model:'other'}])
    assert.throws(()=>arm(m,'air',bad));
  assert.deepEqual(arm(m,'air',spec(4800,.99)).thrustLossSpec,spec(4800,.99));
  const wired=VZ.fieldControlModel.make();wired.wiring.open.push('motor');
  assert.equal(F.canLoseThrust(wired),false);assert.throws(()=>arm(wired,'air',spec(48)));
  const r=arm(m,'air'),rec=F.startRecording(r,launch('air'));
  for(let i=0;i<51;i++)F.recordStep(rec,r,full,weather);
  F.finishRecording(rec,r);
  assert.equal(Object.hasOwn(rec.launch,'thrustLoss'),false);
  assert.ok(rec.frames.every(f=>!Object.hasOwn(f,'thrustLoss')));
  replay(rec);
});
