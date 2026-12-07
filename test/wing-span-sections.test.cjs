const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadModules } = require('./load.cjs');
const { VZ } = loadModules(['app-planform','app-part-geometry','app-core','app-physics',
  'app-render3d','app-wing-dependencies','app-section-flow','app-airflow-volume']);
const { core:C, partGeometry:G } = VZ;
const near = (a,b,tolerance=1e-9) => assert.ok(Math.abs(a-b)<tolerance,`${a} versus ${b}`);

function curvedModel(){
  const m=C.defaultModel(),node=VZ.planform.makeNode;
  m.wing.mountZ=.026;
  m.wing.incidence=.02;
  m.wing.rightSpanScale=.85;
  m.wing.planform={unit:'mm',closed:true,symmetric:false,nodes:[node(0,0),node(24,300),
    node(73,440,'smooth',-30,0,27,0),node(142,310),node(190,0),node(124,-260),
    node(62,-335,'smooth',28,0,-22,0),node(17,-250)]};
  m.wing.spanSections={left:[{t:0,riseM:0,twist:0},{t:1,riseM:-.009,twist:-.04}],right:[
    {t:0,riseM:0,twist:0},{t:.47,riseM:.038,twist:.085},{t:1,riseM:.004,twist:-.035}]};
  return C.readModel(m);
}

test('a bent asymmetric wing uses the authored station for the mesh, mount and flow',()=>{
  const model=curvedModel(),w=model.wing,g=C.wingGeometry(model);
  near(g.left.reach,.335);near(g.right.reach,.44*.85);
  const s=C.spanSection(w,g,'right',.47);
  near(s.y,.44*.85*.47);near(s.z,.064);near(s.pitch,.105);
  const tip=C.spanSection(w,g,'right',1);
  near(tip.chord,0);
  const mount=G.mountPoint(model,{surface:'wingR',station:.47,chord:.25});
  near(mount.y,.44*.85*.47);near(mount.z,.064);
  const mesh=VZ.render3d.buildMesh(model),wing=mesh.faces.filter(f=>f.part==='wingR');
  const vertices=new Set(wing.flatMap(face=>face.v));
  assert.ok([...vertices].some(i=>{
    const p=mesh.verts[i];return Math.abs(p.x-s.le-s.chord*.25*(1-Math.cos(.105)))<1e-9&&
      Math.abs(p.y-s.y)<1e-9&&Math.abs(p.z-.064-s.chord*.25*Math.sin(.105))<1e-9;
  }));
  assert.equal([...vertices].filter(i=>Math.abs(mesh.verts[i].y-.374)<1e-9).length,1);
  const settings={alpha:.025,beta:0,speed:12,rho:1.225,low:true},flow=VZ.airflowVolume.solve(model,settings);
  assert.equal(flow.mode,'attached');
  assert.ok(flow.panels.some(panel=>panel.surface==='wingR'&&[panel.a,panel.b].some(p=>Math.abs(p.y-s.y)<1e-9&&Math.abs(p.z-.064)<1e-9)));
  const ground=VZ.physics.buildSurfaces(model);
  assert.ok(ground.find(v=>v.id==='wingR').incidence>ground.find(v=>v.id==='wingL').incidence+.035);
  assert.equal(VZ.airflowVolume.solve(model,{...settings,alpha:.19}).mode,'separated');
});

test('reshaping this right console places its rib and spar while a free rib is frozen',async()=>{
  const before=curvedModel();
  const rib=G.preset('rib-right',before,'rib',.47),spar=G.preset('spar-right',before,'spar');
  before.parts=[rib,spar,{...G.detached(rib,before),id:'free'}];
  const changed=structuredClone(before);
  changed.wing.spanSections.right[1].riseM=.071;
  changed.wing.spanSections.right[1].twist=.125;
  changed.wing.rightSpanScale=.95;
  const next=await VZ.wingDependencies.rebuild(before,changed);
  const stored=C.readModel(JSON.parse(JSON.stringify(next)));
  near(stored.parts[0].position.y,.44*.95*.47);
  assert.ok(stored.parts[0].position.z>rib.position.z+.03);
  near(stored.parts[0].rotation.y,.145);
  assert.equal(stored.parts[0].size.z,rib.size.z);
  assert.equal(JSON.stringify(stored.parts[2]),JSON.stringify(before.parts[2]));
  const beam=stored.parts[1];
  assert.ok(beam.sparPath.some(p=>p.z>beam.sparPath.at(-1).z+.04));
  assert.equal(beam.attachPoints[1].position.z,beam.sparPath.at(-1).z);
  const frozen=G.detached(beam,stored);
  assert.deepEqual(frozen.sparPath,beam.sparPath);
  assert.notEqual(G.properties(beam).volume,G.properties(spar).volume);
  const invalid=structuredClone(stored);
  invalid.wing.spanSections.right[1].t=1;
  assert.throws(()=>C.readModel(invalid),/Правая консоль.*шаг/);
});

test('a newly installed rib fits the rotated skin cross-section with the documented vertical offset',()=>{
  const model=curvedModel(),rib=G.preset('rib-right',model,'rib',.47);
  const displayed=VZ.render3d.buildMesh(model);
  const y=rib.position.y;
  const section=[...new Set(displayed.faces.filter(f=>f.part==='wingR').flatMap(f=>f.v))]
    .map(i=>displayed.verts[i]).filter(p=>Math.abs(p.y-y)<1e-9);
  assert.equal(section.length,64);
  const material=G.mesh(G.resolvedPart(rib,model));
  for(const point of material.verts){
    const gap=Math.min(...section.map(p=>Math.hypot(point.x-p.x,point.z-p.z-.0005)));
    near(gap,0,1e-8);
  }
});

test('separate chord intervals are rejected when constructing a spanwise solid',()=>{
  const model=curvedModel(),node=VZ.planform.makeNode;
  model.wing.planform.nodes.splice(1,3,node(30,400),node(66,400),node(70,230),node(108,230),node(112,400),node(150,400));
  assert.throws(()=>C.readModel(model),/Правая консоль.*непрерывная хорда/);
});

test('a narrow high-incidence station invalidates the attached-flow methods between sample points',()=>{
  const model=curvedModel();
  model.wing.spanSections.right=[[0,0],[.46,0],[.47,.42],[.48,0],[1,0]].map(([t,twist])=>({t,riseM:0,twist}));
  C.readModel(model);
  const inputs={alpha:0,beta:0,speed:12,rho:1.225,low:true};
  assert.equal(VZ.sectionFlow.liftingLine(model,0,inputs.speed,inputs.rho),null);
  assert.equal(VZ.airflowVolume.solve(model,inputs).mode,'separated');
  assert.equal(C.steadyAero(model,inputs.speed,0,inputs.rho).stalled,true);
});
