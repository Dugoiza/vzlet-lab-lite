(function (root) {
  "use strict";
  const V=root.VZ=root.VZ||{};
  const mode="socket-v1",depth=.003,wall=.0015,gap=.000125,margin=.00025;
  const axes=["x","y","z"],epsilon=1e-8;
  const active=model=>model.gear.upperMounts===mode;
  const isSocket=part=>part?.gearUpperSocket===true;
  const vec=(x=0,y=0,z=0)=>({x,y,z});
  const shift=(a,b,d)=>vec(a.x+b.x*d,a.y+b.y*d,a.z+b.z*d);
  const clearSize=leg=>vec(leg.size.x+2*gap,leg.size.y+2*gap,depth+.002);
  const recipe=leg=>[{kind:"subtract",tool:{sizeM:clearSize(leg),centerM:vec()}}];

  function validatePart(part){
    if(part.gearUpperSocket!==undefined&&(!isSocket(part)||part.catalogId||part.type!=="box"))
      throw Error("Повреждён вкладыш верхнего крепления шасси.");
  }

  function stock(part,extra=0){
    return V.partGeometry.mesh({...part,cad:undefined,
      size:Object.fromEntries(axes.map(axis=>[axis,part.size[axis]+2*extra]))});
  }

  function inside(model,socket){
    const {verts,faces}=stock(socket,margin);
    const stations=model.fuselage.sections?.map(p=>p.t)??Array.from({length:19},(_,i)=>i/18);
    const points=[...verts];
    const planes=stations.map(t=>t*model.fuselage.length);
    for(const {v} of faces)for(let i=0;i<v.length;i++){
      const a=verts[v[i]],b=verts[v[(i+1)%v.length]];
      points.push(shift(a,{x:b.x-a.x,y:b.y-a.y,z:b.z-a.z},.5));
      for(const x of planes){
        if(x<=Math.min(a.x,b.x)||x>=Math.max(a.x,b.x))continue;
        const t=(x-a.x)/(b.x-a.x);
        points.push(vec(x,a.y+t*(b.y-a.y),a.z+t*(b.z-a.z)));
      }
    }
    return points.every(point=>V.render3d.fitsFuselage(model,[point]));
  }

  const bounds=verts=>axes.map(axis=>{
    let min=Infinity,max=-Infinity;
    for(const p of verts){min=Math.min(min,p[axis]);max=Math.max(max,p[axis]);}
    return [min,max];
  });
  const overlaps=(a,b)=>a.every(([low,high],i)=>Math.min(high,b[i][1])-Math.max(low,b[i][0])>epsilon);

  function fit(model,leg,socket,sockets){
    const G=V.partGeometry;
    if(!isSocket(socket)||socket.supportConflict||(!V.gearWebs?.active(model)&&socket.mount?.surface!=="fuselage"))
      return "Соедините стойку с внутренним вкладышем на корпусе.";
    const cad=G.activeCad(socket),expected=G.solidSignature(socket,[],recipe(leg)),opening=clearSize(leg);
    const volume=(socket.size.x*socket.size.y-opening.x*opening.y)*depth;
    if(cad?.kind!=="profile-solid"||cad.signature!==expected||Math.abs(cad.volumeM3-volume)>1e-12||
        Math.abs(socket.size.z-depth)>epsilon||["x","y"].some(axis=>socket.size[axis]-opening[axis]<wall*2-epsilon))
      return "Проверьте точное сквозное гнездо и толщину стенок вкладыша.";
    const {offset,rotation}=leg.joint;
    if(axes.some(axis=>Math.abs(rotation[axis])>epsilon)||["x","y"].some(axis=>Math.abs(offset[axis])>gap+epsilon)||
        Math.abs(offset.z+leg.size.z/2-depth/2)>epsilon)
      return "Совместите стойку с гнездом. Верх стойки должен быть заподлицо с вкладышем.";
    if(!inside(model,socket))return "Вкладыш выходит за внутреннюю область корпуса.";
    const box=bounds(stock(socket).verts);
    if(sockets.some(other=>other.id!==socket.id&&overlaps(box,bounds(stock(other).verts))))
      return "Внутренние вкладыши перекрываются. Разведите опоры шасси.";
    return null;
  }

  function plan(model,makeId){
    const A=V.gearAssembly,G=V.partGeometry;
    if(active(model)||model.parts.some(isSocket))throw Error("Вкладыши уже добавлены. Проверьте их в дереве деталей.");
    if(model.parts.length>61)throw Error("Для трёх вкладышей нужны три места в дереве деталей.");
    if(!A.inspect(model,V.core.massProps(model)).roll)throw Error("Проверьте сборку трёх опор перед подгонкой вкладышей.");
    const changes=new Map(),solids=[],report=[];
    const obstacles=model.parts.filter(p=>!A.isPart(p)).map(p=>bounds(G.mesh(G.resolvedPart(p,model),true).verts));
    for(const {leg,axle} of A.mountedAxles(model,null)){
      if(!A.boreOperation(leg))throw Error("Сначала просверлите отверстия под оси во всех трёх стойках.");
      const world=G.resolvedPart(leg,model),direction=A.axis(world.rotation),socketId=makeId();
      const size=vec(leg.size.x+2*(wall+gap),leg.size.y+2*(wall+gap),depth);
      const base={id:socketId,name:(leg.name.replace(/^Стойка/,"Вкладыш")+(leg.name.startsWith("Стойка")?"":" · вкладыш")).slice(0,80),
        gearUpperSocket:true,type:"box",material:"plastic",mass:null,color:"#c58a57",size,rotation:world.rotation};
      let socket,extension=0;
      for(let step=0;step<=72;step++){
        const position=shift(world.position,direction,leg.size.z/2-depth/2+step*margin);
        const mount={...leg.mount,offset:vec(position.x-leg.mount.station*model.fuselage.length,position.y,position.z)};
        const proposal={...base,position,mount};
        const box=bounds(stock(proposal).verts);
        if(obstacles.some(other=>overlaps(other,box))||!inside(model,proposal))continue;
        socket=proposal;extension=step*margin;obstacles.push(box);break;
      }
      if(!socket)throw Error(`«${leg.name}»: внутри корпуса нет свободного места под гнездо. Сместите стойку или соседние детали.`);
      const amount=extension/2;
      const part={...leg,size:{...leg.size,z:leg.size.z+extension},position:shift(world.position,direction,amount),
        mount:null,rotation:world.rotation,joint:{parentId:socket.id,offset:vec(0,0,depth/2-(leg.size.z+extension)/2),rotation:vec()}};
      delete part.cad;
      const movedAxle={...axle,joint:{...axle.joint,offset:{...axle.joint.offset,z:axle.joint.offset.z-amount}}};
      const operations=G.activeCad(leg).operations.map(op=>{
        if(op.kind==="drill")return {...op,centerM:{...op.centerM,z:op.centerM.z-amount}};
        return {...op,tool:{...op.tool,centerM:{...op.tool.centerM,z:op.tool.centerM.z-amount}}};
      });
      changes.set(axle.id,movedAxle);
      solids.push({part,operations},{part:socket,operations:recipe(leg)});
      report.push({name:socket.name,extension,opening:clearSize(leg)});
    }
    return {changes,solids,report};
  }

  V.gearSockets={mode,active,isSocket,validatePart,fit,plan};
})(globalThis);
