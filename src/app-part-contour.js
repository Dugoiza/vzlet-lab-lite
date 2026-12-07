(function (root) {
  "use strict";
  const V = root.VZ;
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const copy = value => JSON.parse(JSON.stringify(value));
  const fmt = n => Number(n.toFixed(1)).toLocaleString("ru-RU", { maximumFractionDigits: 1 });
  const byId = id => document.getElementById(id);
  let state = null, panel = null, canvas = null, frame = 0, observer = null;

  function isRib(part) { return part.catalogId === "rib-left" || part.catalogId === "rib-right"; }
  function handlesFor(part) {
    const n = part.sketch.length;
    if (n <= 12) return Array.from({ length: n }, (_, i) => i);
    if (isRib(part) && n >= 55) return [5, 11, 17, 23, 29, 36, 42, 48, 54, 60];
    const count = Math.min(12, Math.ceil(n / 4));
    return Array.from(new Set(Array.from({ length: count }, (_, i) => Math.round(i * n / count))));
  }
  function needsExact(editing) {
    return !!editing.base.cad && editing.draft && !editing.draft.cad;
  }
  function modelWithDraft(model) {
    if (!state?.draft || needsExact(state) || model !== V.ui.State.model) return model;
    const parts = model.parts || [];
    return { ...model, parts: state.newPart ? [...parts, state.draft] : parts.map(part => part.id === state.id ? state.draft : part) };
  }
  function selectedPart(id) {
    const model = V.ui.State.model;
    const raw = model.parts?.find(part => part.id === id);
    return raw && V.partGeometry.resolvedPart(raw, model);
  }
  function createPanel() {
    panel = document.createElement("section");
    panel.id = "part-contour-editor";
    panel.hidden = true;
    panel.setAttribute("aria-label", "Редактор контура выбранной детали");
    panel.innerHTML = '<header class="pc-head"><div><span class="pc-kicker">ДЕТАЛЬ / КОНТУР</span><h2 id="pc-title">Профиль детали</h2></div><button type="button" data-pc="mobile-preview" aria-pressed="false">3D</button><button type="button" data-pc="cancel" aria-label="Закрыть редактор контура">×</button></header>' +
      '<div class="pc-toolbar"><span data-pc="dimensions"></span><span data-pc="scale"></span></div>' +
      '<div class="pc-canvas-wrap"><canvas id="pc-canvas" tabindex="0" aria-label="Контур детали. Перетаскивайте выделенные точки; стрелками перемещайте выбранную точку."></canvas><span class="pc-axis pc-axis-x">ХОРДА / X</span><span class="pc-axis pc-axis-y">ТОЛЩИНА / Y</span></div>' +
      '<div class="pc-readout"><div><small>ВЫБРАННАЯ ТОЧКА</small><select data-pc="point" aria-label="Точка контура"></select></div><label>На хорде, мм<input data-pc="x" type="number" step="0.1" aria-label="Координата X точки в миллиметрах"></label><label>По толщине, мм<input data-pc="y" type="number" step="0.1" aria-label="Координата Y точки в миллиметрах"></label></div>' +
      '<div class="pc-measure"><span>Толщина профиля <b data-pc="thickness"></b></span><span>Масса сборки <b data-pc="mass"></b></span></div>' +
      '<p class="pc-hint" data-pc="hint"></p><p class="pc-error" data-pc="error" role="status"></p>' +
      '<footer class="pc-actions"><button type="button" data-pc="undo">↶ Отмена шага</button><button type="button" data-pc="split" title="Разделить ребро после выбранной точки">Разделить ребро</button><button type="button" data-pc="remove" title="Удалить выбранную точку">− Точка</button><button type="button" data-pc="discard">Закрыть</button><button type="button" data-pc="exact" hidden>Показать точное тело</button><button type="button" data-pc="save">Сохранить контур →</button></footer>';
    const work = byId("scr-builder").querySelector(".studio-work");
    work.prepend(panel);
    canvas = byId("pc-canvas");
    panel.querySelector('[data-pc="cancel"]').onclick = close;
    panel.querySelector('[data-pc="discard"]').onclick = close;
    panel.querySelector('[data-pc="save"]').onclick = save;
    field("exact").onclick = async () => {
      const editing = state;
      if (editing && await buildExact(editing)) {
        if (document.activeElement === field("exact") || document.activeElement === document.body) {
          field("save").focus({preventScroll:true});
        }
        V.ui.drawBuilder();
      }
    };
    panel.querySelector('[data-pc="undo"]').onclick = undo;
    field("split").onclick = splitEdge;
    panel.querySelector('[data-pc="remove"]').onclick = remove;
    panel.querySelector('[data-pc="mobile-preview"]').onclick = () => {
      const active = byId("scr-builder").classList.toggle("pc-mobile-preview");
      field("mobile-preview").textContent = active ? "Контур" : "3D";
      field("mobile-preview").setAttribute("aria-pressed", String(active));
      requestAnimationFrame(() => { drawSoon(); V.ui.drawBuilder(); });
    };
    panel.querySelector('[data-pc="point"]').onchange = event => { state.selected = Number(event.target.value); updateFields(); drawSoon(); };
    for (const axis of ["x", "y"]) {
      panel.querySelector('[data-pc="' + axis + '"]').addEventListener("change", event => {
        if (!state || !Number.isFinite(event.target.valueAsNumber)) { updateFields(); return; }
        const index = state.handles[state.selected];
        const mm = event.target.valueAsNumber;
        const next = state.points[index];
        const x = axis === "x" ? mm / (state.base.size.x * 1000) : next.x;
        const y = axis === "y" ? mm / (state.base.size.y * 1000) : next.y;
        remember(); edit(index, x, y);
      });
    }
    canvas.addEventListener("pointerdown", pointerDown);
    canvas.addEventListener("pointermove", pointerMove);
    canvas.addEventListener("pointerup", pointerUp);
    canvas.addEventListener("pointercancel", pointerUp);
    canvas.addEventListener("dblclick", insert);
    canvas.addEventListener("keydown", keyDown);
    observer = new ResizeObserver(() => { drawSoon(); if (state) requestAnimationFrame(() => V.ui.drawBuilder()); });
    observer.observe(panel);
    new MutationObserver(() => { if (state && !byId("scr-builder").classList.contains("on")) close(); })
      .observe(byId("scr-builder"), { attributes: true, attributeFilter: ["class"] });
  }
  function field(name) { return panel.querySelector('[data-pc="' + name + '"]'); }
  function makeDraft(points) {
    const part = copy(state.base);
    part.sketch = points.map(p => ({ x: p.x, y: p.y }));
    if (JSON.stringify(part.sketch) !== JSON.stringify(state.base.sketch)) delete part.cad;
    const parts=V.ui.State.model.parts || [];
    V.partGeometry.validate(state.newPart?[...parts,part]:parts.map(current=>current.id===part.id?part:current));
    return part;
  }
  function remember() {
    state.history.push(copy(state.points));
    if (state.history.length > 30) state.history.shift();
    field("undo").disabled = false;
  }
  function edit(index, nx, ny, source = state.points) {
    if (!state || !Number.isFinite(nx) || !Number.isFinite(ny)) return;
    const current = source[index];
    const dx = isRib(state.base) ? 0 : clamp(nx, 0, 1) - current.x;
    const dy = clamp(ny, 0, 1) - current.y;
    const next = copy(source);
    const sigma = isRib(state.base) ? 2.1 : 1.35;
    for (let i = 0; i < next.length; i++) {
      if (isRib(state.base) && (i === 0 || i === 32)) continue;
      const d = Math.min(Math.abs(index - i), next.length - Math.abs(index - i));
      const weight = Math.exp(-.5 * (d / sigma) ** 2);
      if (weight < .015) continue;
      next[i].x = clamp(next[i].x + dx * weight, 0, 1);
      next[i].y = clamp(next[i].y + dy * weight, 0, 1);
    }
    state.points = next;
    try {
      state.draft = makeDraft(next);
      state.error = "";
      V.ui.drawBuilder();
    } catch (error) {
      state.draft = null;
      state.error = error.message;
    }
    updateFields(); drawSoon();
  }
  function undo() {
    if (!state?.history.length) return;
    const points = state.history.pop();
    const selected = state.handles[state.selected];
    state.points = points;
    state.handles = handlesFor({...state.base,sketch:points});
    state.selected = Math.max(0,state.handles.indexOf(selected));
    try { state.draft = makeDraft(points); state.error = ""; }
    catch (error) { state.draft = null; state.error = error.message; }
    field("undo").disabled = !state.history.length;
    fillPoints(); updateFields(); drawSoon(); V.ui.drawBuilder();
  }
  function remove() {
    if (!state || isRib(state.base) || state.points.length <= 3) return;
    remember();
    state.points.splice(state.handles[state.selected], 1);
    state.handles = handlesFor({ ...state.base, sketch: state.points });
    state.selected = Math.min(state.selected, state.handles.length - 1);
    try { state.draft = makeDraft(state.points); state.error = ""; }
    catch (error) { state.draft = null; state.error = error.message; }
    fillPoints(); updateFields(); drawSoon(); V.ui.drawBuilder();
  }
  function fillPoints() {
    const select = field("point");
    select.replaceChildren();
    state.handles.forEach((index, i) => select.add(new Option("Точка " + (i + 1) + " · " + fmt(state.points[index].x * state.base.size.x * 1000) + " мм", String(i))));
    select.value = String(state.selected);
  }
  function updateFields() {
    if (!state) return;
    const point = state.points[state.handles[state.selected]];
    field("x").value = Number((point.x * state.base.size.x * 1000).toFixed(1));
    field("y").value = Number((point.y * state.base.size.y * 1000).toFixed(1));
    field("x").disabled = isRib(state.base);
    field("remove").disabled = isRib(state.base) || state.points.length <= 3;
    field("split").disabled = isRib(state.base) || state.points.length >= 64 || !!state.request;
    field("save").disabled = !state.draft || !!state.request;
    field("exact").hidden = !needsExact(state);
    field("exact").disabled = !!state.request;
    field("exact").textContent = state.request ? "Перестраиваем…" : "Показать точное тело";
    field("undo").disabled = !state.history.length;
    field("error").textContent = state.error;
    const ys = state.points.map(p => p.y);
    field("thickness").textContent = fmt((Math.max(...ys) - Math.min(...ys)) * state.base.size.y * 1000) + " мм";
    if (!state.draft) field("mass").textContent = "—";
    else if (needsExact(state)) field("mass").textContent = "После пересчёта";
    else {
      try { field("mass").textContent = fmt(V.core.massProps(modelWithDraft(V.ui.State.model)).total * 1000) + " г"; }
      catch { field("mass").textContent = "—"; }
    }
    field("point").value = String(state.selected);
  }
  function view() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const exaggeration = isRib(state.base) ? 4 : 1;
    const sx = Math.max(1, width - 64) / (state.base.size.x * 1000);
    const sy = Math.max(1, height - 90) / (state.base.size.y * 1000 * exaggeration);
    const scale = Math.min(sx, sy);
    return { width, height, scale, exaggeration, x0: 32 + (Math.max(1, width - 64) - state.base.size.x * 1000 * scale) / 2, cy: height / 2 };
  }
  function project(point, v) {
    return { x: v.x0 + point.x * state.base.size.x * 1000 * v.scale,
      y: v.cy - (point.y - .5) * state.base.size.y * 1000 * v.scale * v.exaggeration };
  }
  function unproject(x, y, v) {
    return { x: (x - v.x0) / (state.base.size.x * 1000 * v.scale),
      y: .5 - (y - v.cy) / (state.base.size.y * 1000 * v.scale * v.exaggeration) };
  }
  function drawSoon() {
    if (frame || !state) return;
    frame = requestAnimationFrame(() => { frame = 0; draw(); });
  }
  function draw() {
    if (!state || panel.hidden) return;
    const v = view();
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(v.width * dpr));
    canvas.height = Math.max(1, Math.round(v.height * dpr));
    const ctx = canvas.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, v.width, v.height);
    ctx.strokeStyle = "#dce1d9"; ctx.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
      const x = v.x0 + i / 10 * state.base.size.x * 1000 * v.scale;
      ctx.beginPath(); ctx.moveTo(x, 20); ctx.lineTo(x, v.height - 23); ctx.stroke();
    }
    ctx.setLineDash([3, 4]); ctx.strokeStyle = "#aebbad";
    ctx.beginPath(); ctx.moveTo(15, v.cy); ctx.lineTo(v.width - 15, v.cy); ctx.stroke(); ctx.setLineDash([]);
    const pts = state.points.map(p => project(p, v));
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath();
    ctx.fillStyle = state.error ? "#f8dfd9" : "#e8d3b5"; ctx.fill();
    ctx.lineWidth = 1.8; ctx.strokeStyle = state.error ? "#bc4b36" : "#613f2e"; ctx.stroke();
    for (let i = 0; i < state.handles.length; i++) {
      const p = pts[state.handles[i]], active = i === state.selected;
      ctx.beginPath(); ctx.arc(p.x, p.y, active ? 6.2 : 4.1, 0, Math.PI * 2);
      ctx.fillStyle = active ? "#e26532" : "#f7f6ef"; ctx.fill();
      ctx.lineWidth = active ? 2 : 1.3; ctx.strokeStyle = active ? "#e26532" : "#855d44"; ctx.stroke();
    }
    ctx.fillStyle = "#526055"; ctx.font = '11px "JetBrains Mono", monospace';
    ctx.fillText("0", v.x0, v.height - 9);
    ctx.textAlign = "right"; ctx.fillText(fmt(state.base.size.x * 1000) + " мм", v.width - 26, v.height - 9);
  }
  function pointerPosition(event) {
    const r = canvas.getBoundingClientRect(); return { x: event.clientX - r.left, y: event.clientY - r.top };
  }
  function pointerDown(event) {
    if (!state || event.button !== 0) return;
    const p = pointerPosition(event), v = view();
    let hit = -1, best = 16;
    state.handles.forEach((index, i) => {
      const h = project(state.points[index], v), d = Math.hypot(h.x - p.x, h.y - p.y);
      if (d < best) { best = d; hit = i; }
    });
    if (hit < 0) return;
    state.selected = hit;
    state.drag = { pointer: event.pointerId, index: state.handles[hit], points: copy(state.points) };
    remember(); updateFields(); drawSoon();
    canvas.setPointerCapture(event.pointerId);
  }
  function pointerMove(event) {
    if (!state?.drag || event.pointerId !== state.drag.pointer) return;
    const p = pointerPosition(event), v = view(), n = unproject(p.x, p.y, v);
    edit(state.drag.index, n.x, n.y, state.drag.points);
  }
  function pointerUp(event) {
    if (!state?.drag || event.pointerId !== state.drag.pointer) return;
    state.drag = null;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  }
  function insert(event) {
    if (!state || isRib(state.base) || state.points.length >= 64) return;
    const p = pointerPosition(event), v = view(), n = unproject(p.x, p.y, v);
    let best = Infinity, at = 0;
    for (let i = 0; i < state.points.length; i++) {
      const a = project(state.points[i], v), b = project(state.points[(i + 1) % state.points.length], v);
      const t = clamp(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (Math.hypot(b.x - a.x, b.y - a.y) ** 2 || 1), 0, 1);
      const distance = Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y));
      if (distance < best) { best = distance; at = i + 1; }
    }
    insertPoint(at,{ x: clamp(n.x, 0, 1), y: clamp(n.y, 0, 1) });
  }
  function splitEdge(){
    if(!state||field("split").disabled)return;
    const index=state.handles[state.selected], points=state.points;
    const {x:sx,y:sy}=state.base.size;
    const metres=point=>[point.x*sx,point.y*sy];
    const a=metres(points[index]),b=metres(points[(index+1)%points.length]);
    const [mx,my]=a.map((value,i)=>(value+b[i])/2);
    const dx=b[0]-a[0],dy=b[1]-a[1];
    const segments=VZToubkal.splitLine({a:a.map(n=>n*1000),b:b.map(n=>n*1000)},[{
      kind:"line",a:[(mx-dy)*1000,(my+dx)*1000],b:[(mx+dy)*1000,(my-dx)*1000]
    }]);
    if(segments.length!==2)return;
    const [x,y]=segments[0].b;
    insertPoint(index+1,{x:x/(sx*1000),y:y/(sy*1000)});
  }
  function insertPoint(at,point){
    remember(); state.points.splice(at, 0, point);
    state.handles = handlesFor({ ...state.base, sketch: state.points });
    if(!state.handles.includes(at))state.handles.push(at);
    state.handles.sort((a,b)=>a-b);
    state.selected = state.handles.indexOf(at);
    try { state.draft = makeDraft(state.points); state.error = ""; }
    catch (error) { state.draft = null; state.error = error.message; }
    fillPoints(); updateFields(); drawSoon(); V.ui.drawBuilder();
  }
  function keyDown(event) {
    if (!state || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const index = state.handles[state.selected], p = state.points[index];
    const step = event.shiftKey ? 2 : .5;
    remember();
    edit(index, p.x + (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0) / (state.base.size.x * 1000),
      p.y + (event.key === "ArrowUp" ? step : event.key === "ArrowDown" ? -step : 0) / (state.base.size.y * 1000));
  }
  function open(id) {
    if (!panel) createPanel();
    if (state) close();
    const existing = id ? selectedPart(id) : null;
    if (id && (!existing || existing.type !== "sketch")) throw Error("Для этой детали нет редактируемого контура.");
    const base = existing || (() => {
      const part = V.customParts.sample("sketch", V.ui.State.model.parts?.length || 0);
      part.name = "Свой контур";
      part.material = "balsa"; part.color = "#cfaa78";
      part.size = { x: .12, y: .035, z: .004 };
      part.position.z = V.ui.State.model.fuselage.height / 2 + part.size.z / 2;
      part.sketch = [{ x: 0, y: .45 }, { x: .22, y: .9 }, { x: .72, y: .88 }, { x: 1, y: .5 }, { x: .72, y: .12 }, { x: .22, y: .1 }];
      return part;
    })();
    const points = copy(base.sketch);
    state = { id: base.id, base, points, handles: handlesFor(base), selected: 0,
      draft: copy(base), newPart: !existing, history: [], error: "", drag: null };
    byId("scr-builder").classList.add("part-contour-mode");
    byId("scr-builder").classList.remove("pc-mobile-preview");
    panel.hidden = false;
    field("mobile-preview").textContent = "3D";
    field("mobile-preview").setAttribute("aria-pressed", "false");
    byId("scr-builder").querySelector(".studio-tree").inert = true;
    byId("scr-builder").querySelector(".inspector").inert = true;
    byId("pc-title").textContent = existing ? existing.name : "Новая деталь по контуру";
    field("dimensions").textContent = "X " + fmt(base.size.x * 1000) + " мм / Y " + fmt(base.size.y * 1000) + " мм";
    field("scale").textContent = isRib(base) ? "Вертикаль ×4 для правки" : "Масштаб X/Y 1:1";
    field("hint").textContent = isRib(base)
      ? "Перемещайте оранжевые точки вверх и вниз. Точное тело перестраивается с прежним отверстием."
      : base.cad?.kind === "profile-solid"
        ? "Изменяйте точки заготовки. Для 3D-предпросмотра и новой массы пересчитайте точное тело."
        : "Перемещайте точки. «Разделить ребро» добавляет точку между выбранной и следующей.";
    fillPoints(); updateFields(); drawSoon();
    requestAnimationFrame(() => { drawSoon(); V.ui.drawBuilder(); });
    canvas.focus({ preventScroll: true });
  }
  function close() {
    if (!state) return;
    state.request?.abort();
    state = null; panel.hidden = true;
    byId("scr-builder").classList.remove("part-contour-mode", "pc-mobile-preview");
    byId("scr-builder").querySelector(".studio-tree").inert = false;
    byId("scr-builder").querySelector(".inspector").inert = false;
    requestAnimationFrame(() => V.ui.drawBuilder());
  }
  async function buildExact(editing) {
    if (editing.request) return false;
    if (!needsExact(editing)) return true;
    const draft = editing.draft, model = V.ui.State.model;
    const request = editing.request = new AbortController();
    editing.error = "";
    updateFields();
    try {
      const {kind,holeRadiusM,holes,operations}=editing.base.cad;
      const cad=kind==="airfoil-rib"?
        (await V.cadBridge.rib(draft,holeRadiusM,request.signal,{preserve:true})).cad:
        await V.cadBridge.solid(draft,holes,request.signal,operations);
      if (state !== editing || request.signal.aborted) return false;
      if (model !== V.ui.State.model || draft !== editing.draft)
        throw Error("Контур изменился во время расчёта. Выполните пересчёт ещё раз.");
      editing.draft = {...draft, cad};
      return true;
    } catch (error) {
      if (state === editing && !request.signal.aborted) editing.error = error.message;
      return false;
    } finally {
      if (state === editing) { editing.request = null; updateFields(); }
    }
  }
  async function save() {
    if (!state?.draft || state.request) return;
    if (!state.newPart && JSON.stringify(state.points) === JSON.stringify(state.base.sketch)) {
      close(); V.ui.toast("Контур не изменён."); return;
    }
    const editing=state;
    if (!await buildExact(editing) || state !== editing) return;
    const part=editing.draft, model=V.ui.State.model;
    try {
      const next = editing.newPart ? [...(model.parts || []), part] : model.parts.map(p => p.id === part.id ? part : p);
      V.customParts.writeParts(next, part.id);
      const saved=V.ui.save();
      close(); V.ui.renderTree(); V.ui.renderInspector(); V.ui.drawBuilder();
      V.ui.toast(saved?"Контур сохранён. Геометрия и масса обновлены.":
        "Контур применён, но браузер не записал проект. Скачайте проект или повторите сохранение.");
    } catch (error) {
      if(state===editing){editing.error=error.message;updateFields();}
    }
  }
  V.partContour = { open, close, preview: modelWithDraft };
})(globalThis);
