(function(root){
  "use strict";
  const V=root.VZ, R=V.render3d, C=V.core;
  const el=id=>document.getElementById(id);
  const partAndViewIcons = {
    wing: "plane",
    wingL: "panel-left",
    wingR: "panel-right",
    upperWing: "layers",
    fuselage: "cylinder",
    htail: "move-horizontal",
    vtail: "triangle-right",
    prop: "fan",
    ballast: "weight",
    gear: "disc",
    skin: "layers",
    box: "box",
    cylinder: "cylinder",
    sphere: "circle",
    sketch: "pen-tool",
    attachment: "link-2",
    iso: "box",
    fit: "focus",
    dimension: "ruler",
    dots: "grid-3x3",
    explode: "boxes"
  };
  function icon(key) {
    return V.lucide.svg(partAndViewIcons[key] || "box", 19);
  }
  let scene,spanDimensions=false;
  function pick(x,y,details=false){
    if(!scene)return null;
    const {cam,w,h}=scene;
    const mesh=details&&!V.studioParts.isPickingSolidFace()?scene.mesh:scene.visible;
    const points=mesh.verts.map(v=>R.project(cam,v,w,h));
    let selected=null, nearest=Infinity;
    for(const tri of V.depthRenderer.triangles(mesh,R.PALETTE)){
      const [a,b,c]=tri.ids.map(i=>points[i]);
      if(!a||!b||!c)continue;
      const d=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);
      if(Math.abs(d)<1e-8)continue;
      const u=((b.y-c.y)*(x-c.x)+(c.x-b.x)*(y-c.y))/d;
      const v=((c.y-a.y)*(x-c.x)+(a.x-c.x)*(y-c.y))/d;
      if(u<0||v<0||u+v>1)continue;
      const weights=[u/a.d,v/b.d,(1-u-v)/c.d];
      const depth=1/(weights[0]+weights[1]+weights[2]);
      if(depth>=nearest)continue;
      nearest=depth;
      const part=tri.material.face.part;
      if(!details){selected=part;continue;}
      const vertices=tri.ids.map(index=>mesh.verts[index]);
      const point=Object.fromEntries(["x","y","z"].map(axis=>[axis,vertices.reduce((sum,p,i)=>sum+p[axis]*weights[i]*depth,0)]));
      const {sub,cross,norm}=V.physics;
      const normal=norm(cross(sub(vertices[1],vertices[0]),sub(vertices[2],vertices[0])));
      selected={part,point,normal,triangle:tri.ids.map(index=>points[index])};
    }
    return selected;
  }
  function screenDepth(mesh,project,w,h,bias=.00018){
    const projected=mesh.verts.map(project),size=32,columns=Math.ceil(w/size),cells=new Map();
    for(const tri of V.depthRenderer.triangles(mesh,R.PALETTE)){
      const [a,b,c]=tri.ids.map(i=>projected[i]);
      if(!a||!b||!c)continue;
      const area=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);
      if(Math.abs(area)<1e-8)continue;
      const loX=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x)/size));
      const hiX=Math.min(columns-1,Math.floor(Math.max(a.x,b.x,c.x)/size));
      const loY=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y)/size));
      const hiY=Math.min(Math.ceil(h/size)-1,Math.floor(Math.max(a.y,b.y,c.y)/size));
      const face={a,b,c,area};
      for(let y=loY;y<=hiY;y++)for(let x=loX;x<=hiX;x++){
        const key=y*columns+x;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(face);
      }
    }
    return (x,y,depth)=>{
      if(x<0||x>=w||y<0||y>=h)return false;
      const ahead=depth-bias;
      for(const {a,b,c,area} of cells.get(Math.floor(y/size)*columns+Math.floor(x/size))??[]){
        if(a.d>=ahead&&b.d>=ahead&&c.d>=ahead)continue;
        const u=((b.y-c.y)*(x-c.x)+(c.x-b.x)*(y-c.y))/area;
        const v=((c.y-a.y)*(x-c.x)+(a.x-c.x)*(y-c.y))/area;
        if(u>=0&&v>=0&&u+v<=1&&1/(u/a.d+v/b.d+(1-u-v)/c.d)<ahead)return false;
      }
      return true;
    };
  }
  function screenBetween(a,b,t){
    return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,d:1/((1-t)/a.d+t/b.d)};
  }
  function visibleSegments(a,b,test){
    const count=Math.min(130,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/5));
    const segments=[];
    for(let i=0;i<count;i++){
      const middle=screenBetween(a,b,(i+.5)/count);
      if(test(middle.x,middle.y,middle.d))segments.push([screenBetween(a,b,i/count),screenBetween(a,b,(i+1)/count)]);
    }
    return segments;
  }
  function visibleEdge(a,b){
    const {visible,cam,w,h}=scene;
    scene.workbenchDepth??=screenDepth(visible,p=>R.project(cam,p,w,h),w,h);
    return visibleSegments(a,b,scene.workbenchDepth);
  }
  function edgeReadable(edge,mesh,cam,w,h){
    const project=p=>R.project(cam,p,w,h),test=screenDepth(mesh,project,w,h);
    let total=0,clear=0;
    for(const [a,b] of drawableEdges(edge.points,project)){
      total+=Math.hypot(b.x-a.x,b.y-a.y);
      for(const [start,end] of visibleSegments(a,b,test))clear+=Math.hypot(end.x-start.x,end.y-start.y);
    }
    return clear>=Math.max(2,total*.35);
  }
  function drawableEdges(points,project){
    const projected=points.map(project),segments=[];
    for(let i=0;i<projected.length;i+=2){
      const a=projected[i],b=projected[i+1];
      if(a&&b)segments.push([a,b]);
    }
    return segments;
  }
  const edgeMm=new Intl.NumberFormat("ru",{maximumFractionDigits:2});
  function drawEdgeDimensions(ctx,project,w,h,{bounds,toWorld,diameterM,rims=[],symmetry,splitPair,badge},anchor){
    if(!bounds.size)return;
    const {c,size}=bounds,center=project(toWorld(c));
    if(!center)return;
    ctx.save();
    ctx.strokeStyle="#204236";ctx.fillStyle="#204236";ctx.lineWidth=1.15;
    ctx.font='550 13px "JetBrains M", monospace';
    ctx.textAlign="center";ctx.textBaseline="middle";
    const compact=(symmetry||splitPair)&&w<550;
    const legend=(symmetry||compact)&&el("studio-plane-legend").getBoundingClientRect();
    const stage=legend&&el("builder-canvas").getBoundingClientRect();
    const labelBottom=compact?el("builder-canvas").parentElement.querySelector(".studio-tools").getBoundingClientRect().top-stage.top-9:h-46;
    const margin=12,offset=w<550?13:22,labelOffset=compact?5:11;
    const nearBadge=(x,y,half)=>badge&&x+half+2>badge.left&&x-half-2<badge.right&&y+8>badge.top&&y-8<badge.bottom;
    const label=(text,x,y)=>{
      const width=ctx.measureText(text).width+6;
      ctx.fillStyle="#f1eee5";ctx.fillRect(x-width/2,y-8,width,16);
      ctx.fillStyle="#204236";ctx.fillText(text,x,y);
    };
    for(const axis of ["x","y","z"]){
      const other=["x","y","z"].filter(key=>key!==axis);
      let best;
      for(const i of [-1,1])for(const j of [-1,1]){
        const origin={...c,[other[0]]:c[other[0]]+i*size[other[0]]/2,[other[1]]:c[other[1]]+j*size[other[1]]/2};
        const a=project(toWorld({...origin,[axis]:c[axis]-size[axis]/2}));
        const b=project(toWorld({...origin,[axis]:c[axis]+size[axis]/2}));
        if(!a||!b)continue;
        const length=Math.hypot(b.x-a.x,b.y-a.y);
        if(length<(compact?18:28))continue;
        const u={x:(b.x-a.x)/length,y:(b.y-a.y)/length},m={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
        const radial=(m.x-center.x)*-u.y+(m.y-center.y)*u.x;
        const sign=Math.sign(radial)||1,n={x:-u.y*sign,y:u.x*sign};
        const at=(v,d)=>({x:v.x+n.x*d,y:v.y+n.y*d});
        const p=at(a,offset),q=at(b,offset),t=at(m,offset+labelOffset);
        const text=edgeMm.format(C.U.mm(size[axis]))+" мм",half=ctx.measureText(text).width/2;
        if(compact)t.y=Math.min(t.y,labelBottom);
        const overlapsLegend=legend&&t.x+half+3>legend.left-stage.left&&t.x-half-3<legend.right-stage.left&&
          t.y+8>legend.top-stage.top&&t.y-8<legend.bottom-stage.top;
        if([p,q].some(v=>v.x<margin||v.x>w-margin||v.y<margin||v.y>h-44)||
          t.x-half<2||t.x+half>w-2||t.y<h*.14||t.y>labelBottom||overlapsLegend||nearBadge(t.x,t.y,half+3))continue;
        const score=Math.abs(radial)+(axis==="z"?-.28*m.x:.27*m.y)+.2*length;
        if(!best||score>best.score)best={a,b,p,q,t,u,n,text,score};
      }
      if(!best)continue;
      const {a,b,p,q,t,u,n,text}=best;
      ctx.beginPath();
      for(const [source,end,direction] of [[a,p,1],[b,q,-1]]){
        ctx.moveTo(source.x+n.x*3,source.y+n.y*3);ctx.lineTo(end.x+n.x*4,end.y+n.y*4);
        ctx.moveTo(end.x+4*u.x*direction-2*n.x,end.y+4*u.y*direction-2*n.y);ctx.lineTo(end.x,end.y);
        ctx.lineTo(end.x+4*u.x*direction+2*n.x,end.y+4*u.y*direction+2*n.y);
      }
      ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();label(text,t.x,t.y);
    }
    const diameters=diameterM&&anchor?[{diameterM,anchor}]:[];
    if(rims.length){
      const largest=new Map();
      const depth=scene.workbenchDepth??=screenDepth(scene.visible,project,w,h);
      for(const rim of rims){
        const points=rim.points.map(project).filter(Boolean);
        if(points.length!==4)continue;
        const span=Math.max(Math.hypot(points[0].x-points[2].x,points[0].y-points[2].y),
          Math.hypot(points[1].x-points[3].x,points[1].y-points[3].y));
        if(span<9||span<=(largest.get(rim.side)?.span??0))continue;
        const visible=points.filter(p=>depth(p.x,p.y,p.d));
        if(visible.length)largest.set(rim.side,{diameterM:rim.diameterM,span,
          anchor:visible.reduce((top,p)=>p.y<top.y?p:top)});
      }
      diameters.push(...largest.values());
    }
    const labels=[];
    for(const {diameterM,anchor} of diameters){
      const text="Ø"+edgeMm.format(C.U.mm(diameterM))+" мм";
      const dx=w<550?24:39,dy=w<550?29:46;
      const x=Math.min(w-46,anchor.x+dx);
      const half=ctx.measureText(text).width/2+5,at=x+15;
      const belowLegend=legend&&at-half<legend.right-stage.left+4?legend.bottom-stage.top+20:0;
      const initial=Math.max(anchor.y-dy,belowLegend);
      const positions=badge?[initial,Math.max(badge.bottom+19,belowLegend),badge.top]:[initial];
      const y=positions.find(y=>y>62&&y<(symmetry?labelBottom+9:h-47)&&y>=belowLegend&&!nearBadge(at,y-9,half)&&
        labels.every(p=>Math.abs(p.y-y)>20||Math.abs(p.x-at)>p.half+half));
      if(y!==undefined&&anchor.x>0&&anchor.x<w){
        ctx.beginPath();ctx.moveTo(anchor.x,anchor.y);ctx.lineTo(x,y);ctx.lineTo(x+31,y);ctx.stroke();
        label(text,at,y-9);labels.push({x:at,y,half});
      }
    }
    ctx.restore();
  }
  function drawEdgeOverlay(ctx,cam,w,h,mesh,{edges,guides,selected,measurements,showMeasurements}){
    const project=point=>R.project(cam,point,w,h),visible=edges.length?screenDepth(mesh,project,w,h):null;
    scene.edges=[];
    function line(a,b){ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);}
    function outline(points){
      let last;
      const drawn=[];
      for(const [a,b] of drawableEdges(points,project)){
        for(const [start,end] of visibleEdge(a,b)){
          if(!last||start.x!==last.x||start.y!==last.y)ctx.moveTo(start.x,start.y);
          ctx.lineTo(end.x,end.y);last=end;drawn.push(start);
        }
      }
      return drawn;
    }
    ctx.save();ctx.lineCap="round";
    ctx.beginPath();
    for(const candidate of edges)for(const [a,b] of drawableEdges(candidate.points,project)){
      if(Math.max(a.x,b.x)<0||Math.min(a.x,b.x)>w||Math.max(a.y,b.y)<0||Math.min(a.y,b.y)>h)continue;
      const count=Math.min(80,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/10));
      for(let i=0;i<count;i++){
        const start=screenBetween(a,b,i/count),end=screenBetween(a,b,(i+1)/count);
        const mid=screenBetween(start,end,.5);
        if(!visible(mid.x,mid.y,mid.d))continue;
        line(start,end);
        scene.edges.push({candidate,a:start,b:end});
      }
    }
    ctx.strokeStyle="#fff6e8";ctx.lineWidth=4;ctx.stroke();
    ctx.strokeStyle="#263e3b";ctx.lineWidth=2;ctx.stroke();
    scene.edgeVisible=visible;
    const palette=selected&&getComputedStyle(el("scr-builder"));
    if(guides.length){
      ctx.beginPath();
      for(const guide of guides)outline(guide.points);
      ctx.strokeStyle="#f8f9e9";ctx.lineWidth=4;ctx.stroke();
      ctx.setLineDash([6,5]);ctx.strokeStyle=palette.getPropertyValue("--edge-guide");ctx.lineWidth=3;ctx.stroke();
      ctx.setLineDash([]);
    }
    let anchors=[];
    if(selected){
      el("studio-edge-legend").querySelector("[data-studio-edge-seed]").textContent=selected.bore?"Кромка отверстия":"Выбранное ребро";
      ctx.beginPath();
      anchors=outline(selected.points);
      ctx.lineWidth=6;ctx.strokeStyle="#fff6e8";ctx.stroke();
      ctx.lineWidth=3.8;ctx.strokeStyle=palette.getPropertyValue("--edge-seed");ctx.stroke();
    }
    ctx.restore();
    if(measurements&&showMeasurements)drawEdgeDimensions(ctx,project,w,h,measurements,anchors[Math.floor(anchors.length/2)]);
  }
  function pickEdge(x,y,limit){
    let closest=null,distance=limit**2,depth=Infinity;
    for(const {candidate,a,b} of scene?.edges??[]){
      const dx=b.x-a.x,dy=b.y-a.y,span=dx*dx+dy*dy;
      if(span<1e-8)continue;
      const t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/span));
      const p=screenBetween(a,b,t),gap=(x-p.x)**2+(y-p.y)**2;
      if(gap>distance||gap===distance&&p.d>=depth||!scene.edgeVisible(p.x,p.y,p.d))continue;
      closest=candidate;distance=gap;depth=p.d;
    }
    return closest;
  }
  function axis(cam,w,h){
    const o=R.project(cam,cam.target,w,h);
    const paths=["x","y","z"].map((axis,i)=>{
      const p=R.project(cam,{...cam.target,[axis]:cam.target[axis]+cam.dist*.018},w,h);
      if(!p)return "";
      const scale=42*Math.tan(cam.fov*Math.PI/360)/(.018*h);
      const x=(p.x-o.x)*scale,y=(p.y-o.y)*scale;
      return '<path d="M36 34l'+x.toFixed(1)+' '+y.toFixed(1)+'" stroke="'+["#d24c25","#748d80","#536673"][i]+'"/><text x="'+(36+x*1.37)+'" y="'+(37+y*1.37)+'">'+axis.toUpperCase()+'</text>';
    }).join("");
    el("studio-axis").innerHTML='<svg viewBox="0 0 72 68" width="72" height="68" aria-hidden="true">'+paths+'<circle cx="36" cy="34" r="2.5" fill="#444"/></svg>';
  }
  function dimension(ctx,cam,w,h,m,g){
    if(V.ui.State.explode || !g.installedSpan || !spanDimensions)return;
    const lx=-g.left.reach, rx=g.right.reach;
    const project=(x,y,z)=>R.project(cam,{x,y,z},w,h);
    let left=null,right=null;
    for (const face of scene.mesh.faces){
      if(face.part!=="wingL" && face.part!=="wingR")continue;
      for(const i of face.v){
        const p=scene.mesh.verts[i];
        if(Math.abs(p.y-lx)<1e-7 && (!left || p.x<left.x))left=p;
        if(Math.abs(p.y-rx)<1e-7 && (!right || p.x<right.x))right=p;
      }
    }
    if(!left||!right)return;
    const x=Math.min(left.x,right.x), z=Math.max(left.z,right.z);
    const a=project(x,lx,z), b=project(x,rx,z);
    const witnesses=[R.project(cam,left,w,h),R.project(cam,right,w,h)];
    if(!a||!b||witnesses.some(p=>!p))return;
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
    if(len<80)return;
    const sign=dx<0?-1:1, nx=-dy/len*sign,ny=dx/len*sign;
    const offset=Math.max(18,Math.min(38,h*.06));
    const p={x:a.x+nx*offset,y:a.y+ny*offset},q={x:b.x+nx*offset,y:b.y+ny*offset};
    const stageInk=getComputedStyle(el("builder-canvas")).getPropertyValue("--desk-stage-ink").trim()||"#8a351b";
    ctx.save();ctx.strokeStyle=stageInk;ctx.lineWidth=1.2;
    ctx.beginPath();
    for(const [i,v] of [a,b].entries()){ctx.moveTo(witnesses[i].x+nx*4,witnesses[i].y+ny*4);ctx.lineTo(v.x+nx*(offset+4),v.y+ny*(offset+4));}
    ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();
    const orientation=dx>=0?Math.atan2(dy,dx):Math.atan2(-dy,-dx);
    for(const v of [p,q]){ctx.beginPath();ctx.moveTo(v.x-3,v.y+3);ctx.lineTo(v.x+3,v.y-3);ctx.stroke();}
    const labelAt=V.ui.State.selection.startsWith("custom-")?.30:.67;
    ctx.translate(p.x+(q.x-p.x)*labelAt,p.y+(q.y-p.y)*labelAt);ctx.rotate(orientation);
    const label=C.F.mm(g.installedSpan)+" мм";
    ctx.font='500 12px "JetBrains M", monospace';ctx.textAlign="center";ctx.fillStyle=stageInk;ctx.fillText(label,0,17);ctx.restore();
  }
  const shellParts=new Set(["fuse","wingL","wingR","upperWingL","upperWingR","htail","vtail"]);
  const symmetryLayouts=new WeakMap();
  function symmetryLayout(cadMesh,{axis,atM,keep}){
    const cached=symmetryLayouts.get(cadMesh);
    if(cached&&cached.axis===axis&&cached.atM===atM&&cached.keep===keep)return cached.triangles;
    const {vertices,triangles:indices}=cadMesh,axisIndex=["x","y","z"].indexOf(axis);
    const sign=keep==="negative"?1:-1,triangles=[];
    for(let i=0;i<indices.length;i+=3){
      const distances=[0,1,2].map(j=>(vertices[indices[i+j]*3+axisIndex]-atM)*sign);
      if(distances.every(d=>d<=0)){triangles.push(false);continue;}
      if(distances.every(d=>d>=0)){triangles.push(true);continue;}
      // Fused CAD faces can cross the seam. Split only their display polygons.
      const source=[],reflection=[],intersections=[];
      for(let j=0;j<3;j++){
        const k=(j+1)%3,d=distances[j],next=distances[k];
        if(d<=0)source.push(j);
        if(d>=0)reflection.push(j);
        if(d*next<0){
          const index=3+intersections.length;
          intersections.push({j,k,fraction:d/(d-next)});
          source.push(index);reflection.push(index);
        }
      }
      triangles.push({source,reflection,intersections});
    }
    symmetryLayouts.set(cadMesh,{axis,atM,keep,triangles});
    return triangles;
  }
  function symmetryMesh(mesh,part,operation,color){
    const cad=V.partGeometry.activeCad(part);
    if(!cad)return mesh;
    const layout=symmetryLayout(cad.mesh,operation),selection="custom-"+part.id;
    const verts=mesh.verts.slice(),faces=[];
    let triangle=0;
    for(const face of mesh.faces){
      if(face.part!==selection){faces.push(face);continue;}
      // Both detail levels use the CAD triangle order for profile solids.
      const regions=layout[triangle++];
      if(regions===false){faces.push(face);continue;}
      if(regions===true){faces.push({...face,color});continue;}
      if(!regions||face.v.length!==3)return mesh;
      const ids=[...face.v];
      for(const {j,k,fraction} of regions.intersections){
        const a=verts[ids[j]],b=verts[ids[k]];
        ids.push(verts.length);
        verts.push({x:a.x+(b.x-a.x)*fraction,y:a.y+(b.y-a.y)*fraction,z:a.z+(b.z-a.z)*fraction});
      }
      faces.push({...face,v:regions.source.map(i=>ids[i])},{...face,v:regions.reflection.map(i=>ids[i]),color});
    }
    return triangle===layout.length?{...mesh,verts,faces}:mesh;
  }
  let activeHighlight=null;
  function matchesHighlight(face,hi){
    if(!hi||face.scientific)return false;
    return face.group===hi||face.part===hi||(hi==="upperWing"&&face.part?.startsWith("upperWing"));
  }
  let silMaskCanvas,silMaskCtx,silOutCanvas,silOutCtx;
  function ensureSilhouetteBuffers(mw,mh){
    if(typeof document==="undefined")return false;
    if(!silMaskCanvas){
      silMaskCanvas=document.createElement("canvas");silMaskCtx=silMaskCanvas.getContext("2d");
      silOutCanvas=document.createElement("canvas");silOutCtx=silOutCanvas.getContext("2d");
    }
    if(silMaskCanvas.width!==mw||silMaskCanvas.height!==mh){
      silMaskCanvas.width=mw;silMaskCanvas.height=mh;
      silOutCanvas.width=mw;silOutCanvas.height=mh;
    }
    return !!(silMaskCtx&&silOutCtx);
  }
  const PART_NAMES={wing:"Крыло",wingL:"Левая консоль",wingR:"Правая консоль",upperWing:"Верхнее крыло",fuselage:"Корпус",fuse:"Корпус",htail:"Стабилизатор",vtail:"Киль",prop:"Мотор и винт",gear:"Шасси",ballast:"Груз",skin:"Обшивка"};
  function selectionDisplayName(sel,m){
    if(!sel)return "";
    if(PART_NAMES[sel])return PART_NAMES[sel];
    if(sel.startsWith("custom-"))return m.parts?.find(p=>"custom-"+p.id===sel)?.name||"Деталь";
    if(sel==="attachment")return m.attachment?.name||"Компонент";
    return sel;
  }
  function isDraggingViewport(){
    return !!(V.studioBlender?.state?.gizmoDrag||V.studioBlender?.state?.modal||
      V.studioParts?.isMoving?.()||V.studioParts?.isPlacing?.()||el("builder-canvas")?.dataset?.dragging==="1");
  }
  function drawGroundContactShadow(ctx,mesh,cam,w,h){
    if(!mesh.verts?.length)return;
    const bounds=R.meshBounds(mesh);
    if(!bounds.size)return;
    const zGround=bounds.c.z-bounds.size.z*.5-Math.max(.008,bounds.r*.025);
    const gCenter=R.project(cam,{x:bounds.c.x,y:bounds.c.y,z:zGround},w,h);
    const px=R.project(cam,{x:bounds.c.x+Math.max(.08,bounds.size.x*.56),y:bounds.c.y,z:zGround},w,h);
    const py=R.project(cam,{x:bounds.c.x,y:bounds.c.y+Math.max(.08,bounds.size.y*.52),z:zGround},w,h);
    if(!gCenter||!px||!py)return;
    const vx={x:px.x-gCenter.x,y:px.y-gCenter.y};
    const vy={x:py.x-gCenter.x,y:py.y-gCenter.y};
    const det=Math.abs(vx.x*vy.y-vx.y*vy.x);
    ctx.save();
    if(det<140){
      const rx=Math.max(24,Math.hypot(vx.x,vx.y),Math.hypot(vy.x,vy.y));
      const ry=Math.max(5.5,Math.min(rx*.24,Math.abs(vx.y)+Math.abs(vy.y)));
      ctx.translate(gCenter.x,gCenter.y);
      ctx.scale(rx,ry);
    }else{
      ctx.transform(vx.x,vx.y,vy.x,vy.y,gCenter.x,gCenter.y);
    }
    const grad=ctx.createRadialGradient(0,0,0,0,0,1);
    grad.addColorStop(0,"rgba(15,23,36,0.16)");
    grad.addColorStop(0.55,"rgba(15,23,36,0.065)");
    grad.addColorStop(1,"rgba(15,23,36,0)");
    ctx.fillStyle=grad;
    ctx.beginPath();ctx.arc(0,0,1,0,Math.PI*2);ctx.fill();
    ctx.restore();
  }
  function drawPartCallout(ctx,w,h,anchor,name,minX,maxX,minY,maxY,minZ,maxZ,sel,isCockpit){
    if(!anchor||!name||isDraggingViewport())return;
    const dx=Math.max(1,Math.round((maxX-minX)*1000));
    const dy=Math.max(1,Math.round((maxY-minY)*1000));
    const dz=Math.max(1,Math.round((maxZ-minZ)*1000));
    const spanFirst=["wing","wingL","wingR","upperWing","htail"].includes(sel);
    const label=V.ui.State.explode?name:name+" · "+(spanFirst?`${dy} × ${dx} × ${dz}`:`${dx} × ${dy} × ${dz}`)+" мм";
    ctx.save();
    ctx.font='600 11.5px "Inter V", system-ui, sans-serif';
    const tw=ctx.measureText(label).width;
    const pillW=tw+18,pillH=22;
    let lx=anchor.x+14,ly=anchor.y-28;
    const axisBox=el("studio-axis")?.getBoundingClientRect?.();
    const stageBox=el("builder-canvas")?.getBoundingClientRect?.();
    const axisLeft=axisBox&&stageBox?axisBox.left-stageBox.left-8:w-82;
    const axisBottom=axisBox&&stageBox?axisBox.bottom-stageBox.top+6:78;
    if(lx+pillW>axisLeft&&ly<axisBottom)lx=Math.max(10,anchor.x-pillW-14);
    lx=Math.max(10,Math.min(w-pillW-10,lx));
    ly=Math.max(12,Math.min(h-pillH-48,ly));
    ctx.shadowColor="rgba(15,23,36,0.14)";ctx.shadowBlur=8;ctx.shadowOffsetY=2;
    ctx.fillStyle=isCockpit?"rgba(22,28,38,0.92)":"rgba(255,255,255,0.92)";
    ctx.beginPath();ctx.roundRect(lx,ly,pillW,pillH,11);ctx.fill();
    ctx.shadowBlur=0;ctx.shadowOffsetY=0;
    ctx.strokeStyle=isCockpit?"rgba(232,89,12,0.85)":"rgba(37,99,235,0.68)";
    ctx.lineWidth=1;ctx.stroke();
    ctx.fillStyle=isCockpit?"#f1f5f9":"#1e293b";
    ctx.textBaseline="middle";ctx.fillText(label,lx+9,ly+pillH/2+.5);
    ctx.restore();
  }
  function drawSelectionOutline(ctx,mesh,cam,w,h,m,hi){
    if(groupMode||V.studioSolid?.isWorkbench?.()||V.studioParts?.isPickingSupport?.())return;
    const project=p=>R.project(cam,p,w,h);
    const isCockpit=typeof document!=="undefined"&&document.documentElement?.dataset?.theme==="cockpit";
    const strokeHex=isCockpit?"#E8590C":"#2563EB";
    if(V.ui.State.selection==="ballast"&&m.ballast?.mass>0){
      const pt={x:m.ballast.x,y:0,z:0},at=project(pt);
      if(at){
        scene.fullDepth??=screenDepth(mesh,project,w,h,Math.max(.0016,cam.dist*.0012));
        const vis=scene.fullDepth(at.x,at.y,at.d);
        ctx.save();
        ctx.beginPath();ctx.arc(at.x,at.y,9,0,Math.PI*2);
        if(!vis)ctx.setLineDash([5,4]);
        ctx.strokeStyle="rgba(255,252,245,.9)";ctx.lineWidth=4;ctx.stroke();
        ctx.strokeStyle=strokeHex;ctx.lineWidth=2.2;ctx.stroke();
        ctx.setLineDash([]);
        const label="Груз · "+C.F.int(m.ballast.mass*1000)+" г";
        ctx.font='600 12px "Inter V",sans-serif';
        const tw=ctx.measureText(label).width+14,lx=Math.min(w-tw-8,Math.max(8,at.x+14)),ly=Math.max(20,Math.min(h-48,at.y-10));
        ctx.fillStyle=isCockpit?"rgba(22,28,38,.92)":"rgba(255,255,255,.92)";
        ctx.beginPath();ctx.roundRect(lx,ly-11,tw,22,11);ctx.fill();
        ctx.strokeStyle=strokeHex;ctx.lineWidth=1;ctx.stroke();
        ctx.fillStyle=isCockpit?"#f1f5f9":"#1e293b";ctx.textBaseline="middle";ctx.fillText(label,lx+7,ly);
        ctx.restore();
      }
      return;
    }
    if(!hi)return;
    const tris=V.depthRenderer.triangles(mesh,R.PALETTE);
    let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,minZ=Infinity,maxZ=-Infinity,hasTri=false;
    for(const tri of tris){
      if(!matchesHighlight(tri.material.face,hi))continue;
      hasTri=true;
      for(const idx of tri.ids){
        const v=mesh.verts[idx];
        if(v.x<minX)minX=v.x;if(v.x>maxX)maxX=v.x;
        if(v.y<minY)minY=v.y;if(v.y>maxY)maxY=v.y;
        if(v.z<minZ)minZ=v.z;if(v.z>maxZ)maxZ=v.z;
      }
    }
    if(!hasTri)return;
    const scale=Math.min(0.75,960/Math.max(w,h,1));
    const mw=Math.max(1,Math.ceil(w*scale)),mh=Math.max(1,Math.ceil(h*scale));
    if(ensureSilhouetteBuffers(mw,mh)){
      const pts=mesh.verts.map(project);
      silMaskCtx.setTransform(1,0,0,1,0,0);
      silMaskCtx.clearRect(0,0,mw,mh);
      silMaskCtx.setTransform(mw/w,0,0,mh/h,0,0);
      silMaskCtx.beginPath();
      for(const tri of tris){
        if(!matchesHighlight(tri.material.face,hi))continue;
        const [a,b,c]=tri.ids.map(i=>pts[i]);
        if(!a||!b||!c)continue;
        silMaskCtx.moveTo(a.x,a.y);silMaskCtx.lineTo(b.x,b.y);silMaskCtx.lineTo(c.x,c.y);silMaskCtx.closePath();
      }
      silMaskCtx.fillStyle=strokeHex;
      silMaskCtx.fill();

      silOutCtx.setTransform(1,0,0,1,0,0);
      silOutCtx.globalCompositeOperation="source-over";
      silOutCtx.clearRect(0,0,mw,mh);
      const r=Math.max(1.2,1.9*(mw/w));
      for(let k=0;k<8;k++){
        const ang=k*(Math.PI/4);
        silOutCtx.drawImage(silMaskCanvas,Math.cos(ang)*r,Math.sin(ang)*r);
      }
      silOutCtx.globalCompositeOperation="destination-out";
      silOutCtx.drawImage(silMaskCanvas,0,0);
      silOutCtx.globalCompositeOperation="source-over";

      ctx.save();
      ctx.shadowColor=isCockpit?"rgba(232,89,12,0.48)":"rgba(37,99,235,0.42)";
      ctx.shadowBlur=4;
      ctx.drawImage(silOutCanvas,0,0,w,h);
      ctx.shadowBlur=0;
      ctx.drawImage(silOutCanvas,0,0,w,h);
      ctx.restore();
    }
    const anchor=project({x:(minX+maxX)/2,y:(minY+maxY)/2,z:maxZ})||project({x:(minX+maxX)/2,y:(minY+maxY)/2,z:(minZ+maxZ)/2});
    drawPartCallout(ctx,w,h,anchor,selectionDisplayName(V.ui.State.selection,m),minX,maxX,minY,maxY,minZ,maxZ,V.ui.State.selection,isCockpit);
  }
  function renderModel(ctx,mesh,cam,w,h,options){
    if(V.studioBlender)mesh=V.studioBlender.filterVisibleMesh(mesh);
    activeHighlight=options?.highlight||null;
    if(groupMode){
      options={...options,highlight:null};
      activeHighlight=null;
      mesh={...mesh,faces:mesh.faces.map(face=>face.part.startsWith("custom-")&&groupIds.has(face.part.slice(7))?
        {...face,color:"#ed803e"}:face)};
    }else if(options?.studio){
      options={...options,selectionTint:[37,99,235],selectionBlend:0.10};
    }
    const interior=V.ui.State.screen==="builder"&&el("studio-interior").getAttribute("aria-pressed")==="true"&&
      !V.studioParts.isPlacing()&&(!V.studioParts.isPickingSupport()||V.studioParts.isPickingSolidFace());
    const wire=V.studioBlender?.state?.shading==="wire";
    if(V.ui.State.screen==="builder"&&V.ui.State.viewMode!=="top"&&!interior&&!wire){
      drawGroundContactShadow(ctx,mesh,cam,w,h);
    }
    if(!interior){R.render(ctx,w,h,mesh,cam,options);return mesh;}
    const shell=[],parts=[];
    for(const face of mesh.faces){
      if(shellParts.has(face.part))shell.push(face);
      else parts.push(face.part===options.highlight?{...face,color:"#2563eb"}:face);
    }
    ctx.save();ctx.globalAlpha*=.2;
    R.render(ctx,w,h,{...mesh,faces:shell},cam,options);
    ctx.restore();
    const visible={...mesh,faces:parts};
    V.depthRenderer.draw(ctx,w,h,visible,cam,{highlight:options.highlight,edges:false,selectionTint:[37,99,235],selectionBlend:0.10},R.PALETTE);
    return visible;
  }
  function drawFaceMark(ctx,cam,w,h,{point,normal,distanceM}){
    const at=R.project(cam,point,w,h);
    if(!at)return;
    const span=distanceM<0?-.035:.035;
    const tip=R.project(cam,V.physics.add(point,V.physics.mul(normal,span)),w,h);
    ctx.save();
    ctx.lineWidth=2;ctx.strokeStyle="#9f4d1e";ctx.fillStyle="#fff7eb";
    if(tip){
      const dx=tip.x-at.x,dy=tip.y-at.y,length=Math.hypot(dx,dy);
      if(length>4){
        const ux=dx/length,uy=dy/length,x=at.x+ux*24,y=at.y+uy*24;
        ctx.beginPath();ctx.moveTo(at.x,at.y);ctx.lineTo(x,y);
        ctx.lineTo(x-ux*7+uy*4,y-uy*7-ux*4);
        ctx.moveTo(x,y);ctx.lineTo(x-ux*7-uy*4,y-uy*7+ux*4);ctx.stroke();
      }
    }
    ctx.beginPath();ctx.arc(at.x,at.y,5.5,0,Math.PI*2);ctx.fill();ctx.stroke();
    if(distanceM){
      const label=(distanceM>0?"+":"")+C.F.d2(distanceM*1000)+" мм";
      ctx.font="600 12px sans-serif";
      const width=ctx.measureText(label).width+12;
      const x=Math.min(w-width-4,Math.max(4,at.x+26)),y=Math.max(4,Math.min(h-25,at.y-25));
      ctx.fillRect(x,y,width,20);ctx.strokeRect(x,y,width,20);
      ctx.fillStyle="#713411";ctx.fillText(label,x+6,y+14);
    }
    ctx.restore();
  }
  function frame(ctx,mesh,cam,w,h,m,g,visible=mesh){
    scene={mesh,visible,cam,w,h};
    drawSelectionOutline(ctx,mesh,cam,w,h,m,activeHighlight);
    V.studioLego?.drawOverlay?.(ctx,cam,w,h,m);
    V.studioBlender?.drawOverlay?.(ctx,cam,w,h,m);
    const upper=m.upperWing?.installed?C.upperWingGeometry(m):null;
    el("studio-name").textContent=m.name;
    const lateral=R.lateralDimension(m,g,upper);
    const area=g.installedArea+(upper?.installedArea||0);
    el("studio-span-label").textContent=lateral.isWingSpan?"Размах":"Габарит по Y";
    el("studio-span").textContent=lateral.valueM===null?"—":C.F.mm(lateral.valueM);
    el("studio-span-unit").hidden=lateral.valueM===null;
    el("studio-area").textContent=area>0?C.F.d3(area):"—";
    el("studio-area-unit").hidden=area<=0;
    el("studio-mass").textContent=C.F.int(C.massProps(m).total*1000);
    el("studio-undo").disabled=!V.editor?.canUndo();
    el("studio-redo").disabled=!V.editor?.canRedo();
    axis(cam,w,h);
    const ruler=el("studio-measure"),closeup=V.studioSolid.edgePreviewZoom()!==null;
    ruler.setAttribute("aria-pressed",String(closeup?V.studioSolid.showMeasurements():spanDimensions));
    ruler.title=closeup?"Габариты детали":"Размер модели";
    ruler.setAttribute("aria-label",ruler.title);
    if(!closeup)dimension(ctx,cam,w,h,m,g);
    const face=V.studioSolid?.faceMark(m);
    if(face&&!V.ui.State.explode)drawFaceMark(ctx,cam,w,h,face);
    const guide=groupDraft?.guide;
    if(guide&&V.ui.State.screen==="builder"){
      const {pivot,direction}=guide,half=m.fuselage.length*.09;
      const ends=direction&&[-half,half].map(offset=>R.project(cam,Object.fromEntries(groupAxes.map(key=>[key,pivot[key]+direction[key]*offset])),w,h));
      const center=R.project(cam,pivot,w,h);
      if(center){
        ctx.save();ctx.strokeStyle="#a7562d";ctx.fillStyle="#fffdf7";ctx.lineWidth=2;
        if(ends?.every(Boolean)){
          ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(ends[0].x,ends[0].y);ctx.lineTo(ends[1].x,ends[1].y);ctx.stroke();
        }
        ctx.setLineDash([]);ctx.beginPath();ctx.arc(center.x,center.y,5,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.restore();
      }
    }
    const selected=m.parts?.find(part=>"custom-"+part.id===V.ui.State.selection);
    if(selected?.supportConflict&&!V.ui.State.explode){
      const at=R.project(cam,selected.position,w,h);
      if(at){
        ctx.save();
        ctx.fillStyle="#a62b29";ctx.strokeStyle="#fff";ctx.lineWidth=2;
        ctx.beginPath();ctx.arc(at.x,at.y-16,9,0,Math.PI*2);ctx.fill();ctx.stroke();
        ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="bold 13px sans-serif";ctx.fillStyle="#fff";
        ctx.fillText("!",at.x,at.y-15);
        ctx.restore();
      }
    }
  }
  function edgeFrame(ctx){
    const edges=V.studioSolid?.edgeOverlay();
    if(scene&&edges&&(edges.edges.length||edges.selected)&&!V.ui.State.explode){
      const {cam,w,h,visible}=scene;
      drawEdgeOverlay(ctx,cam,w,h,visible,edges);
    }
  }
  function planeFrame(ctx,guide){
    if(!scene||!guide||V.ui.State.explode)return;
    const {cam,w,h}=scene,project=point=>R.project(cam,point,w,h);
    const polygon=guide.polygon.map(project);
    if(polygon.some(point=>!point))return;
    const palette=getComputedStyle(el("scr-builder"));
    const planeColor=palette.getPropertyValue("--plane-line").trim()||"#077556";
    const symmetry=guide.operation.kind==="symmetry";
    const directionColor=palette.getPropertyValue(symmetry?"--symmetry-ghost-line":"--plane-removed").trim();
    ctx.save();ctx.lineJoin="round";ctx.lineCap="round";
    function segments(pairs,visibleOnly){
      ctx.beginPath();
      for(const [a,b] of drawableEdges(pairs,project)){
        let previous;
        for(const [start,end] of visibleOnly?visibleEdge(a,b):[[a,b]]){
          if(!previous||previous.x!==start.x||previous.y!==start.y)ctx.moveTo(start.x,start.y);
          ctx.lineTo(end.x,end.y);previous=end;
        }
      }
      ctx.stroke();
    }
    if(!symmetry||!guide.section){
      ctx.strokeStyle=directionColor;ctx.lineWidth=1.45;ctx.setLineDash([5,5]);
      segments(symmetry?guide.reflected:guide.removed,!!guide.section);ctx.setLineDash([]);
    }
    ctx.beginPath();polygon.forEach(({x,y},i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();
    ctx.fillStyle="rgba(18,144,110,.18)";ctx.fill();ctx.strokeStyle=planeColor;ctx.lineWidth=1.4;ctx.stroke();
    ctx.lineWidth=2.6;
    if(!guide.section)ctx.setLineDash([4,3]);
    segments(guide.outline,!!guide.section);ctx.setLineDash([]);
    const [start,end]=guide.arrows.map(project);
    if(start&&end&&(!symmetry||!guide.section)){
      const length=Math.hypot(end.x-start.x,end.y-start.y);
      if(length>=12){
        const angle=Math.atan2(end.y-start.y,end.x-start.x);
        ctx.beginPath();ctx.moveTo(start.x,start.y);ctx.lineTo(end.x,end.y);
        for(const delta of [-.52,.52]){
          ctx.moveTo(end.x,end.y);ctx.lineTo(end.x-9*Math.cos(angle+delta),end.y-9*Math.sin(angle+delta));
        }
        ctx.strokeStyle=directionColor;ctx.lineWidth=2.3;ctx.stroke();
      }
    }
    const anchor=polygon.reduce((top,p)=>p.y<top.y?p:top);
    ctx.font='600 13px "JetBrains M", monospace';ctx.textBaseline="middle";
    const width=ctx.measureText(guide.label).width+16;
    const legend=el("studio-plane-legend").getBoundingClientRect(),stage=el("builder-canvas").getBoundingClientRect();
    const compass=el("studio-axis").getBoundingClientRect();
    const compassEdge=compass.left-stage.left-7,compassBottom=compass.bottom-stage.top+7;
    const docked=symmetry&&w<=360;
    let x=docked?Math.max(8,w-width-9):Math.max(8,Math.min(w-width-8,anchor.x+10));
    if(!docked&&anchor.y-39<compassBottom&&x+width>compassEdge&&compassEdge-width>=8)x=compassEdge-width;
    const clearance=Math.max(24,x<legend.right-stage.left+8?legend.bottom-stage.top+6:0,x+width>compassEdge?compassBottom:0);
    const y=Math.min(h-52,Math.max(clearance,docked?compassBottom:anchor.y-39));
    const badge=anchor.x>=0&&anchor.x<=w&&anchor.y<=h?{left:x,right:x+width,top:y,bottom:y+24}:undefined;
    if(guide.showMeasurements&&V.studioSolid.workbenchZoom()!==null)
      drawEdgeDimensions(ctx,project,w,h,symmetry||guide.operation.keep==="both"&&w<550?
        {...guide.measurements,badge,splitPair:guide.operation.keep==="both"}:guide.measurements);
    if(badge){
      ctx.strokeStyle=planeColor;ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(anchor.x,anchor.y);
      ctx.lineTo(x,y+23);ctx.stroke();ctx.beginPath();ctx.roundRect(x,y,width,24,5);
      ctx.fillStyle="#e1f0e4";ctx.fill();ctx.stroke();ctx.fillStyle="#17392d";ctx.fillText(guide.label,x+8,y+12);
    }
    ctx.restore();
  }
  function profile(model){
    const host=el("studio-section");
    if(!host)return;
    const g=C.wingGeometry(model);
    const left=V.ui.State.selection==="wingL" || (V.ui.State.selection==="wing" && !g.right.reach);
    const station=(left?-g.left.reach:g.right.reach)*.35;
    const mesh=R.buildMesh(model);
    const lines=V.sections.intersect(mesh,left?"wingL":"wingR","y",station);
    if(!lines.length){host.textContent="Консоль снята";return;}
    const pts=lines.flat(),xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
    const x0=Math.min(...xs), x1=Math.max(...xs), mid=(Math.max(...ys)+Math.min(...ys))/2;
    const scale=224/(x1-x0||1);
    const pos=p=>(8+(p[0]-x0)*scale).toFixed(2)+" "+(27+(p[1]-mid)*scale).toFixed(2);
    const outline=lines.map(([a,b])=>"M"+pos(a)+"L"+pos(b)).join("");
    host.innerHTML='<svg viewBox="0 0 240 54" role="img" aria-label="Поперечное сечение выбранной консоли"><path d="M5 27H235" stroke="#b55d42" stroke-width=".8" stroke-dasharray="4 3"/><path d="'+outline+'" stroke="#263631" stroke-width="1.55" fill="none" stroke-linejoin="round"/></svg>';
  }
  const LS_TREE_PINNED="vzlet_builder_tree_pinned";
  const isWideTreeViewport=()=>typeof window!=="undefined"&&window.innerWidth>=1200;
  function readPinnedPref(){try{return localStorage.getItem(LS_TREE_PINNED)!=="0";}catch{return true;}}
  function syncTreePin(shouldDraw=false){
    const builder=el("scr-builder");
    if(!builder)return false;
    const pinned=isWideTreeViewport()&&readPinnedPref();
    builder.classList.toggle("tree-pinned",pinned);
    if(pinned)builder.classList.remove("tree-open");
    const pinBtn=el("studio-tree-pin");
    if(pinBtn){
      pinBtn.setAttribute("aria-pressed",String(pinned));
      pinBtn.setAttribute("aria-expanded",String(pinned));
      const label=pinned?"Свернуть панель деталей":"Закрепить панель деталей";
      pinBtn.setAttribute("aria-label",label);
      pinBtn.title=label;
      pinBtn.innerHTML=V.lucide.svg(pinned?"panel-left-close":"panel-left-open");
    }
    const toggleBtn=document.querySelector(".studio-tree-toggle");
    if(toggleBtn)toggleBtn.setAttribute("aria-expanded",String(pinned||builder.classList.contains("tree-open")));
    if(shouldDraw&&V.ui.State.screen==="builder")V.ui.drawBuilder();
    return pinned;
  }
  function closeTree(){
    const builder=el("scr-builder");
    if(!builder||builder.classList.contains("tree-pinned"))return;
    const b=document.querySelector(".studio-tree-toggle");
    const restore=builder.classList.contains("tree-open")&&document.activeElement?.closest(".studio-tree");
    builder.classList.remove("tree-open");b?.setAttribute("aria-expanded","false");
    if(restore)b?.focus();
  }
  const normalizeSearch=value=>value.toLocaleLowerCase("ru").replaceAll("ё","е").trim();
  const groupIds=new Set(),groupAxes=["x","y","z"];
  let groupMode=false,groupJob=null,groupInteriorBefore=null,groupOperation="move",groupDraft=null;
  function endGroup(){
    if(groupInteriorBefore===false)el("studio-interior").setAttribute("aria-pressed","false");
    groupInteriorBefore=null;
    groupMode=false;groupOperation="move";groupDraft=null;groupIds.clear();groupJob?.abort();groupJob=null;
    syncGroup();
  }
  function syncGroup(){
    const parts=V.ui.State.model.parts||[];
    for(const id of groupIds)if(!parts.some(p=>p.id===id))groupIds.delete(id);
    el("scr-builder").classList.toggle("group-selecting",groupMode);
    const toggle=el("studio-group-toggle");
    toggle.hidden=parts.length<2;
    toggle.setAttribute("aria-pressed",String(groupMode));
    toggle.disabled=!parts.length||!!groupJob;
    el("studio-group-done").hidden=!groupMode;
    el("studio-group-done").textContent="К правке группы · "+groupIds.size;
    for(const row of el("tree").querySelectorAll("[data-sel]")){
      if(groupMode&&row.dataset.sel.startsWith("custom-")){
        row.setAttribute("aria-pressed",String(groupIds.has(row.dataset.sel.slice(7))));
        row.removeAttribute("aria-current");
      }else row.removeAttribute("aria-pressed");
    }
  }
  function toggleGroupPart(id,modifier){
    if(!groupMode&&!modifier)return false;
    if(groupJob)return true;
    if(!groupMode){
      const prior=V.ui.State.selection;
      if(prior?.startsWith("custom-")&&prior!=="custom-"+id)groupIds.add(prior.slice(7));
    }
    groupMode=true;
    if(groupInteriorBefore===null){
      const interior=el("studio-interior");
      groupInteriorBefore=interior.getAttribute("aria-pressed")==="true";
      interior.setAttribute("aria-pressed","true");
    }
    if(V.ui.State.selection==="new-part")V.ui.State.selection="custom-"+id;
    if(groupIds.has(id))groupIds.delete(id);else groupIds.add(id);
    filterTree();syncGroup();V.ui.renderInspector();V.ui.drawBuilder();return true;
  }
  const previewGroup=model=>groupDraft?.base===model?groupDraft.model:model;
  function renderGroupInspector(body,tabs){
    if(!groupMode)return false;
    const rotating=groupOperation==="rotate",scaling=groupOperation==="scale",preview=rotating||scaling;
    const G=V.partGeometry,base=V.ui.State.model;
    const blocked=!scaling&&G.groupRoots(base,groupIds).find(part=>part.joint?.anchor);
    const operation={move:["Сдвиг группы","Сдвинуть группу","Сдвиг группы сохранён"],
      rotate:["Поворот группы","Повернуть группу","Поворот группы сохранён"],
      scale:["Масштаб группы","Применить масштаб","Масштаб группы сохранён"]}[groupOperation];
    const inputs=(attribute)=>groupAxes.map(axis=>'<label>'+axis.toUpperCase()+'<input type="number" step="any" required value="0" '+attribute+'="'+axis+'"></label>').join("");
    tabs.replaceChildren();el("studio-part").textContent=operation[0];
    groupDraft=null;
    const rotateFields='<fieldset><legend>Поворот</legend><div class="studio-group-angle">'+
      '<label>Ось<select data-group-turn-axis><option>X</option><option>Y</option><option selected>Z</option></select></label>'+
      '<label>Угол,&nbsp;°<input data-group-angle type="number" step="any" min="-360" max="360" required value="0"></label></div>'+
      '<label class="studio-group-reference">Система осей<select data-group-reference><option value="">Оси самолёта</option></select></label></fieldset>';
    const scaleFields='<fieldset><legend>Коэффициент</legend><label>Масштаб,&nbsp;%<input data-group-scale type="number" step="any" min="0" required value="100"></label></fieldset>';
    const pivotSelect='<label class="studio-group-reference">'+(scaling?'Центр масштаба':'Точка поворота')+'<select data-group-pivot-choice><option value="center">Центр выбранных деталей</option>'+
      '<option value="origin">Начало координат</option><option value="custom">Указать координаты</option></select></label>'+
      '<fieldset data-group-pivot-fields hidden disabled><legend>Координаты точки, мм</legend><div>'+inputs('data-group-pivot')+'</div></fieldset>';
    const moveFields='<fieldset><legend>Смещение, мм</legend><div>'+inputs('data-group-axis')+'</div></fieldset>';
    body.innerHTML='<form class="studio-group-form"><div class="studio-group-operations" role="group" aria-label="Операция над группой">'+
      '<button type="button" data-group-operation="move" aria-pressed="'+!preview+'">Сдвиг</button>'+
      '<button type="button" data-group-operation="rotate" aria-pressed="'+rotating+'">Поворот</button>'+
      '<button type="button" data-group-operation="scale" aria-pressed="'+scaling+'">Масштаб</button></div>'+
      '<details><summary></summary><ul></ul></details>'+(preview?(rotating?rotateFields:scaleFields)+pivotSelect:moveFields)+
      '<output role="status"></output><div class="studio-group-actions"><button class="btn" type="submit">'+
      operation[1]+'</button><button type="button" data-group-end>Завершить выбор</button></div></form>';
    const form=body.firstElementChild,status=form.querySelector("output");
    const details=form.querySelector("details");
    const reference=form.querySelector("[data-group-reference]");
    const dimensions=[];
    if(groupIds.size){
      details.querySelector("summary").textContent="Выбрано деталей: "+groupIds.size;
      const names=details.querySelector("ul");
      for(const part of base.parts.filter(p=>groupIds.has(p.id))){
        const item=document.createElement("li");item.textContent=part.name;names.append(item);
        if(scaling){
          const value=document.createElement("small");item.append(value);dimensions.push({part,value});
        }
        if(reference)reference.add(new Option("Деталь · "+part.name,part.id));
      }
    }else{
      const hint=document.createElement("p");hint.textContent="Отметьте свои детали в дереве.";details.replaceWith(hint);
    }
    const blocker=scaling?G.groupScaleIssue(base,groupIds):blocked?"Добавьте опору в группу: "+base.parts.find(p=>p.id===blocked.joint.parentId)?.name:"";
    const button=form.querySelector("[type=submit]"),pivotChoice=form.querySelector("[data-group-pivot-choice]");
    const pivotFields=form.querySelector("[data-group-pivot-fields]"),angle=form.querySelector("[data-group-angle]");
    const scale=form.querySelector("[data-group-scale]");
    const vector=attribute=>Object.fromEntries([...form.querySelectorAll(`[${attribute}]`)].map(input=>[input.getAttribute(attribute),C.U.m(input.valueAsNumber)]));
    let candidate;
    function prepare(redraw=true){
      candidate=null;groupDraft=null;
      if(pivotFields)pivotFields.hidden=pivotFields.disabled=pivotChoice.value!=="custom";
      status.textContent=blocker;button.disabled=true;
      if(scaling&&!blocker&&!(scale.valueAsNumber>0))status.textContent="Введите масштаб больше 0 %.";
      if(!groupJob&&!blocker&&groupIds.size&&form.checkValidity()){
        try{
          const offset=preview?null:vector("data-group-axis");
          const pivot=preview?(pivotChoice.value==="custom"?vector("data-group-pivot"):pivotChoice.value==="origin"?{x:0,y:0,z:0}:null):null;
          const turn=rotating?{axis:form.querySelector("[data-group-turn-axis]").value.toLowerCase(),
            angle:C.U.rad(angle.valueAsNumber%360),reference:reference.value,pivot}:null;
          const factor=scaling?scale.valueAsNumber/100:1;
          const changes=rotating?turn.angle!==0:scaling?factor!==1:Object.values(offset).some(value=>value!==0);
          if(changes||preview){
            const result=scaling?G.scaleGroup(base,groupIds,factor,pivot):G.transformGroup(base,groupIds,{offset,turn});
            if(preview)groupDraft={...result,base};
            if(changes){candidate=result.model;button.disabled=false;}
            if(changes&&preview)status.textContent="Предпросмотр";
          }
        }catch(error){status.textContent=error.message;}
      }
      const sizes=part=>groupAxes.map(axis=>C.F.d1(C.U.mm(part.size[axis]))).join(" × ");
      for(const {part,value} of dimensions){
        const changed=candidate?.parts.find(p=>p.id===part.id);
        value.textContent=(part.cad?.operations?.length?"Основа ":"")+sizes(part)+(changed?" → "+sizes(changed):"")+"\u00a0мм";
      }
      if(preview&&redraw)V.ui.drawBuilder();
    }
    form.oninput=()=>prepare();prepare(false);
    for(const choice of form.querySelectorAll("[data-group-operation]"))choice.onclick=()=>{
      if(groupJob||groupOperation===choice.dataset.groupOperation)return;
      groupOperation=choice.dataset.groupOperation;V.ui.renderInspector();V.ui.drawBuilder();
      body.querySelector('[data-group-operation][aria-pressed="true"]').focus();
    };
    form.querySelector("[data-group-end]").onclick=()=>{endGroup();V.ui.renderAll();};
    form.onsubmit=async e=>{
      e.preventDefault();if(!candidate||groupJob||V.ui.State.model!==base)return;
      const job=groupJob=new AbortController();
      button.disabled=true;
      try{
        if(await V.ui.applyAssembly(base,candidate,V.ui.State.selection,job.signal)){
          groupJob=null;V.ui.renderAll();V.ui.toast(operation[2]);
          body.querySelector("[data-group-angle], [data-group-axis], [data-group-scale]")?.focus({preventScroll:true});
        }
      }catch(error){status.textContent=error.message;}
      finally{if(groupJob===job)groupJob=null;if(form.isConnected)button.disabled=!candidate;}
    };
    return true;
  }
  function filterTree(){
    const terms=normalizeSearch(el("studio-tree-search").value).split(/\s+/).filter(Boolean);
    let group=null,count=0;
    for(const child of el("tree").children){
      if(child.classList.contains("tree-group")){group=child;group.hidden=terms.length>0||groupMode;continue;}
      const selNode=child.matches?.("[data-sel]")?child:child.querySelector?.("[data-sel]");
      const selId=selNode?.dataset.sel||"";
      const words=normalizeSearch([child.textContent,selNode?.dataset.search||child.dataset.search||"",group?.textContent||""].join(" "));
      child.hidden=(groupMode&&!selId.startsWith("custom-"))||!terms.every(term=>words.includes(term));
      if(!child.hidden){if(group)group.hidden=false;count++;}
    }
    el("studio-tree-empty").hidden=count!==0;
  }
  function init(){
    const state=V.ui.State,draw=V.ui.drawBuilder;
    document.querySelectorAll("[data-studio-icon]").forEach(b=>{b.innerHTML=icon(b.dataset.studioIcon);});
    const reset=()=>{if(!V.studioSolid.fitEdge())state.view.dist=1;draw();};
    el("studio-fit").onclick=reset;
    el("studio-undo").onclick=()=>V.editor.stepHistory(-1);
    el("studio-redo").onclick=()=>V.editor.stepHistory(1);
    el("studio-interior").onclick=e=>{
      const button=e.currentTarget;
      if(groupMode)groupInteriorBefore=true;
      button.setAttribute("aria-pressed",String(button.getAttribute("aria-pressed")!=="true"));draw();
    };
    const search=el("studio-tree-search");
    el("studio-group-toggle").onclick=()=>{
      if(groupMode)endGroup();
      else {
        if(state.selection==="new-part")state.selection="wing";
        groupMode=true;syncGroup();
      }
      V.ui.renderTree();V.ui.renderInspector();V.ui.drawBuilder();
    };
    el("studio-group-done").onclick=()=>{
      closeTree();el("insp-body").querySelector("[data-group-angle], [data-group-axis], [data-group-scale]")?.focus();
    };
    search.oninput=filterTree;
    el("studio-tree-clear").onclick=()=>{search.value="";filterTree();search.focus();};
    search.onkeydown=e=>{
      const row=el("tree").querySelector("[data-sel]:not([hidden])");
      if(e.key==="Enter"&&row){e.preventDefault();row.click();}
      else if(e.key==="ArrowDown"&&row){e.preventDefault();row.focus();}
      else if(e.key==="Escape"&&search.value){e.preventDefault();e.stopPropagation();search.value="";filterTree();}
    };
    document.addEventListener("keydown",e=>{
      if(state.screen!=="builder"||e.defaultPrevented||e.altKey||!(e.ctrlKey||e.metaKey)||
        (e.code!=="KeyZ"&&e.key.toLowerCase()!=="z")||document.querySelector("dialog[open]")||
        e.target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable=false])"))return;
      e.preventDefault();if(!e.repeat)V.editor.stepHistory(e.shiftKey?1:-1);
    });
    el("studio-measure").onclick=()=>{if(!V.studioSolid.toggleMeasurements())spanDimensions=!spanDimensions;draw();};
    syncTreePin(false);
    window.addEventListener("resize",()=>syncTreePin(false));
    const pinBtn=el("studio-tree-pin");
    if(pinBtn){
      pinBtn.onclick=()=>{
        const next=!readPinnedPref();
        try{localStorage.setItem(LS_TREE_PINNED,next?"1":"0");}catch{}
        const pinned=syncTreePin(true);
        if(!pinned)document.querySelector(".studio-tree-toggle")?.focus();
      };
    }
    document.querySelector(".studio-tree-toggle").onclick=e=>{
      if(isWideTreeViewport()){
        try{localStorage.setItem(LS_TREE_PINNED,"1");}catch{}
        syncTreePin(true);
        search.focus();
        return;
      }
      const open=el("scr-builder").classList.toggle("tree-open");
      e.currentTarget.setAttribute("aria-expanded",String(open));
      if(open)search.focus();
    };
    el("scr-builder").addEventListener("keydown",e=>{
      if(e.key==="Escape" && el("scr-builder").classList.contains("tree-open")){closeTree();document.querySelector(".studio-tree-toggle").focus();}
    });
    el("builder-canvas").addEventListener("keydown",e=>{
      if(V.studioParts?.supportKey(e))return;
      if(V.studioParts?.isPlacing()){
        if(e.key==="Enter"||e.key===" "){e.preventDefault();V.studioParts.commitPlacement();}
        return;
      }
      const step=.12;
      switch(e.key.toLowerCase()){
        case "arrowleft":state.userYaw=(state.userYaw||0)-step;break;
        case "arrowright":state.userYaw=(state.userYaw||0)+step;break;
        case "arrowup":state.userPitch=Math.min(1.4,(state.userPitch||0)+step);break;
        case "arrowdown":state.userPitch=Math.max(-1.4,(state.userPitch||0)-step);break;
        case "f":e.preventDefault();reset();return;
        case "+":case "=":V.ui.zoomBuilder(.8);break;
        case "-":V.ui.zoomBuilder(1.2);break;
        default:return;
      }
      e.preventDefault();draw();
    });
    const observer=new ResizeObserver(()=>{if(state.screen==="builder")draw();});
    observer.observe(el("builder-canvas"));
    const canvas=el("builder-canvas"), tip=el("studio-hover");
    let hoverRequest=0;
    function clearHover(){cancelAnimationFrame(hoverRequest);tip.hidden=true;canvas.classList.remove("over-part");}
    canvas.addEventListener("pointerleave",clearHover);
    canvas.addEventListener("pointerdown",clearHover);
    canvas.addEventListener("pointermove",e=>{
      clearHover();
      if(e.buttons||e.pointerType!=="mouse"||V.studioSolid.isWorkbench())return;
      const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
      hoverRequest=requestAnimationFrame(()=>{
        const part=pick(x,y);
        if(!part)return;
        const key=part==="fuse"?"fuselage":part.startsWith("upperWing")||part==="struts"?"upperWing":part;
        const label=[...el("tree").querySelectorAll("[data-sel]")].find(b=>b.dataset.sel===key)?.children[1]?.textContent ||
          state.model.parts?.find(p=>"custom-"+p.id===part)?.name || state.model.attachment?.name;
        if(!label)return;
        tip.textContent=label;tip.hidden=false;canvas.classList.add("over-part");
        tip.style.left=Math.max(4,Math.min(rect.width-tip.offsetWidth-4,x+13))+"px";
        tip.style.top=Math.max(4,Math.min(rect.height-tip.offsetHeight-4,y+16))+"px";
      });
    });
  }
  V.studio={icon,pick,pickEdge,frame,edgeFrame,planeFrame,visibleEdge,edgeReadable,symmetryMesh,renderModel,filterTree,profile,closeTree,syncTreePin,isTreePinned:()=>!!el("scr-builder")?.classList.contains("tree-pinned"),endGroup,syncGroup,toggleGroupPart,
    renderGroupInspector,previewGroup,groupActive:()=>groupMode,camera:()=>scene?.cam};
  document.addEventListener("DOMContentLoaded",init);
})(globalThis);
