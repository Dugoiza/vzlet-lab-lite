/* ============================================================
   ВЗЛЁТ LAB · СИМУЛЯТОР «СПАСИ БОРТ!» (6 РЕАЛЬНЫХ СЛУЧАЕВ)
   Интерактивные симуляции спасения самолётов на реалистичных
   топографических картах местности + живая кабина приборов
   и радар УВД (включая аккуратный разбор 11.09.2001 — Гандер).
   Все обозначения, приборы и переговоры — на русском языке.
   ============================================================ */
(function (root) {
  "use strict";
  root.VZ = root.VZ || {};
  const VZ = root.VZ;

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[ch]));
  }

  const SCENARIOS = [
    {
      id: "hudson-1549",
      mode: "flight",
      title: "Чудо на Гудзоне (рейс 1549)",
      short: "Гудзон · A320",
      date: "15 января 2009 · Нью-Йорк · 155 человек на борту",
      aircraft: "Airbus A320",
      xrayId: "a320-hudson",
      photo: "assets/photos/archive/hudson-1549.webp",
      photoCredit: "Wikimedia Commons · CC BY 2.0",
      brief: "Через 90 секунд после взлёта из Ла-Гуардии стая птиц вывела из строя ОБА двигателя на высоте 850 м. Проверь на карте: хватит ли планирования до полос или единственный шанс — посадка на реку Гудзон!",
      realOutcome: "Капитан Чесли Салленбергер и Джеффри Скайлз мгновенно запустили ВСУ, оценили дефицит высоты для возврата в Ла-Гуардию и за 208 секунд мягко посадили лайнер на реку Гудзон на скорости ~240 км/ч. Все 155 человек спасены!",
      physicsLesson: "При качестве планирования K ≈ 15 с высоты 850 м максимальная дальность по прямой — около 12 км, но разворот на 180° «съедает» свыше 400 м высоты!",
      // Map coordinate system: X, Y in km (0..18 x 0..12)
      mapW: 18, mapH: 12,
      start: { x: 11.6, y: 2.3, alt: 880, speedKmh: 390, headingDeg: 252 },
      baseLD: 15.0,
      hasApu: true, hasFlaps: true, hasDitch: true, hasFlare: true,
      targets: [
        { id: "hudson", kind: "water", name: "Река Гудзон (приводнение)", x: 7.4, y: 7.4, heading: 192, lenKm: 6.5, widthKm: 1.5 },
        { id: "lga", kind: "runway", name: "Аэропорт Ла-Гуардия (ВПП 13)", x: 14.3, y: 6.2, heading: 130, lenKm: 2.1, widthKm: 0.45 },
        { id: "teb", kind: "runway", name: "Аэропорт Тетерборо (ВПП 01)", x: 2.8, y: 3.1, heading: 15, lenKm: 1.9, widthKm: 0.45 }
      ],
      radio: [
        [0, "Экипаж 1549: «Мэйдэй! Столкновение с птицами, потеря тяги в обоих двигателях!»"],
        [10, "Диспетчер Нью-Йорк: «Можете вернуться в Ла-Гуардию или пойти на Тетерборо?»"],
        [24, "Подсказка: «Запустите ВСУ, выпустите закрылки 2 и держитесь над водой Гудзона!»"]
      ],
      hintSuccess: "Проверьте: ВСУ включено, закрылки 2, кнопка «Герметизация на воду», скорость на касании < 285 км/ч и выравнивание носа у воды!",
      sources: [
        { title: "NTSB · Финальный отчёт AAR-10/03 (рейс US Airways 1549)", url: "https://www.ntsb.gov/investigations/AccidentReports/Reports/AAR1003.pdf" }
      ]
    },
    {
      id: "gimli-143",
      mode: "flight",
      title: "Планёр Гимли (рейс Air Canada 143)",
      short: "Гимли · Boeing 767",
      date: "23 июля 1983 · Манитоба, Канада · 69 человек",
      aircraft: "Boeing 767-200",
      xrayId: "a320-hudson",
      photo: "assets/photos/archive/gimli-767.webp",
      photoCredit: "Wikimedia Commons · CC BY-SA 2.0 (реальный борт C-GAUN)",
      brief: "Из-за ошибки перевода фунтов в килограммы лайнер остался без капли топлива. У тебя 3200 м высоты и 28 км до заброшенной полосы Гимли. Если подойдёшь слишком высоко — используй манёвр планериста «Скольжение на крыло»!",
      realOutcome: "Капитан Боб Пирсон (опытный планерист!) выпустил аварийную ветротурбину, выдержал оптимальную скорость планирования, а перед полосой выполнил резкое скольжение на крыло, погасив лишние 600 метров высоты. Все 69 человек выжили!",
      physicsLesson: "Ошибка единиц измерения (1,77 фунт/л вместо 0,8 кг/л) дала вдвое меньше топлива. В планировании оптимальная скорость даёт максимум качества K = 12, а скольжение резко увеличивает сопротивление Cx без разгона.",
      mapW: 36, mapH: 20,
      start: { x: 6.0, y: 15.5, alt: 3100, speedKmh: 420, headingDeg: 55 },
      baseLD: 12.2,
      hasRat: true, hasSlip: true, hasFlaps: false, hasFlare: true,
      targets: [
        { id: "gimli", kind: "runway", name: "Авиабаза Гимли (ВПП 32)", x: 25.5, y: 6.8, heading: 325, lenKm: 2.3, widthKm: 0.7 }
      ],
      radio: [
        [0, "Экипаж 143: «Оба двигателя встали, топливо на нуле! Выпускаем аварийную ветротурбину!»"],
        [14, "Второй пилот: «Знаю старую базу Гимли у озера Виннипег! Но мы идём слишком высоко!»"],
        [28, "Подсказка: «Перед полосой включите «Скольжение на крыло», чтобы быстро сбросить лишнюю высоту!»"]
      ],
      hintSuccess: "Выпустите ветротурбину, ведите борт точно к полосе Гимли (у озера) и используйте «Скольжение на крыло», если подходите выше 500 м!",
      sources: [
        { title: "Encyclopædia Britannica · Gimli Glider (Air Canada Flight 143)", url: "https://www.britannica.com/event/Gimli-Glider" }
      ]
    },
    {
      id: "izhma-514",
      mode: "flight",
      title: "Посадка в тайге: Ижма (Алроса 514)",
      short: "Ижма · Ту-154М",
      date: "7 сентября 2010 · Республика Коми · 81 человек",
      aircraft: "Ту-154М (борт RA-85684)",
      xrayId: "tu154-izhma",
      photo: "assets/photos/archive/tu154-izhma.webp",
      photoCredit: "Wikimedia Commons · CC BY-SA 2.0 (реальный борт RA-85684)",
      brief: "Полная потеря электричества, приборов, навигации и закрылков! В расходном баке топлива на минуты. Ищи глазами вдоль изгиба реки Ижма заброшенную короткую полосу 1325 м, которую 12 лет расчищал Сергей Сотников!",
      realOutcome: "Экипаж Евгения Новосёлова и Андрея Ламанова держал горизонт по стакану воды, с третьего захода посадил 78-тонный Ту-154М без закрылков на скорости 380 км/ч и включил реверс. Ни один из 81 человека не пострадал!",
      physicsLesson: "Без закрылков подъёмная сила крыла меньше, поэтому посадочная скорость вырастает на 110–120 км/ч, а кинетическая энергия (mv²/2) и тормозной путь увеличиваются почти вдвое!",
      mapW: 24, mapH: 14,
      start: { x: 3.5, y: 9.8, alt: 1450, speedKmh: 460, headingDeg: 78 },
      baseLD: 13.5,
      hasThrust: true, hasReverse: true, hasFlare: true,
      targets: [
        { id: "izhma", kind: "runway", name: "Полоса Ижма (1325 м · тайга)", x: 18.2, y: 6.2, heading: 72, lenKm: 1.8, widthKm: 0.55 }
      ],
      radio: [
        [0, "Бортинженер: «Электросеть обесточена! Закрылки не выходят, топлива только в расходном баке!»"],
        [12, "Командир: «Снижаемся под облака вдоль реки Ижма — ищем старую бетонную полосу!»"],
        [24, "Подсказка: «Сбавьте тягу, коснитесь начала полосы на 330–390 км/ч и сразу жмите «Реверс и тормоза»!»"]
      ],
      hintSuccess: "Выровняйтесь точно по оси полосы Ижма, приберите тягу на снижении, коснитесь бетона и мгновенно включите «Реверс и тормоза»!",
      sources: [
        { title: "Росавиация / Архив происшествия · Посадка Ту-154М в Ижме (2010)", url: "https://ru.wikipedia.org/wiki/%D0%90%D0%B2%D0%B0%D1%80%D0%B8%D0%B9%D0%BD%D0%B0%D1%8F_%D0%BF%D0%BE%D1%81%D0%B0%D0%B4%D0%BA%D0%B0_%D0%A2%D1%83-154_%D0%B2_%D0%98%D0%B6%D0%BC%D0%B5" }
      ]
    },
    {
      id: "sioux-232",
      mode: "flight",
      title: "Управление только тягой: Су-Сити (рейс 232)",
      short: "Су-Сити · DC-10",
      date: "19 июля 1989 · Айова, США · Спасены 185 человек",
      aircraft: "McDonnell Douglas DC-10",
      xrayId: "tu154-izhma",
      photo: "assets/photos/archive/dc10-sioux.webp",
      photoCredit: "Wikimedia Commons · CC BY-SA 2.0",
      brief: "Разрушение хвостового двигателя перебило ВСЕ три гидросистемы. Штурвал и педали полностью мертвы! Управлять можно ТОЛЬКО двумя рычагами тяги: Левый двигатель и Правый двигатель!",
      realOutcome: "Капитан Эл Хейнс и инструктор Деннис Фитч 44 минуты вели неуправляемый лайнер только разнотягом двух крыльевых двигателей и вывели его прямо на аэропорт Су-Сити, сумев спасти 185 человек. После этого случая все самолёты получили гидропредохранители.",
      physicsLesson: "Разная тяга левого и правого двигателя создаёт разворачивающий момент (рыскание → крен). Увеличение суммарной тяги поднимает нос (фугоидное колебание), уменьшение — опускает!",
      mapW: 28, mapH: 16,
      start: { x: 5.5, y: 11.2, alt: 1850, speedKmh: 450, headingDeg: 64 },
      baseLD: 12.8,
      diffThrustOnly: true,
      targets: [
        { id: "su", kind: "runway", name: "Аэропорт Су-Сити (ВПП 22)", x: 21.8, y: 5.8, heading: 56, lenKm: 2.7, widthKm: 0.7 }
      ],
      radio: [
        [0, "Экипаж 232: «Давление всех трёх гидросистем — ноль! Штурвал не реагирует!»"],
        [10, "Инструктор Фитч: «Беру два рычага тяги! Больше левый — идём вправо; больше правый — идём влево!»"],
        [22, "Подсказка: «Держите оба РУД около 35–45% для плавного снижения и подруливайте разницей тяги к полосе!»"]
      ],
      hintSuccess: "Ведите самолёт к полосе Су-Сити ТОЛЬКО рычагами Левого и Правого двигателя, плавно снижаясь до 0 м на ство́ре полосы!",
      sources: [
        { title: "NTSB · Финальный отчёт AAR-90/06 (United Airlines 232)", url: "https://www.ntsb.gov/investigations/AccidentReports/Reports/AAR9006.pdf" }
      ]
    },
    {
      id: "transat-236",
      mode: "flight",
      title: "120 км без двигателей над Атлантикой (рейс 236)",
      short: "Азоры · A330",
      date: "24 августа 2001 · Азорские острова · 306 человек",
      aircraft: "Airbus A330-200 (борт C-GITS)",
      xrayId: "a320-hudson",
      photo: "assets/photos/archive/transat-a330.webp",
      photoCredit: "Wikimedia Commons · CC BY-SA 2.0 (реальный борт C-GITS)",
      brief: "Утечка топлива остановила оба двигателя над Атлантическим океаном! До крошечного острова Терсейра (авиабаза Лажеш) — десятки километров планирования без тяги. Гаси лишнюю высоту спойлерами и S-виражом!",
      realOutcome: "Экипаж Робера Пише установил мировой рекорд планирования реактивного лайнера (120 км за 19 минут!), сделал круг 360° над островом для сброса высоты и посадил борт на авиабазу Лажеш. Все 306 человек спасены!",
      physicsLesson: "При отличном качестве современного крыла (K ≈ 18) самолёт с 10 км пролетает 180 км без топлива, но главная трудность — точно погасить избыток потенциальной энергии mgh у самой полосы!",
      mapW: 40, mapH: 22,
      start: { x: 5.0, y: 16.0, alt: 2900, speedKmh: 430, headingDeg: 58 },
      baseLD: 17.5,
      hasRat: true, hasSlip: true, hasFlaps: true, hasFlare: true,
      targets: [
        { id: "lajes", kind: "runway", name: "Остров Терсейра · База Лажеш (ВПП 33)", x: 30.5, y: 7.5, heading: 62, lenKm: 3.3, widthKm: 0.75 }
      ],
      radio: [
        [0, "Экипаж 236: «Второй двигатель встал! Вышла аварийная ветротурбина, идём на Азорские острова!»"],
        [15, "Диспетчер Лажеш: «Остров Терсейра прямо по курсу! Полоса 3,3 км свободна для вас!»"],
        [28, "Подсказка: «Используйте спойлеры / скольжение или S-вираж, чтобы не перелететь остров в океан!»"]
      ],
      hintSuccess: "Выпустите ветротурбину, закройте спойлеры на подлёте к острову и погасите лишнюю высоту перед самой полосой Лажеш!",
      sources: [
        { title: "Aviation Safety Network · Air Transat Flight 236 (2001)", url: "https://aviation-safety.net/database/record.php?id=20010824-1" }
      ]
    },
    {
      id: "gander-911",
      mode: "atc",
      title: "11 сентября 2001: Операция «Жёлтая лента» (Гандер)",
      short: "11.09.2001 · Радар УВД",
      date: "11 сентября 2001 · Канада / США · Посажены 4500 бортов без единой аварии",
      aircraft: "Диспетчерский центр УВД · Аэропорт Гандер",
      xrayId: "a320-hudson",
      photo: "assets/photos/archive/gander-atc.webp",
      photoCredit: "NASA · Спутниковый снимок аэропорта Гандер (Общественное достояние)",
      brief: "11 сентября 2001 года впервые в истории было полностью закрыто небо США. За 2 часа диспетчеры США и Канады безопасно посадили более 4500 самолётов — 38 трансатлантических лайнеров принял крошечный Гандер. Попробуй сам развести и посадить 6 бортов на радаре без опасных сближений!",
      realOutcome: "Благодаря чёткой работе диспетчеров FAA и NAV CANADA все 4500 гражданских бортов сели без единого столкновения. Жители 10-тысячного Гандера приютили 6600 пассажиров. В авиации после 2001 года ввели бронированные двери кабин, защищённые ответчики ADS-B и резервную связь.",
      physicsLesson: "Безопасность неба строится на строгом эшелонировании: минимум 300 м (1000 футов) по высоте или 5 км по горизонту между любыми двумя лайнерами, плюс точный расчёт остатка топлива на уход на запасной аэродром.",
      safetyReforms: [
        "Бронированные пуленепробиваемые двери кабины пилотов с электронным замком и видеоглазком.",
        "Спутниковая система наблюдения ADS-B и независимое питание ответчиков (транспондеров).",
        "Система предупреждения столкновений в воздухе (TCAS II), выдающая согласованные команды обоим бортам.",
        "Международные протоколы мгновенного перенаправления трафика (опыт операции «Жёлтая лента»)."
      ],
      sources: [
        { title: "NAV CANADA / Government of Canada · Operation Yellow Ribbon", url: "https://www.canada.ca/en/transport-canada.html" },
        { title: "FAA · Air Traffic Control & Aviation Safety History", url: "https://www.faa.gov/about/history" }
      ]
    }
  ];

  // Runtime state for active simulation
  const rt = {
    activeId: "hudson-1549",
    running: false,
    paused: false,
    outcome: null, // { ok, headline, detail, metrics }
    rafId: 0,
    lastTs: 0,
    simTime: 0,
    // Flight mode state
    x: 0, y: 0, alt: 0, speedKmh: 380, headingDeg: 0, vsMs: 0,
    targetHeadingDeg: 0,
    targetSpeedKmh: 340,
    apuOn: false,
    ratOn: false,
    flaps: 0, // 0, 1, 2
    ditchOn: false,
    slipOn: false,
    flareOn: false,
    reverseOn: false,
    thrustL: 45,
    thrustR: 45,
    fuelSec: 120,
    trail: [],
    radioLog: [],
    // ATC mode state (Gander 9/11)
    planes: [],
    selectedPlaneId: null,
    conflicts: 0,
    landedCount: 0
  };

  function getScenario(id) {
    return SCENARIOS.find((s) => s.id === id) || SCENARIOS[0];
  }

  function resetScenario(sc) {
    rt.running = false;
    rt.paused = false;
    rt.outcome = null;
    rt.simTime = 0;
    rt.lastTs = 0;
    rt.radioLog = [];

    if (sc.mode === "flight") {
      rt.x = sc.start.x;
      rt.y = sc.start.y;
      rt.alt = sc.start.alt;
      rt.speedKmh = sc.start.speedKmh;
      rt.targetSpeedKmh = sc.start.speedKmh - 40;
      rt.headingDeg = sc.start.headingDeg;
      rt.targetHeadingDeg = sc.start.headingDeg;
      rt.vsMs = -4.5;
      rt.apuOn = false;
      rt.ratOn = false;
      rt.flaps = 0;
      rt.ditchOn = false;
      rt.slipOn = false;
      rt.flareOn = false;
      rt.reverseOn = false;
      rt.thrustL = sc.diffThrustOnly ? 42 : sc.hasThrust ? 35 : 0;
      rt.thrustR = sc.diffThrustOnly ? 42 : sc.hasThrust ? 35 : 0;
      rt.fuelSec = sc.id === "izhma-514" ? 150 : 999;
      rt.trail = [{ x: rt.x, y: rt.y, alt: rt.alt }];
      if (sc.radio?.length) rt.radioLog.push(sc.radio[0][1]);
    } else {
      // Gander ATC radar: 6 incoming transatlantic airliners
      rt.conflicts = 0;
      rt.landedCount = 0;
      rt.planes = [
        { id: "АФ-012", route: "Париж → Нью-Йорк", x: 16, y: 14, hdg: 128, alt: 3000, spd: 1.55, fuel: 150, clearing: false, landed: false },
        { id: "БР-177", route: "Лондон → Нью-Йорк", x: 84, y: 16, hdg: 230, alt: 3000, spd: 1.50, fuel: 135, clearing: false, landed: false },
        { id: "ЛХ-404", route: "Франкфурт → Бостон", x: 86, y: 78, hdg: 306, alt: 2000, spd: 1.48, fuel: 165, clearing: false, landed: false },
        { id: "АЭ-102", route: "Москва → Нью-Йорк", x: 14, y: 80, hdg: 52, alt: 2000, spd: 1.52, fuel: 125, clearing: false, landed: false },
        { id: "КЛ-641", route: "Амстердам → Вашингтон", x: 52, y: 10, hdg: 182, alt: 1000, spd: 1.45, fuel: 115, clearing: false, landed: false },
        { id: "СВ-110", route: "Цюрих → Чикаго", x: 88, y: 48, hdg: 268, alt: 1000, spd: 1.45, fuel: 140, clearing: false, landed: false }
      ];
      rt.selectedPlaneId = rt.planes[0].id;
      rt.radioLog = [
        "Центр УВД Канады: «Небо США закрыто! Операция «Жёлтая лента»: примите и безопасно посадите все 6 лайнеров в Гандере!»",
        "Правило безопасности: держите интервал ≥ 300 м по высоте или ≥ 8 км на радаре, выводите борт к центру (Гандер) и давайте «Разрешить посадку» на эшелоне 1000 м!"
      ];
    }
  }

  function normAngle(deg) {
    let a = ((deg % 360) + 360) % 360;
    return a;
  }

  function angleDiff(target, cur) {
    let d = ((target - cur + 540) % 360) - 180;
    return d;
  }

  function stepFlightPhysics(sc, dt) {
    // 2.8x time acceleration so a 3-minute real glide plays briskly in ~55 seconds
    const simDt = dt * 2.8;
    rt.simTime += simDt;

    // Trigger scripted Russian radio messages
    if (sc.radio) {
      for (const [tSec, msg] of sc.radio) {
        if (rt.simTime >= tSec && !rt.radioLog.includes(msg)) rt.radioLog.push(msg);
      }
    }

    // Steering physics
    let turnRateDegS = 0;
    let effectiveLD = sc.baseLD;
    let speedAcc = 0;

    if (sc.diffThrustOnly) {
      // United 232 real asymmetric thrust control!
      const diff = rt.thrustL - rt.thrustR; // + turns right
      const avg = (rt.thrustL + rt.thrustR) / 2;
      turnRateDegS = diff * 0.24;
      rt.headingDeg = normAngle(rt.headingDeg + turnRateDegS * simDt);
      rt.targetHeadingDeg = rt.headingDeg;
      // Higher total thrust lifts nose (reduces sink rate)
      const targetSpd = 310 + avg * 2.2;
      rt.speedKmh += (targetSpd - rt.speedKmh) * Math.min(1, simDt * 0.22);
      const speedMs = rt.speedKmh / 3.6;
      const baseSink = speedMs / effectiveLD;
      const thrustLift = ((avg - 42) / 58) * 6.5;
      rt.vsMs = -(baseSink - thrustLift);
    } else {
      const dh = angleDiff(rt.targetHeadingDeg, rt.headingDeg);
      const maxTurn = (sc.hasRat && !rt.ratOn) ? 2.2 : 6.2;
      turnRateDegS = Math.max(-maxTurn, Math.min(maxTurn, dh * 0.65));
      rt.headingDeg = normAngle(rt.headingDeg + turnRateDegS * simDt);

      // Speed response
      const minSpd = rt.flaps === 2 ? 225 : rt.flaps === 1 ? 260 : sc.id === "izhma-514" ? 330 : 295;
      const desired = Math.max(minSpd, Math.min(500, rt.targetSpeedKmh));
      rt.speedKmh += (desired - rt.speedKmh) * Math.min(1, simDt * 0.45);

      // Turning increases bank & sink rate (realistic load factor penalty!)
      const turnPenalty = 1 + Math.abs(turnRateDegS) * 0.085;
      if (rt.flaps === 1) effectiveLD *= 0.86;
      if (rt.flaps === 2) effectiveLD *= 0.72;
      if (rt.slipOn) effectiveLD *= 0.46; // Gimli forward slip drops altitude rapidly!
      if (rt.flareOn && rt.alt < 120) effectiveLD *= 1.45; // Flare arrests sink rate near surface

      const speedMs = rt.speedKmh / 3.6;
      // Optimal glide speed ~340-400 km/h; too slow or too fast degrades L/D
      const optSpd = sc.id === "gimli-143" ? 405 : sc.id === "hudson-1549" ? 320 : 380;
      const offOpt = Math.abs(rt.speedKmh - optSpd) / 260;
      effectiveLD = Math.max(3.5, effectiveLD / (1 + offOpt * offOpt * 1.1) / turnPenalty);

      let sink = speedMs / effectiveLD;
      if (sc.hasThrust && rt.fuelSec > 0) {
        const avgT = (rt.thrustL + rt.thrustR) / 2;
        rt.fuelSec = Math.max(0, rt.fuelSec - simDt * (0.4 + avgT / 80));
        sink -= (avgT / 100) * 6.8;
      }
      if (rt.flareOn && rt.alt < 90) {
        sink = Math.max(0.8, sink * 0.42);
        rt.speedKmh = Math.max(minSpd - 15, rt.speedKmh - simDt * 8);
      }
      rt.vsMs = -sink;
    }

    // Move aircraft on map (heading 0 = North / up = -Y, 90 = East / right = +X)
    const speedKmS = (rt.speedKmh / 3600);
    const rad = (rt.headingDeg * Math.PI) / 180;
    rt.x += Math.sin(rad) * speedKmS * simDt;
    rt.y -= Math.cos(rad) * speedKmS * simDt;
    rt.alt = Math.max(0, rt.alt + rt.vsMs * simDt);

    const last = rt.trail[rt.trail.length - 1];
    if (!last || Math.hypot(last.x - rt.x, last.y - rt.y) > 0.25) {
      rt.trail.push({ x: rt.x, y: rt.y, alt: rt.alt });
    }

    // Check landing / ground contact
    if (rt.alt <= 0.5) {
      rt.running = false;
      evaluateLanding(sc);
    } else if (rt.x < -1 || rt.x > sc.mapW + 1 || rt.y < -1 || rt.y > sc.mapH + 1) {
      rt.running = false;
      rt.outcome = {
        ok: false,
        headline: "Борт ушёл за пределы сектора карты",
        detail: "Самолёт отклонился от безопасной зоны посадки. Следите за зелёным кругом досягаемости и направлением полосы (или реки Гудзон) на карте!"
      };
    }
  }

  function evaluateLanding(sc) {
    let bestTarget = null;
    let bestDist = Infinity;
    for (const t of sc.targets) {
      const d = Math.hypot(rt.x - t.x, rt.y - t.y);
      if (d < bestDist) { bestDist = d; bestTarget = t; }
    }

    // Check if inside target corridor
    let onTarget = false;
    if (bestTarget) {
      const rad = (bestTarget.heading * Math.PI) / 180;
      const dx = rt.x - bestTarget.x;
      const dy = rt.y - bestTarget.y;
      const along = dx * Math.sin(rad) - dy * Math.cos(rad);
      const cross = dx * Math.cos(rad) + dy * Math.sin(rad);
      onTarget = Math.abs(along) <= bestTarget.lenKm * 0.72 && Math.abs(cross) <= bestTarget.widthKm * 0.85;
    }

    if (sc.id === "hudson-1549") {
      if (bestTarget?.id === "hudson" && onTarget) {
        const goodSpeed = rt.speedKmh <= 300;
        const goodPrep = (rt.apuOn || rt.flaps >= 1) && (rt.flareOn || Math.abs(rt.vsMs) <= 6.5);
        if (goodSpeed && goodPrep) {
          rt.outcome = {
            ok: true,
            headline: "ВСЕ 155 ЧЕЛОВЕК СПАСЕНЫ! Идеальное приводнение на Гудзон!",
            detail: "Скорость касания " + Math.round(rt.speedKmh) + " км/ч, снижение " + Math.abs(rt.vsMs).toFixed(1) + " м/с" + (rt.apuOn ? ", ВСУ активно" : "") + (rt.ditchOn ? ", герметизация включена" : "") + ". Вы повторили инженерное решение капитана Салленбергера!"
          };
          return;
        }
        rt.outcome = {
          ok: false,
          headline: "Жёсткое приводнение на Гудзон!",
          detail: "Вы вышли на реку, но " + (!goodSpeed ? "скорость была слишком высокой (" + Math.round(rt.speedKmh) + " км/ч — выпустите закрылки 2!). " : "") + (!goodPrep ? "Не забудьте запустить ВСУ и нажать «Выровнять нос (+10°)» перед самой водой!" : "")
        };
        return;
      }
      rt.outcome = {
        ok: false,
        headline: "Высоты не хватило до полосы!",
        detail: "Самолёт коснулся земли в " + bestDist.toFixed(1) + " км от цели (" + (bestTarget?.name || "аэродрома") + "). Именно поэтому Салленбергер отказался от возврата в Ла-Гуардию и выбрал широкую реку Гудзон!"
      };
      return;
    }

    if (onTarget) {
      const sinkOk = Math.abs(rt.vsMs) <= (sc.diffThrustOnly ? 8.5 : 7.0);
      const speedOk = sc.id === "izhma-514" ? (rt.speedKmh <= 415 && (rt.reverseOn || rt.speedKmh <= 360)) : rt.speedKmh <= 355;
      if (sinkOk && speedOk) {
        rt.outcome = {
          ok: true,
          headline: "БОРТ СПАСЁН! Успешная посадка: " + bestTarget.name + "!",
          detail: "Вы точно вывели самолёт в створ полосы (скорость " + Math.round(rt.speedKmh) + " км/ч, снижение " + Math.abs(rt.vsMs).toFixed(1) + " м/с). " + sc.realOutcome
        };
      } else {
        rt.outcome = {
          ok: false,
          headline: "Полоса достигнута, но посадка слишком жёсткая!",
          detail: (!sinkOk ? "Слишком быстрое снижение (" + Math.abs(rt.vsMs).toFixed(1) + " м/с — выровняйте нос перед касанием!). " : "") +
            (!speedOk ? "Слишком высокая скорость (" + Math.round(rt.speedKmh) + " км/ч — приберите тягу или включите реверс/закрылки!)." : "")
        };
      }
    } else {
      rt.outcome = {
        ok: false,
        headline: "Недолёт или промах мимо полосы (" + bestDist.toFixed(1) + " км)",
        detail: sc.id === "gimli-143"
          ? "Если вы пролетели выше полосы — заранее включите «Скольжение на крыло»! Если не долетели — держите курс прямее и скорость ~405 км/ч."
          : sc.id === "sioux-232"
            ? "Управлять без гидравлики непросто! Работайте плавной разницей Левого и Правого РУД (35–55%), чтобы вывести нос точно на Су-Сити."
            : "Попробуйте ещё раз, ориентируясь по зелёному кругу досягаемости и линии захода на карте!"
      };
    }
  }

  function stepAtcPhysics(dt) {
    rt.simTime += dt;
    const airportX = 50;
    const airportY = 50;
    let activeCount = 0;

    for (const p of rt.planes) {
      if (p.landed) continue;
      activeCount++;
      const rad = (p.hdg * Math.PI) / 180;
      p.x += Math.sin(rad) * p.spd * dt;
      p.y -= Math.cos(rad) * p.spd * dt;
      p.fuel = Math.max(0, p.fuel - dt);

      // Soft bounce inside radar screen so planes stay manageable
      if (p.x < 5 || p.x > 95) p.hdg = normAngle(360 - p.hdg);
      if (p.y < 5 || p.y > 95) p.hdg = normAngle(180 - p.hdg);

      const distToGander = Math.hypot(p.x - airportX, p.y - airportY);
      if (p.clearing) {
        // Auto-vector gently into Gander runway when cleared at 1000m
        const targetHdg = normAngle((Math.atan2(airportX - p.x, -(airportY - p.y)) * 180) / Math.PI);
        p.hdg = normAngle(p.hdg + Math.max(-25, Math.min(25, angleDiff(targetHdg, p.hdg))) * dt * 2.2);
        if (distToGander < 4.5 && p.alt <= 1200) {
          p.landed = true;
          rt.landedCount++;
          rt.radioLog.push(p.id + " («" + p.route + "»): «Касание в Гандере! Спасибо, диспетчер!»");
        }
      }
      if (p.fuel <= 0 && !p.landed) {
        rt.running = false;
        rt.outcome = {
          ok: false,
          headline: "У борта " + p.id + " закончилось топливо!",
          detail: "Снижайте борта с минимальным остатком топлива первыми до эшелона 1000 м и нажимайте «Разрешить посадку в Гандере»!"
        };
        return;
      }
    }

    // Check separation conflicts (TCAS)
    let conflictNow = false;
    for (let i = 0; i < rt.planes.length; i++) {
      const a = rt.planes[i];
      if (a.landed) continue;
      for (let j = i + 1; j < rt.planes.length; j++) {
        const b = rt.planes[j];
        if (b.landed) continue;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 8.5 && Math.abs(a.alt - b.alt) < 500) {
          conflictNow = true;
          a.conflict = true;
          b.conflict = true;
        }
      }
    }
    if (conflictNow) rt.conflicts += dt;

    if (activeCount === 0) {
      rt.running = false;
      rt.outcome = {
        ok: rt.conflicts < 3.5,
        headline: rt.conflicts < 3.5
          ? "ОПЕРАЦИЯ «ЖЁЛТАЯ ЛЕНТА» ВЫПОЛНЕНА! Все 6 лайнеров безопасно в Гандере!"
          : "Все борта сели, но были опасные сближения!",
        detail: "Посажено 6 из 6 трансатлантических бортов за " + Math.round(rt.simTime) + " с (опасных сближений: " + rt.conflicts.toFixed(1) + " с). Именно так 11 сентября 2001 года диспетчеры посадили 38 лайнеров в Гандере и 4500 бортов по всей Северной Америке!"
      };
    }
  }

  // Cached real NASA satellite imagery per scenario
  const SAT_MAP_URLS = {
    "hudson-1549": "assets/photos/archive/sat-nyc-hudson.webp",
    "gimli-143": "assets/photos/archive/sat-lake-winnipeg.webp",
    "izhma-514": "assets/photos/archive/sat-river-taiga.webp",
    "sioux-232": "assets/photos/archive/sat-sioux-missouri.webp",
    "transat-236": "assets/photos/archive/sat-terceira-azores.webp",
    "gander-911": "assets/photos/archive/gander-atc.webp"
  };
  const satCache = {};
  function getSatImage(scId, onReady) {
    const url = SAT_MAP_URLS[scId];
    if (!url || typeof Image === "undefined") return null;
    if (satCache[scId]) return satCache[scId].complete && satCache[scId].naturalWidth > 0 ? satCache[scId] : null;
    const img = new Image();
    img.onload = () => { if (onReady) onReady(); };
    img.src = url;
    satCache[scId] = img;
    return null;
  }

  function drawCoverImage(ctx, img, x, y, w, h) {
    const iw = img.naturalWidth || w, ih = img.naturalHeight || h;
    const scale = Math.max(w / iw, h / ih);
    const sw = w / scale, sh = h / scale;
    const sx = (iw - sw) * 0.5, sy = (ih - sh) * 0.5;
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  function drawFlightMap(canvas, sc) {
    if (!canvas || !canvas.isConnected) return;
    const dpr = Math.min(root.devicePixelRatio || 1, 2);
    const w = Math.max(300, canvas.clientWidth || 620);
    const h = Math.max(300, canvas.clientHeight || 410);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const profH = 66; // Bottom vertical descent profile strip
    const mapHpx = h - profH;
    const X = (km) => (km / sc.mapW) * w;
    const Y = (km) => (km / sc.mapH) * mapHpx;

    // 1. Real NASA Satellite Ortho-Imagery + Avionics Contrast Filter!
    const satImg = getSatImage(sc.id, () => drawFlightMap(canvas, sc));
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, mapHpx);
    ctx.clip();
    if (satImg) {
      drawCoverImage(ctx, satImg, 0, 0, w, mapHpx);
      ctx.fillStyle = "rgba(7, 17, 30, 0.34)";
      ctx.fillRect(0, 0, w, mapHpx);
    } else {
      ctx.fillStyle = "#0b192c";
      ctx.fillRect(0, 0, w, mapHpx);
    }

    // Subtle ND coordinate grid + range scale
    ctx.strokeStyle = "rgba(148, 163, 184, 0.18)";
    ctx.lineWidth = 1;
    for (let gx = 48; gx < w; gx += 64) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, mapHpx); ctx.stroke(); }
    for (let gy = 48; gy < mapHpx; gy += 64) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke(); }

    // Dynamic physics glide reach circle (ND energy ring!)
    const effLD = sc.baseLD * (rt.slipOn ? 0.52 : 1) * (rt.flaps > 0 ? 0.88 : 1);
    const reachKm = (rt.alt / 1000) * effLD;
    const rx = (reachKm / sc.mapW) * w;
    const ry = (reachKm / sc.mapH) * mapHpx;
    ctx.save();
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = "#4ade80";
    ctx.fillStyle = "rgba(34, 197, 94, 0.10)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(X(rt.x), Y(rt.y), Math.max(5, rx), Math.max(5, ry), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Draw landing targets with ILS approach feathers!
    for (const t of sc.targets) {
      const tx = X(t.x);
      const ty = Y(t.y);
      const rad = (t.heading * Math.PI) / 180;
      const lenPx = Math.max(28, (t.lenKm / sc.mapW) * w);
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(rad - Math.PI / 2);
      if (t.kind === "water") {
        ctx.strokeStyle = "#38bdf8";
        ctx.fillStyle = "rgba(56, 189, 248, 0.24)";
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 4]);
        ctx.fillRect(-lenPx / 2, -13, lenPx, 26);
        ctx.strokeRect(-lenPx / 2, -13, lenPx, 26);
      } else {
        // Extended approach centerline feather
        ctx.strokeStyle = "rgba(250, 204, 21, 0.65)";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(-lenPx / 2 - 58, 0); ctx.lineTo(-lenPx / 2, 0); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(-lenPx / 2 - 2, -6, lenPx + 4, 12);
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 1.8;
        ctx.strokeRect(-lenPx / 2 - 2, -6, lenPx + 4, 12);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(-lenPx / 2 + 3, 0); ctx.lineTo(lenPx / 2 - 3, 0); ctx.stroke();
      }
      ctx.restore();

      // Readable pill label on satellite map
      ctx.font = "700 11px var(--font, sans-serif)";
      const tw = ctx.measureText(t.name).width + 12;
      const onRight = tx > w * 0.58;
      const lx = onRight ? Math.max(8, tx - tw - 10) : Math.min(w - tw - 8, tx + 10);
      const ly = Math.max(24, ty - 14);
      ctx.fillStyle = "rgba(7, 17, 30, 0.84)";
      ctx.fillRect(lx, ly - 13, tw, 18);
      ctx.strokeStyle = t.kind === "water" ? "#38bdf8" : "#facc15";
      ctx.lineWidth = 1;
      ctx.strokeRect(lx, ly - 13, tw, 18);
      ctx.fillStyle = "#f8fafc";
      ctx.fillText(t.name, lx + 6, ly);
    }

    // Flight trail + predicted heading vector + energy touchdown diamond!
    if (rt.trail.length > 1) {
      ctx.strokeStyle = "#fb923c";
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      rt.trail.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(X(pt.x), Y(pt.y));
        else ctx.lineTo(X(pt.x), Y(pt.y));
      });
      ctx.stroke();
    }

    const ax = X(rt.x), ay = Y(rt.y);
    const hdgRad = (rt.headingDeg * Math.PI) / 180;
    const predX = X(rt.x + Math.sin(hdgRad) * reachKm);
    const predY = Y(rt.y - Math.cos(hdgRad) * reachKm);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(predX, predY); ctx.stroke();
    ctx.setLineDash([]);
    // Magenta/cyan predicted zero-altitude diamond
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.moveTo(predX, predY - 6); ctx.lineTo(predX + 6, predY);
    ctx.lineTo(predX, predY + 6); ctx.lineTo(predX - 6, predY);
    ctx.closePath(); ctx.fill();

    // Crisp ND Aircraft Symbol
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(hdgRad);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#090f1c";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -14); ctx.lineTo(3, -3); ctx.lineTo(14, 4); ctx.lineTo(14, 7);
    ctx.lineTo(3, 4); ctx.lineTo(2, 11); ctx.lineTo(7, 14); ctx.lineTo(7, 16);
    ctx.lineTo(0, 14); ctx.lineTo(-7, 16); ctx.lineTo(-7, 14); ctx.lineTo(-2, 11);
    ctx.lineTo(-3, 4); ctx.lineTo(-14, 7); ctx.lineTo(-14, 4); ctx.lineTo(-3, -3);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();

    // Top ND Satellite Telemetry Banner
    ctx.fillStyle = "rgba(7, 15, 28, 0.86)";
    ctx.fillRect(10, 10, 296, 46);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
    ctx.strokeRect(10, 10, 296, 46);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 11px var(--mono, monospace)";
    ctx.fillText("СПУТНИК NASA · H = " + Math.round(rt.alt) + " м · КУРС " + Math.round(rt.headingDeg) + "°", 18, 28);
    ctx.fillStyle = "#4ade80";
    ctx.fillText("ЗАПАС ПЛАНИРОВАНИЯ: " + reachKm.toFixed(1) + " км (ромб по курсу)", 18, 46);
    ctx.restore();

    // 2. Bottom Vertical Glidepath Profile Strip (Вертикальный разрез глиссады)!
    ctx.fillStyle = "#060d18";
    ctx.fillRect(0, mapHpx, w, profH);
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, mapHpx); ctx.lineTo(w, mapHpx); ctx.stroke();

    const mainTgt = sc.targets[0];
    const distToTgtKm = Math.hypot(mainTgt.x - rt.x, mainTgt.y - rt.y);
    const maxDistKm = Math.max(12, Math.hypot(sc.mapW, sc.mapH) * 0.78);
    const maxAltM = Math.max(1000, sc.start.alt * 1.15);
    const rwyX = w - 46;
    const planeProfX = Math.max(24, rwyX - (distToTgtKm / maxDistKm) * (rwyX - 34));
    const planeProfY = mapHpx + profH - 14 - Math.min(1, rt.alt / maxAltM) * (profH - 26);

    // Ideal 3-degree / nominal glide slope reference line
    ctx.strokeStyle = "rgba(74, 222, 128, 0.45)";
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(34, mapHpx + 14); ctx.lineTo(rwyX, mapHpx + profH - 14); ctx.stroke();
    ctx.setLineDash([]);
    // Ground & runway bar
    ctx.strokeStyle = "#475569";
    ctx.beginPath(); ctx.moveTo(16, mapHpx + profH - 13); ctx.lineTo(w - 16, mapHpx + profH - 13); ctx.stroke();
    ctx.fillStyle = "#facc15";
    ctx.fillRect(rwyX - 14, mapHpx + profH - 16, 28, 4);
    // Aircraft vertical profile marker
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath(); ctx.arc(planeProfX, planeProfY, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 10.5px var(--mono, monospace)";
    ctx.fillText("ВЕРТИКАЛЬНЫЙ ПРОФИЛЬ · ДО ЦЕЛИ: " + distToTgtKm.toFixed(1) + " км", 14, mapHpx + 15);
    ctx.fillStyle = "#facc15";
    ctx.fillText("ВПП", rwyX - 12, mapHpx + profH - 3);
  }

  function drawAtcRadar(canvas) {
    if (!canvas || !canvas.isConnected) return;
    const dpr = Math.min(root.devicePixelRatio || 1, 2);
    const w = Math.max(300, canvas.clientWidth || 620);
    const h = Math.max(300, canvas.clientHeight || 410);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const X = (u) => (u / 100) * w;
    const Y = (v) => (v / 100) * h;

    // Real NASA Gander Satellite Ortho-Photo blended under green ATC phosphor scope!
    const satImg = getSatImage("gander-911", () => drawAtcRadar(canvas));
    ctx.fillStyle = "#041118";
    ctx.fillRect(0, 0, w, h);
    if (satImg) {
      ctx.save();
      ctx.globalAlpha = 0.28;
      drawCoverImage(ctx, satImg, 0, 0, w, h);
      ctx.restore();
    }

    // Range rings around Gander
    const cx = X(50), cy = Y(50);
    ctx.strokeStyle = "rgba(52, 211, 153, 0.28)";
    ctx.lineWidth = 1;
    for (const r of [0.16, 0.30, 0.44]) {
      ctx.beginPath(); ctx.arc(cx, cy, Math.min(w, h) * r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(cx, 12); ctx.lineTo(cx, h - 12); ctx.moveTo(12, cy); ctx.lineTo(w - 12, cy); ctx.stroke();

    // Sweeping radar beam
    const sweep = (rt.simTime * 1.1) % (Math.PI * 2);
    ctx.strokeStyle = "rgba(52, 211, 153, 0.50)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(sweep) * Math.max(w, h) * 0.5, cy + Math.sin(sweep) * Math.max(w, h) * 0.5);
    ctx.stroke();

    // Gander Runways 03/21 & 13/31
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 16, cy + 12); ctx.lineTo(cx + 16, cy - 12);
    ctx.moveTo(cx - 14, cy - 12); ctx.lineTo(cx + 14, cy + 12);
    ctx.stroke();
    ctx.fillStyle = "#34d399";
    ctx.font = "700 11px var(--mono, monospace)";
    ctx.fillText("ГАНДЕР CYQX (ВПП 03 / 13)", cx + 18, cy + 4);

    // Draw aircraft blips
    for (const p of rt.planes) {
      if (p.landed) continue;
      const px = X(p.x), py = Y(p.y);
      const isSel = p.id === rt.selectedPlaneId;
      const col = p.conflict ? "#ef4444" : p.clearing ? "#38bdf8" : isSel ? "#fbbf24" : "#34d399";
      const rad = (p.hdg * Math.PI) / 180;

      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.sin(rad) * 24, py - Math.cos(rad) * 24);
      ctx.stroke();

      ctx.fillStyle = col;
      ctx.fillRect(px - 5, py - 5, 10, 10);
      if (isSel) {
        ctx.strokeStyle = "#fbbf24";
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(px, py, 12, 0, Math.PI * 2); ctx.stroke();
      }
      const lblRight = px > w * 0.72;
      ctx.textAlign = lblRight ? "right" : "left";
      const lx = lblRight ? px - 12 : px + 10;
      ctx.font = "700 10.5px var(--mono, monospace)";
      ctx.fillText(p.id + " · " + p.alt + "м", lx, py - 2);
      ctx.fillStyle = p.fuel < 40 ? "#f87171" : "#cbd5e1";
      ctx.fillText("топл. " + Math.round(p.fuel) + "с" + (p.clearing ? " · ЗАХОД" : ""), lx, py + 10);
      ctx.textAlign = "left";
      p.conflict = false;
    }

    ctx.fillStyle = "rgba(4, 17, 24, 0.88)";
    ctx.fillRect(10, 10, 290, 26);
    ctx.fillStyle = "#34d399";
    ctx.font = "700 11px var(--mono, monospace)";
    ctx.fillText("РАДАР УВД NASA/CYQX · СЕЛИ: " + rt.landedCount + "/6 · TCAS: " + rt.conflicts.toFixed(1) + "с", 16, 27);
  }

  /**
   * Реалистичный стеклянный авиагоризонт PFD (Командно-пилотажный прибор Airbus/МС-21)
   * со шкалой тангажа, лентами скорости (км/ч) и высоты (м) на русском языке!
   */
  function drawHorizon(canvas) {
    if (!canvas || !canvas.isConnected) return;
    const dpr = Math.min(root.devicePixelRatio || 1, 2);
    const w = 210, h = 142;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#080f1d";
    ctx.fillRect(0, 0, w, h);

    const bankDeg = Math.max(-32, Math.min(32, angleDiff(rt.targetHeadingDeg, rt.headingDeg) * 0.45 + (rt.slipOn ? 18 : 0)));
    const pitchDeg = rt.flareOn ? 10 : Math.max(-15, Math.min(12, rt.vsMs * 1.4));
    const pitchPx = pitchDeg * 2.6;

    // Attitude sphere clipped in center between Speed & Altitude tapes
    const cx = w * 0.5, cy = h * 0.54;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect?.(40, 22, w - 80, h - 28, 10) || ctx.rect(40, 22, w - 80, h - 28);
    ctx.clip();

    ctx.translate(cx, cy);
    ctx.rotate((-bankDeg * Math.PI) / 180);
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(-160, -160 + pitchPx, 320, 160);
    ctx.fillStyle = "#78350f";
    ctx.fillRect(-160, pitchPx, 320, 160);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(-140, pitchPx); ctx.lineTo(140, pitchPx); ctx.stroke();

    // Pitch ladder (-10, -5, +5, +10 deg)
    ctx.lineWidth = 1.2;
    ctx.font = "600 8.5px var(--mono, monospace)";
    ctx.fillStyle = "#ffffff";
    for (const deg of [-10, -5, 5, 10]) {
      const py = pitchPx - deg * 2.6;
      const half = Math.abs(deg) === 10 ? 18 : 10;
      ctx.beginPath(); ctx.moveTo(-half, py); ctx.lineTo(half, py); ctx.stroke();
      if (Math.abs(deg) === 10) ctx.fillText(String(Math.abs(deg)), half + 3, py + 3);
    }
    ctx.restore();

    // Fixed aircraft yellow reference bars
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(cx - 32, cy); ctx.lineTo(cx - 11, cy); ctx.lineTo(cx - 11, cy + 5);
    ctx.moveTo(cx + 32, cy); ctx.lineTo(cx + 11, cy); ctx.lineTo(cx + 11, cy + 5);
    ctx.stroke();
    ctx.fillStyle = "#facc15";
    ctx.fillRect(cx - 2.5, cy - 2.5, 5, 5);

    // Top FMA Russian Annunciator
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, w, 19);
    ctx.fillStyle = rt.apuOn || rt.ratOn ? "#4ade80" : "#38bdf8";
    ctx.font = "700 9.5px var(--mono, monospace)";
    ctx.fillText(
      "КПП · " + (rt.flareOn ? "ВЫРАВНИВАНИЕ +10°" : rt.slipOn ? "СКОЛЬЖЕНИЕ" : "ПЛАНИРОВАНИЕ") + (rt.apuOn ? " · ВСУ" : rt.ratOn ? " · ВТ" : ""),
      6, 13
    );

    // Left Speed Tape (км/ч)
    ctx.fillStyle = "rgba(15,23,42,0.92)";
    ctx.fillRect(2, 22, 36, h - 28);
    ctx.strokeStyle = "#334155";
    ctx.strokeRect(2, 22, 36, h - 28);
    ctx.fillStyle = "#facc15";
    ctx.font = "700 10px var(--mono, monospace)";
    ctx.fillText(String(Math.round(rt.speedKmh)), 5, cy + 4);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 8px var(--mono, monospace)";
    ctx.fillText("КМ/Ч", 5, 33);

    // Right Altitude Tape (м)
    ctx.fillStyle = "rgba(15,23,42,0.92)";
    ctx.fillRect(w - 38, 22, 36, h - 28);
    ctx.strokeStyle = "#334155";
    ctx.strokeRect(w - 38, 22, 36, h - 28);
    ctx.fillStyle = "#4ade80";
    ctx.font = "700 10px var(--mono, monospace)";
    ctx.fillText(String(Math.round(rt.alt)), w - 35, cy + 4);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 8px var(--mono, monospace)";
    ctx.fillText("ВЫС М", w - 35, 33);
  }

  function renderNavList(listHost, onSelect) {
    if (!listHost) return;
    const wrap = document.createElement("div");
    wrap.className = "st-nav-list";
    for (const sc of SCENARIOS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lesson-btn";
      btn.setAttribute("aria-current", String(sc.id === rt.activeId));
      btn.innerHTML =
        '<span class="ln">' + (sc.mode === "atc" ? "УВД" : "SOS") + '</span>' +
        '<span><b>' + esc(sc.short) + '</b><span>' + esc(sc.aircraft) + '</span></span>';
      btn.onclick = () => {
        rt.activeId = sc.id;
        resetScenario(sc);
        if (onSelect) onSelect(sc.id);
      };
      wrap.append(btn);
    }
    listHost.append(wrap);
  }

  function renderView(host, scenarioId, onRefresh) {
    if (!host) return;
    if (rt.rafId && typeof root.cancelAnimationFrame === "function") {
      root.cancelAnimationFrame(rt.rafId);
      rt.rafId = 0;
    }
    if (scenarioId && scenarioId !== rt.activeId) {
      rt.activeId = scenarioId;
      resetScenario(getScenario(scenarioId));
    }
    const sc = getScenario(rt.activeId);
    if (!rt.trail.length && sc.mode === "flight") resetScenario(sc);
    if (!rt.planes.length && sc.mode === "atc") resetScenario(sc);

    const cockpitControlsHtml = sc.mode === "atc"
      ? (() => {
          const sel = rt.planes.find((p) => p.id === rt.selectedPlaneId) || rt.planes.find((p) => !p.landed) || rt.planes[0];
          return '<div class="rs-cockpit">' +
            '<h3>Пульт диспетчера Гандера</h3>' +
            '<div class="rs-atc-list">' +
              rt.planes.map((p) =>
                '<button type="button" class="rs-atc-btn' + (p.landed ? " is-done" : "") + '" data-atc-sel="' + p.id + '" aria-pressed="' + (p.id === sel?.id) + '">' +
                '<b>' + esc(p.id) + '</b><span>' + (p.landed ? "✓ Сел" : p.alt + " м · " + Math.round(p.fuel) + " с") + '</span></button>'
              ).join("") +
            '</div>' +
            (sel && !sel.landed
              ? '<div class="rs-atc-cmd">' +
                  '<div class="rs-cmd-head">Борт <b>' + esc(sel.id) + '</b> (' + esc(sel.route) + ')</div>' +
                  '<label class="llab-ctl"><span>Курс <output id="rs-atc-hdg-out">' + Math.round(sel.hdg) + '°</output></span>' +
                  '<input type="range" id="rs-atc-hdg" min="0" max="359" step="5" value="' + Math.round(sel.hdg) + '"></label>' +
                  '<div class="rs-toggles">' +
                    [1000, 2000, 3000].map((a) => '<button type="button" class="rs-sw" data-atc-alt="' + a + '" aria-pressed="' + (sel.alt === a) + '">Эшелон ' + a + ' м</button>').join("") +
                  '</div>' +
                  '<button type="button" class="btn btn-primary" data-atc-clear="' + sel.id + '">' + (sel.clearing ? "✓ Заход на посадку разрешён" : "Направить и разрешить посадку в Гандере") + '</button>' +
                '</div>'
              : '<p class="rs-note">Выберите активный борт на списке или кликните по нему на радаре.</p>') +
            '<div class="rs-reforms"><h4>Инженерные уроки безопасности после 2001 года</h4><ul>' +
              sc.safetyReforms.map((r) => '<li>' + esc(r) + '</li>').join("") +
            '</ul></div>' +
          '</div>';
        })()
      : '<div class="rs-cockpit">' +
          '<div class="rs-gauges">' +
            '<canvas id="rs-horizon" class="rs-horizon" width="210" height="142" aria-label="Командно-пилотажный прибор (КПП)"></canvas>' +
            '<div class="rs-readouts">' +
              '<div><span>Высота</span><b id="rs-alt">' + Math.round(rt.alt) + ' м</b></div>' +
              '<div><span>Скорость</span><b id="rs-spd">' + Math.round(rt.speedKmh) + ' км/ч</b></div>' +
              '<div><span>Снижение</span><b id="rs-vs">' + rt.vsMs.toFixed(1) + ' м/с</b></div>' +
              '<div><span>Курс</span><b id="rs-hdg">' + Math.round(rt.headingDeg) + '°</b></div>' +
            '</div>' +
          '</div>' +
          (sc.diffThrustOnly
            ? '<div class="rs-sliders">' +
                '<label class="llab-ctl"><span>Левый двигатель (РУД 1) <output id="rs-tl-out">' + rt.thrustL + '%</output></span><input type="range" id="rs-tl" min="0" max="100" step="2" value="' + rt.thrustL + '"></label>' +
                '<label class="llab-ctl"><span>Правый двигатель (РУД 3) <output id="rs-tr-out">' + rt.thrustR + '%</output></span><input type="range" id="rs-tr" min="0" max="100" step="2" value="' + rt.thrustR + '"></label>' +
              '</div>'
            : '<div class="rs-sliders">' +
                '<label class="llab-ctl"><span>Штурвал · Заданный курс <output id="rs-ch-out">' + Math.round(rt.targetHeadingDeg) + '°</output></span><input type="range" id="rs-ch" min="0" max="359" step="2" value="' + Math.round(rt.targetHeadingDeg) + '"></label>' +
                '<label class="llab-ctl"><span>Скорость планирования <output id="rs-cs-out">' + Math.round(rt.targetSpeedKmh) + ' км/ч</output></span><input type="range" id="rs-cs" min="225" max="480" step="5" value="' + Math.round(rt.targetSpeedKmh) + '"></label>' +
                (sc.hasThrust ? '<label class="llab-ctl"><span>Тяга двигателей <output id="rs-tl-out">' + rt.thrustL + '%</output></span><input type="range" id="rs-tl" min="0" max="100" step="5" value="' + rt.thrustL + '"></label>' : '') +
              '</div>') +
          '<div class="rs-toggles" role="group" aria-label="Тумблеры спасения кабины">' +
            (sc.hasApu ? '<button type="button" class="rs-sw" data-rs-sw="apu" aria-pressed="' + rt.apuOn + '">ВСУ (генератор)</button>' : '') +
            (sc.hasRat ? '<button type="button" class="rs-sw" data-rs-sw="rat" aria-pressed="' + rt.ratOn + '">Аварийная ветротурбина</button>' : '') +
            (sc.hasFlaps ? '<button type="button" class="rs-sw" data-rs-sw="flaps" aria-pressed="' + (rt.flaps > 0) + '">Закрылки: ' + rt.flaps + '</button>' : '') +
            (sc.hasDitch ? '<button type="button" class="rs-sw" data-rs-sw="ditch" aria-pressed="' + rt.ditchOn + '">Герметизация на воду</button>' : '') +
            (sc.hasSlip ? '<button type="button" class="rs-sw" data-rs-sw="slip" aria-pressed="' + rt.slipOn + '">Скольжение на крыло</button>' : '') +
            (sc.hasReverse ? '<button type="button" class="rs-sw" data-rs-sw="reverse" aria-pressed="' + rt.reverseOn + '">Реверс и тормоза</button>' : '') +
            (sc.hasFlare ? '<button type="button" class="rs-sw rs-sw-flare" data-rs-sw="flare" aria-pressed="' + rt.flareOn + '">Выровнять нос (+10°)</button>' : '') +
          '</div>' +
          '<p class="rs-tip">' + esc(sc.hintSuccess) + '</p>' +
        '</div>';

    host.innerHTML =
      '<div class="rs-page">' +
        '<header class="rs-hero">' +
          '<div class="rs-hero-copy">' +
            '<span class="llab-badge">' + (sc.mode === "atc" ? "ОПЕРАЦИЯ УВД · СПАСЕНИЕ НЕБА" : "СИМУЛЯТОР СПАСЕНИЯ · РЕАЛЬНАЯ КАРТА") + '</span>' +
            '<h1>' + esc(sc.title) + '</h1>' +
            '<p class="edu-mono">' + esc(sc.date) + '</p>' +
            '<p class="rs-lead">' + esc(sc.brief) + '</p>' +
            '<div class="rs-hero-actions">' +
              '<button type="button" class="btn btn-primary" id="rs-start">' + (rt.running ? "Пауза" : rt.outcome ? "Запустить заново" : "▶ Начать симуляцию спасения") + '</button>' +
              '<button type="button" class="btn btn-ghost" id="rs-reset">Сброс</button>' +
              (sc.xrayId && VZ.xray ? '<button type="button" class="btn btn-ghost" data-rs-xray="' + esc(sc.xrayId) + '">Устройство самолёта</button>' : '') +
            '</div>' +
          '</div>' +
          '<figure class="rs-hero-photo"><img src="' + esc(sc.photo) + '" alt="' + esc(sc.title) + '"><figcaption>' + esc(sc.photoCredit) + '</figcaption></figure>' +
        '</header>' +

        (rt.outcome
          ? '<div class="rs-outcome ' + (rt.outcome.ok ? "is-ok" : "is-fail") + '">' +
              '<h2>' + esc(rt.outcome.headline) + '</h2>' +
              '<p>' + esc(rt.outcome.detail) + '</p>' +
              '<button type="button" class="btn btn-primary btn-sm" id="rs-retry">Попробовать ещё раз</button>' +
            '</div>'
          : '') +

        '<div class="rs-sim-grid">' +
          '<div class="rs-map-wrap">' +
            '<canvas id="rs-map" class="rs-map" aria-label="Интерактивная карта симуляции спасения"></canvas>' +
            '<div class="rs-radio" id="rs-radio">' +
              rt.radioLog.slice(-3).map((line) => '<div>' + esc(line) + '</div>').join("") +
            '</div>' +
          '</div>' +
          cockpitControlsHtml +
        '</div>' +

        '<section class="rs-debrief">' +
          '<div><h3>Как спасли борт на самом деле</h3><p>' + esc(sc.realOutcome) + '</p></div>' +
          '<div><h3>Физика этого случая</h3><p>' + esc(sc.physicsLesson) + '</p></div>' +
        '</section>' +
      '</div>';

    const mapCanvas = host.querySelector("#rs-map");
    const horizonCanvas = host.querySelector("#rs-horizon");

    function updateTelemetryDOM() {
      if (sc.mode === "flight") {
        const a = host.querySelector("#rs-alt");
        const s = host.querySelector("#rs-spd");
        const v = host.querySelector("#rs-vs");
        const h = host.querySelector("#rs-hdg");
        if (a) a.textContent = Math.round(rt.alt) + " м";
        if (s) s.textContent = Math.round(rt.speedKmh) + " км/ч";
        if (v) v.textContent = rt.vsMs.toFixed(1) + " м/с";
        if (h) h.textContent = Math.round(rt.headingDeg) + "°";
        drawFlightMap(mapCanvas, sc);
        drawHorizon(horizonCanvas);
      } else {
        drawAtcRadar(mapCanvas);
      }
      const radEl = host.querySelector("#rs-radio");
      if (radEl) radEl.innerHTML = rt.radioLog.slice(-3).map((line) => '<div>' + esc(line) + '</div>').join("");
    }

    function loop(ts) {
      if (!mapCanvas || !mapCanvas.isConnected) { rt.rafId = 0; return; }
      if (!rt.running) { rt.rafId = 0; return; }
      const dt = rt.lastTs ? Math.min(0.08, (ts - rt.lastTs) / 1000) : 0.016;
      rt.lastTs = ts;
      if (sc.mode === "flight") stepFlightPhysics(sc, dt);
      else stepAtcPhysics(dt);
      updateTelemetryDOM();
      if (rt.outcome) {
        renderView(host, sc.id, onRefresh);
        return;
      }
      rt.rafId = root.requestAnimationFrame(loop);
    }

    updateTelemetryDOM();
    if (rt.running && typeof root.requestAnimationFrame === "function") {
      rt.lastTs = 0;
      rt.rafId = root.requestAnimationFrame(loop);
    }

    // Interactive map click: set heading directly toward clicked point (or select plane in ATC!)
    mapCanvas.addEventListener("click", (e) => {
      const r = mapCanvas.getBoundingClientRect();
      const ux = (e.clientX - r.left) / Math.max(1, r.width);
      const uy = (e.clientY - r.top) / Math.max(1, r.height);
      if (sc.mode === "atc") {
        const px = ux * 100, py = uy * 100;
        let hit = null, best = 10;
        for (const p of rt.planes) {
          if (p.landed) continue;
          const d = Math.hypot(p.x - px, p.y - py);
          if (d < best) { best = d; hit = p; }
        }
        if (hit) { rt.selectedPlaneId = hit.id; renderView(host, sc.id, onRefresh); }
        else {
          const sel = rt.planes.find((p) => p.id === rt.selectedPlaneId && !p.landed);
          if (sel) {
            sel.hdg = normAngle((Math.atan2(px - sel.x, -(py - sel.y)) * 180) / Math.PI);
            sel.clearing = false;
            updateTelemetryDOM();
          }
        }
      } else if (!sc.diffThrustOnly) {
        const mapAreaH = Math.max(120, r.height - 66);
        if (e.clientY - r.top > mapAreaH) return;
        const kx = ux * sc.mapW, ky = ((e.clientY - r.top) / mapAreaH) * sc.mapH;
        rt.targetHeadingDeg = normAngle((Math.atan2(kx - rt.x, -(ky - rt.y)) * 180) / Math.PI);
        const sl = host.querySelector("#rs-ch");
        const out = host.querySelector("#rs-ch-out");
        if (sl) sl.value = String(Math.round(rt.targetHeadingDeg));
        if (out) out.textContent = Math.round(rt.targetHeadingDeg) + "°";
        if (!rt.running && !rt.outcome) { rt.running = true; rt.lastTs = 0; rt.rafId = root.requestAnimationFrame(loop); }
      }
    });

    host.querySelector("#rs-start").onclick = () => {
      if (rt.outcome) resetScenario(sc);
      rt.running = !rt.running;
      renderView(host, sc.id, onRefresh);
    };
    host.querySelector("#rs-reset").onclick = () => { resetScenario(sc); renderView(host, sc.id, onRefresh); };
    host.querySelector("#rs-retry")?.addEventListener("click", () => { resetScenario(sc); rt.running = true; renderView(host, sc.id, onRefresh); });
    host.querySelector("[data-rs-xray]")?.addEventListener("click", (e) => VZ.lessons?.openXray?.(e.currentTarget.dataset.rsXray));

    // Bind cockpit sliders & switches
    host.querySelector("#rs-ch")?.addEventListener("input", (e) => {
      rt.targetHeadingDeg = Number(e.target.value);
      host.querySelector("#rs-ch-out").textContent = Math.round(rt.targetHeadingDeg) + "°";
    });
    host.querySelector("#rs-cs")?.addEventListener("input", (e) => {
      rt.targetSpeedKmh = Number(e.target.value);
      host.querySelector("#rs-cs-out").textContent = Math.round(rt.targetSpeedKmh) + " км/ч";
    });
    host.querySelector("#rs-tl")?.addEventListener("input", (e) => {
      rt.thrustL = Number(e.target.value);
      if (!sc.diffThrustOnly) rt.thrustR = rt.thrustL;
      host.querySelector("#rs-tl-out").textContent = rt.thrustL + "%";
    });
    host.querySelector("#rs-tr")?.addEventListener("input", (e) => {
      rt.thrustR = Number(e.target.value);
      host.querySelector("#rs-tr-out").textContent = rt.thrustR + "%";
    });

    host.querySelectorAll("[data-rs-sw]").forEach((btn) => {
      btn.onclick = () => {
        const k = btn.dataset.rsSw;
        if (k === "apu") rt.apuOn = !rt.apuOn;
        else if (k === "rat") rt.ratOn = !rt.ratOn;
        else if (k === "flaps") rt.flaps = (rt.flaps + 1) % 3;
        else if (k === "ditch") rt.ditchOn = !rt.ditchOn;
        else if (k === "slip") rt.slipOn = !rt.slipOn;
        else if (k === "reverse") rt.reverseOn = !rt.reverseOn;
        else if (k === "flare") rt.flareOn = !rt.flareOn;
        renderView(host, sc.id, onRefresh);
      };
    });

    // ATC buttons
    host.querySelectorAll("[data-atc-sel]").forEach((btn) => {
      btn.onclick = () => { rt.selectedPlaneId = btn.dataset.atcSel; renderView(host, sc.id, onRefresh); };
    });
    host.querySelector("#rs-atc-hdg")?.addEventListener("input", (e) => {
      const sel = rt.planes.find((p) => p.id === rt.selectedPlaneId);
      if (sel) { sel.hdg = Number(e.target.value); sel.clearing = false; host.querySelector("#rs-atc-hdg-out").textContent = Math.round(sel.hdg) + "°"; updateTelemetryDOM(); }
    });
    host.querySelectorAll("[data-atc-alt]").forEach((btn) => {
      btn.onclick = () => {
        const sel = rt.planes.find((p) => p.id === rt.selectedPlaneId);
        if (sel) { sel.alt = Number(btn.dataset.atcAlt); renderView(host, sc.id, onRefresh); }
      };
    });
    host.querySelector("[data-atc-clear]")?.addEventListener("click", (e) => {
      const sel = rt.planes.find((p) => p.id === e.currentTarget.dataset.atcClear);
      if (sel) {
        sel.alt = 1000;
        sel.clearing = true;
        rt.radioLog.push("Диспетчер Гандер: «" + sel.id + ", снижайтесь до 1000 м, посадка разрешена!»");
        if (!rt.running) rt.running = true;
        renderView(host, sc.id, onRefresh);
      }
    });
  }

  VZ.rescueSim = {
    SCENARIOS,
    getScenario,
    resetScenario,
    stepFlightPhysics,
    stepAtcPhysics,
    renderNavList,
    renderView,
    get activeId() { return rt.activeId; },
    set activeId(v) { rt.activeId = v; },
    _state: rt
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
