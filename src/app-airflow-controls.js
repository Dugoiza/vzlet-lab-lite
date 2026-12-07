(function (root) {
  "use strict";
  const VZ=root.VZ, el=id=>document.getElementById(id);
  const lessons=[
    "Найдите нос и хвост. Поверните модель и проследите, как метки огибают крыло.",
    "Сравните поток у корня и законцовки. Поменяйте угол атаки и повторите наблюдение сбоку.",
    "Сопоставьте трёхмерный след, давление на сечении и нагрузку по размаху при одинаковых условиях."
  ];
  const controls=[["airflow-seed","seed"],["airflow-style","particleStyle"],["airflow-density","density"],["airflow-panels","panelPreset"],["airflow-quantity","quantity"],["airflow-rate","rate"],["airflow-range","scaleMode"]];
  let panelPreference="auto";
  let grade=0, paused=false, wired=false,display="smoke",sampleRun=null,stationTimer=0;
  let cfdMode="smoke", cfdAirfoil="model", sectionMode="slice";
  const reduced=()=>window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function restore(level) {
    if(grade===level)return;
    grade=level;
    let stored={};
    try{stored=JSON.parse(localStorage.getItem("vzlet_airflow_pref_"+level)) || {};}catch{}
    const defaults={seed:"volume",particleStyle:"smoke",density:["low","normal","high"][level-1],panelPreset:"auto",quantity:level===3?"ratio":"speed",rate:"1",scaleMode:"detail"};
    for(const [id,key] of controls){
      const input=el(id),raw=stored[key];
      const value=typeof raw==="string"||typeof raw==="number"?String(raw):defaults[key];
      input.value=Array.from(input.options).some(o=>o.value===value) ? value : defaults[key];
    }
    panelPreference=el("airflow-panels").value;
  }
  function stationLabel(){
    const station=Number(el("airflow-station").value);
    const label=station===0?"По оси":`${Math.abs(station)} % ${station<0?"слева":"справа"}`;
    el("airflow-station-value").textContent=label;
    el("airflow-station").setAttribute("aria-valuetext",label);
    return station;
  }
  function clearProbe(){
    const probe=el("airflow-probe");
    probe.hidden=true;probe.textContent="";
  }
  function ensureDynamicControls(refresh) {
    const bar=el("airflow-display");
    if(bar && !bar.querySelector('[data-flow-display="particles"]')){
      for(const [id,label,title] of [
        ["particles","Частицы · Поток","Объёмный 3D-поток светящихся частиц Codrops по расчётному полю скоростей"],
        ["ansys","Сетка и Cₚ","Расчётная сетка и оценка давления"],
        ["neon","Неон · Изолинии","Топографические изолинии потенциала и давления вокруг самолёта в тёмном пространстве"]
      ]){
        if(bar.querySelector(`[data-flow-display="${id}"]`))continue;
        const btn=document.createElement("button");
        btn.type="button";
        btn.dataset.flowDisplay=id;
        btn.setAttribute("aria-pressed","false");
        btn.textContent=label;
        btn.title=title;
        bar.appendChild(btn);
      }
    }
    if(bar && VZ.airflowLbm && !bar.querySelector('[data-flow-display="cfd"]')){
      const btn=document.createElement("button");
      btn.type="button";
      btn.dataset.flowDisplay="cfd";
      btn.setAttribute("aria-pressed","false");
      btn.textContent="Поток 2D";
      btn.title="Учебная двумерная модель потока D2Q9";
      bar.appendChild(btn);
    }
    const tools=document.querySelector("#scr-lab .airflow-tools");
    if(tools && VZ.airflowLbm && !el("airflow-cfd-tools")){
      const wrap=document.createElement("div");
      wrap.id="airflow-cfd-tools";
      wrap.hidden=true;
      wrap.innerHTML=
        '<label>Слой потока<select id="airflow-cfd-mode">'+
          '<option value="smoke">Дым · 24 струи</option>'+
          '<option value="vorticity">Завихрённость (ω)</option>'+
          '<option value="pressure">Давление Cp</option>'+
          '<option value="split">Вихри + дым</option>'+
        '</select></label>'+
        '<label>Профиль<select id="airflow-cfd-foil">'+
          '<option value="model">Профиль модели</option>'+
          '<option value="flat">Плоская пластина</option>'+
          '<option value="classic">Симметричный</option>'+
          '<option value="cambered">Выпуклый несущий</option>'+
          '<option value="laminar">Ламинарный</option>'+
        '</select></label>'+
        '<button type="button" id="airflow-cfd-reset" title="Перезапустить дым и вихри">Сброс потока</button>';
      const play=el("airflow-play");
      tools.insertBefore(wrap, play);
      el("airflow-cfd-mode").onchange=e=>{cfdMode=e.target.value;refresh();};
      el("airflow-cfd-foil").onchange=e=>{cfdAirfoil=e.target.value;refresh();};
      el("airflow-cfd-reset").onclick=()=>VZ.airflowScene.resetCfd?.();
    }
    const pane=el("airflow-section-pane");
    const heading=pane?.querySelector("h2");
    if(pane && heading && VZ.airflowLbm && !el("airflow-section-mode")){
      const titleSpan=document.createElement("span");
      titleSpan.id="airflow-section-heading-text";
      titleSpan.textContent=heading.textContent;
      const seg=document.createElement("div");
      seg.id="airflow-section-mode";
      seg.className="airflow-pane-toggle";
      seg.setAttribute("role","group");
      seg.setAttribute("aria-label","Режим правого окна");
      seg.innerHTML=
        '<button type="button" data-section-mode="slice" aria-pressed="true">Давление X–Z</button>'+
        '<button type="button" data-section-mode="cfd" aria-pressed="false">Поток 2D</button>';
      heading.replaceChildren(titleSpan, seg);
      for(const btn of seg.querySelectorAll("button")){
        btn.onclick=()=>{
          sectionMode=btn.dataset.sectionMode;
          refresh();
        };
      }
    }
  }
  function attach(refresh) {
    if(wired)return;wired=true;paused=reduced();
    ensureDynamicControls(refresh);
    for(const [id] of controls)el(id).onchange=()=>{
      const prefs=Object.fromEntries(controls.map(([id,key])=>[key,el(id).value]));
      if(id==="airflow-panels")panelPreference=prefs.panelPreset;
      prefs.panelPreset=panelPreference;
      try{localStorage.setItem("vzlet_airflow_pref_"+grade,JSON.stringify(prefs));}catch{}
      refresh();
    };
    for(const b of document.querySelectorAll("[data-flow-scope]"))b.onclick=()=>{
      el("lab-analysis").value=b.dataset.flowScope;
      const more=b.closest(".airflow-more");if(more)more.open=false;
      refresh();
    };
    for(const b of document.querySelectorAll("[data-flow-display]"))b.onclick=()=>{
      display=b.dataset.flowDisplay;el("lab-analysis").value="airplane";refresh();
    };
    function commitStation(){
      if(!stationTimer)return;
      clearTimeout(stationTimer);stationTimer=0;
      if(VZ.ui.State.screen==="lab"&&!document.hidden)refresh();
    }
    el("airflow-station").oninput=()=>{
      stationLabel();
      clearTimeout(stationTimer);stationTimer=setTimeout(commitStation,100);
    };
    el("airflow-station").onchange=commitStation;
    el("airflow-camera").onchange=e=>VZ.airflowScene.setView(e.target.value);
    el("lab-canvas").addEventListener("airflow-camera-orbit",()=>{el("airflow-camera").value="orbit";});
    el("lab-canvas").addEventListener("airflow-cfd-metrics",e=>{
      const m=e.detail;
      if(!m||VZ.ui.State.screen!=="lab"||display!=="cfd"||el("lab-analysis").value!=="airplane")return;
      const hint=el("airflow-orbit-hint");
      if(hint && el("airflow-probe").hidden){
        hint.textContent=`Кисть дыма: ведите мышью по потоку · Re ${Math.round(m.reynolds)} · турб. следа ${VZ.core.F.d2(m.wakeTurbulence)} · завихр. ${VZ.core.F.d3(m.maxVorticity)}`;
      }
    });
    function showProbe(e){
      const probe=el("airflow-probe"),p=e.detail;
      if(!p||!Number.isFinite(p.ratio)||!sampleRun){clearProbe();return;}
      const {speed,rho}=sampleRun;
      probe.hidden=false;
      if(el("lab-analysis").value==="lattice"){
        probe.textContent="В выбранной точке · |v|/U "+VZ.core.F.d2(p.ratio);return;
      }
      const format=VZ.core.F,pressure=Number.isFinite(p.cp)?`Cₚ ${format.d3(p.cp)} · Δp ${format.d1(.5*rho*speed**2*p.cp)} Па · `:"";
      const source={surface:"Поверхность",slice:"Сечение",smoke:"Струя",cfd:"Поток 2D"}[p.source];
      probe.textContent=(source?source+" · ":"")+pressure+`${format.d2(p.ratio*speed)} м/с · |v|/U ${format.d2(p.ratio)}`;
    }
    for(const id of ["lab-canvas","airflow-section-canvas"])el(id).addEventListener("airflow-probe",showProbe);
    el("airflow-far").onclick=()=>VZ.airflowScene.zoomBy(1/1.2);
    el("airflow-near").onclick=()=>VZ.airflowScene.zoomBy(1.2);
    el("airflow-play").onclick=()=>{paused=!paused;refresh();};
    el("lattice-step").onclick=()=>VZ.latticeFlow.step();
    document.addEventListener("visibilitychange",()=>{
      if(VZ.ui.State.screen!=="lab")return;
      if(document.hidden){VZ.flowField.stop();VZ.airflowScene.leave();}else refresh();
    });
    window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change",e=>{
      paused=e.matches;if(VZ.ui.State.screen==="lab")refresh();
    });
  }
  function prepare(mode,run) {
    ensureDynamicControls(()=>VZ.tools.refreshLab?.());
    const level=VZ.ui.State.level, whole=mode==="airplane", section=mode==="field", lattice=mode==="lattice";
    const cfd=whole&&display==="cfd"&&!!VZ.airflowLbm;
    if(display==="cfd"&&!VZ.airflowLbm)display="smoke";
    const combined=whole&&display==="combined",slice=whole&&display==="slice";
    const isParticles=whole&&display==="particles";
    const ansys=whole&&display==="ansys",neon=whole&&display==="neon";
    const sideCfd=combined&&sectionMode==="cfd"&&!!VZ.airflowLbm;
    const smoke=whole&&(display==="smoke"||isParticles||combined||ansys||neon),moving=smoke||slice||cfd||section||lattice;
    clearTimeout(stationTimer);stationTimer=0;
    sampleRun=run;
    restore(level);
    el("scr-lab").dataset.mode=mode;
    el("scr-lab").dataset.display=display;
    el("tunnel-title").textContent=run.model.name;
    el("tunnel-state").hidden=!whole&&!moving;
    el("lab-foil-field").hidden=whole||mode==="balance";
    for(const b of document.querySelectorAll("[data-flow-display]"))b.setAttribute("aria-pressed",String(whole&&b.dataset.flowDisplay===display));
    el("airflow-model-heading").hidden=el("airflow-section-pane").hidden=!combined;
    el("airflow-station-field").hidden=!slice&&!(combined&&!sideCfd);
    if(el("airflow-section-pane")){
      el("airflow-section-pane").dataset.sectionMode=sideCfd?"cfd":"slice";
      const headingText=el("airflow-section-heading-text");
    if(headingText)headingText.textContent=sideCfd?"Поток 2D · D2Q9":"Продольное сечение X–Z";
      for(const b of document.querySelectorAll("[data-section-mode]")){
        b.setAttribute("aria-pressed",String(b.dataset.sectionMode===(sideCfd?"cfd":"slice")));
      }
    }
    const cfdTools=el("airflow-cfd-tools");
    if(cfdTools){
      cfdTools.hidden=!(whole&&(cfd||sideCfd));
      if(el("airflow-cfd-mode"))el("airflow-cfd-mode").value=cfdMode;
      if(el("airflow-cfd-foil"))el("airflow-cfd-foil").value=cfdAirfoil;
    }
    const station=stationLabel();
    el("scheme-legend-title").hidden=mode!=="flow";
    el("airflow-task").textContent=mode==="profile-polar"?
      "Измените скорость при том же угле. Сравните число Рейнольдса и коэффициент сопротивления.":
      cfd?"Меняйте угол атаки и наблюдайте вихри в модели.":
      lessons[level-1]||lessons[1];
    for(const b of document.querySelectorAll("[data-flow-scope]"))b.setAttribute("aria-pressed",String(b.dataset.flowScope===mode));
    el("airflow-camera-label").hidden=!whole||slice||cfd;el("airflow-zoom").hidden=!whole||slice||cfd;
    el("airflow-caption").hidden=!whole&&!lattice;el("airflow-options").hidden=(!whole&&!moving)||lattice||cfd;
    el("airflow-seed-label").hidden=!smoke;
    el("airflow-range").hidden=el("airflow-range-label").hidden=!whole||cfd;
    const showSetting=(id,show)=>{
      document.querySelector(`label[for="${id}"]`).hidden=el(id).hidden=!show;
    };
    for(const key of ["style","density","quantity"])showSetting("airflow-"+key,!whole||smoke);
    const panelInput=el("airflow-panels"), advancedMesh=whole&&VZ.ui.State.grade>=8;
    const lowDetail=document.documentElement.classList.contains("low-detail");
    showSetting("airflow-panels",advancedMesh&&!cfd);
    panelInput.disabled=!advancedMesh||lowDetail||cfd;
    panelInput.options[0].textContent=lowDetail?"Авто · облегчённый режим":"Авто";
    panelInput.value=panelInput.disabled?"auto":panelPreference;
    showSetting("airflow-rate",moving);
    el("airflow-unavailable").hidden=true;
    clearProbe();
    el("airflow-play").hidden=!moving;
    const particleStyle=whole&&!smoke?(slice?"particles":cfd?"smoke":"lines"):el("airflow-style").value;
    el("airflow-play").disabled=!lattice&&!cfd&&particleStyle==="lines";
    el("airflow-play").textContent=paused?"Пуск":"Пауза";
    el("airflow-play").setAttribute("aria-label",paused?"Пустить поток":"Пауза");
    el("airflow-play").setAttribute("aria-pressed",String(!paused && (lattice||cfd||particleStyle!=="lines")));
    el("lattice-step").hidden=!lattice||!paused;
    el("lattice-reset-beta").hidden=true;
    if(!whole)VZ.airflowScene.leave();
    if(!section)VZ.flowField.stop();
    if(!lattice)VZ.latticeFlow.leave();
    const settings={speed:run.speed,alpha:run.angle*Math.PI/180,beta:Number(el("lab-beta").value)*Math.PI/180,
      rho:run.rho,level,paused,timeScale:1/48,rate:Number(el("airflow-rate").value),particleStyle,display,station,
      cfdMode,cfdAirfoil,sectionMode:sideCfd?"cfd":"slice",
      quantity:el("airflow-quantity").value,seed:el("airflow-seed").value,density:el("airflow-density").value,view:el("airflow-camera").value,scaleMode:el("airflow-range").value,
      lowDetail};
    if(combined)settings.sectionCanvas=el("airflow-section-canvas");
    if(panelInput.value!=="auto")settings.spanPanelsPerSide=Number(panelInput.value);
    if(whole) {
      const object=cfd?"Модель потока 2D · D2Q9":isParticles?"Поток 3D-частиц":ansys?"Панельная сетка и Cₚ":neon?"Изолинии давления":combined?"Расчётное поле":display==="surface"?"Давление у поверхности":slice?"Продольное сечение X–Z":"Дымовые струи";
      const hint=cfd?"Ведите курсором по потоку, чтобы пустить дым; щёлкните для замера Cp и скорости.":
        isParticles?"Рой 3D-частиц ускоряется над верхней дужкой и закручивается в концевых вихрях.":
        ansys?"Левое полукрыло — расчётная CAD-сетка, правое — спектр давления Cₚ и 3D-ленты потока (вращайте сцену мышью).":
        neon?"Топографические изолинии потенциала и разрежения вокруг самолёта; меняйте угол атаки и наблюдайте сдвиг зон.":
        combined?(sideCfd?"Слева — поток 3D, справа — модель 2D.":"Выберите точку замера."):
        display==="surface"?"Нажмите на поверхность, чтобы измерить Cₚ и Δp":slice?
        `${el("airflow-station-value").textContent} · стрелки показывают проекцию местной скорости.`:
        "От входа к выходу · время 1:"+Math.round(1/(settings.timeScale*settings.rate));
      el("airflow-object").textContent=object;
      el("lab-canvas").setAttribute("aria-label",cfd?"Учебная модель потока D2Q9":combined?"Дымовые струи и давление на поверхности самолёта":object);
      el("airflow-orbit-hint").textContent=hint;
      const absolute=settings.quantity==="speed";
      const label=absolute?"Скорость струй, м/с":"Скорость струй |v|/U";
      el("airflow-quantity-label").textContent=label;
    }
    return settings;
  }
  function result(mode,field,run,settings) {
    const valid=field.mode==="attached", whole=mode==="airplane",cfd=whole&&settings.display==="cfd";
    const pressure=whole&&settings.display!=="smoke"&&!cfd;
    const speedScale=!cfd&&(settings.display==="smoke"||settings.display==="combined");
    const surface=whole&&settings.display==="surface",running=valid&&!surface&&!paused&&(cfd||settings.particleStyle!=="lines");
    el("tunnel-state").textContent=!valid?"Вне диапазона расчёта":
      cfd?"Модель 2D · "+(paused?"Пауза":"Поток"):surface?"Оценка давления":
      paused?"Учебная модель · Пауза":"Учебная модель · Поток";
    el("tunnel-state").dataset.running=String(running);
    el("lab-record").disabled=!valid;
    if(whole){
      el("airflow-colorbar").hidden=!valid||!speedScale;
      el("pressure-colorbar").hidden=!valid||!(pressure||(cfd&&settings.cfdMode==="pressure"));
      const notice=el("airflow-unavailable");notice.hidden=valid;
      if(!valid){
        notice.textContent=field.description;sampleRun=null;clearProbe();
        for(const bar of [el("pressure-colorbar"),el("airflow-colorbar")]){
          bar.querySelector("div").replaceChildren();bar.removeAttribute("aria-label");
        }
      }
    }
    el("lab-note").dataset.tone=valid?"ok":"warn";
    const info=valid&&whole?(cfd?" Визуализация двумерной модели D2Q9. Приборы показывают отдельную учебную оценку сил крыла.":
      (pressure?" Давление оценивается по местной скорости.":" Метки движутся по рассчитанным линиям стационарного потока.")+" Приборы показывают отдельную учебную оценку сил крыла."):"";
    el("lab-note").lastElementChild.textContent=field.description+info;
    el("airflow-play").disabled=!valid||surface||(!cfd&&settings.particleStyle==="lines");
    if(!valid)el("airflow-play").setAttribute("aria-pressed","false");
    run.flowState=field.mode;run.flowMethod=field.method||run.method;
    run.timeScale=settings.timeScale*settings.rate;run.beta=whole?settings.beta:0;
    run.flowSettings={scope:mode,density:settings.density,seed:settings.seed,quantity:settings.quantity,display:settings.display,station:settings.station};
    if(whole && valid) {
      const absolute=settings.quantity==="speed", w=field.speedWidth;
      function ticks(values){
        return values.map((v,i)=>(i===0?"≤":i===values.length-1?"≥":"")+v.toLocaleString("ru-RU",{maximumFractionDigits:3}));
      }
      const speedTicks=ticks([-1,-.5,0,.5,1].map(t=>(1+t*w)*(absolute?run.speed:1)));
      const cpTicks=ticks(VZ.airflowMap.pressureStops.map(cp=>cp/field.pressureGain));
      el("pressure-colorbar").style.setProperty("--pressure-gradient","linear-gradient(90deg,"+
        VZ.airflowMap.pressureStops.map(VZ.airflowMap.scale).join(",")+")");
      el("airflow-colorbar").style.setProperty("--speed-gradient","linear-gradient(90deg,"+
        VZ.airflowScene.speedColors.join(",")+")");
      for(const [container,values] of [[el("airflow-scale"),speedTicks],[el("pressure-colorbar").querySelector("div"),cpTicks]]){
        container.replaceChildren(...values.map(t=>{const span=document.createElement("span");span.textContent=t;return span;}));
        const bar=container.parentElement;bar.setAttribute("aria-label",bar.querySelector("span").textContent+". "+values.join(", "));
      }
      run.flowSettings.scaleMode=settings.scaleMode;
      run.flowSettings.panelPreset=settings.spanPanelsPerSide===undefined?"auto":String(settings.spanPanelsPerSide);
      run.flowSettings.spanPanelsPerSide=field.spanPanelsPerSide;
      run.flowSettings.wingPanelCount=field.wingPanelCount;
      if(!cfd&&VZ.ui.State.grade>=8)el("lab-note").lastElementChild.textContent+=
        ` Базовых панелей на консоль — ${field.spanPanelsPerSide}, всего на крыльях — ${field.wingPanelCount}.`;
      run.lineCount=field.lineCount;run.speedRatioRange=[field.minRatio,field.maxRatio];
      const hud=el("lab-hud"),cell=VZ.ui.hudCell,F=VZ.core.F;
      if(settings.level===1)hud.innerHTML=cell(F.d1(run.speed)+" м/с","набегающий поток")+cell(F.d1(run.angle)+"°","угол атаки")+cell(F.d1(run.lift)+" Н","оценка подъёма");
      if(settings.level===3)hud.innerHTML=cell(F.d1(.5*run.rho*run.speed**2)+" Па","скоростной напор")+cell(F.d2(run.rho)+" кг/м³","плотность")+cell(F.d2(run.cl),"CL крыла · оценка")+cell(String(field.lineCount),cfd?"сопла модели 2D":"линии тока");
    }
  }
  VZ.airflowControls={attach,prepare,result};
})(globalThis);
