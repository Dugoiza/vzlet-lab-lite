(function (root) {
  "use strict";
  const VZ=root.VZ=root.VZ||{};
  const mode="tricycle-v1";
  const vec=(x=0,y=0,z=0)=>({x,y,z});
  const details={
    "gear-leg":{name:"Стойка шасси",type:"box",size:vec(.009,.007,.055),material:"plastic",color:"#627383"},
    "gear-axle":{name:"Ось колеса",type:"cylinder",size:vec(.003,.003,.025),material:"steel",color:"#758997"},
    "gear-hub":{name:"Ступица колеса",type:"cylinder",size:vec(.021,.021,.011),bore:.0032,material:"plastic",color:"#bac7ce"},
    "gear-tire":{name:"Шина колеса",type:"cylinder",size:vec(.03,.03,.01),bore:.021,material:"rubber",color:"#252e32"}
  };
  const spec=id=>Object.hasOwn(details,id)?details[id]:VZ.gearRetainers?.profile(id)??null;
  const active=model=>model.gear.detail===mode;
  const isPart=part=>!!spec(part.catalogId)||VZ.gearSockets?.isSocket(part)===true||VZ.gearWebs?.isWeb(part)===true;
  const hullMounted=(part,model)=>part.mount?.surface==="fuselage"||
    model.parts.some(p=>p.id===part.joint?.parentId&&VZ.gearSockets?.isSocket(p));
  const estimated=model=>model.gear.installed&&!active(model);
  const bore=part=>part.gearBoreM??spec(part.catalogId)?.bore;
  const propRadius=model=>{
    if(!model.prop.installed)return 0;
    const drive=VZ.drivePassports?.get(model.prop.passportId);
    return drive?drive.propDiameter/2:Math.max(.05,Math.min(.10,model.fuselage.height*1.6));
  };
  const propX=model=>{
    const drive=VZ.drivePassports?.get(model.prop.passportId);
    return drive?VZ.drivePassports.propFront(model.prop,drive):.006;
  };
  const catalog=[...Object.entries(details).map(([id,item])=>({id,name:item.name,kind:id,category:"Шасси",grade:6})),
    ...(VZ.gearRetainers?.catalogue??[])];
  const base=(id,identifier)=>{
    const {name,type,size,material,color,massG}=spec(id);
    return {id:identifier,catalogId:id,name,type,size:{...size},material,color,mass:massG===undefined?null:massG/1000,position:vec(),rotation:vec()};
  };

  function validatePart(part){
    VZ.gearRetainers?.validatePart(part);
    VZ.gearSockets?.validatePart(part);
    VZ.gearWebs?.validatePart(part);
    const item=spec(part.catalogId),inside=bore(part);
    if(item&&part.type!==item.type||part.gearBoreM!==undefined&&!item?.bore)
      throw Error("Повреждена геометрия детали шасси.");
    if(inside!==undefined&&(!Number.isFinite(inside)||inside<.001||inside>=Math.min(part.size.x,part.size.y)))
      throw Error("Отверстие должно быть меньше наружного диаметра и не меньше 1 мм.");
    if(part.axleDrilled!==undefined&&!(part.catalogId==="gear-leg"&&part.axleDrilled===true))
      throw Error("Отверстие под ось задано для стойки шасси.");
    if(part.axleDrilled&&part.cad){
      const {kind,holes,operations}=part.cad;
      if(kind!=="profile-solid"||!Array.isArray(holes)||holes.length||!Array.isArray(operations)||
        ![1,2].includes(operations.length)||operations.at(-1)?.kind!=="drill"||
        operations.length===2&&(operations[0]?.kind!=="union"||operations[0].tool?.body))
        throw Error("Повреждён рецепт стойки с отверстием под ось.");
    }
  }

  function install(model,cgX,makeId){
    if(!VZ.core.hasFuselage(model))throw Error("Для готовой схемы шасси нужен штатный корпус. Свои опоры добавляйте как детали.");
    if(active(model)||model.parts.some(isPart))throw Error("Сначала проверьте уже добавленные детали шасси.");
    if(model.parts.length>52)throw Error("Для трёх опор нужны 12 свободных мест в дереве деталей.");
    const {length,width,height}=model.fuselage;
    const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
    const main=clamp(cgX/length+.11,.39,.76),nose=clamp(cgX/length-.29,.1,.24);
    const bottom=Math.min(-height*.5-Math.max(.032,length*.07),-propRadius(model)-.016);
    const wheelZ=bottom+.015,track=Math.max(.046,width*1.24,length*.12);
    const parts=[];
    for(const [label,station,side] of [["левая",main,-1],["правая",main,1],["носовая",nose,0]]){
      const y=side*track,zTop=VZ.render3d.fuselageFloorAt(model,station)+.004;
      const footY=y-(side||-1)*.013,axleY=(footY+y)/2,axleShift=axleY-footY;
      const inner=side*Math.min(width*.16,.009);
      const rise=zTop-wheelZ,reach=footY-inner,angle=Math.atan2(reach,rise);
      const leg=base("gear-leg",makeId()),axle=base("gear-axle",makeId()),hub=base("gear-hub",makeId()),tire=base("gear-tire",makeId());
      leg.name=`Стойка · ${label}`;
      leg.size.z=Math.hypot(reach,rise);
      leg.rotation.x=angle;
      leg.position=vec(station*length,(inner+footY)/2,(zTop+wheelZ)/2);
      leg.mount={surface:"fuselage",station,chord:.5,offset:vec(0,leg.position.y,leg.position.z)};
      const wheel=vec(station*length,y,wheelZ);
      axle.name=`Ось · ${label}`;hub.name=`Ступица · ${label}`;tire.name=`Шина · ${label}`;
      axle.joint={parentId:leg.id,offset:vec(0,axleShift*Math.cos(angle),-leg.size.z/2-axleShift*Math.sin(angle)),rotation:vec(Math.PI/2-angle)};
      hub.joint={parentId:axle.id,offset:vec(0,0,axleY-y),rotation:vec()};
      tire.joint={parentId:hub.id,offset:vec(),rotation:vec()};
      for(const part of [axle,hub,tire]){
        part.position={...wheel};part.rotation=vec(Math.PI/2);
      }
      axle.position.y=axleY;
      parts.push(leg,axle,hub,tire);
    }
    return {...model,gear:{...model.gear,installed:false,detail:mode},parts:[...model.parts,...parts]};
  }

  const axis=({x,y,z})=>vec(Math.cos(z)*Math.sin(y)*Math.cos(x)+Math.sin(z)*Math.sin(x),
    Math.sin(z)*Math.sin(y)*Math.cos(x)-Math.cos(z)*Math.sin(x),Math.cos(y)*Math.cos(x));
  const scalar=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
  const delta=(a,b)=>vec(a.x-b.x,a.y-b.y,a.z-b.z);
  const norm=a=>Math.hypot(a.x,a.y,a.z);
  const plus=(a,b,k)=>vec(a.x+b.x*k,a.y+b.y*k,a.z+b.z*k);
  const circular=p=>Math.abs(p.size.x-p.size.y)<.0001;
  const edgeM=.001;
  const fitEpsilonM=1e-10;
  const legSpec=(part)=>part.catalogId==="gear-leg";
  const boreOperation=part=>part.axleDrilled?VZ.partGeometry.activeCad(part)?.operations?.at(-1):null;

  function drillLimits(drill,halfY){
    const {centerM,direction,radiusM}=drill;
    const hits=[-halfY,halfY].map(y=>plus(centerM,direction,(y-centerM.y)/direction.y));
    const allowance=key=>radiusM*Math.hypot(1,direction[key]/direction.y);
    return {left:Math.min(...hits.map(p=>p.x))-allowance("x"),right:Math.max(...hits.map(p=>p.x))+allowance("x"),
      bottom:Math.min(...hits.map(p=>p.z))-allowance("z"),top:Math.max(...hits.map(p=>p.z))+allowance("z")};
  }

  function mountedAxles(model,legId){
    const legs=model.parts.filter(part=>legSpec(part)&&(legId?part.id===legId:hullMounted(part,model)));
    if(legs.length!==(legId?1:3))throw Error(legId?"Выберите стойку шасси.":"В комплекте должны быть три стойки, закреплённые на корпусе.");
    return legs.map(leg=>{
      const axles=model.parts.filter(part=>part.catalogId==="gear-axle"&&part.joint?.parentId===leg.id);
      if(axles.length!==1)throw Error(`«${leg.name}» должна быть соединена с одной осью.`);
      return {leg,axle:axles[0]};
    });
  }

  function drillPlan(leg,axle,diameterM,extendAxle=false){
    const radiusM=diameterM/2,direction=axis(axle.joint.rotation),halfY=leg.size.y/2;
    const clearance=radiusM-axle.size.x/2;
    if(!circular(axle)||!Number.isFinite(radiusM)||clearance<.00005-fitEpsilonM||clearance>.00075+fitEpsilonM)
      throw Error("Диаметр отверстия должен превышать диаметр оси на 0,1–1,5 мм.");
    if(Math.abs(direction.y)<.35)throw Error("Направьте ось через две боковые грани стойки.");
    const offset=axle.joint.offset,centerM=plus(offset,direction,-offset.y/direction.y);
    const reach=axle.size.x/2*Math.sqrt(Math.max(0,1-direction.y**2))/Math.abs(direction.y);
    const minimum=2*((halfY+Math.abs(offset.y))/Math.abs(direction.y)+reach);
    let nextAxle=axle;
    if(axle.size.z<minimum){
      const mm=Math.ceil((minimum+.0002)*2000)/2;
      if(!extendAxle)throw Error(`«${axle.name}»: нужна длина оси не менее ${VZ.core.F.d1(mm)} мм.`);
      nextAxle={...axle,size:{...axle.size,z:mm/1000}};
    }
    const lengthM=2*(halfY+radiusM+.001)/Math.abs(direction.y);
    const operation={kind:"drill",centerM,direction,radiusM,lengthM};
    const ext=drillLimits(operation,halfY),baseline=-leg.size.z/2;
    if(ext.left<-leg.size.x/2+edgeM-1e-10||ext.right>leg.size.x/2-edgeM+1e-10||ext.top>leg.size.z/2-edgeM+1e-10)
      throw Error("До края стойки должен остаться хотя бы 1 мм. Сместите ось или увеличьте ширину стойки.");
    const bottom=Math.min(baseline,ext.bottom-edgeM);
    if(bottom<baseline-.016||centerM.z>baseline+.012)
      throw Error("Разместите ось у нижнего конца стойки.");
    const operations=[];
    if(bottom<baseline-1e-7){
      const top=baseline+.001;
      operations.push({kind:"union",tool:{sizeM:vec(leg.size.x,leg.size.y,top-bottom),centerM:vec(0,0,(top+bottom)/2)}});
    }
    const part={...leg,axleDrilled:true};delete part.cad;
    operations.push(operation);
    if(!boreFits(part,nextAxle,operations))throw Error("Ось должна проходить через обе стороны стойки. Проверьте длину и соединение оси.");
    return {part,operations,axle:nextAxle};
  }

  function boreFits(leg,axle,operations){
    const drill=operations?.at(-1);
    if(drill?.kind!=="drill")return false;
    const {direction,centerM,radiusM,lengthM}=drill,halfY=leg.size.y/2,end=operations[0]?.tool;
    const baseBottom=-leg.size.z/2,extension=end?.sizeM?.z??0;
    const bottom=end?end.centerM.z-extension/2:baseBottom;
    if(end&&(end.centerM.x!==0||end.centerM.y!==0||Math.abs(end.sizeM.x-leg.size.x)>1e-8||
        Math.abs(end.sizeM.y-leg.size.y)>1e-8||end.centerM.z+extension/2<=baseBottom||bottom>=baseBottom))return false;
    if(Math.abs(direction.y)<.35||lengthM*Math.abs(direction.y)/2<=halfY+Math.abs(centerM.y)+radiusM)return false;
    const limits=drillLimits(drill,halfY);
    if(limits.left<-leg.size.x/2+edgeM-1e-10||limits.right>leg.size.x/2-edgeM+1e-10||
      limits.top>leg.size.z/2-edgeM+1e-10||limits.bottom<bottom+edgeM-1e-10)return false;
    const actual=axis(axle.joint.rotation),fit=Math.abs(scalar(actual,direction)),shaftR=axle.size.x/2;
    if(Math.abs(actual.y)<.35||fit<.99||radiusM-shaftR>.00075+fitEpsilonM)return false;
    const offset=axle.joint.offset;
    return [-halfY,halfY].every(y=>{
      const t=(y-offset.y)/actual.y;
      const endReach=shaftR*Math.sqrt(Math.max(0,1-actual.y**2))/Math.abs(actual.y);
      const d=delta(plus(offset,actual,t),centerM),perp=norm(plus(d,direction,-scalar(d,direction)));
      return Math.abs(t)+endReach<=axle.size.z/2+fitEpsilonM&&perp+shaftR/fit+.00005<=radiusM+fitEpsilonM;
    });
  }

  function coaxial(a,b){
    const d=delta(a.position,b.position),dir=axis(a.rotation),shift=scalar(d,dir);
    return Math.abs(scalar(dir,axis(b.rotation)))>.9995&&norm(plus(d,dir,-shift))<=.0005&&
      Math.abs(shift)+a.size.z/2<=b.size.z/2+.0005;
  }

  function footFit(model,tire,axle,leg){
    const end=plus(leg.position,axis(leg.rotation),-leg.size.z/2),a=axis(axle.rotation);
    const toAxle=delta(end,axle.position),projection=scalar(toAxle,a),width=Math.max(leg.size.x,leg.size.y)/2;
    const seat=leg.axleDrilled?!!boreOperation(leg)&&boreFits(leg,axle,leg.cad.operations):
      Math.abs(projection)+width<axle.size.z/2+.001&&norm(plus(toAxle,a,-projection))<=.002;
    return seat&&
      Math.abs(scalar(delta(tire.position,end),a))>width+tire.size.z/2&&
      VZ.render3d.fitsFuselage(model,[plus(leg.position,axis(leg.rotation),leg.size.z/2)]);
  }

  function inspect(model,mass,{retainers=true}={}){
    const blank={wheels:[],issues:[],roll:false};
    if(!active(model))return {...blank,roll:estimated(model)};
    const G=VZ.partGeometry,parts=model.parts.filter(isPart).map(p=>G.resolvedPart(p,model));
    const byId=new Map(parts.map(p=>[p.id,p])),wheels=[],issues=[];
    const S=VZ.gearSockets,W=VZ.gearWebs,sockets=S?parts.filter(S.isSocket):[];
    if(S?.active(model)&&sockets.length!==3)issues.push({text:"Для разбега нужны три внутренних вкладыша стоек."});
    if(W?.active(model))issues.push(...W.inspect(model,parts.filter(W.isWeb),sockets));
    if(model.parts.some(p=>p.catalogId==="wheel-left"||p.catalogId==="wheel-right"))
      issues.push({text:"Снимите прежние цельные колёса перед разбегом."});
    for(const tire of parts.filter(p=>p.catalogId==="gear-tire")){
      const hub=byId.get(tire.joint?.parentId),axle=byId.get(hub?.joint?.parentId),leg=byId.get(axle?.joint?.parentId);
      let reason,target=tire.id;
      if(hub?.catalogId!=="gear-hub"||axle?.catalogId!=="gear-axle"||leg?.catalogId!=="gear-leg"||!hullMounted(leg,model))
        reason="Соедините шину со ступицей, ступицу с осью и стойку с корпусом.";
      else if(![tire,hub,axle].every(circular)||Math.abs(axis(tire.rotation).y)<.96||!coaxial(tire,hub)||!coaxial(hub,axle)||
        Math.abs(bore(tire)-hub.size.x)>.0005||bore(hub)<axle.size.x||bore(hub)-axle.size.x>.001)
        reason="Проверьте диаметры, ширину и совпадение осей шины, ступицы и оси.";
      else if(!footFit(model,tire,axle,leg)){
        target=leg.id;
        reason=leg.axleDrilled?"Проверьте отверстие в стойке, проход оси и крепление к корпусу.":
          "Посадите ось на конец стойки, закрепите стойку на корпусе и оставьте зазор между стойкой и шиной.";
      }
      if(!reason&&wheels.some(w=>w.legId===leg.id||w.hubId===hub.id||
        norm(delta(w.position,tire.position))<(w.radius+tire.size.x/2)))
        reason="У каждой опоры должна быть своя стойка, и колёса не должны перекрываться.";
      if(reason)issues.push({partId:target,text:reason});
      else{
        wheels.push({id:tire.id,hubId:hub.id,legId:leg.id,axleId:axle.id,position:tire.position,axis:axis(tire.rotation),radius:tire.size.x/2,halfWidth:tire.size.z/2});
        if(S?.active(model)){
          const socket=byId.get(leg.joint?.parentId),conflict=S.fit(model,leg,socket,sockets);
          if(conflict)issues.push({partId:socket?.id??leg.id,text:`${leg.name}. ${conflict}`});
        }
        if(retainers&&VZ.gearRetainers?.active(model)){
          const conflict=VZ.gearRetainers.check(axle,hub,leg,tire,parts);
          if(conflict)issues.push({partId:axle.id,text:`${leg.name}. ${conflict}`});
        }
      }
    }
    if(parts.some(p=>p.supportConflict&&(retainers||!VZ.gearRetainers?.profile(p.catalogId))))issues.push({text:"У одной из деталей шасси потеряна опора."});
    if(retainers&&VZ.gearRetainers?.active(model)&&parts.some(p=>p.retainerSlot&&!p.joint))
      issues.push({text:"Установите или снимите неподсоединённый крепёж шасси."});
    if(S?.active(model)&&sockets.some(socket=>parts.filter(p=>legSpec(p)&&p.joint?.parentId===socket.id).length!==1))
      issues.push({text:"Соедините каждый внутренний вкладыш с одной стойкой."});
    if(wheels.length!==3)issues.push({text:`Соберите три опоры для разбега. Сейчас собрано ${wheels.length}.`});
    if(wheels.length===3){
      const [nose,a,b]=[...wheels].sort((a,b)=>a.position.x-b.position.x).map(w=>w.position);
      const cg=vec(mass.cgX,mass.cgY);
      const side=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
      const signed=[side(nose,a,cg),side(a,b,cg),side(b,nose,cg)];
      if(Math.abs(side(nose,a,b))<.0003||nose.x+.012>Math.min(a.x,b.x)||
        !(signed.every(value=>value>1e-5)||signed.every(value=>value< -1e-5)))
        issues.push({text:"Переместите опоры или груз: ЦМ должен находиться внутри треугольника колёс."});
      const bottom=Math.min(...wheels.map(w=>w.position.z-w.radius*Math.sqrt(Math.max(0,1-w.axis.z**2))-w.halfWidth*Math.abs(w.axis.z)));
      if(bottom>=-Math.max(propRadius(model),model.fuselage.height*.5)-.004)
        issues.push({text:"Увеличьте просвет под винтом и корпусом."});
    }
    return {wheels,issues,roll:issues.length===0};
  }

  VZ.gearAssembly={mode,active,estimated,catalog,spec,base,isPart,bore,axis,propRadius,propX,validatePart,install,inspect,
    mountedAxles,drillPlan,boreOperation,hullMounted};
})(globalThis);
