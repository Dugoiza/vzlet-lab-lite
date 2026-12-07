/* ВЗЛЁТ LAB · Интерактивные истории авиации (UI, симуляторы, квизы, прогресс) */
(function (root) {
  "use strict";
  root.VZ = root.VZ || {};
  const VZ = root.VZ;

  const STORAGE_PREFIX = "vzlet.stories.v1.";

  const ICONS = {
    check: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>',
    cross: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 5l10 10M15 5L5 15"/></svg>',
    link: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4h5v5M16 4l-7 7M9 5H5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-4"/></svg>',
    book: '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5A2.5 2.5 0 0 1 5.5 2H17v14H5.5A2.5 2.5 0 0 0 3 18V4.5z"/><path d="M3 16h14"/></svg>',
    arrow: '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10h12M11 5l5 5-5 5"/></svg>'
  };

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[ch]));
  }

  function fmtNum(v, digits) {
    if (!Number.isFinite(v)) return "—";
    return v.toLocaleString("ru-RU", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    });
  }

  function getStorage() {
    try {
      const ls = root.localStorage;
      return ls && typeof ls.getItem === "function" && typeof ls.setItem === "function" ? ls : null;
    } catch (e) {
      return null;
    }
  }

  function readProgress(storyId) {
    try {
      const ls = getStorage();
      if (!ls) return {};
      const raw = ls.getItem(STORAGE_PREFIX + storyId);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function writeProgress(storyId, patch) {
    const prev = readProgress(storyId);
    const next = { ...prev, ...patch, updated: new Date().toISOString() };
    try {
      const ls = getStorage();
      if (ls) ls.setItem(STORAGE_PREFIX + storyId, JSON.stringify(next));
    } catch (e) { /* storage unavailable or full */ }
    return next;
  }

  function allStories() {
    return Array.isArray(VZ.storiesData) ? VZ.storiesData : [];
  }

  function findStory(id) {
    const list = allStories();
    return list.find((s) => s.id === id) || list[0] || null;
  }

  const STORY_AIRCRAFT_MAP = {
    "tu144-concorde": ["tu144-1968"],
    "an225-mriya": ["an225-1988"],
    "ekranoplan-km": ["ekranoplan-km-1966"],
    "wood-fabric-wing": ["wright-1903", "school86-rc-2025"],
    "miyazaki-craft": ["wright-1903", "school86-rc-2025"]
  };

  function storyAircraftIds(storyId) {
    return (STORY_AIRCRAFT_MAP[storyId] || ["wright-1903"]).slice();
  }

  const state = {
    activeId: null,
    chapterById: {},
    supersonicPhase: "supersonic", // takeoff | transonic | supersonic
    ekranoplanH: 3.0,
    wingParams: {
      spanMm: 900,
      chordMm: 140,
      ribCount: 12,
      frameMaterial: "balsa",
      skinMaterial: "tissue",
      selectedPart: "spar"
    },
    onSelectStory: null
  };

  function renderNavList(listHost, onSelect) {
    if (!listHost) return;
    const stories = allStories();
    if (!state.activeId && stories.length) state.activeId = stories[0].id;
    state.onSelectStory = typeof onSelect === "function" ? onSelect : state.onSelectStory;

    const wrap = document.createElement("div");
    wrap.className = "st-nav-list";

    for (const story of stories) {
      const prog = readProgress(story.id);
      const passed = prog.quiz?.passed === true;
      const scoreText = prog.quiz ? `${prog.quiz.score}/${story.quiz.length}` : `${story.chapters.length} гл.`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lesson-btn st-story-btn";
      btn.dataset.storyId = story.id;
      btn.setAttribute("aria-current", String(story.id === state.activeId));
      btn.innerHTML =
        `<span class="ln">${String(story.order).padStart(2, "0")}</span>` +
        `<span><b>${esc(story.title)}</b>` +
        `<span class="st-nav-meta">${esc(story.era)} · ${passed ? "Пройдено (" + scoreText + ")" : scoreText}</span></span>`;
      btn.addEventListener("click", () => {
        state.activeId = story.id;
        if (typeof document !== "undefined") {
          document.getElementById("lesson-view")?.scrollTo?.(0, 0);
        }
        if (state.onSelectStory) state.onSelectStory(story.id);
      });
      wrap.appendChild(btn);
    }
    listHost.appendChild(wrap);
  }

  /* ============================================================
     СИМУЛЯТОР 1: Ту-144 vs Concorde (сравнение крыльев + Мах)
     ============================================================ */
  function buildSupersonicSim(container, story) {
    const phases = {
      takeoff: { id: "takeoff", label: "Взлёт / посадка", mach: 0.25, noseDeg: 12, pgoOut: true, note: "На малой скорости оба самолёта отклоняют носовой обтекатель для обзора ВПП, а Ту-144 выпускает ПГО («усы») для снижения посадочной скорости." },
      transonic: { id: "transonic", label: "Переходный M = 0,95", mach: 0.95, noseDeg: 0, pgoOut: false, note: "Нос поднят в крейсерское положение, ПГО убрано в фюзеляж; волновой кризис ещё не сформировал конус Маха." },
      supersonic: { id: "supersonic", label: "Сверхзвук M = 2,00", mach: 2.0, noseDeg: 0, pgoOut: false, note: "Оба крыла полностью вписываются внутрь конуса Маха (μ = 30°): передняя кромка остаётся дозвуковой по нормали, а обшивка нагревается до ~105 °C." }
    };

    function draw() {
      const ph = phases[state.supersonicPhase] || phases.supersonic;
      const metrics = VZ.storiesCore.supersonicMetrics(ph.mach);
      const coneText = metrics.machAngleDeg ? `${fmtNum(metrics.machAngleDeg, 1)}°` : "нет (дозвук)";

      // Масштаб: 1 м = 4 px. Размах до 28.8 м -> 115 px, длина 65.7 м -> 263 px.
      // Рисуем два точных плана сверху рядом (viewBox 640 x 290).
      const machLine = (cx, noseY, lenPx) => {
        if (!metrics.machAngleDeg) return "";
        const rad = (metrics.machAngleDeg * Math.PI) / 180;
        const dx = Math.tan(rad) * lenPx;
        return `<line x1="${cx}" y1="${noseY}" x2="${(cx - dx).toFixed(1)}" y2="${noseY + lenPx}" stroke="#E87832" stroke-width="1.3" stroke-dasharray="5 4"/>` +
               `<line x1="${cx}" y1="${noseY}" x2="${(cx + dx).toFixed(1)}" y2="${noseY + lenPx}" stroke="#E87832" stroke-width="1.3" stroke-dasharray="5 4"/>`;
      };

      const pgoSvg = ph.pgoOut
        ? `<path d="M160 66 L133 74 L136 80 L160 76 Z M160 66 L187 74 L184 80 L160 76 Z" fill="#195DD8" opacity="0.88"/>`
        : `<path d="M156 68 L160 76 L164 68 Z" fill="#8494A4" opacity="0.5"/>`;

      container.innerHTML =
        `<div class="st-sim-head"><h3>${esc(story.simulator.title)}</h3>` +
        `<div class="seg" role="group" aria-label="Режим полёта">${Object.values(phases).map((p) =>
          `<button type="button" data-phase="${p.id}" aria-pressed="${p.id === ph.id}">${esc(p.label)}</button>`
        ).join("")}</div></div>` +
        `<div class="st-stage">` +
        `<svg viewBox="0 0 640 288" class="st-svg" role="img" aria-label="Масштабное сравнение крыльев Ту-144 и Concorde в плане">` +
        `<g transform="translate(0,0)">` +
        `<text x="160" y="22" text-anchor="middle" class="st-svg-title">Ту-144Д · 28,8 × 65,7 м</text>` +
        machLine(160, 36, 232) +
        // Двойное треугольное крыло Ту-144 + фюзеляж (масштаб 3.5 px/м: 28.8 x 65.7 м)
        `<path d="M160 36 L164 76 L176 112 L210.4 228 L210.4 242 L166 242 L163 266 L157 266 L154 242 L109.6 242 L109.6 228 L144 112 L156 76 Z" fill="#E8EFFC" stroke="#195DD8" stroke-width="1.8"/>` +
        `<line x1="160" y1="36" x2="160" y2="266" stroke="#17212B" stroke-width="2.2"/>` +
        pgoSvg +
        `<text x="160" y="280" text-anchor="middle" class="st-svg-cap">Двойное треугольное крыло · S = 507 м²${ph.pgoOut ? " · ПГО выпущено" : " · ПГО убрано"}</text>` +
        `</g>` +
        `<line x1="320" y1="16" x2="320" y2="274" stroke="#DCE3EA" stroke-width="1" stroke-dasharray="3 3"/>` +
        `<g transform="translate(0,0)">` +
        `<text x="480" y="22" text-anchor="middle" class="st-svg-title">Concorde · 25,57 × 61,66 м</text>` +
        machLine(480, 43, 216) +
        // Оживальное (ogee) крыло Concorde (масштаб 3.5 px/м: 25.57 x 61.66 м)
        `<path d="M480 43 L484 84 C491 120, 520 170, 524.7 229 L524.7 241 L486 241 L483 259 L477 259 L474 241 L435.3 241 L435.3 229 C440 170, 469 120, 476 84 Z" fill="#F1FAF5" stroke="#17845B" stroke-width="1.8"/>` +
        `<line x1="480" y1="43" x2="480" y2="259" stroke="#17212B" stroke-width="2.2"/>` +
        `<text x="480" y="280" text-anchor="middle" class="st-svg-cap">Оживальное крыло · S = 358,6 м² · без ПГО</text>` +
        `</g></svg></div>` +
        `<div class="st-readouts">` +
        `<div><span>Число Маха</span><strong>M = ${fmtNum(ph.mach, 2)}</strong></div>` +
        `<div><span>Угол конуса Маха μ</span><strong>${esc(coneText)}</strong></div>` +
        `<div><span>Температура носка T₀</span><strong>${fmtNum(metrics.stagnationC, 0)} °C</strong></div>` +
        `<div><span>ПГО Ту-144 / нос</span><strong>${ph.pgoOut ? "выпущено" : "убрано"} / ${ph.noseDeg}°</strong></div>` +
        `</div>` +
        `<p class="st-sim-note">${esc(ph.note)} ${esc(story.simulator.note)}</p>`;

      container.querySelectorAll("[data-phase]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.supersonicPhase = btn.dataset.phase;
          draw();
        });
      });
    }
    draw();
  }

  /* ============================================================
     СИМУЛЯТОР 2: Ан-225 «Мрия» (масштабная линейка + модель ученика)
     ============================================================ */
  function buildScaleRulerSim(container, story) {
    const model = VZ.ui?.State?.model || null;
    const cmp = VZ.storiesCore.scaleComparison(model);
    const [mriya, cessna, student] = cmp.aircraft;
    let zoomMode = "real"; // real | detail

    function draw() {
      // В режиме real масштаб по размаху Ан-225 (88.4 м -> 540 px).
      // В режиме detail (увеличение ×6) показываем сравнение Cessna 172P и модели ученика с линейкой 15 м.
      const maxSpan = zoomMode === "real" ? 90 : 12;
      const barW = 520;
      const x0 = 96;
      const toPx = (m) => (m / maxSpan) * barW;

      const planeSilhouette = (y, spanM, lenM, color, fill, label, sub) => {
        const w = Math.max(4, toPx(spanM));
        const l = Math.max(4, toPx(lenM));
        const cx = x0 + barW / 2;
        const halfW = w / 2;
        const halfL = l / 2;
        return `<g>` +
          `<text x="12" y="${y - 4}" class="st-svg-label">${esc(label)}</text>` +
          `<text x="12" y="${y + 12}" class="st-svg-sub">${esc(sub)}</text>` +
          `<line x1="${(cx - halfW).toFixed(1)}" y1="${y}" x2="${(cx + halfW).toFixed(1)}" y2="${y}" stroke="${color}" stroke-width="5" stroke-linecap="round"/>` +
          `<line x1="${cx}" y1="${(y - halfL * 0.45).toFixed(1)}" x2="${cx}" y2="${(y + halfL * 0.45).toFixed(1)}" stroke="#17212B" stroke-width="${Math.max(2, Math.min(6, w * 0.04)).toFixed(1)}" stroke-linecap="round"/>` +
          `<rect x="${(cx - halfW).toFixed(1)}" y="${y - 11}" width="1" height="22" fill="${fill}"/>` +
          `<rect x="${(cx + halfW).toFixed(1)}" y="${y - 11}" width="1" height="22" fill="${fill}"/>` +
          `</g>`;
      };

      const ticks = zoomMode === "real" ? [0, 20, 40, 60, 80, 88.4] : [0, 2, 4, 6, 8, 10, 12];
      const tickSvg = ticks.map((t) => {
        const x = x0 + (t / maxSpan) * barW;
        return `<line x1="${x.toFixed(1)}" y1="226" x2="${x.toFixed(1)}" y2="234" stroke="#8494A4" stroke-width="1"/>` +
               `<text x="${x.toFixed(1)}" y="248" text-anchor="middle" class="st-svg-sub">${fmtNum(t, t % 1 ? 1 : 0)} м</text>`;
      }).join("");

      container.innerHTML =
        `<div class="st-sim-head"><h3>${esc(story.simulator.title)}</h3>` +
        `<div class="seg" role="group" aria-label="Масштаб линейки">` +
        `<button type="button" data-zoom="real" aria-pressed="${zoomMode === "real"}">Общий масштаб (до 90 м)</button>` +
        `<button type="button" data-zoom="detail" aria-pressed="${zoomMode === "detail"}">Крупно: Cessna и ваша модель (до 12 м)</button>` +
        `</div></div>` +
        `<div class="st-stage">` +
        `<svg viewBox="0 0 640 260" class="st-svg" role="img" aria-label="Масштабная линейка размаха крыла Ан-225, Cessna 172P и модели ученика">` +
        (zoomMode === "real"
          ? planeSilhouette(56, mriya.spanM, mriya.lengthM, "#195DD8", "#195DD8", mriya.name, `${fmtNum(mriya.spanM, 1)} м · 640 т`)
          : `<text x="356" y="48" text-anchor="middle" class="st-svg-sub">Ан-225 (88,4 м) в ${fmtNum(cmp.mriyaToCessnaSpan, 1)}× шире шкалы этого режима</text>`) +
        planeSilhouette(120, cessna.spanM, cessna.lengthM, "#17845B", "#17845B", "Cessna 172P", `${fmtNum(cessna.spanM, 2)} м · 1,09 т`) +
        planeSilhouette(182, student.spanM, student.lengthM, "#E87832", "#E87832", student.name, `${fmtNum(student.spanM, 2)} м · ${fmtNum(student.massKg * 1000, 0)} г`) +
        `<line x1="${x0}" y1="226" x2="${x0 + barW}" y2="226" stroke="#C6D2DE" stroke-width="1.2"/>` +
        tickSvg +
        `</svg></div>` +
        `<div class="st-readouts">` +
        `<div><span>Размах вашей модели</span><strong>${fmtNum(student.spanM * 1000, 0)} мм</strong></div>` +
        `<div><span>«Мрия» / ваша модель (размах)</span><strong>в ${fmtNum(cmp.mriyaToStudentSpan, 1)} раз</strong></div>` +
        `<div><span>«Мрия» / Cessna 172P</span><strong>в ${fmtNum(cmp.mriyaToCessnaSpan, 2)} раз</strong></div>` +
        `<div><span>«Мрия» / ваша модель (масса)</span><strong>в ${fmtNum(cmp.mriyaToStudentMass, 0)} раз</strong></div>` +
        `</div>` +
        `<div class="st-sim-actions">` +
        `<button type="button" class="btn btn-primary btn-sm" data-go="hangar">Открыть Ангар</button>` +
        `<button type="button" class="btn btn-ghost btn-sm" data-go="aircraft">Разборка Cessna 172P</button>` +
        `</div>` +
        `<p class="st-sim-note">${esc(story.simulator.note)}</p>`;

      container.querySelectorAll("[data-zoom]").forEach((btn) => {
        btn.addEventListener("click", () => {
          zoomMode = btn.dataset.zoom;
          draw();
        });
      });
    }
    draw();
  }

  /* ============================================================
     СИМУЛЯТОР 3: Экраноплан КМ (высота h + Визельсбергер / Маккормик)
     ============================================================ */
  function buildGroundEffectSim(container, story) {
    const hMin = 0.5, hMax = 40;
    const samples = [];
    for (let i = 0; i <= 40; i++) {
      const h = hMin + (hMax - hMin) * (i / 40);
      samples.push(VZ.storiesCore.ekranoplanAero(h));
    }
    const maxLd = Math.max(...samples.map((s) => s.ldGround));
    const minLd = Math.min(...samples.map((s) => s.ldGround));

    function updateReadout(hVal) {
      state.ekranoplanH = hVal;
      const aero = VZ.storiesCore.ekranoplanAero(hVal);
      if (!aero) return;
      const outEl = container.querySelector("#st-km-h-out");
      if (outEl) outEl.textContent = `${fmtNum(hVal, 1)} м`;
      const rd = container.querySelector("#st-km-readouts");
      if (rd) {
        rd.innerHTML =
          `<div><span>Отношение h / b</span><strong>${fmtNum(aero.hOverB, 3)}</strong></div>` +
          `<div><span>Множитель k_ge</span><strong>${fmtNum(aero.kge, 3)}</strong></div>` +
          `<div><span>Качество L / D</span><strong>${fmtNum(aero.ldGround, 2)}</strong></div>` +
          `<div><span>Прирост к свободному полёту</span><strong>+${fmtNum(aero.ldGainPct, 0)} %</strong></div>`;
      }

      // Обновляем положение силуэта над водой и точку на графике
      const waterY = 204;
      const wingY = waterY - 12 - Math.min(125, (hVal / hMax) * 125);
      const wingG = container.querySelector("#st-km-wing");
      if (wingG) wingG.setAttribute("transform", `translate(0, ${wingY.toFixed(1)})`);
      const hLine = container.querySelector("#st-km-hline");
      if (hLine) {
        hLine.setAttribute("y1", String(wingY + 6));
        hLine.setAttribute("y2", String(waterY));
      }
      const hText = container.querySelector("#st-km-htext");
      if (hText) {
        hText.setAttribute("y", String(((wingY + 6 + waterY) / 2).toFixed(1)));
        hText.textContent = `h = ${fmtNum(hVal, 1)} м`;
      }
      const cushion = container.querySelector("#st-km-cushion");
      if (cushion) {
        const strength = Math.max(0.08, 1 - aero.kge);
        cushion.setAttribute("opacity", strength.toFixed(2));
        cushion.setAttribute("y", String(wingY + 8));
        cushion.setAttribute("height", String(Math.max(4, waterY - (wingY + 8))));
      }

      const pt = container.querySelector("#st-km-pt");
      if (pt) {
        const px = 340 + ((hVal - hMin) / (hMax - hMin)) * 270;
        const py = 200 - ((aero.ldGround - minLd * 0.9) / (maxLd * 1.05 - minLd * 0.9)) * 145;
        pt.setAttribute("cx", px.toFixed(1));
        pt.setAttribute("cy", py.toFixed(1));
      }
    }

    const polyPoints = samples.map((s) => {
      const px = 340 + ((s.h - hMin) / (hMax - hMin)) * 270;
      const py = 200 - ((s.ldGround - minLd * 0.9) / (maxLd * 1.05 - minLd * 0.9)) * 145;
      return `${px.toFixed(1)},${py.toFixed(1)}`;
    }).join(" ");

    container.innerHTML =
      `<div class="st-sim-head"><h3>${esc(story.simulator.title)}</h3>` +
      `<div class="seg" role="group" aria-label="Характерные высоты КМ">` +
      `<button type="button" data-km-h="3">Крейсерский экран (3 м)</button>` +
      `<button type="button" data-km-h="10">Высокий экран (10 м)</button>` +
      `<button type="button" data-km-h="38">Свободный полёт (38 м)</button>` +
      `</div></div>` +
      `<div class="st-stage">` +
      `<svg viewBox="0 0 640 245" class="st-svg" role="img" aria-label="Схема экранного эффекта и кривая качества L/D от высоты h">` +
      // Левая панель: вид спереди на крыло и воду
      `<text x="160" y="22" text-anchor="middle" class="st-svg-title">Крыло КМ (b = 37,6 м) над водой</text>` +
      `<rect id="st-km-cushion" x="72" y="160" width="176" height="44" fill="#E8EFFC" opacity="0.6"/>` +
      `<line x1="20" y1="204" x2="300" y2="204" stroke="#195DD8" stroke-width="2"/>` +
      `<rect x="20" y="204" width="280" height="22" fill="#E8EFFC" opacity="0.5"/>` +
      `<text x="30" y="220" class="st-svg-sub">Поверхность Каспийского моря (экран)</text>` +
      `<line id="st-km-hline" x1="258" y1="160" x2="258" y2="204" stroke="#E87832" stroke-width="1.4" stroke-dasharray="3 2"/>` +
      `<text id="st-km-htext" x="264" y="182" class="st-svg-sub">h = 3,0 м</text>` +
      `<g id="st-km-wing" transform="translate(0, 180)">` +
      `<line x1="64" y1="0" x2="256" y2="0" stroke="#17212B" stroke-width="5" stroke-linecap="round"/>` +
      `<circle cx="160" cy="-2" r="9" fill="#FFFFFF" stroke="#17212B" stroke-width="2"/>` +
      `<line x1="160" y1="-22" x2="160" y2="-8" stroke="#17212B" stroke-width="3" stroke-linecap="round"/>` +
      `</g>` +
      // Правая панель: график L/D(h)
      `<line x1="320" y1="16" x2="320" y2="228" stroke="#DCE3EA" stroke-width="1"/>` +
      `<text x="475" y="22" text-anchor="middle" class="st-svg-title">Рост качества L/D вблизи экрана</text>` +
      `<path d="M340 48 V200 H610" fill="none" stroke="#8494A4" stroke-width="1.2"/>` +
      `<polyline points="${polyPoints}" fill="none" stroke="#195DD8" stroke-width="2.4"/>` +
      `<circle id="st-km-pt" cx="357" cy="65" r="5.5" fill="#E87832" stroke="#FFFFFF" stroke-width="1.8"/>` +
      `<text x="340" y="218" class="st-svg-sub">h = 0,5 м</text>` +
      `<text x="610" y="218" text-anchor="end" class="st-svg-sub">h = 40 м</text>` +
      `<text x="344" y="42" class="st-svg-sub">L/D макс ≈ ${fmtNum(maxLd, 1)}</text>` +
      `</svg></div>` +
      `<div class="st-controls">` +
      `<div class="field"><div class="field-top"><label for="st-km-slider">Высота полёта над водой h</label>` +
      `<output id="st-km-h-out">${fmtNum(state.ekranoplanH, 1)} м</output></div>` +
      `<input type="range" id="st-km-slider" min="${hMin}" max="${hMax}" step="0.5" value="${state.ekranoplanH}"></div>` +
      `</div>` +
      `<div class="st-readouts" id="st-km-readouts"></div>` +
      `<p class="st-sim-note">${esc(story.simulator.note)} Расчётные параметры КМ: AR = 2,13, C_L = 0,45, C_D0 = 0,022, e = 0,78.</p>`;

    const slider = container.querySelector("#st-km-slider");
    slider.addEventListener("input", () => updateReadout(Number(slider.value)));
    container.querySelectorAll("[data-km-h]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = Number(btn.dataset.kmH);
        slider.value = String(val);
        updateReadout(val);
      });
    });
    updateReadout(state.ekranoplanH);
  }

  /* ============================================================
     СИМУЛЯТОР 4: Каркас крыла и калькулятор массы
     ============================================================ */
  function buildWingStructureSim(container, story) {
    const partDescriptions = {
      spar: { title: "Лонжерон", text: "Продольная силовая балка вдоль всего размаха крыла. Воспринимает изгибающий момент от подъёмной силы и передаёт его на центроплан." },
      ribs: { title: "Нервюры", text: "Поперечные профилированные элементы. Задают точный аэродинамический контур крыла и передают нагрузку с обшивки на лонжерон." },
      stringers: { title: "Стрингеры и кромки", text: "Тонкие продольные рейки, поддерживающие обшивку между нервюрами и формирующие переднюю и заднюю кромки." },
      skin: { title: "Обшивка", text: "Наружный слой (папиросная бумага, перкаль с эмалитом или тонкий пенокартон), создающий гладкую несущую поверхность." }
    };

    function draw() {
      const wp = state.wingParams;
      const calc = VZ.storiesCore.wingStructureMass(wp);
      const partInfo = partDescriptions[wp.selectedPart] || partDescriptions.spar;
      const frameOpts = Object.values(VZ.storiesCore.WING_FRAME_MATERIALS);
      const skinOpts = Object.values(VZ.storiesCore.WING_SKIN_MATERIALS);

      const isSel = (k) => wp.selectedPart === k;

      container.innerHTML =
        `<div class="st-sim-head"><h3>${esc(story.simulator.title)}</h3>` +
        `<div class="seg" role="group" aria-label="Элемент конструкции">${Object.entries(partDescriptions).map(([k, v]) =>
          `<button type="button" data-wpart="${k}" aria-pressed="${isSel(k)}">${esc(v.title)}</button>`
        ).join("")}</div></div>` +
        `<div class="st-stage">` +
        `<svg viewBox="0 0 640 245" class="st-svg" role="img" aria-label="Интерактивный разрез наборного крыла: лонжерон, нервюры, стрингеры и обшивка">` +
        // Обшивка (верхняя и нижняя)
        `<path data-wpart="skin" style="cursor:pointer" d="M88 92 C190 42, 420 50, 560 112 L530 144 C390 100, 180 96, 88 112 Z" fill="${isSel("skin") ? "#FCEDE3" : "#F4F6F8"}" stroke="${isSel("skin") ? "#E87832" : "#C6D2DE"}" stroke-width="${isSel("skin") ? "2.4" : "1.4"}"/>` +
        // Стрингеры (передняя, верхняя, задняя кромки)
        `<g data-wpart="stringers" style="cursor:pointer">` +
        `<line x1="88" y1="102" x2="544" y2="128" stroke="${isSel("stringers") ? "#E87832" : "#556575"}" stroke-width="${isSel("stringers") ? "4" : "2.2"}"/>` +
        `<line x1="150" y1="74" x2="548" y2="112" stroke="${isSel("stringers") ? "#E87832" : "#8494A4"}" stroke-width="${isSel("stringers") ? "3.5" : "1.8"}"/>` +
        `</g>` +
        // Лонжерон (основная балка)
        `<g data-wpart="spar" style="cursor:pointer">` +
        `<polygon points="180,68 552,108 552,124 180,98" fill="${isSel("spar") ? "#195DD8" : "#C4D6F6"}" stroke="#123F96" stroke-width="1.6"/>` +
        `</g>` +
        // Нервюры (4 характерных профиля вдоль консоли)
        `<g data-wpart="ribs" style="cursor:pointer">` +
        [0, 1, 2, 3].map((i) => {
          const ox = 110 + i * 115;
          const oy = 96 + i * 10;
          const sc = 1 - i * 0.08;
          return `<path d="M${ox} ${oy} C${ox + 35 * sc} ${oy - 32 * sc}, ${ox + 115 * sc} ${oy - 22 * sc}, ${ox + 160 * sc} ${oy + 8 * sc} L${ox} ${oy + 6 * sc} Z" fill="${isSel("ribs") ? "#17845B" : "#FFFFFF"}" fill-opacity="${isSel("ribs") ? "0.28" : "0.9"}" stroke="${isSel("ribs") ? "#17845B" : "#17212B"}" stroke-width="${isSel("ribs") ? "2.4" : "1.6"}"/>` +
                 `<circle cx="${ox + 78 * sc}" cy="${oy - 6 * sc}" r="${6 * sc}" fill="#F4F6F8" stroke="#8494A4" stroke-width="1"/>`;
        }).join("") +
        `</g>` +
        // Выноски
        `<text x="186" y="42" class="st-svg-title">Лонжерон (изгиб)</text>` +
        `<text x="415" y="42" class="st-svg-title">Нервюры (профиль, ${calc.ribCount} шт.)</text>` +
        `<text x="92" y="218" class="st-svg-sub">Нажмите на элемент схемы или кнопку выше · Выбран: ${esc(partInfo.title)}</text>` +
        `</svg></div>` +
        `<div class="st-part-detail"><strong>${esc(partInfo.title)}</strong><p>${esc(partInfo.text)}</p></div>` +
        `<div class="st-controls st-controls-grid">` +
        `<div class="field"><div class="field-top"><label for="st-w-span">Размах крыла</label><output>${calc.spanMm} мм</output></div>` +
        `<input type="range" id="st-w-span" min="400" max="1800" step="20" value="${calc.spanMm}"></div>` +
        `<div class="field"><div class="field-top"><label for="st-w-chord">Средняя хорда</label><output>${calc.chordMm} мм</output></div>` +
        `<input type="range" id="st-w-chord" min="70" max="260" step="5" value="${calc.chordMm}"></div>` +
        `<div class="field"><div class="field-top"><label for="st-w-ribs">Число нервюр</label><output>${calc.ribCount} шт.</output></div>` +
        `<input type="range" id="st-w-ribs" min="6" max="28" step="1" value="${calc.ribCount}"></div>` +
        `<label class="st-select-label">Материал каркаса<select id="st-w-frame">${frameOpts.map((m) =>
          `<option value="${m.id}" ${m.id === calc.frameMaterial.id ? "selected" : ""}>${esc(m.name)} (${m.densityKgM3} кг/м³)</option>`
        ).join("")}</select></label>` +
        `<label class="st-select-label">Обшивка<select id="st-w-skin">${skinOpts.map((m) =>
          `<option value="${m.id}" ${m.id === calc.skinMaterial.id ? "selected" : ""}>${esc(m.name)} (${m.arealGM2} г/м²)</option>`
        ).join("")}</select></label>` +
        `</div>` +
        `<div class="st-readouts">` +
        `<div><span>Лонжерон + стрингеры</span><strong>${fmtNum(calc.sparG + calc.stringersG, 1)} г</strong></div>` +
        `<div><span>Нервюры (${calc.ribCount} шт.)</span><strong>${fmtNum(calc.ribsG, 1)} г</strong></div>` +
        `<div><span>Обшивка</span><strong>${fmtNum(calc.skinG, 1)} г</strong></div>` +
        `<div><span>Итого крыло / нагрузка</span><strong>${fmtNum(calc.totalG, 1)} г · ${fmtNum(calc.wingLoadingGDm2, 2)} г/дм²</strong></div>` +
        `</div>` +
        `<div class="st-sim-actions">` +
        `<button type="button" class="btn btn-primary btn-sm" data-go="builder">Открыть Конструктор</button>` +
        `<button type="button" class="btn btn-ghost btn-sm" data-go="workshop">Перейти в Мастерскую</button>` +
        `</div>` +
        `<p class="st-sim-note">${esc(story.simulator.note)}</p>`;

      container.querySelectorAll("[data-wpart]").forEach((el) => {
        el.addEventListener("click", () => {
          state.wingParams.selectedPart = el.dataset.wpart;
          draw();
        });
      });
      container.querySelector("#st-w-span").addEventListener("input", (e) => {
        state.wingParams.spanMm = Number(e.target.value);
        draw();
      });
      container.querySelector("#st-w-chord").addEventListener("input", (e) => {
        state.wingParams.chordMm = Number(e.target.value);
        draw();
      });
      container.querySelector("#st-w-ribs").addEventListener("input", (e) => {
        state.wingParams.ribCount = Number(e.target.value);
        draw();
      });
      container.querySelector("#st-w-frame").addEventListener("change", (e) => {
        state.wingParams.frameMaterial = e.target.value;
        draw();
      });
      container.querySelector("#st-w-skin").addEventListener("change", (e) => {
        state.wingParams.skinMaterial = e.target.value;
        draw();
      });
    }
    draw();
  }

  function renderEvolutionLauncherHtml(story) {
    const ids = storyAircraftIds(story.id);
    const ev = VZ.aircraftEvolution;
    const targets = ids.map((id) => ev?.getById ? ev.getById(id) : { id, name: id, shortName: id });
    const photo = story.photos?.[0];
    return `<section class="st-evo-card" aria-label="Самолёты досье">` +
      `<div class="st-evo-body"><h3>Самолёты досье</h3>` +
      `<div class="st-evo-actions">${targets.map((t, idx) =>
        `<button type="button" class="btn ${idx === 0 ? "btn-primary" : "btn-ghost"} btn-sm" data-open-evo="${esc(t.id)}">${esc(t.name)} ${ICONS.arrow}</button>`
      ).join("")}</div></div>` +
      (photo ? `<figure class="st-exhibit-photo"><img loading="lazy" src="${esc(photo.src)}" alt="${esc(photo.caption)}"><figcaption>${esc(photo.credit)}</figcaption></figure>` : "") +
      `</section>`;
  }

  function mountEvolutionLauncher(viewHost) {
    viewHost.querySelectorAll("[data-open-evo]").forEach(button => {
      button.addEventListener("click", () => {
        if (VZ.aircraftEvolution?.openAircraft) {
          VZ.aircraftEvolution.openAircraft(button.dataset.openEvo, { returnScreen: "lessons" });
        } else {
          VZ.ui?.go?.("aircraft");
        }
      });
    });
  }

  function buildMachHeatSim(container) {
    let mach = 2.6;
    let airframe = "sr71";
    const render = () => {
      const mInfo = VZ.storiesCore.supersonicMetrics(mach) || { mach, machAngleDeg: null, stagnationC: -30 };
      const tempC = mInfo.stagnationC;
      const lenM = airframe === "sr71" ? 32.74 : 23.82;
      const alpha = airframe === "sr71" ? 8.6e-6 : 11.5e-6; // Ti vs steel
      const dT = Math.max(0, tempC - 20);
      const stretchCm = lenM * alpha * dT * 100;
      const hotRatio = Math.max(0, Math.min(1, (tempC - 40) / 300));
      const coneRad = mInfo.machAngleDeg ? (mInfo.machAngleDeg * Math.PI) / 180 : null;
      const alumFail = tempC > 150;
      const speedKmh = Math.round(mach * 1062);

      container.innerHTML =
        `<div class="st-sim-box">` +
        `<div class="st-sim-controls">` +
        `<div class="st-seg" role="group" aria-label="Выбор самолёта">` +
        `<button type="button" data-mh-plane="sr71" aria-pressed="${airframe === "sr71"}">SR-71 «Чёрный дрозд» (Титан)</button>` +
        `<button type="button" data-mh-plane="mig25" aria-pressed="${airframe === "mig25"}">МиГ-25 (Нержавеющая сталь)</button>` +
        `</div>` +
        `<label class="st-range-field"><span>Число Маха: <b>${fmtNum(mach, 2)} М</b> (${speedKmh} км/ч)</span>` +
        `<input type="range" id="st-mh-slider" min="0.8" max="3.2" step="0.05" value="${mach}"></label>` +
        `</div>` +
        `<div style="display:grid;grid-template-columns:1.35fr 0.85fr;gap:12px;align-items:stretch">` +
          `<canvas id="st-mh-canvas" width="560" height="230" style="width:100%;height:225px;border-radius:10px;background:#050914;border:1px solid var(--rule-2)"></canvas>` +
          `<figure style="margin:0;border-radius:10px;overflow:hidden;border:1px solid var(--rule-2);background:#090f1d;display:grid;grid-template-rows:1fr auto">` +
            `<img src="assets/photos/archive/eng-schlieren-nasa.webp" alt="Настоящая теневая шлирен-съёмка скачков уплотнения NASA" style="width:100%;height:175px;object-fit:cover;display:block">` +
            `<figcaption style="padding:6px 9px;font-size:11px;color:var(--ink-2)">Реальная шлирен-фотография ударных волн Маха в полёте (NASA)</figcaption>` +
          `</figure>` +
        `</div>` +
        `<div class="st-kpi-grid">` +
        `<div class="st-kpi"><span>Скорость</span><b>${speedKmh} км/ч</b></div>` +
        `<div class="st-kpi"><span>Нагрев носа и кромок</span><b style="color:${alumFail ? "var(--red)" : "var(--blue)"}">${tempC >= 0 ? "+" : ""}${Math.round(tempC)} °C</b></div>` +
        `<div class="st-kpi"><span>Тепловое удлинение</span><b>+${fmtNum(stretchCm, 1)} см</b></div>` +
        `<div class="st-kpi"><span>Защита планера</span><b>${airframe === "sr71" ? "Титан Beta до +350 °C" : "Сталь ВНС-2 до +320 °C"}</b></div>` +
        `</div>` +
        (VZ.lessons?.openEngines ? `<div style="margin-top:8px"><button type="button" class="btn btn-primary btn-sm" id="st-open-j58">Открыть сверхзвуковой двигатель J58 / Р15Б в 3D-разрезе →</button></div>` : "") +
        `</div>`;

      // Paint photorealistic Schlieren + Infrared FLIR Thermal Camera field on canvas!
      const cv = container.querySelector("#st-mh-canvas");
      const ctx = cv?.getContext("2d");
      if (ctx) {
        const w = 560, h = 230;
        // Schlieren optical background gradient
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, "#050914");
        bg.addColorStop(0.5, "#101e36");
        bg.addColorStop(1, "#060c1a");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        const noseX = 96, cy = 115;
        // Multiple Schlieren density-gradient shockwave rays (bow, intake, tail)
        if (coneRad) {
          const shocks = [
            { x0: noseX, len: 420, w: 3.4, col: hotRatio > 0.55 ? "rgba(251,146,60,0.92)" : "rgba(56,189,248,0.9)" },
            { x0: noseX + 125, len: 310, w: 2.0, col: "rgba(125,211,252,0.58)" },
            { x0: noseX + 275, len: 210, w: 2.2, col: "rgba(148,163,184,0.55)" }
          ];
          for (const s of shocks) {
            const dy = Math.tan(coneRad) * s.len;
            ctx.strokeStyle = s.col;
            ctx.lineWidth = s.w;
            ctx.beginPath();
            ctx.moveTo(s.x0 + s.len, cy - dy);
            ctx.lineTo(s.x0, cy);
            ctx.lineTo(s.x0 + s.len, cy + dy);
            ctx.stroke();
          }
        }

        // FLIR Infrared Thermal Gradient on Airframe!
        const irGrad = ctx.createLinearGradient(noseX, cy, noseX + 290, cy);
        if (hotRatio > 0.55) {
          irGrad.addColorStop(0, "#fff7ed");
          irGrad.addColorStop(0.14, "#fb923c");
          irGrad.addColorStop(0.45, "#dc2626");
          irGrad.addColorStop(0.85, "#4c1d95");
          irGrad.addColorStop(1, "#1e293b");
        } else if (hotRatio > 0.15) {
          irGrad.addColorStop(0, "#fde047");
          irGrad.addColorStop(0.35, "#f97316");
          irGrad.addColorStop(0.8, "#1d4ed8");
          irGrad.addColorStop(1, "#1e293b");
        } else {
          irGrad.addColorStop(0, "#38bdf8");
          irGrad.addColorStop(1, "#1e293b");
        }

        ctx.save();
        ctx.fillStyle = irGrad;
        ctx.strokeStyle = hotRatio > 0.45 ? "#fdba74" : "#7dd3fc";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        if (airframe === "sr71") {
          ctx.moveTo(noseX, cy);
          ctx.lineTo(noseX + 92, cy - 11);
          ctx.lineTo(noseX + 185, cy - 28);
          ctx.lineTo(noseX + 265, cy - 58);
          ctx.lineTo(noseX + 286, cy - 50);
          ctx.lineTo(noseX + 276, cy - 14);
          ctx.lineTo(noseX + 294, cy);
          ctx.lineTo(noseX + 276, cy + 14);
          ctx.lineTo(noseX + 286, cy + 50);
          ctx.lineTo(noseX + 265, cy + 58);
          ctx.lineTo(noseX + 185, cy + 28);
          ctx.lineTo(noseX + 92, cy + 11);
        } else {
          ctx.moveTo(noseX, cy);
          ctx.lineTo(noseX + 98, cy - 15);
          ctx.lineTo(noseX + 150, cy - 17);
          ctx.lineTo(noseX + 232, cy - 62);
          ctx.lineTo(noseX + 262, cy - 54);
          ctx.lineTo(noseX + 256, cy - 17);
          ctx.lineTo(noseX + 288, cy - 28);
          ctx.lineTo(noseX + 282, cy + 28);
          ctx.lineTo(noseX + 256, cy + 17);
          ctx.lineTo(noseX + 262, cy + 54);
          ctx.lineTo(noseX + 232, cy + 62);
          ctx.lineTo(noseX + 150, cy + 17);
          ctx.lineTo(noseX + 98, cy + 15);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Supersonic Afterburner Mach Diamonds!
        if (mach > 1.1) {
          for (const ny of airframe === "sr71" ? [cy - 34, cy + 34] : [cy - 10, cy + 10]) {
            for (let d = 0; d < 5; d++) {
              ctx.fillStyle = d % 2 === 0 ? "#fb923c" : "#60a5fa";
              ctx.beginPath();
              ctx.ellipse(noseX + 296 + d * 19, ny, 7.5 - d * 0.9, 4.2 - d * 0.5, 0, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        // Thermal scale legend
        ctx.fillStyle = "rgba(5,9,20,0.84)";
        ctx.fillRect(12, 10, 415, 24);
        ctx.fillStyle = alumFail ? "#fb923c" : "#7dd3fc";
        ctx.font = "700 11.5px 'JetBrains Mono', monospace";
        ctx.fillText(
          `ТЕПЛОВИЗОР + ШЛИРЕН: T₀ = ${tempC >= 0 ? "+" : ""}${Math.round(tempC)} °C · μ = ${mInfo.machAngleDeg ? fmtNum(mInfo.machAngleDeg, 1) + "°" : "дозвук"}`,
          18, 26
        );
        ctx.fillStyle = "#cbd5e1";
        ctx.fillText(
          alumFail ? "Дюраль теряет прочность (> +150 °C) — работает титан/сталь!" : "Допустимый тепловой режим для алюминиевых сплавов",
          14, h - 12
        );
      }

      container.querySelectorAll("[data-mh-plane]").forEach((b) => {
        b.onclick = () => { airframe = b.dataset.mhPlane; render(); };
      });
      container.querySelector("#st-mh-slider").oninput = (e) => { mach = Number(e.target.value); render(); };
      container.querySelector("#st-open-j58")?.addEventListener("click", () => VZ.lessons?.openEngines?.("supersonic"));
    };
    render();
  }

  function buildReentryGlideSim(container) {
    let brakePct = 45;
    let windMs = 14;
    const render = () => {
      // Starting at 4000 m altitude, 16 km from Baikonur Yubileiny runway (4.5 km strip)
      const baseLD = 5.4;
      const effLD = baseLD * (1 - 0.36 * (brakePct / 100));
      const headwindFactor = 1 - windMs * 0.012;
      const reachKm = (4.0 * effLD) * headwindFactor;
      const rwyStart = 13.0;
      const rwyEnd = 17.5;
      const inZone = reachKm >= rwyStart && reachKm <= rwyEnd;
      const status = reachKm < rwyStart
        ? "Недолёт " + fmtNum(rwyStart - reachKm, 1) + " км — приберите тормозной щиток!"
        : reachKm > rwyEnd
          ? "Перелёт " + fmtNum(reachKm - rwyEnd, 1) + " км — раскройте тормозной щиток сильнее!"
          : "Идеальное касание в посадочной зоне Байконура («Юбилейный»)!";

      const xPos = (km) => 28 + Math.min(22, Math.max(0, km)) / 22 * 468;
      const touchX = xPos(reachKm);
      const rwyX1 = xPos(rwyStart);
      const rwyX2 = xPos(rwyEnd);

      container.innerHTML =
        `<div class="st-sim-box">` +
        `<div class="st-sim-controls">` +
        `<label class="st-range-field"><span>Тормозной щиток на киле «Бурана»: <b>${brakePct}%</b></span>` +
        `<input type="range" id="st-rg-brake" min="0" max="100" step="5" value="${brakePct}"></label>` +
        `<label class="st-range-field"><span>Встречный ветер на Байконуре: <b>${windMs} м/с</b></span>` +
        `<input type="range" id="st-rg-wind" min="0" max="22" step="1" value="${windMs}"></label>` +
        `</div>` +
        `<svg viewBox="0 0 520 190" class="st-sim-svg" style="background:linear-gradient(180deg,#0f1d33 0%,#1f3b5c 68%,#38493b 68%,#253328 100%);border-radius:10px">` +
        `<rect x="${rwyX1.toFixed(1)}" y="130" width="${(rwyX2 - rwyX1).toFixed(1)}" height="10" rx="2" fill="#94a3b8" stroke="#fff" stroke-width="1"/>` +
        `<rect x="${(rwyX1 + 6).toFixed(1)}" y="132" width="${Math.max(12, (rwyX2 - rwyX1) * 0.4).toFixed(1)}" height="6" fill="#22c55e" opacity="0.85"/>` +
        `<path d="M 30 28 Q ${(30 + touchX) / 2} 84 ${touchX.toFixed(1)} 130" fill="none" stroke="${inZone ? "#4ade80" : "#fb923c"}" stroke-width="3" stroke-dasharray="7 5"/>` +
        `<circle cx="${touchX.toFixed(1)}" cy="130" r="6" fill="${inZone ? "#22c55e" : "#ef4444"}" stroke="#fff" stroke-width="2"/>` +
        `<polygon points="24,22 50,30 26,35 30,28" fill="#f8fafc" stroke="#1e293b"/>` +
        `<text x="16" y="164" fill="#f8fafc" font-size="12" font-family="sans-serif">${esc(status)}</text>` +
        `<text x="${rwyX1.toFixed(1)}" y="122" fill="#e2e8f0" font-size="10.5" font-family="monospace">ВПП «Юбилейный» (4,5 км)</text>` +
        `</svg>` +
        `<div class="st-kpi-grid">` +
        `<div class="st-kpi"><span>Качество планера L/D</span><b>${fmtNum(effLD, 2)}</b></div>` +
        `<div class="st-kpi"><span>Расчётная дальность</span><b>${fmtNum(reachKm, 1)} км</b></div>` +
        `<div class="st-kpi"><span>Точка касания</span><b style="color:${inZone ? "var(--green)" : "var(--red)"}">${inZone ? "На полосе!" : "Мимо полосы"}</b></div>` +
        `<div class="st-kpi"><span>Двигатели на посадке</span><b>Выключены (планер)</b></div>` +
        `</div></div>`;

      container.querySelector("#st-rg-brake").oninput = (e) => { brakePct = Number(e.target.value); render(); };
      container.querySelector("#st-rg-wind").oninput = (e) => { windMs = Number(e.target.value); render(); };
    };
    render();
  }

  function mountSimulator(container, story) {
    if (!container || !story?.simulator) return;
    if (story.simulator.kind === "supersonic-wing") buildSupersonicSim(container, story);
    else if (story.simulator.kind === "scale-ruler") buildScaleRulerSim(container, story);
    else if (story.simulator.kind === "ground-effect") buildGroundEffectSim(container, story);
    else if (story.simulator.kind === "wing-structure") buildWingStructureSim(container, story);
    else if (story.simulator.kind === "mach-heat") buildMachHeatSim(container, story);
    else if (story.simulator.kind === "reentry-glide") buildReentryGlideSim(container, story);
  }

  function renderStoryView(viewHost, storyId, onRefreshList) {
    const story = findStory(storyId || state.activeId);
    if (!viewHost || !story) return;
    state.activeId = story.id;

    let prog = readProgress(story.id);
    const chTotal = story.chapters.length;
    let chIdx = Number.isInteger(state.chapterById[story.id])
      ? state.chapterById[story.id]
      : Number.isInteger(prog.chapterIdx) ? prog.chapterIdx : 0;
    chIdx = Math.max(0, Math.min(chTotal - 1, chIdx));
    state.chapterById[story.id] = chIdx;

    const ch = story.chapters[chIdx];
    const curriculumLinks = (story.curriculumLessons || [])
      .map((lid) => VZ.curriculum?.find?.(lid))
      .filter(Boolean);

    const mythsHtml = story.myths.map((m) => {
      const guess = prog.myths?.[m.id];
      const answered = guess === "fact" || guess === "myth";
      const right = answered && ((guess === "fact") === m.isFact);
      return `<article class="st-myth-card" data-myth-id="${esc(m.id)}">` +
        `<p class="st-myth-stmt">${esc(m.statement)}</p>` +
        `<div class="st-myth-btns">` +
        `<button type="button" class="btn btn-ghost btn-sm" data-guess="fact" aria-pressed="${guess === "fact"}">Это факт</button>` +
        `<button type="button" class="btn btn-ghost btn-sm" data-guess="myth" aria-pressed="${guess === "myth"}">Это миф</button>` +
        `</div>` +
        (answered
          ? `<div class="st-myth-verdict" data-tone="${right ? "ok" : "warn"}">` +
            `<div class="st-verdict-head">${right ? ICONS.check : ICONS.cross}<strong>${esc(m.verdictLabel)}</strong>` +
            `<span>${right ? "Верно" : "Проверим факты"}</span></div>` +
            `<p>${esc(m.explanation)}</p>` +
            `<a class="st-src-link" href="${esc(m.sourceUrl)}" target="_blank" rel="noopener noreferrer">${ICONS.link}<span>Источник: ${esc(m.sourceTitle)}</span></a>` +
            `</div>`
          : "") +
        `</article>`;
    }).join("");

    const specsHtml = story.specs
      ? `<section class="st-section" aria-label="Сравнительная таблица"><h2>${esc(story.specs.caption)}</h2>` +
        `<div class="st-table-wrap"><table class="st-table"><thead><tr>${story.specs.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>` +
        `<tbody>${story.specs.rows.map((row) => `<tr>${row.map((cell, i) => i === 0 ? `<th scope="row">${esc(cell)}</th>` : `<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}</tbody>` +
        `</table></div></section>`
      : "";

    const savedAnswers = Array.isArray(prog.quiz?.answers) ? prog.quiz.answers : [];
    const quizSubmitted = prog.quiz != null;

    const quizHtml = story.quiz.map((q, qi) => {
      const chosen = savedAnswers[qi];
      const isRight = quizSubmitted && chosen === q.correctIndex;
      return `<fieldset class="st-q-block">` +
        `<legend>${qi + 1}. ${esc(q.question)}</legend>` +
        `<div class="st-q-opts">${q.options.map((opt, oi) =>
          `<label class="st-q-opt"><input type="radio" name="st-q-${qi}" value="${oi}" ${chosen === oi ? "checked" : ""} required><span>${esc(opt)}</span></label>`
        ).join("")}</div>` +
        (quizSubmitted
          ? `<div class="st-q-fb" data-tone="${isRight ? "ok" : "bad"}">${isRight ? ICONS.check : ICONS.cross}<span>${esc(q.explanation)}</span></div>`
          : "") +
        `</fieldset>`;
    }).join("");

    const photosHtml = Array.isArray(story.photos) && story.photos.length
      ? `<div class="st-photo-strip" style="--cols:${Math.min(2, story.photos.length)}">${story.photos.map((ph) =>
          `<figure class="st-photo-card"><img src="${esc(ph.src)}" alt="${esc(ph.caption)}" loading="lazy"><figcaption><b>${esc(ph.caption)}</b><span>${esc(ph.credit)}</span></figcaption></figure>`
        ).join("")}</div>`
      : "";

    viewHost.innerHTML =
      `<div class="st-article">` +
      `<header class="st-hero">` +
      `<h1>${esc(story.title)}</h1>` +
      `<p class="st-lead">${esc(story.subtitle)}</p>` +
      `<div class="st-meta-bar">` +
      `<span class="tag tag-blue">${esc(story.era)}</span>` +
      `<span class="tag">${esc(story.grades.join(", "))} классы</span>` +
      (prog.quiz ? `<span class="tag ${prog.quiz.passed ? "tag-green" : "tag-orange"}">Мини-тест: ${prog.quiz.score}/${story.quiz.length}</span>` : "") +
      (story.xrayId && VZ.xray ? `<button type="button" class="btn btn-orange btn-sm" data-open-story-xray="${esc(story.xrayId)}">Устройство самолёта →</button>` : "") +
      (VZ.rescueSim ? `<button type="button" class="btn btn-ghost btn-sm" data-open-rescue-hub>Спаси борт на карте!</button>` : "") +
      (VZ.teacherDeck ? `<button type="button" class="btn btn-primary btn-sm" data-open-story-deck="${esc(story.id)}">Презентация на доску</button>` : "") +
      `</div>` +
      photosHtml +
      `<p class="st-summary">${esc(story.summary)}</p>` +
      (curriculumLinks.length
        ? `<div class="st-curriculum-links"><span>Темы программы:</span>${curriculumLinks.map((cl) =>
            `<button type="button" class="st-chip-btn" data-open-lesson="${esc(cl.id)}">${ICONS.book}<span>${cl.grade} кл. · ${esc(cl.title)}</span></button>`
          ).join("")}</div>`
        : "") +
      `</header>` +

      `<section class="st-section st-chapters" aria-label="Хронология и главы">` +
      `<div class="st-timeline" role="tablist" aria-label="Главы сюжета">${story.chapters.map((c, idx) =>
        `<button type="button" role="tab" class="st-tl-btn" data-ch-idx="${idx}" aria-selected="${idx === chIdx}">` +
        `<span class="st-tl-year">${esc(c.year)}</span><b>${esc(c.title)}</b></button>`
      ).join("")}</div>` +
      `<div class="st-chapter-body">` +
      `<h2>${esc(ch.year)} · ${esc(ch.title)}</h2>` +
      `<p class="st-ch-lead">${esc(ch.lead)}</p>` +
      `<p>${esc(ch.text)}</p>` +
      `<div class="st-facts-grid">${ch.facts.map((f) =>
        `<div class="st-fact-cell"><span>${esc(f.label)}</span><strong>${esc(f.value)}</strong>` +
        `<a class="st-src-link" href="${esc(f.sourceUrl)}" target="_blank" rel="noopener noreferrer">${ICONS.link}<span>${esc(f.sourceTitle)}</span></a></div>`
      ).join("")}</div>` +
      `<div class="st-ch-nav">` +
      `<button type="button" class="btn btn-ghost btn-sm" id="st-ch-prev" ${chIdx === 0 ? "disabled" : ""}>Предыдущая глава</button>` +
      `<span class="st-ch-counter">${chIdx + 1} / ${chTotal}</span>` +
      `<button type="button" class="btn btn-ghost btn-sm" id="st-ch-next" ${chIdx === chTotal - 1 ? "disabled" : ""}>Следующая глава</button>` +
      `</div></div></section>` +

      `<section class="st-section st-sim" id="st-sim-host" aria-label="Интерактивная схема"></section>` +

      renderEvolutionLauncherHtml(story) +

      specsHtml +

      `<section class="st-section" aria-label="Миф или факт">` +
      `<h2>Миф или факт</h2>` +
      `<p class="st-section-sub">Выберите ответ для каждой карточки — откроются разбор и подтверждённый источник.</p>` +
      `<div class="st-myths-grid">${mythsHtml}</div>` +
      `</section>` +

      `<section class="st-section st-practice" aria-label="Практическое задание">` +
      `<h2>${esc(story.practice.title)}</h2>` +
      `<p>${esc(story.practice.description)}</p>` +
      `<ol class="st-steps">${story.practice.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` +
      `<div class="st-practice-actions">${story.practice.actions.map((a) =>
        `<button type="button" class="btn btn-primary btn-sm" data-go="${esc(a.screen)}" ${a.withProject ? "data-field-project" : ""}>${esc(a.label)} ${ICONS.arrow}</button>`
      ).join("")}</div>` +
      `</section>` +

      `<section class="st-section st-quiz-sec" aria-label="Мини-проверка">` +
      `<h2>Мини-проверка (3 вопроса)</h2>` +
      `<form id="st-quiz-form">${quizHtml}` +
      `<div class="st-quiz-actions">` +
      `<button type="submit" class="btn btn-primary">Проверить ответы</button>` +
      (quizSubmitted ? `<button type="button" class="btn btn-ghost" id="st-quiz-reset">Пройти заново</button>` : "") +
      `<span class="st-quiz-status" role="status">${quizSubmitted ? `Результат: ${prog.quiz.score} из ${story.quiz.length}` : ""}</span>` +
      `</div></form></section>` +

      `<section class="st-section st-sources" aria-label="Официальные источники и видео">` +
      `<h2>Проверенные источники и официальные материалы</h2>` +
      `<ul class="st-source-list">${story.sources.map((src) =>
        `<li><a href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">${ICONS.link}<strong>${esc(src.title)}</strong> <span class="st-host">(${esc(src.hostLabel)})</span></a>` +
        `<span>${esc(src.note)}</span></li>`
      ).join("")}</ul>` +
      `</section>` +
      `</div>`;

    mountSimulator(viewHost.querySelector("#st-sim-host"), story);
    mountEvolutionLauncher(viewHost, story);

    viewHost.querySelectorAll("[data-ch-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextIdx = Number(btn.dataset.chIdx);
        state.chapterById[story.id] = nextIdx;
        writeProgress(story.id, { chapterIdx: nextIdx });
        renderStoryView(viewHost, story.id, onRefreshList);
      });
    });

    viewHost.querySelector("#st-ch-prev")?.addEventListener("click", () => {
      if (chIdx > 0) {
        state.chapterById[story.id] = chIdx - 1;
        writeProgress(story.id, { chapterIdx: chIdx - 1 });
        renderStoryView(viewHost, story.id, onRefreshList);
      }
    });
    viewHost.querySelector("#st-ch-next")?.addEventListener("click", () => {
      if (chIdx < chTotal - 1) {
        state.chapterById[story.id] = chIdx + 1;
        writeProgress(story.id, { chapterIdx: chIdx + 1 });
        renderStoryView(viewHost, story.id, onRefreshList);
      }
    });

    viewHost.querySelectorAll("[data-open-lesson]").forEach((btn) => {
      btn.addEventListener("click", () => {
        VZ.lessons?.open?.(btn.dataset.openLesson);
      });
    });

    viewHost.querySelector("[data-open-story-deck]")?.addEventListener("click", () => {
      VZ.teacherDeck?.open?.("story-" + story.id);
    });
    viewHost.querySelector("[data-open-story-xray]")?.addEventListener("click", (e) => {
      VZ.lessons?.openXray?.(e.currentTarget.dataset.openStoryXray);
    });
    viewHost.querySelector("[data-open-rescue-hub]")?.addEventListener("click", () => {
      VZ.lessons?.openRescue?.();
    });

    viewHost.querySelectorAll(".st-myth-card [data-guess]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = btn.closest("[data-myth-id]");
        const mythId = card.dataset.mythId;
        const current = readProgress(story.id);
        const myths = { ...(current.myths || {}), [mythId]: btn.dataset.guess };
        writeProgress(story.id, { myths });
        renderStoryView(viewHost, story.id, onRefreshList);
      });
    });

    const quizForm = viewHost.querySelector("#st-quiz-form");
    quizForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      const answers = story.quiz.map((_, qi) => {
        const val = new FormData(quizForm).get("st-q-" + qi);
        return val === null ? -1 : Number(val);
      });
      const score = story.quiz.reduce((acc, q, qi) => acc + (answers[qi] === q.correctIndex ? 1 : 0), 0);
      writeProgress(story.id, {
        quiz: { answers, score, total: story.quiz.length, passed: score === story.quiz.length }
      });
      if (typeof onRefreshList === "function") onRefreshList();
      renderStoryView(viewHost, story.id, onRefreshList);
    });

    viewHost.querySelector("#st-quiz-reset")?.addEventListener("click", () => {
      const cur = readProgress(story.id);
      delete cur.quiz;
      try {
        const ls = getStorage();
        if (ls) ls.setItem(STORAGE_PREFIX + story.id, JSON.stringify(cur));
      } catch (e) { /* ignore */ }
      if (typeof onRefreshList === "function") onRefreshList();
      renderStoryView(viewHost, story.id, onRefreshList);
    });
  }

  function open(storyId) {
    const story = findStory(storyId);
    if (!story) return;
    state.activeId = story.id;
    if (typeof VZ.lessons?.openStories === "function") {
      VZ.lessons.openStories(story.id);
    } else {
      VZ.ui?.go?.("lessons");
    }
  }

  root.VZ.stories = {
    open,
    find: findStory,
    all: allStories,
    forLesson: (lessonOrId) => VZ.storiesCore?.storiesForLesson?.(lessonOrId) || [],
    storyAircraftIds,
    renderNavList,
    renderView: renderStoryView,
    readProgress,
    writeProgress,
    get activeId() { return state.activeId; },
    set activeId(v) { state.activeId = v; }
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
