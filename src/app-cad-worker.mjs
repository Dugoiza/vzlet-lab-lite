/* ВЗЛЁТ LAB: optional precise CAD engine. Bundled separately from index.html.
 * RepliCAD MIT, replicad-opencascadejs LGPL-2.1-only; see assets/vendor/licenses.
 * Geometry is made in millimetres by OCCT, then returned in model metres. */
import openCascade from 'replicad-opencascadejs';
import {setOC,draw,drawCircle,measureShapeVolumeProperties} from 'replicad';
import {buildSplitFragments,buildSplitPair,buildOperatedSolid,profileBoreInfo,profileEdgeContours,profileEdges,sectionXY,planeOperationSection} from './solid-operations.mjs';
import {readStep} from './solid-step.mjs';
import {unitInertiaM2} from './solid-profile.mjs';

let ready,oc;
async function initialize(wasmBinary){
  if(!ready)ready=(async()=>{
    const start=performance.now();
    if(wasmBinary){
      // This OCCT build exposes instantiateWasm as its binary-loading hook.
      const module=await WebAssembly.compile(wasmBinary);
      oc=await openCascade({instantiateWasm(imports,receive){
        const instance=new WebAssembly.Instance(module,imports);
        receive(instance,module);
        return instance.exports;
      }});
    }else{
      oc=await openCascade({locateFile:()=>new URL('replicad_single.wasm',self.location.href).href});
    }
    setOC(oc);
    return performance.now()-start;
  })();
  return ready;
}

function polygonMetrics(sketch){
  const minX=Math.min(...sketch.map(p=>p.x)),maxX=Math.max(...sketch.map(p=>p.x));
  const minY=Math.min(...sketch.map(p=>p.y)),maxY=Math.max(...sketch.map(p=>p.y));
  if(maxX-minX<1e-8||maxY-minY<1e-8)throw Error('Контур нервюры вырожден.');
  let points=sketch.map(p=>({x:(p.x-minX)/(maxX-minX),y:(p.y-minY)/(maxY-minY)}));
  let twice=0,mx=0,my=0;
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],d=a.x*b.y-b.x*a.y;
    twice+=d;mx+=(a.x+b.x)*d;my+=(a.y+b.y)*d;
  }
  if(Math.abs(twice)<1e-8)throw Error('Контур нервюры не имеет площади.');
  const centroid={x:mx/(3*twice),y:my/(3*twice)};
  if(twice<0)points=points.reverse();
  return {points,centroid};
}

function sectionAt(points,station){
  const hits=[];
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    if((a.x<=station&&b.x>=station)||(b.x<=station&&a.x>=station)){
      if(Math.abs(a.x-b.x)>1e-9)hits.push(a.y+(b.y-a.y)*(station-a.x)/(b.x-a.x));
    }
  }
  if(hits.length<2)throw Error('Не удалось разместить отверстие внутри профиля.');
  return {bottom:Math.min(...hits),top:Math.max(...hits)};
}

function rib({sketch,sizeM,holeRadiusM}){
  const {points,centroid}=polygonMetrics(sketch),station=.42;
  const {bottom,top}=sectionAt(points,station);
  const radius=holeRadiusM*1000;
  const available=(top-bottom)*sizeM.y*1000*.5;
  if(radius>available*.75)throw Error('Отверстие слишком велико для толщины профиля в 42 % хорды.');
  const mm=points.map(p=>[(p.x-centroid.x)*sizeM.x*1000,(p.y-centroid.y)*sizeM.y*1000]);
  let drawing=draw(mm[0]);
  for(let i=1;i<mm.length;i++)drawing=drawing.lineTo(mm[i]);
  const holeX=(station-centroid.x)*sizeM.x*1000;
  const holeY=((top+bottom)*.5-centroid.y)*sizeM.y*1000;
  const hole=drawCircle(radius).translate(holeX,holeY);
  return drawing.close().cut(hole).sketchOnPlane('XY')
    .extrude(sizeM.z*1000).translate([0,0,-sizeM.z*500]);
}

