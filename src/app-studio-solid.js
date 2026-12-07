(function(root){
  "use strict";
  const V=root.VZ;
  const {U,F}=V.core;
  let editing;
  const edgePlural=new Intl.PluralRules("ru");

  function close(){
    if(!editing)return;
    editing.request?.abort();
    restoreEdgeView(editing);
    editing=null;
  }

  function drawPlaneContour(canvas,cut,title){
    const {loops,axis}=cut,[u,v]=axes.filter(key=>key!==axis);
    let lowU=Infinity,lowV=Infinity,highU=-Infinity,highV=-Infinity;
    for(const loop of loops)for(const [x,y] of loop){
      lowU=Math.min(lowU,x);lowV=Math.min(lowV,y);highU=Math.max(highU,x);highV=Math.max(highV,y);
    }
    const ctx=canvas.getContext("2d"),{width:w,height:h}=canvas;
    const spanU=highU-lowU,spanV=highV-lowV;
    const scale=Math.min((w-72)/spanU,(h-51)/spanV);
    const px=x=>w/2+(x-(lowU+highU)/2)*scale;
    const py=y=>(h-16)/2-(y-(lowV+highV)/2)*scale;
    const path=new Path2D();
    for(const loop of loops){
      loop.forEach(([x,y],i)=>i?path.lineTo(px(x),py(y)):path.moveTo(px(x),py(y)));
      path.closePath();
    }
    ctx.clearRect(0,0,w,h);ctx.fillStyle="#e2eee6";ctx.fill(path,"evenodd");
    ctx.save();ctx.clip(path,"evenodd");ctx.strokeStyle="#9bafa3";ctx.lineWidth=1;ctx.beginPath();
    for(let i=-h;i<w;i+=9){ctx.moveTo(i,h);ctx.lineTo(i+h,0);}
    ctx.stroke();ctx.restore();
    ctx.strokeStyle="#285348";ctx.lineWidth=2;ctx.stroke(path);
    ctx.font='550 13px "JetBrains M", monospace';ctx.fillStyle="#254b3d";ctx.textAlign="center";
    const dimension=(key,value)=>key.toUpperCase()+" · "+F.d2(U.mm(value))+" мм";
    const label=dimension(u,spanU)+" / "+dimension(v,spanV);
    ctx.fillText(label,w/2,h-9);
    canvas.setAttribute("aria-label",title+" при "+planeStation(cut)+". "+label);
  }

  function restoreEdgeView(session){
    const view=(session.selectedEdge??session.selectedPlane)?.previousView;
    if(view)V.ui.setBuilderView(...view);
  }

  function partList(model,part,consumed,movedAnchors){
    const parts=model.parts.filter(current=>!consumed.has(current.id)).map(current=>current.id===part.id?part:current);
    return V.partGeometry.reconcileSupports(model,{...model,parts},movedAnchors).parts;
  }

  function active(session){
    return editing===session&&V.ui.State.selection==="custom-"+session.partId&&V.ui.State.screen==="builder";
  }

  function current(session){
    return active(session)&&V.ui.State.model===session.model;
  }

  function preview(model){
    if(!editing||!active(editing))return model;
    if(editing.draft&&current(editing)&&model===editing.model)return {...model,parts:editing.parts};
    const plane=editing.selectedPlane;
    if(plane?.renderStock&&plane.base===model)
      return {...model,parts:model.parts.map(item=>item.id===editing.partId?plane.renderStock:item)};
    return model;
  }

  function cadDimensions(cad){
    const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
    for(const [index,value] of cad.mesh.vertices.entries()){
      const axis=index%3;low[axis]=Math.min(low[axis],value);high[axis]=Math.max(high[axis],value);
    }
    return high.map((value,axis)=>F.d2(U.mm(value-low[axis]))).join(" × ")+" мм";
  }
  function drawPlan(canvas,note,sizeLabel,part,cad){
    const section=cad?.section?.loops?.length?cad.section:null;
    const needsSection=part.type==="brep"||!!cad?.operations?.length;
    const last=cad?.operations?.at(-1),symmetry=last?.kind==="symmetry"?last:null;
    const symmetryLabel=symmetry?"Плоскость симметрии "+symmetry.axis.toUpperCase()+" = "+F.d2(U.mm(symmetry.atM))+" мм":"";
    canvas.hidden=!cad||(needsSection&&!section);
    note.textContent=section?"Сечение XY при Z = "+F.d2(U.mm(section.zM))+" мм":
      needsSection?"Сечение XY недоступно. Геометрия тела показана в 3D.":"";
    if(symmetryLabel)note.textContent+=(note.textContent?" · ":"")+symmetryLabel;
    sizeLabel.textContent="";
    if(cad?.operations?.some(operation=>operation.kind==="face-offset"||operation.kind==="split")){
      sizeLabel.textContent="Габариты по сетке · "+cadDimensions(cad);
    }
    if(canvas.hidden)return;
    let loops,holes=[];
    if(section)loops=section.loops;
    else{
      const input=V.partGeometry.solidInput(part,cad.holes);
      loops=[input.profile];holes=input.holes;
    }
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(const loop of loops)for(const [u,v] of loop){
      minX=Math.min(minX,u);maxX=Math.max(maxX,u);
      minY=Math.min(minY,v);maxY=Math.max(maxY,v);
    }
    const ctx=canvas.getContext("2d"),w=canvas.width,h=canvas.height;
    const scale=Math.min((w-44)/(maxX-minX),(h-28)/(maxY-minY));
    const x=value=>w/2+(value-(minX+maxX)/2)*scale;
    const y=value=>h/2-(value-(minY+maxY)/2)*scale;
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle="#f1eee4";ctx.strokeStyle="#26342b";ctx.lineWidth=2;
    ctx.beginPath();
    for(const loop of loops){
      loop.forEach(([u,v],i)=>i?ctx.lineTo(x(u),y(v)):ctx.moveTo(x(u),y(v)));
      ctx.closePath();
    }
    for(const hole of holes){
      const r=hole.radiusM*scale;
      ctx.moveTo(x(hole.x)+r,y(hole.y));ctx.arc(x(hole.x),y(hole.y),r,0,Math.PI*2);
    }
    ctx.fill("evenodd");ctx.stroke();
    ctx.beginPath();ctx.moveTo(9,y(0));ctx.lineTo(w-24,y(0));
    ctx.moveTo(x(0),h-7);ctx.lineTo(x(0),16);
    ctx.strokeStyle="#9b572f";ctx.lineWidth=1;
    ctx.setLineDash([4,4]);ctx.stroke();ctx.setLineDash([]);
    ctx.font="12px monospace";ctx.fillStyle="#743923";
    ctx.fillText("X",w-18,y(0)+4);ctx.fillText("Y",x(0)+4,14);
    if(symmetry?.axis==="x"||symmetry?.axis==="y"){
      const vertical=symmetry.axis==="x",line=vertical?x(symmetry.atM):y(symmetry.atM);
      ctx.beginPath();ctx.strokeStyle="#1754b8";ctx.lineWidth=1.7;ctx.setLineDash([6,3]);
      if(vertical){ctx.moveTo(line,9);ctx.lineTo(line,h-9);}
      else{ctx.moveTo(9,line);ctx.lineTo(w-9,line);}
      ctx.stroke();ctx.setLineDash([]);
    }
    canvas.setAttribute("aria-label",section?note.textContent:"Вид детали сверху, отверстий: "+holes.length+".");
  }

  const axes=["x","y","z"];
  const kinds={split:"Разрез плоскостью",symmetry:"Симметрия тела",drill:"Сверление",union:"Объединение",subtract:"Вычитание",intersect:"Пересечение",
    "face-offset":"Смещение плоской грани","edge-treatment":"Обработка ребра","bore-resize":"Диаметр отверстия"};
  const isPlane=kind=>kind==="split"||kind==="symmetry";
  const pointAt=(point,normal,distance)=>Object.fromEntries(axes.map(axis=>[axis,point[axis]+normal[axis]*distance]));
  const signedMm=value=>(value>0?"+":"")+F.d2(U.mm(value));
  const planeStation=({axis,atM})=>axis.toUpperCase()+" = "+signedMm(atM)+" мм";
  function followedAnchors(model,source,holes,operations){
    const last=operations.at(-1);
    if(!["face-offset","edge-treatment","bore-resize"].includes(last?.kind))return null;
    const G=V.partGeometry,cad=G.activeCad(source),saved=cad?.operations??[],previous=saved.at(-1);
    const edge=!!last.edge;
    const edit=operations.length===saved.length&&previous?.kind===last.kind&&
      (edge?JSON.stringify(last.edge)===JSON.stringify(previous.edge):
        axes.every(axis=>last.pointM[axis]===previous.pointM[axis]&&last.normal[axis]===previous.normal[axis]));
    if(!edit&&operations.length!==saved.length+1)return null;
    if(G.solidSignature(source,holes,operations.slice(0,-1))!==
      G.solidSignature(source,cad?.holes??[],edit?saved.slice(0,-1):saved))return null;
    const anchors=model.parts.flatMap(part=>{
      const anchor=part.joint?.parentId===source.id&&part.joint.anchor;
      if(!anchor)return [];
      return [{id:part.id,pointM:edit&&!edge?pointAt(anchor.point,last.normal,-previous.distanceM):anchor.point,normal:anchor.normal}];
    });
    return {anchors,previousEdgeTreatment:last.kind==="edge-treatment"&&edit?previous:undefined,
      previousBoreResize:last.kind==="bore-resize"&&edit?previous:undefined};
  }
  function operationEditor(host,part,changed){
    const rows=host.querySelector("[data-solid-op-rows]"),add=host.querySelector("[data-solid-op-add]");
    const protectedTool="Деталь нужна сборке. Выберите вычитание или другой инструмент.";
    const missingTool="Деталь-инструмент недоступна. Выберите другой инструмент.";
    let toolSerial=0;
    const direct=new Set(["face-offset","edge-treatment","bore-resize"]);
    const options=Object.entries(kinds).filter(([key])=>!direct.has(key)).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join("");
    function renumber(){
      add.disabled=rows.children.length>=16;
      [...rows.children].forEach((row,index)=>{
        const label="Операция "+(index+1);
        row.querySelector("legend").textContent=label;
        row.querySelector("[data-solid-op-up]").disabled=index===0;
        row.querySelector("[data-solid-op-down]").disabled=index===rows.children.length-1;
        row.querySelector("[data-solid-op-remove]").setAttribute("aria-label",label+". Удалить");
      });
    }
    function vector(title,attribute){
      return '<fieldset class="studio-solid-vector"><legend>'+title+'</legend>'+axes.map(axis=>
        '<label>'+axis.toUpperCase()+'<input type="number" required step="any" data-solid-op-'+attribute+'="'+axis+'"'+
        (attribute==="size"?' min="1" max="2000"':attribute==="direction"?' min="-1" max="1"':' min="-2000" max="2000"')+'></label>').join("")+'</fieldset>';
    }
    function append(operation={kind:"split",axis:"x",atM:0,keep:"negative"},contours,focusedPlane=false,bore,pairChoice=false){
      const row=document.createElement("fieldset");
      row.className="studio-solid-operation";
      const faceOffset=operation.kind==="face-offset",edgeTreatment=operation.kind==="edge-treatment";
      const specialized=direct.has(operation.kind);
      row.innerHTML='<legend></legend><label>Тип операции<select data-solid-op-kind>'+
        (specialized?'<option value="'+operation.kind+'">'+kinds[operation.kind]+'</option>':options)+'</select></label>'+
        '<fieldset data-solid-split>'+(focusedPlane?'<fieldset data-solid-plane-axes><legend>Ось детали</legend>'+axes.map(axis=>
          '<label><input type="radio" name="cut-axis" value="'+axis+'" data-solid-plane-axis> <span>'+axis.toUpperCase()+'</span></label>').join("")+'</fieldset>':'')+
        '<div class="studio-solid-plane"><label data-solid-plane-axis-field>Ось<select data-solid-op-axis>'+
        axes.map(axis=>'<option value="'+axis+'">'+axis.toUpperCase()+'</option>').join("")+
        '</select></label><label data-solid-plane-at-field><span>Координата, мм</span><input type="number" required min="-2000" max="2000" step="any" data-solid-op-at></label></div>'+
        (focusedPlane?'<input type="range" step="any" data-solid-plane-slider aria-label="Переместить плоскость вдоль оси">'+
          '<fieldset data-solid-plane-sides><legend>'+(operation.kind==='symmetry'?'Взять за основу':'Оставить сторону')+'</legend><label><input type="radio" name="cut-side" value="negative" aria-label="До плоскости (−)" data-solid-plane-side> <span>До <span class="studio-plane-word">плоскости </span>(−)</span></label>'+
          '<label><input type="radio" name="cut-side" value="positive" aria-label="После плоскости (+)" data-solid-plane-side> <span>После <span class="studio-plane-word">плоскости </span>(+)</span></label>'+
          (pairChoice?'<label class="studio-pair-choice"><input type="radio" name="cut-side" value="both" data-solid-plane-side> <span>Обе стороны</span></label>':'')+
          '</fieldset><p data-solid-plane-hint hidden></p>':'')+
        '<label data-solid-plane-side-field><span data-solid-side-label>Оставить сторону</span><select data-solid-op-keep><option value="negative">До плоскости (−)</option>'+
        '<option value="positive">После плоскости (+)</option></select></label>'+
        '<p class="hint" data-solid-symmetry-note hidden>Половины соединятся в одно тело.</p></fieldset>'+
        '<fieldset data-solid-drill><div class="studio-solid-plane">'+
        '<label>Диаметр, мм<input type="number" data-solid-op-diameter min="0.4" max="1000" step="any" required></label>'+
        '<label>Длина резца, мм<input type="number" data-solid-op-length min="1" max="2000" step="any" required></label></div>'+
        vector("Центр резца, мм","drill-center")+vector("Направление оси","direction")+'</fieldset>'+
        (operation.kind==="bore-resize"?(bore?'<p data-solid-bore-info></p>':'<p class="hint">Чтобы вернуть исходный диаметр, удалите эту операцию.</p>')+
          '<label data-solid-edge-size-field>Новый диаметр, мм<input type="number" data-solid-op-bore-diameter min="0.4" max="1000" step="any" required></label>':'')+
        (faceOffset?'<fieldset><label>Смещение, мм<input type="number" data-solid-op-distance min="-2000" max="2000" step="any" required></label>'+
        '<p data-solid-face-point></p><p class="hint">Плюс добавляет материал, минус снимает его.</p></fieldset>':'')+
        (edgeTreatment?'<fieldset class="studio-solid-plane"><label data-solid-edge-mode-field>Кромка<select data-solid-op-edge-mode><option value="chamfer">Фаска</option>'+
        '<option value="fillet">Скругление</option></select></label>'+
        (contours?'<div data-solid-edge-mode-picks role="radiogroup" aria-label="Тип обработки"><label><input type="radio" name="edge-mode" value="chamfer" data-edge-choice> <span>Фаска</span></label>'+
          '<label><input type="radio" name="edge-mode" value="fillet" data-edge-choice> <span>Скругление</span></label></div>':'')+
        '<label data-solid-edge-size-field><span data-solid-edge-size-label></span>'+
        '<input type="number" data-solid-op-edge-size min="0.1" max="2000" step="any" required></label></fieldset>'+
        '<label data-solid-chain-field hidden>Участок обработки<select data-solid-op-chain required disabled>'+
        '<option value="">Выберите участок</option><option value="chain">Касательная цепочка целиком</option></select></label>'+
        '<p data-solid-edge-length></p>':'')+
        '<div data-solid-source><label>Инструмент<select data-solid-op-tool></select></label>'+
        '<label data-solid-consume><input type="checkbox" data-solid-op-consume> Убрать исходную деталь после вычитания</label>'+
        '<p data-solid-provenance role="status"></p></div>'+
        '<fieldset data-solid-tool><legend>Брусок-инструмент</legend>'+vector("Размеры, мм","size")+
        vector("Центр, мм","center")+'</fieldset><div class="studio-solid-order">'+
        '<button type="button" data-solid-op-up aria-label="Переместить выше" title="Переместить выше">'+V.lucide.svg("arrow-up", 15)+'</button>'+
        '<button type="button" data-solid-op-down aria-label="Переместить ниже" title="Переместить ниже">'+V.lucide.svg("arrow-down", 15)+'</button>'+
        '<button type="button" data-solid-op-remove>Удалить</button></div>';
      const get=key=>row.querySelector("[data-solid-"+key+"]");
      const kind=get("op-kind");
      const tool=get("op-tool"),consume=get("op-consume"),reason=get("provenance"),snapshot=operation.tool?.body?operation.tool:null;
      reason.id="studio-solid-source-"+(++toolSerial);
      tool.setAttribute("aria-describedby",reason.id);
      row.solidSnapshot=snapshot;
      row.fragmentPointM=operation.fragmentPointM;
      tool.add(new Option("Брусок по размерам","block"));
      if(snapshot)tool.add(new Option(snapshot.sourceName+" · сохранённая геометрия","snapshot"));
      const model=V.ui.State.model;
      const sources=model.parts.filter(item=>item.id!==part.id&&V.partGeometry.canUseSolidOperand(item));
      for(const item of sources){
        const shortId=item.id.slice(-6);
        const id=sources.some(other=>other!==item&&other.id.endsWith(shortId))?item.id:shortId;
        const mount=item.mount,section=Number.isFinite(mount?.station)&&["rib-left","rib-right","frame"].includes(item.catalogId)?
          " · "+F.pct(mount.station)+(mount.surface==="fuselage"?" корпуса":" крыла"):"";
        const fixed=!V.partGeometry.canConsumeSolidOperand(item,model);
        const option=new Option(item.name+section+" · "+id+(fixed?" · только вычитание":""),"part-"+item.id);
        option.dataset.fixed=String(fixed);
        tool.add(option);
      }
      tool.value=snapshot?"snapshot":"block";
      kind.value=operation.kind;
      kind.disabled=specialized;
      const asMm=metres=>Number(U.mm(metres).toFixed(9));
      if(operation.kind==="bore-resize"){
        row.edgeReference=operation.edge;
        get("op-bore-diameter").value=asMm(operation.diameterM);
        if(bore)get("bore-info").textContent="Исходный Ø "+F.d2(U.mm(bore.diameterM))+" мм · Глубина "+F.d2(U.mm(bore.depthM))+" мм";
      }
      if(faceOffset){
        const {pointM,normal,distanceM}=operation;
        row.offsetFace={pointM,normal};
        get("op-distance").value=asMm(distanceM);
        get("face-point").textContent="X "+F.d2(U.mm(pointM.x))+" · Y "+F.d2(U.mm(pointM.y))+" · Z "+F.d2(U.mm(pointM.z))+" мм";
      }
      if(edgeTreatment){
        row.edgeReference=operation.edge;
        row.chain=operation.chain;
        const mode=get("op-edge-mode"),label=get("edge-size-label"),scope=get("op-chain"),length=get("edge-length");
        const choices=[...row.querySelectorAll("[data-edge-choice]")];
        if(contours)for(const option of mode.options)option.disabled=!contours[option.value]?.length;
        mode.value=operation.mode;
        row.edgeMembers=()=>contours?.[mode.value]??[];
        const syncScope=()=>{
          label.textContent=mode.value==="chamfer"?"Размер фаски, мм":"Радиус, мм";
          const members=row.edgeMembers(),chain=members.length>1?members.map(item=>item.edge):operation.chain;
          get("chain-field").hidden=scope.disabled=!(members.length>1);
          const noun=chain&&({one:"ребро",few:"ребра",many:"рёбер"})[edgePlural.select(chain.length)];
          length.textContent=chain?chain.length+" "+noun+" · "+F.d2(U.mm(chain.reduce((sum,item)=>sum+item.lengthM,0)))+" мм":
            "Длина ребра "+F.d2(U.mm(operation.edge.lengthM))+" мм";
          for(const choice of choices)choice.checked=choice.value===mode.value;
        };
        mode.onchange=()=>{scope.value="";syncScope();changed();V.ui.drawBuilder();};
        for(const choice of choices){
          choice.disabled=mode.querySelector(`[value="${choice.value}"]`).disabled;
          choice.onchange=()=>{mode.value=choice.value;mode.onchange();};
        }
        scope.onchange=()=>V.ui.drawBuilder();
        syncScope();
        get("op-edge-size").value=asMm(operation.sizeM);
      }
      get("op-axis").value=operation.axis??"x";
      get("op-at").value=asMm(operation.atM??0);
      get("op-keep").value=operation.keep??"negative";
      get("op-diameter").value=asMm(operation.radiusM?operation.radiusM*2:.0032);
      get("op-length").value=asMm(operation.lengthM??Math.min(2,2*Math.max(...axes.map(axis=>part.size[axis]))));
      axes.forEach(axis=>{
        row.querySelector('[data-solid-op-size="'+axis+'"]').value=asMm(operation.tool?.sizeM?.[axis]??Math.max(.001,part.size[axis]/2));
        row.querySelector('[data-solid-op-center="'+axis+'"]').value=asMm(operation.tool?.centerM?.[axis]??(axis==="x"?part.size.x/2:0));
        row.querySelector('[data-solid-op-drill-center="'+axis+'"]').value=asMm(operation.centerM?.[axis]??0);
        row.querySelector('[data-solid-op-direction="'+axis+'"]').value=operation.direction?.[axis]??(axis==="z"?1:0);
      });
      function showKind(){
        const plane=isPlane(kind.value),symmetry=kind.value==="symmetry",drill=kind.value==="drill",special=plane||drill||specialized,live=tool.value.startsWith("part-");
        get("split").disabled=get("split").hidden=!plane;
        get("side-label").textContent=symmetry?"Взять за основу":"Оставить сторону";
        get("symmetry-note").hidden=!symmetry;
        get("drill").disabled=get("drill").hidden=!drill;
        get("source").hidden=tool.disabled=special;
        get("tool").disabled=get("tool").hidden=special||tool.value!=="block";
        const subtract=kind.value==="subtract";
        for(const option of tool.options)option.disabled=!special&&!subtract&&option.dataset.fixed==="true";
        const fixed=live&&tool.selectedOptions[0]?.dataset.fixed==="true";
        const blocked=!special&&fixed&&!subtract;
        get("consume").hidden=consume.disabled=!live||!subtract||fixed;
        if(consume.disabled)consume.checked=false;
        tool.setCustomValidity(blocked?protectedTool:"");
        tool.setAttribute("aria-invalid",String(blocked));
        reason.dataset.error=String(blocked);
        const frozen="Предпросмотр фиксирует форму и положение инструмента. ";
        reason.textContent=special?"":blocked?protectedTool:tool.value==="snapshot"?"Форма и положение зафиксированы в истории.":
          !live?"":frozen+(fixed?"Деталь нужна сборке и останется на месте. Доступно только вычитание.":
            subtract&&!consume.checked?"Исходная деталь останется в сборке.":
            "После применения исходная деталь исчезнет из списка деталей.")+
          (!subtract?" Массу результата определяет основа.":"");
        reason.hidden=!reason.textContent;
      }
      kind.onchange=()=>{showKind();changed();};
      tool.onchange=()=>{consume.checked=false;showKind();changed();};
      consume.onchange=()=>{showKind();changed();};
      function move(direction){
        const sibling=direction<0?row.previousElementSibling:row.nextElementSibling;
        if(!sibling)return;
        if(direction<0)rows.insertBefore(row,sibling);
        else rows.insertBefore(sibling,row);
        renumber();changed();kind.focus();
      }
      get("op-up").onclick=()=>move(-1);
      get("op-down").onclick=()=>move(1);
      get("op-remove").onclick=()=>{row.remove();renumber();changed();add.focus();};
      rows.append(row);showKind();renumber();
      return get("op-bore-diameter")??(faceOffset?get("op-distance"):edgeTreatment?get("op-edge-size"):focusedPlane?get("op-at"):kind);
    }
    add.onclick=()=>{changed();append().focus();};
    function read(model){
      const consumed=new Set();
      const values=[...rows.children].map(row=>{
        const kind=row.querySelector("[data-solid-op-kind]").value;
        const number=attribute=>row.querySelector('[data-solid-op-'+attribute+']').valueAsNumber;
        const readVector=attribute=>Object.fromEntries(axes.map(axis=>[axis,
          row.querySelector('[data-solid-op-'+attribute+'="'+axis+'"]').valueAsNumber]));
        const vectorM=attribute=>Object.fromEntries(Object.entries(readVector(attribute)).map(([axis,value])=>[axis,U.m(value)]));
        if(isPlane(kind))return {kind,axis:row.querySelector("[data-solid-op-axis]").value,
          atM:U.m(row.querySelector("[data-solid-op-at]").valueAsNumber),keep:row.querySelector("[data-solid-op-keep]").value,
          ...(kind==="split"&&row.fragmentPointM?{fragmentPointM:row.fragmentPointM}:{})};
        if(kind==="face-offset")return {kind,...row.offsetFace,distanceM:U.m(number("distance"))};
        if(kind==="bore-resize")return {kind,edge:row.edgeReference,diameterM:U.m(number("bore-diameter"))};
        if(kind==="edge-treatment"){
          const scope=row.querySelector("[data-solid-op-chain]");
          const chain=scope.value==="chain"?row.edgeMembers().map(item=>item.edge):row.chain;
          return {kind,edge:row.edgeReference,mode:row.querySelector("[data-solid-op-edge-mode]").value,
            sizeM:U.m(number("edge-size")),...(chain?{chain}:{})};
        }
        if(kind==="drill"){
          const direction=readVector("direction"),length=Math.hypot(...Object.values(direction));
          if(!Number.isFinite(length)||length<1e-8)throw Error("Укажите ненулевое направление сверления.");
          for(const axis of axes)direction[axis]/=length;
          return {kind,centerM:vectorM("drill-center"),direction,radiusM:U.m(number("diameter"))/2,lengthM:U.m(number("length"))};
        }
        const source=row.querySelector("[data-solid-op-tool]").value;
        if(source==="snapshot")return {kind,tool:row.solidSnapshot};
        if(source.startsWith("part-")){
          const id=source.slice(5), item=model.parts.find(candidate=>candidate.id===id);
          if(!item||item.id===part.id||!V.partGeometry.canUseSolidOperand(item))throw Error(missingTool);
          if(kind!=="subtract"||row.querySelector("[data-solid-op-consume]").checked){
            if(!V.partGeometry.canConsumeSolidOperand(item,model))
              throw Error(kind==="subtract"?"Деталь нужна сборке. Снимите флажок удаления исходной детали.":protectedTool);
            consumed.add(id);
          }
          return {kind,tool:V.partGeometry.solidOperand(item,model,part.id)};
        }
        if(source!=="block")throw Error(missingTool);
        return {kind,tool:{sizeM:vectorM("size"),centerM:vectorM("center")}};
      });
      return {values,consumed};
    }
    return {read,append,reset(operations){rows.replaceChildren();operations.forEach(operation=>append(operation));renumber();}};
  }

  const edgeDiagram='<figure class="studio-edge-diagram" hidden><svg viewBox="0 0 250 113" role="img" aria-label="Схема профиля обработки">'+
    '<defs><pattern id="studio-edge-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><path d="M0 0v8" stroke="#b0b4a8"/></pattern></defs>'+
    '<path data-solid-edge-diagram-body fill="url(#studio-edge-hatch)" stroke="#17392d" stroke-width="1.7"/>'+
    '<path data-solid-edge-diagram-path fill="none" stroke="#c04d12" stroke-width="3" stroke-linecap="round"/>'+
    '<path d="M143 24h31m-29-3-3 3 3 3m26-6 3 3-3 3M142 18v15m32-15v43" fill="none" stroke="#17392d" stroke-width="1.1"/>'+
    '<text x="158" y="14" text-anchor="middle" data-solid-edge-diagram-value></text></svg><figcaption>Схема операции</figcaption></figure>';

  function mount(host,part){
    if(!host)return;
    const cad=V.partGeometry.activeCad(part);
    const saved=cad?.kind==="profile-solid"?cad.holes:[];
    const lastOperation=cad?.operations?.at(-1),canEditPlane=isPlane(lastOperation?.kind);
    const session={partId:part.id,model:null,request:null,draft:null,parts:null};
    editing=session;
    const sectionFiles=!!cad?.section?.loops?.length;
    const missingSection=!sectionFiles&&(part.type==="brep"||!!cad?.operations?.length);
    host.innerHTML='<details class="studio-solid"><summary>Операции с телом</summary>'+
      '<header class="studio-edge-heading" hidden><h3>Обработка ребра</h3></header>'+
      '<p>Все размеры в миллиметрах. Начало локальных координат — центр исходной детали.</p>'+
      '<fieldset data-solid-fields><legend>Сквозные отверстия</legend><div data-solid-rows></div>'+
      '<button type="button" class="btn btn-sm" data-solid-add>Добавить отверстие</button></fieldset>'+
      '<fieldset data-solid-op-fields><legend>Последовательность операций</legend><div data-solid-op-rows></div>'+
      '<div class="studio-solid-actions"><button type="button" data-solid-op-add>Добавить операцию</button>'+
      '<button type="button" data-solid-face-select>Сместить грань</button>'+
      '<button type="button" data-solid-split-focus>'+V.lucide.svg("scissors", 15)+' Разрезать плоскостью</button>'+
      '<button type="button" data-solid-symmetry-focus>Симметрия тела</button>'+
      (canEditPlane?'<button type="button" data-solid-plane-edit>'+(lastOperation.kind==="split"?"Изменить последний разрез":"Изменить последнюю симметрию")+'</button>':'')+
      '<button type="button" data-solid-edge-select>Обработать ребро</button>'+
      '<button type="button" data-solid-bore-select>Изменить диаметр отверстия</button></div></fieldset>'+
      '<p class="studio-edge-impact" data-solid-impact role="status" hidden></p>'+edgeDiagram+
      '<details class="studio-solid-section" open><summary>Сечение детали</summary><canvas data-solid-plan hidden width="360" height="138" role="img"></canvas>'+
      '<p data-solid-plan-note></p><p data-solid-size></p></details>'+
      '<p role="status" data-solid-status></p>'+
      '<dl data-solid-pair-measures hidden></dl>'+
      '<details class="studio-plane-result" data-solid-plane-result hidden><summary><h4>Контур разреза</h4></summary>'+
      '<output data-solid-plane-result-station></output>'+
      '<canvas data-solid-plane-canvas width="360" height="150" role="img"></canvas></details>'+
      '<div class="studio-solid-actions studio-solid-submit"><button type="button" data-solid-build>Предпросмотр</button>'+
      '<button type="button" data-solid-apply disabled>Применить</button>'+
      '<button type="button" data-solid-cancel hidden>Отмена</button></div>'+
      (cad?'<div class="studio-solid-files"><span>Файлы сохранённой детали</span><div>'+
      '<button type="button" data-solid-file="step">STEP · мм</button>'+
      '<button type="button" data-solid-file="stl">STL · мм</button>'+
      '<button type="button" data-solid-file="3mf">3MF</button>'+
      ['svg','dxf'].map(format=>'<button type="button" data-solid-file="'+format+'"'+
        (missingSection?' disabled':'')+'>'+(sectionFiles?'Сечение · ':'')+
        format.toUpperCase()+' 1:1</button>').join('')+'</div>'+
      (sectionFiles?'<p>Сечение XY при Z = '+F.d2(U.mm(cad.section.zM))+' мм.</p>':
        missingSection?'<p>Для SVG и DXF требуется сечение сохранённой детали.</p>':'')+'</div>':'')+'</details>';
    const field=name=>host.querySelector("[data-solid-"+name+"]");
    const rows=field("rows"), fields=field("fields"), add=field("add"), build=field("build");
    const apply=field("apply"), cancel=field("cancel"), status=field("status");
    const plan=field("plan"),note=field("plan-note"),sizeLabel=field("size"),opFields=field("op-fields");
    const impact=field("impact"),heading=host.querySelector(".studio-edge-heading");
    const section=host.querySelector(".studio-solid-section"),diagram=host.querySelector(".studio-edge-diagram");
    const planeResult=field("plane-result"),planeCanvas=field("plane-canvas"),planeStationLabel=field("plane-result-station");
    const operations=operationEditor(host,part,markChanged);
    const details=host.querySelector("details");
    details.open=!!cad;
    const summary=()=>{
      delete status.dataset.error;
      status.textContent=cad?"Сохранено · "+F.d2(cad.volumeM3*1e9)+" мм³":"";
      drawPlan(plan,note,sizeLabel,part,cad);
    };
    function clearPreview(){
      if(!session.draft)return;
      session.draft=null;
      session.planeSection=null;
      session.fragments=null;
      session.highlightFragment=null;
      field("pair-measures").hidden=true;
      planeResult.hidden=true;
      session.parts=null;
      apply.disabled=true;
      cancel.hidden=true;
      drawPlan(plan,note,sizeLabel,part,cad);
      V.ui.drawBuilder();
    }
    function markChanged(){
      session.formEdited=true;
      clearPreview();
      build.disabled=!!session.request||!!opFields.querySelector('[data-solid-op-tool][aria-invalid="true"]');
      cancel.hidden=false;
      impact.hidden=true;
      delete status.dataset.error;
      status.textContent=session.selectedEdge||session.selectedPlane?"":"Повторите предпросмотр после правки.";
      updateDiagram();
      if(session.selectedPlane)updatePlane();
    }
    function updateDiagram(){
      const input=session.selectedEdge?.input;
      if(!input||session.selectedEdge.bore)return;
      const rounded=input.closest(".studio-solid-operation").querySelector("[data-solid-op-edge-mode]").value==="fillet";
      const trim=rounded?"A32 32 0 0 1 174 69":"L174 69";
      field("edge-diagram-body").setAttribute("d","M55 37H142"+trim+"V98H55Z");
      field("edge-diagram-path").setAttribute("d","M142 37"+trim);
      field("edge-diagram-value").textContent=input.validity.valid?(rounded?"R ":"")+F.d2(input.valueAsNumber)+" мм":"";
    }
    function reportError(error){
      status.dataset.error="true";
      status.textContent=error.message;
      status.scrollIntoView({block:"center",inline:"nearest"});
    }
    function updatePlane(){
      const plane=session.selectedPlane;
      const {input,bounds,slider,axisControl,hint,stock,kind}=plane;
      const axis=axisControl.value,atM=U.m(input.valueAsNumber),keep=plane.side();
      const half=bounds.size[axis]/2,low=bounds.c[axis]-half,high=bounds.c[axis]+half;
      const mirror=kind==="symmetry",margin=Math.min(half*.2,.00005),epsilon=1e-9;
      slider.min=String(U.mm(mirror&&keep==="positive"?low:low+margin));
      slider.max=String(U.mm(mirror&&keep==="negative"?high:high-margin));
      slider.value=Number.isFinite(atM)?String(U.mm(atM)):String(U.mm(bounds.c[axis]));
      const progress=(slider.valueAsNumber-Number(slider.min))/(Number(slider.max)-Number(slider.min));
      slider.style.setProperty("--pct",100*progress+"%");
      const within=mirror?atM>=low-epsilon&&atM<=high+epsilon:atM>low&&atM<high;
      const hasMaterial=!mirror||(keep==="negative"?atM>low+epsilon:atM<high-epsilon);
      const inside=input.validity.valid&&within&&hasMaterial;
      const issue=keep==="both"?V.partGeometry.splitPairIssue(part,plane.base):"";
      hint.hidden=!issue&&(inside||!Number.isFinite(atM));
      hint.textContent=issue||(hint.hidden?"":within&&!hasMaterial?"На выбранной стороне нет материала.":
        "Координата должна быть между "+signedMm(low)+" и "+signedMm(high)+" мм.");
      if(keep==="both")build.disabled=!!session.request||!!issue;
      plane.operation=inside?{kind,axis,atM,keep}:null;
      const sample=mirror?Math.min(high-epsilon,Math.max(low+epsilon,atM)):atM;
      plane.segments=inside?V.sections.localPlane(stock,axis,sample):[];
      V.ui.drawBuilder();
    }

    function canStartPlane(replace=false){
      if(!active(session)||session.request)return false;
      if(session.formEdited){reportError(Error("Сначала примените или отмените правки в этой панели."));return false;}
      if(!replace&&(cad?.operations?.length??0)>=16){reportError(Error("Освободите место в истории операций."));return false;}
      return true;
    }
    function enterPlane(kind,returnControl,{source=part,model=V.ui.State.model,previous}={}){
      const G=V.partGeometry,origin={x:0,y:0,z:0};
      const stock=G.mesh({...source,position:origin,rotation:origin}),bounds=V.render3d.meshBounds(stock);
      if(!bounds.size||axes.some(axis=>!(bounds.size[axis]>0))){reportError(Error("У детали нет объёма для этой операции."));return;}
      V.studioParts.stopFacePick();markChanged();
      if(previous)operations.reset(cad.operations.slice(0,-1));
      const input=operations.append(previous??{kind,axis:"x",atM:bounds.c.x,keep:"negative"},undefined,true,undefined,kind==="split"&&!previous);
      const row=input.closest(".studio-solid-operation");row.classList.add("plane-active-draft");
      const get=key=>row.querySelector("[data-solid-"+key+"]");
      const slider=get("plane-slider"),axisControl=get("op-axis"),keepControl=get("op-keep");
      const {viewMode,userYaw,userPitch}=V.ui.State;
      const toWorld=points=>G.worldSegments(part,model,points.flatMap(p=>axes.map(axis=>p[axis])));
      session.selectedPlane={kind,returnControl,input,slider,axisControl,keepControl,hint:get("plane-hint"),stock,bounds,toWorld,
        base:model,baseSnapshot:JSON.stringify(model),renderStock:previous?source:null,
        side:()=>row.querySelector("[data-solid-plane-side]:checked")?.value??keepControl.value,
        edges:V.studioParts.meshFeatureEdges(stock),focusPoints:toWorld(stock.verts),zoom:1,showMeasurements:true,
        previousView:[viewMode??"iso",userYaw,userPitch]};
      for(const radio of row.querySelectorAll("[data-solid-plane-axis]")){
        radio.checked=radio.value===axisControl.value;
        radio.oninput=()=>{
          axisControl.value=radio.value;
          const axis=radio.value,centre=bounds.c[axis],radius=bounds.size[axis]/2;
          if(Math.abs(U.m(input.valueAsNumber)-centre)>radius||!Number.isFinite(input.valueAsNumber))
            input.value=Number(U.mm(centre).toFixed(9));
        };
      }
      for(const radio of row.querySelectorAll("[data-solid-plane-side]")){
        radio.checked=radio.value===keepControl.value;
        radio.oninput=()=>{keepControl.value=radio.value==="both"?"negative":radio.value;};
      }
      slider.oninput=()=>{input.value=Number(slider.valueAsNumber.toFixed(6));};
      heading.querySelector("h3").textContent=kinds[kind];heading.hidden=false;section.open=false;
      planeResult.querySelector("h4").textContent=kind==="symmetry"?"Контур стыка":"Контур разреза";
      planeResult.open=!matchMedia("(max-width: 760px)").matches;
      V.ui.setBuilderView("iso",V.ui.edgeIsoOffset()+Math.PI);status.textContent="";
      if(!matchMedia("(pointer: coarse)").matches)input.focus({preventScroll:true});
      updatePlane();
    }
    field("split-focus").onclick=event=>{if(canStartPlane())enterPlane("split",event.currentTarget);};
    field("symmetry-focus").onclick=event=>{if(canStartPlane())enterPlane("symmetry",event.currentTarget);};
    if(canEditPlane)field("plane-edit").onclick=async event=>{
      if(!canStartPlane(true))return;
      const control=event.currentTarget,model=V.ui.State.model,snapshot=JSON.stringify(model);
      const request=session.request=new AbortController();
      fields.disabled=opFields.disabled=build.disabled=true;cancel.hidden=false;
      delete status.dataset.error;status.textContent="Восстанавливаем тело до последней операции…";
      try{
        const prefix=await V.cadBridge.solid(part,saved,request.signal,cad.operations.slice(0,-1));
        if(request.signal.aborted||!active(session)||session.request!==request)return;
        if(V.ui.State.model!==model||JSON.stringify(model)!==snapshot){reportError(Error("Сборка изменилась. Откройте операцию заново."));return;}
        session.request=null;fields.disabled=opFields.disabled=build.disabled=false;
        enterPlane(lastOperation.kind,control,{source:{...part,cad:prefix},model,previous:lastOperation});
      }catch(error){
        if(active(session)&&!request.signal.aborted)reportError(error);
      }finally{
        if(active(session)&&session.request===request){
          session.request=null;fields.disabled=opFields.disabled=build.disabled=false;cancel.hidden=!session.formEdited;
        }
      }
    };
    function renumber(){
      [...rows.children].forEach((row,i)=>{
        row.querySelector("legend").textContent="Отверстие "+(i+1);
        row.querySelector("button").setAttribute("aria-label","Удалить отверстие "+(i+1));
      });
      add.disabled=rows.children.length>=12;
    }
    function addRow(hole={x:0,y:0,radiusM:.001}){
      const row=document.createElement("fieldset");
      row.className="studio-solid-hole";
      row.innerHTML='<legend></legend><label>X<input type="number" step="any" min="-2000" max="2000" required></label>'+
        '<label>Y<input type="number" step="any" min="-2000" max="2000" required></label>'+
        '<label>R<input type="number" step="any" min="0.2" max="500" required></label>'+
        '<button type="button" class="btn btn-sm" title="Удалить отверстие">'+V.lucide.svg("x", 14)+'</button>';
      const inputs=row.querySelectorAll("input");
      [hole.x,hole.y,hole.radiusM].forEach((v,i)=>{inputs[i].value=Number((v*1000).toFixed(9));});
      row.querySelector("button").onclick=()=>{
        row.remove();renumber();markChanged();add.focus();
      };
      rows.append(row);renumber();
      return inputs[0];
    }
    saved.forEach(addRow);
    operations.reset(cad?.operations??[]);
    summary();
    for(const button of host.querySelectorAll("[data-solid-file]")){
      button.onclick=async()=>{
        const format=button.dataset.solidFile;
        const label=button.textContent;
        button.disabled=true;
        button.textContent=format.toUpperCase()+"…";
        try{
          const live=V.ui.State.model.parts.find(item=>item.id===part.id);
          if(!live)throw Error("Выберите сохранённую деталь.");
          await V.cadBridge.downloadPart(live,format);
        }catch(error){
          if(active(session))reportError(error);
        }finally{
          button.textContent=label;
          button.disabled=false;
        }
      };
    }
    add.onclick=()=>{markChanged();addRow().focus();};
    fields.oninput=markChanged;
    opFields.oninput=markChanged;
    details.ontoggle=()=>{
      if(details.open)return;
      if(!cancel.hidden)cancel.click();
      else if(V.studioParts.isPickingEdge())V.studioParts.stopFacePick();
    };
    field("face-select").onclick=event=>{
      if(!active(session)||session.request)return;
      if(session.formEdited){reportError(Error("Сначала примените или отмените правки в этой панели."));return;}
      if((cad?.operations?.length??0)>=16){reportError(Error("Освободите место в истории операций."));return;}
      V.studioParts.startFacePick(event.currentTarget,(face,pointerType)=>{
        if(!active(session))return;
        markChanged();
        const input=operations.append({kind:"face-offset",...face,distanceM:.005});
        session.face=face;
        session.faceInput=input;
        if(pointerType!=="touch")input.focus({preventScroll:true});
        V.ui.drawBuilder();
      });
    };
    async function readContour(base,candidate,pointerType,boreMode){
      if(!active(session)||V.ui.State.model!==base||session.request)return;
      const request=session.request=new AbortController();
      fields.disabled=true;opFields.disabled=true;build.disabled=true;cancel.hidden=false;
      delete status.dataset.error;
      status.textContent=boreMode?"Измеряем отверстие…":"Проверяем касательные рёбра…";
      try{
        const result=boreMode?await V.cadBridge.solidBoreInfo(part,candidate.edge,request.signal):
          await V.cadBridge.solidEdgeContours(part,candidate.edge,request.signal);
        if(!active(session)||request.signal.aborted)return;
        if(V.ui.State.model!==base){status.textContent="Сборка изменилась. Повторите выбор ребра.";return;}
        let input;
        const bore=result.bore;
        if(boreMode){
          input=operations.append({kind:"bore-resize",diameterM:bore.diameterM,edge:candidate.edge},undefined,false,bore);
        }else{
          const mode=result.chamfer?.length?"chamfer":"fillet";
          if(!result[mode]?.length)throw Error("Это ребро не поддерживает фаску или скругление.");
          const contours=Object.fromEntries(Object.entries(result).map(([key,group])=>[key,group?.map(({edge,segmentsM})=>
            ({edge,points:V.partGeometry.worldSegments(part,base,segmentsM)}))]));
          input=operations.append({kind:"edge-treatment",mode,sizeM:.001,edge:candidate.edge},contours);
        }
        markChanged();
        input.closest(".studio-solid-operation").classList.add("edge-active-draft");
        const {viewMode,userYaw,userPitch}=V.ui.State;
        session.selectedEdge={candidate,input,bore,zoom:1,initialView:!userYaw&&!userPitch,showMeasurements:true,
          previousView:[viewMode??"iso",userYaw,userPitch],
          measurements:edgeMeasurements(part,base,candidate.edge)};
        if(bore){
          session.selectedEdge.axis=V.partGeometry.worldFace(part,base,bore.centerM,bore.direction);
          session.selectedEdge.measurements.diameterM=bore.diameterM;
        }
        heading.querySelector("h3").textContent=boreMode?"Диаметр отверстия":"Обработка ребра";
        heading.hidden=false;diagram.hidden=boreMode;section.open=false;
        delete status.dataset.error;
        status.textContent="";
        updateDiagram();
        fields.disabled=false;opFields.disabled=false;
        if(pointerType!=="touch")input.focus({preventScroll:true});
        V.ui.drawBuilder();
      }catch(error){if(active(session)&&!request.signal.aborted)reportError(error);}
      finally{
        if(active(session)&&session.request===request){
          session.request=null;fields.disabled=false;opFields.disabled=false;build.disabled=false;
          cancel.hidden=!session.formEdited;
        }
      }
    }
    async function selectEdge(event){
      if(!active(session)||session.request)return;
      if(V.studioParts.isPickingSupport()){V.studioParts.stopFacePick(true);return;}
      if(session.formEdited){reportError(Error("Сначала примените или отмените правки в этой панели."));return;}
      if((cad?.operations?.length??0)>=16){reportError(Error("Освободите место в истории операций."));return;}
      const button=event.currentTarget,base=V.ui.State.model,boreMode=button.hasAttribute("data-solid-bore-select");
      const request=session.request=new AbortController();
      fields.disabled=true;opFields.disabled=true;build.disabled=true;cancel.hidden=false;
      delete status.dataset.error;
      status.textContent="Читаем рёбра тела…";
      try{
        const available=await V.cadBridge.solidEdges(part,request.signal);
        const edges=boreMode?available.filter(({edge})=>edge.curveType==="CIRCLE"):available;
        if(!active(session)||request.signal.aborted)return;
        if(V.ui.State.model!==base){status.textContent="Сборка изменилась. Повторите выбор ребра.";return;}
        if(!edges.length)throw Error(boreMode?"У тела нет круглых кромок для выбора.":"У тела нет доступных рёбер для этой операции.");
        const geometry=V.partGeometry;
        session.edges=edges.map(({edge,segmentsM})=>({edge,points:geometry.worldSegments(part,base,segmentsM)}));
        session.edgePoints=(boreMode?available.map(({segmentsM})=>({points:geometry.worldSegments(part,base,segmentsM)})):session.edges).flatMap(({points})=>points);
        summary();
        V.studioParts.startFacePick(button,(candidate,pointerType)=>readContour(base,candidate,pointerType,boreMode),true);
      }catch(error){if(active(session)&&!request.signal.aborted)reportError(error);}
      finally{
        if(active(session)&&session.request===request){
          session.request=null;fields.disabled=false;opFields.disabled=false;build.disabled=false;
          cancel.hidden=!session.formEdited;
        }
      }
    }
    field("edge-select").onclick=field("bore-select").onclick=selectEdge;
    const readHoles=()=>[...rows.children].map(row=>{
      const [x,y,radiusM]=[...row.querySelectorAll("input")].map(input=>U.m(input.valueAsNumber));
      return {x,y,radiusM};
    });
    build.onclick=async()=>{
      if(!active(session)||session.request)return;
      V.studioParts.stopFacePick();
      const invalid=host.querySelector("input:invalid,select:invalid");
      if(invalid){invalid.reportValidity();return;}
      if(session.selectedPlane&&!session.selectedPlane.operation){
        reportError(Error(session.selectedPlane.kind==="split"?"Плоскость разреза должна проходить внутри тела.":session.selectedPlane.hint.textContent));return;
      }
      const holes=readHoles();
      clearPreview();
      session.model=V.ui.State.model;
      const source=session.model.parts.find(item=>item.id===part.id);
      if(!source)return;
      const request=session.request=new AbortController();
      fields.disabled=true;opFields.disabled=true;build.disabled=true;cancel.hidden=false;
      delete status.dataset.error;
      status.textContent="Строим тело…";
      try{
        const {values,consumed}=operations.read(session.model);
        const plane=session.selectedPlane;
        const planeControls=()=>plane&&[plane.side(),plane.slider.value,
          plane.input.closest("fieldset.studio-solid-operation").querySelector("[data-solid-plane-axis]:checked")?.value];
        const pair=plane?.side()==="both";
        if(pair){
          if(plane.base!==session.model||plane.baseSnapshot!==JSON.stringify(session.model))
            throw Error("Сборка изменилась. Отмените разрез и откройте его заново.");
          const issue=V.partGeometry.splitPairIssue(source,session.model,consumed);
          if(issue)throw Error(issue);
        }
        const modelSnapshot=JSON.stringify(session.model);
        const snapshot=JSON.stringify([holes,values,[...consumed],planeControls()]);
        const isFresh=()=>{
          if(!current(session)||JSON.stringify(session.model)!==modelSnapshot)return false;
          const live=operations.read(session.model);
          return snapshot===JSON.stringify([readHoles(),live.values,[...live.consumed],planeControls()]);
        };
        const anchored=followedAnchors(session.model,source,holes,values);
        const guided=!!plane;
        const station=pair?{axis:values.at(-1).axis,atM:values.at(-1).atM}:null;
        const maxFragments=64-session.model.parts.filter(item=>item.id!==source.id&&!consumed.has(item.id)).length;
        const split=pair?await V.cadBridge.splitFragments(source,holes,request.signal,values.slice(0,-1),station,maxFragments):null;
        const {cad:result,movedAnchors,cutSection}=pair?{movedAnchors:new Map(),cutSection:split.cutSection}:
          guided||anchored?.anchors.length||values.at(-1)?.kind==="bore-resize"?
          await V.cadBridge.solidPreview(source,holes,request.signal,values,anchored?.anchors,anchored?.previousEdgeTreatment,
            {cutSection:guided,previousBoreResize:anchored?.previousBoreResize}):
          {cad:await V.cadBridge.solid(source,holes,request.signal,values),movedAnchors:new Map()};
        if(request.signal.aborted)return;
        if(!isFresh()){
          status.textContent="Сборка изменилась. Повторите предпросмотр.";
          return;
        }
        const assembly=pair?V.partGeometry.splitFragmentsAssembly(session.model,source,split.fragments,station,()=>V.customParts.sample("box").id,consumed):null;
        const draft=assembly?.primary??{...source,cad:result};
        const parts=assembly?.parts??partList(session.model,draft,consumed,movedAnchors);
        V.partGeometry.validate(parts);
        const fragments=assembly?[assembly.primary,...assembly.companions]:null;
        Object.assign(session,{draft,parts,isFresh,fragments,planeSection:cutSection});
        apply.disabled=false;
        const linked=new Set(session.model.parts.filter(item=>(item.joint||item.mount)&&!item.supportConflict).map(item=>item.id));
        const lost=parts.filter(item=>linked.has(item.id)&&item.supportConflict).length;
        const moved=[...movedAnchors.values()].filter(Boolean).length;
        const showImpact=(guided||!!session.selectedEdge)&&lost>0;
        impact.hidden=!showImpact;
        const noun=({one:"крепление теряет",few:"крепления теряют",many:"креплений теряют"})[edgePlural.select(lost)];
        impact.textContent=showImpact?lost+" "+noun+" опору":"";
        const count=fragments?.length;
        status.textContent=(pair?"Предпросмотр · "+count+" "+({one:"деталь",few:"детали",many:"деталей"})[edgePlural.select(count)]:"Предпросмотр · "+F.d2(result.volumeM3*1e9)+" мм³")+
          (consumed.size?" · исходных деталей будет убрано: "+consumed.size:"")+
          (assembly?.reparented?" · креплений перенесено на новые детали: "+assembly.reparented:"")+
          (moved?" · креплений перемещено: "+moved:"")+
          (lost&&!showImpact?" · деталей без опоры: "+lost:"");
        if(pair){
          const measures=field("pair-measures");
          measures.replaceChildren();
          const bySide=["negative","positive"].flatMap(side=>fragments.filter(p=>p.cad.operations.at(-1).keep===side));
          for(const fragment of bySide){
            const cache=fragment.cad,side=cache.operations.at(-1).keep;
            const title=document.createElement("dt"),value=document.createElement("dd"),button=document.createElement("button");
            button.type="button";
            button.dataset.solidFragment=fragment.id;
            button.dataset.side=side;
            button.textContent="Часть "+(fragments.indexOf(fragment)+1)+" · "+(side==="negative"?"до плоскости (−)":"после плоскости (+)");
            button.setAttribute("aria-label","Подсветить в 3D. "+button.textContent);
            button.setAttribute("aria-pressed","false");
            button.onclick=event=>{
              session.highlightFragment=session.highlightFragment===fragment.id?null:fragment.id;
              for(const item of measures.querySelectorAll("button"))item.setAttribute("aria-pressed",String(item.dataset.solidFragment===session.highlightFragment));
              V.ui.drawBuilder();
              if(event.detail&&session.highlightFragment&&matchMedia("(max-width: 760px)").matches){
                const canvas=document.getElementById("builder-canvas"),bounds=canvas.getBoundingClientRect();
                const workbench=canvas.closest("#scr-builder"),area=workbench.getBoundingClientRect();
                const top=Math.max(area.top,document.querySelector(".topbar").getBoundingClientRect().bottom);
                const visible=Math.min(bounds.bottom,area.bottom,innerHeight)-Math.max(bounds.top,top);
                if(visible<bounds.height*.8)workbench.scrollBy({top:bounds.top-top,behavior:"instant"});
              }
            };
            title.append(button);
            value.textContent=F.d2(cache.volumeM3*1e9)+" мм³ · "+cadDimensions(cache);
            measures.append(title,value);
          }
          measures.hidden=false;
        }
        drawPlan(plan,note,sizeLabel,draft,draft.cad);
        if(cutSection){
          planeResult.hidden=false;planeStationLabel.textContent=planeStation(cutSection);
          drawPlaneContour(planeCanvas,cutSection,planeResult.querySelector("h4").textContent);
        }
        V.ui.drawBuilder();
      }catch(error){
        if(active(session)&&!request.signal.aborted)reportError(error);
      }finally{
        if(active(session)&&session.request===request){
          session.request=null;fields.disabled=false;opFields.disabled=false;build.disabled=false;
        }
      }
    };
    cancel.onclick=()=>{
      const edgeControl=session.selectedEdge?.bore?field("bore-select"):session.selectedEdge?field("edge-select"):null;
      const planeControl=session.selectedPlane?.returnControl;
      session.request?.abort();
      session.request=null;fields.disabled=opFields.disabled=build.disabled=false;
      V.studioParts.stopFacePick();
      clearPreview();
      cancel.hidden=true;
      rows.replaceChildren();
      operations.reset(cad?.operations??[]);
      restoreEdgeView(session);
      session.formEdited=false;session.face=null;session.selectedEdge=null;session.edges=null;session.edgePoints=null;
      session.selectedPlane=null;session.planeSection=null;planeResult.hidden=true;
      heading.hidden=diagram.hidden=impact.hidden=true;section.open=true;
      saved.forEach(addRow);renumber();summary();
      V.ui.drawBuilder();
      edgeControl?.focus({preventScroll:true});
      if(planeControl)planeControl.focus({preventScroll:true});
    };
    apply.onclick=async()=>{
      if(!session.draft||session.request)return;
      const request=session.request=new AbortController();
      try{
        if(!session.isFresh()){
          clearPreview();cancel.hidden=false;status.textContent="Сборка изменилась. Повторите предпросмотр.";return;
        }
        fields.disabled=true;opFields.disabled=true;build.disabled=true;apply.disabled=true;
        delete status.dataset.error;
        status.textContent=session.fragments?"Сохраняем детали…":"Сохраняем тело…";
        const base=session.model;
        const saved=await V.ui.applyAssembly(base,{...base,parts:session.parts},"custom-"+part.id,request.signal);
        if(request.signal.aborted||!active(session))return;
        if(!saved){status.textContent="Сохранение отменено.";return;}
        V.ui.renderTree();
        V.ui.renderInspector();
        V.ui.drawBuilder();
        V.ui.toast(session.fragments?"Детали сохранены. Масса и центр масс обновлены.":"Точное тело сохранено. Масса и центр масс обновлены.");
        document.querySelector("[data-studio-solid] summary")?.focus({preventScroll:true});
      }catch(error){
        if(!request.signal.aborted&&active(session))reportError(error.name==="QuotaExceededError"?
          Error("Браузеру не хватило места. Деталь не сохранена."):error);
      }finally{
        if(active(session)&&session.request===request){
          session.request=null;fields.disabled=false;opFields.disabled=false;build.disabled=false;
          apply.disabled=!session.draft;
        }
      }
    };
  }

  function faceMark(model){
    const session=editing;
    if(!session||!active(session))return null;
    const operation=session.draft?.cad.operations.at(-1),draft=session.draft&&operation?.kind==="face-offset";
    const face=draft?operation:session.faceInput?.isConnected?session.face:null;
    const part=face&&model.parts.find(item=>item.id===session.partId);
    if(!part)return null;
    const point=draft?pointAt(face.pointM,face.normal,operation.distanceM):face.pointM;
    return {...V.partGeometry.worldFace(part,model,point,face.normal),distanceM:draft?operation.distanceM:0};
  }

  function pickedEdge(){
    if(!editing||!active(editing))return null;
    return editing.selectedEdge?.input.isConnected?editing.selectedEdge:null;
  }
  function pickedPlane(){
    if(!editing||!active(editing))return null;
    const plane=editing.selectedPlane;
    return plane?.input.isConnected?plane:null;
  }
  const focusedOperation=()=>pickedEdge()??pickedPlane();

  function planeOverlay(){
    const draft=pickedPlane();
    if(!draft?.operation)return null;
    const {operation,bounds,toWorld,edges}=draft,{axis,atM,keep}=operation;
    const section=editing.planeSection;
    if(draft.guide?.operation===operation&&draft.guide.section===section)
      return {...draft.guide,showMeasurements:draft.showMeasurements,highlightFragment:editing.highlightFragment};
    const [u,v]=axes.filter(key=>key!==axis),{c,size}=bounds;
    const extension=Math.max(size[u],size[v])*.14;
    const rect=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>({...c,[axis]:atM,
      [u]:c[u]+a*(size[u]/2+extension),[v]:c[v]+b*(size[v]/2+extension)}));
    const segments=section?section.loops.flatMap(loop=>loop.map((point,i)=>[point,loop[(i+1)%loop.length]])):draft.segments;
    const outline=toWorld(segments.flatMap(segment=>segment.map(([a,b])=>({[axis]:atM,[u]:a,[v]:b}))));
    const sign=keep==="negative"?1:-1,mirror=operation.kind==="symmetry",pair=keep==="both",clipped=[];
    const side=mirror?-sign:sign;
    const reflect=point=>({...point,[axis]:2*atM-point[axis]});
    for(const [a,b] of pair?[]:edges){
      const da=(a[axis]-atM)*side,db=(b[axis]-atM)*side;
      if(da<=0&&db<=0)continue;
      if(da>=0&&db>=0){clipped.push(a,b);continue;}
      const t=da/(da-db),hit=Object.fromEntries(axes.map(key=>[key,a[key]+(b[key]-a[key])*t]));
      clipped.push(hit,da>0?a:b);
    }
    const reflected=mirror?clipped.map(reflect):[];
    let fit,dimensions=bounds;
    if(mirror&&editing.draft){
      const origin={x:0,y:0,z:0};
      const mesh=V.partGeometry.mesh({...editing.draft,position:origin,rotation:origin});
      dimensions=V.render3d.meshBounds(mesh);
      fit=toWorld(mesh.verts);
    }else if(mirror)fit=[...draft.focusPoints,...toWorld(reflected)];
    const arrows=pair?[]:toWorld([{...c,[axis]:atM+sign*size[axis]*.04},
      {...c,[axis]:atM+sign*size[axis]*.25}]);
    const rims=section?.rims?.map(({centreM,diameterM,witnessM})=>({
      side:(centreM[axis]-atM)*sign>1e-9?"reflected":"source",
      diameterM,points:toWorld(witnessM)
    }))??[];
    draft.guide={operation,section,fragmentIds:editing.fragments?.map(p=>p.id),polygon:toWorld(rect),outline,removed:mirror||pair?[]:toWorld(clipped),
      reflected:toWorld(reflected),fit,arrows,label:planeStation(operation),
      measurements:{bounds:dimensions,toWorld:point=>toWorld([point])[0],rims,symmetry:mirror}};
    return {...draft.guide,showMeasurements:draft.showMeasurements,highlightFragment:editing.highlightFragment};
  }
  function edgeMeasurements(part,model,edge){
    const G=V.partGeometry,origin={x:0,y:0,z:0};
    const {verts}=G.mesh({...part,position:origin,rotation:origin});
    const bounds=V.render3d.meshBounds({verts});
    const hole=edge.curveType==="CIRCLE"&&G.activeCad(part)?.holes?.find(({x,y,radiusM})=>
      edge.witnessM.every(p=>Math.abs(Math.hypot(p.x-x,p.y-y)-radiusM)<1e-6&&Math.abs(p.z-edge.witnessM[0].z)<1e-6));
    const toWorld=p=>G.worldFace(part,model,p,{x:0,y:0,z:1}).point;
    return {bounds,toWorld,diameterM:hole?2*hole.radiusM:null};
  }
  function edgeOverlay(){
    if(!editing||!active(editing))return null;
    const picked=pickedEdge(),row=picked?.input.closest(".studio-solid-operation");
    const group=row?.edgeMembers?.()??[];
    let selected=picked?.candidate,measurements=picked?.measurements;
    if(picked?.bore){
      const diameterM=editing.draft?.cad.operations.at(-1)?.diameterM??picked.bore.diameterM;
      if(picked.rim?.diameterM!==diameterM){
        const {point,normal:n}=picked.axis,seed=selected.points[0];
        const height=axes.reduce((sum,k)=>sum+(seed[k]-point[k])*n[k],0);
        const center=Object.fromEntries(axes.map(k=>[k,point[k]+height*n[k]]));
        const r=Object.fromEntries(axes.map(k=>[k,seed[k]-center[k]]));
        const tangent={x:n.y*r.z-n.z*r.y,y:n.z*r.x-n.x*r.z,z:n.x*r.y-n.y*r.x};
        const scale=diameterM/(2*Math.hypot(r.x,r.y,r.z));
        const ring=Array.from({length:96},(_,i)=>{
          const a=i*Math.PI/48;
          return Object.fromEntries(axes.map(k=>[k,center[k]+scale*(r[k]*Math.cos(a)+tangent[k]*Math.sin(a))]));
        });
        picked.rim={diameterM,points:ring.flatMap((p,i)=>[p,ring[(i+1)%ring.length]])};
      }
      selected={...selected,points:picked.rim.points,bore:true};measurements={...measurements,diameterM};
    }
    return {edges:V.studioParts.isPickingEdge()?editing.edges??[]:[],guides:group.length>1?group:[],
      selected,measurements:picked?.zoom==null?null:measurements,showMeasurements:picked?.showMeasurements};
  }
  const edgeFocus=()=>planeOverlay()?.fit??pickedPlane()?.focusPoints??editing?.edgePoints??[];
  const workbenchZoom=()=>focusedOperation()?.zoom??null;
  function zoomEdge(factor){
    const picked=focusedOperation();
    if(picked?.zoom==null)return false;
    picked.zoom=Math.max(.65,Math.min(3,picked.zoom*factor));
    return true;
  }

  function toggleEdgeContext(){
    const picked=focusedOperation();
    if(picked)picked.zoom=picked.zoom===null?1:null;
  }

  function fitEdge(){
    const picked=focusedOperation();
    if(picked?.zoom==null)return false;
    picked.zoom=1;
    return true;
  }

  function takeInitialView(){
    const picked=pickedEdge();
    if(!picked?.initialView)return null;
    picked.initialView=false;
    return picked.candidate;
  }

  function toggleMeasurements(){
    const picked=focusedOperation();
    if(picked?.zoom==null)return false;
    picked.showMeasurements=!picked.showMeasurements;
    return true;
  }

  V.studioSolid={mount,close,preview,faceMark,edgeOverlay,planeOverlay,edgeFocus,workbenchZoom,edgePreviewZoom:workbenchZoom,
    zoomEdge,toggleEdgeContext,fitEdge,takeInitialView,toggleMeasurements,
    showMeasurements:()=>focusedOperation()?.showMeasurements,isEdgeOperation:()=>!!pickedEdge(),
    isPlaneOperation:()=>!!pickedPlane(),isSymmetryOperation:()=>pickedPlane()?.kind==="symmetry",isWorkbench:()=>!!focusedOperation()};
})(globalThis);
