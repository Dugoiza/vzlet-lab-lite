(function(root){
  "use strict";
  const V=root.VZ, gravity=V.core.G0;
  const patches=new WeakMap();

  function interpolate(a,b,t){
    if(t===0)return a;
    if(t===1)return b;
    const keys=["x","y","z","w"],sign=keys.reduce((s,k)=>s+a.q[k]*b.q[k],0)<0?-1:1;
    return {...b,pos:V.physics.add(a.pos,V.physics.mul(V.physics.sub(b.pos,a.pos),t)),
      q:V.physics.qNorm(Object.fromEntries(keys.map(k=>[k,a.q[k]+t*(sign*b.q[k]-a.q[k])])))};
  }

  function pair(run,hit){
    if(!hit?.wheel)return null;
    const mesh=V.fieldLandscape?.stoneGeometry(hit.obstacle);
    const tyre=run.airframe.pieces.find(g=>g.part===hit.part&&g.wheel===hit.wheel);
    const radius=run.wheelSetup?.wheels.find(w=>w.id===hit.wheel)?.radius??
      (hit.wheel==="gear"?run.model.fuselage.height*.35:0);
    // Above this fraction of axle height the solid-obstacle response takes over.
    if(!mesh||!tyre||!(mesh.protrusion>0&&mesh.protrusion<=radius*.65))return null;
    if(!patches.has(mesh))patches.set(mesh,mesh.faces.map(f=>V.fieldGround.triangle(...f.points)).filter(Boolean));
    return {tyre,radius,mesh,surfaces:patches.get(mesh),obstacle:hit.obstacle};
  }

  function support(run,pose,pair){
    const terrain=V.fieldAirframe.supportAt(run,pose.pos,pose.q,false,pose);
    const points=V.fieldAirframe.worldPoints(run.airframe,pair.tyre,{...pose.pos,z:0},pose.q,pose.angles,pose.ailerons);
    const onStone=V.fieldGround.intersectSupport(pair.surfaces,points,pair.tyre.faces,terrain.height);
    const contact=onStone?{...onStone,part:pair.tyre.part,wheel:pair.tyre.wheel}:terrain;
    return {pose:{...pose,pos:{...pose.pos,z:contact.height}},contact,rise:contact.height-terrain.height};
  }

  function solve(run,start,end,speed,dt,firstHit,sweep,poseAt=interpolate,pass=0){
    if(!run.airframe||!(dt>0)||!["roll","braking"].includes(run.phase))return null;
    let active=pass===0&&pair(run,run.wheelRock),current=active&&support(run,start,active);
    if(!current?.rise){
      active=pair(run,firstHit);
      if(!active)return null;
      current=null;
    }
    let progress=current?0:firstHit.fraction,remaining=1-progress;
    current??=support(run,poseAt(start,end,progress),active);
    const distance=Math.hypot(end.pos.x-start.pos.x,end.pos.y-start.pos.y);
    const step=Math.min(.002,active.radius/8,active.mesh.width/8);
    const ignore=(group,face)=>group===active.tyre&&face.obstacle?.id===active.obstacle.id&&
      !!V.fieldLandscape.stoneGeometry(face.obstacle);
    const holding=!speed&&run.wheelRock?.blocked&&current.rise>0;
    let velocity=speed,rock=null;
    function witness(point,rise,blocked){
      if(rock&&rise<=rock.riseM){
        rock={...rock,afterMps:velocity,blocked};
        return;
      }
      rock={wheel:active.tyre.wheel,part:active.tyre.part,point,obstacle:active.obstacle,
        riseM:rise,beforeMps:speed,afterMps:velocity,blocked};
    }
    if(current.rise)witness(current.contact.point,current.rise,holding);
    else if(firstHit)witness(firstHit.point,0,false);
    for(let i=0;i<128&&remaining>1e-12;i++){
      const ratio=speed>0?velocity/speed:1;
      const budget=distance>0?Math.min(remaining,step/(distance*ratio||step)):remaining;
      let advance=budget*ratio;
      let next=support(run,poseAt(start,end,Math.min(1,progress+advance)),active);
      // The ground-run integrator already follows terrain. Charge only the extra lift imposed by the stone.
      const cost=2*gravity*Math.max(0,next.rise-current.rise);
      const blocked=cost>velocity*velocity;
      if(blocked){
        let lo=0,hi=advance;
        next=current;
        for(let n=0;n<14;n++){
          const mid=(lo+hi)/2,test=support(run,poseAt(start,end,progress+mid),active);
          if(2*gravity*(test.rise-current.rise)>velocity*velocity)hi=mid;
          else {lo=mid;next=test;}
        }
        advance=lo;
      }
      const hit=sweep(current.pose,next.pose,ignore);
      if(hit){
        const fraction=1-remaining+budget*hit.fraction;
        return {pose:hit.pose,speed:velocity,contact:current.contact,rock,hit:{...hit,fraction}};
      }
      velocity=blocked?0:Math.sqrt(Math.max(0,velocity*velocity-cost));
      if(next.rise)witness(next.contact.point,next.rise,blocked||holding);
      else if(blocked&&rock)rock={...rock,afterMps:0,blocked:true};
      const leftRock=current.rise>0&&!next.rise;
      current=next;progress+=advance;remaining-=budget;
      if(blocked||!velocity||!current.contact.wheel)break;
      if(leftRock&&remaining>1e-12){
        const target=poseAt(start,end,Math.min(1,progress+remaining*velocity/speed));
        const contact=V.fieldAirframe.supportAt(run,target.pos,target.q,false,target);
        const pose={...target,pos:{...target.pos,z:contact.height}};
        const hit=sweep(current.pose,pose);
        if(hit&&pass<3){
          const following=solve(run,current.pose,pose,velocity,dt*remaining,hit,sweep,poseAt,pass+1);
          if(following){
            if(following.rock)following.rock={...following.rock,beforeMps:speed};
            if(following.hit)following.hit={...following.hit,fraction:1-remaining+remaining*following.hit.fraction};
            return following;
          }
        }
        return {pose:hit?.pose??pose,speed:velocity,contact,rock,
          hit:hit&&{...hit,fraction:1-remaining+remaining*hit.fraction}};
      }
    }
    if(remaining>1e-12&&velocity>0&&current.contact.wheel){
      // Fail closed if an unusually long grazing contact exhausts the spatial budget.
      velocity=0;
      if(rock)rock={...rock,afterMps:0,blocked:true};
    }
    return {pose:current.pose,speed:velocity,contact:current.contact,rock,hit:null};
  }
  V.fieldWheelRock={version:"wheel-support-rock/1",solve};
})(globalThis);
