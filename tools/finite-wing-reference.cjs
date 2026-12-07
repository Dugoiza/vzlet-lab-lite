const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const {spawnSync} = require("node:child_process");
const {loadModules, SRC} = require("../test/load.cjs");
const {metrics} = require("./reference-metrics.cjs");

const fixture = path.join(__dirname, "../test/fixtures/finite-wing-validation/nasa-tp3151.json");
const fixturePin = "a18f3f24ec6fe8c4d4b953214a89c14c6cb6b8e78280e4e79262a23306173ca7";
const orders = [7, 15, 31, 63];
const {VZ} = loadModules(["app-planform", "app-core", "app-section-flow"]);
const digest = bytes => crypto.createHash("sha256").update(bytes).digest("hex");

function readReference(file = fixture) {
  const bytes = fs.readFileSync(file);
  if (digest(bytes) !== fixturePin) throw Error("SHA-256 mismatch for NASA TP-3151 fixture");
  return JSON.parse(bytes);
}

function makeWing({aspectRatio, chordIn}) {
  const chordM = chordIn * 0.0254, spanM = aspectRatio * chordM;
  const model = VZ.core.defaultModel();
  Object.assign(model.wing, {span:spanM, rootChord:chordM, tipChord:chordM, twist:0, dihedral:0, sweep:0, incidence:0,
    airfoil:"classic",leftInstalled:true,rightInstalled:true,leftSpanScale:1,rightSpanScale:1,planform:null,spanSections:null});
  model.tail.installed = model.upperWing.installed = model.prop.installed = false;
  const g = VZ.core.wingGeometry(model);
  const dimensions = [[g.installedSpan,spanM], [g.installedArea,spanM*chordM], [g.installedAr,aspectRatio],
    [g.rootChord,chordM], [g.tipChord,chordM], [g.left.reach,spanM/2], [g.right.reach,spanM/2]];
  if (!dimensions.every(([actual,expected])=>Math.abs(actual-expected)<1e-10))
    throw Error("Installed rectangular wing differs from reference geometry");
  return {model, geometry:{chordM,spanM:g.installedSpan,areaM2:g.installedArea,aspectRatio:g.installedAr}};
}

function interpolate(points, eta) {
  if (!Number.isFinite(eta) || eta<points[0].eta || eta>points.at(-1).eta) throw Error("Station outside computed wing");
  const i = points.findIndex(p=>p.eta>=eta);
  const hi = points[i];
  if (hi.eta===eta) return hi.cl;
  const lo = points[i-1];
  return lo.cl+(hi.cl-lo.cl)*(eta-lo.eta)/(hi.eta-lo.eta);
}

