(function(root){
  "use strict";
  const V=root.VZ, R=V.render3d, {U,F}=V.core;
  const axes=["x","y","z"];
  const tools=[
    ["box","Брусок","Размеры по трём осям"],
    ["cylinder","Цилиндр","Длина и два диаметра"],
    ["sphere","Шар","Три независимых диаметра"],
    ["sketch","Свой контур","Эскиз с толщиной"]
  ];
  const byId=id=>document.getElementById(id);
  const model=()=>V.ui.State.model;
  const selected=(m=model())=>{
    const part=m.parts?.find(p=>"custom-"+p.id===V.ui.State.selection);
    return part&&V.partGeometry.resolvedPart(part,m);
  };
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  const decimal=value=>Number(value.toFixed(3));
  const replace=part=>model().parts.map(old=>old.id===part.id?part:old);
  const samePlace=(candidate,other)=>{
    const a=V.partGeometry.resolvedPart(candidate,model()).position;
    const b=V.partGeometry.resolvedPart(other,model()).position;
    return Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<.006;
  };
  const occupiedMount=(part,oldId)=>part.mount&&model().parts.some(other=>
    other.id!==oldId&&other.catalogId===part.catalogId&&other.mount?.surface===part.mount.surface&&
    Math.abs(other.mount.station-part.mount.station)<.015);
  const presetSlots=id=>id==="frame"?[.42,.2,.6,.8]:
    (id==="rib-left"||id==="rib-right")?[.35,.18,.52,.69,.86]:
      V.equipmentPassports.get(id)?.kind==="servo"?[.55,.65,.75,.85,.95]:
        V.gearAssembly.spec(id)?[.45,.3,.6,.75]:null;
  const presetSurface=id=>id==="rib-left"?"wingL":id==="rib-right"?"wingR":"fuselage";
  const nextPresetStation=(id,parts=model().parts||[])=>{
    const slots=presetSlots(id);
    if(!slots)return null;
    const surface=presetSurface(id);
    return slots.find(value=>!parts.some(p=>p.catalogId===id&&p.mount?.surface===surface&&Math.abs(p.mount.station-value)<.035));
  };
  let drag=null, direct=null, placement=null, facePick=null, projection=null, raf=0, savedCamera=null, showMassCenter=false, previousSelection="wing";
  let mountJob=null;
  let stepImport=null;

  function cancelStepImport(){
    stepImport?.abort();
    stepImport=null;
  }

  function bindStepImport(host){
    const picker=host.querySelector("[data-studio-step-file]");
    const choose=host.querySelector("[data-studio-step-import]");
    const cancel=host.querySelector("[data-studio-step-cancel]");
    const status=host.querySelector("[data-studio-step-status]");
    const available=()=>picker.isConnected&&V.ui.State.screen==="builder"&&(V.ui.State.unlockAll||V.ui.State.grade>=8)&&
      V.ui.State.selection==="new-part"&&V.ui.State.editor==="cad";
    choose.onclick=()=>{
      if(!available())return;
      if(model().parts.length>=64){status.textContent="В модели уже 64 собственные детали.";return;}
      picker.click();
    };
    cancel.onclick=()=>{
      cancelStepImport();
      cancel.hidden=true;
      status.textContent="Импорт отменён.";
      choose.focus();
    };
    picker.onchange=async()=>{
      const file=picker.files[0];
      picker.value="";
      if(!file||!available())return;
      cancelStepImport();
      const base=model();
      if(base.parts.length>=64){status.textContent="В модели уже 64 собственные детали.";return;}
      const initial=JSON.stringify(base);
      const job=stepImport=new AbortController();
      cancel.hidden=false;
      status.textContent="Читаем «"+file.name+"» в локальном CAD-ядре…";
      try{
        const {id,position}=V.customParts.sample("box",base.parts.length);
        const part=await V.cadBridge.importStep(file,{id,position},job.signal);
        if(job.signal.aborted||!available())return;
        if(base!==model()||JSON.stringify(model())!==initial)throw Error("Проект изменился. Выберите файл ещё раз.");
        status.textContent="Сохраняем деталь в проекте…";
        const saved=await V.ui.applyAssembly(base,{...base,parts:[...base.parts,part]},"custom-"+part.id,job.signal);
        if(!saved){if(!job.signal.aborted)status.textContent="Импорт отменён.";return;}
        stepImport=null;
        V.ui.renderAll();
        byId("studio-part").focus({preventScroll:true});
        V.ui.toast("Деталь из STEP сохранена в проекте.");
      }catch(error){
        if(!job.signal.aborted&&available())status.textContent=error.name==="QuotaExceededError"?
          "Браузеру не хватило места для сохранения детали. Попробуйте STEP меньшего размера.":error.message;
      }finally{
        if(stepImport===job){stepImport=null;cancel.hidden=true;}
      }
    };
  }

  function save(part,next){
    if(part && JSON.stringify(part)===JSON.stringify(selected()))return;
    V.customParts.writeParts(next,part?.id);
    V.ui.renderTree();
    V.ui.drawBuilder();
  }
  async function finishMountedEdit(original,next,base){
    const prior=V.partGeometry.activeCad(original);
    if(prior?.kind==="airfoil-rib"&&!V.partGeometry.activeCad(next)){
      mountJob?.abort();
      const job=mountJob=new AbortController();
      const host=byId("insp-body");
      try{
        notify(host,"Перестраиваем нервюру, отверстие сохранится…");
        const {cad}=await V.cadBridge.rib(next,prior.holeRadiusM,job.signal,{preserve:true});
        if(job.signal.aborted||base!==model()||V.ui.State.screen!=="builder"||selected()?.id!==original.id)return false;
        next={...next,cad};
      }catch(error){
        if(!job.signal.aborted){notify(host,error.message);V.ui.drawBuilder();}
        return false;
      }finally{if(mountJob===job)mountJob=null;}
    }
    if(base!==model())return false;
    try{save(next,replace(next));return true;}
    catch(error){notify(byId("insp-body"),error.message);V.ui.drawBuilder();return false;}
  }

  function chooseShape(type){
    try{
      const parts=model().parts || [];
      if(parts.length>=64)throw Error("В модели уже 64 собственные детали.");
      if(type==="sketch"){
        V.partContour.open();
        return;
      }
      const part=V.customParts.sample(type,parts.length);
      savedCamera=null;
      save(part,[...parts,part]);
      V.ui.renderInspector();
      byId("studio-part").focus({preventScroll:true});
    }catch(error){byId("studio-part-status").textContent=error.message;}
  }

  function choosePreset(catalogId){
    try{
      if(model().prop.passportId&&V.drivePassports.isAlternative({catalogId}))
        throw Error("Откройте «Мотор и винт» и выберите ручную настройку перед установкой учебного привода или отдельного винта.");
      const parts=model().parts||[];
      const slots=presetSlots(catalogId);
      const installed=parts.filter(p=>p.catalogId===catalogId);
      if(!slots&&installed.length){
        V.ui.State.selection="custom-"+installed[0].id;
        V.ui.renderTree();V.ui.renderInspector();V.ui.drawBuilder();
        V.ui.toast("Эта деталь уже установлена · выбрана на модели");
        return;
      }
      if(parts.length>=64)throw Error("В модели уже 64 детали.");
      const station=nextPresetStation(catalogId,parts)??(slots?.[0]);
      const part=V.partGeometry.preset(catalogId,model(),V.customParts.sample("box").id,station);
      const cam=V.studio.camera();
      if(!cam)throw Error("Сначала откройте модель самолёта.");
      placement={base:part,draft:part,model:model(),cam,locked:false};
      byId("scr-builder").classList.add("placing-part");
      byId("studio-place-banner").hidden=false;
      byId("studio-place-name").textContent=part.name;
      byId("studio-place-hint").textContent="Перетащите на модель или коснитесь места установки";
      byId("builder-canvas").focus({preventScroll:true});
      V.ui.drawBuilder();
    }catch(error){byId("studio-part-status").textContent=error.message;}
  }

  function cancelPlacement(){
    if(!placement)return;
    placement=null;byId("scr-builder").classList.remove("placing-part");
    byId("studio-place-banner").hidden=true;
    V.ui.drawBuilder();
  }
  function insideCanvas(clientX,clientY){
    const r=byId("builder-canvas").getBoundingClientRect();
    return clientX>=r.left&&clientX<=r.right&&clientY>=r.top&&clientY<=r.bottom;
  }
  function movePlacement(clientX,clientY){
    if(!placement||placement.model!==model()||!insideCanvas(clientX,clientY))return false;
    const canvas=byId("builder-canvas"),rect=canvas.getBoundingClientRect();
    const mode=V.ui.State.viewMode||"iso",axis=mode==="side"?"y":mode==="front"?"x":"z";
    const point=R.unprojectToPlane(placement.cam,clientX-rect.left,clientY-rect.top,rect.width,rect.height,axis,placement.base.position[axis]);
    if(!point){byId("studio-place-hint").textContent="Выберите другой ракурс для этой точки";return false;}
    for(const coordinate of axes)point[coordinate]=clamp(point[coordinate],-3,3);
    const base=placement.base,item=V.partGeometry.catalog.find(entry=>entry.id===base.catalogId);
    let draft={...base,mount:null,position:point},attached=false;
    if(item?.kind==="rib"&&base.mount){
      const wing=V.core.wingGeometry(model()),panel=base.mount.surface==="wingL"?wing.left:wing.right;
      const sign=base.mount.surface==="wingL"?-1:1;
      if(panel?.reach>0&&Math.sign(point.y)===sign){
        const station=clamp(Math.abs(point.y)/panel.reach,.05,.95);
        const candidate=V.partGeometry.preset(base.catalogId,model(),base.id,station);
        if(Math.hypot(point.x-candidate.position.x,point.y-candidate.position.y)<Math.max(.07,candidate.size.x*.7)&&
          !model().parts.some(other=>other.catalogId===base.catalogId&&Math.abs(other.mount?.station-station)<.015)){
          draft=candidate;attached=true;
        }
      }
    }else if(base.mount){
      const f=(rect.height/2)/Math.tan(placement.cam.fov*Math.PI/360);
      const maxDistance=clamp(20*placement.cam.dist/f,.012,.06);
      const snapped=V.partGeometry.snap(draft,model(),maxDistance,[base.mount.surface]);
      if(snapped!==draft&&!model().parts.some(other=>samePlace(snapped,other))){draft=snapped;attached=true;}
    }
    placement.draft=draft;placement.locked=attached;
    byId("studio-place-hint").textContent=attached?"Точка крепления найдена · нажмите для установки":"Свободное положение · нажмите для установки";
    V.ui.drawBuilder();
    return true;
  }
  function commitPlacement(clientX,clientY){
    if(!placement||(Number.isFinite(clientX)&&Number.isFinite(clientY)&&!movePlacement(clientX,clientY)))return false;
    const {draft,cam}=placement,canvas=byId("builder-canvas"),state=V.ui.State;
    placement=null;byId("scr-builder").classList.remove("placing-part");
    byId("studio-place-banner").hidden=true;
    savedCamera={cam,selection:"custom-"+draft.id,mode:state.viewMode,yaw:state.userYaw,pitch:state.userPitch,
      zoom:state.view.dist,explode:state.explode,width:canvas.clientWidth,height:canvas.clientHeight};
    save(draft,[...model().parts,draft]);
    V.ui.renderInspector();
    V.ui.toast(draft.mount?"Деталь закреплена на самолёте":"Деталь размещена вручную · положение сохранено");
    return true;
  }
  function beginDirectMove(clientX,clientY,pointerType){
    if(placement||drag||direct||V.ui.State.editor==="assembly")return false;
    const part=selected(),cam=V.studio.camera(),canvas=byId("builder-canvas");
    if(!part||!cam)return false;
    const rect=canvas.getBoundingClientRect(),center=R.project(cam,part.position,rect.width,rect.height);
    if(!center||Math.hypot(clientX-rect.left-center.x,clientY-rect.top-center.y)>(pointerType==="touch"?40:28))return false;
    const mode=V.ui.State.viewMode||"iso",axis=mode==="side"?"y":mode==="front"?"x":"z";
    const start=R.unprojectToPlane(cam,clientX-rect.left,clientY-rect.top,rect.width,rect.height,axis,part.position[axis]);
    if(!start)return false;
    direct={part,cam,model:model(),axis,start,draft:null};
    return true;
  }
  function moveDirect(clientX,clientY){
    if(!direct||direct.model!==model())return false;
    const rect=byId("builder-canvas").getBoundingClientRect(),{cam,part,axis,start}=direct;
    const point=R.unprojectToPlane(cam,clientX-rect.left,clientY-rect.top,rect.width,rect.height,axis,part.position[axis]);
    if(!point)return false;
    const position={};for(const coordinate of axes)position[coordinate]=clamp(part.position[coordinate]+point[coordinate]-start[coordinate],-3,3);
    if(Math.hypot(...axes.map(a=>position[a]-part.position[a]))<.001&&!direct.draft)return false;
    direct.draft=part.mount?V.partGeometry.retargetMount(part,model(),position):
      {...part,joint:null,position};
    if(!raf)raf=requestAnimationFrame(()=>{raf=0;V.ui.drawBuilder();});
    return true;
  }
  async function finishDirectMove(cancel=false){
    if(!direct)return;
    const {part,draft,cam,model:base}=direct;direct=null;
    cancelAnimationFrame(raf);raf=0;
    if(cancel||!draft||base!==model()){V.ui.drawBuilder();return;}
    const state=V.ui.State,canvas=byId("builder-canvas");
    savedCamera={cam,selection:state.selection,mode:state.viewMode,yaw:state.userYaw,pitch:state.userPitch,
      zoom:state.view.dist,explode:state.explode,width:canvas.clientWidth,height:canvas.clientHeight};
    const target=part.mount||part.joint?draft:V.partGeometry.snap(draft,base,.025);
    let next=target!==draft&&!base.parts.some(other=>other.id!==part.id&&samePlace(target,other))?target:draft;
    if(part.joint)next=V.partGeometry.jointFromWorld({...next,joint:null},base,part.joint.parentId,part.joint.anchor);
    if(occupiedMount(next,part.id)){
      V.ui.drawBuilder();V.ui.toast("На этой точке уже установлена такая деталь.");return;
    }
    if(!await finishMountedEdit(part,next,base))return;
    V.ui.renderInspector();
    V.ui.toast(next.mount?"Деталь закреплена":"Ручное положение детали сохранено");
  }
  function stopFacePick(focus=false){
    if(!facePick)return;
    const {button,edge}=facePick;
    facePick=null;
    byId("studio-support-banner").hidden=true;
    byId("studio-support-cursor").hidden=true;
    byId("scr-builder").classList.remove("picking-support");
    if(focus&&button.isConnected)button.focus();
    if(edge&&V.ui.State.screen==="builder")V.ui.drawBuilder();
  }
  function startFacePick(button,onFace,edge=false){
    const part=selected();
    if(!part)return;
    if(facePick){stopFacePick(true);return;}
    if(V.ui.State.explode)byId("explode-toggle").click();
    const canvas=byId("builder-canvas");
    facePick={id:part.id,base:model(),button,onFace,edge,edgeZoom:edge?1:null,x:canvas.clientWidth/2,y:canvas.clientHeight/2};
    byId("studio-support-banner").hidden=false;
    byId("studio-edge-focus").hidden=!edge;
    byId("studio-edge-focus").setAttribute("aria-pressed",String(edge));
    const bore=button.hasAttribute("data-solid-bore-select");
    byId("studio-support-title").textContent=bore?"Выберите кромку сквозного отверстия":edge?"Выберите ребро":onFace?"Выберите плоскую грань":"Выберите опорную грань";
    byId("studio-support-hint").textContent=bore?"Нажмите круглую кромку или наведите курсор стрелками и нажмите Enter.":edge?"Нажмите подсвеченное ребро. Для клавиатуры — стрелки и Enter.":onFace?"Выберите грань детали «"+part.name+"» мышью, касанием или стрелками и Enter.":
      "Нажмите грань другой детали или выберите её стрелками и Enter. Положение «"+part.name+"» сохранится.";
    byId("scr-builder").classList.add("picking-support");
    canvas.scrollIntoView({block:"nearest"});canvas.focus({preventScroll:true});
    if(edge)V.ui.drawBuilder();
  }
  function supportKey(event){
    if(!facePick)return false;
    const directions={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
    const direction=directions[event.key];
    if(event.key==="Enter"||event.key===" "){
      event.preventDefault();
      pickSupport(facePick.x,facePick.y);
    }else if(direction){
      event.preventDefault();
      const canvas=byId("builder-canvas"),step=event.shiftKey?3:15;
      facePick.x=clamp(facePick.x+direction[0]*step,0,canvas.clientWidth);
      facePick.y=clamp(facePick.y+direction[1]*step,0,canvas.clientHeight);
      const cursor=byId("studio-support-cursor");
      cursor.hidden=false;
      cursor.style.left=facePick.x+"px";cursor.style.top=facePick.y+"px";
    }
    return true;
  }
  function pickSupport(x,y,pointerType){
    if(!facePick?.edge)return selectFace(V.studio.pick(x,y,true),pointerType);
    const {id,base,onFace}=facePick;
    if(base!==model()||selected()?.id!==id){stopFacePick();return true;}
    const candidate=V.studio.pickEdge(x,y,pointerType==="touch"?16:10);
    if(!candidate){
      byId("studio-support-hint").textContent=facePick.button.hasAttribute("data-solid-bore-select")?
        "Выберите видимую круглую кромку или поверните деталь.":"Нажмите видимое ребро или поверните деталь.";
      return true;
    }
    stopFacePick();onFace(candidate,pointerType);
    return true;
  }
  function selectFace(hit,pointerType){
    if(!facePick)return false;
    const {id,base,onFace}=facePick,part=selected();
    if(base!==model()||part?.id!==id){stopFacePick();return true;}
    const status=byId("studio-support-hint");
    try{
      if(onFace){
        if(hit?.part!=="custom-"+id)throw Error("Выберите грань выделенной детали.");
        const face=V.partGeometry.localFace(part,base,hit.point,hit.normal);
        stopFacePick();onFace(face,pointerType);
        return true;
      }
      if(!hit?.part?.startsWith("custom-"))throw Error("Выберите грань детали из сборки.");
      const joined=V.partGeometry.joinFace(part,base,hit.part.slice(7),hit.point,hit.normal);
      save(joined,replace(joined));
      stopFacePick();
      V.ui.renderInspector();
      byId("studio-part").focus({preventScroll:true});
      V.ui.toast("Грань закреплена.");
    }catch(error){status.textContent=error.message;}
    return true;
  }

  function fieldset(key,label,min,max,grade=6,readOnly=false){
    return '<fieldset data-min-grade="'+grade+'"><legend>'+label+'</legend><div class="studio-vector">'+axes.map(axis=>{
      const upper=axis.toUpperCase();
      return '<label><span>'+upper+'</span><input type="number" step="any" required min="'+min+'" max="'+max+'" '+(readOnly?'readonly ':'')+'data-studio-part="'+key+'-'+axis+'" aria-label="'+label+' '+upper+'"></label>';
    }).join("")+'</div></fieldset>';
  }

  function sync(host,part){
    const data=V.partGeometry.properties(part);
    V.equipmentUI.syncFit(host,part,model());
    V.wiringUI.sync(host,part,model());
    const fit=V.partGeometry.motorMountFit(part,model());
    if(fit){
      const status=host.querySelector(".studio-part-mount");
      status.dataset.conflict=String(!fit.ok);status.textContent=fit.text;
    }
    for(const input of host.querySelectorAll("[data-studio-part]")){
      const key=input.dataset.studioPart;
      if(key.includes("-")){
        const [prop,axis]=key.split("-");
        input.value=decimal((prop==="rotation"?U.deg:U.mm)(part[prop][axis]));
      }else if(key==="mass"){
        input.disabled=part.mass===null;
        input.value=decimal(U.g(data.mass));
      }else if(key==="weigh"){
        input.checked=part.mass!==null;
        input.disabled=part.material==="custom";
      }else if(key==="gearDiameterMm"){
        input.value=decimal(U.mm(part.size.x));
      }else if(key==="gearBoreMm"){
        input.value=decimal(U.mm(V.gearAssembly.bore(part)));
      }else{input.value=part[key];}
    }
    host.querySelector(".studio-part-measure").textContent=F.d2(U.g(data.mass))+" г · "+F.d2(data.volume*1e6)+" см³";
    const turn=host.querySelector(".studio-turn-value");
    if(turn)turn.textContent=Math.round(U.deg(part.rotation.z))+"°";
    host.querySelector("[data-studio-mirror]").disabled=Math.abs(part.position.y)<.001;
    const assembly=V.core.massProps(preview(model()));
    host.querySelector(".studio-part-cg").textContent=[assembly.cgX,assembly.cgY,assembly.cgZ].map(n=>F.d1(U.mm(n))).join(" / ")+" мм";
  }

  function notify(host,message){
    const status=host.querySelector("#studio-part-status");
    if(status)status.textContent=message;
  }

  function bindCatalogueSearch(host){
    const input=host.querySelector("[data-studio-part-search]"),status=host.querySelector("[data-studio-search-status]");
    const normalize=text=>String(text).normalize("NFKC").toLocaleLowerCase("ru-RU").replaceAll("ё","е").replace(/[^\p{L}\p{N}]+/gu," ").trim();
    const items=new Map(V.partGeometry.catalog.map(item=>{
      const passport=V.equipmentPassports.get(item.id);
      const words=passport?[passport.role,passport.sku,...passport.sizeMm,passport.massG+" г",
        passport.capacityMah?passport.capacityMah+" мА·ч "+passport.capacityMah+" mAh":"",passport.cells?passport.cells+"S":"",
        passport.continuousA?passport.continuousA+"A "+passport.continuousA+"А "+passport.continuousA+" А":"",passport.connector??"",passport.protocol??""]:[];
      const hardware=V.gearRetainers.profile(item.id);
      if(hardware)words.push(hardware.sku,hardware.standard,...Object.values(hardware.size).map(n=>n*1000),hardware.bore*1000,hardware.screw??"");
      return [item.id,normalize([item.name,item.category,...words].join(" "))];
    }));
    input.oninput=()=>{
      const terms=normalize(input.value).split(" ").filter(Boolean);
      let count=0;
      for(const group of host.querySelectorAll(".studio-part-group")){
        let shown=0;
        for(const b of group.querySelectorAll("[data-studio-preset]")){
          const gated=!V.ui.State.unlockAll&&Number(b.dataset.minGrade)>V.ui.State.grade;
          b.hidden=gated||!terms.every(term=>items.get(b.dataset.studioPreset).includes(term));
          if(!b.hidden)shown++;
        }
        group.hidden=!shown;count+=shown;
      }
      status.textContent=terms.length?(count?"Найдено деталей: "+count:"Детали не найдены. Попробуйте название, тип или размер."):"";
    };
  }

  function render(host,part){
    if(part)part=V.partGeometry.resolvedPart(part,model());
    if(!part){
      const groups=new Map();
      for(const item of V.partGeometry.catalog){
        if(!groups.has(item.category))groups.set(item.category,[]);
        groups.get(item.category).push(item);
      }
      const paletteItem=item=>{
        const installed=(model().parts||[]).some(p=>p.catalogId===item.id);
        const slots=presetSlots(item.id);
        const station=nextPresetStation(item.id);
        const full=!!slots&&!Number.isFinite(station);
        const place=presetSurface(item.id)==="fuselage"?"корпуса":"крыла";
        const detail=full?"Выберите место на модели":slots?
          (installed?"Добавить ещё · ":"Установить · ")+Math.round(station*100)+"% "+place:
          installed?"Установлено · выбрать на модели":"Установить на самолёт";
        const passport=V.equipmentPassports.get(item.id),caption=passport?passport.role+" · "+passport.massG+" г · "+detail:detail;
        return '<button type="button" data-studio-preset="'+item.id+'" data-min-grade="'+item.grade+'" title="'+item.name+'"><span class="studio-drag-handle" title="Перетащить на модель">'+V.lucide.svg('grip-vertical', 17)+'</span><span><strong>'+item.name+'</strong><small>'+caption+'</small></span><b aria-hidden="true">'+V.lucide.svg("chevron-right", 14)+'</b></button>';
      };
      host.innerHTML='<div class="studio-part-library" aria-label="Готовые авиационные детали">'+
        '<button type="button" class="studio-library-back" data-studio-back>'+V.lucide.svg("arrow-left", 14)+' К самолёту</button><h3>Добавить деталь</h3>'+
        '<p class="studio-part-library-intro">Перетащите деталь на модель или выберите её и укажите место.</p>'+
        '<label class="studio-catalogue-search">Поиск деталей<input type="search" data-studio-part-search placeholder="Название, тип, размеры"></label><p data-studio-search-status role="status"></p>'+
        '<div class="studio-step-import" data-min-grade="8"><button type="button" class="btn btn-sm" data-studio-step-import aria-describedby="studio-step-help">Импорт STEP…</button>'+
        '<input type="file" hidden accept=".step,.stp,model/step" data-studio-step-file aria-label="Файл STEP">'+
        '<button type="button" class="btn btn-sm" data-studio-step-cancel hidden>Отменить импорт</button>'+
        '<p id="studio-step-help">Один файл до 512 КиБ с одним замкнутым телом. Размеры из файла переводятся в миллиметры.</p>'+
        '<p data-studio-step-status role="status"></p></div>'+
        [...groups].map(([category,items])=>'<div class="studio-part-group" data-min-grade="'+Math.min(...items.map(item=>item.grade))+'"><strong>'+category+'</strong><div class="studio-part-palette">'+items.map(paletteItem).join("")+'</div></div>').join("")+'</div><details class="studio-blank-parts" data-min-grade="8"><summary>Своя деталь из формы</summary><div class="studio-part-palette" aria-label="Форма новой детали">'+tools.map(([type,label,detail])=>
        '<button type="button" data-studio-create="'+type+'">'+V.studio.icon(type)+'<span><strong>'+label+'</strong><small>'+detail+'</small></span><b aria-hidden="true">'+V.lucide.svg("chevron-right", 14)+'</b></button>'
      ).join("")+'</div></details><p id="studio-part-status" role="status"></p>';
      host.querySelector("[data-studio-back]").onclick=()=>{
        V.ui.State.selection=previousSelection;V.ui.renderTree();V.ui.renderInspector();V.ui.drawBuilder();
      };
      host.querySelectorAll("[data-studio-create]").forEach(button=>button.onclick=()=>chooseShape(button.dataset.studioCreate));
      bindCatalogueSearch(host);
      bindStepImport(host);
      host.querySelectorAll("[data-studio-preset]").forEach(button=>{
        let gesture=null,suppressClick=false;
        button.onclick=()=>{if(suppressClick){suppressClick=false;return;}choosePreset(button.dataset.studioPreset);};
        button.addEventListener("pointerdown",event=>{
          if(event.button!==0||(event.pointerType==="touch"&&!event.target.closest(".studio-drag-handle")))return;
          gesture={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false};
          button.setPointerCapture(event.pointerId);
        });
        button.addEventListener("pointermove",event=>{
          if(!gesture||gesture.id!==event.pointerId)return;
          if(!gesture.moved&&Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y)<8)return;
          if(!gesture.moved){gesture.moved=true;choosePreset(button.dataset.studioPreset);}
          if(V.studioParts.isPlacing()){
            V.studioParts.movePlacement(event.clientX,event.clientY);
            if(event.cancelable)event.preventDefault();
          }
        });
        button.addEventListener("pointerup",event=>{
          if(!gesture||gesture.id!==event.pointerId)return;
          const moved=gesture.moved;gesture=null;
          if(!moved)return;
          suppressClick=true;
          if(V.studioParts.insideCanvas(event.clientX,event.clientY))V.studioParts.commitPlacement(event.clientX,event.clientY);
          else V.studioParts.cancelPlacement();
          setTimeout(()=>{suppressClick=false;},0);
        });
        button.addEventListener("pointercancel",()=>{gesture=null;V.studioParts.cancelPlacement();});
      });
      return;
    }
    const imported=part.type==="brep";
    const equipment=V.equipmentPassports.get(part.catalogId);
    const controlRod=V.tailLinkage.isRod(part)||V.ailerons.isRod(part);
    const gear=V.gearAssembly.spec(part.catalogId);
    const hardware=V.gearRetainers.profile(part.catalogId),readOnly=hardware?' readonly':'';
    const rib=part.catalogId==="rib-left"||part.catalogId==="rib-right";
    const exact=rib&&V.partGeometry.activeCad(part);
    const holeMm=rib?Math.round((part.cad?.holeRadiusM||.0028)*1000*10)/10:0;
    const gearSize=gear?.type==="cylinder"?'<fieldset data-min-grade="6"><legend>'+(hardware?'Габариты по паспорту, мм':'Размеры, мм')+'</legend><div class="studio-gear-dimensions">'+
      '<label>Наружный Ø<input type="number" data-studio-part="gearDiameterMm" min="1" max="2000" step="any" required'+readOnly+'></label>'+
      (gear.bore?'<label>Отверстие Ø<input type="number" data-studio-part="gearBoreMm" min="1" max="2000" step="any" required'+readOnly+'></label>':'')+
      '<label>Ширина<input type="number" data-studio-part="size-z" min="'+(hardware?.size.z===.0005?'.5':'1')+'" max="2000" step="any" required'+readOnly+'></label></div></fieldset>':null;
    host.innerHTML='<div class="studio-part-form"><div class="studio-part-name"><label>Название<input type="text" required maxlength="80" data-studio-part="name"></label><label>Цвет<input type="color" data-studio-part="color"></label></div>'+
      (imported?'<p class="studio-step-source" data-studio-step-source></p>':'')+
      '<div class="studio-turn" data-max-grade="7"><span>Повернуть вокруг вертикали</span><div><button type="button" data-studio-turn="-15" aria-label="Повернуть на 15 градусов влево">−15°</button><output class="studio-turn-value" aria-label="Угол поворота"></output><button type="button" data-studio-turn="15" aria-label="Повернуть на 15 градусов вправо">+15°</button></div></div>'+
      fieldset("position","Положение, мм",-3000,3000,8)+'<p class="studio-axis-help" data-min-grade="8">Перетащите ось на модели. Shift задаёт шаг 5 мм.</p>'+
      (gearSize??fieldset("size",equipment?"Габариты по паспорту, мм":imported?"Габариты из STEP, мм":part.cad?.operations?.length?"Размер основы, мм":"Размер, мм",1,2000,6,imported||!!equipment))+fieldset("rotation","Поворот, °",-360,360,8)+
      '<div class="studio-part-material" data-min-grade="6"><label>Материал<select data-studio-part="material"><option value="foam">Пенопласт</option><option value="balsa">Бальза</option><option value="plastic">Пластик</option>'+(gear?'<option value="rubber">Резина</option>':'')+(gear||controlRod?'<option value="steel">Сталь</option>':'')+'<option value="custom">Свой материал</option></select></label><label>Масса, г<input type="number" step="any" required min=".01" max="5000" data-studio-part="mass"></label></div>'+
      (hardware?'':'<label class="studio-part-check" data-min-grade="6"><input type="checkbox" data-studio-part="weigh"> Ввести измеренную массу</label>')+
      '<output class="studio-part-measure" aria-label="Масса и объём детали"></output>'+
      V.equipmentUI.render(part,model())+V.wiringUI.render(part,model())+(part.batteryTray?'<p data-equipment-fit role="status"></p>':'')+
      (gear&&!part.axleDrilled&&!hardware?'<div class="studio-cad-exports" data-min-grade="8"><button type="button" data-gear-export="stl">STL · мм</button><button type="button" data-gear-export="3mf">3MF</button></div>':'')+
      V.gearUI.renderLeg(part)+
      V.gearUI.renderFastener(part)+
      V.tailLinkageUI.rodExports(part)+
      '<div class="studio-center-control" data-min-grade="7"><button type="button" data-studio-center aria-pressed="'+showMassCenter+'">Центр масс</button><output class="studio-part-cg" aria-label="Координаты центра масс X, Y, Z"></output></div>'+
      '<div class="studio-part-actions"><button type="button" data-studio-copy>'+V.lucide.svg("boxes", 15)+' Дублировать</button><button type="button" data-studio-delete>Удалить</button></div>'+
      '<div class="studio-part-actions"><button type="button" data-studio-mirror>'+V.lucide.svg("flip-horizontal-2", 15)+' Симметрично</button><button type="button" data-studio-snap data-min-grade="6">'+V.lucide.svg("magnet", 15)+' Привязать к ближайшей точке</button></div>'+
      '<div class="studio-joint"><label>Соединить с деталью<select data-studio-joint-target><option value="">Выберите деталь</option></select></label><div class="studio-part-actions"><button type="button" data-studio-join>'+V.lucide.svg("link-2", 15)+' Соединить</button><button type="button" data-studio-detach>'+V.lucide.svg("unlink-2", 15)+' Разъединить</button></div></div>'+
      '<p class="studio-part-mount" role="status"></p>'+
      '<div class="studio-part-actions"><button type="button" data-studio-face>Выбрать опорную грань</button>'+
      (part.supportConflict?.kind==="mount-lost"?'<button type="button" data-studio-restore-mount>Вернуть крепление</button>':'')+'</div>'+
      (part.type==="sketch"?'<button type="button" class="studio-whole" data-studio-contour>Изменить контур '+V.lucide.svg("arrow-up-right", 14)+'</button>':'')+
      (V.partGeometry.canBuildSolid(part)&&!part.axleDrilled?'<div data-studio-solid></div>':'')+
      (rib?'<div class="studio-cad-panel" data-min-grade="8"><div class="studio-cad-heading"><b>Точная нервюра</b><span>REPLICAD / OCCT</span></div><p>Профиль, сквозной вырез и объём рассчитываются локальным CAD-движком.</p><label>Радиус отверстия, мм<input type="number" data-studio-cad-hole min="0.2" max="20" step="0.1" value="'+holeMm+'"></label><button type="button" data-studio-cad-build>'+(exact?'Пересчитать точное тело':'Построить точное тело')+'</button><output data-studio-cad-result>'+(exact?'B-rep · '+F.d2(exact.volumeM3*1e9)+' мм³ · '+(exact.mesh.triangles.length/3)+' граней':'Лёгкая сетка. CAD-ядро пока не загружено.')+'</output>'+(exact?'<div class="studio-cad-exports"><button type="button" data-studio-cad-export="dxf">DXF 1:1</button><button type="button" data-studio-cad-export="svg">SVG 1:1</button></div>':'')+'</div>':'')+
      '<p id="studio-part-status" role="status"></p></div>';
    if(imported)host.querySelector("[data-studio-step-source]").textContent="Исходный STEP: "+part.brep.name+
      (part.brep.scale===undefined?"":" · Масштаб "+F.d1(part.brep.scale*100)+" %");
    if(equipment){host.querySelector('[data-studio-part="material"]').disabled=true;V.equipmentUI.bind(host,part.id);}
    V.wiringUI.bind(host,part.id);
    if(hardware)host.querySelector('[data-studio-part="material"]').disabled=true;
    if(controlRod){
      for(const axis of ["x","y"])host.querySelector('[data-studio-part="size-'+axis+'"]').readOnly=true;
      for(const button of host.querySelectorAll('[data-tail-file]'))button.onclick=()=>{
        try{V.cadBridge.downloadMeshPart(selected(),button.dataset.tailFile);}
        catch(error){notify(host,error.message);}
      };
    }
    V.gearUI.wire(host);
    for(const button of host.querySelectorAll('[data-gear-export]'))button.onclick=()=>{
      try{V.cadBridge.downloadGearPart(selected(),button.dataset.gearExport);}
      catch(error){notify(host,error.message);}
    };
    V.studioSolid.mount(host.querySelector("[data-studio-solid]"),part);
    host.querySelectorAll("[data-studio-turn]").forEach(button=>button.onclick=()=>{
      try{
        const original=selected();if(!original)return;
        const angle=U.deg(original.rotation.z)+Number(button.dataset.studioTurn);
        const wrapped=((angle+180)%360+360)%360-180;
        const updated=V.customParts.editValue(original,"rotation-z",wrapped);
        save(updated,replace(updated));sync(host,updated);
      }catch(error){notify(host,error.message);}
    });
    const mountStatus=host.querySelector(".studio-part-mount"),conflict=part.supportConflict;
    mountStatus.dataset.conflict=String(!!conflict);
    const mountAvailable=conflict?.kind==="mount-lost"&&V.partGeometry.mountPoint(model(),conflict.mount);
    mountStatus.textContent=conflict?.kind==="face-lost"?"Опорная грань детали «"+conflict.parentName+"» исчезла. Выберите новую грань или отвяжите деталь.":
      conflict?.kind==="parent-deleted"?"Ведущая деталь «"+conflict.parentName+"» удалена. Выберите новую опору или отвяжите деталь.":
      conflict?.kind==="mount-lost"?(mountAvailable?"Поверхность снова доступна. Верните крепление или отвяжите деталь.":
        "Поверхность крепления снята. Положение сохранено. Установите поверхность или отвяжите деталь."):
      part.joint?(part.joint.anchor?"Опорная грань детали «":"Соединено с деталью «")+
      (model().parts.find(p=>p.id===part.joint.parentId)?.name||"?")+"». Положение и поворот следуют за ней.":part.mount?
      "Соединение: "+({wingL:"левое крыло",wingR:"правое крыло",fuselage:"корпус",tail:"оперение",motorRear:"задний фланец двигателя"}[part.mount.surface]||part.mount.surface)+" · точек детали: "+(part.attachPoints?.length||0):
      "Ручное положение · масса учтена. Автопривязки к крылу или корпусу нет.";
    sync(host,part);
    const jointTarget=host.querySelector("[data-studio-joint-target]");
    for(const candidate of model().parts)if(candidate.id!==part.id)
      jointTarget.add(new Option(candidate.name,candidate.id));
    jointTarget.value=part.joint?.parentId||"";
    host.querySelector("[data-studio-join]").disabled=model().parts.length<2;
    host.querySelector("[data-studio-detach]").disabled=!part.joint&&!part.mount&&!conflict;
    const faceButton=host.querySelector("[data-studio-face]");
    faceButton.disabled=model().parts.length<2;faceButton.onclick=()=>startFacePick(faceButton);
    const restore=host.querySelector("[data-studio-restore-mount]");
    if(restore){
      restore.disabled=!mountAvailable;
      restore.onclick=async()=>{
        const base=model();
        try{
          const restored=V.partGeometry.restoreMount(selected(),base);
          if(occupiedMount(restored,restored.id))throw Error("Точка крепления уже занята.");
          restore.disabled=true;
          if(await V.ui.applyAssembly(base,{...base,parts:replace(restored)},V.ui.State.selection)){
            V.ui.renderTree();V.ui.renderInspector();V.ui.drawBuilder();
          }
        }catch(error){if(V.ui.State.screen==="builder")notify(host,error.message);}
        finally{restore.disabled=false;}
      };
    }
    host.querySelector("[data-studio-join]").onclick=()=>{
      try{
        const current=selected(),parentId=jointTarget.value;
        if(!current||!parentId)throw Error("Выберите вторую деталь для соединения.");
        const joined=V.partGeometry.jointFromWorld(current,model(),parentId);
        save(joined,replace(joined));V.ui.renderInspector();
        V.ui.toast("Детали соединены. Дочерняя следует за ведущей.");
      }catch(error){notify(host,error.message);}
    };
    host.querySelector("[data-studio-detach]").onclick=()=>{
      try{
        const current=selected();if(!current)return;
        const loose=V.partGeometry.detached(current,model());
        save(loose,replace(loose));V.ui.renderInspector();
        V.ui.toast("Деталь разъединена. Положение сохранено.");
      }catch(error){notify(host,error.message);}
    };
    host.querySelector("[data-studio-center]").onclick=event=>{
      showMassCenter=!showMassCenter;
      event.currentTarget.setAttribute("aria-pressed",String(showMassCenter));
      V.ui.drawBuilder();
    };
    const fields=[...host.querySelectorAll("[data-studio-part]")];
    let resizeJob=null;
    const resizeValues=partWithCad=>{
      if(!resizeJob)return;
      const cad=V.partGeometry.activeCad(partWithCad);
      if(cad?.signature!==resizeJob.signature)return;
      for(const field of fields){
        if(resizeJob.changes.has(field.dataset.studioPart))field.value=resizeJob.changes.get(field.dataset.studioPart);
      }
    };
    async function resizeSolid(input,current,value){
      const signature=current.cad.signature;
      const changes=new Map(resizeJob?.signature===signature?resizeJob.changes:[]);
      resizeJob?.request.abort();
      changes.set(input.dataset.studioPart,value);
      const edited=part=>[...changes].reduce((next,[key,mm])=>V.customParts.editValue(next,key,mm),part);
      const request=new AbortController(),job={signature,changes,request};
      resizeJob=job;
      try{
        notify(host,"Перестраиваем точное тело…");
        const candidate=edited(current);
        const cad=current.cad.kind==="airfoil-rib"?
          (await V.cadBridge.rib(candidate,current.cad.holeRadiusM,request.signal,{preserve:true})).cad:
          await V.cadBridge.solid(candidate,current.cad.holes,request.signal,current.cad.operations);
        if(request.signal.aborted||!input.isConnected||V.ui.State.screen!=="builder")return;
        const live=selected();
        if(live?.id!==part.id||live.cad?.signature!==signature)
          throw Error("Деталь изменилась. Введите размеры ещё раз.");
        const updated={...edited(live),cad};
        save(updated,replace(updated));
        V.ui.renderInspector();
        return;
      }catch(error){
        if(!request.signal.aborted)throw error;
      }finally{
        if(resizeJob===job)resizeJob=null;
      }
    }
    for(const input of fields){
      if(input.readOnly)continue;
      input.addEventListener("change",async()=>{
        const current=selected();
        if(!current || current.id!==part.id)return;
        try{
          if(!input.reportValidity())throw Error("Проверьте значение поля.");
          const value=input.type==="number"?input.valueAsNumber:input.type==="checkbox"?input.checked:input.value;
          if(current.cad&&input.dataset.studioPart.startsWith("size-")){
            await resizeSolid(input,current,value);
            return;
          }
          const updated=V.customParts.editValue(current,input.dataset.studioPart,value);
          const lostCad=!!V.partGeometry.activeCad(current)&&!V.partGeometry.activeCad(updated);
          save(updated,replace(updated));
          if(lostCad){V.ui.renderInspector();return;}
          byId("studio-part").textContent=updated.name;
          for(const field of fields)field.removeAttribute("aria-invalid");
          sync(host,updated);
          resizeValues(updated);
          if(!resizeJob)notify(host,"");
        }catch(error){
          const live=selected();
          if(live?.id===part.id&&input.isConnected){
            sync(host,live);
            input.setAttribute("aria-invalid","true");
            notify(host,error.message);
          }
        }
      });
      input.addEventListener("keydown",event=>{
        if(event.key==="Enter" && input.tagName==="INPUT" && input.type!=="checkbox" && input.type!=="color"){
          event.preventDefault();
          input.blur();
          input.focus();
        }
      });
    }
    host.querySelector("[data-studio-copy]").onclick=()=>{
      try{
        const original=selected();
        if(model().parts.length>=64)throw Error("В модели уже 64 детали.");
        const copy={...original,id:V.customParts.sample(original.type).id,name:original.name.slice(0,71)+" · копия",mount:null,joint:null,supportConflict:undefined,position:{...original.position}};
        const sign=original.position.y>2.5?-1:1;
        let free=false;
        for(let n=1;n<=60;n++){
          copy.position.y=clamp(original.position.y+sign*.05*n,-3,3);
          if(!model().parts.some(part=>samePlace(copy,part))){free=true;break;}
        }
        if(!free)throw Error("Рядом нет свободного места для копии. Переместите деталь.");
        save(copy,[...model().parts,copy]);
        V.ui.renderInspector();
        byId("studio-part").focus({preventScroll:true});
      }catch(error){notify(host,error.message);}
    };
    host.querySelector("[data-studio-mirror]").onclick=()=>{
      try{
        if(model().parts.length>=64)throw Error("В модели уже 64 детали.");
        const original=selected(),mirrored=V.partGeometry.mirror(original,model());
        mirrored.id=V.customParts.sample("box").id;
        mirrored.name=original.name.replace("левая","правая").replace("левый","правый");
        if(mirrored.name===original.name)mirrored.name=original.name.slice(0,68)+" · зеркально";
        if(model().parts.some(part=>part.id!==original.id&&samePlace(mirrored,part)))throw Error("На зеркальной точке уже есть деталь. Выберите её в дереве.");
        save(mirrored,[...model().parts,mirrored]);
        V.ui.renderInspector();
      }catch(error){notify(host,error.message);}
    };
    host.querySelector("[data-studio-snap]").onclick=()=>{
      try{
        const original=selected(),snapped=V.partGeometry.snap(original,model(),.06);
        if(snapped===original){notify(host,"Нет точки крепления ближе 60 мм.");return;}
        if(model().parts.some(part=>part.id!==original.id&&samePlace(snapped,part)))throw Error("Эта точка крепления уже занята.");
        save(snapped,replace(snapped));V.ui.renderInspector();
      }catch(error){notify(host,error.message);}
    };
    host.querySelector("[data-studio-delete]").onclick=()=>{
      const next=model().parts.filter(p=>p.id!==part.id);
      save(null,next);
      savedCamera=null;
      V.ui.renderInspector();
      V.ui.drawBuilder();
      byId("studio-part").focus();
      V.ui.toast("Деталь удалена. Отмена вернёт её в сборку.");
    };
    const contour=host.querySelector("[data-studio-contour]");
    if(contour)contour.onclick=()=>V.partContour.open(part.id);
    const cadInput=host.querySelector("[data-studio-cad-hole]");
    const refreshCadState=()=>{
      if(!cadInput)return;
      const current=selected(),cad=current&&V.partGeometry.activeCad(current);
      const stale=!cad||!Number.isFinite(cadInput.valueAsNumber)||
        Math.abs(cadInput.valueAsNumber/1000-cad.holeRadiusM)>1e-9;
      for(const button of host.querySelectorAll("[data-studio-cad-export]"))button.disabled=stale;
      const output=host.querySelector("[data-studio-cad-result]");
      if(cad&&stale)output.textContent="Сохранено тело с R="+F.d1(cad.holeRadiusM*1000)+" мм. Новый радиус ещё не рассчитан.";
      else if(cad){
        output.textContent="B-rep · "+F.d2(cad.volumeM3*1e9)+" мм³ · "+(cad.mesh.triangles.length/3)+" граней";
        notify(host,"");
      }
    };
    if(cadInput)cadInput.addEventListener("input",refreshCadState);
    host.querySelectorAll("[data-studio-cad-export]").forEach(button=>button.onclick=()=>{
      try{
        const current=selected();
        if(!current||current.id!==part.id)throw Error("Сначала выберите нервюру.");
        if(button.disabled)throw Error("Сначала пересчитайте CAD-тело для выбранного радиуса.");
        V.cadBridge.downloadCut(current,button.dataset.studioCadExport);
        notify(host,"Контур и отверстие сохранены в масштабе 1:1, единицы — миллиметры.");
      }catch(error){notify(host,error.message);}
    });
    const cadButton=host.querySelector("[data-studio-cad-build]");
    if(cadButton)cadButton.onclick=async()=>{
      const input=host.querySelector("[data-studio-cad-hole]");
      try{
        if(!input.reportValidity())throw Error("Проверьте радиус отверстия.");
        const radius=input.valueAsNumber/1000,current=selected();
        if(!current||current.id!==part.id)throw Error("Сначала выберите нервюру.");
        cadButton.disabled=true;notify(host,"Строим точное тело локально. Первый запуск может занять время…");
        const result=await V.cadBridge.rib(current,radius);
        const live=selected();
        if(!live||live.id!==part.id||V.partGeometry.cadSignature(live,radius)!==result.cad.signature)return;
        const complete={...live,cad:result.cad};
        save(complete,replace(complete));
        V.ui.renderInspector();V.ui.drawBuilder();
        V.ui.toast("Точная нервюра построена. Объём и масса обновлены.");
      }catch(error){notify(host,error.message);cadButton.disabled=false;refreshCadState();}
    };
  }

  function preview(m){
    const contour=V.partContour?.preview(m)||m;
    const current=V.studioSolid.preview(contour);
    if(placement?.model===m)return {...current,parts:[...(current.parts||[]),{...placement.draft,color:placement.locked?"#c9aa7d":"#ed7b46"}]};
    if(direct?.model===m&&direct.draft)return {...current,parts:current.parts.map(part=>part.id===direct.part.id?direct.draft:part)};
    return drag?.model===m && drag.draft?{...current,parts:replace(drag.draft)}:current;
  }

  function camera(){
    const state=V.ui.State;
    if(placement?.model===state.model)return placement.cam;
    if(direct?.model===state.model)return direct.cam;
    if(drag?.model===state.model)return drag.cam;
    if(savedCamera && savedCamera.selection===state.selection && savedCamera.mode===state.viewMode &&
      savedCamera.yaw===state.userYaw && savedCamera.pitch===state.userPitch && savedCamera.zoom===state.view.dist &&
      savedCamera.explode===state.explode && savedCamera.width===byId("builder-canvas").clientWidth &&
      savedCamera.height===byId("builder-canvas").clientHeight)return savedCamera.cam;
    savedCamera=null;
    return null;
  }

  function centerMarker(ctx,cam,w,h,m){
    if(!showMassCenter || V.ui.State.explode)return;
    const mass=V.core.massProps(m);
    const point=R.project(cam,{x:mass.cgX,y:mass.cgY,z:mass.cgZ},w,h);
    if(!point)return;
    const {x,y}=point;
    ctx.save();ctx.strokeStyle="#334238";ctx.fillStyle="#fbfbf6";ctx.lineWidth=1.2;
    ctx.beginPath();ctx.arc(x,y,8,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle=ctx.strokeStyle;
    for(const a of [0,Math.PI]){
      ctx.beginPath();ctx.moveTo(x,y);ctx.arc(x,y,6,a,a+Math.PI/2);ctx.closePath();ctx.fill();
    }
    ctx.font='500 11px "JetBrains M", monospace';
    const label="Центр масс", alignRight=x+114>w;
    const labelX=x+(alignRight?-14:14);
    ctx.textAlign=alignRight?"right":"left";
    ctx.strokeStyle="#fbfbf6";ctx.lineWidth=3;ctx.strokeText(label,labelX,y+4);
    ctx.fillText(label,labelX,y+4);ctx.restore();
  }

  function meshFeatureEdges({verts,faces}){
    const edges=new Map();
    const keys=verts.map(p=>[p.x,p.y,p.z].map(v=>Math.round(v*1e6)).join(":"));
    for(const face of faces){
      const [ia,ib,ic]=face.v,a=verts[ia],b=verts[ib],c=verts[ic];
      const ux=b.x-a.x,uy=b.y-a.y,uz=b.z-a.z;
      const vx=c.x-a.x,vy=c.y-a.y,vz=c.z-a.z;
      const normal=[uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx];
      const magnitude=Math.hypot(...normal);
      if(magnitude<1e-14)continue;
      for(let j=0;j<face.v.length;j++){
        const u=face.v[j],v=face.v[(j+1)%face.v.length];
        const key=keys[u]<keys[v]?keys[u]+"|"+keys[v]:keys[v]+"|"+keys[u];
        const entry=edges.get(key),unit=normal.map(n=>n/magnitude);
        if(entry)entry.normals.push(unit);
        else edges.set(key,{a:verts[u],b:verts[v],normals:[unit]});
      }
    }
    return [...edges.values()].filter(({normals})=>normals.length!==2||normals[0].reduce((sum,n,i)=>sum+n*normals[1][i],0)<=.94)
      .map(({a,b})=>[a,b]);
  }

  function cadFeatureOverlay(ctx,cam,w,h,part){
    const cad=V.partGeometry.activeCad(part);
    if(!cad && part.catalogId!=="rib-left" && part.catalogId!=="rib-right")return;
    const projected=[],workbench=V.studioSolid.isWorkbench();
    for(const [start,end] of meshFeatureEdges(V.partGeometry.mesh(part))){
      const a=R.project(cam,start,w,h),b=R.project(cam,end,w,h);
      if(a&&b){
        if(workbench)projected.push(...V.studio.visibleEdge(a,b));
        else projected.push([a,b]);
      }
    }
    ctx.save();ctx.lineJoin="round";ctx.lineCap="round";
    const strokes=workbench?[["rgba(255,249,238,.88)",1.3]]:[["rgba(255,255,255,.94)",3.6],["#e46231",1.65]];
    for(const [color,width] of strokes){
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();
      for(const [a,b] of projected){ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);}
      ctx.stroke();
    }
    ctx.restore();
    if(cad?.kind==="airfoil-rib"&&!workbench)cadSectionInset(ctx,w,part,cad);
  }

  function cadSectionInset(ctx,w,part,cad){
    if(w<620)return;
    const x=w-315,y=72,width=294,height=104,pad=16;
    const data=cad.mesh.vertices,indices=cad.mesh.triangles;
    const count=data.length/3,maxZ=Math.max(...data.filter((_,i)=>i%3===2));
    const cap=[],boundaries=new Map();
    const point=i=>({x:data[3*i],y:data[3*i+1]});
    const sameCap=i=>Math.abs(data[3*i+2]-maxZ)<1e-7;
    for(let i=0;i<indices.length;i+=3){
      const tri=[indices[i],indices[i+1],indices[i+2]];
      if(!tri.every(sameCap))continue;
      cap.push(tri);
      for(let j=0;j<3;j++){
        const a=tri[j],b=tri[(j+1)%3],pa=point(a),pb=point(b);
        const ka=[pa.x,pa.y].map(n=>Math.round(n*1e6)).join(":"),
          kb=[pb.x,pb.y].map(n=>Math.round(n*1e6)).join(":");
        const key=ka<kb?ka+"|"+kb:kb+"|"+ka;
        const edge=boundaries.get(key);
        if(edge)edge.count++;
        else boundaries.set(key,{a:pa,b:pb,count:1});
      }
    }
    if(!cap.length)return;
    const minX=Math.min(...data.filter((_,i)=>i%3===0)),maxX=Math.max(...data.filter((_,i)=>i%3===0));
    const minY=Math.min(...data.filter((_,i)=>i%3===1)),maxY=Math.max(...data.filter((_,i)=>i%3===1));
    const scale=Math.min((width-2*pad)/(maxX-minX),(height-52)/(maxY-minY));
    const px=n=>x+width/2+(n-(minX+maxX)/2)*scale;
    const py=n=>y+72-(n-(minY+maxY)/2)*scale;
    ctx.save();
    ctx.fillStyle="rgba(252,252,249,.97)";ctx.strokeStyle="rgba(46,55,50,.36)";ctx.lineWidth=1;
    ctx.fillRect(x,y,width,height);ctx.strokeRect(x+.5,y+.5,width-1,height-1);
    ctx.fillStyle="#303831";ctx.font='600 10px "JetBrains M", monospace';
    ctx.fillText("СЕЧЕНИЕ · B-REP",x+pad,y+18);
    ctx.textAlign="right";ctx.fillStyle="#c5512a";
    ctx.fillText(Math.round(cad.volumeM3*1e9)+" мм³",x+width-pad,y+18);
    ctx.textAlign="left";ctx.fillStyle="#f0ddcd";ctx.beginPath();
    for(const tri of cap){
      const a=point(tri[0]),b=point(tri[1]),c=point(tri[2]);
      ctx.moveTo(px(a.x),py(a.y));ctx.lineTo(px(b.x),py(b.y));
      ctx.lineTo(px(c.x),py(c.y));ctx.closePath();
    }
    ctx.fill();ctx.beginPath();
    for(const edge of boundaries.values())if(edge.count===1){
      ctx.moveTo(px(edge.a.x),py(edge.a.y));ctx.lineTo(px(edge.b.x),py(edge.b.y));
    }
    ctx.strokeStyle="#bd4d2b";ctx.lineWidth=1.1;ctx.stroke();
    ctx.fillStyle="#68746d";ctx.font='10px "JetBrains M", monospace';
    ctx.fillText(Math.round(part.size.x*1000)+" мм",x+pad,y+height-9);
    ctx.textAlign="right";
    ctx.fillText("Ø "+(cad.holeRadiusM*2000).toFixed(1).replace(".",",")+" мм",x+width-pad,y+height-9);
    ctx.restore();
  }

  function frame(ctx,cam,w,h,m){
    const panel=byId("studio-transform"), part=selected(m);
    const center=part && R.project(cam,part.position,w,h);
    projection=null;
    if(placement?.model===V.ui.State.model){
      const mark=R.project(cam,placement.draft.position,w,h);
      if(mark){
        ctx.save();ctx.strokeStyle=placement.locked?"#3b7352":"#d76133";ctx.lineWidth=2;
        ctx.beginPath();ctx.arc(mark.x,mark.y,10,0,Math.PI*2);ctx.stroke();
        ctx.beginPath();ctx.moveTo(mark.x-16,mark.y);ctx.lineTo(mark.x+16,mark.y);
        ctx.moveTo(mark.x,mark.y-16);ctx.lineTo(mark.x,mark.y+16);ctx.stroke();ctx.restore();
      }
    }
    const simpleControls=!V.ui.State.unlockAll&&V.ui.State.grade<8;
    if(part&&(localStorage.getItem("vzlet_low_detail")!=="1"||simpleControls))cadFeatureOverlay(ctx,cam,w,h,part);
    if(part)centerMarker(ctx,cam,w,h,m);
    if(part&&center&&simpleControls){
      ctx.save();ctx.font='600 11px "JetBrains M",monospace';
      const label=part.name,width=Math.min(170,ctx.measureText(label).width+16);
      const x=clamp(center.x+12,8,w-width-8),y=clamp(center.y-31,8,h-29);
      ctx.fillStyle="#fffdf8";ctx.fillRect(x,y,width,23);
      ctx.strokeStyle="#ad5634";ctx.lineWidth=1;ctx.strokeRect(x+.5,y+.5,width-1,22);
      ctx.fillStyle="#743923";ctx.fillText(label,x+8,y+15,width-16);
      if(part.catalogId==="rib-left"||part.catalogId==="rib-right"){
        ctx.fillStyle="#743923";ctx.font='500 10px "JetBrains M",monospace';
        ctx.fillText("КАРКАС СКВОЗЬ ОБШИВКУ",x,y+35);
      }
      ctx.restore();
    }
    panel.hidden=!center||simpleControls||!!V.ui.State.explode||V.ui.State.editor==="assembly"||!!facePick||V.studioSolid.edgePreviewZoom()!==null;
    if(panel.hidden)return;
    projection={cam,center,axes:{}};
    const length=w<550?52:69;
    for(const button of panel.querySelectorAll("[data-axis]")){
      const axis=button.dataset.axis, sampleM=.015;
      const q=R.project(cam,{...part.position,[axis]:part.position[axis]+sampleM},w,h);
      const dx=q?q.x-center.x:0,dy=q?q.y-center.y:0,d=Math.hypot(dx,dy);
      const enough=q && d>1.4;
      const x=enough?center.x+length*dx/d:0, y=enough?center.y+length*dy/d:0;
      button.hidden=!enough||x<17||x>w-17||y<24||y>h-52;
      if(button.hidden)continue;
      button.style.left=x+"px";button.style.top=y+"px";
      const active=drag?.axis===axis;
      button.classList.toggle("moving",active);
      projection.axes[axis]={dx:dx/d,dy:dy/d,pixelsPerM:d*q.d/(sampleM*center.d),depthRate:(q.d-center.d)/sampleM};
      ctx.save();
      ctx.beginPath();ctx.moveTo(center.x,center.y);ctx.lineTo(x,y);
      ctx.lineWidth=4.5;ctx.strokeStyle="rgba(255,255,255,.91)";ctx.stroke();
      ctx.lineWidth=active?2.5:1.6;ctx.strokeStyle=getComputedStyle(button).color;ctx.stroke();ctx.restore();
    }
    ctx.save();ctx.beginPath();ctx.arc(center.x,center.y,4,0,Math.PI*2);ctx.fillStyle="#fff";ctx.fill();
    ctx.strokeStyle="#303831";ctx.lineWidth=1.4;ctx.stroke();ctx.restore();
    const output=byId("studio-transform-value");
    output.hidden=!drag?.draft;
    if(!output.hidden){
      output.value=drag.axis.toUpperCase()+" "+F.d1(U.mm(part.position[drag.axis]))+" мм";
      output.style.left=clamp(center.x,50,w-50)+"px";
      output.style.top=clamp(center.y-25,30,h-30)+"px";
    }
  }

  function begin(event){
    if(event.button!==0||drag)return;
    const button=event.currentTarget, axis=button.dataset.axis;
    button.focus({preventScroll:true});
    const part=selected(),direction=projection?.axes[axis];
    if(!part||!direction)return;
    button.setPointerCapture(event.pointerId);
    drag={button,axis,part,direction,cam:projection.cam,depth:projection.center.d,model:model(),
      x:event.clientX,y:event.clientY,pointer:event.pointerId};
    byId("studio-hover").hidden=true;
  }

  function move(event){
    if(event.pointerId!==drag?.pointer)return;
    const {part,axis,direction,depth}=drag;
    const pixels=(event.clientX-drag.x)*direction.dx+(event.clientY-drag.y)*direction.dy;
    if(Math.abs(pixels)<2&&!drag.draft)return;
    const denominator=depth*direction.pixelsPerM-pixels*direction.depthRate;
    const offset=denominator>0?pixels*depth/denominator:Math.sign(pixels)*6;
    const targetM=part.position[axis]+offset;
    const nextM=clamp(event.shiftKey?Math.round(targetM/.005)*.005:targetM,-3,3);
    const position={...part.position,[axis]:nextM};
    drag.draft=part.mount?V.partGeometry.retargetMount(part,model(),position,axis):
      {...part,joint:null,position};
    const host=byId("insp-body");
    if(host.querySelector(".studio-part-form"))sync(host,drag.draft);
    if(!raf)raf=requestAnimationFrame(()=>{raf=0;V.ui.drawBuilder();});
  }

  async function finish(event,cancel=false){
    if(!drag || (event.type!=="keydown" && event.pointerId!==drag.pointer))return;
    const {button,pointer,draft,part,cam,model:base}=drag;
    drag=null;cancelAnimationFrame(raf);raf=0;
    if(button.hasPointerCapture(pointer))button.releasePointerCapture(pointer);
    if(base!==model())return;
    if(!cancel&&draft && V.ui.State.selection==="custom-"+part.id){
      const s=V.ui.State,canvas=byId("builder-canvas");
      savedCamera={cam,selection:s.selection,mode:s.viewMode,yaw:s.userYaw,pitch:s.userPitch,
        zoom:s.view.dist,explode:s.explode,width:canvas.clientWidth,height:canvas.clientHeight};
      let next=part.mount||part.joint?draft:V.partGeometry.snap(draft,base);
      if(part.joint)next=V.partGeometry.jointFromWorld(next,base,part.joint.parentId,part.joint.anchor);
      if(occupiedMount(next,part.id))V.ui.toast("На этой точке уже установлена такая деталь.");
      else if(await finishMountedEdit(part,next,base))V.ui.renderInspector();
    }else V.ui.drawBuilder();
    const host=byId("insp-body");
    if(selected() && host.querySelector(".studio-part-form"))sync(host,selected());
  }

  function nudge(event){
    if(event.key==="Escape"&&drag){event.preventDefault();finish(event,true);return;}
    const sign=({ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1})[event.key];
    const part=selected();
    if(!sign||!part||drag)return;
    event.preventDefault();
    const axis=event.currentTarget.dataset.axis;
    const desiredMm=clamp(U.mm(part.position[axis])+sign*(event.shiftKey?10:1),-3000,3000);
    const next=V.customParts.editValue(part,"position-"+axis,desiredMm);
    save(next,replace(next));
    sync(byId("insp-body"),next);
  }

  function init(){
    const title=byId("studio-part");
    title.tabIndex=-1;
    const addPart=()=>{
      V.studio.closeTree();
      if(V.ui.State.selection!=="new-part")previousSelection=V.ui.State.selection;
      V.ui.State.selection="new-part";V.ui.State.editor="cad";
      V.ui.renderAll();
      title.focus({preventScroll:true});
      if(window.innerWidth>760)title.scrollIntoView({block:"nearest"});
    };
    document.querySelectorAll(".studio-create,.studio-mobile-add").forEach(button=>button.onclick=addPart);
    byId("studio-place-cancel").onclick=cancelPlacement;
    byId("studio-support-cancel").onclick=()=>stopFacePick(true);
    byId("studio-edge-focus").onclick=event=>{
      if(!facePick?.edge)return;
      facePick.edgeZoom=facePick.edgeZoom===null?1:null;
      event.currentTarget.setAttribute("aria-pressed",String(facePick.edgeZoom!==null));
      V.ui.drawBuilder();
    };
    for(const button of byId("studio-transform").querySelectorAll("[data-axis]")){
      button.addEventListener("pointerdown",begin);
      button.addEventListener("pointermove",move);
      button.addEventListener("pointerup",finish);
      button.addEventListener("pointercancel",e=>finish(e,true));
      button.addEventListener("lostpointercapture",e=>finish(e,true));
      button.addEventListener("keydown",nudge);
    }
    document.addEventListener("keydown",event=>{
      if(event.key!=="Escape")return;
      if(mountJob){event.preventDefault();mountJob.abort();V.ui.drawBuilder();return;}
      if(facePick){event.preventDefault();stopFacePick(true);return;}
      if(placement){event.preventDefault();cancelPlacement();return;}
      if(direct){event.preventDefault();finishDirectMove(true);return;}
      if(drag){event.preventDefault();finish(event,true);}
    });
  }
  V.studioParts={render,preview,camera,frame,isPlacing:()=>!!placement,movePlacement,commitPlacement,cancelPlacement,cancelStepImport,insideCanvas,
    placingId:()=>placement?.draft.id||null,isMoving:()=>!!direct,beginDirectMove,moveDirect,finishDirectMove,
    isPickingSupport:()=>!!facePick,isPickingSolidFace:()=>!!facePick?.onFace,isPickingEdge:()=>!!facePick?.edge,
    edgeZoom:()=>facePick?.edgeZoom??null,
    zoomEdge:factor=>{if(facePick?.edgeZoom==null)return false;facePick.edgeZoom=clamp(facePick.edgeZoom*factor,.65,3);return true;},
    startFacePick,stopFacePick,selectFace,pickSupport,supportKey,meshFeatureEdges};
  document.addEventListener("DOMContentLoaded",init);
})(globalThis);
