const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadModules}=require('./load.cjs');
const {VZ}=loadModules(['app-planform','app-part-geometry','app-core','app-physics','app-render3d','app-drawing-sections']);
const {prepareAssembly,assemblyAtX}=VZ.sections;
const G=VZ.partGeometry;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} versus ${b}`);
const box=(id,x,y,z)=>({id,type:'box',name:id,size:{x:.04,y:.03,z:.01},
  position:{x,y,z},rotation:{x:0,y:0,z:0},material:'plastic',mass:null,color:'#abc123'});

function contains(loop,y,z){
  let inside=false;
  for(let i=0,j=loop.length-1;i<loop.length;j=i++){
    const [a,b]=loop[i],[c,d]=loop[j];
    if((b>z)!==(d>z) && y<a+(c-a)*(z-b)/(d-b)) inside=!inside;
  }
  return inside;
}

test('actual fuselage ring and resolved, rotated child determine the section in metres',()=>{
  const m=VZ.core.defaultModel(),parent=box('p',.2,.03,.01),child=box('c',.2,.06,.01);
  m.parts=[parent,child];m.parts[1]=G.jointFromWorld(child,m,parent.id);
  parent.position.x=.31;parent.rotation.z=Math.PI/2;
  const prepared=prepareAssembly(m),station=prepared.choices.find(p=>p.id==='c').xM;
  near(station,.28);
  const section=assemblyAtX(prepared,station),cut=section.parts.find(p=>p.id==='c');
  assert.deepEqual(section.hull,VZ.render3d.fuselageRingsBetween(m,station,station)[0].map(p=>[p.y,p.z]));
  assert.equal(section.hull.length,16);
  near(cut.widthM,.04);near(cut.heightM,.01);
  near(cut.bounds.minY,.01);near(cut.bounds.maxZ,.015);
  near(section.bounds.maxY,Math.max(...section.hull.map(p=>p[0]),.05));
  assert.equal(cut.groups[0].loops.length,1);
});

test('full-resolution catalogue frame retains its through-hole at mid-plane and both end caps',()=>{
  const m=VZ.core.defaultModel(),frame=G.preset('frame',m,'frame1');
  m.parts=[frame];
  const prepared=prepareAssembly(m),x=prepared.choices[0].xM;
  for(const offset of [-frame.size.z/2,0,frame.size.z/2]){
    const cut=assemblyAtX(prepared,x+offset).parts[0];
    assert.equal(cut.groups.length,1);
    const {loops,segments}=cut.groups[0];
    assert.equal(loops.length,2);assert.equal(segments.length,96);
    assert.deepEqual(loops.map(l=>l.length),[48,48]);
    assert.ok(loops.every(l=>contains(l,frame.position.y,frame.position.z)));
  }
});

test('overlapping solids of a catalogue battery remain filled across their overlap',()=>{
  const m=VZ.core.defaultModel(),battery=G.preset('battery',m,'b1');
  m.parts=[battery];
  const prepared=prepareAssembly(m),cut=assemblyAtX(prepared,prepared.choices[0].xM).parts[0];
  const groups=cut.groups.filter(g=>g.loops.some(l=>contains(l,battery.position.y,battery.position.z+.497*battery.size.z)));
  assert.equal(groups.length,2);
  assert.ok(groups.every(g=>g.loops.length===1));
});

function importBoxes(centres){
  const vertices=[],faces=[];
  for (const x of centres){
    const mesh=G.mesh(box('box',x,0,0)),base=vertices.length;
    vertices.push(...mesh.verts);faces.push(...mesh.faces.map(f=>f.v.map(i=>base+i)));
  }
  return {name:'Legacy',x:.02,vertices,faces};
}

test('legacy disconnected solids choose a reachable station and leave the gap empty',()=>{
  const m=VZ.core.defaultModel();m.parts=[];m.attachment=importBoxes([.1,.4]);
  const prepared=prepareAssembly(m),choice=prepared.choices[0];
  assert.equal(choice.id,'attachment');assert.equal(choice.name,'Legacy');
  assert.ok([.12,.42].some(x=>Math.abs(choice.xM-x)<1e-8));
  assert.equal(assemblyAtX(prepared,choice.xM).parts[0].groups[0].loops.length,1);
  assert.equal(assemblyAtX(prepared,.27).parts.length,0);
});

test('welded triangle soup excludes coplanar cap diagonals and open shells remain outline only',()=>{
  const m=VZ.core.defaultModel(),mesh=importBoxes([.2]),vertices=[],faces=[];
  for (const face of mesh.faces) for(let i=1;i+1<face.length;i++){
    faces.push([face[0],face[i],face[i+1]].map(index=>vertices.push({...mesh.vertices[index]})-1));
  }
  m.parts=[];m.attachment={...mesh,vertices,faces};
  let prepared=prepareAssembly(m);
  for(const x of [.20,.24]){
    const group=assemblyAtX(prepared,x).parts[0].groups[0];
    assert.equal(group.segments.length,4);assert.equal(group.loops.length,1);
  }
  faces.splice(0,1);
  prepared=prepareAssembly(m);
  const group=assemblyAtX(prepared,.22).parts[0].groups[0];
  assert.ok(group.segments.length);assert.deepEqual(group.loops,[]);
});

test('edge-only tangency on a closed tetrahedron produces a single unfilled line',()=>{
  const m=VZ.core.defaultModel();m.parts=[];
  m.attachment={name:'Tetra',x:0,vertices:[
    {x:.1,y:0,z:0},{x:.1,y:.01,z:0},{x:.2,y:0,z:.02},{x:.2,y:0,z:-.02}
  ],faces:[[0,2,1],[0,3,2],[0,1,3],[1,2,3]]};
  const prepared=prepareAssembly(m);
  for(const x of [.1,.2]){
    const group=assemblyAtX(prepared,x).parts[0].groups[0];
    assert.equal(group.segments.length,1);assert.deepEqual(group.loops,[]);
  }
});
