const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {loadModules} = require("./load.cjs");
const {compare,readReference,fixture,interpolate} = require("../tools/finite-wing-reference.cjs");

test("default tunnel call retains the explicit 15-mode solution and fixed span samples",()=>{
  const {VZ} = loadModules(["app-planform","app-core","app-section-flow"]);
  const args = [VZ.core.defaultModel(),0.07,12,1.225];
  const solve = VZ.sectionFlow.liftingLine;
  assert.deepEqual(solve(...args),solve(...args,{harmonics:15}));
  const baseline = solve(...args), scaled = solve(args[0],args[1],24,2.45);
  assert.equal(scaled.cl,baseline.cl);
  assert.deepEqual(scaled.span.map(p=>p.y),baseline.span.map(p=>8*p.y));
  for (const harmonics of [7,15,31,63]) assert.equal(solve(...args,{harmonics}).span.length,65);
  for (const harmonics of [0,3.5,64,Infinity]) assert.throws(()=>solve(...args,{harmonics}),RangeError);
});

test("physical stations use linear interpolation on the nonuniform span grid",()=>{
  const points = [{eta:0,cl:.5},{eta:.9,cl:.4},{eta:1,cl:0}];
  assert.ok(Math.abs(interpolate(points,.925)-.3)<1e-12);
  assert.equal(interpolate(points,.9),.4);
  assert.throws(()=>interpolate(points,1.001));
});

test("changed physical measurements fail their provenance check",t=>{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"finite-wing-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const source = JSON.parse(fs.readFileSync(fixture,"utf8"));
  source.cases[0].integrated.cl += .01;
  const changed = path.join(dir,"changed.json");
  fs.writeFileSync(changed,JSON.stringify(source));
  assert.throws(()=>readReference(changed),/SHA-256 mismatch/);
});

test("every available pressure-derived coefficient is compared at its reported station",()=>{
  const reference = readReference(), report = compare();
  assert.equal(report.status,"diagnostic");
  assert.deepEqual(report.cases.map(c=>c.alphaDeg),[4,8,12]);
  for (const source of reference.cases) {
    const rows = report.rows.filter(r=>r.alphaDeg===source.alphaDeg);
    assert.equal(rows.length,1+source.stations.length);
    assert.equal(rows[0].measured,source.integrated.cl);
    const local = rows.slice(1);
    assert.deepEqual(local.map(r=>[r.eta,r.measured]),source.stations.map(s=>[s.eta,s.cl]));
    for (const r of rows) assert.equal(r.residual,r.predicted-r.measured);
    const {checks,convergence,summary} = report.cases.find(c=>c.alphaDeg===source.alphaDeg);
    assert.equal(summary.tip.count,local.filter(r=>r.eta>=.90).length);
    assert.deepEqual(convergence.map(r=>r.harmonics),[7,15,31,63]);
    assert.deepEqual(convergence[1].stationCl,local.map(r=>r.predicted));
    assert.ok(checks.positiveLiftAtPositiveAngle);
    assert.ok(checks.maxMirrorClDifference<1e-10);
    assert.ok(Math.abs(checks.angleReversalSumCL)<1e-10);
    // Numerical consistency of the 65-sample force quadrature, independent of the experiment.
    assert.ok(Math.abs(checks.quadratureMinusModelCL/checks.quadratureCL)<.001);
  }
});
