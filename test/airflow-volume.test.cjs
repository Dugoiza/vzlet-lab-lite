"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {loadModules}=require("./load.cjs");
const {VZ}=loadModules(["app-planform","app-core","app-physics","app-render3d","app-airflow-volume"]);
const model=()=>VZ.core.defaultModel();
const solve=(m,settings)=>VZ.airflowVolume.solve(m,{speed:11,rho:1.225,alpha:.07,beta:0,...settings});
const sum=(r,part)=>r.panels.filter(p=>p.surface===part).reduce((total,p)=>total+p.circulation,0);
const near=(v,w,e)=>assert.ok(Math.abs(v-w)<=e,`${v} vs ${w}, tolerance ${e}`);

test("normalised velocity tends to the specified free stream; an empty thin geometry recovers uniform flow",()=>{
  const m=model(),r=solve(m,{beta:.08});
  const far=r.velocityAt(-200,240,170);
  for(const k of ["x","y","z"])near(far[k],r.freestream[k],1e-6);
  m.wing.leftInstalled=m.wing.rightInstalled=m.tail.installed=false;
  m.fuselage.width=m.fuselage.height=1e-7;
  const empty=solve(m,{beta:.09});
  assert.equal(empty.panels.length,0);
  const q=empty.velocityAt(.27,.1,.12);
  for(const k of ["x","y","z"])near(q[k],empty.freestream[k],1e-12);
});

test("finite-wing circulation yields the expected small-angle lift slope",t=>{
  const m=model();m.wing.dihedral=m.wing.sweep=m.wing.incidence=0;
  m.tail.installed=false;m.fuselage.width=m.fuselage.height=1e-5;
  const alpha=.02,speed=10,g=VZ.core.wingGeometry(m),r=solve(m,{alpha,speed});
  const spanIntegral=r.panels.reduce((v,p)=>v+p.circulation*(p.b.y-p.a.y),0);
  const slope=2*spanIntegral/(speed*g.installedArea*alpha);
  // Classical elliptic loading gives a useful nearby reference for this
  // lightly tapered single trapezoid. The two planforms are not identical.
  const reference=2*Math.PI/(1+2/g.installedAr);
  assert.ok(Math.abs(slope-reference)<.07*reference);
  t.diagnostic("lift slope "+slope.toFixed(3)+" rad⁻¹, elliptic-wing reference "+reference.toFixed(3)+" rad⁻¹");
});

test("mirroring sideslip mirrors the field and reverses the fin circulation",()=>{
  const left=solve(model(),{beta:-.09}),right=solve(model(),{beta:.09});
  for(const [x,y,z] of [[.13,.07,.03],[.34,.19,.05],[.6,.06,.065],[.85,.11,-.02]]){
    const a=left.velocityAt(x,-y,z), b=right.velocityAt(x,y,z);
    near(a.x,b.x,1e-8);near(a.y,-b.y,1e-8);near(a.z,b.z,1e-8);
  }
  assert.ok(Math.abs(sum(right,"vtail"))>.025);
  near(sum(right,"vtail"),-sum(left,"vtail"),1e-8);
  const aligned=solve(model(),{beta:0});
  near(sum(aligned,"wingL"),sum(aligned,"wingR"),1e-8);
  near(sum(aligned,"vtail"),0,1e-8);
});

test("angle of attack, twist, span, incidence, camber, and installed surfaces change the circulation",()=>{
  const m=model(), neutral=solve(m,{alpha:0}),inc=solve(m,{alpha:.08});
  assert.ok(sum(inc,"wingR")>sum(neutral,"wingR"));
  m.wing.twist=-.06;m.tail.hIncidence=.04;
  const twisted=solve(m,{alpha:.08});
  assert.ok(sum(twisted,"wingR")<sum(inc,"wingR"));
  assert.ok(Math.abs(sum(twisted,"htail")-sum(inc,"htail"))>.05);
  m.wing.airfoil="cambered";
  const cambered=solve(m,{alpha:.08});
  assert.ok(sum(cambered,"wingR")>sum(twisted,"wingR"));
  m.wing.rightSpanScale=.65;
  const uneven=solve(m);
  const tip=Math.max(...uneven.panels.filter(p=>p.surface==="wingR").map(p=>p.b.y));
  near(tip,.65*m.wing.span/2,1e-8);
  m.wing.leftInstalled=false;m.tail.installed=false;
  const stripped=solve(m);
  assert.deepEqual([...new Set(stripped.panels.map(p=>p.surface))],["wingR"]);
  assert.notEqual(stripped.velocityAt(.5,-.22,.03).z,uneven.velocityAt(.5,-.22,.03).z);
});

test("streamlines stay outside the fuselage and primary surfaces, with actual local speed at each vertex",()=>{
  const m=model(),r=solve(m,{beta:.06});
  assert.ok(r.inside(.3,0,0));
  const t=7/18,x=t*m.fuselage.length,z=.5*m.fuselage.height*(.1*Math.sin(Math.PI*t*1.15)-.06*t);
  near(r.velocityAt(x,m.fuselage.width/2,z).y,0,1e-8);
  let min=Infinity,max=0;
  for(const line of r.lines)for(let i=0;i<line.length;i++){
    const p=line[i];assert.ok(!r.inside(p.x,p.y,p.z));assert.ok(Number.isFinite(p.ratio));
    near(r.velocityAt(p.x,p.y,p.z).ratio,p.ratio,1e-12);
    min=Math.min(min,p.ratio);max=Math.max(max,p.ratio);
    const a=line[i-1];if(!a)continue;
    for(let k=1;k<17;k++)assert.ok(!r.inside(a.x+(p.x-a.x)*k/17,a.y+(p.y-a.y)*k/17,a.z+(p.z-a.z)*k/17));
  }
  assert.deepEqual(r.range,[min,max]);assert.ok(min<.98&&max>1.03);
});

