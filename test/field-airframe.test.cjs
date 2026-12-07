const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadModules } = require('./load.cjs');
const { VZ } = loadModules(['app-planform','app-gear-assembly','app-equipment-passports','app-tail-linkage','app-part-geometry','app-core','app-physics',
  'app-depth-renderer','app-render3d','app-field-ground','app-field-world','app-field-landscape','app-field-obstacles','app-field-airframe','app-field-sweep','app-uch-dere-physics']);
const { core:C, physics:P, uchDerePhysics:F, fieldGround:G } = VZ;
const weather={speed:0,bearing:0,gust:0};
const plane=(h)=>{
  const a={x:-40,y:-40,z:h},b={x:40,y:-40,z:h},c={x:-40,y:40,z:h},d={x:40,y:40,z:h};
  return [G.triangle(a,b,c),G.triangle(d,b,c)];
};
const flat={version:'uch-dere-surface/2',course:{start:{x:0,y:0},headingDegrees:0,target:{x:8,y:0}},
  at:()=>0,contains:()=>true,trianglesIn:()=>plane(0)};
const near=(a,b,epsilon=1e-10)=>assert.ok(Math.abs(a-b)<epsilon,`${a} versus ${b}`);

function shownFloor(run){
  const { cgX,cgY,cgZ }=run.mass;
  return Math.min(...VZ.render3d.buildMesh(run.model).verts.map(p=>run.state.pos.z+
    P.qRotate(run.state.q,{x:cgX-p.x,y:p.y-cgY,z:p.z-cgZ}).z));
}

for(const continuousContact of [false,true]){
  test(`wheel touchdown preserves signed drift and brakes along its actual path (continuous=${continuousContact})`,()=>{
    const model=C.defaultModel();model.gear.installed=true;model.prop.installed=true;
    const ground={...flat,continuousContact};
    for(const side of [-1,1]){
      const run=F.createRun(model,ground,'air',1,6);
      run.state.q=P.qFromEuler(0,.02,side*.10);
      run.state.vel=P.v3(6,side*.9,-.65);
      run.state.pos.z=F.contactAt(run,run.state.pos,run.state.q).height+.001;
      const free=structuredClone(run.state);
      P.step(model,run.mass,run.surfaces,free,F.neutral,F.stepSeconds,run.env);
      F.stepRun(run,F.neutral,weather);
      assert.equal(run.phase,'braking');
      near(run.state.vel.x,free.vel.x);near(run.state.vel.y,free.vel.y);
      const atContact=run.state.pos;
      for(let i=0;i<4;i++)F.stepRun(run,F.neutral,weather);
      assert.ok(side*(run.state.pos.y-atContact.y)>0);
      assert.ok(side*run.state.vel.y>0 && side*run.state.vel.y<side*free.vel.y);
      near(run.range,Math.hypot(run.state.pos.x,run.state.pos.y));
      while(!run.result)F.stepRun(run,F.neutral,weather,8);
      assert.equal(run.result,'landed');assert.ok(Math.hypot(run.state.vel.x,run.state.vel.y)<.18);
    }
  });
}

test('assembled tyres moving almost entirely sideways keep rolling until lateral slip dissipates',()=>{
  const original=C.defaultModel();original.gear.installed=true;original.prop.installed=true;
  let id=0;
  const model=C.readModel(VZ.gearAssembly.install(original,C.massProps(original).cgX,()=>`gear-${++id}`));
  const run=F.createRun(model,flat,'air',1,1);
  run.state.q=P.qFromEuler(0,0,0);run.state.vel=P.v3(-.06,-1.1,-.42);
  run.state.pos.z=F.contactAt(run,run.state.pos,run.state.q).height+.0004;
  F.stepRun(run,F.neutral,weather);
  assert.ok(model.parts.some(p=>p.catalogId==='gear-tire'&&p.id===run.contact.wheel));
  const atContact=run.state.pos;
  F.stepRun(run,F.neutral,weather);
  assert.equal(run.phase,'braking');assert.ok(run.state.pos.x<atContact.x && run.state.pos.y<atContact.y);
  assert.ok(run.state.vel.y<-.9);
  while(!run.result){
    F.stepRun(run,F.neutral,weather,3);
    assert.ok(run.state.vel.y<=0);
  }
  assert.equal(run.result,'landed');assert.deepEqual(run.state.vel,P.v3(0,0,0));
});

