"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const {spawnSync} = require("node:child_process");
const {loadModules, SRC} = require("../test/load.cjs");
const {metrics} = require("./reference-metrics.cjs");

const fixture = path.join(__dirname, "../test/fixtures/whole-airframe-validation/nasa-tn-d5700.json");
const fixturePin = "50d01bf811583f5c80e7b0b62b0d32bd0cd65a59c2bc8172f6142395a4f556dd";
const names = ["app-planform","app-core","app-physics","app-section-flow"];
const {VZ} = loadModules([...names,"app-airflow-volume"]);
const foot = 0.3048;
const controls = Object.freeze({flap:0,aileron:0,elevator:0,rudder:0});
const digest = bytes => crypto.createHash("sha256").update(bytes).digest("hex");

function readReference(file = fixture) {
  const canonicalText = fs.readFileSync(file,"utf8").replace(/\r\n/g,"\n");
  if (digest(canonicalText) !== fixturePin) throw Error("SHA-256 mismatch for NASA TN D-5700 fixture");
  return JSON.parse(canonicalText);
}

function reconstruct(g) {
  const m = VZ.core.defaultModel();
  const side = g.figure2.sidePx, plan = g.figure2.planPx;
  const ftPerPx = g.lengthFt/(side.aftLimit[0]-side.nose[0]);
  const stationZeroFt = (side.stationZero[0]-side.nose[0])*ftPerPx;
  const ref = g.momentCenter;
  const reference = {x:(stationZeroFt+ref.aftOfStationZeroFt)*foot,y:0,z:-ref.belowReferenceLineFt*foot};
  const rootChordFt = 2*g.areaFt2/g.spanFt-g.wingTipChordFt;
  const rootQuarterYPx = .75*side.wingRootLE[1]+.25*side.wingRootTE[1];
  const wingZ = (side.referenceLine[1]-rootQuarterYPx)*ftPerPx*foot;
  const dihedral = g.wingDihedralDeg*VZ.core.D2R;
  function sections(tipTwistDeg) {
    return [{t:0,riseM:0,twist:0},{t:1,riseM:g.spanFt*foot/2*Math.tan(dihedral),twist:tipTwistDeg*VZ.core.D2R}];
  }
  m.name = "NASA TN D-5700 · fixed tunnel geometry";
  Object.assign(m.wing,{span:g.spanFt*foot,rootChord:rootChordFt*foot,tipChord:g.wingTipChordFt*foot,
    airfoil:"laminar",sweep:0,incidence:g.wingIncidenceDeg*VZ.core.D2R,dihedral,mountZ:wingZ,
    spanSections:{left:sections(g.leftTipIncidenceRelativeRootDeg),right:sections(0)}});
  const tailChordFt = (g.tailRootChordFt+g.tailTipChordFt)/2;
  const tailCentroidEta = (g.tailRootChordFt+2*g.tailTipChordFt)/(3*(g.tailRootChordFt+g.tailTipChordFt));
  const rootMid = (plan.tailRootLE[0]+plan.tailRootTE[0])/2, tipMid = (plan.tailTipLE[0]+plan.tailTipTE[0])/2;
  const tailMidX = reference.x + (rootMid+tailCentroidEta*(tipMid-rootMid)-plan.momentCenter[0])*ftPerPx*foot;
  const tailZ = (side.referenceLine[1]-(side.tailLE[1]+side.tailTE[1])/2)*ftPerPx*foot;
  // Exposed fin above fuselage centreline silhouette, traced on the same Fig. 2 side view.
  const finPolygonPx = [[954,1450],[1021,1366],[1043,1355],[1095,1349],[1062,1460]];
  const finAreaPx = Math.abs(finPolygonPx.reduce((sum,[x,y],i)=>{
    const [u,v] = finPolygonPx[(i+1)%finPolygonPx.length];
    return sum+x*v-u*y;
  },0))/2;
  const finHeightM = (1460-1349)*ftPerPx*foot;
  Object.assign(m.fuselage,{length:g.lengthFt*foot,width:102*ftPerPx*foot,height:114*ftPerPx*foot,
    wingStation:reference.x-ref.macFraction*g.macFt*foot,tailStation:tailMidX-tailChordFt*foot/2});
  Object.assign(m.tail,{hSpan:g.tailSpanFt*foot,hChord:tailChordFt*foot,hIncidence:0,
    mountZ:tailZ-.01,vHeight:finHeightM,vChord:finAreaPx*(ftPerPx*foot)**2/finHeightM,
    arm:tailMidX-(m.fuselage.wingStation+.25*g.macFt*foot)});
  const model = VZ.core.readModel(m);
  const built = VZ.core.wingGeometry(model);
  if (Math.abs(built.installedArea-g.areaFt2*foot**2)>1e-9 || Math.abs(built.installedSpan-g.spanFt*foot)>1e-9)
    throw Error("Installed wing geometry differs from published area or span");
  return {model,reference,geometry:{datum:"Nose tip x=0, centre plane y=0, fuselage reference line z=0. Metres aft/right/up.",
    stationZeroFt,ftPerPx,rootChordFt,wingRootQuarterChordZM:wingZ,wingMacM:built.mac,
    tailMidXM:tailMidX,tailMidZM:tailZ,tailAreaM2:m.tail.hChord*m.tail.hSpan,finPolygonPx,finAreaM2:m.tail.vChord*m.tail.vHeight,
    surfaces:VZ.physics.buildSurfaces(model).map(({id,area,pos,incidence,ar})=>({id,areaM2:area,positionM:pos,incidenceRad:incidence,aspectRatio:ar}))}};
}

