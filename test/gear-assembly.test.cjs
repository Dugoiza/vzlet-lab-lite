const test=require('node:test');
const assert=require('node:assert/strict');
const {loadModules}=require('./load.cjs');
const {VZ}=loadModules(['app-planform','app-equipment-passports','app-gear-assembly','app-part-geometry',
  'app-drive-passports','app-core','app-physics','app-render3d','app-field-ground','app-uch-dere-physics']);
const {core:C,partGeometry:G,gearAssembly:A,uchDerePhysics:F,physics:P}=VZ;
const near=(actual,expected,tol=1e-9)=>assert.ok(Math.abs(actual-expected)<tol,`${actual} ≠ ${expected}`);
const field=F.terrain(require('./fixtures/synthetic-heightfield.cjs'));
const weather={speed:0,bearing:0,gust:0};

function legacy(){
  const model=C.defaultModel();
  model.gear.installed=true;
  model.prop.installed=true;
  model.prop.maxThrust=7;
  return model;
}

function build(){
  const model=legacy();
  let index=0;
  return C.readModel(A.install(model,C.massProps(model).cgX,()=>`gear-test-${++index}`));
}

function record(model,ground,limit,weather,controls={throttle:.8,pitch:.3}){
  const launch={start:'roll',altitude:0,speed:10,mode:'free',limit};
  const run=F.createRun(model,ground,launch.start,launch.altitude,launch.speed);
  const row=F.startRecording(run,launch);
  while(!run.result)F.recordStep(row,run,{...F.neutral,...controls},weather);
  F.finishRecording(row,run);
  return row;
}

test('three wheels are fitted from twelve parts and their actual material and ring volume replace the old estimate',()=>{
  const original=legacy(),model=build(),mass=C.massProps(model);
  const parts=G.resolvedParts(model);
  const detailed=A.inspect(model,mass);
  assert.equal(model.parts.length,12);
  assert.equal(detailed.roll,true);
  assert.equal(detailed.wheels.length,3);
  assert.equal(mass.gearMass,0);
  const tire=parts.find(p=>p.catalogId==='gear-tire');
  near(G.properties(tire).volume,Math.PI*(.03**2-.021**2)*.01/4);
  const componentMass=parts.reduce((sum,p)=>sum+G.properties(p).mass,0);
  near(mass.total,C.massProps(original).total-original.gear.mass+componentMass);
  const source=VZ.render3d.buildMesh(model);
  assert.equal(source.faces.some(face=>face.part==='gear'),false);
  assert.ok(detailed.wheels.every(w=>source.faces.some(face=>face.part==='custom-'+w.id)));
  assert.deepEqual(A.inspect(C.readModel(JSON.parse(JSON.stringify(model))),mass),detailed);
});

test('removing a leg keeps the orphan mass and blocks roll until the compatible support returns',()=>{
  const model=build();
  const leg=G.resolvedParts(model).find(p=>p.catalogId==='gear-leg');
  const before=C.massProps(model),support=A.inspect(model,before);
  const lost=C.readModel(G.reconcileSupports(model,{...model,parts:model.parts.filter(p=>p.id!==leg.id)}));
  const after=C.massProps(lost),report=A.inspect(lost,after);
  assert.equal(after.gearMass,0);
  near(before.total-after.total,G.properties(leg).mass);
  assert.equal(report.roll,false);
  assert.equal(report.wheels.length,2);
  assert.equal(lost.parts.filter(p=>p.supportConflict?.parentId===leg.id).length,1);
  assert.equal(support.roll,true);
});

test('terrain contact tracks angle, tread width and actual radius at the wheel, including asymmetric centre of mass',()=>{
  const model=build();
  const ground={course:{start:{x:2,y:1},headingDegrees:30,target:{x:0,y:0}},at:(x,y)=>.1*x-.2*y,contains:()=>true};
  const first=F.createRun(model,ground,'roll',0);
  const {wheelSetup,mass}=first;
  const pos={x:2,y:1,z:first.state.pos.z};
  const q=P.qFromEuler(.16,.09,.45);
  function sampledHeight(run){
    return Math.max(...run.wheelSetup.wheels.flatMap(w=>{
      const offsets=[];
      for(const edge of [-w.halfWidth,w.halfWidth])for(let angle=0;angle<720;angle++){
        const a=angle*Math.PI/360;
        const vertex={x:mass.cgX-w.position.x+w.radius*Math.cos(a),y:w.position.y-mass.cgY+edge,
          z:w.position.z-mass.cgZ+w.radius*Math.sin(a)};
        const p=P.qRotate(q,vertex);
        offsets.push(ground.at(pos.x+p.x,pos.y+p.y)-p.z);
      }
      return offsets;
    }));
  }
  const a=F.contactAt({...first,propContact:null},pos,q);
  near(a.height,sampledHeight(first),2e-7);
  const sized={...first,propContact:null,wheelSetup:{...wheelSetup,wheels:wheelSetup.wheels.map(w=>
    w.id===a.wheel?{...w,radius:w.radius+.01}:w)}};
  const expected=sampledHeight(sized);
  assert.ok(expected>a.height+.009);
  near(F.contactAt(sized,pos,q).height,expected,2e-7);
});

