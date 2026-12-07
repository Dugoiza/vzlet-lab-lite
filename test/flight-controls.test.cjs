const test = require('node:test');
const assert = require('node:assert/strict');
const {loadModules} = require('./load.cjs');

const {VZ} = loadModules(['app-planform','app-part-geometry','app-core','app-physics']);
const C=VZ.core,P=VZ.physics;
const neutral={pitch:0,roll:0,yaw:0,throttle:0};
function oneStep(model,controls,speed=10){
  const st=P.initialState({speed,alt:30,pitch:2});
  const info=P.step(model,C.massProps(model),P.buildSurfaces(model),st,controls,1/240,
    {rho:C.RHO0,gravity:C.G0,wind:P.v3(0,0,0)});
  return {st,info};
}
function pulse(model,controls,speed=10){
  const st=P.initialState({speed,alt:30,pitch:2}),mass=C.massProps(model),surfaces=P.buildSurfaces(model);
  let commanded;
  for(let i=0;i<360;i++){
    P.step(model,mass,surfaces,st,i<120?controls:neutral,1/240,
      {rho:C.RHO0,gravity:C.G0,wind:P.v3(0,0,0)});
    assert(Object.values({...st.pos,...st.vel,...st.omega,...st.q}).every(Number.isFinite));
    if(i===119)commanded=P.qToEuler(st.q);
  }
  return {commanded,settled:P.qToEuler(st.q)};
}

test('rudder commands change aerodynamic loads only on installed matching surfaces',()=>{
  const m=C.defaultModel();
  const wing=oneStep(m,{...neutral,roll:1}).info.controlLoads;
  assert(wing.wingL>0 && wing.wingR<0);
  assert.equal(wing.htail,0);assert.equal(wing.vtail,0);
  const tail=oneStep(m,{...neutral,pitch:1,yaw:1}).info.controlLoads;
  assert(tail.htail<0 && tail.vtail<0);
  assert.equal(tail.wingL,0);assert.equal(tail.wingR,0);
  m.wing.leftInstalled=m.wing.rightInstalled=false;
  const withoutWing=oneStep(m,{...neutral,roll:1}).info.controlLoads;
  assert.equal(withoutWing.wingL,0);assert.equal(withoutWing.wingR,0);
  m.tail.installed=false;
  const withoutTail=oneStep(m,{...neutral,pitch:1,yaw:1}).info.controlLoads;
  assert.equal(withoutTail.htail,0);assert.equal(withoutTail.vtail,0);
});

test('control authority follows dynamic pressure and aircraft dimensions',()=>{
  const m=C.defaultModel();
  const slow=oneStep(m,{...neutral,roll:1},5).info.controlLoads.wingL;
  const fast=oneStep(m,{...neutral,roll:1},10).info.controlLoads.wingL;
  assert(fast>slow*3.8 && fast<slow*4.2,`speed^2 law: ${slow}, ${fast}`);
  const larger=C.defaultModel();larger.wing.span*=1.2;
  const big=oneStep(larger,{...neutral,roll:1},10).info.controlLoads.wingL;
  assert(big>fast*1.1,`more installed wing area should increase control load: ${big} versus ${fast}`);
});

test('half-second commands produce controllable motion in the correct directions',()=>{
  const m=C.defaultModel(),zero=pulse(m,neutral);
  const pitch=pulse(m,{...neutral,pitch:1});
  const roll=pulse(m,{...neutral,roll:1});
  const yaw=pulse(m,{...neutral,yaw:1});
  assert(pitch.commanded.pitch>zero.commanded.pitch+.005,'W must raise nose relative to neutral');
  assert(roll.commanded.roll<zero.commanded.roll-.05,'D must bank right');
  assert(yaw.commanded.yaw<zero.commanded.yaw-.001,'E must turn right');
  for(const result of [pitch,roll,yaw]){
    assert(Math.abs(result.commanded.roll)<.6 && Math.abs(result.commanded.pitch)<.6);
    assert(Math.abs(result.settled.roll)<.6 && Math.abs(result.settled.pitch)<.6);
  }
});

test('throttle changes velocity only when the motor is installed',()=>{
  const bare=C.defaultModel(),powered=C.defaultModel();powered.prop.installed=true;
  const free0=oneStep(bare,neutral),free1=oneStep(bare,{...neutral,throttle:1});
  assert.equal(free0.info.thrust,0);assert.equal(free1.info.thrust,0);
  assert.equal(free1.st.vel.x,free0.st.vel.x);
  const off=oneStep(powered,neutral),on=oneStep(powered,{...neutral,throttle:1});
  assert.equal(on.info.thrust,powered.prop.maxThrust);
  assert(on.st.vel.x>off.st.vel.x);
});

test('real flight speed slider limits remain numerically finite',()=>{
  for(const speed of [3,20]){
    const flight=P.simulate(C.defaultModel(),{speed,alt:30,duration:3,dt:1/60});
    assert(flight.log.length>0);
    for(const sample of flight.log){
      for(const key of ['x','y','z','v','vz','aoa','roll','pitch','yaw','lift','drag']){
        assert(Number.isFinite(sample[key]),`${key} became invalid at ${speed} m/s`);
      }
    }
  }
});
