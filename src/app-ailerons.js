(function(root){
  "use strict";
  const V=root.VZ=root.VZ||{};
  const sides=["left","right"],rad=Math.PI/180;
  const names={left:"Левый элерон",right:"Правый элерон"};
  const defaults={inner:.48,outer:.91,fraction:.76,gapM:.0012,armM:.005,hornM:.019,clockDeg:18.66,travelDeg:15};
  const rodKind={left:"aileron-left",right:"aileron-right"};
  const vector=(x,y,z)=>({x,y,z}),add=(a,b)=>vector(a.x+b.x,a.y+b.y,a.z+b.z);
  const mul=(a,k)=>vector(a.x*k,a.y*k,a.z*k),sub=(a,b)=>add(a,mul(b,-1));
  const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
  const cross=(a,b)=>vector(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
  const length=a=>Math.hypot(a.x,a.y,a.z),unit=a=>mul(a,1/length(a));
  const lerp=(a,b,t)=>a+(b-a)*t;
  const inRange=(n,lo,hi)=>Number.isFinite(n)&&n>=lo&&n<=hi;
  const id=value=>typeof value==="string"&&/^[a-z][a-z0-9-]{0,55}$/i.test(value);
  const cache=new WeakMap(),mechanisms=new WeakMap();
  const isRod=part=>part?.controlRod===rodKind.left||part?.controlRod===rodKind.right;

  function validate(model){
    const c=model.aileronDrive;
    if(c===undefined)return;
    if(!c||c.schema!==1||![c.servoId,c.rods?.left,c.rods?.right].every(id)||
      new Set([c.servoId,c.rods.left,c.rods.right].map(value=>value.toLowerCase())).size!==3||
      !inRange(c.inner,.10,.85)||!inRange(c.outer,.25,.98)||c.outer-c.inner<.1||
      !inRange(c.fraction,.55,.92)||!inRange(c.gapM,.0004,.005)||!inRange(c.armM,.004,.018)||
      !inRange(c.hornM,.006,.025)||!inRange(c.clockDeg,-45,45)||!inRange(c.travelDeg,5,40))
      throw Error("Проверьте границы элеронов, зазор и размеры привода.");
  }

  function chordBounds(points,y){
    const epsilon=1e-9,xs=[];
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length];
      if(Math.abs(y-a.y)<epsilon)xs.push(a.x);
      if(Math.min(a.y,b.y)+epsilon<y&&y<Math.max(a.y,b.y)-epsilon)
        xs.push(lerp(a.x,b.x,(y-a.y)/(b.y-a.y)));
    }
    const distinct=xs.sort((a,b)=>a-b).filter((x,i)=>!i||x-xs[i-1]>epsilon);
    return distinct.length>0&&distinct.length<=2?[distinct[0],distinct.at(-1)]:null;
  }

  function wingSide(model,g,side){
    const c=model.aileronDrive,w=model.wing,panel=g[side],sign=side==="left"?-1:1;
    if(!(panel?.area>0))return null;
    const skin=V.render3d.airfoilSection,wz=w.mountZ||0,twist=w.twist||0;
    const nominal=(t)=>{
      if(w.spanSections){
        const s=V.core.spanSection(w,g,side,t);
        if(!s)return null;
        const point=(f,upper)=>V.render3d.spanSurface(w,s,f,upper);
        return {y:s.y,le:V.core.spanPoint(s,0).x,te:V.core.spanPoint(s,1).x,pitch:s.pitch,point,
          upper:f=>point(f,true).z,lower:f=>point(f,false).z};
      }
      const y=sign*t*panel.reach,ref=Math.abs(y)/(g.half*panel.scale);
      const chord=lerp(g.rootChord,g.tipChord,ref),refLE=lerp(g.rootLE.x,g.tipLE.x,ref);
      const bounds=w.planform?chordBounds(panel.outline,y/panel.scale):[refLE,refLE+chord];
      if(!bounds)return null;
      const [le,te]=bounds,pitch=w.incidence+ref*twist;
      const base=wz+Math.abs(y)*Math.tan(w.dihedral);
      const profile=(f,upper)=>{
        if(w.planform && !w.customFoil){
          const z=(lerp(le,te,f)-refLE-.25*chord)*Math.sin(pitch);
          return base-z+(upper?1:-1)*Math.max(.006,g.mac*.10)*.5*(1-.45*ref);
        }
        const foil=skin(w,f);
        return base+chord*((upper?foil.upper:foil.lower)-(f-.25)*Math.sin(pitch));
      };
      return {y,le,te,pitch,upper:f=>profile(f,true),lower:f=>profile(f,false)};
    };
    const tessellation=[...new Set([0,1,c.inner,c.outer,...Array.from({length:17},(_,i)=>i/16),
      ...(w.spanSections?w.spanSections[side].map(row=>row.t):[]),
      ...(w.planform?panel.outline.map(p=>Math.min(1,Math.abs(p.y*panel.scale)/panel.reach)):[])])].sort((a,b)=>a-b);
    const at=t=>{
      const row=nominal(t),f=c.fraction;
      return row&&vector(row.point?(row.point(f,true).x+row.point(f,false).x)*.5:lerp(row.le,row.te,f),row.y,(row.upper(f)+row.lower(f))*.5);
    };
    const a=at(c.inner),b=at(c.outer),range=c.outer-c.inner;
    if(!a||!b||panel.reach*range<=c.gapM*5)return null;
    const section=t=>{
      const row=nominal(t);
      return row&&{...row,xH:lerp(a.x,b.x,(t-c.inner)/range)};
    };
    const samples=[...tessellation,...tessellation.slice(1).map((t,i)=>(t+tessellation[i])/2)];
    if(!samples.every(t=>{
      const row=section(t);
      if(!row)return false;
      if(t<c.inner||t>c.outer)return true;
      if(row.xH-row.le<c.gapM*2||row.te-row.xH<c.gapM*2)return false;
      const f=(row.xH-row.le)/(row.te-row.le),z=lerp(a.z,b.z,(t-c.inner)/range);
      return z>=row.lower(f)-1e-8&&z<=row.upper(f)+1e-8;
    }))return null;
    const step=(range-2*c.gapM/panel.reach)/8;
    const panels=Array.from({length:8},(_,i)=>{
      const row=section(c.inner+c.gapM/panel.reach+(i+.5)*step),chord=row.te-row.le;
      return {area:chord*step*panel.reach,position:vector(row.le+.25*chord,row.y,(row.lower(.25)+row.upper(.25))*.5),
        hingeFraction:(row.xH+c.gapM*.5-row.le)/chord,incidence:row.pitch};
    });
    return {inner:c.inner,outer:c.outer,gapM:c.gapM,hinge:{a,b,direction:unit(sub(b,a))},section,tessellation,panels};
  }

  function geometry(model){
    if(!model.aileronDrive)return {};
    if(cache.has(model))return cache.get(model);
    const wing=V.core.wingGeometry(model),result={};
    for(const side of sides){
      const panel=wingSide(model,wing,side);
      if(panel)result[side]=panel;
    }
    cache.set(model,result);
    return result;
  }

  function drive(model,side,panel){
    if(!panel)throw Error("Для шарнира нужен непрерывный участок крыла с достаточным зазором.");
    const c=model.aileronDrive,part=model.parts.find(p=>p.id===c.servoId);
    if(!V.tailLinkage.servoPart(part))throw Error("Установите назначенный сервопривод.");
    const G=V.partGeometry,servo=G.resolvedPart(part,model);
    const [u,v,w]=G.orientedBox(servo).basis.map(row=>vector(...row));
    const pivot=add(servo.position,add(mul(u,servo.size.x*.22),mul(w,servo.size.z/2)));
    const sign=side==="left"?-1:1;
    const arm=mul(add(mul(u,Math.sin(c.clockDeg*rad)),mul(v,sign*Math.cos(c.clockDeg*rad))),c.armM);
    const {a,b,direction}=panel.hinge,foot=add(a,mul(sub(b,a),.49)),down=vector(0,0,-1);
    const horn=mul(unit(sub(down,mul(direction,dot(down,direction)))),c.hornM);
    const config={pivot,arm,armT:cross(w,arm),foot,horn,hornT:cross(direction,horn),size:length(sub(add(foot,horn),add(pivot,arm)))};
    const {solve,hits,pose}=V.tailLinkage.fourBar;
    const obstacles=model.parts.filter(p=>p.id!==part.id&&(V.wiring.profile(p)||p.batteryTray))
      .map(p=>({part:p,box:V.equipmentPassports.envelope(p,model)}));
    const at=shaftDeg=>{
      const row=solve(config,shaftDeg*rad);
      return {...row,surfaceDeg:row.outputDeg};
    };
    let sense=0;
    for(let i=0,count=Math.ceil(c.travelDeg*2);i<=count;i++){
      const row=at(lerp(-c.travelDeg,c.travelDeg,i/count)),next=Math.sign(row.transmission);
      if(sense&&next!==sense)throw Error("Привод меняет направление передачи на ходе. Измените положение качалки.");
      sense=next;
      for(const {part,box} of obstacles){
        if(hits(row.a,row.b,box)||hits(row.pivot,row.a,box))throw Error(`На рабочем ходе привод пересекает «${part.name}».`);
      }
    }
    if(sense<=0)throw Error("Направление тяги не соответствует общему сервоприводу. Измените качалку.");
    const zero=pose(at(0));
    return {shape:zero,lengthM:config.size,pose:at,hinge:panel.hinge,panels:panel.panels};
  }

  function inspect(model){
    const c=model.aileronDrive;
    if(!c)return {};
    if(mechanisms.has(model))return mechanisms.get(model);
    const panels=geometry(model),result={};
    for(const side of sides){
      try{
        const m=drive(model,side,panels[side]);
        const rod=model.parts.find(p=>p.id===c.rods[side]&&p.controlRod===rodKind[side]);
        if(!rod)throw Error("Тяга снята. Установите её для этой стороны.");
        const world=V.partGeometry.resolvedPart(rod,model);
        if(Math.abs(rod.size.z-m.lengthM)>1e-5||length(sub(m.shape.position,world.position))>1e-5||
          length(sub(m.shape.rotation,world.rotation))>1e-5)throw Error("Пересоберите тягу по изменившимся шарнирам.");
        result[side]={...m,ok:true};
      }catch(error){result[side]={ok:false,message:error.message};}
    }
    mechanisms.set(model,result);
    return result;
  }

  function install(model,settings,makeId){
    const previous=model.aileronDrive?.rods,rods=Object.fromEntries(sides.map(side=>[side,previous?.[side]??makeId()]));
    const c={schema:1,...settings,rods};
    const parts=model.parts.filter(part=>![previous?.left,previous?.right].includes(part.id));
    if(parts.length>62)throw Error("Освободите место для двух тяг.");
    const candidate={...model,parts,aileronDrive:c};
    validate(candidate);
    const panel=geometry(candidate);
    const created=sides.map(side=>{
      const m=drive(candidate,side,panel[side]);
      return {id:rods[side],name:side==="left"?"Тяга левого элерона":"Тяга правого элерона",
        controlRod:rodKind[side],type:"cylinder",size:vector(.002,.002,m.lengthM),...m.shape,
        color:"#65777d",material:"steel",mass:model.parts.find(p=>p.id===rods[side])?.mass??null};
    });
    return {...candidate,parts:[...parts,...created]};
  }

  function actuator(model){
    const c=model.aileronDrive;
    if(!c)return null;
    const selected=V.wiring.profile(model.parts.find(p=>p.id===c.servoId));
    return {servoId:c.servoId,rate:60/(selected?.secondsPer60LowV??.17),travelDeg:c.travelDeg,
      sides:Object.fromEntries(Object.entries(inspect(model)).filter(([,row])=>row.ok))};
  }

  function motion(model,side,shaftDeg){
    const m=inspect(model)[side];
    return m?.ok?m.pose(Math.max(-model.aileronDrive.travelDeg,Math.min(model.aileronDrive.travelDeg,shaftDeg||0))):null;
  }

  V.ailerons={sides,names,defaults,isRod,validate,geometry,install,inspect,actuator,motion};
})(globalThis);