test("speed scales physical circulation while density and speed preserve non-dimensional lines",()=>{
  const m=model(),slow=solve(m,{speed:6,lowDetail:true}),fast=solve(m,{speed:12,rho:.95,lowDetail:true});
  assert.deepEqual(fast.lines,slow.lines);
  near(sum(fast,"wingR"),2*sum(slow,"wingR"),1e-9);
  assert.equal(fast.referenceSpeed,12);assert.equal(fast.rho,.95);
});

test("critical local incidence, large sideslip and stopped flow have explicit non-renderable states",()=>{
  const m=model();m.wing.twist=.08;
  assert.equal(solve(m,{alpha:.19}).mode,"separated");
  assert.equal(solve(m,{beta:16*Math.PI/180}).mode,"unsupported");
  assert.equal(solve(m,{alpha:NaN}).mode,"unsupported");
  const still=solve(m,{speed:0});assert.equal(still.mode,"still");assert.deepEqual(still.lines,[]);
});

test("wing and wake probes pass through their selected regions on the installed half only",()=>{
  const m=model();m.wing.leftInstalled=false;
  const wing=solve(m,{seed:"wing"}),wake=solve(m,{seed:"wake",beta:.04});
  assert.equal(wing.mode,"attached");assert.equal(wake.mode,"attached");assert.ok(wing.lines.length>=8);
  const ytip=m.wing.span/2;
  assert.ok(wake.lines.length>=8);
  for(const line of wake.lines){
    assert.ok(line.some(p=>Math.abs(p.y-ytip)<.025 && p.x>.32 && p.x<.44));
    assert.ok(line.every((p,i)=>i===0||p.x>=line[i-1].x));
  }
  assert.ok(wing.lines.every(line=>line.some(p=>p.y>0&&p.y<ytip)));
  m.wing.rightInstalled=false;
  for(const seed of ["wake","wing"])assert.equal(solve(m,{seed}).mode,"unsupported");
  assert.equal(solve(m,{seed:"volume"}).mode,"attached");
});

test("custom planform, sectioned body, optional hardware and the low-detail budget run deterministically",t=>{
  const m=model();
  m.wing.planform=VZ.core.wingGeometry(m).planform;
  m.wing.planform.nodes[1].x+=36;
  m.wing.planform.nodes[1].in={x:-30,y:-80};
  m.fuselage.sections=[{t:0,w:.05,h:.05},{t:.3,w:1.2,h:1.1},{t:.72,w:.9,h:1},{t:1,w:.15,h:.12}];
  m.prop.installed=m.gear.installed=true;
  const samples=[];
  for(let i=0;i<3;i++){const start=performance.now();assert.equal(solve(m).mode,"attached");samples.push(performance.now()-start);}
  samples.sort((a,b)=>a-b);t.diagnostic("normal, median of three solves: "+samples[1].toFixed(1)+" ms");
  assert.ok(samples[1]<300);
  const lite=solve(m,{lowDetail:true,density:"high"}),normal=solve(m),sparse=solve(m,{grade:5}),dense=solve(m,{grade:9});
  assert.ok(lite.panels.length<normal.panels.length);
  assert.ok(lite.lines.flat().length<normal.lines.flat().length && sparse.lines.length<dense.lines.length);
  assert.deepEqual(lite.lines,solve(m,{lowDetail:true,density:"high"}).lines);
});

test("an installed zero-thickness imported plate blocks intersecting streamline segments",()=>{
  const m=model(),plain=solve(m,{alpha:0});
  const station=.18;
  m.attachment={name:"Контрольная пластина",x:station,mass:.001,
    vertices:[{x:0,y:-.7,z:-.7},{x:0,y:.7,z:-.7},{x:0,y:.7,z:.7},{x:0,y:-.7,z:.7}],
    faces:[[0,1,2],[0,2,3]]};
  const clipped=solve(m,{alpha:0});
  assert.ok(plain.lines.some(line=>line[0].x<station&&line.at(-1).x>station));
  assert.ok(clipped.lines.every(line=>!(line[0].x<station&&line.at(-1).x>station)));
});

test("wing-only boundary removes body influence from solve, field and obstacle tests",()=>{
  const m=model();
  const s={alpha:.07,includeFuselage:false,streamlines:false};
  const wing=solve(m,s),full=solve(m,{...s,includeFuselage:true});
  assert.equal(full.inside(.15,0,0),true);
  assert.equal(wing.inside(.15,0,0),false);
  assert.notDeepEqual(wing.panels,full.panels);
  m.fuselage.width*=4;
  m.fuselage.height*=5;
  const wide=solve(m,s);
  assert.deepEqual(wide.panels,wing.panels);
  assert.deepEqual(wide.velocityAt(.15,.006,.02),wing.velocityAt(.15,.006,.02));
  assert.deepEqual(wide.lines,[]);
  const visual=solve(m,{...s,streamlines:true});
  assert.ok(visual.lines.length>0);
  assert.deepEqual(visual.panels,wide.panels);
});

test("wing mesh defaults and bounds apply independently of streamline sampling",()=>{
  const m=model(), settings={streamlines:false};
  for(const [options,n] of [[{},6],[{density:"high"},6],[{lowDetail:true},3],[{lowDetail:true,spanPanelsPerSide:12},12],[{spanPanelsPerSide:48},48]]) {
    const r=solve(m,{...options,...settings});
    assert.equal(r.spanPanelsPerSide,n);
    assert.equal(r.panels.filter(p=>p.surface==="wingR").length,n);
  }
  for(const value of [0,-1,1.2,49,NaN,"6"])
    assert.equal(solve(m,{...settings,spanPanelsPerSide:value}).mode,"unsupported");
});
