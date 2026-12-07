const {test}=require("node:test");
const assert=require("node:assert/strict");
const T=require("three");
const {loadModules}=require("./load.cjs");
const {VZ:V}=loadModules(["app-planform","app-gear-assembly","app-equipment-passports","app-tail-linkage","app-part-geometry",
  "app-core","app-physics","app-depth-renderer","app-render3d","app-field-ground","app-field-world","app-field-landscape",
  "app-field-airframe","app-field-sweep","app-field-wheel-rock","app-uch-dere-physics"]);

function track(large=false,sequential=false){
  const model=V.core.defaultModel();model.gear.installed=true;model.prop.installed=true;
  const ground={version:"uch-dere-surface/2",at:()=>2,contains:()=>true,trianglesIn:()=>[],
    course:{start:{x:0,y:0},headingDegrees:0,target:{x:8,y:0}}};
  const details=V.fieldLandscape.makeDetails(T,new T.Scene(),ground),faces=[];
  details.pebblesIn({min:{x:-24,y:0,z:1},max:{x:-12,y:12,z:3}},f=>faces.push(f));
  const obstacle=faces.find(f=>f.obstacle.id==="stone/-2,0/19"+(large?"":sequential?".0":".1")).obstacle;
  const mesh=V.fieldLandscape.stoneGeometry(obstacle);
  const pts=mesh.faces.flatMap(f=>f.points);
  const center=(k,points=pts)=>(Math.min(...points.map(p=>p[k]))+Math.max(...points.map(p=>p[k])))/2;
  const run=V.uchDerePhysics.createRun(model,ground,"roll",0);
  const tyre=run.airframe.pieces.find(g=>g.wheel==="gear");
  const radius=model.fuselage.height*.35, frontX=Math.max(...tyre.body.map(p=>p.x))-radius;
  const second=faces.filter(f=>f.obstacle.id==="stone/-2,0/19.2").flatMap(f=>f.points);
  const angle=sequential?Math.atan2(center("y",second)-center("y"),center("x",second)-center("x")):0;
  const direction={x:Math.cos(angle),y:Math.sin(angle),z:0};
  const q=V.physics.qFromEuler(0,0,-angle),pos={x:center("x")-(frontX+.06)*direction.x,
    y:center("y")-(frontX+.06)*direction.y,z:2};
  pos.z=V.fieldAirframe.supportAt(run,pos,q).height;
  const scenery={trianglesIn:()=>sequential?faces.filter(f=>f.obstacle.id.startsWith("stone/-2,0/19")):mesh.faces};
  function sweep(start,end,ignore){
    const hit=V.fieldSweep.sweep(scenery,run.airframe,g=>[start,end].map(p=>V.fieldAirframe.worldPoints(run.airframe,g,p.pos,q)),
      start.pos,end.pos,ignore);
    return hit&&{...hit,pose:{q,pos:V.physics.add(start.pos,V.physics.mul(V.physics.sub(end.pos,start.pos),hit.fraction))}};
  }
  return {run,start:{q,pos},obstacle,mesh,sweep,scenery,direction};
}

function traversal(initial){
  const {run,start,mesh,sweep}=track(),floor=start.pos.z,dt=.001;
  let pose=start,speed=initial,minGap=0,maxRise=0,climb=0,previous=0,engaged=0,descended=false,blocked=false;
  for(let i=0;i<1200&&pose.pos.x-start.pos.x<.12;i++){
    const end={q:pose.q,pos:{...pose.pos,x:pose.pos.x+speed*dt,z:floor}};
    const first=sweep(pose,end);
    const result=V.fieldWheelRock.solve(run,pose,end,speed,dt,first,sweep);
    if(!result){assert.equal(first,null);pose=end;run.wheelRock=null;continue;}
    assert.equal(result.hit,null);
    assert.ok(result.speed<=speed+1e-12);
    assert.ok(result.pose.pos.x-pose.pos.x<=speed*dt+1e-10);
    run.wheelRock=result.rock;
    assert.equal(result.rock.obstacle.id,mesh.faces[0].obstacle.id);
    pose=result.pose;speed=result.speed;engaged++;
    const rise=pose.pos.z-floor;
    const tyre=run.airframe.pieces.find(g=>g.wheel==="gear");
    const points=V.fieldAirframe.worldPoints(run.airframe,tyre,pose.pos,pose.q);
    const separating=V.fieldGround.intersectSupport(mesh.faces.map(f=>V.fieldGround.triangle(...f.points)).filter(Boolean),
      points,tyre.faces,-Infinity);
    if(separating)minGap=Math.min(minGap,-separating.height);
    climb+=Math.max(0,rise-previous);descended||=previous>rise+1e-7;
    maxRise=Math.max(maxRise,rise);previous=rise;
    if(result.rock.blocked){
      blocked=true;
      const hold=V.fieldWheelRock.solve(run,pose,{q:pose.q,pos:{...pose.pos,z:floor}},0,dt,null,sweep);
      assert.ok(hold);assert.deepEqual(hold.pose,pose);assert.equal(hold.speed,0);
      assert.equal(hold.rock.blocked,true);
      break;
    }
  }
  return {engaged,maxRise,minGap,climb,descended,blocked,speed,distance:pose.pos.x-start.pos.x,protrusion:mesh.protrusion};
}

