const {test}=require("node:test");
const assert=require("node:assert/strict");
const {loadModules}=require("./load.cjs");
const {VZ}=loadModules(["app-planform","app-equipment-passports","app-wiring","app-tail-linkage","app-ailerons",
  "app-part-geometry","app-drive-passports","app-core","app-physics","app-render3d","app-uch-dere-physics"]);
const {core:C,partGeometry:G,ailerons:A,uchDerePhysics:F}=VZ;
const flat={at:()=>0,contains:()=>true,course:{start:{x:0,y:0},target:{x:10,y:0},headingDegrees:0}};
const still={speed:0,bearing:0,gust:0};
const launch={start:"air",altitude:18,speed:10,limit:null};

function specimen(){
  const model=C.defaultModel();
  Object.assign(model.fuselage,{width:.087,height:.095,wingStation:.18});
  Object.assign(model.wing,{span:.8334,rootChord:.172,tipChord:.089,sweep:C.D2R,dihedral:2*C.D2R,mountZ:.0418,airfoil:"cambered"});
  const part=(kind,id,x)=>({...G.preset(kind,model,id),mount:null,position:{x,y:0,z:0}});
  model.parts=[part("hitec-hs55-v1","servo-roll",.35),part("tattu-850-3s-xt30-v1","battery",.17),
    part("skywalker-30a-v2-mini-v1","esc",.102),part("flysky-fs-ia6b-v1","radio",.31)];
  model.wiring={schema:1,batteryId:"battery",escId:"esc",receiverId:"radio",throttleChannel:3,
    channels:{roll:{partId:"servo-roll",channel:5}},open:[]};
  let count=0;
  return C.readModel(A.install(model,{...A.defaults,servoId:"servo-roll"},()=>"rod-"+(++count)));
}

function step(model,roll,speed=10,engine){
  const run=F.createRun(model,flat,"air",18,speed,engine);
  F.stepRun(run,{...F.neutral,roll},still);
  return run;
}

test("local strip loads reverse with pilot roll, change body roll, and vanish without airflow",()=>{
  const model=specimen();
  const idle=step(model,0),right=step(model,1),left=step(model,-1),stationary=step(model,1,0);
  assert.equal(right.engine,"vzlet-uch-dere/5-ailerons");
  assert.ok(Math.abs(right.ailerons.shaftDeg+60/.17/240)<1e-12);
  assert.deepEqual(idle.info,step(model,0,10,"vzlet-uch-dere/4-wiring").info);
  for(const run of [right,left]){
    const sign=run===right?1:-1;
    const {wingL,wingR,upperWingL,upperWingR}=run.info.controlLoads;
    assert.equal(run.ailerons.left.status,"ready");
    assert.equal(run.ailerons.right.status,"ready");
    assert.ok(wingL*sign>0&&wingR*sign<0);
    assert.ok((run.state.omega.x-idle.state.omega.x)*sign<0);
    assert.equal(upperWingL,0);assert.equal(upperWingR,0);
  }
  assert.equal(stationary.info.controlLoads.wingL,0);
  assert.equal(stationary.info.controlLoads.wingR,0);
});

test("a missing side rod isolates its load, while an open or wrongly routed channel loses both",()=>{
  const model=specimen();
  for(const side of A.sides){
    const broken={...model,parts:model.parts.filter(p=>p.id!==model.aileronDrive.rods[side])};
    const run=step(broken,1),other=side==="left"?"right":"left";
    assert.equal(run.ailerons[side].status,"fault");
    assert.equal(run.ailerons[other].status,"ready");
    assert.equal(run.info.controlLoads[side==="left"?"wingL":"wingR"],0);
    assert.notEqual(run.info.controlLoads[other==="left"?"wingL":"wingR"],0);
  }
  const spare={...model.parts[0],id:"spare",position:{x:.46,y:0,z:0}};
  for(const wiring of [undefined,{...model.wiring,open:["roll"]},
    {...model.wiring,channels:{roll:{channel:1,partId:"spare"}}}]){
    const m={...model,parts:[...model.parts,spare],wiring};
    const run=step(m,1);
    assert.equal(run.ailerons.command,1);
    assert.equal(run.ailerons.shaftDeg,0);
    assert.equal(run.ailerons.left.status,"fault");
    assert.equal(run.ailerons.right.status,"fault");
    assert.deepEqual(run.state,step(m,0).state);
  }
});

test("reruns reproduce both aileron samples and loads, and reject impossible poses",()=>{
  const model=specimen();
  for(const engine of ["vzlet-uch-dere/4-wiring","vzlet-uch-dere/5-ailerons"]){
    const run=F.createRun(model,flat,"air",18,10,engine),record=F.startRecording(run,launch);
    for(let n=0;n<100;n++)F.recordStep(record,run,{...F.neutral,roll:n<53?.7:-.4},still);
    F.finishRecording(record,run);
    const loaded=F.validateRecording(JSON.parse(JSON.stringify(record)));
    assert.ok(F.recalculate(loaded,flat));
    if(engine.endsWith("wiring"))assert.equal(loaded.frames[1].ailerons,undefined);
    else{
      assert.equal(loaded.frames[1].ailerons.command,.7);
      assert.notEqual(loaded.frames[1].ailerons.left.surfaceDeg,0);
      const corrupt=structuredClone(record);
      corrupt.frames[1].ailerons.left.surfaceDeg=0;
      assert.throws(()=>F.validateRecording(corrupt),/запись/);
    }
  }
});

test("incremental lift scales with actual flap strip area and roll torque with its distance to the CG",()=>{
  const assembled=specimen();
  const model={...assembled,parts:assembled.parts.filter(p=>p.id!==assembled.aileronDrive.rods.left)};
  function measured(areaScale,armScale,roll){
    const run=F.createRun(model,flat,"air",18,10);
    for(const {surface} of run.env.aileronPanels){
      surface.area*=areaScale;
      surface.pos={...surface.pos,y:run.mass.cgY+armScale*(surface.pos.y-run.mass.cgY)};
    }
    F.stepRun(run,{...F.neutral,roll},still);
    return {lift:run.info.controlLoads.wingR,omega:run.state.omega.x};
  }
  const baseline=measured(1,1,0),normal=measured(1,1,1),wide=measured(2,1,1),outboard=measured(1,1.5,1);
  const dOmega=normal.omega-baseline.omega;
  assert.ok(Math.abs(dOmega)>1e-5);
  assert.ok(Math.abs(wide.lift-2*normal.lift)<1e-12);
  assert.ok(Math.abs(wide.omega-baseline.omega-2*dOmega)<1e-12);
  assert.equal(outboard.lift,normal.lift);
  assert.ok(Math.abs(outboard.omega-baseline.omega-1.5*dOmega)<1e-12);
});
