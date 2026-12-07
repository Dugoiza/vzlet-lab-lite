(function(root){
  "use strict";
  const VZ=root.VZ,P=VZ.drivePassports;
  const format=(value,places=2)=>value.toLocaleString("ru-RU",{maximumFractionDigits:places});
  const esc=s=>String(s??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const motorGroups=[
    {id:"budget",label:"Бюджет · AliExpress/Авито",shortLabel:"Бюджет",
      ids:["a2212-13t-1000-1045-v1","a2212-10t-1400-8040-v1","a2212-6t-2200-6040-v1"]},
    {id:"mid",label:"Средний класс · EMAX/Turnigy",shortLabel:"Средний класс",
      ids:["emax-xa2212-980-9060-v1","emax-xa2212-1400-8060-v1","turnigy-d2826-10-1400-8040-v1","emax-mt1806-2280-6040-v1"]},
    {id:"pro",label:"Профи · SunnySky/T-Motor",shortLabel:"Профи",
      ids:["sunnysky-x2212-980-1047-v1","sunnysky-x2212-1400-8040-v1","tmotor-at2308-1450-apc86-v1","tmotor-at2312-1150-apc96-v1"]},
    {id:"micro",label:"Микро · 1S/2S",shortLabel:"Микро",
      ids:["racerstar-br1104-4000-5030-v1","coreless-8520-1s-65mm-v1"]}
  ];
  function groupedProfiles(){
    const used=new Set();
    const groups=motorGroups.map(group=>{
      const items=group.ids.map(id=>P.get(id)).filter(Boolean);
      for(const item of items)used.add(item.id);
      return {...group,items};
    }).filter(g=>g.items.length>0);
    const rest=P.profiles.filter(p=>!used.has(p.id));
    if(rest.length)groups.push({id:"other",label:"Другие моторы",shortLabel:"Другие",items:rest});
    return groups;
  }
  const capacities=[500,1000,1500,2200];
  let selectedCapacityMah=1000;
  let pendingMount=null;
  const installedMount=model=>model.parts.find(part=>
    (part.mount||part.supportConflict?.mount)?.surface==="motorRear");

  function mountControls(model,profile){
    if(installedMount(model))return '<button type="button" class="btn btn-sm" data-drive-mount-open>Открыть мотораму</button>';
    if(!model.prop.installed)return '';
    const spec=profile.rearMount;
    if(!P.supportsM3Plate(profile)){
      if(!spec.threads){
        return `<p class="studio-drive-note">Крепление: ${esc(spec.thread)}. Задний фланец 4 × M3 отсутствует — крепите мотор цилиндрическим зажимом в корпусе.</p>`;
      }
      return `<p class="studio-drive-note">Задний фланец ${spec.threads} × ${esc(spec.thread)} (${spec.horizontalMm} × ${spec.verticalMm} мм). Автопластина строится только под M3 — пластину под ${esc(spec.thread)} можно создать в CAD.</p>`;
    }
    const shaftDefault=profile.shaftDiameter*1000>=4?8:Math.max(5,Math.ceil(profile.shaftDiameter*1000+3));
    const shaftMin=Math.ceil(profile.shaftDiameter*1000+0.5);
    const fields=[["width","Ширина",36,1],["height","Высота",40,1],["thickness","Толщина",3,1],
      ["screws","Ø под винты M3",spec.clearanceMm,3],["shaft","Ø под вал",shaftDefault,shaftMin]];
    return `<details class="studio-drive-mount"><summary>Моторама</summary><form data-drive-mount>
      <p class="studio-drive-note">Учебная пластина. Четыре сквозных отверстия расположены крестом. Размеры в миллиметрах.</p>
      <fieldset class="studio-drive-mount-fields" aria-label="Размеры пластины в миллиметрах">${fields.map(([key,label,value,min])=>
        `<label>${label}<input type="number" name="${key}" min="${min}" max="2000" step="any" value="${value}" required></label>`).join("")}</fieldset>
      <div class="studio-drive-mount-actions"><button class="btn btn-primary btn-sm" type="submit">Построить мотораму</button><button type="button" data-drive-mount-cancel hidden>Отмена</button></div>
      <p class="studio-drive-status" data-drive-mount-status role="status"></p>
    </form></details>`;
  }

  function compatibilityBlock(model,profile){
    if(!profile)return '';
    const massKg=VZ.core?.massProps?VZ.core.massProps(model).total:0;
    if(!(massKg>0))return '';
    const cap=capacities.includes(selectedCapacityMah)?selectedCapacityMah:1000;
    const fit=P.compatibility(profile,massKg,cap);
    const capOptions=capacities.map(mah=>`<option value="${mah}"${mah===cap?" selected":""}>${mah} мА·ч</option>`).join("");
    return `<section class="studio-drive-fit" aria-label="Совместимость с моделью">
      <div class="studio-drive-fit-head">
        <h3>Подойдёт ли к моему самолёту?</h3>
        <span class="studio-drive-badge" data-level="${esc(fit.verdict.level)}">${esc(fit.verdict.label)}</span>
      </div>
      <p class="studio-drive-fit-text">${esc(fit.verdict.text)}</p>
      <dl class="studio-drive-fit-grid">
        <div><dt>Масса модели</dt><dd>${format(fit.totalMassG,0)} г</dd></div>
        <div><dt>Тяговооружённость T/W</dt><dd>${format(fit.twr,2)}</dd></div>
        <div><dt>Рекомендуемый ESC (I<sub>max</sub>×1,25)</dt><dd>от ${fit.escRecommendedA} А <small>(${fit.escCalcA} А расчёт)</small></dd></div>
        <div><dt>Макс. тяга (стенд)</dt><dd>${format(fit.maxThrustGf,0)} г</dd></div>
      </dl>
      <label class="studio-drive-cap">Ёмкость АКБ (при 80% разряда)<select data-drive-capacity>${capOptions}</select></label>
      <div class="studio-drive-flight-times" data-drive-flight-times>
        <div><span>На 50% газа (${format(fit.current50,1)} А)</span><strong>≈ ${format(fit.flightMin50,1)} мин</strong></div>
        <div><span>На 100% газа (${format(fit.current100,1)} А)</span><strong>≈ ${format(fit.flightMin100,1)} мин</strong></div>
      </div>
      <p class="studio-drive-note">Оценка времени дана для статического тока по таблице при 80% разряда батареи.</p>
    </section>`;
  }

  function compareMotorsBlock(currentId){
    const groups=groupedProfiles();
    const rows=groups.map(group=>{
      const groupRow=`<tr class="studio-drive-group-row"><th scope="colgroup" colspan="7">${esc(group.label)}</th></tr>`;
      const motorRows=group.items.map(p=>{
        const last=p.rows.at(-1);
        const iMax=Math.max(...p.rows.map(r=>r.current));
        const escA=Math.max(p.escMinA||0,Math.ceil(iMax*1.25));
        const active=p.id===currentId;
        const price=p.priceHint?` · ${p.priceHint.replace(/\s*\(.*?\)\s*/g,"")}`:"";
        return `<tr${active?' data-selected="true"':''}>
          <th scope="row"><strong>${esc(p.maker)} ${esc(p.model)}</strong><small>${p.kv} KV · ${esc(p.cells||"3S")}${esc(price)}</small></th>
          <td>${format(p.motorKg*1000,1)} г</td>
          <td>${esc(p.propeller)}</td>
          <td>${format(last.thrustGf,0)} г</td>
          <td>${format(iMax,1)} А</td>
          <td>≥${escA} А</td>
          <td><button type="button" class="btn btn-sm${active?"":" btn-primary"}" data-drive-pick="${esc(p.id)}"${active?" disabled aria-current=\"true\"":""}>${active?"Выбран":"Выбрать"}</button></td>
        </tr>`;
      }).join("");
      return groupRow+motorRows;
    }).join("");
    return `<details class="studio-drive-compare">
      <summary>Сравнить моторы (${P.profiles.length})</summary>
      <div class="studio-drive-table-wrap">
        <table class="studio-drive-compare-table">
          <thead><tr><th scope="col">Мотор</th><th scope="col">Масса</th><th scope="col">Винт</th><th scope="col">Тяга</th><th scope="col">Ток</th><th scope="col">ESC</th><th scope="col">Выбор</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </details>`;
  }

  function avitoGuideBlock(){
    return `<details class="studio-drive-avito">
      <summary>Памятка покупки мотора на Авито</summary>
      <div class="studio-drive-avito-body">
        <h4>6 вопросов продавцу до встречи</h4>
        <ol>
          <li>Какая точная маркировка и KV указаны на корпусе (или на коробке) — не стёрлась ли гравировка?</li>
          <li>Какой диаметр вала, ровный ли он и есть ли в комплекте крестовина, винты и цанга/адаптер под винт?</li>
          <li>Не укорочены ли провода обмотки и какие разъёмы установлены (например, бананы 3,5 мм)?</li>
          <li>На каком аккумуляторе (2S/3S) и с каким винтом мотор летал, были ли падения или перегрев?</li>
          <li>Есть ли возможность при передаче кратко прокрутить мотор от регулятора (ESC) без винта?</li>
          <li>Почему продаётся мотор и есть ли посторонний шум или люфт в подшипниках?</li>
        </ol>
        <h4>Как проверить б/у мотор на месте</h4>
        <ul>
          <li><strong>Люфт вала:</strong> слегка покачайте ротор вдоль и поперёк оси — стука и заметного шата быть не должно.</li>
          <li><strong>Лёгкость вращения:</strong> прокрутите ротор пальцами — магнитные «шаги» ровные, без хруста песка, скрипа и цепляния колокола.</li>
          <li><strong>Цвет и запах обмоток:</strong> загляните в окна статора — лак медный или золотистый, без почернения и запаха гари.</li>
          <li><strong>Крепёж и цанга:</strong> проверьте наличие заднего креста (16×19 M3 или 12×16 M2), стопорного кольца и ровной цанги под винт.</li>
          <li><strong>Проверка с ESC и АКБ:</strong> запускайте только <em>без винта</em> на малом газе — мотор должен стартовать мягко, без дёргания и сильной вибрации.</li>
        </ul>
      </div>
    </details>`;
  }

  function cancelMount(){
    pendingMount?.abort();pendingMount=null;
  }

  function showPart(part){
    const ui=VZ.ui;
    ui.State.selection="custom-"+part.id;ui.State.inspTab="geo";
    ui.renderTree();ui.renderInspector();ui.drawBuilder();
  }

  function wireMount(host){
    const ui=VZ.ui,open=host.querySelector("[data-drive-mount-open]"),form=host.querySelector("[data-drive-mount]");
    if(open)open.onclick=()=>{const part=installedMount(ui.State.model);if(part)showPart(part);};
    if(!form)return;
    const fields=form.querySelector("fieldset"),submit=form.querySelector('[type="submit"]');
    const stop=form.querySelector("[data-drive-mount-cancel]"),status=form.querySelector("[data-drive-mount-status]");
    stop.onclick=cancelMount;
    form.oninput=()=>{if(!pendingMount)status.textContent="";};
    form.onsubmit=async event=>{
      event.preventDefault();
      if(pendingMount)return;
      const base=ui.State.model,previous=JSON.stringify(base),existing=installedMount(base);
      if(existing){showPart(existing);return;}
      const data=Object.fromEntries([...new FormData(form)].map(([key,value])=>[key,Number(value)]));
      const job=pendingMount=new AbortController();
      fields.disabled=submit.disabled=true;stop.hidden=false;
      status.textContent="Строим пластину и отверстия…";
      try{
        if(base.parts.length>=64)throw Error("В модели уже 64 детали.");
        const {part,holes}=P.mountPlate(base,VZ.customParts.sample("box").id,data);
        const cad=await VZ.cadBridge.solid(part,holes,job.signal);
        if(job.signal.aborted||!form.isConnected||ui.State.screen!=="builder")return;
        if(base!==ui.State.model||previous!==JSON.stringify(base))throw Error("Сборка изменилась. Постройте мотораму ещё раз.");
        const updated={...part,cad};
        if(!await ui.applyAssembly(base,{...base,parts:[...base.parts,updated]},"custom-"+part.id,job.signal))return;
        pendingMount=null;
        showPart(updated);ui.toast("Моторама добавлена");
      }catch(error){if(!job.signal.aborted)status.textContent=error.message;}
      finally{
        if(pendingMount===job)pendingMount=null;
        if(form.isConnected&&!pendingMount){
          fields.disabled=submit.disabled=false;stop.hidden=true;
          if(job.signal.aborted)status.textContent="Построение отменено.";
        }
      }
    };
  }

  function render(model){
    const prop=model.prop;
    const options=groupedProfiles().map(group=>`<optgroup label="${esc(group.label)}">${group.items.map(profile=>
      `<option value="${esc(profile.id)}"${profile.id===prop.passportId?" selected":""}>${esc(P.label(profile))}</option>`).join("")}</optgroup>`).join("");
    const profile=P.get(prop.passportId);
    const chooser='<label for="studio-drive-choice">Паспорт двигателя</label><select id="studio-drive-choice"><option value="">Ручная настройка</option>'+options+'</select><p class="studio-drive-status" data-drive-status role="status"></p>';
    const equipment=VZ.equipmentUI.power(model);
    if(!profile){
      return '<section class="studio-drive-passport">'+chooser+equipment+compareMotorsBlock("")+avitoGuideBlock()+'</section>';
    }
    const last=profile.rows.at(-1),first=profile.rows[0];
    const mount=profile.rearMount;
    const rows=profile.rows.map(p=>`<tr><th scope="row">${p.percent}</th><td>${format(p.voltage)}</td><td>${format(p.current)}</td><td>${format(p.rpm,0)}</td><td>${format(p.thrustGf,0)} г (${format(p.thrustN,2)} Н)</td></tr>`).join("");
    const values=[
      ["Мотор с проводами",format(profile.motorKg*1000,0)+" г"],
      ["Габарит",`Ø${format(profile.motorDiameter*1000,1)} × ${format(profile.overallLength*1000,1)} мм`],
      ["Вал",`Ø${format(profile.shaftDiameter*1000,2)} мм`],
      ["Тяга при 100%",`${format(last.thrustGf,0)} г (${format(last.thrustN,2)} Н)`]
    ];
    if(profile.cells)values.push(["Питание",profile.cells]);
    if(profile.dataBasis)values.push(["Основание",profile.dataBasis]);
    const valuesHtml=values.map(([title,value])=>`<div><dt>${esc(title)}</dt><dd>${esc(value)}</dd></div>`).join("");
    const battery=P.hasBattery(model)?"Массу и положение батареи берём из деталей сборки.":"Масса и положение батареи заданы в учебной сборке.";
    const diameter=profile.drawingDiameterMm?`<p class="studio-drive-note">Диаметр в таблице Ø${format(profile.motorDiameter*1000)} мм, на чертеже Ø${format(profile.drawingDiameterMm)} мм. В 3D использован размер из таблицы.</p>`:"";
    const mountDesc=mount.threads>0
      ?`Задний фланец ${mount.threads} × ${mount.thread}, шаг ${mount.horizontalMm} × ${mount.verticalMm} мм. Центр массы принят по середине габарита.`
      :`Крепление: ${mount.thread} (без заднего креста). Центр массы принят по середине габарита.`;
    const priceNote=profile.priceHint?`<p class="studio-drive-note">Цена: ${esc(profile.priceHint)}.</p>`:"";
    const benchNote=profile.benchNote||"Точки 40–100% получены на стенде производителя. Между ними и до нуля используется линейная оценка. Полёт использует статическую тягу при любой скорости.";
    const links=[
      profile.source?`<a href="${esc(profile.source)}" target="_blank" rel="noopener noreferrer">${esc(profile.sourceLabel||"Источник данных")}</a>`:"",
      profile.altSource?`<a href="${esc(profile.altSource)}" target="_blank" rel="noopener noreferrer">${esc(profile.altSourceLabel||"Доп. спецификация")}</a>`:"",
      profile.drawing?`<a href="${esc(profile.drawing)}" target="_blank" rel="noopener noreferrer">Чертёж PDF</a>`:""
    ].filter(Boolean).join("");
    return `<section class="studio-drive-passport">${chooser}<dl>${valuesHtml}</dl>
      <p class="studio-drive-note">${esc(profile.propeller)} · стенд ${format(last.voltage)}–${format(first.voltage)} В.</p>
      <p class="studio-drive-note">${esc(mountDesc)}</p>
      ${priceNote}
      ${mountControls(model,profile)}
      ${compatibilityBlock(model,profile)}
      ${equipment}
      <p class="studio-drive-note">${battery}</p>
      ${compareMotorsBlock(profile.id)}
      <details><summary>Стендовая таблица</summary><div class="studio-drive-table-wrap"><table><thead><tr><th scope="col">Газ, %</th><th scope="col">В</th><th scope="col">А</th><th scope="col">об/мин</th><th scope="col">Тяга</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="studio-drive-note">${esc(benchNote)}</p>
      </details>
      ${avitoGuideBlock()}
      ${diameter}<div class="studio-drive-sources">${links}</div>
    </section>`;
  }

  function wire(host){
    const menu=host.querySelector("#studio-drive-choice");
    if(!menu)return;
    wireMount(host);

    const capacitySelect=host.querySelector("[data-drive-capacity]");
    if(capacitySelect){
      capacitySelect.onchange=()=>{
        selectedCapacityMah=Number(capacitySelect.value)||1000;
        const ui=VZ.ui,model=ui.State.model,profile=P.get(model.prop.passportId);
        const target=host.querySelector("[data-drive-flight-times]");
        if(profile&&target){
          const fit=P.compatibility(profile,VZ.core.massProps(model).total,selectedCapacityMah);
          target.innerHTML=`<div><span>На 50% газа (${format(fit.current50,1)} А)</span><strong>≈ ${format(fit.flightMin50,1)} мин</strong></div>
            <div><span>На 100% газа (${format(fit.current100,1)} А)</span><strong>≈ ${format(fit.flightMin100,1)} мин</strong></div>`;
        }
      };
    }

    async function selectPassport(choice){
      cancelMount();
      const ui=VZ.ui,base=ui.State.model,prop={...base.prop};
      if(choice){prop.passportId=choice;prop.batteryAccounting=P.batteryAccounting;prop.installed=true;}
      else delete prop.passportId;
      const model={...base,prop};
      const status=host.querySelector("[data-drive-status]");
      menu.disabled=true;status.textContent="";
      try{
        P.validate(model);
        if(!await ui.applyAssembly(base,model,"prop"))return;
        ui.renderTree();ui.renderInspector();ui.drawBuilder();
        host.querySelector("#studio-drive-choice")?.focus({preventScroll:true});
      }catch(error){status.textContent=error.message;}
      finally{if(menu.isConnected){menu.disabled=false;menu.value=ui.State.model.prop.passportId||"";}}
    }

    menu.onchange=()=>selectPassport(menu.value);
    host.querySelectorAll("[data-drive-pick]").forEach(btn=>{
      btn.onclick=()=>selectPassport(btn.dataset.drivePick);
    });
  }

  VZ.drivePassportUI={render,wire,cancelMount};
})(globalThis);
