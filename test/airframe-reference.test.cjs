"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {loadModules} = require("./load.cjs");
const {compare,compareCoupled,fixture,readReference,reconstruct} = require("../tools/airframe-reference.cjs");
const {VZ} = loadModules(["app-planform","app-core","app-physics","app-airflow-volume","app-section-flow"]);
const controls = {flap:0,elevator:0,rudder:0,aileron:0};
const near = (a,b,tolerance=1e-10)=>assert.ok(Math.abs(a-b)<tolerance,`${a} differs from ${b}`);

test("reference translation has the correct pitch sign for lift and drag, and leaves the recorded CG path intact",()=>{
  const model = VZ.core.defaultModel(), mass = VZ.core.massProps(model);
  const cg = {x:mass.cgX,y:mass.cgY||0,z:mass.cgZ||0};
  const run = (options,alpha=0)=>VZ.sectionFlow.balance(model,12,1.225,alpha,0,controls,options);
  const original = run();
  assert.deepEqual(run({reference:cg}),original);
  const aft = run({reference:{...cg,x:cg.x+.27}});
  const below = run({reference:{...cg,z:cg.z-.15}});
  near(aft.moment.y-original.moment.y,.27*original.lift);
  near(below.moment.y-original.moment.y,.15*original.drag);
  for (const r of [aft,below]) for (const key of ["lift","drag","side","mass","cg"]) assert.equal(r[key],original[key]);
  const angle = .10, base = run({},angle), dx = .7, dz = -.2;
  const shifted = run({reference:{x:cg.x+dx,y:cg.y,z:cg.z+dz}},angle);
  const forceUp = base.lift*Math.cos(angle)+base.drag*Math.sin(angle);
  const forceForward = base.lift*Math.sin(angle)-base.drag*Math.cos(angle);
  near(shifted.moment.y-base.moment.y,dx*forceUp+dz*forceForward);
  const geometric = run({reference:cg});
  model.ballast = {mass:.4,x:.6};
  const changedMass = run({reference:cg});
  assert.notEqual(changedMass.cg,geometric.cg);
  assert.notEqual(changedMass.mass,geometric.mass);
  assert.deepEqual(changedMass.moment,geometric.moment);
  assert.throws(()=>run({reference:{x:0,y:0}}),/finite/);
});

test("reference planform uses published wing area and tail span, measured asymmetric twist and station datum",()=>{
  const source = readReference(), {model,geometry,reference} = reconstruct(source.geometry);
  const g = VZ.core.wingGeometry(model), ft = .3048;
  near(g.installedSpan,35.98*ft);
  near(g.installedArea,178*ft*ft);
  near(model.tail.hSpan,12.5*ft);
  near(geometry.tailAreaM2,32.1875*ft*ft);
  near(reference.x-geometry.stationZeroFt*ft,7.08*ft);
  near(reference.x-model.fuselage.wingStation,.5*ft);
  near(reference.z,-ft);
  assert.equal(reference.y,0);
  near(model.wing.spanSections.left[1].twist,Math.PI/180);
  near(model.wing.spanSections.right[1].twist,0);
  near(model.wing.spanSections.left[1].riseM,g.installedSpan/2*Math.tan(5*Math.PI/180));
  assert.equal(model.prop.installed,false);
  assert.equal(model.gear.installed,false);
  assert.equal(model.ballast.mass,0);
});

test("all 21 rows use their coefficient-specific test angles, source reference and published MAC",()=>{
  const source = readReference(), report = compare(), m = report.model;
  assert.equal(report.rows.length,21);
  assert.equal(report.status,"diagnostic");
  assert.equal(report.physicalValidation,"open");
  assert.equal(m.testMassKg,null);
  assert.equal(m.testCgM,null);
  const project = VZ.core.readModel(JSON.parse(JSON.stringify(m.project)));
  for(const row of report.rows) {
    const point = source.points.find(p=>p.nominalAlphaDeg===row.nominalAlphaDeg)[row.quantity.toLowerCase()];
    assert.equal(row.alphaDeg,point.alphaDeg);
    assert.equal(row.measured,point.value);
    const balance = VZ.sectionFlow.balance(project,m.speedMps,m.densityKgM3,row.alphaDeg*Math.PI/180,0,controls,{reference:m.reference});
    const qS = .5*1.225*(93*.3048)**2*178*.3048**2;
    const expected = {CL:balance.lift/qS,CD:balance.drag/qS,Cm:balance.moment.y/(qS*5*.3048)};
    near(row.predicted,expected[row.quantity]);
    near(row.residual,expected[row.quantity]-row.measured);
  }
});

