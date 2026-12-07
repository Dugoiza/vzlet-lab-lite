(function (root) {
  "use strict";
  const VZ=root.VZ, C=VZ.core, E=VZ.edu, {F,U}=C, g=()=>VZ.partGeometry;
  const collection="partMeasurement";
  const benchCollection="motorBench";
  const dimensions=["x","y","z"];
  const fits={untested:"Посадка не проверялась",fit:"Подошла",tight:"Тугая посадка",loose:"Есть люфт",blocked:"Не стыкуется"};
  const between=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
  const validId=id=>typeof id==="string"&&/^[A-Za-z0-9-]{1,80}$/.test(id);
  const text=(value,max)=>typeof value==="string"&&value.length<=max;
  const measuredSizes=value=>Array.isArray(value)&&value.length===3&&value.every(n=>between(n,.01,4000));
  let binding=null,panelLifetime=null;

  const sparMaterials=Object.freeze({
    pine:{id:"pine",name:"Сосновые рейки",densityKgM3:520,desc:"Жёсткий лонжерон для моделей размахом от 600 мм"},
    balsa:{id:"balsa",name:"Бальзовые рейки",densityKgM3:160,desc:"Лёгкий каркас для комнатных и лёгких планеров"},
    hybrid:{id:"hybrid",name:"Комбинированный (сосна + бальза)",densityKgM3:340,desc:"Сосновый лонжерон и лёгкие бальзовые кромки"}
  });
  const skinMaterials=Object.freeze({
    tissue:{id:"tissue",name:"Папиросная / микалентная бумага",gPerM2:22,
      tension:"Клей ПВА/эмалит, затем лёгкое увлажнение из распылителя на стапеле до высыхания.",
      pros:"Самая лёгкая (≈ 22 г/м²), подходит для лёгких планеров и микромоделей."},
    mylar:{id:"mylar",name:"Лавсан / упаковочный скотч",gPerM2:42,
      tension:"Клеится от задней кромки к передней с нахлёстом 5 мм; лёгкий прогрев утюжком по краям.",
      pros:"Дёшево, прочно на разрыв, легко чинить в полевых условиях."},
    film:{id:"film",name:"Термоплёнка (Oracover / аналог)",gPerM2:62,
      tension:"Прихватка утюжком ~105 °C по контуру, затем натяжение при ~140 °C от центра к краям.",
      pros:"Ровная глянцевая поверхность и высокая жёсткость крыла на кручение."},
    foam3:{id:"foam3",name:"Потолочный пенопласт 3 мм",gPerM2:125,
      tension:"Лист гнётся вокруг передней кромки по скотчу с прогревом феном на жёсткой подложке.",
      pros:"Простая сборка без частых нервюр, стойкость к жёстким посадкам."}
  });
  const wingCraftSteps=Object.freeze([
    {title:"1. Рейки сосна и бальза",summary:"Выбор и проверка заготовок",
      details:"Для лонжерона на размахе от 600 мм берите прямослойную сосну 3×3 или 4×4 мм без сучков и косослоя. Для лёгких моделей и задней кромки подойдёт бальза 3×5 мм. Перед склейкой проверьте рейки на ровной поверхности на «винт»."},
    {title:"2. Вырезка нервюр по шаблону 1:1",summary:"Пакетная обработка профиля",
      details:"Распечатайте шаблон 1:1 (проверьте контрольный отрезок 100 мм линейкой). Перенесите контур на бальзу 1,5–2 мм или пенопласт 3 мм, вырежьте с припуском 0,5 мм, соберите все нервюры в пакет на двух шпильках и отшлифуйте до одинакового профиля и паза под лонжерон."},
    {title:"3. Стапель и сборка лонжерона",summary:"Геометрия без крутки",
      details:"Накройте распечатку плана крыла плёнкой на ровном столе. Зафиксируйте булавками нижнюю полку лонжерона, выставьте нервюры строго под 90° угольником с выбранным шагом (обычно 60–90 мм), вклейте верхнюю полку лонжерона, переднюю и заднюю кромки и корневые косынки."},
    {title:"4. Выбор и натяжение обшивки",summary:"От бумаги до термоплёнки",
      details:"Проверьте крыло на просвет перед обтяжкой. При обтяжке термоплёнкой или бумагой фиксируйте консоль на стапеле, чтобы натяжение не закрутило законцовку («пропеллер»)."},
    {title:"5. Установка мотора и выкос",summary:"Надёжный шпангоут и угол оси",
      details:"Закрепите мотораму на носовом шпангоуте (фанера 3 мм или 3D-печать). Задайте выкос 1–2° вправо и 1–2° вниз для компенсации реактивного момента винта. Проверьте балансировку винта и затяжку цанги до первого пуска."}
  ]);

  function revisionKey(model){
    const canonical=JSON.stringify(model,(_,value)=>{
      if(!value||typeof value!=="object"||Array.isArray(value))return value;
      return Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]]));
    });
    let a=2166136261,b=5381;
    for(let i=0;i<canonical.length;i++){
      const code=canonical.charCodeAt(i);
      a=Math.imul(a^code,16777619);
      b=Math.imul(b^code,33);
    }
    return (a>>>0).toString(16).padStart(8,"0")+(b>>>0).toString(16).padStart(8,"0");
  }

  function partKey(part){
    return JSON.stringify([part.type,part.catalogId,part.material,...dimensions.map(axis=>part.size[axis]),
      part.sketch,g().activeCad(part)?.signature]);
  }
  const designKey=model=>revisionKey({...model,workshopRevision:undefined});

  function revision(model){
    const stamp=model.workshopRevision;
    return stamp?.designKey&&stamp.designKey===designKey(model)?stamp:null;
  }

  function applied(model,record){
    if(model.workshopRevision?.measurementId!==record.id||model.eduProjectId!==record.project)return false;
    const part=model.parts.find(item=>item.id===record.partId);
    return !!part&&part.mass===U.kg(record.massG)&&(record.printReceipt?!!revision(model):partKey(part)===record.reference.partKey);
  }

  function partReference(part,model){
    const cad=g().activeCad(part);
    const sizeMm=cad?dimensions.map((_,axis)=>{
      let min=Infinity,max=-Infinity;
      for(let i=axis;i<cad.mesh.vertices.length;i+=3){
        min=Math.min(min,cad.mesh.vertices[i]);
        max=Math.max(max,cad.mesh.vertices[i]);
      }
      return U.mm(max-min);
    }):dimensions.map(axis=>U.mm(part.size[axis]));
    return {partKey:partKey(part),sizeMm,massG:U.g(g().properties(part).mass),
      material:part.material,modelKey:revisionKey(model)};
  }

  function validate(record){
    const ref=record?.reference;
    if(!validId(record?.id)||!validId(record.project)||
      typeof record.date!=="string"||!Number.isFinite(Date.parse(record.date))||
      typeof record.partId!=="string"||!/^[a-z][a-z0-9-]{0,55}$/i.test(record.partId)||
      !text(record.partName,80)||!record.partName.trim()||
      !between(record.massG,.01,5000)||!measuredSizes(record.sizeMm)||
      !text(record.material,80)||!record.material.trim()||
      !text(record.note,500)||!text(record.printer,80)||!text(record.slicer,80)||!text(record.profile,120)||
      !Object.hasOwn(fits,record.fit)||!text(ref?.partKey,72000)||!ref.partKey||
      !Array.isArray(ref.sizeMm)||ref.sizeMm.length!==3||!ref.sizeMm.every(n=>between(n,0,4000.001))||
      !between(ref.massG,0,10000000)||!text(ref.material,40)||!(/^[\da-f]{16}$/.test(ref.modelKey))||
      (record.image!=null && (!text(record.image,800000)||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(record.image))))
      throw Error("В записи замера детали есть недопустимые данные.");
    if(Object.hasOwn(record,"printReceipt")){
      const receipt=VZ.printKit.validateReceipt(record.printReceipt),source=receipt.reference;
      if(receipt.project!==record.project||receipt.partId!==record.partId||receipt.partName!==record.partName||
        source.modelKey!==ref.modelKey||source.partKey!==ref.partKey||source.massG!==ref.massG||
        source.material!==ref.material||!source.sizeMm.every((n,i)=>n===ref.sizeMm[i]))
        throw Error("Деталь или исходный расчёт замера не совпадают с паспортом печати.");
    }
    return record;
  }

  function preview(model,record){
    validate(record);
    if(record.printReceipt)throw Error("Для предпросмотра требуется проверка файла печати.");
    return massPlan(model,record);
  }

  async function previewVerified(model,record,signal){
    if(!record.printReceipt)return preview(model,record);
    validate(record);
    const expectedModel=JSON.stringify(model),frozen=JSON.parse(JSON.stringify(record));
    await VZ.printKit.checkCurrent(model,frozen.printReceipt,signal);
    if(JSON.stringify(model)!==expectedModel)throw Error("Модель изменилась. Повторите предпросмотр.");
    return massPlan(model,frozen);
  }

  function massPlan(model,record){
    if(model.eduProjectId!==record.project)throw Error("Замер относится к другому проекту.");
    const part=model.parts.find(item=>item.id===record.partId);
    if(!part)throw Error("Измеренная деталь отсутствует в этой редакции.");
    if(!record.printReceipt&&partKey(part)!==record.reference.partKey)
      throw Error("Форма или материал детали изменились. Откройте измеренную редакцию.");
    const mass=U.kg(record.massG);
    if(Math.abs(g().properties(part).mass-mass)<1e-10)
      throw Error("Эта масса уже используется в расчёте.");
    const next={...model,parts:model.parts.map(item=>item===part?{...item,mass}:item)};
    return {expectedModel:JSON.stringify(model),next,part,
      before:C.massProps(model),after:C.massProps(next)};
  }

  function measurements(pid){
    return E.all(collection).filter(record=>record.project===pid).sort((a,b)=>b.date.localeCompare(a.date));
  }

  function evidence(model){
    if(!model.eduProjectId)return [];
    const key=revisionKey(model);
    return measurements(model.eduProjectId).filter(record=>record.reference?.modelKey===key||applied(model,record));
  }

  function compareBench(profile,{voltageV,currentA,thrustG,throttlePercent=100}){
    if(!profile)throw Error("Выберите мотор для сравнения со стендом паспорта.");
    if(!between(throttlePercent,10,100)||!between(voltageV,1,30)||!between(currentA,.05,150)||!between(thrustG,.5,10000))
      throw Error("Проверьте значения напряжения, тока, тяги и газа.");
    const DP=VZ.drivePassports;
    const ref=DP?.interpolatePoint?DP.interpolatePoint(profile,throttlePercent):profile.rows.at(-1);
    const refThrustG=ref.thrustGf;
    const refCurrentA=ref.current;
    const refVoltageV=ref.voltage;
    const deltaThrustG=thrustG-refThrustG;
    const deltaThrustPct=refThrustG>0?(deltaThrustG/refThrustG)*100:0;
    const maxPassportCurrentA=Math.max(...profile.rows.map(r=>r.current));
    const overCurrent=currentA>maxPassportCurrentA;
    const overCurrentA=overCurrent?currentA-maxPassportCurrentA:0;
    const escRecommendedA=Math.max(profile.escMinA||0,Math.ceil(Math.max(currentA,maxPassportCurrentA)*1.25));
    return {
      throttlePercent,
      refThrustG,
      refCurrentA,
      refVoltageV,
      deltaThrustG,
      deltaThrustPct,
      maxPassportCurrentA,
      overCurrent,
      overCurrentA,
      escRecommendedA
    };
  }

  function validateBench(record){
    const DP=VZ.drivePassports;
    const profile=DP?.get(record?.passportId);
    if(!validId(record?.id)||!validId(record.project)||
      typeof record.date!=="string"||!Number.isFinite(Date.parse(record.date))||
      !profile||!text(record.propeller,80)||!record.propeller.trim()||
      !between(record.throttlePercent??100,10,100)||
      !between(record.voltageV,1,30)||!between(record.currentA,.05,150)||!between(record.thrustG,.5,10000)||
      !text(record.note??"",500))
      throw Error("В стендовом замере мотора есть недопустимые данные.");
    return record;
  }

  function benchMeasurements(pid){
    return E.all(benchCollection).filter(record=>record.project===pid).sort((a,b)=>b.date.localeCompare(a.date));
  }

  function estimateWingStructure(model,{sparMaterial="pine",skinType="mylar",ribStepMm=70}={}){
    const spar=sparMaterials[sparMaterial];
    const skin=skinMaterials[skinType];
    if(!spar)throw Error("Неизвестный материал лонжерона.");
    if(!skin)throw Error("Неизвестный материал обшивки.");
    if(!between(ribStepMm,30,250))throw Error("Шаг нервюр должен быть от 30 до 250 мм.");
    const lower=C.wingGeometry(model);
    const upper=model.upperWing?.installed?C.upperWingGeometry(model):null;
    const spanM=(lower.installedSpan||0)+(upper?.installedSpan||0);
    const areaM2=(lower.installedArea||0)+(upper?.installedArea||0);
    const meanChordM=spanM>0?areaM2/spanM:model.wing.rootChord;
    const sparSectionMm=spanM>0.85?4:3;
    const sparSectionM2=2*(sparSectionMm/1000)*(sparSectionMm/1000);
    const sparMassG=sparSectionM2*spanM*spar.densityKgM3*1000;
    const edgesMassG=(12e-6*spanM)*160*1000;
    const ribCount=spanM>0?Math.max(4,Math.ceil((spanM*1000)/ribStepMm)+1):0;
    const ribAreaM2=0.085*0.70*meanChordM*meanChordM;
    const ribMassG=ribCount*ribAreaM2*0.002*160*1000;
    const skinFactor=skinType==="foam3"?2.04:2.08;
    const skinMassG=areaM2*skinFactor*skin.gPerM2;
    const frameMassG=sparMassG+edgesMassG+ribMassG;
    const glueMassG=frameMassG*0.12+skinMassG*0.03;
    const totalWingG=frameMassG+skinMassG+glueMassG;
    const projectSkinDensity=model.skin.id==="balsa"?0.42:model.skin.id==="foam"?0.30:0.36;
    const projectWingG=areaM2*projectSkinDensity*1000;
    const deltaG=totalWingG-projectWingG;
    const deltaPct=projectWingG>0?(deltaG/projectWingG)*100:0;
    const specificMassGDm2=areaM2>0?totalWingG/(areaM2*100):0;
    return {
      spanMm:spanM*1000,
      areaM2,
      meanChordMm:meanChordM*1000,
      sparMaterial:spar.id,
      sparSectionMm,
      skinType:skin.id,
      ribStepMm,
      ribCount,
      sparMassG,
      edgesMassG,
      ribMassG,
      frameMassG,
      skinMassG,
      glueMassG,
      totalWingG,
      projectWingG,
      deltaG,
      deltaPct,
      specificMassGDm2
    };
  }

  function benchPanel(host,model,records,refresh){
    if(!host)return;
    const DP=VZ.drivePassports,esc=E.escape;
    if(!DP){host.innerHTML="";return;}
    const activeId=model.prop.passportId&&DP.get(model.prop.passportId)?model.prop.passportId:DP.profiles[0].id;
    const activeProfile=DP.get(activeId);
    const motorOptions=DP.profiles.map(p=>`<option value="${esc(p.id)}"${p.id===activeId?" selected":""}>${esc(DP.label(p))}</option>`).join("");
    const cards=records.map(r=>{
      const profile=DP.get(r.passportId);
      const cmp=r.comparison||compareBench(profile,r);
      const sign=cmp.deltaThrustG>=0?"+":"";
      const pctSign=cmp.deltaThrustPct>=0?"+":"";
      const motorName=profile?`${profile.maker} ${profile.model} ${profile.kv} KV`:r.passportId;
      return `<article class="ws-bench-card">
        <header><strong>${esc(motorName)} · ${esc(r.propeller)}</strong><time datetime="${esc(r.date)}">${esc(new Date(r.date).toLocaleDateString("ru-RU"))}</time></header>
        <p class="ws-bench-nums">Замер (${cmp.throttlePercent}% газа) · <b>${F.d1(r.voltageV)} В</b> · <b>${F.d1(r.currentA)} А</b> · <b>${F.d1(r.thrustG)} г</b></p>
        <p class="ws-bench-ref">Стенд паспорта · ${F.d1(cmp.refThrustG)} г при ${F.d1(cmp.refCurrentA)} А · Расхождение: <strong>${sign}${F.d1(cmp.deltaThrustG)} г (${pctSign}${F.d1(cmp.deltaThrustPct)}%)</strong></p>
        ${cmp.overCurrent?`<p class="ws-bench-warn" role="alert">Превышение паспортного тока (${F.d1(cmp.maxPassportCurrentA)} А) на ${F.d1(cmp.overCurrentA)} А. Уменьшите шаг/диаметр винта и используйте ESC от ${cmp.escRecommendedA} А.</p>`:""}
        ${r.note?`<small>${esc(r.note)}</small>`:""}
      </article>`;
    }).join("");
    host.innerHTML=`<h2>Стендовый замер мотора</h2>
      <p class="ws-bench-note">Фактические стендовые измерения сохраняются в дневнике отдельно от паспортной таблицы двигателя.</p>
      <form class="edu-form" data-ws-bench-form>
        <div class="edu-fields">
          <label>Мотор по паспорту<select name="passportId" required>${motorOptions}</select></label>
          <label>Установленный винт<input name="propeller" required maxlength="80" value="${esc(activeProfile.propeller)}" placeholder="Например, APC 8 × 4"></label>
        </div>
        <div class="ws-bench-fields">
          <label>Газ, %<select name="throttlePercent"><option value="50">50%</option><option value="75">75%</option><option value="100" selected>100%</option></select></label>
          <label>Напряжение, В<input required type="number" name="voltageV" min="1" max="30" step="0.1" value="${activeProfile.rows.at(-1).voltage}" inputmode="decimal"></label>
          <label>Ток, А<input required type="number" name="currentA" min="0.05" max="150" step="0.1" inputmode="decimal"></label>
          <label>Тяга, г<input required type="number" name="thrustG" min="0.5" max="10000" step="0.5" inputmode="decimal"></label>
        </div>
        <label>Условия стенда и замечания<input name="note" maxlength="500" placeholder="Например, безмен/весы, АКБ 3S 1500 мА·ч"></label>
        <button class="btn btn-primary">Записать замер стенда</button>
      </form>
      <p data-ws-bench-status class="ws-bench-status" role="status" hidden></p>
      ${cards?`<div class="ws-bench-journal">${cards}</div>`:""}`;
    const form=host.querySelector("[data-ws-bench-form]");
    const status=host.querySelector("[data-ws-bench-status]");
    const select=form.querySelector('select[name="passportId"]');
    const propInput=form.querySelector('input[name="propeller"]');
    let customProp=false;
    propInput.oninput=()=>{customProp=true;};
    select.onchange=()=>{
      const next=DP.get(select.value);
      if(next&&!customProp)propInput.value=next.propeller;
      const vInput=form.querySelector('input[name="voltageV"]');
      if(next&&vInput)vInput.value=next.rows.at(-1).voltage;
    };
    form.onsubmit=event=>{
      event.preventDefault();
      if(!form.reportValidity())return;
      const data=new FormData(form);
      const profile=DP.get(data.get("passportId"));
      try{
        const payload={
          passportId:profile.id,
          propeller:String(data.get("propeller")).trim(),
          throttlePercent:Number(data.get("throttlePercent")),
          voltageV:Number(data.get("voltageV")),
          currentA:Number(data.get("currentA")),
          thrustG:Number(data.get("thrustG")),
          note:String(data.get("note")||"").trim()
        };
        const comparison=compareBench(profile,payload);
        const record=validateBench({
          id:E.uid(),
          project:model.eduProjectId,
          date:new Date().toISOString(),
          modelKey:revisionKey(model),
          ...payload,
          comparison
        });
        E.write(benchCollection,record);
        refresh();
        const afterStatus=document.querySelector("[data-ws-bench-status]");
        if(afterStatus){
          afterStatus.hidden=false;
          afterStatus.textContent=comparison.overCurrent
            ?`Замер сохранён. Внимание: ток выше паспортного на ${F.d1(comparison.overCurrentA)} А!`
            :"Замер стенда сохранён и сравнён с паспортом.";
        }
      }catch(error){
        status.hidden=false;
        status.textContent=error.message;
      }
    };
  }

  function wingBaySvg(){
    return `<svg viewBox="0 0 420 130" class="ws-craft-svg" role="img" aria-label="Схема отсека крыла из реек и нервюр">
      <rect x="8" y="8" width="404" height="114" fill="#fbfcf9" stroke="#c8d2cb" stroke-width="1"/>
      <path d="M40 72 Q125 22 360 72 Q195 78 40 72 Z" fill="#e8efe9" stroke="#2f4a3c" stroke-width="1.8"/>
      <rect x="132" y="34" width="16" height="8" fill="#c77a38" stroke="#5f3b16" stroke-width="1"/>
      <rect x="132" y="64" width="16" height="8" fill="#c77a38" stroke="#5f3b16" stroke-width="1"/>
      <line x1="140" y1="42" x2="140" y2="64" stroke="#5f3b16" stroke-width="1.2" stroke-dasharray="2 2"/>
      <circle cx="46" cy="70" r="4" fill="#d99f5e" stroke="#5f3b16" stroke-width="1"/>
      <polygon points="348,70 360,72 348,74" fill="#d99f5e" stroke="#5f3b16" stroke-width="1"/>
      <line x1="40" y1="98" x2="360" y2="98" stroke="#50625a" stroke-width="1"/>
      <line x1="40" y1="93" x2="40" y2="103" stroke="#50625a" stroke-width="1"/>
      <line x1="360" y1="93" x2="360" y2="103" stroke="#50625a" stroke-width="1"/>
      <text x="200" y="112" text-anchor="middle" font-size="10" fill="#2c3a32">Хорда крыла · лонжерон на ~25–30% от носка</text>
      <text x="156" y="31" font-size="10" fill="#5f3b16">Полки лонжерона</text>
      <text x="224" y="54" font-size="10" fill="#2f4a3c">Нервюра (бальза 2 мм)</text>
      <text x="48" y="54" font-size="10" fill="#5f3b16">Передняя кромка</text>
    </svg>`;
  }

  function craftPanel(host,model){
    if(!host)return;
    const esc=E.escape;
    let activeStep=0;
    const defaultSkin=model.skin?.id==="foam"?"foam3":model.skin?.id==="balsa"?"mylar":"tissue";
    const state={sparMaterial:"pine",skinType:defaultSkin,ribStepMm:70};

    function renderEstimate(){
      const target=host.querySelector("[data-ws-craft-calc-result]");
      if(!target)return;
      const r=estimateWingStructure(model,state);
      const sign=r.deltaG>=0?"+":"";
      const pctSign=r.deltaPct>=0?"+":"";
      target.innerHTML=`<div class="ws-craft-metrics">
        <div><small>Размах / площадь модели</small><strong>${F.int(r.spanMm)} мм · ${F.d3(r.areaM2)} м²</strong></div>
        <div><small>Каркас (${r.ribCount} нервюр + лонжерон ${r.sparSectionMm}×${r.sparSectionMm})</small><strong>${F.d1(r.frameMassG)} г</strong></div>
        <div><small>Обшивка + клей</small><strong>${F.d1(r.skinMassG)} + ${F.d1(r.glueMassG)} г</strong></div>
        <div><small>Оценка крыла / проект</small><strong>${F.d1(r.totalWingG)} г <small>(проект ${F.d1(r.projectWingG)} г, ${sign}${F.d1(r.deltaG)} г / ${pctSign}${F.int(r.deltaPct)}%)</small></strong></div>
      </div>
      <table class="edu-comparison">
        <thead><tr><th>Элемент крыла</th><th>Масса, г</th></tr></thead>
        <tbody>
          <tr><th scope="row">Полки лонжерона (2 шт.)</th><td>${F.d1(r.sparMassG)}</td></tr>
          <tr><th scope="row">Передняя и задняя кромки</th><td>${F.d1(r.edgesMassG)}</td></tr>
          <tr><th scope="row">Нервюры (${r.ribCount} шт., шаг ${r.ribStepMm} мм)</th><td>${F.d1(r.ribMassG)}</td></tr>
          <tr><th scope="row">Обшивка (верх + низ)</th><td>${F.d1(r.skinMassG)}</td></tr>
          <tr><th scope="row">Клей и усиления</th><td>${F.d1(r.glueMassG)}</td></tr>
          <tr><th scope="row">Итого расчёт (удельная ${F.d1(r.specificMassGDm2)} г/дм²)</th><td>${F.d1(r.totalWingG)}</td></tr>
        </tbody>
      </table>`;
    }

    function renderSteps(){
      const nav=host.querySelector("[data-ws-craft-steps]");
      const detail=host.querySelector("[data-ws-craft-step-detail]");
      if(!nav||!detail)return;
      nav.innerHTML=wingCraftSteps.map((s,i)=>`<button type="button" data-craft-step="${i}" aria-pressed="${i===activeStep?"true":"false"}">${esc(s.title)}</button>`).join("");
      const cur=wingCraftSteps[activeStep];
      detail.innerHTML=`<h3>${esc(cur.title)}</h3><p><strong>${esc(cur.summary)}.</strong> ${esc(cur.details)}</p>`;
      nav.querySelectorAll("[data-craft-step]").forEach(btn=>{
        btn.onclick=()=>{activeStep=Number(btn.dataset.craftStep);renderSteps();};
      });
    }

    const skinRows=Object.values(skinMaterials).map(s=>`<tr>
      <th scope="row">${esc(s.name)}</th>
      <td>${s.gPerM2} г/м²</td>
      <td>${esc(s.tension)}</td>
      <td>${esc(s.pros)}</td>
    </tr>`).join("");

    host.innerHTML=`<h2>Практикум: каркас из реек и обшивка</h2>
      <div class="ws-craft-layout">
        <div class="ws-craft-guide">
          ${wingBaySvg()}
          <div class="ws-craft-steps" data-ws-craft-steps role="tablist" aria-label="Этапы сборки крыла"></div>
          <div class="ws-craft-step-box" data-ws-craft-step-detail></div>
          <details class="edu-fold">
            <summary>Сравнение материалов обшивки (масса и натяжение)</summary>
            <div class="ws-craft-table-wrap">
              <table class="ws-craft-skin-table">
                <thead><tr><th scope="col">Материал</th><th scope="col">Плотность</th><th scope="col">Способ натяжения</th><th scope="col">Особенности</th></tr></thead>
                <tbody>${skinRows}</tbody>
              </table>
            </div>
          </details>
        </div>
        <div class="ws-craft-calc">
          <h3>Калькулятор массы крыла по текущей модели</h3>
          <p class="ws-bench-note">Берёт размах и площадь из геометрии вашего проекта и сравнивает с весовой сводкой модели.</p>
          <div class="edu-form ws-craft-inputs">
            <label>Материал лонжерона
              <select data-ws-calc="sparMaterial">
                ${Object.values(sparMaterials).map(s=>`<option value="${s.id}"${s.id===state.sparMaterial?" selected":""}>${esc(s.name)} (${s.densityKgM3} кг/м³)</option>`).join("")}
              </select>
            </label>
            <label>Обшивка
              <select data-ws-calc="skinType">
                ${Object.values(skinMaterials).map(s=>`<option value="${s.id}"${s.id===state.skinType?" selected":""}>${esc(s.name)} (${s.gPerM2} г/м²)</option>`).join("")}
              </select>
            </label>
            <label>Шаг нервюр, мм (<output data-ws-rib-out>${state.ribStepMm}</output> мм)
              <input type="range" min="40" max="120" step="5" value="${state.ribStepMm}" data-ws-calc="ribStepMm">
            </label>
          </div>
          <div data-ws-craft-calc-result></div>
        </div>
      </div>`;

    renderSteps();
    renderEstimate();
    host.querySelectorAll("[data-ws-calc]").forEach(el=>{
      el.oninput=el.onchange=()=>{
        const key=el.dataset.wsCalc;
        state[key]=key==="ribStepMm"?Number(el.value):el.value;
        if(key==="ribStepMm"){
          const out=host.querySelector("[data-ws-rib-out]");
          if(out)out.textContent=String(state.ribStepMm);
        }
        renderEstimate();
      };
    });
  }

  function panel(host,model,records,smallPhoto,refresh){
    if(!host)return;
    const escape=E.escape;
    const partOptions=model.parts.map(part=>'<option value="'+escape(part.id)+'">'+escape(part.name)+'</option>').join("");
    const numbers=dimensions.map(axis=>'<label>'+axis.toUpperCase()+', мм<input required type="number" name="'+axis+'" min=".01" max="4000" step=".01" inputmode="decimal"></label>').join("");
    const textField=(name,label,max)=>'<label>'+label+'<input name="'+name+'" maxlength="'+max+'"></label>';
    const cards=records.map(record=>{
      const print=[["Принтер",record.printer],["Слайсер",record.slicer],["Профиль",record.profile]]
        .filter(([,value])=>value).map(([label,value])=>escape(label)+" · "+escape(value)).join("<br>");
      const inUse=applied(model,record);
      return '<article><header><strong>'+escape(record.partName)+'</strong><time datetime="'+escape(record.date)+'">'+
        escape(new Date(record.date).toLocaleDateString("ru-RU"))+'</time></header><p>Замер · '+F.d2(record.massG)+' г · '+
        record.sizeMm.map(F.d2).join(" × ")+' мм · '+escape(record.material)+'</p><p>Расчёт при замере · '+
        F.d2(record.reference.massG)+' г · '+record.reference.sizeMm.map(F.d2).join(" × ")+' мм</p>'+
        '<small>'+escape(fits[record.fit])+(record.note?' · '+escape(record.note):'')+'</small>'+
        (print?'<small>'+print+'</small>':'')+
        (record.image?'<img src="'+escape(record.image)+'" alt="Фото измеренной детали" loading="lazy">':'')+
        (inUse?'<p>Масса учтена в этой редакции.</p>':
          '<button class="btn btn-ghost" type="button" data-ws-mass-preview="'+escape(record.id)+'">Предпросмотр массы</button>')+
        '</article>';
    }).join("");
    host.innerHTML='<h2>Измерения деталей</h2>'+
      (partOptions?'<form class="edu-form" data-ws-part-form><label>Деталь<select name="part" required>'+partOptions+
        '</select></label><div class="ws-part-fields">'+numbers+'</div><div class="edu-fields"><label>Масса, г<input type="number" name="mass" required min=".01" max="5000" step=".01" inputmode="decimal"></label>'+
        '<label>Материал образца<input name="material" required maxlength="80"></label></div>'+
        '<label>Инструмент и результаты<textarea name="note" maxlength="500" rows="2"></textarea></label>'+
        '<details class="ws-print-evidence"><summary>Печать, посадка и фото</summary>'+
        '<div class="edu-fields">'+textField("printer","Принтер",80)+textField("slicer","Слайсер",80)+'</div>'+
        textField("profile","Профиль печати",120)+'<label>Посадка<select name="fit">'+
        Object.entries(fits).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join("")+
        '</select></label><label>Фото детали<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label></details>'+
        '<button class="btn btn-primary">Сохранить замер</button></form>':
        '<p>Добавьте деталь в конструкторе, чтобы записать её размеры и массу.</p>')+
      '<p data-ws-part-status class="edu-result" role="status" hidden></p><div data-ws-part-preview hidden></div>'+
      (cards?'<div class="ws-part-journal">'+cards+'</div>':'');
    const status=host.querySelector("[data-ws-part-status]"),previewNode=host.querySelector("[data-ws-part-preview]");
    function message(value,node=status){
      node.hidden=!value;
      node.textContent=value;
    }
    const form=host.querySelector("[data-ws-part-form]");
    if(form)form.onsubmit=async event=>{
      event.preventDefault();
      if(!form.reportValidity())return;
      const button=form.querySelector("button");
      button.disabled=true;
      try{
        const data=new FormData(form),part=model.parts.find(item=>item.id===data.get("part"));
        const file=data.get("photo");
        const record={id:E.uid(),project:model.eduProjectId,date:new Date().toISOString(),partId:part.id,partName:part.name,
          sizeMm:dimensions.map(axis=>Number(data.get(axis))),massG:Number(data.get("mass")),
          material:String(data.get("material")).trim(),note:String(data.get("note")).trim(),
          printer:String(data.get("printer")).trim(),slicer:String(data.get("slicer")).trim(),
          profile:String(data.get("profile")).trim(),fit:data.get("fit"),reference:partReference(part,model)};
        if(file?.size)record.image=await smallPhoto(file);
        E.write(collection,validate(record));
        refresh();
        message("Замер детали сохранён.",document.querySelector("[data-ws-part-status]"));
      }catch(error){
        button.disabled=false;
        const quota=error?.name==="QuotaExceededError";
        message(quota?"Память заполнена. Уменьшите фото и повторите сохранение.":error.message);
      }
    };
    for(const button of host.querySelectorAll("[data-ws-mass-preview]"))button.onclick=()=>{
      try{
        const record=records.find(item=>item.id===button.dataset.wsMassPreview);
        const state=VZ.ui.State,plan=preview(state.model,record);
        const currentMass=U.g(g().properties(plan.part).mass);
        const row=(label,a,b,format)=>'<tr><th scope="row">'+label+'</th><td>'+format(a)+'</td><td>'+format(b)+'</td></tr>';
        previewNode.hidden=false;
        previewNode.innerHTML='<h3>Предпросмотр · '+escape(plan.part.name)+'</h3><table class="edu-comparison"><thead><tr><th>Параметр</th><th>Сейчас</th><th>После</th></tr></thead><tbody>'+
          row("Масса детали, г",currentMass,record.massG,F.d2)+
          row("Масса сборки, г",U.g(plan.before.total),U.g(plan.after.total),F.d2)+
          row("Центр масс от носа, мм",U.mm(plan.before.cgX),U.mm(plan.after.cgX),F.d2)+'</tbody></table>'+
          '<p>В новую редакцию переносится измеренная масса. Размеры и данные печати остаются в журнале.</p>'+
          '<div class="edu-actions"><button class="btn btn-primary" type="button" data-ws-mass-apply>Создать редакцию</button>'+
          '<button class="btn btn-ghost" type="button" data-ws-mass-cancel>Отменить предпросмотр</button></div>';
        message(record.reference.modelKey===revisionKey(state.model)?"":"Замер сделан на другой редакции этой детали. Прогноз рассчитан для текущей сборки.");
        const apply=previewNode.querySelector("[data-ws-mass-apply]");
        previewNode.querySelector("[data-ws-mass-cancel]").onclick=()=>{
          previewNode.hidden=true;
          message("");
          button.focus();
        };
        apply.onclick=()=>{
          try{
            const id=E.uid(),label="По замеру · "+plan.part.name+" · "+id.slice(0,8);
            const next={...plan.next,workshopRevision:{id,label,measurementId:record.id,designKey:designKey(plan.next)}};
            VZ.ui.commitRevision(plan.expectedModel,next,label,"До замера · "+id.slice(0,8));
            refresh();
            message("Редакция сохранена. Новая центровка применена.",document.querySelector("[data-ws-part-status]"));
          }catch(error){
            message(error?.name==="QuotaExceededError"?"Память заполнена. Редакция ещё не сохранена.":error.message);
          }
        };
        apply.focus({preventScroll:true});
        previewNode.scrollIntoView({block:"nearest"});
      }catch(error){
        previewNode.hidden=true;
        message(error.message);
      }
    };
  }

  VZ.workshopMeasurements={collection,benchCollection,validate,validateBench,compareBench,preview,
    partReference,revisionKey,revision,applied,measurements,benchMeasurements,evidence,
    estimateWingStructure,sparMaterials,skinMaterials,wingCraftSteps,panel,benchPanel,craftPanel};
})(globalThis);