test('versioned and historical wheel landings replay their own crosswind ground tracks',()=>{
  const model=C.defaultModel();model.gear.installed=true;model.prop.installed=true;
  const launch={start:'air',altitude:.14,speed:6,mode:'free',limit:4};
  const fly=rolloutModel=>{
    const run=F.createRun(model,flat,'air',.14,6,undefined,undefined,undefined,undefined,undefined,undefined,undefined,rolloutModel);
    const record=F.startRecording(run,launch);
    while(!run.result)F.recordStep(record,run,F.neutral,{speed:1.8,bearing:0,gust:0});
    F.finishRecording(record,run);
    return F.validateRecording(JSON.parse(JSON.stringify(record)));
  };
  const current=fly(),historical=fly(null);
  assert.equal(current.rolloutModel,'wheel-rollout/1');assert.equal(historical.rolloutModel,undefined);
  assert.equal(current.result,'landed');assert.equal(historical.result,'landed');
  assert.equal(F.recalculate(current,flat),true);assert.equal(F.recalculate(historical,flat),true);
  const missing=structuredClone(current);delete missing.rolloutModel;
  assert.equal(F.recalculate(missing,flat),false);
  assert.throws(()=>F.validateRecording({...current,rolloutModel:'unknown'}));
  const noGear=C.defaultModel();noGear.gear.installed=false;
  const bare=F.startRecording(F.createRun(noGear,flat,'air',1,6),{...launch,altitude:1});
  assert.throws(()=>F.validateRecording({...bare,rolloutModel:current.rolloutModel}));
});

test('a banking wingtip makes first contact and stays banked instead of passing through level ground',()=>{
  const model=C.defaultModel();model.gear.installed=false;model.prop.installed=false;
  const run=F.createRun(model,flat,'air',1,6);
  run.state.q=P.qFromEuler(.45,0,0);run.state.vel.z=-4;
  run.state.pos.z-=shownFloor(run)-.004;
  const x=run.state.pos.x;
  F.stepRun(run,F.neutral,weather);
  assert.equal(run.result,'hard');
  assert.equal(run.contact.part,'wingL');assert.equal(run.contact.wheel,null);
  assert.ok(P.qToEuler(run.state.q).roll>.4);
  assert.ok(run.state.pos.x>x&&run.state.pos.x<x+6*F.stepSeconds);
  near(shownFloor(run),0);near(run.touchdown.point.z,0);
  assert.equal(run.touchdown.part,'wingL');
});

test('the nose of a model with stock gear can strike ahead of the tyres',()=>{
  const model=C.defaultModel();model.gear.installed=true;model.prop.installed=false;
  const run=F.createRun(model,flat,'air',1,6);
  run.state.q=P.qFromEuler(0,-.62,0);run.state.vel.z=-5;
  run.state.pos.z-=shownFloor(run)-.002;
  F.stepRun(run,F.neutral,weather);
  assert.equal(run.contact.part,'fuse');assert.equal(run.contact.wheel,null);
  assert.equal(run.result,'hard');assert.ok(P.qToEuler(run.state.q).pitch<-.5);
  near(shownFloor(run),0);
});

test('overlap clipping catches a thin raised strip between aircraft vertices',()=>{
  const points=[{x:-.1,y:-.1,z:-.02},{x:.1,y:-.1,z:-.02},{x:0,y:.1,z:-.02}];
  const a={x:-.002,y:-.04,z:.017},b={x:.002,y:-.04,z:.017},c={x:0,y:.04,z:.017};
  const hit=G.intersectSupport([G.triangle(a,b,c)],points,[[0,1,2]],.02);
  near(hit.height,.037);near(hit.point.z,.017);
  assert.ok(Math.abs(hit.point.x)<=.002);
});

