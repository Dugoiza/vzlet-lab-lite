"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const {compare,makeWing} = require("./airflow-volume-reference.cjs");
const {plot} = require("./airflow-volume-plot.cjs");
const {loadModules} = require("../test/load.cjs");

function timing() {
  const {VZ}=loadModules(["app-planform","app-core","app-physics","app-render3d","app-airflow-volume"]);
  const settings={speed:12,rho:1.225,alpha:4*Math.PI/180,beta:0}, rows=[];
  const run=(name,model,overrides)=>{
    const solve=()=>VZ.airflowVolume.solve(model,{...settings,...overrides});
    solve();
    const ms=[];
    let r;
    for(let i=0;i<7;i++) {
      const start=performance.now();
      r=solve();
      ms.push(performance.now()-start);
    }
    ms.sort((a,b)=>a-b);
    rows.push({name,options:overrides,panels:r.panels.length,lines:r.lines.length,vertices:r.lines.flat().length,medianMs:ms[3],minMs:ms[0],maxMs:ms[6]});
  };
  for(const n of [3,6,12,24,48]) run("isolated rectangular wing",makeWing(),{includeFuselage:false,streamlines:false,spanPanelsPerSide:n});
  for(const options of [{lowDetail:true},{},{density:"high"},{spanPanelsPerSide:12},{spanPanelsPerSide:24}])
    run("stock glider with streamlines",VZ.core.defaultModel(),options);
  return {node:process.version,cpu:os.cpus()[0].model,platform:os.platform(),alphaDeg:4,repetitions:7,warmups:1,rows};
}

function csv(rows) {
  const keys=Object.keys(rows[0]);
  return [keys.join(","),...rows.map(r=>keys.map(k=>r[k]??"").join(","))].join("\n")+"\n";
}

function main([dest,...flags]) {
  if(!dest||dest.startsWith("--")||flags.length>1||flags.some(f=>f!=="--require-validation"))
    throw Error("Usage: node tools/validate-airflow-volume-reference.cjs OUTPUT_DIR [--require-validation]");
  const report=compare();
  fs.mkdirSync(dest,{recursive:true});
  const write=(file,content)=>fs.writeFileSync(path.join(dest,file),content);
  write("comparison.json",JSON.stringify(report,null,2)+"\n");
  write("comparison.svg",plot(report));
  write("physical.csv",csv(report.physical));
  write("numerical.csv",csv(report.numerical.map(({strips,section,...r})=>({...r,sectionRms:section.rms,sectionMaxAbs:section.maxAbsolute}))));
  write("numerical-strips.csv",csv(report.numerical.flatMap(r=>r.strips.map(({measured,predicted,...s})=>({alphaDeg:r.alphaDeg,spanPerSide:r.spanPerSide,...s,externalCl:measured,productionCl:predicted})))));
  write("chordwise.csv",csv(report.chordwise.map(({section,...r})=>({...r,sectionMaxAbs:section.maxAbsolute,sectionRms:section.rms}))));
  write("refinement.csv",csv(report.refinement));
  write("timing.json",JSON.stringify(timing(),null,2)+"\n");
  console.log(JSON.stringify({status:report.status,physicalValidation:report.physicalValidation,matchedMeshes:report.numerical.length,physicalRows:report.physical.length}));
  if(flags.includes("--require-validation")) {
    console.error("Physical validation remains open: experimental uncertainty and approved acceptance limits are unavailable.");
    process.exitCode=2;
  }
}
if(require.main===module) {
  try {main(process.argv.slice(2));}
  catch(error){console.error(error.message);process.exitCode=1;}
}
