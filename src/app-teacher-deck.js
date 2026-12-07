/* ============================================================
   ВЗЛЁТ LAB · ИНТЕРАКТИВНЫЕ ПРЕЗЕНТАЦИИ ДЛЯ УЧИТЕЛЕЙ
   Полноэкранный интерактивный движок слайдов для всех 170 уроков
   5–9 классов, 8 вводных практикумов и 5 историй авиации:
   - пошаговое раскрытие теории (Space)
   - живое голосование класса («Прогноз класса»)
   - встроенные физические/3D-лаборатории прямо на слайде
   - маркер на доске + лазерная указка поверх любого слайда
   - заметки учителя с сохранением + таймер класса + печать раздатки
   ============================================================ */
(function (root) {
  "use strict";
  root.VZ = root.VZ || {};
  const VZ = root.VZ;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[ch]));
  }

  const ICONS = {
    prev: '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.5 4.5L7 10l5.5 5.5"/></svg>',
    next: '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 4.5L13 10l-5.5 5.5"/></svg>',
    pen: '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 3.5l3 3-9.5 9.5H4v-3l9.5-9.5z"/></svg>',
    laser: '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="3.2"/><path d="M10 2v3M10 15v3M2 10h3M15 10h3"/></svg>',
    notes: '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="14" height="14" rx="2"/><path d="M6.5 7.5h7M6.5 10.5h7M6.5 13.5h4.5"/></svg>',
    timer: '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="11" r="6.5"/><path d="M10 7.5V11l2.5 1.5M7.5 2.5h5"/></svg>',
    grid: '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="5.5" height="5.5" rx="1"/><rect x="11.5" y="3" width="5.5" height="5.5" rx="1"/><rect x="3" y="11.5" width="5.5" height="5.5" rx="1"/><rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1"/></svg>',
    full: '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8V3h5M17 8V3h-5M3 12v5h5M17 12v5h-5"/></svg>',
    pause: '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="3.5" height="12" rx="1"/><rect x="11.5" y="4" width="3.5" height="12" rx="1"/></svg>',
    print: '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7V3h10v4M5 14H3.5A1.5 1.5 0 012 12.5v-3A1.5 1.5 0 013.5 8h13A1.5 1.5 0 0118 9.5v3a1.5 1.5 0 01-1.5 1.5H15"/><rect x="5" y="12" width="10" height="5"/></svg>',
    close: '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l10 10M15 5L5 15"/></svg>'
  };

  const TOPIC_FORMULAS = {
    parts: {
      formula: "Узел = детали + соединения + ориентир носа",
      keyFact: "Левая и правая консоли симметричны относительно продольной оси фюзеляжа.",
      roles: ["Конструктор (вращает 3D-сборку)", "Чертёжник (отмечает ориентиры)", "Контролёр (сверяет симметрию)"]
    },
    geometry: {
      formula: "AR = b² / S · λ = c_конц / c_корн",
      keyFact: "При росте размаха b и сохранении хорд удлинение AR растёт, а индуктивное сопротивление падает.",
      roles: ["Геометр (измеряет размах и хорды)", "Расчётчик (считает S и AR)", "Докладчик (сравнивает А и Б)"]
    },
    drawing: {
      formula: "L_ист = L_черт × M (надпись не зависит от зума)",
      keyFact: "В ортогональной проекции истинные размеры сохраняются для отрезков, параллельных плоскости вида.",
      roles: ["Конструктор (строит 3 вида)", "Метролог (проверяет отрезок 100 мм)", "Эксперт (читает чертёж без подсказок)"]
    },
    assembly: {
      formula: "m_сборки = Σ m_деталей + m_крепежа",
      keyFact: "Сухая примерка на ровной плоскости выявляет перекос до склеивания или печати.",
      roles: ["Сборщик (контроль соосности)", "Технолог (весы и допуски)", "Инспектор ОТК (чек-лист симметрии)"]
    },
    balance: {
      formula: "x_ЦМ = Σ(m_i · x_i) / Σ m_i · норма 25–38% САХ",
      keyFact: "Перенос груза меняет центр масс без изменения общей массы, если груз остаётся на борту.",
      roles: ["Балансировщик (двигает балласт)", "Метролог (фиксирует % САХ)", "Испытатель (оценивает устойчивость)"]
    },
    flow: {
      formula: "L = ½ · ρ · v² · S · CL(α)",
      keyFact: "До критического угла атаки CL растёт почти линейно, а после угла срыва поток отрывается.",
      roles: ["Оператор трубы (меняет угол α)", "Аналитик (строит кривую CL)", "Штурман (ищет точку срыва)"]
    },
    forces: {
      formula: "q = ½ · ρ · v² · G = m · g · L / G",
      keyFact: "Увеличение скорости в 2 раза увеличивает динамический напор и подъёмную силу в 4 раза.",
      roles: ["Физик (векторы G, L, D, T)", "Расчётчик (считает q в Па)", "Пилот (оценивает режим полёта)"]
    },
    flight: {
      formula: "K = L / D ≈ Дальность / Потеря высоты",
      keyFact: "На установившемся планировании траектория — прямая под углом снижения arctg(1/K).",
      roles: ["Пилот (запуск А и Б)", "Хронометрист (время и высота)", "Штурман (угол планирования)"]
    },
    test: {
      formula: "Среднее = Σx / n · Размах = max − min",
      keyFact: "Научный эксперимент меняет одну переменную за раз и проверяет повторяемость серией попыток.",
      roles: ["Испытатель (держит условия)", "Протоколист (ведёт таблицу)", "Статистик (медиана и разброс)"]
    },
    project: {
      formula: "Решение = Цель + Ограничения + Сравнение A/Б",
      keyFact: "Инженерный вывод опирается на числа и честно называет границы применимости модели.",
      roles: ["Руководитель (критерии)", "Главный конструктор (вариант Б)", "Оппонент (ищет ограничения)"]
    }
  };

  const SCREEN_LABELS = {
    hangar: "Открыть Ангар",
    builder: "Открыть в Конструкторе",
    drawing: "Открыть Чертёж ГОСТ А3",
    workshop: "Открыть Мастерскую",
    lab: "Открыть аэротрубу",
    flight: "Открыть Тренажёр полёта",
    "uch-dere": "Запустить на Полигоне 86",
    class: "В Кабинет учителя",
    aircraft: "3D-разборка эпох"
  };

  function splitIntoPoints(text, extraA, extraB) {
    const sentences = String(text || "")
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const out = [];
    for (const s of sentences) {
      if (out.length < 3) out.push(s);
      else out[2] = out[2] + " " + s;
    }
    if (out.length < 2 && extraA) out.push(extraA);
    if (out.length < 3 && extraB) out.push(extraB);
    return out.slice(0, 3);
  }

  function getIntroLessons() {
    if (Array.isArray(VZ.lessons?.INTRO_LESSONS) && VZ.lessons.INTRO_LESSONS.length) {
      return VZ.lessons.INTRO_LESSONS;
    }
    return [
      { n: 1, title: "Первый планер", sub: "почему он вообще летит", time: "45 мин", demo: "alpha", goal: "Связать угол атаки с подъёмной силой.", steps: ["Откройте Трубу и поставьте 4°", "Зафиксируйте CL", "Увеличьте до 14°", "Запустите полёт"], question: "Почему при 20° модель перестаёт держаться?", answer: "Наступает срыв потока: подъёмная сила падает." },
      { n: 2, title: "Крыло и чертёж", sub: "размах меняет всё", time: "45 мин", demo: "span", goal: "Связать размах, площадь и качество планирования.", steps: ["Увеличьте размах до 1200 мм", "Сравните площадь и удлинение", "Запустите полёт", "Сравните варианты"], question: "Почему длинное крыло летит дальше?", answer: "Больше удлинение — меньше индуктивное сопротивление." }
    ];
  }

  function introToLessonRecord(item) {
    const topic = item.demo === "alpha" ? "flow" : item.demo === "cg" ? "balance" : "geometry";
    const tInfo = VZ.curriculum?.topics?.[topic] || ["Практикум", item.goal, item.steps.join(" "), "Проведите демонстрацию на интерактивной доске.", "Цифровая модель и блокнот", "builder"];
    return {
      id: "intro-" + item.n,
      kind: "intro",
      grade: 0,
      number: item.n,
      minutes: parseInt(item.time, 10) || 45,
      topic,
      label: "Вводный практикум · " + item.sub,
      title: item.title,
      practice: item.goal,
      theory: tInfo[1] + " " + item.goal,
      experiment: item.steps.join(" "),
      method: "Пошаговый практикум: покажите живой стенд на доске, попросите класс предсказать эффект, затем сравните с ответом: " + item.answer,
      materials: tInfo[4],
      question: item.question,
      answer: item.answer,
      outcome: "Выполнен опыт «" + item.title + "» и сформулирован ответ с опорой на числа",
      screen: topic === "flow" ? "lab" : topic === "balance" ? "builder" : "drawing",
      steps: item.steps
    };
  }

  function storyToDeckMeta(story) {
    const topicMap = {
      "tu144-concorde": "flow",
      "an225-mriya": "forces",
      "ekranoplan-km": "flight",
      "wood-fabric-wing": "assembly",
      "miyazaki-craft": "project"
    };
    const topic = topicMap[story.id] || "flow";
    return {
      id: "story-" + story.id,
      kind: "story",
      storyId: story.id,
      grade: -1,
      number: 0,
      minutes: 45,
      topic,
      label: "История авиации · " + (story.era || ""),
      title: story.title,
      subtitle: story.subtitle || "",
      story
    };
  }

  function rescueToDeckMeta(sc) {
    return {
      id: "rescue-" + sc.id,
      kind: "rescue",
      rescueId: sc.id,
      xrayId: sc.xrayId || "a320-hudson",
      grade: -2,
      number: 0,
      minutes: 45,
      topic: sc.mode === "atc" ? "project" : sc.id === "gimli-143" ? "balance" : sc.id === "sioux-232" ? "forces" : "flight",
      label: "Спаси борт! · " + sc.aircraft,
      title: sc.title,
      subtitle: sc.brief,
      practice: sc.brief,
      theory: sc.physicsLesson + " " + sc.realOutcome,
      experiment: sc.hintSuccess || "Запустите симуляцию на карте и попробуйте спасти борт.",
      method: "Разберите физику происшествия, проведите голосование класса «Что выберет капитан?», затем запустите живой симулятор на карте прямо с доски.",
      materials: "Интерактивная карта симулятора «Спаси борт!» и материалы об устройстве самолёта.",
      question: sc.mode === "atc"
        ? "Как диспетчеры смогли посадить 4500 бортов без единой аварии и какие инженерные системы появились после 2001 года?"
        : "Какое инженерное решение и закон физики позволили экипажу спасти людей в этой ситуации?",
      answer: sc.realOutcome,
      outcome: "Выполнена спасательная посадка на карте и разобрана физика манёвра",
      photo: sc.photo,
      photoCredit: sc.photoCredit,
      steps: sc.mode === "atc"
        ? (sc.safetyReforms || [sc.brief, sc.realOutcome])
        : [
            "Изучите обстановку на карте и оцените зелёный круг досягаемости планирования.",
            "Активируйте резервные системы кабины (ВСУ / ветротурбина / закрылки / скольжение).",
            "Выведите борт на безопасную траекторию посадки.",
            "Сравните свой результат с реальным манёвром экипажа."
          ],
      screen: "lessons",
      rescue: sc
    };
  }

  function listDecks() {
    const decks = [];
    const cur = VZ.curriculum?.lessons || [];
    for (const l of cur) {
      decks.push({
        id: l.id,
        kind: "curriculum",
        grade: l.grade,
        number: l.number,
        topic: l.topic,
        label: l.label,
        title: l.title,
        minutes: VZ.classroom?.planFor?.(l.id)?.minutes || l.minutes || 45,
        labBadge: VZ.lessonLabs?.TOPIC_META?.[l.topic]?.badge || "Стенд",
        slideCount: 7
      });
    }
    for (const item of getIntroLessons()) {
      const rec = introToLessonRecord(item);
      decks.push({
        id: rec.id,
        kind: "intro",
        grade: 0,
        number: rec.number,
        topic: rec.topic,
        label: "Вводный практикум",
        title: rec.title,
        minutes: rec.minutes,
        labBadge: VZ.lessonLabs?.TOPIC_META?.[rec.topic]?.badge || "Стенд",
        slideCount: 7
      });
    }
    const stories = Array.isArray(VZ.storiesData) ? VZ.storiesData : [];
    for (let i = 0; i < stories.length; i++) {
      const st = stories[i];
      const meta = storyToDeckMeta(st);
      decks.push({
        id: meta.id,
        kind: "story",
        grade: -1,
        number: i + 1,
        topic: meta.topic,
        label: "Секретное досье СССР / США / NASA",
        title: st.title,
        minutes: 45,
        labBadge: "Досье + миф/факт",
        slideCount: 7
      });
    }
    const rescues = Array.isArray(VZ.rescueSim?.SCENARIOS) ? VZ.rescueSim.SCENARIOS : [];
    for (let i = 0; i < rescues.length; i++) {
      const sc = rescues[i];
      const meta = rescueToDeckMeta(sc);
      decks.push({
        id: meta.id,
        kind: "rescue",
        grade: -2,
        number: i + 1,
        topic: meta.topic,
        label: meta.label,
        title: sc.title,
        minutes: 45,
        labBadge: sc.mode === "atc" ? "Радар УВД" : "Симулятор на карте",
        slideCount: 7
      });
    }
    const epochs = Array.isArray(VZ.flightCinema?.EPOCHS) ? VZ.flightCinema.EPOCHS : [];
    for (let i = 0; i < epochs.length; i++) {
      const ep = epochs[i];
      decks.push({
        id: "epoch-" + ep.id,
        kind: "epoch",
        grade: -3,
        number: ep.order,
        topic: "flow",
        label: "История с Икара · " + ep.era,
        title: ep.title,
        minutes: 45,
        labBadge: "3D-фильм Blender + физика",
        slideCount: 7
      });
    }
    const engines = Array.isArray(VZ.engineCutaway?.ENGINES) ? VZ.engineCutaway.ENGINES : [];
    for (let i = 0; i < engines.length; i++) {
      const eng = engines[i];
      decks.push({
        id: "engine-" + eng.id,
        kind: "engine",
        grade: -4,
        number: i + 1,
        topic: "forces",
        label: "Двигатели 3D · Моторный стенд",
        title: eng.name,
        minutes: 45,
        labBadge: "3D-разрез двигателя",
        slideCount: 7
      });
    }
    return decks;
  }

  function epochToDeckMeta(ep) {
    return {
      id: "epoch-" + ep.id,
      kind: "epoch",
      grade: -3,
      number: ep.order,
      minutes: 45,
      topic: ep.id === "montgolfier" ? "balance" : ep.id === "davinci" ? "parts" : "flow",
      label: "История полёта · " + ep.era,
      title: ep.title,
      practice: ep.lead,
      theory: ep.storySteps.join(" "),
      experiment: "Измените параметр «" + ep.sliderLabel + "» и сравните картину с 3D-фильмом Blender.",
      method: "Покажите классу 3D-фильм эпохи, обсудите исторический миф и проверьте числами на стенде.",
      materials: "Интерактивная хронология полёта и 3D-рендер Blender 5.0.",
      question: "Какой физический закон определял возможности полёта в эпоху «" + ep.short + "»?",
      answer: ep.storySteps[ep.storySteps.length - 1],
      outcome: "Разобран этап эволюции полёта «" + ep.short + "» с физическим расчётом",
      steps: ep.storySteps,
      screen: "lessons"
    };
  }

  function engineToDeckMeta(eng) {
    const partEntries = Object.values(eng.parts || {});
    return {
      id: "engine-" + eng.id,
      kind: "engine",
      grade: -4,
      number: 1,
      minutes: 45,
      topic: "forces",
      label: "Моторный стенд 3D · " + eng.sub,
      title: eng.name,
      practice: eng.sub,
      theory: partEntries.slice(0, 3).map((p) => p.title + ": " + p.desc).join(" "),
      experiment: "Измените РУД, степень сжатия и проверьте нештатные режимы на 3D-разрезе.",
      method: "Откройте 3D-разрез двигателя на доске, покажите вращение валов и температуру газов по сечениям.",
      materials: "3D WebGL-разрез силовой установки ВЗЛЁТ LAB.",
      question: "Как создаётся тяга в установке «" + eng.name + "» и какая деталь наиболее нагружена по температуре?",
      answer: partEntries[0]?.desc || eng.sub,
      outcome: "Изучено устройство и термодинамика двигателя в разрезе",
      steps: partEntries.slice(0, 4).map((p) => p.title + " (" + p.mat + ")"),
      screen: "lessons"
    };
  }

  function resolveDeckSource(deckId) {
    if (String(deckId).startsWith("epoch-")) {
      const eid = String(deckId).slice(6);
      const ep = (VZ.flightCinema?.EPOCHS || []).find((x) => x.id === eid);
      if (ep) return epochToDeckMeta(ep);
    }
    if (String(deckId).startsWith("engine-")) {
      const gid = String(deckId).slice(7);
      const eng = (VZ.engineCutaway?.ENGINES || []).find((x) => x.id === gid);
      if (eng) return engineToDeckMeta(eng);
    }
    if (String(deckId).startsWith("rescue-")) {
      const rid = String(deckId).slice(7);
      const sc = (VZ.rescueSim?.SCENARIOS || []).find((x) => x.id === rid);
      if (sc) return rescueToDeckMeta(sc);
    }
    if (String(deckId).startsWith("story-")) {
      const sid = String(deckId).slice(6);
      const st = (VZ.storiesData || []).find((s) => s.id === sid);
      if (st) return storyToDeckMeta(st);
    }
    if (String(deckId).startsWith("intro-")) {
      const num = Number(String(deckId).slice(6));
      const item = getIntroLessons().find((x) => x.n === num);
      if (item) return introToLessonRecord(item);
    }
    const cur = VZ.curriculum?.find?.(deckId);
    if (cur) return { ...cur, kind: "curriculum" };
    const first = VZ.curriculum?.lessons?.[0];
    return first ? { ...first, kind: "curriculum" } : introToLessonRecord(getIntroLessons()[0]);
  }

  function pollOptionsFor(source, assessment, spec) {
    if (source.kind === "story" && source.story?.myths?.length) {
      const m = source.story.myths[0];
      return {
        prompt: "Миф или факт? «" + (m.statement || m.claim || "") + "»",
        subtitle: "Попросите класс проголосовать поднятием руки до инженерного разбора.",
        options: [
          { id: "fact", label: "Это инженерный факт", hint: "Подтверждается физикой и документами" },
          { id: "myth", label: "Это миф / преувеличение", hint: "Реальная физика работает иначе" },
          { id: "unsure", label: "Нужен расчёт на модели", hint: "Проверим цифрами на следующем слайде" }
        ],
        correctId: m.isFact ? "fact" : "myth",
        explanation: m.explanation
      };
    }
    if (spec?.kind === "view") {
      return {
        prompt: assessment.question,
        subtitle: "Пусть класс проголосует, прежде чем мы переключим 3D-ракурс на доске.",
        options: [
          { id: "A", label: "Вид сбоку (А)", hint: "Силуэт от носа до хвоста" },
          { id: "B", label: "Вид сверху (Б)", hint: "Обе консоли по бокам от оси" },
          { id: "same", label: "Одинаково на обоих видах", hint: "Разницы не видно" }
        ],
        correctId: assessment.expected
      };
    }
    if (assessment) {
      const unit = spec?.unit ? " " + spec.unit : "";
      const dir = assessment.mb > assessment.ma ? "B" : assessment.ma > assessment.mb ? "A" : "same";
      return {
        prompt: "Прогноз до опыта: где будет больше «" + assessment.metric + "»?",
        subtitle: assessment.parameter + " · Условие А = " + assessment.a + unit + " · Условие Б = " + assessment.b + unit,
        options: [
          { id: "A", label: "Больше при А (" + assessment.a + unit + ")", hint: "Первый режим опыта" },
          { id: "B", label: "Больше при Б (" + assessment.b + unit + ")", hint: "Второй режим опыта" },
          { id: "same", label: "Не изменится (одинаково)", hint: "Параметр не влияет на величину" }
        ],
        correctId: dir
      };
    }
    return {
      prompt: source.question || "Как изменится поведение модели в этом опыте?",
      subtitle: "Соберите гипотезы класса перед запуском демонстрации.",
      options: [
        { id: "up", label: "Показатель вырастет", hint: "Положительный эффект" },
        { id: "down", label: "Показатель уменьшится", hint: "Обратная зависимость" },
        { id: "same", label: "Останется прежним", hint: "Величина не зависит от фактора" }
      ],
      correctId: "up"
    };
  }

  function buildDeck(deckId, modelInput) {
    const source = resolveDeckSource(deckId);
    const model = modelInput || VZ.ui?.State?.model || VZ.core?.defaultModel?.();
    const overrides = source.kind === "curriculum" ? VZ.classroom?.planFor?.(source.id) : null;
    const savedNote = VZ.edu?.read?.("deckNote", source.id)?.text || "";
    const topic = source.topic || "flow";
    const topicMeta = VZ.lessonLabs?.TOPIC_META?.[topic] || { labTitle: "Живая лаборатория", badge: "Стенд", summary: "" };
    const formulaPack = TOPIC_FORMULAS[topic] || TOPIC_FORMULAS.flow;

    // Spec & real model-linked assessment
    let spec = null;
    let assessment = null;
    if (source.kind === "curriculum" && VZ.lessons?.assessmentFor) {
      assessment = VZ.lessons.assessmentFor(source, model);
      spec = VZ.lessons.experimentFor ? VZ.lessons.experimentFor(source) : {
        kind: assessment.kind,
        label: assessment.parameter,
        min: topic === "flow" ? -8 : topic === "forces" || topic === "flight" ? 4 : topic === "balance" ? 0 : 70,
        max: topic === "flow" ? 24 : topic === "forces" || topic === "flight" ? 22 : topic === "balance" ? 100 : 130,
        step: 1,
        value: topic === "flow" ? 4 : topic === "forces" || topic === "flight" ? 10 : topic === "balance" ? 40 : 100,
        unit: assessment.unit === "CL" ? "°" : assessment.unit
      };
    } else {
      spec = topic === "flow"
        ? { kind: "angle", label: "Угол атаки", min: -8, max: 24, step: 1, value: 4, unit: "°" }
        : topic === "balance"
          ? { kind: "balance", label: "Положение груза 20 г", min: 0, max: 100, step: 2, value: 40, unit: "% длины" }
          : topic === "forces" || topic === "flight"
            ? { kind: "speed", label: "Скорость потока", min: 4, max: 22, step: 1, value: 10, unit: "м/с" }
            : { kind: "span", label: "Размах от исходного", min: 70, max: 130, step: 2, value: 100, unit: "%" };
      if (VZ.lessons?.assessmentFor && source.kind === "intro") {
        assessment = VZ.lessons.assessmentFor({ ...source, grade: 6, number: source.number }, model);
      }
    }

    const title = overrides?.title || source.title;
    const minutes = overrides?.minutes || source.minutes || 45;
    const poll = pollOptionsFor(source, assessment, spec);
    const theoryPoints = source.kind === "story"
      ? (source.story.chapters || []).slice(0, 3).map((ch) => ch.title + ": " + ch.text)
      : splitIntoPoints(source.theory, formulaPack.keyFact, source.experiment);

    const practiceSteps = source.steps || (source.kind === "story"
      ? (source.story.practice?.steps?.length
          ? source.story.practice.steps
          : (source.story.chapters || []).slice(0, 3).map((ch) => ch.title + ": " + (ch.lead || ch.text)))
      : [
          source.practice,
          source.experiment,
          "Зафиксируйте числа на модели при двух значениях параметра.",
          "Подготовьте итоговый артефакт: " + source.outcome + "."
        ]);

    const relatedStories = source.kind === "story"
      ? [source.story]
      : (VZ.stories?.forLesson?.(source) || []);

    const slides = [
      {
        index: 0,
        id: "cover",
        kicker: (source.kind === "story" || source.kind === "rescue" || source.kind === "epoch" || source.kind === "engine") ? source.label : source.kind === "intro" ? "Вводный практикум · Занятие " + source.number : source.grade + " класс · Урок " + source.number + " из 34",
        navTitle: "Титул и вызов",
        title,
        timing: "3 мин",
        teacherCue: "Откройте урок интригой: покрутите 3D-самолёт на экране и задайте классу проблемный вопрос, не называя ответ сразу."
      },
      {
        index: 1,
        id: "theory",
        kicker: "Ключевая идея",
        navTitle: "Теория шаг за шагом",
        title: "Физика и инженерный принцип",
        points: theoryPoints,
        formula: formulaPack.formula,
        keyFact: formulaPack.keyFact,
        timing: "7 мин",
        teacherCue: "Нажимайте Пробел, чтобы открывать тезисы по одному. Обсудите формулу и единицы измерения до запуска стенда."
      },
      {
        index: 2,
        id: "poll",
        kicker: "Гипотеза до опыта",
        navTitle: "Прогноз класса",
        title: "Голосование класса перед экспериментом",
        poll,
        timing: "5 мин",
        teacherCue: "Сначала соберите голоса поднятием рук (кликайте по вариантам +1). Важно зафиксировать спорные мнения до показа реального расчёта."
      },
      {
        index: 3,
        id: "lab",
        kicker: topicMeta.badge,
        navTitle: "Живая лаборатория",
        title: topicMeta.labTitle,
        timing: "12 мин",
        teacherCue: "Демонстрируйте на доске: нажмите «Условие А» → «Записать замер», затем «Условие Б» → «Записать замер». Пригласите ученика подвигать ползунок."
      },
      {
        index: 4,
        id: "practice",
        kicker: "Командная работа",
        navTitle: "Практикум и таймер",
        title: "Задание для групп и мастерская",
        steps: practiceSteps,
        materials: source.materials || "Цифровая модель ВЗЛЁТ LAB, линейка и рабочий лист.",
        roles: formulaPack.roles,
        screen: source.screen || "builder",
        timing: "10 мин",
        teacherCue: "Включите встроенный таймер на 5–10 минут. При необходимости перейдите в рабочий инструмент одним кликом — плашка сверху вернёт вас на этот слайд."
      },
      {
        index: 5,
        id: "check",
        kicker: "Проверка по модели",
        navTitle: "Разбор и проверка",
        title: "Сверяем прогнозы с расчётом",
        timing: "5 мин",
        teacherCue: "Сопоставьте результаты голосования со слайда 3 с расчётными числами модели. Разберите вопрос для обсуждения."
      },
      {
        index: 6,
        id: "wrap",
        kicker: "Итоги и критерии",
        navTitle: "Итог и критерии",
        title: "Что получилось и куда дальше",
        outcome: source.outcome || (source.story?.takeaway || "Инженерный вывод подтверждён числами"),
        criteria: [
          "Представлен результат: «" + (source.outcome || "Инженерный разбор") + "».",
          "Показаны исходные условия, единицы и ход наблюдения/расчёта.",
          "Ответ на вопрос опирается на измеренные числа, а не на догадку."
        ],
        relatedStories,
        timing: "3 мин",
        teacherCue: "Отметьте с классом три критерия приёмки, раздайте печатный лист при необходимости и анонсируйте следующее занятие."
      }
    ];

    return {
      id: source.id,
      kind: source.kind,
      source,
      title,
      minutes,
      topic,
      spec,
      assessment,
      poll,
      method: overrides?.notes || source.method || (source.story?.summary || ""),
      savedNote,
      slides
    };
  }

  // Session runtime state for active presentation
  const rt = {
    open: false,
    deck: null,
    slideIndex: 0,
    revealedCount: 1,
    votes: {}, // { [deckId]: { [optId]: count } }
    logs: {},  // { [deckId]: Array<{ value, unit, summary, time }> }
    labValues: {}, // { [deckId]: number }
    checkedSteps: {}, // { [deckId]: Set<number> }
    checkedRubric: {},
    showAnswer: false,
    quizResult: null,
    notesOpen: false,
    gridOpen: false,
    timerOpen: false,
    blackout: false,
    largeText: false,
    tool: "none", // none | pen | laser
    penColor: "#E87832",
    strokes: [], // per-slide ink strokes
    laserTrail: [],
    timerSeconds: 300,
    timerPreset: 300,
    timerRunning: false,
    timerHandle: 0,
    activeLab: null,
    coverYaw: -38,
    coverPitch: 0.34,
    overlayEl: null,
    returnBannerEl: null
  };

  function getVotes(deckId, options) {
    if (!rt.votes[deckId]) {
      const map = {};
      for (const o of options) map[o.id] = 0;
      rt.votes[deckId] = map;
    }
    return rt.votes[deckId];
  }

  function getLogs(deckId) {
    if (!rt.logs[deckId]) rt.logs[deckId] = [];
    return rt.logs[deckId];
  }

  function playChime() {
    try {
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.16);
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.56);
    } catch (e) { /* audio blocked */ }
  }

  function fmtClock(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0");
  }

  function stopTimer() {
    rt.timerRunning = false;
    if (rt.timerHandle) {
      clearInterval(rt.timerHandle);
      rt.timerHandle = 0;
    }
  }

  function startTimer() {
    if (rt.timerRunning) return;
    if (rt.timerSeconds <= 0) rt.timerSeconds = rt.timerPreset;
    rt.timerRunning = true;
    rt.timerHandle = setInterval(() => {
      rt.timerSeconds = Math.max(0, rt.timerSeconds - 1);
      updateTimerDisplays();
      if (rt.timerSeconds === 0) {
        stopTimer();
        playChime();
        updateTimerDisplays();
      }
    }, 1000);
    updateTimerDisplays();
  }

  function updateTimerDisplays() {
    if (!rt.overlayEl) return;
    const text = fmtClock(rt.timerSeconds);
    rt.overlayEl.querySelectorAll("[data-td-clock]").forEach((el) => {
      el.textContent = text;
    });
    const pct = rt.timerPreset > 0 ? Math.max(0, Math.min(100, (rt.timerSeconds / rt.timerPreset) * 100)) : 0;
    rt.overlayEl.querySelectorAll("[data-td-timer-bar]").forEach((el) => {
      el.style.width = pct + "%";
    });
    rt.overlayEl.querySelectorAll("[data-td-timer-toggle]").forEach((el) => {
      el.textContent = rt.timerRunning ? "Пауза" : "Старт";
    });
  }

  function showReturnPill(deckId, slideIdx) {
    removeReturnPill();
    if (typeof document === "undefined") return;
    const pill = document.createElement("div");
    pill.className = "td-return-pill";
    pill.innerHTML =
      '<span>Презентация на паузе · слайд ' + (slideIdx + 1) + '</span>' +
      '<button type="button" class="btn btn-primary btn-sm" data-td-resume>Вернуться к презентации</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-td-dismiss aria-label="Скрыть">×</button>';
    pill.querySelector("[data-td-resume]").onclick = () => {
      removeReturnPill();
      open(deckId, { slideIndex: slideIdx });
    };
    pill.querySelector("[data-td-dismiss]").onclick = () => removeReturnPill();
    document.body.appendChild(pill);
    rt.returnBannerEl = pill;
  }

  function removeReturnPill() {
    if (rt.returnBannerEl) {
      rt.returnBannerEl.remove();
      rt.returnBannerEl = null;
    }
  }

  function destroyActiveLab() {
    if (rt.activeLab) {
      rt.activeLab.destroy();
      rt.activeLab = null;
    }
  }

  function nextDeckId(currentId) {
    const all = listDecks();
    const idx = all.findIndex((d) => d.id === currentId);
    if (idx >= 0 && idx + 1 < all.length) return all[idx + 1].id;
    return null;
  }

  function printHandout(deckId) {
    const deck = buildDeck(deckId);
    const w = root.open ? root.open("", "_blank") : null;
    if (!w) {
      VZ.ui?.toast?.("Разрешите всплывающие окна для печати раздаточного листа");
      return false;
    }
    const a = deck.assessment;
    const spec = deck.spec;
    const unit = spec?.unit ? " " + spec.unit : "";
    const html = '<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Конспект и раздатка · ' + esc(deck.title) + '</title>' +
      '<style>body{font:13px/1.5 system-ui,-apple-system,sans-serif;color:#17212b;margin:12mm;max-width:190mm}' +
      'h1{font-size:22px;margin:0 0 6px}h2{font-size:15px;margin:16px 0 6px;border-bottom:1px solid #c6d2de;padding-bottom:3px}' +
      '.meta{font:12px monospace;color:#556575;margin-bottom:10px}.box{border:1px solid #aeb9c6;padding:10px;border-radius:4px;margin:8px 0}' +
      'table{width:100%;border-collapse:collapse;margin:8px 0}th,td{border:1px solid #aeb9c6;padding:6px 8px;text-align:left}' +
      '.lines{height:54px;border-bottom:1px dashed #8494a4;margin-bottom:8px}.teacher{page-break-before:always;border-top:2px solid #17212b;padding-top:10px}' +
      '@media print{body{margin:8mm}}</style></head><body>' +
      '<div class="meta">ВЗЛЁТ LAB · РАБОЧИЙ ЛИСТ УЧЕНИКА · ' + esc(deck.slides[0].kicker) + ' · ' + deck.minutes + ' мин</div>' +
      '<h1>' + esc(deck.title) + '</h1>' +
      '<p><strong>Цель:</strong> ' + esc(deck.source.practice || deck.source.subtitle || "") + '</p>' +
      '<div class="box"><strong>Прогноз до опыта:</strong> ' + esc(deck.poll.prompt) + '<br>' +
      deck.poll.options.map((o) => '☐ ' + esc(o.label)).join(" &nbsp;&nbsp; ") + '</div>' +
      '<h2>Протокол измерений</h2>' +
      '<table><thead><tr><th>Режим</th><th>Параметр (' + esc(spec?.label || "параметр") + ')</th><th>Измерение на модели</th><th>Наблюдение</th></tr></thead><tbody>' +
      '<tr><td>Условие А</td><td>' + esc(a ? a.a + unit : "—") + '</td><td></td><td></td></tr>' +
      '<tr><td>Условие Б</td><td>' + esc(a ? a.b + unit : "—") + '</td><td></td><td></td></tr>' +
      '</tbody></table>' +
      '<h2>Вопрос для обсуждения</h2><p>' + esc(deck.source.question || "") + '</p><div class="lines"></div>' +
      '<h2>Мой инженерный вывод</h2><div class="lines"></div><div class="lines"></div>' +
      '<div class="teacher"><div class="meta">ПАМЯТКА И КЛЮЧИ ДЛЯ УЧИТЕЛЯ · НЕ РАЗДАВАТЬ УЧЕНИКАМ</div>' +
      '<h2>Методика и ход презентации (7 слайдов)</h2>' +
      '<ol>' + deck.slides.map((s) => '<li><strong>' + esc(s.navTitle) + ' (' + esc(s.timing) + '):</strong> ' + esc(s.teacherCue) + '</li>').join("") + '</ol>' +
      '<p><strong>Методическая заметка:</strong> ' + esc(deck.method) + '</p>' +
      (deck.savedNote ? '<p><strong>Личные заметки учителя:</strong> ' + esc(deck.savedNote) + '</p>' : '') +
      (a ? '<div class="box"><strong>Контрольный расчёт по текущей модели:</strong> ' + esc(a.question) + ' → <strong>' + esc(a.answerText) + '</strong></div>' : '') +
      '</div></body></html>';
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
    return true;
  }

  function renderCover3D(canvas) {
    if (!canvas || !VZ.render3d || !VZ.core) return;
    const model = VZ.ui?.State?.model || VZ.core.defaultModel();
    const dpr = Math.min(root.devicePixelRatio || 1, 2);
    const w = Math.max(240, canvas.clientWidth || 420);
    const h = Math.max(200, canvas.clientHeight || 280);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cs = getComputedStyle(document.documentElement);
    const paper = cs.getPropertyValue("--paper").trim() || "#F4F6F8";
    const rule = cs.getPropertyValue("--rule").trim() || "#DCE3EA";
    const blue = cs.getPropertyValue("--blue").trim() || "#195DD8";
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = rule;
    for (let y = 12; y < h; y += 18) for (let x = 12; x < w; x += 18) ctx.fillRect(x, y, 1.2, 1.2);
    const mesh = VZ.render3d.buildMesh(model, { lite: false });
    const cam = VZ.render3d.fitCamera(mesh, (rt.coverYaw * Math.PI) / 180, rt.coverPitch, w, h, 34, 1.16);
    VZ.render3d.render(ctx, w, h, mesh, cam, { accent: model.skin?.accent || blue });
  }

  function bindAnnotationCanvas(canvas) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let drawing = false;
    let activeStroke = null;
    let laserRaf = 0;

    function resize() {
      const dpr = Math.min(root.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 800;
      const h = canvas.clientHeight || 500;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint();
    }

    function paint() {
      const w = canvas.clientWidth || 800;
      const h = canvas.clientHeight || 500;
      ctx.clearRect(0, 0, w, h);
      const slideStrokes = rt.strokes[rt.slideIndex] || [];
      for (const st of slideStrokes) {
        if (st.points.length < 2) continue;
        ctx.strokeStyle = st.color;
        ctx.lineWidth = st.width;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        st.points.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x * w, p.y * h);
          else ctx.lineTo(p.x * w, p.y * h);
        });
        ctx.stroke();
      }
      // Laser trail
      const now = Date.now();
      rt.laserTrail = rt.laserTrail.filter((p) => now - p.t < 420);
      if (rt.laserTrail.length > 1) {
        for (let i = 1; i < rt.laserTrail.length; i++) {
          const p0 = rt.laserTrail[i - 1];
          const p1 = rt.laserTrail[i];
          const alpha = Math.max(0, 1 - (now - p1.t) / 420);
          ctx.strokeStyle = "rgba(232, 60, 40, " + alpha.toFixed(2) + ")";
          ctx.lineWidth = 4 + alpha * 4;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(p0.x * w, p0.y * h);
          ctx.lineTo(p1.x * w, p1.y * h);
          ctx.stroke();
        }
        const tip = rt.laserTrail[rt.laserTrail.length - 1];
        ctx.fillStyle = "#ff3b2f";
        ctx.beginPath();
        ctx.arc(tip.x * w, tip.y * h, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function tickLaser() {
      if (!canvas.isConnected) return;
      if (rt.laserTrail.length) {
        paint();
        laserRaf = root.requestAnimationFrame(tickLaser);
      } else {
        laserRaf = 0;
      }
    }

    function relPoint(e) {
      const r = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - r.left) / Math.max(1, r.width),
        y: (e.clientY - r.top) / Math.max(1, r.height),
        t: Date.now()
      };
    }

    canvas.addEventListener("pointerdown", (e) => {
      if (rt.tool === "none") return;
      canvas.setPointerCapture?.(e.pointerId);
      const pt = relPoint(e);
      if (rt.tool === "pen") {
        drawing = true;
        if (!rt.strokes[rt.slideIndex]) rt.strokes[rt.slideIndex] = [];
        activeStroke = { color: rt.penColor, width: 3.5, points: [pt] };
        rt.strokes[rt.slideIndex].push(activeStroke);
        paint();
      } else if (rt.tool === "laser") {
        drawing = true;
        rt.laserTrail.push(pt);
        paint();
        if (!laserRaf && typeof root.requestAnimationFrame === "function") laserRaf = root.requestAnimationFrame(tickLaser);
      }
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!drawing) return;
      const pt = relPoint(e);
      if (rt.tool === "pen" && activeStroke) {
        activeStroke.points.push(pt);
        paint();
      } else if (rt.tool === "laser") {
        rt.laserTrail.push(pt);
        paint();
        if (!laserRaf && typeof root.requestAnimationFrame === "function") laserRaf = root.requestAnimationFrame(tickLaser);
      }
    });

    const endDraw = () => { drawing = false; activeStroke = null; };
    canvas.addEventListener("pointerup", endDraw);
    canvas.addEventListener("pointercancel", endDraw);

    resize();
    canvas._redrawAnnotations = paint;
    canvas._resizeAnnotations = resize;
  }

  function renderSlideContent(deck, slide) {
    const a = deck.assessment;
    const spec = deck.spec;
    const unit = spec?.unit ? " " + spec.unit : "";
    const model = VZ.ui?.State?.model || VZ.core?.defaultModel?.();

    if (slide.id === "cover") {
      const g = VZ.core?.wingGeometry?.(model);
      const mp = VZ.core?.massProps?.(model);
      const show = VZ.lessons?.TOPIC_SHOWCASE?.[deck.topic];
      const coverPhoto = deck.source.photo || deck.source.story?.photos?.[0]?.src || show?.photo || null;
      const coverCaption = deck.source.photoCredit || deck.source.story?.photos?.[0]?.caption || show?.caption || "";
      return '<div class="td-slide td-slide-cover">' +
        '<div class="td-cover-copy">' +
          '<div class="td-chip-row"><span class="td-pill">' + esc(slide.kicker) + '</span><span class="td-pill td-pill-soft">' + deck.minutes + ' мин</span><span class="td-pill td-pill-soft">' + esc(VZ.lessonLabs?.TOPIC_META?.[deck.topic]?.badge || "Интерактив") + '</span></div>' +
          '<h1 class="td-title">' + esc(deck.title) + '</h1>' +
          '<p class="td-lead">' + esc(deck.source.practice || deck.source.subtitle || "") + '</p>' +
          '<details class="td-intrigue" open><summary>Проблемный вопрос урока</summary><p>' + esc(deck.source.question || deck.poll.prompt) + '</p></details>' +
          '<div class="td-cover-actions">' +
            '<button type="button" class="btn btn-primary btn-lg" data-td-nav="next">Начать урок →</button>' +
            (deck.source.rescueId ? '<button type="button" class="btn btn-orange btn-lg" data-td-rescue="' + esc(deck.source.rescueId) + '">Запустить симулятор на карте!</button>' : '<button type="button" class="btn btn-ghost btn-lg" data-td-goto="3">Сразу в живую лабораторию</button>') +
          '</div>' +
        '</div>' +
        '<div class="td-cover-visual">' +
          (coverPhoto
            ? '<img src="' + esc(coverPhoto) + '" alt="' + esc(deck.title) + '" style="display:block;width:100%;height:clamp(220px,33vh,320px);object-fit:cover;background:#0f172a">' +
              '<div class="td-cover-caption"><span>' + esc(coverCaption) + '</span></div>'
            : '<canvas class="td-cover-3d" id="td-cover-3d" aria-label="Интерактивная 3D-модель самолёта"></canvas>' +
              '<div class="td-cover-caption"><span>Покрутите 3D-модель мышью</span><span>' + esc(model?.name || "Учебный планер") + (g ? ' · размах ' + VZ.core.F.mm(g.installedSpan) + ' мм · ' + VZ.core.F.int(mp.total * 1000) + ' г' : '') + '</span></div>') +
        '</div>' +
      '</div>';
    }

    if (slide.id === "theory") {
      const total = slide.points.length;
      const shown = Math.min(total, Math.max(1, rt.revealedCount));
      return '<div class="td-slide td-slide-theory">' +
        '<div class="td-slide-head"><h2>' + esc(slide.title) + '</h2>' +
          '<div class="td-reveal-ctl"><span class="td-mono">Открыто ' + shown + ' из ' + total + '</span>' +
          (shown < total ? '<button type="button" class="btn btn-primary btn-sm" data-td-reveal="next">Показать следующий тезис (Пробел)</button>' : '<button type="button" class="btn btn-ghost btn-sm" data-td-reveal="reset">Скрыть заново</button>') +
          '</div></div>' +
        '<div class="td-theory-grid">' +
          '<ol class="td-points">' +
            slide.points.map((pt, i) =>
              '<li class="td-point' + (i < shown ? " is-shown" : " is-hidden") + '" data-td-point="' + i + '">' +
                '<span class="td-point-n">' + (i + 1) + '</span>' +
                '<div class="td-point-body">' + (i < shown ? esc(pt) : '<em>Нажмите или Пробел, чтобы открыть шаг ' + (i + 1) + '</em>') + '</div>' +
              '</li>'
            ).join("") +
          '</ol>' +
          '<aside class="td-formula-card">' +
            '<div class="td-formula-label">Ключевая связь</div>' +
            '<div class="td-formula-expr">' + esc(slide.formula) + '</div>' +
            '<p class="td-formula-fact">' + esc(slide.keyFact) + '</p>' +
            (deck.source.video ? '<details class="td-mini-video"><summary>Короткая видеосхема · 12 с</summary><video controls preload="none" playsinline src="' + esc(deck.source.video) + '"></video></details>' : '') +
          '</aside>' +
        '</div>' +
      '</div>';
    }

    if (slide.id === "poll") {
      const votes = getVotes(deck.id, slide.poll.options);
      const totalVotes = Object.values(votes).reduce((acc, n) => acc + n, 0);
      return '<div class="td-slide td-slide-poll">' +
        '<div class="td-slide-head"><div><h2>' + esc(slide.poll.prompt) + '</h2><p class="td-sub">' + esc(slide.poll.subtitle) + '</p></div>' +
          '<div class="td-poll-meta"><span class="td-mono">Всего голосов: <b>' + totalVotes + '</b></span><button type="button" class="btn btn-ghost btn-sm" data-td-poll-reset>Сбросить</button></div></div>' +
        '<div class="td-poll-list">' +
          slide.poll.options.map((opt) => {
            const count = votes[opt.id] || 0;
            const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
            return '<div class="td-poll-row">' +
              '<div class="td-poll-main">' +
                '<button type="button" class="td-poll-hit" data-td-vote="' + esc(opt.id) + '" data-delta="1">' +
                  '<div class="td-poll-fill" style="width:' + pct + '%"></div>' +
                  '<div class="td-poll-text"><strong>' + esc(opt.label) + '</strong><span>' + esc(opt.hint || "") + '</span></div>' +
                  '<div class="td-poll-stat"><b>' + count + '</b><small>' + pct + '%</small></div>' +
                '</button>' +
                '<button type="button" class="td-poll-minus" data-td-vote="' + esc(opt.id) + '" data-delta="-1" aria-label="Убрать один голос">−1</button>' +
              '</div>' +
            '</div>';
          }).join("") +
        '</div>' +
        '<div class="td-poll-foot"><span>Кликайте по строке варианта, чтобы быстро добавлять поднятые руки. На слайде 6 сравним прогноз класса с расчётом!</span>' +
          '<button type="button" class="btn btn-primary" data-td-nav="next">Проверить прогнозы на живой модели →</button></div>' +
      '</div>';
    }

    if (slide.id === "lab") {
      const logs = getLogs(deck.id);
      return '<div class="td-slide td-slide-lab">' +
        '<div class="td-lab-layout">' +
          '<div class="td-lab-mount" id="td-lab-mount"></div>' +
          '<aside class="td-lab-log">' +
            '<div class="td-lab-log-head"><strong>Протокол класса</strong>' +
            (logs.length ? '<button type="button" class="btn btn-quiet btn-sm" data-td-clear-log>Очистить</button>' : '') + '</div>' +
            (logs.length
              ? '<ol class="td-log-list">' + logs.map((entry, idx) =>
                  '<li><span class="td-mono">#' + (idx + 1) + ' · ' + esc(entry.value) + (entry.unit ? " " + esc(entry.unit) : "") + '</span><p>' + esc(entry.summary) + '</p></li>'
                ).join("") + '</ol>'
              : '<p class="td-log-empty">Нажмите «Условие А» → «Записать замер», затем «Условие Б» → «Записать замер», чтобы сравнить измерения класса на доске.</p>') +
          '</aside>' +
        '</div>' +
      '</div>';
    }

    if (slide.id === "practice") {
      const checked = rt.checkedSteps[deck.id] || new Set();
      return '<div class="td-slide td-slide-practice">' +
        '<div class="td-practice-grid">' +
          '<section class="td-practice-steps">' +
            '<h2>Порядок работы класса</h2>' +
            '<div class="td-checklist">' +
              slide.steps.map((st, idx) =>
                '<label class="td-check-row"><input type="checkbox" data-td-step="' + idx + '"' + (checked.has(idx) ? " checked" : "") + '><span><b>Шаг ' + (idx + 1) + '.</b> ' + esc(st) + '</span></label>'
              ).join("") +
            '</div>' +
            '<div class="td-practice-launch">' +
              (deck.source.rescueId ? '<button type="button" class="btn btn-orange" data-td-rescue="' + esc(deck.source.rescueId) + '">Запустить «Спаси борт!» на карте →</button>' : '<button type="button" class="btn btn-primary" data-td-jump="' + esc(slide.screen) + '">' + esc(SCREEN_LABELS[slide.screen] || "Открыть инструмент") + ' →</button>') +
              (VZ.xray ? '<button type="button" class="btn btn-ghost" data-td-xray="' + esc(deck.source.xrayId || VZ.lessons?.TOPIC_SHOWCASE?.[deck.topic]?.xray || "tu144") + '">Узлы самолёта</button>' : '') +
              (VZ.rescueSim && !deck.source.rescueId ? '<button type="button" class="btn btn-ghost" data-td-rescue="' + esc(VZ.lessons?.TOPIC_SHOWCASE?.[deck.topic]?.rescue || "hudson-1549") + '">Спаси борт!</button>' : '') +
              [["builder", "Конструктор"], ["lab", "Аэротруба"], ["uch-dere", "Полигон 86"]]
                .filter(([id]) => id !== slide.screen)
                .slice(0, 2)
                .map(([id, lbl]) => '<button type="button" class="btn btn-ghost" data-td-jump="' + id + '">' + lbl + '</button>')
                .join("") +
            '</div>' +
          '</section>' +
          '<aside class="td-practice-side">' +
            '<div class="td-timer-card">' +
              '<div class="td-timer-top"><span>Таймер этапа</span><strong class="td-timer-big" data-td-clock>' + fmtClock(rt.timerSeconds) + '</strong></div>' +
              '<div class="td-timer-track"><div class="td-timer-fill" data-td-timer-bar style="width:' + (rt.timerPreset > 0 ? Math.round((rt.timerSeconds / rt.timerPreset) * 100) : 100) + '%"></div></div>' +
              '<div class="td-timer-btns">' +
                '<button type="button" class="btn btn-primary btn-sm" data-td-timer-toggle>' + (rt.timerRunning ? "Пауза" : "Старт") + '</button>' +
                '<button type="button" class="btn btn-ghost btn-sm" data-td-timer-reset>Сброс</button>' +
                [180, 300, 600, 900].map((sec) => '<button type="button" class="llab-chip" data-td-timer-set="' + sec + '">' + (sec / 60) + ' м</button>').join("") +
              '</div>' +
            '</div>' +
            '<div class="td-info-card"><h3>Роли в экипаже</h3><ul>' +
              slide.roles.map((r) => '<li>' + esc(r) + '</li>').join("") +
            '</ul><h3>Материалы</h3><p>' + esc(slide.materials) + '</p></div>' +
          '</aside>' +
        '</div>' +
      '</div>';
    }

    if (slide.id === "check") {
      const votes = getVotes(deck.id, deck.poll.options);
      const totalVotes = Object.values(votes).reduce((acc, n) => acc + n, 0);
      const topOpt = totalVotes > 0
        ? deck.poll.options.slice().sort((x, y) => (votes[y.id] || 0) - (votes[x.id] || 0))[0]
        : null;
      return '<div class="td-slide td-slide-check">' +
        '<div class="td-check-grid">' +
          '<section class="td-check-main">' +
            '<h2>' + esc(a ? a.question : (deck.source.question || "Инженерная проверка")) + '</h2>' +
            (a ? '<p class="td-mono td-check-params">' + esc(a.parameter) + ' · А: ' + esc(a.a) + esc(unit) + ' · Б: ' + esc(a.b) + esc(unit) + '</p>' : '') +
            (a && a.comparative
              ? '<div class="td-quiz-choices">' +
                  '<button type="button" class="td-quiz-btn" data-td-answer="A">' + esc(a.optionA) + '</button>' +
                  '<button type="button" class="td-quiz-btn" data-td-answer="B">' + esc(a.optionB) + '</button>' +
                  (spec?.kind === "view" ? '' : '<button type="button" class="td-quiz-btn" data-td-answer="same">Одинаково</button>') +
                '</div>'
              : a
                ? '<form class="td-quiz-num" id="td-quiz-num"><input name="ans" inputmode="decimal" placeholder="Введите число (' + esc(a.unit) + ')" autocomplete="off"><button type="submit" class="btn btn-primary">Проверить</button></form>'
                : '') +
            (rt.quizResult ? '<div class="td-quiz-banner ' + (rt.quizResult.ok ? "is-ok" : "is-bad") + '">' + esc(rt.quizResult.text) + '</div>' : '') +
            '<div class="td-reveal-answer">' +
              '<button type="button" class="btn btn-ghost" data-td-toggle-answer>' + (rt.showAnswer ? "Скрыть инженерный разбор" : "Показать инженерный разбор и ответ") + '</button>' +
              (rt.showAnswer
                ? '<div class="td-answer-box">' +
                    (a ? '<p><strong>Точный ответ на текущей модели:</strong> ' + esc(a.answerText) + ' (А: ' + esc(a.format(a.ma)) + ', Б: ' + esc(a.format(a.mb)) + (a.unit ? " " + esc(a.unit) : "") + ').</p>' : '') +
                    (deck.source.answer ? '<p>' + esc(deck.source.answer) + '</p>' : '') +
                    (deck.poll.explanation ? '<p>' + esc(deck.poll.explanation) + '</p>' : '') +
                    '<p><strong>Вопрос для обсуждения:</strong> ' + esc(deck.source.question || "") + '</p>' +
                  '</div>'
                : '') +
            '</div>' +
          '</section>' +
          '<aside class="td-check-poll-recap">' +
            '<h3>Прогноз класса (слайд 3)</h3>' +
            (topOpt
              ? '<p>Большинство класса выбрало: <strong>' + esc(topOpt.label) + '</strong> (' + votes[topOpt.id] + ' из ' + totalVotes + ').</p>' +
                (rt.showAnswer ? '<p class="td-recap-verdict ' + (topOpt.id === deck.poll.correctId ? "is-ok" : "is-warn") + '">' + (topOpt.id === deck.poll.correctId ? "✓ Прогноз класса подтвердился физическим расчётом!" : "Интересный поворот! Модель показала другой результат — отличный повод разобрать причину.") + '</p>' : '<p class="td-mono">Откройте разбор, чтобы проверить прогноз.</p>')
              : '<p>Голосование на слайде 3 ещё не проводилось — вернитесь на слайд 3 или проверьте ответ сразу.</p>') +
          '</aside>' +
        '</div>' +
      '</div>';
    }

    // Wrap-up slide 7
    const checkedR = rt.checkedRubric[deck.id] || new Set();
    const nextId = nextDeckId(deck.id);
    return '<div class="td-slide td-slide-wrap">' +
      '<div class="td-wrap-grid">' +
        '<section>' +
          '<h2>Ожидаемый результат урока</h2>' +
          '<div class="td-outcome-banner">' + esc(slide.outcome) + '</div>' +
          '<h3>Критерии приёмки (отмечайте с классом)</h3>' +
          '<div class="td-checklist">' +
            slide.criteria.map((c, idx) =>
              '<label class="td-check-row"><input type="checkbox" data-td-rubric="' + idx + '"' + (checkedR.has(idx) ? " checked" : "") + '><span>' + esc(c) + '</span></label>'
            ).join("") +
          '</div>' +
        '</section>' +
        '<aside class="td-wrap-side">' +
          (slide.relatedStories.length
            ? '<div class="td-info-card"><h3>История авиации по теме</h3>' +
              slide.relatedStories.map((st) =>
                '<button type="button" class="st-chip-btn" data-td-story="' + esc(st.id) + '">' + esc(st.title) + ' →</button>'
              ).join("") + '</div>'
            : '') +
          '<div class="td-wrap-actions">' +
            '<button type="button" class="btn btn-ghost" data-td-print>' + ICONS.print + ' Печать раздатки и конспекта (А4)</button>' +
            (nextId ? '<button type="button" class="btn btn-primary btn-lg" data-td-next-deck="' + esc(nextId) + '">Следующий урок →</button>' : '') +
            '<button type="button" class="btn btn-ghost" data-td-close>Завершить показ</button>' +
          '</div>' +
        '</aside>' +
      '</div>' +
    '</div>';
  }

  function renderOverlay() {
    if (!rt.open || !rt.deck || typeof document === "undefined") return;
    destroyActiveLab();
    const deck = rt.deck;
    const slide = deck.slides[rt.slideIndex] || deck.slides[0];
    if (!rt.overlayEl) {
      const el = document.createElement("div");
      el.className = "td-overlay";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-label", "Интерактивная презентация для учителя");
      document.body.appendChild(el);
      rt.overlayEl = el;
    }

    const el = rt.overlayEl;
    el.classList.toggle("td-large", rt.largeText);
    el.classList.toggle("td-notes-open", rt.notesOpen);

    const drawBar = rt.tool !== "none"
      ? '<div class="td-draw-bar" role="toolbar" aria-label="Инструменты маркера">' +
          '<span class="td-mono">' + (rt.tool === "pen" ? "Режим маркера" : "Лазерная указка") + '</span>' +
          (rt.tool === "pen"
            ? [["#E87832", "Оранжевый"], ["#195DD8", "Синий"], ["#17845B", "Зелёный"]].map(([hex, nm]) =>
                '<button type="button" class="td-swatch" data-td-color="' + hex + '" aria-pressed="' + (rt.penColor === hex) + '" style="background:' + hex + '" title="' + nm + '"></button>'
              ).join("") +
              '<button type="button" class="btn btn-ghost btn-sm" data-td-undo>Отменить</button>' +
              '<button type="button" class="btn btn-ghost btn-sm" data-td-clear-ink>Очистить</button>'
            : '') +
          '<button type="button" class="btn btn-primary btn-sm" data-td-tool="none">Вернуться к управлению</button>' +
        '</div>'
      : '';

    const gridModal = rt.gridOpen
      ? '<div class="td-grid-backdrop"><div class="td-grid-panel"><div class="td-grid-head"><h3>Все слайды урока (' + deck.slides.length + ')</h3><button type="button" class="btn btn-ghost btn-sm" data-td-toggle-grid>Закрыть</button></div><div class="td-grid-cards">' +
          deck.slides.map((s, idx) =>
            '<button type="button" class="td-grid-card" data-td-goto="' + idx + '" aria-current="' + (idx === rt.slideIndex) + '">' +
              '<span class="td-mono">' + (idx + 1) + ' · ' + esc(s.timing) + '</span>' +
              '<strong>' + esc(s.navTitle) + '</strong>' +
              '<small>' + esc(s.title) + '</small>' +
            '</button>'
          ).join("") +
        '</div></div></div>'
      : '';

    const blackoutLayer = rt.blackout
      ? '<div class="td-blackout" data-td-toggle-blackout><div><strong>Пауза показа · Внимание на учителя</strong><p>Нажмите B или кликните в любое место, чтобы продолжить презентацию.</p></div></div>'
      : '';

    el.innerHTML =
      '<header class="td-topbar">' +
        '<div class="td-brand-info">' +
          '<span class="td-badge-live">ПРЕЗЕНТАЦИЯ</span>' +
          '<strong class="td-deck-name">' + esc(deck.title) + '</strong>' +
          '<span class="td-mono td-slide-pos">' + (rt.slideIndex + 1) + ' / ' + deck.slides.length + ' · ' + esc(slide.navTitle) + '</span>' +
        '</div>' +
        '<div class="td-tools" role="toolbar" aria-label="Панель учителя">' +
          '<button type="button" class="td-tool-btn" data-td-tool="pen" aria-pressed="' + (rt.tool === "pen") + '" title="Маркер на доске (D)">' + ICONS.pen + '<span class="td-tool-lbl">Маркер</span></button>' +
          '<button type="button" class="td-tool-btn" data-td-tool="laser" aria-pressed="' + (rt.tool === "laser") + '" title="Лазерная указка (L)">' + ICONS.laser + '<span class="td-tool-lbl">Указка</span></button>' +
          '<button type="button" class="td-tool-btn" data-td-toggle-notes aria-pressed="' + rt.notesOpen + '" title="Заметки учителя (N)">' + ICONS.notes + '<span class="td-tool-lbl">Заметки</span></button>' +
          '<button type="button" class="td-tool-btn" data-td-toggle-timer aria-pressed="' + rt.timerOpen + '" title="Таймер (T)">' + ICONS.timer + '<span class="td-tool-lbl" data-td-clock>' + fmtClock(rt.timerSeconds) + '</span></button>' +
          '<button type="button" class="td-tool-btn" data-td-toggle-large aria-pressed="' + rt.largeText + '" title="Крупный шрифт для проектора"><b class="td-tool-glyph">A+</b></button>' +
          '<button type="button" class="td-tool-btn" data-td-toggle-grid aria-pressed="' + rt.gridOpen + '" title="Все слайды (G)">' + ICONS.grid + '</button>' +
          '<button type="button" class="td-tool-btn" data-td-toggle-blackout aria-pressed="' + rt.blackout + '" title="Пауза экрана (B)">' + ICONS.pause + '</button>' +
          '<button type="button" class="td-tool-btn" data-td-print title="Печать раздатки и конспекта (P)">' + ICONS.print + '</button>' +
          '<button type="button" class="td-tool-btn" data-td-fullscreen title="Во весь экран (F)">' + ICONS.full + '</button>' +
          '<button type="button" class="td-tool-btn td-tool-close" data-td-close title="Закрыть презентацию (Esc)">' + ICONS.close + '</button>' +
        '</div>' +
      '</header>' +
      (rt.timerOpen
        ? '<div class="td-timer-popover"><strong class="td-mono" data-td-clock>' + fmtClock(rt.timerSeconds) + '</strong>' +
            '<button type="button" class="btn btn-primary btn-sm" data-td-timer-toggle>' + (rt.timerRunning ? "Пауза" : "Старт") + '</button>' +
            '<button type="button" class="btn btn-ghost btn-sm" data-td-timer-reset>Сброс</button>' +
            [180, 300, 600, 900].map((s) => '<button type="button" class="llab-chip" data-td-timer-set="' + s + '">' + (s / 60) + ' м</button>').join("") +
          '</div>'
        : '') +
      '<div class="td-workspace">' +
        '<main class="td-stage-wrap">' +
          '<div class="td-stage-inner">' + renderSlideContent(deck, slide) + '</div>' +
          '<canvas class="td-ink-layer' + (rt.tool !== "none" ? " is-active" : "") + '" id="td-ink-layer" aria-hidden="true"></canvas>' +
          drawBar +
        '</main>' +
        (rt.notesOpen
          ? '<aside class="td-notes-drawer" aria-label="Заметки и суфлёр учителя">' +
              '<div class="td-notes-head"><strong>Суфлёр учителя · ' + esc(slide.timing) + '</strong><button type="button" class="btn btn-quiet btn-sm" data-td-toggle-notes>×</button></div>' +
              '<div class="td-notes-body">' +
                '<p class="td-cue">' + esc(slide.teacherCue) + '</p>' +
                '<h4>Методика урока</h4><p>' + esc(deck.method) + '</p>' +
                '<label class="td-note-edit"><span>Личные заметки (сохраняются на устройстве)</span><textarea id="td-custom-note" rows="4" placeholder="Добавьте примеры, имена команд или подсказки к этому уроку...">' + esc(deck.savedNote) + '</textarea></label>' +
                '<p class="td-shortcuts">Клавиши: ←/→ слайды · Пробел тезис · D маркер · L указка · N заметки · T таймер · G обзор · B пауза · F экран</p>' +
              '</div>' +
            '</aside>'
          : '') +
      '</div>' +
      '<footer class="td-bottombar">' +
        '<button type="button" class="btn btn-ghost" data-td-nav="prev"' + (rt.slideIndex === 0 ? " disabled" : "") + '>' + ICONS.prev + ' Назад</button>' +
        '<nav class="td-dots" aria-label="Навигация по слайдам">' +
          deck.slides.map((s, idx) =>
            '<button type="button" class="td-dot" data-td-goto="' + idx + '" aria-current="' + (idx === rt.slideIndex) + '" title="' + (idx + 1) + '. ' + esc(s.navTitle) + '">' +
              '<span>' + (idx + 1) + '</span><small>' + esc(s.navTitle) + '</small>' +
            '</button>'
          ).join("") +
        '</nav>' +
        '<button type="button" class="btn btn-primary" data-td-nav="next"' + (rt.slideIndex === deck.slides.length - 1 ? " disabled" : "") + '>Дальше ' + ICONS.next + '</button>' +
      '</footer>' +
      gridModal +
      blackoutLayer;

    // Bind ink overlay
    const inkCanvas = el.querySelector("#td-ink-layer");
    bindAnnotationCanvas(inkCanvas);

    // Mount slide-specific live interactive canvases
    if (slide.id === "cover") {
      const c3d = el.querySelector("#td-cover-3d");
      if (c3d) {
        renderCover3D(c3d);
        let drag = false, sx = 0, sy = 0;
        c3d.addEventListener("pointerdown", (e) => { drag = true; sx = e.clientX; sy = e.clientY; c3d.setPointerCapture?.(e.pointerId); });
        c3d.addEventListener("pointermove", (e) => {
          if (!drag) return;
          rt.coverYaw = ((rt.coverYaw + (e.clientX - sx) * 0.7 + 180) % 360 + 360) % 360 - 180;
          rt.coverPitch = Math.max(-0.35, Math.min(1.5, rt.coverPitch + (e.clientY - sy) * 0.008));
          sx = e.clientX; sy = e.clientY;
          renderCover3D(c3d);
        });
        c3d.addEventListener("pointerup", () => { drag = false; });
        c3d.addEventListener("pointercancel", () => { drag = false; });
      }
    }

    if (slide.id === "lab" && VZ.lessonLabs) {
      const mountHost = el.querySelector("#td-lab-mount");
      if (mountHost) {
        rt.activeLab = VZ.lessonLabs.mount(mountHost, {
          topic: deck.topic,
          model: VZ.ui?.State?.model || VZ.core?.defaultModel?.(),
          spec: deck.spec,
          assessment: deck.assessment,
          initialValue: rt.labValues[deck.id],
          height: 295,
          onValueChange: (val) => {
            rt.labValues[deck.id] = val;
          },
          onMeasureLog: (entry) => {
            rt.labValues[deck.id] = entry.value;
            getLogs(deck.id).push({ ...entry, time: new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }) });
            renderOverlay();
          }
        });
      }
    }

    // Bind interactive DOM events
    el.querySelectorAll("[data-td-nav]").forEach((btn) => {
      btn.onclick = () => goSlide(rt.slideIndex + (btn.dataset.tdNav === "next" ? 1 : -1));
    });
    el.querySelectorAll("[data-td-goto]").forEach((btn) => {
      btn.onclick = () => { rt.gridOpen = false; goSlide(Number(btn.dataset.tdGoto)); };
    });
    el.querySelectorAll("[data-td-close]").forEach((btn) => { btn.onclick = () => close(); });
    el.querySelectorAll("[data-td-print]").forEach((btn) => { btn.onclick = () => printHandout(deck.id); });
    el.querySelectorAll("[data-td-tool]").forEach((btn) => {
      btn.onclick = () => {
        const next = btn.dataset.tdTool;
        rt.tool = rt.tool === next ? "none" : next;
        renderOverlay();
      };
    });
    el.querySelectorAll("[data-td-color]").forEach((btn) => {
      btn.onclick = () => { rt.penColor = btn.dataset.tdColor; renderOverlay(); };
    });
    el.querySelector("[data-td-undo]")?.addEventListener("click", () => {
      const arr = rt.strokes[rt.slideIndex];
      if (arr && arr.length) { arr.pop(); inkCanvas?._redrawAnnotations?.(); }
    });
    el.querySelector("[data-td-clear-ink]")?.addEventListener("click", () => {
      rt.strokes[rt.slideIndex] = [];
      inkCanvas?._redrawAnnotations?.();
    });
    el.querySelectorAll("[data-td-toggle-notes]").forEach((btn) => {
      btn.onclick = () => { rt.notesOpen = !rt.notesOpen; renderOverlay(); };
    });
    el.querySelectorAll("[data-td-toggle-grid]").forEach((btn) => {
      btn.onclick = () => { rt.gridOpen = !rt.gridOpen; renderOverlay(); };
    });
    el.querySelectorAll("[data-td-toggle-timer]").forEach((btn) => {
      btn.onclick = () => { rt.timerOpen = !rt.timerOpen; renderOverlay(); };
    });
    el.querySelectorAll("[data-td-toggle-large]").forEach((btn) => {
      btn.onclick = () => { rt.largeText = !rt.largeText; renderOverlay(); };
    });
    el.querySelectorAll("[data-td-toggle-blackout]").forEach((btn) => {
      btn.onclick = () => { rt.blackout = !rt.blackout; renderOverlay(); };
    });
    el.querySelector("[data-td-fullscreen]")?.addEventListener("click", () => {
      try {
        if (!document.fullscreenElement) el.requestFullscreen?.();
        else document.exitFullscreen?.();
      } catch (e) { /* fullscreen unavailable */ }
    });

    // Theory step-reveal
    el.querySelectorAll("[data-td-reveal]").forEach((btn) => {
      btn.onclick = () => {
        if (btn.dataset.tdReveal === "next") rt.revealedCount = Math.min(slide.points.length, rt.revealedCount + 1);
        else rt.revealedCount = 1;
        renderOverlay();
      };
    });
    el.querySelectorAll("[data-td-point]").forEach((li) => {
      li.onclick = () => {
        const idx = Number(li.dataset.tdPoint);
        if (idx >= rt.revealedCount) { rt.revealedCount = idx + 1; renderOverlay(); }
      };
    });

    // Class poll voting
    el.querySelectorAll("[data-td-vote]").forEach((btn) => {
      btn.onclick = () => {
        const votes = getVotes(deck.id, deck.poll.options);
        const id = btn.dataset.tdVote;
        const delta = Number(btn.dataset.delta || 1);
        votes[id] = Math.max(0, (votes[id] || 0) + delta);
        renderOverlay();
      };
    });
    el.querySelector("[data-td-poll-reset]")?.addEventListener("click", () => {
      const votes = getVotes(deck.id, deck.poll.options);
      Object.keys(votes).forEach((k) => { votes[k] = 0; });
      renderOverlay();
    });

    // Lab log clear
    el.querySelector("[data-td-clear-log]")?.addEventListener("click", () => {
      rt.logs[deck.id] = [];
      renderOverlay();
    });

    // Practice checklist & tool jump
    el.querySelectorAll("[data-td-step]").forEach((chk) => {
      chk.onchange = () => {
        if (!rt.checkedSteps[deck.id]) rt.checkedSteps[deck.id] = new Set();
        const i = Number(chk.dataset.tdStep);
        if (chk.checked) rt.checkedSteps[deck.id].add(i);
        else rt.checkedSteps[deck.id].delete(i);
      };
    });
    el.querySelectorAll("[data-td-rubric]").forEach((chk) => {
      chk.onchange = () => {
        if (!rt.checkedRubric[deck.id]) rt.checkedRubric[deck.id] = new Set();
        const i = Number(chk.dataset.tdRubric);
        if (chk.checked) rt.checkedRubric[deck.id].add(i);
        else rt.checkedRubric[deck.id].delete(i);
      };
    });
    el.querySelectorAll("[data-td-jump]").forEach((btn) => {
      btn.onclick = () => {
        const screen = btn.dataset.tdJump;
        const id = deck.id;
        const idx = rt.slideIndex;
        close();
        showReturnPill(id, idx);
        VZ.ui?.go?.(screen);
      };
    });
    el.querySelectorAll("[data-td-story]").forEach((btn) => {
      btn.onclick = () => {
        const sid = btn.dataset.tdStory;
        const id = deck.id;
        const idx = rt.slideIndex;
        close();
        showReturnPill(id, idx);
        VZ.lessons?.openStories?.(sid);
      };
    });
    el.querySelectorAll("[data-td-xray]").forEach((btn) => {
      btn.onclick = () => {
        const xid = btn.dataset.tdXray;
        const id = deck.id;
        const idx = rt.slideIndex;
        close();
        showReturnPill(id, idx);
        VZ.lessons?.openXray?.(xid);
      };
    });
    el.querySelectorAll("[data-td-rescue]").forEach((btn) => {
      btn.onclick = () => {
        const rid = btn.dataset.tdRescue;
        const id = deck.id;
        const idx = rt.slideIndex;
        close();
        showReturnPill(id, idx);
        VZ.lessons?.openRescue?.(rid);
      };
    });
    el.querySelector("[data-td-next-deck]")?.addEventListener("click", (e) => {
      const next = e.currentTarget.dataset.tdNextDeck;
      if (next) open(next);
    });

    // Timer controls
    el.querySelectorAll("[data-td-timer-toggle]").forEach((btn) => {
      btn.onclick = () => { if (rt.timerRunning) stopTimer(); else startTimer(); updateTimerDisplays(); };
    });
    el.querySelectorAll("[data-td-timer-reset]").forEach((btn) => {
      btn.onclick = () => { stopTimer(); rt.timerSeconds = rt.timerPreset; updateTimerDisplays(); };
    });
    el.querySelectorAll("[data-td-timer-set]").forEach((btn) => {
      btn.onclick = () => { stopTimer(); rt.timerPreset = Number(btn.dataset.tdTimerSet); rt.timerSeconds = rt.timerPreset; updateTimerDisplays(); };
    });

    // Slide 6 interactive check
    el.querySelectorAll("[data-td-answer]").forEach((btn) => {
      btn.onclick = () => {
        if (!deck.assessment) return;
        const ok = deck.assessment.check(btn.dataset.tdAnswer);
        rt.quizResult = {
          ok,
          text: ok ? "Верно! " + deck.assessment.answerText + " — подтверждено расчётом текущей модели." : "Пока нет. Попробуйте сравнить условия А и Б или откройте инженерный разбор."
        };
        renderOverlay();
      };
    });
    const numForm = el.querySelector("#td-quiz-num");
    if (numForm && deck.assessment) {
      numForm.onsubmit = (e) => {
        e.preventDefault();
        const val = new FormData(numForm).get("ans");
        const ok = deck.assessment.check(val);
        rt.quizResult = {
          ok,
          text: ok ? "Точно! " + deck.assessment.answerText + "." : "Расчёт дал другое значение — проверьте единицы или откройте разбор."
        };
        renderOverlay();
      };
    }
    el.querySelector("[data-td-toggle-answer]")?.addEventListener("click", () => {
      rt.showAnswer = !rt.showAnswer;
      renderOverlay();
    });

    // Custom teacher note auto-save
    const noteArea = el.querySelector("#td-custom-note");
    if (noteArea) {
      noteArea.oninput = () => {
        deck.savedNote = noteArea.value;
        try {
          VZ.edu?.write?.("deckNote", { id: deck.id, text: noteArea.value, updated: new Date().toISOString() });
        } catch (err) { /* ignore quota */ }
      };
    }
  }

  function goSlide(idx) {
    if (!rt.deck) return;
    const clamped = Math.max(0, Math.min(rt.deck.slides.length - 1, idx));
    rt.slideIndex = clamped;
    rt.revealedCount = 1;
    rt.tool = "none";
    renderOverlay();
  }

  function onKeyDown(e) {
    if (!rt.open) return;
    const tag = (e.target && e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") {
      if (e.key === "Escape") e.target.blur();
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      if (rt.blackout) { rt.blackout = false; renderOverlay(); }
      else if (rt.gridOpen) { rt.gridOpen = false; renderOverlay(); }
      else if (rt.tool !== "none") { rt.tool = "none"; renderOverlay(); }
      else close();
    } else if (e.key === "ArrowRight" || e.key === "PageDown") {
      e.preventDefault();
      goSlide(rt.slideIndex + 1);
    } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
      e.preventDefault();
      goSlide(rt.slideIndex - 1);
    } else if (e.key === " ") {
      e.preventDefault();
      const slide = rt.deck.slides[rt.slideIndex];
      if (slide?.id === "theory" && rt.revealedCount < slide.points.length) {
        rt.revealedCount += 1;
        renderOverlay();
      } else {
        goSlide(rt.slideIndex + 1);
      }
    } else if (e.key === "d" || e.key === "D" || e.key === "в" || e.key === "В") {
      rt.tool = rt.tool === "pen" ? "none" : "pen";
      renderOverlay();
    } else if (e.key === "l" || e.key === "L" || e.key === "д" || e.key === "Д") {
      rt.tool = rt.tool === "laser" ? "none" : "laser";
      renderOverlay();
    } else if (e.key === "n" || e.key === "N" || e.key === "т" || e.key === "Т") {
      rt.notesOpen = !rt.notesOpen;
      renderOverlay();
    } else if (e.key === "t" || e.key === "T" || e.key === "е" || e.key === "Е") {
      rt.timerOpen = !rt.timerOpen;
      renderOverlay();
    } else if (e.key === "g" || e.key === "G" || e.key === "п" || e.key === "П") {
      rt.gridOpen = !rt.gridOpen;
      renderOverlay();
    } else if (e.key === "b" || e.key === "B" || e.key === "и" || e.key === "И") {
      rt.blackout = !rt.blackout;
      renderOverlay();
    } else if (e.key === "f" || e.key === "F" || e.key === "а" || e.key === "А") {
      try {
        if (!document.fullscreenElement) rt.overlayEl?.requestFullscreen?.();
        else document.exitFullscreen?.();
      } catch (err) { /* ignore */ }
    }
  }

  function open(deckId, options) {
    const opts = options || {};
    removeReturnPill();
    rt.deck = buildDeck(deckId);
    rt.slideIndex = Number.isFinite(opts.slideIndex) ? opts.slideIndex : 0;
    rt.revealedCount = 1;
    rt.showAnswer = false;
    rt.quizResult = null;
    rt.notesOpen = !!opts.notes;
    rt.gridOpen = false;
    rt.timerOpen = false;
    rt.blackout = false;
    rt.tool = "none";
    rt.open = true;
    if (typeof root.addEventListener === "function") {
      root.removeEventListener("keydown", onKeyDown);
      root.addEventListener("keydown", onKeyDown);
    }
    renderOverlay();
    return rt.deck;
  }

  function close() {
    rt.open = false;
    destroyActiveLab();
    stopTimer();
    if (typeof root.removeEventListener === "function") {
      root.removeEventListener("keydown", onKeyDown);
    }
    try {
      if (typeof document !== "undefined" && document.fullscreenElement) document.exitFullscreen?.();
    } catch (e) { /* ignore */ }
    if (rt.overlayEl) {
      rt.overlayEl.remove();
      rt.overlayEl = null;
    }
  }

  VZ.teacherDeck = {
    listDecks,
    buildDeck,
    open,
    close,
    goSlide,
    printHandout,
    isOpen: () => rt.open,
    currentDeck: () => rt.deck
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