function shapeResult(shape,data,kind,start){
  let volumeM3,centroidM,inertiaM2,section,cutSection;
  if(kind==='profile-solid' && data.cutSection===true)
    cutSection=planeOperationSection(shape,data.operations?.at(-1));
  if(kind==='profile-split-pair' || kind==='profile-split-fragments' || kind==='step-import' || (kind==='profile-solid' && (data.brep || data.operations?.length))){
    try{section=sectionXY(shape)}
    catch(error){
      if(!(error instanceof Error))throw error;
      section=null;
    }
  }
  const brepMs=performance.now()-start;
  const physical=measureShapeVolumeProperties(shape);
  try{
    volumeM3=physical.volume*1e-9;
    const [x,y,z]=physical.centerOfMass;
    centroidM={x:x*.001,y:y*.001,z:z*.001};
    if(kind!=='airfoil-rib')inertiaM2=unitInertiaM2(physical);
  }finally{physical.delete()}
  const meshStart=performance.now();
  const tessellation=data.exportPrint===true?{tolerance:.01,angularTolerance:.08}:
    {tolerance:.08,angularTolerance:(data.brep || kind==='step-import' ||
      data.operations?.some(op => ['edge-treatment','bore-resize'].includes(op.kind))) ? 0.15 : 12};
  const faces=shape.mesh(tessellation);
  const meshMs=performance.now()-meshStart;
  const vertices=Array.from(faces.vertices,v=>v*.001);
  const triangles=Array.from(faces.triangles);
  return {volumeM3,centroidM,inertiaM2,section,mesh:{vertices,triangles},brepMs,meshMs,...(cutSection && {cutSection})};
}

self.onmessage=async({data})=>{
  const {id,kind}=data;
  try{
    const startupMs=await initialize(data.wasmBinary);
    const start=performance.now();
    let shape,brepText,sizeM,stepText,movedAnchors;
    switch(kind){
      case 'airfoil-rib':
        shape=rib(data);
        break;
      case 'step-import':
        ({shape,brepText,sizeM}=readStep(data.stepBytes));
        break;
      case 'profile-bore-info':
        shape=buildOperatedSolid(data);
        try { self.postMessage({id,ok:true,bore:profileBoreInfo(shape,data.edge)}); }
        finally { shape.delete(); }
        return;
      case 'profile-edge-contours':
        shape=buildOperatedSolid(data);
        try { self.postMessage({id,ok:true,contours:profileEdgeContours(shape,data.edge)}); }
        finally { shape.delete(); }
        return;
      case 'profile-edges':
        shape=buildOperatedSolid(data);
        try { self.postMessage({id,ok:true,edges:profileEdges(shape)}); }
        finally { shape.delete(); }
        return;
      case 'profile-split-fragments': {
        const {fragments,cutSection}=buildSplitFragments(data,data.plane);
        try {
          const results=fragments.map(({shape,...selector})=>({...selector,...shapeResult(shape,data,kind,start)}));
          self.postMessage({id,ok:true,fragments:results,cutSection});
        } finally { fragments.forEach(({shape})=>shape.delete()); }
        return;
      }
      case 'profile-split-pair': {
        const {negative,positive,cutSection}=buildSplitPair(data,data.plane);
        try{
          const result=piece=>shapeResult(piece,data,kind,start);
          self.postMessage({id,ok:true,negative:result(negative),positive:result(positive),cutSection});
        }finally{negative.delete();positive.delete()}
        return;
      }
      case 'profile-solid':
        if (['face-offset','edge-treatment','bore-resize'].includes(data.operations?.at?.(-1)?.kind)) movedAnchors=[];
        shape=buildOperatedSolid(data,0,undefined,movedAnchors);
        break;
      default:
        throw new Error('Неизвестная операция точного CAD.');
    }
    let result;
    try{
      result=shapeResult(shape,data,kind,start);
      if(kind==='profile-solid' && data.exportStep===true)stepText=await shape.blobSTEP().text();
    }finally{shape.delete()}
    self.postMessage({id,ok:true,brepText,sizeM,stepText,...result,
      ...(movedAnchors && {movedAnchors}),startupMs,wasmMemoryBytes:oc.wasmMemory?.buffer.byteLength||null});
  }catch(error){self.postMessage({id,ok:false,error:String(error?.message||error)})}
};
