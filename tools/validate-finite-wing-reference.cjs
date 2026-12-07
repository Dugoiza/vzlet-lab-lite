const fs = require("node:fs");
const path = require("node:path");
const {compare, fixture} = require("./finite-wing-reference.cjs");
const {plot} = require("./finite-wing-plot.cjs");

function main([dest,...flags]) {
  if (!dest || dest.startsWith("--") || flags.length>1 || flags.some(flag=>flag!=="--require-validation"))
    throw Error("Usage: node tools/validate-finite-wing-reference.cjs OUTPUT_DIR [--require-validation]");
  const report = compare();
  fs.mkdirSync(dest,{recursive:true});
  fs.writeFileSync(path.join(dest,"comparison.json"),JSON.stringify(report,null,2)+"\n");
  const columns = Object.keys(report.rows[0]);
  const csv = report.rows.map(row=>columns.map(key=>row[key]??"").join(","));
  fs.writeFileSync(path.join(dest,"comparison.csv"),[columns.join(","),...csv].join("\n")+"\n");
  fs.writeFileSync(path.join(dest,"comparison.svg"),plot(report));
  const sourceDir = path.join(dest,"source");
  fs.mkdirSync(sourceDir,{recursive:true});
  for (const name of [path.basename(fixture),"REFERENCE.md"])
    fs.copyFileSync(path.join(path.dirname(fixture),name),path.join(sourceDir,name));
  console.log(JSON.stringify({status:report.status,rows:report.rows.length,fixtureSha256:report.sourceProvenance.fixtureSha256}));
  if (flags.includes("--require-validation")) {
    console.error("Physical acceptance limits and uncertainty on measured coefficients are unavailable.");
    process.exitCode = 2;
  }
}

if (require.main===module) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
