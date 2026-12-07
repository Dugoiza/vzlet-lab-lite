const { test }=require('node:test');
const assert=require('node:assert/strict');
const {loadModules}=require('./load.cjs');
const {VZ}=loadModules(['app-planform','app-equipment-passports','app-tail-linkage','app-part-geometry',
  'app-drive-passports','app-core','app-physics','app-render3d']);
const {core:C,partGeometry:G,tailLinkage:L,render3d:R}=VZ;
const near=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<tol,`${a} ≠ ${b}`);
const distances=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

function specimen(){
  const m=C.defaultModel();
  Object.assign(m.fuselage,{length:.62,width:.087,height:.095,tailStation:.521});
  Object.assign(m.tail,{installed:true,hSpan:.267,hChord:.081,vHeight:.099,vChord:.081,mountZ:.012,hIncidence:0});
  const servo=(id,x)=>({...G.preset('hitec-hs55-v1',m,id),mount:null,position:{x,y:0,z:0}});
  m.parts=[servo('servo-pitch',.398),servo('servo-yaw',.43)];
  return m;
}

function fit(m,axis,settings={}){
  return L.install(m,axis,{servoId:'servo-'+axis,armM:.0105,hornM:.012,travelDeg:20,...settings},()=>`rod-${axis}`);
}

test('each rocker drives its own tail hinge while the separate cylinder keeps its joint-to-joint length',()=>{
  const initial=specimen();
  const model=C.readModel(JSON.parse(JSON.stringify(fit(fit(initial,'pitch'),'yaw'))));
  const delta=C.massProps(model).total-C.massProps(initial).total;
  const rods=model.parts.filter(L.isRod);
  assert.equal(rods.length,2);
  near(delta,rods.reduce((sum,part)=>sum+G.properties(part).mass,0));
  for(const axis of L.axes){
    const result=L.inspect(model,axis),rod=rods.find(p=>p.controlRod===axis);
    assert.ok(result.ok);
    assert.ok(result.ends[0]<-15&&result.ends[1]>15);
    let previous=-Infinity;
    for(let input=-20;input<=20;input+=.25){
      const frame=L.display(model,axis,input);
      near(distances(frame.a,frame.b),rod.size.z);
      near(distances(frame.a,frame.pivot),.0105);
      near(distances(frame.b,frame.foot),.012);
      assert.ok(frame.outputDeg>previous);
      previous=frame.outputDeg;
    }
  }
  const counts=m=>R.buildMesh(m).faces.length;
  assert.ok(counts(model)>counts(initial));
  const neutral=R.buildMesh(model),posed=R.buildMesh(model,{tailInput:{axis:'pitch',angle:20}});
  const moving=new Set(neutral.faces.filter(f=>f.part==='htail'&&f.color==='#c48b61').flatMap(f=>f.v));
  assert.ok(moving.size>0);
  const unchanged=[...new Set(neutral.faces.filter(f=>f.part==='htail'&&!f.color).flatMap(f=>f.v))];
  for(const k of unchanged)near(distances(neutral.verts[k],posed.verts[k]),0);
  const pivot=L.hinge(model,'pitch').a;
  for(const k of moving){
    const a=neutral.verts[k],b=posed.verts[k];
    near(a.y,b.y);
    near(Math.hypot(a.x-pivot.x,a.z-pivot.z),Math.hypot(b.x-pivot.x,b.z-pivot.z));
  }
  assert.ok([...moving].some(i=>distances(neutral.verts[i],posed.verts[i])>.004));
});

test('over-travel and separated parts are diagnosed instead of stretching a stored rod',()=>{
  const model=specimen();
  assert.throws(()=>fit(model,'pitch',{armM:.02,hornM:.005,travelDeg:60}),/мёртв|пределы/);
  const built=fit(model,'pitch');
  const other=built.parts.find(p=>p.id==='servo-yaw');
  const shifted={...built,parts:built.parts.map(p=>p===other?{...p,position:{x:.47,y:-.014,z:.018}}:p)};
  assert.match(L.inspect(shifted,'pitch').message,/пересекает габарит/);
  const lengthened={...built,parts:built.parts.map(p=>p.controlRod?{...p,size:{...p.size,z:p.size.z+.003}}:p)};
  assert.match(L.inspect(lengthened,'pitch').message,/не совпадает с шарнирами/);
  assert.equal(L.display(lengthened,'pitch',10),null);
  const missing=C.readModel({...built,parts:built.parts.filter(p=>p.id!=='servo-pitch')});
  assert.match(L.inspect(missing,'pitch').message,/Выберите установленный/);
  assert.equal(L.display(missing,'pitch',10),null);
});
