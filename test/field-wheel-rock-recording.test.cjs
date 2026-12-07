const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("three");
const {loadModules} = require("./load.cjs");
const {VZ} = loadModules(["app-planform", "app-part-geometry", "app-core", "app-physics",
  "app-depth-renderer", "app-render3d", "app-field-ground", "app-field-world", "app-field-landscape",
  "app-field-obstacles", "app-field-airframe", "app-field-sweep", "app-field-wheel-rock", "app-uch-dere-physics"]);
const F = VZ.uchDerePhysics;
const id = "stone/0,1/23.1";
const flat = {
  version:"uch-dere-surface/2", course:{start:{x:0,y:0},headingDegrees:0,target:{x:4,y:18}},
  bounds:{left:-40,right:40,bottom:-40,top:40}, at:()=>0, contains:()=>true, trianglesIn:()=>[]
};
const scene = new T.Scene();
const details = VZ.fieldLandscape.makeDetails(T,scene,flat);
const scenery = VZ.fieldObstacles.fromScene(T,scene,flat,details);
const faces = scenery.trianglesIn({min:{x:4,y:21,z:-1},max:{x:5,y:22,z:1}}).filter(face=>face.obstacle.id===id);
const summit = faces.flatMap(face=>face.points).reduce((a,b)=>a.z>b.z?a:b);
// Give the stock left main tyre a metre to accelerate before reaching this generated chip.
const ground = {...flat, course:{...flat.course,start:{x:summit.x-1,y:summit.y+.099}},
  scenery:{...scenery,trianglesIn:box=>scenery.trianglesIn(box).filter(face=>face.obstacle.id===id)}};
const model = VZ.core.defaultModel();
model.gear.installed = model.prop.installed = true;
const launch = {start:"roll",altitude:5,speed:10,limit:1.3};

function drive(wheelModel) {
  const run=F.createRun(model,ground,"roll",5,10,undefined,undefined,undefined,undefined,undefined,undefined,wheelModel);
  const record=F.startRecording(run,launch), controls={...F.neutral,throttle:1}, weather={speed:0,bearing:0,gust:0};
  while(!run.result)F.recordStep(record,run,controls,weather);
  F.finishRecording(record,run);
  return F.validateRecording(JSON.parse(JSON.stringify(record)));
}

test("a roll recording captures a brief stone support, its peak, speed loss and departure",()=>{
  const record=drive();
  assert.equal(record.wheelModel,VZ.fieldWheelRock.version);
  assert.equal(record.result,"time");
  const events=record.events.filter(row=>row.type==="wheel-rock");
  assert.equal(events.length,1);
  const [event]=events, frames=record.frames.filter(f=>f.wheelRock);
  assert.equal(event.obstacle.id,id);
  assert.equal(event.tick,frames[0].tick);
  assert.equal(event.phase,"roll");
  assert.ok(frames.every(f=>!f.groundContact?.obstacle && f.phase==="roll"));
  const peak=frames.reduce((a,b)=>a.wheelRock.riseM>b.wheelRock.riseM?a:b);
  assert.ok(Math.abs(peak.wheelRock.riseM-summit.z)<1e-7);
  assert.ok(event.beforeMps>event.afterMps);
  assert.ok(record.frames.some(f=>f.tick===frames.at(-1).tick+1 && !f.wheelRock));
  assert.equal(F.recalculate(record,ground),true);
  for(const mutate of [
    r=>{r.wheelModel="wheel-support-rock/2";}, r=>{delete r.wheelModel;},
    r=>{r.events.find(e=>e.type==="wheel-rock").riseM=-1;},
    r=>{r.frames.find(f=>f.wheelRock).wheelRock.point.x+=1;},
    r=>{r.events=r.events.filter(e=>e.type!=="wheel-rock");}
  ]){
    const copy=structuredClone(record);mutate(copy);
    assert.throws(()=>F.validateRecording(copy));
  }
  // Mutating both copies preserves their internal agreement but fails physical recalculation.
  const altered=structuredClone(record);
  altered.events.find(e=>e.type==="wheel-rock").point.x+=.001;
  altered.frames.find(f=>f.wheelRock).wheelRock.point.x+=.001;
  assert.equal(F.recalculate(F.validateRecording(altered),ground),false);
});

test("an earlier solids/2 recording still stops at the same generated chip",()=>{
  const historic=drive(null);
  assert.equal(Object.hasOwn(historic,"wheelModel"),false);
  assert.equal(historic.sceneryModel,"uch-dere-solids/2");
  assert.equal(historic.result,"obstacle");
  assert.equal(historic.events.at(-1).obstacle.id,id);
  assert.equal(F.recalculate(historic,ground),true);
  assert.equal(F.recalculate({...historic,wheelModel:VZ.fieldWheelRock.version},ground),false);
});
