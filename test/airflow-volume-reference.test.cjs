"use strict";
const assert=require("node:assert/strict");
const {test}=require("node:test");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {compare,atStation,upstreamFile,nasaFile}=require("../tools/airflow-volume-reference.cjs");

test("diagnostic compares all pinned one-row meshes and keeps physical and chordwise cases distinct",()=>{
  const r=compare();
  assert.equal(r.status,"diagnostic");
  assert.equal(r.physicalValidation,"open");
  assert.equal(r.numerical.length,25);
  assert.equal(r.chordwise.length,10);
  assert.equal(r.physical.length,180);
  assert.equal(r.refinement.length,20);
  const run=r.runs.find(row=>row.alphaDeg===8 && row.spanPerSide===6);
  const tip=atStation(run.strips,1);
  assert.equal(atStation(run.strips,.994),tip);
  assert.ok(tip.cl>0);
  assert.throws(()=>atStation(run.strips,1.01),/outside/);
  // Post-comparison regression check for the independent numerical result.
  // A change in lift scale or angle convention must fail on this fixture.
  const fine=r.numerical.filter(row=>row.spanPerSide===48);
  assert.ok(fine.every(row=>Math.abs(row.deltaCL)<.001 && row.section.maxAbsolute<.005));
  assert.ok(r.physical.some(row=>row.scope==="extension" && row.eta===.994));
});

test("a numerical or physical input modified by a single appended byte fails its own pin",t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"volume-fixture-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  for(const [source,regex] of [[upstreamFile,/SHA-256 mismatch for AeroSandbox/],[nasaFile,/SHA-256 mismatch for NASA/]]) {
    const file=path.join(dir,path.basename(source));
    fs.copyFileSync(source,file);fs.appendFileSync(file," ");
    assert.throws(()=>source===upstreamFile?compare(file,nasaFile):compare(upstreamFile,file),regex);
  }
});
