(function (root) {
  "use strict";
  const VZ = root.VZ, axes = ["x", "y", "z"];
  const views = {
    top: { u: "x", v: "y", sign: 1, label: "Вид сверху" },
    side: { u: "x", v: "z", sign: -1, label: "Вид сбоку" },
    front: { u: "y", v: "z", sign: -1, label: "Вид спереди" }
  };
  const ink = "#183340", accent = "#006e68";
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"
  }[c]));
  const f = value => Number(value.toFixed(3));
  const label = value => f(value).toLocaleString("ru-RU", { maximumFractionDigits: 3 });
  const titleText = (x,y,text,size=3.3,extra="") => '<text x="'+f(x)+'" y="'+f(y)+
    '" font-family="Arial, sans-serif" font-size="'+size+'" fill="'+ink+'" '+extra+'>'+esc(text)+'</text>';
  function bounds(points) {
    const low={x:Infinity,y:Infinity,z:Infinity}, high={x:-Infinity,y:-Infinity,z:-Infinity};
    for (const p of points) for (const axis of axes) {
      low[axis]=Math.min(low[axis],p[axis]);
      high[axis]=Math.max(high[axis],p[axis]);
    }
    if (!axes.every(axis=>Number.isFinite(low[axis])&&Number.isFinite(high[axis]))) throw Error("У проекта нет конечных габаритов.");
    return {low,high,size:Object.fromEntries(axes.map(axis=>[axis,(high[axis]-low[axis])*1000]))};
  }

  function scene(model) {
    const mesh=VZ.render3d.buildMesh(model,{lite:true});
    if (!mesh.faces.length) throw Error("Добавьте деталь, чтобы построить чертёж.");
    const ownByMesh = new Map((model.parts || []).map(part=>["custom-"+part.id,part]));
    const groups=new Map();
    for (const face of mesh.faces) {
      if (!groups.has(face.part)) groups.set(face.part,[]);
      groups.get(face.part).push(face.v);
    }
    const named=new Map();
    for (const [meshId,faces] of groups) {
      const own=ownByMesh.get(meshId);
      const id=own?.id || (meshId==="struts"?"interplaneStruts":meshId);
      const number=VZ.fabrication.numberOf(model,id);
      if (!number) continue;
      const points=[...new Set(faces.flat())].map(i=>mesh.verts[i]);
      const extents=bounds(points);
      const profile=own?.catalogId && VZ.equipmentPassports?.get(own.catalogId);
      const role=meshId==="prop" ? "drive" : own?.catalogId==="propeller" ? "propeller" :
        profile?.kind==="battery" || own?.catalogId==="battery" ? "battery" :
        own?.mount?.surface==="motorRear" ? "mount" : "";
      const inside=role==="battery" && own && axes.every(axis=>{
        const hull=groups.get("fuse");
        return hull && (axis==="x"?extents.low.x>0&&extents.high.x<model.fuselage.length:
          axis==="y"?Math.max(Math.abs(extents.low.y),Math.abs(extents.high.y))<model.fuselage.width/2:
            Math.max(Math.abs(extents.low.z),Math.abs(extents.high.z))<model.fuselage.height/2);
      });
      named.set(id,{id,number,faces,bounds:extents,points,role,inside, name:VZ.fabrication.nameOf(model,id)});
    }
    return {mesh,named,bounds:bounds([...named.values()].flatMap(item=>item.points))};
  }

  function mapper(extents,mode,box,scale) {
    const view=views[mode], a=view.u,b=view.v;
    const center=axis=>(extents.low[axis]+extents.high[axis])/2;
    const startX=box.x+box.w/2, startY=box.y+box.h/2;
    return p=>[startX+(p[a]-center(a))*scale,startY+(p[b]-center(b))*view.sign*scale];
  }

  function silhouetteEdges(shape, at, facing) {
    const edges=new Map(), coords=new Map();
    const get=i=>{
      if (!coords.has(i)) coords.set(i,at(i));
      return coords.get(i);
    };
    for (const vertices of shape.faces) {
      const area=vertices.reduce((sum,i,k)=>{
        const p=get(i), q=get(vertices[(k+1)%vertices.length]);
        return sum+p[0]*q[1]-p[1]*q[0];
      },0);
      if (area*facing <= 1e-9) continue;
      vertices.forEach((i,k)=>{
        const j=vertices[(k+1)%vertices.length], key=i<j?i+"-"+j:j+"-"+i;
        if (edges.has(key)) edges.delete(key);
        else edges.set(key,[i,j]);
      });
    }
    return [...edges.values()].map(([i,j])=>[get(i),get(j)]);
  }

  const pathSegment = (a,b) => "M"+a.slice(0,2).map(f).join(" ")+"L"+b.slice(0,2).map(f).join(" ");
  function pathOf(scene, shape, project) {
    return silhouetteEdges(shape,i=>project(scene.mesh.verts[i]),1).map(([a,b])=>pathSegment(a,b)).join("");
  }

  function cross2(a,b,c) {
    return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  }

  // Intersect a projected segment with a nearer triangle using the two
  // endpoint barycentric coordinates and linear depth.
  function occludedInterval(a,b,triangle) {
    const [p,q,r]=triangle.points;
    function tests(s) {
      const u=cross2(p,s,r)/triangle.area, v=cross2(p,q,s)/triangle.area, w=1-u-v;
      return [u,v,w,s[2]-(p[2]*w+q[2]*u+r[2]*v)-1e-7];
    }
    const start=tests(a), end=tests(b);
    let low=0, high=1;
    for (let i=0; i<4; i++) {
      const l=start[i], h=end[i];
      if (l<0 && h<0) return null;
      if (l<0) low=Math.max(low,l/(l-h));
      else if (h<0) high=Math.min(high,l/(l-h));
    }
    return high-low>1e-5 ? [low,high] : null;
  }

  function engineeringContours(drawing, parts, project, depth, box, hidden) {
    const points=drawing.mesh.verts.map(v=>[...project(v),depth(v)]);
    const grid=20, buckets=Array.from({length:grid*grid},()=>[]);
    function cells(ps) {
      const indices=[0,1].map(axis=>{
        const coords=ps.map(p=>Math.floor(grid*(p[axis]-box[axis])/Math.max(.001,box[axis+2])));
        return [Math.max(0,Math.min(grid-1,...coords)),Math.min(grid-1,Math.max(0,...coords))];
      });
      const list=[];
      for(let y=indices[1][0];y<=indices[1][1];y++)
        for(let x=indices[0][0];x<=indices[0][1];x++) list.push(y*grid+x);
      return list;
    }
    for (const item of parts) {
      if (hidden.has(item.id)) continue;
      for (const face of item.faces) for(let i=1;i<face.length-1;i++){
        const tri=[points[face[0]],points[face[i]],points[face[i+1]]], area=cross2(...tri);
        if (area>=-1e-8) continue;
        const triangle={points:tri,area,id:item.id};
        for (const index of cells(tri)) buckets[index].push(triangle);
      }
    }
    return new Map(parts.map(item=>{
      const edges=silhouetteEdges(item,i=>points[i],-1);
      if (hidden.has(item.id)) return [item.id,edges.map(([a,b])=>pathSegment(a,b)).join("")];
      const path=edges.map(([a,b])=>{
        const nearby=new Set(cells([a,b]).flatMap(index=>buckets[index]));
        const at=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
        const gaps=[];
        for (const tri of nearby) {
          if (tri.id===item.id) continue;
          const gap=occludedInterval(a,b,tri);
          if (gap) gaps.push(gap);
        }
        let cursor=0, visible="";
        for (const [low,high] of gaps.sort((l,r)=>l[0]-r[0])) {
          if (low>cursor+1e-5) visible+=pathSegment(at(cursor),at(low));
          cursor=Math.max(cursor,high);
        }
        if (cursor<1-1e-5) visible+=pathSegment(at(cursor),b);
        return visible;
      }).join("");
      return [item.id,path];
    }));
  }

  function contour(scene, item, project, selected, internal) {
    const path=pathOf(scene,item,project);
    return '<g data-view-part="'+esc(item.id)+'" data-part-number="'+esc(item.number)+'"><title>№'+
      esc(item.number+" "+item.name)+'</title><path d="'+path+'" fill="none" stroke="'+
      (selected?accent:internal?accent:ink)+'" stroke-width="'+(selected?".58":".31")+'"'+
      (internal?' stroke-dasharray="2 1"':'')+'/></g>';
  }
  function centre(extents) {
    return Object.fromEntries(axes.map(axis=>[axis,(extents.low[axis]+extents.high[axis])/2]));
  }
  function denominator(extents, layout) {
    const required = Math.max(1,...layout.map(({mode,box})=>{
      const {u,v}=views[mode];
      return Math.max(extents.size[u]/box.w, extents.size[v]/box.h);
    }));
    return [1,1.25,1.5,2,2.5,3,4,5,6,8,10,12.5,15,20,25,30,40,50,75,100].find(n=>n>=required) || Math.ceil(required);
  }

  // ГОСТ 2.302-68 §2, sorted from largest to smallest image.
  const sheetScales = [100, 50, 40, 20, 10, 5, 4, 2.5, 2].map(n => [n, 1])
    .concat([1, 2, 2.5, 4, 5, 10, 15, 20, 25, 40, 50, 75, 100, 200, 400, 500, 800, 1000].map(n => [1, n]));
  const fmt = value => f(value).toLocaleString("ru-RU", {maximumFractionDigits:3, useGrouping:false});
  const paper = {
    A4: { format:"A4", width:210, height:297, orientation:"portrait", formal:true },
    "A4-landscape": { format:"A4", width:297, height:210, orientation:"landscape", formal:false },
    A3: { format:"A3", width:420, height:297, orientation:"landscape", formal:true }
  };

  function arrange(size, sheet, legendRows) {
    const {width,height,formal} = sheet;
    const right = width-5, bottom = height-5;
    const titleX = formal ? right-185 : 20, titleY = bottom-(formal?55:15);
    const xMin = 30, rightLimit = right-3, firstY = 29;
    const across = 12, below = 13;
    for (const [n,d] of sheetScales) {
      const factor = n/d;
      const [length,span,tall] = [size.x*factor,size.y*factor,size.z*factor];
      const groupWidth = length+across+Math.max(span,legendRows?45:0);
      const xMax = rightLimit-groupWidth;
      if (xMax < xMin) continue;
      const packing = x => {
        const pastTitle = formal && x+length <= titleX-4;
        const viewBottom = pastTitle ? bottom-4 : titleY-17;
        const centerY = Math.min(viewBottom-(tall+below+span),
          legendRows ? titleY-22-(tall+below+7+legendRows*6) : Infinity);
        if (centerY < firstY) return null;
        const y = firstY + Math.min(38,(centerY-firstY)*.52);
        const planY = y+tall+below, endX = x+length+across;
        const rulerY = pastTitle ? titleY-9 : Math.min(titleY-9,planY+span+17);
        return { n,d,x,y,endX,planY,length,span,tall,titleX,titleY,
          rulerX:pastTitle ? titleX+7 : 27,rulerY,legendY:planY+7 };
      };
      const centered = (xMin+xMax)/2;
      const xWithLeftBay = Math.min(centered,titleX-length-4);
      const sameRow = packing(centered);
      if (sameRow) return sameRow;
      // A3's title block occupies only the bottom right. Keep the plan and
      // its dimensions in the left bay when this admits a larger scale.
      if (formal && xWithLeftBay >= xMin) {
        const leftBay = packing(xWithLeftBay);
        if (leftBay) return leftBay;
      }
    }
    return null;
  }

  function blackLine(x1,y1,x2,y2,width=.25,attrs="") {
    return '<line x1="'+f(x1)+'" y1="'+f(y1)+'" x2="'+f(x2)+'" y2="'+f(y2)+
      '" stroke="#111" stroke-width="'+width+'" '+attrs+'/>';
  }

  function sheetText(x,y,value,capHeight=3.5,attrs="") {
    const em = capHeight / (VZ.eskdFont?.capRatio || .72);
    return '<text x="'+f(x)+'" y="'+f(y)+'" font-size="'+f(em)+'" '+attrs+'>'+esc(value)+'</text>';
  }

  function stamp(x, y, name, scale) {
    const h = (a, b, at) => blackLine(x+a,y+at,x+b,y+at);
    const v = (at, a, b) => blackLine(x+at,y+a,x+at,y+b);
    const t = (a, b, text, capHeight, attrs) => sheetText(x+a,y+b,text,capHeight,attrs);
    const title = name.length > 55 ? name.slice(0,52)+"…" : name;
    const words = title.split(/\s+/), titleLines = [""];
    for (const word of words) {
      const i = titleLines.length-1;
      if (titleLines[i] && titleLines[i].length + word.length > 28) titleLines.push(word);
      else titleLines[i] += (titleLines[i] ? " " : "") + word;
    }
    return '<g data-eskd-stamp="1">'+
      '<rect x="'+x+'" y="'+y+'" width="185" height="55" fill="none" stroke="#111" stroke-width=".5"/>'+
      [5,10,15,20,25,30,35,40,45,50].map(at=>h(0,65,at)).join("")+
      v(7,0,25)+[17,40,55,65].map(at=>v(at,0,55)).join("")+h(65,185,15)+h(65,185,40)+
      v(175,0,15)+h(175,185,5)+v(135,15,55)+v(150,15,35)+v(167,15,35)+v(155,35,40)+
      v(140,20,35)+v(145,20,35)+h(135,185,20)+h(135,185,35)+
      ["Изм.","Лист","№ докум.","Подп.","Дата"].map((label,i)=>t([.6,8,18,41,56][i],23.8,label,2.5)).join("")+
      ["Разраб.","Пров.","Т. контр.","","Н. контр.","Утв."].map((label,i)=>t(1,28.8+i*5,label,2.5)).join("")+
      t(176,3.8,"Вер.",2.5)+t(137,18.8,"Лит.",2.5)+t(152,18.8,"Масса",2.5)+t(168,18.8,"Масштаб",2.5)+
      t(176,30.5,scale,3.5,'data-stamp-scale="true" text-anchor="middle"')+
      t(136,38.7,"Лист",2.5)+t(157,38.7,"Листов",2.5)+t(182.5,38.7,"1",2.5,'text-anchor="end"')+
      titleLines.slice(0,3).map((part,i)=>t(100,24+i*5,part.length>28?part.slice(0,25)+"…":part,3.5,'text-anchor="middle"')).join("")+
      "</g>";
  }

  function dimension(axis, a, b, station, size) {
    if (!(size > 0)) return "";
    const horizontal = axis === "x";
    const [start,end] = [a,b].sort((p,q)=>p[horizontal?0:1]-q[horizontal?0:1]);
    const positions = horizontal ? [start[0],end[0]] : [start[1],end[1]];
    const point = (t,n) => horizontal ? [t,n] : [n,t];
    const straight = (a,b) => blackLine(...a,...b);
    const lineAt = t => point(t,station);
    const bounds = positions.map(lineAt);
    const [lo,hi] = positions;
    const outside = hi-lo < 9;
    const extensions = [start,end].map((p,i)=>{
      const n = p[horizontal?1:0], dir = Math.sign(station-n);
      return straight(point(positions[i],n+dir*.7),point(positions[i],station+dir*2));
    }).join("");
    const arrows = positions.map((tip,i)=>{
      const dir = (i===0 ? 1 : -1)*(outside?-1:1);
      return '<polygon points="'+[lineAt(tip),point(tip+dir*2.5,station-.42),point(tip+dir*2.5,station+.42)]
        .map(p=>p.map(f).join(",")).join(" ")+'" fill="#111"/>';
    }).join("");
    const printed = fmt(size);
    const textOutside = hi-lo < printed.length*2.45+2;
    const center = (lo+hi)/2;
    const belowHeight = textOutside && axis === "z";
    const verticalY = textOutside ? (belowHeight?hi+4.5:lo-4.5) : center;
    const name = horizontal
      ? sheetText(textOutside ? hi+4.5 : center,station-1,printed,4, textOutside ? "" : 'text-anchor="middle"')
      : sheetText(station-1,verticalY,printed,4,
        'text-anchor="'+(belowHeight?"end":textOutside?"start":"middle")+'" transform="rotate(-90 '+f(station-1)+' '+f(verticalY)+')"');
    return '<g data-dimension-axis="'+axis+'">'+extensions+
      blackLine(...bounds[0],...bounds[1],.25,'data-overview-dimension="'+axis+'"')+
      (outside?straight(lineAt(lo-3.5),lineAt(lo))+straight(lineAt(hi),lineAt(hi+3.5)):"")+
      arrows+name+"</g>";
  }

  function page(model, showHardware=true, requested="auto") {
    const drawing=scene(model), {low,high,size}=drawing.bounds, revision=VZ.fabrication.revisionOf(model);
    const parts=[...drawing.named.values()];
    const hardware=parts.filter(item=>item.role);
    const internal = new Set(hardware.filter(item=>item.inside && VZ.render3d.fitsFuselage(model,item.points)).map(item=>item.id));
    const calloutItems=showHardware ? hardware.slice(0,6).sort((a,b)=>centre(a.bounds).x-centre(b.bounds).x) : [];
    const a4 = arrange(size,paper.A4,calloutItems.length), a3 = arrange(size,paper.A3,calloutItems.length);
    const needsDetail = a4 && a3 && size.z > 0 && a4.tall < 3 && a3.tall > a4.tall;
    const key = requested==="auto" ? (!a4 || needsDetail?"A3":"A4") : requested;
    const sheet = paper[key];
    if (!sheet) throw Error("Неизвестный формат чертежа.");
    const {format,width,height,orientation,formal}=sheet;
    const chosen = key==="A4"?a4:key==="A3"?a3:arrange(size,sheet,calloutItems.length);
    if (!chosen) throw Error("Габариты проекта не помещаются на выбранный лист в допустимом масштабе.");
    const { n,d,x,y:viewTop,endX,planY,length:xLength,span:yLength,tall:zLength,titleX,titleY,rulerX,rulerY,legendY } = chosen;
    const ratio=d/n, scale=1000/ratio, scaleText=fmt(n)+":"+fmt(d);
    // Right-handed camera axes for an aft-positive X: the elevation sees
    // from -Y, the plan from +Z, and the view at right sees from -X.
    // Screen X in elevation/plan and screen Y in elevation/end agree.
    const sheetViews = [
      {mode:"top", look:"+Z", box:[x,planY,xLength,yLength], project:p=>[x+(p.x-low.x)*scale,planY+(high.y-p.y)*scale], depth:p=>-p.z},
      {mode:"side",look:"-Y", box:[x,viewTop,xLength,zLength], project:p=>[x+(p.x-low.x)*scale,viewTop+(high.z-p.z)*scale], depth:p=>p.y},
      {mode:"front",look:"-X", box:[endX,viewTop,yLength,zLength], project:p=>[endX+(high.y-p.y)*scale,viewTop+(high.z-p.z)*scale], depth:p=>p.x}
    ];
    const points=parts.flatMap(part=>part.points);
    const extrema = axis => points.reduce(([l,h],p)=>[
      p[axis]<l[axis]?p:l, p[axis]>h[axis]?p:h
    ], [points[0],points[0]]);
    const shapes = sheetViews.map(({mode,look,box,project,depth})=>{
      const vectorPaths=engineeringContours(drawing,parts,project,depth,box,internal);
      const paths=parts.filter(item=>showHardware || !internal.has(item.id)).map(item=>{
        const hidden = internal.has(item.id);
        return '<g data-view-part="'+esc(item.id)+'" data-part-number="'+esc(item.number)+'"><title>№'+
          esc(item.number+" "+item.name)+'</title><path d="'+vectorPaths.get(item.id)+'" fill="none" stroke="#111"'+
          (hidden?' stroke-width=".25" stroke-dasharray="3 1.4"':' stroke-width=".5"')+'/></g>';
      }).join("");
      const datum=mode==="top"&&low.y<0&&high.y>0
        ? blackLine(x-2,project({...low,y:0})[1],x+xLength+2,project({...low,y:0})[1],.25,'stroke-dasharray="7 1.5 .4 1.5"') : "";
      const axis = ({side:"x",top:"y",front:"z"})[mode];
      const at = ({side:viewTop+zLength+7,top:x-5,front:endX-4.5})[mode];
      const dim = dimension(axis,...extrema(axis).map(project),at,size[axis]);
      const callouts=mode==="side"?calloutItems.map((item,i)=>{
        const p=project(centre(item.bounds));
        const tagX=x+Math.max(xLength,calloutItems.length*8)*(i+1)/(calloutItems.length+1);
        return '<g data-part-callout="'+esc(item.id)+'">'+blackLine(tagX,viewTop-4,p[0],p[1])+
          '<circle cx="'+f(p[0])+'" cy="'+f(p[1])+'" r=".63" fill="#111"/>'+
          sheetText(tagX,viewTop-5,"№"+item.number,3.5,'text-anchor="middle"')+"</g>";
      }).join(""):"";
      return '<g data-overview-view="'+mode+'" data-looking-from="'+look+'" data-drawing-box="'+box.map(f).join(" ")+'">'+datum+paths+dim+callouts+"</g>";
    }).join("");
    const small=size.z>0&&zLength<3;
    const roleText={drive:"Мотор и винт",propeller:"Винт",battery:"АКБ",mount:"Моторама"};
    const legend=calloutItems.map((item,i)=>sheetText(endX+1,legendY+5+i*6,
      "№"+item.number+"  "+roleText[item.role]+(internal.has(item.id)?" внутри":""),3.5)).join("");
    const title = formal ? stamp(titleX,titleY,model.name,scaleText)
      : blackLine(20,titleY,width-5,titleY)+sheetText(27,titleY+9,
        model.name.length>55?model.name.slice(0,52)+"…":model.name,4)+
        sheetText(width-10,titleY+9,"Масштаб "+scaleText,4,'text-anchor="end"');
    const font = VZ.eskdFont;
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'mm" height="'+height+'mm" viewBox="0 0 '+width+' '+height+'"'+
      ' role="img" aria-label="Три вида текущего проекта" data-revision="'+esc(revision)+'" data-drawing-scale="'+ratio+'"'+
      ' data-eskd-format="'+(formal?format:"")+'" data-sheet-orientation="'+orientation+'" data-projection="first-angle">'+
      '<title>'+esc(model.name)+'</title>'+
      (font?'<metadata>'+esc(font.notice)+'</metadata><style>@font-face{font-family:VzletESKD;src:url(data:font/ttf;base64,'+font.data+
       ') format("truetype")}</style>':"")+
      '<rect width="'+width+'" height="'+height+'" fill="#fff"/>'+
      '<g fill="#111" font-family="'+(font?"VzletESKD, ":"")+'sans-serif">'+
      '<rect x="20" y="5" width="'+(width-25)+'" height="'+(height-10)+'" fill="none" stroke="#111" stroke-width=".5"'+
      (formal?' data-eskd-frame="true"':"")+'/>'+
      sheetText(27,15,formal?"Учебный габаритный чертёж":"Учебный обзор · A4 альбомный",5)+
      sheetText(width-11,15,"Ред. "+revision,2.5,'text-anchor="end"')+
      sheetText(27,21,"Размеры в миллиметрах"+(small?" · высота профиля на листе меньше 3 мм":""),2.7)+
      shapes+
      (legend?'<g data-hardware-key="true">'+sheetText(endX+1,legendY,"Узлы установки",3.5)+legend+'</g>':"")+
      blackLine(rulerX,rulerY,rulerX+100,rulerY,.25,'data-ruler-mm="100"')+
      blackLine(rulerX,rulerY-1.5,rulerX,rulerY+1.5)+blackLine(rulerX+100,rulerY-1.5,rulerX+100,rulerY+1.5)+
      sheetText(rulerX+104,rulerY+1,"100 мм · контроль печати",2.7)+title+
      sheetText(width-7,height-1.4,"Формат "+format,2.5,'text-anchor="end"')+"</g></svg>";
    const html='<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>'+esc(model.name+" · "+format+" · "+revision)+
      '</title><style>@page{size:'+format+' '+orientation+';margin:0}html,body{margin:0;padding:0;background:#fff}svg{position:absolute;left:0;top:0;display:block}</style></head>'+
      '<body data-revision="'+esc(revision)+'">'+svg+"</body></html>";
    return { html,svg,revision,ratio,scaleText,format,orientation,formal,width,height,small,dimensions:size,
      hardware:hardware.map(({id,role,number})=>({id,role,number})) };
  }

  function step(model, drawing, row) {
    const current=drawing?.named.get(row.id), parent=drawing?.named.get(row.parent);
    if (!current) return "";
    const parts=parent?[parent,current]:[current], e=bounds(parts.flatMap(item=>item.points));
    const layout=[
      {mode:"top",box:{x:4,y:9,w:68,h:34}},
      {mode:"side",box:{x:81,y:9,w:68,h:34}}
    ];
    const scale=1000/denominator(e,layout);
    const raw=model.parts.find(part=>part.id===row.id);
    const base=raw?.joint?.anchor&&row.parent&&model.parts.find(part=>part.id===row.parent);
    const contact=base&&VZ.partGeometry.worldFace(base,model,raw.joint.anchor.point,raw.joint.anchor.normal);
    const panels=layout.map(({mode,box})=>{
      const project=mapper(e,mode,box,scale);
      const draw=parts.map(item=>contour(drawing,item,project,item===current,item===parent&&item.id==="fuse")).join("");
      const at=contact&&project(contact.point);
      return '<g>'+titleText(box.x,5,views[mode].label,3.6)+draw+
        (at?'<circle data-joint-anchor="'+esc(row.id)+'" cx="'+f(at[0])+'" cy="'+f(at[1])+
         '" r="1.6" fill="#fff" stroke="'+accent+'" stroke-width=".6"><title>Опорная точка соединения</title></circle>':"")+"</g>";
    }).join("");
    const labels="№"+current.number+(parent?" к №"+parent.number:"")+(contact?" · кружок: точка соединения":"");
    return '<svg xmlns="http://www.w3.org/2000/svg" class="fab-step-diagram" data-diagram-part="'+esc(row.id)+
      '" data-diagram-parent="'+esc(parent?.id)+'" viewBox="0 0 154 53" role="img" aria-label="'+esc(labels)+'">'+
      '<rect x=".4" y=".4" width="153.2" height="52.2" rx="1.5" fill="#fff" stroke="#b7c6cc" stroke-width=".3"/>'+
      panels+titleText(4,48,labels,3.42)+"</svg>";
  }

  VZ.projectViews={scene,page,step};
})(globalThis);
