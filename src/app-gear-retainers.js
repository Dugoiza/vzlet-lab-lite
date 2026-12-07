(function(root){
  "use strict";
  const V=root.VZ=root.VZ||{};
  const mode="maedler-shim-stack-v1";
  const v=(x=0,y=0,z=0)=>({x,y,z});
  const collarId="gear-collar-623003006",shimId="gear-shim-624303065";
  const profiles={
    [collarId]:{name:"Стопорное кольцо Mädler DIN 705 A",sku:"623003006",standard:"DIN 705 A",massG:1.23,
      color:"#78838a",size:v(.007,.007,.005),screw:"M2 × 3",source:"https://smarthost.maedler.de/datenblaetter/K43_681_EN.pdf"},
    [shimId]:{name:"Шайба Mädler DIN 988",sku:"624303065",standard:"DIN 988",massG:.09,
      color:"#bbc3c9",size:v(.006,.006,.0005),source:"https://www.maedler.de/Article/624303065"}
  };
  const profile=id=>Object.hasOwn(profiles,id)?profiles[id]:null;
  for(const item of Object.values(profiles))Object.assign(item,{type:"cylinder",bore:.003,material:"steel",category:"Крепёж"});
  const catalogue=Object.entries(profiles).map(([id,item])=>({id,name:item.name,category:item.category,grade:8,kind:id}));
  const slots=[
    {key:"shaft-in",id:collarId,label:"Стопор оси · изнутри"},
    {key:"shaft-out",id:collarId,label:"Стопор у стойки"},
    {key:"shim-in",id:shimId,label:"Шайба · изнутри"},
    {key:"shim-out",id:shimId,label:"Шайба · снаружи"},
    {key:"wheel-out",id:collarId,label:"Стопор колеса · снаружи"}
  ];
  const epsilon=1e-8;
  const boreTolerance=.000001;
  const stopClearance=.00015;
  const wheelClearance=.0002;
  const shaftLengthIncrement=.0005;
  const active=model=>model.gear.retention===mode;
  const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
  const cross=(a,b)=>v(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
  const minus=(a,b)=>v(a.x-b.x,a.y-b.y,a.z-b.z);
  const plus=(a,b,t)=>v(a.x+b.x*t,a.y+b.y*t,a.z+b.z*t);
  const unit=a=>{
    const n=Math.hypot(a.x,a.y,a.z);return v(a.x/n,a.y/n,a.z/n);
  };

  function validatePart(part){
    const data=profile(part.catalogId);
    if(data&&(part.type!==data.type||part.material!==data.material||part.mass===null||part.gearBoreM!==undefined||
      Object.keys(data.size).some(k=>Math.abs(part.size[k]-data.size[k])>epsilon)))
      throw Error("Габариты покупного крепежа заданы паспортом Mädler.");
    if(part.retainerSlot!==undefined&&!slots.some(slot=>slot.key===part.retainerSlot&&slot.id===part.catalogId))
      throw Error("Неверное назначение детали крепежа.");
    if(part.retainerTight!==undefined&&!(part.catalogId===collarId&&typeof part.retainerTight==="boolean"))
      throw Error("Состояние винта задано для стопорного кольца.");
  }

  function axisFits(part,bore,shaftR){
    if(!part.joint)return false;
    const d=V.gearAssembly.axis(part.joint.rotation),offset=part.joint.offset;
    const half=part.size.z/2;
    if(Math.abs(d.z)<.98)return false;
    const r=shaftR/Math.abs(d.z);
    return [-half,half].every(t=>Math.hypot(offset.x+d.x*t,offset.y+d.y*t)+r<=bore/2+boreTolerance);
  }

  function clipPlane(points,direction,bound){
    const result=[];
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length],da=dot(a,direction)-bound,db=dot(b,direction)-bound;
      if(da<=0)result.push(a);
      if((da<0&&db>0)||(da>0&&db<0))result.push(plus(a,minus(b,a),da/(da-db)));
    }
    return result;
  }

  function stockSpan(mesh,axle,sign){
    const d=V.gearAssembly.axis(axle.rotation),u=unit(cross(d,Math.abs(d.x)<.8?v(1):v(0,1))),w=cross(d,u);
    // Only the part of the drilled leg under the ring face can stop its axial travel.
    const radialPlanes=Array.from({length:48},(_,i)=>{
      const a=i*Math.PI/24;
      const c=Math.cos(a);
      return plus(v(u.x*c,u.y*c,u.z*c),w,Math.sin(a));
    });
    const relative=mesh.verts.map(point=>minus(point,axle.position));
    let low=Infinity,high=-Infinity;
    for(const face of mesh.faces){
      let polygon=face.v.map(i=>relative[i]);
      for(const plane of radialPlanes){
        if(!polygon.length)break;
        polygon=clipPlane(polygon,plane,profiles[collarId].size.x/2);
      }
      for(const vertex of polygon){const t=sign*dot(vertex,d);low=Math.min(low,t);high=Math.max(high,t);}
    }
    return Number.isFinite(low)&&high-low>epsilon?[low,high]:null;
  }

  function intersectsStock(mesh,position,d,half,r){
    const back=v(-d.x,-d.y,-d.z),origin=mesh.verts.map(p=>minus(p,position));
    return mesh.faces.some(face=>{
        const clipped=clipPlane(clipPlane(face.v.map(i=>origin[i]),d,half),back,half);
        if(!clipped.length)return false;
        const radial=clipped.map(p=>plus(p,d,-dot(p,d)));
        const turns=[];
        for(let i=0;i<radial.length;i++){
          const a=radial[i],b=radial[(i+1)%radial.length],delta=minus(b,a);
          const length=dot(delta,delta),fraction=length?Math.max(0,Math.min(1,-dot(delta,a)/length)):0;
          const nearest=plus(a,delta,fraction);
          if(dot(nearest,nearest)<(r-epsilon)**2)return true;
          turns.push(dot(cross(a,b),d));
        }
        return radial.length>2&&(turns.every(turn=>turn>0)||turns.every(turn=>turn<0));
    });
  }

  function screwClashes(mesh,collar){
    const {y,z}=collar.rotation;
    const d=v(Math.cos(z)*Math.cos(y),Math.sin(z)*Math.cos(y),-Math.sin(y));
    return intersectsStock(mesh,plus(collar.position,d,.003),d,.0015,.001);
  }

  function check(axle,hub,leg,tire,parts){
    if(!V.gearAssembly.boreOperation(leg))return "Сначала постройте точный канал в стойке.";
    const connected=parts.filter(p=>profile(p.catalogId)&&p.joint?.parentId===axle.id);
    const used=new Map();
    for(const slot of slots){
      const matching=connected.filter(p=>p.retainerSlot===slot.key&&p.catalogId===slot.id);
      if(matching.length!==1)return `Проверьте комплект. ${slot.label} должен быть установлен в одном экземпляре.`;
      used.set(slot.key,matching[0]);
    }
    if(connected.length!==slots.length)return "На оси есть дополнительный крепёж. Проверьте комплект.";
    const shaftR=axle.size.x/2,sign=Math.sign(hub.joint.offset.z);
    if(!sign||Math.abs(shaftR-.0015)>boreTolerance||!axisFits(hub,V.gearAssembly.bore(hub),shaftR)||
      [...used.values()].some(p=>!axisFits(p,profile(p.catalogId).bore,shaftR)))return "Совместите ось Ø3 мм с отверстиями ступицы и крепежа.";
    if([...used.values()].some(p=>p.catalogId===collarId&&p.retainerTight!==true))return "Затяните установочные винты стопорных колец.";
    const stock=V.partGeometry.mesh(leg,true);
    if([tire,hub].some(p=>intersectsStock(stock,p.position,V.gearAssembly.axis(p.rotation),p.size.z/2,Math.max(p.size.x,p.size.y)/2)))
      return "Стойка пересекается со ступицей или шиной.";
    if([...used.values()].some(p=>p.catalogId===collarId&&screwClashes(stock,p)))return "Установочный винт пересекается со стойкой. Поверните кольцо вокруг оси.";
    const range=p=>[sign*p.joint.offset.z-p.size.z/2,sign*p.joint.offset.z+p.size.z/2];
    const pos=key=>range(used.get(key));
    const span=stockSpan(stock,axle,sign);
    if(!span)return "Стопорные кольца не имеют упора на стойке.";
    const [lowLeg,highLeg]=span;
    const [lowHub,highHub]=range(hub);
    const lowStop=pos("shaft-in"),midStop=pos("shaft-out"),innerShim=pos("shim-in"),outerShim=pos("shim-out"),highStop=pos("wheel-out");
    if(lowStop[0]<-axle.size.z/2-epsilon||highStop[1]>axle.size.z/2+epsilon)return "Стопорное кольцо выходит за торец оси.";
    const shaftGaps=[lowLeg-lowStop[1],midStop[0]-highLeg];
    if(shaftGaps.some(gap=>gap< -epsilon)||shaftGaps.reduce((a,b)=>a+b)> .0005+epsilon)
      return "Проверьте упоры по обе стороны стойки. Допустимый суммарный ход оси в сборке до 0,5 мм.";
    const shimGaps=[innerShim[0]-midStop[1],highStop[0]-outerShim[1]];
    if(shimGaps.some(gap=>gap< -epsilon||gap>.0001+epsilon))return "Посадите шайбы на упорные торцы колец.";
    const play=[lowHub-innerShim[1],outerShim[0]-highHub];
    const axialTravel=play[0]+play[1]+shimGaps[0]+shimGaps[1];
    if(play.some(gap=>gap< -epsilon)||axialTravel<.00015-epsilon||axialTravel>.00060+epsilon)
      return "Проверьте зазор ступицы между шайбами. Осевой ход колеса должен быть 0,15–0,60 мм.";
    return null;
  }

  function plan(model,mass,{move=false,extend=false},makeId){
    const A=V.gearAssembly,G=V.partGeometry;
    const base=A.inspect(model,mass,{retainers:false});
    if(base.wheels.length!==3||!base.roll)throw Error("Перед установкой крепежа проверьте три опоры шасси.");
    const revised=new Map(),fresh=[],report=[];
    const byId=new Map(model.parts.map(part=>[part.id,part]));
    const existing=model.parts.filter(part=>profile(part.catalogId));
    const relevant=new Set();
    const changes=[];
    for(const wheel of base.wheels){
      const leg=byId.get(wheel.legId),hub=byId.get(wheel.hubId),axle=byId.get(wheel.axleId),tire=byId.get(wheel.id);
      if(!A.boreOperation(leg))throw Error("Постройте отверстия под оси в трёх стойках.");
      const shaftR=axle.size.x/2,sign=Math.sign(hub.joint.offset.z);
      if(!sign||Math.abs(shaftR-.0015)>boreTolerance||!axisFits(hub,A.bore(hub),shaftR))
        throw Error(`«${leg.name}»: проверьте ось Ø3 мм и соосность отверстия ступицы.`);
      const span=stockSpan(G.mesh(G.resolvedPart(leg,model),true),G.resolvedPart(axle,model),sign);
      if(!span)throw Error(`«${leg.name}»: для колец нет упора на стойке.`);
      const [lowLeg,highLeg]=span;
      const collar=profiles[collarId].size.z,shim=profiles[shimId].size.z;
      const inner=lowLeg-stopClearance-collar,mid=highLeg+stopClearance;
      const ideal=mid+collar+shim+wheelClearance+hub.size.z/2;
      const normal=sign*hub.joint.offset.z;
      const needsMove=Math.abs(ideal-normal)>.00006;
      const hubAt=needsMove?ideal:normal;
      const outer=hubAt+hub.size.z/2+wheelClearance;
      const locations=[inner,mid,mid+collar,outer,outer+shim];
      const required=2*Math.max(-inner,outer+shim+collar)+.0004;
      const needLength=required>axle.size.z+epsilon;
      const length=needLength?Math.ceil(required/shaftLengthIncrement)*shaftLengthIncrement:axle.size.z;
      if(needsMove&&!move||needLength&&!extend){
        const info=[];
        if(needsMove&&!move)info.push(`сместить колесо вдоль оси на ${V.core.F.d1((ideal-normal)*1000)} мм`);
        if(needLength&&!extend)info.push(`удлинить ось до ${V.core.F.d1(length*1000)} мм`);
        changes.push(`«${leg.name}»: ${info.join(" и ")}.`);
      }
      report.push({name:leg.name,moveM:hubAt-normal,lengthM:length,oldLengthM:axle.size.z});
      if(needsMove)revised.set(hub.id,{...hub,joint:{...hub.joint,offset:{...hub.joint.offset,z:sign*hubAt}}});
      if(needLength)revised.set(axle.id,{...axle,size:{...axle.size,z:length}});
      slots.forEach((slot,i)=>{
        const matches=existing.filter(p=>p.catalogId===slot.id&&p.retainerSlot===slot.key&&p.joint?.parentId===axle.id);
        if(matches.length>1)throw Error(`«${leg.name}»: удалите лишний крепёж перед восстановлением.`);
        const old=matches[0],name=slot.label+" · "+leg.name.replace(/^Стойка\s*·\s*/,"");
        const part=old??A.base(slot.id,makeId());
        const depth=profiles[slot.id].size.z;
        const updated={...part,name:old?.name??name.slice(0,80),retainerSlot:slot.key,mount:null,supportConflict:undefined,
          joint:{parentId:axle.id,offset:v(0,0,sign*(locations[i]+depth/2)),rotation:v()},
          ...(slot.id===collarId?{retainerTight:true}:{})};
        if(old){relevant.add(old.id);revised.set(old.id,updated);}else fresh.push(updated);
      });
    }
    if(changes.length)throw Error(changes.join(" "));
    if(existing.some(p=>!relevant.has(p.id)))throw Error("Проверьте добавленный вручную крепёж. Комплект собирается из связанных со своими осями деталей.");
    if(model.parts.length+fresh.length>64)throw Error("В дереве деталей недостаточно места для крепежа.");
    const assembly={...model,gear:{...model.gear,retention:mode},parts:[...model.parts.map(p=>revised.get(p.id)??p),...fresh]};
    G.validate(assembly.parts);
    const result=A.inspect(assembly,V.core.massProps(assembly));
    if(!result.roll)throw Error(result.issues[0].text);
    return {assembly,report,added:fresh.length};
  }

  V.gearRetainers={mode,active,profile,catalogue,check,plan,validatePart};
})(globalThis);
