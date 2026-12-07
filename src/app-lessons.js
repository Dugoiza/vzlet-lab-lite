/* ============================================================
   ВЗЛЁТ LAB · ЗАНЯТИЯ
   ============================================================ */
(function (root) {
  "use strict";
  const VZ = root.VZ;
  const C = VZ.core, P = VZ.physics, R3 = VZ.render3d;
  const { F, U } = C;

  const W = () => VZ.ui;
  const S = () => VZ.ui.State;

  /* ==========================================================
     5. ЗАНЯТИЯ
     ========================================================== */
  const LESSONS = [
    {
      n: 1, title: "Первый планер", sub: "почему он вообще летит", time: "45 мин",
      demo: "alpha", sliderLabel: "Угол атаки", sliderUnit: "°", sliderMin: -6, sliderMax: 24, sliderStep: 0.5, sliderValue: 4,
      goal: "Связать угол атаки с расчётным коэффициентом подъёмной силы.",
      steps: [
        "Откройте «Трубу» и поставьте угол атаки 4°.",
        "Зафиксируйте расчётное значение CL. Линии показывают условную картину обтекания.",
        "Увеличьте угол до 14° и запишите новое значение CL.",
        "Вернитесь в «Полёт» и запустите модель на 9 м/с."
      ],
      question: "Почему при угле 20° модель перестаёт держаться?",
      answer: "Поток отрывается от верхней поверхности — это срыв. Подъёмная сила падает, хотя угол больше."
    },
    {
      n: 2, title: "Крыло и чертёж", sub: "размах меняет всё", time: "45 мин",
      demo: "span", sliderLabel: "Размах крыла", sliderUnit: "мм", sliderMin: 400, sliderMax: 1600, sliderStep: 10, sliderValue: 900,
      goal: "Увидеть связь между размахом, площадью и качеством планирования.",
      steps: [
        "В конструкторе увеличьте размах с 900 до 1200 мм.",
        "Посмотрите, как изменились площадь и удлинение в паспорте.",
        "Запустите полёт и сравните дальность с исходной.",
        "Сохраните вариант и вернитесь к исходному."
      ],
      question: "Почему длинное крыло летит дальше?",
      answer: "Больше удлинение — меньше индуктивное сопротивление, поэтому качество L/D растёт."
    },
    {
      n: 3, title: "Масса и центровка", sub: "куда поставить груз", time: "45 мин",
      demo: "cg", sliderLabel: "Масса груза", sliderUnit: "г", sliderMin: 0, sliderMax: 200, sliderStep: 1, sliderValue: 20,
      goal: "Научиться определять центром масс с помощью балласта.",
      steps: [
        "Добавьте груз 20 г в положение 200 мм от носа.",
        "Посмотрите на центровку в процентах САХ.",
        "Передвиньте груз к хвосту и снова проверьте.",
        "Запустите полёт в обоих случаях."
      ],
      question: "Что будет, если центр масс уйдёт слишком далеко назад?",
      answer: "Модель станет неустойчивой по тангажу: хвост начнёт «гулять», а нос — задираться."
    },
    {
      n: 4, title: "Оперение и устойчивость", sub: "зачем нужен стабилизатор", time: "45 мин",
      demo: "alpha", sliderLabel: "Угол атаки", sliderUnit: "°", sliderMin: -6, sliderMax: 24, sliderStep: 0.5, sliderValue: 10,
      goal: "Понять роль горизонтального оперения.",
      steps: [
        "Откройте «Что если» и снимите оперение.",
        "Нажмите «Проверить» и сравните траектории.",
        "Верните оперение и уменьшите его размах.",
        "Проверьте ещё раз."
      ],
      question: "Почему без стабилизатора полёт становится непредсказуемым?",
      answer: "Оперение создаёт момент, возвращающий модель к исходному углу атаки. Без него любое возмущение растёт."
    },
    {
      n: 5, title: "Изготовление", sub: "от чертежа к модели", time: "90 мин",
      demo: "span", sliderLabel: "Размах крыла", sliderUnit: "мм", sliderMin: 400, sliderMax: 1600, sliderStep: 10, sliderValue: 900,
      goal: "Собрать физическую модель по параметрам проекта.",
      steps: [
        "Выпишите размах, хорды и массу из паспорта.",
        "Перенесите контур крыла на пенокартон.",
        "Проверьте симметрию: сложите крыло пополам.",
        "Взвесьте модель и сравните с расчётом."
      ],
      question: "Почему реальная масса отличается от расчётной?",
      answer: "Клей, скотч и неровности резки добавляют массу, которую модель не учитывает."
    },
    {
      n: 6, title: "Повторяемые испытания", sub: "три запуска", time: "45 мин",
      demo: "alpha", sliderLabel: "Угол атаки", sliderUnit: "°", sliderMin: -6, sliderMax: 24, sliderStep: 0.5, sliderValue: 6,
      goal: "Научиться сравнивать результаты при одинаковых условиях.",
      steps: [
        "Запустите полёт три раза с одинаковыми настройками.",
        "Запишите время и дальность каждого.",
        "Убедитесь, что результаты совпадают.",
        "Теперь измените один параметр и повторите."
      ],
      question: "Зачем нужны одинаковые условия?",
      answer: "Иначе нельзя понять, что именно повлияло на результат — конструкция или случайность."
    },
    {
      n: 7, title: "Улучшение конструкции", sub: "одна величина за раз", time: "45 мин",
      demo: "span", sliderLabel: "Размах крыла", sliderUnit: "мм", sliderMin: 400, sliderMax: 1600, sliderStep: 10, sliderValue: 1100,
      goal: "Провести честное сравнение A/B.",
      steps: [
        "Сохраните текущую модель как вариант A.",
        "Измените только профиль крыла.",
        "Сохраните как вариант B.",
        "Сравните время и дальность."
      ],
      question: "Почему нельзя менять два параметра сразу?",
      answer: "Тогда непонятно, какой из них дал эффект. Наука меняет по одной переменной."
    },
    {
      n: 8, title: "Защита проекта", sub: "числа и вывод", time: "45 мин",
      demo: "cg", sliderLabel: "Масса груза", sliderUnit: "г", sliderMin: 0, sliderMax: 200, sliderStep: 1, sliderValue: 0,
      goal: "Сформулировать инженерный вывод на основе измерений.",
      steps: [
        "Соберите паспорт: размах, масса, центровка.",
        "Приложите результаты трёх запусков.",
        "Объясните, почему выбран именно этот профиль.",
        "Назовите одно ограничение вашей модели."
      ],
      question: "Что делает вывод инженерным, а не «мне понравилось»?",
      answer: "Ссылка на измеренные числа и признание ограничений метода."
    }
  ];

  function practiceActionsFor(topic) {
    if (topic === "parts" || topic === "assembly") {
      return [
        { screen: "builder", label: "Открыть в Конструкторе", primary: true },
        { screen: "aircraft", label: "3D-разбор эпох (1903–2025)" },
        { screen: "paper-planes", label: "Бумажные самолёты" }
      ];
    }
    if (topic === "flow" || topic === "forces") {
      return [
        { screen: "lab", label: "Открыть аэротрубу", primary: true },
        { screen: "breakdown", label: "Сравнить в «Что если»" }
      ];
    }
    if (topic === "flight" || topic === "test") {
      return [
        { screen: "uch-dere", label: "Запустить в Школе № 86", primary: true },
        { screen: "lab", label: "Открыть аэротрубу" }
      ];
    }
    if (topic === "drawing" || topic === "geometry") {
      return [
        { screen: "drawing", label: "Открыть Чертёж ГОСТ А3", primary: true },
        { screen: "builder", label: "Изменить крыло в Конструкторе", part: "wing" }
      ];
    }
    return [
      { screen: "builder", label: "Проверить центровку и каркас", primary: true, part: topic === "balance" ? "ballast" : "fuselage" },
      { screen: "workshop", label: "Мастерская и моторы" }
    ];
  }

  function renderPracticeBar(topic, modelName) {
    const actions = practiceActionsFor(topic);
    const safeName = String(modelName || "Текущий проект").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
    return '<div class="edu-practice-bar" aria-label="Практика на твоём самолёте">' +
      '<div class="edu-practice-head"><b>Практика на твоём самолёте</b><span>' + safeName + "</span></div>" +
      '<div class="edu-practice-actions">' +
      actions.map((a) =>
        '<button type="button" class="btn ' + (a.primary ? "btn-primary" : "btn-ghost") + ' btn-sm" data-go="' + a.screen + '"' +
        (a.part ? ' data-lesson-part="' + a.part + '"' : "") + ">" + a.label + "</button>"
      ).join("") +
      "</div></div>";
  }

  function introTopicFor(l) {
    if (l.n === 1 || l.n === 4) return "flow";
    if (l.n === 2 || l.n === 5) return "drawing";
    if (l.n === 6 || l.n === 7) return "test";
    return "balance";
  }

  const Lessons = {
    cur: 0,
    INTRO_LESSONS: LESSONS,
    practiceActionsFor,
    renderPracticeBar,
    _activeIntroLab: null,
    _activeIntroCinema: null,
    init() {
      const host = document.getElementById("lesson-list");
      if (!host) return;
      host.innerHTML = LESSONS.map((l, i) => {
        const done = !!localStorage.getItem("vzlet_lesson_" + l.n);
        return '<button class="lesson-btn" data-lesson="' + i + '" aria-current="' + (i === this.cur) + '">' +
          '<span class="ln">' + (done ? "✓" : String(l.n).padStart(2, "0")) + "</span>" +
          "<span><b>" + l.title + "</b><span>" + l.sub + " · " + l.time + "</span></span></button>";
      }).join("");
      host.querySelectorAll("[data-lesson]").forEach((b) =>
        b.addEventListener("click", () => { this.cur = Number(b.dataset.lesson); this.init(); this.view(); }));
      this.view();
    },

    view() {
      const l = LESSONS[this.cur];
      const host = document.getElementById("lesson-view");
      if (this._activeIntroLab) { this._activeIntroLab.destroy(); this._activeIntroLab = null; }
      if (this._activeIntroCinema) { this._activeIntroCinema.destroy(); this._activeIntroCinema = null; }
      const done = !!localStorage.getItem("vzlet_lesson_" + l.n);
      const savedSteps = (() => { try { return JSON.parse(localStorage.getItem("vzlet_intro_steps_" + l.n) || "[]"); } catch { return []; } })();
      const storiesBtn = VZ.flightCinema ? '<button type="button" class="edu-stories-pill" data-open-cinema-tab>История с Икара →</button>' : "";
      const deckBtn = VZ.teacherDeck ? '<button type="button" class="btn btn-primary btn-sm" data-open-intro-deck="' + l.n + '">Презентация на доску</button>' : "";
      const printBtn = VZ.teacherDeck ? '<button type="button" class="btn btn-ghost btn-sm" data-print-intro-deck="' + l.n + '">Раздатка А4</button>' : "";
      const practiceHtml = renderPracticeBar(introTopicFor(l), S()?.model?.name);
      const introTopic = l.demo === "alpha" ? "flow" : l.demo === "cg" ? "balance" : "geometry";
      host.innerHTML =
        '<div class="edu-lesson">' +
        '<div class="edu-lesson-top" style="margin-bottom:6px"><span class="edu-mono">Вводный практикум · Занятие ' + l.n + " / " + LESSONS.length + " · " + l.time + '</span><div class="edu-top-tools">' + deckBtn + printBtn + storiesBtn + '</div></div>' +
        '<h1>' + l.title + "</h1>" +
        '<p class="edu-lead">' + l.goal + "</p>" +
        practiceHtml +
        '<div id="intro-cinema-host"></div>' +
        '<div id="intro-lab-host" style="margin:18px 0"></div>' +
        '<div class="edu-columns">' +
          '<section><h2>Порядок работы (отмечайте шаги)</h2>' +
            '<div class="edu-step-list">' +
              l.steps.map((s, idx) =>
                '<label class="edu-step-item"><input type="checkbox" data-intro-step="' + idx + '"' + (savedSteps.includes(idx) ? " checked" : "") + '><span><b>Шаг ' + (idx + 1) + '.</b> ' + s + '</span></label>'
              ).join("") +
            '</div></section>' +
          '<section><h2>Вопрос на понимание</h2>' +
            '<div class="edu-question-card"><p style="font-size:15px;font-weight:560">' + l.question + '</p>' +
            '<details class="edu-fold" style="margin-top:10px"><summary>Показать инженерный ответ</summary>' +
            '<p style="color:var(--ink-2);font-size:14px">' + l.answer + '</p></details></div>' +
          '</section>' +
        '</div>' +
        '<div class="edu-actions" style="margin-top:18px">' +
          '<button class="btn ' + (done ? "btn-ghost" : "btn-primary") + '" id="lesson-done">' + (done ? "✓ Занятие пройдено" : "Отметить пройденным") + "</button>" +
          (this.cur > 0 ? '<button class="btn btn-ghost" id="intro-prev">← Предыдущее</button>' : '') +
          (this.cur < LESSONS.length - 1 ? '<button class="btn btn-ghost" id="intro-next">Следующее →</button>' : '') +
        '</div></div>';

      if (VZ.lessonLabs) {
        const labSpec = l.demo === "alpha"
          ? { kind: "angle", label: l.sliderLabel, min: l.sliderMin, max: l.sliderMax, step: l.sliderStep, value: l.sliderValue, unit: l.sliderUnit }
          : l.demo === "cg"
            ? { kind: "balance", label: "Положение груза", min: 0, max: 100, step: 2, value: 35, unit: "% длины" }
            : { kind: "span", label: "Размах от исходного", min: 70, max: 130, step: 2, value: 100, unit: "%" };
        this._activeIntroLab = VZ.lessonLabs.mount(host.querySelector("#intro-lab-host"), {
          topic: introTopic,
          model: S()?.model,
          spec: labSpec,
          height: 260
        });
      }

      if (VZ.flightCinema) {
        this._activeIntroCinema = VZ.flightCinema.mountLessonAnimation(host.querySelector("#intro-cinema-host"), {
          title: l.title,
          topic: introTopic,
          grade: 5
        });
      }
      host.querySelector("[data-open-cinema-tab]")?.addEventListener("click", () => VZ.lessons?.openCinema?.());
      host.querySelector("[data-open-stories-tab]")?.addEventListener("click", () => VZ.lessons?.openStories?.());
      host.querySelector("[data-open-intro-deck]")?.addEventListener("click", () => VZ.teacherDeck?.open("intro-" + l.n));
      host.querySelector("[data-print-intro-deck]")?.addEventListener("click", () => VZ.teacherDeck?.printHandout("intro-" + l.n));
      host.querySelectorAll("[data-lesson-part]").forEach((btn) =>
        btn.addEventListener("click", () => { if (S()) S().selection = btn.dataset.lessonPart; }));

      host.querySelectorAll("[data-intro-step]").forEach((chk) => {
        chk.addEventListener("change", () => {
          const checked = Array.from(host.querySelectorAll("[data-intro-step]:checked")).map((x) => Number(x.dataset.introStep));
          try { localStorage.setItem("vzlet_intro_steps_" + l.n, JSON.stringify(checked)); } catch { /* ignore */ }
        });
      });

      host.querySelector("#intro-prev")?.addEventListener("click", () => { this.cur -= 1; this.init(); this.view(); });
      host.querySelector("#intro-next")?.addEventListener("click", () => { this.cur += 1; this.init(); this.view(); });

      const b = document.getElementById("lesson-done");
      b.addEventListener("click", () => {
        localStorage.setItem("vzlet_lesson_" + l.n, "1");
        this.init();
        this.view();
        VZ.ui.toast("Занятие отмечено пройденным");
      });
    }
  };

  // ВАЖНО: дополняем, а не заменяем. Раньше здесь создавался новый объект,
  // и initFlight из app-flight.js пропадал — экран полёта не инициализировался.
  /** Живая схема в занятии: одна переменная меняет физику на глазах. */
  Lessons.demo = function (l, value) {
    const cv = document.getElementById("les-canvas");
    if (!cv) return;
    const v = value === undefined ? l.sliderValue : value;
    const out = document.getElementById("les-out");
    if (out) out.innerHTML = v + "<small>" + l.sliderUnit + "</small>";
    const rd = document.getElementById("les-readout");

    const ctx = cv.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = cv.clientWidth || 600;
    const h = 220;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);

    // сетка
    ctx.fillStyle = "#E7EDF4";
    for (let y = 10; y < h; y += 20) for (let x = 10; x < w; x += 20) {
      ctx.beginPath(); ctx.arc(x, y, 0.8, 0, Math.PI * 2); ctx.fill();
    }

    if (l.demo === "alpha") {
      // профиль под углом: линии тока + точка отрыва
      const a = v * Math.PI / 180;
      const cx = w * 0.36, cy = h * 0.5, k = Math.min(w * 0.5, h * 1.7);
      const foil = C.AIRFOILS.classic;
      const stalled = Math.abs(a) > foil.stall;
      ctx.lineWidth = 1.1;
      for (let r = 0; r < 14; r++) {
        const yOff = (r / 13 - 0.5) * 2.2;
        ctx.beginPath();
        for (let i = 0; i <= 90; i++) {
          const xx = -0.5 + (i / 90) * 1.9;
          let yy = yOff;
          const dist = Math.hypot((xx - 0.4) * 1.1, yOff * 1.6);
          const infl = Math.exp(-dist * dist * 2.4);
          yy += (yOff > 0 ? 1 : -1) * infl * 0.16;
          yy -= Math.sin(a) * 0.55 * infl;
          const sx = cx + xx * k, sy = cy - yy * k;
          if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
        }
        const t = Math.abs(yOff) < 0.4 ? 0.75 : 0.35;
        ctx.strokeStyle = stalled && r > 4 && r < 10 ? "rgba(194,65,12,0.55)" : VZ.ui.speedColor(t);
        ctx.globalAlpha = 0.7;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // профиль
      ctx.beginPath();
      const N = 60;
      for (let i = 0; i <= N; i++) {
        const x = i / N;
        const yt = 5 * 0.12 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4);
        const px2 = (x - 0.4) * Math.cos(a) + yt * Math.sin(a);
        const py2 = -(x - 0.4) * Math.sin(a) + yt * Math.cos(a);
        const sx = cx + px2 * k, sy = cy - py2 * k;
        if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
      }
      for (let i = N; i >= 0; i--) {
        const x = i / N;
        const yt = 5 * 0.12 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4);
        const px2 = (x - 0.4) * Math.cos(a) - yt * Math.sin(a);
        const py2 = -(x - 0.4) * Math.sin(a) - yt * Math.cos(a);
        ctx.lineTo(cx + px2 * k, cy - py2 * k);
      }
      ctx.closePath();
      ctx.fillStyle = "#fff"; ctx.fill();
      ctx.strokeStyle = stalled ? "#C2410C" : "#17212B";
      ctx.lineWidth = 1.8; ctx.stroke();

      if (rd) {
        const st = C.steadyAero(S().model, 12, v, C.RHO0);
        rd.innerHTML = "CL " + F.d2(st.cl) + " · " + (stalled ? "срыв" : "поток держится");
      }
      if (document.getElementById("les-note")) {
        document.getElementById("les-note").textContent = stalled ? "поток оторвался" : "поток обтекает";
      }
    } else if (l.demo === "span") {
      // вид сверху: размах меняется
      const m = JSON.parse(JSON.stringify(S().model));
      m.wing.span = v / 1000;
      const g = C.wingGeometry(m);
      const mp = C.massProps(m);
      const k = Math.min((w * 0.7) / m.wing.span, (h * 0.8) / m.wing.span);
      const cx = w / 2, cy = h / 2;
      ctx.beginPath();
      ctx.moveTo(cx - (g.rootLE.x + g.tipShift + m.wing.tipChord) * k / 2 + g.rootLE.x * k, cy);
      const X = (x) => cx - (m.fuselage.length * k) / 2 + x * k;
      const Y = (y) => cy + y * k;
      ctx.beginPath();
      ctx.moveTo(X(g.rootLE.x), Y(0));
      ctx.lineTo(X(g.tipLE.x), Y(g.half));
      ctx.lineTo(X(g.tipTE.x), Y(g.half));
      ctx.lineTo(X(g.rootTE.x), Y(0));
      ctx.lineTo(X(g.tipTE.x), Y(-g.half));
      ctx.lineTo(X(g.tipLE.x), Y(-g.half));
      ctx.closePath();
      ctx.fillStyle = "rgba(25,93,216,0.10)";
      ctx.fill();
      ctx.strokeStyle = "#195DD8"; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(X(0), Y(0)); ctx.lineTo(X(m.fuselage.length), Y(0));
      ctx.strokeStyle = "#17212B"; ctx.lineWidth = 3; ctx.stroke();

      if (rd) {
        const st = C.steadyAero(m, 9, 4, C.RHO0);
        rd.innerHTML = "площадь " + F.d3(g.area) + " м² · L/D " + F.d1(st.ldMax);
      }
    } else {
      // масса/центровка
      const m = JSON.parse(JSON.stringify(S().model));
      m.ballast.mass = v / 1000;
      const mp = C.massProps(m);
      const barY = h * 0.55;
      const x0 = w * 0.18, x1 = w * 0.82;
      const X = (x) => x0 + (x / m.fuselage.length) * (x1 - x0);
      ctx.strokeStyle = "#C6D2DE"; ctx.lineWidth = 6; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(x0, barY); ctx.lineTo(x1, barY); ctx.stroke();

      // допустимый диапазон центровки
      const g = C.wingGeometry(m);
      const lo = m.fuselage.wingStation + m.wing.xOffset + 0.25 * g.mac;
      const hi = m.fuselage.wingStation + m.wing.xOffset + 0.38 * g.mac;
      ctx.strokeStyle = "#BFE3D2"; ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(X(lo), barY); ctx.lineTo(X(hi), barY); ctx.stroke();

      ctx.strokeStyle = "#E87832"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(X(mp.cgX), barY - 22); ctx.lineTo(X(mp.cgX), barY + 22); ctx.stroke();
      ctx.beginPath(); ctx.arc(X(mp.cgX), barY, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#E87832"; ctx.fill();

      if (rd) {
        rd.innerHTML = "ЦМ " + F.d1(mp.cgPctMac) + " % САХ · масса " + F.int(mp.total * 1000) + " г";
      }
    }
  };

  VZ.tools = VZ.tools || {};
  VZ.lessons = Lessons;

})(typeof globalThis !== "undefined" ? globalThis : this);

