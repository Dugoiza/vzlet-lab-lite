(function(root){
  "use strict";
  const VZ=root.VZ,el=id=>document.getElementById(id),allFiles=new Map();
  const groups=[
    ["Управление",/aileron|elevator|rudder|flap|spoiler|slat|trim|quer.?ruder/i],
    ["Шасси",/wheel|gear|tire|tyre|brake|strut|roue|fahrwerk/i],
    ["Силовая установка",/engine|propel|spinner|turbine|exhaust|nacelle|motor|fanblade|prop[._-]/i],
    ["Кабина",/cockpit|canopy|window|glass|pilot|seat|panel|instrument|interior|door|vitre/i],
    ["Оперение",/tail|stab|fin([._\d-]|$)|empennage/i],
    ["Крыло",/wing|aile|fluegel/i],["Корпус",/body|fuse|nose|antenna|radome|skin/i]
  ];
  let records=[],generation=0,folderGeneration=0,session=null,selected=null,catalogRoot=null;
  const clean=p=>p.replace(/\\/g,"/").split("/").reduce((parts,segment)=>{
    if(segment==="..")parts.pop();else if(segment&&segment!==".")parts.push(segment);return parts;
  },[]).join("/");
  function clearScene(){
    generation++;
    if(!session)return;
    const s=session;session=null;s.abort.abort();s.observer?.disconnect();cancelAnimationFrame(s.frame);
    stopMotion(s);restoreXrayMaterials(s);restoreShell(s);s.highlightMaterial?.dispose();
    for(const material of s.materials){
      for(const value of Object.values(material))if(value?.isTexture){value.image?.close?.();value.dispose();}
      material.dispose();
    }
    for(const g of s.geometries)g.dispose();s.renderer?.dispose();s.renderer?.forceContextLoss();
    for(const url of s.urls)URL.revokeObjectURL(url);
  }
  function updateRecords(){
    const select=el("library-aircraft");select.replaceChildren();
    const query=el("library-search").value.trim().toLocaleLowerCase("ru-RU");
    for(const r of records.filter(x=>[x.name,x.repository].some(value=>value?.toLocaleLowerCase("ru-RU").includes(query)))){
      const option=new Option(r.name,r.id);select.append(option);
    }
    el("library-load").disabled=!select.options.length;
    if(selected&&[...select.options].some(o=>o.value===selected))select.value=selected;
    el("library-count").textContent=select.options.length+" из "+records.length;
  }
  const assetPath=path=>typeof path==="string"&&path.length < 300&&
    path.split("/").every(part=>part&&part!=="."&&part!==".."&&!/[\\:?#%]/.test(part));
  const checksumPattern=/^[\da-f]{64}$/;
  const axes=["x","y","z"];
  const emptyBounds=()=>axes.map(()=>[Infinity,-Infinity]);
  const boundsSize=bounds=>bounds.map(([min,max])=>max-min);
  const mergeBounds=(into,from)=>into.forEach((range,i)=>{
    range[0]=Math.min(range[0],from[i][0]);range[1]=Math.max(range[1],from[i][1]);
  });
  const formatMeasure=new Intl.NumberFormat("ru-RU",{maximumFractionDigits:3});
  const selectedNodes="__selected__";
  async function verifyBytes(bytes,expected,message){
    if(!expected||!root.crypto?.subtle)return;
    const actual=Array.from(new Uint8Array(await root.crypto.subtle.digest("SHA-256",bytes)),n=>n.toString(16).padStart(2,"0")).join("");
    if(actual!==expected)throw Error(message);
  }
  function download(bytes,name,type){
    const url=URL.createObjectURL(new Blob([bytes],{type}));
    const link=document.createElement("a");link.href=url;link.download=name;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
  }
  function downloadCsv(rows,name){
    const quote=value=>'"'+String(value??"").replaceAll('"','""').replace(/^[=+@\-\t\r]/,"'$&")+'"';
    download("\ufeff"+rows.map(row=>row.map(quote).join(";")).join("\r\n")+"\r\n",name,"text/csv;charset=utf-8");
  }
  function setRecords(data,hasAsset){
    if(data.version!==1||!Array.isArray(data.aircraft))throw Error("Формат hangar.json не поддерживается.");
    for(const r of data.aircraft){
      if(typeof r?.name!=="string"||!assetPath(r.model)||!hasAsset(r.model))continue;
      const {repo,commit,path}=r.sourceRepository||{};
      const repository=/^[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/.test(repo)&&/^[\da-f]{40}$/i.test(commit)&&assetPath(path)?repo:null;
      const archive=r.sourceArchive;
      const sourceArchive=repository&&assetPath(archive?.path)&&archive.path.startsWith("archives/")&&
        archive.path.endsWith(".zip")&&hasAsset(archive.path)&&checksumPattern.test(archive.sha256)&&
        Number.isSafeInteger(archive.bytes)&&archive.bytes>0?archive:null;
      records.push({id:String(records.length),name:r.name,model:r.model,scope:typeof r.scope==="string"?r.scope:"",
        license:typeof r.license==="string"?r.license:"",authors:Array.isArray(r.authors)?r.authors.filter(x=>typeof x==="string"):[],
        repository,commit,source:repository?"https://github.com/"+repo+"/blob/"+commit+"/"+path.split("/").map(encodeURIComponent).join("/"):null,
        licenseFile:assetPath(r.licenseFile)?r.licenseFile:null,
        sourceArchive,sha256:checksumPattern.test(r.sha256)?r.sha256:null});
    }
    records.sort((a,b)=>a.name.localeCompare(b.name,"ru"));
    if(!records.length)throw Error("В каталоге нет подготовленных GLB.");
  }
  function resetCatalog(){
    clearScene();records=[];selected=null;catalogRoot=null;allFiles.clear();
    el("library-layers").replaceChildren();el("library-count").textContent="";
    resetStudyControls();
    el("library-viewport").replaceChildren();
  }
  function resetStudyControls(){
    const study=el("library-mechanisms");study.replaceChildren();study.hidden=true;
    el("library-selection").hidden=true;
    el("library-project").hidden=true;
    el("library-project-error").textContent="";
    el("library-node-project-error").textContent="";
    el("library-explode-control").hidden=true;el("library-explode-measure-note").hidden=true;
    el("library-part-filter").hidden=true;el("library-part-query").oninput=null;
    el("library-step").replaceChildren();el("library-step").onchange=null;
    el("library-step").disabled=true;
    el("library-step-next").disabled=true;el("library-step-prev").disabled=true;
    el("library-step-next").onclick=null;el("library-step-prev").onclick=null;
    el("library-views").replaceChildren();
    el("library-source").hidden=true;
    el("library-measures").hidden=true;
    el("library-show-all").disabled=true;
  }
  async function loadInstalled(){
    const loadId=++folderGeneration;
    resetCatalog();updateRecords();
    el("library-status").textContent="Открывается установленный каталог…";
    try{
      const base=new URL("catalog-github/",location.href);
      const response=await fetch(new URL("hangar.json",base));
      if(!response.ok)throw Error("Установленный каталог недоступен.");
      const data=await response.json();
      if(loadId!==folderGeneration)return;
      setRecords(data,path=>/^(models\/.+\.glb|archives\/.+\.zip)$/i.test(path));
      catalogRoot=base;
      el("library-status").textContent="Моделей из Git-репозиториев: "+records.length+". Выберите самолёт.";
    }catch(error){
      if(loadId!==folderGeneration)return;
      el("library-status").textContent=error.message+" Можно открыть каталог из папки на устройстве.";
    }
    updateRecords();
  }
  async function chooseFolder(files){
    const loadId=++folderGeneration;resetCatalog();updateRecords();
    try{
      for(const file of files){
        const path=clean(file.webkitRelativePath||file.name);
        const key=path.includes("/")?path.substring(path.indexOf("/")+1):path;
        allFiles.set(key,file);
      }
      const index=allFiles.get("hangar.json");
      if(index){
        const data=JSON.parse(await index.text());if(loadId!==folderGeneration)return;
        setRecords(data,path=>allFiles.has(path));
      }else{
        for(const [key] of allFiles)if(/\.glb$/i.test(key))records.push({id:String(records.length),name:key.split("/").pop().replace(/\.glb$/i,""),model:key});
      }
      records.sort((a,b)=>a.name.localeCompare(b.name,"ru"));
      if(!records.length)throw Error("В этой папке нет подготовленных GLB. Выберите корневую папку распакованного комплекта.");
      el("library-status").textContent="Каталог открыт. Выберите самолёт.";
    }catch(error){el("library-status").textContent=error.message;}
    updateRecords();
  }
  function renderSource(record,base){
    const host=el("library-source");
    host.replaceChildren();
    host.hidden=!record.repository;
    if(host.hidden)return;
    const source=document.createElement("a");
    source.href=record.source;source.target="_blank";source.rel="noopener noreferrer";
    source.textContent=record.repository+" · "+record.commit.slice(0,10);
    const scope=document.createElement("span");
    scope.textContent=record.scope;
    host.append(source,scope);
    if(record.licenseFile&&(base||allFiles.has(record.licenseFile))){
      const license=document.createElement("a");
      license.textContent="Лицензия "+record.license;
      license.download=record.licenseFile.split("/").at(-1);
      if(base)license.href=new URL(record.licenseFile,base);
      else {
        license.href=URL.createObjectURL(allFiles.get(record.licenseFile));
        session.urls.push(license.href);
      }
      host.append(license);
    }
    const archive=record.sourceArchive;
    if(!archive)return;
    const button=document.createElement("button"),status=document.createElement("span"),s=session;
    button.type="button";button.textContent="Исходники ZIP · "+formatMeasure.format(archive.bytes/1048576)+" МБ";
    status.setAttribute("role","status");
    button.onclick=async()=>{
      button.disabled=true;status.textContent="Готовим исходники…";
      try{
        const file=base?await fetch(new URL(archive.path,base),{signal:s.abort.signal}):allFiles.get(archive.path);
        if(!file||(base&&!file.ok))throw Error("Архив исходников недоступен. Откройте установленную папку или повторите с подключением.");
        const bytes=await file.arrayBuffer();
        if(bytes.byteLength!==archive.bytes)throw Error("Размер архива отличается от каталога.");
        await verifyBytes(bytes,archive.sha256,"Контрольная сумма архива отличается от каталога.");
        if(session!==s)return;
        download(bytes,archive.path.split("/").at(-1),"application/zip");status.textContent="Архив готов.";
      }catch(error){if(session===s)status.textContent=error.message;}
      finally{if(session===s)button.disabled=false;}
    };
    host.append(button,status);
  }
  function renderNow(s){
    if(session!==s||!s.items)return;
    const w=s.canvas.parentElement.clientWidth,h=s.canvas.parentElement.clientHeight;
    if(w<2||h<2)return;
    const explode=VZ.libraryExplode,amount=s.explodeAmount;
    const {mid,radius,extents}=explode.frame(s.items,s.explodeVectors,amount)||s.focus||s;
    s.renderedExplode=amount;
    const cp=Math.cos(s.pitch),sp=Math.sin(s.pitch),cy=Math.cos(s.yaw),sy=Math.sin(s.yaw);
    const tanV=Math.tan(39*Math.PI/360),tanH=tanV*w/h;
    let fit=radius*.15;
    for(const p of extents){
      const x=p.x-mid.x,y=p.y-mid.y,z=p.z-mid.z,radial=x*cy+z*sy;
      const toward=cp*radial+sp*y;
      fit=Math.max(fit,toward+1.14*Math.max(Math.abs(x*sy-z*cy)/tanH,Math.abs(cp*y-sp*radial)/tanV));
    }
    const d=fit*s.zoom/3.4;
    if(s.renderer){
      s.camera.aspect=w/h;s.camera.near=Math.max(.0001,radius*.008);s.camera.far=Math.max(10,Math.max(radius*22,d+radius*3));s.camera.updateProjectionMatrix();
      s.camera.position.set(mid.x+d*cp*Math.cos(s.yaw),mid.y+d*Math.sin(s.pitch),mid.z+d*cp*Math.sin(s.yaw));
      s.camera.lookAt(mid.x,mid.y,mid.z);
      s.renderer.setSize(w,h,false);
      explode.withDisplayOffsets(s.scene,s.explodeVectors,amount,()=>{
        for(const [mesh,overlay] of s.highlightMeshes||[])overlay.matrixWorld.copy(mesh.matrixWorld);
        s.renderer.render(s.scene,s.camera);
      });
      return;
    }
    if(!s.cpu){
      const point=new s.T.Vector3(),verts=[],parts=[];
      for(const item of s.items){
        const faces=[],first=verts.length;
        for(const node of item.nodes){
          const g=node.geometry,position=g.attributes.position,offset=verts.length,idx=g.index;
          for(let j=0;j<position.count;j++){
            point.fromBufferAttribute(position,j).applyMatrix4(node.matrixWorld);
            verts.push({x:point.x,y:-point.z,z:point.y});
          }
          const mat=Array.isArray(node.material)?node.material[0]:node.material;
          const color="#"+(mat?.color?.getHexString()||"cbd9df");
          for(let j=0;j+2<(idx?.count||position.count);j+=3)
            faces.push({v:[0,1,2].map(k=>offset+(idx?idx.getX(j+k):j+k)),color,group:item.group});
        }
        parts.push({item,faces,first,end:verts.length});
      }
      s.cpu={verts,parts};
    }
    s.canvas.width=w;s.canvas.height=h;
    const ctx=s.canvas.getContext("2d");ctx.clearRect(0,0,w,h);
    const mesh={verts:explode.softwareVertices(s.cpu,s.explodeVectors,amount),faces:s.cpu.parts.filter(p=>p.item.visible).flatMap(p=>p.item===s.highlight?
      p.faces.map(face=>({...face,color:"#ed6e37"})):p.faces)};
    const center={x:mid.x,y:-mid.z,z:mid.y};
    const camera=VZ.render3d.makeCamera(Math.PI-s.yaw,s.pitch,d,center,39);
    s.cpuCamera={w,h,camera,verts:mesh.verts};
    if(mesh.faces.length)VZ.render3d.render(ctx,w,h,mesh,camera,{edges:false});
  }
  function draw(s){
    if(s.frame||session!==s)return;
    s.frame=requestAnimationFrame(()=>{s.frame=0;renderNow(s);});
  }
  function setVisible(part,visible){
    part.visible=visible;for(const mesh of part.nodes)mesh.layers.set(visible?0:1);
    part.input.checked=visible;
  }
  function measure(s,scope){
    s.measureScope=scope;
    if(s.highlight&&!s.highlight.visible)selectPart(s,null);
    const visible=s.items.filter(i=>i.visible),bounds=emptyBounds();
    for(const part of visible)mergeBounds(bounds,part.bounds);
    const values=visible.length?boundsSize(bounds):null;
    s.focus=null;
    if(values&&visible.length!==s.items.length){
      const [xs,ys,zs]=bounds,mid={x:(xs[0]+xs[1])/2,y:(ys[0]+ys[1])/2,z:(zs[0]+zs[1])/2};
      s.focus={mid,radius:Math.max(...values,.001)*.5,
        extents:xs.flatMap(x=>ys.flatMap(y=>zs.map(z=>({x,y,z}))))};
    }
    el("library-measure-values").replaceChildren(...axes.map((axis,i)=>{
      const cell=document.createElement("div"),label=document.createElement("dt"),value=document.createElement("dd");
      label.textContent="Ось "+axis.toUpperCase();value.textContent=values?formatMeasure.format(values[i])+" м":"—";
      cell.append(label,value);return cell;
    }));
    el("library-measure-scope").textContent=values?scope+" · по вершинам видимой сетки":"Все узлы скрыты";
    const csv=el("library-measure-csv");csv.disabled=!values;
    csv.onclick=()=>downloadCsv([["Модель","Область измерения","Репозиторий","Ревизия","X, м","Y, м","Z, м"],
      [s.record.name,scope,s.record.repository,s.record.commit,...values.map(n=>n.toFixed(6))]],"vzlet-dimensions.csv");
    el("library-measures").hidden=false;
  }
  function viewControls(s){
    const nav=el("library-views");
    nav.replaceChildren();const zoom=factor=>{s.zoom=Math.max(1.2,Math.min(9,s.zoom*factor));draw(s);};
    const button=(title,fn)=>{const b=document.createElement("button");b.type="button";b.textContent=title;b.onclick=fn;nav.append(b);};
    for(const [label,yaw,pitch] of [["Общий вид",.76,.27],["Сверху",0,Math.PI/2-.001],["Вдоль оси X",0,0],["Вдоль оси Z",Math.PI/2,0]])
      button(label,()=>{s.yaw=yaw;s.pitch=pitch;s.zoom=3.4;draw(s);});
    button("Приблизить",()=>zoom(.82));button("Отдалить",()=>zoom(1/.82));
  }
  function setExplode(s,amount){
    const range=el("library-explode-range"),button=el("library-explode-toggle"),percent=String(Math.round(amount*100));
    s.explodeAmount=amount;range.value=percent;
    range.setAttribute("aria-valuetext",amount?percent+" процентов":"Исходное расположение");
    el("library-explode-value").textContent=percent+"%";
    el("library-explode-measure-note").hidden=!amount;
    button.textContent=amount?"Свести":"Разнести";
    draw(s);
  }
  function restoreXrayMaterials(s){
    if(!s.xrayMaterials)return;
    for(const [mesh,original] of s.xrayMaterials){
      for(const mat of [].concat(mesh.material))mat?.dispose?.();
      mesh.material=original;
    }
    s.xrayMaterials=null;
  }
  function setXray(s,enabled){
    s.xrayEnabled=!!enabled;
    const btn=el("library-xray-toggle");
    if(btn)btn.setAttribute("aria-pressed",String(s.xrayEnabled));
    const shellParts=s.items.filter(part=>part.group==="Корпус"||part.group==="Крыло");
    if(!s.renderer){
      for(const part of shellParts)setVisible(part,!s.xrayEnabled);
      changedVisibility(s,"Рентген обшивки");
      return;
    }
    restoreXrayMaterials(s);
    if(s.xrayEnabled){
      restoreShell(s);
      s.xrayMaterials=new Map();
      const glaze=material=>{
        if(!material?.clone)return material;
        const copy=material.clone();
        copy.transparent=true;
        copy.opacity=Math.min(0.22,Number.isFinite(copy.opacity)?copy.opacity:1);
        copy.depthWrite=false;
        return copy;
      };
      for(const part of shellParts){
        for(const mesh of part.nodes){
          const original=mesh.material;
          s.xrayMaterials.set(mesh,original);
          mesh.material=Array.isArray(original)?original.map(glaze):glaze(original);
        }
      }
    }
    draw(s);
  }
  function explodeControls(s,study){
    const bounds=emptyBounds();
    for(const part of s.items)mergeBounds(bounds,part.bounds);
    s.explodeVectors=VZ.libraryExplode.layout(s.items,bounds,study);
    const host=el("library-explode-control"),range=el("library-explode-range"),button=el("library-explode-toggle");
    host.hidden=!s.explodeVectors.size;
    if(host && !el("library-xray-toggle")){
      const xBtn=document.createElement("button");
      xBtn.id="library-xray-toggle";
      xBtn.type="button";
      xBtn.setAttribute("aria-pressed","false");
      xBtn.textContent="Рентген обшивки";
      xBtn.title="Сделать обшивку полупрозрачной, чтобы рассмотреть внутренние узлы";
      host.appendChild(xBtn);
    }
    const xBtn=el("library-xray-toggle");
    if(xBtn){
      xBtn.setAttribute("aria-pressed","false");
      xBtn.onclick=()=>setXray(s,!s.xrayEnabled);
    }
    range.oninput=()=>setExplode(s,Number(range.value)/100);
    button.onclick=()=>setExplode(s,s.explodeAmount?0:.75);
    setExplode(s,0);
  }
  function layerUI(s){
    const parent=el("library-layers");parent.replaceChildren();
    const step=el("library-step");step.replaceChildren(new Option("Весь самолёт",""));
    const sections=[];
    for(const group of [...new Set(s.items.map(i=>i.group))].sort((a,b)=>(a==="Прочие узлы")-(b==="Прочие узлы")||a.localeCompare(b,"ru"))){
      const parts=s.items.filter(i=>i.group===group);
      const panel=document.createElement("details"),summary=document.createElement("summary");
      const rows=[];sections.push({panel,rows,open:false});
      summary.textContent=group+" · "+parts.length;panel.append(summary);
      step.add(new Option(group,group));
      for(const part of parts){
        const row=document.createElement("div"),input=document.createElement("input"),only=document.createElement("button");
        row.className="library-node";
        input.type="checkbox";input.checked=true;input.setAttribute("aria-label","Показывать "+part.label);
        only.type="button";only.textContent=part.label;only.title="Показать только "+part.label;
        only.onclick=()=>{restrict(s,[part],part.label);selectPart(s,part);};
        row.append(input,only);
        input.onchange=()=>{setVisible(part,input.checked);changedVisibility(s,"Выбранные узлы");};
        part.input=input;panel.append(row);
        rows.push({part,row});
      }
      parent.append(panel);
    }
    const selection=new Option("Выбранные узлы",selectedNodes);selection.disabled=true;step.add(selection);
    step.onchange=()=>{
      if(step.value===selectedNodes)return;
      for(const i of s.items)setVisible(i,!step.value||i.group===step.value);
      measure(s,step.value||"Весь самолёт");s.studyUI?.sync();draw(s);
    };
    step.disabled=false;
    el("library-step-prev").disabled=false;el("library-step-next").disabled=false;
    el("library-step-prev").onclick=()=>{step.selectedIndex=step.value===selectedNodes?0:Math.max(0,step.selectedIndex-1);step.onchange();};
    el("library-step-next").onclick=()=>{step.selectedIndex=step.value===selectedNodes?1:Math.min(step.options.length-2,step.selectedIndex+1);step.onchange();};
    el("library-show-all").disabled=false;
    el("library-show-all").onclick=()=>{step.selectedIndex=0;step.onchange();};
    const query=el("library-part-query"),matches=el("library-part-matches");
    let filtering=false;
    const normalize=value=>value.toLocaleLowerCase("ru-RU").replace(/[._-]/g," ").replace(/ё/g,"е");
    query.value="";matches.hidden=true;el("library-part-filter").hidden=false;
    query.oninput=()=>{
      const terms=normalize(query.value).trim().split(/\s+/).filter(Boolean),active=terms.length>0;
      let total=0;
      for(const section of sections){
        let count=0;
        for(const {part,row} of section.rows){
          const termsForPart=normalize([part.label,part.group,...(part.searchLabels||[])].join(" "));
          const visible=terms.every(term=>termsForPart.includes(term));
          row.hidden=!visible;if(visible)count++;
        }
        if(active&&!filtering)section.open=section.panel.open;
        section.panel.hidden=!count;
        if(active)section.panel.open=!!count;
        else if(filtering)section.panel.open=section.open;
        total+=count;
      }
      filtering=active;matches.hidden=!active;
      matches.textContent=total?`Найдено ${total} из ${s.items.length}`:"Узлы не найдены";
    };
    measure(s,"Весь самолёт");
  }
  function changedVisibility(s,scope){
    el("library-step").value=selectedNodes;measure(s,scope);s.studyUI?.sync();draw(s);
  }
  function selectPart(s,part){
    if(s.highlight===part)return;
    s.highlight=part;
    el("library-node-project-error").textContent="";
    const hud=el("library-selection");hud.hidden=!part;
    if(part){
      el("library-selection-name").textContent=part.label;
      el("library-selection-only").onclick=()=>restrict(s,[part],part.label);
      el("library-selection-clear").onclick=()=>{selectPart(s,null);s.canvas.focus({preventScroll:true});};
      const project=el("library-node-project");project.hidden=!s.training;
      project.onclick=()=>copyCatalogueProject(s,part);
    }
    for(const [,overlay] of s.highlightMeshes||[])overlay.removeFromParent();
    s.highlightMeshes=[];
    if(part&&s.renderer){
      s.highlightMaterial??=new s.T.MeshBasicMaterial({color:0xff6429,opacity:.53,transparent:true,depthWrite:false,
        polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,side:s.T.DoubleSide,toneMapped:false});
      for(const mesh of part.nodes){
        const overlay=new s.T.Mesh(mesh.geometry,s.highlightMaterial);
        overlay.matrixWorldAutoUpdate=false;overlay.renderOrder=1;s.scene.add(overlay);s.highlightMeshes.push([mesh,overlay]);
      }
    }
    draw(s);
  }
  function projectedPick(s,u,v){
    if(!s.cpu||!s.cpuCamera)return null;
    const {camera,w,h,verts}=s.cpuCamera,x=u*w,y=v*h;
    const points=verts.map(point=>VZ.render3d.project(camera,point,w,h));
    let part=null,nearest=0;
    for(const {item,faces} of s.cpu.parts){
      if(!item.visible)continue;
      for(const {v:indices} of faces){
        const [a,b,c]=indices.map(i=>points[i]);
        if(!a||!b||!c||x<Math.min(a.x,b.x,c.x)||x>Math.max(a.x,b.x,c.x)||y<Math.min(a.y,b.y,c.y)||y>Math.max(a.y,b.y,c.y))continue;
        const area=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);
        if(Math.abs(area)<1e-8)continue;
        const alpha=((b.y-c.y)*(x-c.x)+(c.x-b.x)*(y-c.y))/area;
        const beta=((c.y-a.y)*(x-c.x)+(a.x-c.x)*(y-c.y))/area,gamma=1-alpha-beta;
        if(Math.min(alpha,beta,gamma)<0)continue;
        const depth=alpha/a.d+beta/b.d+gamma/c.d;
        if(depth>nearest){nearest=depth;part=item;}
      }
    }
    return part;
  }
  function pickPart(s,event){
    const box=s.canvas.getBoundingClientRect(),u=(event.clientX-box.left)/box.width,v=(event.clientY-box.top)/box.height;
    if(u<0||u>1||v<0||v>1)return;
    if(!s.renderer){selectPart(s,projectedPick(s,u,v));return;}
    const ray=new s.T.Raycaster();ray.setFromCamera(new s.T.Vector2(u*2-1,1-v*2),s.camera);
    const hits=VZ.libraryExplode.withDisplayOffsets(s.scene,s.explodeVectors,s.renderedExplode,()=>
      ray.intersectObjects(s.items.filter(item=>item.visible).flatMap(item=>item.nodes),false));
    selectPart(s,hits.length?s.meshOwner.get(hits[0].object):null);
  }
  function restrict(s,items,scope){
    const visible=new Set(items);
    for(const part of s.items)setVisible(part,visible.has(part));
    changedVisibility(s,scope);
  }
  function worldVertices(s,item,visit,rest=false){
    const point=new s.T.Vector3();
    for(const mesh of item.nodes){
      const position=mesh.geometry.attributes.position;
      const matrix=rest?s.sourceMatrices.get(mesh):mesh.matrixWorld;
      for(let i=0;i<position.count;i++)visit(point.fromBufferAttribute(position,i).applyMatrix4(matrix));
    }
  }
  function refreshPose(s,items){
    for(const item of items){
      item.bounds=emptyBounds();
      worldVertices(s,item,p=>item.bounds.forEach((span,i)=>{
        span[0]=Math.min(span[0],p[axes[i]]);span[1]=Math.max(span[1],p[axes[i]]);
      }));
    }
    measure(s,s.measureScope);
  }
  function stopMotion(s){
    if(!s.motionFrame)return;
    cancelAnimationFrame(s.motionFrame);s.motionFrame=0;
    refreshPose(s,s.movingItems);s.movingItems=null;s.studyUI?.sync();
  }
  function move(s,controller,motion,value,animate){
    stopMotion(s);
    const from=controller.value(motion.id);
    if(!animate||!s.renderer||root.matchMedia("(prefers-reduced-motion: reduce)").matches||from===value){
      const items=controller.set(motion.id,value);
      if(!s.renderer)s.cpu=null;
      refreshPose(s,items);draw(s);return;
    }
    const start=performance.now();
    s.movingItems=motion.items;
    const frame=time=>{
      s.motionFrame=0;
      if(session!==s)return;
      const t=Math.min(1,Math.max(0,(time-start)/630));
      controller.set(motion.id,from+(value-from)*t*t*(3-2*t));draw(s);
      if(t<1)s.motionFrame=requestAnimationFrame(frame);
      else{refreshPose(s,s.movingItems);s.movingItems=null;s.studyUI?.sync();}
    };
    s.motionFrame=requestAnimationFrame(frame);
  }
  function restoreShell(s){
    if(!s.shellMaterials)return;
    for(const [mesh,original] of s.shellMaterials){
      for(const material of [].concat(mesh.material))material.dispose();
      mesh.material=original;
    }
    s.shellMaterials=null;
  }
  function toggleShell(s,group){
    if(!s.renderer){
      const hidden=group.items.every(part=>!part.visible);
      for(const item of group.items)setVisible(item,hidden);
      changedVisibility(s,"Выбранные узлы");return !hidden;
    }
    if(s.xrayEnabled)setXray(s,false);
    if(s.shellMaterials){restoreShell(s);draw(s);return false;}
    s.shellMaterials=new Map();
    const glaze=material=>{
      const copy=material.clone();copy.transparent=true;copy.opacity=Math.min(.25,copy.opacity);copy.depthWrite=false;
      return copy;
    };
    for(const part of group.items){
      for(const mesh of part.nodes){
        const original=mesh.material;s.shellMaterials.set(mesh,original);
        mesh.material=Array.isArray(original)?original.map(glaze):glaze(original);
      }
    }
    draw(s);return true;
  }
  function startTraining(model,selection){
    const ui=VZ.ui,state=ui.State,current=state.model;
    model.eduProjectId=VZ.edu.uid();
    ui.commitRevision(JSON.stringify(current),model,model.name,current.name);
    state.selection=selection;state.inspTab="geo";state.editor="cad";
    state.explode=0;state.viewMode="iso";state.userYaw=0;state.userPitch=0;state.view.dist=1;
    el("library-dialog").close();ui.go("builder",true);ui.toast("Учебный проект сохранён");
  }
  function copyCatalogueProject(s,part){
    if(session!==s)return;
    const status=el(part?"library-node-project-error":"library-project-error");
    status.textContent="";
    try{
      const selection=part?{label:part.label,visit:visit=>worldVertices(s,part,visit,true)}:null;
      const model=VZ.libraryTraining.fromCatalogue(s.record,s.sourceEnvelope,selection);
      startTraining(model,part?"custom-source-sketch":"wing");
    }catch(error){status.textContent=error.message;}
  }
  function bindCatalogueProject(s){
    const {record}=s;
    if(!record.repository||!record.sha256||!record.license)return;
    try{
      const {scale}=VZ.libraryTraining.catalogueDimensions(s.sourceEnvelope);
      s.training=true;
      el("library-project-caption").textContent="Габариты сетки в масштабе 1:"+scale+". Аэродинамика и конструкция учебные.";
      el("library-create-project").onclick=()=>copyCatalogueProject(s,null);
      el("library-project").hidden=false;
    }catch(error){el("library-project-error").textContent=error.message;}
  }
  function bindMotionStudy(s){
    const r=s.record,definition=VZ.libraryStudyData.find(entry=>entry.repository===r.repository&&entry.commit===r.commit&&entry.sha256===r.sha256);
    if(!definition)return;
    const controller=VZ.libraryMechanisms.create(s.T,s.scene,s.items,definition);
    if(!controller.motions.length)return;
    for(const entry of [...controller.groups,...controller.motions]){
      for(const part of entry.items)(part.searchLabels??=[]).push(entry.label);
    }
    const envelope=emptyBounds(),rest=new Map();
    for(const item of s.items)mergeBounds(envelope,item.bounds);
    for(const motion of controller.motions.filter(entry=>entry.kind==="access")){
      const points=[];
      for(const item of motion.items)worldVertices(s,item,p=>points.push({x:p.x,y:p.y,z:p.z}));
      rest.set(motion.id,points);
    }
    s.studyUI=VZ.libraryStudyUI.mount(el("library-mechanisms"),definition,controller,{
      translucent:!!s.renderer,stop:()=>stopMotion(s),pose:(motion,value,animate)=>move(s,controller,motion,value,animate),
      visibility:(items,show)=>{for(const item of items)setVisible(item,show);changedVisibility(s,"Выбранные узлы");},
      isolate:entry=>restrict(s,entry.items,entry.label),
      look:motion=>{s.yaw=(Math.sign(motion.acts.at(-1).pivot[2])||1)*1.12;s.pitch=.2;s.zoom=3.4;draw(s);},
      shell:group=>toggleShell(s,group),
      registry:rows=>downloadCsv(rows,"vzlet-aircraft-parts.csv"),
      reset:()=>{
        stopMotion(s);const items=controller.reset();restoreShell(s);setXray(s,false);s.cpu=null;
        s.yaw=.76;s.pitch=.27;s.zoom=3.4;selectPart(s,null);setExplode(s,0);
        refreshPose(s,items);el("library-show-all").click();
      },
      copy:motion=>{
        const next=VZ.libraryTraining.fromAccess(r,envelope,rest.get(motion.id),motion,definition.training);
        startTraining(next,"custom-study-access");
      }
    });
    return controller;
  }
  async function openModel(){
    const r=records.find(v=>v.id===el("library-aircraft").value);if(!r)return;
    clearScene();selected=r.id;const token=generation,T=root.VZField3D;
    const s={T,record:r,renderer:null,urls:[],materials:new Set(),geometries:new Set(),abort:new AbortController(),yaw:.76,pitch:.27,zoom:3.4,frame:0};
    session=s;el("library-status").textContent="Открывается "+r.name+"…";el("library-layers").replaceChildren();
    resetStudyControls();
    const host=el("library-viewport");host.replaceChildren();const canvas=document.createElement("canvas");s.canvas=canvas;
    canvas.tabIndex=0;canvas.setAttribute("aria-label","Выберите деталь нажатием. Поворот — перетаскиванием или стрелками.");host.append(canvas);
    try{
      const base=catalogRoot;
      const file=base?await fetch(new URL(r.model,base),{signal:s.abort.signal}):allFiles.get(r.model);
      if(base&&!file.ok)throw Error("Файл модели недоступен. Загрузите его из установленной папки.");
      const bytes=await file.arrayBuffer();
      await verifyBytes(bytes,r.sha256,"Контрольная сумма модели отличается от каталога.");
      if(token!==generation)return;
      const loader=new T.GLTFLoader();
      const dir=r.model.includes("/")?r.model.slice(0,r.model.lastIndexOf("/")+1):"";
      // Resolve textures only in the supplied folder. Bundled glTF images use blob URLs.
      loader.manager=new loader.manager.constructor();
      loader.manager.setURLModifier(url=>{
        if(/^(data:|blob:)/i.test(url))return url;
        const texture=allFiles.get(clean(dir+decodeURIComponent(url)));
        if(!texture)return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jvMcAAAAASUVORK5CYII=";
        const blob=URL.createObjectURL(texture);s.urls.push(blob);return blob;
      });
      const pack=await loader.parseAsync(bytes,"");if(token!==generation){pack.scene.traverse(n=>{n.geometry?.dispose();});return;}
      const scene=new T.Scene();s.scene=scene;scene.add(pack.scene);pack.scene.updateMatrixWorld(true);
      let xmin=Infinity,ymin=Infinity,zmin=Infinity,xmax=-Infinity,ymax=-Infinity,zmax=-Infinity;
      const p=new T.Vector3(),parts=new Map();s.items=[];s.extents=[];s.meshOwner=new WeakMap();
      s.sourceMatrices=new WeakMap();s.sourceEnvelope=emptyBounds();
      pack.scene.traverse(node=>{
        const g=node.geometry;if(!node.isMesh||!g?.attributes?.position)return;
        s.sourceMatrices.set(node,node.matrixWorld.clone());
        s.geometries.add(g);
        for(const m of [].concat(node.material||[]))s.materials.add(m);
        g.computeBoundingBox();
        const {min,max}=g.boundingBox;
        for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z]){
          p.set(x,y,z).applyMatrix4(node.matrixWorld);xmin=Math.min(xmin,p.x);xmax=Math.max(xmax,p.x);ymin=Math.min(ymin,p.y);ymax=Math.max(ymax,p.y);zmin=Math.min(zmin,p.z);zmax=Math.max(zmax,p.z);
        }
        let owner=node,group;
        while(owner.parent&&!Number.isInteger(pack.parser.associations.get(owner)?.nodes))owner=owner.parent;
        let current=owner;
        while(current){
          const name=current.userData?.sourceName||current.name||"";
          group=current.userData?.studyGroup||groups.find(entry=>entry[1].test(name))?.[0];
          if(group)break;current=current.parent;
        }
        if(!parts.has(owner)){
          const label=owner.userData?.sourceName||owner.name||node.name||"Геометрия "+(parts.size+1);
          const part={label,group:group||"Прочие узлы",nodes:[],visible:true,bounds:emptyBounds()};
          parts.set(owner,part);s.items.push(part);
        }
        const part=parts.get(owner),positions=g.attributes.position,stride=Math.max(1,Math.floor(positions.count/256));
        part.nodes.push(node);s.meshOwner.set(node,part);
        for(let i=0;i<positions.count;i++){
          p.fromBufferAttribute(positions,i).applyMatrix4(node.matrixWorld);
          if(i%stride===0)s.extents.push({x:p.x,y:p.y,z:p.z});
          for(let j=0;j<axes.length;j++){
            const span=part.bounds[j],v=p[axes[j]];
            if(v<span[0])span[0]=v;if(v>span[1])span[1]=v;
          }
        }
      });
      if(!s.items.length||!Number.isFinite(xmin))throw Error("В файле не найдены поверхности.");
      for(const part of s.items)mergeBounds(s.sourceEnvelope,part.bounds);
      s.mid={x:(xmin+xmax)/2,y:(ymin+ymax)/2,z:(zmin+zmax)/2};s.radius=Math.max(xmax-xmin,ymax-ymin,zmax-zmin,.001)*.5;
      try{s.renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});}catch{}
      if(s.renderer){
        s.renderer.setPixelRatio(Math.min(1.6,devicePixelRatio||1));
        s.camera=new T.PerspectiveCamera(39,1,.01,10000);scene.add(new T.HemisphereLight(0xffffff,0x888d98,2.25));
        const sun=new T.DirectionalLight(0xffffff,2.0);sun.position.set(-2,4,3);scene.add(sun);
      }else if(!canvas.getContext("2d")){s.canvas=canvas.cloneNode();canvas.replaceWith(s.canvas);}
      const c=s.canvas,options={signal:s.abort.signal};let drag=null;
      c.addEventListener("pointerdown",e=>{
        if(e.button!==0||drag)return;
        drag={id:e.pointerId,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,active:false};c.setPointerCapture(e.pointerId);
      },options);
      c.addEventListener("pointermove",e=>{
        if(drag?.id!==e.pointerId)return;
        drag.active ||= Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>5;
        if(!drag.active)return;
        s.yaw-=(e.clientX-drag.x)*.009;s.pitch=Math.max(-1.52,Math.min(1.52,s.pitch+(e.clientY-drag.y)*.009));
        drag.x=e.clientX;drag.y=e.clientY;draw(s);
      },options);c.addEventListener("lostpointercapture",()=>{drag=null;},options);
      c.addEventListener("pointerup",e=>{
        if(drag?.id!==e.pointerId)return;
        const picked=!drag.active&&Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<=5;
        drag=null;if(picked)pickPart(s,e);
      },options);
      c.addEventListener("wheel",e=>{e.preventDefault();s.zoom=Math.max(1.2,Math.min(8,s.zoom*Math.exp(.001*e.deltaY)));draw(s);},{...options,passive:false});
      c.addEventListener("keydown",e=>{const k=e.key;
        if(k==="Escape"&&s.highlight){e.preventDefault();selectPart(s,null);return;}
        if(!k.startsWith("Arrow"))return;e.preventDefault();
        if(k==="ArrowLeft")s.yaw-=.12;if(k==="ArrowRight")s.yaw+=.12;
        if(k==="ArrowUp")s.pitch=Math.min(1.52,s.pitch+.1);if(k==="ArrowDown")s.pitch=Math.max(-1.52,s.pitch-.1);draw(s);
      },options);
      s.observer=new ResizeObserver(()=>draw(s));s.observer.observe(host);layerUI(s);viewControls(s);
      explodeControls(s,bindMotionStudy(s));
      bindCatalogueProject(s);
      renderSource(r,base);
      el("library-status").textContent=[r.name,"Узлы · "+s.items.length,s.renderer?"3D с материалами":"Программный режим · цвета материалов",r.license,(r.authors||[]).join(", "),r.repository?null:r.scope].filter(Boolean).join(" · ");
    }catch(error){if(token===generation)el("library-status").textContent="Не удалось открыть модель. "+error.message;}
  }
  const canAutoLoadHttp=()=>typeof location!=="undefined"&&(location.protocol==="http:"||location.protocol==="https:");
  function open(){
    const dialog=el("library-dialog");if(!dialog)return;
    if(canAutoLoadHttp())el("library-installed").hidden=false;
    dialog.showModal();if(session)draw(session);
    if(!records.length&&!el("library-installed").hidden)loadInstalled();
  }
  async function openByQuery(query,options={}){
    const dialog=el("library-dialog");if(!dialog)return false;
    if(canAutoLoadHttp())el("library-installed").hidden=false;
    if(!dialog.open)dialog.showModal();
    if(!records.length&&!el("library-installed").hidden)await loadInstalled();
    if(!records.length){
      el("library-status").textContent="Для автономного просмотра выберите папку catalog-github кнопкой «Открыть папку».";
      return false;
    }
    const q=String(query||"").trim().toLocaleLowerCase("ru-RU");
    const hit=records.find(r=>
      r.name.toLocaleLowerCase("ru-RU").includes(q)||
      (r.repository&&r.repository.toLocaleLowerCase("ru-RU").includes(q))||
      (r.model&&r.model.toLocaleLowerCase("ru-RU").includes(q))
    );
    if(!hit){el("library-status").textContent="Этой модели нет в выбранной библиотеке.";return false;}
    selected=hit.id;
    el("library-search").value="";
    updateRecords();
    el("library-aircraft").value=hit.id;
    await openModel();
    if(session&&options.explode)setExplode(session,Number(options.explode)||0.65);
    if(session&&options.xray)setXray(session,true);
    return true;
  }
  async function openReference(reference){
    const dialog=el("library-dialog");
    if(!dialog.open)dialog.showModal();
    const match=()=>records.find(record=>record.repository===reference.repository&&
      record.commit===reference.commit&&record.sha256===reference.geometrySha256);
    if(!match()&&!el("library-installed").hidden)await loadInstalled();
    if(!dialog.open)return;
    const record=match();
    if(!record){el("library-status").textContent="Этой ревизии нет в открытом каталоге. Выберите папку с исходным комплектом.";return;}
    selected=record.id;el("library-search").value="";updateRecords();
    await openModel();
  }
  document.addEventListener("DOMContentLoaded",()=>{
    const nav=document.createElement("nav");nav.id="library-views";nav.className="library-nav";nav.setAttribute("aria-label","Ракурс и масштаб");el("library-viewport").closest(".library-study").before(nav);
    el("library-folder").onchange=e=>{nav.replaceChildren();chooseFolder([...e.target.files]);};el("library-search").oninput=updateRecords;
    el("library-installed").onclick=()=>{nav.replaceChildren();loadInstalled();};
    el("library-load").onclick=openModel;el("library-close").onclick=()=>el("library-dialog").close();
    el("library-dialog").addEventListener("close",()=>{if(session)stopMotion(session);});
  });
  VZ.library={open,openReference,openByQuery};
})(globalThis);
