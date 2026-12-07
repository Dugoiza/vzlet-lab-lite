const {before,test} = require('node:test');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {loadModules} = require('./load.cjs');
const {VZ} = loadModules(['app-planform','app-part-geometry','app-core','app-cad-bridge']);

const part = {id:'plate',name:'Plate',type:'box',size:{x:.04,y:.03,z:.01},
  rotation:{x:0,y:0,z:Math.PI/2},position:{x:.1,y:.2,z:.03},material:'plastic',mass:null,color:'#009988'};
const plane = {axis:'y',atM:.006};
const drill = {kind:'drill',centerM:{x:.004,y:0,z:.001},direction:{x:0,y:1,z:0},radiusM:.002,lengthM:.06};
const near = (actual,expected,tol=1e-12) => assert.ok(Math.abs(actual-expected)<tol,actual+' vs '+expected);
const base = VZ.partGeometry.solidInput(part,[],[]);
let response,requests=0;
async function run(data){
  response=null;
  await self.onmessage({data});
  assert.ok(response);
  return response;
}
before(async()=>{
  global.self={location:{href:pathToFileURL(require.resolve('replicad-opencascadejs/wasm')).href},
    postMessage:data=>{response=data}};
  await import('../src/app-cad-worker.mjs');
  global.document={baseURI:'http://localhost/'};
  global.location={protocol:'http:'};
  global.Worker=class {
    postMessage(data){
      requests++;
      setImmediate(async()=>{
        if(this.terminated)return;
        const value=await run(structuredClone(data));
        this.onmessage?.({data:value});
      });
    }
    terminate(){this.terminated=true}
  };
});

test('one bridge request splits drilled rotated stock; shared bore and both local STEP recipes survive readback',async t=>{
  const old=JSON.stringify(part);
  const count=requests;
  const pair=await VZ.cadBridge.splitPair(part,[],undefined,[drill],plane);
  assert.equal(requests,count+1);
  assert.equal(JSON.stringify(part),old);
  assert.deepEqual([pair.cutSection.axis,pair.cutSection.atM,pair.cutSection.loops.length],['y',.006,2]);
  const area=.04*.01-Math.PI*.002**2;
  for(const keep of ['negative','positive']){
    const cad=pair[keep],sample={...part,cad};
    assert.equal(VZ.partGeometry.activeCad(sample),cad);
    assert.equal(cad.schema,2);
    assert.deepEqual(cad.operations,[drill,{kind:'split',...plane,keep}]);
    near(cad.volumeM3,area*(keep==='negative'?.021:.009));
    const localY=cad.mesh.vertices.filter((_,i)=>i%3===1);
    near(keep==='negative'?Math.max(...localY):Math.min(...localY),plane.atM);
    const worldX=VZ.partGeometry.mesh(sample).verts.map(v=>v.x);
    near(keep==='negative'?Math.min(...worldX):Math.max(...worldX),part.position.x-plane.atM);
    const replay=await run({kind:'profile-solid',...base,operations:cad.operations,exportStep:true});
    assert.equal(replay.ok,true,replay.error);
    near(replay.volumeM3,cad.volumeM3);
    for(const axis of ['x','y','z'])near(cad.centroidM[axis],replay.centroidM[axis]);
    for(const axis of Object.keys(cad.inertiaM2))near(cad.inertiaM2[axis],replay.inertiaM2[axis]);
    const restored=await run({kind:'step-import',stepBytes:new TextEncoder().encode(replay.stepText).buffer});
    assert.equal(restored.ok,true,restored.error);
    near(restored.volumeM3,cad.volumeM3);
    t.diagnostic(JSON.stringify({keep,volumeM3:cad.volumeM3,stepVolumeM3:restored.volumeM3,triangles:cad.mesh.triangles.length/3}));
  }
  assert.notEqual(pair.negative.operations[0],pair.positive.operations[0]);
  assert.notEqual(pair.negative.holes,pair.positive.holes);
});

test('coplanar shoulder contributes only its shared material to the new cut surface',async()=>{
  const union={kind:'union',tool:{sizeM:{x:.01,y:.01,z:.006},centerM:{x:.025,y:0,z:0}}};
  const r=await run({kind:'profile-split-pair',...base,operations:[union],plane:{axis:'x',atM:.02}});
  assert.equal(r.ok,true,r.error);
  assert.equal(r.cutSection.loops.length,1);
  const loop=r.cutSection.loops[0];
  near(Math.max(...loop.map(p=>p[0]))-Math.min(...loop.map(p=>p[0])),.01);
  near(Math.max(...loop.map(p=>p[1]))-Math.min(...loop.map(p=>p[1])),.006);
});

test('rejects disconnected side and excess history atomically, then handles a new split',async()=>{
  const fork=[[-.02,-.015],[.02,-.015],[.02,.015],[.01,.015],[.01,-.005],[-.01,-.005],[-.01,.015],[-.02,.015]];
  const failed=await run({kind:'profile-split-pair',...base,profile:fork,plane});
  assert.equal(failed.ok,false);
  assert.match(failed.error,/раздельные тела/);
  assert.equal(failed.negative,undefined);
  const full=await run({kind:'profile-split-pair',...base,operations:Array(16).fill(drill),plane});
  assert.equal(full.ok,false);
  assert.match(full.error,/16/);
  const aborted=AbortSignal.abort();
  const count=requests;
  await assert.rejects(VZ.cadBridge.splitPair(part,[],aborted,[],plane),{name:'AbortError'});
  assert.equal(requests,count);
  const controller=new AbortController();
  const pending=VZ.cadBridge.splitPair(part,[],controller.signal,[],plane);
  controller.abort();
  await assert.rejects(pending,{name:'AbortError'});
  assert.equal(requests,count+1);
  const recovered=await VZ.cadBridge.splitPair(part,[],undefined,[],plane);
  near(recovered.negative.volumeM3+recovered.positive.volumeM3,.04*.03*.01);
  const valid=await run({kind:'profile-split-pair',...base,plane});
  assert.equal(valid.ok,true,valid.error);
});

