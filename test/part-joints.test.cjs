const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadModules}=require('./load.cjs');
const {VZ}=loadModules(['app-planform','app-part-geometry','app-core','app-physics','app-render3d']);
const {core:C,partGeometry:G}=VZ;
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} versus ${b}`);

function box(id,x,y,z,rotation={x:0,y:0,z:0}){
  return {id,type:'box',name:id,size:{x:.04,y:.03,z:.01},position:{x,y,z},rotation,
    material:'plastic',mass:null,color:'#abc123'};
}

function nearPoint(position,x,y,z){
  near(position.x,x);near(position.y,y);near(position.z,z);
}

test('a rigid group rotates a selected parent and its face-bound child only once',()=>{
  const model=C.defaultModel(),support=box('support',.3,.2,.2),bracket=box('bracket',.31,.2,.22);
  const payload=box('payload',.32,.2,.24);
  model.parts=[support,bracket,payload];
  model.parts[1]=G.joinFace(bracket,model,support.id,{x:.31,y:.2,z:.205},{x:0,y:0,z:1});
  model.parts[2]=G.jointFromWorld(payload,model,bracket.id);
  const ids=new Set([support.id,bracket.id]);
  const turn={axis:'z',angle:Math.PI/2,pivot:{x:.25,y:.1,z:.2}};
  assert.throws(()=>G.transformGroup(model,new Set([bracket.id]),{turn}),/Добавьте опору/);
  const transformed=G.transformGroup(model,ids,{turn}).model;
  assert.equal(transformed.parts[1],model.parts[1]);
  assert.equal(transformed.parts[2],model.parts[2]);
  const adjusted=C.readModel(JSON.parse(JSON.stringify(G.reconcileSupports(model,transformed))));
  const [root,child,nested]=G.resolvedParts(adjusted);
  nearPoint(root.position,.15,.15,.2);
  nearPoint(child.position,.15,.16,.22);
  nearPoint(nested.position,.15,.17,.24);
  near(child.rotation.z,Math.PI/2);
  assert.equal(JSON.stringify(adjusted.parts[1].joint),JSON.stringify(model.parts[1].joint));
  near(C.massProps(adjusted).total,C.massProps(model).total);
});

test('local X uses the resolved orientation of the selected reference and preserves mounts',()=>{
  const model=C.defaultModel(),reference=box('reference',.2,.1,.2,{x:0,y:0,z:Math.PI/2});
  const mounted=G.retargetMount(G.preset('battery',model,'mount'),model,{x:.23,y:0,z:.1},'z');
  model.parts=[reference,mounted];
  const before=G.resolvedPart(mounted,model);
  const ids=new Set([reference.id,mounted.id]);
  const pivot={x:reference.position.x,y:reference.position.y,z:reference.position.z};
  const result=G.transformGroup(model,ids,{turn:{axis:'x',angle:Math.PI/2,pivot,reference:reference.id}});
  const [turnedReference,turnedMount]=G.resolvedParts(result.model);
  nearPoint(result.guide.direction,0,1,0);
  nearPoint(turnedReference.position,pivot.x,pivot.y,pivot.z);
  nearPoint(turnedMount.position,pivot.x+before.position.z-pivot.z,before.position.y,pivot.z-before.position.x+pivot.x);
  const [localX]=G.orientedBox(turnedReference).basis;
  near(localX[0],0);near(localX[1],1);near(localX[2],0);
  assert.equal(turnedMount.mount.surface,before.mount.surface);
  assert.equal(turnedMount.mount.station,before.mount.station);
  assert.deepEqual(turnedMount.size,before.size);
});

test('a rotated joint root keeps its unselected parent and its own centre',()=>{
  const model=C.defaultModel();
  const parent=box('support',.3,.2,.2,{x:0,y:0,z:Math.PI/2}),child=box('payload',.4,.31,.24);
  model.parts=[parent,child];
  model.parts[1]=G.jointFromWorld(child,model,parent.id);
  const {model:updated,guide}=G.transformGroup(model,new Set([child.id]),{turn:{axis:'y',angle:Math.PI/2}});
  assert.equal(updated.parts[0],parent);
  assert.equal(updated.parts[1].joint.parentId,parent.id);
  nearPoint(guide.pivot,.4,.31,.24);
  const world=G.resolvedPart(updated.parts[1],updated);
  nearPoint(world.position,.4,.31,.24);
  const [localX]=G.orientedBox(world).basis;
  near(localX[0],0);near(localX[1],0);near(localX[2],-1);
});

test('a group turn retains the orientation at exactly 90 degrees of pitch',()=>{
  const model=C.defaultModel(),pitch=Math.PI/2,angle=1.1;
  const part=box('part',.2,0,.05,{x:1.6,y:pitch-angle,z:0});
  const reference=box('reference',.3,0,.05,{x:0,y:11/13,z:0});
  model.parts=[part,reference];
  const {model:turned}=G.transformGroup(model,new Set([part.id,reference.id]),{
    turn:{axis:'y',angle,reference:reference.id}
  });
  const expected=G.orientedBox({...part,rotation:{...part.rotation,y:pitch}}).basis;
  G.orientedBox(turned.parts[0]).basis.forEach((axis,i)=>axis.forEach((n,j)=>near(n,expected[i][j])));
});

test('a scaled support moves its attachment and resizes only the selected members',()=>{
  const model=C.defaultModel(),support=box('support',.3,.2,.2);
  const mounted={...box('bracket',.31,.2,.21),attachPoints:[{id:'pin',position:{x:.005,y:0,z:0}}]};
  const fixed={...box('fitting',.31,.21,.212),mass:.015};
  model.parts=[support,mounted,fixed];
  model.parts[1]=G.joinFace(mounted,model,support.id,{x:.31,y:.2,z:.205},{x:0,y:0,z:1});
  model.parts[2]=G.joinFace(fixed,model,mounted.id,{x:.31,y:.215,z:.212},{x:0,y:1,z:0});
  const pivot={x:.3,y:.2,z:.2}, ids=new Set([support.id,mounted.id]);
  const {model:scaled}=G.scaleGroup(model,ids,2,pivot);
  const reconciled=G.reconcileSupports(model,scaled);
  const reopened=C.readModel(JSON.parse(JSON.stringify(reconciled)));
  const [a,b,c]=G.resolvedParts(reopened);
  nearPoint(a.position,.3,.2,.2);
  nearPoint(b.position,.32,.2,.22);
  nearPoint(c.position,.32,.225,.224);
  nearPoint(b.joint.anchor.point,.02,0,.01);
  nearPoint(c.joint.anchor.point,0,.03,.004);
  nearPoint(b.size,.08,.06,.02);
  nearPoint(c.size,.04,.03,.01);
  near(b.attachPoints[0].position.x,.01);
  near(G.properties(b).mass,8*G.properties(mounted).mass);
  near(G.properties(c).mass,.015);
  assert.throws(()=>G.scaleGroup(model,new Set([mounted.id]),2),/Добавьте опору/);
  assert.throws(()=>G.scaleGroup(model,ids,.0001),/Размер/);
});

test('scaling a custom mounted part retains its assembly station but uses the chosen pivot',()=>{
  const model=C.defaultModel();
  const custom={...box('custom',.16,.006,.016),mount:{surface:'fuselage',station:.35,offset:{x:.02,y:.006,z:.016}}};
  const battery=G.preset('battery',model,'standard-battery');
  model.parts=[custom,battery];
  const pivot={x:0,y:0,z:0},before=G.resolvedPart(custom,model);
  const {model:scaled}=G.scaleGroup(model,new Set([custom.id]),.5,pivot);
  const after=G.resolvedPart(scaled.parts[0],scaled);
  nearPoint(after.position,.5*before.position.x,.003,.008);
  nearPoint(after.size,.02,.015,.005);
  assert.equal(after.mount.station,custom.mount.station);
  assert.equal(scaled.parts[1],battery);
  assert.throws(()=>G.scaleGroup(model,new Set([custom.id,battery.id]),2),/паспорт/);
});

test('joined parts follow translation and rotation, survive JSON reload, and keep physical mass',()=>{
  const m=C.defaultModel();
  const parent=G.preset('battery',m,'battery-a');
  const child=G.preset('controller',m,'controller-b');
  m.parts=[parent,child];
  const before=C.massProps(m);
  const joined=G.jointFromWorld(child,m,parent.id);
  m.parts=[parent,joined];G.validate(m.parts);
  const initial=G.resolvedPart(joined,m);
  near(initial.position.x,child.position.x);
  near(initial.position.y,child.position.y);
  const moved={...parent,mount:null,position:{x:.4,y:.11,z:.03},rotation:{x:0,y:0,z:Math.PI/2}};
  m.parts=[moved,joined];
  const followed=G.resolvedPart(joined,m);
  const offset=joined.joint.offset;
  near(followed.position.x,moved.position.x-offset.y);
  near(followed.position.y,moved.position.y+offset.x);
  near(followed.rotation.z,Math.PI/2);
  const reloaded=structuredClone(m);
  near(G.resolvedPart(reloaded.parts[1],reloaded).position.x,followed.position.x);
  near(C.massProps(reloaded).total,before.total);
  assert.notEqual(C.massProps(reloaded).cgY,before.cgY);
  const shifted=G.jointFromWorld({...followed,joint:null,position:{...followed.position,x:followed.position.x+.025}},m,parent.id);
  m.parts=[moved,shifted];
  near(G.resolvedPart(shifted,m).position.x,followed.position.x+.025);
  const loose=G.detached(joined,m);
  m.parts=[loose];G.validate(m.parts);
  near(loose.position.x,followed.position.x);
});

test('joint integrity rejects dangling parents and cycles',()=>{
  const m=C.defaultModel();
  const a=G.preset('battery',m,'a'),b=G.preset('controller',m,'b');
  m.parts=[a,b];
  const joined=G.jointFromWorld(b,m,'a');
  assert.throws(()=>G.validate([joined]),/ведущая деталь/);
  const cyclic=G.jointFromWorld(a,m,'b');
  assert.throws(()=>G.validate([cyclic,joined]),/цикл/);
});

test('dragging an installed rib along the wing retains its mount and scales with the wing section',()=>{
  const m=C.defaultModel(),rib=G.preset('rib-left',m,'rib',.35);
  const wing=C.wingGeometry(m),destination={...rib.position,y:-wing.left.reach*.7};
  const moved=G.retargetMount(rib,m,destination);
  near(moved.mount.station,.7);
  assert.equal(moved.mount.surface,'wingL');
  assert.notEqual(moved.size.x,rib.size.x);
  m.parts=[moved];G.validate(m.parts);
  const before=G.resolvedPart(moved,m);
  const raised=G.retargetMount(moved,m,{...before.position,z:before.position.z+.012},'z');
  assert.equal(raised.mount.surface,'wingL');
  near(raised.position.z,before.position.z+.012);
  m.wing.span*=1.1;
  const after=G.resolvedPart(moved,m);
  assert.ok(Math.abs(after.position.y)>Math.abs(before.position.y));
});

test('a chosen face follows a resized and rotated box, then freezes its chain when removed',()=>{
  const model=C.defaultModel();
  const make=(id,x,y,z)=>({id,type:'box',name:id,size:{x:.04,y:.03,z:.01},position:{x,y,z},
    rotation:{x:0,y:0,z:0},material:'plastic',mass:null,color:'#abc123'});
  const parent=make('support',.3,.2,.2),child=make('bracket',.31,.2,.22),tool=make('tool',.32,.2,.24);
  model.parts=[parent,child,tool];
  const point={x:.31,y:.2,z:.205};
  const fixed=G.joinFace(child,model,parent.id,point,{x:0,y:0,z:1});
  assert.throws(()=>G.joinFace(child,model,parent.id,point,{x:0,y:0,z:-1}),/грань/);
  model.parts=[parent,fixed,tool];
  model.parts[2]=G.jointFromWorld(tool,model,child.id);
  const bigger={...parent,size:{...parent.size,x:.08},rotation:{x:0,y:0,z:Math.PI/2}};
  const resized=G.reconcileSupports(model,{...model,parts:[bigger,...model.parts.slice(1)]});
  const x=G.resolvedPart(resized.parts[1],resized);
  near(x.position.y,.22);
  near(x.rotation.z,Math.PI/2);
  near(resized.parts[1].joint.anchor.point.x,.02);
  const toolPose=G.resolvedPart(resized.parts[2],resized);
  const lost=G.reconcileSupports(resized,{...resized,parts:resized.parts.slice(1)});
  const loaded=C.readModel(JSON.parse(JSON.stringify(lost)));
  assert.equal(loaded.parts[0].supportConflict.kind,'parent-deleted');
  assert.equal(loaded.parts[0].joint,null);
  near(loaded.parts[0].position.y,x.position.y);
  const restoredTool=G.resolvedPart(loaded.parts[1],loaded);
  for(const axis of ['x','y','z'])near(restoredTool.position[axis],toolPose.position[axis]);
});
