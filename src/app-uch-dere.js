(function (root) {
  "use strict";
  const VZ = root.VZ;
  const C = VZ.core;
  const P = VZ.physics;
  const physics = VZ.uchDerePhysics;
  const id = (name) => document.getElementById("field-" + name);
  const storage = { score: "vzlet_lab_uch_dere_scores", reference: "vzlet_lab_uch_dere_reference" };
  const instructions = {
    roll: "Добавьте тягу для разбега. Нажмите W, чтобы поднять нос.",
    hand: "Бросок с высоты 1,65 м со скоростью 10 м/с относительно воздуха.",
    air: "Модель начнёт полёт на заданной высоте со скоростью 10 м/с.",
    range: "Турнир планёров. Удержите модель в воздухе и мягко посадите как можно дальше от старта.",
    landing: "Посадите модель как можно ближе к жёлтому кругу. Жёсткое касание не засчитывается."
  };
  const keyboard = {
    KeyW: "pitchUp", ArrowUp: "pitchUp", KeyS: "pitchDown", ArrowDown: "pitchDown",
    KeyA: "rollLeft", ArrowLeft: "rollLeft", KeyD: "rollRight", ArrowRight: "rollRight",
    KeyQ: "yawLeft", KeyE: "yawRight", ShiftLeft: "power", ShiftRight: "power"
  };
  const neutralControls = {pitch: 0, roll: 0, yaw: 0, throttle: 0};
  const referenceLabel = "Снимок из конструктора";
  let view;
  let loading;
  let ground;
  let run;
  let active = false;
  let entered = false;
  let wired = false;
  let currentMapId = "airfield";
  let school86Data = null;
  let lastGhost = null;
  let camera = "meadow";
  let comparisonCamera = false;
  const keys = new Set();
  const freeKeys = new Set();
  let currentQuality = (typeof window !== "undefined" && window.innerWidth < 640) ? "medium" : "high";
  let currentWeatherPreset = "clear";
  let selectedLandmark = null;
  let pointerDownXY = null;
  let walkMode = false;
  let controller;
  let manualThrottle = 0;
  let padThrottle = null;
  let touchKeys = new Map();
  let raf = 0;
  let last = 0;
  let remainder = 0;
  let hudAt = 0;
  let runMode = "free";
  let settings;
  let runWeather;
  let renderedAt = 0;
  let dirty = true;
  let reference;
  let scores = {};
  let projectModel;
  let versions = [];
  let tunnelPair, pendingTunnelPair;
  let recording;
  let records = [];
  let playback;
  let playing = false;
  let replaySeconds = 0;
  let recentWheelContact;
  let jamChoice, jamAxes=[];
  const recordKey = "vzlet_lab_uch_dere_last_recordings";

  function readStorage(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }

  function saveStorage(key, data) {
    try { localStorage.setItem(key, JSON.stringify(data)); }
    catch { /* Полёт и результат этой сессии доступны при заполненном хранилище. */ }
  }

  function chooseModel(choice) {
    if (choice === "project") return structuredClone(projectModel);
    if (choice === "control-lab") return VZ.fieldControlModel.make();
    if (choice === "tunnel-a" && tunnelPair) return structuredClone(tunnelPair.modelA);
    if (choice === "tunnel-b" && tunnelPair) return structuredClone(tunnelPair.model);
    if (choice.startsWith("version-")) return structuredClone(versions[Number(choice.slice(8))].model);
    if (choice === "reference" && reference) return structuredClone(reference);
    if (choice === "long") return VZ.ui.presets.find((preset) => preset.id === "long").make();
    if (choice === "glider") return C.defaultModel();
    const m = VZ.ui.presets.find((preset) => preset.id === "motor").make();
    m.name = "Учебный мотопланер";
    m.gear.installed = true;
    m.prop.maxThrust = 1.26;
    m.skin.id = "foam";
    m.skin.color = "#f2f0e5";
    m.skin.accent = "#236aa9";
    return m;
  }

  function loadProjectModels() {
    projectModel = structuredClone(VZ.ui.State.model);
    jamChoice=undefined;
    versions = structuredClone(VZ.ui.State.versions);
    id("model").querySelector('option[value="project"]').textContent = "Текущая сборка · " + projectModel.name;
    for (const select of [id("model"), id("model-b")]) {
      const previous = select.value;
      for(const group of select.querySelectorAll("optgroup"))group.remove();
      if(tunnelPair){
        const group=document.createElement("optgroup");group.label="Из сравнения в трубе";
        group.append(new Option(tunnelPair.modelA.name,"tunnel-a"),new Option(tunnelPair.model.name,"tunnel-b"));
        select.append(group);
        select.value=select===id("model")?"tunnel-a":"tunnel-b";
      }
      if (versions.length) {
        const group = document.createElement("optgroup");
        group.label = "Сохранённые версии";
        versions.forEach((v, index) => group.append(new Option(v.label + " · " + v.model.name, "version-" + index)));
        select.append(group);
      }
      if(!tunnelPair){
        if (select === id("model")) select.value = "project";
        else if ([...select.options].some(option => option.value === previous)) select.value = previous;
      }
    }
  }

  function syncJam(model,free){
    const choice=id("model").value,axis=id("jam-axis"),time=id("jam-time");
    if(choice!==jamChoice){
      const selected=axis.value;
      jamChoice=choice;jamAxes=physics.availableJams(model);
      axis.replaceChildren(...jamAxes.map(name=>new Option(physics.jamNames[name],name)));
      if(jamAxes.includes(selected))axis.value=selected;
    }
    const available=free&&jamAxes.length>0;
    id("jam-controls").hidden=!available;
    const note=id("jam-note");
    note.hidden=available;
    note.textContent=!free?"Опыт доступен в свободном полёте.":"Для опыта нужен подключённый рулевой привод.";
    id("jam-demo").hidden=!free||available||active;
    id("jam-time-out").textContent=C.F.d1(+time.value)+" с";
    for(const name of ["axis","time","manual","compare"])id("jam-"+name).disabled=active||!available||!view;
    return available?{model:physics.jamModel,axis:axis.value,tick:Math.round(time.valueAsNumber/physics.stepSeconds)}:null;
  }

  function syncThrustLoss(model,free){
    const available=free&&physics.canLoseThrust(model),time=id("thrust-time");
    id("thrust-controls").hidden=!available;
    const note=id("thrust-note");
    note.hidden=available;
    note.textContent=free?"Для опыта нужен мотор с подключённым питанием.":"Опыт доступен в свободном полёте.";
    id("thrust-demo").hidden=!free||available||active;
    id("thrust-time-out").textContent=C.F.d1(time.valueAsNumber)+" с";
    for(const name of ["remaining","time","manual","compare"])id("thrust-"+name).disabled=active||!available||!view;
    return available?{model:physics.thrustLossModel,delayTicks:Math.round(time.valueAsNumber/physics.stepSeconds),
      remaining:Number(id("thrust-remaining").value)}:null;
  }

  function syncSettings() {
    const model = active ? run.model : chooseModel(id("model").value);
    const drive=model.prop.installed&&model.prop.passportId&&VZ.drivePassports.get(model.prop.passportId);
    const driveNote=id("drive-note");
    driveNote.hidden=!drive;
    driveNote.textContent=drive?VZ.drivePassports.label(drive)+" · статическая тяга по таблице производителя.":"";
    const mode = id("mode").value;
    const free = mode === "free";
    const detailed=VZ.gearAssembly.active(model);
    const gear=detailed?(active?run.wheelSetup:VZ.gearAssembly.inspect(model,C.massProps(model))):null;
    const roll=model.prop.installed&&(gear?gear.roll:model.gear.installed);
    const gearNote=id("gear-note");
    gearNote.hidden=!detailed;
    gearNote.textContent=!gear?"":!gear.roll?"Разбег недоступен. "+gear.issues[0].text:
      !model.prop.installed?"Для старта с полосы установите мотор.":"Три опоры. Контакт учитывает геометрию шасси и планера. Опоры жёсткие.";
    const weather = { speed: +id("wind").value, bearing: +id("bearing").value, gust: +id("gust").value };
    const hour = +id("light").value;
    const altitude = +id("altitude").value;
    id("start").options[0].disabled = !roll;
    if (!free) id("start").value = "air";
    if (free && !roll && id("start").value === "roll") id("start").value = "hand";
    const start = id("start").value;
    id("start").disabled = !free || active;
    if (id("map-select")) id("map-select").disabled = active;
    id("model").disabled = active;
    id("mode").disabled = active;
    id("altitude-row").hidden = start !== "air" || !free;
    for (const control of ["wind", "bearing", "gust"]) id(control).disabled = !free;
    id("altitude").disabled = active;
    const fixedWeather = free ? weather : physics.courseWeather;
    id("wind-out").textContent = C.F.d1(fixedWeather.speed) + " м/с";
    id("bearing-out").textContent = fixedWeather.bearing + "°";
    id("gust-out").textContent = C.F.d1(fixedWeather.gust) + " м/с";
    id("altitude-out").textContent = altitude + " м";
    id("light-out").textContent = String(Math.floor(hour)).padStart(2, "0") + ":" + String(Math.round(hour % 1 * 60)).padStart(2, "0");
    settings = { mode, start, altitude, hour, weather: fixedWeather, shadows: id("detail").checked,
      flightIssue: P.flightIssue(model),
      powered: mode !== "range" && physics.canLoseThrust(model),
      jam:syncJam(model,free), thrustLoss:syncThrustLoss(model,free) };
    syncThrottle();
    id("launch").disabled = active || !view || !!settings.flightIssue;
    id("reset").disabled = !view;
    id("compare-run").disabled = active || !view || !!settings.flightIssue;
    VZ.fieldJsbsim?.sync(id("jsbsim"), model, active);
    dirty = true;
  }

  function updateReference() {
    const option = id("model-b").querySelector('option[value="reference"]');
    option.disabled = !reference;
    option.textContent = reference ? "Снимок · " + reference.name : referenceLabel;
  }

  function renderScores() {
    const mode = settings.mode;
    id("leaderboard").hidden = mode === "free";
    const panel = id("scores");
    panel.replaceChildren();
    if (mode === "free") return;
    for (const record of scores[mode] || []) {
      const item = document.createElement("li");
      item.textContent = record.name + " · " + C.F.d1(record.value) + (mode === "landing" ? " м до цели" : " м");
      panel.append(item);
    }
    if (!panel.children.length) {
      const item = document.createElement("li");
      item.textContent = "Пока нет зачётных полётов.";
      panel.append(item);
    }
  }

  function recordScore() {
    if (runMode === "free" || run.result !== "landed") return;
    const value = runMode === "range" ? run.touchdown.range : run.touchdown.error;
    const ranking = scores[runMode] || [];
    ranking.push({ name: run.model.name, value });
    ranking.sort((a, b) => runMode === "landing" ? a.value - b.value : b.value - a.value);
    scores[runMode] = ranking.slice(0, 5);
    saveStorage(storage.score, scores);
    renderScores();
  }

  function setStatus(message) {
    const node = id("status");
    if (node.textContent !== message) node.textContent = message;
  }

  function readyMessage() {
    if (settings.flightIssue) { setStatus(settings.flightIssue); return; }
    const msg = instructions[settings.mode === "free" ? settings.start : settings.mode];
    setStatus(msg + " W/S — тангаж, A/D — крен, Q/E — руль направления." + throttleHint());
  }

  function throttleHint() {
    return settings.powered ? " Газ — ползунок или = / −, Shift — полный газ." : "";
  }

  function inputBlocked() {
    return !entered || document.hidden || !document.hasFocus() || !!document.querySelector("dialog[open]");
  }

  function canPower() {
    return active && settings.powered && run.phase !== "braking";
  }

  function syncThrottle(blocked = inputBlocked()) {
    const slider = id("throttle"), wrap = id("throttle-control");
    const hidden = !entered || !settings?.powered || !!playback;
    if (wrap.hidden !== hidden) wrap.hidden = hidden;
    const disabled = !canPower() || blocked || padThrottle !== null;
    if (slider.disabled !== disabled) slider.disabled = disabled;
    const value = canPower() && !blocked ? (padThrottle === null ? manualThrottle : Math.round(padThrottle * 100)) : 0;
    const label = value + " %";
    if (slider.valueAsNumber !== value) slider.value = value;
    if (slider.getAttribute("aria-valuetext") !== label) slider.setAttribute("aria-valuetext", label);
    if (id("throttle-value").value !== label) id("throttle-value").value = label;
  }

  function clearKeys() {
    manualThrottle = 0;
    padThrottle = null;
    keys.clear();
    freeKeys.clear();
    touchKeys.clear();
    document.querySelectorAll("[data-field-key][data-held]").forEach((button) => button.removeAttribute("data-held"));
  }

  function suspendInput() {
    clearKeys();
    controller?.suspend();
    if (wired) syncThrottle(true);
  }

  function selectCamera(mode) {
    comparisonCamera=false;
    camera = mode;
    id("stage").dataset.camera=mode;
    id("map-controls").hidden=mode!=="overview";
    const freeBar = id("free-bar");
    if (freeBar) freeBar.hidden = mode !== "free";
    document.querySelectorAll("[data-field-camera]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.fieldCamera === mode));
    });
    const more = id("camera-more");
    const active = more?.querySelector('button[aria-pressed="true"]:not([hidden])');
    const summary = more?.querySelector("summary");
    if (summary) {
      summary.textContent = active?.textContent || "Камеры";
      summary.setAttribute("aria-label", active ? "Камеры, текущая: " + active.textContent : "Другие камеры");
    }
    dirty = true;
  }

  function clearComparison() {
    for(const name of ["comparison","jam-result","thrust-result"]){id(name).hidden=true;id(name).replaceChildren();}
    if (view) view.tracks([]);
  }

  function selectedRecord() {
    return records[id("record-select").selectedIndex];
  }

  function syncWheelSeek(record) {
    const index = record?.frames.findIndex(frame => frame.wheelRock) ?? -1;
    const button = id("wheel-seek");
    button.hidden = index < 0;
    button.value = index;
  }

  function recordList() {
    id("record-select").replaceChildren(...records.map((r, i) => new Option(r.label || r.model.name, String(i))));
    id("record-tools").hidden = !records.length || active;
    id("stop-record").hidden = !active;
    id("open-record").disabled = active;
    syncWheelSeek(records[0]);
    if (records.length) {
      id("seek").max = records[0].frames.length - 1;
      id("seek").value = 0;
      id("seek-time").textContent = "0 / " + C.F.d1(records[0].frames.at(-1).t) + " с";
    }
  }

  function keepRecords(items) {
    records = items;
    recordList();
    let message = "Запись готова. Выберите время для просмотра.";
    try { localStorage.setItem(recordKey, JSON.stringify(records)); }
    catch { message = "Запись доступна до закрытия страницы. Скачайте JSON, чтобы сохранить её."; }
    id("record-status").textContent = message;
  }

  function stopReplay() {
    playing = false;
    playback = null;
    id("replay").textContent = "Воспроизвести";
  }

  function detectRecordMap(record) {
    if (record?.mapId === "airfield" || record?.terrain === "airfield-surface/1") return "airfield";
    if (record?.mapId === "school86" || record?.terrain === "school86-surface/1") return "school86";
    return "classic";
  }

  function validateFieldRecording(record) {
    if (record?.terrain === "school86-surface/1" || record?.terrain === "airfield-surface/1") {
      const targetMap = detectRecordMap(record);
      const checked = physics.validateRecording({ ...record, terrain: "uch-dere-surface/3" });
      return { ...record, model: checked.model, terrain: record.terrain, mapId: targetMap };
    }
    return physics.validateRecording(record);
  }

  function fieldMap() {
    if (!school86Data) {
      const data = id("school86");
      if (data) school86Data = JSON.parse(data.textContent);
    }
    return school86Data;
  }

  function hasSchool86() {
    return !!VZ.fieldSchool86 && !!fieldMap()?.school;
  }

  function hasAirfield() {
    return !!VZ.fieldAirfield && !!fieldMap();
  }

  function mapAvailable(mapId) {
    if (mapId === "airfield") return hasAirfield();
    if (mapId === "school86") return hasSchool86();
    return mapId === "classic" && !!id("heightfield") && !!id("glb");
  }

  const unavailableRecording = "Для этой записи нужна карта из исходной редакции полигона.";

  function showInspector(landmark) {
    const box = id("inspector");
    if (!box) return;
    selectedLandmark = landmark || null;
    box.hidden = !landmark;
    if (!landmark) return;
    const badgeLabels = {
      authentic: "Достоверный объект (OSM / фото)",
      reconstructed: "Приблизительная реконструкция (OSM)",
      training: "Учебный объект симулятора",
    };
    id("inspector-title").textContent = landmark.title;
    const badge = id("inspector-badge");
    badge.textContent = badgeLabels[landmark.authenticity] || "Объект сцены";
    badge.dataset.kind = landmark.authenticity || "training";
    id("inspector-desc").textContent = landmark.description || "";
    id("inspector-coords").textContent = landmark.coords || "";
  }

  function syncMapUi() {
    const isSchool86 = currentMapId === "school86";
    const isAirfield = currentMapId === "airfield";
    const isRich = isSchool86 || isAirfield;
    const select = id("map-select");
    if (select && select.value !== currentMapId) select.value = currentMapId;
    const attr = id("map-attribution");
    if (attr) {
      attr.textContent = VZ.sourceProfile
        ? "Данные местности доступны в полном комплекте."
        : isRich ? (school86Data?.meta?.attribution || "Учебная схема")
          : "Архив фотограмметрии и рельефа Copernicus GLO-30";
    }
    const meadowBtn = document.querySelector('[data-field-camera="meadow"]');
    const roadBtn = document.querySelector('[data-field-camera="roadside"]');
    const workoutBtn = document.querySelector('[data-field-camera="workout"]');
    const streetBtn = document.querySelector('[data-field-camera="street"]');
    const towerBtn = document.querySelector('[data-field-camera="tower"]');
    const freeBtn = document.querySelector('[data-field-camera="free"]');
    if (meadowBtn) meadowBtn.textContent = isAirfield ? "На полосе" : isSchool86 ? "На стадионе" : "На поляне";
    if (roadBtn) roadBtn.textContent = isAirfield ? "У ангара" : isSchool86 ? "У школы" : "У дороги";
    if (workoutBtn) workoutBtn.hidden = !isSchool86;
    if (streetBtn) streetBtn.hidden = !isSchool86;
    if (towerBtn) towerBtn.hidden = !isAirfield;
    if (freeBtn) freeBtn.hidden = !isRich;
    if (!isSchool86 && (camera === "workout" || camera === "street")) selectCamera("meadow");
    if (!isAirfield && camera === "tower") selectCamera("meadow");
    if (!isRich && camera === "free") selectCamera("meadow");
    showInspector(null);
    const detailInput = id("detail");
    const detailLabel = detailInput?.closest("label");
    if (detailLabel && detailInput) {
      const textNode = [...detailLabel.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
      if (textNode) {
        textNode.textContent = isRich ? " Тени и эффекты (High / Ultra)" : " Тени на земле";
      }
    }
    const qSelect = id("quality");
    if (qSelect && qSelect.value !== currentQuality) qSelect.value = currentQuality;
    const credits = document.querySelector("#scr-uch-dere .field-credits");
    if (credits) {
      for (const paragraph of credits.querySelectorAll("p")) {
        paragraph.hidden = isRich !== paragraph.classList.contains("field-credits-school86");
      }
    }
  }

  async function seek(index) {
    const record = selectedRecord();
    if (!record || active) return;
    const targetMap = detectRecordMap(record);
    if (!mapAvailable(targetMap)) {
      id("record-status").textContent = unavailableRecording;
      return false;
    }
    if (targetMap !== currentMapId || !ground) {
      await switchMap(targetMap, { forReplay: true });
      if (!ground) return;
    }
    if (playback?.record !== record) {
      if(comparisonCamera){view.tracks([]);selectCamera("chase");}
      playback = {...physics.createRun(record.model,physics.recordGround(record, ground),record.launch.start,record.launch.altitude,record.launch.speed,record.engine,record.contactModel??null,record.sceneryModel??null,undefined,undefined,record.launch.departure,record.wheelModel??null,record.rolloutModel??null),record,clearance:record.clearance};
      syncThrottle();
      view.setup(playback);
      setStatus("Пассивный повтор · " + (record.label || record.model.name));
    }
    const f = record.frames[index];
    playback.state = f;
    playback.phase = f.phase;
    playback.airborne = f.airborne;
    playback.range = f.range;
    playback.info = { speed:f.airspeed, controlLoads:f.loads?.controls, thrust:f.loads?.thrust??0 };
    const inputIndex = record.inputs.findLastIndex(input => input.tick < f.tick);
    playback.commandedThrottle=inputIndex<0?0:record.inputs[inputIndex].controls.throttle;
    id("seek").max = record.frames.length - 1;
    id("seek").value = index;
    id("seek-time").textContent = C.F.d1(f.t) + " / " + C.F.d1(record.frames.at(-1).t) + " с";
    telemetry(performance.now(), true);
    dirty = true;
    return true;
  }

  function endRecording() {
    if (!recording) return;
    physics.finishRecording(recording, run);
    recording.mapId = currentMapId;
    if (run?.trail?.length > 4) {
      lastGhost = { mapId: currentMapId, trail: run.trail.map((p) => ({ x: p.x, y: p.y, z: p.z })) };
    }
    keepRecords([recording]);
    recording = null;
  }

  function configuredLaunch() {
    const {start, mode} = settings;
    const speed = mode === "landing" ? 7 : 10;
    const altitude = mode === "range" ? 18 : mode === "landing" ? 4 : settings.altitude;
    const launch = {start, altitude, speed, mode, limit: mode === "free" ? null : 125};
    const model = chooseModel(id("model").value);
    const flight = physics.createRun(model, ground, start, altitude, speed, undefined, undefined, undefined,
      id("jam-manual").checked ? settings.jam : null, id("thrust-manual").checked ? settings.thrustLoss ?? undefined : undefined,
      physics.meadowDeparture(ground, start, mode, settings.weather));
    return {flight, launch};
  }

  function previewLaunch() {
    run = configuredLaunch().flight;
    view.setup(run);
  }

  function reset() {
    if (!view) return;
    active = false;
    recentWheelContact = null;
    endRecording();
    stopReplay();
    remainder = 0;
    last = 0;
    suspendInput();
    clearComparison();
    syncSettings();
    previewLaunch();
    renderScores();
    readyMessage();
    telemetry(performance.now(), true);
  }

  function launch() {
    if (active || !view) return;
    const issue = P.flightIssue(chooseModel(id("model").value));
    if (issue) { setStatus(issue); return; }
    stopReplay();
    recentWheelContact = null;
    if(comparisonCamera&&camera==="overview")selectCamera("chase");
    syncSettings();
    clearComparison();
    runMode = settings.mode;
    runWeather = settings.weather;
    const configured = configuredLaunch();
    run = configured.flight;
    recording = physics.startRecording(run, configured.launch);
    recording.label = id("model").selectedOptions[0].textContent;
    view.setup(run);
    view.ghostTrail?.(lastGhost && lastGhost.mapId === currentMapId ? lastGhost.trail : null);
    remainder = 0;
    last = 0;
    active = true;
    recordList();
    id("record-status").textContent = "Идёт запись команд, ветра и телеметрии.";
    if (camera === "meadow" || camera === "roadside" || camera === "workout" || camera === "street" || camera === "tower" || camera === "free") selectCamera("chase");
    syncSettings();
    if (run.phase === "roll") setStatus("Разбег. W поднимает нос." + throttleHint());
    else setStatus("В воздухе. W/S — тангаж, A/D — крен, Q/E — руль направления." + throttleHint());
  }

  function controlInput() {
    const blocked = inputBlocked();
    const braking = active && run.phase === "braking";
    const pad = controller.sample(blocked || braking) || {};
    if (blocked || braking) clearKeys();
    const nextPadThrottle = canPower() ? pad.throttle ?? null : null;
    if ((padThrottle === null) !== (nextPadThrottle === null)) {
      manualThrottle = 0;
      keys.delete("ShiftLeft");
      keys.delete("ShiftRight");
      for (const [pointer, command] of touchKeys) {
        if (command === "power") touchKeys.delete(pointer);
      }
      document.querySelector('[data-field-key="power"]')?.removeAttribute("data-held");
    }
    padThrottle = nextPadThrottle;
    syncThrottle(blocked);
    const commands = new Set([...touchKeys.values(), ...Array.from(keys, code => keyboard[code])]);
    const held = (name) => commands.has(name);
    const axis = (name, plus, minus) => held(plus) || held(minus) ?
      Number(held(plus)) - Number(held(minus)) : pad[name] || 0;
    return {
      pitch: axis("pitch", "pitchUp", "pitchDown"),
      roll: axis("roll", "rollRight", "rollLeft"),
      yaw: axis("yaw", "yawRight", "yawLeft"),
      throttle: canPower() && !blocked ? (held("power") ? 1 : padThrottle ?? manualThrottle / 100) : 0
    };
  }

  function wheelName(shown, rock) {
    if (rock.wheel !== "gear") return VZ.fieldAirframe.label(shown.model, rock);
    const {pos, q} = shown.state;
    const local = P.qRotate({x:-q.x, y:-q.y, z:-q.z, w:q.w}, P.sub(rock.point, pos));
    const y = local.y + shown.mass.cgY;
    const stockMainWheelOffset = .11 * shown.model.wing.span;
    if (Math.abs(y) < stockMainWheelOffset / 2) return "Носовое колесо";
    return y < 0 ? "Левое колесо" : "Правое колесо";
  }

  function wheelTelemetry(shown, rock, now) {
    const recent = active && !shown.record && now < recentWheelContact?.until ? recentWheelContact : null;
    const reading = rock ?? recent?.rock;
    const hud = id("wheel-hud");
    hud.hidden = !reading;
    if (!reading) return;
    const name = rock ? wheelName(shown, rock) : recent.name;
    const title = name + (reading.blocked ? " · упор в камень" : " · наезд на камень");
    const state = id("wheel-state");
    if (state.textContent !== title) state.textContent = title;
    const loss = Math.max(0, reading.beforeMps - reading.afterMps);
    const lossText = loss > 0 && loss < .0001 ? "< 0,1 мм/с" :
      loss < .1 ? C.F.d1(loss * 1000) + " мм/с" : C.F.d2(loss) + " м/с";
    const metrics = reading.blocked ? "Остановка · " + C.F.d2(reading.beforeMps) + " → " + C.F.d2(reading.afterMps) + " м/с" :
      "Подъём " + C.F.d1(reading.riseM * 1000) + " мм · потеря " + lossText;
    const output = id("wheel-reading");
    if (output.textContent !== metrics) output.textContent = metrics;
  }

  function telemetry(now, force) {
    if (!force && now - hudAt < 105) return;
    hudAt = now;
    const shown = playback || run;
    const local = shown.ground.at(shown.state.pos.x, shown.state.pos.y);
    const support=shown.airframe?VZ.fieldAirframe.supportAt(shown,shown.state.pos,shown.state.q,true):
      shown.wheelSetup?physics.contactAt(shown,shown.state.pos,shown.state.q):null;
    const alt=Math.max(0,shown.state.pos.z-(support?.height??local+shown.clearance));
    const speed = shown.phase === "roll" && shown.state.t === 0 ? 0 : shown.info.speed;
    id("height").textContent = C.F.d1(alt);
    id("airspeed").textContent = C.F.d1(speed);
    id("range").textContent = C.F.d1(shown.range);
    id("time").textContent = C.F.d1(shown.airborne);
    const output=id("contact");
    const contact=shown.record?shown.state.groundContact:(active||shown.state.t>0?shown.contact:null);
    const part=VZ.fieldAirframe.label(shown.model,contact);
    const rock = shown.record ? shown.state.wheelRock : shown.wheelRock;
    wheelTelemetry(shown, rock, now);
    const result = shown.record ? shown.state.result : shown.result;
    const contactText = rock && result !== "hard" && result !== "obstacle" ? wheelName(shown, rock) + " · камень " + rock.obstacle.id +
      " · X " + C.F.d3(rock.point.x) + " · Y " + C.F.d3(rock.point.y) + " · Z " + C.F.d3(rock.point.z) + " м" :
      contact ? "Контакт · "+part+(contact.obstacle?" / "+VZ.fieldSweep.label(contact.obstacle):"") : "";
    output.hidden = !contactText;
    if (output.textContent !== contactText) output.textContent = contactText;
    const replayName=id("replay-model"),modelLabel=id("model-label");
    replayName.hidden=!shown.record;
    const modelName=shown.record?"В записи · "+shown.model.name:"";
    if(replayName.textContent!==modelName)replayName.textContent=modelName;
    const label=shown.record?"Авиамодель следующего полёта":"Авиамодель";
    if(modelLabel.textContent!==label)modelLabel.textContent=label;
    const linkage=id("linkage"),angles=shown.record?shown.state.linkages:shown.actuation;
    const ailerons=shown.record?shown.state.ailerons:shown.ailerons;
    const jam=shown.record?shown.state.jam:shown.jam;
    const scheduled=shown.record?shown.record.launch.jam:shown.jamSpec;
    const hud=id("jam-hud"),jamText=jam?"Заклинило · "+physics.jamNames[jam.axis]:
      scheduled&&active?"Отказ на "+C.F.d1(scheduled.tick*physics.stepSeconds)+" с":"";
    hud.hidden=!jamText;
    if(hud.textContent!==jamText)hud.textContent=jamText;
    const motor=shown.record?shown.state.thrustLoss:shown.thrustLoss;
    const motorPlan=shown.record?shown.record.launch.thrustLoss:shown.thrustLossSpec;
    const motorHud=id("thrust-hud"),motorText=motor?motor.remaining===0?"Мотор отключён":"Осталось "+C.F.int(motor.remaining*100)+" % тяги":
      motorPlan&&(active||shown.record)?"Отказ через "+C.F.d1(motorPlan.delayTicks*physics.stepSeconds)+" с полёта":"";
    motorHud.hidden=!motorText;
    if(motorHud.textContent!==motorText)motorHud.textContent=motorText;
    const reading=id("thrust-reading"),readingText=motorText?
      "Газ "+C.F.int((shown.commandedThrottle??0)*100)+" % · тяга "+C.F.d2(shown.info.thrust??0)+" Н":"";
    reading.hidden=!readingText;
    if(reading.textContent!==readingText)reading.textContent=readingText;
    linkage.hidden=!ailerons&&!Object.keys(angles??{}).length;
    if(!linkage.hidden){
      const command=value=>" · Команда "+(value>0?"+":"")+C.F.int(value*100)+" %";
      const status=(data,axis)=>data.status==="ready"&&jam?.axis===axis?"jammed":data.status;
      const text=Object.entries(angles??{}).map(([axis,p])=>{
        const force=shown.info.controlLoads?.[axis==="pitch"?"htail":"vtail"]??0;
        const state=status(p,axis),angle=(state==="jammed"?"Заклинило · ":"")+C.F.d1(p.surfaceDeg)+"°";
        return [axis,VZ.tailLinkage.names[axis],(state==="fault"?"Отказ · руль в нейтрали":
          `${angle} · ΔF ${C.F.d2(force)} Н`)+command(p.command),state];
      });
      if(ailerons){
        for(const [side,name,wing] of [["left","Левый элерон","wingL"],["right","Правый элерон","wingR"]]){
          const row=ailerons[side],force=shown.info.controlLoads?.[wing]??0;
          const down=row.surfaceDeg*(side==="left"?-1:1);
          const direction=Math.abs(down)<.05?"":down>0?" вниз":" вверх";
          const state=status(row,"roll"),angle=(state==="jammed"?"Заклинило · ":"")+C.F.d1(Math.abs(down))+"°"+direction;
          text.push([side,name,(state==="fault"?"Отказ · элерон в нейтрали":
            `${angle} · ΔF ${C.F.d2(force)} Н`)+command(ailerons.command),state]);
        }
      }
      for(const [axis,name,value,status] of text){
        let row=linkage.querySelector(`[data-flight-axis="${axis}"]`);
        if(!row){
          row=document.createElement("div");row.dataset.flightAxis=axis;
          const term=document.createElement("dt"),def=document.createElement("dd");term.textContent=name;
          row.append(term,def);linkage.append(row);
        }
        row.dataset.status=status;row.lastElementChild.textContent=value;
      }
      for(const row of [...linkage.children])if(!text.some(([axis])=>axis===row.dataset.flightAxis))row.remove();
    }
    const wiring=id("wiring"),power=shown.record?shown.state.wiring:shown.wiring;
    wiring.hidden=!power;
    if(power){
      const text=!power.battery?"Нет питания регулятора":!power.receiver?"Нет питания приёмника":
        !power.motor?"Мотор не получает управление":"Регулятор и приёмник под питанием";
      if(wiring.textContent!==text)wiring.textContent=text;
      wiring.dataset.status=power.motor?"ready":"fault";
    }
    const wind = playback?.state.wind || physics.windAt(active && runMode !== "free" ? runWeather : settings.weather, active ? run.state.t : now / 1000);
    id("windscreen").textContent = "Ветер · " + C.F.d1(Math.hypot(wind.x, wind.y)) + " м/с";
  }

  function update(dt, controls) {
    remainder += dt;
    const previous = run.phase;
    const weather = runMode === "free" ? settings.weather : runWeather;
    while (remainder >= physics.stepSeconds && !run.result) {
      physics.recordStep(recording, run, controls, weather);
      if (run.phase === "braking" && previous !== "braking" && controls !== neutralControls) {
        suspendInput();
        controls = neutralControls;
      }
      if (run.wheelRock) recentWheelContact = {rock:run.wheelRock, name:wheelName(run, run.wheelRock), until:performance.now()+2000};
      remainder -= physics.stepSeconds;
    }
    if (run.result) {
      active = false;
      suspendInput();
      endRecording();
      syncSettings();
      recordScore();
      const metrics = " Дальность " + C.F.d1(run.touchdown?.range ?? run.range) + " м, высота " + C.F.d1(run.maxAltitude) + " м.";
      const reasons = {
        landed: "Мягкая посадка." + (runMode === "landing" ? " До цели " + C.F.d1(run.touchdown.error) + " м." : ""),
        obstacle: run.obstacleImpact?"Столкновение · "+VZ.fieldSweep.label(run.obstacleImpact.obstacle)+". "+
          "Контактировала деталь «"+VZ.fieldAirframe.label(run.model,run.obstacleImpact)+"». "+
          "Скорость перед ударом "+C.F.d1(run.obstacleImpact.speed)+" м/с.":"Столкновение с препятствием.",
        hard: run.touchdown?"Жёсткое касание"+(run.touchdown.part?" · "+VZ.fieldAirframe.label(run.model,run.touchdown):"")+
          ". Скорость сближения с поверхностью " + C.F.d1(run.touchdown.sink) + " м/с.":"Корпус или винт коснулся полосы.",
        time: "Время турнира истекло.",
        boundary: "Достигнута граница доступной местности."
      };
      setStatus(reasons[run.result] + metrics);
    } else if (previous !== run.phase) {
      if (run.phase === "braking") setStatus("Касание. Модель замедляется на земле.");
      if (run.phase === "air") setStatus("Взлёт выполнен. W/S — тангаж, A/D — крен, Q/E — руль направления.");
    }
  }

  function freeCameraInput() {
    if (active || camera !== "free" || inputBlocked()) return null;
    const h = (code) => freeKeys.has(code);
    const forward = (h("KeyW") || h("ArrowUp") ? 1 : 0) - (h("KeyS") || h("ArrowDown") ? 1 : 0);
    const right = (h("KeyD") || h("ArrowRight") ? 1 : 0) - (h("KeyA") || h("ArrowLeft") ? 1 : 0);
    const up = (h("Space") || h("KeyE") ? 1 : 0) - (h("KeyC") || h("KeyQ") ? 1 : 0);
    return { forward, right, up, boost: h("ShiftLeft") || h("ShiftRight"), walkMode };
  }

  function frame(now) {
    raf = 0;
    if (!entered || !view || !run) return;
    const dt = last ? Math.min(0.2, (now - last) / 1000) : 0;
    last = now;
    const controls = controlInput();
    if (active) update(dt, controls);
    if (playing && playback) {
      replaySeconds += dt;
      const frames = playback.record.frames;
      let next = Number(id("seek").value);
      while (next + 1 < frames.length && frames[next + 1].t <= replaySeconds) next++;
      if (next !== Number(id("seek").value)) seek(next);
      if (next === frames.length - 1) {
        playing = false;
        id("replay").textContent = "Воспроизвести";
      }
    }
    const smoothIdleInterval = 0;
    if (active || dirty || (camera === "free" && freeKeys.size > 0) || now - renderedAt >= smoothIdleInterval) {
      const weather = active && runMode !== "free" ? runWeather : settings.weather;
      const wind = playback?.state.wind || physics.windAt(weather, active ? run.state.t : now / 1000);
      view.draw(playback || run, camera, wind, settings.hour, settings.shadows,
        (playback?.record.launch.mode || settings.mode) === "landing", Boolean((playback||run).info.thrust>0&&(playback||active)),
        { quality: currentQuality, weather: currentWeatherPreset, freeInput: freeCameraInput(), dt });
      const map=view.mapStatus();
      if(map){
        const titles = currentMapId === "airfield"
          ? { survey: "Учебный аэродром · ВПП 13/31", transition: "Долина Уч-Дере", procedural: "Сочи и Чёрное море" }
          : currentMapId === "school86"
            ? { survey: "Школа № 86 · Уч-Дере", transition: "Склоны Уч-Дере", procedural: "Уч-Дере и Чёрное море" }
            : { survey: "Уч-Дере · Сочи", transition: "Переход к расчётному рельефу", procedural: "Расчётный ландшафт" };
        const title = titles[map.region];
        const region=id("world-region");if(region.textContent!==title)region.textContent=title;
        const stage=id("stage");stage.dataset.region=map.region;
        stage.dataset.active=String(active);
        if(map.tiles){stage.dataset.tiles=map.tiles.tiles;stage.dataset.tilesPending=map.tiles.pending;stage.dataset.nearPatches=map.tiles.patches;}
        if(camera==="overview"){
          stage.dataset.mapX=Math.round(map.x);stage.dataset.mapY=Math.round(map.y);
          const value=map.width>=1000?C.F.d1(map.width/1000)+" км":C.F.int(map.width)+" м";
          if(id("map-scale").textContent!==value)id("map-scale").textContent=value;
        }
      }
      const pill = id("perf-pill");
      if (pill && view.perfStats) {
        const ps = view.perfStats();
        const streamTxt = ps.stream?.mode && ps.stream.mode !== "offline" ? " · " + ps.stream.mode.toUpperCase() : "";
        const txt = ps.fps + " FPS · " + ps.quality.toUpperCase() + streamTxt;
        if (pill.textContent !== txt) pill.textContent = txt;
      }
      renderedAt = now;
      dirty = false;
    }
    telemetry(now);
    raf = requestAnimationFrame(frame);
  }

  function drawResults(runs,labels,results=id("comparison")) {
    results.replaceChildren();
    const svgNS = "http://www.w3.org/2000/svg";
    const make = (name, props, content) => {
      const node = document.createElementNS(svgNS, name);
      Object.entries(props).forEach(([key, value]) => node.setAttribute(key, value));
      if (content) node.textContent = content;
      return node;
    };
    const svg = make("svg", { viewBox: "0 0 242 111", class: "field-comparison-map", role: "img", "aria-label": "Высота над точкой старта в зависимости от дальности" });
    const distance = (p, run) => Math.hypot(p.x - run.origin.x, p.y - run.origin.y);
    const xMax = Math.max(10, ...runs.flatMap((r) => r.trail.map((p) => distance(p, r))));
    const yMax = Math.max(2, ...runs.map((r) => r.maxAltitude));
    svg.append(make("path", { d: "M35 12V84H230", fill: "none", stroke: "#8997a0", "stroke-width": 1 }));
    svg.append(make("text", { x: 4, y: 16, fill: "#485963", "font-size": 9 }, C.F.int(yMax) + " м"));
    svg.append(make("text", { x: 230, y: 101, fill: "#485963", "font-size": 9, "text-anchor": "end" }, C.F.int(xMax) + " м"));
    svg.append(make("text", { x: 27, y: 98, fill: "#485963", "font-size": 9 }, "0"));
    const summary = document.createElement("div");
    summary.className = "field-comparison-result";
    for (const [i, r] of runs.entries()) {
      const points = r.trail.map((p) => {
        const x = 35 + distance(p, r) * 194 / xMax;
        const altitude = Math.max(0, p.z - r.groundHeight - r.clearance);
        const y = 84 - altitude * 70 / yMax;
        return x.toFixed(1) + "," + y.toFixed(1);
      }).join(" ");
      svg.append(make("polyline", { points, fill: "none", stroke: i === 0 ? "#1754b8" : "#aa4d00", "stroke-width": 1.9 }));
      const item = document.createElement("div");
      const label = document.createElement("b");
      label.className = i === 0 ? "field-trace-a" : "field-trace-b";
      label.textContent = labels[i];
      item.append(label, "Дальность " + C.F.d1(r.touchdown?.range ?? r.range) + " м · " + C.F.d1(r.airborne) + " с · пик " + C.F.d1(r.maxSpeed) + " м/с");
      summary.append(item);
    }
    results.append(svg, summary);
    results.hidden = false;
  }

  function compare() {
    if (active || !ground) return;
    const a = chooseModel(id("model").value);
    const b = chooseModel(id("model-b").value);
    const labels=["А · "+id("model").selectedOptions[0].textContent,"Б · "+id("model-b").selectedOptions[0].textContent];
    runComparison(a,b,labels);
  }

  function jamComparison(){
    if(active||!ground||!settings.jam)return;
    const model=chooseModel(id("model").value);
    runComparison(model,model,["А · Исправный привод","Б · Заклинивание"],{jam:settings.jam});
  }

  function thrustComparison(){
    if(active||!ground||!settings.thrustLoss)return;
    const model=chooseModel(id("model").value),spec=settings.thrustLoss;
    const label=spec.remaining===0?"Б · Мотор отключён":"Б · "+C.F.int(spec.remaining*100)+" % тяги";
    runComparison(model,model,["А · Исправный мотор",label],{thrustLoss:spec});
  }

  function thrustReadout(pair,target){
    const [a,b]=pair;
    const healthy=new Map(a.frames.map(row=>[row.tick,row]));
    const fault=b.events.find(row=>row.type==="thrust-loss");
    const rowB=fault&&b.frames.findLast(row=>row.thrustLoss&&row.phase==="air"&&healthy.get(row.tick)?.phase==="air");
    if(!rowB){
      const note=document.createElement("p");note.className="hint";
      note.textContent=fault?"После отказа нет общего кадра в воздухе.":"Полёт Б закончился до отказа.";
      target.prepend(note);return;
    }
    const rowA=healthy.get(rowB.tick);
    const deltaHeight=row=>row.pos.z-a.frames[0].pos.z;
    const deltaEnergy=row=>.5*(P.dot(row.vel,row.vel)-P.dot(a.frames[0].vel,a.frames[0].vel))+C.G0*deltaHeight(row);
    const table=document.createElement("table");table.className="field-thrust-measures";
    table.createCaption().textContent="Через "+C.F.d2(rowB.t-fault.tick*physics.stepSeconds)+" с после отказа";
    const headers=table.createTHead().insertRow();
    for(const label of ["Величина","А","Б"]){
      const cell=document.createElement("th");cell.scope="col";cell.textContent=label;headers.append(cell);
    }
    const body=table.createTBody();
    for(const [label,value,digits] of [["Тяга, Н",row=>row.loads.thrust,2],["Воздушная скорость, м/с",row=>row.airspeed,1],
      ["Изменение высоты, м",deltaHeight,1],["Изменение мех. энергии, Дж/кг",deltaEnergy,1]]){
      const row=body.insertRow(),title=document.createElement("th");title.scope="row";title.textContent=label;row.append(title);
      for(const sample of [rowA,rowB])row.insertCell().textContent=(digits===2?C.F.d2:C.F.d1)(value(sample));
    }
    target.prepend(table);
  }

  function runComparison(a,b,labels,{jam,thrustLoss}={}){
    const issue = P.flightIssue(a) || P.flightIssue(b);
    if (issue) { setStatus(issue); return; }
    if (playback) { stopReplay(); view.setup(run); }
    clearComparison();
    const pair = [];
    const remember = record => {
      record.label = labels[pair.length];
      pair.push(record);
    };
    const runs=thrustLoss?physics.thrustComparison(a,ground,settings.weather,settings.altitude,remember,thrustLoss):
      physics.comparison(a,b,ground,settings.weather,settings.altitude,remember,jam);
    keepRecords(pair);
    view.tracks(runs);
    const target=id(jam?"jam-result":thrustLoss?"thrust-result":"comparison");
    drawResults(runs,labels,target);
    if(jam||thrustLoss){
      view.mapFrame(runs);selectCamera("overview");comparisonCamera=true;
      setStatus("Сравнение завершено. Записи полётов А и Б готовы.");
    }
    if(thrustLoss)thrustReadout(pair,target);
    if(jam){
      const note=document.createElement("p");note.className="hint";
      const fixed=pair[1].frames.filter(row=>row.jam),healthy=new Map(pair[0].frames.map(row=>[row.tick,row]));
      const after=fixed.find(row=>row.tick>=jam.tick+48&&healthy.has(row.tick))??fixed.find(row=>healthy.has(row.tick));
      if(after){
        const before=healthy.get(after.tick);
        const shown=f=>jam.axis==="roll"?"левый "+C.F.d1(-f.ailerons.left.surfaceDeg)+"° / правый "+C.F.d1(f.ailerons.right.surfaceDeg)+"°":
          C.F.d1(f.linkages[jam.axis].surfaceDeg)+"°";
        note.textContent="Отклонение на "+C.F.d2(after.t)+" с. А · "+shown(before)+". Б · "+shown(after)+".";
      }else note.textContent=fixed.length?"Нет общего кадра после отказа.":"Полёт Б закончился до отказа.";
      target.prepend(note);
    }
    dirty = true;
  }

  const WEATHER_PRESETS = {
    clear: { wind: 2.0, gust: 0.6, bearing: 295, hour: 15.0 },
    breeze: { wind: 5.0, gust: 1.4, bearing: 225, hour: 15.5 },
    cloudy: { wind: 4.2, gust: 2.2, bearing: 280, hour: 13.0 },
    haze: { wind: 2.5, gust: 0.8, bearing: 310, hour: 16.5 },
    sunset: { wind: 1.8, gust: 0.5, bearing: 250, hour: 18.45 },
    rain: { wind: 6.0, gust: 2.8, bearing: 240, hour: 16.0 },
  };

  function injectMapControls() {
    const panel = document.querySelector("#scr-uch-dere .field-panel");
    const heading = panel?.querySelector(".field-panel-heading");
    if (panel && heading && !id("map-select")) {
      const box = document.createElement("div");
      box.className = "field field-map-picker";
      box.id = "field-map-picker";
      const label = document.createElement("label");
      label.setAttribute("for", "field-map-select");
      label.textContent = "Площадка";
      const select = document.createElement("select");
      select.id = "field-map-select";
      const choices = [
        ["airfield", "Учебный аэродром · схема"],
        ["school86", "Школа № 86 · схема Уч-Дере"],
        ["classic", "Поляна Уч-Дере (архив)"],
      ].filter(([mapId]) => mapAvailable(mapId));
      for (const [mapId, title] of choices) select.add(new Option(title, mapId));
      if (choices.length && !mapAvailable(currentMapId)) currentMapId = choices[0][0];
      select.value = currentMapId;
      const attr = document.createElement("p");
      attr.className = "hint field-map-attribution";
      attr.id = "field-map-attribution";
      box.append(label, select, attr);
      heading.after(box);
      select.addEventListener("change", () => {
        if (active) { select.value = currentMapId; return; }
        switchMap(select.value);
      });
    }

    // Погода и качество графики.
    const config = panel?.querySelector(".field-config");
    if (config && !id("weather-preset")) {
      const wrap = document.createElement("div");
      wrap.className = "field";
      const lbl = document.createElement("label");
      lbl.setAttribute("for", "field-weather-preset");
      lbl.textContent = "Погодные условия";
      const sel = document.createElement("select");
      sel.id = "field-weather-preset";
      sel.append(
        new Option("Ясно · штиль 2 м/с", "clear"),
        new Option("Морской бриз · 5 м/с", "breeze"),
        new Option("Облачно · порывы ветра", "cloudy"),
        new Option("Горная дымка · Сочи", "haze"),
        new Option("Золотой закат", "sunset"),
        new Option("Дождь и низкая облачность", "rain")
      );
      sel.value = currentWeatherPreset;
      wrap.append(lbl, sel);
      config.prepend(wrap);
      sel.addEventListener("change", () => {
        currentWeatherPreset = sel.value;
        const p = WEATHER_PRESETS[currentWeatherPreset];
        if (p) {
          if (!id("wind").disabled) {
            id("wind").value = p.wind;
            id("gust").value = p.gust;
            id("bearing").value = p.bearing;
          }
          id("light").value = p.hour;
          syncSettings();
          clearComparison();
        }
      });
    }

    const detailWrap = id("detail")?.closest("label");
    if (detailWrap && !id("quality")) {
      const qBox = document.createElement("div");
      qBox.className = "field field-quality-row";
      qBox.innerHTML =
        '<label for="field-quality">Графика и LOD<select id="field-quality">' +
        '<option value="low">Low (Школьный ПК)</option>' +
        '<option value="medium">Medium</option>' +
        '<option value="high">High (Bloom + SMAA)</option>' +
        '<option value="ultra">Ultra (GTAO + тени 4K)</option>' +
        '</select></label>';
      detailWrap.before(qBox);
      id("quality").value = currentQuality;
      id("quality").addEventListener("change", (e) => {
        currentQuality = e.target.value;
        id("detail").checked = currentQuality !== "low";
        syncSettings();
      });
    }

    const camBar = document.querySelector("#scr-uch-dere .field-camera");
    const roadBtn = camBar?.querySelector('[data-field-camera="roadside"]');
    if (camBar && roadBtn && !camBar.querySelector('[data-field-camera="workout"]')) {
      const mkCamBtn = (key, title) => {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.fieldCamera = key;
        b.setAttribute("aria-pressed", "false");
        b.textContent = title;
        return b;
      };
      roadBtn.after(
        mkCamBtn("workout", "Воркаут и забор"),
        mkCamBtn("street", "Подъезд"),
        mkCamBtn("tower", "С вышки"),
        mkCamBtn("free", "Свободная")
      );
    }

    // Плавающая панель быстрых действий, строка свободной камеры и инспектор объекта
    const stage = id("stage");
    const overlay = stage?.querySelector(".field-overlay");
    const headingEl = overlay?.querySelector(".field-heading");
    if (overlay && headingEl && !id("quickbar")) {
      const quick = document.createElement("div");
      quick.className = "field-quickbar";
      quick.id = "field-quickbar";
      quick.innerHTML =
        '<button type="button" class="field-quick-btn" data-go="builder">← В конструктор</button>' +
        '<button type="button" class="field-quick-btn" id="field-panel-toggle" aria-pressed="false">Во весь экран</button>' +
        '<span class="field-perf-pill" id="field-perf-pill">High</span>';
      headingEl.append(quick);
      id("panel-toggle").addEventListener("click", () => {
        const scr = document.getElementById("scr-uch-dere");
        const expanded = scr.classList.toggle("field-expanded");
        const btn = id("panel-toggle");
        btn.setAttribute("aria-pressed", String(expanded));
        btn.textContent = expanded ? "Показать панель" : "Во весь экран";
        dirty = true;
      });
    }

    if (stage && !id("free-bar")) {
      const freeBar = document.createElement("div");
      freeBar.className = "field-free-bar";
      freeBar.id = "field-free-bar";
      freeBar.hidden = true;
      freeBar.innerHTML =
        '<label><input type="checkbox" id="field-walk-mode"> Пешком (1,7 м)</label>' +
        '<span>WASD — движение · Мышь — обзор · Space/C — вверх/вниз · Колесо — скорость</span>';
      stage.append(freeBar);
      id("walk-mode").addEventListener("change", (e) => {
        walkMode = !!e.target.checked;
        dirty = true;
      });
    }

    if (stage && !id("inspector")) {
      const insp = document.createElement("aside");
      insp.className = "field-inspector";
      insp.id = "field-inspector";
      insp.hidden = true;
      insp.setAttribute("aria-label", "Паспорт объекта на карте");
      insp.innerHTML =
        '<div class="field-inspector-head"><b id="field-inspector-title"></b><button type="button" id="field-inspector-close" aria-label="Закрыть">×</button></div>' +
        '<span class="field-inspector-badge" id="field-inspector-badge"></span>' +
        '<p id="field-inspector-desc"></p>' +
        '<small id="field-inspector-coords"></small>' +
        '<button type="button" class="btn btn-primary btn-sm" id="field-inspector-fly">Подлететь камерой →</button>';
      stage.append(insp);
      id("inspector-close").addEventListener("click", () => showInspector(null));
      id("inspector-fly").addEventListener("click", () => {
        if (!selectedLandmark || !view?.flyToLandmark) return;
        view.flyToLandmark(selectedLandmark.eye, selectedLandmark.target);
        walkMode = false;
        if (id("walk-mode")) id("walk-mode").checked = false;
        selectCamera("free");
      });
    }

    syncMapUi();
  }

  function wire() {
    if (wired) return;
    wired = true;
    injectMapControls();
    controller = VZ.fieldController.create();
    scores = readStorage(storage.score, {});
    const saved = readStorage(recordKey, []);
    try { records = Array.isArray(saved) ? saved.map(validateFieldRecording) : []; }
    catch { id("record-status").textContent = "Не удалось прочитать сохранённую запись."; }
    recordList();
    if (records.length) id("record-status").textContent = "Открыта последняя запись на этом устройстве.";
    id("stop-record").onclick = () => {
      active = false;
      suspendInput();
      endRecording();
      syncSettings();
      setStatus("Полёт завершён. Для просмотра откройте запись.");
    };
    id("record-select").onchange = () => { stopReplay(); syncWheelSeek(selectedRecord()); seek(0); };
    id("seek").oninput = () => {
      playing = false;
      id("replay").textContent = "Воспроизвести";
      seek(Number(id("seek").value));
    };
    id("replay").onclick = async () => {
      const record = selectedRecord();
      if (!record) return;
      let index = Number(id("seek").value);
      if (index === record.frames.length - 1) index = 0;
      if (!(await seek(index))) return;
      replaySeconds = record.frames[index].t;
      playing = !playing;
      id("replay").textContent = playing ? "Пауза" : "Воспроизвести";
    };
    id("wheel-seek").onclick = async () => {
      playing = false;
      id("replay").textContent = "Воспроизвести";
      await seek(Number(id("wheel-seek").value));
      selectCamera("chase");
      id("stage").scrollIntoView({block:"nearest", inline:"nearest"});
    };
    id("recalculate").onclick = async () => {
      const record = selectedRecord();
      try{
        const targetMap = detectRecordMap(record);
        if (!mapAvailable(targetMap)) throw Error(unavailableRecording);
        if (targetMap !== currentMapId) await switchMap(targetMap, { forReplay: true });
        const same = physics.recalculate(record, ground);
        id("record-status").textContent = same ? "Пересчёт совпал точно. Шагов: " + record.ticks +
          ", кадров: " + record.frames.length + "." : "Обнаружено расхождение с записью.";
      }catch(error){id("record-status").textContent=error.message;}
    };
    id("export-record").onclick = () => VZ.edu.download("vzlet-field-run.json", selectedRecord());
    id("open-record").onclick = () => id("record-file").click();
    id("record-file").onchange = async event => {
      const file = event.target.files[0];
      event.target.value = "";
      if (!file || active) return;
      try {
        if (file.size > 16 * 1024 * 1024) throw Error("Размер записи превышает 16 МБ.");
        const record = validateFieldRecording(JSON.parse(await file.text()));
        if (active) return;
        const targetMap = detectRecordMap(record);
        if (!mapAvailable(targetMap)) throw Error(unavailableRecording);
        if (targetMap !== currentMapId || !view) {
          await switchMap(targetMap, { forReplay: true });
        }
        if (!view) return;
        stopReplay();
        keepRecords([record]);
        await seek(0);
      } catch (error) { id("record-status").textContent = "Не удалось открыть запись. " + error.message; }
    };
    reference = readStorage(storage.reference, null);
    updateReference();
    id("launch").addEventListener("click", launch);
    id("reset").addEventListener("click", reset);
    id("compare-run").addEventListener("click", compare);
    id("jam-compare").addEventListener("click",jamComparison);
    id("jam-demo").addEventListener("click",()=>{id("model").value="control-lab";reset();});
    for(const name of ["jam-axis","jam-time"])id(name).addEventListener("input",()=>{syncSettings();clearComparison();});
    id("thrust-compare").addEventListener("click",thrustComparison);
    id("thrust-demo").addEventListener("click",()=>{id("model").value="trainer";reset();});
    for(const name of ["thrust-remaining","thrust-time"])id(name).addEventListener("input",()=>{syncSettings();clearComparison();});
    id("save-reference").addEventListener("click", () => {
      reference = structuredClone(VZ.ui.State.model);
      saveStorage(storage.reference, reference);
      updateReference();
      id("model-b").value = "reference";
      clearComparison();
      VZ.ui.toast("Проект сохранён как модель Б");
    });
    id("model-b").addEventListener("change", clearComparison);
    id("model").addEventListener("change", reset);
    id("mode").addEventListener("change", reset);
    for (const name of ["altitude", "wind", "bearing", "gust", "light", "detail", "start"]) {
      id(name).addEventListener("input", () => {
        if (name === "detail") {
          currentQuality = id("detail").checked ? (currentQuality === "low" ? "high" : currentQuality) : "low";
          if (id("quality")) id("quality").value = currentQuality;
        }
        syncSettings();
        if (["altitude", "wind", "bearing", "gust"].includes(name)) clearComparison();
        if (view && !active && !playback && !run?.result) {
          if (name === "start" || name === "altitude" || settings.start === "hand" && ["wind", "bearing", "gust"].includes(name)) previewLaunch();
          readyMessage();
        }
      });
    }
    for (const button of document.querySelectorAll("[data-field-camera]")) {
      button.addEventListener("click", () => {
        selectCamera(button.dataset.fieldCamera);
        const menu = button.closest(".field-camera-more");
        if (menu?.open) {
          menu.open = false;
          menu.querySelector("summary")?.focus();
        }
      });
    }
    for(const [control,factor] of [["far",1.35],["near",1/1.35],["follow",0]]){
      id("map-"+control).onclick=()=>{view?.mapAdjust(factor);dirty=true;};
    }
    id("map-tilt").onclick=event=>{if(view)event.currentTarget.setAttribute("aria-pressed",String(view.mapTilt()));dirty=true;};
    id("canvas").addEventListener("keydown",event=>{
      if(camera!=="overview"||active||!view||event.ctrlKey||event.altKey||event.metaKey)return;
      const pan={ArrowLeft:[45,0],ArrowRight:[-45,0],ArrowUp:[0,45],ArrowDown:[0,-45]}[event.key];
      if(pan)view.mapPan(...pan);
      else if(event.key==="+"||event.key==="=")view.mapAdjust(1/1.35);
      else if(event.key==="-")view.mapAdjust(1.35);
      else if(event.key==="Home")view.mapAdjust(0);
      else return;
      event.preventDefault();dirty=true;
    });
    const fullscreen = id("fullscreen");
    const stage = id("stage");
    if (document.fullscreenEnabled) {
      fullscreen.hidden = false;
      fullscreen.addEventListener("click", async () => {
        try {
          if (document.fullscreenElement === stage) await document.exitFullscreen();
          else await stage.requestFullscreen();
        } catch {
          VZ.ui.toast("Полноэкранный режим недоступен");
        }
      });
      document.addEventListener("fullscreenchange", () => {
        const expanded = document.fullscreenElement === stage;
        const label = expanded ? "Выйти из полноэкранного режима" : "Полный экран";
        fullscreen.setAttribute("aria-label", label);
        fullscreen.setAttribute("aria-pressed", String(expanded));
        fullscreen.title = label;
        dirty = true;
      });
    }
    const throttleSlider = id("throttle");
    throttleSlider.addEventListener("input", () => {
      if (canPower() && !inputBlocked() && padThrottle === null) manualThrottle = throttleSlider.valueAsNumber;
      syncThrottle();
    });
    id("canvas").addEventListener("pointerdown", (e) => {
      pointerDownXY = { x: e.clientX, y: e.clientY };
    });
    id("canvas").addEventListener("pointerup", (e) => {
      if (!pointerDownXY || !view?.pickLandmark || active || camera === "overview") return;
      if (Math.hypot(e.clientX - pointerDownXY.x, e.clientY - pointerDownXY.y) > 5) return;
      const rect = id("canvas").getBoundingClientRect();
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const hit = view.pickLandmark(ndcX, ndcY);
      showInspector(hit);
    });
    window.addEventListener("keydown", (event) => {
      if (inputBlocked() || event.ctrlKey || event.altKey || event.metaKey) return;
      if (!active && camera === "free") {
        if (!event.target.closest?.("input,select,textarea,[contenteditable=true]")) {
          if (["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "KeyC", "Space", "ShiftLeft", "ShiftRight",
               "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
            event.preventDefault();
            freeKeys.add(event.code);
            return;
          }
        }
      }
      if (!active || run.phase === "braking") return;
      const onSlider = event.target === throttleSlider;
      if (!onSlider && event.target.closest?.("input,select,textarea,[contenteditable=true]")) return;
      const step = {Equal:5, Minus:-5, NumpadAdd:5, NumpadSubtract:-5}[event.code];
      if (step && canPower() && padThrottle === null) {
        event.preventDefault();
        manualThrottle = Math.max(0, Math.min(100, manualThrottle + step));
        syncThrottle();
        return;
      }
      if (!keyboard[event.code] || (onSlider && event.code.startsWith("Arrow"))) return;
      event.preventDefault();
      keys.add(event.code);
    });
    window.addEventListener("keyup", (event) => {
      keys.delete(event.code);
      freeKeys.delete(event.code);
    });
    window.addEventListener("blur", suspendInput);
    document.addEventListener("focusin", event => {
      if (entered && event.target.closest("dialog[open]")) suspendInput();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) { suspendInput(); last = 0; }
    });
    document.querySelectorAll("[data-field-key]").forEach((button) => {
      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        if (!active || run.phase === "braking" || inputBlocked()) return;
        button.setPointerCapture(event.pointerId);
        touchKeys.set(event.pointerId, button.dataset.fieldKey);
        button.dataset.held = "1";
      });
      const up = (event) => { touchKeys.delete(event.pointerId); delete button.dataset.held; };
      ["pointerup", "pointercancel", "lostpointercapture"].forEach((type) => button.addEventListener(type, up));
    });
  }

  function ensureView(targetMapId = currentMapId, opts = {}) {
    if (!mapAvailable(targetMapId)) return Promise.resolve(null);
    currentMapId = targetMapId;
    syncMapUi();
    if (loading) return loading;
    loading = (async () => {
      const grid = id("heightfield");
      const glb = id("glb");
      if (!root.VZField3D) throw new Error("Отсутствует движок Three.js.");
      if (currentMapId === "airfield" || currentMapId === "school86") {
        if (!fieldMap()) throw new Error("Отсутствует учебная схема.");
        view = await VZ.uchDereView.create(id("canvas"), glb, null, id("sky"), id("turf"), {
          mapId: currentMapId,
          school86Data,
          heroGlb: currentMapId === "school86" ? id("school86-hero") : null,
          planeGlb: id("c172-glb"),
        });
      } else {
        if (!grid || !glb) throw new Error("Отсутствуют файлы архивной сцены Уч-Дере.");
        ground = physics.terrain(JSON.parse(grid.textContent));
        view = await VZ.uchDereView.create(id("canvas"), glb, ground, id("sky"), id("turf"), { mapId: "classic" });
      }
      ground = view.ground;
      id("load").hidden = true;
      if (opts.forReplay) {
        syncSettings();
      } else {
        reset();
      }
      dirty = true;
      last = 0;
      if (entered && !raf) raf = requestAnimationFrame(frame);
      return view;
    })().catch((error) => {
      loading = null;
      console.error(error);
      id("load").hidden = false;
      id("load").textContent = "Не удалось открыть сцену. Для полигона нужны полная сборка и браузер с WebGL 2.";
      return null;
    });
    return loading;
  }

  async function switchMap(nextMapId, opts = {}) {
    if (active) return null;
    if (!mapAvailable(nextMapId)) return null;
    if (nextMapId === currentMapId && view) return view;
    stopReplay();
    clearComparison();
    if (view) {
      view.dispose?.();
      view = null;
    }
    ground = null;
    loading = null;
    id("load").textContent = nextMapId === "airfield"
      ? "Загрузка учебного аэродрома · Сочи…"
      : nextMapId === "school86"
        ? "Загрузка полигона «Школа № 86»…"
        : "Загрузка архивной поляны Уч-Дере…";
    id("load").hidden = false;
    return ensureView(nextMapId, opts);
  }

  function prepareProject() {
    if (active) suspendInput();
    if (active && !root.confirm("Завершить предыдущий полёт и открыть текущую сборку? При отмене полёт сохранится.")) return false;
    active = false;
    endRecording();
    return true;
  }

  function useTunnelPair(record){
    VZ.tunnelComparison.validate(record);
    if(VZ.tunnelMeasurements.projectId(record.model)!==VZ.tunnelMeasurements.projectId(VZ.ui.State.model))
      throw Error("Сравнение относится к другому проекту.");
    if(!prepareProject())return;
    pendingTunnelPair=record;
    VZ.ui.go("uch-dere");
  }

  async function enter() {
    if (entered) return;
    entered = true;
    wire();
    if (!active) {
      tunnelPair=pendingTunnelPair;pendingTunnelPair=null;
      loadProjectModels();
    }
    syncSettings();
    if (VZ.sourceProfile) {
      id("load").textContent = "3D-полигон доступен в полной сборке. Опыт с балластом можно открыть ниже при наличии JSBSim.";
      id("launch").disabled = true;
      return;
    }
    if (!(await ensureView()) || !entered) return;
    if (!active && (id("model").value === "project"||tunnelPair)) reset();
    if(tunnelPair){id("compare").open=true;id("compare-run").focus();}
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function leave() {
    entered = false;
    cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    suspendInput();
  }

  VZ.uchDere = { enter, leave, prepareProject,useTunnelPair };
})(globalThis);
