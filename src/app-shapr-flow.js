/* ============================================================
   ВЗЛЁТ LAB · SHAPR3D × ONSHAPE × MACHINA WORKFLOW (app-shapr-flow.js)
   1. Единый переключатель трёх способов работы с одним самолётом:
      «Исследовать · Конструировать · Испытать»
   2. Чистая панель слоёв Shapr3D / Onshape на сцене Конструктора:
      Внешний вид · Прозрачно · Силовой каркас · Разнос · Чертёж А3 · Поток в трубе
   3. Витрина 115 реальных многоузловых 3D-самолётов (GLB до 261 детали,
      без ИИ-генерации) с мгновенным открытием в Machina-стиле (Explode + X-ray).
   ============================================================ */
(function (root) {
  "use strict";
  const VZ = (root.VZ = root.VZ || {});

  const FEATURED_REAL_GLBS = [
    { query: "Cessna 152", name: "Cessna 152 II (1978)", cat: "trainer", thumbnail: "assets/photos/catalog/c152.webp", nodes: 261, tris: "44 347", repo: "awall086/c152", desc: "Двери с замками, закрылки, элероны, рули, кабина и стойки шасси." },
    { query: "Boeing 767", name: "Boeing 767-300", cat: "airliner", thumbnail: "assets/photos/catalog/767-300.webp", nodes: 222, tris: "20 395", repo: "FGMEMBERS/767-300", desc: "Дальнемагистральный лайнер: механизация крыла, пилоны, мотогондолы, тележки шасси." },
    { query: "Cessna 170", name: "Cessna 170B", cat: "trainer", thumbnail: "assets/photos/catalog/c170b.webp", nodes: 221, tris: "48 604", repo: "FGMEMBERS/c170b", desc: "Классический цельнометаллический высокоплан с полной детализацией узлов." },
    { query: "Cessna 337", name: "Cessna 337 Skymaster", cat: "record", thumbnail: "assets/photos/catalog/Cessna337.webp", nodes: 214, tris: "98 034", repo: "FGMEMBERS/Cessna337", desc: "Двухбалочная схема «тяни-толкай» с носовым и толкающим винтами." },
    { query: "Boeing 737", name: "Boeing 737-300", cat: "airliner", thumbnail: "assets/photos/catalog/737-300.webp", nodes: 191, tris: "49 427", repo: "FGMEMBERS/737-300", desc: "Самый массовый реактивный лайнер: предкрылки, реверс, закрылки, кабина." },
    { query: "Boeing 787", name: "Boeing 787-8 Dreamliner", cat: "airliner", thumbnail: "assets/photos/catalog/787-8.webp", nodes: 171, tris: "28 759", repo: "FGMEMBERS/787-8", desc: "Современное гибкое стреловидное крыло и зубчатые шевроны гондол." },
    { query: "PA-22", name: "Piper PA-22 Tri-Pacer", cat: "trainer", thumbnail: "assets/photos/catalog/pa22.webp", nodes: 160, tris: "15 156", repo: "FGMEMBERS/pa22", desc: "Подкосный высокоплан с открывающимися дверями, подкосами и приборами." },
    { query: "Tu-114", name: "Туполев Ту-114", cat: "airliner", thumbnail: "assets/photos/catalog/TU-114.webp", nodes: 117, tris: "16 004", repo: "FGMEMBERS/TU-114", desc: "Флагман ОКБ Туполева с четырьмя ТВД НК-12 и соосными винтами." },
    { query: "Tu-134", name: "Туполев Ту-134", cat: "airliner", thumbnail: "assets/photos/catalog/Tu-134.webp", nodes: 73, tris: "46 545", repo: "FGMEMBERS/Tu-134", desc: "Стреловидное крыло 35°, Т-образное оперение и хвостовые двигатели." },
    { query: "ASK 21", name: "Schleicher ASK 21", cat: "trainer", thumbnail: "assets/photos/catalog/ASK21.webp", nodes: 58, tris: "35 502", repo: "MrChillStorm/ASK21", desc: "Двухместный учебный планер: откидной фонарь, воздушные тормоза, кабина." },
    { query: "Blériot XI", name: "Blériot XI (1909)", cat: "pioneer", thumbnail: "assets/photos/catalog/bleriot-XI.webp", nodes: 63, tris: "79 167", repo: "FGMEMBERS/bleriot-XI", desc: "Моноплан перелёта через Ла-Манш: открытый деревянный каркас и расчалки." },
    { query: "14-bis", name: "Santos-Dumont 14-bis (1906)", cat: "pioneer", thumbnail: "assets/photos/catalog/14bis.webp", nodes: 24, tris: "21 526", repo: "FGMEMBERS/14bis", desc: "Коробчатый биплан схемы «утка» на заре мировой авиации." }
  ];

  const LAYER_META = [
    { id: "solid", label: "Обшивка", title: "Внешний вид обшивки", icon: "box" },
    { id: "xray", label: "Прозрачно", title: "Прозрачная обшивка (X-ray)", icon: "eye" },
    { id: "frame", label: "Каркас", title: "Силовой набор: нервюры, лонжерон, шпангоуты", icon: "grid-2x2" },
    { id: "explode", label: "Разнос", title: "Послойная разборка узлов (Exploded View)", icon: "boxes" }
  ];

  let activeCat = "all";

  function modeForScreen(scr) {
    if (scr === "aircraft" || scr === "hangar" || scr === "lessons" || scr === "paper-planes") return "explore";
    if (scr === "lab" || scr === "uch-dere" || scr === "flight" || scr === "breakdown") return "test";
    return "build";
  }

  function syncTopWorkflowPill() {
    const doc = root.document;
    if (!doc) return;
    const scr = VZ.ui?.State?.screen || "builder";
    const curMode = modeForScreen(scr);
    doc.querySelectorAll("[data-sf-mode]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.sfMode === curMode));
    });
    syncBuilderLayerBar();
  }

  function mountTopWorkflowPill() {
    const doc = root.document;
    if (!doc || doc.getElementById("sf-workflow-pill")) return;
    const topbar = doc.querySelector(".topbar");
    const tabs = topbar?.querySelector(".tabs");
    if (!topbar || !tabs) return;

    const pill = doc.createElement("div");
    pill.id = "sf-workflow-pill";
    pill.className = "sf-workflow-pill";
    pill.setAttribute("role", "group");
    pill.setAttribute("aria-label", "Три режима работы с самолётом");
    pill.innerHTML =
      `<button type="button" data-sf-mode="explore" title="Устройство, послойный 3D-разбор и каталог 115 реальных GLB-моделей">Исследовать</button>` +
      `<button type="button" data-sf-mode="build" title="Конструктор Shapr3D / Flyout: профиль-капля, каркас, детали">Конструировать</button>` +
      `<button type="button" data-sf-mode="test" title="Учебная аэротруба и полёт на полигоне 86">Испытать</button>`;

    topbar.insertBefore(pill, tabs);

    pill.querySelectorAll("[data-sf-mode]").forEach((btn) => {
      btn.onclick = () => {
        const mode = btn.dataset.sfMode;
        if (mode === "explore") VZ.ui?.go?.("aircraft");
        else if (mode === "build") VZ.ui?.go?.("builder");
        else if (mode === "test") VZ.ui?.go?.("lab");
        syncTopWorkflowPill();
      };
    });
    syncTopWorkflowPill();
  }

  /* ---------------- SHAPR3D ПАНЕЛЬ СЛОЁВ НА СЦЕНЕ КОНСТРУКТОРА ---------------- */
  function currentBuilderLayer() {
    const doc = root.document;
    const xBtn = doc?.getElementById("studio-interior");
    const interior = xBtn?.getAttribute("aria-pressed") === "true";
    const explode = Number(VZ.ui?.State?.explode) > 0;
    const frame = !!VZ.airframeAdvisor?.showFrame;
    if (explode) return "explode";
    if (frame && interior) return "frame";
    if (interior) return "xray";
    return "solid";
  }

  function setBuilderLayer(layer) {
    const doc = root.document;
    const ui = VZ.ui;
    if (!doc || !ui?.State) return;
    const xBtn = doc.getElementById("studio-interior");
    const expBtn = doc.getElementById("explode-toggle");

    if (layer === "drawing") {
      ui.go("drawing");
      return;
    }
    if (layer === "ansys") {
      ui.go("lab");
      setTimeout(() => {
        const ansysBtn = doc.querySelector('#airflow-display [data-flow-display="ansys"]');
        if (ansysBtn) ansysBtn.click();
      }, 40);
      return;
    }

    const setInterior = (on) => {
      if (xBtn) xBtn.setAttribute("aria-pressed", String(on));
    };
    const setExplode = (val) => {
      ui.State.explode = val;
      if (expBtn) expBtn.setAttribute("aria-pressed", String(val > 0));
    };

    if (layer === "solid") {
      setInterior(false);
      setExplode(0);
      if (VZ.airframeAdvisor) VZ.airframeAdvisor.showFrame = false;
    } else if (layer === "xray") {
      setInterior(true);
      setExplode(0);
      if (VZ.airframeAdvisor) VZ.airframeAdvisor.showFrame = false;
    } else if (layer === "frame") {
      setInterior(true);
      setExplode(0);
      if (VZ.airframeAdvisor) VZ.airframeAdvisor.showFrame = true;
    } else if (layer === "explode") {
      setInterior(false);
      setExplode(ui.State.explode > 0 ? 0 : 1);
    }
    syncBuilderLayerBar();
    ui.drawBuilder?.();
    VZ.dotMatrix?.triggerPlanePulse?.();
  }

  function syncBuilderLayerBar() {
    const doc = root.document;
    const bar = doc?.getElementById("sf-layer-bar");
    if (!bar) return;
    const active = currentBuilderLayer();
    bar.querySelectorAll("[data-sf-layer]").forEach((b) => {
      const k = b.dataset.sfLayer;
      if (k === "drawing" || k === "ansys") return;
      b.setAttribute("aria-pressed", String(k === active));
    });
  }

  function mountBuilderLayerBar() {
    const doc = root.document;
    if (!doc || doc.getElementById("sf-layer-bar")) return;
    const stage = doc.querySelector("#scr-builder .stagewrap");
    if (!stage) return;

    const bar = doc.createElement("div");
    bar.id = "sf-layer-bar";
    bar.className = "sf-layer-bar";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Поток слоёв самолёта");
    bar.innerHTML =
      `<span class="sf-flow-tag" aria-hidden="true">СЛОИ</span>` +
      LAYER_META.map(
        (m, idx) =>
          `<button type="button" data-sf-layer="${m.id}" aria-pressed="${idx === 0}" title="${m.title}">` +
          `${VZ.lucide.svg(m.icon, 13)}` +
          `<span>${m.label}</span></button>` +
          (idx < LAYER_META.length - 1 ? `<span class="sf-step-dot" aria-hidden="true"></span>` : "")
      ).join("") +
      `<span class="sf-sep" aria-hidden="true"></span>` +
      `<button type="button" data-sf-layer="drawing" title="Открыть чертёж А3 и нервюры 1:1">${VZ.lucide.svg("drafting-compass", 13)}<span>Чертёж</span></button>` +
      `<button type="button" data-sf-layer="ansys" title="Открыть поток частиц и оценку Cₚ в аэротрубе">${VZ.lucide.svg("wind", 13)}<span>Поток</span></button>`;

    stage.appendChild(bar);
    bar.querySelectorAll("[data-sf-layer]").forEach((btn) => {
      btn.onclick = () => setBuilderLayer(btn.dataset.sfLayer);
    });
  }

  /* ---------------- ВИТРИНА 115 РЕАЛЬНЫХ GLB В «УСТРОЙСТВЕ» ---------------- */
  function renderRealGlbShowcase() {
    const doc = root.document;
    if (!doc) return;
    const explorer = doc.getElementById("aircraft-explorer");
    if (!explorer) return;
    let host = doc.getElementById("sf-real-glb-shelf");
    if (!host) {
      host = doc.createElement("section");
      host.id = "sf-real-glb-shelf";
      host.className = "sf-glb-shelf";
      host.setAttribute("aria-label", "Модели из библиотеки FlightGear");
      explorer.appendChild(host);
    }

    const filtered = activeCat === "all"
      ? FEATURED_REAL_GLBS
      : FEATURED_REAL_GLBS.filter((item) => item.cat === activeCat || (activeCat === "dense" && item.nodes >= 160));

    const cats = [
      ["all", "Избранные сборки (12)"],
      ["dense", "Максимум деталей (160–261 узел)"],
      ["trainer", "Учебные и планеры"],
      ["airliner", "Лайнеры и ОКБ Туполева"],
      ["pioneer", "Пионеры авиации"]
    ];

    host.innerHTML =
      `<div class="sf-glb-head">` +
      `<div>` +
      `<h2>Самолёты из библиотеки FlightGear</h2>` +
      `<p>Откройте модель, чтобы осмотреть её узлы. Для автономной работы выберите папку catalog-github из комплекта библиотеки.</p>` +
      `</div>` +
      `<button type="button" class="sf-open-all-btn" data-sf-open-catalog>Открыть библиотеку →</button>` +
      `</div>` +
      `<div class="sf-glb-cats" role="group" aria-label="Категории реальных 3D-моделей">` +
      cats.map(([id, label]) => `<button type="button" data-sf-cat="${id}" aria-pressed="${activeCat === id}">${label}</button>`).join("") +
      `</div>` +
      `<div class="sf-glb-grid">` +
      filtered
        .map(
          (a) =>
            `<article class="sf-glb-card">` +
            `<div class="sf-glb-visual">` +
            `<div class="sf-glb-corner"><span>${a.nodes} УЗЛ</span><span>${a.tris} △</span></div>` +
            `<img src="${VZ.exhibitThumbnails?.[a.thumbnail] || a.thumbnail}" alt="" loading="lazy" width="420" height="260" style="width:100%;height:100%;object-fit:contain">` +
            `</div>` +
            `<div class="sf-glb-top"><strong>${a.name}</strong><span class="sf-node-pill">${a.repo}</span></div>` +
            `<p class="sf-glb-desc">${a.desc}</p>` +
            `<div class="sf-glb-actions">` +
            `<button type="button" class="sf-btn-explode" data-sf-glb="${a.repo}" data-sf-mode="explode">3D Разбор</button>` +
            `<button type="button" class="sf-btn-xray" data-sf-glb="${a.repo}" data-sf-mode="xray">X-ray</button>` +
            `</div>` +
            `</article>`
        )
        .join("") +
      `</div>`;

    host.querySelector("[data-sf-open-catalog]").onclick = () => VZ.library?.open?.();
    host.querySelectorAll("[data-sf-cat]").forEach((b) => {
      b.onclick = () => {
        activeCat = b.dataset.sfCat;
        renderRealGlbShowcase();
      };
    });
    host.querySelectorAll("[data-sf-glb]").forEach((b) => {
      b.onclick = () => {
        const q = b.dataset.sfGlb;
        const mode = b.dataset.sfMode;
        VZ.library?.openByQuery?.(q, {
          explode: mode === "explode" ? 0.65 : 0,
          xray: mode === "xray"
        });
      };
    });
  }

  function hookNavigation() {
    const ui = VZ.ui;
    if (!ui || ui._sfWrapped) return;
    ui._sfWrapped = true;
    const origGo = ui.go;
    if (typeof origGo === "function") {
      ui.go = function (scr, ...rest) {
        const prev = ui.State?.screen;
        const res = origGo.call(this, scr, ...rest);
        syncTopWorkflowPill();
        if (scr === "aircraft") setTimeout(renderRealGlbShowcase, 20);
        if (prev !== scr) VZ.dotMatrix?.triggerPlanePulse?.();
        return res;
      };
    }
    const origDraw = ui.drawBuilder;
    if (typeof origDraw === "function") {
      ui.drawBuilder = function (...args) {
        const r = origDraw.apply(this, args);
        syncBuilderLayerBar();
        return r;
      };
    }
  }

  function init() {
    mountTopWorkflowPill();
    mountBuilderLayerBar();
    hookNavigation();
    if (VZ.ui?.State?.screen === "aircraft") renderRealGlbShowcase();
    const explorer = root.document?.getElementById("aircraft-explorer");
    if (explorer && typeof MutationObserver !== "undefined") {
      let guard = false;
      const mo = new MutationObserver(() => {
        if (guard) return;
        if (!root.document.getElementById("sf-real-glb-shelf") && explorer.children.length > 0) {
          guard = true;
          renderRealGlbShowcase();
          guard = false;
        }
      });
      mo.observe(explorer, { childList: true });
    }
  }

  if (root.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init);
    else setTimeout(init, 0);
  }

  VZ.shaprFlow = {
    featuredRealGlbs: FEATURED_REAL_GLBS,
    layerMeta: LAYER_META,
    setBuilderLayer,
    renderRealGlbShowcase,
    syncTopWorkflowPill,
    init
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
