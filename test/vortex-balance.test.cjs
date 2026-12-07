"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {loadModules}=require("./load.cjs");
const {VZ}=loadModules(["app-planform","app-core","app-physics","app-airflow-volume","app-section-flow"]);
const rad=Math.PI/180;
const model=()=>VZ.core.defaultModel();
const solve=(m,{speed=10,rho=1.225,alpha=.05,beta=0,controls={},reference}={})=>
  VZ.sectionFlow.vortexBalance(m,speed,rho,alpha,beta,controls,{reference});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} vs ${b}`);
function refused(result,mode){
  assert.equal(result.mode,mode);
  assert.ok(result.description.length);
  for(const key of ["lift","drag","side","moment"])assert.ok(!(key in result));
}

test("symmetric level wing produces odd lift, positive even induced drag and zero lateral loads",()=>{
  const m=model();
  m.wing.incidence=m.wing.dihedral=m.wing.sweep=0;
  m.fuselage.width=m.fuselage.height=1e-6;
  m.tail.installed=false;
  const up=solve(m),down=solve(m,{alpha:-.05}),level=solve(m,{alpha:0});
  assert.equal(up.method,"vortex-surface-balance-v1");
  assert.equal(up.mode,"attached");
  assert.ok(up.lift>0&&down.lift<0&&up.drag>0);
  near(level.lift,0);near(level.drag,0);
  near(up.lift,-down.lift);near(up.drag,down.drag);
  for(const r of [up,down,level]){near(r.side,0);near(r.moment.x,0);near(r.moment.z,0);}
});

test("a full assembly mirrors sideslip and responds to the four tunnel controls in aircraft axes",()=>{
  const m=model(),pos=solve(m,{beta:.05}),neg=solve(m,{beta:-.05}),trim=solve(m);
  assert.ok(pos.side<0&&pos.moment.z>0);
  near(pos.side,-neg.side);near(pos.moment.z,-neg.moment.z);near(pos.moment.x,-neg.moment.x);
  near(pos.lift,neg.lift);near(pos.drag,neg.drag);near(pos.moment.y,neg.moment.y);
  assert.ok(solve(m,{controls:{flap:.1}}).lift>trim.lift);
  for(const [control,axis] of [["aileron","x"],["elevator","y"],["rudder","z"]]){
    const deflect=angle=>solve(m,{controls:{[control]:angle}}).moment[axis];
    assert.ok(deflect(.1)>trim.moment[axis]&&deflect(-.1)<trim.moment[axis],control);
  }
  m.tail.installed=false;
  assert.deepEqual(solve(m,{controls:{elevator:.1,rudder:-.1}}),solve(m));
});

test("dynamic pressure scales every force and moment and geometry-reference translation applies the full lever arm",()=>{
  const m=model(),beta=.07,alpha=.04,conditions={alpha,beta,controls:{aileron:.1}};
  const mass=VZ.core.massProps(m),base=solve(m,conditions);
  const ref={x:mass.cgX,y:mass.cgY,z:mass.cgZ};
  assert.equal(base.mass,mass.total);assert.equal(base.cg,mass.cgX);
  assert.deepEqual(base,solve(m,{...conditions,reference:ref}));
  const doubled=solve(m,{...conditions,speed:20,rho:2*1.225});
  for(const key of ["lift","drag","side"])near(doubled[key],8*base[key]);
  for(const key of ["x","y","z"])near(doubled.moment[key],8*base.moment[key]);
  const d={x:.13,y:-.08,z:.07};
  const shifted=solve(m,{...conditions,reference:{x:ref.x+d.x,y:ref.y+d.y,z:ref.z+d.z}});
  for(const key of ["lift","drag","side"])near(base[key],shifted[key]);
  const axial=(base.drag+Math.sin(beta)*base.side)/Math.cos(beta);
  const fx=axial*Math.cos(alpha)-base.lift*Math.sin(alpha);
  const fz=axial*Math.sin(alpha)+base.lift*Math.cos(alpha);
  near(shifted.moment.x-base.moment.x,d.y*fz-d.z*base.side);
  near(shifted.moment.y-base.moment.y,d.x*fz-d.z*fx);
  near(shifted.moment.z-base.moment.z,d.x*base.side-d.y*fx);
});

test("no-control volume flow preserves its native beta and circulation; neutral controls are identical",()=>{
  const m=model(),config={alpha:.05,beta:.06,streamlines:false,spanPanelsPerSide:12};
  const native=VZ.airflowVolume.solve(m,config),neutral=VZ.airflowVolume.solve(m,{...config,controls:{}});
  assert.ok(native.freestream.y>0);
  assert.deepEqual(native.panels,neutral.panels);
  const changed=VZ.airflowVolume.solve(m,{...config,controls:{aileron:.1}});
  assert.notEqual(changed.panels[0].circulation,native.panels[0].circulation);
});

test("out-of-envelope settings and absent surfaces return status without invented loads",()=>{
  const m=model();
  refused(solve(m,{speed:0}),"still");
  for(const input of [{rho:0},{speed:-1},{beta:.4},{alpha:Infinity},{reference:{x:NaN,y:0,z:0}},
    {controls:null},{controls:{rudder:NaN}},{controls:{flap:-.01}},{controls:{flap:31*rad}},
    {controls:{elevator:21*rad}},{controls:{aileron:-21*rad}}])refused(solve(m,input),"unsupported");
  for(const input of [{alpha:17*rad},{alpha:9*rad,controls:{flap:20*rad}},
    {alpha:8*rad,controls:{elevator:-20*rad}},{beta:12*rad,controls:{rudder:10*rad}}])
    refused(solve(m,input),"separated");
  assert.equal(solve(m,{alpha:0,controls:{flap:30*rad,rudder:20*rad,elevator:20*rad}}).mode,"attached");
  m.wing.leftInstalled=m.wing.rightInstalled=m.tail.installed=false;
  refused(solve(m),"unsupported");
});
