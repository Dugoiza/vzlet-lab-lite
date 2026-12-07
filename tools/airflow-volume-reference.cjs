"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const {spawnSync} = require("node:child_process");
const assert = require("node:assert/strict");
const {loadModules, SRC} = require("../test/load.cjs");
const {readReference, fixture: nasaFile} = require("./finite-wing-reference.cjs");
const {metrics} = require("./reference-metrics.cjs");
const {VZ} = loadModules(["app-planform","app-core","app-airflow-volume"]);
const upstreamFile = path.join(__dirname,"../test/fixtures/volume-validation/aerosandbox-vlm.json");
const upstreamPin = "bcfdff18775a1032fc2df3455dfd9577e8447b835b2f24bbeb705438f3725910";
const hash = file=>createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const meshes = [3,6,12,24,48], angles = [-4,0,4,8,12];
const speed = 12, rho = 1.225, chord = .51816, span = 3.419856;
const area = chord*span, q = .5*rho*speed**2;
const near = (actual,expected,tol,label)=>assert.ok(Math.abs(actual-expected)<=tol,label+" "+actual+" vs "+expected);

function makeWing() {
  const model = VZ.core.defaultModel();
  Object.assign(model.wing,{span,rootChord:chord,tipChord:chord,airfoil:"classic",dihedral:0,incidence:0,twist:0,sweep:0});
  for(const part of [model.tail, model.upperWing, model.prop, model.gear]) part.installed=false;
  const g = VZ.core.wingGeometry(model);
  near(g.installedArea,area,1e-12,"production wing area");
  near(g.installedAr,6.6,1e-12,"production aspect ratio");
  return model;
}

function productionRun(model,alphaDeg,n) {
  const settings = {speed,rho,beta:0,alpha:alphaDeg*Math.PI/180,includeFuselage:false};
  // Exercise both display defaults through the complete advection path.
  if(n===3) settings.lowDetail=true;
  if(n>6) Object.assign(settings,{spanPanelsPerSide:n,streamlines:false});
  const solution = VZ.airflowVolume.solve(model,settings);
  assert.equal(solution.mode,"attached");
  assert.equal(solution.spanPanelsPerSide,n);
  assert.equal(solution.panels.length,2*n);
  if(n<=6) {
    assert.ok(solution.lines.length>0);
    const quick=VZ.airflowVolume.solve(model,{...settings,streamlines:false});
    assert.deepEqual(quick.panels,solution.panels);
  }
  const strips = solution.panels.map(p=>{
    assert.ok(["wingL","wingR"].includes(p.surface));
    const dyM=p.b.y-p.a.y;
    assert.ok(dyM>0 && Number.isFinite(p.circulation));
    return {loM:p.a.y,hiM:p.b.y,yM:(p.b.y+p.a.y)/2,dyM,gammaM2s:p.circulation,cl:2*p.circulation/(speed*chord)};
  }).sort((a,b)=>a.yM-b.yM);
  const clGamma=rho*speed*strips.reduce((sum,s)=>sum+s.gammaM2s*s.dyM,0)/(q*area);
  const mirrorMax=Math.max(...strips.map((s,i)=>Math.abs(s.cl-strips.at(-i-1).cl)));
  near(mirrorMax,0,1e-10,"mirror section cl");
  for(const s of strips) assert.equal(Math.sign(s.cl)||0,Math.sign(alphaDeg),"section lift sign");
  if(alphaDeg===0) {
    near(clGamma,0,1e-12,"zero-angle lift");
    const v=solution.velocityAt(.1,.05,.03);
    for(const k of ["x","y","z"]) near(v[k],solution.freestream[k],1e-12,"zero-angle field");
  }
  return {alphaDeg,spanPerSide:n,clGamma,mirrorMax,strips,streamlineCount:solution.lines.length};
}

function atStation(strips,eta) {
  if(!Number.isFinite(eta)||eta<0||eta>1) throw Error("Station outside right semispan "+eta);
  const y=eta*span/2;
  const cell=strips.find(s=>s.loM<=y && (y<s.hiM || (eta===1 && y===s.hiM)));
  if(!cell) throw Error("Station outside production mesh "+eta);
  return cell;
}