function slope(rows, key) {
  const mean = f=>rows.reduce((sum,r)=>sum+r[f],0)/rows.length;
  const a = mean("alphaDeg"), b = mean(key);
  return rows.reduce((sum,r)=>sum+(r.alphaDeg-a)*(r[key]-b),0)/rows.reduce((sum,r)=>sum+(r.alphaDeg-a)**2,0);
}

function compare(file = fixture) {
  const source = readReference(file), g = source.geometry;
  const {model,reference,geometry} = reconstruct(g);
  const speedMps = source.conditions.velocityFtS*foot, densityKgM3 = 1.225;
  const qPa = .5*densityKgM3*speedMps**2, areaM2 = g.areaFt2*foot**2, macM = g.macFt*foot;
  const rows = [];
  for (const nominal of [-4,-2,0,2,4,6,8]) {
    const sample = source.points.find(p=>p.nominalAlphaDeg===nominal);
    for (const [field,quantity] of [["cl","CL"],["cd","CD"],["cm","Cm"]]) {
      const {alphaDeg,value} = sample[field];
      const result = VZ.sectionFlow.balance(model,speedMps,densityKgM3,alphaDeg*VZ.core.D2R,0,controls,{reference});
      const predicted = {CL:result.lift,CD:result.drag,Cm:result.moment.y/macM}[quantity]/(qPa*areaM2);
      rows.push({nominalAlphaDeg:nominal,quantity,alphaDeg,measured:value,predicted,residual:predicted-value});
    }
  }
  const summary = summarize(rows,["CL","CD","Cm"]);
  const git = spawnSync("git",["rev-parse","HEAD"],{cwd:__dirname,encoding:"utf8"});
  return {status:"diagnostic",physicalValidation:"open",gitHead:git.status===0?git.stdout.trim():null,runtime:process.version,
    sourceProvenance:{...source.source,figure:4,fixture:path.basename(fixture),fixtureSha256:fixturePin,
      fixtureHashBasis:"UTF-8 text with CRLF normalized to LF; PDF and raster hashes are byte-exact.",geometry:g,conditions:source.conditions,digitization:source.digitization},
    model:{entry:"VZ.sectionFlow.balance",project:model,geometry,reference,controls,betaDeg:0,speedMps,densityKgM3,qPa,
      areaM2,macM,testMassKg:null,testCgM:null,normalization:"CL=L/(qS), CD=D/(qS), Cm=My/(qS*published MAC); My positive nose-up. Beta=0: stability and body pitch axes coincide.",
      implementationSha256:Object.fromEntries(names.map(name=>[name+".js",digest(fs.readFileSync(path.join(SRC,name+".js")))]))},
    method:"Equal weight per measured marker. Evaluate each coefficient at its own digitized abscissa. Residual = model minus measured. Slopes are ordinary least-squares trends over the seven points per coefficient.",
    toolsSha256:Object.fromEntries(["airframe-reference.cjs","validate-airframe-reference.cjs","airframe-reference-plot.cjs","reference-metrics.cjs"].map(name=>[name,digest(fs.readFileSync(path.join(__dirname,name)))])),
    limitations:[
      "Figure 4 measures the entire full-scale airplane. The balance sums wing, stabilizer and fin forces. Body forces, body/wing interference, section pitching moments and tunnel supports are unresolved. CD residuals compare partial surface drag with total aircraft drag.",
      "The production laminar section substitutes for the modified NACA 642A215. The model uses prescribed section coefficients, two wing panels, a constant horizontal-tail downwash and stock tail airfoil/aspect ratios. No tuning to the measured curves.",
      "Straight leading-edge trapezoid aligned to the published MAC leading edge. Area and tip chord set the equivalent root chord. The inboard glove is omitted. Left twist is linearly interpolated; the right wing is untwisted.",
      "The neutral all-moving horizontal tail and zero controls are assumptions where Figure 4 does not give the settings. The area-equivalent rectangle is placed at the planform area centroid of the drawn tail. The production kernel uses its mid-chord.",
      "Figure 2 customary dimensions govern. Some printed metric equivalents differ. The scan supplies approximate wing height, nose offset, tail location, exposed fin area and fuselage envelope. The fin uses the kernel's shared tail station and fixed 0.03 m vertical force location.",
      "Density is nominal; the reference gives velocity and Reynolds number. Dimensional loads and product mass/CG are not measurements. The tunnel reference point is independent of mass. Material and fuselage envelope settings do not enter this aerodynamic summation.",
      "Scan-reading precision is separate from experimental uncertainty. Instrument uncertainty on these coefficients and authorized physical acceptance tolerances are unavailable. The comparison covers a limited pre-stall range, without flight or post-stall validation."
    ],summary,rows};
}