(function (root) {
  "use strict";
  const VZ = root.VZ;
  if (!VZ.curriculum) return;
  const E=VZ.edu, curriculum=VZ.curriculum, lesson=VZ.lessons;
  const introInit=lesson.init.bind(lesson);
  let selected=null, mode="program", board=false, topicFilter="all", searchQuery="", labView="interactive", activeLabCtrl=null, activeCinemaCtrl=null;
  const names={hangar:"Открыть ангар",builder:"В конструктор",drawing:"К чертежу",workshop:"В мастерскую",lab:"В аэротрубу",flight:"В симулятор",class:"В кабинет класса"};
  function experimentFor(current) {
    const topic=current.topic;
    if(current.id==="5-01")return {kind:"view",label:"Ракурс",min:0,max:1,step:1,value:0,unit:""};
    if(["parts","assembly"].includes(topic))return {kind:"explode",label:"Разборка",min:0,max:100,step:5,value:0,unit:"%"};
    if(topic==="balance")return {kind:"balance",label:"Положение груза 20 г",min:0,max:100,step:2,value:40,unit:"% длины"};
    if(topic==="flow")return {kind:"angle",label:"Угол атаки",min:-8,max:24,step:1,value:4,unit:"°"};
    if(["forces","flight"].includes(topic))return {kind:"speed",label:"Скорость потока",min:4,max:22,step:current.conditions?.step ?? 1,value:10,unit:"м/с"};
    return {kind:"span",label:"Размах от исходного",min:70,max:130,step:2,value:100,unit:"%"};
  }
  function measureExperiment(spec,source,v) {
    const c=VZ.core;
    if(spec.kind==="view")return v===1?c.wingGeometry(source).installedSpan*1000:0;
    if(spec.kind==="explode"){
      const mesh=VZ.render3d.buildMesh(source,{lite:true,explode:v/100});
      return VZ.render3d.meshBounds(mesh).size.y*1000;
    }
    if(spec.kind==="angle")return c.steadyAero(source,10,v,c.RHO0).cl;
    if(spec.kind==="speed")return c.steadyAero(source,v,4,c.RHO0).lift;
    if(spec.kind==="balance"){
      const m={...source,ballast:{mass:.020,x:source.fuselage.length*v/100}};
      return c.massProps(m).cgX*1000;
    }
    const m={...source,wing:JSON.parse(JSON.stringify(source.wing))};
    c.setWingSpan(m,source.wing.span*v/100);
    return c.wingGeometry(m).installedArea;
  }
  function experimentPlot(spec) {
    const c=VZ.core, source=VZ.ui.State.model;
    if(spec.kind==="view")return (host,value)=>{
      host.innerHTML='<div><span>Сравнение ракурсов</span><strong>'+(value===1?"Сверху":"Сбоку")+'</strong></div>'+
        '<p class="edu-hint">'+(value===1?"Видны левая и правая консоли относительно оси фюзеляжа. Размах "+c.F.mm(c.wingGeometry(source).installedSpan)+" мм.":
          "Виден продольный силуэт; две консоли накладываются друг на друга.")+'</p>';
    };
    const labels={explode:["Ширина сборочной схемы","мм"],span:["Площадь крыла","м²"],balance:["Центр масс от носа","мм"],angle:["Коэффициент подъёмной силы","CL"],speed:["Подъёмная сила","Н"]};
    const [title,unit]=labels[spec.kind];
    const measure=v=>measureExperiment(spec,source,v);
    const samples=Array.from({length:17},(_,i)=>measure(spec.min+(spec.max-spec.min)*i/16));
    const min=Math.min(...samples),max=Math.max(...samples);
    const y=v=>Math.abs(max-min)<1e-10?34:59-50*(v-min)/(max-min);
    const xy=samples.map((v,i)=>(6+188*i/16).toFixed(2)+","+y(v).toFixed(2)).join(" ");
    return function update(host,value){
      const actual=measure(value);
      if(!Number.isFinite(actual)||!Number.isFinite(min)||!Number.isFinite(max)){host.textContent="График недоступен для этой конфигурации.";return;}
      const label=unit==="м²"?c.F.d3(actual):unit==="мм"?c.F.int(actual):c.F.d2(actual);
      const pointX=6+188*(value-spec.min)/(spec.max-spec.min);
      host.innerHTML='<div><span>'+title+'</span><strong>'+label+' <small>'+unit+'</small></strong></div>'+
        '<figure><svg viewBox="0 0 200 64" role="img" aria-label="'+title+' в зависимости от параметра «'+spec.label+'»"><path d="M6 5V59H194 M6 33H194" fill="none" stroke="#ced8d8" stroke-width=".8"/>'+
        '<polyline points="'+xy+'" fill="none" stroke="#327980" stroke-width="2"/><circle cx="'+pointX.toFixed(2)+'" cy="'+y(actual).toFixed(2)+'" r="4" fill="#b75a2e" stroke="white" stroke-width="1.5"/></svg>'+
        '<figcaption><span>'+spec.min+' '+spec.unit+'</span><span>'+spec.max+' '+spec.unit+'</span></figcaption></figure>';
    };
  }
  const measuredNames={view:["видимый размах крыла","мм",0],explode:["ширина сборочной схемы","мм",0],span:["площадь крыла","м²",3],
    balance:["центр масс от носа","мм",0],angle:["коэффициент подъёмной силы","CL",2],
    speed:["подъёмная сила","Н",1]};
  function assessmentFor(current,model){
    const spec=experimentFor(current),[metric,unit,precision]=measuredNames[spec.kind];
    const q=value=>spec.min+Math.round((spec.max-spec.min)*value/spec.step)*spec.step;
    const firstView=current.id==="5-01";
    let a=firstView?0:q(.18+(current.number%4)*.035),b=firstView?1:q(.62+(current.number%3)*.055);
    if(current.conditions)({a,b}=current.conditions);
    else if(!firstView&&current.number%2===0)[a,b]=[b,a];
    const ma=measureExperiment(spec,model,a),mb=measureExperiment(spec,model,b);
    const scale=Math.pow(10,precision),rounded=value=>Math.round(value*scale)/scale;
    const format=value=>rounded(value).toLocaleString("ru-RU",{minimumFractionDigits:precision,maximumFractionDigits:precision});
    const comparative=current.grade<=6;
    const expected=comparative?(Math.abs(ma-mb)<.5/scale?"same":ma>mb?"A":"B"):
      rounded(current.grade===9?mb-ma:mb);
    const question=firstView?"С какого ракурса можно сравнить левую и правую консоли относительно оси фюзеляжа?":comparative?
      "Где больше "+metric+" на текущем проекте: при А или при Б?":
      current.grade===9?"Найдите изменение «"+metric+"» при переходе А → Б (Б − А).":
      "Найдите «"+metric+"» при условии Б на текущем проекте.";
    const tolerance=comparative?0:Math.max(.5/scale,Math.abs(expected)*.005);
    // The education packet adds an id at submission time. That metadata is
    // excluded so the quiz still refers to the same physical aircraft.
    const {eduProjectId,workshopRevision,name,...design}=model;
    const state=JSON.stringify(design);let checksum=2166136261;
    for(let i=0;i<state.length;i++)checksum=Math.imul(checksum^state.charCodeAt(i),16777619);
    const modelKey=(checksum>>>0).toString(16);
    const answerText=comparative?(firstView?"вид сверху":expected==="A"?"при А":expected==="B"?"при Б":"одинаково"):
      format(expected)+" "+unit;
    return {lessonId:current.id,kind:spec.kind,metric,unit:firstView?"":unit,precision,
      a:firstView?"сбоку":a,b:firstView?"сверху":b,ma,mb,expected,tolerance,
      comparative,question,parameter:spec.label,modelKey,format,answerText,
      optionA:firstView?"А · сбоку":"При А",optionB:firstView?"Б · сверху":"При Б",
      check(answer){const value=comparative?answer:Number(String(answer).trim().replace(",","."));
        return comparative?value===expected:Number.isFinite(value)&&Math.abs(value-expected)<=tolerance;}};
  }
  function paintLessonProgress(host,current,recorded,observed,checked) {
    const group=curriculum.lessons.filter(l=>l.grade===current.grade);
    const learned=new Set(E.all("learned").filter(l=>l.complete===true).map(l=>l.id));
    const count=group.filter(l=>learned.has(l.id)).length;
    host.innerHTML='<div class="wl-course"><strong>Завершённые занятия · '+count+' / '+group.length+'</strong><progress max="'+group.length+'" value="'+count+'" aria-label="Занятия с опытом, проверкой и выводом"></progress></div>'+
      '<div class="wl-evidence"><span data-ready="'+!!observed+'">'+(observed?(current.id==="5-01"?"✓ Ракурсы сравнены":"✓ Параметр изменён"):(current.id==="5-01"?"Сравнить ракурсы":"Изменить параметр"))+'</span><span data-ready="'+checked+'">'+(checked?"✓ Знание проверено":"Проверить знание")+'</span><span data-ready="'+!!recorded?.reflection+'">'+(recorded?.reflection?"✓ Вывод сохранён":"Записать вывод")+'</span></div>';
  }
  function draw(canvas,current,rotation,selectedPart,scaleValue,readout) {
    const c=VZ.core,r=VZ.render3d,model=JSON.parse(JSON.stringify(VZ.ui.State.model));
    const spec=experimentFor(current),value=scaleValue??spec.value;
    const options={lite:document.documentElement.classList.contains("low-detail")};
    let text="";
    if(spec.kind==="view")text=value===1?"Вид сверху · проверьте ось и обе консоли":"Вид сбоку · найдите нос и хвост";
    else if(spec.kind==="explode"){options.explode=value/100;text=value?"Разнесённые узлы сборки":"Узлы в сборе";}
    else if(spec.kind==="span"){
      c.setWingSpan(model,model.wing.span*value/100);const g=c.wingGeometry(model);
      text=c.F.mm(g.installedSpan)+" мм · площадь "+c.F.d3(g.installedArea)+" м²";
    } else if(spec.kind==="balance"){
      model.ballast.mass=c.U.kg(20);model.ballast.x=model.fuselage.length*value/100;
      text="ЦМ "+c.F.mm(c.massProps(model).cgX)+" мм от носа";
    } else {
      const alpha=spec.kind==="angle"?value:4, speed=spec.kind==="speed"?value:10;
      const aero=c.steadyAero(model,speed,alpha,c.RHO0);
      text="CL "+c.F.d2(aero.cl)+" · подъёмная сила "+c.F.d2(aero.lift)+" Н при "+speed+" м/с и "+alpha+"°";
    }
    if(readout)readout.textContent=text;
    const mesh=r.buildMesh(model,options);
    if(spec.kind==="angle"){
      const a=c.U.rad(value),cg=c.massProps(model).cgX;
      for(const point of mesh.verts){const x=point.x-cg,z=point.z;point.x=cg+x*Math.cos(a)+z*Math.sin(a);point.z=-x*Math.sin(a)+z*Math.cos(a);}
    }
    const width=Math.max(220,canvas.clientWidth||550),height=215;
    const ratio=Math.min(window.devicePixelRatio||1,2);
    canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
    const ctx=canvas.getContext("2d");if(!ctx)return;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.fillStyle="#f4f5f2";ctx.fillRect(0,0,width,height);
    ctx.fillStyle="#c7cfca";for(let x=12;x<width;x+=18)for(let y=12;y<height;y+=18)ctx.fillRect(x,y,1,1);
    const pitch=spec.kind==="view"?(value===1?1.53:.04):current.topic==="drawing"?1.53:0.38;
    const cam=VZ.render3d.fitCamera(mesh,spec.kind==="view"?Math.PI/2:c.U.rad(rotation),pitch,width,height,36,1.22);
    const highlight=selectedPart||null;
    VZ.render3d.render(ctx,width,height,mesh,cam,{accent:model.skin.accent,highlight});
    if(spec.kind==="balance"){
      const cm=r.project(cam,{x:c.massProps(model).cgX,y:0,z:0},width,height);
      if(cm){ctx.fillStyle="#c64e28";ctx.beginPath();ctx.arc(cm.x,cm.y,5,0,2*Math.PI);ctx.fill();ctx.font="bold 14px sans-serif";ctx.fillText("ЦМ",cm.x+8,cm.y-4);}
    }
  }
  function currentLesson(grade) {
    const prefs = E.read("pref", "lesson");
    const recent = curriculum.find(selected) || curriculum.find(prefs?.lessonId);
    if (recent && (!grade || recent.grade === grade)) return recent;
    const remembered = curriculum.find(prefs?.byGrade?.[grade]);
    if (remembered && remembered.grade === grade) return remembered;
    return curriculum.lessons.find(item => item.grade === grade) || curriculum.lessons[0];
  }
  function select(id, openScreen = false) {
    const next = curriculum.find(id);
    if (!next) return;
    if (openScreen || next.grade !== VZ.ui.State.grade) {
      topicFilter = "all";
      searchQuery = "";
    }
    selected = next.id;
    mode = "program";
    try {
      const prefs = E.read("pref", "lesson");
      const byGrade = { ...prefs?.byGrade };
      const previous = curriculum.find(prefs?.lessonId);
      if (previous) byGrade[previous.grade] = previous.id;
      byGrade[next.grade] = next.id;
      E.write("pref", { id: "lesson", lessonId: next.id, byGrade });
    } catch (err) { E.report(err); }
    if (VZ.ui.State.grade !== next.grade) VZ.ui.setGrade(next.grade);
    if (openScreen) VZ.ui.go("lessons");
    else lesson.init();
  }
  const TOPIC_SHOWCASE={
    parts:{photo:"assets/photos/workshop-preview.webp",caption:"Учебная модель самолёта: крыло, фюзеляж, оперение и силовая установка",xray:"school-glider",rescue:"hudson-1549",story:"wood-fabric-wing"},
    geometry:{photo:"assets/photos/archive/tu144-nasa.webp",caption:"Ту-144ЛЛ (ОКБ Туполева + NASA) — как форма крыла меняет скорость и дальность",xray:"tu144",rescue:"transat-236",story:"tu144-concorde"},
    drawing:{photo:"assets/photos/archive/concorde.webp",caption:"Concorde — сверхзвуковая геометрия, рождённая на миллиметровых чертежах",xray:"tu144",rescue:"gimli-143",story:"tu144-concorde"},
    assembly:{photo:"assets/photos/archive/wright-1903.webp",caption:"Первый полёт братьев Райт (1903) — каркас, нервюры, рейки и натянутая ткань",xray:"school-glider",rescue:"izhma-514",story:"wood-fabric-wing"},
    balance:{photo:"assets/photos/archive/gimli-767.webp",caption:"«Планёр Гимли» (Boeing 767, 1983) — ошибка в расчёте массы и центровки",xray:"a320-hudson",rescue:"gimli-143",story:"an225-mriya"},
    flow:{photo:"assets/photos/archive/ekranoplan-lun.webp",caption:"Экраноплан «Лунь» / КМ («Каспийский монстр») — поток под крылом и экранный эффект",xray:"ekranoplan",rescue:"hudson-1549",story:"ekranoplan-km"},
    forces:{photo:"assets/photos/archive/sr71-nasa.webp",caption:"SR-71 «Чёрный дрозд» (NASA) — баланс сил и тепловой барьер на 3,2 Маха",xray:"sr71",rescue:"sioux-232",story:"sr71-mig25"},
    flight:{photo:"assets/photos/archive/hudson-1549.webp",caption:"«Чудо на Гудзоне» (2009) — планирование 68-тонного лайнера без двигателей",xray:"a320-hudson",rescue:"hudson-1549",story:"x15-buran"},
    test:{photo:"assets/photos/archive/x15-nasa.webp",caption:"Испытательный ракетоплан NASA X-15 — методика повторяемых лётных замеров",xray:"mig25",rescue:"izhma-514",story:"x15-buran"},
    project:{photo:"assets/photos/archive/an225-mriya.webp",caption:"Ан-225 «Мрия» с «Бураном» — системная интеграция и защита инженерного проекта",xray:"an225",rescue:"gander-911",story:"an225-mriya"}
  };

  function buildModeSwitch(list){
    const bar=document.createElement("div");
    bar.className="st-mode-switch st-mode-6";
    bar.setAttribute("role","tablist");
    bar.setAttribute("aria-label","Разделы авиационной академии");
    bar.innerHTML=
      '<button type="button" role="tab" data-lessons-mode="lessons" aria-selected="'+(mode==="program"||mode==="intro")+'">Уроки 5–9</button>'+
      '<button type="button" role="tab" data-lessons-mode="cinema" aria-selected="'+(mode==="cinema")+'">С Икара (История)</button>'+
      '<button type="button" role="tab" data-lessons-mode="engines" aria-selected="'+(mode==="engines")+'">Двигатели 3D</button>'+
      '<button type="button" role="tab" data-lessons-mode="xray" aria-selected="'+(mode==="xray")+'">Узлы самолётов</button>'+
      '<button type="button" role="tab" data-lessons-mode="stories" aria-selected="'+(mode==="stories")+'">Досье СССР/США</button>'+
      '<button type="button" role="tab" data-lessons-mode="rescue" aria-selected="'+(mode==="rescue")+'">Спаси борт!</button>';
    bar.querySelector('[data-lessons-mode="lessons"]').onclick=()=>{ if(mode!=="program"&&mode!=="intro"){mode="program";lesson.init();} };
    bar.querySelector('[data-lessons-mode="cinema"]').onclick=()=>{ if(mode!=="cinema"){mode="cinema";lesson.init();} };
    bar.querySelector('[data-lessons-mode="engines"]').onclick=()=>{ if(mode!=="engines"){mode="engines";lesson.init();} };
    bar.querySelector('[data-lessons-mode="xray"]').onclick=()=>{ if(mode!=="xray"){mode="xray";lesson.init();} };
    bar.querySelector('[data-lessons-mode="stories"]').onclick=()=>{ if(mode!=="stories"){mode="stories";lesson.init();} };
    bar.querySelector('[data-lessons-mode="rescue"]').onclick=()=>{ if(mode!=="rescue"){mode="rescue";lesson.init();} };
    list.append(bar);
  }
  lesson.open = id => select(id, true);
  lesson.followGrade = function () {
    if (mode !== "program" && mode !== "intro") return;
    mode = "program";
    topicFilter = "all";
    searchQuery = "";
    selected = currentLesson(VZ.ui.State.grade).id;
    if (VZ.ui.State.screen === "lessons") lesson.init();
  };
  lesson.openCinema=function(epochId){
    mode="cinema";
    if(epochId&&VZ.flightCinema)VZ.flightCinema.activeId=epochId;
    VZ.ui.go("lessons");
  };
  lesson.openEngines=function(engineId){
    mode="engines";
    if(engineId&&VZ.engineCutaway)VZ.engineCutaway.activeId=engineId;
    VZ.ui.go("lessons");
  };
  lesson.openStories=function(storyId){
    mode="stories";
    if(storyId&&VZ.stories)VZ.stories.activeId=storyId;
    VZ.ui.go("lessons");
  };
  lesson.openXray=function(aircraftId){
    mode="xray";
    if(aircraftId&&VZ.xray)VZ.xray.activeId=aircraftId;
    VZ.ui.go("lessons");
  };
  lesson.openRescue=function(scenarioId){
    mode="rescue";
    if(scenarioId&&VZ.rescueSim)VZ.rescueSim.activeId=scenarioId;
    VZ.ui.go("lessons");
  };
  lesson.TOPIC_SHOWCASE=TOPIC_SHOWCASE;
  lesson.init=function(){
    const list=document.getElementById("lesson-list"),host=document.getElementById("lesson-view");if(!list||!host)return;
    if(activeLabCtrl){activeLabCtrl.destroy();activeLabCtrl=null;}
    if(activeCinemaCtrl){activeCinemaCtrl.destroy();activeCinemaCtrl=null;}
    if(mode==="cinema"&&VZ.flightCinema){
      list.innerHTML="";
      buildModeSwitch(list);
      host.classList.remove("edu-board");
      VZ.flightCinema.renderNavList(list,()=>{lesson.init();});
      VZ.flightCinema.renderView(host,VZ.flightCinema.activeId,()=>{lesson.init();});
      return;
    }
    if(mode==="engines"&&VZ.engineCutaway){
      list.innerHTML="";
      buildModeSwitch(list);
      host.classList.remove("edu-board");
      VZ.engineCutaway.renderNavList(list,()=>{lesson.init();});
      VZ.engineCutaway.renderView(host,VZ.engineCutaway.activeId,()=>{lesson.init();});
      return;
    }
    if(mode==="stories"&&VZ.stories){
      list.innerHTML="";
      buildModeSwitch(list);
      host.classList.remove("edu-board");
      VZ.stories.renderNavList(list,()=>{lesson.init();});
      VZ.stories.renderView(host,VZ.stories.activeId,()=>{lesson.init();});
      return;
    }
    if(mode==="xray"&&VZ.xray){
      list.innerHTML="";
      buildModeSwitch(list);
      host.classList.remove("edu-board");
      VZ.xray.renderNavList(list,()=>{lesson.init();});
      VZ.xray.renderView(host,VZ.xray.activeId,()=>{lesson.init();});
      return;
    }
    if(mode==="rescue"&&VZ.rescueSim){
      list.innerHTML="";
      buildModeSwitch(list);
      host.classList.remove("edu-board");
      VZ.rescueSim.renderNavList(list,()=>{lesson.init();});
      VZ.rescueSim.renderView(host,VZ.rescueSim.activeId,()=>{lesson.init();});
      return;
    }
    const current=currentLesson(VZ.ui.State.unlockAll ? null : VZ.ui.State.grade);
    if(mode==="program"&&VZ.ui.State.grade!==current.grade)VZ.ui.setGrade(current.grade);
    const header=document.createElement("div");header.className="edu-course-filter";
    header.innerHTML='<label>Программа<select id="edu-grade">'+[5,6,7,8,9].map(g=>'<option value="'+g+'">'+g+' класс · 34 занятия</option>').join("")+'<option value="intro">Вводный практикум · 8 занятий</option></select></label>';
    if(mode==="intro"){introInit();list.prepend(header);const sw=document.createElement("div");buildModeSwitch(sw);list.prepend(sw.firstChild);host.classList.remove("edu-board");}
    else{
      list.innerHTML="";buildModeSwitch(list);list.append(header);
      const topicSelect=document.createElement("label");topicSelect.className="edu-lesson-jump";topicSelect.innerHTML='Тема<select id="edu-topic-filter"><option value="all">Все темы</option>'+Object.entries(curriculum.topics).map(([k,t])=>'<option value="'+k+'" '+(topicFilter===k?"selected":"")+'>'+E.escape(t[0])+'</option>').join("")+'</select>';
      header.append(topicSelect);
      const searchWrap=document.createElement("label");searchWrap.className="edu-lesson-jump";searchWrap.innerHTML='Поиск<input type="search" id="edu-lesson-search" value="'+E.escape(searchQuery)+'" placeholder="Срыв, размах, ЦМ...">';
      header.append(searchWrap);
      const learnedSet=new Set(E.all("learned").filter(l=>l.complete===true).map(l=>l.id));
      const fullGroup=curriculum.lessons.filter(l=>l.grade===current.grade);
      const qLower=searchQuery.trim().toLowerCase();
      const group=fullGroup.filter(l=>(topicFilter==="all"||l.topic===topicFilter)&&(!qLower||(l.title+" "+l.label+" "+l.practice).toLowerCase().includes(qLower)));
      const contents=document.createElement("details");contents.className="edu-course-list";contents.open=(typeof window==="undefined"||window.innerWidth>760);
      contents.innerHTML='<summary>Занятия ('+group.length+' / '+fullGroup.length+')</summary>';
      list.append(contents);
      for(const entry of group){
        const isDone=learnedSet.has(entry.id);
        const button=document.createElement("button");button.type="button";button.className="lesson-btn"+(isDone?" is-done":"");
        button.setAttribute("aria-current",String(entry.id===current.id));
        button.innerHTML='<span class="ln">'+(isDone?"✓":String(entry.number).padStart(2,"0"))+'</span><span><b>'+E.escape(entry.title)+'</b><span>'+E.escape(entry.label)+'</span></span>';
        button.onclick=()=>select(entry.id);contents.append(button);
      }
      if(!group.length){
        const empty=document.createElement("p");empty.className="edu-hint";empty.style.padding="8px";empty.textContent="Уроков по фильтру нет.";contents.append(empty);
      }
      header.querySelector("#edu-topic-filter").onchange=e=>{topicFilter=e.target.value;lesson.init();};
      const searchInp=header.querySelector("#edu-lesson-search");
      searchInp.oninput=e=>{searchQuery=e.target.value;const pos=e.target.selectionStart;lesson.init();const next=document.getElementById("edu-lesson-search");if(next){next.focus();next.setSelectionRange(pos,pos);}};

      let done=E.read("learned",current.id),observed=E.read("observation",current.id),quiz=E.read("quiz",current.id),prediction=E.read("prediction",current.id);
      const overrides=VZ.classroom?.planFor?.(current.id);
      const spec=experimentFor(current);
      const plot=experimentPlot(spec),assessment=assessmentFor(current,VZ.ui.State.model);
      const title=E.escape(overrides?.title ||current.title),mins=overrides?.minutes||current.minutes;
      const unitStr=spec.unit?" "+spec.unit:"";
      const viewControls=spec.kind==="view"?
        '<div class="edu-view-choices" role="group" aria-label="Сравнить ракурсы"><button type="button" data-viewpoint="0" aria-pressed="true">Сбоку</button><button type="button" data-viewpoint="1" aria-pressed="false">Сверху</button></div>'+
        '<input id="edu-variable" type="hidden" min="0" max="1" step="1" value="0"><output id="edu-value" class="edu-view-status">Сбоку</output>':
        '<label>Поворот модели <input type="range" min="-180" max="180" step="2" value="-40" id="edu-rotate"><output id="edu-angle">−40°</output></label>'+
        '<label>'+spec.label+' <input id="edu-variable" type="range" min="'+spec.min+'" max="'+spec.max+'" step="'+spec.step+'" value="'+spec.value+'"><output id="edu-value"></output></label>';
      const relatedStories=(VZ.stories?.forLesson?.(current)||[]);
      const storyBridgeHtml=relatedStories.length
        ? '<div class="st-lesson-bridge" aria-label="Исторический сюжет по теме"><span>История авиации по теме урока:</span>'+
          relatedStories.map(st=>'<button type="button" class="st-chip-btn" data-open-story="'+E.escape(st.id)+'">'+E.escape(st.title)+'</button>').join("")+'</div>'
        : "";
      const storiesPillHtml=VZ.stories?'<button type="button" class="edu-stories-pill" data-open-stories-tab>Истории авиации →</button>':"";
      const deckBtnsHtml=VZ.teacherDeck
        ? '<button type="button" class="btn btn-primary btn-sm" id="edu-present">Презентация на доску</button>'+
          '<button type="button" class="btn btn-ghost btn-sm" id="edu-present-notes">С суфлёром</button>'+
          '<button type="button" class="btn btn-ghost btn-sm" id="edu-print-handout">Раздатка А4</button>'
        : '';
      const practiceBarHtml=lesson.renderPracticeBar(current.topic,VZ.ui.State.model?.name);
      const savedSteps=E.read("steps",current.id)?.done||[];
      const lessonSteps=[
        "Сделайте прогноз до запуска стенда: сравните режимы А и Б.",
        current.practice,
        current.experiment,
        "Проверьте расчёт и зафиксируйте артефакт: "+current.outcome+"."
      ];
      const predDir=assessment.mb>assessment.ma?"B":assessment.ma>assessment.mb?"A":"same";
      const predChoices=spec.kind==="view"
        ? [["A","Вид сбоку (А)"],["B","Вид сверху (Б)"]]
        : [["A","Больше при А ("+assessment.a+unitStr+")"],["B","Больше при Б ("+assessment.b+unitStr+")"],["same","Не изменится"]];
      const predHtml='<div class="edu-predict" id="edu-predict">'+
        '<div class="edu-predict-head"><strong>Шаг 1 · Твой прогноз до опыта</strong><span class="edu-mono">'+E.escape(assessment.metric)+'</span></div>'+
        '<p class="edu-predict-q">Как изменится «'+E.escape(assessment.metric)+'» при переходе от А ('+E.escape(assessment.a)+unitStr+') к Б ('+E.escape(assessment.b)+unitStr+')?</p>'+
        '<div class="edu-predict-btns" role="group" aria-label="Прогноз результата">'+
          predChoices.map(([val,lbl])=>'<button type="button" class="edu-predict-btn" data-predict="'+val+'" aria-pressed="'+(prediction?.choice===val)+'">'+E.escape(lbl)+'</button>').join("")+
        '</div>'+
        '<div class="edu-predict-fb" id="edu-predict-fb" role="status"></div>'+
      '</div>';

      const gradeIdx=fullGroup.findIndex(x=>x.id===current.id);
      const prevLesson=gradeIdx>0?fullGroup[gradeIdx-1]:null;
      const nextLesson=gradeIdx>=0&&gradeIdx<fullGroup.length-1?fullGroup[gradeIdx+1]:null;
      const useInteractiveLab=!!VZ.lessonLabs;
      const show=TOPIC_SHOWCASE[current.topic]||TOPIC_SHOWCASE.flow;
      const heroBannerHtml='<div class="edu-visual-hero">'+
        '<div class="edu-visual-copy">'+
          '<div class="edu-lesson-top"><span class="edu-mono">'+current.grade+' класс · Урок '+current.number+' из 34 · '+mins+' мин · '+E.escape(current.label)+'</span><div class="edu-top-tools">'+deckBtnsHtml+'<button class="btn btn-ghost btn-sm" id="edu-board">'+(board?"Закрыть режим доски":"Крупный лист")+'</button></div></div>'+
          '<h1>'+title+'</h1>'+
          '<p class="edu-lead">'+current.practice+'</p>'+
          '<div class="edu-wow-links">'+
            (VZ.xray?'<button type="button" class="btn btn-primary btn-sm" data-open-xray="'+show.xray+'">Изучить узлы самолёта</button>':'')+
            (VZ.stories?'<button type="button" class="btn btn-ghost btn-sm" data-open-story="'+show.story+'">Досье по теме</button>':'')+
            (VZ.rescueSim&&(current.topic==="flight"||current.topic==="forces"||current.topic==="balance")?'<button type="button" class="btn btn-ghost btn-sm" data-open-rescue="'+show.rescue+'">Спаси борт на карте</button>':'')+
          '</div>'+
        '</div>'+
        (VZ.sourceProfile ? '<p class="hint">Архивная фотография доступна в полной сборке.</p>' : '<figure class="edu-visual-photo"><img src="'+show.photo+'" alt="'+E.escape(show.caption)+'" loading="lazy"><figcaption>'+E.escape(show.caption)+'</figcaption></figure>') +
      '</div>';

      host.classList.toggle("edu-board",board);
      host.innerHTML='<div class="edu-lesson">'+heroBannerHtml+practiceBarHtml+storyBridgeHtml+'<div id="wl-progress" aria-label="Прогресс занятия"></div>'+
      '<div id="edu-cinema-host"></div>'+
      predHtml+
      (useInteractiveLab
        ? '<div class="edu-lab-switcher" role="tablist" aria-label="Вид интерактивного стенда">'+
            '<button type="button" role="tab" data-lab-tab="interactive" aria-selected="'+(labView==="interactive")+'">Интерактивная лаборатория · '+E.escape(VZ.lessonLabs.TOPIC_META[current.topic]?.badge||"Стенд")+'</button>'+
            '<button type="button" role="tab" data-lab-tab="classic3d" aria-selected="'+(labView==="classic3d")+'">3D-модель + график расчёта</button>'+
          '</div><div id="edu-interactive-lab" '+(labView==="interactive"?"":"hidden")+'></div>'
        : '')+
      '<div class="edu-scene" id="edu-classic-scene" '+(useInteractiveLab&&labView==="interactive"?"hidden":"")+'><div class="edu-model-tools"><label>Узел модели <select id="edu-part"><option value="">Вся сборка</option><option value="wing">Крыло</option><option value="fuse">Фюзеляж</option><option value="tail">Оперение</option></select></label></div><canvas aria-label="Учебная модель самолёта" id="edu-3d"></canvas>'+viewControls+'<div class="edu-demo-readout" id="edu-readout"></div></div>'+
      '<div class="edu-columns"><section><h2>Что проверяем</h2><p>'+current.theory+'</p><h2>Маршрут опыта (отмечайте шаги)</h2><div class="edu-step-list">'+
        lessonSteps.map((st,idx)=>'<label class="edu-step-item"><input type="checkbox" data-edu-step="'+idx+'"'+(savedSteps.includes(idx)?" checked":"")+'><span><b>Шаг '+(idx+1)+'.</b> '+E.escape(st)+'</span></label>').join("")+
      '</div><div class="edu-actions"><a class="btn btn-primary" href="#'+current.screen+'" data-go="'+current.screen+'">'+names[current.screen]+'</a></div></section>'+
      '<section><h2>Результат занятия</h2><div class="edu-outcome-pill">'+E.escape(current.outcome)+'</div><h2>Материалы</h2><p>'+current.materials+'</p><h2>Вопрос для обсуждения</h2><div class="edu-question-card"><p><strong>'+current.question+'</strong></p><p class="edu-hint">Как показания интерактивного стенда подтверждают ваш ответ?</p></div></section></div>'+
      '<form class="edu-quiz" id="edu-quiz"><p class="edu-mono">Проверка по действующей модели · '+current.grade+' класс</p><h2>Проверить знание</h2><p>'+assessment.question+'</p><div class="edu-quiz-ab"><span class="edu-mono">'+assessment.parameter+' · А: '+assessment.a+unitStr+' · Б: '+assessment.b+unitStr+'</span><div class="edu-quiz-ab-btns"><button type="button" class="llab-chip" data-quiz-jump="a">Показать А на стенде</button><button type="button" class="llab-chip" data-quiz-jump="b">Показать Б на стенде</button></div></div>'+
      (assessment.comparative?'<fieldset><legend>Выберите ответ</legend><label><input type="radio" name="answer" value="A" required> '+assessment.optionA+'</label><label><input type="radio" name="answer" value="B"> '+assessment.optionB+'</label>'+(spec.kind==="view"?'':'<label><input type="radio" name="answer" value="same"> Одинаково</label>')+'</fieldset>':
        '<label>Ответ, '+assessment.unit+'<input name="answer" inputmode="decimal" type="text" required autocomplete="off" placeholder="Точность '+assessment.precision+' знак(а) после запятой"></label>')+
      '<button type="submit" class="btn btn-primary">Проверить ответ</button><p id="edu-quiz-feedback" role="status"></p></form>'+
      (VZ.sourceProfile ? '<p class="hint">Видео доступно в полной сборке.</p>' : '<details class="edu-fold"><summary>Короткое видео · '+current.label+' · 12 с</summary><video controls preload="none" playsinline src="'+current.video+'" aria-label="'+current.label+'"></video><p>Схема с текстовыми пояснениями, без звука.</p></details>') +
      '<details class="edu-fold"><summary>Критерии и рекомендации учителю</summary><ul><li>Представлен результат «'+current.outcome+'».</li><li>Показаны исходные условия и ход наблюдения или расчёта.</li><li>Ответ на вопрос опирается на показанные данные.</li></ul><p>'+current.method+'</p>'+(overrides?.notes?'<p>'+E.escape(overrides.notes)+'</p>':'')+(VZ.teacherDeck?'<div class="edu-actions"><button type="button" class="btn btn-primary btn-sm" data-open-deck-from-fold>Запустить презентацию (7 слайдов)</button><button type="button" class="btn btn-ghost btn-sm" data-print-deck-from-fold>Печать раздатки А4</button></div>':'')+'</details>'+
      '<form id="edu-reflect" class="edu-form"><label>Мой вывод<textarea required maxlength="2000" name="reflection" rows="2">'+E.escape(done?.reflection||"")+'</textarea></label><button class="btn btn-primary">'+(done?"Обновить вывод":"Сохранить результат занятия")+'</button><p class="edu-hint" role="status">'+(done?.complete?"Занятие подтверждено на этом устройстве.":done?"Черновик вывода сохранён. Завершите опыт и проверку.":"")+'</p></form>'+
      '<nav class="edu-pager" aria-label="Соседние занятия">'+(prevLesson?'<button type="button" class="btn btn-ghost" data-jump-lesson="'+prevLesson.id+'">← '+prevLesson.number+'. '+E.escape(prevLesson.title)+'</button>':'<span></span>')+(nextLesson?'<button type="button" class="btn btn-primary" data-jump-lesson="'+nextLesson.id+'">'+nextLesson.number+'. '+E.escape(nextLesson.title)+' →</button>':'')+'</nav></div>';

      host.querySelectorAll('[data-go="lab"]').forEach(btn=>btn.addEventListener("click",()=>VZ.ui.setGrade(current.grade)));
      host.querySelectorAll("[data-lesson-part]").forEach(btn=>btn.addEventListener("click",()=>{VZ.ui.State.selection=btn.dataset.lessonPart;}));
      host.querySelector("[data-open-stories-tab]")?.addEventListener("click",()=>{mode="stories";lesson.init();});
      host.querySelectorAll("[data-open-story]").forEach(btn=>btn.addEventListener("click",()=>VZ.stories?.open?.(btn.dataset.openStory)));
      if(VZ.flightCinema){
        activeCinemaCtrl=VZ.flightCinema.mountLessonAnimation(host.querySelector("#edu-cinema-host"),current);
      }
      host.querySelectorAll("[data-open-cinema]").forEach(btn=>btn.addEventListener("click",()=>lesson.openCinema(btn.dataset.openCinema)));
      host.querySelectorAll("[data-open-engine]").forEach(btn=>btn.addEventListener("click",()=>lesson.openEngines(btn.dataset.openEngine)));
      host.querySelectorAll("[data-open-xray]").forEach(btn=>btn.addEventListener("click",()=>lesson.openXray(btn.dataset.openXray)));
      host.querySelectorAll("[data-open-rescue]").forEach(btn=>btn.addEventListener("click",()=>lesson.openRescue(btn.dataset.openRescue)));
      host.querySelector("#edu-present")?.addEventListener("click",()=>VZ.teacherDeck?.open(current.id));
      host.querySelector("#edu-present-notes")?.addEventListener("click",()=>VZ.teacherDeck?.open(current.id,{notes:true}));
      host.querySelector("#edu-print-handout")?.addEventListener("click",()=>VZ.teacherDeck?.printHandout(current.id));
      host.querySelector("[data-open-deck-from-fold]")?.addEventListener("click",()=>VZ.teacherDeck?.open(current.id));
      host.querySelector("[data-print-deck-from-fold]")?.addEventListener("click",()=>VZ.teacherDeck?.printHandout(current.id));
      host.querySelectorAll("[data-jump-lesson]").forEach(btn=>btn.addEventListener("click",()=>select(btn.dataset.jumpLesson)));
      host.querySelectorAll("[data-edu-step]").forEach(chk=>chk.addEventListener("change",()=>{
        const listDone=Array.from(host.querySelectorAll("[data-edu-step]:checked")).map(x=>Number(x.dataset.eduStep));
        try{E.write("steps",{id:current.id,done:listDone,updated:new Date().toISOString()});}catch(err){/* ignore */}
      }));

      const canvas=host.querySelector("#edu-3d"),range=host.querySelector("#edu-rotate"),variable=host.querySelector("#edu-variable"),part=host.querySelector("#edu-part");
      const graph=document.createElement("div");graph.className="wl-plot";graph.setAttribute("aria-label","Расчёт по текущему проекту");
      canvas.parentElement.insertBefore(graph,canvas.nextSibling);
      if(quiz?.modelKey!==assessment.modelKey)quiz=null;
      const validObservation=()=>observed?.modelKey===assessment.modelKey && Number.isFinite(observed?.before) &&
        Number.isFinite(observed?.after) && observed.value!==spec.value;
      const updateProgress=()=>paintLessonProgress(host.querySelector("#wl-progress"),current,done,validObservation(),quiz?.correct===true);
      const updatePredictionUI=()=>{
        const fb=host.querySelector("#edu-predict-fb");if(!fb)return;
        if(!prediction?.choice){fb.textContent="Выберите гипотезу до опыта, затем проверьте её на стенде ниже.";fb.dataset.tone="";return;}
        if(!validObservation()){fb.textContent="Прогноз сохранён. Теперь измените параметр в лаборатории ниже, чтобы проверить гипотезу!";fb.dataset.tone="pending";return;}
        const matched=prediction.choice===predDir;
        fb.dataset.tone=matched?"ok":"warn";
        fb.textContent=matched?"✓ Ваш прогноз совпал с физическим расчётом модели!":"Интересно: физическая модель дала другой результат — сравните условия А и Б в лаборатории.";
      };
      host.querySelectorAll("[data-predict]").forEach(btn=>btn.addEventListener("click",()=>{
        prediction=E.write("prediction",{id:current.id,choice:btn.dataset.predict,modelKey:assessment.modelKey,updated:new Date().toISOString()});
        host.querySelectorAll("[data-predict]").forEach(b=>b.setAttribute("aria-pressed",String(b===btn)));
        updatePredictionUI();
      }));
      const syncCompletion=()=>{
        if(!done?.reflection)return;
        const complete=validObservation()&&quiz?.correct===true;
        done=E.write("learned",{...done,id:current.id,complete,observation:validObservation()?observed:null,
          quiz:quiz?.correct?quiz:null,updated:new Date().toISOString()});
        host.querySelector("#edu-reflect [role=status]").textContent=complete?
          "Занятие подтверждено: опыт, проверка и вывод сохранены.":"Черновик вывода сохранён. Завершите опыт и проверку.";
        updateProgress();
      };
      if(Number.isFinite(observed?.value))variable.value=String(observed.value);
      let plotted=null;
      const redraw=()=>{
        if(range)host.querySelector("#edu-angle").textContent=range.value+"°";
        host.querySelector("#edu-value").textContent=spec.kind==="view"?(Number(variable.value)===1?"Вид сверху":"Вид сбоку"):variable.value+" "+spec.unit;
        if(spec.kind==="view")host.querySelectorAll("[data-viewpoint]").forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.viewpoint===variable.value)));
        if(!host.querySelector("#edu-classic-scene")?.hidden){
          draw(canvas,current,range?Number(range.value):90,part.value,Number(variable.value),host.querySelector("#edu-readout"));
        }
        if(plotted!==variable.value){plotted=variable.value;plot(graph,Number(variable.value));}
      };
      const recordObservation=(value)=>{
        if(value===spec.value)return;
        try{observed=E.write("observation",{id:current.id,kind:spec.kind,baseline:spec.value,value,
          before:measureExperiment(spec,VZ.ui.State.model,spec.value),after:measureExperiment(spec,VZ.ui.State.model,value),
          modelKey:assessment.modelKey,updated:new Date().toISOString()});syncCompletion();updateProgress();updatePredictionUI();}
        catch(err){E.report(err);}
      };

      if(useInteractiveLab){
        activeLabCtrl=VZ.lessonLabs.mount(host.querySelector("#edu-interactive-lab"),{
          topic:current.topic,
          model:VZ.ui.State.model,
          spec,
          assessment,
          initialValue:Number(variable.value),
          height:265,
          onValueChange:(val,commit)=>{
            variable.value=String(val);
            redraw();
            if(commit)recordObservation(val);
          }
        });
        host.querySelectorAll("[data-lab-tab]").forEach(tabBtn=>tabBtn.addEventListener("click",()=>{
          labView=tabBtn.dataset.labTab;
          host.querySelectorAll("[data-lab-tab]").forEach(b=>b.setAttribute("aria-selected",String(b===tabBtn)));
          host.querySelector("#edu-interactive-lab").hidden=labView!=="interactive";
          host.querySelector("#edu-classic-scene").hidden=labView!=="classic3d";
          if(labView==="classic3d")redraw();
          else activeLabCtrl?.redraw?.();
        }));
      }

      if(range)range.oninput=redraw;
      part.onchange=redraw;
      variable.oninput=()=>{redraw();if(activeLabCtrl&&activeLabCtrl.getValue()!==Number(variable.value))activeLabCtrl.setValue(Number(variable.value),false);};
      host.querySelectorAll("[data-viewpoint]").forEach(button=>button.onclick=()=>{
        variable.value=button.dataset.viewpoint;
        variable.dispatchEvent(new Event("input",{bubbles:true}));
        variable.dispatchEvent(new Event("change",{bubbles:true}));
      });
      variable.onchange=()=>recordObservation(Number(variable.value));

      host.querySelectorAll("[data-quiz-jump]").forEach(btn=>btn.addEventListener("click",()=>{
        const which=btn.dataset.quizJump;
        const val=spec.kind==="view"?(which==="a"?0:1):Number(which==="a"?assessment.a:assessment.b);
        if(!Number.isFinite(val))return;
        if(activeLabCtrl)activeLabCtrl.setValue(val,true);
        else{variable.value=String(val);redraw();recordObservation(val);}
        host.querySelector("#edu-interactive-lab,#edu-classic-scene")?.scrollIntoView?.({behavior:"smooth",block:"nearest"});
      }));

      redraw();updateProgress();updatePredictionUI();
      const quizForm=host.querySelector("#edu-quiz"),quizFeedback=host.querySelector("#edu-quiz-feedback");
      if(quiz?.correct){quizFeedback.textContent="Верно · "+assessment.answerText+". Проверено на сохранённой версии модели.";
        quizForm.querySelectorAll("input,button[type=submit]").forEach(input=>input.disabled=true);}
      quizForm.onsubmit=e=>{
        e.preventDefault();const answer=new FormData(quizForm).get("answer");if(answer===null)return;
        const correct=assessment.check(answer);
        try{quiz=E.write("quiz",{id:current.id,correct,answer:String(answer),expected:assessment.expected,
          attempts:(quiz?.attempts||0)+1,modelKey:assessment.modelKey,updated:new Date().toISOString()});
          quizFeedback.textContent=correct?"Верно · "+assessment.answerText+". Ответ связан с текущим проектом.":
            spec.kind==="view"?"Пока неверно. Переключите ракурс сбоку и сверху: где различимы обе консоли?":
            "Пока неверно. Нажмите «Показать А» и «Показать Б», сравните показания стенда и единицы, затем попробуйте ещё раз.";
          if(correct)quizForm.querySelectorAll("input,button[type=submit]").forEach(input=>input.disabled=true);
          syncCompletion();updateProgress();
        }catch(err){E.report(err);}
      };
      host.querySelector("#edu-board").onclick=()=>{board=!board;host.classList.toggle("edu-board",board);host.querySelector("#edu-board").textContent=board?"Закрыть режим доски":"Крупный лист";redraw();activeLabCtrl?.redraw?.();};
      host.querySelector("#edu-reflect").onsubmit=e=>{e.preventDefault();const reflection=e.target.elements.reflection.value.trim();if(!reflection)return;
        try{done=E.write("learned",{...done,id:current.id,reflection,updated:new Date().toISOString()});syncCompletion();updateProgress();e.target.querySelector("button").textContent="Обновить вывод";}catch(err){E.report(err);}
      };
    }
    const grade=header.querySelector("select");grade.value=mode==="intro"?"intro":String(current.grade);
    grade.onchange=()=>{topicFilter="all";searchQuery="";if(grade.value==="intro"){mode="intro";lesson.init();}else select(currentLesson(Number(grade.value)).id);};
  };
  lesson.assessmentFor=assessmentFor;
  lesson.experimentFor=experimentFor;
})(typeof globalThis !== "undefined" ? globalThis : this);



