(function (root) {
  "use strict";
  const VZ=root.VZ, C=VZ.core, E=VZ.edu, F=C.F, U=C.U;
  const stages=[
    ["Подготовить материал","Сверьте материал проекта и лист заготовки. Отметьте направление сгиба и запишите массу до сборки."],
    ["Разложить детали","Откройте чертёж своей версии. Напечатайте шаблон без подгонки и измерьте контрольный отрезок линейкой."],
    ["Выполнить сухую сборку","Разложите приготовленные детали на ровной подложке. Сверьте ось фюзеляжа и расстояния до законцовок."],
    ["Проверить соединения","Закрепите мягкие детали выбранным учителем способом. Сверьте симметрию и запишите итоговые измерения."],
    ["Провести испытание","По согласованной с учителем процедуре запишите условия и результат реального опыта. Сравните с прогнозом модели."]
  ];
  function rows(type,pid){return E.all(type).filter(r=>r.project===pid).sort((a,b)=>b.date.localeCompare(a.date));}
  function snapshot(model){
    const geometry=C.wingGeometry(model);
    return {name:model.name,span:U.mm(geometry.installedSpan??model.wing.span),mass:U.g(C.massProps(model).total),chord:U.mm(model.wing.rootChord),model:JSON.parse(JSON.stringify(model))};
  }
  function summary(pid=E.projectId()) {
    return {project:pid,measurements:rows("measurement",pid),partMeasurements:VZ.workshopMeasurements.measurements(pid),
      motorBench:VZ.workshopMeasurements.benchMeasurements(pid),
      trials:rows("trial",pid),photos:rows("photo",pid),notes:rows("log",pid),steps:E.read("stages",pid)?.done||[]};
  }
  function sketch(model) {
    if(model.upperWing?.installed){
      const drawing=VZ.makerDrawing.sheet(model,{mode:"plan"});
      const preview=root.VZMaker.exporter.toSVG(drawing.model,{strokeWidth:"1mm",layerOptions:{
        CUT_LEFT:{stroke:"#465f70"},CUT_RIGHT:{stroke:"#465f70"},
        CUT_UPPER_LEFT:{stroke:"#d64927"},CUT_UPPER_RIGHT:{stroke:"#d64927"}
      }}).replace(/width="[\d.]+mm" height="[\d.]+mm"/,'width="480" height="175"')
        .replace('<svg ','<svg role="img" aria-label="План нижнего и верхнего крыльев текущего проекта" ');
      const lower=C.wingGeometry(model),upper=C.upperWingGeometry(model);
      return '<div class="ws-wing-key"><span>Нижнее · '+F.mm(lower.installedSpan)+' мм</span><span>Верхнее · '+F.mm(upper.installedSpan)+' мм</span></div>'+preview;
    }
    const g=C.wingGeometry(model);
    const sections=[g.left,g.right].filter(side=>side && side.scale>0)
      .map(side=>side.outline.map(p=>({x:p.x,y:p.y*side.scale})));
    const points=sections.flat();
    if(points.length<3)return '<p>Добавьте поверхность в конструкторе для просмотра раскроя.</p>';
    const min=Math.min(...points.map(p=>p.x)),max=Math.max(...points.map(p=>p.x));
    const spanHalf=Math.max(...points.map(p=>Math.abs(p.y)),0.01);
    const scale=Math.min(195/spanHalf,105/Math.max(.01,max-min));
    const polygons=sections.map(section=>'<polygon points="'+section.map(p=>
      (240+p.y*scale).toFixed(2)+','+(28+(p.x-min)*scale).toFixed(2)).join(' ')+'" fill="#e2e8e7" stroke="#526879" stroke-width="1.5"/>').join('');
    return '<svg viewBox="0 0 480 175" role="img" aria-label="Вид в плане крыла текущего проекта"><path d="M240 10V151 M35 149H445" stroke="#8f9d9e" stroke-dasharray="3 4"/>'+polygons+
      '<text x="16" y="17" font-size="12" fill="#344a57">Корневая хорда · '+F.mm(g.rootChord)+' мм</text><text x="240" y="169" text-anchor="middle" font-size="14" fill="#344a57">'+F.mm(g.installedSpan)+' мм</text></svg>';
  }
  function cutSvg(model){
    const drawing=VZ.makerDrawing.sheet(model,{mode:"blank"}),maker=root.VZMaker;
    const x=drawing.dimensions.low[0]+6,y=drawing.dimensions.low[1]-18;
    const paths={reference:new maker.paths.Line([x,y],[x+100,y]),
      start:new maker.paths.Line([x,y-2],[x,y+2]),end:new maker.paths.Line([x+100,y-2],[x+100,y+2])};
    for(const path of Object.values(paths))path.layer="REFERENCE_100MM";
    drawing.model.paths=paths;
    const svg=maker.exporter.toSVG(drawing.model,{strokeWidth:"0.25mm"});
    const height=Number(svg.match(/height="([\d.]+)mm"/)?.[1]);
    if(!Number.isFinite(height))throw Error("Не удалось определить масштаб шаблона.");
    return svg.replace("</svg>",'<text x="6" y="'+(height-6).toFixed(2)+'" font-size="4" fill="#111">Контроль 100 мм · Печатать 100 %</text></svg>');
  }
  function exportCut(model){
    const svg=cutSvg(model);
    const url=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml"})),a=document.createElement("a");a.href=url;a.download="vzlet-wing-1-to-1.svg";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function designrcPanel(model){
    const reason=VZ.designrc.unavailable(model);
    const content=reason?'<p>'+reason+'</p>':
      '<p>Скачайте оба файла в одну папку и откройте проект в DesignRC. На вкладке Specs выберите скачанный DAT для корня и законцовки (Import root / tip .dat), затем сохраните проект.</p>'+
      '<p>Файл содержит геометрию отдельного крыла. Установочный угол на фюзеляже · '+F.d1(U.deg(model.wing.incidence))+'°. Число и толщину нервюр задайте в DesignRC перед раскроем.</p>'+
      '<div class="edu-actions"><button class="btn btn-ghost" id="ws-designrc-project">Скачать проект .designrc</button><button class="btn btn-ghost" id="ws-designrc-profile">Скачать профиль .dat</button></div>';
    return '<details class="edu-fold"><summary>Крыло для DesignRC</summary>'+content+'</details>';
  }
  function field(name,label,max,step="0.1",min="0.1"){return '<label>'+label+'<input required type="number" name="'+name+'" min="'+min+'" max="'+max+'" step="'+step+'" inputmode="decimal"></label>';}
  function metric(label,value){return '<div><small>'+label+'</small><strong>'+value+'</strong></div>';}
  function stageStrip(checked) {
    const labels=["Материал","Раскрой","Примерка","Соединения","Испытание"];
    const current=labels.findIndex((_,i)=>!checked.includes(i));
    return '<ol class="ws-stage-strip" aria-label="Готовность сборки">'+labels.map((name,i)=>
      '<li data-state="'+(checked.includes(i)?"done":current===i?"current":"waiting")+'"><span aria-hidden="true">'+(checked.includes(i)?"✓":i+1)+'</span> '+name+'</li>').join("")+'</ol>';
  }
  function checksFigure(model,stage,state) {
    const g=C.wingGeometry(model);
    const upper=model.upperWing?.installed?C.upperWingGeometry(model):null;
    const latest=state.measurements[0],trial=state.trials[0];
    let note;
    if(stage===0)note="Площадь установленных крыльев · "+F.d3(g.installedArea+(upper?.installedArea||0))+" м²";
    else if(stage===1)note="Печать 100 % · контрольный отрезок шаблона 100 мм";
    else if(stage===2)note=upper?"Полуразмах: нижнее "+F.mm(g.installedSpan/2)+" мм · верхнее "+F.mm(upper.installedSpan/2)+" мм":
      "От оси до законцовок · слева "+F.mm(g.left?.reach||0)+" мм · справа "+F.mm(g.right?.reach||0)+" мм";
    else if(stage===3)note=latest?"Отклонение массы последнего образца · "+F.d1(latest.mass-latest.reference.mass)+" г":"Для сверки соединений запишите массу образца";
    else note=trial?"Последний опыт · "+F.d1(trial.dist)+" м за "+F.d1(trial.time)+" с":"Запишите дальность и время первого испытания";
    return sketch(model)+'<figcaption><span>'+(upper?'Оба крыла текущего проекта':'Крыло текущего проекта')+'</span><strong>'+note+'</strong></figcaption>';
  }
  async function smallPhoto(file){
    if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>16*1024*1024)throw Error("Выберите JPEG, PNG или WebP до 16 МБ.");
    const url=URL.createObjectURL(file);
    try{
      const img=new Image();img.src=url;await img.decode();
      const factor=Math.min(1,960/Math.max(img.naturalWidth,img.naturalHeight)),cv=document.createElement("canvas");
      cv.width=Math.max(1,Math.round(img.naturalWidth*factor));cv.height=Math.max(1,Math.round(img.naturalHeight*factor));
      const ctx=cv.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,cv.width,cv.height);ctx.drawImage(img,0,0,cv.width,cv.height);return cv.toDataURL("image/jpeg",.72);
    } finally {URL.revokeObjectURL(url);}
  }
  function init(){
    const host=document.getElementById("scr-workshop");if(!host)return;
    const model=VZ.ui.State.model,pid=E.projectId(),snap=snapshot(model),state=summary(pid), esc=E.escape;
    const current=stages.findIndex((_,i)=>!state.steps.includes(i));
    const modelKey=VZ.workshopMeasurements.revisionKey(model);
    const revision=VZ.workshopMeasurements.revision(model);
    const last=state.measurements[0],trial=state.trials[0],material={paper:"Бумага",foam:"Пеноматериал",balsa:"Бальза"}[model.skin.id]||"Материал проекта";
    host.innerHTML='<div class="edu-page"><header class="edu-header"><div><p class="edu-mono">'+esc(model.name)+'</p><h1>Мастерская</h1>'+
    (revision?'<p class="ws-revision">'+esc(revision.label)+'</p>':'')+
    '</div><div class="edu-actions">'+(revision?
      '<button class="btn btn-ghost" data-go="uch-dere" data-field-project>На Полигон</button>':'')+
      '<button class="btn btn-ghost" id="ws-export">Экспорт дневника</button></div></header>'+
    '<section id="ws-guide" class="ws-fabrication" aria-labelledby="ws-guide-title"></section>'+
    '<div class="edu-workbench"><section><span class="edu-mono">Этапов отмечено · '+state.steps.length+' / '+stages.length+'</span><div data-ws-stages>'+stageStrip(state.steps)+'</div><h2>'+esc(current<0?"Сборка проверена":stages[current][0])+'</h2><p>'+esc(current<0?"Добавьте результат испытания в дневник.":stages[current][1])+'</p><div class="edu-actions"><button class="btn btn-primary" id="ws-cut">Шаблон '+(model.upperWing?.installed?'крыльев':'крыла')+' 1:1</button><button class="btn btn-ghost" data-go="drawing">Чертёж проекта</button></div></section><figure>'+checksFigure(model,current,state)+'</figure></div>'+
    '<div class="edu-metrics">'+metric("Материал крыла",esc(material))+metric("Размах по проекту",F.int(snap.span)+' мм')+metric("Расчётная масса",F.d1(snap.mass)+' г')+'</div>'+designrcPanel(model)+
    '<div class="edu-columns"><section><h2>Сборочная карта</h2>'+stages.map(([title,description],i)=>'<label class="edu-check"><input type="checkbox" data-stage="'+i+'" '+(state.steps.includes(i)?"checked":"")+'><span><b>'+title+'</b><small>'+description+'</small></span></label>').join("")+'</section>'+
    '<section><h2>Измерения образца</h2><form id="ws-measure" class="edu-form"><div class="edu-fields">'+field("span","Размах, мм",20000)+field("mass","Масса, г",50000)+'</div><label>Инструмент и замечания<input required name="note" maxlength="500" placeholder="Например, линейка с делением 1 мм"></label><button class="btn btn-primary">Записать измерения</button></form>'+
    (last?'<table class="edu-comparison"><caption>Последний замер · '+esc(new Date(last.date).toLocaleDateString("ru-RU"))+'</caption><thead><tr><th>Параметр</th><th>Проект</th><th>Замер</th><th>Разница</th></tr></thead><tbody><tr><th>Размах, мм</th><td>'+F.d1(last.reference.span)+'</td><td>'+F.d1(last.span)+'</td><td>'+F.d1(last.span-last.reference.span)+'</td></tr><tr><th>Масса, г</th><td>'+F.d1(last.reference.mass)+'</td><td>'+F.d1(last.mass)+'</td><td>'+F.d1(last.mass-last.reference.mass)+'</td></tr></tbody></table>':'')+
    '<h2>Фото этапа</h2><form id="ws-photo" class="edu-form"><label>Изображение<input required name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label><label>Подпись<input required name="caption" maxlength="160"></label><button class="btn btn-ghost">Добавить фото</button></form></section></div>'+
    '<section class="ws-part-measurements" data-ws-part-measurements></section>'+
    '<section class="ws-motor-bench" data-ws-motor-bench></section>'+
    '<section class="ws-kit-planner" data-ws-kit-planner></section>'+
    '<section class="ws-wing-craft" data-ws-wing-craft></section>'+
    '<details class="edu-fold" '+(!trial?"open":"")+'><summary>Сравнить испытания</summary><p>Введите реальные условия. Локальная модель рассчитает прогноз для записанных высоты и скорости при нулевом ветре и тангаже. Остальные условия укажите в протоколе.</p><form id="ws-trial" class="edu-form"><div class="edu-fields">'+field("alt","Высота старта, м",50)+field("speed","Скорость старта, м/с",50)+field("dist","Измеренная дальность, м",10000,"0.1","0")+field("time","Время в воздухе, с",2000)+'</div><label>Условия и наблюдения<input required name="note" maxlength="600"></label><button class="btn btn-primary">Сравнить и записать</button></form>'+
    (trial?'<p class="edu-result">Факт · '+F.d1(trial.dist)+' м за '+F.d1(trial.time)+' с. Расчёт · '+F.d1(trial.prediction.dist)+' м за '+F.d1(trial.prediction.time)+' с'+(trial.prediction.landed?".":" до конца интервала. Модель ещё в воздухе.")+'</p>':'')+'</details>'+
    '<section><h2>Дневник экспериментов</h2><form id="ws-note" class="edu-form"><label>Наблюдение<textarea required maxlength="1200" name="text" rows="2"></textarea></label><button class="btn btn-ghost">Добавить запись</button></form><div class="edu-journal">'+
    [...state.measurements.map(r=>({...r,display:"Измерение · "+F.d1(r.span)+" мм · "+F.d1(r.mass)+" г · "+r.note})), ...state.motorBench.map(r=>({...r,display:"Стенд мотора · "+r.propeller+" · "+F.d1(r.voltageV)+" В · "+F.d1(r.currentA)+" А · "+F.d1(r.thrustG)+" г"+(r.note?" · "+r.note:"")})), ...state.trials.map(r=>({...r,display:"Испытание · "+F.d1(r.dist)+" м · "+F.d1(r.time)+" с · "+r.note})), ...state.notes.map(r=>({...r,display:r.text})),...state.photos.map(r=>({...r,display:r.caption}))].sort((a,b)=>b.date.localeCompare(a.date)).map(r=>'<article><time>'+esc(new Date(r.date).toLocaleString("ru-RU"))+'</time><p>'+esc(r.display)+'</p>'+(r.image?'<img alt="'+esc(r.caption)+'" src="'+esc(r.image)+'">':'')+'</article>').join("")+'</div></section></div>';
    function form(id,action){
      host.querySelector(id).onsubmit=async e=>{
        e.preventDefault();const f=e.currentTarget;if(!f.reportValidity())return;const b=f.querySelector("button");b.disabled=true;
        try{await action(new FormData(f));init();VZ.ui.toast("Запись сохранена");}catch(err){b.disabled=false;E.report(err);}
      };
    }
    const base=()=>({id:E.uid(),project:pid,date:new Date().toISOString(),modelKey});
    VZ.fabrication?.panel(host.querySelector("#ws-guide"),model);
    VZ.workshopMeasurements.panel(host.querySelector("[data-ws-part-measurements]"),model,state.partMeasurements,smallPhoto,init);
    VZ.workshopMeasurements.benchPanel(host.querySelector("[data-ws-motor-bench]"),model,state.motorBench,init);
    kitPlannerPanel(host.querySelector("[data-ws-kit-planner]"),model);
    VZ.workshopMeasurements.craftPanel(host.querySelector("[data-ws-wing-craft]"),model);
    host.querySelectorAll("[data-stage]").forEach(box=>box.onchange=()=>{
      const done=new Set(E.read("stages",pid)?.done||[]),n=Number(box.dataset.stage);
      if(box.checked)done.add(n);else done.delete(n);
      try{
        E.write("stages",{id:pid,done:[...done]});
        const next=stages.findIndex((_,i)=>!done.has(i)),panel=host.querySelector(".edu-workbench");
        panel.querySelector(".edu-mono").textContent="Этапов отмечено · "+done.size+" / "+stages.length;
        panel.querySelector("[data-ws-stages]").innerHTML=stageStrip([...done]);
        panel.querySelector("h2").textContent=next<0?"Сборка проверена":stages[next][0];
        panel.querySelector("section p").textContent=next<0?"Добавьте результат испытания в дневник.":stages[next][1];
        panel.querySelector("figure").innerHTML=checksFigure(model,next,state);
      }catch(err){box.checked=!box.checked;E.report(err);}
    });
    form("#ws-measure",f=>E.write("measurement",{...base(),span:Number(f.get("span")),mass:Number(f.get("mass")),note:f.get("note"),reference:{span:snap.span,mass:snap.mass,name:snap.name}}));
    form("#ws-photo",async f=>{const image=await smallPhoto(f.get("photo"));E.write("photo",{...base(),image,caption:f.get("caption")});});
    form("#ws-note",f=>E.write("log",{...base(),text:f.get("text")}));
    form("#ws-trial",f=>{const alt=Number(f.get("alt")),speed=Number(f.get("speed"));const sim=VZ.physics.simulate(snap.model,{alt,speed,duration:40});
      if(!Number.isFinite(sim.distance)||!Number.isFinite(sim.flightTime))throw Error("Для этой геометрии расчёт испытания недоступен.");
      E.write("trial",{...base(),alt,speed,dist:Number(f.get("dist")),time:Number(f.get("time")),note:f.get("note"),prediction:{dist:sim.distance,time:sim.flightTime,landed:sim.grounded},model:snap.model});});
    host.querySelector("#ws-cut").onclick=()=>{try{exportCut(model);}catch(err){E.report(err);}};
    const projectButton=host.querySelector("#ws-designrc-project");
    if(projectButton){
      projectButton.onclick=()=>E.download("vzlet-wing.designrc",VZ.designrc.files(model).project);
      host.querySelector("#ws-designrc-profile").onclick=()=>{
        const {profileName,profileText}=VZ.designrc.files(model);
        const url=URL.createObjectURL(new Blob([profileText],{type:"text/plain"}));
        const a=document.createElement("a");a.href=url;a.download=profileName;a.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      };
    }
    host.querySelector("#ws-export").onclick=()=>E.download("vzlet-workshop.json",{format:"vzlet-workshop/1",model:snap.model,...summary(pid)});
  }

  const kitTiers=Object.freeze([
    Object.freeze({
      id:"micro-5-6",
      title:"Микро-класс 5–6 класс (потолочка 120–220 г)",
      shortTitle:"Микро · 5–6 класс",
      badge:"120–220 г",
      summary:"Лёгкий бесколлекторный комплект без износа щёток для первых моделей из потолочки 3 мм.",
      recommendedMassG:[120,220],
      defaultMotorId:"racerstar-br1104-4000-5030-v1",
      motorOptions:Object.freeze([
        Object.freeze({id:"racerstar-br1104-4000-5030-v1",label:"Racerstar BR1104 4000KV (5,5 г · винт 5×3)",priceRub:500})
      ]),
      batteryLabel:"LiPo 2S 450 мА·ч",
      batteryMah:450,
      batteryKg:.028,
      cruiseThrottlePct:55,
      perPlaneFixedItems:Object.freeze([
        Object.freeze({name:"Регулятор ESC 10–12A с BEC 5В",qty:"1 шт.",priceRub:450}),
        Object.freeze({name:"Винты 5×3 (5030) + резинки/пропсейвер",qty:"6 шт. про запас",priceRub:280}),
        Object.freeze({name:"Аккумулятор LiPo 2S 450 мА·ч",qty:"1 шт.",priceRub:550}),
        Object.freeze({name:"Микросервоприводы SG90 (9 г)",qty:"2–3 шт.",priceRub:450}),
        Object.freeze({name:"Разъёмы JST / XT30, тяги, кабанчики",qty:"1 компл.",priceRub:220})
      ]),
      sharedBase:[
        Object.freeze({name:"Аппаратура FlySky FS-i6X + приёмник iA6B",unitPriceRub:4800,qtyForPlanes:n=>n>=6?2:1}),
        Object.freeze({name:"Зарядное IMAX B6 + блок питания 12В",unitPriceRub:2200,qtyForPlanes:()=>1}),
        Object.freeze({name:"Термоклей, клей «Титан», скотч, потолочка",unitPriceRub:1200,qtyForPlanes:()=>1})
      ]
    }),
    Object.freeze({
      id:"school-standard",
      title:"Школьный стандарт «Надёжный взлёт» (450–750 г · Лучшее цена/качество)",
      shortTitle:"Школьный стандарт",
      badge:"Лучшее цена/качество",
      summary:"Оптимальный комплект для тренера 800–1000 мм: сбалансированный ротор, тяга до 730–940 г и доступные запчасти.",
      recommendedMassG:[450,750],
      defaultMotorId:"emax-xa2212-980-9060-v1",
      motorOptions:Object.freeze([
        Object.freeze({id:"emax-xa2212-980-9060-v1",label:"EMAX XA2212 980KV (APC 9×6)",priceRub:900}),
        Object.freeze({id:"emax-xa2212-1400-8060-v1",label:"EMAX XA2212 1400KV (APC 8×6)",priceRub:950}),
        Object.freeze({id:"a2212-13t-1000-1045-v1",label:"XXD A2212 1000KV (бюджет с проверкой, 10×4.5)",priceRub:550})
      ]),
      batteryLabel:"LiPo 3S 1300–1500 мА·ч 30C",
      batteryMah:1500,
      batteryKg:.125,
      cruiseThrottlePct:60,
      perPlaneFixedItems:Object.freeze([
        Object.freeze({name:"Регулятор ESC 30A с BEC 5В",qty:"1 шт.",priceRub:650}),
        Object.freeze({name:"Винты 10×4.5 / 9×6 / 8×4 + пропсейвер",qty:"6–10 шт. про запас",priceRub:450}),
        Object.freeze({name:"Аккумулятор LiPo 3S 1300–1500 мА·ч 30C",qty:"1 шт.",priceRub:1150}),
        Object.freeze({name:"Сервоприводы SG90 / MG90S",qty:"3 шт.",priceRub:600}),
        Object.freeze({name:"Разъёмы XT60, бананы 3,5 мм, тяги, фанера 3 мм",qty:"1 компл.",priceRub:350})
      ]),
      sharedBase:[
        Object.freeze({name:"Аппаратура FlySky FS-i6X + приёмник iA6B",unitPriceRub:4800,qtyForPlanes:n=>n>=6?2:1}),
        Object.freeze({name:"Зарядное IMAX B6 + блок питания 12В",unitPriceRub:2200,qtyForPlanes:()=>1}),
        Object.freeze({name:"Термоклей, клей «Титан», скотч, заготовки",unitPriceRub:1600,qtyForPlanes:()=>1})
      ]
    }),
    Object.freeze({
      id:"pro-multiyear",
      title:"Ресурсный профи-класс «На несколько лет» (650–1100 г)",
      shortTitle:"Профи-класс",
      badge:"На несколько лет",
      summary:"Моторы SunnySky X2212 на японских подшипниках EZO/NMB и сервоприводы с металлическим редуктором.",
      recommendedMassG:[650,1100],
      defaultMotorId:"sunnysky-x2212-980-1047-v1",
      motorOptions:Object.freeze([
        Object.freeze({id:"sunnysky-x2212-980-1047-v1",label:"SunnySky X2212 980KV (APC 10×4.7)",priceRub:1350}),
        Object.freeze({id:"sunnysky-x2212-1400-8040-v1",label:"SunnySky X2212 1400KV (APC 8×4)",priceRub:1450})
      ]),
      batteryLabel:"LiPo 3S 2200 мА·ч 30C",
      batteryMah:2200,
      batteryKg:.185,
      cruiseThrottlePct:55,
      perPlaneFixedItems:Object.freeze([
        Object.freeze({name:"Регулятор ESC 40A с BEC 5В",qty:"1 шт.",priceRub:950}),
        Object.freeze({name:"Винты APC 9×6 / 8×4 / 10×4.7",qty:"5 шт. про запас",priceRub:750}),
        Object.freeze({name:"Аккумулятор LiPo 3S 2200 мА·ч 30C",qty:"1 шт.",priceRub:1650}),
        Object.freeze({name:"Сервоприводы MG90S (металл-редуктор)",qty:"4 шт.",priceRub:1120}),
        Object.freeze({name:"Разъёмы XT60, бананы 3,5 мм, тяги М2, кабанчики",qty:"1 компл.",priceRub:480})
      ]),
      sharedBase:[
        Object.freeze({name:"Аппаратура FlySky FS-i6X + приёмник iA6B",unitPriceRub:4800,qtyForPlanes:n=>n>=6?2:1}),
        Object.freeze({name:"Зарядное IMAX B6 + блок питания 12В",unitPriceRub:2200,qtyForPlanes:()=>1}),
        Object.freeze({name:"Термоклей, клей «Титан», стеклолента, фанера/бальза",unitPriceRub:2000,qtyForPlanes:()=>1})
      ]
    })
  ]);

  const procurementMistakes=Object.freeze([
    Object.freeze({
      title:"НИКОГДА не ставьте винт 10×4.5 на мотор 1400–2200 KV от 3S",
      detail:"Ток подскакивает выше 25–35 А и сжигает регулятор ESC 20–30 А и обмотки. Правило: 980–1000 KV → 9×6 или 10×4.5, 1400 KV → 8×4 или 8×6, 2200 KV → 6×4."
    }),
    Object.freeze({
      title:"Покупайте минимум 5–10 запасных винтов и пропсейвер с резинками",
      detail:"Винт — главный расходник на первых посадках. Без пропсейвера и запаса винтов полёты группы заканчиваются на первом неудачном касании полосы."
    }),
    Object.freeze({
      title:"Проверяйте наличие BEC 5В в ESC и совместимость разъёмов (XT60 / XT30)",
      detail:"Опто-регуляторы без BEC не питают приёмник и сервоприводы. Сразу закажите разъёмы XT60/XT30, бананы 3,5 мм, термоусадку и пищалку контроля LiPo."
    }),
    Object.freeze({
      title:"На Авито не берите моторы без задней крестовины и проверки люфта",
      detail:"Убедитесь в наличии фланца 16×19 М3 и ровного вала с цангой, покрутите ротор пальцами на отсутствие песка и проверьте обмотки на потемнение лака."
    })
  ]);

  function getKitTier(tierId){
    return kitTiers.find(t=>t.id===tierId)||null;
  }

  function calculateKitBom(model,{tierId="school-standard",motorId,planes=4}={}){
    const tier=getKitTier(tierId);
    if(!tier)throw Error("Неизвестный класс комплекта закупки.");
    const DP=VZ.drivePassports;
    if(!DP)throw Error("Модуль паспортов двигателей не загружен.");
    const planeCount=Math.max(1,Math.min(12,Math.round(Number(planes)||1)));
    const motorChoice=tier.motorOptions.find(opt=>opt.id===motorId)||
      tier.motorOptions.find(opt=>opt.id===tier.defaultMotorId)||tier.motorOptions[0];
    const profile=DP.get(motorChoice.id);
    if(!profile)throw Error("Паспорт мотора из комплекта не найден.");

    const perPlaneItems=[
      {name:`Мотор ${profile.maker} ${profile.model} ${profile.kv} KV (${profile.propeller})`,qty:"1 шт.",priceRub:motorChoice.priceRub},
      ...tier.perPlaneFixedItems
    ];
    const perPlaneTotalRub=perPlaneItems.reduce((sum,item)=>sum+item.priceRub,0);
    const consumablesTotalRub=perPlaneTotalRub*planeCount;

    const sharedItems=tier.sharedBase.map(item=>{
      const qty=item.qtyForPlanes(planeCount);
      return {name:item.name,qty:`${qty} шт.`,qtyNum:qty,unitPriceRub:item.unitPriceRub,lineTotalRub:qty*item.unitPriceRub};
    });
    const sharedTotalRub=sharedItems.reduce((sum,item)=>sum+item.lineTotalRub,0);
    const grandTotalRub=sharedTotalRub+consumablesTotalRub;
    const costPerPlaneWithSharedRub=Math.round(grandTotalRub/planeCount);

    const simModel={...model,prop:{...model.prop,installed:true,passportId:profile.id,batteryMass:tier.batteryKg}};
    const totalMassKg=C.massProps(simModel).total;
    const fit=DP.compatibility(profile,totalMassKg,tier.batteryMah);
    const cruise=DP.interpolatePoint(profile,tier.cruiseThrottlePct);
    const cruiseFlightMin=cruise.current>0?(fit.usableAh/cruise.current)*60:0;

    return {
      tier,
      motorChoice,
      profile,
      planeCount,
      perPlaneItems,
      perPlaneTotalRub,
      consumablesTotalRub,
      sharedItems,
      sharedTotalRub,
      grandTotalRub,
      costPerPlaneWithSharedRub,
      fit,
      cruiseThrottlePct:tier.cruiseThrottlePct,
      cruiseCurrentA:cruise.current,
      cruiseThrustGf:cruise.thrustGf,
      cruiseFlightMin
    };
  }

  function kitPlannerPanel(host,model){
    if(!host)return;
    const esc=E.escape;
    if(!VZ.drivePassports){host.innerHTML="";return;}
    const state={
      tierId:"school-standard",
      motorId:getKitTier("school-standard").defaultMotorId,
      planes:4
    };
    const rub=n=>`${Math.round(n).toLocaleString("ru-RU")} ₽`;

    function renderResultsHtml(bom){
      const tier=bom.tier,fit=bom.fit;
      const [minG,maxG]=tier.recommendedMassG;
      const massG=fit.totalMassG;
      const massFitNote=massG<minG
        ?`Текущая модель в Конструкторе (${F.int(massG)} г) легче целевого диапазона ${minG}–${maxG} г — запас тяги будет повышенным.`
        :massG>maxG
          ?`Текущая модель в Конструкторе (${F.int(massG)} г) тяжелее целевого диапазона ${minG}–${maxG} г — рассмотрите более тяговитый класс или облегчение.`
          :`Масса текущей модели (${F.int(massG)} г) попадает в рабочий диапазон комплекта (${minG}–${maxG} г).`;

      const sharedRows=bom.sharedItems.map(item=>`<tr><th scope="row">${esc(item.name)}</th><td>${esc(item.qty)}</td><td>${rub(item.lineTotalRub)}</td></tr>`).join("");
      const perPlaneRows=bom.perPlaneItems.map(item=>`<tr><th scope="row">${esc(item.name)}</th><td>${esc(item.qty)}</td><td>${rub(item.priceRub)}</td></tr>`).join("");

      const bomHtml=`<div class="ws-kit-summary-cards">
          <div><small>База на кружок (делится)</small><strong>${rub(bom.sharedTotalRub)}</strong></div>
          <div><small>На 1 самолёт (борт + расходники)</small><strong>${rub(bom.perPlaneTotalRub)}</strong></div>
          <div><small>На ${bom.planeCount} самолёт(а/ов)</small><strong>${rub(bom.consumablesTotalRub)}</strong></div>
          <div class="ws-kit-total-card"><small>Итого бюджет закупки</small><strong>${rub(bom.grandTotalRub)}</strong><small>≈ ${rub(bom.costPerPlaneWithSharedRub)} / самолёт с учётом базы</small></div>
        </div>
        <div class="ws-kit-tables">
          <div>
            <h4>1. Базовое оборудование кружка (разово)</h4>
            <table class="edu-comparison">
              <thead><tr><th>Позиция</th><th>Кол-во</th><th>Сумма</th></tr></thead>
              <tbody>${sharedRows}</tbody>
              <tfoot><tr><th scope="row" colspan="2">Итого база</th><td><strong>${rub(bom.sharedTotalRub)}</strong></td></tr></tfoot>
            </table>
          </div>
          <div>
            <h4>2. Комплект на 1 самолёт (× ${bom.planeCount})</h4>
            <table class="edu-comparison">
              <thead><tr><th>Позиция</th><th>Кол-во</th><th>Цена</th></tr></thead>
              <tbody>${perPlaneRows}</tbody>
              <tfoot><tr><th scope="row" colspan="2">Итого на 1 самолёт</th><td><strong>${rub(bom.perPlaneTotalRub)}</strong></td></tr></tfoot>
            </table>
          </div>
        </div>`;

      const sideHtml=`<section class="ws-kit-fit" aria-label="Проверка совместимости на вашей модели">
          <div class="studio-drive-fit-head">
            <h3>Прогноз на модели «${esc(model.name)}»</h3>
            <span class="studio-drive-badge" data-level="${esc(fit.verdict.level)}">${esc(fit.verdict.label)}</span>
          </div>
          <p class="studio-drive-fit-text">${esc(fit.verdict.text)}</p>
          <dl class="studio-drive-fit-grid">
            <div><dt>Взлётная масса с комплектом</dt><dd>${F.int(fit.totalMassG)} г</dd></div>
            <div><dt>Тяговооружённость T/W</dt><dd>${F.d2(fit.twr)}</dd></div>
            <div><dt>Макс. тяга (стенд)</dt><dd>${F.int(fit.maxThrustGf)} г</dd></div>
            <div><dt>Рекомендуемый ESC</dt><dd>≥ ${fit.escRecommendedA} А</dd></div>
            <div><dt>Крейсер (${bom.cruiseThrottlePct}% газа · ${F.d1(bom.cruiseCurrentA)} А)</dt><dd>≈ ${F.d1(bom.cruiseFlightMin)} мин</dd></div>
            <div><dt>Полный газ (100% · ${F.d1(fit.current100)} А)</dt><dd>≈ ${F.d1(fit.flightMin100)} мин</dd></div>
          </dl>
          <p class="ws-bench-note">${esc(massFitNote)} Расчёт времени выполнен для АКБ ${esc(tier.batteryLabel)} при 80% разряда.</p>
        </section>`;

      return {bomHtml,sideHtml};
    }

    function renderAll(){
      const bom=calculateKitBom(model,state);
      const tier=bom.tier;
      const tierButtons=kitTiers.map(t=>`<button type="button" class="ws-kit-tier-btn" data-kit-tier="${esc(t.id)}" aria-pressed="${t.id===state.tierId?"true":"false"}">
        <strong>${esc(t.shortTitle)}</strong>
        <small>${esc(t.badge)}</small>
      </button>`).join("");
      const motorSelect=tier.motorOptions.length>1
        ?`<label>Вариант мотора в классе
            <select data-kit-motor>
              ${tier.motorOptions.map(opt=>`<option value="${esc(opt.id)}"${opt.id===bom.motorChoice.id?" selected":""}>${esc(opt.label)} · ~${rub(opt.priceRub)}</option>`).join("")}
            </select>
          </label>`
        :`<p class="ws-kit-motor-fixed">Мотор класса: <strong>${esc(bom.motorChoice.label)}</strong> · ~${rub(bom.motorChoice.priceRub)}</p>`;
      const mistakesList=procurementMistakes.map(m=>`<li><strong>${esc(m.title)}.</strong> ${esc(m.detail)}</li>`).join("");
      const {bomHtml,sideHtml}=renderResultsHtml(bom);

      host.innerHTML=`<div class="ws-kit-head">
          <div>
            <h2>Гид закупки комплекта на конец года (Авито / AliExpress)</h2>
            <p class="ws-bench-note">Разделяет разовую базу кружка (аппаратура, зарядник) и бортовые комплекты на каждый самолёт, сразу проверяя тяговооружённость <code>T/W</code> на вашей текущей модели из Конструктора.</p>
          </div>
          <span class="ws-kit-pill">Модель: ${esc(model.name)}</span>
        </div>
        <div class="ws-kit-tiers" role="tablist" aria-label="Классы лётных комплектов">${tierButtons}</div>
        <div class="ws-kit-layout">
          <div class="ws-kit-controls">
            <h3>${esc(tier.title)}</h3>
            <p class="ws-bench-note">${esc(tier.summary)}</p>
            <div class="edu-form ws-kit-inputs">
              ${motorSelect}
              <label>Самолётов в кружке (<output data-kit-planes-out>${bom.planeCount}</output> шт.)
                <input type="range" min="1" max="12" step="1" value="${bom.planeCount}" data-kit-planes>
              </label>
            </div>
            <div data-kit-bom-results>${bomHtml}</div>
          </div>
          <div class="ws-kit-side">
            <div data-kit-side-results>${sideHtml}</div>
            <section class="ws-kit-mistakes" aria-label="Критические ошибки закупки">
              <h3>Критические ошибки закупки, из-за которых сгорают моторы</h3>
              <ul>${mistakesList}</ul>
            </section>
          </div>
        </div>`;

      function refreshResults(){
        const nextBom=calculateKitBom(model,state);
        const {bomHtml:nextBomHtml,sideHtml:nextSideHtml}=renderResultsHtml(nextBom);
        const out=host.querySelector("[data-kit-planes-out]");
        const bomTarget=host.querySelector("[data-kit-bom-results]");
        const sideTarget=host.querySelector("[data-kit-side-results]");
        if(out)out.textContent=String(nextBom.planeCount);
        if(bomTarget)bomTarget.innerHTML=nextBomHtml;
        if(sideTarget)sideTarget.innerHTML=nextSideHtml;
      }

      host.querySelectorAll("[data-kit-tier]").forEach(btn=>{
        btn.onclick=()=>{
          const nextTier=getKitTier(btn.dataset.kitTier);
          if(!nextTier)return;
          state.tierId=nextTier.id;
          state.motorId=nextTier.defaultMotorId;
          renderAll();
        };
      });
      const motorSel=host.querySelector("[data-kit-motor]");
      if(motorSel){
        motorSel.onchange=()=>{
          state.motorId=motorSel.value;
          refreshResults();
        };
      }
      const planesInput=host.querySelector("[data-kit-planes]");
      if(planesInput){
        planesInput.oninput=planesInput.onchange=()=>{
          state.planes=Math.max(1,Math.min(12,Math.round(Number(planesInput.value)||1)));
          refreshResults();
        };
      }
    }

    renderAll();
  }

  VZ.workshop={init,summary,sketch,cutSvg,kitTiers,procurementMistakes,calculateKitBom,kitPlannerPanel};
})(typeof globalThis!=="undefined"?globalThis:this);




