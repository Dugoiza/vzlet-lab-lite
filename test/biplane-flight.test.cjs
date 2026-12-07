const test=require('node:test');
const assert=require('node:assert/strict');
const {loadModules}=require('./load.cjs');
const {VZ}=loadModules(['app-planform','app-part-geometry','app-core','app-physics','app-uch-dere-physics']);
const C=VZ.core,P=VZ.physics;

function models(){
  const mono=C.defaultModel(),bi=C.defaultModel();
  bi.upperWing.installed=true;
  return {mono,bi};
}
function force(m,controls={pitch:0,roll:0,yaw:0,throttle:0}){
  const st=P.initialState({speed:10,alt:30,pitch:2});
  return P.step(m,C.massProps(m),P.buildSurfaces(m),st,controls,1/240,
    {rho:C.RHO0,gravity:C.G0,wind:P.v3(0,0,0)});
}

test('optional upper wing creates two physical lifting surfaces and changes flight loads',()=>{
  const {mono,bi}=models();
  const surfaces=P.buildSurfaces(bi);
  assert.equal(P.buildSurfaces(mono).filter(s=>s.kind==='wing').length,2);
  assert.equal(surfaces.filter(s=>s.kind==='wing').length,4);
  assert(surfaces.some(s=>s.id==='upperWingL' && s.pos.z>bi.wing.mountZ));
  assert(surfaces.some(s=>s.id==='upperWingR' && s.pos.z>bi.wing.mountZ));
  assert(force(bi).lift>force(mono).lift*1.25,'a second loaded wing must add lift at the same airspeed');
  assert(C.massProps(bi).total>C.massProps(mono).total,'second wing must add mass');
});

test('aileron inputs act on both installed wing planes',()=>{
  const {mono,bi}=models();
  const command={pitch:0,roll:1,yaw:0,throttle:0};
  const upper=force(bi,command).controlLoads;
  assert(upper.upperWingL>0 && upper.upperWingR<0);
  const lower=force(mono,command).controlLoads;
  assert.equal(lower.upperWingL,0);assert.equal(lower.upperWingR,0);
});

test('live wing lift and junction drag agree with the steady biplane approximation',()=>{
  const {bi}=models();bi.tail.installed=false;
  const speed=12,angle=4,st=P.initialState({speed,alt:30,pitch:angle});
  const dynamic=P.step(bi,C.massProps(bi),P.buildSurfaces(bi),st,{pitch:0,roll:0,yaw:0,throttle:0},1/240,
    {rho:C.RHO0,gravity:0,wind:P.v3(0,0,0)});
  const steady=C.steadyAero(bi,speed,angle,C.RHO0);
  assert(Math.abs(dynamic.lift-steady.lift)<steady.lift*.03,
    `lift ${dynamic.lift} differs from steady ${steady.lift}`);
  assert(Math.abs(dynamic.drag-steady.drag)<steady.drag*.03,
    `drag ${dynamic.drag} differs from steady ${steady.drag}`);
});

test('field flight trims against combined wing area and incidence',()=>{
  const {mono,bi}=models();
  const ground={course:{start:{x:0,y:0}},at:()=>0};
  const monoRun=VZ.uchDerePhysics.createRun(mono,ground,'air',8,10);
  const biRun=VZ.uchDerePhysics.createRun(bi,ground,'air',8,10);
  assert(biRun.trim<monoRun.trim,`double wing should need lower trim: ${biRun.trim} vs ${monoRun.trim}`);
  assert.equal(biRun.surfaces.filter(s=>s.kind==='wing').length,4);
  assert(biRun.env.upperWing?.installedArea>0);
});

test('uncommanded biplane recovers from the launch phugoid instead of tumbling',()=>{
  const {bi}=models(),mass=C.massProps(bi),surfaces=P.buildSurfaces(bi);
  const st=P.initialState({speed:9,alt:12,pitch:2});
  const env={rho:C.RHO0,gravity:C.G0,wind:P.v3(0,0,0),wing:C.wingGeometry(bi),upperWing:C.upperWingGeometry(bi)};
  for(let i=0;i<10*240;i++){
    const info=P.step(bi,mass,surfaces,st,{pitch:0,roll:0,yaw:0,throttle:0},1/240,env);
    const attitude=P.qToEuler(st.q);
    assert(Number.isFinite(info.speed)&&Number.isFinite(info.aoa));
    assert(Math.abs(attitude.pitch)<35*C.D2R,`nose tumbled at ${st.t.toFixed(2)} s`);
    assert(Math.abs(info.aoa)<35,`airflow reversed at ${st.t.toFixed(2)} s`);
  }
  assert(st.pos.z>8,'aircraft must remain airborne after the initial phugoid');
});

test('touchdown distinguishes a soft landing from a crash',()=>{
  const {bi}=models();
  const gentle=P.simulate(bi,{speed:9,alt:12,pitch:2,duration:80,dt:1/60});
  assert(gentle.grounded && gentle.landed && !gentle.crashed);
  assert(gentle.landingSpeed<6.5);
  const short=P.simulate(bi,{speed:9,alt:12,pitch:2,duration:5,dt:1/60});
  assert(!short.grounded && !short.landed && !short.crashed);
  const hard=P.simulate(bi,{speed:20,alt:2,pitch:-20,duration:10,dt:1/60});
  assert(hard.grounded && hard.crashed && !hard.landed);
});