test('detailed roll records tyre contact, flies and recalculates without replacing the old engine',()=>{
  const model=build(),row=record(model,field,3,weather);
  assert.equal(row.engine,'vzlet-uch-dere/2-gear');
  assert.ok(row.frames[0].groundContact.wheel);
  assert.ok(row.events.some(item=>item.type==='air'));
  assert.ok(row.frames.some(frame=>frame.phase==='air'&&frame.airborne>.25));
  assert.equal(F.recalculate(F.validateRecording(JSON.parse(JSON.stringify(row))),field),true);
  assert.throws(()=>F.validateRecording({...row,engine:'vzlet-uch-dere/1'}));
  const old=legacy();
  old.parts.push(G.preset('wheel-left',old,'legacy-wheel'));
  const prior=record(old,field,3,F.courseWeather);
  assert.equal(prior.engine,'vzlet-uch-dere/1');
  assert.deepEqual(prior,record(old,field,3,F.courseWeather));
  assert.ok(F.recalculate(F.validateRecording(JSON.parse(JSON.stringify(prior))),field));
});

test('a descent from above contacts a tyre and stops on the runway',()=>{
  const model=build();
  const ground={course:{start:{x:0,y:0},headingDegrees:0,target:{x:10,y:0}},at:()=>0,contains:()=>true};
  const run=F.createRun(model,ground,'air',.8,7);
  while(!run.result)F.stepRun(run,F.neutral,weather,14);
  assert.equal(run.result,'landed');
  assert.ok(run.touchdown.sink>0&&run.touchdown.sink<2.9);
  assert.ok(run.wheelSetup.wheels.some(wheel=>wheel.id===run.touchdown.wheel));
  near(run.state.pos.z,F.contactAt(run,run.state.pos,run.state.q).height);
});

test('a narrow raised marking can meet the tread between the normal support samples',()=>{
  const model=build(),mass=C.massProps(model),wheel=A.inspect(model,mass).wheels[0];
  const x=mass.cgX-wheel.position.x+.002,w=.0004,h=.017;
  const triangle=(x,y,dx,dy,ex,ey)=>({x,y,h,dx,dy,ex,ey,dh:0,eh:0,inv:1/(dx*ey-dy*ex),maxHeight:h});
  const triangles=[triangle(x,-1,w,0,0,2),triangle(x+w,1,-w,0,0,-2)];
  const ground={version:'uch-dere-surface/2',course:{start:{x:0,y:0},headingDegrees:0,target:{x:1,y:0}},
    at:x0=>x0>=x&&x0<=x+w?h:0,contains:()=>true,trianglesIn:()=>triangles};
  const original=F.createRun(model,ground,'roll',0,10,undefined,null);
  const corrected=F.createRun(model,ground,'roll',0);
  const delta=corrected.state.pos.z-original.state.pos.z;
  assert.ok(delta>.015&&delta<h,`raised marking changed the clearance by ${delta} m`);
  assert.equal(corrected.contact.wheel,wheel.id);
  const old=F.startRecording(original,{start:'roll',altitude:0,speed:10,limit:1});
  assert.equal(old.contactModel,undefined);
  F.finishRecording(old,original);
  assert.ok(F.recalculate(F.validateRecording(old),ground));
  const row=record(model,ground,1,weather);
  assert.equal(row.contactModel,'tyre-mesh/1');
  assert.ok(F.recalculate(F.validateRecording(row),ground));
  assert.throws(()=>F.validateRecording({...row,contactModel:'unknown'}));
});

test('mesh contact contains the tread when tyre diameters differ within the assembly tolerance',()=>{
  const model=build();
  for(const part of model.parts)if(part.catalogId==='gear-tire')part.size.y=part.size.x+.00009;
  assert.ok(A.inspect(model,C.massProps(model)).roll);
  const terrainTriangle={x:-10,y:-10,h:0,dx:40,dy:0,ex:0,ey:40,dh:0,eh:0,inv:1/1600,maxHeight:0};
  const ground={version:'uch-dere-surface/2',course:{start:{x:0,y:0},headingDegrees:0,target:{x:1,y:0}},
    at:()=>0,contains:()=>true,trianglesIn:()=>[terrainTriangle]};
  const run=F.createRun(model,ground,'roll',0);
  const mesh=VZ.render3d.buildMesh(model);
  const treads=mesh.faces.filter(face=>run.wheelSetup.wheels.some(wheel=>'custom-'+wheel.id===face.part));
  const lowest=Math.min(...treads.flatMap(face=>face.v.map(i=>run.state.pos.z+mesh.verts[i].z-run.mass.cgZ)));
  near(lowest,0);
});
