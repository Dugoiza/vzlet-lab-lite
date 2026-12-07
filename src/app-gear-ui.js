(function (root) {
  "use strict";
  const VZ=root.VZ,A=VZ.gearAssembly,R=VZ.gearRetainers,S=VZ.gearSockets,W=VZ.gearWebs;
  let pending=null,draft=null;

  function drillForm(part,wheels){
    const op=part&&A.boreOperation(part),diameter=op?Number((op.radiusM*2000).toFixed(6)):3.2;
    const name=part?"Отверстие под ось":"Отверстия под оси";
    const key=part?part.id:"kit";
    const files=op?'<div class="studio-cad-exports">'+
      '<button type="button" data-gear-exact="step">STEP · мм</button><button type="button" data-gear-exact="stl">STL · мм</button>'+
      '<button type="button" data-gear-exact="3mf">3MF</button></div>':'';
    return '<details class="studio-drive-mount studio-gear-drill" data-min-grade="8"'+(op?' open':'')+'><summary>'+name+'</summary>'+
      (wheels!==undefined?'<p class="studio-drive-note">Обработано стоек: '+wheels+' из 3</p>':'')+
      '<form data-gear-drill="'+key+'"><p class="studio-drive-note">Канал строится по положению оси. Припуск сохраняет отступ 1 мм от края.</p>'+
      '<fieldset class="studio-drive-mount-fields" aria-label="Параметры сверления">'+
      '<label>Диаметр, мм<input name="diameter" type="number" step="any" min="1" max="20" required value="'+diameter+'"></label>'+
      '<label class="studio-gear-extend"><input name="extend" type="checkbox"> Удлинить короткие оси</label></fieldset>'+
      '<div class="studio-drive-mount-actions"><button class="btn btn-sm" type="submit">Предпросмотр</button>'+
      '<button class="btn btn-primary btn-sm" type="button" data-gear-drill-apply disabled>Применить</button>'+
      '<button class="btn btn-ghost btn-sm" type="button" data-gear-drill-cancel hidden>Отмена</button></div>'+
      '<p role="status" class="studio-drive-status" data-gear-drill-status></p>'+files+'</form></details>';
  }

  function renderLeg(part){
    return part.catalogId==="gear-leg"?drillForm(part):"";
  }

  function renderFastener(part){
    const item=R.profile(part.catalogId);
    if(!item)return "";
    const fixed=part.retainerTight===true;
    return '<section class="studio-drive-passport studio-gear-purchased" data-fastener-profile>'+ 
      '<strong>'+item.name+'</strong><p class="studio-drive-note">Арт. '+item.sku+' · '+VZ.core.F.d2(item.massG)+' г по паспорту'+
      (item.screw?' · винт '+item.screw+' входит в комплект':'')+'</p>'+
      (item.screw?'<button class="btn btn-sm" type="button" data-fastener-toggle aria-pressed="'+fixed+'">'+(fixed?'Ослабить винт':'Затянуть винт')+'</button><p class="studio-drive-note">Проверяется положение крепежа в сборке. Усилие затяжки измеряется на образце.</p>':'')+
      '<a href="'+item.source+'" target="_blank" rel="noopener noreferrer">Чертёж производителя</a><p role="status" data-fastener-note></p></section>';
  }

  function retainerForm(model){
    const installed=R.active(model),count=model.parts.filter(p=>R.profile(p.catalogId)&&p.retainerSlot&&p.joint).length;
    return '<details class="studio-drive-mount studio-gear-drill" data-min-grade="8"><summary>Крепёж колёс'+
      (installed?' · '+count+' из 15':'')+'</summary><form data-gear-retainers>'+ 
      '<p class="studio-drive-note">На каждой оси три стопорных кольца и две шайбы Mädler. Комплект ставится на оси Ø3 мм с просверленными стойками.</p>'+
      '<fieldset class="studio-retainer-options" aria-label="Подгонка осей и колёс">'+
      '<label class="studio-gear-extend"><input type="checkbox" name="move"> Разрешить изменить вылет колёс</label>'+
      '<label class="studio-gear-extend"><input type="checkbox" name="extend"> Разрешить удлинить оси</label></fieldset>'+
      '<div class="studio-drive-mount-actions"><button class="btn btn-sm" type="submit">Предпросмотр</button>'+
      '<button class="btn btn-primary btn-sm" type="button" data-retainers-apply disabled>Применить</button>'+
      '<button class="btn btn-ghost btn-sm" type="button" data-retainers-cancel hidden>Отмена</button></div>'+
      '<p role="status" class="studio-drive-status" data-retainers-status></p><ul class="studio-retainer-results" data-retainers-report hidden></ul></form></details>';
  }

  function socketForm(model){
    const sockets=model.parts.filter(S.isSocket);
    if(S.active(model))return '<details class="studio-drive-mount studio-gear-drill" data-min-grade="8" data-gear-installed-sockets open><summary>Верхние крепления · '+sockets.length+' из 3</summary>'+
      '<p class="studio-drive-note">Выберите вкладыш, чтобы посмотреть гнездо или выгрузить деталь. Способ крепления к каркасу и прочность проверяют на образце.</p>'+
      '<div class="studio-gear-wheels">'+sockets.map(part=>'<button class="btn btn-sm" type="button" data-gear-select="'+part.id+'"><span></span></button>').join('')+'</div></details>';
    return '<details class="studio-drive-mount studio-gear-drill" data-min-grade="8"><summary>Верхние крепления</summary><form data-gear-sockets>'+
      '<p class="studio-drive-note">Три внутренних вкладыша со сквозными гнёздами глубиной 3 мм. При подгонке меняются только верхние концы стоек.</p>'+
      '<div class="studio-drive-mount-actions"><button class="btn btn-sm" type="submit">Предпросмотр</button>'+
      '<button class="btn btn-primary btn-sm" type="button" data-sockets-apply disabled>Применить</button>'+
      '<button class="btn btn-ghost btn-sm" type="button" data-sockets-cancel hidden>Отмена</button></div>'+
      '<p role="status" class="studio-drive-status" data-sockets-status></p><ul class="studio-retainer-results" data-sockets-report hidden></ul></form></details>';
  }

  function webForm(model){
    if(!S.active(model))return '';
    const webs=model.parts.filter(W.isWeb);
    if(W.active(model))return '<details class="studio-drive-mount studio-gear-drill" data-min-grade="8" data-gear-installed-webs open><summary>Опоры каркаса · '+webs.length+' из 2</summary>'+
      '<p class="studio-drive-note">Выберите деталь для точной геометрии и файлов. Прочность стыка проверяют на образце.</p>'+
      '<div class="studio-gear-wheels">'+webs.map(part=>'<button class="btn btn-sm" type="button" data-gear-select="'+part.id+'"><span></span></button>').join('')+'</div></details>';
    return '<details class="studio-drive-mount studio-gear-drill" data-min-grade="8"><summary>Опоры каркаса</summary><form data-gear-webs>'+
      '<p class="studio-drive-note">Две поперечные опоры по сечениям корпуса. Носовой вкладыш опирается отдельно, основные стойки получают общую опору.</p>'+
      '<div class="studio-drive-mount-actions"><button class="btn btn-sm" type="submit">Предпросмотр</button>'+
      '<button class="btn btn-primary btn-sm" type="button" data-webs-apply disabled>Применить</button>'+
      '<button class="btn btn-ghost btn-sm" type="button" data-webs-cancel hidden>Отмена</button></div>'+
      '<p role="status" class="studio-drive-status" data-webs-status></p><ul class="studio-retainer-results" data-webs-report hidden></ul></form></details>';
  }

  function render(model,mass){
    const active=A.active(model),hasParts=model.parts.some(A.isPart);
    if(!active)return '<section class="studio-drive-passport" data-min-grade="6">'+
      '<p class="studio-drive-note">Три опоры. Стойки, оси, ступицы и шины можно редактировать по отдельности.</p>'+
      '<button class="btn btn-primary btn-sm" type="button" data-gear-action="install">'+
      (hasParts?'Использовать детали в сборке':model.gear.installed?'Заменить шасси комплектом деталей':'Собрать шасси из деталей')+'</button>'+
      '<p role="status" data-gear-status></p></section>';
    const {wheels,issues,roll}=A.inspect(model,mass);
    const parts=new Map(model.parts.map(p=>[p.id,p]));
    const subtotal=mass.parts.filter(p=>parts.has(p.id.slice(7))&&A.isPart(parts.get(p.id.slice(7)))).reduce((sum,p)=>sum+p.m,0);
    const status=roll?"Три опоры собраны · ЦМ внутри треугольника":"Разбег недоступен";
    const drilled=model.parts.filter(part=>part.catalogId==="gear-leg"&&A.hullMounted(part,model)&&A.boreOperation(part)).length;
    return '<section class="studio-drive-passport studio-gear-panel" data-gear-ready="'+roll+'">'+
      '<p class="studio-gear-status" data-level="'+(roll?'ok':'error')+'">'+status+'</p>'+
      '<p class="studio-drive-note">Масса деталей '+VZ.core.F.d1(subtotal*1000)+' г</p>'+
      (issues.length?'<ul class="studio-gear-issues">'+[...new Set(issues.map(issue=>issue.text))].map(message=>'<li>'+VZ.edu.escape(message)+'</li>').join('')+'</ul>':'')+
      (wheels.length?'<div class="studio-gear-wheels">'+wheels.map(wheel=>'<button class="btn btn-sm" type="button" data-gear-select="'+wheel.id+'"><span></span><b>Ø '+VZ.core.F.d1(wheel.radius*2000)+' мм</b></button>').join('')+'</div>':'')+
      drillForm(null,drilled)+
      retainerForm(model)+
      socketForm(model)+
      webForm(model)+
      '<button class="btn btn-ghost btn-sm" type="button" data-gear-action="remove">Снять детали шасси</button>'+
      '<p role="status" data-gear-status></p></section>';
  }

  function clearDraft(){
    if(!draft)return false;
    const {reset}=draft;draft=null;
    reset();VZ.ui.drawBuilder();
    return true;
  }

  function cancelPreview(){pending?.abort();return clearDraft();}

  function preview(model){
    return draft?.base===model&&draft.form.isConnected&&VZ.ui.State.selection===draft.selection?draft.model:model;
  }

  function drawSockets(ctx,cam,width,height,model){
    const {selection,model:base,explode,screen}=VZ.ui.State;
    if(screen!=="builder"||!S.active(model))return;
    const sockets=model.parts.filter(part=>S.isSocket(part)&&(selection==="gear"||selection==="custom-"+part.id));
    if(!sockets.length)return;
    ctx.save();
    ctx.lineWidth=2;
    for(const part of sockets){
      const pos=VZ.partGeometry.resolvedPart(part,model).position;
      const point=VZ.render3d.project(cam,{...pos,z:pos.z+explode*Math.max(.03,part.size.z)},width,height);
      if(!point)continue;
      const size=selection==="gear"?4.5:7;
      ctx.beginPath();ctx.arc(point.x,point.y,size,0,2*Math.PI);
      ctx.fillStyle="#24332c";ctx.fill();ctx.strokeStyle="#ff8a4f";ctx.stroke();
      if(base!==model){
        ctx.beginPath();ctx.arc(point.x,point.y,size+3,0,2*Math.PI);ctx.strokeStyle="#faf8f0";ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawWebs(ctx,cam,width,height,model){
    const {selection,explode,screen}=VZ.ui.State;
    if(screen!=="builder"||!W.active(model))return;
    for(const part of model.parts.filter(p=>W.isWeb(p)&&(selection==="gear"||selection==="custom-"+p.id))){
      const web=VZ.partGeometry.resolvedPart(part,model);
      if(Math.abs(web.rotation.x)>1e-8||Math.abs(web.rotation.y-Math.PI/2)>1e-8||Math.abs(web.rotation.z)>1e-8)continue;
      const points=W.profile(web).map(p=>VZ.render3d.project(cam,{x:web.position.x,y:p.y,z:p.z+explode*.03},width,height));
      if(points.some(p=>!p))continue;
      ctx.save();ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);
      for(const point of points.slice(1))ctx.lineTo(point.x,point.y);
      ctx.closePath();ctx.lineWidth=2;ctx.strokeStyle="#bd582f";ctx.fillStyle="rgba(208,126,61,.26)";
      ctx.fill();ctx.stroke();ctx.restore();
    }
  }

  async function publish(form,ui){
    if(pending||draft?.form!==form)return false;
    const staged=draft,controller=pending=new AbortController(),{signal}=controller;
    try{
      if(ui.State.model!==staged.base||JSON.stringify(staged.base)!==staged.initial)
        throw Error("Сборка изменилась. Повторите предпросмотр.");
      if(!await ui.applyAssembly(staged.base,staged.model,staged.selection,signal))return false;
      draft=null;ui.renderTree();ui.renderInspector();ui.drawBuilder();
      return true;
    }finally{if(pending===controller)pending=null;}
  }

  function wireDrill(form,ui){
    const status=form.querySelector('[data-gear-drill-status]'),stop=form.querySelector('[data-gear-drill-cancel]');
    const start=form.querySelector('[type="submit"]'),apply=form.querySelector('[data-gear-drill-apply]'),fields=form.querySelector('fieldset');
    const files=[...form.querySelectorAll('[data-gear-exact]')];
    const exporting=new Set();
    function syncFiles(){
      for(const button of files)button.disabled=draft?.form===form||exporting.has(button);
    }
    function report(message,state="info"){
      status.dataset.state=state;status.textContent=message;
    }
    stop.onclick=()=>{if(cancelPreview())report("Предпросмотр отменён.");};
    form.oninput=()=>{if(!pending){clearDraft();report("");}};
    form.onsubmit=async event=>{
      event.preventDefault();
      if(pending||!form.reportValidity())return;
      clearDraft();
      const base=ui.State.model,initial=JSON.stringify(base),selection=ui.State.selection;
      const controller=pending=new AbortController(),{signal}=controller;
      const key=form.dataset.gearDrill;
      const data=new FormData(form),diameterM=Number(data.get('diameter'))/1000;
      fields.disabled=start.disabled=true;stop.hidden=false;report("Проверяем посадку…");
      try{
        const plans=A.mountedAxles(base,key==='kit'?null:key).map(({leg,axle})=>
          ({leg,oldAxle:axle,...A.drillPlan(leg,axle,diameterM,data.has('extend'))}));
        const ready=new Map();
        const extended=[];
        for(const {leg,part,operations,axle,oldAxle} of plans){
          signal.throwIfAborted();
          if(axle!==oldAxle){ready.set(axle.id,axle);extended.push(axle.size.z*1000);}
          report("Строим отверстие · "+leg.name);
          const signature=VZ.partGeometry.solidSignature(part,[],operations);
          if(VZ.partGeometry.activeCad(leg)?.signature===signature)continue;
          const cad=await VZ.cadBridge.solid(part,[],signal,operations);
          ready.set(leg.id,{...part,cad});
        }
        if(signal.aborted||!form.isConnected||ui.State.screen!=='builder'||ui.State.selection!==selection)return;
        if(ui.State.model!==base||JSON.stringify(base)!==initial)throw Error("Сборка изменилась. Проверьте положение осей и повторите.");
        if(!ready.size){report("Размер и положение отверстий совпадают с проектом.");return;}
        const parts=base.parts.map(part=>ready.get(part.id)??part);
        draft={form,base,initial,model:{...base,parts},selection,reset:()=>{
          apply.disabled=true;stop.hidden=true;syncFiles();
        }};
        apply.disabled=false;
        syncFiles();
        report(extended.length?"Предпросмотр. Длина изменённых осей: "+extended.map(VZ.core.F.d1).join(" / ")+" мм.":
          "Предпросмотр готов. Примените отверстие, чтобы сохранить геометрию и массу.");
        ui.drawBuilder();apply.focus({preventScroll:true});
      }catch(error){if(signal.aborted)report("Сверление отменено.");else report(error.message,"error");}
      finally{
        if(pending===controller)pending=null;
        fields.disabled=start.disabled=false;stop.hidden=draft?.form!==form;
      }
    };
    apply.onclick=async()=>{
      if(pending||draft?.form!==form)return;
      fields.disabled=start.disabled=apply.disabled=true;
      try{
        if(await publish(form,ui)){
          const next=document.querySelector('#insp-body [data-gear-drill]');
          if(next){
            next.closest('details').open=true;
            const saved=next.querySelector('[data-gear-drill-status]');
            saved.dataset.state="info";saved.textContent="Геометрия и масса сохранены.";
            next.querySelector('[type="submit"]').focus({preventScroll:true});
          }
        }
      }catch(error){clearDraft();report(error.message,"error");}
      finally{
        fields.disabled=start.disabled=false;apply.disabled=draft?.form!==form;stop.hidden=apply.disabled;
      }
    };
    for(const button of files)button.onclick=async()=>{
      if(draft?.form===form||exporting.has(button))return;
      const part=ui.State.model.parts.find(part=>part.id===form.dataset.gearDrill);
      exporting.add(button);syncFiles();
      try{await VZ.cadBridge.downloadPart(part,button.dataset.gearExact);}
      catch(error){report(error.message,"error");}
      finally{exporting.delete(button);syncFiles();}
    };
  }

  function wireRetainers(form,ui){
    const apply=form.querySelector('[data-retainers-apply]'),cancel=form.querySelector('[data-retainers-cancel]');
    const message=form.querySelector('[data-retainers-status]'),list=form.querySelector('[data-retainers-report]');
    const fields=form.querySelector('fieldset'),submit=form.querySelector('[type="submit"]');
    function say(text,state="info"){message.dataset.state=state;message.textContent=text;}
    function reset(){apply.disabled=cancel.hidden=list.hidden=true;}
    form.oninput=()=>{if(!pending){clearDraft();say("");}};
    cancel.onclick=()=>{if(cancelPreview())say("Предпросмотр отменён.");};
    form.onsubmit=event=>{
      event.preventDefault();
      if(pending)return;
      clearDraft();
      try{
        const base=ui.State.model,data=new FormData(form),initial=JSON.stringify(base);
        const {assembly,report,added}=R.plan(base,VZ.core.massProps(base),{move:data.has('move'),extend:data.has('extend')},
          ()=>VZ.customParts.sample('cylinder').id);
        if(JSON.stringify(assembly)===initial){say("Крепёж уже установлен и проходит проверку.");return;}
        draft={form,base,initial,model:assembly,selection:ui.State.selection,reset};
        list.replaceChildren(...report.map(row=>{
          const li=document.createElement('li'),f=VZ.core.F.d1;
          li.textContent=String(row.name).replace(/^Стойка\s*·\s*/,"")+` · ось ${f(row.lengthM*1000)} мм · вылет ${f(row.moveM*1000)} мм`;
          return li;
        }));
        say(added?`Будет добавлено деталей: ${added}. Проверьте новые размеры.`:"Проверьте положение крепежа перед применением.");
        apply.disabled=cancel.hidden=list.hidden=false;ui.drawBuilder();apply.focus({preventScroll:true});
      }catch(error){say(error.message,"error");}
    };
    apply.onclick=async()=>{
      if(pending||draft?.form!==form)return;
      fields.disabled=apply.disabled=submit.disabled=true;
      try{
        if(await publish(form,ui)){
          const next=document.querySelector('#insp-body [data-gear-retainers]');
          if(next){
            next.closest('details').open=true;
            const status=next.querySelector('[data-retainers-status]');
            status.dataset.state="info";status.textContent="Крепёж и масса сохранены.";
          }
        }
      }catch(error){clearDraft();say(error.message,"error");}
      finally{fields.disabled=submit.disabled=false;apply.disabled=draft?.form!==form;}
    };
  }

  const mm=n=>(n*1000).toLocaleString('ru-RU',{maximumFractionDigits:2});

  async function buildSockets(base,signal,say){
    const {changes,solids,report}=S.plan(base,()=>VZ.customParts.sample('box').id),added=[];
    for(const {part,operations} of solids){
      signal.throwIfAborted();say("Строим точное тело · "+part.name);
      const cad=await VZ.cadBridge.solid(part,[],signal,operations);
      if(S.isSocket(part))added.push({...part,cad});
      else changes.set(part.id,{...part,cad});
    }
    return {candidate:{...base,gear:{...base.gear,upperMounts:S.mode},parts:[...base.parts.map(p=>changes.get(p.id)??p),...added]},
      report:report.map(({name,extension,opening})=>`${name} · ${mm(opening.x)} × ${mm(opening.y)} мм · стойка +${mm(extension)} мм`),
      message:"Три гнезда готовы. Метки на модели показывают вкладыши внутри корпуса."};
  }

  async function buildWebs(base,signal,say){
    const structures=W.plan(base,()=>VZ.customParts.sample('box').id);
    for(const row of structures){
      signal.throwIfAborted();say("Строим точное тело · "+row.part.name);
      row.part={...row.part,cad:await VZ.cadBridge.solid(row.part,[],signal)};
    }
    const report=structures.map(({part,areaM2})=>`${part.name} · ${mm(part.size.z)} мм · стык ${VZ.core.F.d2(areaM2*1e6)} мм²`);
    return {candidate:W.assemble(base,structures),report,message:"Две опоры готовы. Контуры показывают их положение под обшивкой."};
  }

  function wireGearBuild(form,ui,key,build){
    const find=name=>form.querySelector(`[data-${key}-${name}]`);
    const status=find('status'),cancel=find('cancel'),apply=find('apply'),list=find('report');
    const submit=form.querySelector('[type="submit"]');
    const say=(text,state="info")=>{status.dataset.state=state;status.textContent=text;};
    const reset=()=>{apply.disabled=cancel.hidden=list.hidden=true;};
    cancel.onclick=()=>{if(cancelPreview())say("Предпросмотр отменён.");};
    form.onsubmit=async event=>{
      event.preventDefault();
      if(pending)return;
      clearDraft();
      const base=ui.State.model,initial=JSON.stringify(base),selection=ui.State.selection;
      const controller=pending=new AbortController(),{signal}=controller;
      submit.disabled=true;cancel.hidden=false;say("Проверяем геометрию сборки…");
      try{
        const {candidate,report,message}=await build(base,signal,say);
        if(signal.aborted||!form.isConnected||ui.State.selection!==selection)return;
        if(ui.State.model!==base||JSON.stringify(base)!==initial)throw Error("Сборка изменилась. Повторите предпросмотр.");
        const model=VZ.core.readModel(candidate);
        const fit=A.inspect(model,VZ.core.massProps(model));
        if(!fit.roll)throw Error(fit.issues[0].text);
        draft={form,base,initial,model,selection,reset};
        list.replaceChildren(...report.map(text=>{
          const li=document.createElement('li');li.textContent=text;return li;
        }));
        say(message);
        apply.disabled=list.hidden=false;ui.drawBuilder();apply.focus({preventScroll:true});
      }catch(error){if(!signal.aborted)say(error.message,"error");else say("Предпросмотр отменён.");}
      finally{
        if(pending===controller)pending=null;
        submit.disabled=false;cancel.hidden=draft?.form!==form;
      }
    };
    apply.onclick=async()=>{
      if(pending||draft?.form!==form)return;
      submit.disabled=apply.disabled=cancel.disabled=true;
      try{
        if(await publish(form,ui)){
          const section=document.querySelector(`#insp-body [data-gear-installed-${key}]`);
          if(section){section.open=true;section.querySelector('summary').focus({preventScroll:true});}
        }
      }catch(error){clearDraft();say(error.message,"error");}
      finally{submit.disabled=cancel.disabled=false;apply.disabled=draft?.form!==form;}
    };
  }

  function wire(host){
    const ui=VZ.ui;
    const drill=host.querySelector('[data-gear-drill]');
    if(drill)wireDrill(drill,ui);
    const retainers=host.querySelector('[data-gear-retainers]');
    if(retainers)wireRetainers(retainers,ui);
    const sockets=host.querySelector('[data-gear-sockets]');
    if(sockets)wireGearBuild(sockets,ui,'sockets',buildSockets);
    const webs=host.querySelector('[data-gear-webs]');
    if(webs)wireGearBuild(webs,ui,'webs',buildWebs);
    const screw=host.querySelector('[data-fastener-toggle]');
    if(screw)screw.onclick=async()=>{
      const base=ui.State.model,selection=ui.State.selection,partId=selection.slice(7);
      screw.disabled=true;
      try{
        const parts=base.parts.map(p=>p.id===partId?{...p,retainerTight:!p.retainerTight}:p);
        if(await ui.applyAssembly(base,{...base,parts},selection)){
          ui.renderTree();ui.renderInspector();ui.drawBuilder();
          document.querySelector('[data-fastener-toggle]')?.focus({preventScroll:true});
        }
      }catch(error){host.querySelector('[data-fastener-note]').textContent=error.message;}
      finally{screw.disabled=false;}
    };
    for(const button of host.querySelectorAll('[data-gear-select]')){
      const id=button.dataset.gearSelect;
      button.firstElementChild.textContent=ui.State.model.parts.find(part=>part.id===id).name;
      button.onclick=()=>ui.selectBuilderPart('custom-'+id);
    }
    const action=host.querySelector('[data-gear-action]');
    if(!action)return;
    action.onclick=async()=>{
      cancelPreview();
      const base=ui.State.model,status=host.querySelector('[data-gear-status]');
      action.disabled=true;
      try{
        let next;
        if(action.dataset.gearAction==='remove'){
          const gear={...base.gear,installed:false};delete gear.detail;delete gear.retention;delete gear.upperMounts;delete gear.frameSupport;
          next={...base,gear,parts:base.parts.filter(part=>!A.isPart(part))};
        }else if(base.parts.some(A.isPart)){
          next={...base,gear:{...base.gear,installed:false,detail:A.mode}};
        }else{
          next=A.install(base,VZ.core.massProps(base).cgX,()=>VZ.customParts.sample('box').id);
        }
        if(await ui.applyAssembly(base,next,'gear')){
          ui.renderTree();ui.renderInspector();ui.drawBuilder();
          document.querySelector('#insp-body [data-gear-action]')?.focus({preventScroll:true});
        }
      }catch(error){status.textContent=error.message;}
      finally{action.disabled=false;}
    };
  }
  VZ.gearUI={render,renderLeg,renderFastener,wire,cancelPreview,preview,drawSockets,drawWebs};
})(globalThis);
