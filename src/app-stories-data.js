/* ВЗЛЁТ LAB · Данные и расчётные модели интерактивных историй авиации */
(function (root) {
  "use strict";
  root.VZ = root.VZ || {};

  /**
   * Коэффициент снижения индуктивного сопротивления вблизи экрана
   * (формула Визельсбергера / Маккормика):
   *   k_ge = (16 * h / b)^2 / (1 + (16 * h / b)^2)
   * где h — высота крыла над поверхностью (м), b — размах крыла (м).
   * Границы применимости: безотрывное обтекание плоского экрана при h >= 0, b > 0;
   * не учитывает волновое сопротивление и брызгообразование на сверхмалых высотах.
   */
  function groundEffectFactor(hMeters, spanMeters) {
    if (!Number.isFinite(hMeters) || !Number.isFinite(spanMeters) || hMeters < 0 || spanMeters <= 0) {
      return NaN;
    }
    const r = (16 * hMeters) / spanMeters;
    const r2 = r * r;
    return r2 / (1 + r2);
  }

  /**
   * Расчёт аэродинамического качества L/D экраноплана на высоте h над водой.
   */
  function ekranoplanAero(hMeters, opts) {
    const p = opts || {};
    const b = Number.isFinite(p.span) ? p.span : 37.6;
    const area = Number.isFinite(p.area) ? p.area : 662.5;
    const cl = Number.isFinite(p.cl) ? p.cl : 0.45;
    const cd0 = Number.isFinite(p.cd0) ? p.cd0 : 0.022;
    const e = Number.isFinite(p.oswald) ? p.oswald : 0.78;
    const kge = groundEffectFactor(hMeters, b);
    if (!Number.isFinite(kge) || area <= 0 || cl <= 0 || cd0 <= 0 || e <= 0) {
      return null;
    }
    const ar = (b * b) / area;
    const cdiFree = (cl * cl) / (Math.PI * ar * e);
    const cdiGround = kge * cdiFree;
    const cdFree = cd0 + cdiFree;
    const cdGround = cd0 + cdiGround;
    const ldFree = cl / cdFree;
    const ldGround = cl / cdGround;
    return {
      h: hMeters,
      span: b,
      area,
      ar,
      hOverB: hMeters / b,
      kge,
      cdiFree,
      cdiGround,
      cdFree,
      cdGround,
      ldFree,
      ldGround,
      ldGainPct: ((ldGround / ldFree) - 1) * 100
    };
  }

  /**
   * Расчёт угла конуса Маха и температуры торможения носовой части на крейсерском режиме.
   */
  function supersonicMetrics(mach) {
    if (!Number.isFinite(mach) || mach <= 0) return null;
    const tAtm = 216.65; // К (~-56.5 °C, стратосфера на эшелоне 16-18 км)
    const stagnationK = tAtm * (1 + 0.2 * mach * mach);
    const machAngleDeg = mach > 1 ? (Math.asin(1 / mach) * 180) / Math.PI : null;
    return {
      mach,
      machAngleDeg,
      stagnationC: stagnationK - 273.15
    };
  }

  const WING_FRAME_MATERIALS = {
    balsa: { id: "balsa", name: "Бальза", densityKgM3: 130, note: "Лёгкая тропическая древесина, легко режется ножом." },
    pine: { id: "pine", name: "Сосна", densityKgM3: 500, note: "Прочная хвойная рейка для силовых полок лонжерона." },
    foam: { id: "foam", name: "Экструдированный пенополистирол", densityKgM3: 35, note: "Учебный пеноматериал для простых нервюр без станка." }
  };

  const WING_SKIN_MATERIALS = {
    tissue: { id: "tissue", name: "Папиросная бумага (микалент)", arealGM2: 22, note: "Классическая лёгкая обшивка для комнатных и кордовых моделей." },
    linen: { id: "linen", name: "Перкаль с эмалитом", arealGM2: 110, note: "Историческое полотно самолётов 1920–1930-х годов после натяжки." },
    foam_sheet: { id: "foam_sheet", name: "Тонкий пенокартон / депрон 2 мм", arealGM2: 120, note: "Жёсткая листовая обшивка кружковых моделей." }
  };

  /**
   * Расчёт массы наборного крыла из реек, нервюр и обшивки.
   * Размеры входные в мм, массы на выходе в граммах.
   */
  function wingStructureMass(opts) {
    const p = opts || {};
    const spanMm = Math.max(200, Math.min(3000, Number(p.spanMm) || 900));
    const chordMm = Math.max(50, Math.min(500, Number(p.chordMm) || 140));
    const ribCount = Math.max(4, Math.min(40, Math.round(Number(p.ribCount) || 12)));
    const frameMat = WING_FRAME_MATERIALS[p.frameMaterial] || WING_FRAME_MATERIALS.balsa;
    const skinMat = WING_SKIN_MATERIALS[p.skinMaterial] || WING_SKIN_MATERIALS.tissue;

    const spanM = spanMm / 1000;
    const chordM = chordMm / 1000;
    const thicknessM = chordM * 0.12; // 12% относительная толщина профиля

    // Две полки лонжерона 4x4 мм (для сосны 3x3 мм) на всю длину размаха + стенка
    const sparSectionM2 = frameMat.id === "pine" ? 2 * 0.003 * 0.003 : 2 * 0.004 * 0.004;
    const sparVolumeM3 = sparSectionM2 * spanM;
    const sparG = sparVolumeM3 * frameMat.densityKgM3 * 1000;

    // Площадь одной нервюры (~0.68 от описанного прямоугольника c * t) с облегчением 25%
    const ribThicknessM = 0.0025;
    const ribAreaM2 = 0.68 * chordM * thicknessM * 0.75;
    const ribsVolumeM3 = ribCount * ribAreaM2 * ribThicknessM;
    const ribsG = ribsVolumeM3 * frameMat.densityKgM3 * 1000;

    // 2 стрингера + передняя и задняя кромки
    const stringerSectionM2 = 0.003 * 0.003;
    const stringersVolumeM3 = 3 * stringerSectionM2 * spanM;
    const stringersG = stringersVolumeM3 * frameMat.densityKgM3 * 1000;

    // Обшивка сверху и снизу с запасом 4% на кривизну и подгиб
    const planAreaM2 = spanM * chordM;
    const coverAreaM2 = 2.04 * planAreaM2;
    const skinG = coverAreaM2 * skinMat.arealGM2;

    const totalG = sparG + ribsG + stringersG + skinG;
    const wingAreaDm2 = planAreaM2 * 100;
    return {
      spanMm,
      chordMm,
      ribCount,
      frameMaterial: frameMat,
      skinMaterial: skinMat,
      sparG,
      ribsG,
      stringersG,
      skinG,
      totalG,
      wingAreaDm2,
      wingLoadingGDm2: wingAreaDm2 > 0 ? totalG / wingAreaDm2 : 0
    };
  }

  /**
   * Безопасное сравнение масштабов Ан-225, Cessna 172P и текущей модели ученика.
   */
  function scaleComparison(studentModel) {
    const core = root.VZ.core;
    let studentSpanM = 0.9;
    let studentLengthM = 0.62;
    let studentMassKg = 0.14;
    let studentName = "Планер «Поиск»";

    if (studentModel && typeof studentModel === "object") {
      if (typeof studentModel.name === "string" && studentModel.name.trim()) {
        studentName = studentModel.name.trim();
      }
      if (core && typeof core.wingGeometry === "function" && typeof core.massProps === "function") {
        try {
          const g = core.wingGeometry(studentModel);
          const mp = core.massProps(studentModel);
          if (Number.isFinite(g.installedSpan) && g.installedSpan > 0) studentSpanM = g.installedSpan;
          if (Number.isFinite(studentModel.fuselage?.length) && studentModel.fuselage.length > 0) studentLengthM = studentModel.fuselage.length;
          if (Number.isFinite(mp.total) && mp.total > 0) studentMassKg = mp.total;
        } catch (e) { /* fallback to defaults */ }
      } else {
        if (Number.isFinite(studentModel.wing?.span) && studentModel.wing.span > 0) studentSpanM = studentModel.wing.span;
        if (Number.isFinite(studentModel.fuselage?.length) && studentModel.fuselage.length > 0) studentLengthM = studentModel.fuselage.length;
      }
    }

    const mriya = { id: "an225", name: "Ан-225 «Мрия»", spanM: 88.4, lengthM: 84.0, massKg: 640000 };
    const cessna = { id: "c172", name: "Cessna 172P Skyhawk", spanM: 10.97, lengthM: 8.20, massKg: 1089 };
    const student = { id: "student", name: studentName, spanM: studentSpanM, lengthM: studentLengthM, massKg: studentMassKg };

    return {
      aircraft: [mriya, cessna, student],
      mriyaToCessnaSpan: mriya.spanM / cessna.spanM,
      mriyaToStudentSpan: mriya.spanM / student.spanM,
      mriyaToStudentMass: mriya.massKg / student.massKg
    };
  }

  const STORIES = [
    {
      id: "tu144-concorde",
      order: 1,
      title: "Ту-144 и Concorde: гонка сверхзвуковых лайнеров",
      subtitle: "Как СССР и Европа строили пассажирские самолёты на 2 Маха — факты, шпионаж и полёты NASA",
      era: "1965–1999",
      grades: [7, 8, 9],
      xrayId: "tu144",
      photos: [
        { src: "assets/photos/archive/tu144-nasa.webp", caption: "Ту-144ЛЛ (совместная программа ОКБ Туполева, ЦАГИ и NASA в Жуковском, 1998)", credit: "NASA Dryden · Общественное достояние" },
        { src: "assets/photos/archive/concorde.webp", caption: "Concorde на взлёте с опущенным носовым обтекателем", credit: "Wikimedia Commons · GFDL 1.2" }
      ],
      curriculumLessons: ["7-06", "8-02", "8-12", "9-05", "9-33"],
      summary: "Ту-144 поднялся в небо на два месяца раньше Concorde, но за внешним сходством двух сверхзвуковых лайнеров скрывались разные крылья, двигатели и инженерные компромиссы.",
      simulator: {
        kind: "supersonic-wing",
        title: "Сравнение геометрии крыла и режимов полёта",
        note: "Масштабные планы крыльев построены по паспортным размаху и длине; угол конуса Маха μ = arcsin(1/M) показан при M > 1."
      },
      specs: {
        caption: "Сравнение основных характеристик Ту-144 (С / Д) и Concorde",
        headers: ["Параметр", "Ту-144С", "Ту-144Д", "Concorde"],
        rows: [
          ["Первый полёт", "31.12.1968", "30.11.1974 (предсерийный с РД-36-51А)", "02.03.1969"],
          ["Размах крыла, м", "28,00", "28,80", "25,57"],
          ["Длина, м", "65,70", "65,70", "61,66"],
          ["Площадь крыла, м²", "507", "506–507", "358,6"],
          ["Макс. взлётная масса, т", "195", "207", "185–187,7"],
          ["Двигатели (4 шт.)", "НК-144А (ТРДДФ)", "РД-36-51А (ТРД бесфорсажный)", "Olympus 593 (ТРДФ)"],
          ["Крейсерская скорость", "M = 2,0 (~2200 км/ч)", "M = 2,0–2,15", "M = 2,02 (~2180 км/ч)"],
          ["Дальность с нагрузкой, км", "~3080", "до 5300", "~6470"],
          ["Особенность на посадке", "Выдвижное ПГО («усы»)", "Выдвижное ПГО («усы»)", "Оживальное крыло без ПГО"]
        ]
      },
      chapters: [
        {
          id: "ch-1",
          year: "1965",
          title: "Гонка и дело Сергея Павлова",
          lead: "Почему два самолёта похожи и что на самом деле добыла разведка.",
          text: "В разгар холодной войны в феврале 1965 года во Франции был задержан представитель «Аэрофлота» в Париже Сергей Павлов: у него обнаружили документацию по элементам систем Concorde (включая шасси и двигатели). Западная пресса позже прозвала Ту-144 «Конкордским». Однако аэродинамика не допускает случайных форм на скорости Mach 2: и ЦАГИ в СССР, и ONERA/RAE в Европе независимо пришли к тонкому треугольному крылу малого удлинения с большой стреловидностью и отклоняемым носком для обзора на посадке.",
          facts: [
            { label: "Арест и высылка С. Павлова", value: "февраль 1965", sourceTitle: "Политехнический музей / разбор истории Ту-144", sourceUrl: "https://www.britannica.com/technology/Tu-144" },
            { label: "Число Маха крейсерского полёта", value: "M ≈ 2,0", sourceTitle: "Britannica · Concorde", sourceUrl: "https://www.britannica.com/technology/Concorde" }
          ]
        },
        {
          id: "ch-2",
          year: "1968–1969",
          title: "Первые полёты: 31 декабря и 2 марта",
          lead: "Ту-144 стал первым в мире сверхзвуковым пассажирским самолётом в воздухе.",
          text: "Опытный Ту-144 (борт СССР-68001) впервые взлетел 31 декабря 1968 года в Жуковском, а 5 июня 1969 года первым среди пассажирских авиалайнеров преодолел звуковой барьер. Британско-французский Concorde совершил первый полёт 2 марта 1969 года в Тулузе. При этом серийные Ту-144 получили совершенно иной планер по сравнению с прототипом 1968 года: двойное треугольное крыло, иные гондолы двигателей и уникальное выдвижное переднее горизонтальное оперение (ПГО), уменьшавшее посадочную скорость.",
          facts: [
            { label: "Первый полёт Ту-144", value: "31.12.1968", sourceTitle: "Britannica · Tu-144", sourceUrl: "https://www.britannica.com/technology/Tu-144" },
            { label: "Первый полёт Concorde", value: "02.03.1969", sourceTitle: "Britannica · Concorde", sourceUrl: "https://www.britannica.com/technology/Concorde" }
          ]
        },
        {
          id: "ch-3",
          year: "1973–1978",
          title: "Двигатели, дальность и судьба серий",
          lead: "Почему двигатели решили коммерческую судьбу двух машин.",
          text: "Первые серийные Ту-144С с двухконтурными НК-144А вынуждены были летать на сверхзвуке с включённым форсажем, что резко ограничивало дальность (~3080 км) — на маршруте Москва — Алма-Ата топлива хватало впритык. Бесфорсажные РД-36-51А на Ту-144Д подняли дальность выше 5000 км, но к этому времени катастрофы на авиасалоне в Ле-Бурже (1973) и при испытаниях Ту-144Д (1978) остановили пассажирские рейсы. Concorde с двигателями Olympus 593, изначально рассчитанными на бесфорсажный сверхзвуковой крейсер, летал через Атлантику с 1976 по 2003 год.",
          facts: [
            { label: "Пассажирская служба Concorde", value: "1976–2003", sourceTitle: "Britannica · Concorde", sourceUrl: "https://www.britannica.com/technology/Concorde" },
            { label: "Совместная лаборатория NASA", value: "Ту-144ЛЛ (1996–1999)", sourceTitle: "NASA · Tu-144LL", sourceUrl: "https://www.nasa.gov/reference/tu-144ll/" }
          ]
        },
        {
          id: "ch-4",
          year: "1996–1999",
          title: "Вторая жизнь: Ту-144ЛЛ и NASA",
          lead: "Через 20 лет российский сверхзвуковик помогал инженерам всего мира.",
          text: "В 1996–1999 годах модифицированный Ту-144Д с двигателями НК-321 от Ту-160 стал летающей лабораторией Ту-144ЛЛ. Совместная программа ЦАГИ, ОКБ Туполева и NASA выполнила 27 исследовательских полётов в Жуковском, измеряя нагрев обшивки, шум, пограничный слой и управляемость на Mach 2 для проектирования сверхзвуковых лайнеров следующего поколения.",
          facts: [
            { label: "Исследовательские полёты с NASA", value: "27 полётов", sourceTitle: "NASA Armstrong · Tu-144LL", sourceUrl: "https://www.nasa.gov/reference/tu-144ll/" }
          ]
        }
      ],
      myths: [
        {
          id: "tu144-myth-1",
          statement: "Ту-144 полностью скопировали по украденным чертежам Concorde, и их крылья конструктивно одинаковы.",
          isFact: false,
          verdictLabel: "Миф (при реальном шпионском эпизоде)",
          explanation: "Эпизод со шпионажем был реальным (дело Сергея Павлова в Париже в 1965 году), однако Ту-144 имел собственную аэродинамическую схему ЦАГИ (двойное треугольное крыло большей площади 507 м² против 358,6 м² у оживального крыла Concorde), выдвижное ПГО и советские двигатели НК-144, а затем РД-36-51А.",
          sourceTitle: "Britannica · Tu-144",
          sourceUrl: "https://www.britannica.com/technology/Tu-144"
        },
        {
          id: "tu144-myth-2",
          statement: "Ту-144 совершил первый полёт раньше Concorde и первым среди пассажирских самолётов преодолел скорость звука.",
          isFact: true,
          verdictLabel: "Факт",
          explanation: "Опытный Ту-144 поднялся в воздух 31 декабря 1968 года (Concorde — 2 марта 1969 года) и впервые превысил скорость звука 5 июня 1969 года.",
          sourceTitle: "Britannica · Tu-144",
          sourceUrl: "https://www.britannica.com/technology/Tu-144"
        },
        {
          id: "tu144-myth-3",
          statement: "«Усы» (ПГО) у кабины серийного Ту-144 предназначались для сверхзвукового разгона.",
          isFact: false,
          verdictLabel: "Миф",
          explanation: "Выдвижное переднее горизонтальное оперение выпускалось только на малых скоростях (взлёт и посадка), чтобы уравновесить пикирующий момент от отклоняемой механизации и снизить посадочную скорость. На сверхзвуке ПГО убиралось в фюзеляж.",
          sourceTitle: "Britannica · Tu-144",
          sourceUrl: "https://www.britannica.com/technology/Tu-144"
        }
      ],
      practice: {
        title: "Проверьте стреловидность и удлинение в ВЗЛЁТ LAB",
        description: "Сверхзвуковому лайнеру нужно малое удлинение и большая стреловидность, но на малой скорости такое крыло требует большого угла атаки. Посмотрите, как меняются подъёмная сила и сопротивление при изменении стреловидности и формы крыла.",
        steps: [
          "Откройте «Рисование» или «Конструктор» и увеличьте стреловидность крыла до 25–35°.",
          "Перейдите в «Трубу» и сравните картину обтекания и поляру при углах 4° и 14°.",
          "Верните прямое крыло планера и сравните аэродинамическое качество L/D."
        ],
        actions: [
          { label: "Форма крыла", screen: "draw" },
          { label: "Испытать в Трубе", screen: "lab" },
          { label: "В Конструктор", screen: "builder" }
        ]
      },
      quiz: [
        {
          id: "q-tu-1",
          question: "Когда состоялись первые полёты Ту-144 и Concorde?",
          options: [
            "Ту-144 — 31 декабря 1968 г., Concorde — 2 марта 1969 г.",
            "Concorde — 31 декабря 1968 г., Ту-144 — 2 марта 1969 г.",
            "Оба самолёта впервые взлетели в один день в 1971 году"
          ],
          correctIndex: 0,
          explanation: "Ту-144 опередил Concorde примерно на два месяца: 31.12.1968 против 02.03.1969."
        },
        {
          id: "q-tu-2",
          question: "Зачем серийному Ту-144 было нужно выдвижное ПГО («усы») у кабины?",
          options: [
            "Чтобы охлаждать нос самолёта на Mach 2",
            "Для улучшения балансировки и снижения посадочной скорости на малых скоростях",
            "Для хранения дополнительного запаса топлива"
          ],
          correctIndex: 1,
          explanation: "Выдвижное ПГО работало на взлёте и посадке для балансировки на больших углах атаки и убиралось на крейсерском сверхзвуке."
        },
        {
          id: "q-tu-3",
          question: "Почему ранний Ту-144С уступал Concorde в дальности полёта?",
          options: [
            "У Ту-144С не убиралось шасси",
            "Двигатели НК-144А требовали включения форсажа на крейсерском сверхзвуке",
            "Ту-144С летал только на высоте до 3000 м"
          ],
          correctIndex: 1,
          explanation: "Необходимость длительного форсажа у НК-144А резко повышала расход топлива; проблему решили только с появлением бесфорсажных РД-36-51А на Ту-144Д."
        }
      ],
      sources: [
        { title: "Encyclopædia Britannica · Tupolev Tu-144", kind: "encyclopedia", hostLabel: "britannica.com", url: "https://www.britannica.com/technology/Tu-144", note: "Основные даты и конструкция Ту-144" },
        { title: "Encyclopædia Britannica · Concorde", kind: "encyclopedia", hostLabel: "britannica.com", url: "https://www.britannica.com/technology/Concorde", note: "История и характеристики Concorde" },
        { title: "NASA · Tu-144LL Supersonic Flying Laboratory", kind: "official", hostLabel: "nasa.gov", url: "https://www.nasa.gov/reference/tu-144ll/", note: "Совместные испытания NASA и ОКБ Туполева" },
        { title: "Телеканал «Звезда» · официальный видеоархив («Не факт!», «Военная приёмка»)", kind: "video", hostLabel: "tvzvezda.ru", url: "https://tvzvezda.ru/video/", note: "Официальная витрина документальных выпусков телеканала «Звезда» (ведущие Арарат Кещян, Алексей Егоров)" }
      ]
    },
    {
      id: "an225-mriya",
      order: 2,
      title: "Ан-225 «Мрия»: самый большой самолёт-носитель",
      subtitle: "Размах 88,4 метра, 6 двигателей и 240 мировых рекордов",
      era: "1988–2022",
      grades: [5, 6, 7, 9],
      xrayId: "an225",
      photos: [
        { src: "assets/photos/archive/an225-mriya.webp", caption: "Ан-225 «Мрия» с орбитальным кораблём «Буран» на спине (Ле-Бурже, 1989)", credit: "Wikimedia Commons · GFDL 1.2" }
      ],
      curriculumLessons: ["5-06", "6-01", "7-04", "7-13", "9-07"],
      summary: "Спроектированный для перевозки космического корабля «Буран», шестидвигательный гигант Ан-225 стал самым тяжёлым и грузоподъёмным самолётом в истории авиации.",
      simulator: {
        kind: "scale-ruler",
        title: "Масштабная линейка: «Мрия», Cessna 172P и ваш проект",
        note: "В каталоге Ангара ВЗЛЁТ LAB представлены учебные самолёты Cessna 172P и Diamond DA40 NG (Ан-225 в каталоге нет). Сравните реальные габариты гиганта с моделью ученика."
      },
      specs: {
        caption: "Паспортные данные Ан-225 «Мрия» и учебного самолёта Cessna 172P",
        headers: ["Параметр", "Ан-225 «Мрия»", "Cessna 172P (Ангар)"],
        rows: [
          ["Первый полёт", "21.12.1988", "1955 (серия 172) / 1981 (172P)"],
          ["Размах крыла, м", "88,40", "10,97"],
          ["Длина, м", "84,00", "8,20"],
          ["Макс. взлётная масса, т", "640", "1,089"],
          ["Силовая установка", "6 × ТРДД Д-18Т", "1 × Lycoming O-320-D2J"],
          ["Уникальная задача", "Внешняя перевозка «Бурана» и моногрузов до 250 т", "Учебные и прогулочные полёты"]
        ]
      },
      chapters: [
        {
          id: "ch-1",
          year: "1985–1988",
          title: "Рождение носителя для «Бурана»",
          lead: "Зачем понадобился самолёт крупнее «Руслана» Ан-124.",
          text: "Для доставки многоразового орбитального корабля «Буран» и блоков ракеты-носителя «Энергия» на Байконур в ОКБ им. О. К. Антонова на базе Ан-124 создали Ан-225. Фюзеляж удлинили до 84 м, размах крыла довели до 88,4 м, установили шесть двигателей Д-18Т и двухкилевое хвостовое оперение: разнесённые кили уходили из аэродинамической тени громоздкого груза на «спине». Первый полёт состоялся 21 декабря 1988 года.",
          facts: [
            { label: "Первый полёт", value: "21.12.1988", sourceTitle: "Britannica · Antonov An-225", sourceUrl: "https://www.britannica.com/technology/Antonov-An-225" },
            { label: "Двигатели", value: "6 × Д-18Т", sourceTitle: "Antonov · An-225 History", sourceUrl: "https://www.antonov.com/en/history/an-225-mriya" }
          ]
        },
        {
          id: "ch-2",
          year: "1989",
          title: "110 рекордов за один вылет и полёт с «Бураном»",
          lead: "Весна 1989 года доказала расчётную прочность гиганта.",
          text: "22 марта 1989 года Ан-225 поднял груз 156,3 т и за один полёт установил 110 мировых рекордов FAI. Уже в мае того же года «Мрия» совершила перелёт с космическим кораблём «Буран» на внешней подвеске, а затем продемонстрировала эту связку на авиасалоне в Ле-Бурже. Максимальная взлётная масса самолёта достигала 640 тонн, а 32-колёсное шасси распределяло нагрузку на полосу.",
          facts: [
            { label: "Рекордов за полёт 22.03.1989", value: "110 рекордов", sourceTitle: "FAI · World Air Sports Federation", sourceUrl: "https://www.fai.org/" },
            { label: "Макс. взлётная масса", value: "640 т", sourceTitle: "Britannica · An-225", sourceUrl: "https://www.britannica.com/technology/Antonov-An-225" }
          ]
        },
        {
          id: "ch-3",
          year: "2001–2022",
          title: "Мировые рекорды коммерческих перевозок",
          lead: "Единственный летавший экземпляр перевозил генераторы и лопасти ветряков.",
          text: "В 2001 году после модернизации Ан-225 сертифицировали для сверхтяжёлых коммерческих перевозок. 11 сентября 2001 года экипаж установил абсолютные рекорды FAI с грузом 253,8 тонны, а всего на счету машины насчитывается 240 мировых рекордов, включая перевозку самого тяжёлого моногруза (генератор 187,6 т) и самых длинных грузов (лопасти 42,1 м). Единственный достроенный лётный экземпляр был разрушен в феврале 2022 года в Гостомеле.",
          facts: [
            { label: "Всего мировых рекордов FAI", value: "240", sourceTitle: "FAI", sourceUrl: "https://www.fai.org/" },
            { label: "Рекорд общей массы груза", value: "253,8 т", sourceTitle: "Antonov · An-225", sourceUrl: "https://www.antonov.com/en/history/an-225-mriya" }
          ]
        }
      ],
      myths: [
        {
          id: "an225-myth-1",
          statement: "Ан-225 «Мрия» имел двухкилевое оперение только для красоты, как у некоторых истребителей.",
          isFact: false,
          verdictLabel: "Миф",
          explanation: "Два киля на концах горизонтального стабилизатора были инженерной необходимостью: огромный «Буран» на верхней подвеске создавал мощный турбулентный след по оси фюзеляжа, в котором одиночный центральный киль терял бы эффективность.",
          sourceTitle: "Antonov · An-225 Mriya",
          sourceUrl: "https://www.antonov.com/en/history/an-225-mriya"
        },
        {
          id: "an225-myth-2",
          statement: "Размах крыла Ан-225 (88,4 м) почти в восемь раз больше, чем у учебного самолёта Cessna 172P (10,97 м).",
          isFact: true,
          verdictLabel: "Факт",
          explanation: "Отношение размахов равно 88,4 / 10,97 ≈ 8,06. При этом взлётная масса «Мрии» (640 т) больше массы Cessna 172P (1,089 т) почти в 588 раз — масса растёт примерно пропорционально кубу линейных размеров!",
          sourceTitle: "Britannica · An-225",
          sourceUrl: "https://www.britannica.com/technology/Antonov-An-225"
        },
        {
          id: "an225-myth-3",
          statement: "Ан-225 «Мрия» перевозил «Буран» внутри грузовой кабины.",
          isFact: false,
          verdictLabel: "Миф",
          explanation: "Диаметр и размах «Бурана» превышали внутренний объём грузовой кабины, поэтому корабль крепился снаружи — на специальных узлах над центропланом фюзеляжа.",
          sourceTitle: "Britannica · An-225",
          sourceUrl: "https://www.britannica.com/technology/Antonov-An-225"
        }
      ],
      practice: {
        title: "Сравните масштаб и бюджет массы в Ангаре",
        description: "В Ангаре ВЗЛЁТ LAB можно открыть подробную 3D-разборку реального учебного самолёта Cessna 172P и создать из него учебную копию, а затем проверить, как рост размаха и груза меняет нагрузку на крыло.",
        steps: [
          "Откройте «Ангар» или «Разборку» и изучите Cessna 172P (размах 10,97 м) — Ан-225 в каталоге отсутствует, зато Cessna 172P есть с полной детализацией.",
          "Перейдите в «Конструктор», увеличьте размах крыла своей модели на 30 % и посмотрите в паспорте, как изменилась удельная нагрузка на крыло.",
          "Сохраните вариант и проверьте дальность планирования на «Полигоне»."
        ],
        actions: [
          { label: "Открыть Ангар", screen: "hangar" },
          { label: "Открыть Разборку", screen: "aircraft" },
          { label: "В Конструктор", screen: "builder" }
        ]
      },
      quiz: [
        {
          id: "q-an-1",
          question: "Сколько двигателей Д-18Т стояло на Ан-225 «Мрия»?",
          options: ["4 двигателя", "6 двигателей", "8 двигателей"],
          correctIndex: 1,
          explanation: "На Ан-225 установили 6 турбореактивных двухконтурных двигателей Д-18Т — по три под каждой консолью крыла."
        },
        {
          id: "q-an-2",
          question: "Каков точный размах крыла и максимальная взлётная масса Ан-225?",
          options: [
            "Размах 88,4 м, взлётная масса 640 т",
            "Размах 73,3 м, взлётная масса 392 т",
            "Размах 97,5 м, взлётная масса 450 т"
          ],
          correctIndex: 0,
          explanation: "У Ан-225 размах крыла 88,4 м, длина 84 м и максимальная взлётная масса 640 т (73,3 м и 392 т — показатели меньшего Ан-124)."
        },
        {
          id: "q-an-3",
          question: "Почему при увеличении линейного масштаба самолёта в 2 раза масса обычно растёт быстрее площади крыла?",
          options: [
            "Площадь растёт как квадрат масштаба (×4), а объём и масса — примерно как куб (×8)",
            "Потому что плотность воздуха уменьшается внутри фюзеляжа",
            "Из-за вращения Земли"
          ],
          correctIndex: 0,
          explanation: "Закон квадрата-куба: площадь пропорциональна L², а объём (и масса конструкции) — L³, поэтому гигантским самолётам требуется сложная многостоечная схема шасси и прочное крыло."
        }
      ],
      sources: [
        { title: "Encyclopædia Britannica · Antonov An-225", kind: "encyclopedia", hostLabel: "britannica.com", url: "https://www.britannica.com/technology/Antonov-An-225", note: "Ключевые даты и характеристики" },
        { title: "Antonov · An-225 Mriya History", kind: "official", hostLabel: "antonov.com", url: "https://www.antonov.com/en/history/an-225-mriya", note: "Официальная страница конструкторского бюро" },
        { title: "FAI · Fédération Aéronautique Internationale", kind: "official", hostLabel: "fai.org", url: "https://www.fai.org/", note: "Регистрация мировых авиационных рекордов" }
      ]
    },
    {
      id: "ekranoplan-km",
      order: 3,
      title: "Экраноплан КМ («Каспийский монстр»): загадка для разведки США",
      subtitle: "Как спутник-шпион США в 1966 году снял 92-метрового гиганта на скорости 500 км/ч у самой воды",
      era: "1966–1980",
      grades: [7, 8, 9],
      xrayId: "ekranoplan",
      photos: [
        { src: "assets/photos/archive/ekranoplan-lun.webp", caption: "Ударный экраноплан «Лунь» (развитие проекта КМ) на берегу Каспийского моря", credit: "Wikimedia Commons · CC BY-SA 4.0" }
      ],
      curriculumLessons: ["7-18", "8-11", "8-13", "9-10", "9-22"],
      summary: "КБ Ростислава Алексеева построило на Каспии 92-метровый аппарат с размахом крыла 37,6 м, который летел в нескольких метрах над волнами, используя резкое падение индуктивного сопротивления.",
      simulator: {
        kind: "ground-effect",
        title: "Симулятор экранного эффекта: формула Визельсбергера / Маккормика",
        note: "Формула k_ge = (16 h/b)² / (1 + (16 h/b)²) описывает уменьшение индуктивного сопротивления у плоского экрана; при h → 0 не учитывает удар волн и брызговое сопротивление."
      },
      specs: {
        caption: "Характеристики экспериментального экраноплана КМ",
        headers: ["Параметр", "Значение", "Комментарий"],
        rows: [
          ["Первый полёт", "18.10.1966", "Испытания на Каспийском море (спуск на воду в июне 1966 г.)"],
          ["Длина, м", "92,0–93,3", "Вытянутый фюзеляж для продольной устойчивости на экране"],
          ["Размах крыла, м", "37,6", "Малое удлинение крыла AR ≈ 2,13 при площади 662,5 м²"],
          ["Макс. взлётная масса, т", "544", "До появления Ан-225 — самый тяжёлый летательный аппарат мира"],
          ["Двигатели", "10 × ТРД ВД-7", "8 в носовой части для поддува под крыло, 2 маршевых на киле"],
          ["Высота экрана, м", "3–14", "Крейсерская скорость ~430 км/ч, макс. ~500–550 км/ч"]
        ]
      },
      chapters: [
        {
          id: "ch-1",
          year: "1966",
          title: "«Корабль-макет» на Каспии",
          lead: "Откуда взялось прозвище «Каспийский монстр».",
          text: "Конструктор судов на подводных крыльях Ростислав Евгеньевич Алексеев возглавил создание гигантского экспериментального экраноплана КМ в ЦКБ по СПК (Горький, ныне Нижний Новгород). Аппарат доставили по Волге на Каспийское море. Когда американский разведывательный спутник сфотографировал гигантский силуэт на закрытом полигоне, на борту читались буквы «КМ» — сокращение от «Корабль-макет». Аналитики ЦРУ расшифровали их по-своему — как «Kaspian Monster» («Каспийский монстр»).",
          facts: [
            { label: "Спуск на воду и первый полёт", value: "июнь / 18.10.1966", sourceTitle: "Britannica · Air-cushion machine", sourceUrl: "https://www.britannica.com/technology/air-cushion-machine" },
            { label: "Главный конструктор", value: "Р. Е. Алексеев", sourceTitle: "Britannica · Air-cushion machine", sourceUrl: "https://www.britannica.com/technology/air-cushion-machine" }
          ]
        },
        {
          id: "ch-2",
          year: "1966–1980",
          title: "Физика экрана и 8 носовых двигателей",
          lead: "Почему у самой воды крыло несёт больше, а сопротивление падает.",
          text: "На высоте h меньше половины размаха крыла b водная поверхность мешает развитию концевых вихрей и уменьшает скос потока за крылом. По модели Визельсбергера и Маккормика коэффициент индуктивного сопротивления падает в k_ge = (16 h/b)² / (1 + (16 h/b)²) раз. Чтобы «оторвать» 544-тонный аппарат от воды на малой скорости, 8 двигателей ВД-7 в носу направляли газовую струю прямо под крыло — этот метод назвали «поддувом». КМ успешно испытывался почти 15 лет и открыл дорогу десантному «Орлёнку» и ракетоносцу «Лунь».",
          facts: [
            { label: "Размах крыла b / площадь S", value: "37,6 м / 662,5 м²", sourceTitle: "Britannica · Air-cushion machine", sourceUrl: "https://www.britannica.com/technology/air-cushion-machine" },
            { label: "Срок испытаний КМ", value: "1966–1980", sourceTitle: "Britannica · Air-cushion machine", sourceUrl: "https://www.britannica.com/technology/air-cushion-machine" }
          ]
        }
      ],
      myths: [
        {
          id: "km-myth-1",
          statement: "Буквы «КМ» на борту экраноплана означали «Каспийский монстр».",
          isFact: false,
          verdictLabel: "Миф",
          explanation: "Официальное обозначение «КМ» расшифровывалось как «Корабль-макет». Прозвище «Каспийский монстр» придумали западные аналитики, увидевшие аббревиатуру КМ на спутниковых снимках.",
          sourceTitle: "Britannica · Air-cushion machine",
          sourceUrl: "https://www.britannica.com/technology/air-cushion-machine"
        },
        {
          id: "km-myth-2",
          statement: "При приближении крыла к поверхности воды индуктивное сопротивление снижается, а аэродинамическое качество L/D растёт.",
          isFact: true,
          verdictLabel: "Факт",
          explanation: "Поверхность воды (или полосы при посадке самолёта) ослабляет концевые перетекания и скос потока. Поэтому вблизи экрана снижается индуктивное сопротивление, и даже широкое короткое крыло получает высокое L/D.",
          sourceTitle: "Britannica · Air-cushion machine",
          sourceUrl: "https://www.britannica.com/technology/air-cushion-machine"
        },
        {
          id: "km-myth-3",
          statement: "Экраноплан КМ удерживался над водой за счёт резиновой «юбки», как судно на воздушной подушке.",
          isFact: false,
          verdictLabel: "Миф",
          explanation: "В отличие от судна на воздушной подушке, экраноплан летит на аэродинамической подъёмной силе крыла в динамическом экране при высокой поступательной скорости (~430 км/ч) и не имеет гибкого ограждения.",
          sourceTitle: "Britannica · Air-cushion machine",
          sourceUrl: "https://www.britannica.com/technology/air-cushion-machine"
        }
      ],
      practice: {
        title: "Исследуйте экранный эффект и индуктивное сопротивление",
        description: "В «Трубе» ВЗЛЁТ LAB можно наблюдать концевые вихри в режиме «Законцовки и след», а на «Полигоне» — проверить, как малое удлинение крыла меняет качество планирования.",
        steps: [
          "Подвигайте ползунок высоты h в симуляторе ниже от 38 м к 3 м и запишите, во сколько раз выросло L/D.",
          "Откройте «Трубу», выберите зону дыма «Законцовки и след» — посмотрите, где рождается индуктивное сопротивление.",
          "В «Конструкторе» сравните удлинение AR вашей модели с AR ≈ 2,13 у экраноплана КМ."
        ],
        actions: [
          { label: "Открыть Трубу", screen: "lab" },
          { label: "На Полигон", screen: "uch-dere", withProject: true },
          { label: "В Конструктор", screen: "builder" }
        ]
      },
      quiz: [
        {
          id: "q-km-1",
          question: "Что означает формула k_ge = (16 h/b)² / (1 + (16 h/b)²) при уменьшении высоты h над водой?",
          options: [
            "k_ge стремится к 0, поэтому индуктивное сопротивление падает, а L/D растёт",
            "k_ge стремится к бесконечности, и самолёт тормозится",
            "k_ge не зависит от высоты h и размаха крыла b"
          ],
          correctIndex: 0,
          explanation: "Чем меньше отношение h/b, тем ближе множитель k_ge к нулю — индуктивное сопротивление резко снижается, повышая аэродинамическое качество L/D."
        },
        {
          id: "q-km-2",
          question: "Кто возглавлял разработку экраноплана КМ?",
          options: [
            "Андрей Николаевич Туполев",
            "Ростислав Евгеньевич Алексеев",
            "Олег Константинович Антонов"
          ],
          correctIndex: 1,
          explanation: "КМ и последующие экранопланы «Орлёнок» и «Лунь» созданы в ЦКБ по СПК под руководством Ростислава Евгеньевича Алексеева."
        },
        {
          id: "q-km-3",
          question: "Для чего на носу экраноплана КМ установили 8 двигателей ВД-7?",
          options: [
            "Для поддува воздуха под крыло при разгоне и отрыве от воды",
            "Для обратного торможения в космосе",
            "Для охлаждения хвостового оперения"
          ],
          correctIndex: 0,
          explanation: "Газовая струя носовых двигателей нагнетала воздух под крыло, создавая избыточное давление уже на старте до выхода на крейсерскую скорость."
        }
      ],
      sources: [
        { title: "Encyclopædia Britannica · Air-cushion machine & Ground Effect", kind: "encyclopedia", hostLabel: "britannica.com", url: "https://www.britannica.com/technology/air-cushion-machine", note: "Аэродинамический экран и аппараты WIG" },
        { title: "Телеканал «Звезда» · видеоархив («Военная приёмка» об экранопланах)", kind: "video", hostLabel: "tvzvezda.ru", url: "https://tvzvezda.ru/video/", note: "Официальные выпуски телеканала «Звезда» (ведущий Алексей Егоров)" },
        { title: "Телеканал «Звезда» · программа передач", kind: "official", hostLabel: "tvzvezda.ru", url: "https://tvzvezda.ru/schedule/", note: "Актуальное расписание документальных программ телеканала" }
      ]
    },
    {
      id: "wood-fabric-wing",
      order: 4,
      title: "«Инженер-мечтатель»: каркас из дерева и обшивка",
      subtitle: "Как нервюры, лонжероны и полотно научили авиаконструкторов беречь каждый грамм",
      era: "1920–1939",
      grades: [5, 6, 7, 8],
      xrayId: "school-glider",
      photos: [
        { src: "assets/photos/archive/wright-1903.webp", caption: "Первый управляемый полёт братьев Райт, 17 декабря 1903 года", credit: "Библиотека Конгресса США · Общественное достояние" }
      ],
      curriculumLessons: ["5-09", "6-03", "6-12", "7-20", "8-23"],
      summary: "В 1920–1930-х годах самолёты пережили переход от дерева и натянутого полотна к цельнометаллическим конструкциям — эту эпоху поэтично показал Хаяо Миядзаки в фильме «Ветер крепчает» о конструкторе Дзиро Хорикоси.",
      simulator: {
        kind: "wing-structure",
        title: "Интерактивный разрез наборного крыла и калькулятор массы",
        note: "Расчёт оценивает массу лонжерона, нервюр (с вырезами облегчения 25%), стрингеров и двухсторонней обшивки без учёта клея и лака."
      },
      chapters: [
        {
          id: "ch-1",
          year: "1920-е",
          title: "Деревянный каркас и натянутое полотно",
          lead: "Почему первые самолёты строили как лёгкие музыкальные инструменты.",
          text: "В первые десятилетия авиации главным материалом крыла была прямослойная древесина — ель, сосна или ясень. Вдоль размаха шёл лонжерон, воспринимающий изгиб, поперёк ставились профилированные нервюры, задающие аэродинамический контур, а тонкие стрингеры поддерживали форму между ними. Сверху каркас обтягивали хлопковым или льняным полотном (перкалем) и покрывали эмалитом, который натягивал ткань как барабан.",
          facts: [
            { label: "Главный силовой элемент на изгиб", value: "Лонжерон", sourceTitle: "Britannica · Airframe", sourceUrl: "https://www.britannica.com/technology/airframe" },
            { label: "Элементы, задающие профиль крыла", value: "Нервюры", sourceTitle: "Britannica · Airframe", sourceUrl: "https://www.britannica.com/technology/airframe" }
          ]
        },
        {
          id: "ch-2",
          year: "1930-е",
          title: "Дзиро Хорикоси и поиск совершенной формы",
          lead: "Свободнонесущий моноплан и борьба с лишним граммом.",
          text: "К середине 1930-х годов скорости выросли настолько, что внешние расчалки и подкосы создавали слишком большое сопротивление. Японский авиаконструктор Дзиро Хорикоси и его современники в СССР, Европе и США переходили к свободнонесущим монопланам с утопленными заклёпками, облегчёнными нервюрами с отверстиями и точной развесовкой. Именно этот инженерный путь — от бумажных и деревянных эскизов к строгим расчётам — лёг в основу фильма Хаяо Миядзаки «Ветер крепчает» (2013).",
          facts: [
            { label: "Фильм «Ветер крепчает» (Studio Ghibli)", value: "2013", sourceTitle: "Studio Ghibli · Kazetachinu (официальная страница)", sourceUrl: "https://www.ghibli.jp/works/kazetachinu/" },
            { label: "Прототип главного героя", value: "Дзиро Хорикоси", sourceTitle: "Britannica · The Wind Rises", sourceUrl: "https://www.britannica.com/topic/The-Wind-Rises" }
          ]
        },
        {
          id: "ch-3",
          year: "Сегодня",
          title: "От бальзы и сосны к учебному кружку",
          lead: "Те же правила силовой схемы работают в ваших моделях ВЗЛЁТ LAB.",
          text: "В школьном авиамоделизме классический наборный принцип жив до сих пор: сосновые или бальзовые рейки в лонжероне держат изгиб при перегрузке на выходе из пикирования, нервюры из бальзы или пенополистирола хранят точный профиль, а папиросная бумага или тонкий пенокартон закрывают поверхность с минимальным весом. Посчитайте в калькуляторе ниже, как замена одного материала меняет нагрузку на крыло.",
          facts: [
            { label: "Плотность бальзы / сосны", value: "~130 / ~500 кг/м³", sourceTitle: "Britannica · Airframe", sourceUrl: "https://www.britannica.com/technology/airframe" }
          ]
        }
      ],
      myths: [
        {
          id: "wood-myth-1",
          statement: "Обшивка из ткани на ранних самолётах держала всю изгибающую нагрузку крыла без лонжерона.",
          isFact: false,
          verdictLabel: "Миф",
          explanation: "Мягкая полотняная обшивка лишь передаёт аэродинамическое давление на нервюры и воспринимает лёгкое натяжение. Основной изгибающий момент крыла несут лонжероны (а в ранних бипланах — ещё и внешние расчалки и стойки).",
          sourceTitle: "Britannica · Airframe",
          sourceUrl: "https://www.britannica.com/technology/airframe"
        },
        {
          id: "wood-myth-2",
          statement: "Вырезы облегчения в нервюре снижают массу крыла почти без потери жёсткости по контуру профиля.",
          isFact: true,
          verdictLabel: "Факт",
          explanation: "Наибольшие напряжения при изгибе возникают у верхней и нижней кромок нервюры, а середина стенки работает слабо. Удаление лишнего материала из середины стенки (вырезы облегчения) экономит массу крыла.",
          sourceTitle: "Britannica · Airframe",
          sourceUrl: "https://www.britannica.com/technology/airframe"
        },
        {
          id: "wood-myth-3",
          statement: "Главный герой фильма «Ветер крепчает» Дзиро Хорикоси — полностью вымышленный персонаж.",
          isFact: false,
          verdictLabel: "Миф",
          explanation: "Фильм является художественной биографией, но Дзиро Хорикоси (1903–1982) — реальный японский авиаконструктор, выпускник Токийского университета и главный конструктор истребителей Mitsubishi A5M и A6M Zero.",
          sourceTitle: "Britannica · The Wind Rises",
          sourceUrl: "https://www.britannica.com/topic/The-Wind-Rises"
        }
      ],
      practice: {
        title: "Соберите каркас крыла в Конструкторе и Мастерской",
        description: "Перенесите знания о лонжероне, нервюрах и выборе материала на живую модель ВЗЛЁТ LAB и бумажные схемы.",
        steps: [
          "В калькуляторе разреза крыла выберите комбинацию «Бальза + папиросная бумага» и сравните массу с «Сосна + пенокартон».",
          "Откройте «Мастерскую» или «Конструктор», добавьте нервюру в крыло и сравните расчётную и измеренную массу.",
          "Загляните в «Бумажные самолёты» или «Чертёж», чтобы увидеть выкройку нервюры и контур 1:1."
        ],
        actions: [
          { label: "Открыть Мастерскую", screen: "workshop" },
          { label: "В Конструктор", screen: "builder" },
          { label: "Бумажные самолёты", screen: "paper-planes" }
        ]
      },
      quiz: [
        {
          id: "q-wood-1",
          question: "Какая деталь наборного крыла задаёт аэродинамическую форму поперечного сечения (профиль)?",
          options: ["Лонжерон", "Нервюра", "Хвостовой костыль"],
          correctIndex: 1,
          explanation: "Нервюры располагаются поперёк размаха и придают крылу точную форму профиля от передней до задней кромки."
        },
        {
          id: "q-wood-2",
          question: "Зачем полотняную обшивку крыла пропитывали эмалитом?",
          options: [
            "Чтобы ткань натянулась, стала гладкой и не пропускала воздух",
            "Чтобы увеличить массу крыла в два раза",
            "Чтобы расплавить деревянный лонжерон"
          ],
          correctIndex: 0,
          explanation: "Эмалит при высыхании даёт усадку, натягивает полотно, защищает его от влаги и снижает сопротивление трения."
        },
        {
          id: "q-wood-3",
          question: "Какое сочетание материалов из нашего калькулятора даёт наименьшую массу крыла при одинаковых размерах?",
          options: [
            "Сосна + пенокартон 2 мм",
            "Бальза (или пена) + папиросная бумага",
            "Сосна + перкаль с эмалитом"
          ],
          correctIndex: 1,
          explanation: "Папиросная (микалентная) бумага (~22 г/м²) в 5 раз легче пенокартона и перкаля, а бальза почти в 4 раза легче сосны."
        }
      ],
      sources: [
        { title: "Studio Ghibli · Официальная страница фильма «Ветер крепчает» (風立ちぬ)", kind: "official", hostLabel: "ghibli.jp", url: "https://www.ghibli.jp/works/kazetachinu/", note: "Официальные сведения о фильме Хаяо Миядзаки (смотреть легально на официальных платформах; в комплект не скачивается)" },
        { title: "Encyclopædia Britannica · The Wind Rises", kind: "encyclopedia", hostLabel: "britannica.com", url: "https://www.britannica.com/topic/The-Wind-Rises", note: "Исторический контекст и биография Дзиро Хорикоси" },
        { title: "Encyclopædia Britannica · Airframe", kind: "encyclopedia", hostLabel: "britannica.com", url: "https://www.britannica.com/technology/airframe", note: "Устройство планера, лонжеронов, нервюр и обшивки" }
      ]
    },
    {
      id: "sr71-mig25",
      order: 5,
      title: "Гонка на 3 Маха: SR-71 «Чёрный дрозд» (США) против МиГ-25 (СССР)",
      subtitle: "Титановый разведчик NASA, который течёт топливом на земле, и советский стальной перехватчик на 3000 км/ч",
      era: "1964–1999",
      grades: [7, 8, 9],
      xrayId: "sr71",
      photos: [
        { src: "assets/photos/archive/sr71-nasa.webp", caption: "SR-71 Blackbird в исследовательском полёте центра NASA Dryden", credit: "NASA Dryden · Общественное достояние" },
        { src: "assets/photos/archive/mig25.webp", caption: "Советский высотный перехватчик МиГ-25 со стальным планером", credit: "Wikimedia Commons · GFDL 1.2" }
      ],
      curriculumLessons: ["7-17", "8-09", "8-11", "9-11"],
      summary: "На скорости в три раза выше скорости звука воздух раскаляет нос самолёта выше 300 °C — обычный авиационный алюминий теряет прочность и плавится. США сделали ставку на титан (SR-71), а СССР создал уникальный цельносварной самолёт из нержавеющей стали (МиГ-25).",
      simulator: {
        kind: "mach-heat",
        title: "Тепловой рентген: нагрев обшивки и удлинение фюзеляжа на 1–3,2 Маха",
        note: "Расчёт температуры торможения T₀ = T_атм·(1 + 0,2·M²) в стратосфере (−56,5 °C) и теплового расширения корпуса из титана и стали."
      },
      specs: {
        caption: "Сравнение рекордсменов трёх Махов: SR-71 (США) и МиГ-25 (СССР)",
        headers: ["Параметр", "Lockheed SR-71 (США / NASA)", "МиГ-25П (СССР)"],
        rows: [
          ["Первый полёт", "22.12.1964", "06.03.1964 (Е-155)"],
          ["Главный материал планера", "Титан (~85% массы)", "Нержавеющая сталь (~80%), титан (8%)"],
          ["Максимальная скорость", "3529 км/ч (M = 3,2+)", "3000 км/ч (M = 2,83, до 3,2 кратковр.)"],
          ["Практический потолок", "25 900 м", "20 700 м (рекорд Е-266М — 37 650 м!)"],
          ["Нагрев носовой кромки", "до +316 °C", "до +300 °C"],
          ["Главная инженерная хитрость", "Гофрированный титан и зазоры в баках (удлиняется на 30 см в полёте)", "Автоматическая сварка 5 км швов стали ВНС-2 вместо дорогого титана"]
        ]
      },
      chapters: [
        {
          id: "sr-1",
          year: "1964",
          title: "Почему алюминий «сдаётся» на 3 Махах",
          lead: "На скорости 3200 км/ч воздух трется о корпус так сильно, что самолёт превращается в духовку.",
          text: "Обычные дюралевые самолёты рассчитаны на температуры до 120–150 °C. На 3 Махах носок крыла и конусы воздухозаборников разогреваются выше 300 °C! Инженеры Lockheed под руководством Кларенса «Келли» Джонсона выбрали титан, причём значительную часть титановой руды США тогда тайно закупали через подставные фирмы... в СССР!",
          facts: [
            { label: "Температура носа SR-71 на M=3,2", value: "+316 °C", sourceTitle: "NASA Armstrong · SR-71", sourceUrl: "https://www.nasa.gov/reference/sr-71-blackbird/" },
            { label: "Доля титана в SR-71", value: "85%", sourceTitle: "Smithsonian NASM · SR-71", sourceUrl: "https://airandspace.si.edu/collection-objects/lockheed-sr-71-blackbird/nasm_A19920072000" }
          ]
        },
        {
          id: "sr-2",
          year: "1966",
          title: "Зачем SR-71 протекал топливом на взлётной полосе",
          lead: "Лужа керосина под самым секретным самолётом мира — не брак, а точный расчёт!",
          text: "При нагреве на 300 градусов 32-метровый корпус SR-71 удлиняется примерно на 25–30 сантиметров! Если бы панели баков состыковали вплотную на земле, в небе самолёт бы разорвало от теплового расширения. Поэтому на стоянке оставляли зазоры: спецтопливо JP-7 капало на бетон, пока самолёт не взлетал, не дозаправлялся в воздухе и не нагревался до герметизации швов!",
          facts: [
            { label: "Топливо JP-7 (высокая темп. вспышки)", value: "спичкой не поджечь", sourceTitle: "NASA · SR-71 Fact Sheet", sourceUrl: "https://www.nasa.gov/reference/sr-71-blackbird/" }
          ]
        },
        {
          id: "sr-3",
          year: "1964–1977",
          title: "Ответ ОКБ Микояна: стальной МиГ-25 и абсолютный рекорд высоты",
          lead: "Когда разведка США впервые увидела МиГ-25, в Пентагоне решили, что это сверхманевренный истребитель.",
          text: "ОКБ Микояна и Гуревича пошло гениально практичным путём: вместо сверхдорогого титана 80% планера сварили из жаропрочной никелевой стали! Два гигантских двигателя Р15Б-300 разгоняли машину до 3000 км/ч, а специальный Е-266М (на базе МиГ-25) 31 августа 1977 года с лётчиком Александром Федотовым поднялся на 37 650 метров — этот мировой рекорд высоты для реактивных самолётов не побит до сих пор!",
          facts: [
            { label: "Абсолютный рекорд высоты (Федотов, 1977)", value: "37 650 м", sourceTitle: "FAI · World Altitude Record", sourceUrl: "https://www.fai.org/records" }
          ]
        }
      ],
      myths: [
        {
          id: "sr-myth-1",
          statement: "SR-71 тек топливом на аэродроме из-за некачественной сборки и износа уплотнителей.",
          isFact: false,
          verdictLabel: "Миф",
          explanation: "Зазоры между титановыми панелями были заложены конструкторами намеренно, чтобы корпус мог расширяться на десятки сантиметров при нагреве свыше 300 °C на скорости 3 Маха.",
          sourceTitle: "NASA · SR-71 Blackbird",
          sourceUrl: "https://www.nasa.gov/reference/sr-71-blackbird/"
        },
        {
          id: "sr-myth-2",
          statement: "Абсолютный рекорд высоты полёта для самолёта с реактивными двигателями (37 650 м) принадлежит советскому МиГ-25 (Е-266М).",
          isFact: true,
          verdictLabel: "Факт",
          explanation: "31 августа 1977 года лётчик-испытатель Александр Федотов на модифицированном МиГ-25 (Е-266М) достиг высоты 37 650 м — рекорд FAI держится до сих пор.",
          sourceTitle: "Encyclopædia Britannica · MiG-25",
          sourceUrl: "https://www.britannica.com/technology/MiG-25"
        },
        {
          id: "sr-myth-3",
          statement: "МиГ-25 целиком сделан из титана, как и американский SR-71.",
          isFact: false,
          verdictLabel: "Миф",
          explanation: "Около 80% конструкции МиГ-25 выполнено из сварной жаропрочной нержавеющей стали, и лишь около 8% — из титана в самых горячих зонах.",
          sourceTitle: "Encyclopædia Britannica · MiG-25",
          sourceUrl: "https://www.britannica.com/technology/MiG-25"
        }
      ],
      practice: {
        title: "Сравните тепловой барьер и обтекание на больших скоростях",
        description: "Проверьте в тепловом рентгене, на каком числе Маха алюминий теряет прочность, а затем загляните в послойный рентген SR-71 и МиГ-25.",
        steps: [
          "Передвигайте ползунок скорости от 1,0 до 3,2 Маха и отметьте, когда температура носа превысит +150 °C (предел алюминия).",
          "Сравните удлинение фюзеляжа SR-71 при 1 Махе и при 3,2 Маха.",
          "Откройте «Послойный рентген» для SR-71 и МиГ-25 и сравните их воздухозаборники."
        ],
        actions: [
          { label: "Испытать профиль в Трубе", screen: "lab" },
          { label: "Открыть 3D-Конструктор", screen: "builder" }
        ]
      },
      quiz: [
        {
          id: "q-sr-1",
          question: "Почему SR-71 на стоянке оставлял капли топлива на бетоне?",
          options: [
            "В панелях баков оставляли тепловые зазоры на расширение при нагреве до +316 °C",
            "Топливо сливали перед каждым полётом для облегчения самолёта",
            "У самолёта не было крышек топливных баков"
          ],
          correctIndex: 0,
          explanation: "На скорости 3,2 Маха титановый корпус расширяется и закрывает зазоры — герметичность достигается прямо в полёте."
        },
        {
          id: "q-sr-2",
          question: "Из какого основного металла сварен планер советского перехватчика МиГ-25?",
          options: ["Из дерева и фанеры", "Из жаропрочной нержавеющей стали (~80%)", "Из чистого алюминия"],
          correctIndex: 1,
          explanation: "Жаропрочная сталь выдерживала +300 °C и была намного дешевле и технологичнее титана в массовом производстве."
        },
        {
          id: "q-sr-3",
          question: "Какой абсолютный рекорд высоты установил Александр Федотов на Е-266М (МиГ-25) в 1977 году?",
          options: ["12 500 м", "21 000 м", "37 650 м"],
          correctIndex: 2,
          explanation: "37 650 метров — абсолютный мировой рекорд высоты для самолётов с воздушно-реактивными двигателями."
        }
      ],
      sources: [
        { title: "NASA Armstrong · SR-71 Blackbird Reference", kind: "archive", hostLabel: "nasa.gov", url: "https://www.nasa.gov/reference/sr-71-blackbird/", note: "Официальные данные, фото и отчёты NASA по полётам SR-71" },
        { title: "Smithsonian NASM · Lockheed SR-71 Blackbird", kind: "museum", hostLabel: "airandspace.si.edu", url: "https://airandspace.si.edu/collection-objects/lockheed-sr-71-blackbird/nasm_A19920072000", note: "Музейная карточка и конструкция титанового планера" },
        { title: "Encyclopædia Britannica · MiG-25", kind: "encyclopedia", hostLabel: "britannica.com", url: "https://www.britannica.com/technology/MiG-25", note: "История создания, стальной планер и рекорды МиГ-25" },
        { title: "Телеканал «Звезда» · Официальный портал («Не факт!», «Военная приёмка»)", kind: "official", hostLabel: "tvzvezda.ru", url: "https://tvzvezda.ru/", note: "Официальный сайт телеканала для легального просмотра документальных выпусков об авиации" }
      ]
    },
    {
      id: "x15-buran",
      order: 6,
      title: "Крылья на границе космоса: NASA X-15 и автопосадка «Бурана»",
      subtitle: "Ракетоплан на 7274 км/ч и первый в мире космический корабль, севший сам в штормовой ветер",
      era: "1959–1988",
      grades: [6, 7, 8, 9],
      xrayId: "tu144",
      photos: [
        { src: "assets/photos/archive/x15-nasa.webp", caption: "Гиперзвуковой ракетоплан NASA X-15 в полёте (рекорд 7274 км/ч)", credit: "NASA Dryden · Общественное достояние" },
        { src: "assets/photos/archive/buran.webp", caption: "Кабина управления орбитального корабля «Буран»", credit: "Wikimedia Commons · CC BY-SA 3.0" }
      ],
      curriculumLessons: ["6-19", "7-18", "8-13", "9-12"],
      summary: "Как посадить 80-тонный космический корабль на полосу БЕЗ двигателей и БЕЗ пилота в кабине? Американский NASA X-15 проложил дорогу к гиперзвуку (Mach 6,7), а советский «Буран» 15 ноября 1988 года совершил идеальную беспилотную посадку при боковом ветре 17 м/с.",
      simulator: {
        kind: "reentry-glide",
        title: "Посадка орбитального планера «Буран» без двигателей на Байконур",
        note: "Управляйте углом планирования и раскрытием тормозного щитка на киле: слишком полого — недолёт до полосы, слишком круто — перелёт или жёсткое касание."
      },
      specs: {
        caption: "Крылатые космические аппараты США и СССР",
        headers: ["Параметр", "North American X-15 (NASA)", "Орбитальный корабль «Буран» (СССР)"],
        rows: [
          ["Историческая дата", "1959–1968 (199 полётов)", "15 ноября 1988 (2 витка вокруг Земли)"],
          ["Макс. скорость", "7274 км/ч (M = 6,7 — мировой рекорд)", "27 000 км/ч (вход в атмосферу M = 25)"],
          ["Макс. высота", "107,96 км (линия Кармана)", "250 км (околоземная орбита)"],
          ["Посадочная схема", "Планирование без тяги на соляное озеро", "Полностью автоматическое планирование без тяги"],
          ["Главная защита от жара", "Никелевый сплав Инконель-X (+650 °C)", "38 600 керамических плиток (до +1600 °C)"]
        ]
      },
      chapters: [
        {
          id: "xb-1",
          year: "1967",
          title: "NASA X-15: когда самолёт становится космическим кораблём",
          lead: "Сброс с крыла B-52, 80 секунд ракетного двигателя и полёт выше 100 километров.",
          text: "Ракетоплан NASA X-15 установил абсолютный рекорд скорости для пилотируемых крылатых аппаратов — 7274 км/ч (Mach 6,72). В разрежённом воздухе выше 50 км обычные рули уже не работают — поэтому X-15 получил маленькие газовые сопла на носу и законцовках крыла, а возвращался на высохшее озеро Эдвардс как тяжёлый сверхзвуковой планер!",
          facts: [
            { label: "Рекорд скорости X-15 (Пит Найт, 1967)", value: "7274 км/ч (M = 6,7)", sourceTitle: "NASA · X-15 Hypersonic Research", sourceUrl: "https://www.nasa.gov/reference/x-15/" }
          ]
        },
        {
          id: "xb-2",
          year: "1988",
          title: "15 ноября 1988: маневр «Бурана», от которого замер весь ЦУП",
          lead: "За несколько минут до касания компьютер сам отменил план и развернул корабль в другую сторону!",
          text: "15 ноября 1988 года советский «Буран» вошёл в атмосферу без единого человека на борту. Из-за сильного бокового ветра (17 м/с) и облачности бортовая ЭВМ Бисер-4 в реальном времени пересчитала аэродинамику планера и совершила неожиданный для инженеров вираж с заходом на полосу Байконура с противоположной стороны — чтобы идеально погасить лишнюю энергию. Корабль коснулся бетона с отклонением всего 3 метра от оси!",
          facts: [
            { label: "Отклонение от оси полосы на автопосадке", value: "3 метра", sourceTitle: "Encyclopædia Britannica · Buran", sourceUrl: "https://www.britannica.com/topic/Buran" }
          ]
        }
      ],
      myths: [
        {
          id: "xb-myth-1",
          statement: "«Буран» садился на аэродром Байконура с помощью реактивных двигателей, как обычный лайнер.",
          isFact: false,
          verdictLabel: "Миф",
          explanation: "На орбитальном образце «Бурана» воздушно-реактивных двигателей не было — он совершил всю посадку в режиме планирования без тяги, используя только аэродинамическое качество крыла и расщепляющийся тормозной руль направления.",
          sourceTitle: "Encyclopædia Britannica · Buran",
          sourceUrl: "https://www.britannica.com/topic/Buran"
        },
        {
          id: "xb-myth-2",
          statement: "Пилоты NASA X-15 получали крылья астронавтов, потому что поднимались выше границы космоса.",
          isFact: true,
          verdictLabel: "Факт",
          explanation: "Джозеф Уокер в 1963 году дважды поднял X-15 выше 100 км (до 107,96 км), а восемь пилотов программы преодолели отметку 80 км и были удостоены статуса астронавтов.",
          sourceTitle: "NASA · X-15 Reference",
          sourceUrl: "https://www.nasa.gov/reference/x-15/"
        },
        {
          id: "xb-myth-3",
          statement: "«Буран» был точной копией американского Space Shuttle и мог садиться только с пилотом.",
          isFact: false,
          verdictLabel: "Миф",
          explanation: "Внешнее сходство продиктовано законами гиперзвуковой аэродинамики, но «Буран» выводился отдельной ракетой «Энергия» (не нёс маршевых двигателей в хвосте) и впервые в истории выполнил посадку полностью в автоматическом беспилотном режиме.",
          sourceTitle: "Encyclopædia Britannica · Buran",
          sourceUrl: "https://www.britannica.com/topic/Buran"
        }
      ],
      practice: {
        title: "Рассчитайте посадку планера без двигателя",
        description: "Космический корабль на посадке подчиняется той же формуле качества K = L/D, что и школьный планер!",
        steps: [
          "В симуляторе захода «Бурана» подберите раскрытие тормозного щитка, чтобы сесть точно в зелёную зону посадки полосы «Юбилейный».",
          "Перейдите в «Спаси борт!» и попробуйте посадить без двигателей настоящий лайнер («Планёр Гимли» или «Гудзон»)."
        ],
        actions: [
          { label: "Запустить на Полигоне 86", screen: "uch-dere" },
          { label: "Открыть аэротрубу", screen: "lab" }
        ]
      },
      quiz: [
        {
          id: "q-xb-1",
          question: "Как «Буран» регулировал скорость и дальность на финальном участке посадки без двигателей?",
          options: [
            "Включал ракетные ускорители",
            "Использовал планирование, вираж и расщепляющийся тормозной щиток на киле",
            "Сбрасывал крылья перед посадкой"
          ],
          correctIndex: 1,
          explanation: "Как и любой планер без тяги, «Буран» управлял энергией за счёт траектории (S-виража) и аэродинамического тормоза."
        },
        {
          id: "q-xb-2",
          question: "Почему NASA X-15 в верхних слоях атмосферы использовал газовые сопла вместо обычных рулей?",
          options: [
            "На высоте 80–100 км воздух слишком разрежён — аэродинамические рули не создают силы",
            "Рули отключали ради экономии батареи",
            "У X-15 не было хвостового оперения"
          ],
          correctIndex: 0,
          explanation: "Аэродинамическая сила пропорциональна плотности воздуха ρ; на границе космоса ρ почти равно нулю."
        },
        {
          id: "q-xb-3",
          question: "Что делает посадку «Бурана» 15 ноября 1988 года уникальной в истории космонавтики?",
          options: [
            "Первая в мире полностью автоматическая беспилотная посадка орбитального самолёта",
            "Первый полёт на Луну",
            "Самый медленный взлёт"
          ],
          correctIndex: 0,
          explanation: "Компьютер самостоятельно выдержал весь спуск с орбиты и посадил корабль с точностью 3 метра при порывах ветра 17 м/с."
        }
      ],
      sources: [
        { title: "NASA Armstrong · X-15 Hypersonic Research Program", kind: "archive", hostLabel: "nasa.gov", url: "https://www.nasa.gov/reference/x-15/", note: "Официальные полётные отчёты и архив NASA по X-15" },
        { title: "Encyclopædia Britannica · Buran", kind: "encyclopedia", hostLabel: "britannica.com", url: "https://www.britannica.com/topic/Buran", note: "Технические данные и хроника полёта «Бурана» 15.11.1988" },
        { title: "Smithsonian NASM · North American X-15", kind: "museum", hostLabel: "airandspace.si.edu", url: "https://airandspace.si.edu/collection-objects/north-american-x-15/nasm_A19690360000", note: "Экспонат и конструкция гиперзвукового планера" }
      ]
    }
  ];

  function storiesForLesson(lessonOrId) {
    const id = typeof lessonOrId === "string" ? lessonOrId : lessonOrId && lessonOrId.id;
    if (!id) return [];
    return STORIES.filter((story) => Array.isArray(story.curriculumLessons) && story.curriculumLessons.includes(id));
  }

  root.VZ.storiesData = STORIES;
  root.VZ.storiesCore = {
    groundEffectFactor,
    ekranoplanAero,
    supersonicMetrics,
    wingStructureMass,
    scaleComparison,
    storiesForLesson,
    WING_FRAME_MATERIALS,
    WING_SKIN_MATERIALS
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