function compare(file = fixture) {
  const source = readReference(file);
  const {model,geometry} = makeWing(source.geometry);
  const {chordM,spanM,areaM2} = geometry;
  const speedMps = 12, rhoKgM3 = 1.225, qPa = 0.5*rhoKgM3*speedMps**2;
  const git = spawnSync("git", ["rev-parse","HEAD"], {cwd:__dirname,encoding:"utf8"});
  const rows = [];
  const cases = source.cases.map(({alphaDeg,scope,integrated,stations,omissions})=>{
    function run(harmonics, angleDeg=alphaDeg) {
      const args = [model,angleDeg*VZ.core.D2R,speedMps,rhoKgM3];
      // The reference prediction follows the same four-argument call as the tunnel view.
      const result = harmonics===15 ? VZ.sectionFlow.liftingLine(...args) : VZ.sectionFlow.liftingLine(...args,{harmonics});
      if (!result) throw Error("Lifting-line solution unavailable at "+angleDeg+" degrees");
      const points = result.span.map(({x,y})=>({eta:x/(spanM/2),cl:y/(qPa*chordM)}));
      return {CL:result.cl,points,stationCl:stations.map(({eta})=>interpolate(points,eta))};
    }
    const runs = orders.map(order=>run(order));
    const base = runs[orders.indexOf(15)];
    const negative = run(15,-alphaDeg);
    const quadratureCL = base.points.slice(1).reduce((sum,p,i)=>{
      const previous = base.points[i];
      return sum+(p.eta-previous.eta)*(p.cl+previous.cl)/2*(spanM/2)*chordM/areaM2;
    },0);
    function row(quantity,eta,measured,predicted,region) {
      return {alphaDeg,scope,quantity,eta,region,measured,predicted,residual:predicted-measured};
    }
    const total = row("CL",null,integrated.cl,base.CL,"whole wing");
    const sections = stations.map(({eta,cl},i)=>row("cl",eta,cl,base.stationCl[i],eta<0.90?"inboard":"tip"));
    rows.push(total,...sections);
    const summary = Object.fromEntries(["inboard","tip"].map(region=>[region,metrics(sections.filter(row=>row.region===region))]));
    const convergence = runs.map((run,i)=>{
      const finer = runs[i+1];
      return {harmonics:orders[i],CL:run.CL,stationCl:run.stationCl,nextHarmonics:orders[i+1]??null,
        deltaCLToNext:finer?finer.CL-run.CL:null,
        maxAbsStationDeltaToNext:finer?Math.max(...finer.stationCl.map((cl,j)=>Math.abs(cl-run.stationCl[j]))):null};
    });
    const checks = {nativeSampleCount:base.points.length, quadratureCL, quadratureMinusModelCL:quadratureCL-base.CL,
      maxMirrorClDifference:Math.max(...base.points.map((p,i)=>Math.abs(p.cl-base.points.at(-1-i).cl))),
      oppositeAngleCL:negative.CL,angleReversalSumCL:negative.CL+base.CL,
      positiveLiftAtPositiveAngle:base.CL>0 && base.stationCl.every(cl=>cl>0),
      maxAbsTipCl:Math.max(Math.abs(base.points[0].cl),Math.abs(base.points.at(-1).cl))};
    return {alphaDeg,scope,summary,omissions,convergence,checks,modelCurve:base.points.slice(32)};
  });
  return {status:"diagnostic",gitHead:git.status===0?git.stdout.trim():null,runtime:process.version,
    runnerSha256:digest(fs.readFileSync(path.join(__dirname,"validate-finite-wing-reference.cjs"))),
    comparisonSha256:digest(fs.readFileSync(__filename)),
    sourceProvenance:{title:"NACA 0015 Wing Pressure and Trailing Vortex Measurements (NASA TP-3151)",
      url:"https://ntrs.nasa.gov/citations/19920001763", figures:"6 (stations), 24 (section lift), 25 (wing lift)",
      fixture:path.basename(fixture),fixtureSha256:fixturePin,pdfSha256:source.source.pdfSha256,
      conditions:source.conditions,geometry:source.geometry,reynolds:source.reynolds,
      digitization:source.digitization}, model:{entry:"VZ.sectionFlow.liftingLine",geometry,section:model.wing.airfoil,
      slopePerRad:VZ.core.AIRFOILS[model.wing.airfoil].clSlope,zeroAngleCl:VZ.core.AIRFOILS[model.wing.airfoil].cl0,
      harmonics:15,speedMps,rhoKgM3,qPa, normalization:"CL = L/(q S); cl = Lprime/(q c). Fixed model scales cancel in coefficients.",
      implementationSha256:Object.fromEntries(["app-section-flow.js","app-core.js","app-planform.js"].map(name=>[name,digest(fs.readFileSync(path.join(SRC,name)))]))},
    method:"Signed residual = predicted minus measured. Linear interpolation in y/s on 65 native samples. Inboard y/s < 0.90; tip y/s >= 0.90. Each group weights each measured station equally.",
    limitations:["Span is reconstructed from the published nominal full-wing AR 6.6 and 20.4-inch chord. The separately rounded span dimension in figure 4 can differ.",
      "The endplate-mounted semispan is approximated by a symmetric isolated full wing in free air using the stock section slope. No fit to the measured data.",
      "NACA 0015 thickness, viscous separation, Reynolds effects, tunnel walls, model supports and tip vortex structure are unresolved.",
      "No wall correction applied to this comparison. Instrument uncertainty on the resulting coefficients and approved physical acceptance limits are unavailable."],
    cases,rows};
}

module.exports = {compare, interpolate, readReference, fixture};