test('the airframe strikes a narrow terrain facet inside a tick and clears a slightly lower one',()=>{
  const model=C.defaultModel();model.gear.installed=true;
  const x=.04869531592956,y=-.09397851331926,h=.08083849809937;
  for(const [continuousContact,offset,expected] of [[true,0,'hard'],[true,-.005,null],[false,0,null]]){
    const z=h+offset,patch=G.triangle({x:x-.001,y:y-.001,z},{x:x+.001,y:y-.001,z},{x,y:y+.001,z});
    const ground={...flat,version:continuousContact?'uch-dere-surface/3':flat.version,continuousContact,
      trianglesIn:()=>[...plane(0),patch]};
    const run=F.createRun(model,ground,'air',1,20);
    run.state.pos=P.v3(0,0,.15);run.state.vel=P.v3(20,0,0);run.state.q=P.qFromEuler(.15,.10,0);
    assert.ok(run.state.pos.z-F.contactAt(run,run.state.pos,run.state.q).height>.05);
    F.stepRun(run,F.neutral,weather);
    assert.equal(run.result,expected);
    if(expected){
      assert.ok(run.state.pos.x>0&&run.state.pos.x<20*F.stepSeconds);
      near(run.contact.point.z,z);assert.equal(run.touchdown.part,run.contact.part);
      near(F.contactAt(run,run.state.pos,run.state.q).height,run.state.pos.z,1e-7);
    }else{
      assert.equal(run.phase,'air');assert.equal(run.contact,null);
      assert.ok(run.state.pos.z>F.contactAt(run,run.state.pos,run.state.q).height);
    }
  }
});

test('current terrain resolves an airborne model starting on or inside the surface at its initial pose',()=>{
  const ground={...flat,version:'uch-dere-surface/3',continuousContact:true};
  for(const penetration of [0,.01]){
    const run=F.createRun(C.defaultModel(),ground,'air',1,6);
    run.state.q=P.qFromEuler(.35,0,0);run.state.vel.z=-4;
    const support=F.contactAt(run,run.state.pos,run.state.q),startX=run.state.pos.x;
    run.state.pos.z=support.height-penetration;
    F.stepRun(run,F.neutral,weather);
    assert.equal(run.result,'hard');assert.equal(run.contact.part,support.part);
    near(run.state.pos.x,startX);near(run.state.pos.z,support.height);near(run.contact.point.z,0);
  }
});

test('a gentle belly landing records the later wing strike as a separate contact',()=>{
  const model=C.defaultModel();model.gear.installed=false;model.prop.installed=false;
  const run=F.createRun(model,{...flat},'air',1,4);
  run.state.q=P.qFromEuler(0,0,0);run.state.vel.z=-.34;
  run.state.pos.z-=shownFloor(run)-.0005;
  const wing=run.airframe.pieces.find(p=>p.part==='wingL');
  const left=Math.min(...wing.body.map(p=>p.y));
  const x=Math.max(...wing.body.filter(p=>p.y<left+.03).map(p=>p.x))+.125;
  const y=left+.005,height=.25;
  const a={x,y,z:height},b={x:x+.08,y,z:height},c={x,y:y+.025,z:height},d={x:b.x,y:c.y,z:height};
  run.ground.trianglesIn=()=>[...plane(0),G.triangle(a,b,c),G.triangle(d,b,c)];
  const record=F.startRecording(run,{start:'air',altitude:1,speed:4,mode:'free',limit:1});
  while(!run.result)F.recordStep(record,run,F.neutral,weather);
  const contacts=record.events.filter(event=>event.type==='touchdown');
  assert.deepEqual(contacts.map(event=>event.part),['fuse','wingL']);
  assert.ok(contacts[0].tick<contacts[1].tick);
  near(contacts[0].point.z,0);near(contacts[1].point.z,height);
  assert.equal(run.result,'hard');
});

