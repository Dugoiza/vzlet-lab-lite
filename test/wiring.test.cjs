const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadModules}=require('./load.cjs');
const {VZ}=loadModules(['app-planform','app-equipment-passports','app-wiring','app-wiring-routing','app-tail-linkage',
  'app-part-geometry','app-drive-passports','app-core','app-physics','app-render3d','app-uch-dere-physics']);
const {core:C,partGeometry:G,tailLinkage:L,wiring:W,wiringRouting:R,uchDerePhysics:F}=VZ;
const still={speed:0,bearing:0,gust:0};
const ground={at:()=>0,contains:()=>true,course:{start:{x:0,y:0},target:{x:10,y:0},headingDegrees:0}};
const controls={roll:1,pitch:1,yaw:1,throttle:1};

function specimen(){
  const m=C.defaultModel();
  Object.assign(m.fuselage,{length:.62,width:.087,height:.095,tailStation:.521});
  Object.assign(m.tail,{installed:true,hSpan:.267,hChord:.081,vHeight:.099,vChord:.081,mountZ:.012,hIncidence:0});
  Object.assign(m.prop,{installed:true,passportId:'tmotor-at2308-1450-apc86-v1'});
  const part=(kind,id,x)=>({...G.preset(kind,m,id),mount:null,position:{x,y:0,z:0}});
  m.parts=[part('tattu-850-3s-xt30-v1','battery',.17),part('skywalker-30a-v2-mini-v1','esc',.102),
    part('flysky-fs-ia6b-v1','radio',.31),...['roll','pitch','yaw'].map((axis,i)=>part('hitec-hs55-v1','servo-'+axis,[.35,.398,.43][i]))];
  const install=(model,axis)=>L.install(model,axis,{servoId:'servo-'+axis,armM:.0105,hornM:.012,travelDeg:20},()=>`rod-${axis}`);
  const model=install(install(m,'pitch'),'yaw');
  model.wiring={schema:1,batteryId:'battery',escId:'esc',receiverId:'radio',throttleChannel:3,
    channels:{roll:{partId:'servo-roll',channel:1},pitch:{partId:'servo-pitch',channel:2},yaw:{partId:'servo-yaw',channel:4}},open:[]};
  return C.readModel(model);
}
const disconnected=(model,...open)=>C.readModel({...model,wiring:{...model.wiring,open}});

test('channel assignments reject duplicates and range errors while removed devices leave legible faults',()=>{
  const model=specimen(),patch=edit=>C.readModel({...model,wiring:{...model.wiring,...edit}});
  assert.throws(()=>patch({throttleChannel:4}),/один канал/);
  assert.throws(()=>patch({throttleChannel:7}),/CH1–CH6/);
  assert.throws(()=>patch({open:['other']}),/схема проводки/);
  assert.throws(()=>patch({channels:{...model.wiring.channels,roll:{partId:'servo-yaw',channel:1}}}),/только один раз/);
  assert.deepEqual(W.inspect(model).free,[5,6]);
  assert.deepEqual(W.inspect(model).links.map(row=>row.state),Array(6).fill('ready'));
  const removed=C.readModel({...model,parts:model.parts.filter(p=>p.id!=='servo-pitch')});
  assert.equal(W.inspect(removed).links.find(p=>p.key==='pitch').state,'missing');
  assert.equal(W.inspect(removed).power.channels.pitch,false);
  assert.equal(W.inspect(removed).power.motor,true);
});

test('routed cable endpoints follow moved equipment and reject a route outside the fuselage',()=>{
  const model=specimen(),leg=(m,key)=>R.routes(m).find(row=>row.key===key);
  const bec=leg(model,'bec');
  assert.equal(bec.status,'routed');
  assert.ok(bec.lengthM>.20);
  const part=model.parts.find(p=>p.id==='radio');
  const move=(position,rotation=part.rotation)=>({...model,parts:model.parts.map(p=>p===part?{...p,position,rotation}:p)});
  const changed=leg(move({...part.position,z:.003},{...part.rotation,x:Math.PI/4}),'bec');
  assert.notDeepEqual(changed.points.at(-1),bec.points.at(-1));
  assert.ok(Math.abs(changed.points.at(-1).z-bec.points.at(-1).z)>.002);
  const outside=leg(move({...part.position,y:.09}),'bec');
  assert.equal(outside.status,'review');
  assert.equal(outside.lengthM,null);
  assert.equal(leg(disconnected(model,'bec'),'bec').state,'open');
});

test('BEC, power phases and a single servo cable have distinct consequences for flight',()=>{
  const model=specimen();
  const run=(m,input=controls)=>{
    const r=F.createRun(m,ground,'air',18,10);
    for(let i=0;i<28;i++)F.stepRun(r,input,still);
    return r;
  };
  const ready=run(model),noMotor=run(disconnected(model,'motor')),noPower=run(disconnected(model,'bec'));
  assert.ok(ready.info.thrust>0&&ready.info.controlLoads.htail<0&&ready.info.controlLoads.vtail>0);
  assert.equal(noMotor.info.thrust,0);
  assert.equal(noMotor.wiring.receiver,true);
  assert.ok(noMotor.info.controlLoads.htail<0&&noMotor.info.controlLoads.vtail>0);
  assert.equal(noPower.wiring.battery,true);assert.equal(noPower.wiring.receiver,false);
  assert.equal(noPower.info.thrust,0);
  assert.ok(Object.values(noPower.info.controlLoads).every(load=>load===0));
  assert.deepEqual(noPower.state,run(disconnected(model,'bec'),F.neutral).state);
  const noPitch=run(disconnected(model,'pitch'));
  assert.equal(noPitch.actuation.pitch.command,1);
  assert.equal(noPitch.actuation.pitch.status,'fault');
  assert.equal(noPitch.info.controlLoads.htail,0);
  assert.ok(noPitch.info.thrust>0&&noPitch.info.controlLoads.vtail>0);
  const withoutLinks=C.readModel({...model,tail:{...model.tail,linkages:undefined},parts:model.parts.filter(p=>!p.controlRod)});
  assert.equal(run(withoutLinks).info.controlLoads.htail,0);
  assert.equal(run(withoutLinks).info.controlLoads.vtail,0);
});

test('wiring and physical loads reproduce from a saved model while prior engines keep their original behavior',()=>{
  const model=disconnected(specimen(),'motor'),launch={start:'air',altitude:18,speed:10,limit:null};
  const record=(m,engine)=>{
    const run=F.createRun(m,ground,launch.start,launch.altitude,launch.speed,engine);
    const row=F.startRecording(run,launch);
    for(let n=0;n<100;n++)F.recordStep(row,run,n<80?controls:F.neutral,still);
    F.finishRecording(row,run);
    return F.validateRecording(JSON.parse(JSON.stringify(row)));
  };
  const wired=record(model),legacy=record(model,'vzlet-uch-dere/3-linkage');
  assert.equal(wired.engine,'vzlet-uch-dere/4-wiring');
  assert.equal(wired.frames[1].wiring.motor,false);
  assert.equal(wired.frames[1].loads.thrust,0);
  assert.equal(wired.inputs[0].controls.throttle,1);
  assert.equal(legacy.frames[1].wiring,undefined);
  assert.ok(legacy.frames[1].loads.thrust>0);
  for(const row of [wired,legacy])assert.equal(F.recalculate(row,ground),true);
  wired.frames[1].wiring.motor=true;
  assert.throws(()=>F.validateRecording(wired),/Повреждена запись/);
});
