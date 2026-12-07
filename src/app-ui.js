/* ============================================================
   ВЗЛЁТ LAB · ИНТЕРФЕЙС: состояние, навигация, ангар, конструктор
   ============================================================ */
(function (root) {
  "use strict";
  const C = root.VZ.core, P = root.VZ.physics, R3 = root.VZ.render3d;
  const { F, U } = C;

  /* ---------------- иконки ---------------- */
  const navIcons = {
    hangar: "warehouse",
    builder: "pencil-ruler",
    draw: "pen-tool",
    lab: "flask-conical",
    flight: "plane",
    breakdown: "layers",
    lessons: "book-open",
    drawing: "drafting-compass",
    grid: "grid-2x2",
    layers: "layers",
    check: "check",
    play: "play",
    save: "save"
  };
  function icon(name, size) {
    return root.VZ.lucide.svg(navIcons[name], size);
  }

  /* ---------------- состояние ---------------- */
  const LS_KEY = "vzlet_lab_v2";
  const LS_LEVEL = "vzlet_lab_level";
  const LS_GRADE = "vzlet_lab_grade";
  const LS_UNLOCK_ALL = "vzlet_unlock_all";
  const gradeTier=grade=>grade<=6?1:grade<=8?2:3;
  const validGrade=grade=>Number.isInteger(grade)&&grade>=5&&grade<=9;

  const State = {
    model: C.defaultModel(),
    level: 2,
    grade: 7,
    unlockAll: true,
    screen: "home",
    selection: "wing",
    inspTab: "geo",
    versions: [],
    dirty: false,
    view: { yaw: -0.62, pitch: 0.42, dist: 1 },
    editor: "cad",
    grid: true,
    explode: 0,
    lastFlight: null,
    lastBreakdown: null
  };

  let persistedProject=null;
  function persistProject(model,versions) {
    const value=JSON.stringify({model,versions,level:State.level,grade:State.grade});
    localStorage.setItem(LS_KEY,value);
    persistedProject=value;
  }
  function save() {
    try {
      persistProject(State.model,State.versions);
      State.dirty = false;
      setSaveState("saved", "сохранено");
      return true;
    } catch (e) {
      State.dirty = true;
      setSaveState("error", "Повторить сохранение");
      return false;
    }
  }
  function commitRevision(expectedModel,model,label,beforeLabel) {
    const current=JSON.stringify(State.model);
    if(expectedModel!==current)throw Error("Модель изменилась. Повторите предпросмотр.");
    if(localStorage.getItem(LS_KEY)!==persistedProject)
      throw Error("Проект сохранён в другом окне. Откройте актуальную версию перед внесением изменений.");
    const versions=State.versions.slice();
    if(!versions.some(version=>JSON.stringify(version.model)===current))
      versions.push({label:beforeLabel,model:JSON.parse(current)});
    versions.push({label,model:JSON.parse(JSON.stringify(model))});
    persistProject(model,versions);
    clearTimeout(saveTimer);
    root.VZ.editor?.remember(State.model);
    State.model=model;
    State.versions=versions;
    root.VZ.editor?.remember(model);
    State.dirty=false;
    setSaveState("saved","сохранено");
  }
  let assemblyJob=null, assemblyPreview=null;
  function assemblyStatus(message,cancelable=false){
    document.getElementById("studio-assembly-text").textContent=message;
    document.getElementById("studio-assembly-banner").hidden=!message;
    document.getElementById("studio-assembly-cancel").hidden=!cancelable;
  }
  function cancelAssembly(keepPreview=false){
    assemblyJob?.abort();
    assemblyJob=null;
    if(!keepPreview)assemblyPreview=null;
    assemblyStatus("");
  }
  async function applyAssembly(base,candidate,selection=State.selection,signal){
    if(signal?.aborted)return false;
    if(base!==State.model)throw Error("Сборка изменилась. Повторите правку.");
    cancelAssembly(true);
    const job=assemblyJob=new AbortController(),route=State.screen,start=JSON.stringify(base);
    const abort=()=>job.abort(signal.reason);
    signal?.addEventListener("abort",abort,{once:true});
    if(route==="builder"||route==="draw")assemblyStatus("Перестраиваем зависимые детали…",true);
    try{
      const sectionIssue=C.spanSectionsIssue(candidate);
      if(sectionIssue)throw Error(sectionIssue);
      const rebuilt=await root.VZ.wingDependencies.rebuild(base,candidate,job.signal);
      if(job.signal.aborted||assemblyJob!==job||route!==State.screen)return false;
      if(State.model!==base||JSON.stringify(State.model)!==start)throw Error("Сборка изменилась. Повторите правку.");
      const next=root.VZ.partGeometry.reconcileSupports(base,rebuilt);
      root.VZ.partGeometry.validate(next.parts);
      root.VZ.wiring.validate(next);
      root.VZ.ailerons.validate(next);
      if(next.prop.passportId!==undefined||next.prop.batteryAccounting!==undefined)root.VZ.drivePassports.validate(next);
      if(localStorage.getItem(LS_KEY)!==persistedProject)
        throw Error("Проект сохранён в другом окне. Откройте актуальную сборку перед правкой.");
      if(JSON.stringify(next)!==start){
        persistProject(next,State.versions);
        root.VZ.editor?.remember(base);
        State.model=next;
        State.selection=selection;
        root.VZ.editor?.remember(next);
        clearTimeout(saveTimer);
        State.dirty=false;
        setSaveState("saved","сохранено");
      }
      assemblyStatus("");
      return true;
    }catch(error){
      if(job.signal.aborted)return false;
      if(route==="builder")assemblyStatus(error.message);
      throw error;
    }finally{
      signal?.removeEventListener("abort",abort);
      if(assemblyJob===job){
        assemblyJob=null;assemblyPreview=null;
        if(job.signal.aborted)assemblyStatus("");
      }
    }
  }
  function exportProject() {
    try {
      root.VZ.platform.downloadProject();
      toast("Проект выгружен в файл");
    } catch (error) {
      toast("Не удалось выгрузить проект: " + error.message);
    }
  }
  function load() {
    try {
      const raw = persistedProject = localStorage.getItem(LS_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p.model && p.model.wing) State.model = C.readModel(p.model);
        if (Array.isArray(p.versions)) State.versions = p.versions.flatMap(v=>{
          try { return [{label:String(v.label),model:C.readModel(v.model)}]; } catch { return []; }
        });
        if (validGrade(p.grade)) State.grade=p.grade;
        else if ([1,2,3].includes(p.level)) State.grade=({1:5,2:7,3:9})[p.level];
      }
      } catch (e) { /* первый запуск */ }
    try {
      const level=Number(localStorage.getItem(LS_LEVEL));
      if([1,2,3].includes(level) && !localStorage.getItem(LS_GRADE))State.grade=({1:5,2:7,3:9})[level];
      const grade=Number(localStorage.getItem(LS_GRADE));
      if(validGrade(grade))State.grade=grade;
    } catch {}
    try {
      State.unlockAll = localStorage.getItem(LS_UNLOCK_ALL) !== "0";
    } catch { State.unlockAll = true; }
    State.level=gradeTier(State.grade);
  }

  let saveTimer = null;
  function touch(recordHistory=true) {
    if(recordHistory)root.VZ.editor?.remember(State.model);
    State.dirty = true;
    setSaveState("dirty", "есть изменения");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 500);
  }
  function setSaveState(st, text) {
    const el = document.getElementById("savechip");
    const tx = document.getElementById("savetext");
    if (el) {
      el.dataset.state = st;
      el.tabIndex = st === "error" ? 0 : -1;
      el.setAttribute("role", st === "error" ? "button" : "status");
    }
    if (tx) tx.textContent = text;
  }

  /* ---------------- тост ---------------- */
  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("on"), 2400);
  }

  /* ---------------- canvas helper ---------------- */
  function fitCanvas(cv, aspect) {
    let maxDpr = 2;
    try { if (localStorage.getItem("vzlet_low_detail") === "1") maxDpr = 1; } catch {}
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);

    // Размеры берём у РОДИТЕЛЯ, если у самого canvas нет layout-размера:
    // canvas с position:absolute внутри flex-контейнера часто отдаёт 0×0,
    // и тогда мы рисовали в буфер 1×1 (экран казался пустым).
    const rect = cv.getBoundingClientRect();
    let w = Math.round(rect.width);
    let h = Math.round(rect.height);

    if (w < 40 || h < 40) {
      const parent = cv.parentElement;
      const pr = parent ? parent.getBoundingClientRect() : null;
      if (pr) {
        if (w < 40) w = Math.round(pr.width);
        if (h < 40) h = Math.round(pr.height);
      }
    }
    if (w < 40) w = 640;
    if (h < 40) h = aspect ? Math.round(w * aspect) : 420;

    // Если задан aspect — высота строго от ширины (чертёж, листы).
    if (aspect) h = Math.max(80, Math.round(w * aspect));

    const dprW = Math.round(w * dpr);
    const dprH = Math.round(h * dpr);
    if (cv.width !== dprW || cv.height !== dprH) {
      cv.width = dprW;
      cv.height = dprH;
    }
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, W: w, H: h };
  }

  /* ---------------- навигация ---------------- */
  const SCREENS = [
    { id: "home", label: "Главная", group: "Проект", icon: "grid" },
    { id: "hangar", label: "Мои самолёты", group: "Проект", icon: "hangar", tab: "Проекты", keywords: "ангар каталог варианты" },
    { id: "aircraft", label: "Разборка самолёта", group: "Проект", icon: "layers", tab: "Разбор 3D", keywords: "музей атлас узлы" },
    { id: "builder", label: "Конструктор", group: "Проектирование", icon: "builder", tab: "Конструктор", keywords: "CAD детали" },
    { id: "draw", label: "Форма крыла", group: "Проектирование", icon: "draw", keywords: "рисование эскиз контур" },
    { id: "drawing", label: "Чертежи", group: "Проектирование", icon: "drawing", tab: "Чертёж", keywords: "чертёж печать A3" },
    { id: "workshop", label: "Мастерская", group: "Проектирование", icon: "builder", tab: "Мастерская", keywords: "материалы шаблон сборка" },
    { id: "paper-planes", label: "Бумажные самолёты", group: "Проектирование", icon: "flight", keywords: "бумага оригами" },
    { id: "lab", label: "Аэродинамическая труба", group: "Испытания", icon: "lab", tab: "Труба", keywords: "поток аэротруба" },
    { id: "uch-dere", label: "Полигон", group: "Испытания", icon: "flight", tab: "Полигон 86", keywords: "полёт аэродром" },
    { id: "flight", label: "Тренажёр полёта", group: "Испытания", icon: "flight", keywords: "симулятор запуск" },
    { id: "breakdown", label: "Что изменится", group: "Испытания", icon: "breakdown", keywords: "что если сравнение" },
    { id: "lessons", label: "Уроки и истории авиации", group: "Учёба", icon: "lessons", tab: "Уроки", keywords: "занятия программа" },
    { id: "class", label: "Кабинет учителя", group: "Учёба", icon: "lessons", keywords: "задания класс" }
  ];

  function applyGrade() {
    document.documentElement.dataset.grade=String(State.grade);
    document.documentElement.dataset.unlockAll=State.unlockAll?"true":"false";
    document.querySelectorAll("#levels [data-grade]").forEach(b=>b.setAttribute("aria-pressed",String(!State.unlockAll && Number(b.dataset.grade)===State.grade)));
    const unlockBtn=document.getElementById("unlock-all-btn");
    if(unlockBtn){
      unlockBtn.setAttribute("aria-pressed",String(State.unlockAll));
      unlockBtn.textContent="Все";
      unlockBtn.title=State.unlockAll?"Открыты все инструменты и вкладки":"Фильтр по классу ("+State.grade+" кл.)";
    }
    const gradePicker=document.getElementById("grade-picker");if(gradePicker)gradePicker.value=State.unlockAll?"all":String(State.grade);
    document.querySelectorAll("#lab-analysis option[data-min-grade]").forEach(option=>{
      option.disabled=option.hasAttribute("data-requires-full")||(!State.unlockAll&&State.grade<Number(option.dataset.minGrade));
    });
    if(!State.unlockAll&&State.grade<6)State.inspTab="geo";
    const analysis=document.getElementById("lab-analysis");
    if(analysis?.selectedOptions[0]?.disabled)analysis.value="airplane";
    const task=document.getElementById("classroom-task");
    if(task){
      task.hidden=State.unlockAll;
      document.getElementById("classroom-task-grade").textContent=State.grade+" класс";
      document.getElementById("classroom-task-label").textContent=classroomTasks[State.grade];
      task.onclick=openClassroomTask;
    }
  }
  const classroomTasks={
    5:"Собрать крыло из блоков",
    6:"Изменить форму крыла",
    7:"Выбрать профиль крыла",
    8:"Настроить положение крыла",
    9:"Испытать модель на аэродинамических весах"
  };
  function openClassroomTask(){
    if(State.grade===6){go("draw");return;}
    if(State.grade===9){
      go("lab");
      document.querySelector('[data-flow-scope="balance"]').click();
      return;
    }
    const assembly=State.grade===5;
    const mode=assembly?"assembly":"cad";
    if(State.editor!==mode)root.VZ.studioLego.setManualMode(mode);
    selectBuilderPart("wing");
    if(assembly){
      document.querySelector("#insp-body [data-lego-select]")?.focus();
      return;
    }
    State.inspTab=State.grade===7?"mat":"pos";
    renderInspector();
    document.querySelector(State.grade===7?"#sel-airfoil":"#insp-body input[type=range]")?.focus();
  }
  function setUnlockAll(on) {
    State.unlockAll=Boolean(on);
    try{localStorage.setItem(LS_UNLOCK_ALL,State.unlockAll?"1":"0");}catch{}
    applyGrade();
    renderAll();
  }
  function setGrade(grade, filterByGrade = false) {
    if(!validGrade(grade)) return;
    State.grade=grade;
    State.level=gradeTier(grade);
    if(filterByGrade)State.unlockAll=false;
    try {
      if(filterByGrade)localStorage.setItem(LS_UNLOCK_ALL,"0");
      localStorage.setItem(LS_GRADE,String(grade));
      localStorage.setItem(LS_LEVEL,String(State.level));
    } catch {}
    applyGrade();
    renderAll();
    if (filterByGrade) root.VZ.lessons?.followGrade?.();
  }
  function setLevel(level) {
    if([1,2,3].includes(level))setGrade(({1:5,2:7,3:9})[level]);
  }
  function buildTabs() {
    const host = document.getElementById("tabs");
    const primaryOrder = ["hangar", "builder", "drawing", "lab", "uch-dere", "aircraft", "workshop", "lessons"];
    const byId = new Map(SCREENS.map((s) => [s.id, s]));
    host.innerHTML = primaryOrder.map((id) => {
      const s = byId.get(id);
      if (!s) return "";
      return '<button type="button" class="tab" role="tab" data-go="' + s.id + '" aria-controls="scr-' + s.id + '" aria-selected="' + (State.screen === s.id) + '">' +
        icon(s.icon, 15) + "<span>" + s.tab + "</span></button>";
    }).join("");

    const lv = document.getElementById("levels");
    lv.innerHTML = [5,6,7,8,9].map(grade=>
      '<button data-grade="' + grade + '" aria-label="' + grade + ' класс" aria-pressed="' + (State.grade === grade) + '">' + grade + "</button>"
    ).join("") +
    '<button type="button" id="unlock-all-btn" aria-pressed="' + State.unlockAll + '" aria-label="Показать инструменты всех классов">Все</button>';
    lv.addEventListener("click", (e) => {
      if (e.target.closest("#unlock-all-btn")) {
        setUnlockAll(true);
        toast("Открыты инструменты всех классов");
        return;
      }
      const b = e.target.closest("[data-grade]");
      if (!b) return;
      setGrade(Number(b.dataset.grade),true);
      toast("Уровень: " + b.dataset.grade + " класс");
    });
    const picker=document.getElementById("grade-picker");
    picker.innerHTML='<option value="all">Все классы</option>'+[5,6,7,8,9].map(grade=>'<option value="'+grade+'">'+grade+' класс</option>').join("");
    picker.value=State.unlockAll?"all":String(State.grade);
    picker.onchange=()=>picker.value==="all"?setUnlockAll(true):setGrade(Number(picker.value),true);
  }

  function go(id, withProject = false) {
    if (!SCREENS.some(s => s.id === id)) return;
    if (id === "uch-dere" && (withProject || State.screen === "draw") && !root.VZ.uchDere.prepareProject()) return;
    if(id!==State.screen)cancelAssembly();
    if (State.screen === "builder" && id !== "builder") {
      root.VZ.studio?.endGroup();
      root.VZ.drivePassportUI.cancelMount();
      root.VZ.equipmentUI.cancel();
      root.VZ.gearUI.cancelPreview();
      root.VZ.studioParts?.cancelStepImport?.();
      root.VZ.studioParts?.cancelPlacement();
      root.VZ.studioParts?.stopFacePick();
      root.VZ.studioSolid?.close();
    }
    if (State.screen === "lab" && id !== "lab") root.VZ.tools.leaveLab();
    if (State.screen === "hangar" && id !== "hangar") cancelAnimationFrame(hangarRAF);
    if (State.screen === "uch-dere" && id !== "uch-dere") root.VZ.uchDere.leave();
    State.screen = id;
    const embeddedDraw=id==="draw";
    const drawScreen=document.getElementById("scr-draw");
    drawScreen?.classList.toggle("embedded",embeddedDraw);
    if (location.hash.slice(1) !== id) {
      try { history.replaceState(null, "", "#" + id); } catch (e) { /* file:// */ }
    }
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("on", s.id === "scr-" + id || (embeddedDraw&&s.id==="scr-builder")));
    document.getElementById("builder-inspector-skip").hidden = id !== "builder";
    const topSection={draw:"builder",
      flight:"uch-dere",breakdown:"lab","paper-planes":"lessons",class:"lessons"}[id]||id;
    document.querySelectorAll(".tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.go === topSection)));
    onScreenEnter(id);
  }

  function onScreenEnter(id) {
    if (id === "home") root.VZ.home.init();
    if (id === "workshop") root.VZ.workshop.init();
    if (id === "class") root.VZ.classroom.init();
    if (id === "aircraft") root.VZ.aircraft.init();
    if (id === "hangar") renderHangar();
    if (id === "builder") { renderTree(); renderInspector(); drawBuilder(); }
    if (id === "draw") { renderTree();renderInspector();drawBuilder();root.VZ.draw.load();root.VZ.tools.initDraw(); }
    if ((id === "builder" || id === "draw") && root.VZ.webVsp.status() === "loading")
      root.VZ.webVsp.load().then(() => { if (["builder","draw"].includes(State.screen)) drawBuilder(); });
    if (id === "drawing") { root.VZ.drawing.init(); renderDrawingStats(); }
    if (id === "lab") root.VZ.tools.initLab();
    if (id === "flight") root.VZ.tools.initFlight();
    if (id === "uch-dere") root.VZ.uchDere.enter();
    if (id === "breakdown") root.VZ.tools.initBreakdown();
    if (id === "lessons") root.VZ.lessons.init();
    if (id === "paper-planes") root.VZ.paperPlanes?.init();
  }

  /* ================= АНГАР ================= */
  function renderHangar() {
    const m = State.model;
    const g = C.wingGeometry(m);
    const upper = m.upperWing?.installed && C.upperWingGeometry ? C.upperWingGeometry(m) : null;
    const wingArea=g.installedArea+(upper?.installedArea||0);
    const mp = C.massProps(m);

    document.getElementById("hangar-title").textContent = m.name;
    const nameInput = document.getElementById("proj-name");
    if (nameInput && nameInput.value !== m.name) nameInput.value = m.name;

    document.getElementById("hangar-meta").innerHTML =
      cell(F.mm(g.installedSpan), "размах сборки, мм") +
      cell(F.int(mp.total * 1000), "масса, г") +
      cell(F.d3(wingArea), "площадь крыльев, м²") +
      cell(wingArea ? F.d1((Math.max(g.installedSpan,upper?.installedSpan||0)**2)/wingArea) : "—", "эффективное удлинение");

    const st = C.steadyAero(m, 10, 4, C.RHO0);
    const prototype=root.VZ.aircraft.aircraft.find(a=>a.id===m.referenceAircraft?.id);
    document.getElementById("hangar-side-stats").innerHTML =
      (prototype ? stat("Учебный прототип",prototype.name+" · 1:12") : "") +
      stat("Материал", m.skin.id === "balsa" ? "бальза" : m.skin.id === "foam" ? "пенокартон" : "бумага") +
      stat("Центровка", F.d1(mp.cgPctMac) + " % САХ", mp.cgPctMac < 20 ? "warn" : mp.cgPctMac > 45 ? "warn" : "") +
      stat("Скорость сваливания", F.d1(st.vStall) + " м/с") +
      stat("Качество L/D", F.d1(st.ldMax)) +
      stat("Мотор", m.prop.installed ? "есть, " + F.d2(C.propThrust(m.prop,1)) + " Н" : "нет");

    renderVersions();
    renderPresets();
    renderTasks();
    if (State.screen === "hangar") {
      drawHangar3D();
      root.VZ.aircraft.hangar();
    }
  }

  function cell(v, label) {
    return "<div><b>" + v + "</b><span>" + label + "</span></div>";
  }
  function stat(k, v, tone) {
    return '<div class="stat"><span class="k">' + k + '</span><span class="v' + (tone ? " " + tone : "") + '">' + v + "</span></div>";
  }

  let hangarRAF = 0;
  const hangarView = {yaw:.78,pitch:.36};
  function drawHangar3D() {
    const pbrHost = document.getElementById("hangar-pbr-host");
    const cv = document.getElementById("hangar-canvas");
    if (pbrHost && root.VZ.pbrHangar3d && root.VZ.pbrHangar3d.mount(pbrHost, { mode: "hangar", compact: true })) {
      pbrHost.hidden = false;
      if (cv) cv.hidden = true;
      return;
    }
    if (pbrHost) pbrHost.hidden = true;
    if (!cv) return;
    cv.hidden = false;
    const { ctx, W, H } = fitCanvas(cv, 420 / 1100);
    const lite = localStorage.getItem("vzlet_low_detail") === "1";
    const mesh = R3.buildMesh(State.model, {lite});
    function paint() {
      ctx.clearRect(0, 0, W, H);
      // фон-точки
      if (State.grid) {
        ctx.fillStyle = "#E7EDF4";
        for (let y = 14; y < H; y += 22) {
          for (let x = 14; x < W; x += 22) {
            ctx.beginPath(); ctx.arc(x, y, 0.8, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
      const cam=R3.fitCamera(mesh,hangarView.yaw,hangarView.pitch,W,H,34,1.23);
      R3.render(ctx,W,H,mesh,cam,{edges:false,accent:State.model.skin.accent});
    }
    let last=null;
    cv.tabIndex=0;cv.style.touchAction="none";cv.style.cursor="grab";
    cv.setAttribute("aria-label","Модель проекта. Для вращения используйте стрелки или перетаскивание.");
    cv.onpointerdown=e=>{last={x:e.clientX,y:e.clientY};cv.setPointerCapture(e.pointerId);};
    cv.onpointerup=cv.onpointercancel=()=>{last=null;};
    cv.onpointermove=e=>{
      if(!last)return;
      hangarView.yaw+=(e.clientX-last.x)*.009;hangarView.pitch=Math.max(-1.4,Math.min(1.4,hangarView.pitch+(e.clientY-last.y)*.006));
      last={x:e.clientX,y:e.clientY};cancelAnimationFrame(hangarRAF);hangarRAF=requestAnimationFrame(paint);
    };
    cv.onkeydown=e=>{
      const step={ArrowLeft:[-.1,0],ArrowRight:[.1,0],ArrowUp:[0,.1],ArrowDown:[0,-.1]}[e.key];
      if(!step)return;e.preventDefault();hangarView.yaw+=step[0];hangarView.pitch=Math.max(-1.4,Math.min(1.4,hangarView.pitch+step[1]));paint();
    };
    cancelAnimationFrame(hangarRAF);
    paint();
  }

  function renderVersions() {
    const host = document.getElementById("versions-list");
    if (!host) return;
    if (!State.versions.length) {
      host.innerHTML = '<div class="hint" style="padding:6px 0">Пока одна версия — текущая. Нажмите «Сохранить вариант», чтобы сравнить два решения.</div>';
      return;
    }
    host.innerHTML = State.versions.map((v, i) =>
      '<button type="button" class="stat project-version" data-version="' + i + '">' +
      '<span class="k"></span>' +
      '<span class="v">' + F.mm(C.wingGeometry(v.model).installedSpan) + ' мм</span></button>'
    ).join("");
    host.querySelectorAll("[data-version]").forEach((el) => {
      el.querySelector(".k").textContent=State.versions[Number(el.dataset.version)].label;
      el.addEventListener("click", () => {
        State.model = JSON.parse(JSON.stringify(State.versions[Number(el.dataset.version)].model));
        touch(); renderAll(); toast("Загружен вариант");
      });
    });
  }

  const PRESETS = [
    { id: "poisk", name: "Планер «Поиск»", sub: "учебный, 900 мм", make: () => C.defaultModel() },
    {
      id: "long", name: "Дальний планер", sub: "размах 1,4 м", make: () => {
        const m = C.defaultModel();
        m.name = "Дальний планер";
        m.wing.span = 1.4; m.wing.rootChord = 0.13; m.wing.tipChord = 0.07;
        m.wing.airfoil = "cambered"; m.fuselage.length = 0.78;
        m.fuselage.tailStation = 0.72; m.tail.arm = 0.24; m.tail.hSpan = 0.32;
        return m;
      }
    },
    {
      id: "motor", name: "Мотопланер", sub: "с винтом", make: () => {
        const m = C.defaultModel();
        m.name = "Мотопланер";
        m.wing.span = 1.1; m.wing.airfoil = "cambered";
        m.prop.installed = true; m.prop.maxThrust = 1.4;
        return m;
      }
    },
    {
      id: "biplane", name: "Биплан «Стриж»", sub: "два крыла · двигатель · инженерный цикл", make: () => {
        const m=C.defaultModel();
        m.name="Биплан «Стриж»";
        m.fuselage.length=.68;m.fuselage.tailStation=.61;
        m.wing.span=.82;m.wing.rootChord=.12;m.wing.tipChord=.085;
        m.wing.dihedral=3*U.D2R;m.wing.airfoil="cambered";
        m.upperWing={...m.upperWing,installed:true,span:.86,rootChord:.125,
          tipChord:.09,xOffset:-.018,mountZ:.115,incidence:2*U.D2R,
          dihedral:2*U.D2R,airfoil:"cambered"};
        m.prop.installed=true;m.prop.maxThrust=1.7;
        m.gear.installed=true;
        return m;
      }
    }
  ];

  function renderPresets() {
    const host = document.getElementById("presets-list");
    if (!host) return;
    host.innerHTML = PRESETS.map((p) =>
      '<button class="qcard" data-preset="' + p.id + '" style="width:100%;margin-bottom:6px;padding:9px 11px">' +
      '<b style="font-size:12.5px">' + p.name + '</b><span>' + p.sub + "</span></button>"
    ).join("");
    host.querySelectorAll("[data-preset]").forEach((b) => {
      b.addEventListener("click", () => {
        const p = PRESETS.find((x) => x.id === b.dataset.preset);
        State.model = {...p.make(),eduProjectId:root.VZ.edu.uid()};
        touch(); renderAll();
        root.VZ.pbrHangar3d?.loadFleetModel("student-project");
        toast("Открыт шаблон: " + p.name);
      });
    });
  }

  function renderTasks() {
    const host = document.getElementById("tasks-list");
    const left = document.getElementById("tasks-left");
    if (!host) return;
    const g = C.wingGeometry(State.model);
    const mp = C.massProps(State.model);
    const tasks = [
      { id: "span", text: "Увеличить размах крыла на 200 мм от исходных 900", done: State.model.wing.span >= 1.1, go: "builder" },
      { id: "draw", text: "Нарисовать собственный контур крыла", done: !!State.model.custom, go: "draw" },
      { id: "fly", text: "Запустить модель в полёт и продержаться 5 секунд", done: State.lastFlight && State.lastFlight.flightTime >= 5, go: "flight" },
      { id: "break", text: "Проверить, что будет без левого крыла", done: !!State.lastBreakdown, go: "breakdown" },
      { id: "lesson", text: "Пройти первое занятие", done: !!localStorage.getItem("vzlet_lesson_1"), go: "lessons" }
    ];
    const done = tasks.filter((t) => t.done).length;
    left.textContent = done + " из " + tasks.length;
    host.innerHTML = tasks.map((t) =>
      '<button class="tree-item" data-task="' + t.go + '" style="width:100%;padding:8px 6px;font-size:13px">' +
      '<span class="ti" style="color:' + (t.done ? "var(--green)" : "var(--ink-3)") + '">' + icon(t.done ? "check" : "play", 14) + "</span>" +
      '<span style="' + (t.done ? "color:var(--ink-3);text-decoration:line-through" : "") + '">' + t.text + "</span></button>"
    ).join("");
    host.querySelectorAll("[data-task]").forEach((b) => b.addEventListener("click", () => go(b.dataset.task)));
    void g; void mp;
  }

  /* ================= КОНСТРУКТОР ================= */
  const TREE = [
    { group: "Крыло", items: [
      { id: "wing", name: "Крыло", key: "wing" },
      { id: "wingL", name: "Левая консоль", key: "wingL" },
      { id: "wingR", name: "Правая консоль", key: "wingR" },
      { id: "upperWing", name: "Верхнее крыло", key: "upperWing" }
    ] },
    { group: "Фюзеляж", items: [
      { id: "fuselage", name: "Корпус", key: "fuselage" },
      { id: "ballast", name: "Груз", key: "ballast" },
      { id: "gear", name: "Шасси", key: "gear" }
    ] },
    { group: "Оперение", items: [
      { id: "htail", name: "Стабилизатор", key: "htail" },
      { id: "vtail", name: "Киль", key: "vtail" }
    ] },
    { group: "Силовая установка", items: [
      { id: "prop", name: "Мотор и винт", key: "prop" }
    ] },
    { group: "Материал", items: [
      { id: "skin", name: "Обшивка", key: "skin" }
    ] }
  ];

  function renderTree() {
    const host = document.getElementById("tree");
    if (!host) return;
    if ((State.selection.startsWith("custom-") && !State.model.parts?.some(p=>"custom-"+p.id===State.selection)) ||
      (State.selection==="attachment" && !State.model.attachment)) State.selection="wing";
    const physicalFuselage = C.hasFuselage(State.model);
    if (State.selection === "fuselage" && !physicalFuselage)
      State.selection = State.model.parts[0] ? "custom-" + State.model.parts[0].id : "new-part";
    host.innerHTML = TREE.map((g) =>
      '<div class="tree-group">' + g.group + "</div>" +
      g.items.filter(it => it.id !== "fuselage" || physicalFuselage).map((it) => {
        const st = partState(it.id);
        return '<button class="tree-item" data-sel="' + it.id + '" aria-current="' + (State.selection === it.id) + '">' +
          '<span class="ti">' + root.VZ.studio.icon(it.id) + "</span>" +
          '<span class="' + (st.off ? "off" : "") + '">' + it.name + "</span>" +
          '<span class="st">' + st.text + "</span></button>";
      }).join("")
    ).join("");
    if(State.model.attachment){
      const row=document.createElement("button");row.type="button";row.className="tree-item";
      row.dataset.sel="attachment";row.setAttribute("aria-current",String(State.selection==="attachment"));
      row.innerHTML='<span class="ti">'+root.VZ.studio.icon("attachment")+'</span><span class="studio-tree-name"></span>';
      row.querySelector(".studio-tree-name").textContent=State.model.attachment.name;
      host.append(row);
    }
    host.querySelectorAll("[data-sel]").forEach((b) =>
      b.addEventListener("click", (event) => {
        selectBuilderPart(b.dataset.sel);
        if (event.detail === 0) focusBuilderInspector();
      }));
    if(State.model.parts?.length){
      const head=document.createElement("div");head.className="tree-group";head.textContent="Мои детали";
      const rows=[head];
      const gearIssues=root.VZ.gearAssembly.active(State.model)?
        new Map(root.VZ.gearAssembly.inspect(State.model,C.massProps(State.model)).issues.filter(issue=>issue.partId).map(issue=>[issue.partId,issue.text])):new Map();
      for(const part of State.model.parts){
        const b=document.createElement("button");b.className="tree-item";b.type="button";
        b.dataset.sel="custom-"+part.id;
        const entry=root.VZ.partGeometry.catalog.find(item=>item.id===part.catalogId);
        const passport=root.VZ.equipmentPassports.get(part.catalogId);
        b.dataset.search=[part.catalogId,entry?.name,entry?.kind,entry?.category,passport?.role,passport?.sku,part.role].filter(Boolean).join(" ");
        b.setAttribute("aria-current",String(State.selection==="custom-"+part.id));
        b.innerHTML='<span class="ti">'+root.VZ.studio.icon(part.type)+'</span><span class="studio-tree-name"></span>';
        b.querySelector(".studio-tree-name").textContent=part.name;
        if((part.catalogId==="frame"||part.catalogId==="rib-left"||part.catalogId==="rib-right")&&Number.isFinite(part.mount?.station)){
          const station=Math.round(part.mount.station*100)+"%";
          const label=document.createElement("span");label.className="st";label.textContent=station;b.append(label);
          b.setAttribute("aria-label",part.name+" · "+station+(part.catalogId==="frame"?" корпуса":" крыла"));
        }
        const fit=root.VZ.partGeometry.motorMountFit(part,State.model);
        if(part.supportConflict||fit?.ok===false||gearIssues.has(part.id)){
          b.dataset.supportConflict="true";
          const label=document.createElement("span");label.className="st";
          label.textContent=part.supportConflict?"Нет опоры":"Проверьте посадку";b.append(label);
          if(gearIssues.has(part.id))b.title=gearIssues.get(part.id);
          b.setAttribute("aria-label",part.name+" · "+label.textContent.toLowerCase());
        }
        b.onclick=e=>{
          if(root.VZ.studio.toggleGroupPart(part.id,e.ctrlKey||e.metaKey))return;
          selectBuilderPart("custom-"+part.id);
          if (e.detail === 0) focusBuilderInspector();
        };rows.push(b);
      }
      host.prepend(...rows);
    }
    if(root.VZ.studioBlender){
      for(const btn of [...host.querySelectorAll(":scope > [data-sel]")]){
        const selId=btn.dataset.sel;
        if(!selId||selId==="skin")continue;
        const row=document.createElement("div");row.className="studio-tree-row";
        const hidden=root.VZ.studioBlender.isHidden(selId);
        const eye=document.createElement("button");eye.type="button";eye.className="studio-tree-eye";
        eye.setAttribute("aria-pressed",String(!hidden));
        eye.setAttribute("aria-label",(hidden?"Показать ":"Скрыть ")+(btn.querySelector(".studio-tree-name")?.textContent||btn.textContent.trim()));
        eye.title=hidden?"Показать (Alt+H)":"Скрыть (H)";
        eye.innerHTML=root.VZ.lucide.svg(hidden?"eye-off":"eye", 14);
        eye.onclick=ev=>{ev.stopPropagation();root.VZ.studioBlender.toggleHidden(selId);};
        btn.replaceWith(row);row.append(btn,eye);
      }
    }
    root.VZ.studio.filterTree();
    root.VZ.studio.syncGroup();
  }

  function focusBuilderInspector() {
    const firstDimension = document.querySelector("#insp-body .build-number");
    const target = firstDimension?.getClientRects().length ? firstDimension : document.getElementById("studio-part");
    target.focus();
  }

  function selectBuilderPart(part) {
    if (!part) return;
    root.VZ.studio.endGroup();
    root.VZ.gearUI.cancelPreview();
    if(assemblyJob||assemblyPreview)cancelAssembly();
    root.VZ.studioParts?.stopFacePick();
    if(part==="upperWingL"||part==="upperWingR"||part==="struts")part="upperWing";
    State.selection=part==="fuse"?"fuselage":part;
    State.inspTab=part==="skin"?"mat":"geo";
    if(part==="new-part"||part?.startsWith?.("custom-")||part==="attachment"){
      root.VZ.studioLego?.setManualMode?.("cad");
      State.editor="cad";
    }
    root.VZ.studio.closeTree();
    renderTree();renderInspector();drawBuilder();
  }

  function partState(id) {
    const m = State.model;
    if (id === "upperWing") return {icon:"layers",off:!m.upperWing?.installed,text:m.upperWing?.installed?"есть":"снято"};
    if (id === "wingL") return { icon: "layers", off: !m.wing.leftInstalled, text: m.wing.leftInstalled ? "есть" : "снято" };
    if (id === "wingR") return { icon: "layers", off: !m.wing.rightInstalled, text: m.wing.rightInstalled ? "есть" : "снято" };
    if (id === "htail") return { icon: "layers", off: !m.tail.installed, text: m.tail.installed ? "есть" : "снято" };
    if (id === "vtail") return { icon: "layers", off: !m.tail.installed, text: m.tail.installed ? "есть" : "снято" };
    if (id === "prop") return { icon: "builder", off: !m.prop.installed, text: m.prop.installed ? "есть" : "нет" };
    if (id === "gear") return {icon:"layers",off:!m.gear.installed&&!root.VZ.gearAssembly.active(m),text:root.VZ.gearAssembly.active(m)?"из деталей":m.gear.installed?"есть":"нет"};
    if (id === "ballast") return { icon: "grid", off: m.ballast.mass <= 0, text: m.ballast.mass > 0 ? F.int(m.ballast.mass * 1000) + " г" : "нет" };
    if (id === "skin") return { icon: "grid", off: false, text: ({paper:"Бумага",foam:"Пенокартон",balsa:"Бальза"})[m.skin.id] || m.skin.id };
    return { icon: "layers", off: false, text: "" };
  }

  /* ---- поля инспектора ---- */
  function slider(label, value, min, max, step, unit, onInput, hint) {
    if (unit==="мм") step=Math.min(1,step);
    const pct = ((value - min) / (max - min)) * 100;
    const minGrade=({"Стреловидность":7,"Поперечное V":7,"Угол установки":7,"Высота крепления крыла":8,
      "Угол стабилизатора":8,"Высота стабилизатора":8,"Максимальная тяга":8,"Масса мотора":8,
      "Масса батареи":8,"Лопасти винта":8,"Положение от носа":7,"Сдвиг крыла":8,
      "Высота верхнего крыла":7,"Сдвиг верхнего крыла":8,"Угол верхнего крыла":7,
      "Поперечное V верхнего":7})[label]||5;
    return '<div class="field" data-min-grade="'+minGrade+'">' +
      '<div class="field-top"><label>' + label + '</label><output>' + fmtVal(value, step) + (unit ? "<small>" + unit + "</small>" : "") + "</output></div>" +
      '<input type="range" aria-label="' + label + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '" style="--pct:' + pct + '%" data-field="' + label + '">' +
      (hint ? '<div class="hint" style="margin-top:2px">' + hint + "</div>" : "") +
      "</div>";
  }
  function fmtVal(v, step) {
    return step < 1 ? F.d1(v) : F.int(v);
  }
  function toggle(label, on, onChange, danger) {
    return '<div class="switch"><span>' + label + '</span><button class="tgl' + (danger ? " danger" : "") + '" aria-label="' + label + '" aria-pressed="' + on + '" data-toggle="' + label + '"></button></div>';
  }

  const assemblyParts = [
    {id:"wingL",name:"Левая консоль",parent:"wing",key:"leftInstalled",socket:"Левое гнездо крыла"},
    {id:"wingR",name:"Правая консоль",parent:"wing",key:"rightInstalled",socket:"Правое гнездо крыла"},
    {id:"upperWing",name:"Верхнее крыло",parent:"upperWing",key:"installed",socket:"Межкрыльевые стойки"},
    {id:"htail",name:"Оперение",parent:"tail",key:"installed",socket:"Хвостовая балка"},
    {id:"prop",name:"Мотор с винтом",parent:"prop",key:"installed",socket:"Носовая моторама"},
    {id:"gear",name:"Шасси",parent:"gear",key:"installed",socket:"Нижние опоры"}
  ];
  let lastAssembly = null;
  async function fitPart(part,installed) {
    if(!part)return;
    const base=State.model,owner=base[part.parent];
    if(part.id==="gear"&&root.VZ.gearAssembly.active(base)){selectBuilderPart("gear");return;}
    if(owner[part.key]===installed) return;
    try{
      if(!await applyAssembly(base,{...base,[part.parent]:{...owner,[part.key]:installed}},part.id))return;
      lastAssembly={model:State.model};
      renderTree();renderInspector();drawBuilder();
      toast(installed?part.name+" · установлено":part.name+" · снято");
    }catch(error){toast(error.message);}
  }
  function renderAssembly(body) {
    const m=State.model, mp=C.massProps(m), g=C.wingGeometry(m);
    const upper=m.upperWing?.installed&&C.upperWingGeometry?C.upperWingGeometry(m):null;
    body.innerHTML='<div class="insp-title"><b>Сборочный стол</b></div><p class="hint">Установите деталь кнопкой или перетащите её на модель. Узел займёт своё посадочное место.</p><div class="build-palette">'+
      assemblyParts.map(p=>{const on=m[p.parent][p.key],detailed=p.id==="gear"&&root.VZ.gearAssembly.active(m);return '<div class="build-part" draggable="'+(!on&&!detailed)+'" data-part-drag="'+p.id+'"><div><b>'+p.name+'</b><small>'+p.socket+'</small></div><button data-fit="'+p.id+'" aria-label="'+(detailed?"Настроить ":on?"Снять ":"Установить ")+p.name+'">'+(detailed?"Настроить":on?"Снять":"+ Установить")+'</button></div>';}).join("")+
      '</div><dl class="build-figures"><div><dt>Площадь установленных крыльев</dt><dd>'+F.d3(g.installedArea+(upper?.installedArea||0))+' м²</dd></div><div><dt>Масса сборки</dt><dd>'+F.int(mp.total*1000)+' г</dd></div></dl><button class="btn btn-sm" data-undo-fit '+(!lastAssembly||lastAssembly.model!==m?'disabled':'')+'>Отменить сборочную операцию</button>';
    body.querySelectorAll("[data-fit]").forEach(b=>b.onclick=()=>{
      const p=assemblyParts.find(a=>a.id===b.dataset.fit);fitPart(p,!m[p.parent][p.key]);
    });
    body.querySelectorAll('[draggable="true"]').forEach(el=>el.ondragstart=e=>{
      e.dataTransfer.setData("application/x-vzlet-part",el.dataset.partDrag);e.dataTransfer.effectAllowed="copy";
    });
    body.querySelector("[data-undo-fit]").onclick=()=>{
      if(!lastAssembly||lastAssembly.model!==State.model)return;
      lastAssembly=null;
      root.VZ.editor.stepHistory(-1);
      save();
    };
  }
  function renderProjectSource(model){
    const host=document.getElementById("studio-reference"),source=model.referenceAircraft;
    const {length,height,span}=source?.sourceSizeM||{};
    host.hidden=source?.dimensions!=="catalogue-bounds"||!Number.isFinite(source?.scale)||
      typeof source?.repository!=="string"||![length,height,span].every(value=>Number.isFinite(value)&&value>0);
    host.replaceChildren();
    if(host.hidden){host.open=false;return;}
    const summary=document.createElement("summary"),note=document.createElement("p"),open=document.createElement("button");
    summary.textContent="Прототип · 1:"+source.scale;
    note.textContent=source.name+". Сетка: длина "+F.d2(length)+" м, высота "+F.d2(height)+" м, ширина "+F.d2(span)+
      " м. Сборка и расчёты учебные.";
    open.type="button";open.textContent="Открыть экспонат";
    open.onclick=()=>root.VZ.library.openReference(source);
    host.append(summary,note);
    if(source.outline){
      const outline=document.createElement("p");
      outline.textContent="Контур «"+source.outline.node+"» · выпуклая проекция сетки, 1:"+source.outline.scale+".";
      host.append(outline);
    }
    const repository=source.repository;
    const pinnedPath="https://github.com/"+repository+"/blob/"+source.commit+"/";
    if(/^[\w-]+\/[\w.-]+$/.test(repository)&&/^[a-f0-9]{40}$/.test(source.commit)&&
      typeof source.source==="string"&&source.source.startsWith(pinnedPath)){
      const link=document.createElement("a");link.textContent=repository+" · "+source.commit.slice(0,10);
      link.href=source.source;link.target="_blank";link.rel="noopener noreferrer";host.append(link);
    }
    if(source.license){
      const credits=document.createElement("p"),authors=Array.isArray(source.authors)?source.authors.join(", "):"";
      credits.textContent=[source.license,authors].filter(Boolean).join(" · ");host.append(credits);
    }
    host.append(open);
  }

  function renderInspector() {
    const tabs = document.getElementById("insp-tabs");
    const body = document.getElementById("insp-body");
    if (!tabs || !body) return;
    renderProjectSource(State.model);
    root.VZ.drivePassportUI.cancelMount();
    root.VZ.equipmentUI.cancel();
    root.VZ.studioParts?.cancelStepImport?.();
    root.VZ.studioParts?.stopFacePick();
    root.VZ.studioSolid?.close();
    const partItem=TREE.flatMap(g=>g.items).find(item=>item.id===State.selection);
    const customPart=State.model.parts?.find(p=>"custom-"+p.id===State.selection);
    const attachment=State.selection==="attachment" && State.model.attachment;
    const createPart=State.selection==="new-part";
    const builderEl=document.getElementById("scr-builder");
    builderEl.classList.toggle("adding-part",createPart);
    if(createPart)root.VZ.studio.endGroup();
    if(root.VZ.studio.renderGroupInspector(body,tabs))return;
    if(!createPart && !customPart && !attachment && State.editor!=="blender")root.VZ.studioLego?.syncGradeDefault?.(State.grade);
    builderEl.dataset.editor=State.editor;
    const partName=partItem?.name || customPart?.name || attachment?.name || (createPart?"Новая деталь":"Компонент");
    document.getElementById("studio-part").textContent=State.editor==="assembly"?"Сборка · Блоки":State.editor==="blender"?"Студия 3D":partName;
    const modeButtons='<div class="build-mode" role="group" aria-label="Режим конструктора">'+
      '<button type="button" data-edit-mode="assembly" aria-pressed="'+(State.editor==="assembly")+'">Блоки</button>'+
      '<button type="button" data-edit-mode="cad" aria-pressed="'+(State.editor==="cad")+'">CAD</button>'+
      '<button type="button" data-edit-mode="blender" aria-pressed="'+(State.editor==="blender")+'">Студия 3D</button>'+
      '</div>';
    tabs.innerHTML = modeButtons;
    if(root.VZ.studioLego?.manualMode && !createPart && !customPart && !attachment){
      const reset=document.createElement("button");
      reset.type="button";reset.id="classroom-mode-reset";reset.textContent="Режим по классу";
      reset.onclick=()=>{
        root.VZ.studioLego.resetManualMode(State.grade);
        renderInspector();
        drawBuilder();
        tabs.querySelector('[data-edit-mode][aria-pressed="true"]')?.focus();
      };
      tabs.querySelector(".build-mode").after(reset);
    }
    tabs.querySelectorAll("[data-edit-mode]").forEach(b => b.onclick=()=>{
      root.VZ.studioLego?.setManualMode?.(b.dataset.editMode);
      State.editor=b.dataset.editMode;
      renderInspector();
      drawBuilder();
    });
    root.VZ.studioBlender?.syncShelf?.();
    if (State.editor === "assembly") {
      if (!root.VZ.studioLego?.render?.(body)) renderAssembly(body);
      return;
    }
    if (State.editor === "blender") {
      if (root.VZ.studioBlender?.renderInspector?.(body, tabs)) return;
    }
    if(customPart || createPart){
      root.VZ.studioParts.render(body,customPart);
      return;
    }
    if(attachment){
      body.innerHTML=stat("Вершины",F.int(attachment.vertices.length))+stat("Грани",F.int(attachment.faces.length))+stat("Масса детали",F.d1(attachment.mass*1000)+" г");
      const edit=document.createElement("button");edit.type="button";edit.className="studio-whole";edit.textContent="Редактировать деталь →";
      edit.onclick=()=>document.getElementById("cad-open").click();body.append(edit);
      return;
    }
    const tabsDef = [["geo", "Размеры",5], ["mat", "Материал",6], ["pos", "Положение",8]];
    if(!State.unlockAll){
      if(State.grade<6)State.inspTab="geo";
      if(State.grade<8&&State.inspTab==="pos")State.inspTab="geo";
    }
    tabs.insertAdjacentHTML("beforeend",tabsDef.map(([id, l,grade]) =>
      '<button role="tab" data-itab="' + id + '" data-min-grade="'+grade+'" aria-selected="' + (State.inspTab === id) + '">' + l + "</button>"
    ).join(""));
    tabs.querySelectorAll("[data-itab]").forEach((b) =>
      b.addEventListener("click", () => { State.inspTab = b.dataset.itab; renderInspector(); }));

    const m = State.model;
    const mp = C.massProps(m);
    const g = C.wingGeometry(m);
    const upper=m.upperWing?.installed&&C.upperWingGeometry?C.upperWingGeometry(m):null;
    let html = "";

    const wingSelected=["wing","wingL","wingR"].includes(State.selection);
    if (State.inspTab === "geo") {
      if (State.selection === "wing" || State.selection === "wingL" || State.selection === "wingR") {
        if(State.selection!=="wing"){
          const left=State.selection==="wingL";
          html+=slider("Длина консоли",100*m.wing[left?"leftSpanScale":"rightSpanScale"],1,200,1,"%",null,"От исходной длины этой половины крыла.");
          html+='<button type="button" class="studio-whole" data-whole-wing>Размеры всего крыла →</button>';
        } else {
          html += slider("Размах", m.wing.span * 1000, 300, 1800, 1, "мм");
          if(m.wing.planform) {
            html += '<button class="btn btn-sm" data-min-grade="8" data-go="draw">Редактировать узлы контура</button>';
          } else {
            html += slider("Хорда у корня", m.wing.rootChord * 1000, 40, 320, 1, "мм");
            html += slider("Хорда у конца", m.wing.tipChord * 1000, 20, 260, 1, "мм");
            html += slider("Стреловидность", m.wing.sweep * U.R2D, -10, 35, 0.5, "°");
          }
          if(!m.wing.spanSections)html += slider("Поперечное V", m.wing.dihedral * U.R2D, -5, 12, 0.5, "°");
          html += slider("Угол установки", m.wing.incidence * U.R2D, -4, 8, 0.5, "°");
          html += slider("Высота крепления крыла", Math.round(m.wing.mountZ*1000), -60, 60, 1, "мм");
        }
        html += '<figure class="studio-profile" data-min-grade="7"><figcaption>Сечение крыла <span>35 % консоли</span></figcaption><div id="studio-section"></div><button data-profile-tab>Профиль · '+C.AIRFOILS[m.wing.airfoil].name+' '+root.VZ.lucide.svg('arrow-up-right', 13)+'</button></figure>';
        html += '<button type="button" class="studio-whole" data-open-span data-min-grade="8">' + root.VZ.lucide.svg("spline", 15) + ' Изгиб и крутка</button>';
        html += root.VZ.aileronUI.render(m);
      } else if (State.selection === "upperWing") {
        html += '<div class="insp-title"><b>Верхнее крыло</b><span>биплан</span></div>';
        html += slider("Размах верхнего крыла",m.upperWing.span*1000,300,1800,1,"мм");
        html += slider("Хорда у корня верхнего",m.upperWing.rootChord*1000,40,320,1,"мм");
        html += slider("Хорда у конца верхнего",m.upperWing.tipChord*1000,20,260,1,"мм");
        html += slider("Поперечное V верхнего",m.upperWing.dihedral*U.R2D,-5,12,.5,"°");
        html += slider("Угол верхнего крыла",m.upperWing.incidence*U.R2D,-4,8,.5,"°");
        html += slider("Высота верхнего крыла",m.upperWing.mountZ*1000,35,240,1,"мм");
        html += slider("Сдвиг верхнего крыла",m.upperWing.xOffset*1000,-100,120,1,"мм");
        html += '<div class="note"><span class="dot"></span><span>Крыло и межкрыльевые стойки меняют массу, подъёмную силу и поведение в полёте.</span></div>';
      } else if (State.selection === "fuselage") {
        html += '<div class="insp-title"><b>Корпус</b><span>фюзеляж</span></div>';
        html += slider("Длина", m.fuselage.length * 1000, 300, 1400, 10, "мм");
        html += slider("Ширина", m.fuselage.width * 1000, 12, 90, 1, "мм");
        html += slider("Высота", m.fuselage.height * 1000, 14, 120, 1, "мм");
        html += slider("Положение крыла", m.fuselage.wingStation * 1000, 40, 700, 5, "мм");
      } else if (State.selection === "htail" || State.selection === "vtail") {
        html += '<div class="insp-title"><b>Оперение</b><span>' + (State.selection === "htail" ? "стабилизатор" : "киль") + "</span></div>";
        html += slider("Размах стабилизатора", m.tail.hSpan * 1000, 80, 600, 5, "мм");
        html += slider("Хорда стабилизатора", m.tail.hChord * 1000, 30, 200, 5, "мм");
        html += slider("Высота киля", m.tail.vHeight * 1000, 20, 220, 5, "мм");
        html += slider("Плечо оперения", m.tail.arm * 1000, 60, 500, 5, "мм");
        html += slider("Угол стабилизатора", m.tail.hIncidence * U.R2D, -5, 5, 0.5, "°");
        html += slider("Высота стабилизатора", Math.round(m.tail.mountZ*1000), 0, 180, 1, "мм");
        html += root.VZ.tailLinkageUI.render(m,State.selection==="htail"?"pitch":"yaw");
      } else if (State.selection === "prop") {
        html += '<div class="insp-title"><b>Мотор</b><span>силовая установка</span></div>';
        html += root.VZ.drivePassportUI.render(m);
        if(m.prop.passportId){
          html += slider("Положение мотора", m.prop.x*1000, 0, Math.round(m.fuselage.length*1000), 1, "мм");
          if(!root.VZ.drivePassports.hasBattery(m)){
            html += slider("Масса батареи", m.prop.batteryMass*1000, 0, 200, 1, "г");
            html += slider("Положение батареи", (m.prop.batteryStation??.23)*100, 0, 100, 1, "% корпуса");
          }
        }else{
          html += slider("Максимальная тяга", m.prop.maxThrust * 1000, 0, 4000, 50, "мН");
          html += slider("Масса мотора", m.prop.motorMass * 1000, 0, 120, 1, "г");
          if(m.prop.batteryAccounting===undefined||!root.VZ.drivePassports.hasBattery(m))html += slider("Масса батареи", m.prop.batteryMass * 1000, 0, 200, 1, "г");
          html += slider("Лопасти винта",m.prop.blades,2,5,1,"шт");
        }
      } else if (State.selection === "gear") {
        html += '<div class="insp-title"><b>Шасси</b><span>три опоры</span></div>';
        if(!root.VZ.gearAssembly.active(m))html += slider("Масса шасси",m.gear.mass*1000,0,120,1,"г");
        html += root.VZ.gearUI.render(m,mp);
      } else if (State.selection === "ballast") {
        html += '<div class="insp-title"><b>Груз</b><span>балласт</span></div>';
        html += slider("Масса груза", m.ballast.mass * 1000, 0, 200, 1, "г");
        html += slider("Положение от носа", m.ballast.x * 1000, 0, Math.round(m.fuselage.length * 1000), 5, "мм");
      } else {
        html += '<div class="insp-title"><b>Обшивка</b><span>материал</span></div>';
      }
    }

    if (State.inspTab === "mat") {
      html += '<div class="insp-title"><b>Материал</b><span>плотность обшивки</span></div>';
      const selectedWing=State.selection==="upperWing"?m.upperWing:m.wing;
      const selectedFoil = C.effectiveAirfoil(selectedWing);
      const foils = Object.values(C.AIRFOILS);
      if (C.AIRFOILS[selectedWing.airfoil]?.liteApproximation) foils.push(C.AIRFOILS[selectedWing.airfoil]);
      html += '<div class="field"><label for="sel-airfoil">Профиль крыла</label><select id="sel-airfoil">' +
        foils.map((a) => '<option value="' + a.id + '"' + (selectedWing.airfoil === a.id ? " selected" : "") + ">" + a.name + "</option>").join("") +
        "</select>" + '<div class="hint" style="margin-top:4px">' + selectedFoil.note + "</div></div>";
      html += '<div class="field"><label for="sel-skin">Обшивка</label><select id="sel-skin">' +
        [["paper", "Бумага и рейка (360 г/м²)"], ["foam", "Пенокартон (300 г/м²)"], ["balsa", "Бальза (420 г/м²)"]]
          .map(([v, t]) => '<option value="' + v + '"' + (m.skin.id === v ? " selected" : "") + ">" + t + "</option>").join("") +
        "</select></div>";
      html += '<div class="note" style="margin-top:8px"><span class="dot"></span><span>Материал меняет массу, а значит и скорость сваливания. Геометрию он не трогает.</span></div>';
    }

    if (State.inspTab === "pos") {
      html += '<div class="insp-title"><b>Положение</b><span>сборка</span></div>';
      html += toggle("Левая половина крыла", m.wing.leftInstalled, "wingL", true);
      html += toggle("Правая половина крыла", m.wing.rightInstalled, "wingR", true);
      html += toggle("Верхнее крыло установлено",m.upperWing.installed);
      html += toggle("Оперение", m.tail.installed, "tail", true);
      html += toggle("Мотор", m.prop.installed, "prop", false);
      html += slider("Сдвиг крыла", m.wing.xOffset * 1000, -80, 120, 5, "мм");
      html += '<div class="note" style="margin-top:10px"><span class="dot"></span><span>Снятая деталь исчезает из сборки, массы и расчёта. Это не то же самое, что «скрыть».</span></div>';
    }

    // паспорт конструкции — всегда снизу
    html += '<details class="studio-passport"><summary>Паспорт сборки</summary>';
    html += stat("Установленный размах", F.mm(g.installedSpan) + " мм");
    html += stat("Площадь сборки крыльев", F.d3(g.installedArea+(upper?.installedArea||0)) + " м²");
    html += stat("Масса", F.int(mp.total * 1000) + " г");
    html += stat("Центровка", F.d1(mp.cgPctMac) + " % САХ", mp.cgPctMac < 20 || mp.cgPctMac > 45 ? "warn" : "");
    html += stat("Нагрузка на крыло", g.installedArea+(upper?.installedArea||0) ? F.d1((mp.total * 9.80665) / (g.installedArea+(upper?.installedArea||0))) + " Н/м²" : "—");

    const quickPart=assemblyParts.find(p=>p.id===(State.selection==="vtail"?"htail":State.selection));
    if(quickPart&&State.inspTab==="geo"&&!(quickPart.id==="gear"&&root.VZ.gearAssembly.active(m))){
      const installed=!!m[quickPart.parent][quickPart.key];
      html='<div class="studio-install"><span>'+(installed?'В сборке':'Деталь снята')+'</span><button type="button" data-quick-fit="'+quickPart.id+'">'+
        (installed?'Снять':'Установить')+'</button></div>'+html;
    }
    body.innerHTML = html + "</details>";
    const quick=body.querySelector("[data-quick-fit]");
    if(quick)quick.onclick=()=>fitPart(quickPart,!m[quickPart.parent][quickPart.key]);
    if(wingSelected && State.inspTab==="geo") {
      body.querySelector("[data-profile-tab]").onclick=()=>{State.inspTab="mat";renderInspector();};
      const whole=body.querySelector("[data-whole-wing]");
      if(whole)whole.onclick=()=>selectBuilderPart("wing");
      body.querySelector("[data-open-span]").onclick=()=>root.VZ.editor.openSpan(State.selection==="wingL"?"left":"right");
      root.VZ.studio.profile(m);
    }
    wireInspector();root.VZ.drivePassportUI.wire(body);root.VZ.gearUI.wire(body);root.VZ.tailLinkageUI.wire(body);root.VZ.aileronUI.bind(body);
    if (State.inspTab === "geo") root.VZ.wingShaper?.mountInspectorCard?.(body, body.querySelector(".studio-profile"));
  }

  function wireInspector() {
    const body = document.getElementById("insp-body");
    const base=State.model;
    let m=base, serial=0;
    function startEdit(){
      serial++;
      if(assemblyJob)cancelAssembly(true);
      if(m===base)m=structuredClone(base);
    }
    async function commitEdit(){
      if(m===base||base!==State.model)return;
      const revision=++serial;
      try{await applyAssembly(base,structuredClone(m));}
      catch(error){if(revision===serial)toast(error.message);}
      if(revision!==serial||State.screen!=="builder")return;
      renderTree();renderInspector();drawBuilder();
    }

    body.querySelectorAll("[data-field]").forEach((inp) => {
      inp.setAttribute("aria-label",inp.dataset.field);
      const numeric=document.createElement("input");
      numeric.type="number";numeric.min=inp.min;numeric.max=inp.max;numeric.step=inp.step;numeric.value=inp.value;
      numeric.className="build-number";numeric.setAttribute("aria-label",inp.dataset.field+" — точное значение");
      const fieldTop=inp.parentElement.querySelector(".field-top");
      fieldTop.insertBefore(numeric,fieldTop.querySelector("output"));
      numeric.onchange=()=>{
        if(!numeric.validity.valid||numeric.value===""){numeric.reportValidity();return;}
        inp.value=numeric.value;inp.dispatchEvent(new Event("input"));inp.dispatchEvent(new Event("change"));
      };
      inp.addEventListener("change",commitEdit);
      inp.addEventListener("input", () => {
        numeric.value=inp.value;
        const v = Number(inp.value);
        const label = inp.dataset.field;
        const set = (fn) => {startEdit();fn(v);assemblyPreview=m;afterChange(inp,v);};
        if (label === "Размах") set((x) => C.setWingSpan(m,x / 1000));
        else if(label==="Размах верхнего крыла")set(x=>m.upperWing.span=x/1000);
        else if(label==="Хорда у корня верхнего")set(x=>m.upperWing.rootChord=x/1000);
        else if(label==="Хорда у конца верхнего")set(x=>m.upperWing.tipChord=x/1000);
        else if(label==="Поперечное V верхнего")set(x=>m.upperWing.dihedral=x*U.D2R);
        else if(label==="Угол верхнего крыла")set(x=>m.upperWing.incidence=x*U.D2R);
        else if(label==="Высота верхнего крыла")set(x=>m.upperWing.mountZ=x/1000);
        else if(label==="Сдвиг верхнего крыла")set(x=>m.upperWing.xOffset=x/1000);
        else if(label==="Длина консоли") set(x=>{m.wing[State.selection==="wingL"?"leftSpanScale":"rightSpanScale"]=x/100;});
        else if (label === "Хорда у корня") set((x) => (m.wing.rootChord = x / 1000));
        else if (label === "Хорда у конца") set((x) => (m.wing.tipChord = x / 1000));
        else if (label === "Стреловидность") set((x) => (m.wing.sweep = x * U.D2R));
        else if (label === "Поперечное V") set((x) => (m.wing.dihedral = x * U.D2R));
        else if (label === "Угол установки") set((x) => (m.wing.incidence = x * U.D2R));
        else if (label === "Высота крепления крыла") set(x=>m.wing.mountZ=x/1000);
        else if (label === "Высота стабилизатора") set(x=>m.tail.mountZ=x/1000);
        else if (label === "Масса шасси") set(x=>m.gear.mass=x/1000);
        else if (label === "Лопасти винта") set(x=>m.prop.blades=x);
        else if (label === "Длина") set((x) => (m.fuselage.length = x / 1000));
        else if (label === "Ширина") set((x) => (m.fuselage.width = x / 1000));
        else if (label === "Высота") set((x) => (m.fuselage.height = x / 1000));
        else if (label === "Положение крыла") set((x) => (m.fuselage.wingStation = x / 1000));
        else if (label === "Размах стабилизатора") set((x) => (m.tail.hSpan = x / 1000));
        else if (label === "Хорда стабилизатора") set((x) => (m.tail.hChord = x / 1000));
        else if (label === "Высота киля") set((x) => (m.tail.vHeight = x / 1000));
        else if (label === "Плечо оперения") set((x) => { m.fuselage.tailStation += x / 1000-m.tail.arm; m.tail.arm = x / 1000; });
        else if (label === "Угол стабилизатора") set((x) => (m.tail.hIncidence = x * U.D2R));
        else if (label === "Максимальная тяга") set((x) => (m.prop.maxThrust = x / 1000));
        else if (label === "Положение мотора") set((x) => (m.prop.x = x / 1000));
        else if (label === "Положение батареи") set((x) => (m.prop.batteryStation = x / 100));
        else if (label === "Масса мотора") set((x) => (m.prop.motorMass = x / 1000));
        else if (label === "Масса батареи") set((x) => (m.prop.batteryMass = x / 1000));
        else if (label === "Масса груза") set((x) => (m.ballast.mass = x / 1000));
        else if (label === "Положение от носа") set((x) => (m.ballast.x = x / 1000));
        else if (label === "Сдвиг крыла") set((x) => (m.wing.xOffset = x / 1000));
      });
    });

    body.querySelectorAll("[data-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const label = btn.dataset.toggle;
        const on = btn.getAttribute("aria-pressed") === "true";
        startEdit();
        if (label === "Левая половина крыла") m.wing.leftInstalled = !on;
        else if (label === "Правая половина крыла") m.wing.rightInstalled = !on;
        else if (label === "Верхнее крыло установлено") m.upperWing.installed = !on;
        else if (label === "Оперение") m.tail.installed = !on;
        else if (label === "Мотор") m.prop.installed = !on;
        else if (label === "Установлен") m.prop.installed = !on;
        else if (label === "Шасси") m.gear.installed=!on;
        btn.setAttribute("aria-pressed", String(!on));
        commitEdit();
      });
    });

    const af = body.querySelector("#sel-airfoil");
    if (af) af.addEventListener("change", () => {startEdit();(State.selection==="upperWing"?m.upperWing:m.wing).airfoil=af.value;commitEdit();});
    const sk = body.querySelector("#sel-skin");
    if (sk) sk.addEventListener("change", () => {startEdit();m.skin.id=sk.value;commitEdit();});
  }

  function afterChange(inp, v) {
    const out = inp.parentElement.querySelector("output");
    if (out) {
      const small = out.querySelector("small");
      out.firstChild.textContent = fmtVal(v, Number(inp.step));
      if (small) out.appendChild(small);
    }
    const min = Number(inp.min), max = Number(inp.max);
    inp.style.setProperty("--pct", ((v - min) / (max - min)) * 100 + "%");
    drawBuilder();
    root.VZ.studio.profile(assemblyPreview||State.model);
  }

  /* ---- 3D в конструкторе ---- */
  let builderRAF = 0;
  const builderIsoYaw=.76,edgeIsoYaw=-.73;
  function drawBuilder() {
    const cv = document.getElementById("builder-canvas");
    if (!cv) return;
    const solid=root.VZ.studioSolid,edge=solid.isEdgeOperation(),plane=solid.isPlaneOperation(),workbench=edge||plane;
    const guide=plane?solid.planeOverlay():null,symmetry=solid.isSymmetryOperation();
    const builder=document.getElementById("scr-builder");
    builder.classList.toggle("cad-workbench",workbench);
    builder.classList.toggle("edge-workbench",edge);
    builder.classList.toggle("plane-workbench",plane);
    builder.classList.toggle("symmetry-workbench",symmetry);
    const builderPbrHost = document.getElementById("builder-pbr-host");
    const builderPbrBtn = document.getElementById("builder-pbr-toggle");
    if (builderPbrBtn) {
      builderPbrBtn.hidden = !!workbench;
      builderPbrBtn.setAttribute("aria-pressed", String(!!State.builderPbr && !workbench));
    }
    if (builderPbrHost) {
      if (State.builderPbr && !workbench && root.VZ.pbrHangar3d && root.VZ.pbrHangar3d.mount(builderPbrHost, { mode: "builder", compact: true, fleetId: "student-project" })) {
        builderPbrHost.hidden = false;
        const interiorBtn = document.getElementById("studio-interior");
        root.VZ.pbrHangar3d.syncConditions({
          explode: State.explode ? 0.9 : 0,
          hideSkins: interiorBtn?.getAttribute("aria-pressed") === "true"
        });
      } else {
        builderPbrHost.hidden = true;
        root.VZ.pbrHangar3d?.unmountIfInside(builderPbrHost);
      }
    }
    cv.setAttribute("aria-label",workbench?
      "Рабочий вид детали. Перетаскивание и стрелки поворачивают вид. Клавиши плюс и минус меняют масштаб.":
      "Модель самолёта в 3D. Щелчок выбирает деталь, перетаскивание и стрелки поворачивают модель.");
    const legend=document.getElementById("studio-edge-legend");
    legend.hidden=!edge;
    legend.querySelector("[data-studio-edge-guides]").hidden=!solid.edgeOverlay()?.guides.length;
    const edgeCamera=document.getElementById("studio-edge-camera"),edgeContext=edgeCamera.querySelector("[data-solid-edge-context]");
    edgeCamera.hidden=!workbench;
    edgeCamera.setAttribute("aria-label","Масштаб рабочего вида");
    const planeLegend=document.getElementById("studio-plane-legend");
    planeLegend.hidden=!guide;
    if(guide){
      planeLegend.querySelector("[data-studio-plane-surface]").textContent=symmetry?"Плоскость симметрии":"Плоскость разреза";
      planeLegend.querySelector("[data-studio-plane-removed]").hidden=symmetry||guide.operation.keep==="both";
      planeLegend.querySelector("[data-studio-plane-original]").hidden=!symmetry;
      planeLegend.querySelector("[data-studio-plane-reflected]").hidden=!symmetry;
      planeLegend.classList.toggle("estimated-reflection",symmetry&&!guide.section);
    }
    const focused=solid.edgePreviewZoom()!==null;
    edgeContext.setAttribute("aria-pressed",String(focused));
    edgeContext.textContent=focused?"Крупный план":"Вся сборка";
    for(const button of edgeCamera.querySelectorAll("[data-edge-zoom]"))button.disabled=!focused;
    const rect = cv.getBoundingClientRect();
    const { ctx, W, H } = fitCanvas(cv, null);
    if (rect.height < 40) return;

    const drawn=State.screen==="draw"?root.VZ.draw?.modelPreview():null;
    const tail=root.VZ.tailLinkageUI;
    const ailerons=root.VZ.aileronUI;
    const model=assemblyPreview||drawn||root.VZ.studio.previewGroup(State.model);
    const m = root.VZ.studioParts.preview(tail.preview(ailerons.preview(root.VZ.gearUI.preview(model))));
    const G=root.VZ.partGeometry;
    const selectedPart=workbench&&m.parts?.find(p=>"custom-"+p.id===State.selection);
    const isolated=focused&&selectedPart;
    const isolatedMesh=isolated&&G.mesh(G.resolvedPart(isolated,m));
    let mesh = isolatedMesh?{...isolatedMesh,faces:isolatedMesh.faces.map(face=>({...face,part:State.selection})),webVspParts:[]}:
      R3.buildMesh(m, {webVsp:true,explode:State.explode,lite:localStorage.getItem("vzlet_low_detail")==="1",tailInput:tail.input(m),aileronInput:ailerons.input(m)});
    const fragmentIds=guide?.fragmentIds;
    if(fragmentIds){
      const palette=getComputedStyle(builder);
      const before=palette.getPropertyValue("--blue").trim(),after=palette.getPropertyValue("--orange").trim();
      const colors=new Map();
      if(isolated)mesh.verts=mesh.verts.slice();
      for(const part of m.parts.filter(p=>fragmentIds.includes(p.id))){
        const id="custom-"+part.id;
        colors.set(id,guide.highlightFragment&&guide.highlightFragment!==part.id?
          palette.getPropertyValue("--edge-rule").trim():part.cad.operations.at(-1).keep==="positive"?after:before);
        if(isolated&&id!==State.selection){
          const other=G.mesh(G.resolvedPart(part,m)),offset=mesh.verts.length;
          for(const v of other.verts)mesh.verts.push(v);
          for(const face of other.faces)mesh.faces.push({...face,v:face.v.map(i=>i+offset),part:id});
        }
      }
      mesh.faces=mesh.faces.map(face=>colors.has(face.part)?{...face,color:colors.get(face.part)}:face);
    }
    if(symmetry&&selectedPart){
      planeLegend.style.setProperty("--symmetry-source-color",selectedPart.color);
      if(guide?.section&&!State.explode){
        const reflectionColor=getComputedStyle(builder).getPropertyValue("--symmetry-reflection-color").trim();
        mesh=root.VZ.studio.symmetryMesh(mesh,selectedPart,guide.operation,reflectionColor);
      }
    }
    const engine = document.getElementById("studio-geometry-engine");
    const label = mesh.webVspParts.length ? "Крылья · WebVSP" : "";
    if (engine.textContent !== label) engine.textContent = label;
    const g = C.wingGeometry(m);

    const views = {
      iso: { yaw: builderIsoYaw, pitch: .68 },
      top: { yaw: 0, pitch: Math.PI / 2 - 0.001 },
      // An oblique side inspection reveals spanwise structure and individual
      // interplane struts; exact orthographic side projection remains on A3.
      side: { yaw: -Math.PI / 2 + 0.24, pitch: 0.11 },
      front: { yaw: 0, pitch: 0.001 }
    };
    const base = views[State.viewMode || "iso"] || views.iso;
    const edgeZoom=root.VZ.studioParts.edgeZoom()??root.VZ.studioSolid.edgePreviewZoom();
    const edgePoints=edgeZoom===null?[]:root.VZ.studioSolid.edgeFocus();
    const closeup=edgePoints.length>0;
    builder.classList.toggle("inspecting-edge",closeup);
    const pairCloseup=closeup&&guide?.operation.keep==="both"&&W<550;
    const margin=pairCloseup?2:workbench&&closeup?(W<550?(symmetry?(W<=360?1.78:1.56):1.36):1.43):closeup?(W<550?2.2:1.65):1.16;
    const fitted = R3.fitCamera(closeup?{verts:edgePoints}:mesh, base.yaw + (State.userYaw || 0), base.pitch + (State.userPitch || 0), W, H, 22, margin);
    const zoomed=frame=>({...frame,dist:Math.max(frame.dist*edgeZoom,.023+Math.hypot(...Object.values(frame.bounds.size))/2)});
    let cam = closeup?zoomed(fitted):
      root.VZ.studioParts.camera() || { ...fitted, dist: fitted.dist * State.view.dist };
    const initial=workbench&&closeup&&solid.takeInitialView();
    if(initial){
      const candidateCamera=zoomed(R3.fitCamera({verts:edgePoints},edgeIsoYaw,views.iso.pitch,W,H,22,margin));
      if(root.VZ.studio.edgeReadable(initial,mesh,candidateCamera,W,H)){
        setBuilderView("iso",edgeIsoYaw-builderIsoYaw);cam=candidateCamera;
      }
    }

    ctx.clearRect(0, 0, W, H);
    document.getElementById("builder-bg").classList.toggle("plain",!State.grid);
    const hi = root.VZ.studioParts.placingId()?"custom-"+root.VZ.studioParts.placingId():
      (["wing","wingL","wingR","upperWing","upperWingL","upperWingR","htail","vtail","gear"].includes(State.selection)||State.selection?.startsWith("custom-")) ? State.selection
        : State.selection === "prop" ? "prop" : State.selection === "fuselage" ? "fuse" : null;
    const visible=root.VZ.studio.renderModel(ctx,mesh,cam,W,H,{studio:true,highlight:symmetry||fragmentIds?null:hi,accent:m.skin.accent,skin:m.skin.id});
    root.VZ.studio.frame(ctx,mesh,cam,W,H,m,g,visible);
    if(!isolated){
      root.VZ.gearUI.drawWebs(ctx,cam,W,H,m);
      root.VZ.gearUI.drawSockets(ctx,cam,W,H,m);
      tail.draw(ctx,cam,W,H,m);
      ailerons.draw(ctx,cam,W,H,m);
      root.VZ.equipmentUI.drawPlacement(ctx,cam,W,H,m);
      root.VZ.wiringUI.draw(ctx,cam,W,H,m,State.selection);
    }
    if(!root.VZ.studio.groupActive())root.VZ.studioParts.frame(ctx,cam,W,H,m);
    if(!isolated&&!workbench)root.VZ.wingShaper?.draw3DWingHandles?.(ctx,cam,W,H,m);
    root.VZ.studio.edgeFrame(ctx);
    root.VZ.studio.planeFrame(ctx,guide);
  }

  function setBuilderView(mode,userYaw=0,userPitch=0){
    Object.assign(State,{viewMode:mode,userYaw,userPitch});
    for(const button of document.querySelectorAll("[data-view]"))
      button.setAttribute("aria-pressed",String(button.dataset.view===mode));
  }
  function zoomBuilder(factor){
    if(!root.VZ.studioParts.zoomEdge(factor)&&!root.VZ.studioSolid.zoomEdge(factor))
      State.view.dist=Math.max(.6,Math.min(4,State.view.dist*factor));
  }

  /* ---- орбита мышью ---- */
  function wireBuilderStage() {
    const cv = document.getElementById("builder-canvas");
    if (!cv || cv.dataset.wired) return;
    cv.dataset.wired = "1";
    const edgeCamera=document.getElementById("studio-edge-camera");
    for(const button of edgeCamera.querySelectorAll("[data-edge-zoom]"))button.onclick=()=>{
      if(root.VZ.studioSolid.zoomEdge(Number(button.dataset.edgeZoom)))drawBuilder();
    };
    edgeCamera.querySelector("[data-solid-edge-context]").onclick=()=>{
      root.VZ.studioSolid.toggleEdgeContext();drawBuilder();
    };
    document.getElementById("scr-builder").addEventListener("keydown",event=>{
      if(event.key!=="Escape"||event.defaultPrevented||!root.VZ.studioSolid.isWorkbench())return;
      event.preventDefault();document.querySelector("[data-solid-cancel]")?.click();
    });
    document.getElementById("studio-assembly-cancel").onclick=()=>{
      cancelAssembly();
      if(State.screen==="draw")root.VZ.draw.cancelApply();
      else {renderTree();renderInspector();drawBuilder();}
    };
    cv.addEventListener("dragover",e=>{
      if(!e.dataTransfer.types.includes("application/x-vzlet-part"))return;
      e.preventDefault();e.dataTransfer.dropEffect="copy";cv.classList.add("accept-part");
    });
    cv.addEventListener("dragleave",()=>cv.classList.remove("accept-part"));
    cv.addEventListener("drop",e=>{
      cv.classList.remove("accept-part");
      const p=assemblyParts.find(q=>q.id===e.dataTransfer.getData("application/x-vzlet-part"));
      if(!p)return;e.preventDefault();fitPart(p,true);
    });
    const explode=document.getElementById("explode-toggle");
    if(explode)explode.onclick=()=>{
      State.explode=State.explode?0:1;
      explode.setAttribute("aria-pressed",String(!!State.explode));
      explode.title=State.explode?"Свести узлы":"Разнести узлы";
      explode.setAttribute("aria-label",explode.title);
      drawBuilder();
    };
    const pbrToggle = document.getElementById("builder-pbr-toggle");
    if (pbrToggle && !pbrToggle.dataset.wired) {
      pbrToggle.dataset.wired = "1";
      pbrToggle.addEventListener("click", () => {
        State.builderPbr = !State.builderPbr;
        pbrToggle.setAttribute("aria-pressed", String(!!State.builderPbr));
        drawBuilder();
      });
    }
    let pointer=null, moved=false, lx=0, ly=0;
    cv.addEventListener("pointerdown", (e) => {
      if(root.VZ.studioBlender?.handlePointerDown?.(e,cv))return;
      if(pointer!==null||e.button!==0)return;pointer=e.pointerId;moved=false;lx=e.clientX;ly=e.clientY;
      if(!root.VZ.studio.groupActive()&&!root.VZ.studioParts.isPickingSupport()&&!root.VZ.studioSolid.isWorkbench())
        root.VZ.studioParts.beginDirectMove(e.clientX,e.clientY,e.pointerType);
      cv.setPointerCapture(pointer);
    });
    cv.addEventListener("pointermove", (e) => {
      if(root.VZ.studioBlender?.handlePointerMove?.(e))return;
      if(root.VZ.studioParts.isPlacing()){root.VZ.studioParts.movePlacement(e.clientX,e.clientY);return;}
      if(root.VZ.studioParts.isMoving()){root.VZ.studioParts.moveDirect(e.clientX,e.clientY);return;}
      if (pointer!==e.pointerId) return;
      const dx = e.clientX - lx, dy = e.clientY - ly;
      if (!moved && Math.hypot(dx,dy)<4) return;
      moved=true;
      cv.dataset.dragging="1";
      lx = e.clientX; ly = e.clientY;
      State.userYaw = (State.userYaw || 0) + dx * 0.008;
      State.userPitch = Math.max(-1.4, Math.min(1.4, (State.userPitch || 0) + dy * 0.006));
      drawBuilder();
    });
    cv.addEventListener("pointerup", (e) => {
      delete cv.dataset.dragging;
      if(root.VZ.studioBlender?.handlePointerUp?.(e,cv))return;
      if(pointer!==e.pointerId)return;pointer=null;
      if(root.VZ.studioParts.isPlacing()){root.VZ.studioParts.commitPlacement(e.clientX,e.clientY);return;}
      if(root.VZ.studioParts.isMoving()){root.VZ.studioParts.finishDirectMove();return;}
      if(!moved){
        const b=cv.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;
        if(root.VZ.studioParts.isPickingSupport())root.VZ.studioParts.pickSupport(x,y,e.pointerType);
        else if(!root.VZ.studioSolid.isWorkbench())selectBuilderPart(root.VZ.studio.pick(x,y));
      }
    });
    cv.addEventListener("lostpointercapture",()=>{delete cv.dataset.dragging;pointer=null;if(root.VZ.studioParts.isMoving())root.VZ.studioParts.finishDirectMove(true);});
    cv.addEventListener("pointercancel",()=>{delete cv.dataset.dragging;pointer=null;if(root.VZ.studioParts.isMoving())root.VZ.studioParts.finishDirectMove(true);});
    cv.addEventListener("wheel", (e) => {
      e.preventDefault();
      const scale=1+Math.sign(e.deltaY)*.1;
      zoomBuilder(scale);
      drawBuilder();
    }, { passive: false });

    document.querySelectorAll("[data-view]").forEach((b) => {
      b.addEventListener("click", () => {
        const solid=root.VZ.studioSolid;
        const offset=b.dataset.view==="iso"&&solid.isWorkbench()?edgeIsoYaw-builderIsoYaw:0;
        setBuilderView(b.dataset.view,offset+(b.dataset.view==="iso"&&solid.isPlaneOperation()?Math.PI:0));
        drawBuilder();
      });
    });

    const gt = document.getElementById("grid-toggle");
    if (gt) gt.addEventListener("click", () => {
      State.grid = !State.grid;
      gt.setAttribute("aria-pressed", String(State.grid));
      drawBuilder();
    });
  }

  function renderDrawingStats() {
    const host = document.getElementById("dr-stats");
    if (!host) return;
    const m = State.model;
    const g = C.wingGeometry(m);
    const upper=m.upperWing?.installed&&C.upperWingGeometry?C.upperWingGeometry(m):null;
    const mp = C.massProps(m);
    const lateral=R3.lateralDimension(m,g,upper);
    const area=g.installedArea+(upper?.installedArea||0);
    host.innerHTML =
      stat(lateral.isWingSpan?"Размах крыла":"Габарит по Y", lateral.valueM===null?"—":F.mm(lateral.valueM)+" мм") +
      stat(upper?"Хорда корня · нижнее":"Хорда корня", g.installedArea ? F.mm(g.rootChord) + " мм" : "—") +
      (m.wing.spanSections?stat("Концевые хорды · Л / П",["left","right"].map(side=>{
        const tip=C.spanSection(m.wing,g,side,1);return tip?F.mm(tip.chord)+" мм":"—";
      }).join(" / ")):stat(upper?"Хорда конца · нижнее":"Хорда конца",g.installedArea?F.mm(g.tipChord)+" мм":"—")) +
      stat("Площадь крыльев", area>0?F.d3(area)+" м²":"—") +
      stat("Масса", F.int(mp.total * 1000) + " г") +
      stat("ЦМ от носа", F.mm(mp.cgX) + " мм");
  }

  /* ================= ОБЩЕЕ ================= */
  function renderAll() {
    if (State.screen === "lab") root.VZ.tools.refreshLab();
    if (State.screen === "hangar") renderHangar();
    if (State.screen === "home" && root.VZ.home) root.VZ.home.init();
    if (State.screen === "builder") { renderTree(); renderInspector(); drawBuilder(); }
  }

  function boot() {
    load();
    if(!State.unlockAll&&State.grade===5)State.editor="assembly";
    const retry = document.getElementById("savechip");
    if (retry) {
      const activate = () => { if (retry.dataset.state === "error") save(); };
      retry.onclick = activate;
      retry.addEventListener("keydown", e => { if (["Enter"," "].includes(e.key) && retry.dataset.state === "error") { e.preventDefault(); activate(); } });
    }
    const flush = () => { if (State.dirty) { clearTimeout(saveTimer); save(); } };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
    root.VZ.lucide.hydrate(document);
    buildTabs();
    applyGrade();
    wireBuilderStage();
    const inspectorSkip = document.getElementById("builder-inspector-skip");
    inspectorSkip.addEventListener("click", focusBuilderInspector);

    document.addEventListener("click", (e) => {
      const t = e.target.closest("[data-go]");
      if (!t) return;
      e.preventDefault();
      go(t.dataset.go, t.hasAttribute("data-field-project"));
      if (t.dataset.go === "builder" && e.detail === 0) inspectorSkip.focus();
    });

    const nameInput = document.getElementById("proj-name");
    if (nameInput) nameInput.addEventListener("input", () => {
      State.model.name = nameInput.value || "Без названия";
      const ht = document.getElementById("hangar-title");
      if (ht) ht.textContent = State.model.name;
      touch();
    });

    const sv = document.getElementById("btn-save-variant");
    if (sv) sv.addEventListener("click", () => {
      const previous = State.versions;
      const n = previous.length + 1;
      State.versions = [...previous, { label: "Вариант " + String.fromCharCode(64 + Math.min(n, 26)), model: JSON.parse(JSON.stringify(State.model)) }];
      if (!save()) {
        State.versions = previous;
        toast("Не удалось сохранить вариант. Проверьте доступ к локальному хранилищу.");
        return;
      }
      renderVersions();
      toast("Вариант сохранён");
    });

    const ex = document.getElementById("btn-export");
    if (ex) ex.addEventListener("click", exportProject);

    const im = document.getElementById("btn-import");
    const fi = document.getElementById("file-import");
    if (im && fi) {
      im.addEventListener("click", () => fi.click());
      fi.addEventListener("change", () => {
        const f = fi.files && fi.files[0];
        if (!f) return;
        fi.value = "";
        if (f.size > 16 * 1024 * 1024) { toast("Пакет больше 16 МБ."); return; }
        const r = new FileReader();
        r.onerror = () => toast("Не удалось прочитать файл.");
        r.onload = async () => {
          try {
            const p = JSON.parse(String(r.result));
            if (p && (Object.hasOwn(p, "format") || Object.hasOwn(p, "entries"))) {
              await root.VZ.platform.importProject(p);
              return;
            }
            if (!p?.wing || !p.fuselage) throw new Error("нет полей модели");
            State.model = C.readModel(p);
            touch(); renderAll(); toast("Проект загружен");
          } catch (err) {
            toast("Файл не подходит: " + err.message);
          }
        };
        r.readAsText(f);
      });
    }

    // иконки быстрых карточек
    const qi = { "qi-1": "builder", "qi-2": "breakdown", "qi-3": "lessons" };
    Object.entries(qi).forEach(([id, ic]) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = icon(ic, 15);
    });

    window.addEventListener("resize", () => {
      if (State.screen === "lab") root.VZ.tools.refreshLab();
      if (State.screen === "builder") drawBuilder();
      if (State.screen === "hangar") { drawHangar3D(); root.VZ.aircraft.hangar(); }
      if (State.screen === "aircraft") root.VZ.aircraft.draw();
    });

    window.addEventListener("hashchange", () => {
      const target=location.hash.slice(1);
      if(target!==State.screen && SCREENS.some(screen=>screen.id===target))go(target);
    });

    // Стартовый экран: явная переменная (для проверок/встраивания) или hash.
    const initial = (typeof window.__VZ_SCREEN__ === "string" && window.__VZ_SCREEN__) || location.hash.slice(1);
    const entry = new URL(location.href);
    const linkedLesson = initial === "lessons" && root.VZ.curriculum.find(entry.searchParams.get("lesson"));
    if (linkedLesson) {
      entry.searchParams.delete("lesson");
      try { history.replaceState(history.state, "", entry.href); } catch {}
      root.VZ.lessons.open(linkedLesson.id);
    } else {
      go(SCREENS.some((s2) => s2.id === initial) ? initial : "home");
    }
    setSaveState("saved", "сохранено");
  }

  /* Общие элементы оформления: ячейка HUD и цвет по доле скорости.
     Раньше они были замкнуты внутри трубы, а «Что если» и «Занятия»
     обращались к ним как к глобальным — переход на эти экраны падал
     с ReferenceError: hudCell / speedColor is not defined. */
  function hudCell(v, label) {
    return '<div class="hudcell"><b>' + v + "</b><span>" + label + "</span></div>";
  }
  function speedColor(t) {
    const stops = [[27, 79, 156], [46, 139, 192], [56, 189, 248], [163, 230, 53], [250, 204, 21], [232, 120, 50]];
    const x = Math.max(0, Math.min(1, t)) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(x));
    const f = x - i;
    const c = stops[i].map((v, j) => Math.round(v + (stops[i + 1][j] - v) * f));
    return "rgb(" + c.join(",") + ")";
  }

  root.VZ.ui = {
    State, go, setLevel, setGrade, setUnlockAll, toast, fitCanvas, icon, stat, slider, toggle, touch, save, commitRevision, applyAssembly, cancelAssembly, exportProject,
    presets: PRESETS, screens: SCREENS,
    hudCell, speedColor,
    renderAll, drawBuilder, setBuilderView, edgeIsoOffset:()=>edgeIsoYaw-builderIsoYaw, zoomBuilder, renderTree, renderInspector, renderHangar, selectBuilderPart, F, U, C, P, R3
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})(typeof globalThis !== "undefined" ? globalThis : this);