test('scaled mirrored STEP stock splits at its scaled local station with legacy holes and no prefix array',async t=>{
  const source=await run({kind:'profile-solid',...base,exportStep:true});
  assert.equal(source.ok,true,source.error);
  const imported=await run({kind:'step-import',stepBytes:new TextEncoder().encode(source.stepText).buffer});
  assert.equal(imported.ok,true,imported.error);
  const sizeM=Object.fromEntries(Object.entries(imported.sizeM).map(([axis,n])=>[axis,2*n]));
  const r=await run({kind:'profile-split-pair',brep:{text:imported.brepText,scale:2,mirrored:true},
    holes:[{x:.005,y:0,radiusM:.003}],sizeM,plane:{axis:'z',atM:.004}});
  assert.equal(r.ok,true,r.error);
  const area=.08*.06-Math.PI*.003**2;
  near(r.negative.volumeM3,area*.014);
  near(r.positive.volumeM3,area*.006);
  assert.equal(r.cutSection.loops.length,2);
  t.diagnostic(JSON.stringify({scale:2,stationZM:.004,negativeM3:r.negative.volumeM3,positiveM3:r.positive.volumeM3}));
});

test('a single cut preserves three U-stock fragments and their individually replayable STEP recipes',async t=>{
  const profile=[[-20,-12.5],[20,-12.5],[20,17.5],[10,17.5],[10,-2.5],[-10,-2.5],[-10,17.5],[-20,17.5]]
    .map(pair=>pair.map(mm=>mm/1000));
  const plane={axis:'y',atM:.0075};
  const request={...base,profile,kind:'profile-split-fragments',plane,maxParts:3};
  const first=await run(request);
  assert.equal(first.ok,true,first.error);
  assert.deepEqual(first.fragments.map(f=>f.keep),['negative','positive','positive']);
  assert.equal(first.cutSection.loops.length,2);
  const capBounds=first.cutSection.loops.map(loop=>[0,1].flatMap(axis=>{
    const coords=loop.map(p=>p[axis]*1000);
    return [Math.min(...coords),Math.max(...coords)].map(Math.round);
  })).sort((a,b)=>a[0]-b[0]);
  assert.deepEqual(capBounds,[[-20,-10,-5,5],[10,20,-5,5]]);
  const expected=[[6000,0],[1000,-.015],[1000,.015]];
  for(const [index,{volumeM3,centroidM,keep,fragmentPointM}] of first.fragments.entries()){
    const [volume,x]=expected[index];
    near(volumeM3,volume*1e-9);
    near(centroidM.x,x);
    assert.equal(fragmentPointM===undefined,index===0);
    const operation={kind:'split',...plane,keep,...(fragmentPointM && {fragmentPointM})};
    const replay=await run({...request,kind:'profile-solid',operations:[operation],exportStep:true});
    assert.equal(replay.ok,true,replay.error);
    near(replay.centroidM.x,x);
    near(replay.volumeM3,volumeM3);
    const imported=await run({kind:'step-import',stepBytes:new TextEncoder().encode(replay.stepText).buffer});
    assert.equal(imported.ok,true,imported.error);
    near(imported.volumeM3,volumeM3);
    t.diagnostic(JSON.stringify({keep,fragmentPointM,centroidM,volumeMm3:volumeM3*1e9,stepVolumeMm3:imported.volumeM3*1e9}));
  }
  for(const fragmentPointM of [undefined,null,{x:0,y:.015,z:0}]){
    const replay=await run({...request,kind:'profile-solid',operations:[{kind:'split',...plane,keep:'positive',fragmentPointM}]});
    assert.equal(replay.ok,false);
  }
  for(const invalid of [{maxParts:2},{maxParts:65},{maxParts:2.5},{plane:{...plane,atM:.02}}]){
    const rejected=await run({...request,...invalid});
    assert.equal(rejected.ok,false);
    assert.equal(rejected.fragments,undefined);
  }
  const rebuilt=await run({...request,profile:[...profile.slice(3),...profile.slice(0,3)]});
  assert.equal(rebuilt.ok,true,rebuilt.error);
  assert.deepEqual(rebuilt.fragments.map(f=>f.fragmentPointM),first.fragments.map(f=>f.fragmentPointM));
});

test('two fragments touching along a notch reject an ambiguous point on their common edge',async()=>{
  const profile=[[-.02,-.01],[.02,-.01],[.02,.02],[.012,.02],[0,0],[-.012,.02],[-.02,.02]];
  const plane={axis:'y',atM:0};
  const input={...base,profile,plane,maxParts:3};
  const preview=await run({...input,kind:'profile-split-fragments'});
  assert.equal(preview.ok,true,preview.error);
  assert.deepEqual(preview.fragments.map(f=>Math.round(f.volumeM3*1e9)),[4000,2800,2800]);
  const replay=await run({...input,kind:'profile-solid',operations:[
    {kind:'split',...plane,keep:'positive',fragmentPointM:{x:0,y:0,z:0}}]});
  assert.equal(replay.ok,false);
  assert.equal(replay.mesh,undefined);
});
