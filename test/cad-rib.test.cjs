const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {loadModules}=require('./load.cjs');
const {VZ}=loadModules(['app-planform','app-part-geometry','app-core','app-physics','app-render3d']);
const {core:C,partGeometry:G,render3d:R}=VZ;

test('precise rib engine is a bundled asset with recorded licenses',()=>{
  const base=path.join(__dirname,'..','assets','vendor');
  assert(fs.statSync(path.join(base,'replicad-cad-worker.js')).size>100000);
  assert(fs.statSync(path.join(base,'replicad_single.wasm')).size>10000000);
  assert.match(fs.readFileSync(path.join(base,'licenses','replicad-MIT.txt'),'utf8'),/Permission is hereby granted/);
  assert.match(fs.readFileSync(path.join(base,'licenses','replicad-opencascadejs-LGPL-2.1.txt'),'utf8'),/LESSER GENERAL PUBLIC LICENSE/);
});

test('CAD body volume and local centroid feed the shared physical model and render mesh',()=>{
  const model=C.defaultModel(),rib=G.preset('rib-left',model,'rib-cad');
  const base=G.properties(rib),radius=.0028;
  const cad={schema:1,kind:'airfoil-rib',holeRadiusM:radius,
    signature:G.cadSignature(rib,radius),volumeM3:base.volume*.72,
    centroidM:{x:.001,y:0,z:0},mesh:{
      vertices:[0,0,0,.01,0,0,0,.004,0,0,0,.003],
      triangles:[0,1,2,0,1,3,0,2,3,1,2,3]
    }};
  rib.cad=cad;model.parts=[rib];
  const p=G.properties(rib),mesh=G.mesh(rib),mp=C.massProps(model);
  assert.equal(p.volume,cad.volumeM3);
  assert.ok(p.mass<base.mass);
  assert.ok(p.center.x>rib.position.x);
  assert.equal(mesh.faces.length,4);
  assert.ok(G.mesh(rib,true).faces.length>4,'low-power view uses the original lightweight outline');
  assert.equal(G.properties(rib).volume,cad.volumeM3,'display quality does not change physical volume');
  assert.equal(mp.parts.find(x=>x.id==='custom-rib-cad').m,p.mass);
  assert.equal(R.buildMesh(model).faces.filter(f=>f.part==='custom-rib-cad').length,4);
  assert.equal(C.readModel(JSON.parse(JSON.stringify(model))).parts[0].cad.volumeM3,cad.volumeM3);
});

test('changed rib profile or size falls back to lightweight geometry until recomputed',()=>{
  const model=C.defaultModel(),rib=G.preset('rib-left',model,'rib-cad');
  const cad={schema:1,kind:'airfoil-rib',holeRadiusM:.0028,
    signature:G.cadSignature(rib,.0028),volumeM3:1e-6,
    centroidM:{x:0,y:0,z:0},mesh:{vertices:[0,0,0,.01,0,0,0,.004,0],triangles:[0,1,2]}};
  rib.cad=cad;
  assert.equal(G.mesh(rib).faces.length,1);
  rib.size.x*=1.1;
  assert.equal(G.activeCad(rib),null);
  assert.ok(G.mesh(rib).faces.length>1);
  assert.notEqual(G.properties(rib).volume,cad.volumeM3);
  rib.cad.mesh.triangles=[0,1,999];
  assert.throws(()=>G.validate([rib]),/CAD-детали/);
});
