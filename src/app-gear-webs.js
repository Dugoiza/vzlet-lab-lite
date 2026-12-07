(function(root){
  "use strict";
  const V=root.VZ=root.VZ||{};
  const mode="transverse-v1",thickness=.003,skinClearance=.0002,land=.00005,seam=.00005;
  const vec=(x=0,y=0,z=0)=>({x,y,z});
  const active=model=>model.gear.frameSupport===mode;
  const isWeb=part=>part?.gearFrameWeb==="front"||part?.gearFrameWeb==="rear";
  const distance=(p,a,b)=>((b.y-a.y)*(p.z-a.z)-(b.z-a.z)*(p.y-a.y))/Math.hypot(b.y-a.y,b.z-a.z);
  const contains=(outline,points,reserve=0)=>outline.every((a,i)=>points.every(p=>distance(p,a,outline[(i+1)%outline.length])>=reserve-1e-9));

  function validatePart(part){
    if(part.gearFrameWeb!==undefined&&(!isWeb(part)||part.catalogId||part.type!=="sketch")){
      throw Error("Повреждена поперечная опора каркаса.");
    }
  }

  function clip(polygon,signedDistance){
    const result=[];
    let a=polygon.at(-1),da=a?signedDistance(a):0;
    for(const b of polygon){
      const db=signedDistance(b);
      if((da>=0)!==(db>=0)){
        const t=da/(da-db);
        result.push({y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});
      }
      if(db>=0)result.push(b);
      a=b;da=db;
    }
    return result.filter((p,i)=>{
      const prev=result[(i+result.length-1)%result.length];
      return Math.hypot(p.y-prev.y,p.z-prev.z)>1e-8;
    });
  }

  function hullSections(model,a,b){
    const R=V.render3d,rings=R.fuselageRingsBetween(model,a,b);
    return rings.flatMap((ring,i)=>i?[...R.fuselageRingsBetween(model,(rings[i-1][0].x+ring[0].x)/2,
      (rings[i-1][0].x+ring[0].x)/2).slice(0,1),ring]:[ring]);
  }

  const normalToX=part=>Math.abs(part.rotation.y)<1e-8&&Math.abs(part.rotation.z)<1e-8;
  function face(socket,side){
    if(!normalToX(socket))return null;
    const vertices=V.partGeometry.orientedBox(socket).vertices;
    const plane=socket.position.x+(side==="front"?-1:1)*socket.size.x/2;
    return {plane,vertices:vertices.filter(p=>Math.abs(p.x-plane)<1e-8)};
  }

  function profile(web){
    return V.partGeometry.solidInput(web,[]).profile.map(([u,v])=>({y:web.position.y+v,z:web.position.z-u}));
  }

  function fittedPart(model,group,side,id,name){
    const faces=group.map(socket=>face(socket,side)),mate=faces[0].plane;
    if(faces.some(item=>Math.abs(item.plane-mate)>seam))return null;
    const a=side==="front"?mate-thickness:mate,b=a+thickness;
    const rings=hullSections(model,a,b);
    if(!rings.length)return null;
    const points=faces.flatMap(item=>item.vertices);
    const top=Math.max(...points.map(p=>p.z))+.004;
    let outline=clip(rings[0],p=>top-p.z);
    for(const ring of rings)for(const [i,start] of ring.entries()){
      const end=ring[(i+1)%ring.length];
      outline=clip(outline,p=>distance(p,start,end)-skinClearance);
    }
    if(outline.length<3||outline.length>64||!contains(outline,points,land))return null;
    const ys=outline.map(p=>p.y),zs=outline.map(p=>p.z);
    const ymin=Math.min(...ys),zmax=Math.max(...zs);
    const size=vec(zmax-Math.min(...zs),Math.max(...ys)-ymin,thickness);
    const sketch=outline.map(p=>({x:(zmax-p.z)/size.x,y:(p.y-ymin)/size.y}));
    const part={id,name,type:"sketch",sketch,size,color:"#b86f44",material:"plastic",mass:null,
      gearFrameWeb:side,position:vec((a+b)/2),rotation:vec(0,Math.PI/2,0)};
    const local=V.partGeometry.solidInput(part,[]).profile;
    part.position.y=ymin-Math.min(...local.map(p=>p[1]));
    part.position.z=zmax+Math.min(...local.map(p=>p[0]));
    part.mount={surface:"fuselage",station:part.position.x/model.fuselage.length,chord:.5,offset:vec(0,part.position.y,part.position.z)};
    return part;
  }

  const bounds=vertices=>["x","y","z"].map(axis=>{
    const values=vertices.map(p=>p[axis]);return [Math.min(...values),Math.max(...values)];
  });
  const clashes=(a,b)=>a.every(([low,high],i)=>Math.min(high,b[i][1])-Math.max(low,b[i][0])>1e-7);

  function plan(model,makeId){
    const G=V.partGeometry,A=V.gearAssembly,S=V.gearSockets;
    if(!S.active(model)||!A.inspect(model,V.core.massProps(model)).roll)throw Error("Сначала соберите три верхних вкладыша и проверьте шасси.");
    if(active(model)||model.parts.some(isWeb))throw Error("Поперечные опоры уже есть в дереве деталей.");
    if(model.parts.length>62)throw Error("Освободите два места для опор каркаса.");
    const sockets=model.parts.filter(S.isSocket).map(p=>G.resolvedPart(p,model)).sort((a,b)=>a.position.x-b.position.x);
    if(sockets.length!==3||sockets.some(p=>!normalToX(p))||sockets[1].position.x-sockets[0].position.x<.012){
      throw Error("Для поперечных опор установите носовой вкладыш впереди, а грани основных вкладышей разверните поперёк корпуса.");
    }
    const obstacles=G.resolvedParts(model).map(p=>bounds(G.mesh(p,true).verts));
    const structures=[];
    for(const [group,name] of [[[sockets[0]],"Опора каркаса · носовая"],[sockets.slice(1),"Опора каркаса · основные стойки"]]){
      const id=makeId();
      let part;
      for(const side of ["front","rear"]){
        const web=fittedPart(model,group,side,id,name);
        if(!web)continue;
        const box=bounds(G.mesh(web,true).verts);
        if(!obstacles.some(other=>clashes(other,box))){part=web;obstacles.push(box);break;}
      }
      if(!part)throw Error(`«${name}»: поперечная пластина не помещается или грани вкладышей не сходятся в одной плоскости. Проверьте положение вкладышей и соседних деталей.`);
      structures.push({part,socketIds:group.map(p=>p.id),areaM2:group.reduce((sum,p)=>sum+p.size.y*p.size.z,0)});
    }
    return structures;
  }

  function assemble(base,structures){
    const G=V.partGeometry,assembly={...base,gear:{...base.gear,frameSupport:mode},parts:[...base.parts,...structures.map(row=>row.part)]};
    const parents=new Map(structures.flatMap(row=>row.socketIds.map(id=>[id,row.part.id])));
    return {...assembly,parts:assembly.parts.map(p=>parents.has(p.id)?G.jointFromWorld(p,assembly,parents.get(p.id)):p)};
  }

  function inspect(model,webs,sockets){
    const issues=[];
    if(webs.length!==2)issues.push({text:"Для разбега нужны две поперечные опоры каркаса."});
    for(const socket of sockets){
      if(!webs.some(web=>web.id===socket.joint?.parentId))issues.push({partId:socket.id,text:"Соедините вкладыш с поперечной опорой каркаса."});
    }
    if(sockets.length===3){
      const [nose,a,b]=[...sockets].sort((left,right)=>left.position.x-right.position.x);
      if(a.joint?.parentId!==b.joint?.parentId||!nose.joint||nose.joint.parentId===a.joint?.parentId){
        issues.push({text:"Носовой вкладыш должен иметь отдельную опору, основные — общую."});
      }
    }
    for(const web of webs){
      const cad=V.partGeometry.activeCad(web);
      if(web.mount?.surface!=="fuselage"||web.supportConflict||Math.abs(web.size.z-thickness)>1e-8||
          Math.abs(web.rotation.x)>1e-8||Math.abs(web.rotation.y-Math.PI/2)>1e-8||Math.abs(web.rotation.z)>1e-8||
          cad?.kind!=="profile-solid"||cad.holes.length||cad.operations.length){
        issues.push({partId:web.id,text:"Верните точный контур поперечной опоры и её привязку к корпусу."});continue;
      }
      const contour=profile(web),a=web.position.x-web.size.z/2,b=web.position.x+web.size.z/2;
      const sections=hullSections(model,a,b);
      if(!sections.length||sections.some(ring=>!contains(ring,contour,skinClearance/2))){
        issues.push({partId:web.id,text:"Поперечная опора вышла за внутренний контур корпуса. Подгоните её по сечению."});continue;
      }
      const plane=web.gearFrameWeb==="front"?b:a;
      for(const socket of sockets.filter(p=>p.joint?.parentId===web.id)){
        const mate=face(socket,web.gearFrameWeb);
        if(!mate||Math.abs(mate.plane-plane)>seam||!contains(contour,mate.vertices,land)){
          issues.push({partId:socket.id,text:"Вкладыш отошёл от поперечной опоры или вышел за её край. Совместите стыковые грани."});
        }
      }
    }
    return issues;
  }

  V.gearWebs={mode,active,isWeb,plan,assemble,inspect,validatePart,profile};
})(globalThis);