function compare(externalPath=upstreamFile,physicalPath=nasaFile) {
  if(hash(externalPath)!==upstreamPin) throw Error("SHA-256 mismatch for AeroSandbox fixture");
  const ref=JSON.parse(fs.readFileSync(externalPath,"utf8")), nasa=readReference(physicalPath);
  near(ref.geometry.chordM,chord,1e-12,"external chord");
  near(ref.geometry.spanM,span,1e-12,"external span");
  near(ref.flow.speedMps,speed,1e-12,"external speed");
  assert.equal(ref.provenance.wake,"freestream");
  const model=makeWing(), runs=[], numerical=[], physical=[], refinement=[], chordwise=[];
  for(const alphaDeg of angles) {
    const observed=nasa.cases.find(c=>c.alphaDeg===alphaDeg);
    let previous;
    for(const n of meshes) {
      const run=productionRun(model,alphaDeg,n);
      runs.push(run);
      const matched=ref.rows.find(r=>r.alphaDeg===alphaDeg && r.spanPerSide===n && r.chordwise===1);
      assert.equal(matched.strips.length,run.strips.length);
      const strips=run.strips.map((s,i)=>{
        const external=matched.strips[i];
        near(s.yM,external.yM,1e-10,"span center");
        near(s.dyM,external.dyM,1e-10,"span width");
        return {yM:s.yM,dyM:s.dyM,predicted:s.cl,measured:external.cl,deltaCl:s.cl-external.cl,
          deltaGammaM2s:s.gammaM2s-external.gammaM2s};
      });
      numerical.push({alphaDeg,spanPerSide:n,productionCL:run.clGamma,externalCL:matched.clGamma,
        deltaCL:run.clGamma-matched.clGamma,externalForceCL:matched.clForce,section:metrics(strips),strips});
      for(const r of ref.rows.filter(r=>r.alphaDeg===alphaDeg && r.spanPerSide===n && r.chordwise>1)) {
        const multiStrips=r.strips.map((s,i)=>({predicted:s.cl,measured:matched.strips[i].cl}));
        chordwise.push({alphaDeg,spanPerSide:n,chordwise:r.chordwise,oneChordCL:matched.clGamma,
          multiChordCL:r.clGamma,deltaCL:r.clGamma-matched.clGamma,multiChordForceCL:r.clForce,section:metrics(multiStrips)});
      }
      if(observed) {
        const row=(quantity,eta,measured,predicted,loM=null,hiM=null)=>({alphaDeg,scope:observed.scope,
          spanPerSide:n,quantity,eta,measured,predicted,residual:predicted-measured,loM,hiM});
        physical.push(row("CL",null,observed.integrated.cl,run.clGamma));
        for(const point of observed.stations) {
          const cell=atStation(run.strips,point.eta);
          physical.push(row("cl",point.eta,point.cl,cell.cl,cell.loM,cell.hiM));
        }
      }
      if(previous) {
        const deltas=(observed?.stations||[]).map(s=>Math.abs(atStation(run.strips,s.eta).cl-atStation(previous.strips,s.eta).cl));
        refinement.push({alphaDeg,coarse:previous.spanPerSide,fine:n,deltaCL:run.clGamma-previous.clGamma,
          maxAbsSectionChangeAtNASAStations:deltas.length?Math.max(...deltas):null});
      }
      previous=run;
    }
  }
  for(const n of meshes) {
    const pos=runs.find(r=>r.alphaDeg===4 && r.spanPerSide===n);
    const neg=runs.find(r=>r.alphaDeg===-4 && r.spanPerSide===n);
    for(const [i,s] of pos.strips.entries()) near(s.cl,-neg.strips[i].cl,1e-10,"alpha inversion");
  }
  const files=[__filename,path.join(__dirname,"validate-airflow-volume-reference.cjs"),path.join(__dirname,"airflow-volume-plot.cjs"),
    ...["app-planform.js","app-core.js","app-airflow-volume.js"].map(f=>path.join(SRC,f))];
  const git=spawnSync("git",["rev-parse","HEAD"],{cwd:__dirname,encoding:"utf8"});
  return {status:"diagnostic",physicalValidation:"open",gitHead:git.status===0?git.stdout.trim():null,runtime:process.version,
    implementationHashes:Object.fromEntries(files.map(f=>[path.basename(f),hash(f)])),
    model:{entry:"VZ.airflowVolume.solve",speed,rho,q,chord,span,area,camberSurface:"stock classic, zero camber and incidence",
      wingOnly:true,wake:"freestream",core:"0.085 * min(bound segment length, local chord)",defaultSpanPanelsPerSide:{low:3,normal:6},
      normalization:"Wind lift = rho V sum(Gamma dy); CL = L/(q S); strip cl = 2 Gamma/(V c)."},
    numericalSource:{fixtureSha256:upstreamPin,...ref.provenance,flow:ref.flow},
    physicalSource:{fixtureSha256:hash(physicalPath),...nasa.source,reynolds:nasa.reynolds,conditions:nasa.conditions,
      geometry:nasa.geometry,digitization:nasa.digitization,omissions:nasa.cases.map(c=>({alphaDeg:c.alphaDeg,omissions:c.omissions}))},
    interpretation:{numerical:"Independent implementation of the same inviscid horseshoe method. One-chord uniform meshes match strip boundaries; regularized vortex kernels differ. Force-based external CL is provided separately. Mesh changes measure resolution sensitivity, not uncertainty bounds.",
      physical:"Pressure-derived lift from NASA TP-3151 Figs. 24–25. Primary cases 4 and 8 deg, extension 12 deg. Section lookup uses containing constant-Gamma cell; the tube walls, endplate, viscous effects, thickness and tip vortex are unresolved. Digitization half-widths only; instrument uncertainty and preapproved physical acceptance limits unavailable.",
      residual:"Production minus reference in coefficient units; chordwise sensitivity is external multi-chord minus external one-chord."},
    runs,numerical,chordwise,refinement,physical};
}

module.exports={compare,upstreamFile,nasaFile,productionRun,makeWing,atStation};