test('a commanded elevator pushrod changes the supporting height with its visible geometry',()=>{
  const original=C.defaultModel(),L=VZ.tailLinkage;
  Object.assign(original.fuselage,{length:.62,width:.087,height:.095,tailStation:.521});
  Object.assign(original.tail,{installed:true,hSpan:.267,hChord:.081,vHeight:.099,vChord:.081,mountZ:.012,hIncidence:0});
  original.parts=[{...VZ.partGeometry.preset('hitec-hs55-v1',original,'servo-pitch'),mount:null,position:{x:.398,y:0,z:0}}];
  const model=L.install(original,'pitch',{servoId:'servo-pitch',armM:.0105,hornM:.012,travelDeg:20},()=>'rod');
  const run=F.createRun(model,flat,'air',1,8),airframe=run.airframe;
  airframe.pieces=airframe.pieces.filter(piece=>piece.part==='custom-rod');
  const pose=P.qFromEuler(.88,.68,0),origin={x:0,y:0,z:0};
  const neutral=VZ.fieldAirframe.supportAt(run,origin,pose);
  const angle=-20;
  run.actuation.pitch.shaftDeg=angle;
  const active=VZ.fieldAirframe.supportAt(run,origin,pose);
  const rodMesh=VZ.render3d.buildMesh(model,{tailInput:{axis:'pitch',angle}});
  const rodVertices=new Set(rodMesh.faces.filter(face=>face.part==='custom-rod').flatMap(face=>face.v));
  const renderedHeight=Math.max(...Array.from(rodVertices,i=>-P.qRotate(pose,airframe.toBody(rodMesh.verts[i])).z));
  assert.ok(Math.abs(neutral.height-active.height)>.001);
  near(active.height,renderedHeight,.00005);
  assert.equal(active.part,'custom-rod');
});

test('airframe recordings retain the impact point, while recorded old modes are reproduced',()=>{
  const model=C.defaultModel();model.gear.installed=false;model.prop.installed=false;
  const config={start:'air',altitude:1.65,speed:8,mode:'free',limit:20};
  for(const [ground,mode] of [[flat,undefined],[flat,null],[{...flat,continuousContact:true,version:'uch-dere-surface/3'},undefined]]){
    const run=F.createRun(model,ground,config.start,config.altitude,config.speed,undefined,mode);
    const record=F.startRecording(run,config);
    while(!run.result)F.recordStep(record,run,{...F.neutral,roll:1,pitch:-1},weather);
    F.finishRecording(record,run);
    const reopened=F.validateRecording(JSON.parse(JSON.stringify(record)));
    assert.equal(F.recalculate(reopened,ground),true);
    if(mode===undefined){
      const event=reopened.events.find(row=>row.type==='touchdown');
      assert.equal(reopened.contactModel,'airframe-mesh/1');
      assert.equal(reopened.result,'hard');
      assert.deepEqual(reopened.frames.at(-1).groundContact.point,event.point);
      assert.throws(()=>F.validateRecording({...reopened,events:reopened.events.map(row=>row===event?{...row,part:'missing'}:row)}));
    }else assert.equal(reopened.contactModel,undefined);
  }
});

test('procedural two-triangle cells and the surveyed seam expose the same collision height as the map',()=>{
  const base={...flat,at:(x,y)=>.003*x-.002*y,contains:(x,y)=>Math.abs(x)<=6144&&Math.abs(y)<=6144,
    bounds:{left:-6144,right:6144,bottom:-6144,top:6144},trianglesIn:()=>[]};
  const world=VZ.fieldWorld.extend(base);
  for(const [x,y] of [[6144.18,130.11],[-6144.3,411.23],[122.18,6144.3],[-305.65,-6144.08],[11403,9128]]){
    const points=[{x,y,z:0},{x:x+.01,y,z:0},{x,y:y+.01,z:0}];
    const triangles=world.contactTrianglesIn(x,y,x+.01,y+.01);
    const hit=G.intersectSupport(triangles,points,[[0,1,2]],-Infinity);
    near(hit.height,Math.max(...points.map(p=>world.at(p.x,p.y))),1e-7);
    near(world.at(hit.point.x,hit.point.y),hit.point.z,1e-7);
  }
});

