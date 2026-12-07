/* The 23 MB OCCT binary is preinstalled for offline PWA use. This module
 * creates its Worker only when exact geometry is requested. */
(function(root){
  "use strict";
  const V=root.VZ=root.VZ||{};
  let worker=null,sequence=0;
  const pending=new Map();
  function stop(error){
    if(worker){worker.terminate();worker=null}
    for(const item of pending.values()){
      item.cleanup();item.reject(error||Error('CAD-движок остановлен.'));
    }
    pending.clear();
  }
  function embeddedText(id){
    const text=document.getElementById(id)?.textContent.trim();
    if(!text)throw Error('В этом файле отсутствует встроенное CAD-ядро.');
    return text;
  }
  function embeddedBytes(id){
    const text=embeddedText(id);
    if(typeof Uint8Array.fromBase64==='function')return Uint8Array.fromBase64(text);
    const raw=atob(text),bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    return bytes;
  }
  function dispatch(input){
    if (V.sourceProfile && !V.sourceProfile.cad) throw Error("Точное CAD-ядро отсутствует в этой сборке.");
    if(worker){worker.postMessage(input);return}
    if(typeof Worker==='undefined')throw Error('Для точного CAD требуется поддержка Web Worker.');
    let url=new URL('assets/vendor/replicad-cad-worker.js',document.baseURI),wasmBinary;
    if(location.protocol==='file:'){
      wasmBinary=embeddedBytes('cad-wasm');
      // Edge permits data URL module workers from an opaque file origin.
      url='data:text/javascript;base64,'+embeddedText('cad-worker');
    }
    let current;
    try{
      current=worker=new Worker(url,{type:'module'});
      if(wasmBinary)current.postMessage({...input,wasmBinary},[wasmBinary.buffer]);
      else current.postMessage(input);
    }catch(error){stop(error);throw error}
    current.onmessage=({data})=>{
      if(worker!==current)return;
      const item=pending.get(data.id);if(!item)return;
      item.cleanup();pending.delete(data.id);
      data.ok?item.resolve(data):item.reject(Error(data.error||'Не удалось построить CAD-деталь.'));
    };
    current.onerror=event=>{
      if(worker===current)stop(Error('Не удалось загрузить локальный CAD-движок: '+event.message));
    };
  }
  function calculate(input,signal){
    return new Promise((resolve,reject)=>{
      if(signal?.aborted){reject(signal.reason);return;}
      const id=++sequence;
      const abort=()=>{
        cleanup();pending.delete(id);reject(signal.reason);
        if(!pending.size)stop();
      };
      const timer=setTimeout(()=>stop(Error('CAD-расчёт превысил 30 секунд. Модель сохранена.')),30000);
      const cleanup=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);};
      pending.set(id,{resolve,reject,cleanup});
      signal?.addEventListener('abort',abort,{once:true});
      try{dispatch({id,...input});}
      catch(error){cleanup();pending.delete(id);reject(error);}
    });
  }
  async function rib(part,holeRadiusM,signal,{preserve=false}={}){
    if(!preserve&&Number(document.documentElement.dataset.grade)<8)throw Error('Точная CAD-геометрия доступна с 8 класса.');
    if(!preserve&&localStorage.getItem('vzlet_low_detail')==='1')
      throw Error('В режиме слабого компьютера сохранена лёгкая сетка. Выключите режим для точного CAD.');
    if(!part||!['rib-left','rib-right'].includes(part.catalogId)||part.type!=='sketch')
      throw Error('Выберите готовую нервюру.');
    const shape={...part,joint:null};
    V.partGeometry.validate([shape]);
    if(!Number.isFinite(holeRadiusM)||holeRadiusM<.0002||holeRadiusM>.02)
      throw Error('Радиус отверстия должен быть от 0,2 до 20 мм.');
    const signature=V.partGeometry.cadSignature(part,holeRadiusM);
    const result=await calculate({kind:'airfoil-rib',sketch:part.sketch,sizeM:part.size,holeRadiusM},signal);
    const cad={schema:1,kind:'airfoil-rib',holeRadiusM,signature,
      volumeM3:result.volumeM3,centroidM:result.centroidM,mesh:result.mesh};
    V.partGeometry.validate([{...shape,cad}]);
    return {cad,metrics:{startupMs:result.startupMs,brepMs:result.brepMs,meshMs:result.meshMs,
      wasmMemoryBytes:result.wasmMemoryBytes,triangles:result.mesh.triangles.length/3}};
  }
  function copyOperations(operations){
    const copyEdge=({curveType,lengthM,witnessM})=>({curveType,lengthM,witnessM:witnessM.map(({x,y,z})=>({x,y,z}))});
    return operations.map(operation=>{
      if(operation.kind==='split'||operation.kind==='symmetry'){
        const {kind,axis,atM,keep}=operation;
        return {kind,axis,atM,keep,...(operation.fragmentPointM&&{fragmentPointM:{...operation.fragmentPointM}})};
      }
      if(operation.kind==='drill'){
        const {kind,centerM,direction,radiusM,lengthM}=operation;
        return {kind,centerM:{...centerM},direction:{...direction},radiusM,lengthM};
      }
      if(operation.kind==='face-offset'){
        const {kind,pointM,normal,distanceM}=operation;
        return {kind,pointM:{...pointM},normal:{...normal},distanceM};
      }
      if(operation.kind==='edge-treatment'){
        const {kind,mode,sizeM,edge,chain}=operation;
        return {kind,mode,sizeM,edge:copyEdge(edge),...(chain?{chain:chain.map(copyEdge)}:{})};
      }
      if(operation.kind==='bore-resize'){
        const {kind,edge,diameterM}=operation;
        return {kind,edge:copyEdge(edge),diameterM};
      }
      const {kind,tool}=operation;
      if(!tool.body)return {kind,tool:{sizeM:{...tool.sizeM},centerM:{...tool.centerM}}};
      const {sourceId,sourceName,positionM,rotationRad,body}=tool;
      const base=body.brep?{brep:{text:body.brep.text,mirrored:body.brep.mirrored,
        ...(body.brep.scale===undefined?{}:{scale:body.brep.scale})},sizeM:{...body.sizeM}}:
        body.ellipse?{ellipse:{outerM:[...body.ellipse.outerM],...(body.ellipse.innerM&&{innerM:[...body.ellipse.innerM]})},
          thicknessM:body.thicknessM}:
        {profile:body.profile.map(([x,y])=>[x,y]),thicknessM:body.thicknessM};
      return {kind,tool:{sourceId,sourceName,positionM:{...positionM},rotationRad:{...rotationRad},
        body:{...base,
          holes:body.holes.map(({x,y,radiusM})=>({x,y,radiusM})),operations:copyOperations(body.operations)}}};
    });
  }
  function solidResult(part,holes,operations,result){
    const signature=V.partGeometry.solidSignature(part,holes,operations);
    const cad={schema:2,kind:'profile-solid',signature,holes,operations,
      volumeM3:result.volumeM3,centroidM:result.centroidM,inertiaM2:result.inertiaM2,mesh:result.mesh};
    if(result.section!=null)cad.section=result.section;
    return cad;
  }
  async function importStep(file,{id,position},signal){
    if(!file||!(/\.(?:step|stp)$/i.test(file.name)))throw Error('Выберите файл STEP (.step или .stp).');
    if(!file.size||file.size>512*1024)throw Error('Выберите непустой файл STEP размером до 512 КиБ.');
    signal?.throwIfAborted();
    const stepBytes=await file.arrayBuffer();
    const digest=root.crypto?.subtle&&await root.crypto.subtle.digest('SHA-256',stepBytes);
    const sourceSha256=digest?Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join(''):null;
    const result=await calculate({kind:'step-import',stepBytes},signal);
    signal?.throwIfAborted();
    const name=file.name.replace(/\.(?:step|stp)$/i,'').trim().slice(0,80)||'Импорт STEP';
    const part={id,type:'brep',name,size:result.sizeM,position:{...position},rotation:{x:0,y:0,z:0},
      material:'plastic',mass:null,color:'#668379',brep:{name:file.name.slice(0,255),sourceSha256,text:result.brepText,mirrored:false}};
    part.cad=solidResult(part,[],[],result);
    V.partGeometry.validate([part]);
    return part;
  }
  async function solid(part,holes,signal,operations=[]){
    return (await solidPreview(part,holes,signal,operations)).cad;
  }
  async function solidEdges(part,signal){
    const geometry=V.partGeometry,cad=geometry.activeCad(part);
    const input=geometry.solidInput(part,cad?.holes??[],cad?.operations??[]);
    const {edges}=await calculate({kind:'profile-edges',...input},signal);
    return edges;
  }
  async function solidEdgeContours(part,edge,signal){
    const geometry=V.partGeometry,cad=geometry.activeCad(part);
    const input=geometry.solidInput(part,cad?.holes??[],cad?.operations??[]);
    const {contours}=await calculate({kind:'profile-edge-contours',...input,edge},signal);
    return contours;
  }
  async function solidBoreInfo(part,edge,signal){
    const geometry=V.partGeometry,cad=geometry.activeCad(part);
    const input=geometry.solidInput(part,cad?.holes??[],cad?.operations??[]);
    const {bore}=await calculate({kind:'profile-bore-info',...input,edge},signal);
    return {bore};
  }
  async function splitPair(part,holes,signal,prefixOperations,{axis,atM}){
    signal?.throwIfAborted();
    const geometry=V.partGeometry;
    const savedHoles=holes.map(({x,y,radiusM})=>({x,y,radiusM}));
    const prefix=copyOperations(prefixOperations);
    const operations=keep=>[...prefix,{kind:'split',axis,atM,keep}];
    const input=geometry.solidInput(part,savedHoles,operations('negative'));
    const result=await calculate({kind:'profile-split-pair',...input,operations:prefix,plane:{axis,atM}},signal);
    signal?.throwIfAborted();
    if(result.cutSection?.axis!==axis || result.cutSection.atM!==atM || !result.cutSection.loops?.length)
      throw Error('Не удалось получить контуры на выбранной плоскости.');
    function cache(keep){
      const cad=solidResult(part,savedHoles.map(h=>({...h})),copyOperations(operations(keep)),result[keep]);
      geometry.solidInput({...part,cad},cad.holes,cad.operations);
      return cad;
    }
    return {negative:cache('negative'),positive:cache('positive'),cutSection:result.cutSection};
  }
  async function splitFragments(part,holes,signal,prefixOperations,{axis,atM},maxParts){
    signal?.throwIfAborted();
    if(!Number.isInteger(maxParts)||maxParts<2||maxParts>64)throw Error('Для разделения нужно место в дереве из 64 деталей.');
    const geometry=V.partGeometry,savedHoles=holes.map(({x,y,radiusM})=>({x,y,radiusM}));
    const prefix=copyOperations(prefixOperations),operation={kind:'split',axis,atM};
    const input=geometry.solidInput(part,savedHoles,[...prefix,{...operation,keep:'negative'}]);
    const result=await calculate({kind:'profile-split-fragments',...input,operations:prefix,plane:{axis,atM},maxParts},signal);
    signal?.throwIfAborted();
    if(result.cutSection?.axis!==axis||result.cutSection.atM!==atM||!result.cutSection.loops?.length)
      throw Error('Не удалось получить контуры на выбранной плоскости.');
    const shapes=result.fragments;
    if(!Array.isArray(shapes)||shapes.length>maxParts||!['negative','positive'].every(side=>shapes.some(s=>s?.keep===side)))
      throw Error('Не получены фрагменты по обе стороны плоскости.');
    const fragments=shapes.map(shape=>{
      const {keep,fragmentPointM}=shape;
      if(!['positive','negative'].includes(keep)||(shapes.filter(s=>s.keep===keep).length>1)!==!!fragmentPointM)
        throw Error('Не удалось опознать фрагмент точного тела.');
      const operations=[...prefix,{...operation,keep,...(fragmentPointM&&{fragmentPointM})}];
      const cad=solidResult(part,savedHoles.map(h=>({...h})),copyOperations(operations),shape);
      geometry.solidInput({...part,cad},cad.holes,cad.operations);
      return {keep,cad};
    });
    return {fragments,cutSection:result.cutSection};
  }
  async function solidPreview(part,holes,signal,operations,faceAnchors,previousEdgeTreatment,{cutSection=false,previousBoreResize}={}){
    const geometry=V.partGeometry;
    const input=geometry.solidInput(part,holes,operations);
    const savedHoles=holes.map(({x,y,radiusM})=>({x,y,radiusM}));
    const savedOperations=copyOperations(operations);
    const previous=previousEdgeTreatment?copyOperations([previousEdgeTreatment])[0]:undefined;
    if(previousBoreResize){
      const committed=part.cad?.operations?.at(-1);
      if(committed?.kind!=='bore-resize'||previousBoreResize.kind!=='bore-resize'||
        geometry.solidSignature(part,[],[committed])!==geometry.solidSignature(part,[],[previousBoreResize]))
        throw Error('Предыдущий диаметр отверстия не соответствует истории детали.');
    }
    const result=await calculate({kind:'profile-solid',...input,holes:savedHoles,operations:savedOperations,faceAnchors,
      previousEdgeTreatment:previous,...(previousBoreResize && {previousBoreResize:copyOperations([previousBoreResize])[0]}),
      ...(cutSection && {cutSection:true})},signal);
    if(cutSection && (!result.cutSection || result.cutSection.axis!==savedOperations.at(-1)?.axis ||
        result.cutSection.atM!==savedOperations.at(-1)?.atM || !result.cutSection.loops?.length))
      throw Error('Не удалось получить контуры на выбранной плоскости.');
    const cad=solidResult(part,savedHoles,savedOperations,result);
    geometry.solidInput({...part,cad},cad.holes,cad.operations);
    return {cad,movedAnchors:new Map((result.movedAnchors??[]).map(({id,pointM})=>[id,pointM])),
      ...(cutSection && {cutSection:result.cutSection})};
  }
  function cutContours(part){
    const cad=V.partGeometry.activeCad(part);
    if(cad?.kind==='profile-solid'){
      if(part.type==='brep'||cad.operations?.length){
        if(!cad.section)throw Error('Для этой геометрии нет замкнутого сечения для экспорта 1:1.');
        return {sectionZmm:cad.section.zM*1000,
          loops:cad.section.loops.map(loop=>loop.map(([x,y])=>[x*1000,y*1000]))};
      }
      const input=V.partGeometry.solidInput(part,cad.holes);
      return {outer:input.profile.map(([x,y])=>[x*1000,y*1000]),
        holes:input.holes.map(({x,y,radiusM})=>({center:[x*1000,y*1000],radius:radiusM*1000}))};
    }
    if(cad?.kind!=='airfoil-rib')throw Error('Сначала постройте точную CAD-нервюру.');
    const verts=cad.mesh.vertices,triangles=cad.mesh.triangles,vertices=[];
    for(let i=0;i<verts.length;i+=3)vertices.push({x:verts[i]*1000,y:verts[i+1]*1000,z:verts[i+2]*1000});
    const maxZ=Math.max(...vertices.map(p=>p.z)),edges=new Map(),points=new Map();
    const key=p=>Math.round(p.x*1000)+':'+Math.round(p.y*1000);
    for(let i=0;i<triangles.length;i+=3){
      const tri=[vertices[triangles[i]],vertices[triangles[i+1]],vertices[triangles[i+2]]];
      if(!tri.every(p=>Math.abs(p.z-maxZ)<.0001))continue;
      for(let j=0;j<3;j++){
        const a=tri[j],b=tri[(j+1)%3],ka=key(a),kb=key(b);
        if(ka===kb)continue;
        points.set(ka,a);points.set(kb,b);
        const edgeKey=ka<kb?ka+'|'+kb:kb+'|'+ka;
        const edge=edges.get(edgeKey);
        if(edge)edge.count++;
        else edges.set(edgeKey,{a:ka,b:kb,count:1});
      }
    }
    const adjacency=new Map();
    for(const edge of edges.values())if(edge.count===1){
      for(const [a,b] of [[edge.a,edge.b],[edge.b,edge.a]]){
        if(!adjacency.has(a))adjacency.set(a,[]);
        adjacency.get(a).push(b);
      }
    }
    if(!adjacency.size||[...adjacency.values()].some(neighbours=>neighbours.length!==2))
      throw Error('Нельзя получить замкнутый контур резки из CAD-тела.');
    const loops=[],seen=new Set();
    for(const start of adjacency.keys()){
      if(seen.has(start))continue;
      const loop=[];let current=start,previous=null;
      do{
        if(seen.has(current))throw Error('Контур CAD-детали пересекается.');
        seen.add(current);const p=points.get(current);loop.push([p.x,p.y]);
        const next=adjacency.get(current).find(neighbour=>neighbour!==previous);
        previous=current;current=next;
      }while(current!==start&&loop.length<=adjacency.size);
      if(current!==start||loop.length<8)throw Error('Контур CAD-детали незамкнут.');
      loops.push(loop);
    }
    if(loops.length!==2)throw Error('CAD-нервюра должна иметь внешний контур и одно отверстие.');
    const signedArea=loop=>loop.reduce((area,p,i)=>{
      const q=loop[(i+1)%loop.length];return area+p[0]*q[1]-q[0]*p[1];
    },0)/2;
    loops.sort((a,b)=>Math.abs(signedArea(b))-Math.abs(signedArea(a)));
    const hole=loops[1],center=[0,1].map(axis=>hole.reduce((sum,p)=>sum+p[axis],0)/hole.length);
    const radius=cad.holeRadiusM*1000;
    if(hole.some(p=>Math.abs(Math.hypot(p[0]-center[0],p[1]-center[1])-radius)>.15))
      throw Error('Вырез CAD-детали не соответствует круглому отверстию.');
    return {outer:loops[0],hole:{center,radius}};
  }
  function cutSheet(part){
    const maker=root.VZMaker;
    if(!maker)throw Error('Библиотека Maker.js не загружена.');
    const cut=cutContours(part),sheet={units:maker.unitType.Millimeter,models:{},paths:{}};
    if(cut.loops){
      const layer='SECTION_Z_'+cut.sectionZmm.toFixed(3).replace('.', '_')+'_MM';
      for(const [index,loop] of cut.loops.entries()){
        const model=new maker.models.ConnectTheDots(true,loop);
        model.layer=layer;
        sheet.models['loop'+(index+1)]=model;
      }
    }else{
      sheet.models.profile=new maker.models.ConnectTheDots(true,cut.outer);
      sheet.models.profile.layer=cut.hole?'CUT_RIB_OUTER':'CUT_PART_OUTER';
      for(const [index,hole] of (cut.hole?[cut.hole]:cut.holes).entries()){
        const path=new maker.paths.Circle(hole.center,hole.radius);
        path.layer=cut.hole?'CUT_RIB_HOLE':'CUT_PART_HOLE';
        sheet.paths['hole'+(index+1)]=path;
      }
    }
    const options={units:sheet.units,usePOLYLINE:true,pointMatchingDistance:.00001};
    return {cut,svg:maker.exporter.toSVG(sheet,{strokeWidth:'0.15mm'}),
      dxf:maker.exporter.toDXF(sheet,options)};
  }
  function downloadCut(part,format){
    if(format!=='svg'&&format!=='dxf')throw Error('Неизвестный формат CAD-чертежа.');
    const result=cutSheet(part);
    const position=result.cut.loops?'_сечение-Z'+result.cut.sectionZmm.toFixed(3)+'мм':'';
    downloadFile(part.name+position+'_1-1.'+format,result[format],format==='svg'?'image/svg+xml;charset=utf-8':'application/dxf');
    return result;
  }
  function printBytes(mesh,format){
    if(format==='stl')return V.printMesh.toSTL(mesh);
    if(format==='3mf')return V.printMesh.to3MF(mesh);
    throw Error('Неизвестный формат печати.');
  }
  function downloadPrintBytes(part,format,bytes){
    downloadFile(part.name+(format==='stl'?'-mm.stl':'.3mf'),bytes,'model/'+format);
  }
  function localPrintMesh(part){
    const zero={x:0,y:0,z:0};
    const mesh=V.partGeometry.mesh({...part,position:zero,rotation:zero});
    const triangles=[];
    for(const {v} of mesh.faces)for(let i=1;i<v.length-1;i++)triangles.push(v[0],v[i],v[i+1]);
    return {vertices:mesh.verts.flatMap(p=>[p.x,p.y,p.z]),triangles};
  }
  function partPrintBytes(part,format,signal){
    signal?.throwIfAborted();
    const cad=V.partGeometry.activeCad(part);
    if(cad?.kind!=='profile-solid')return printBytes(localPrintMesh(part),format);
    if(typeof Worker==='undefined')return printBytes(cad.mesh,format);
    const input=V.partGeometry.solidInput(part,cad.holes,cad.operations);
    return calculate({kind:'profile-solid',...input,exportPrint:true},signal).then(({mesh})=>{
      signal?.throwIfAborted();
      return printBytes(mesh,format);
    });
  }
  function downloadGearPart(part,format){
    if(!V.gearAssembly.isPart(part))throw Error('Выберите деталь шасси.');
    return downloadMeshPart(part,format);
  }
  function downloadMeshPart(part,format){
    downloadPrintBytes(part,format,printBytes(localPrintMesh(part),format));
  }
  function downloadPart(part,format,signal){
    const cad=part&&V.partGeometry.activeCad(part);
    if(cad?.kind!=='profile-solid')throw Error('Примените точное тело перед экспортом.');
    switch(format){
      case 'svg':
      case 'dxf':
        downloadCut(part,format);break;
      case 'stl':
      case '3mf': {
        const result=partPrintBytes(part,format,signal);
        const save=bytes=>{signal?.throwIfAborted();downloadPrintBytes(part,format,bytes);};
        return result instanceof Promise?result.then(save):save(result);
      }
      case 'step': {
        const input=V.partGeometry.solidInput(part,cad.holes,cad.operations);
        return calculate({kind:'profile-solid',...input,exportStep:true},signal).then(result=>{
          signal?.throwIfAborted();
          if(typeof result.stepText!=='string'||!result.stepText.startsWith('ISO-10303-21;'))
            throw Error('CAD-ядро не вернуло файл STEP.');
          downloadFile(part.name+'-local-mm.step',result.stepText,'model/step');
        });
      }
      default:
        throw Error('Неизвестный формат экспорта детали.');
    }
  }
  function downloadFile(name,body,type){
    const blob=new Blob([body],{type});
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    try{
      link.href=url;link.download=name.replace(/[\\/:*?"<>|]/g,'_');
      link.click();
    }finally{setTimeout(()=>URL.revokeObjectURL(url),2000)}
  }
  V.cadBridge={rib,solid,solidPreview,splitPair,splitFragments,solidEdges,solidEdgeContours,solidBoreInfo,importStep,stop,cutContours,cutSheet,downloadCut,partPrintBytes,downloadPart,downloadGearPart,downloadMeshPart};
})(globalThis);
