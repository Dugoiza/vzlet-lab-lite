"use strict";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const readline = require("node:readline");
const { spawn } = require("node:child_process");

const site = path.resolve(__dirname,"..");
const staged = path.join(site,"release","public-web");
const nativeCsp = require(path.join(site,"src-tauri","tauri.conf.json")).app.security.csp;

function inMemoryStage() {
  // Run the shipping renderer build and stage transforms, keeping generated
  // index/SW bytes in RAM. Verify and reuse existing read-only package assets.
  const outputs=new Map();
  const originals=Object.fromEntries(["writeFileSync","readFileSync","copyFileSync","mkdirSync","rmSync"].map(name=>[name,fs[name]]));
  const within = name=>path.resolve(name).startsWith(staged+path.sep);
  const originalArgs=process.argv;
  const digest=file=>crypto.createHash("sha256").update(originals.readFileSync(file)).digest("hex");
  fs.mkdirSync=name=>{assert(path.resolve(name)===staged || within(name));};
  fs.rmSync=name=>{assert(within(name));assert(!fs.existsSync(name),"Retired staged file requires an authorized cleanup.");};
  fs.writeFileSync=(name,bytes)=>{
    assert(within(name) && ["index.html","sw.js"].includes(path.basename(name)));
    outputs.set(path.resolve(name),Buffer.from(bytes));
  };
  fs.readFileSync=(name,encoding)=>{
    const byteBuffer=typeof name==="string"&&outputs.get(path.resolve(name));
    if (!byteBuffer) return originals.readFileSync(name,encoding);
    const decode=typeof encoding==="string"?encoding:encoding?.encoding;
    return decode?byteBuffer.toString(decode):byteBuffer;
  };
  fs.copyFileSync=(source,destination)=>{
    assert(within(destination));
    const a=fs.statSync(source,{bigint:true}), b=fs.statSync(destination,{bigint:true});
    assert.equal(a.size,b.size,path.basename(destination));
    if (a.dev!==b.dev||a.ino!==b.ino) assert.equal(digest(source),digest(destination),path.basename(destination));
  };
  try {
    process.argv=[...originalArgs,"--desktop-stage"];
    require(path.join(site,"build.cjs"));
    assert(outputs.get(path.join(staged,"index.html")));
    return outputs;
  } finally {
    process.argv=originalArgs;
    Object.assign(fs,originals);
  }
}

async function listen(server) {
  await new Promise((resolve,reject)=>server.once("error",reject).listen(0,"127.0.0.1",resolve));
  return server.address().port;
}

