(function (root) {
  "use strict";
  const VZ=root.VZ, C=VZ.core;
  const copy=v=>JSON.parse(JSON.stringify(v));
  const byId=id=>document.getElementById(id);
  const initialSections=()=>[{t:0,w:.06,h:.06},{t:.16,w:1,h:1},{t:.72,w:1,h:1},{t:1,w:.2,h:.2}];
  let form,draft,selected=1,cadJob;
  let history=[], position=-1;

  function remember(model){
    const text=JSON.stringify(model);
    const selection=VZ.ui.State.selection;
    if(history[position]?.text===text){history[position].selection=selection;return;}
    history.splice(position+1);history.push({text,selection});
    while(history.length>24 || (history.length>2 && history.reduce((n,s)=>n+s.text.length,0)>6000000))history.shift();
    position=history.length-1;
  }
  function stepHistory(delta){
    if(position+delta<0 || position+delta>=history.length)return;
    position+=delta;
    VZ.ui.State.model=JSON.parse(history[position].text);
    VZ.ui.State.selection=history[position].selection;
    VZ.ui.touch(false);VZ.ui.renderAll();refresh();
  }
  function download(name,body,type){
    const href=URL.createObjectURL(new Blob([body],{type}));
    const a=document.createElement("a");a.href=href;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(href),1500);
  }
  function exportObj(){
    const mesh=VZ.render3d.buildMesh(VZ.ui.State.model);
    const lines=["# VZLET LAB: millimetres, x nose to tail, y right, z up"];
    for(const p of mesh.verts)lines.push("v "+[p.x,p.y,p.z].map(v=>(v*1000).toFixed(4)).join(" "));
    let part;
    for(const f of mesh.faces){if(part!==f.part){part=f.part;lines.push("g "+part);}lines.push("f "+f.v.map(i=>i+1).join(" "));}
    download("vzlet-model-mm.obj",lines.join("\n"),"text/plain");
  }
  function parseObj(text){
    const vertices=[],faces=[];
    for(const line of text.split(/\r?\n/)){
      const [op,...args]=line.split("#")[0].trim().split(/\s+/);
      if(op==="v")vertices.push({x:Number(args[0])/1000,y:Number(args[1])/1000,z:Number(args[2])/1000});
      if(op==="f")faces.push(args.map(v=>{const i=Number(v.split("/")[0]);return i<0?vertices.length+i:i-1;}));
    }
    if(!vertices.length||!faces.length)throw Error("В OBJ нужны вершины v и грани f");
    const center=vertices.reduce((s,p)=>({x:s.x+p.x/vertices.length,y:s.y+p.y/vertices.length,z:s.z+p.z/vertices.length}),{x:0,y:0,z:0});
    return {vertices:vertices.map(p=>({x:p.x-center.x,y:p.y-center.y,z:p.z-center.z})),faces};
  }
  async function commit(base,model,signal){
    if(!await VZ.ui.applyAssembly(base,C.readModel(model),VZ.ui.State.selection,signal))return false;
    VZ.ui.renderAll();refresh();return true;
  }
  function drawSection(){
    const v=draft[selected], fuse=VZ.ui.State.model.fuselage;
    byId("cad-x").value=Math.round(v.t*fuse.length*1000);
    byId("cad-width").value=(v.w*fuse.width*1000).toFixed(1);
    byId("cad-height").value=(v.h*fuse.height*1000).toFixed(1);
    byId("cad-x").disabled=selected===0||selected===draft.length-1;
    byId("cad-remove").disabled=byId("cad-x").disabled;
    const ctx=byId("cad-preview").getContext("2d"),w=600,h=150;
    ctx.clearRect(0,0,w,h);ctx.fillStyle="#f4f5f2";ctx.fillRect(0,0,w,h);ctx.strokeStyle="#a8b6bf";
    const scale=Math.min(410/fuse.length,110/(fuse.height*Math.max(...draft.map(p=>p.h))));
    const y=(p,side)=>75+(side*fuse.height*p.h*scale/2);
    ctx.beginPath();draft.forEach((p,i)=>i?ctx.lineTo(15+p.t*410,y(p,1)):ctx.moveTo(15,y(p,1)));
    draft.slice().reverse().forEach(p=>ctx.lineTo(15+p.t*410,y(p,-1)));ctx.closePath();ctx.fillStyle="#dae4ea";ctx.fill();ctx.stroke();
    ctx.strokeStyle="#c24f27";ctx.beginPath();ctx.moveTo(15+v.t*410,y(v,-1));ctx.lineTo(15+v.t*410,y(v,1));ctx.stroke();
    const scale2=52/Math.max(v.w*fuse.width,v.h*fuse.height);
    ctx.beginPath();ctx.ellipse(520,75,scale2*v.w*fuse.width,scale2*v.h*fuse.height,0,0,2*Math.PI);ctx.stroke();
  }
  function list(){
    const select=byId("cad-station");select.replaceChildren();
    draft.forEach((p,i)=>select.add(new Option((i+1)+" · "+Math.round(100*p.t)+" % длины",String(i))));
    select.value=String(selected);drawSection();
  }
  function refresh(){
    const m=VZ.ui.State.model;
    draft=copy(m.fuselage.sections||initialSections());selected=Math.min(selected,draft.length-1);
    byId("cad-twist").value=((m.wing.twist||0)*180/Math.PI).toFixed(1);
    byId("cad-twist").disabled=!!m.wing.spanSections;
    byId("cad-twist").parentElement.hidden=!!m.wing.spanSections;
    byId("cad-mass").value=(m.attachment?.mass??.005)*1000;
    byId("cad-pos").value=Math.round((m.attachment?.x??m.fuselage.wingStation)*1000);
    byId("cad-part").textContent=m.attachment?"Установлено · "+m.attachment.name:"Компонент можно импортировать в миллиметрах.";
    byId("cad-delete-part").disabled=!m.attachment;
    byId("cad-prev").disabled=position<1;byId("cad-next").disabled=position===history.length-1;list();
  }
  function syncDraft(){
    if(!form.reportValidity())return false;
    const f=VZ.ui.State.model.fuselage, s=draft[selected];
    const t=byId("cad-x").disabled?s.t:Number(byId("cad-x").value)/(1000*f.length);
    if((selected && t<=draft[selected-1].t)||(selected<draft.length-1 && t>=draft[selected+1].t)){
      byId("cad-msg").textContent="Сечение должно находиться между соседними сечениями.";return false;
    }
    Object.assign(s,{t,w:Number(byId("cad-width").value)/(1000*f.width),h:Number(byId("cad-height").value)/(1000*f.height)});
    return true;
  }
  function init(){
    const dialog=document.createElement("dialog");dialog.id="cad-dialog";
    dialog.innerHTML='<form id="cad-form"><header><h2>Геометрия модели</h2><button type="button" id="cad-close">Закрыть</button></header><canvas id="cad-preview" width="600" height="150" aria-label="Силуэт корпуса и выбранное сечение"></canvas><fieldset><legend>Сечения корпуса</legend><label>Сечение<select id="cad-station"></select></label><label>От носа, мм<input type="number" id="cad-x" min="0" required></label><label>Ширина, мм<input type="number" id="cad-width" min=".1" step=".1" required></label><label>Высота, мм<input type="number" id="cad-height" min=".1" step=".1" required></label></fieldset><div><button type="button" id="cad-add">Вставить сечение</button><button type="button" id="cad-remove">Убрать сечение</button></div><label>Крутка законцовки, °<input type="number" step=".1" min="-15" max="15" id="cad-twist" required></label><details><summary>Пользовательский компонент · OBJ</summary><p id="cad-part"></p><label>Выбрать OBJ в миллиметрах<input type="file" id="cad-file" accept=".obj"></label><label>Масса, г<input id="cad-mass" type="number" min="0" max="2000" step=".1"></label><label>Центр от носа, мм<input id="cad-pos" type="number" min="-2000" max="5000" step="1"></label><p>Масса детали входит в центровку. Аэродинамика использует штатные несущие поверхности.</p><button id="cad-delete-part" type="button">Снять компонент</button></details><p id="cad-msg" role="status"></p><footer><button id="cad-apply">Применить</button><button type="button" id="cad-prev">Отменить</button><button type="button" id="cad-next">Повторить</button><button type="button" id="cad-obj">OBJ модели</button><button type="button" id="cad-dxf">DXF крыла</button></footer></form>';
    document.body.append(dialog);form=byId("cad-form");
    byId("cad-open").onclick=()=>{remember(VZ.ui.State.model);refresh();byId("cad-msg").textContent="";dialog.showModal();};
    byId("cad-close").onclick=()=>dialog.close();byId("cad-prev").onclick=()=>stepHistory(-1);byId("cad-next").onclick=()=>stepHistory(1);
    dialog.onclose=()=>{cadJob?.abort();cadJob=null;};
    byId("cad-station").onchange=e=>{const to=Number(e.target.value);if(syncDraft())selected=to;list();};
    byId("cad-add").onclick=()=>{if(!syncDraft()||draft.length>=80)return;const left=Math.min(selected,draft.length-2),a=draft[left],b=draft[left+1];draft.splice(left+1,0,{t:(a.t+b.t)/2,w:(a.w+b.w)/2,h:(a.h+b.h)/2});selected=left+1;list();};
    byId("cad-remove").onclick=()=>{draft.splice(selected,1);selected--;list();};
    byId("cad-obj").onclick=exportObj;byId("cad-dxf").onclick=()=>VZ.makerDrawing.downloadDxf();
    byId("cad-delete-part").onclick=async()=>{
      const before=VZ.ui.State.model,model=copy(before);delete model.attachment;
      try{await commit(before,model);}catch(error){byId("cad-msg").textContent=error.message;}
    };
    form.onsubmit=async e=>{
      e.preventDefault();if(cadJob||!syncDraft())return;
      const before=VZ.ui.State.model, model=copy(before),file=byId("cad-file").files[0];
      const job=cadJob=new AbortController();byId("cad-apply").disabled=true;
      try{
        if(JSON.stringify(draft)!==JSON.stringify(before.fuselage.sections||initialSections()))model.fuselage.sections=copy(draft);
        if(!model.wing.spanSections&&Number(byId("cad-twist").value)!==Number(((before.wing.twist||0)*C.R2D).toFixed(1)))
          model.wing.twist=Number(byId("cad-twist").value)*C.D2R;
        if(file){if(file.size>2000000)throw Error("Максимальный размер OBJ — 2 МБ");model.attachment={...parseObj(await file.text()),name:file.name};}
        if(model.attachment)Object.assign(model.attachment,{mass:Number(byId("cad-mass").value)/1000,x:Number(byId("cad-pos").value)/1000});
        if(await commit(before,model,job.signal)){
          byId("cad-file").value="";byId("cad-msg").textContent="Геометрия сохранена";
        }
      }catch(err){if(!job.signal.aborted)byId("cad-msg").textContent=err.message;}
      finally{if(cadJob===job)cadJob=null;byId("cad-apply").disabled=false;}
    };
    remember(VZ.ui.State.model);
    initSpanDialog();
  }

  const sides=["left","right"];
  let spanDialog,spanBase,spanDraft,spanJob;
  function openSpan(side){
    spanBase=VZ.ui.State.model;
    const {wing}=spanBase,g=C.wingGeometry(spanBase);
    spanDraft=wing.spanSections?copy(wing.spanSections):Object.fromEntries(sides.map(name=>[name,[
      {t:0,riseM:0,twist:0},{t:1,riseM:(g[name].reach||wing.span/2)*Math.tan(wing.dihedral),twist:wing.twist||0}
    ]]));
    byId("span-mode").checked=true;
    byId("span-side").value=side;
    byId("span-chart").replaceChildren();
    renderSpanRows();spanDialog.showModal();byId("span-side").focus();
  }
  function spanCandidate(){
    const wing={...spanBase.wing};
    if(byId("span-mode").checked)wing.spanSections=copy(spanDraft);else delete wing.spanSections;
    return {...spanBase,wing};
  }
  function spanPreview(){
    const model=spanCandidate(),advanced=model.wing.spanSections,g=C.wingGeometry(model);
    const issue=C.spanSectionsIssue(model);
    byId("span-msg").textContent=issue;
    byId("span-apply").disabled=!!issue||!!spanJob;
    byId("span-fields").disabled=!advanced||!!spanJob;
    if(issue)return;
    const traces=sides.map((side,i)=>({side,points:advanced?spanDraft[side].map(row=>[(i?1:-1)*g[side].reach*row.t,row.riseM]):
      [[0,0],[(i?1:-1)*g[side].reach,g[side].reach*Math.tan(model.wing.dihedral)]]}));
    const points=traces.flatMap(trace=>trace.points);
    const maxY=Math.max(.001,...points.map(p=>Math.abs(p[0]))),maxZ=Math.max(.01,...points.map(p=>Math.abs(p[1])));
    const k=Math.min(190/maxY,58/maxZ),x=p=>(208+p[0]*k).toFixed(2),y=p=>(68-p[1]*k).toFixed(2);
    byId("span-chart").innerHTML='<path d="M14 68H402 M208 7V120" fill="none" stroke="currentColor" opacity=".22"/>'+
      '<g fill="currentColor" font-family="sans-serif" font-size="11"><text x="14" y="130">Левая</text><text x="402" y="130" text-anchor="end">Правая</text></g>'+
      traces.map(({side,points})=>{
        const active=side===byId("span-side").value,color=active?"#a2542e":"#446378";
        const wire='<polyline points="'+points.map(p=>x(p)+","+y(p)).join(" ")+'" fill="none" stroke="'+color+'" stroke-width="2"/>';
        return wire+points.map(p=>'<circle cx="'+x(p)+'" cy="'+y(p)+'" r="3.5" fill="white" stroke="'+color+'"/>').join("");
      }).join("");
  }
  function renderSpanRows(){
    const side=byId("span-side").value,rows=spanDraft[side];
    byId("span-rows").innerHTML=rows.map((row,i)=>{
      const root=i===0,end=root||i===rows.length-1,n=end?(root?"Корень":"Законцовка"):"Сечение "+i;
      const field=(key,value,closed,label)=>'<input type="number" step="any" data-span-key="'+key+'" '+(closed?'readonly ':'')+
        'aria-label="'+n+' · '+label+'" value="'+(Number.isFinite(value)?Number(value.toFixed(8)):"")+'" required>';
      return '<div class="span-row" data-span-row="'+i+'">'+field("t",100*row.t,end,"Размах, %")+
        field("riseM",1000*row.riseM,root,"Подъём, мм")+field("twist",C.R2D*row.twist,root,"Крутка, °")+
        (end?'<span></span>':'<button type="button" data-span-remove="'+i+'" aria-label="Удалить '+n.toLowerCase()+'">×</button>')+'</div>';
    }).join("");
    byId("span-add").disabled=rows.length>=16;
    spanPreview();
  }
  function initSpanDialog(){
    spanDialog=document.createElement("dialog");spanDialog.id="span-dialog";spanDialog.setAttribute("aria-labelledby","span-title");
    spanDialog.innerHTML='<form id="span-form"><header><h2 id="span-title">Изгиб и крутка крыла</h2><button type="button" id="span-close">Закрыть</button></header>'+
      '<label class="span-mode"><input type="checkbox" id="span-mode"> Задать сечения каждой консоли</label>'+
      '<svg id="span-chart" viewBox="0 0 416 136" role="img" aria-label="Вид спереди. Подъём сечений левой и правой консолей относительно корня"></svg>'+
      '<fieldset id="span-fields"><legend>Сечения</legend><label for="span-side">Консоль</label><select id="span-side"><option value="left">Левая</option><option value="right">Правая</option></select>'+
      '<div class="span-row span-head" aria-hidden="true"><span>Размах, %</span><span>Подъём, мм</span><span>Крутка, °</span><span></span></div>'+
      '<div id="span-rows"></div><button type="button" id="span-add">Добавить сечение</button></fieldset>'+
      '<p id="span-msg" role="status"></p><footer><button type="submit" id="span-apply">Применить</button></footer></form>';
    document.body.append(spanDialog);
    byId("span-close").onclick=()=>spanDialog.close();
    spanDialog.onclose=()=>{spanJob?.abort();spanJob=null;};
    byId("span-mode").onchange=spanPreview;
    byId("span-side").onchange=renderSpanRows;
    byId("span-rows").oninput=event=>{
      const input=event.target,key=input.dataset.spanKey;if(!key)return;
      const row=spanDraft[byId("span-side").value][+input.closest("[data-span-row]").dataset.spanRow];
      row[key]=input.valueAsNumber*(key==="t"?.01:key==="riseM"?.001:C.D2R);spanPreview();
    };
    byId("span-rows").onclick=event=>{
      const button=event.target.closest("[data-span-remove]");if(!button)return;
      spanDraft[byId("span-side").value].splice(+button.dataset.spanRemove,1);renderSpanRows();byId("span-add").focus();
    };
    byId("span-add").onclick=()=>{
      const rows=spanDraft[byId("span-side").value];
      if(rows.length>=16||C.spanSectionsIssue(spanCandidate()))return;
      let i=0;
      for(let j=1;j<rows.length-1;j++)if(rows[j+1].t-rows[j].t>rows[i+1].t-rows[i].t)i=j;
      const a=rows[i],b=rows[i+1];
      rows.splice(i+1,0,{t:(a.t+b.t)/2,riseM:(a.riseM+b.riseM)/2,twist:(a.twist+b.twist)/2});
      renderSpanRows();spanDialog.querySelector('[data-span-row="'+(i+1)+'"] input').focus();
    };
    byId("span-form").onsubmit=async event=>{
      event.preventDefault();if(spanJob)return;
      const job=spanJob=new AbortController(),candidate=spanCandidate();spanPreview();byId("span-mode").disabled=true;
      byId("span-msg").textContent="Перестраиваем крыло и крепления…";
      try{
        if(await commit(spanBase,candidate,job.signal)&&spanDialog.open){
          spanJob=null;spanDialog.close();VZ.ui.toast("Сечения крыла сохранены");
        }
      }catch(error){byId("span-msg").textContent=error.message;}
      finally{
        if(spanJob===job)spanJob=null;
        byId("span-mode").disabled=false;byId("span-fields").disabled=!byId("span-mode").checked;
        byId("span-apply").disabled=false;
      }
    };
  }
  VZ.editor={remember,parseObj,stepHistory,canUndo:()=>position>0,canRedo:()=>position+1<history.length,exportObj,openSpan};
  document.addEventListener("DOMContentLoaded",init);
})(globalThis);
