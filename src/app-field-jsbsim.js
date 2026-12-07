(function (root) {
"use strict";
const { core: C, physics: P } = root.VZ;
function momentAt(model, angleDeg, pitchRate = 0) {
  const props = C.massProps(model), dt = 1/240;
  const state = P.initialState({ speed: 9, alt: 100, pitch: angleDeg });
  state.omega.y = pitchRate;
  const env = { rho: C.RHO0, gravity: 0, wind: P.v3(0,0,0) };
  P.step(model, props, P.buildSurfaces(model), state,
    { pitch:0, roll:0, yaw:0, throttle:0 }, dt, env);
  return props.I.yy*(state.omega.y-pitchRate)/dt;
}

function pitchRateDerivative(model, geometry) {
  const q = .5*C.RHO0*9*9;
  const rate = (momentAt(model,4,.1)-momentAt(model,4,-.1))/.2;
  // VZ body-y and JSBSim pitch moment are opposite. Their pitch-rate signs
  // are opposite too, so the two sign changes cancel in the Cmq derivative.
  return rate/(q*geometry.area*geometry.chord*(geometry.chord/(2*9)));
}

function exact(value) {
  if (!Number.isFinite(value)) throw Error('Расчёт проекта дал неконечное число');
  return value.toPrecision(12);
}
const angleSamples = [-30, -20, -15, -10, -5, 0, 4, 8, 12, 15, 20, 25, 30, 45];
function table(model, field) {
  return angleSamples.map(deg => `${exact(deg*C.D2R)} ${exact(C.steadyAero(model,9,deg,C.RHO0)[field])}`).join('\n');
}
function pitchTable(model, geometry) {
  const scale = .5*C.RHO0*9*9*geometry.area*geometry.chord;
  return angleSamples.map(deg => `${exact(deg*C.D2R)} ${exact(-momentAt(model,deg)/scale)}`).join('\n');
}
function alphaRateDerivative(model, chord) {
  // Preserve the current VZ angular damping convention for this comparison.
  // This is a teaching-model term, not a flight-test-derived derivative.
  const cg = C.massProps(model).cgX, length = model.fuselage.length;
  const cmQ = 6.5*Math.max(0,Math.min(.4,(length-cg)/length));
  return -(cmQ*(1/240)*12)/(chord/(2*9));
}

function describe(model) {
  const mass = C.massProps(model), lower = C.wingGeometry(model), upper = C.upperWingGeometry(model);
  const a = lower.installedArea, b = upper.installedArea, area = a + b;
  const span = Math.max(lower.installedSpan, upper.installedSpan);
  const chord = (a*lower.mac + b*upper.mac)/area;
  return { mass, area, span, chord,
    tailArea: model.tail.installed ? model.tail.hSpan*model.tail.hChord : 0,
    tailArm: model.fuselage.tailStation - mass.cgX,
    finArea: model.tail.installed ? model.tail.vHeight*model.tail.vChord : 0 };
}

function xml(model) {
  const g = describe(model), m = g.mass;
  return `<?xml version="1.0"?>
<fdm_config name="vzlet" version="2.0" release="BETA">
  <fileheader><author>VZLET LAB local prototype</author><description>Derived from current project geometry; not flight validated.</description></fileheader>
  <metrics>
    <wingarea unit="M2">${exact(g.area)}</wingarea>
    <wingspan unit="M">${exact(g.span)}</wingspan>
    <chord unit="M">${exact(g.chord)}</chord>
    <htailarea unit="M2">${exact(g.tailArea)}</htailarea>
    <htailarm unit="M">${exact(g.tailArm)}</htailarm>
    <vtailarea unit="M2">${exact(g.finArea)}</vtailarea>
    <vtailarm unit="M">${exact(g.tailArm)}</vtailarm>
    <location name="AERORP" unit="M"><x>${exact(m.cgX)}</x><y>${exact(m.cgY)}</y><z>${exact(m.cgZ)}</z></location>
    <location name="EYEPOINT" unit="M"><x>0</x><y>0</y><z>0</z></location>
    <location name="VRP" unit="M"><x>0</x><y>0</y><z>0</z></location>
  </metrics>
  <mass_balance>
    <ixx unit="KG*M2">${exact(m.I.xx)}</ixx>
    <iyy unit="KG*M2">${exact(m.I.yy)}</iyy>
    <izz unit="KG*M2">${exact(m.I.zz)}</izz>
    <emptywt unit="KG">${exact(m.total)}</emptywt>
    <location name="CG" unit="M"><x>${exact(m.cgX)}</x><y>${exact(m.cgY)}</y><z>${exact(m.cgZ)}</z></location>
  </mass_balance>
  <ground_reactions>
    <contact type="STRUCTURE" name="fuselage-skid">
      <location unit="M"><x>${exact(m.cgX)}</x><y>0</y><z>${exact(m.cgZ-.03)}</z></location>
      <static_friction>0.6</static_friction><dynamic_friction>0.4</dynamic_friction>
      <spring_coeff unit="N/M">100</spring_coeff><damping_coeff unit="N/M/SEC">5</damping_coeff>
    </contact>
  </ground_reactions>
  <propulsion></propulsion>
  <aerodynamics>
    <axis name="DRAG"><function name="aero/force/drag_from_project"><product>
      <property>aero/qbar-psf</property><property>metrics/Sw-sqft</property>
      <table><independentVar>aero/alpha-rad</independentVar><tableData>${table(model,'cd')}</tableData></table>
    </product></function></axis>
    <axis name="LIFT"><function name="aero/force/lift_from_project"><product>
      <property>aero/qbar-psf</property><property>metrics/Sw-sqft</property>
      <table><independentVar>aero/alpha-rad</independentVar><tableData>${table(model,'cl')}</tableData></table>
    </product></function></axis>
    <axis name="PITCH"><function name="aero/moment/pitch_stability"><product>
      <property>aero/qbar-psf</property><property>metrics/Sw-sqft</property><property>metrics/cbarw-ft</property>
      <table><independentVar>aero/alpha-rad</independentVar><tableData>${pitchTable(model,g)}</tableData></table>
    </product></function>
    <function name="aero/moment/pitch_rate"><product>
      <property>aero/qbar-psf</property><property>metrics/Sw-sqft</property><property>metrics/cbarw-ft</property>
      <property>aero/ci2vel</property><property>velocities/q-aero-rad_sec</property><value>${exact(pitchRateDerivative(model,g))}</value>
    </product></function>
    <function name="aero/moment/alpha_rate"><product>
      <property>aero/qbar-psf</property><property>metrics/Sw-sqft</property><property>metrics/cbarw-ft</property>
      <property>aero/ci2vel</property><property>aero/alphadot-rad_sec</property><value>${exact(alphaRateDerivative(model,g.chord))}</value>
    </product></function></axis>
  </aerodynamics>
</fdm_config>`;
}

function eligibility(model) {
  if (VZ.sourceProfile && !VZ.sourceProfile.jsbsim) return "Комплект JSBSim отсутствует в этой сборке.";
  if (model.prop.installed || model.parts.length || model.gear.installed)
    return "Выберите учебный планер без двигателя, шасси и дополнительных деталей.";
  const wing = model.wing;
  if(wing.spanSections)return "Продольный опыт JSBSim использует одну форму и общий угол консолей. Для отдельных сечений доступен Полигон.";
  if (!wing.leftInstalled || !wing.rightInstalled || wing.leftSpanScale !== wing.rightSpanScale || !model.tail.installed)
    return "Для продольного опыта нужны симметричное крыло и установленное оперение.";
  if (model.ballast.mass < 0 || model.ballast.x < 0 || model.ballast.x >= C.massProps(model).cgX)
    return "Разместите балласт впереди центра тяжести в конструкторе.";
  return "";
}

const runtimeFiles = { sdk: "sdk.mjs", engine: "engine.mjs", wasm: "engine.wasm" };

function runtimeAsset(id) {
  const node = document.getElementById("jsbsim-" + id);
  if (!node) throw Error("Ресурс JSBSim отсутствует: " + id);
  if (node.dataset.src === undefined) return { embedded: node.textContent.trim() };

  const expected = "assets/vendor/jsbsim/" + runtimeFiles[id];
  if (node.dataset.src !== expected) throw Error("Неверный путь к ресурсу JSBSim: " + id);
  return { url: new URL(expected, document.URL).href };
}

const fromBase64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

async function assetBytes(id) {
  const { url, embedded } = runtimeAsset(id);
  if (!url) return fromBase64(embedded);
  const response = await fetch(url, { redirect: "error" });
  if (!response.ok) throw Error("Локальный ресурс JSBSim недоступен: " + id);
  return new Uint8Array(await response.arrayBuffer());
}

async function loadModule(id) {
  const { url, embedded } = runtimeAsset(id);
  if (url) return import(url);

  // The standalone HTML embeds its modules for file:// use.
  const blobUrl = URL.createObjectURL(new Blob([fromBase64(embedded)], {type:"text/javascript"}));
  try { return await import(blobUrl); }
  finally { URL.revokeObjectURL(blobUrl); }
}

let runtime;
function loadRuntime() {
  if (!runtime) runtime = Promise.all([loadModule("sdk"), loadModule("engine"), assetBytes("wasm")])
    .then(([{JSBSimSdk}, {default:factory}, wasmBinary]) => () => JSBSimSdk.create({
      moduleFactory: opts => factory({...opts, wasmBinary}),
      persistence: {enabled:false}, log: {console:false}
    })).catch(error => { runtime = undefined; throw error; });
  return runtime;
}

async function simulate(model, create) {
  const sdk = await create();
  try {
    sdk.writeDataFile("aircraft/vzlet/vzlet.xml", xml(model));
    sdk.configurePaths({rootDir:"/runtime", aircraftPath:"aircraft", enginePath:"engine", systemsPath:"systems"});
    if (!sdk.loadModel("vzlet")) throw Error("JSBSim отклонил геометрию проекта.");
    sdk.setDt(.005);
    const initial = {"ic/h-sl-ft":100/.3048,"ic/vc-kts":9/.514444,"ic/gamma-deg":0,"ic/alpha-deg":4};
    for (const [key,value] of Object.entries(initial)) sdk.setPropertyValue(key, value);
    if (!sdk.runIc()) throw Error("JSBSim отклонил начальные условия.");
    const get = key => sdk.getPropertyValue(key);
    const qArea = get("aero/qbar-psf") * get("metrics/Sw-sqft");
    const result = {
      massKg:get("inertia/weight-lbs")*.45359237, cgM:get("inertia/cg-x-in")*.0254,
      cl:get("forces/fwz-aero-lbs")/qArea, cd:get("forces/fwx-aero-lbs")/qArea
    };
    const startFt = get("position/h-sl-ft");
    for (let i=0; i<200; i++) {
      if (!sdk.run()) throw Error("JSBSim прервал расчёт до конца первой секунды.");
    }
    result.heightChangeM = (get("position/h-sl-ft")-startFt)*.3048;
    if (!Object.values(result).every(Number.isFinite)) throw Error("Для этой геометрии нет конечного решения.");
    return result;
  } finally { sdk.destroy(); }
}

async function compare(model, create) {
  const source = C.readModel(model);
  const reason = eligibility(source);
  if (reason) throw Error(reason);
  const withBallast = structuredClone(source);
  withBallast.ballast.mass += .05;
  return [await simulate(source, create), await simulate(withBallast, create)];
}

const number = (n, digits) => n.toLocaleString("ru-RU", {maximumFractionDigits:digits, minimumFractionDigits:digits});
const panels = new WeakMap();
function mount(panel) {
  panel.insertAdjacentHTML("beforeend", `
    <p class="hint">Два запуска одной модели с высоты 100 м. Во втором к балласту добавлены 50 г. Приборная скорость 9 м/с, угол атаки 4°, штиль.</p>
    <button type="button" class="btn btn-ghost" data-jsb-run>Рассчитать 1 секунду</button>
    <p class="hint" role="status" data-jsb-status></p>
    <div class="field-comparison-result" data-jsb-result></div>
    <details><summary>Метод и лицензии</summary>
      <p class="hint">JSBSim интегрирует 200 шагов по 5 мс. Масса и геометрия взяты из выбранной сборки. Таблицы подъёмной силы, сопротивления и момента тангажа получены из учебной аэродинамики ВЗЛЁТ LAB. Опыт ограничен продольным движением без управления, тяги и касания земли. Сверка с лётными измерениями не проводилась.</p>
      <button type="button" class="btn btn-ghost" data-jsb-license>Скачать лицензии JSBSim</button>
    </details>`);
  const button = panel.querySelector("[data-jsb-run]");
  const status = panel.querySelector("[data-jsb-status]");
  const output = panel.querySelector("[data-jsb-result]");
  const state = { button, status, output, key:null, busy:false, active:false, model:null };
  panel.querySelector("[data-jsb-license]").onclick = () => {
    const notices = document.getElementById("jsbsim-notices");
    if (!notices) { status.textContent = "Текст лицензий отсутствует в этой сборке."; return; }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([notices.textContent], {type:"text/plain;charset=utf-8"}));
    link.download = "JSBSim-LICENSES.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  button.onclick = async () => {
    const key = state.key;
    const selected = state.model;
    state.busy = true;
    button.disabled = true;
    output.replaceChildren();
    status.textContent = "Расчёт двух запусков…";
    try {
      const pair = await compare(selected, await loadRuntime());
      if (key !== state.key || state.active) return;
      for (const [index,row] of pair.entries()) {
        const line = document.createElement("p");
        const label = document.createElement("b");
        label.textContent = index ? "Б · Балласт +50 г" : "А · " + selected.name;
        const change = row.heightChangeM;
        line.append(label, (change>=0?"+":"") + number(change,2) + " м за 1 с · " +
          number(row.massKg*1000,1) + " г · центр тяжести " + number(row.cgM*1000,1) + " мм от носа");
        output.append(line);
      }
      status.textContent = "Начальные коэффициенты при 4°: CL " + number(pair[0].cl,3) + " · CD " + number(pair[0].cd,3) + ".";
    } catch (error) {
      if (key === state.key && !state.active) status.textContent = "Опыт недоступен. " + error.message;
    } finally {
      state.busy = false;
      button.disabled = state.active || !!eligibility(state.model);
    }
  };
  panels.set(panel,state);
  return state;
}

function sync(panel, model, active) {
  if (!panel || !model) return;
  const state = panels.get(panel) || mount(panel);
  const key = JSON.stringify(model);
  const reason = eligibility(model);
  if (state.key !== key || state.active !== active) {
    state.output.replaceChildren();
    state.status.textContent = active ? "Завершите полёт для запуска опыта." : reason;
  }
  state.key = key;
  state.active = active;
  state.model = model;
  state.button.disabled = active || !!reason || state.busy;
}

root.VZ.fieldJsbsim = {sync, compare};
})(globalThis);


