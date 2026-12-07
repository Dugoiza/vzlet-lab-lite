(function(root){
  "use strict";
  const V=root.VZ,P=V.physics,C=V.core;
  const version="airframe-mesh/1";
  const labels={fuse:"фюзеляж",wingL:"левая консоль",wingR:"правая консоль",upperWingL:"левая верхняя консоль",
    upperWingR:"правая верхняя консоль",htail:"стабилизатор",vtail:"киль",pitch:"руль высоты",yaw:"руль направления",
    aileronLeft:"левый элерон",aileronRight:"правый элерон",gear:"стойка шасси",prop:"винт",struts:"межкрыльевая стойка",
    motor:"мотор",attachment:"импортированная деталь"};

  function propeller(model,detailed){
    const drive=model.prop.passportId&&V.drivePassports.get(model.prop.passportId);
    return detailed?{x:V.gearAssembly.propX(model),radius:V.gearAssembly.propRadius(model)}:
      drive?{x:V.drivePassports.propFront(model.prop,drive),radius:drive.propDiameter/2}:
        {x:-.009,radius:Math.max(.058,model.fuselage.height*1.55)};
  }

  function rodMotion(rod,angles,ailerons){
    const {side,axis,solve,neutral,direction,toBody}=rod;
    const shaft=side?(ailerons?.[side]?.status==="ready"?ailerons.shaftDeg:0):angles?.[axis]?.shaftDeg??0;
    let sample=neutral;
    if(shaft){
      try{sample=solve(shaft)??neutral;}
      catch{ /* An imported frame can contain a shaft position the linkage cannot reach. */ }
    }
    const position=V.tailLinkage.pose(sample).position;
    const to=P.norm(P.sub(toBody(sample.b),toBody(sample.a)));
    const cross=P.cross(direction,to);
    const rotation=P.qNorm({...cross,w:1+P.dot(direction,to)});
    return {position,body:toBody(position),rotation};
  }

  function prepare(run,{sweptPropeller=true,legacyStockGear=false}={}){
    const {model,mass,wheelSetup}=run,source=V.render3d.buildMesh(model,{legacyStockGear}),groups=new Map();
    const toBody=p=>P.v3(mass.cgX-p.x,p.y-mass.cgY,p.z-mass.cgZ);
    const rods=new Map();
    function attachRod(id,axis,side,solve){
      const neutral=solve(0);
      if(!neutral)return;
      rods.set("custom-"+id,{axis,side,solve,neutral,toBody,midpoint:toBody(V.tailLinkage.pose(neutral).position),
        direction:P.norm(P.sub(toBody(neutral.b),toBody(neutral.a)))});
    }
    for(const [axis,row] of Object.entries(run.actuation??{})){
      if(row.status==="ready")attachRod(model.tail.linkages[axis].rodId,axis,null,run.actuators[axis].sample);
    }
    for(const [side,mechanism] of Object.entries(run.rollActuator?.sides??{})){
      attachRod(model.aileronDrive.rods[side],null,side,mechanism.pose);
    }
    const wheels=new Set(wheelSetup?.wheels.map(row=>row.id));
    const triples=V.depthRenderer.triangles(source);
    for(const {ids,material:{face}} of triples){
      if(sweptPropeller&&face.group==="prop")continue;
      const part=face.hingeAxis??(face.group==="motor"?"motor":face.part);
      const custom=part.startsWith("custom-")?part.slice(7):null;
      const wheel=face.contactWheel?"gear":wheels.has(custom)?custom:null;
      const key=part+"/"+wheel;
      if(!groups.has(key))groups.set(key,{part,wheel,axis:face.hingeAxis,points:[],faces:[],indices:new Map()});
      const group=groups.get(key);
      group.faces.push(ids.map(i=>{
        if(!group.indices.has(i)){group.indices.set(i,group.points.length);group.points.push(source.verts[i]);}
        return group.indices.get(i);
      }));
    }
    if(sweptPropeller&&model.prop.installed){
      const {x,radius}=propeller(model,!!wheelSetup),count=64;
      const points=Array.from({length:count},(_,i)=>{
        const angle=i*2*Math.PI/count;return P.v3(x,radius*Math.cos(angle),radius*Math.sin(angle));
      });
      groups.set("prop",{part:"prop",wheel:null,points,faces:[points.map((_,i)=>i)]});
    }
    const hinges={};
    if(run.actuation)for(const axis of Object.keys(run.actuation))hinges[axis]=V.tailLinkage.hinge(model,axis);
    if(run.ailerons){
      const planned=V.ailerons.geometry(model);
      for(const [side,name] of [["left","aileronLeft"],["right","aileronRight"]])hinges[name]=planned[side]?.hinge;
    }
    let radius=0;
    const pieces=[...groups.values()].sort((a,b)=>Number(!!b.wheel)-Number(!!a.wheel)).map(({part,wheel,axis,points,faces})=>{
      const body=points.map(toBody),hinge=hinges[axis],rod=rods.get(part);
      const armReach=rod?P.len(toBody(rod.neutral.pivot))+P.len(P.sub(rod.neutral.a,rod.neutral.pivot))+rod.neutral.lengthM/2:0;
      for(const [i,p] of points.entries()){
        radius=Math.max(radius,P.len(body[i]),hinge?P.len(toBody(hinge.a))+P.len(P.sub(p,hinge.a)):0,
          rod?armReach+P.len(P.sub(body[i],rod.midpoint)):0);
      }
      return {part,wheel,axis,hinge,rod,points,faces,body};
    });
    return {source,triples,pieces,radius,toBody,rods};
  }

  function supportAt(run,pos,q,nearOnly=false,pose){
    const {ground,airframe}=run,r=airframe.radius;
    const terrain=[...(ground.contactTrianglesIn??ground.trianglesIn)?.(pos.x-r,pos.y-r,pos.x+r,pos.y+r)??[]];
    if(nearOnly&&pos.z>(terrain.length?Math.max(...terrain.map(t=>t.maxHeight)):ground.at(pos.x,pos.y))+r+.025)return null;
    const angles=pose?pose.angles:run.record?run.state.linkages:run.actuation;
    const ailerons=pose?pose.ailerons:run.record?run.state.ailerons:run.ailerons;
    let best=null;
    for(const group of airframe.pieces){
      const points=worldPoints(airframe,group,{x:pos.x,y:pos.y,z:0},q,angles,ailerons);
      let candidate;
      if(terrain.length){
        candidate=V.fieldGround.intersectSupport(terrain,points,group.faces,best?.height??-Infinity);
      }else for(const p of points){
        const z=ground.at(p.x,p.y),height=z-p.z;
        if(height>(candidate?.height??best?.height??-Infinity))candidate={height,point:{x:p.x,y:p.y,z}};
      }
      if(candidate)best={...candidate,part:group.part,wheel:group.wheel};
    }
    return best;
  }

  function worldPoints(airframe,group,pos,q,angles,ailerons){
    const angle=group.axis==="aileronLeft"?ailerons?.left?.surfaceDeg:group.axis==="aileronRight"?ailerons?.right?.surfaceDeg:angles?.[group.axis]?.surfaceDeg;
    const motion=group.rod&&rodMotion(group.rod,angles,ailerons);
    return group.body.map((body,i)=>{
      if(angle&&group.hinge)body=airframe.toBody(V.tailLinkage.rotate(group.points[i],group.hinge.a,group.hinge.direction,angle*C.D2R));
      if(motion)body=P.add(motion.body,P.qRotate(motion.rotation,P.sub(body,group.rod.midpoint)));
      return P.add(pos,P.qRotate(q,body));
    });
  }

  function label(model,contact){
    if(!contact)return "";
    if(contact.wheel==="gear")return "колесо шасси";
    const custom=contact.part?.startsWith("custom-")?contact.part.slice(7):null;
    return model.parts.find(part=>part.id===(contact.wheel??custom))?.name??labels[contact.part]??"корпус или винт";
  }
  function validPart(model,id){
    return Object.hasOwn(labels,id)||(typeof id==="string"&&id.startsWith("custom-")&&model.parts.some(p=>p.id===id.slice(7)));
  }
  V.fieldAirframe={version,propeller,prepare,rodMotion,supportAt,worldPoints,label,validPart};
})(globalThis);