test("coupled balance replays station 85 at each marker and reports signed model-only CDi separately",()=>{
  const baseline=compare(),report=compareCoupled(baseline),m=report.model;
  const {model,reference}=reconstruct(readReference().geometry);
  assert.equal(report.physicalValidation,"open");
  assert.equal(report.method,"vortex-surface-balance-v1");
  assert.deepEqual(report.sourceProvenance,baseline.sourceProvenance);
  assert.match(m.implementationSha256["app-airflow-volume.js"],/^[0-9a-f]{64}$/);
  assert.equal(report.rows.length,21);
  for(const row of report.rows){
    const point=readReference().points.find(p=>p.nominalAlphaDeg===row.nominalAlphaDeg);
    const source=point[row.quantity==="CDi"?"cd":row.quantity.toLowerCase()];
    assert.equal(row.alphaDeg,source.alphaDeg);
    const loads=VZ.sectionFlow.vortexBalance(model,93*.3048,1.225,row.alphaDeg*Math.PI/180,0,controls,{reference});
    const qS=.5*1.225*(93*.3048)**2*178*.3048**2;
    const expected={CL:loads.lift/qS,CDi:loads.drag/qS,Cm:loads.moment.y/(qS*5*.3048)};
    near(row.predicted,expected[row.quantity]);
    if(row.quantity==="CDi"){
      assert.ok(!("measured" in row)&&!("residual" in row));
    }else{
      assert.equal(row.measured,source.value);
      near(row.residual,expected[row.quantity]-source.value);
    }
  }
  assert.ok(report.rows.some(r=>r.quantity==="CDi"&&r.predicted<0));
  assert.deepEqual(Object.keys(report.summary),["CL","Cm"]);
  near(report.summary.CL.rms,.10318895665178152);
  near(report.summary.Cm.rms,.0814766612685257);
});

test("CLI produces identical diagnostic artifacts in normal/strict mode and rejects changed reference bytes",t=>{
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),"vzlet-airframe-"));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const cli = path.join(__dirname,"../tools/validate-airframe-reference.cjs");
  const run = (...args)=>spawnSync(process.execPath,[cli,...args],{encoding:"utf8"});
  const normal = path.join(temp,"normal"), strict = path.join(temp,"strict");
  assert.equal(run(normal).status,0);
  assert.equal(run(strict,"--require-validation").status,2);
  for (const name of ["comparison.csv","comparison.json","comparison.svg","coupled-balance.csv","coupled-balance.json","coupled-balance.svg","model.json","source/"+path.basename(fixture),"source/REFERENCE.md"]) {
    const bytes = fs.readFileSync(path.join(normal,name));
    assert.ok(bytes.length>0);
    assert.deepEqual(bytes,fs.readFileSync(path.join(strict,name)));
  }
  assert.deepEqual(fs.readFileSync(path.join(normal,"source",path.basename(fixture))),fs.readFileSync(fixture));
  const portable = path.join(temp,"portable.json");
  const lf = fs.readFileSync(fixture,"utf8").replace(/\r\n/g,"\n");
  for (const newline of ["\n","\r\n"]) {
    fs.writeFileSync(portable,lf.replace(/\n/g,newline));
    assert.deepEqual(readReference(portable),readReference());
  }
  const corrupt = path.join(temp,"modified.json"), rejected = path.join(temp,"rejected");
  fs.writeFileSync(corrupt,Buffer.concat([fs.readFileSync(fixture),Buffer.from(" ")]));
  const bad = run(rejected,"--fixture",corrupt);
  assert.equal(bad.status,1);
  assert.match(bad.stderr,/SHA-256 mismatch/);
  assert.equal(fs.existsSync(rejected),false);
});
