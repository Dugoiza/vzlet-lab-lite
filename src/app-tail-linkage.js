(function(root){
  "use strict";
  const V=root.VZ=root.VZ||{};
  const axes=["pitch","yaw"],rad=Math.PI/180,radius=.001;
  const names={pitch:"Руль высоты",yaw:"Руль направления"};
  const rodNames={pitch:"Тяга руля высоты",yaw:"Тяга руля направления"};
  const vector=(x=0,y=0,z=0)=>({x,y,z}),add=(a,b)=>vector(a.x+b.x,a.y+b.y,a.z+b.z);
  const mul=(a,k)=>vector(a.x*k,a.y*k,a.z*k),sub=(a,b)=>add(a,mul(b,-1));
  const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
  const cross=(a,b)=>vector(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
  const length=a=>Math.hypot(a.x,a.y,a.z),unit=a=>mul(a,1/length(a));
  const between=(value,low,high)=>Number.isFinite(value)&&value>=low&&value<=high;
  const id=value=>typeof value==="string"&&/^[a-z][a-z0-9-]{0,55}$/i.test(value);
  const servoPart=part=>V.equipmentPassports?.get(part?.catalogId)?.kind==="servo";
  const isRod=part=>axes.includes(part?.controlRod);
  const config=(model,axis)=>model.tail.linkages?.[axis];

  function validate(model){
    const links=model.tail.linkages;
    if(links===undefined)return;
    if(!links||typeof links!=="object"||Array.isArray(links)||Object.keys(links).some(axis=>!axes.includes(axis)))
      throw Error("Повреждены приводы оперения.");
    const used=new Set();
    for(const c of Object.values(links)){
      if(!c||!id(c.servoId)||!id(c.rodId)||c.servoId===c.rodId||used.has(c.servoId)||used.has(c.rodId)||
        !between(c.armM,.004,.02)||!between(c.hornM,.005,.025)||!between(c.travelDeg,5,60))
        throw Error("Проверьте связи и размеры рулевого привода.");
      used.add(c.servoId);used.add(c.rodId);
    }
  }

  function hinge(model,axis){
    const t=model.tail,x=model.fuselage.tailStation;
    if(axis==="pitch"){
      const fraction=.79;
      return {a:vector(x+t.hChord*fraction,0,(t.mountZ||0)-(fraction-.25)*t.hChord*Math.sin(t.hIncidence)),
        direction:vector(0,1,0),rootFraction:fraction,tipFraction:fraction};
    }
    const rootFraction=.78,tipFraction=.9;
    return {a:vector(x+t.vChord*rootFraction),direction:unit(vector(t.vChord*(tipFraction-rootFraction),0,t.vHeight)),
      rootFraction,tipFraction};
  }

  function rotate(point,at,axis,angle){
    const p=sub(point,at),sin=Math.sin(angle),cos=Math.cos(angle);
    return add(at,add(add(mul(p,cos),mul(cross(axis,p),sin)),mul(axis,dot(axis,p)*(1-cos))));
  }

  function setup(model,axis,c){
    if(!model.tail.installed)throw Error("Установите оперение.");
    const part=model.parts.find(p=>p.id===c.servoId);
    if(!servoPart(part))throw Error("Выберите установленный сервопривод.");
    const G=V.partGeometry,servo=G.resolvedPart(part,model),box=G.orientedBox(servo);
    const [u,v,w]=box.basis.map(row=>vector(...row));
    const pivot=add(servo.position,add(mul(u,servo.size.x*.22),mul(w,servo.size.z/2)));
    const arm=mul(v,axis==="pitch"?-c.armM:c.armM),armT=cross(w,arm);
    const h=hinge(model,axis),offset=axis==="pitch"?-model.tail.hSpan*.065:model.tail.vHeight*.22/h.direction.z;
    const foot=add(h.a,mul(h.direction,offset));
    const horn=mul(axis==="pitch"?vector(0,0,1):vector(0,1,0),c.hornM),hornT=cross(h.direction,horn);
    const size=length(sub(add(foot,horn),add(pivot,arm)));
    const obstacles=model.parts.filter(p=>p.id!==servo.id&&(V.equipmentPassports.get(p.catalogId)||p.batteryTray))
      .map(p=>({part:p,box:V.equipmentPassports.envelope(p,model)}));
    return {pivot,arm,armT,foot,horn,hornT,size,obstacles};
  }

  function hits(a,b,box){
    const center=vector(...box.center),ab=sub(b,a);
    let lo=0,hi=1;
    for(const [i,basis] of box.basis.entries()){
      const axis=vector(...basis),r=box.half[i]+radius,first=dot(sub(a,center),axis),delta=dot(ab,axis);
      if(Math.abs(delta)<1e-10){if(Math.abs(first)>r)return false;continue;}
      const s=(-r-first)/delta,t=(r-first)/delta;
      lo=Math.max(lo,Math.min(s,t));hi=Math.min(hi,Math.max(s,t));
      if(lo>hi)return false;
    }
    return true;
  }

  function solve(g,angle){
    const sin=Math.sin(angle),cos=Math.cos(angle),a=add(g.pivot,add(mul(g.arm,cos),mul(g.armT,sin)));
    const inT=add(mul(g.arm,-sin),mul(g.armT,cos));
    const d=sub(g.foot,a),a0=dot(d,g.horn),a1=dot(d,g.hornT),amp=Math.hypot(a0,a1);
    const ratio=(g.size*g.size-dot(d,d)-dot(g.horn,g.horn))/(2*amp);
    const direction=Math.sign(dot(sub(g.foot,add(g.pivot,g.arm)),g.hornT));
    if(!direction||!Number.isFinite(ratio)||Math.abs(ratio)>=1)throw Error("Тяга достигает мёртвой точки. Проверьте плечи и ход качалки.");
    const theta=Math.atan2(a1,a0)-direction*Math.acos(ratio);
    const wrapped=Math.atan2(Math.sin(theta),Math.cos(theta));
    const out=Math.abs(wrapped)<1e-12?0:wrapped;
    if(Math.abs(out)>30*rad)throw Error("Руль выходит за пределы ±30°. Уменьшите ход качалки или увеличьте плечо кабанчика.");
    const b=add(g.foot,add(mul(g.horn,Math.cos(out)),mul(g.hornT,Math.sin(out))));
    const outT=add(mul(g.horn,-Math.sin(out)),mul(g.hornT,Math.cos(out))),rod=sub(b,a);
    const inputLever=dot(rod,inT)/(g.size*length(inT)),outputLever=dot(rod,outT)/(g.size*length(outT));
    if(Math.min(Math.abs(inputLever),Math.abs(outputLever))<.06)throw Error("Тяга проходит слишком близко к мёртвой точке.");
    return {a,b,inputDeg:angle/rad,outputDeg:out/rad,lengthM:length(rod),pivot:g.pivot,foot:g.foot,transmission:inputLever/outputLever};
  }

  function pose(sample){
    const dir=unit(sub(sample.b,sample.a));
    return {position:mul(add(sample.a,sample.b),.5),rotation:vector(0,Math.atan2(Math.hypot(dir.x,dir.y),dir.z),Math.atan2(dir.y,dir.x))};
  }

  function sweep(g,travelDeg){
    const count=Math.ceil(travelDeg*2),samples=[];
    let sign=0;
    for(let i=0;i<=count;i++){
      const from=-travelDeg+i*travelDeg*2/count,sample=solve(g,from*rad);
      const candidateSign=Math.sign(sample.transmission);
      if(sign&&candidateSign!==sign)throw Error("Передача меняет направление на рабочем ходе. Сместите качалку.");
      sign=candidateSign;
      for(const {part,box} of g.obstacles){
        if(hits(sample.a,sample.b,box)||hits(sample.pivot,sample.a,box))throw Error(`На ходе тяга или качалка пересекает габарит «${part.name}».`);
      }
      samples.push(sample);
    }
    return samples;
  }

  function checkSeparation(model,axis,samples){
    const other=axis==="pitch"?"yaw":"pitch",c=config(model,other);
    if(!c||!model.parts.some(p=>p.id===c.rodId))return;
    const tested=sweep(setup(model,other,c),c.travelDeg);
    const lateral=rows=>rows.flatMap(p=>[p.a.y,p.b.y]);
    const a=lateral(samples),b=lateral(tested);
    if(Math.max(...a)+2*radius>Math.min(...b)&&Math.max(...b)+2*radius>Math.min(...a))
      throw Error("Боковые диапазоны двух тяг перекрываются. Разведите качалки и тяги по сторонам корпуса.");
  }

  function hasNeutralFit(model,rod,g){
    const expected=pose(solve(g,0)),world=V.partGeometry.resolvedPart(rod,model);
    return Math.abs(rod.size.z-g.size)<=1e-5&&length(sub(world.position,expected.position))<=1e-5&&
      length(sub(world.rotation,expected.rotation))<=1e-5;
  }

  function inspect(model,axis){
    const c=config(model,axis);
    if(!c)return null;
    try{
      const rod=model.parts.find(p=>p.id===c.rodId);
      if(!rod||rod.controlRod!==axis)throw Error("Установите тягу этого привода.");
      const g=setup(model,axis,c);
      if(!hasNeutralFit(model,rod,g))throw Error("Тяга не совпадает с шарнирами в нейтрали. Пересоберите привод.");
      const samples=sweep(g,c.travelDeg);checkSeparation(model,axis,samples);
      return {ok:true,lengthM:g.size,ends:[samples[0].outputDeg,samples.at(-1).outputDeg]};
    }catch(error){return {ok:false,message:error.message};}
  }

  function install(model,axis,values,makeId){
    const old=config(model,axis),c={...values,rodId:old?.rodId??makeId()};
    const tail={...model.tail,linkages:{...model.tail.linkages,[axis]:c}};
    const parts=model.parts.filter(p=>p.id!==old?.rodId);
    if(parts.length>=64)throw Error("Освободите место для тяги в дереве деталей.");
    const candidate={...model,tail,parts};validate(candidate);
    const g=setup(candidate,axis,c),sample=solve(g,0);
    const rod={id:c.rodId,name:rodNames[axis],controlRod:axis,type:"cylinder",size:vector(radius*2,radius*2,g.size),
      ...pose(sample),material:"steel",mass:null,color:"#687984"};
    const assembly={...candidate,parts:[...parts,rod]};
    const checked=inspect(assembly,axis);
    if(!checked?.ok)throw Error(checked?.message??"Выберите рулевую поверхность.");
    return assembly;
  }

  function display(model,axis,input){
    const c=config(model,axis),rod=c&&model.parts.find(p=>p.id===c.rodId);
    if(!rod||!model.tail.installed)return null;
    try{
      const g=setup(model,axis,c);
      return hasNeutralFit(model,rod,g)?solve(g,Math.max(-c.travelDeg,Math.min(c.travelDeg,input||0))*rad):null;
    }
    catch{return null;}
  }

  function flightActuators(model){
    const result={};
    for(const axis of axes){
      const c=config(model,axis);
      if(!c)continue;
      const check=inspect(model,axis);
      if(!check.ok){result[axis]={message:check.message};continue;}
      const g=setup(model,axis,c),h=hinge(model,axis);
      let area=0,effect=0;
      for(let i=0;i<20;i++){
        const t=(i+.5)/20,lead=axis==="pitch"?.55*t:.45*t;
        const chord=1+(axis==="pitch"?.15:.1)*t-lead;
        const station=(h.rootFraction+(h.tipFraction-h.rootFraction)*t-lead)/chord;
        const theta=Math.acos(1-2*station);
        area+=chord;
        if(axis==="yaw"||t>=.1)effect+=chord*(1-(theta-Math.sin(theta))/Math.PI);
      }
      const servo=model.parts.find(part=>part.id===c.servoId);
      const rate=60/(V.equipmentPassports.get(servo.catalogId).secondsPer60LowV??.17);
      const sample=angle=>solve(g,angle*rad);
      result[axis]={travelDeg:c.travelDeg,rate,effect:effect/area,sample,solve:angle=>sample(angle).outputDeg};
    }
    return result;
  }

  V.tailLinkage={names,axes,servoPart,isRod,validate,config,hinge,rotate,pose,inspect,install,display,flightActuators,
    fourBar:{solve,hits,pose}};
})(globalThis);