function summarize(rows,quantities) {
  const summary = {};
  for (const quantity of quantities) {
    const points = rows.filter(r=>r.quantity===quantity);
    const measuredSlopePerDeg = slope(points,"measured"), predictedSlopePerDeg = slope(points,"predicted");
    summary[quantity] = {...metrics(points),measuredSlopePerDeg,predictedSlopePerDeg,
      slopeResidualPerDeg:predictedSlopePerDeg-measuredSlopePerDeg,
      zeroNominal:points.find(r=>r.nominalAlphaDeg===0),maxAbsResidualRow:points.reduce((a,b)=>Math.abs(a.residual)>Math.abs(b.residual)?a:b)};
  }
  return summary;
}

function compareCoupled(baseline) {
  const {project,reference,speedMps,densityKgM3,qPa,areaM2,macM}=baseline.model;
  const qS=qPa*areaM2;
  const rows=baseline.rows.map(({nominalAlphaDeg,alphaDeg,quantity,measured})=>{
    const loads=VZ.sectionFlow.vortexBalance(project,speedMps,densityKgM3,alphaDeg*VZ.core.D2R,0,controls,{reference});
    if(loads.mode!=="attached")throw Error("Vortex balance at "+alphaDeg+"°: "+loads.description);
    if(quantity==="CD")return {nominalAlphaDeg,quantity:"CDi",alphaDeg,predicted:loads.drag/qS};
    const predicted=quantity==="CL"?loads.lift/qS:loads.moment.y/(qS*macM);
    return {nominalAlphaDeg,quantity,alphaDeg,measured,predicted,residual:predicted-measured};
  });
  return {status:"diagnostic",physicalValidation:"open",gitHead:baseline.gitHead,runtime:baseline.runtime,
    method:"vortex-surface-balance-v1",sourceProvenance:baseline.sourceProvenance,toolsSha256:baseline.toolsSha256,
    model:{entry:"VZ.sectionFlow.vortexBalance",project,reference,controls,betaDeg:0,speedMps,densityKgM3,qPa,areaM2,macM,
      spanPanelsPerSide:12,includeFuselage:true,streamlines:false,testMassKg:null,testCgM:null,
      implementationSha256:{...baseline.model.implementationSha256,"app-airflow-volume.js":digest(fs.readFileSync(path.join(SRC,"app-airflow-volume.js")))}},
    limitations:[
      "Figure 4 gives full-aircraft CL and Cm. Loads here come from the lifting surfaces. The fuselage modifies local velocity. Section pitching moments and direct body loads are omitted.",
      "Signed induced drag (CDi) is the near-field projection of lifting-surface forces at the total-drag markers' angles. This approximation can give negative values, which are retained. Net aircraft drag includes additional loads. The source gives no measured induced drag. Profile, viscous and hardware drag are omitted.",
      "The reconstruction substitutes the production laminar section and tapered tail geometry. The clean, neutral-control case covers seven pre-stall angles per series. Instrument uncertainty and physical acceptance limits are unavailable."
    ],summary:summarize(rows,["CL","Cm"]),rows};
}

module.exports = {compare,compareCoupled,readReference,reconstruct,fixture,fixturePin};