async function openSession(playwrightPath) {
  const {chromium}=require(playwrightPath);
  const memory=inMemoryStage();
  const mime={".html":"text/html; charset=utf-8",".css":"text/css",".js":"text/javascript",".json":"application/json",
    ".png":"image/png",".jpg":"image/jpeg",".webp":"image/webp",".woff2":"font/woff2",".wasm":"application/wasm"};
  const server=http.createServer((req,res)=>{
    const relative=new URL(req.url,"http://127.0.0.1").pathname.replace(/^\/+/,"") || "index.html";
    const file=path.resolve(staged,relative);
    if (!file.startsWith(staged+path.sep)||!(/^[\w./-]+$/.test(relative))) return res.writeHead(404).end();
    const bytes=memory.get(file);
    const local=bytes?null:fs.statSync(file,{throwIfNoEntry:false});
    if (!bytes&&!local?.isFile()) return res.writeHead(404).end();
    const headers={"Content-Type":mime[path.extname(file)]||"application/octet-stream","Content-Length":bytes?.length||local.size};
    if (path.extname(file)===".html") headers["Content-Security-Policy"]=nativeCsp;
    res.writeHead(200,headers);
    if (req.method==="HEAD") return res.end();
    if (bytes) return res.end(bytes);
    fs.createReadStream(file).pipe(res);
  });
  const address="http://127.0.0.1:"+await listen(server);
  const canary=net.createServer();
  const proxy=await listen(canary);
  await new Promise(resolve=>canary.close(resolve));
  let browser;
  try {
    browser=await chromium.launch({channel:"msedge",headless:true,args:["--disable-background-networking","--disable-component-update",
      "--proxy-server=http://127.0.0.1:"+proxy,"--proxy-bypass-list=<-loopback>;127.0.0.1","--enable-unsafe-swiftshader"]});
    const context=await browser.newContext({viewport:{width:1366,height:768},serviceWorkers:"block"});
    await context.route(/^https?:/,route=>new URL(route.request().url()).origin===address?route.continue():route.abort("internetdisconnected"));
    const page=await context.newPage(), errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.goto(address,{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>window.VZ?.projectViews&&window.VZ?.ui?.State?.model);
    return {browser,context,page,errors,address,version:browser.version(),
      close:async()=>{await browser.close();await new Promise(resolve=>server.close(resolve));}};
  } catch(error) {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
    throw error;
  }
}

function constructAndInspect({index,seed}) {
  let state=(seed^Math.imul(index+1,0x85ebca6b))>>>0;
  function rand() {
    state=(state+0x6D2B79F5)>>>0;
    let x=Math.imul(state^(state>>>15),state|1);
    x^=x+Math.imul(x^(x>>>7),x|61);
    return ((x^(x>>>14))>>>0)/4294967296;
  }
  const sample=(low,high)=>low+(high-low)*rand();
  const round=(n,d=5)=>Number(n.toFixed(d));
  const v=(x=0,y=0,z=0)=>({x,y,z});
  const family=["paper","foam","wood"][index%3], variant=Math.floor(index/3);
  const C=VZ.core,G=VZ.partGeometry;
  let model=C.defaultModel();
  const namedPaper=family==="paper"&&variant<VZ.paperPlanesData.length;
  if (namedPaper) model=VZ.studioBlender.paperPlaneToModel(VZ.paperPlanesData[variant],{gsm:80,paperClip:variant%2===0});
  const intentional=[];
  if (!namedPaper) {
    const long=variant%17===0, tiny=variant%23===0;
    model.fuselage.length=round(sample(long?1.6:tiny?.12:.30,long?3.1:tiny?.20:1.2));
    model.fuselage.width=round(sample(.012,.10));
    model.fuselage.height=round(sample(.02,.12));
    model.fuselage.wingStation=round(model.fuselage.length*.38);
    model.fuselage.tailStation=round(model.fuselage.length*.89);
    model.wing.span=round(sample(long?2.4:tiny?.09:.36,long?5.8:tiny?.18:1.79));
    model.wing.rootChord=round(sample(.036,.26));
    model.wing.tipChord=round(model.wing.rootChord*sample(.38,.87));
    model.wing.dihedral=round(sample(0,.28));
    model.wing.leftInstalled=variant%9!==0;
    model.wing.rightInstalled=variant%13!==0;
    model.tail.installed=variant%7!==0;
    model.skin.id=family==="wood"?"balsa":family;
    if (variant%31===0) {model.wing.twist=.1;intentional.push("nonplanar-wing");}
    if (family==="paper") {
      model.paperSourceId="classic-dart";
      model.paperGsm=90;
      intentional.push("unavailable-fold");
    }
    const stockMaterial=family==="wood"?"balsa":family==="foam"?"foam":"custom";
    const piece=(id,x,material)=>{
      const size=v(round(sample(.025,.20)),round(sample(.012,.09)),material==="balsa"?.002:.003);
      return {id,name:id==="stock-root"?"Пластина":"Накладка",type:"box",size,position:v(x,0,.09),
        rotation:v(0,0,round(sample(-.5,.5))),material,mass:material==="custom"?.006:null,color:"#e4cfa3"};
    };
    const support=piece("stock-root",.08,stockMaterial), child=piece("stock-child",.12,stockMaterial);
    support.mount={surface:"fuselage",station:.33,offset:v(0,0,.05)};
    model.parts=[child,support];
    if (variant%13===0) {child.type="cylinder";intentional.push("unsupported-surface");}
    if (variant%11===0) intentional.push("unjoined-part");
    else model.parts[0]=G.jointFromWorld(child,model,support.id,{point:v(.02,0,support.size.z/2),normal:v(0,0,1)});
    if (family!=="paper" && variant%3!==0) {
      model.prop.installed=true;
      model.prop.x=round(model.fuselage.length*.075);
      if (variant%3===2) model.prop.passportId="emax-xa2212-980-9060-v1";
      else model.prop.maxThrust=round(sample(.7,2.5));
      if (variant%4===0) {
        const battery=G.preset("battery",model,"actual-battery");
        model.parts.push(battery);
      }
      if (variant%8===2 && model.prop.passportId) {
        const plate=VZ.drivePassports.mountPlate(model,"actual-mount",{width:36,height:40,thickness:3,screws:3.2,shaft:8});
        model.parts.push(plate.part);
      }
    }
  }
  model.name="Проверка "+family+" "+String(index+1).padStart(4,"0");
  model=C.readModel(model);
  window.overviewAcceptanceFixture={seed,index,model};
  const check=(condition,message)=>{if(!condition)throw Error("case "+index+", seed "+seed+": "+message);};
  const design=JSON.stringify([model.wing,model.fuselage,model.tail,model.prop,model.parts,model.paperSourceId]);
  const requested=index%8===1?"A4-landscape":index%8===2?"A3":"auto";
  const overview=VZ.projectViews.page(model,true,requested), guide=VZ.fabrication.plan(model);
  const svg=new DOMParser().parseFromString(overview.svg,"image/svg+xml").documentElement;
  const packet=new DOMParser().parseFromString(VZ.fabrication.printable(model),"text/html");
  check(svg.localName==="svg","Invalid SVG markup");
  check(packet.body.dataset.revision===overview.revision,"Revision mismatch");
  check(overview.revision===VZ.fabrication.revisionOf({...model,eduProjectId:"random-ui-identity"}),"Journal binding moved drawing revision");
  const [width,height]=requested==="A4-landscape"?[297,210]:overview.format==="A4"?[210,297]:[420,297];
  check(["A4","A3"].includes(overview.format) &&
    svg.getAttribute("width")===width+"mm" && svg.getAttribute("height")===height+"mm","Wrong drawing units");
  check(svg.dataset.projection==="first-angle","Wrong projection");
  const axes=["x","y","z"], rendered=VZ.render3d.buildMesh(model,{lite:true});
  const expected={};
  for(const axis of axes){
    let a=Infinity,b=-Infinity;
    for(const p of rendered.verts){a=Math.min(a,p[axis]);b=Math.max(b,p[axis]);}
    expected[axis]=round((b-a)*1000,3);
    check(Math.abs(overview.dimensions[axis]-expected[axis])<.001,"Envelope differs from mesh "+axis);
  }
  const views=[...svg.querySelectorAll("[data-overview-view]")];
  check(views.map(v=>v.dataset.overviewView).join("/") ==="top/side/front","Some views skipped");
  const drawingBoxes=Object.fromEntries(views.map(view=>[view.dataset.overviewView,view.dataset.drawingBox.split(" ").map(Number)]));
  check(drawingBoxes.top[0]===drawingBoxes.side[0] && drawingBoxes.front[1]===drawingBoxes.side[1] &&
    drawingBoxes.top[1]>drawingBoxes.side[1]+drawingBoxes.side[3] &&
    drawingBoxes.front[0]>drawingBoxes.side[0]+drawingBoxes.side[2],"First-angle homologous coordinates");
  const dimensionLines={};
  for(const view of views){
    const [x,y,w,h]=view.dataset.drawingBox.split(" ").map(Number);
    for(const p of view.querySelectorAll("[data-view-part] path")){
      const nums=(p.getAttribute("d").match(/-?\d+(?:\.\d+)?/g)||[]).map(Number);
      check(nums.length%2===0&&nums.every(Number.isFinite),"Nonfinite path");
      for(let i=0;i<nums.length;i+=2)check(nums[i]>=x-.005&&nums[i]<=x+w+.005&&
        nums[i+1]>=y-.005&&nums[i+1]<=y+h+.005,"Geometry escaped printable view");
    }
    const marker=view.querySelector("[data-overview-dimension]"), axis=marker.dataset.overviewDimension;
    const endpoints=["x1","y1","x2","y2"].map(attr=>Number(marker.getAttribute(attr)));
    check(Math.abs(Math.hypot(endpoints[2]-endpoints[0],endpoints[3]-endpoints[1])-
      expected[axis]/overview.ratio)<.004,"Declared scale does not match extent");
    dimensionLines[axis]=endpoints;
  }
  const guideRows=new Map([...packet.querySelectorAll("[data-fab-part]")].map(r=>[r.dataset.fabPart,r.querySelector("th").textContent]));
  const ordered=[...packet.querySelectorAll("[data-fab-step]")].map(r=>r.dataset.fabStep);
  const diagrams=[...packet.querySelectorAll("[data-diagram-part]")].map(r=>r.dataset.diagramPart);
  const issues=[...packet.querySelectorAll("[data-fab-issue]")].map(row=>row.dataset.fabIssue);
  if(namedPaper&&!guide.paper)intentional.push("unavailable-fold");
  for(const item of model.parts) {
    check(guideRows.has(item.id)&&diagrams.includes(item.id),"Custom component missing illustrated steps "+item.id);
    check([...svg.querySelectorAll("[data-view-part]")].some(g=>g.dataset.viewPart===item.id),"Missing part in projection");
    check(guideRows.get(item.id)===svg.querySelector('[data-view-part="'+item.id+'"]').dataset.partNumber,"Part reference differs");
    if(item.joint)check(ordered.indexOf(item.joint.parentId)<ordered.indexOf(item.id),"Join order incorrect");
    if(!item.joint&&!item.mount)check(issues.includes("isolated"),"Isolated part not flagged");
  }
  if(intentional.includes("unavailable-fold"))check(issues.includes("no-folds"),"Invented folding route");
  if(intentional.includes("unsupported-surface")&&family!=="paper")check(issues.includes("unsupported-shape"),"Unsupported curvature unflagged");
  if(intentional.includes("nonplanar-wing")&&model.wing.leftInstalled+model.wing.rightInstalled>0)
    check(VZ.makerDrawing.blankIssue(model),"Twist slipped into stock cut");
  if(!model.prop.installed)check(!overview.hardware.some(p=>p.role==="drive")&&!guideRows.has("prop"),"Phantom motor");
  if(model.parts.some(p=>p.id==="actual-battery"))check(overview.hardware.some(p=>p.id==="actual-battery"),"Real battery missing");
  if(model.parts.some(p=>p.id==="actual-mount"))check(overview.hardware.some(p=>p.id==="actual-mount"),"Real mount missing");
  return {index,design,model,html:overview.html,revision:overview.revision,ratio:overview.ratio,
    size:expected,format:overview.format,orientation:overview.orientation,formal:overview.formal,
    scaleText:overview.scaleText,dimensionLines,family,
    paper:!!guide.paper,hardware:overview.hardware.length,motor:model.prop.installed,small:overview.small,
    withWarnings:issues.length>0,intentional};
}

function pdfVerifier() {
  const proc=spawn("python",["-u",path.join(__dirname,"verify-overview-pdf.py")],{stdio:["pipe","pipe","inherit"],windowsHide:true});
  const pending=new Map();
  const lines=readline.createInterface({input:proc.stdout});
  lines.on("line",line=>{
    const reply=JSON.parse(line);
    const ticket=pending.get(reply.index);
    pending.delete(reply.index);
    ticket?.resolve(reply);
  });
  function fail(error){for(const ticket of pending.values())ticket.reject(error);pending.clear();}
  proc.on("error",fail);
  proc.on("exit",code=>{if(pending.size||code!==0) fail(Error("PDF verifier exit "+code));});
  return {
    inspect:(entry,bytes)=>new Promise((resolve,reject)=>{
      pending.set(entry.index,{resolve,reject});
      const {index,revision,ratio,size,format,orientation,formal,scaleText,dimensionLines}=entry;
      proc.stdin.write(JSON.stringify({index,revision,ratio,size,format,orientation,formal,scaleText,dimensionLines,pdf:bytes.toString("base64")})+"\n");
    }),
    close:()=>proc.stdin.end()
  };
}

async function main() {
  const [playwrightPath,target,countText]=process.argv.slice(2);
  assert(playwrightPath&&path.isAbsolute(target||""),"Usage: node platform/verify-overview-release.cjs PLAYWRIGHT_PATH EVIDENCE_DIR [CASE_COUNT]");
  const count=Number(countText||1212), seed=20261206;
  assert(Number.isInteger(count)&&count>0);
  const totals={
    seed, requested:count, generated:0, uniqueGeometry:0, guideDocuments:0, actualPdfParsed:0,
    failures:0, casesByFamily:{}, sheetsByFormat:{}, motorPresent:0, realHardwareCases:0, smallDetailCases:0, paperFolds:0,
    intentionalWarnings:{}, intentionallyUnsupportedCases:0, guidesWithWarnings:0, guidesWithoutWarnings:0,
    pdfMinimumTextPt:Infinity, rulerMinMm:Infinity, rulerMaxMm:0
  };
  const hashes=new Set();
  const session=await openSession(playwrightPath);
  totals.renderer=await session.page.locator('meta[name="vzlet-source-sha256"]').getAttribute("content");
  totals.engine=session.version;
  const verifier=pdfVerifier();
  try {
    const printers=await Promise.all([session.context.newPage(),session.context.newPage()]);
    for(let i=0;i<count;i+=10){
      const inputs=Array.from({length:Math.min(10,count-i)},(_,j)=>({index:i+j,seed}));
      const batch=[];
      for(const input of inputs){
        let entry;
        try {entry=await session.page.evaluate(constructAndInspect,input);}
        catch(error){
          const fixture=await session.page.evaluate(()=>window.overviewAcceptanceFixture).catch(()=>null);
          totals.failures++;
          fs.writeFileSync(path.join(target,"failure-"+input.index+".json"),JSON.stringify({input,fixture,error:error.message},null,2));
          throw error;
        }
        totals.generated++;
        const hash=crypto.createHash("sha256").update(entry.design).digest("hex");
        assert(!hashes.has(hash),"Repeated geometry for case "+entry.index);
        hashes.add(hash); totals.uniqueGeometry=hashes.size; totals.guideDocuments++;
        batch.push(entry);
      }
      await Promise.all(printers.map(async(printer,worker)=>{
        for(const entry of batch.filter((_,j)=>j%printers.length===worker)){
          await printer.setContent(entry.html,{waitUntil:"load"});
          const pdf=await printer.pdf({preferCSSPageSize:true,printBackground:true,scale:1});
          const result=await verifier.inspect(entry,pdf);
          totals.actualPdfParsed++;
          if(!result.ok){
            totals.failures++;
            fs.writeFileSync(path.join(target,"failure-"+entry.index+".json"),JSON.stringify({seed,entry,result},null,2));
            fs.writeFileSync(path.join(target,"failure-"+entry.index+".pdf"),pdf);
            throw Error(JSON.stringify(result));
          }
          totals.casesByFamily[entry.family]=(totals.casesByFamily[entry.family]||0)+1;
          const sheet=entry.format+"-"+entry.orientation;
          totals.sheetsByFormat[sheet]=(totals.sheetsByFormat[sheet]||0)+1;
          totals.motorPresent+=Number(entry.motor);
          totals.paperFolds+=Number(entry.paper);
          totals.guidesWithWarnings+=Number(entry.withWarnings);
          totals.guidesWithoutWarnings+=Number(!entry.withWarnings);
          totals.intentionallyUnsupportedCases+=Number(entry.intentional.length>0);
          totals.realHardwareCases+=Number(entry.hardware>1);
          totals.smallDetailCases+=Number(entry.small);
          for(const issue of entry.intentional)totals.intentionalWarnings[issue]=(totals.intentionalWarnings[issue]||0)+1;
          totals.pdfMinimumTextPt=Math.min(totals.pdfMinimumTextPt,result.minimumTextPt);
          totals.rulerMinMm=Math.min(totals.rulerMinMm,result.rulerMm);
          totals.rulerMaxMm=Math.max(totals.rulerMaxMm,result.rulerMm);
        }
      }));
      if(totals.actualPdfParsed%100===0||totals.actualPdfParsed===count)console.log(JSON.stringify(totals));
    }
    assert.deepEqual(session.errors,[]);
  } finally {
    verifier.close();
    await session.close();
    fs.writeFileSync(path.join(target,"Randomized-Overview-Results.json"),JSON.stringify(totals,null,2));
  }
}
if(require.main===module)main().catch(error=>{console.error(error.stack);process.exitCode=1;});
module.exports={openSession};
