const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadModules}=require('./load.cjs');
const {VZ}=loadModules(['app-planform','app-part-geometry','app-core','app-physics','app-render3d','app-drawing']);
const {core:C,partGeometry:G,render3d:R}=VZ;
const near=(actual,expected,tolerance=1e-9)=>assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} versus ${expected}`);

test('every ready component has finite solid geometry, mass, and checked local joint coordinates',()=>{
  const model=C.defaultModel();
  assert(G.catalog.length>=12);
  for(const item of G.catalog){
    const part=G.preset(item.id,model,'test-'+item.id);
    G.validate([part]);
    const p=G.properties(part),mesh=G.mesh(part);
    assert(p.mass>0 && Number.isFinite(p.inertia.xx),item.id);
    assert(mesh.faces.length>0 && mesh.verts.length>0,item.id);
    assert(part.mount && part.attachPoints?.length,item.id);
    assert(mesh.verts.every(v=>Object.values(v).every(Number.isFinite)),item.id);
  }
});

test('catalog component geometry is not a collection of default boxes',()=>{
  const model=C.defaultModel();
  for(const id of ['spar-left','aileron-left','frame','electric-drive','propeller','wheel-left','battery','controller','nose']){
    const part=G.preset(id,model,'detail-'+id),mesh=G.mesh(part);
    assert(mesh.faces.length>12,id);
    assert(mesh.verts.length>16,id);
    assert(mesh.verts.every(p=>[p.x,p.y,p.z].every(Number.isFinite)),id);
    if(['electric-drive','wheel-left','battery','controller'].includes(id))
      assert(new Set(mesh.faces.map(f=>f.color)).size>=2,id);
    assert(G.mesh(part,true).faces.length>0,id+' low detail');
  }
  const frame=G.preset('frame',model,'frame-a');
  const diskVolume=frame.size.x*frame.size.y*frame.size.z*Math.PI/4;
  near(G.properties(frame).volume/diskVolume,1-.78*.78);
});

test('default propeller has twisted 3D blades and a hub',()=>{
  const model=C.defaultModel();
  model.prop.installed=true;
  const mesh=R.buildMesh(model),faces=mesh.faces.filter(f=>f.part==='prop');
  assert(faces.length>20);
  const points=[...new Set(faces.flatMap(f=>f.v))].map(i=>mesh.verts[i]);
  assert(Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x))>.01);
  assert(points.every(p=>[p.x,p.y,p.z].every(Number.isFinite)));
});

test('rib uses the same section as the installed wing and follows resized planform through flight mass and drawing',()=>{
  const m=C.defaultModel(),rib=G.preset('rib-left',m,'rib-a');
  near(rib.size.y/rib.size.x,Math.max(...Array.from({length:33},(_,i)=>R.airfoilSection('classic',i/32).upper))-
    Math.min(...Array.from({length:33},(_,i)=>R.airfoilSection('classic',i/32).lower)),1e-8);
  m.parts=[rib];
  const before=G.resolvedPart(rib,m),cgBefore=C.massProps(m).cgY;
  assert(R.buildMesh(m).faces.some(f=>f.part==='custom-rib-a'));
  VZ.ui={State:{model:m}};
  assert.equal(VZ.drawing.build().split('data-part-id="rib-a"').length-1,3);
  m.wing.span=1.2;
  const after=G.resolvedPart(rib,m);
  near(after.position.y,before.position.y*4/3);
  near(rib.position.y,before.position.y); // stored local project remains stable
  assert(C.massProps(m).cgY<cgBefore);
  const left=R.buildMesh(m).faces.find(f=>f.part==='custom-rib-a');
  const mesh=R.buildMesh(m);
  near(mesh.verts[left.v[0]].y,G.mesh(after).verts[0].y);
});

test('two catalog ribs assigned to separate stations occupy distinct solids and both contribute mass',()=>{
  const m=C.defaultModel(),first=G.preset('rib-left',m,'rib-first',.35),second=G.preset('rib-left',m,'rib-second',.18);
  m.parts=[first,second];
  assert.notEqual(first.mount.station,second.mount.station);
  assert.ok(Math.abs(first.position.y-second.position.y)>.05);
  const one=C.massProps({...m,parts:[first]}).total,two=C.massProps(m).total;
  assert.ok(two>one);
});

test('symmetry swaps wing attachment, and a free body snaps only inside tolerance',()=>{
  const m=C.defaultModel(),rib=G.preset('rib-left',m,'rib-a');
  const mirrored=G.mirror(rib,m);
  assert.equal(mirrored.mount.surface,'wingR');
  near(mirrored.position.y,-rib.position.y);
  const free={...rib,mount:null,position:{...rib.position,x:rib.position.x+1}};
  assert.equal(G.snap(free,m),free);
  const site=G.mountPoint(m,{surface:'wingR',station:.35,chord:.3,offset:{x:0,y:0,z:0}});
  const nearSite={...free,position:{...site,x:site.x+.006}};
  const attached=G.snap(nearSite,m,.01);
  assert(attached.mount);
  near(attached.position.x,site.x);
});

test('catalog drive mass replaces legacy aggregate; measured parts change center of gravity and powered flight input',()=>{
  const m=C.defaultModel(),initial=C.massProps(m);
  m.prop.installed=true;
  m.parts=[G.preset('electric-drive',m,'drive'),G.preset('battery',m,'aux')];
  const mp=C.massProps(m);
  assert(mp.parts.some(p=>p.id==='custom-drive'&&p.m===.06));
  assert(mp.parts.some(p=>p.id==='custom-aux'&&p.m===.032));
  near(mp.propMass,0);
  near(mp.total,initial.total+.06+.032);
  assert(mp.cgX<initial.cgX);
  assert(R.buildMesh(m).faces.some(f=>f.part==='custom-drive'));
});
