/* Живой конструктор: движение камеры, подсказки и следующий шаг сборки.
   Модуль ничего не перерисовывает сам: он двигает состояние вида и просит
   app-ui перерисовать сцену, поэтому остаётся совместимым с любой моделью. */
(function (root) {
  "use strict";
  const VZ = root.VZ;
  if (!VZ || !VZ.ui) return;

  const $ = (id) => document.getElementById(id);
  const screen = () => VZ.ui.State.screen;
  const edgeEditing = () => VZ.studioSolid.isWorkbench() || VZ.studioParts.isPickingEdge();
  const reduced = () => !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const VIEWS = {
    iso: { yaw: 0.76, pitch: 0.68 },
    top: { yaw: 0, pitch: Math.PI / 2 - 0.001 },
    side: { yaw: -Math.PI / 2 + 0.24, pitch: 0.11 },
    front: { yaw: 0, pitch: 0.001 }
  };
  const EASE_OUT = (t) => 1 - Math.pow(1 - t, 3);
  const EASE_IN_OUT = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  let frame = 0;

  function draw() {
    if (screen() === "builder" && !root.document.hidden) VZ.ui.drawBuilder();
  }

  function stop() {
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
  }

  /** Плавно ведёт число к цели; при reduced motion сразу ставит итог. */
  function animate(duration, step, ease = EASE_OUT) {
    stop();
    if (reduced() || duration <= 0) { step(1); return; }
    const start = performance.now();
    const tick = (now) => {
      if(edgeEditing()){frame=0;return;}
      const t = Math.min(1, (now - start) / duration);
      step(ease(t));
      if (t < 1) frame = requestAnimationFrame(tick);
      else frame = 0;
    };
    frame = requestAnimationFrame(tick);
  }

  /* ---------- камера: поворот между видами, вписывание, зум ---------- */

  function wireCamera() {
    const seg = $("viewseg");
    if (seg) {
      seg.addEventListener("click", (event) => {
        if(edgeEditing()){stop();return;}
        const button = event.target.closest("[data-view]");
        const to = button && VIEWS[button.dataset.view];
        if (!to) return;
        const state = VZ.ui.State;
        const from = VIEWS[state.viewMode] || VIEWS.iso;
        const absYaw = from.yaw + (state.userYaw || 0);
        const absPitch = clamp(from.pitch + (state.userPitch || 0), -1.4, 1.4);
        queueMicrotask(() => {
          const s = VZ.ui.State;
          if (s.screen !== "builder" || edgeEditing()) return;
          const y0 = absYaw - to.yaw;
          const p0 = clamp(absPitch - to.pitch, -1.4, 1.4);
          s.userYaw = y0;
          s.userPitch = p0;
          draw();
          animate(420, (k) => {
            s.userYaw = y0 * (1 - k);
            s.userPitch = p0 * (1 - k);
            draw();
          });
        });
      }, true);
    }

    const fit = $("studio-fit");
    if (fit) {
      fit.addEventListener("click", () => {
        if(edgeEditing()){stop();return;}
        const s = VZ.ui.State;
        const from = s.view.dist;
        queueMicrotask(() => {
          if (s.screen !== "builder" || edgeEditing() || Math.abs(from - 1) < 0.01) { draw(); return; }
          s.view.dist = from;
          animate(420, (k) => { s.view.dist = from + (1 - from) * k; draw(); });
        });
      }, true);
    }

    // документ срабатывает раньше обработчика сцены, поэтому здесь ещё виден прежний масштаб
    root.document.addEventListener("wheel", (event) => {
      const canvas = $("builder-canvas");
      if (!canvas || !canvas.contains(event.target)) return;
      const s = VZ.ui.State;
      if (s.screen !== "builder" || edgeEditing()) return;
      const from = s.view.dist;
      queueMicrotask(() => {
        const to = s.view.dist;
        if (s.screen !== "builder" || edgeEditing() || Math.abs(to - from) < 1e-4) return;
        s.view.dist = from;
        animate(190, (k) => { s.view.dist = from + (to - from) * k; draw(); });
      });
    }, { capture: true, passive: true });

    const explode = $("explode-toggle");
    if (explode) {
      explode.addEventListener("click", () => {
        const before = Number(VZ.ui.State.explode) || 0;
        queueMicrotask(() => {
          const s = VZ.ui.State;
          if (s.screen !== "builder" || edgeEditing() || !!s.explode === !!before) return;
          const target = s.explode ? 1 : 0;
          animate(520, (k) => {
            s.explode = before + (target - before) * k;
            draw();
          }, EASE_IN_OUT);
        });
      }, true);
    }
  }

  /* ---------- неторопливый показ модели, пока её не трогают ---------- */

  let idleTimer = 0, idleFrame = 0, idleLeft = 0, lastActive = 0;

  function stopIdle() {
    clearTimeout(idleTimer);
    idleTimer = 0;
    if (idleFrame) { cancelAnimationFrame(idleFrame); idleFrame = 0; }
  }

  function startIdle() {
    idleTimer = 0;
    if (reduced() || screen() !== "builder" || root.document.hidden || edgeEditing() || root.document.documentElement.hasAttribute("data-classroom-style")) return;
    if (VZ.studioParts?.isPlacing?.() || VZ.studioParts?.isMoving?.()) return;
    idleLeft = 9000;
    let last = performance.now(), sinceDraw = 40;
    const tick = (now) => {
      const state = VZ.ui.State;
      if (state.screen !== "builder" || root.document.hidden || reduced() || frame || edgeEditing() || root.document.documentElement.hasAttribute("data-classroom-style")) { idleFrame = 0; return; }
      const dt = Math.min(64, now - last);
      last = now;
      idleLeft -= dt;
      sinceDraw += dt;
      if (idleLeft <= 0) { idleFrame = 0; return; }
      state.userYaw = (state.userYaw || 0) + dt * 0.00012;
      if (sinceDraw >= 40) { sinceDraw = 0; VZ.ui.drawBuilder(); }
      idleFrame = requestAnimationFrame(tick);
    };
    idleFrame = requestAnimationFrame(tick);
  }

  function idleLater() {
    stopIdle();
    idleTimer = setTimeout(startIdle, 9000);
  }

  function noteActivity() {
    const now = performance.now();
    if (now - lastActive < 500) return;
    lastActive = now;
    idleLater();
  }

  function wireIdle() {
    const canvas = $("builder-canvas");
    for (const type of ["pointerdown", "pointermove", "wheel", "keydown"]) {
      canvas?.addEventListener(type, noteActivity, { passive: true });
    }
    root.document.addEventListener("visibilitychange", () => {
      if (root.document.hidden) stopIdle(); else idleLater();
    });
  }

  /* ---------- подсказки первого запуска ---------- */

  const TIPS = [
    { icon: "orbit", text: "Перетащите фон, чтобы повернуть вид модели." },
    { icon: "zoom-in", text: "Колесо мыши — ближе и дальше." },
    { icon: "move", text: "Потяните деталь прямо на модели — она сдвинется." }
  ];

  function coachCard() {
    let card = document.querySelector(".studio-coach");
    if (card) return card;
    const stage = document.querySelector("#scr-builder .stagewrap");
    if (!stage) return null;
    card = document.createElement("section");
    card.className = "studio-coach";
    card.id = "studio-coach";
    card.setAttribute("aria-label", "Как управлять моделью");
    card.innerHTML =
      '<div class="coach-head"><span class="coach-kicker">Как управлять</span>' +
      '<button type="button" class="coach-close" aria-label="Скрыть подсказки" title="Скрыть подсказки">' + VZ.lucide.svg("x", 16) + '</button></div>' +
      "<ul>" + TIPS.map((tip) => "<li><i>" + VZ.lucide.svg(tip.icon, 18) + "</i><span>" + tip.text + "</span></li>").join("") + "</ul>" +
      '<button type="button" class="coach-ok">Понятно</button>';
    stage.append(card);
    card.hidden = true;
    card.querySelector(".coach-close").addEventListener("click", hideCoach);
    card.querySelector(".coach-ok").addEventListener("click", hideCoach);
    return card;
  }

  function showCoach() {
    const card = coachCard();
    if (!card) return;
    card.hidden = false;
    requestAnimationFrame(() => card.classList.add("in"));
    $("studio-help")?.setAttribute("aria-expanded", "true");
  }

  function hideCoach() {
    const card = document.querySelector(".studio-coach");
    if (!card) return;
    card.classList.remove("in");
    $("studio-help")?.setAttribute("aria-expanded", "false");
    setTimeout(() => { if (!card.classList.contains("in")) card.hidden = true; }, 220);
  }

  function wireCoach() {
    const card = coachCard();
    $("builder-canvas")?.addEventListener("pointerdown", () => {
      if (card && !card.hidden) hideCoach();
    }, { passive: true });
    $("studio-help")?.addEventListener("click", () => {
      if (card && !card.hidden) hideCoach();
      else showCoach();
    });
  }

  /* ---------- следующий шаг сборки ---------- */

  const STEPS = [
    { id: "wing", name: "Крыло", icon: "wing", hint: "Две консоли дают подъёмную силу.",
      done: (m) => !!(m.wing?.leftInstalled && m.wing?.rightInstalled),
      apply: (m) => { if (!m.wing) return; m.wing.leftInstalled = true; m.wing.rightInstalled = true; } },
    { id: "htail", name: "Оперение", icon: "htail", hint: "Стабилизатор и киль держат курс.",
      done: (m) => !!m.tail?.installed,
      apply: (m) => { if (m.tail) m.tail.installed = true; } },
    { id: "prop", name: "Мотор и винт", icon: "prop", hint: "Винт тянет самолёт вперёд.",
      done: (m) => !!m.prop?.installed,
      apply: (m) => { if (m.prop) m.prop.installed = true; } },
    { id: "gear", name: "Шасси", icon: "gear", hint: "Три опоры — для разбега по полосе.",
      done: (m) => !!m.gear?.installed || !!VZ.gearAssembly?.active?.(m),
      apply: (m) => { if (m.gear) m.gear.installed = true; } }
  ];

  let busy = false;
  let wasDone = null;
  let lastSig = "";
  let queued = 0;

  function queueNext() {
    if (queued) return;
    queued = requestAnimationFrame(() => { queued = 0; try { renderNext(); } catch {} });
  }

  function cardHost() {
    const inspector = document.querySelector("#scr-builder .inspector");
    if (!inspector) return null;
    let card = inspector.querySelector(".studio-next");
    if (card) return card;
    const actions = inspector.querySelector(".studio-actions");
    if (!actions) return null;
    card = document.createElement("section");
    card.className = "studio-next";
    card.setAttribute("aria-label", "Сборка: следующий шаг");
    inspector.insertBefore(card, actions);
    card.addEventListener("click", onCardClick);
    return card;
  }

  function renderNext() {
    const card = cardHost();
    if (!card || screen() !== "builder") return;
    if (VZ.ui.State.editor === "assembly" || VZ.ui.State.editor === "blender") { card.hidden = true; lastSig = ""; return; }
    card.hidden = false;
    if (!card.innerHTML) lastSig = "";
    const model = VZ.ui.State.model;
    if (!model || !model.wing) return;
    const done = STEPS.filter((step) => step.done(model));
    const next = STEPS.find((step) => !step.done(model));
    const sig = done.length + "|" + (next ? next.id : "done");
    if (sig === lastSig) return;
    lastSig = sig;
    const justFinished = done.length === STEPS.length && wasDone !== null && wasDone < STEPS.length;
    wasDone = done.length;

    card.dataset.state = next ? "next" : "done";
    if (!next) {
      card.innerHTML =
        '<div class="sn-top"><span class="sn-kicker">Сборка <b>' + done.length + "/" + STEPS.length + '</b></span>' +
        '<span class="sn-dots" aria-hidden="true">' + STEPS.map(() => "<i class=\"on\"></i>").join("") + "</span></div>" +
        '<div class="sn-row"><span class="sn-icon">' + svg('<path d="m4 12 5 5L20 6"/>') + "</span>" +
        '<span class="sn-copy"><b>Всё на месте</b><small>Проверьте модель в аэродинамической трубе.</small></span></div>' +
      '<div class="sn-actions"><button type="button" class="sn-go" data-sn="tube">'+VZ.lucide.svg("flask-conical",14)+' Испытать в трубе</button></div>';
      if (justFinished) {
        card.classList.add("just-done");
        setTimeout(() => card.classList.remove("just-done"), 900);
        VZ.ui.toast("Самолёт собран — можно в трубу");
      }
      return;
    }
    card.innerHTML =
      '<div class="sn-top"><span class="sn-kicker">Сборка <b>' + done.length + "/" + STEPS.length + '</b></span>' +
      '<span class="sn-dots" aria-hidden="true">' + STEPS.map((step) => "<i class=\"" + (step.done(model) ? "on" : "") + "\"></i>").join("") + "</span></div>" +
      '<div class="sn-row"><span class="sn-icon">' + VZ.studio.icon(next.icon) + "</span>" +
      '<span class="sn-copy"><b>' + next.name + "</b><small>" + next.hint + "</small></span></div>" +
      '<div class="sn-actions"><button type="button" class="sn-go" data-sn="install" data-step="' + next.id + '">'+VZ.lucide.svg("link-2",14)+' Поставить</button>' +
      '<button type="button" class="sn-open" data-sn="open" data-step="' + next.id + '">Настроить</button></div>';
  }

  async function install(id) {
    const step = STEPS.find((item) => item.id === id);
    const base = VZ.ui.State.model;
    if (!step || !base || busy || step.done(base)) return;
    busy = true;
    const card = document.querySelector(".studio-next");
    card?.classList.add("busy");
    const go = card?.querySelector(".sn-go");
    if (go) go.textContent = "Ставим…";
    try {
      const next = structuredClone(base);
      step.apply(next);
      const ok = await VZ.ui.applyAssembly(base, next, step.id);
      if (ok) {
        VZ.ui.toast(step.name + " на месте");
        VZ.ui.renderAll();
      }
    } catch (error) {
      VZ.ui.toast(error.message);
    } finally {
      busy = false;
      card?.classList.remove("busy");
      renderNext();
      document.querySelector(".studio-next .sn-go")?.focus({ preventScroll: true });
    }
  }

  function onCardClick(event) {
    const button = event.target.closest("[data-sn]");
    if (!button || busy) return;
    const action = button.dataset.sn;
    if (action === "tube") { VZ.ui.go("lab"); return; }
    if (action === "install") { install(button.dataset.step); return; }
    if (action === "open") {
      const id = button.dataset.step === "wing" ? "wing" : button.dataset.step;
      VZ.ui.selectBuilderPart(id);
      renderNext();
    }
  }

  /* ---------- что это за деталь ---------- */

  const NOTES = {
    wing: "Несёт самолёт в воздухе. Больше размах — плавнее полёт.",
    wingL: "Длину левой консоли можно менять отдельно.",
    wingR: "Длину правой консоли можно менять отдельно.",
    upperWing: "Верхнее крыло биплана: добавляет площадь и подъём.",
    fuselage: "Корпус: в нём мотор, груз и все крепления.",
    htail: "Стабилизатор держит нос по горизонту.",
    vtail: "Киль не даёт самолёту вилять в стороны.",
    prop: "Мотор с винтом тянет модель вперёд.",
    gear: "Шасси — три опоры для разбега по полосе.",
    ballast: "Груз двигает центр масс: от него зависит устойчивость.",
    skin: "Обшивка: бумага легче, пенокартон прочнее.",
    "new-part": "Соберите деталь из простых форм и поставьте её на модель."
  };

  function noteFor(selection) {
    if (!selection) return "";
    if (selection.startsWith("custom-")) return NOTES["new-part"];
    return NOTES[selection] || "";
  }

  function renderNote() {
    const header = document.querySelector("#scr-builder .studio-inspector-title");
    if (!header) return;
    const text = noteFor(VZ.ui.State.selection);
    let note = header.nextElementSibling;
    if (!note || !note.classList.contains("studio-part-note")) {
      if (!text) return;
      note = document.createElement("p");
      note.className = "studio-part-note";
      header.insertAdjacentElement("afterend", note);
    }
    if (note.textContent !== text) note.textContent = text;
    note.hidden = !text;
  }

  let noteQueued = false;
  function queueNote() {
    if (noteQueued) return;
    noteQueued = true;
    queueMicrotask(() => { noteQueued = false; try { renderNote(); } catch {} });
  }

  /* ---------- подключение ---------- */

  let revealed = false;

  function reveal() {
    if (revealed) return;
    revealed = true;
    const s = VZ.ui.State;
    if (reduced() || !s.view || s.view.dist !== 1) return;
    s.view.dist = 1.12;
    animate(620, (k) => { s.view.dist = 1.12 - 0.12 * k; draw(); });
  }

  function boot() {
    if (!$("scr-builder") || !$("builder-canvas")) return;
    wireCamera();
    wireIdle();
    wireCoach();
    idleLater();
    renderNext();
    renderNote();
    if (screen() === "builder") setTimeout(reveal, 260);

    const inspector = document.querySelector("#scr-builder .inspector");
    if (inspector && root.MutationObserver) {
      new MutationObserver(() => { queueNote(); queueNext(); }).observe(inspector, { childList: true, subtree: true, characterData: true });
    }

    const builder = $("scr-builder");
    if (builder && root.MutationObserver) {
      new MutationObserver(() => {
        if (screen() === "builder") {
          idleLater();
          queueNext();
          queueNote();
          if (!revealed) setTimeout(reveal, 220);
        } else stopIdle();
      }).observe(builder, { attributes: true, attributeFilter: ["class"] });
    }

    const editor = VZ.editor;
    if (editor && typeof editor.remember === "function" && !editor.__studioLife) {
      const remember = editor.remember;
      editor.remember = function () {
        const out = remember.apply(this, arguments);
        queueNext();
        return out;
      };
      editor.__studioLife = true;
    }

    if (typeof VZ.ui.renderAll === "function" && !VZ.ui.__studioLife) {
      const renderAll = VZ.ui.renderAll;
      VZ.ui.renderAll = function () {
        const out = renderAll.apply(this, arguments);
        queueNext();
        return out;
      };
      VZ.ui.__studioLife = true;
    }
  }

  VZ.studioCamera = {
    views: VIEWS,
    interrupt() { stop(); stopIdle(); }
  };

  if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", boot);
  else boot();
})(typeof globalThis !== "undefined" ? globalThis : this);
