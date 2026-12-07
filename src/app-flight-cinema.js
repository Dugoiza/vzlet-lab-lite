/* ============================================================
   ВЗЛЁТ LAB · ИСТОРИЯ ПОЛЁТА С ИКАРА И ВОЗРАСТНЫЕ МУЛЬТФИЛЬМЫ (5–9 КЛ.)
   1) Полная хронология мечты и науки о полёте: от мифа о Дедале и Икаре,
      чертежей Леонардо да Винчи и шара Монгольфье до Можайского,
      Лилиенталя, братьев Райт, Сикорского, реактивной эры и космоса.
   2) Генератор сюжетных и инженерных анимационных фильмов для уроков:
      5 класс — тёплый сюжетный мультфильм с героями и наглядной физикой;
      6–7 классы — кинематический разрез узлов, нервюр, рычагов и проекций;
      8–9 классы — инженерная аэротермодинамика, поля давлений, скачки Маха
      + фотореалистичные 3D-фильмы, отрендеренные в Blender 5.0 Cycles GPU.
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

  /* ==========================================================
     1. ХРОНОЛОГИЯ «ОТ ИКАРА ДО ГИПЕРЗВУКА» (7 ЭПОХ ПО ШАГАМ)
     ========================================================== */
  const EPOCHS = [
    {
      id: "icarus",
      order: 1,
      era: "Античность · ок. VIII в. до н. э.",
      short: "Миф об Икаре",
      title: "Дедал и Икар: красивая легенда против реальной физики неба",
      gradeTag: "5–9 класс · С чего началась мечта",
      photo: "assets/photos/archive/icarus-flight.webp",
      photoCaption: "Якоб Петер Гови (по эскизу Рубенса). «Падение Икара», 1636 г. · Музей Прадо (Общественное достояние)",
      blenderVideo: "assets/lessons/blender-icarus.mp4",
      blenderPoster: "assets/photos/blender/blender-icarus.webp",
      blenderCaption: "3D-сцена Blender 5.0 Cycles: взмах перьевых крыльев над Эгейским морем и ледяные кристаллы на большой высоте",
      lead: "Древнегреческий миф рассказывает, что мастер Дедал склеил крылья из перьев и пчелиного воска, а его сын Икар взлетел слишком близко к Солнцу, воск растаял, и юноша упал в море. Но что говорит настоящая физика атмосферы?",
      storySteps: [
        "У берега Крита тепло (+24 °C) и плотный воздух (1,225 кг/м³) — широкому крылу легко опираться о поток.",
        "С каждым километром подъёма вверх воздух в тропосфере НЕ нагревается от Солнца, а ОСТЫВАЕТ на 6,5 °C!",
        "На высоте 5 км уже трещит мороз −8 °C и не хватает кислорода, а на 9 км (эшелон лайнеров) — ледяные −35…−50 °C!",
        "Пчелиный воск плавится при +62 °C: высоко в небе он бы не растаял, а замёрз и стал хрупким как стекло, а разреженный воздух перестал бы держать взмахи!"
      ],
      simKind: "icarus-alt",
      sliderLabel: "Высота полёта Икара над морем",
      sliderMin: 0, sliderMax: 10, sliderStep: 0.2, sliderDefault: 0.5, sliderUnit: "км",
      linkedLessons: ["5-15", "5-17", "7-19", "8-18"],
      nextAction: { label: "Оценить подъёмную силу в аэротрубе", screen: "lab" }
    },
    {
      id: "davinci",
      order: 2,
      era: "1485–1490 · Эпоха Возрождения",
      short: "Леонардо да Винчи",
      title: "Леонардо да Винчи: первый инженерный чертёж крыла и воздушного винта",
      gradeTag: "5–7 класс · Механика и удельная мощность",
      photo: "assets/photos/archive/davinci-ornithopter.webp",
      photoCaption: "Леонардо да Винчи. Чертёж махолёта (орнитоптера), ок. 1488 г. · Парижский манускрипт B",
      blenderVideo: "assets/lessons/blender-davinci.mp4",
      blenderPoster: "assets/photos/blender/blender-davinci.webp",
      blenderCaption: "3D-реконструкция Blender 5.0 Cycles: вращение льняного воздушного винта Леонардо («геликоптера»)",
      lead: "Леонардо первым перестал гадать и начал изучать анатомию крыла птиц, центр тяжести и сопротивление воздуха. Он начертил махолёт с рычагами, пирамидальный парашют и спиральный «воздушный винт» — прадедушку вертолёта!",
      storySteps: [
        "Крыло да Винчи уже имело деревянный лонжерон, гибкие нервюры и обтяжку из накрахмаленной тафты.",
        "Почему же махолёт не взлетел? Всё дело в удельной мощности мышц человека!",
        "Тренированный спортсмен выдаёт длительно около 250–350 Вт, а чтобы поднять аппарат с пилотом массой 95 кг, нужно минимум 1800–2500 Вт!",
        "Чловечеству не хватало лёгкого двигателя — но сама геометрия крыла и винта Леонардо опередила время на 400 лет."
      ],
      simKind: "davinci-power",
      sliderLabel: "Мощность привода на валу крыльев / винта",
      sliderMin: 150, sliderMax: 3000, sliderStep: 50, sliderDefault: 320, sliderUnit: "Вт",
      linkedLessons: ["5-02", "6-03", "7-12", "8-14"],
      nextAction: { label: "Открыть 3D-разрез моторов", mode: "engines" }
    },
    {
      id: "montgolfier",
      order: 3,
      era: "21 ноября 1783 · Франция",
      short: "Шар Монгольфье",
      title: "Братья Монгольфье: человек впервые отрывается от Земли!",
      gradeTag: "5–7 класс · Закон Архимеда в воздухе",
      photo: "assets/photos/archive/montgolfier-1783.webp",
      photoCaption: "Воздушный шар братьев Жозефа и Этьена Монгольфье, Париж, 1783 г. (Общественное достояние)",
      blenderVideo: "assets/lessons/blender-montgolfier.mp4",
      blenderPoster: "assets/photos/blender/blender-montgolfier.webp",
      blenderCaption: "3D-разрез Blender 5.0 Cycles: конвекция горячего воздуха внутри купола монгольфьера",
      lead: "До появления самолётов люди покорили небо с помощью физики плавания тел! Бумажные фабриканты братья Монгольфье заметили, что нагретый воздух легче холодного, и построили 22-метровый купол из холста и бумаги.",
      storySteps: [
        "При нагревании воздух расширяется, часть его выходит снизу купола, и плотность внутри оболочки падает.",
        "Окружающий холодный воздух выталкивает шар вверх с силой Архимеда: Fa = (ρ_снаружи − ρ_внутри) · g · V.",
        "21 ноября 1783 года Пилатр де Розье и маркиз д’Арланд за 25 минут пролетели 9 км над крышами Парижа!",
        "Главный минус аэростата: он плывёт туда, куда дует ветер. Чтобы лететь ПРОТИВ ветра, нужно крыло и скорость."
      ],
      simKind: "montgolfier-buoyancy",
      sliderLabel: "Температура воздуха внутри купола (объём 2200 м³)",
      sliderMin: 20, sliderMax: 125, sliderStep: 5, sliderDefault: 85, sliderUnit: "°C",
      linkedLessons: ["5-17", "6-12", "7-18"],
      nextAction: { label: "Сравнить баланс масс в Конструкторе", screen: "builder" }
    },
    {
      id: "gliders-19c",
      order: 4,
      era: "1853–1896 · Россия, Англия, Германия",
      short: "Можайский и Лилиенталь",
      title: "Рождение изогнутого профиля: Кейли, Можайский и 2000 полётов Лилиенталя",
      gradeTag: "6–8 класс · Профиль крыла и планирование",
      photo: "assets/photos/archive/lilienthal-1895.webp",
      photoCaption: "Отто Лилиенталь в полёте на балансирном планере с искусственного холма, 1895 г. · Библиотека Конгресса США",
      extraPhoto: "assets/photos/archive/mozhaysky-1882.webp",
      extraCaption: "Привилегия (патент) капитана 1-го ранга А. Ф. Можайского на «воздухолетательный снаряд», 1881 г.",
      blenderVideo: "assets/lessons/blender-wing7.mp4",
      blenderPoster: "assets/photos/blender/blender-wing7.webp",
      blenderCaption: "3D-разрез крыла в Blender 5.0 Cycles: нервюры, силовой лонжерон и линии обтекания",
      lead: "Джордж Кейли разделил функции крыла (подъёмная сила) и винта (тяга). В 1882 году в Красном Селе Александр Можайский испытал полноразмерный паровой моноплан с тремя винтами, а немецкий инженер Отто Лилиенталь совершил свыше 2000 полётов на планерах и доказал преимущество выпуклого профиля!",
      storySteps: [
        "Кейли и Можайский отказались от машущих крыльев: неподвижное крыло держит вес, а воздушные винты тянут вперёд.",
        "Паровые машины Можайского были ещё слишком тяжелы для устойчивого полёта, но компоновка фюзеляжа, крыла, оперения и шасси уже стала самолётной!",
        "Отто Лилиенталь насыпал под Берлином 15-метровый холм и измерял подъёмную силу разных крыльев.",
        "Его открытие: плавно изогнутый дугообразный профиль создаёт в 2–2,5 раза больше подъёмной силы, чем плоская доска!"
      ],
      simKind: "lilienthal-camber",
      sliderLabel: "Вогнутость (кривизна) профиля планера",
      sliderMin: 0, sliderMax: 9, sliderStep: 0.5, sliderDefault: 5.5, sliderUnit: "% хорды",
      linkedLessons: ["6-15", "7-14", "8-11"],
      nextAction: { label: "Сравнить профили в аэротрубе", screen: "lab" }
    },
    {
      id: "wright-sikorsky",
      order: 5,
      era: "1903–1913 · Китти-Хоук и Санкт-Петербург",
      short: "Райт и Сикорский",
      title: "Братья Райт (1903) и «Илья Муромец» Игоря Сикорского (1913): управление и гиганты",
      gradeTag: "6–9 класс · Три оси управления и многомоторность",
      photo: "assets/photos/archive/wright-1903.webp",
      photoCaption: "17 декабря 1903 г.: первый управляемый моторный полёт братьев Орвилла и Уилбера Райт (36,5 м за 12 с)",
      extraPhoto: "assets/photos/archive/sikorsky-muromets.webp",
      extraCaption: "Четырёхмоторный гигант Игоря Сикорского «Илья Муромец» (Российская империя, 1913–1914 гг.)",
      blenderVideo: "assets/lessons/blender-wing7.mp4",
      blenderPoster: "assets/photos/blender/blender-wing7.webp",
      blenderCaption: "Работа элерона и силового каркаса консоли при управлении по крену (Blender 5.0 Cycles)",
      lead: "Братья Райт построили собственную аэродинамическую трубу и решили главную загадку авиации — полное управление по ТРЁМ осям (тангаж, крен, рыскание). А всего через 10 лет в Петербурге 24-летний Игорь Сикорский поднял в небо четырёхмоторный лайнер «Илья Муромец» с тёплым салоном и освещением!",
      storySteps: [
        "До Райтов планеры умели взлетать, но опрокидывались от первого порыва ветра.",
        "Братья Райт связали перекашивание крыла (крен) с поворотом руля направления (рыскание) и поставили алюминиевый мотор на 12 л.с.",
        "В 1913 году Игорь Сикорский опроверг миф, что «тяжёлые самолёты больше 1 тонны летать не могут»: его «Илья Муромец» весил 4,6 тонны и нёс 16 человек!",
        "Четыре двигателя на крыле впервые дали пассажирам безопасность: при отказе одного мотора полёт спокойно продолжался."
      ],
      simKind: "wright-3axis",
      sliderLabel: "Отклонение управления по крену (перекос крыла / элероны)",
      sliderMin: -20, sliderMax: 20, sliderStep: 1, sliderDefault: 12, sliderUnit: "°",
      linkedLessons: ["6-20", "7-21", "8-22"],
      nextAction: { label: "Открыть 3D-разбор эпох 1903–2025", screen: "aircraft" }
    },
    {
      id: "jet-era",
      order: 6,
      era: "1928–1975 · От монопланов к турбореактивным лайнерам",
      short: "Реактивная эра и ТРДД",
      title: "Скоростная революция: от По-2 и И-16 к двухконтурным турбореактивным гигантам",
      gradeTag: "7–9 класс · Обтекаемость и цикл Брейтона",
      photo: "assets/photos/archive/eng-cfm56-cutaway.webp",
      photoCaption: "Разрез современного двухконтурного турбореактивного двигателя ТРДД",
      blenderVideo: "assets/lessons/blender-turbofan8.mp4",
      blenderPoster: "assets/photos/blender/blender-turbofan8.webp",
      blenderCaption: "3D-разрез работающего двухконтурного двигателя ТРДД в Blender 5.0 Cycles",
      lead: "В 1930-е годы Николай Поликарпов на И-16 убрал расчалки и спрятал шасси внутрь крыла, подняв скорость до 460 км/ч. Но близко к скорости звука воздушный винт теряет КПД из-за волнового кризиса на концах лопастей — и на смену поршням пришла газовая турбина!",
      storySteps: [
        "Уборка шасси и переход от биплана к гладкому алюминиевому моноплану снизили лобовое сопротивление вдвое.",
        "На скорости выше 750 км/ч кончики лопастей винта упираются в звуковой барьер.",
        "Турбореактивный двигатель сжимает воздух осевым компрессором, сжигает керосин в кольцевой камере и разгоняет реактивную струю.",
        "Двухконтурные двигатели (ТРДД, как отечественный ПД-14) добавили большой внешний вентилятор — снизив расход топлива и шум вдвое!"
      ],
      simKind: "jet-bypass",
      sliderLabel: "Степень двухконтурности ТРДД (m = внешний / внутренний поток)",
      sliderMin: 0, sliderMax: 11, sliderStep: 0.5, sliderDefault: 8.5, sliderUnit: "",
      linkedLessons: ["7-25", "8-24", "9-19"],
      nextAction: { label: "Испытать двигатели в 3D-разрезе", mode: "engines" }
    },
    {
      id: "supersonic-space",
      order: 7,
      era: "1964–2026 · Сверхзвук, гиганты и космос",
      short: "Сверхзвук, «Мрия» и космос",
      title: "Ту-144, SR-71, МиГ-25, «Каспийский монстр», «Мрия», «Буран» и авиация XXI века",
      gradeTag: "8–9 класс · Волновой кризис, титан и композиты",
      photo: "assets/photos/archive/tu144-nasa.webp",
      photoCaption: "Сверхзвуковая летающая лаборатория Ту-144ЛЛ (совместная программа России и NASA, 1997 г.)",
      extraPhoto: "assets/photos/archive/an225-mriya.webp",
      extraCaption: "Шестидвигательный Ан-225 «Мрия» с орбитальным кораблём «Буран» на спине (1989 г.)",
      blenderVideo: "assets/lessons/blender-supersonic9.mp4",
      blenderPoster: "assets/photos/blender/blender-supersonic9.webp",
      blenderCaption: "3D-сцена Blender 5.0 Cycles: конус Маха, нагрев титана +316 °C и «алмазы Маха» на M = 3,0",
      lead: "Человечество преодолело звуковой и тепловой барьеры: Ту-144 и Concorde возили пассажиров на 2 Махах, стальной МиГ-25 поднялся на 37 650 м, титановый SR-71 летел быстрее пули (3529 км/ч), экраноплан Алексеева парил в 3 метрах над Каспием, а «Буран» автоматически сел из космоса без двигателей!",
      storySteps: [
        "За скоростью звука (M > 1) воздух сжимается в ударную волну — спасают стреловидное крыло внутри конуса Маха и сопло Лаваля.",
        "На 3 Махах трение и сжатие воздуха раскаляют нос до +300 °C: алюминий слабеет, в дело вступают титан (SR-71) и сварная нержавейка (МиГ-25).",
        "В XXI веке композитное «чёрное крыло» большого удлинения (МС-21), двигатели ПД-14 и беспилотники объединяют высокую аэродинамику и цифровое управление.",
        "И те же самые законы Ньютона, Бернулли и центровки работают в твоём собственном планере в мастерской ВЗЛЁТ LAB!"
      ],
      simKind: "mach-cone",
      sliderLabel: "Число Маха полёта (отношение к скорости звука)",
      sliderMin: 0.6, sliderMax: 3.2, sliderStep: 0.05, sliderDefault: 2.2, sliderUnit: "М",
      linkedLessons: ["8-28", "9-22", "9-30"],
      nextAction: { label: "Рассмотреть узлы самолётов", mode: "xray" }
    }
  ];

  /* ==========================================================
     2. ФИЗИЧЕСКИЙ РАСЧЁТ ДЛЯ СЦЕН ХРОНОЛОГИИ
     ========================================================== */
  function computeEpochMetrics(epochId, val) {
    if (epochId === "icarus") {
      const h = Number(val);
      const tempC = 24 - 6.5 * h;
      const rho = 1.225 * Math.pow(Math.max(0.2, (288.15 - 6.5 * h) / 288.15), 4.256);
      const liftRatio = Math.round((rho / 1.225) * 100);
      const stateText = h < 2.2
        ? "Тёплый плотный воздух у моря: крылья опираются уверенно, воск мягкий и прочный."
        : h < 5.2
          ? "Холодает ниже нуля! Дышать труднее, подъёмная сила каждого взмаха упала на треть."
          : "Ледяная стратосферная стужа! Воск НЕ тает (+62 °C), а трескается от мороза, воздух слишком разрежен!";
      return {
        kpis: [
          ["Высота", h.toFixed(1) + " км"],
          ["Температура воздуха", (tempC >= 0 ? "+" : "") + Math.round(tempC) + " °C"],
          ["Плотность воздуха ρ", rho.toFixed(2) + " кг/м³"],
          ["Опора крыла", liftRatio + " % от уровня моря"]
        ],
        verdict: stateText,
        danger: h >= 5.0
      };
    }
    if (epochId === "davinci") {
      const pW = Number(val);
      const neededW = 1950;
      const ratio = pW / neededW;
      const climbMs = (pW * 0.68) / (92 * 9.81) - 1.35;
      return {
        kpis: [
          ["Мощность привода", Math.round(pW) + " Вт"],
          ["Нужно для взлёта (92 кг)", neededW + " Вт"],
          ["Обеспеченность тягой", Math.min(160, Math.round(ratio * 100)) + " %"],
          ["Вертикальная скорость", (climbMs >= 0 ? "+" : "") + climbMs.toFixed(2) + " м/с"]
        ],
        verdict: pW < 500
          ? "Сила мышц человека (~300 Вт): механизм машет крыльями, но взлететь с земли не может."
          : pW < neededW
            ? "Лёгкий мотор первых лет: аппарат подпрыгивает на разбеге, но для набора высоты не хватает запаса."
            : "Удельная мощность авиамотора достигнута — воздушный винт уверенно поднимает аппарат вверх!",
        danger: pW < neededW
      };
    }
    if (epochId === "montgolfier") {
      const tInC = Number(val);
      const vol = 2200;
      const rhoOut = 1.225; // at +15°C
      const rhoIn = 101325 / (287.05 * (tInC + 273.15));
      const liftKg = (rhoOut - rhoIn) * vol;
      const structureAndCrewKg = 680;
      const netKg = liftKg - structureAndCrewKg;
      return {
        kpis: [
          ["Нагрев купола", "+" + Math.round(tInC) + " °C"],
          ["Плотность внутри", rhoIn.toFixed(3) + " кг/м³"],
          ["Подъёмная сила Архимеда", Math.round(liftKg) + " кгс"],
          ["Запас над весом (680 кг)", (netKg >= 0 ? "+" : "") + Math.round(netKg) + " кг"]
        ],
        verdict: netKg <= 0
          ? "Воздух в куполе ещё слишком тяжёлый — подбросьте соломы в жаровню для прогрева выше +75 °C!"
          : "Сила Архимеда превысила вес оболочки и двух воздухоплавателей — шар плавно поднимается над Парижем!",
        danger: netKg <= 0
      };
    }
    if (epochId === "gliders-19c") {
      const camber = Number(val);
      const cl = 0.28 + camber * 0.14 - (camber > 7 ? (camber - 7) * 0.08 : 0);
      const cd = 0.045 + Math.pow(camber * 0.018, 2) + (camber > 6.5 ? 0.025 : 0);
      const ld = cl / cd;
      const distM = Math.round(15 * ld);
      return {
        kpis: [
          ["Кривизна профиля", camber.toFixed(1) + " %"],
          ["Коэффициент подъёма CL", cl.toFixed(2)],
          ["Аэродинамическое качество K", ld.toFixed(1)],
          ["Дальность с холма 15 м", distM + " м"]
        ],
        verdict: camber < 1.5
          ? "Плоская пластина (как старые змеи): слабая подъёмная сила и ранний срыв потока на носке."
          : camber <= 6.5
            ? "Оптимум Отто Лилиенталя! Плавный свод ускоряет поток сверху и несёт планер на сотни метров."
            : "Слишком крутой горб профиля увеличивает вихревое сопротивление позади крыла.",
        danger: camber < 1.5
      };
    }
    if (epochId === "wright-sikorsky") {
      const warpDeg = Number(val);
      const rollRate = warpDeg * 1.45;
      const advYaw = Math.abs(warpDeg) * 0.35;
      return {
        kpis: [
          ["Перекос крыла / элероны", (warpDeg >= 0 ? "+" : "") + warpDeg + "°"],
          ["Скорость крена", rollRate.toFixed(1) + " °/с"],
          ["Компенсация рулём направления", (warpDeg === 0 ? "0°" : (warpDeg > 0 ? "влево " : "вправо ") + advYaw.toFixed(1) + "°")],
          ["Связность 3 осей", "Стабильный координированный вираж"]
        ],
        verdict: warpDeg === 0
          ? "Крылья симметричны — биплан летит строго по прямой над дюнами Китти-Хоук."
          : "Одна консоль увеличила угол атаки, другая уменьшила, а руль направления убрал скольжение — секрет братьев Райт в действии!",
        danger: false
      };
    }
    if (epochId === "jet-era") {
      const m = Number(val);
      const sfc = 0.88 / (1 + m * 0.085);
      const noiseDb = Math.round(118 - m * 2.6);
      const coldShare = m === 0 ? 0 : Math.round((m / (m + 1.4)) * 100);
      return {
        kpis: [
          ["Двухконтурность m", m.toFixed(1)],
          ["Доля тяги вентилятора", coldShare + " %"],
          ["Удельный расход топлива", sfc.toFixed(2) + " кг/(кгс·ч)"],
          ["Шум на взлёте", noiseDb + " дБ"]
        ],
        verdict: m < 1
          ? "Чистый одноконтурный ТРД: узкая раскалённая струя — хорош для сверхзвука, но шумный и прожорливый."
          : "Высокая двухконтурность (ПД-14 / CFM56): огромный вентилятор тихо отбрасывает большую массу воздуха и экономит 40% топлива!",
        danger: false
      };
    }
    // supersonic-space
    const mach = Number(val);
    const speedKmh = Math.round(mach * 1062);
    const muDeg = mach > 1 ? (Math.asin(1 / mach) * 180) / Math.PI : null;
    const tStagC = Math.round((216.65 * (1 + 0.2 * mach * mach)) - 273.15);
    return {
      kpis: [
        ["Число Маха", mach.toFixed(2) + " М (" + speedKmh + " км/ч)"],
        ["Угол конуса Маха μ", muDeg ? muDeg.toFixed(1) + "°" : "Дозвук (нет скачка)"],
        ["Нагрев носа и кромок", (tStagC >= 0 ? "+" : "") + tStagC + " °C"],
        ["Материал конструкции", tStagC > 150 ? "Титан / Сталь ВНС-2" : "Авиационный дюраль / Композит"]
      ],
      verdict: mach < 1
        ? "Дозвуковой полёт: возмущения давления бегут впереди самолёта со скоростью звука."
        : tStagC <= 150
          ? "Сверхзвуковой крейсер (режим Ту-144 и Concorde): крыло спрятано внутри конуса Маха!"
          : "Тепловой барьер (> +150 °C)! Обычный алюминий размягчается — работают титановый SR-71 и стальной МиГ-25!",
      danger: tStagC > 150
    };
  }

  /* ==========================================================
     3. ИНТЕРАКТИВНЫЙ 60 FPS ХОЛСТ ЭПОХИ
     ========================================================== */
  function drawEpochCanvas(ctx, w, h, epochId, val, tSec) {
    ctx.clearRect(0, 0, w, h);
    if (epochId === "icarus") {
      const altKm = Number(val);
      const cold = Math.min(1, altKm / 9.5);
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, cold > 0.5 ? "#06122c" : "#155293");
      sky.addColorStop(0.65, cold > 0.5 ? "#1b3b6f" : "#56a3d9");
      sky.addColorStop(1, cold > 0.6 ? "#476996" : "#f59e0b");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Sun
      const sunX = w * 0.82, sunY = h * 0.22;
      const sg = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 64);
      sg.addColorStop(0, "#fff7cc");
      sg.addColorStop(0.35, "#fbbf24");
      sg.addColorStop(1, "rgba(251,191,36,0)");
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(sunX, sunY, 64, 0, Math.PI * 2); ctx.fill();

      // Sea at low altitude
      const seaY = h * (0.84 + altKm * 0.04);
      if (seaY < h) {
        ctx.fillStyle = "#0c4a6e";
        ctx.fillRect(0, seaY, w, h - seaY);
        ctx.strokeStyle = "rgba(186,230,253,0.45)";
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 6; i++) {
          const wy = seaY + 6 + i * 7;
          ctx.beginPath();
          ctx.moveTo(0, wy);
          for (let x = 0; x <= w; x += 24) ctx.lineTo(x, wy + Math.sin(x * 0.05 + tSec * 3 + i) * 2.5);
          ctx.stroke();
        }
      }

      // Clouds scrolling below as altitude grows
      ctx.fillStyle = "rgba(255,255,255,0.68)";
      for (let c = 0; c < 4; c++) {
        const cx = ((c * 170 - tSec * 32) % (w + 140) + (w + 140)) % (w + 140) - 70;
        const cy = h * (0.42 + altKm * 0.055) + (c % 2) * 22;
        if (cy < h + 25) {
          ctx.beginPath();
          ctx.ellipse(cx, cy, 48, 16, 0, 0, Math.PI * 2);
          ctx.ellipse(cx + 26, cy - 6, 34, 14, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Ice crystals when high & freezing!
      if (altKm > 3.2) {
        ctx.strokeStyle = "rgba(186,230,253," + Math.min(0.9, (altKm - 3) * 0.16) + ")";
        ctx.lineWidth = 1.4;
        for (let k = 0; k < 14; k++) {
          const ix = ((k * 67 + tSec * 40) % w);
          const iy = ((k * 43 + Math.sin(tSec + k) * 12) % (h * 0.78));
          ctx.beginPath();
          ctx.moveTo(ix - 5, iy); ctx.lineTo(ix + 5, iy);
          ctx.moveTo(ix, iy - 5); ctx.lineTo(ix, iy + 5);
          ctx.stroke();
        }
      }

      // Animated Icarus with articulated feathers!
      const cx = w * 0.44;
      const cy = h * 0.48 + Math.sin(tSec * 3.2) * (10 - cold * 5);
      const flap = Math.sin(tSec * (6.4 - cold * 2.2)) * (0.55 - cold * 0.18);
      ctx.save();
      ctx.translate(cx, cy);
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.scale(side, 1);
        ctx.rotate(flap);
        // Wax spar
        ctx.strokeStyle = altKm > 5 ? "#93c5fd" : "#f59e0b";
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(8, -4); ctx.quadraticCurveTo(48, -24, 96, -8); ctx.stroke();
        // Feathers
        for (let f = 0; f < 10; f++) {
          const fx = 14 + f * 8.2;
          const fy = -8 - Math.sin((f / 9) * Math.PI) * 10;
          ctx.fillStyle = altKm > 5.5 && f > 6 ? "rgba(226,232,240,0.65)" : "#fef3c7";
          ctx.beginPath();
          ctx.ellipse(fx, fy + 16, 4.2, 18 - f * 0.7, 0.22, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      // Body & tunic
      ctx.fillStyle = "#fde68a";
      ctx.beginPath(); ctx.arc(0, -14, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#dc2626";
      ctx.beginPath(); ctx.ellipse(0, 8, 9, 18, 0.15, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      // Thermometer HUD bar on left
      const tempC = Math.round(24 - 6.5 * altKm);
      ctx.fillStyle = "rgba(15,23,42,0.78)";
      ctx.fillRect(14, 14, 210, 52);
      ctx.fillStyle = tempC < 0 ? "#7dd3fc" : "#fde047";
      ctx.font = "700 13px 'JetBrains Mono', monospace";
      ctx.fillText("ВЫСОТА " + altKm.toFixed(1) + " км · T = " + (tempC >= 0 ? "+" : "") + tempC + " °C", 22, 34);
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "12px Inter, sans-serif";
      ctx.fillText(tempC < -20 ? "Мороз и разреженный воздух!" : "Тропосфера: −6,5 °C на каждый км", 22, 54);
      return;
    }

    if (epochId === "davinci") {
      const pW = Number(val);
      const liftOk = pW >= 1950;
      ctx.fillStyle = "#1c1611";
      ctx.fillRect(0, 0, w, h);
      // Parchment grid lines
      ctx.strokeStyle = "rgba(217,185,139,0.14)";
      ctx.lineWidth = 1;
      for (let x = 24; x < w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = 24; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

      const speed = 1.2 + (pW / 600);
      const hoverLift = liftOk ? Math.min(38, (pW - 1950) * 0.03 + Math.sin(tSec * 4) * 5) : 0;
      const cx = w * 0.5, baseY = h * 0.78 - hoverLift;

      // Ground platform shadow
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath(); ctx.ellipse(cx, h * 0.84, 92 - hoverLift * 0.5, 14, 0, 0, Math.PI * 2); ctx.fill();

      // Rotating aerial helix screw
      ctx.save();
      ctx.translate(cx, baseY);
      ctx.fillStyle = "#78350f";
      ctx.fillRect(-52, -8, 104, 14);
      ctx.fillRect(-5, -128, 10, 122);

      const rot = tSec * speed * 2.4;
      ctx.beginPath();
      for (let i = 0; i <= 90; i++) {
        const u = i / 90;
        const ang = u * Math.PI * 3.4 + rot;
        const r = 82 * (1 - u * 0.25);
        const x = Math.cos(ang) * r;
        const y = -18 - u * 102 + Math.sin(ang) * 11;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = "#f5deb3";
      ctx.lineWidth = 14;
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.strokeStyle = "#b45309";
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = liftOk ? "#4ade80" : "#fbbf24";
      ctx.font = "700 13px 'JetBrains Mono', monospace";
      ctx.fillText("МОЩНОСТЬ: " + Math.round(pW) + " Вт · " + (liftOk ? "ОТРЯВ ОТ СТОЛА!" : "НУЖНО ≥ 1950 Вт ДЛЯ ВЗЛЁТА"), 16, 28);
      return;
    }

    if (epochId === "montgolfier") {
      const tC = Number(val);
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, "#1e3a8a");
      sky.addColorStop(1, "#bae6fd");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Paris rooftops silhouette
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(0, h - 26, w, 26);
      for (let x = 10; x < w; x += 42) {
        ctx.fillRect(x, h - 42 - (x % 3) * 8, 30, 24);
      }

      const lift = Math.max(0, (tC - 68) * 1.15);
      const cx = w * 0.5 + Math.sin(tSec * 1.4) * 12;
      const cy = h * 0.58 - lift + Math.sin(tSec * 2.2) * 4;

      ctx.save();
      ctx.translate(cx, cy);
      // Cutaway Royal Blue & Gold Dome
      ctx.fillStyle = "#1d4ed8";
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -36, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Interior warm air cutaway window
      const warmGlow = ctx.createRadialGradient(0, -14, 6, 0, -36, 46);
      warmGlow.addColorStop(0, "rgba(251,146,60," + Math.min(0.95, (tC - 15) / 110) + ")");
      warmGlow.addColorStop(1, "rgba(30,58,138,0.85)");
      ctx.fillStyle = warmGlow;
      ctx.beginPath(); ctx.arc(0, -36, 44, 0, Math.PI * 2); ctx.fill();

      // Rising hot convection particles
      for (let p = 0; p < 14; p++) {
        const u = ((tSec * (0.4 + tC * 0.008) + p / 14) % 1);
        const px = Math.sin(p * 2.1 + u * 5) * 26 * Math.sin(u * Math.PI);
        const py = 12 - u * 84;
        ctx.fillStyle = tC > 70 ? "#fde047" : "#93c5fd";
        ctx.beginPath(); ctx.arc(px, py, 3.2, 0, Math.PI * 2); ctx.fill();
      }

      // Basket + fire
      ctx.fillStyle = "#f97316";
      ctx.beginPath(); ctx.arc(0, 18, 6 + (tC / 28) + Math.sin(tSec * 12) * 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#92400e";
      ctx.fillRect(-16, 28, 32, 18);
      ctx.restore();
      return;
    }

    if (epochId === "gliders-19c") {
      const camber = Number(val);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, w, h);
      // Streamlines over Lilienthal cambered wing section
      const cy = h * 0.52;
      for (let r = -4; r <= 4; r++) {
        if (r === 0) continue;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 10) {
          const nx = (x - w * 0.5) / 110;
          const arch = Math.exp(-nx * nx * 1.9) * (camber * 4.2 + 8) * (r < 0 ? -1.25 : -0.55);
          const y = cy + r * 20 + arch;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = r < 0 ? "#38bdf8" : "#64748b";
        ctx.lineWidth = r === -1 ? 2.2 : 1.3;
        ctx.stroke();
        // Moving air parcel dot
        const px = ((tSec * (r < 0 ? 185 + camber * 14 : 135) + (r + 5) * 60) % w);
        const nx = (px - w * 0.5) / 110;
        const py = cy + r * 20 + Math.exp(-nx * nx * 1.9) * (camber * 4.2 + 8) * (r < 0 ? -1.25 : -0.55);
        ctx.fillStyle = r < 0 ? "#7dd3fc" : "#cbd5e1";
        ctx.beginPath(); ctx.arc(px, py, 3.2, 0, Math.PI * 2); ctx.fill();
      }
      // Draw cambered wing rib
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(w * 0.28, cy + 6);
      ctx.quadraticCurveTo(w * 0.48, cy - camber * 9.5, w * 0.72, cy + 8);
      ctx.stroke();

      // Lift vector arrow
      const liftPx = 22 + camber * 8.5;
      ctx.strokeStyle = "#4ade80";
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(w * 0.48, cy - 4); ctx.lineTo(w * 0.48, cy - 4 - liftPx); ctx.stroke();
      ctx.fillStyle = "#4ade80";
      ctx.font = "700 12px 'JetBrains Mono', monospace";
      ctx.fillText("ПОДЪЁМНАЯ СИЛА Y ↑", w * 0.48 + 10, cy - liftPx * 0.6);
      return;
    }

    if (epochId === "wright-sikorsky") {
      const warp = Number(val);
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, "#1e293b");
      sky.addColorStop(0.7, "#475569");
      sky.addColorStop(0.71, "#d6b887"); // Kitty Hawk sand dunes!
      sky.addColorStop(1, "#b8945e");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Front-view Wright biplane banking smoothly with wing-warping!
      ctx.save();
      ctx.translate(w * 0.5, h * 0.45 + Math.sin(tSec * 2.5) * 4);
      ctx.rotate((warp * Math.PI) / 180 * 0.85);
      ctx.strokeStyle = "#fef3c7";
      ctx.lineWidth = 4;
      // Upper & lower wings
      ctx.beginPath();
      ctx.moveTo(-135, -24 - warp * 0.45); ctx.lineTo(135, -24 + warp * 0.45);
      ctx.moveTo(-135, 18 - warp * 0.45); ctx.lineTo(135, 18 + warp * 0.45);
      ctx.stroke();
      // Struts
      ctx.lineWidth = 2;
      for (const sx of [-105, -52, 0, 52, 105]) {
        ctx.beginPath(); ctx.moveTo(sx, -24); ctx.lineTo(sx, 18); ctx.stroke();
      }
      // Twin counter-rotating propellers!
      for (const px of [-36, 36]) {
        ctx.save();
        ctx.translate(px, -2);
        ctx.rotate(tSec * (px < 0 ? 14 : -14));
        ctx.strokeStyle = "#f97316";
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(18, 0); ctx.stroke();
        ctx.restore();
      }
      // Lift arrows left vs right
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-95, -28); ctx.lineTo(-95, -58 - warp * 1.1);
      ctx.moveTo(95, -28); ctx.lineTo(95, -58 + warp * 1.1);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (epochId === "jet-era") {
      const m = Number(val);
      ctx.fillStyle = "#090f1c";
      ctx.fillRect(0, 0, w, h);
      const cy = h * 0.5;
      const fanR = 26 + m * 4.4;
      // Nacelle cutaway
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 3;
      ctx.strokeRect(w * 0.24, cy - fanR, w * 0.42, fanR * 2);
      // Inner hot core
      ctx.fillStyle = "rgba(249,115,22,0.28)";
      ctx.fillRect(w * 0.34, cy - 20, w * 0.30, 40);
      // Bypass cold airflow streams
      for (let i = 0; i < 16; i++) {
        const px = ((tSec * 220 + i * 38) % (w * 0.78)) + w * 0.1;
        const lane = (i % 2 === 0 ? 1 : -1) * (26 + ((i % 4) / 4) * Math.max(4, fanR - 28));
        ctx.fillStyle = Math.abs(lane) < 22 ? "#fb923c" : "#38bdf8";
        ctx.fillRect(px, cy + lane - 1.5, 16, 3);
      }
      // Spinning fan
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 4;
      const bladeLen = (fanR - 4) * Math.abs(Math.cos(tSec * 12));
      ctx.beginPath(); ctx.moveTo(w * 0.27, cy - bladeLen); ctx.lineTo(w * 0.27, cy + bladeLen); ctx.stroke();
      return;
    }

    // supersonic-space Schlieren shockwave view!
    const mach = Number(val);
    const bg = ctx.createLinearGradient(0, 0, w, 0);
    bg.addColorStop(0, "#050914");
    bg.addColorStop(0.5, "#111c33");
    bg.addColorStop(1, "#070d1b");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const noseX = w * 0.26, cy = h * 0.5;
    if (mach > 1) {
      const mu = Math.asin(1 / mach);
      const dx = w * 0.68;
      const dy = Math.tan(mu) * dx;
      ctx.strokeStyle = mach > 2.3 ? "#fb923c" : "#38bdf8";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(noseX + dx, cy - dy);
      ctx.lineTo(noseX, cy);
      ctx.lineTo(noseX + dx, cy + dy);
      ctx.stroke();
      // Secondary tail shock
      ctx.strokeStyle = "rgba(96,165,250,0.45)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(noseX + 130 + dx * 0.7, cy - dy * 0.7);
      ctx.lineTo(noseX + 130, cy);
      ctx.lineTo(noseX + 130 + dx * 0.7, cy + dy * 0.7);
      ctx.stroke();
    }
    // Supersonic delta fuselage + thermal glow
    ctx.fillStyle = mach > 2.2 ? "#ef4444" : "#cbd5e1";
    ctx.beginPath();
    ctx.moveTo(noseX, cy);
    ctx.lineTo(noseX + 128, cy - 34);
    ctx.lineTo(noseX + 142, cy);
    ctx.lineTo(noseX + 128, cy + 34);
    ctx.closePath();
    ctx.fill();
    // Mach diamonds
    for (let d = 0; d < 5; d++) {
      ctx.fillStyle = d % 2 === 0 ? "#fb923c" : "#60a5fa";
      ctx.beginPath();
      ctx.ellipse(noseX + 154 + d * 20, cy, 8 - d, 5 - d * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* ==========================================================
     4. ВОЗРАСТНЫЕ МУЛЬТФИЛЬМЫ ДЛЯ КАЖДОГО УРОКА 5–9 КЛАССОВ!
     ("для каждого рисуй мультики, чем старше класс — тем круче анимация")
     ========================================================== */
  const TOPIC_CINEMA = {
    parts: {
      blender: "blender-wing7",
      acts5: [
        "Акт 1. Смотри: у птицы и у нашего планера одни и те же главные части — чуткий нос, два крыла и хвост-оперение!",
        "Акт 2. Нос первым встречает ветер, левое и правое крыло держат аппарат в воздухе, как ладони на ветру.",
        "Акт 3. А зачем хвост? Киль и стабилизатор не дают планеру вилять в стороны и кувыркаться — как перья у стрелы!",
        "Акт 4. Посмотри сверху и сбоку: левая и правая половинки строго зеркальны относительно оси фюзеляжа!"
      ],
      acts7: [
        "Акт 1. Переходим под обшивку: самолёт — это иерархия сборочных узлов (фюзеляж, центроплан, консоли, оперение).",
        "Акт 2. Внутри крыла продольную нагрузку на изгиб держит главный лонжерон, а форму профиля задают поперечные нервюры.",
        "Акт 3. Узлы стыкуются через корневые фитинги и шпангоуты, передавая подъёмную силу крыльев на корпус.",
        "Акт 4. Вывод конструктора: каждая деталь имеет своё имя, координату и силовую задачу в общей сборке."
      ],
      acts9: [
        "Акт 1. Полумонококовая силовая схема планера: шпангоуты, стрингеры, двухлонжеронный кессон-бак и работающая обшивка.",
        "Акт 2. Распределение изгибающего момента M(y) вдоль полуразмаха крыла максимально в корневом сечении у центроплана.",
        "Акт 3. Механизация крыла (предкрылки, закрылки Фаулера, элероны, интерцепторы) управляет кривизной профиля и циркуляцией Γ.",
        "Акт 4. Инженерный критерий: минимум массы конструкции при расчётной разрушающей перегрузке n_разр = 1,5 · n_экспл."
      ]
    },
    geometry: {
      blender: "blender-wing7",
      acts5: [
        "Акт 1. Раскинь руки в стороны! Расстояние от кончика левого крыла до кончика правого — это РАЗМАХ!",
        "Акт 2. А ширина крыла от переднего носка до заднего хвостика называется ХОРДОЙ.",
        "Акт 3. У планера альбатроса крылья длинные и узкие — он парит долго-долго почти без потери высоты!",
        "Акт 4. Измерь размах и хорду линейкой: с этих двух чисел начинается настоящий паспорт твоего самолёта!"
      ],
      acts7: [
        "Акт 1. Геометрия крыла в плане: корневая хорда b₀, концевая хорда b_к, полуразмах l/2 и угол стреловидности χ.",
        "Акт 2. Площадь трапециевидной консоли S = (b₀ + b_к)/2 · l — именно на неё опирается подъёмная сила!",
        "Акт 3. Безразмерное удлинение λ = l² / S определяет силу концевых вихрей: больше λ → меньше потерь энергии.",
        "Акт 4. Сравни два крыла равной площади: изменение сужения η = b₀/b_к перераспределяет нагрузку по размаху."
      ],
      acts9: [
        "Акт 1. Распределение циркуляции Прандтля по размаху и индуктивное сопротивление Cx_i = Cy² / (π · λ · e).",
        "Акт 2. Средняя аэродинамическая хорда (САХ) задаёт эталонный отрезок для расчёта продольного момента m_z и фокуса.",
        "Акт 3. На сверхзвуке (M > 1) большое удлинение заменяют малой толщиной c̄ ≈ 3–4% и стреловидностью внутри конуса Маха.",
        "Акт 4. Выбор λ, сужения и стреловидности — точный компромисс между аэродинамическим качеством K и массой лонжерона."
      ]
    },
    drawing: {
      blender: "blender-davinci",
      acts5: [
        "Акт 1. Как показать объёмный самолётик на плоском листе бумаги, чтобы друг смог собрать точно такой же?",
        "Акт 2. Посмотрим на планер с трёх сторон: СПЕРЕДИ, СБОКУ и СВЕРХУ — получаются три чертёжных вида!",
        "Акт 3. Осевая штрихпунктирная линия делит самолёт ровно пополам и сразу выдаёт любую кривизну.",
        "Акт 4. Главное правило чертежа: размер пишем в миллиметрах — даже если уменьшить лист, число остаётся точным!"
      ],
      acts7: [
        "Акт 1. Ортогональное проецирование по ГОСТ ЕСКД: проекционная связь между видом спереди, сверху и слева.",
        "Акт 2. В отличие от перспективного рисунка, ортогональный вид сохраняет истинные длины параллельных рёбер и масштаб.",
        "Акт 3. Выносные и размерные линии с базой от носа фюзеляжа (X = 0) однозначно задают положение крыла и стабилизатора.",
        "Акт 4. Контрольный отрезок 100 мм на шаблоне защищает от ошибки масштабирования принтера при выкройке."
      ],
      acts9: [
        "Акт 1. Конструкторская документация и теоретический чертёж: стапельные сечения, строительная горизонталь фюзеляжа (СГФ) и нервюрные шаблоны.",
        "Акт 2. Назначение баз и допусков симметрии консолей исключает аэродинамическую крутку и паразитный момент крена.",
        "Акт 3. Переход от параметрической 3D CAD-модели к развёрткам 1:1 (DXF/SVG) с учётом толщины листового материала.",
        "Акт 4. Верификация чертежа: другой инженер восстанавливает геометрию узла без единого устного уточнения."
      ]
    },
    assembly: {
      blender: "blender-davinci",
      acts5: [
        "Акт 1. Обычный лист бумаги провисает под собственным весом. Но стоит сделать ровный сгиб — появляется жёсткое ребро!",
        "Акт 2. Сначала раскладываем детали на столе «насухо» без клея и проверяем центральную линию.",
        "Акт 3. Складываем левое и правое крыло вместе: края совпали? Значит, самолёт полетит ровно, без завала на бок!",
        "Акт 4. Капелька клея тоже имеет вес — аккуратный шов делает планер и прочным, и лёгким!"
      ],
      acts7: [
        "Акт 1. Технология стапельной сборки: ровная базовая плита не даёт фюзеляжу и крылу получить «пропеллерный» перекос.",
        "Акт 2. Вырезка нервюр по единому шаблону и сборка на сосновой рейке-лонжероне под прямым углом 90°.",
        "Акт 3. Контроль геометрии методом диагоналей: равенство отрезков от кончика носа и хвоста до обеих законцовок.",
        "Акт 4. Баланс массы после сборки: фактическое взвешивание выявляет массу клеевых швов и обшивки."
      ],
      acts9: [
        "Акт 1. Культура веса в авиастроении: удельная прочность σ_в/ρ дерева, пенополистирола, дюраля Д16Т и углепластика.",
        "Акт 2. Работа замкнутого контура обшивки на кручение (флаттерная жёсткость крыла) и усиление корневых узлов.",
        "Акт 3. Технологический допуск на угол установки крыла и стабилизатора (деградация продольной балансировки при ошибке в 1°).",
        "Акт 4. Предполётный технический осмотр (ОТК): проверка люфтов тяг, соосности оперения и прочности лонжерона."
      ]
    },
    balance: {
      blender: "blender-montgolfier",
      acts5: [
        "Акт 1. Положи линейку на палец ровно посередине — она замерла горизонтально! Это её ТОЧКА РАВНОВЕСИЯ.",
        "Акт 2. Поставим маленькую скрепку на нос планера: вес почти тот же, а точка равновесия сдвинулась вперёд!",
        "Акт 3. Если хвост слишком тяжёлый — самолётик задирает нос вверх, замирает и падает назад («кабрирует»).",
        "Акт 4. Маленький грузик в носу возвращает баланс в «зелёную зону» — и планер летит ровно и далеко!"
      ],
      acts7: [
        "Акт 1. Правило рычага Архимеда: момент силы равен произведению веса груза на плечо M = m · g · x.",
        "Акт 2. Координата центра масс всей модели x_ЦМ = Σ(m_i · x_i) / Σm_i управляется перемещением носового балласта.",
        "Акт 3. Центровку измеряют в процентах средней аэродинамической хорды (% САХ): рабочее окно устойчивости 25–38% САХ.",
        "Акт 4. Перенос груза внутри фюзеляжа не меняет полную массу на весах, но радикально меняет характер полёта!"
      ],
      acts9: [
        "Акт 1. Продольная статическая устойчивость: взаимное положение центра масс x_T и аэродинамического фокуса самолёта x_F.",
        "Акт 2. Запас центровки Δx̄ = (x_T − x_F)/b_САХ < 0 создаёт восстанавливающий пикирующий момент ∂m_z/∂α < 0.",
        "Акт 3. В большой авиации (Ту-144, A330, Boeing 767 «Гимли») выработка и перекачка топлива смещают ЦМ прямо в полёте!",
        "Акт 4. Точный расчёт балласта минимизирует балансировочное отклонение руля высоты и потери на балансировочное сопротивление."
      ]
    },
    flow: {
      blender: "blender-icarus",
      acts5: [
        "Акт 1. Когда ты бежишь в тихий день, в лицо дует ветерок! Для летящего самолётика воздух всегда бежит навстречу!",
        "Акт 2. Изогнутое крылышко плавно наклонено к ветру — этот небольшой наклон называется УГЛОМ АТАКИ.",
        "Акт 3. При малом угле (4–8°) струйки воздуха дружно обнимают крыло сверху и снизу — крыло уверенно держит!",
        "Акт 4. Но если задрать нос слишком круто (20°) — ветер срывается в вихри, как у Икара в разреженном небе, и опора пропадает!"
      ],
      acts7: [
        "Акт 1. Картина линий тока в аэродинамической трубе: хорда профиля образует с вектором скорости потока угол атаки α.",
        "Акт 2. Над выпуклой верхней дужкой струйки сжимаются и ускоряются — по закону Бернулли давление там падает!",
        "Акт 3. Линейный рост коэффициента подъёмной силы CL(α) продолжается вплоть до критического угла атаки α_кр ≈ 14–16°.",
        "Акт 4. За критическим углом пограничный слой отрывается от верхней обшивки — наступает аэродинамический срыв (штопор)."
      ],
      acts9: [
        "Акт 1. Поле скоростей и коэффициента давления Cp = (p − p∞)/(ρV²/2) вокруг несимметричного профиля при росте числа Рейнольдса Re.",
        "Акт 2. Неблагоприятный градиент давления ∂p/∂x > 0 на кормовой части верхней поверхности тормозит пограничный слой до отрыва.",
        "Акт 3. Автоматические предкрылки (Ан-2) и вихрегенераторы подают энергию в погранслой, отодвигая α_кр до 24–28°.",
        "Акт 4. Анализ поляры Лилиенталя CL(CD) определяет угол максимального аэродинамического качества K_max = (CL/CD)_max."
      ]
    },
    forces: {
      blender: "blender-turbofan8",
      acts5: [
        "Акт 1. На любой самолёт в небе действуют ЧЕТЫРЕ невидимых богатыря-вектора!",
        "Акт 2. Вниз всегда строго к Земле тянет ВЕС, а вверх крыло создаёт ПОДЪЁМНУЮ СИЛУ.",
        "Акт 3. Вперёд тянет мотор с винтом (ТЯГА), а воздух упирается навстречу — это СОПРОТИВЛЕНИЕ (как ладонь из окна машины!).",
        "Акт 4. Секрет скорости: разгонись в 2 раза быстрее — и подъёмная сила вырастет сразу в ЧЕТЫРЕ раза!"
      ],
      acts7: [
        "Акт 1. Схема сил моторного самолёта и безмоторного планера: у планера нет тяги винта, его разгоняет наклон траектории!",
        "Акт 2. Подъёмная сила Y всегда перпендикулярна набегающему потоку, а лобовое сопротивление X направлено строго вдоль потока.",
        "Акт 3. Закон квадрата скорости: Y = Cy · (ρV²/2) · S. Увеличение скорости с 8 до 12 м/с (в 1,5 раза) растит силу в 2,25 раза!",
        "Акт 4. Скоростной напор q = ρV²/2 связывает плотность воздуха, скорость полёта и несущую площадь крыла."
      ],
      acts9: [
        "Акт 1. Динамика установившегося набора, крейсера и планирования: векторное уравнение m·dV/dt = T + R + m·g.",
        "Акт 2. Скоростная поляра и потребная мощность N_потр = X · V ~ V³: почему для удвоения максимальной скорости мощность мотора нужна в 8 раз больше!",
        "Акт 3. Создание тяги силовыми установками (ТРДД / ВИШ): закон сохранения импульса F = ṁ(V_с − V₀) и полётный КПД.",
        "Акт 4. Перегрузка в вираже n_y = 1/cos γ и рост скорости сваливания V_св(γ) = V_св0 · √n_y."
      ]
    },
    flight: {
      blender: "blender-supersonic9",
      acts5: [
        "Акт 1. Запускаем планер с руки! Смотри на красивую линию его пути в воздухе — она называется ТРАЕКТОРИЕЙ.",
        "Акт 2. Сначала лёгкий разгон, затем ровный плавный спуск по прямой и мягкое касание травы на стадионе!",
        "Акт 3. Запустим тот же планер с высоты вдвое больше — и он улетит вдвое дальше!",
        "Акт 4. Главное при запуске — не бросать резко вверх свечкой, а плавно отпустить носом чуть-чуть к горизонту!"
      ],
      acts7: [
        "Акт 1. Установившееся планирование в спокойном воздухе: угол наклона траектории θ постоянен.",
        "Акт 2. Золотая формула планериста: Дальность / Высота = Подъёмная сила / Сопротивление = Качество K!",
        "Акт 3. При качестве K = 15 с высоты 850 метров лайнер Салленбергера над Гудзоном мог пропланировать максимум ~12,7 км!",
        "Акт 4. Встречный ветер уменьшает путевую дальность относительно земли, а восходящий термик позволяет набирать высоту без мотора."
      ],
      acts9: [
        "Акт 1. Энергетический баланс полёта: полная механическая энергия E = mgh + mV²/2 и управление ею без тяги (Гудзон, Гимли, «Буран»).",
        "Акт 2. Разделение переходного участка (фугоидные колебания скорости и высоты после броска) и стационарной глиссады.",
        "Акт 3. Скорость минимального снижения V_y_min (максимум времени в воздухе) против скорости наивыгоднейшего качества V_K_max (максимум дальности).",
        "Акт 4. Расчёт посадочной дистанции и гашения кинетической энергии закрылками, скольжением, спойлерами и реверсом."
      ]
    },
    test: {
      blender: "blender-supersonic9",
      acts5: [
        "Акт 1. Настоящий испытатель сначала записывает ПРОГНОЗ, и только потом запускает самолёт!",
        "Акт 2. Одного броска мало — вдруг подул случайный ветерок? Делаем ТРИ честных запуска подряд!",
        "Акт 3. Находим средний результат (медиану) и записываем точную дальность рулеткой от линии старта до носа.",
        "Акт 4. Главное правило науки: проверяем ТОЛЬКО ОДНО изменение за раз, а всё остальное держим одинаковым!"
      ],
      acts7: [
        "Акт 1. Протокол лётных и трубных испытаний: контрольная версия А против модифицированной версии Б.",
        "Акт 2. Разделение случайного разброса (рука запускающего, порыв ветра) и систематического сдвига конструкции.",
        "Акт 3. Построение честных шкал от нуля и выбраковка сорванных пусков только по заранее записанной причине.",
        "Акт 4. Сравнение расчёта цифровой модели ВЗЛЁТ LAB с реальным замером в школьном зале или на стадионе."
      ],
      acts9: [
        "Акт 1. Методология лётного эксперимента ЦАГИ / ЛИИ им. Громова / NASA (программа X-15 и Ту-144ЛЛ): матрица режимов и телеметрия.",
        "Акт 2. Оценка погрешности измерений, доверительного интервала серии стартов и числа Рейнольдса автомодельности.",
        "Акт 3. Критический тест фальсифицируемости: какой численный результат опыта опровергнет вашу инженерную гипотезу?",
        "Акт 4. Верификация математической модели по лётным данным и уточнение коэффициентов сопротивления."
      ]
    },
    project: {
      blender: "blender-turbofan8",
      acts5: [
        "Акт 1. Наш экипаж готов к защите! У нас есть Конструктор, Испытатель и Докладчик.",
        "Акт 2. Показываем паспорт самолёта: размах, массу на весах и точку равновесия.",
        "Акт 3. Честно сравниваем версию «До» и версию «После»: на сколько метров выросла дальность полёта?",
        "Акт 4. Отличный инженер говорит языком точных чисел с единицами измерения, а не просто «мне кажется»!"
      ],
      acts7: [
        "Акт 1. Инженерный цикл проекта: Техническое задание (ТЗ) → Чертёж → Сборка → Серия испытаний → Доработка.",
        "Акт 2. Связка доказательств: гипотеза об изменении крыла или центровки подтверждена таблицей замеров А и Б.",
        "Акт 3. Открытый анализ ограничений: где модель работает отлично, а в каких условиях (ветер, масса) уступает.",
        "Акт 4. Защита проекта перед классом с живой демонстрацией на интерактивном стенде."
      ],
      acts9: [
        "Акт 1. Системная инженерия авиационного комплекса: увязка аэродинамики, прочности, силовой установки и безопасности полёта.",
        "Акт 2. Многокритериальная оптимизация (дальность / грузоподъёмность / устойчивость) при жёстких ограничениях ТЗ.",
        "Акт 3. Полная воспроизводимость: передаточный пакет чертежей, паспорта масс и протокола лётных испытаний.",
        "Акт 4. Инженерная защита уровня КБ: опора на верифицированные расчёты, границы применимости и план следующей итерации."
      ]
    }
  };

  function tierForGrade(g) {
    const n = Number(g) || 7;
    if (n <= 5) return "5";
    if (n <= 7) return "7";
    return "9";
  }

  /**
   * Рисует кадр возрастного мультфильма урока на HTML5 Canvas:
   * tier === "5" -> яркий сюжетный мультфильм (небо, облака, птица/планер/герой, понятные стрелки)
   * tier === "7" -> кинематический 2.5D-разрез конструкции (нервюры, лонжерон, рычаги, дымовые линии)
   * tier === "9" -> взрослая инженерная визуализация (тепловая карта Cp/Mach, векторы в СИ, вихри и формулы)
   */
  function drawLessonMovieFrame(ctx, w, h, topic, tier, progress01, tSec, gradeNum) {
    ctx.clearRect(0, 0, w, h);
    const actIdx = Math.min(3, Math.floor(progress01 * 4));

    if (tier === "5") {
      // Чистая наглядная сцена планирования и сил для 5 класса (без мультяшного шума)
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, "#0f172a");
      sky.addColorStop(0.76, "#1e3a5f");
      sky.addColorStop(0.77, "#1e293b");
      sky.addColorStop(1, "#0f172a");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Тонкая измерительная сетка и разметка дальности в метрах
      ctx.strokeStyle = "rgba(148,163,184,0.14)";
      ctx.lineWidth = 1;
      for (let x = 32; x < w; x += 48) { ctx.beginPath(); ctx.moveTo(x, 42); ctx.lineTo(x, h * 0.77); ctx.stroke(); }
      for (let m = 5; m <= 25; m += 5) {
        const fx = 64 + (m / 28) * (w - 116);
        ctx.strokeStyle = "rgba(148,163,184,0.55)";
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(fx, h * 0.77); ctx.lineTo(fx, h * 0.83); ctx.stroke();
        ctx.fillStyle = "#cbd5e1";
        ctx.font = "600 11px 'JetBrains Mono', monospace";
        ctx.fillText(m + " м", fx - 12, h * 0.92);
      }

      // Пунктирная траектория планирования
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = "rgba(56,189,248,0.42)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(w * 0.16, h * 0.30);
      ctx.quadraticCurveTo(w * 0.50, h * 0.44, w * 0.84, h * 0.66);
      ctx.stroke();
      ctx.restore();

      const gx = w * (0.20 + progress01 * 0.58);
      const gy = h * (0.31 + progress01 * 0.31) + Math.sin(tSec * 2.8) * 4;
      const pitch = topic === "flow" && actIdx === 3 ? -0.32 : 0.08 + Math.sin(tSec * 2.2) * 0.03;

      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(pitch);
      // Линии обтекания
      ctx.strokeStyle = "rgba(56,189,248,0.55)";
      ctx.lineWidth = 1.6;
      for (const wy of [-16, 15]) {
        ctx.beginPath(); ctx.moveTo(52, wy); ctx.lineTo(-64, wy + Math.sin(tSec * 5 + wy) * 3); ctx.stroke();
      }
      // Аккуратный силуэт учебного планера
      ctx.fillStyle = "#f8fafc";
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(48, 2); ctx.lineTo(-42, -5); ctx.lineTo(-50, -22); ctx.lineTo(-36, -5); ctx.lineTo(-42, 6); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#f97316";
      ctx.beginPath();
      ctx.moveTo(16, -2); ctx.lineTo(-16, -24); ctx.lineTo(-24, -2); ctx.closePath();
      ctx.fill(); ctx.stroke();

      if (topic === "balance" || actIdx >= 1) {
        ctx.fillStyle = "#eab308";
        ctx.beginPath(); ctx.arc(8, 1, 5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();

      // Вынесенные без наложения векторы Подъём и Вес
      ctx.strokeStyle = "#4ade80";
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(gx, gy - 12); ctx.lineTo(gx, gy - 52); ctx.stroke();
      ctx.fillStyle = "#86efac";
      ctx.font = "700 11.5px 'JetBrains Mono', monospace";
      ctx.fillText("Подъём L ↑", gx + 10, gy - 42);

      ctx.strokeStyle = "#f87171";
      ctx.beginPath(); ctx.moveTo(gx, gy + 12); ctx.lineTo(gx, gy + 48); ctx.stroke();
      ctx.fillStyle = "#fca5a5";
      ctx.fillText("Вес G ↓", gx + 10, gy + 42);

      ctx.fillStyle = "rgba(15,23,42,0.88)";
      ctx.fillRect(12, 10, 290, 26);
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "600 11.5px 'JetBrains Mono', monospace";
      ctx.fillText("Наглядная модель · 5 класс · Этап " + (actIdx + 1) + "/4", 20, 27);
      return;
    }

    if (tier === "7") {
      // Кинематический 2.5D конструкторский разрез для 6–7 классов!
      ctx.fillStyle = "#0f1b2d";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(56,189,248,0.10)";
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 24) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = 0; y < h; y += 24) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

      const cx = w * 0.5, cy = h * 0.52;
      const explode = 0.25 + 0.75 * Math.abs(Math.sin(tSec * 1.1 + progress01 * Math.PI));

      // Isometric 2.5D wing structure with ribs, main spar, rear spar, aileron linkage, and smoke!
      for (let s = -3; s <= 3; s++) {
        const u = ((tSec * 150 + (s + 4) * 55) % w);
        ctx.strokeStyle = "rgba(56,189,248,0.32)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 16) {
          const d = (x - cx) / 140;
          const yy = cy + s * 22 - Math.exp(-d * d * 1.8) * (s <= 0 ? 22 : 8);
          if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
        }
        ctx.stroke();
        ctx.fillStyle = "#38bdf8";
        ctx.beginPath(); ctx.arc(u, cy + s * 22 - Math.exp(-Math.pow((u - cx) / 140, 2) * 1.8) * (s <= 0 ? 22 : 8), 3, 0, Math.PI * 2); ctx.fill();
      }

      // Main & Rear Spars
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(cx - 175, cy + 28); ctx.lineTo(cx + 155, cy - 42); ctx.stroke();
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(cx - 150, cy + 52); ctx.lineTo(cx + 175, cy - 18); ctx.stroke();

      // 8 Airfoil Ribs sliding smoothly into place!
      for (let r = 0; r < 8; r++) {
        const frac = r / 7;
        const rx = cx - 155 + frac * 305;
        const ry = cy + 36 - frac * 68 - (r % 2 === 0 ? explode * 10 : -explode * 6);
        const chord = 76 - frac * 24;
        ctx.fillStyle = "rgba(226,232,240,0.18)";
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(rx - chord * 0.45, ry + 4);
        ctx.quadraticCurveTo(rx - chord * 0.08, ry - 22, rx + chord * 0.55, ry + 8);
        ctx.quadraticCurveTo(rx, ry + 9, rx - chord * 0.45, ry + 4);
        ctx.fill(); ctx.stroke();
      }

      // Dimension callouts
      ctx.fillStyle = "rgba(15,23,42,0.86)";
      ctx.fillRect(12, 10, 325, 28);
      ctx.fillStyle = "#7dd3fc";
      ctx.font = "700 12px 'JetBrains Mono', monospace";
      ctx.fillText("Кинематика и каркас · " + gradeNum + " класс · Акт " + (actIdx + 1) + "/4", 20, 28);
      ctx.fillStyle = "#fde047";
      ctx.fillText("Лонжерон + 8 нервюр · САХ и линии тока", 20, h - 14);
      return;
    }

    // Tier "9": Взрослая инженерная аэротермодинамика (8–9 класс): поле давлений Cp, вихревой след, векторы в СИ!
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#050a14");
    bg.addColorStop(1, "#0b1629");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.44, cy = h * 0.52;
    const alphaDeg = 4 + Math.sin(tSec * 1.6 + progress01 * 3) * 7.5;
    const alphaRad = (alphaDeg * Math.PI) / 180;
    const cl = Math.max(-0.2, Math.min(1.42, 0.25 + 0.095 * alphaDeg));
    const cd = 0.022 + 0.048 * cl * cl;
    const ld = cl / cd;

    // Pressure field Cp heatmap glow above suction peak & below stagnation!
    const suction = ctx.createRadialGradient(cx - 22, cy - 34, 6, cx - 10, cy - 38, 105);
    suction.addColorStop(0, "rgba(56,189,248,0.52)"); // low pressure Cp < 0
    suction.addColorStop(0.55, "rgba(37,99,235,0.22)");
    suction.addColorStop(1, "rgba(5,10,20,0)");
    ctx.fillStyle = suction;
    ctx.fillRect(0, 0, w, h);

    const highP = ctx.createRadialGradient(cx - 32, cy + 24, 4, cx, cy + 28, 88);
    highP.addColorStop(0, "rgba(249,115,22,0.45)"); // high pressure Cp > 0
    highP.addColorStop(1, "rgba(5,10,20,0)");
    ctx.fillStyle = highP;
    ctx.fillRect(0, 0, w, h);

    // High-density potential-flow streamlines + wake vortices!
    for (let j = -6; j <= 6; j++) {
      if (j === 0) continue;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const dx = (x - cx) / 95;
        const upwash = Math.exp(-dx * dx * 1.7) * (j < 0 ? -16 - alphaDeg * 1.4 : -6 - alphaDeg * 0.5);
        const wake = x > cx + 60 && Math.abs(j) <= 2 && alphaDeg > 9.5
          ? Math.sin((x - tSec * 240) * 0.09 + j) * (alphaDeg - 8) * 1.8
          : 0;
        const yy = cy + j * 15 + upwash + wake;
        if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.strokeStyle = j < 0 ? "rgba(56,189,248,0.52)" : "rgba(251,146,60,0.40)";
      ctx.lineWidth = Math.abs(j) === 1 ? 2.0 : 1.1;
      ctx.stroke();
    }

    // Precision NACA airfoil + internal titanium spar-box cross section!
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-alphaRad);
    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      const yt = 5 * 0.14 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4);
      const px = (u - 0.32) * 175, py = -yt * 175 - Math.sin(u * Math.PI) * 5;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    for (let i = 40; i >= 0; i--) {
      const u = i / 40;
      const yt = 5 * 0.14 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4);
      const px = (u - 0.32) * 175, py = yt * 155 - Math.sin(u * Math.PI) * 5;
      ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // Internal torsion box spars
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(-16, -13, 8, 24);
    ctx.fillRect(36, -9, 6, 17);
    ctx.fillStyle = "rgba(251,191,36,0.55)";
    ctx.fillRect(-6, -10, 40, 18);
    ctx.restore();

    // Aerodynamic resultant R = L + D vector decomposition at AC (x = 0.25c)!
    const liftLen = cl * 54;
    const dragLen = cd * 360;
    ctx.strokeStyle = "#4ade80"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx - 12, cy); ctx.lineTo(cx - 12, cy - liftLen); ctx.stroke();
    ctx.strokeStyle = "#f87171"; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(cx - 12, cy); ctx.lineTo(cx - 12 + dragLen, cy); ctx.stroke();
    ctx.strokeStyle = "#facc15"; ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(cx - 12, cy); ctx.lineTo(cx - 12 + dragLen, cy - liftLen); ctx.stroke();
    ctx.setLineDash([]);

    // Engineering Telemetry HUD
    ctx.fillStyle = "rgba(7,13,26,0.88)";
    ctx.fillRect(12, 10, w - 24, 30);
    ctx.fillStyle = "#38bdf8";
    ctx.font = "700 11.5px 'JetBrains Mono', monospace";
    ctx.fillText(
      "АЭРОДИНАМИКА · ОЦЕНКА · " + gradeNum + " КЛ. · α = " + alphaDeg.toFixed(1) + "° · CL = " + cl.toFixed(2) + " · CD = " + cd.toFixed(3) + " · K = " + ld.toFixed(1),
      20, 29
    );
  }

  /**
   * Встраивает интерактивный возрастной мультфильм прямо внутрь любого урока 5–9 класса (или презентации)!
   */
  function mountLessonAnimation(container, lessonObj) {
    if (!container || !lessonObj) return { destroy() {} };
    const topic = TOPIC_CINEMA[lessonObj.topic] ? lessonObj.topic : "flow";
    const cfg = TOPIC_CINEMA[topic];
    const gradeNum = Number(lessonObj.grade) || 6;
    const videoAvailable = !VZ.sourceProfile;

    let tier = tierForGrade(gradeNum);
    let viewMode = "interactive"; // interactive | blender3d
    let playing = true;
    let speed = 1.0;
    let progress = 0.0; // 0..1 across 16-second story
    let rafId = 0;
    let lastTs = 0;

    const getActs = () => (tier === "5" ? cfg.acts5 : tier === "7" ? cfg.acts7 : cfg.acts9);

    container.innerHTML =
      '<section class="fc-lesson-box" aria-label="Анимационный фильм урока">' +
        '<div class="fc-lesson-head">' +
          '<div>' +
            '<span class="fc-badge">Анимационный фильм урока · уровень ' + gradeNum + ' класса</span>' +
            '<h3>Живой разбор темы «' + esc(lessonObj.title || lessonObj.label || "Полёт") + '»</h3>' +
          '</div>' +
          '<div class="fc-tier-switch" role="group" aria-label="Уровень сложности анимации">' +
            '<button type="button" data-fc-mode="interactive" data-fc-tier="5" aria-pressed="' + (viewMode === "interactive" && tier === "5") + '">5 кл. · Мультик</button>' +
            '<button type="button" data-fc-mode="interactive" data-fc-tier="7" aria-pressed="' + (viewMode === "interactive" && tier === "7") + '">6–7 кл. · Разрез</button>' +
            '<button type="button" data-fc-mode="interactive" data-fc-tier="9" aria-pressed="' + (viewMode === "interactive" && tier === "9") + '">8–9 кл. · Аэродинамика</button>' +
            (videoAvailable ? '<button type="button" data-fc-mode="blender3d" aria-pressed="false">3D Blender Cycles</button>'  : '<p class="hint">Видео доступно в полной сборке.</p>') +
          '</div>' +
        '</div>' +
        '<div class="fc-stage-wrap">' +
          '<canvas class="fc-lesson-canvas" id="fc-les-cv" aria-label="Анимационная сцена урока"></canvas>' +
          (videoAvailable ? '<video class="fc-blender-video" id="fc-les-vid" hidden loop muted playsinline controls poster="assets/photos/blender/' + cfg.blender + '.webp" src="assets/lessons/' + cfg.blender + '.mp4"></video>'  : "") +
        '</div>' +
        '<div class="fc-subtitle" id="fc-les-sub" role="status"></div>' +
        '<div class="fc-controls" id="fc-les-ctrls">' +
          '<button type="button" class="btn btn-primary btn-sm" id="fc-play-btn">Пауза</button>' +
          '<input type="range" id="fc-scrub" min="0" max="100" step="1" value="0" aria-label="Шкала времени мультфильма">' +
          '<div class="fc-acts-btns">' +
            [0, 1, 2, 3].map((i) => '<button type="button" class="llab-chip" data-fc-act="' + i + '">Акт ' + (i + 1) + '</button>').join("") +
          '</div>' +
        '</div>' +
      '</section>';

    const cv = container.querySelector("#fc-les-cv");
    const vid = container.querySelector("#fc-les-vid");
    const subEl = container.querySelector("#fc-les-sub");
    const playBtn = container.querySelector("#fc-play-btn");
    const scrub = container.querySelector("#fc-scrub");
    const ctrls = container.querySelector("#fc-les-ctrls");

    function syncSubtitle() {
      const acts = getActs();
      const idx = Math.min(3, Math.floor(progress * 4));
      subEl.textContent = acts[idx];
      container.querySelectorAll("[data-fc-act]").forEach((b) => {
        b.classList.toggle("is-active", Number(b.dataset.fcAct) === idx);
      });
    }

    function syncButtons() {
      container.querySelectorAll("[data-fc-mode]").forEach((b) => {
        const isOn = viewMode === "blender3d"
          ? b.dataset.fcMode === "blender3d"
          : (b.dataset.fcMode === "interactive" && b.dataset.fcTier === tier);
        b.setAttribute("aria-pressed", String(isOn));
      });
      cv.hidden = viewMode === "blender3d";
      if (vid) vid.hidden = viewMode !== "blender3d";
      ctrls.hidden = viewMode === "blender3d";
      if (viewMode === "blender3d") {
        subEl.textContent = "Фотореалистичная 3D-анимация Blender 5.0 Cycles GPU (лучевая трассировка путей на RTX) — используйте плеер для паузы и повтора.";
        vid?.play?.().catch(() => {});
      } else {
        vid?.pause?.();
        syncSubtitle();
      }
    }

    container.querySelectorAll("[data-fc-mode]").forEach((b) => {
      b.addEventListener("click", () => {
        viewMode = b.dataset.fcMode;
        if (b.dataset.fcTier) tier = b.dataset.fcTier;
        syncButtons();
      });
    });

    playBtn.addEventListener("click", () => {
      playing = !playing;
      playBtn.textContent = playing ? "Пауза" : "Пуск";
    });
    scrub.addEventListener("input", () => {
      progress = Number(scrub.value) / 100;
      syncSubtitle();
    });
    container.querySelectorAll("[data-fc-act]").forEach((b) => {
      b.addEventListener("click", () => {
        progress = Number(b.dataset.fcAct) * 0.25 + 0.01;
        scrub.value = String(Math.round(progress * 100));
        syncSubtitle();
      });
    });

    function frame(ts) {
      if (!cv.isConnected) return;
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;
      if (viewMode === "interactive") {
        if (playing) {
          progress = (progress + (dt * speed) / 18) % 1;
          scrub.value = String(Math.round(progress * 100));
          syncSubtitle();
        }
        const dpr = Math.min(root.devicePixelRatio || 1, 2);
        const w = Math.max(280, cv.clientWidth || 640);
        const h = 236;
        if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
          cv.width = Math.round(w * dpr);
          cv.height = Math.round(h * dpr);
        }
        const ctx = cv.getContext("2d");
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          drawLessonMovieFrame(ctx, w, h, topic, tier, progress, ts / 1000, tier === "5" ? 5 : tier === "7" ? 7 : 9);
        }
      }
      rafId = root.requestAnimationFrame(frame);
    }

    syncSubtitle();
    if (typeof root.requestAnimationFrame === "function") {
      rafId = root.requestAnimationFrame(frame);
    }

    return {
      destroy() {
        if (rafId && typeof root.cancelAnimationFrame === "function") root.cancelAnimationFrame(rafId);
        vid?.pause?.();
      }
    };
  }

  /* ==========================================================
     5. ОТДЕЛЬНЫЙ ЭКРАН «С ИКАРА: ИСТОРИЯ И 3D-ФИЛЬМЫ» В АКАДЕМИИ
     ========================================================== */
  const state = {
    activeId: "icarus",
    values: {},
    mediaTab: "both", // sim | blender | both
    rafId: 0
  };

  function getEpoch(id) {
    return EPOCHS.find((e) => e.id === id) || EPOCHS[0];
  }

  function renderNavList(listHost, onSelect) {
    if (!listHost) return;
    const wrap = document.createElement("div");
    wrap.className = "st-nav-list";
    for (const ep of EPOCHS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lesson-btn";
      btn.setAttribute("aria-current", String(ep.id === state.activeId));
      btn.innerHTML =
        '<span class="ln">' + String(ep.order).padStart(2, "0") + '</span>' +
        '<span><b>' + esc(ep.short) + '</b><span class="st-nav-meta">' + esc(ep.era) + '</span></span>';
      btn.addEventListener("click", () => {
        state.activeId = ep.id;
        if (onSelect) onSelect(ep.id);
      });
      wrap.appendChild(btn);
    }
    listHost.appendChild(wrap);
  }

  function renderView(host, epochId, onRefresh) {
    if (!host) return;
    if (state.rafId && typeof root.cancelAnimationFrame === "function") {
      root.cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }
    const ep = getEpoch(epochId || state.activeId);
    state.activeId = ep.id;
    const curVal = state.values[ep.id] ?? ep.sliderDefault;
    const idx = EPOCHS.findIndex((x) => x.id === ep.id);
    const prevEp = idx > 0 ? EPOCHS[idx - 1] : null;
    const nextEp = idx < EPOCHS.length - 1 ? EPOCHS[idx + 1] : null;

    host.innerHTML =
      '<div class="fc-page">' +
        '<div class="fc-timeline-strip" role="tablist" aria-label="Путь человека в небо от Икара до космоса">' +
          EPOCHS.map((item) =>
            '<button type="button" role="tab" class="fc-step-pill" data-ep-id="' + item.id + '" aria-selected="' + (item.id === ep.id) + '">' +
              '<span>Шаг ' + item.order + '</span><b>' + esc(item.short) + '</b>' +
            '</button>'
          ).join("") +
        '</div>' +

        '<header class="fc-hero">' +
          '<div class="fc-hero-meta">' +
            '<span class="tag tag-orange">' + esc(ep.era) + '</span>' +
            '<span class="tag tag-blue">' + esc(ep.gradeTag) + '</span>' +
            (VZ.teacherDeck ? '<button type="button" class="btn btn-primary btn-sm" data-open-epoch-deck="' + ep.id + '">Презентация учителю</button>' : '') +
          '</div>' +
          '<h1>' + ep.order + '. ' + esc(ep.title) + '</h1>' +
          '<p class="fc-lead">' + esc(ep.lead) + '</p>' +
        '</header>' +

        '<section class="fc-dual-cinema" aria-label="3D-фильм Blender и интерактивная физическая сцена">' +
          '<div class="fc-cinema-card">' +
            '<div class="fc-card-head"><strong>3D-мультфильм (Blender 5.0 Cycles GPU)</strong><span>Трассировка лучей · 24 кадр/с</span></div>' +
            '<video class="fc-epoch-video" autoplay loop muted playsinline controls poster="' + esc(ep.blenderPoster) + '" src="' + esc(ep.blenderVideo) + '"></video>' +
            '<p class="fc-cap">' + esc(ep.blenderCaption) + '</p>' +
          '</div>' +
          '<div class="fc-cinema-card">' +
            '<div class="fc-card-head"><strong>Живой физический эксперимент (60 FPS)</strong><span>Потяните ползунок!</span></div>' +
            '<canvas id="fc-epoch-cv" class="fc-epoch-canvas" aria-label="Интерактивная симуляция эпохи"></canvas>' +
            '<label class="fc-slider-row">' +
              '<span>' + esc(ep.sliderLabel) + ': <b id="fc-val-lbl">' + curVal + (ep.sliderUnit ? " " + ep.sliderUnit : "") + '</b></span>' +
              '<input type="range" id="fc-ep-slider" min="' + ep.sliderMin + '" max="' + ep.sliderMax + '" step="' + ep.sliderStep + '" value="' + curVal + '">' +
            '</label>' +
          '</div>' +
        '</section>' +

        '<div class="fc-kpi-grid" id="fc-ep-kpis"></div>' +
        '<div class="fc-verdict" id="fc-ep-verdict" role="status"></div>' +

        '<section class="fc-archive-grid">' +
          '<div class="fc-story-box">' +
            '<h2>Потихоньку, шаг за шагом: как развивалась идея</h2>' +
            '<ol class="fc-story-steps">' +
              ep.storySteps.map((s) => '<li>' + esc(s) + '</li>').join("") +
            '</ol>' +
            '<div class="fc-links-row">' +
              '<span>Уроки КТП по этой главе:</span>' +
              ep.linkedLessons.map((lid) => {
                const l = VZ.curriculum?.find?.(lid);
                return l ? '<button type="button" class="st-chip-btn" data-go-lesson="' + lid + '">' + l.grade + ' кл. · ' + esc(l.title) + '</button>' : '';
              }).join("") +
            '</div>' +
          '</div>' +
          '<div class="fc-photos-col">' +
            '<figure class="fc-arch-photo"><img src="' + esc(ep.photo) + '" alt="' + esc(ep.photoCaption) + '" loading="lazy"><figcaption>' + esc(ep.photoCaption) + '</figcaption></figure>' +
            (ep.extraPhoto ? '<figure class="fc-arch-photo"><img src="' + esc(ep.extraPhoto) + '" alt="' + esc(ep.extraCaption) + '" loading="lazy"><figcaption>' + esc(ep.extraCaption) + '</figcaption></figure>' : '') +
          '</div>' +
        '</section>' +

        '<nav class="edu-pager" aria-label="Переход по эпохам истории полёта">' +
          (prevEp ? '<button type="button" class="btn btn-ghost" data-ep-id="' + prevEp.id + '">← Шаг ' + prevEp.order + ': ' + esc(prevEp.short) + '</button>' : '<span></span>') +
          '<button type="button" class="btn btn-orange" id="fc-next-action">' + esc(ep.nextAction.label) + '</button>' +
          (nextEp ? '<button type="button" class="btn btn-primary" data-ep-id="' + nextEp.id + '">Шаг ' + nextEp.order + ': ' + esc(nextEp.short) + ' →</button>' : '<span></span>') +
        '</nav>' +
      '</div>';

    const slider = host.querySelector("#fc-ep-slider");
    const valLbl = host.querySelector("#fc-val-lbl");
    const kpiBox = host.querySelector("#fc-ep-kpis");
    const verdictBox = host.querySelector("#fc-ep-verdict");
    const cv = host.querySelector("#fc-epoch-cv");

    function updateReadouts(v) {
      state.values[ep.id] = v;
      valLbl.textContent = v + (ep.sliderUnit ? " " + ep.sliderUnit : "");
      const res = computeEpochMetrics(ep.id, v);
      kpiBox.innerHTML = res.kpis.map(([k, valText]) =>
        '<div class="fc-kpi"><span>' + esc(k) + '</span><strong>' + esc(valText) + '</strong></div>'
      ).join("");
      verdictBox.dataset.tone = res.danger ? "warn" : "ok";
      verdictBox.textContent = res.verdict;
    }

    slider.addEventListener("input", () => updateReadouts(Number(slider.value)));
    updateReadouts(curVal);

    host.querySelectorAll("[data-ep-id]").forEach((b) => {
      b.addEventListener("click", () => {
        state.activeId = b.dataset.epId;
        if (onRefresh) onRefresh();
        else renderView(host, state.activeId, onRefresh);
      });
    });
    host.querySelectorAll("[data-go-lesson]").forEach((b) => {
      b.addEventListener("click", () => VZ.lessons?.open?.(b.dataset.goLesson));
    });
    host.querySelector("[data-open-epoch-deck]")?.addEventListener("click", () => {
      VZ.teacherDeck?.open?.("epoch-" + ep.id);
    });
    host.querySelector("#fc-next-action")?.addEventListener("click", () => {
      if (ep.nextAction.mode === "engines") VZ.lessons?.openEngines?.();
      else if (ep.nextAction.mode === "xray") VZ.lessons?.openXray?.();
      else if (ep.nextAction.screen) VZ.ui?.go?.(ep.nextAction.screen);
    });

    function loop(ts) {
      if (!cv.isConnected) return;
      const dpr = Math.min(root.devicePixelRatio || 1, 2);
      const w = Math.max(260, cv.clientWidth || 520);
      const h = 250;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      const ctx = cv.getContext("2d");
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawEpochCanvas(ctx, w, h, ep.id, state.values[ep.id] ?? ep.sliderDefault, ts / 1000);
      }
      state.rafId = root.requestAnimationFrame(loop);
    }
    if (typeof root.requestAnimationFrame === "function") {
      state.rafId = root.requestAnimationFrame(loop);
    }
  }

  VZ.flightCinema = {
    EPOCHS,
    TOPIC_CINEMA,
    computeEpochMetrics,
    mountLessonAnimation,
    renderNavList,
    renderView,
    get activeId() { return state.activeId; },
    set activeId(v) { state.activeId = v; }
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
