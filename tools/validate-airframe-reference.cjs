"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {compare,compareCoupled,fixture:sourceFixture} = require("./airframe-reference.cjs");
const {plot} = require("./airframe-reference-plot.cjs");

function main([dest,...args]) {
  const usage = "Usage: node tools/validate-airframe-reference.cjs OUTPUT_DIR [--require-validation] [--fixture PATH]";
  if (!dest || dest.startsWith("--")) throw Error(usage);
  let strict = false, fixture;
  while (args.length) {
    const flag = args.shift();
    if (flag==="--require-validation" && !strict) strict = true;
    else if (flag==="--fixture" && !fixture && args[0] && !args[0].startsWith("--")) fixture = args.shift();
    else throw Error(usage);
  }
  const report = compare(fixture);
  const coupled = compareCoupled(report);
  fs.mkdirSync(dest,{recursive:true});
  const archive = path.join(dest,"source");
  fs.mkdirSync(archive,{recursive:true});
  fs.copyFileSync(fixture??sourceFixture,path.join(archive,path.basename(sourceFixture)));
  fs.copyFileSync(path.join(path.dirname(sourceFixture),"REFERENCE.md"),path.join(archive,"REFERENCE.md"));
  const write = (name,data)=>fs.writeFileSync(path.join(dest,name),data);
  write("model.json",JSON.stringify(report.model.project,null,2)+"\n");
  for(const [name,data] of [["comparison",report],["coupled-balance",coupled]]){
    write(name+".json",JSON.stringify(data,null,2)+"\n");
    write(name+".svg",plot(data));
    const keys=Object.keys(data.rows[0]);
    write(name+".csv",[keys.join(","),...data.rows.map(r=>keys.map(k=>r[k]).join(","))].join("\n")+"\n");
  }
  console.log(JSON.stringify({status:report.status,physicalValidation:report.physicalValidation,rows:report.rows.length}));
  if (strict) {
    console.error("Physical validation remains open. Experimental uncertainty and acceptance limits are unavailable.");
    process.exitCode = 2;
  }
}
if (require.main===module) {
  try { main(process.argv.slice(2)); } catch(error) { console.error(error.message); process.exitCode=1; }
}
