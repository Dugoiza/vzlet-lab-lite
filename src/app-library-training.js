(function(root){
  "use strict";
  const VZ=root.VZ;
  const ratio=12;
  const bounds=(points,axis)=>points.reduce(([low,high],point)=>[Math.min(low,point[axis]),Math.max(high,point[axis])],[Infinity,-Infinity]);

  function outline(points,vertical){
    const unique=new Map();
    for(const {x,y,z} of points){
      const u=Math.round(x*10000),v=Math.round((vertical?y:-z)*10000);
      unique.set(u+","+v,{x:u/10000,y:v/10000});
    }
    const sorted=[...unique.values()].sort((a,b)=>a.x-b.x||a.y-b.y);
    const half=side=>{
      const line=[];
      for(const point of side){
        while(line.length>1){
          const a=line.at(-2),b=line.at(-1);
          if((b.x-a.x)*(point.y-a.y)-(b.y-a.y)*(point.x-a.x)>1e-9)break;
          line.pop();
        }
        line.push(point);
      }
      return line;
    };
    const hull=[...half(sorted).slice(0,-1),...half(sorted.reverse()).slice(0,-1)];
    if(hull.length<3)throw Error("Контур проёма не удалось получить из геометрии узла.");
    return hull.length>64?Array.from({length:64},(_,i)=>hull[Math.floor(i*hull.length/64)]):hull;
  }

  function fromAccess(record,envelope,points,motion,training){
    const highWing=training==="high-wing";
    const span=envelope[2][1]-envelope[2][0],length=envelope[0][1]-envelope[0][0];
    if(![span,length].every(value=>Number.isFinite(value)&&value>=1&&value<=22))
      throw Error("В исходной модели нет пригодных габаритов для масштаба 1:12.");
    const source="https://github.com/"+record.repository+"/tree/"+record.commit;
    const aircraft={id:record.repository.split("/")[1],name:record.name,source,span,length,highWing,bladeCount:2};
    const model=VZ.aircraft.studyModel(aircraft);
    if(!highWing){
      model.prop.installed=false;
      model.gear.installed=false;
      model.wing.mountZ=0;
      model.wing.airfoil="classic";
      model.wing.rootChord=.109;
      model.wing.tipChord=.066;
    }
    model.referenceAircraft={...model.referenceAircraft,scale:ratio,repository:record.repository,commit:record.commit,
      geometrySha256:record.sha256,dimensions:"closed-model-bounds",access:motion.id,partProjection:highWing?"side":"top"};
    const hull=outline(points,highWing);
    const [left,right]=bounds(hull,"x"),[bottom,top]=bounds(hull,"y");
    const width=right-left,height=top-bottom;
    if(Math.min(width,height)<ratio*.001)throw Error("Габарит исходного контура слишком мал в масштабе 1:12.");
    const side=bounds(points,"z");
    const sign=-Math.sign(side[0]+side[1])||-1;
    const station=Math.min(.98,Math.max(.02,((left+right)/2-envelope[0][0])/length));
    const offset={x:0,y:highWing?sign*model.fuselage.width*.47:0,z:model.fuselage.height*(highWing?.07:.49)};
    const access={id:"study-access",name:motion.label,type:"sketch",material:"foam",mass:null,color:"#a76245",
      size:{x:width/ratio,y:height/ratio,z:.002},
      position:{...offset,x:model.fuselage.length*station},rotation:{x:highWing?Math.PI/2:0,y:0,z:0},
      mount:{surface:"fuselage",station,offset},sketch:hull.map(p=>({x:(p.x-left)/width,y:(p.y-bottom)/height}))};
    model.parts=[access,VZ.partGeometry.preset("frame",model,"study-frame")];
    VZ.partGeometry.validate(model.parts);
    return model;
  }

  function catalogueDimensions(envelope){
    const [length,height,span]=envelope.map(([min,max])=>max-min);
    if(![length,height,span].every(value=>Number.isFinite(value)&&value>0))
      throw Error("В сетке отсутствуют габариты по трём осям.");
    const scale=Math.max(1,Math.ceil(length/1.4),Math.ceil(span/1.8));
    if(length/scale<.3||span/scale<.3)
      throw Error("Пропорции этого экспоната выходят за диапазон размеров конструктора.");
    return {length,height,span,scale};
  }

  function addSourceSketch(model,label,visit){
    const extents=["x","y","z"].map(()=>[Infinity,-Infinity]);
    const axes=["x","y","z"];
    visit(point=>axes.forEach((axis,i)=>{
      extents[i][0]=Math.min(extents[i][0],point[axis]);
      extents[i][1]=Math.max(extents[i][1],point[axis]);
    }));
    const order=axes.map((axis,i)=>({axis,extent:extents[i][1]-extents[i][0]}))
      .sort((a,b)=>b.extent-a.extent);
    const u=order[0],v=order[1];
    if(!Number.isFinite(u.extent)||!(v.extent>0))throw Error("У узла нет поверхности для эскиза. Выберите другой узел.");
    const points=[];
    visit(point=>points.push({x:point[u.axis],y:point[v.axis]}));
    const hull=outline(points,true);
    const [left,right]=bounds(hull,"x"),[bottom,top]=bounds(hull,"y");
    const width=right-left,height=top-bottom;
    const maxScale=Math.floor(Math.min(width,height)/.001);
    const sketchScale=Math.max(1,Math.ceil(Math.max(width,height)/2),Math.min(maxScale,model.referenceAircraft.scale));
    if(sketchScale>maxScale)throw Error("Проекция узла меньше 1 мм. Выберите другой узел.");
    const clearance=Math.max(width,height)/sketchScale;
    const part={id:"source-sketch",name:("Контур · "+label).slice(0,80),type:"sketch",material:"foam",mass:null,color:"#a76245",
      size:{x:width/sketchScale,y:height/sketchScale,z:.002},position:{x:model.fuselage.length*.5,y:0,z:.08+clearance*.5},
      rotation:{x:0,y:0,z:0},sketch:hull.map(p=>({x:(p.x-left)/width,y:(p.y-bottom)/height}))};
    VZ.partGeometry.validate([part]);
    model.parts.push(part);
    model.referenceAircraft.outline={partId:part.id,node:label,axes:u.axis+v.axis,scale:sketchScale,method:"convex-projection"};
  }

  function fromCatalogue(record,envelope,selection){
    const {length,height,span,scale}=catalogueDimensions(envelope);
    const L=length/scale,W=span/scale;
    const model=VZ.core.defaultModel();
    model.name=record.name+" · учебная модель 1:"+scale;
    model.referenceAircraft={id:record.repository.split("/")[1],name:record.name,source:record.source,scale,
      repository:record.repository,commit:record.commit,geometrySha256:record.sha256,license:record.license,
      authors:record.authors,dimensions:"catalogue-bounds",sourceSizeM:{length,height,span}};
    Object.assign(model.fuselage,{length:L,width:.056,height:.067,wingStation:L*.28,tailStation:L*.8});
    Object.assign(model.wing,{span:W,rootChord:Math.max(.045,L*.19),tipChord:Math.max(.024,L*.11)});
    Object.assign(model.tail,{arm:L*.52,hSpan:W*.3,hChord:Math.max(.03,L*.11),vChord:Math.max(.02,L*.11),vHeight:Math.max(.02,L*.13)});
    model.skin.id="foam";
    if(selection)addSourceSketch(model,selection.label,selection.visit);
    return model;
  }

  VZ.libraryTraining={fromAccess,fromCatalogue,catalogueDimensions};
})(globalThis);