test("a rendered stock tyre climbs and descends a generated chip, with bounded penetration and passive energy loss",t=>{
  const initial=.6,a=traversal(initial);
  t.diagnostic(JSON.stringify(a));
  assert.ok(a.engaged>4&&a.descended&&a.distance>=.12);
  assert.ok(a.maxRise>.002&&Math.abs(a.protrusion-a.maxRise)<.0002);
  assert.ok(a.minGap>=-1e-8);
  assert.ok(Math.abs(initial**2-a.speed**2-2*V.core.G0*a.climb)<.0001);
  assert.deepEqual(traversal(initial),a);
});

test("insufficient energy arrests the tyre on the uphill face and holds its pose",t=>{
  const a=traversal(.18);
  t.diagnostic(JSON.stringify(a));assert.ok(a.blocked&&a.maxRise>0&&a.maxRise<a.protrusion);
  assert.equal(a.speed,0);assert.ok(a.minGap>=-1e-8);
});

test("an oversized rendered stone, an airborne strike, a propeller and an unregistered rock keep their original contacts",()=>{
  for(const large of [true,false]){
    const {run,start,mesh,sweep}=track(large);
    const end={q:start.q,pos:{...start.pos,x:start.pos.x+.11}};
    const first=sweep(start,end);
    assert.ok(first?.wheel);
    if(large){
      assert.ok(mesh.protrusion>.65*run.model.fuselage.height*.35);
      assert.equal(V.fieldWheelRock.solve(run,start,end,2,.055,first,sweep),null);
    }else{
      run.phase="air";
      assert.equal(V.fieldWheelRock.solve(run,start,end,2,.055,first,sweep),null);
      run.phase="braking";
      for(const other of [{...first,part:"prop",wheel:null},{...first,obstacle:{...first.obstacle}}]){
        assert.equal(V.fieldWheelRock.solve(run,start,end,2,.055,other,sweep),null);
      }
    }
  }
});

test("a real wing face hits an overhead obstacle introduced along the corrected arc",t=>{
  const {run,start,obstacle,sweep,scenery,mesh}=track();
  const wing=run.airframe.pieces.find(g=>g.part==="wingL");
  const points=V.fieldAirframe.worldPoints(run.airframe,wing,start.pos,start.q);
  const tip=points.reduce((a,b)=>a.y<b.y?a:b);
  const nearTip=points.filter(p=>Math.abs(p.y-tip.y)<.035);
  const z=Math.max(...nearTip.map(p=>p.z))+.001;
  const x=tip.x+.06,y=tip.y;
  const fixed={id:"overhead",kind:"fence"};
  const a={x:x-.4,y:y-.01,z},b={x:x+.4,y:y-.01,z},c={x:x+.4,y:y+.002,z},d={x:x-.4,y:y+.002,z};
  scenery.trianglesIn=()=>[...mesh.faces,{points:[a,b,c],obstacle:fixed},{points:[c,d,a],obstacle:fixed}];
  const end={q:start.q,pos:{...start.pos,x:start.pos.x+.12}};
  const first=sweep(start,end);
  assert.equal(first.obstacle,obstacle);assert.equal(first.wheel,"gear");
  const solved=V.fieldWheelRock.solve(run,start,end,2,.06,first,sweep);
  assert.equal(solved.hit?.obstacle,fixed);
  assert.equal(solved.hit.part,"wingL");assert.equal(solved.hit.wheel,null);
  assert.ok(solved.pose.pos.z>start.pos.z&&solved.hit.fraction>first.fraction&&solved.hit.fraction<1);
  t.diagnostic(JSON.stringify({part:solved.hit.part,fraction:solved.hit.fraction,point:solved.hit.point}));
});

test("a single fast step pays for two successive chips from one generated stone cluster",t=>{
  const {run,start,sweep,scenery,direction,mesh}=track(false,true);
  const speed=45,dt=1/200;
  const end={q:start.q,pos:V.physics.add(start.pos,V.physics.mul(direction,speed*dt))};
  const first=sweep(start,end);
  assert.equal(first?.obstacle.id,"stone/-2,0/19.0");
  const second=scenery.trianglesIn().find(f=>f.obstacle.id==="stone/-2,0/19.2").obstacle;
  const rendered=scenery.trianglesIn().map(f=>V.fieldGround.triangle(...f.points)).filter(Boolean);
  const gear=run.airframe.pieces.find(g=>g.wheel==="gear");
  let penetration=0,probes=0;
  function observedSweep(a,b,ignore){
    if(ignore)for(const fraction of [.25,.5,.75,1]){
      const pos=V.physics.add(a.pos,V.physics.mul(V.physics.sub(b.pos,a.pos),fraction));
      const points=V.fieldAirframe.worldPoints(run.airframe,gear,pos,a.q);
      const overlap=V.fieldGround.intersectSupport(rendered,points,gear.faces,0);
      penetration=Math.max(penetration,overlap?.height??0);probes++;
    }
    return sweep(a,b,ignore);
  }
  const solved=V.fieldWheelRock.solve(run,start,end,speed,dt,first,observedSweep);
  assert.equal(solved.hit,null);assert.equal(solved.rock.obstacle,second);
  assert.ok(Math.abs(solved.pose.pos.z-start.pos.z)<1e-9);
  const climb=(speed**2-solved.speed**2)/(2*V.core.G0);
  assert.ok(Math.abs(climb-mesh.protrusion-V.fieldLandscape.stoneGeometry(second).protrusion)<.0001);
  assert.ok(probes>100&&penetration<.0003);
  t.diagnostic(JSON.stringify({ids:[first.obstacle.id,second.id],climb,before:speed,after:solved.speed,probes,penetration}));
});