test('a thin vertical plate catches the middle of a fast triangle between ticks',()=>{
  const strip=[{x:0,y:-.04,z:.1},{x:0,y:.04,z:.1},{x:0,y:0,z:.5}];
  const moving=x=>[{x,y:-1,z:.3},{x,y:1,z:.31},{x,y:1,z:.29}];
  const hit=VZ.fieldSweep.sweepTriangle(moving(-.22),moving(.17),strip);
  near(hit.fraction,.22/.39,1e-8);
  near(hit.point.x,0);
  assert.ok(Math.abs(hit.point.y)<.027&&Math.abs(hit.point.z-.3)<.011);
  assert.equal(VZ.fieldSweep.sweepTriangle(moving(-.22),moving(.17),strip.map(p=>({...p,z:p.z+.5}))),null);
});

test('a coplanar approach catches edge contact without closing a parallel gap',()=>{
  const fixed=[{x:0,y:0,z:0},{x:1,y:0,z:0},{x:0,y:1,z:0}];
  const moved=(x,z)=>fixed.map(p=>({...p,x:p.x+x,z}));
  const hit=VZ.fieldSweep.sweepTriangle(moved(-3,0),moved(3,0),fixed);
  near(hit.fraction,1/3,1e-8);near(hit.point.x,0);near(hit.point.z,0);
  assert.equal(VZ.fieldSweep.sweepTriangle(moved(-3,.001),moved(3,.001),fixed),null);
});

test('a turning facet contacts on the moving tip while its other vertices stay clear',()=>{
  const tip={x:-.25,y:0,z:.2};
  const start=[tip,{x:-1,y:-1,z:0},{x:-1,y:1,z:0}];
  const end=[{...tip,x:.75},start[1],start[2]];
  const fixed=[{x:0,y:-.1,z:0},{x:0,y:.1,z:0},{x:0,y:0,z:.4}];
  const hit=VZ.fieldSweep.sweepTriangle(start,end,fixed);
  near(hit.fraction,.25,1e-8);
  near(hit.point.x,0);near(hit.point.y,0);near(hit.point.z,.2);
});

test('a simultaneous descent and forward approach select whichever surface crosses first',()=>{
  for(const continuousContact of [false,true])for(const [distance,result] of [[.015,'obstacle'],[.04415,'hard'],[.065,'hard']]){
    const model=C.defaultModel();model.gear.installed=false;model.prop.installed=false;
    const ground={...flat,continuousContact,scenery:{trianglesIn:()=>[]}};
    const run=F.createRun(model,ground,'air',1,20);
    run.state.q=P.qFromEuler(0,0,0);run.state.vel.z=-4;
    run.state.pos.z-=shownFloor(run)-.007;
    const x=Math.max(...run.airframe.pieces.flatMap(piece=>piece.body.map(p=>p.x)))+distance;
    const a={x,y:-2,z:0},b={x,y:2,z:0},c={x,y:-2,z:8},d={x,y:2,z:8};
    ground.scenery.trianglesIn=()=>[[a,b,c],[b,d,c]].map(points=>({points,obstacle:{id:'wall',kind:'building'}}));
    F.stepRun(run,F.neutral,weather);
    assert.equal(run.result,result);
    if(result==='obstacle')near(run.contact.point.x,x);
    else near(shownFloor(run),0);
  }
});

test('obstacle recordings freeze at the wall, preserve the hit and replay historical runs without obstacles',()=>{
  const model=C.defaultModel();model.gear.installed=false;model.prop.installed=false;
  const x=2.35,obstacle={id:'test-building',kind:'building'};
  const a={x,y:-2,z:0},b={x,y:2,z:0},c={x,y:-2,z:8},d={x,y:2,z:8};
  const ground={...flat,scenery:{trianglesIn:()=>[[a,b,c],[b,d,c]].map(points=>({points,obstacle}))}};
  const config={start:'air',altitude:3,speed:10,mode:'free',limit:1};
  function fly(sceneryModel){
    const run=F.createRun(model,ground,config.start,config.altitude,config.speed,undefined,undefined,sceneryModel);
    const record=F.startRecording(run,config);
    while(!run.result)F.recordStep(record,run,F.neutral,weather);
    F.finishRecording(record,run);
    return F.validateRecording(JSON.parse(JSON.stringify(record)));
  }
  const recorded=fly(undefined),historical=fly(null);
  assert.equal(recorded.sceneryModel,'uch-dere-solids/1');assert.equal(historical.sceneryModel,undefined);
  assert.equal(recorded.result,'obstacle');assert.equal(historical.result,'time');
  const impact=recorded.events.find(event=>event.type==='obstacle'),frame=recorded.frames.at(-1);
  assert.equal(impact.part,'fuse');assert.equal(impact.tick,frame.tick);
  assert.ok(impact.fraction>0&&impact.fraction<1);
  assert.equal(impact.obstacle.id,obstacle.id);near(impact.point.x,x);
  assert.deepEqual(frame.vel,P.v3(0,0,0));assert.deepEqual(frame.groundContact.obstacle,obstacle);
  assert.ok(P.len(P.sub(frame.pos,impact.point))>.1);
  assert.equal(F.recalculate(recorded,ground),true);assert.equal(F.recalculate(historical,ground),true);
  const bad={...recorded,events:recorded.events.map(event=>event===impact?{...event,point:{...event.point,x:2.9}}:event)};
  assert.throws(()=>F.validateRecording(bad));assert.throws(()=>F.recalculate(recorded,flat));
});

test('a fixed generated meadow stone stops the aircraft only with /2 and replays after the camera moves away',()=>{
  const T=require('three'),site=new T.Scene();
  const survey={...flat,bounds:{left:-6144,right:6144,bottom:-6144,top:6144}};
  const details=VZ.fieldLandscape.makeDetails(T,site,survey);
  const scenery=VZ.fieldObstacles.fromScene(T,site,survey,details);
  // A low pass over seed 30 in the meadow directly north of the runway.
  const ground={...survey,scenery,course:{...flat.course,start:{x:3.2,y:18.03}}};
  const model=C.defaultModel();model.gear.installed=false;model.prop.installed=false;
  const launch={start:'air',mode:'free',altitude:.05,speed:10,limit:.13};
  function fly(version){
    const run=F.createRun(model,ground,launch.start,launch.altitude,launch.speed,undefined,undefined,version);
    const record=F.startRecording(run,launch);
    while(!run.result)F.recordStep(record,run,F.neutral,weather);
    F.finishRecording(record,run);
    return F.validateRecording(JSON.parse(JSON.stringify(record)));
  }
  const exact=fly(),historical=fly('uch-dere-solids/1');
  assert.equal(exact.sceneryModel,'uch-dere-solids/2');
  assert.equal(exact.result,'obstacle');assert.equal(historical.result,'time');
  const event=exact.events.at(-1),frame=exact.frames.at(-1);
  assert.deepEqual(event.obstacle,{id:'stone/0,1/30',kind:'rock'});
  assert.deepEqual(frame.groundContact.obstacle,event.obstacle);
  assert.deepEqual(frame.vel,{x:0,y:0,z:0});assert.ok(event.point.z>0&&event.point.z<.062);
  assert.ok(historical.frames.at(-1).pos.x>event.point.x);
  const camera=VZ.fieldLandscape.create(T,site,survey,null,details);
  try{
    camera.update(4,18,1);camera.update(-200,200,1);
    assert.equal(F.recalculate(exact,ground),true);
    assert.equal(F.recalculate(historical,ground),true);
  }finally{camera.dispose();}
  assert.throws(()=>F.recalculate(exact,{...ground,scenery:scenery.legacy}));
  assert.throws(()=>F.recalculate(historical,{...ground,scenery:{...scenery,legacy:null}}));
  assert.throws(()=>F.validateRecording({...exact,sceneryModel:historical.sceneryModel}));
  for(const obstacle of [{...event.obstacle,kind:'tree'},{...event.obstacle,id:'stone/0,1/30.3'}]){
    const corrupt=structuredClone(exact);
    corrupt.events.at(-1).obstacle=corrupt.frames.at(-1).groundContact.obstacle=obstacle;
    assert.throws(()=>F.validateRecording(corrupt));
  }
});
