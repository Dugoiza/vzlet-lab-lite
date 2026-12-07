/* ============================================================
   ВЗЛЁТ LAB · МОТОРНЫЙ СТЕНД 3D (ДВИГАТЕЛИ В РАЗРЕЗЕ · WebGL PBR)
   Аппаратный 3D-разрез 4 типов авиационных силовых установок
   (ТРДД, сверхзвуковой ТРДФ, звездообразный ПД с ВИШ, BLDC БПЛА)
   с реальным расчётом термогазодинамического цикла Брейтона,
   динамической 3D-плоскостью выреза, выбором деталей мышью и
   инженерными испытаниями «Что будет, если изменить / отказ».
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

  const ENGINES = [
    {
      id: "turbofan",
      name: "Двухконтурный ТРДД (ПД-14 / CFM56)",
      sub: "Пассажирские и транспортные лайнеры · МС-21, A320, Ан-225",
      photo: "assets/photos/archive/eng-cfm56-cutaway.webp",
      photoCaption: "Музейный разрез двухконтурного ТРДД CFM56-5C: вентилятор, КВД, кольцевая камера сгорания и турбина. Снимок Stahlkocher (CC BY-SA 3.0).",
      defaults: { throttle: 82, opr: 32, bypass: 8.5, t4K: 1620, altKm: 10.5, mach: 0.80, cooling: true, afterburner: false, reverse: false, pitchDeg: 24 },
      parts: {
        fan: { title: "Широкохордный вентилятор (КНД · Вал N1)", mat: "Титановый сплав ВТ6 / полые лопатки", desc: "Создаёт до 78–80% всей тяги двигателя на дозвуковых скоростях, прогоняя огромную массу холодного воздуха через внешний контур с малыми потерями кинетической энергии." },
        ipc: { title: "Подпорные ступени КНД (Бустер)", mat: "Титановые диски и лопатки", desc: "Сидят на одном внутреннем валу N1 с вентилятором и предварительно сжимают воздух перед входом в горячее ядро высокого давления." },
        hpc: { title: "Компрессор высокого давления (КВД · Вал N2)", mat: "Титан (первые ступени) → жаропрочный никелевый сплав Инконель (последние)", desc: "Сжимает воздух в 30–42 раза! Из-за адиабатического сжатия температура воздуха за КВД поднимается до +520…+630 °C ещё ДО впрыска керосина." },
        combustor: { title: "Кольцевая камера сгорания и форсунки", mat: "Жаропрочный сплав ХН78Т + керамическое термобарьерное покрытие", desc: "Форсунки распыляют авиакеросин ТС-1 в сжатый воздух. Первичный воздух поддерживает пламя (~2000 К), а вторичный через сотни отверстий охлаждает стенки жаровой трубы." },
        hpt: { title: "Турбина высокого давления (ТВД · Вал N2)", mat: "Монокристаллический никелевый сплав с внутренними каналами плёночного охлаждения", desc: "Самая нагруженная деталь в авиации: работает в потоке газов горячее температуры плавления самого металла! Спасает холодный воздух от КВД, выходящий через микроперфорацию лопаток." },
        lpt: { title: "Многоступенчатая турбина низкого давления (ТНД · Вал N1)", mat: "Жаропрочные никелевые сплавы", desc: "Отбирает оставшуюся энергию расширяющихся газов и через длинный внутренний вал вращает огромный передний вентилятор." },
        nozzle: { title: "Смеситель, реактивное сопло и створки реверса", mat: "Титановый сплав и композитные решётки реверса", desc: "Преобразует остаточное давление в скорость струи. На пробеге створки реверса перекрывают тракт и перенаправляют поток вперёд-вбок для торможения лайнера." }
      },
      faults: [
        { id: "ok", label: "Штатный режим" },
        { id: "no-cool", label: "Отказ охлаждения лопаток ТВД" },
        { id: "surge", label: "Помпаж компрессора КВД" },
        { id: "bird", label: "Попадание птицы в вентилятор" },
        { id: "reverse", label: "Перекладка створок реверса" }
      ]
    },
    {
      id: "supersonic",
      name: "Сверхзвуковой ТРДФ с конусом (J58 SR-71 / Р15Б-300)",
      sub: "Перехватчики и разведчики на 2,2–3,2 Маха · МиГ-25, Ту-144, SR-71",
      photo: "assets/photos/archive/eng-j58-sr71.webp",
      photoCaption: "Турбопрямоточный ТРДФ Pratt & Whitney J58 самолёта SR-71 Blackbird (NASA)",
      defaults: { throttle: 92, opr: 11, bypass: 0.0, t4K: 1580, altKm: 20.0, mach: 2.60, cooling: true, afterburner: true, reverse: false, pitchDeg: 24 },
      parts: {
        cone: { title: "Подвижный центральный конус скачков уплотнения", mat: "Титановый сплав (нагрев до +316 °C)", desc: "Лопатки компрессора не могут работать в сверхзвуковом потоке! Конус выдвигается по числу Маха и создаёт систему косых скачков, тормозя воздух с 3 Махов до 0,5 Маха с ростом давления в 20+ раз без компрессора." },
        hpc: { title: "Осевой компрессор умеренной степени сжатия", mat: "Титан и жаропрочная сталь", desc: "На скорости 3 Маха воздух уже сильно сжат и нагрет ударной волной на входе (+300 °C), поэтому компрессору требуется меньшая степень сжатия (8–12), чтобы не расплавить последние ступени." },
        combustor: { title: "Основная камера сгорания", mat: "Никелево-кобальтовый жаропрочный сплав", desc: "Работает на термостабильном топливе (Т-6 на МиГ-25 или JP-7 на SR-71), которое попутно служит радиатором для охлаждения кабины и гидравлики." },
        hpt: { title: "Охлаждаемая турбина", mat: "Жаропрочный монокристаллический сплав", desc: "Вращает компрессор в условиях экстремальной температуры торможения набегающего воздуха." },
        afterburner: { title: "Форсажная камера со стабилизаторами пламени", mat: "Жаропрочный титан/никель с гофрированным тепловым экраном", desc: "Впрыскивает дополнительное топливо в горячие газы за турбиной, поднимая температуру до 2000–2200 К и увеличивая тягу на 40–70% для прорыва звукового барьера!" },
        nozzle: { title: "Регулируемое сопло Лаваля (сужающееся-расширяющееся)", mat: "Подвижные лепестки из жаропрочного сплава", desc: "В узком горле поток достигает 1 Маха, а в расширяющемся раструбе разгоняется выше 2–3 Махов, образуя светящиеся «алмазы Маха»!" }
      },
      faults: [
        { id: "ok", label: "Штатный сверхзвук (с форсажем)" },
        { id: "unstart", label: "Срыв скачка на входе (Unstart)" },
        { id: "ab-off", label: "Отключение форсажа" },
        { id: "no-cool", label: "Перегрев турбины свыше предела" }
      ]
    },
    {
      id: "radial",
      name: "Звездообразный поршневой ПД + ВИШ (АШ-62ИР / М-11)",
      sub: "Ан-2, По-2, И-16, учебная и малая авиация · 4 такта + винт изменяемого шага",
      photo: "assets/photos/archive/eng-radial-cutaway.webp",
      photoCaption: "Музейный разрез звездообразного поршневого двигателя: цилиндры, поршни, клапаны и главный шатун",
      defaults: { throttle: 78, opr: 7.2, bypass: 0, t4K: 1200, altKm: 1.5, mach: 0.18, cooling: true, afterburner: false, reverse: false, pitchDeg: 22 },
      parts: {
        prop: { title: "Воздушный винт изменяемого шага (ВИШ)", mat: "Дюралюминиевые кованые лопасти + гидромеханизм поворота", desc: "Коробка передач для неба! На взлёте ставят МАЛЫЙ шаг (14°) для максимальной тяги и оборотов; в крейсере — БОЛЬШОЙ шаг (28–34°) для высокой скорости; при отказе мотора — ФЛЮГЕР (86°) ребром к потоку, чтобы винт не тормозил планирование!" },
        cylinders: { title: "9 оребрённых цилиндров воздушного охлаждения", mat: "Стальная гильза + литая алюминиевая головка с рёбрами", desc: "Расположены звездой вокруг картера, чтобы каждый цилиндр напрямую обдувался потоком от винта без тяжёлых водяных радиаторов." },
        pistons: { title: "Поршни и 4-тактный цикл Отто (Впуск-Сжатие-Ход-Выпуск)", mat: "Кованый алюминиевый сплав + компрессионные кольца", desc: "За два оборота коленвала в каждом цилиндре проходят 4 такта: впуск бензовоздушной смеси, сжатие, воспламенение от двух свечей (дублирование в авиации!) и выпуск." },
        masterrod: { title: "Главный и 8 прицепных шатунов с коленвалом", mat: "Легированная хромоникелевая сталь", desc: "На шейку коленвала опирается только один мощный главный шатун, а остальные 8 крепятся пальцами к его головке, синхронно передавая крутящий момент." }
      },
      faults: [
        { id: "ok", label: "Крейсерский шаг ВИШ (22°)" },
        { id: "fine-pitch", label: "Малый шаг 12° (взлётный режим)" },
        { id: "feather", label: "Отказ мотора → Флюгирование винта (86°)" },
        { id: "detonation", label: "Перегрев головок и детонация" }
      ]
    },
    {
      id: "bldc",
      name: "Бесколлекторный электромотор БПЛА (BLDC Outrunner 2212)",
      sub: "Авиамодели кружка ВЗЛЁТ LAB и беспилотники · 3 фазы ШИМ + неодимовые магниты",
      photo: "assets/photos/workshop-preview.webp",
      photoCaption: "Электрическая винтомоторная группа учебного самолёта ВЗЛЁТ LAB",
      defaults: { throttle: 75, opr: 3, bypass: 0, t4K: 340, altKm: 0.2, mach: 0.05, cooling: true, afterburner: false, reverse: false, pitchDeg: 18 },
      parts: {
        stator: { title: "Неподвижный статор с 3-фазной медной обмоткой (U-V-W)", mat: "Набор тонких пластин кремнистой стали + эмальпровод", desc: "Электронный регулятор хода (ESC) поочерёдно подаёт импульсы тока на три группы катушек, создавая бегущее магнитное поле без искрящих щёток." },
        bell: { title: "Внешний вращающийся ротор («колокол») с магнитами N/S", mat: "Алюминиевый корпус + 14 неодимовых магнитов NdFeB", desc: "В схеме Outrunner магниты приклеены изнутри внешнего барабана: большой радиус даёт высокий крутящий момент для вращения воздушного винта напрямую без редуктора!" },
        prop: { title: "Двухлопастный полимерный/карбоновый винт (например 10×4,7)", mat: "Углепластик или стеклонаполненный нейлон", desc: "Диаметр и шаг винта жёстко связаны с KV мотора и числом банок аккумулятора (2S/3S/4S): слишком тяжёлый винт вызывает скачок тока и сгорание обмотки!" }
      },
      faults: [
        { id: "ok", label: "Штатный полёт (аккумулятор 3S · 11,1 В)" },
        { id: "overprop", label: "Слишком большой винт + 5S → Перегрузка по току!" },
        { id: "phase-loss", label: "Обрыв одной фазы регулятора ESC" }
      ]
    }
  ];

  /**
   * Честный термогазодинамический расчёт параметров по сечениям двигателя.
   */
  function computeEngineThermo(engineId, p) {
    const throttle = Math.max(0, Math.min(105, Number(p.throttle ?? 80)));
    const fault = p.fault || "ok";
    const altKm = Math.max(0, Math.min(25, Number(p.altKm ?? 10)));
    const mach = Math.max(0, Math.min(3.2, Number(p.mach ?? 0.8)));

    // МСА (ISA atmosphere)
    const t0K = altKm <= 11 ? 288.15 - 6.5 * altKm : 216.65;
    const p0Kpa = altKm <= 11
      ? 101.325 * Math.pow(t0K / 288.15, 5.25588)
      : 22.632 * Math.exp(-0.1577 * (altKm - 11));
    const a0 = Math.sqrt(1.4 * 287.05 * t0K);
    const v0 = mach * a0;

    if (engineId === "radial") {
      const pitch = fault === "fine-pitch" ? 12 : fault === "feather" ? 86 : Number(p.pitchDeg ?? 22);
      const rpm = fault === "feather" ? 0 : Math.round((650 + throttle * 15.5) * (1 - (pitch - 12) * 0.005));
      const rhoRatio = (p0Kpa / 101.325) * (288.15 / t0K);
      const powerKw = fault === "feather" ? 0 : (735 * (throttle / 100) * Math.min(1.05, rhoRatio * 1.18)) * (fault === "detonation" ? 0.68 : 1);
      const propEff = fault === "feather" ? 0 : Math.max(0.25, 0.84 - Math.abs(pitch - (14 + mach * 65)) * 0.012);
      const thrustKn = (powerKw * propEff) / Math.max(22, v0 + 18);
      const cylTempC = fault === "feather" ? 45 : Math.round(115 + throttle * 1.15 + (fault === "detonation" ? 95 : 0));
      return {
        n1Pct: Math.round((rpm / 2200) * 100),
        n2Pct: rpm,
        thrustKn,
        sfc: powerKw > 1 ? 0.245 / Math.max(0.3, propEff) : 0,
        thermalEff: fault === "detonation" ? 21 : 29,
        propEff: Math.round(propEff * 100),
        egtC: cylTempC,
        overheat: cylTempC > 245,
        surging: fault === "detonation",
        feathered: fault === "feather",
        pitchDeg: pitch,
        stations: [
          { code: "Винт ВИШ", pKpa: p0Kpa * 1.08, tC: Math.round(t0K - 273.15), vMs: Math.round(v0 + thrustKn * 6) },
          { code: "Впуск (Такт 1)", pKpa: p0Kpa * 0.96, tC: Math.round(t0K - 273.15 + 15), vMs: 45 },
          { code: "Сжатие (Такт 2)", pKpa: p0Kpa * 14.5, tC: 340, vMs: 12 },
          { code: "Вспышка (Такт 3)", pKpa: p0Kpa * (fault === "detonation" ? 68 : 48), tC: fault === "detonation" ? 2350 : 1980, vMs: 18 },
          { code: "Выхлоп (Такт 4)", pKpa: p0Kpa * 1.35, tC: 680, vMs: 210 }
        ],
        status: fault === "feather"
          ? "Двигатель остановлен · лопасти ВИШ переведены во флюгер (86°) ребром к потоку — сопротивление винта минимально!"
          : fault === "detonation"
            ? "ОПАСНО: перегрев головок цилиндров (" + cylTempC + " °C > 245 °C) и детонация смеси! Сбросьте наддув и обогатите смесь!"
            : "4-тактный цикл работает штатно: мощность " + Math.round(powerKw) + " кВт, КПД винта " + Math.round(propEff * 100) + "%."
      };
    }

    if (engineId === "bldc") {
      const cells = fault === "overprop" ? 5 : 3;
      const voltage = cells * 3.7;
      const kv = 980;
      const rpm = fault === "phase-loss" ? 0 : Math.round(voltage * kv * (throttle / 100) * (fault === "overprop" ? 0.72 : 0.86));
      const currentA = fault === "phase-loss" ? 4 : Number(((throttle / 100) ** 2.1 * (fault === "overprop" ? 58 : 21)).toFixed(1));
      const resOhm = 0.065;
      const copperLossW = currentA * currentA * resOhm * 3;
      const windingTempC = Math.round(24 + copperLossW * 1.45);
      const thrustGf = fault === "phase-loss" ? 0 : Math.round((rpm / 1000) ** 2 * (fault === "overprop" ? 13.5 : 8.8));
      const eff = currentA > 0.5 && rpm > 0 ? Math.max(35, Math.round((1 - copperLossW / Math.max(10, voltage * currentA)) * 88)) : 0;
      return {
        n1Pct: Math.min(120, Math.round((rpm / 10000) * 100)),
        n2Pct: rpm,
        thrustKn: thrustGf / 1000 * 0.00981,
        thrustGf,
        currentA,
        voltage,
        sfc: 0,
        thermalEff: eff,
        propEff: 76,
        egtC: windingTempC,
        overheat: windingTempC > 115,
        surging: fault === "phase-loss",
        stations: [
          { code: "Батарея LiPo", pKpa: voltage, tC: 32, vMs: currentA, custom: voltage.toFixed(1) + " В · " + currentA + " А" },
          { code: "Регулятор ESC", pKpa: throttle, tC: Math.round(35 + currentA * 0.9), vMs: 0, custom: "ШИМ " + throttle + "%" },
          { code: "Статор (медь)", pKpa: copperLossW, tC: windingTempC, vMs: 0, custom: "Потери " + Math.round(copperLossW) + " Вт" },
          { code: "Ротор + Винт", pKpa: rpm, tC: 25, vMs: Math.round(rpm * 0.0022), custom: rpm + " об/мин · " + thrustGf + " гс" }
        ],
        status: fault === "phase-loss"
          ? "ОБРЫВ ФАЗЫ ESC: ротор дёргается на месте и не может раскрутиться — немедленно уберите газ в ноль!"
          : windingTempC > 115
            ? "ПЕРЕГРУЗКА ОБМОТКИ (" + currentA + " А, +" + windingTempC + " °C): эмаль провода горит, магниты размагничиваются при +120 °C! Уменьшите диаметр винта или число банок LiPo."
            : "Штатный электропривод: тяга " + thrustGf + " гс при токе " + currentA + " А и КПД мотора " + eff + "%."
      };
    }

    // Brayton cycle for Turbofan & Supersonic Turbojet
    const oprBase = Math.max(4, Math.min(48, Number(p.opr ?? (engineId === "supersonic" ? 11 : 32))));
    const bypass = engineId === "supersonic" ? 0 : Math.max(0, Math.min(12, Number(p.bypass ?? 8.5)));
    const cooling = fault === "no-cool" ? false : p.cooling !== false;
    const abOn = engineId === "supersonic" && fault !== "ab-off" && (p.afterburner !== false);
    const revOn = fault === "reverse" || !!p.reverse;
    const surging = fault === "surge" || fault === "unstart";
    const birdHit = fault === "bird";

    const n2Pct = Math.round(52 + throttle * 0.48);
    const n1Pct = Math.max(0, Math.round((35 + throttle * 0.65) * (birdHit ? 0.72 : 1) * (surging ? 0.65 : 1)));

    // Inlet recovery (0 -> 2)
    const t2K = t0K * (1 + 0.2 * mach * mach);
    const ramPR = Math.pow(1 + 0.2 * mach * mach, 3.5);
    const inletRec = mach <= 1 ? 0.98 : fault === "unstart" ? 0.46 : Math.max(0.68, 1 - 0.075 * Math.pow(mach - 1, 1.35));
    const p2Kpa = p0Kpa * ramPR * inletRec;

    // Compressor (2 -> 3)
    const oprEff = oprBase * Math.pow(n2Pct / 100, 1.65) * (surging ? 0.42 : birdHit ? 0.80 : 1);
    const etaC = surging ? 0.58 : birdHit ? 0.78 : 0.87;
    const p3Kpa = p2Kpa * Math.max(1.2, oprEff);
    const t3K = t2K * (1 + (Math.pow(Math.max(1.2, oprEff), 0.2857) - 1) / etaC);

    // Combustor (3 -> 4)
    const t4Target = Number(p.t4K ?? 1600) * (0.62 + 0.38 * (throttle / 100)) + (birdHit ? 110 : 0);
    const t4K = Math.max(t3K + 80, t4Target);
    const p4Kpa = p3Kpa * 0.95;
    const maxSafeT4 = cooling ? 1830 : 1320;
    const overheat = t4K > maxSafeT4;

    // Fan + Turbine work balance (4 -> 5)
    const fanPR = bypass > 0 ? 1 + 0.62 * (n1Pct / 100) : 1;
    const dtFan = bypass > 0 ? t2K * ((Math.pow(fanPR, 0.2857) - 1) / 0.89) : 0;
    const cpAir = 1005;
    const cpGas = 1155;
    const workReqJ = cpAir * (t3K - t2K) + bypass * cpAir * dtFan;
    const dtTurb = workReqJ / (cpGas * (overheat ? 0.74 : 0.90));
    const t5K = Math.max(t0K + 60, t4K - dtTurb);
    const tr = Math.max(0.18, t5K / t4K);
    const p5Kpa = p4Kpa * Math.pow(tr, 3.8);

    // Afterburner & Nozzle (5 -> 8)
    const t7K = abOn ? Math.max(t5K + 200, 2050) : t5K;
    const p7Kpa = abOn ? p5Kpa * 0.93 : p5Kpa;
    const npr = Math.max(1.05, p7Kpa / p0Kpa);
    const v8 = Math.sqrt(Math.max(0, 2 * cpGas * t7K * 0.93 * (1 - Math.pow(1 / npr, 0.248))));
    const v18 = bypass > 0 ? Math.sqrt(Math.max(0, 2 * cpAir * (t2K + dtFan) * 0.94 * (1 - Math.pow(1 / Math.max(1.02, (p2Kpa * fanPR) / p0Kpa), 0.2857)))) : 0;

    // Mass flow scaled realistically
    const rho0 = (p0Kpa * 1000) / (287.05 * t0K);
    const coreArea = engineId === "supersonic" ? 0.62 : 0.34;
    const mCore = rho0 * Math.max(95, v0 + 135 * (n1Pct / 100)) * coreArea * (surging ? 0.45 : 1);
    const mBypass = mCore * bypass;
    const rawThrustN = mCore * (v8 - v0) + mBypass * (v18 - v0);
    const thrustKn = (revOn ? -0.45 : 1) * (overheat ? 0.58 : 1) * Math.max(0, rawThrustN) / 1000;

    const fuelCore = (mCore * cpGas * Math.max(0, t4K - t3K)) / 43e6;
    const fuelAb = abOn ? (mCore * cpGas * Math.max(0, t7K - t5K)) / 41e6 : 0;
    const totalFuelKgS = fuelCore + fuelAb;
    const sfc = Math.abs(thrustKn) > 0.5 ? (totalFuelKgS * 3600) / (Math.abs(thrustKn) * 101.97) : 0;
    const thermalEff = Math.round(Math.max(12, Math.min(58, (1 - 1 / Math.pow(Math.max(1.5, oprEff * ramPR), 0.2857)) * 100 * (abOn ? 0.76 : 0.88))));
    const vEff = bypass > 0 ? (v8 + bypass * v18) / (1 + bypass) : v8;
    const propEff = v0 > 15 && vEff > v0 ? Math.round((2 * v0 / (vEff + v0)) * 100) : 42;

    let status = "Цикл Брейтона устойчив: тяга " + thrustKn.toFixed(1) + " кН, удельный расход " + sfc.toFixed(2) + " кг/(кгс·ч).";
    if (fault === "unstart") status = "СРЫВ СКАЧКА В ВОЗДУХОЗАБОРНИКЕ (Unstart): ударная волна выброшена наружу, давление на входе рухнуло вдвое, тяга потеряна!";
    else if (surging) status = "ПОМПАЖ КОМПРЕССОРА: срыв потока с лопаток КВД, обратный выброс раскалённых газов во вход и резкие хлопки!";
    else if (birdHit) status = "ПОВРЕЖДЕНИЕ ВЕНТИЛЯТОРА ПТИЦЕЙ: деформация лопаток 1-й ступени, сильная вибрация вала N1 и заброс температуры газов!";
    else if (overheat) status = "РАЗРУШИТЕЛЬНЫЙ ПЕРЕГРЕВ ТВД (" + Math.round(t4K) + " К > предела " + maxSafeT4 + " К): лопатки турбины плавятся и прогорают!";
    else if (revOn) status = "РЕВЕРС ВКЛЮЧЁН: створки перекрыли внешний контур и направили реактивную струю вперёд — тормозная сила " + Math.abs(thrustKn).toFixed(1) + " кН.";

    return {
      n1Pct,
      n2Pct,
      thrustKn,
      sfc,
      thermalEff,
      propEff,
      egtC: Math.round(t5K - 273.15),
      t3C: Math.round(t3K - 273.15),
      t4C: Math.round(t4K - 273.15),
      overheat,
      surging,
      birdHit,
      abOn,
      revOn,
      coneShift: Math.max(0, Math.min(1, (mach - 1.1) / 2.1)),
      stations: [
        { code: "0 · Набегающий поток", pKpa: p0Kpa, tC: Math.round(t0K - 273.15), vMs: Math.round(v0) },
        { code: "2 · Вход / за конусом", pKpa: p2Kpa, tC: Math.round(t2K - 273.15), vMs: Math.round(Math.min(190, v0 * 0.45 + 90)) },
        { code: "3 · За КВД (сжатие)", pKpa: p3Kpa, tC: Math.round(t3K - 273.15), vMs: 135 },
        { code: "4 · Камера сгорания", pKpa: p4Kpa, tC: Math.round(t4K - 273.15), vMs: 260 },
        { code: "5 · За турбиной", pKpa: p5Kpa, tC: Math.round(t5K - 273.15), vMs: 410 },
        { code: "8 · Струя сопла" + (abOn ? " (Форсаж)" : ""), pKpa: p0Kpa, tC: Math.round(t7K - 273.15), vMs: Math.round(v8) }
      ],
      status
    };
  }

  const state = {
    engineId: "turbofan",
    cutDeg: 145,
    params: { ...ENGINES[0].defaults },
    fault: "ok",
    selectedPart: "fan",
    viewHandle: null
  };

  function getEngine(id) {
    return ENGINES.find((e) => e.id === id) || ENGINES[0];
  }

  /**
   * Создаёт полноценную 3D WebGL PBR сцену разреза двигателя на VZField3D (Three.js).
   */
  function mountWebGLEngine(canvas, onPickPart) {
    const T = root.VZField3D;
    if (!T || !T.WebGLRenderer || !canvas) return null;

    let renderer;
    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
    } catch (e) {
      return null;
    }
    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2));
    renderer.toneMapping = T.AgXToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.localClippingEnabled = true;

    const scene = new T.Scene();
    scene.background = new T.Color(0x09111d);

    // Procedural PBR Studio Metallic Environment
    let envRT = null;
    if (T.PMREMGenerator && T.RoomEnvironment) {
      const pmrem = new T.PMREMGenerator(renderer);
      envRT = pmrem.fromScene(new T.RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
      pmrem.dispose();
    }

    const camera = new T.PerspectiveCamera(38, 1.8, 0.1, 100);
    let camYaw = -0.58;
    let camPitch = 0.26;
    let camDist = 6.2;

    const hemi = new T.HemisphereLight(0xdbeafe, 0x1e293b, 0.85);
    scene.add(hemi);
    const keyLight = new T.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);
    const rimLight = new T.DirectionalLight(0x60a5fa, 1.1);
    rimLight.position.set(-5, 2, -4);
    scene.add(rimLight);
    const flameLight = new T.PointLight(0xff6b1a, 4.5, 4.5);
    flameLight.position.set(0.35, 0, 0);
    scene.add(flameLight);

    // Dynamic cutaway clipping plane: slices front-upper quadrant cleanly!
    const clipPlane = new T.Plane(new T.Vector3(0, -0.35, -1).normalize(), 0.02);

    const rootGroup = new T.Group();
    scene.add(rootGroup);

    // Particle stream through engine core & bypass
    const particleCount = 260;
    const pPositions = new Float32Array(particleCount * 3);
    const pColors = new Float32Array(particleCount * 3);
    const pMeta = [];
    for (let i = 0; i < particleCount; i++) {
      const isBypass = i % 3 !== 0;
      pMeta.push({
        x: -2.4 + Math.random() * 5.0,
        ang: Math.random() * Math.PI * 2,
        rNorm: 0.35 + Math.random() * 0.62,
        isBypass
      });
    }
    const pGeo = new T.BufferGeometry();
    pGeo.setAttribute("position", new T.BufferAttribute(pPositions, 3));
    pGeo.setAttribute("color", new T.BufferAttribute(pColors, 3));
    const pMat = new T.PointsMaterial({ size: 0.055, vertexColors: true, transparent: true, opacity: 0.88, blending: T.AdditiveBlending, depthWrite: false });
    const particlePoints = new T.Points(pGeo, pMat);
    scene.add(particlePoints);

    const pickables = [];
    const animRefs = { n1Group: null, n2Group: null, coneMesh: null, flameMesh: null, hptMat: null, revDoors: [], propBlades: [], pistons: [], coils: [], diamonds: [] };
    let builtEngineId = null;

    function tagPick(mesh, partId) {
      mesh.userData.partId = partId;
      pickables.push(mesh);
      return mesh;
    }

    function buildBladedStage(radiusIn, radiusOut, count, chord, twistRad, xPos, mat, partId, bentBird) {
      const grp = new T.Group();
      grp.position.x = xPos;
      const hub = new T.Mesh(new T.CylinderGeometry(radiusIn, radiusIn, chord * 1.15, 28), mat);
      hub.rotation.z = Math.PI / 2;
      grp.add(tagPick(hub, partId));

      const bladeLen = Math.max(0.06, radiusOut - radiusIn);
      const bladeGeo = new T.BoxGeometry(chord * 0.26, bladeLen, chord);
      for (let i = 0; i < count; i++) {
        const holder = new T.Group();
        holder.rotation.x = (i / count) * Math.PI * 2;
        const b = new T.Mesh(bladeGeo, mat);
        b.position.y = radiusIn + bladeLen * 0.5;
        b.rotation.y = twistRad;
        if (bentBird && i % 7 === 0) {
          b.rotation.z = 0.42;
          b.scale.y = 0.78;
        }
        holder.add(tagPick(b, partId));
        grp.add(holder);
      }
      return grp;
    }

    function rebuildGeometry(engineId, bypassVal, birdHit) {
      while (rootGroup.children.length) rootGroup.remove(rootGroup.children[0]);
      pickables.length = 0;
      animRefs.n1Group = new T.Group();
      animRefs.n2Group = new T.Group();
      animRefs.coneMesh = null;
      animRefs.flameMesh = null;
      animRefs.hptMat = null;
      animRefs.revDoors = [];
      animRefs.propBlades = [];
      animRefs.pistons = [];
      animRefs.coils = [];
      animRefs.diamonds = [];
      rootGroup.add(animRefs.n1Group);
      rootGroup.add(animRefs.n2Group);

      const clips = state.cutDeg > 5 ? [clipPlane] : [];
      const matTitanium = new T.MeshPhysicalMaterial({ color: 0xcbd5e1, metalness: 0.92, roughness: 0.22, clearcoat: 0.3 });
      const matNickel = new T.MeshPhysicalMaterial({ color: 0x94a3b8, metalness: 0.88, roughness: 0.28 });
      const matCasing = new T.MeshPhysicalMaterial({ color: 0x475569, metalness: 0.78, roughness: 0.32, side: T.DoubleSide, clippingPlanes: clips });
      const matInnerCase = new T.MeshPhysicalMaterial({ color: 0x64748b, metalness: 0.85, roughness: 0.30, side: T.DoubleSide, clippingPlanes: clips });
      const matCutEdge = new T.MeshBasicMaterial({ color: 0xe87832 });
      const matCombustor = new T.MeshPhysicalMaterial({ color: 0xb45309, metalness: 0.65, roughness: 0.4, side: T.DoubleSide, clippingPlanes: clips });
      const matHpt = new T.MeshPhysicalMaterial({ color: 0xd97706, emissive: 0x7c2d12, emissiveIntensity: 0.55, metalness: 0.8, roughness: 0.3 });
      animRefs.hptMat = matHpt;

      if (engineId === "turbofan") {
        const rFan = 0.82 + Math.min(0.45, (bypassVal || 8.5) * 0.036);
        const rCore = 0.50;

        // Outer Fan Nacelle (cutaway!)
        const nacPts = [
          new T.Vector2(rFan * 0.94, -1.95),
          new T.Vector2(rFan * 1.06, -1.55),
          new T.Vector2(rFan * 1.07, -0.45),
          new T.Vector2(rFan * 0.92, 0.45)
        ];
        const nacGeo = new T.LatheGeometry(nacPts, 48);
        nacGeo.rotateZ(-Math.PI / 2);
        rootGroup.add(tagPick(new T.Mesh(nacGeo, matCasing), "fan"));

        // Core cowling (cutaway!)
        const corePts = [
          new T.Vector2(rCore * 1.02, -1.25),
          new T.Vector2(rCore * 0.86, -0.15),
          new T.Vector2(rCore * 0.92, 0.55),
          new T.Vector2(rCore * 0.88, 1.45),
          new T.Vector2(rCore * 0.58, 2.15)
        ];
        const coreGeo = new T.LatheGeometry(corePts, 44);
        coreGeo.rotateZ(-Math.PI / 2);
        rootGroup.add(tagPick(new T.Mesh(coreGeo, matInnerCase), "hpc"));

        // Nose cone spinner + N1 shaft
        const nose = new T.Mesh(new T.ConeGeometry(0.28, 0.62, 32), new T.MeshPhysicalMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.25 }));
        nose.rotation.z = Math.PI / 2;
        nose.position.x = -1.92;
        animRefs.n1Group.add(tagPick(nose, "fan"));

        const n1Shaft = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, 3.6, 20), matTitanium);
        n1Shaft.rotation.z = Math.PI / 2;
        n1Shaft.position.x = 0.05;
        animRefs.n1Group.add(n1Shaft);

        // Wide-chord Fan + 3 LPC booster stages (N1)
        animRefs.n1Group.add(buildBladedStage(0.26, rFan * 0.98, 22, 0.22, 0.52, -1.52, matTitanium, "fan", birdHit));
        for (let s = 0; s < 3; s++) {
          animRefs.n1Group.add(buildBladedStage(0.24, rCore * 0.94, 26, 0.09, 0.42, -1.12 + s * 0.16, matTitanium, "ipc", false));
        }

        // 6-stage High-Pressure Compressor (N2 hollow shaft!)
        const n2Shaft = new T.Mesh(new T.CylinderGeometry(0.13, 0.13, 1.55, 24), matCutEdge);
        n2Shaft.rotation.z = Math.PI / 2;
        n2Shaft.position.x = 0.05;
        animRefs.n2Group.add(n2Shaft);
        for (let s = 0; s < 6; s++) {
          const rOut = rCore * (0.88 - s * 0.032);
          animRefs.n2Group.add(buildBladedStage(0.22, rOut, 30 + s * 2, 0.075, -0.45, -0.58 + s * 0.13, matNickel, "hpc", false));
        }

        // Annular Combustor + glowing plasma flame ring
        const combShell = new T.Mesh(new T.CylinderGeometry(rCore * 0.84, rCore * 0.84, 0.46, 36, 1, true), matCombustor);
        combShell.rotation.z = Math.PI / 2;
        combShell.position.x = 0.44;
        rootGroup.add(tagPick(combShell, "combustor"));

        const flameMat = new T.MeshBasicMaterial({ color: 0xff7b1c, transparent: true, opacity: 0.82, side: T.DoubleSide, clippingPlanes: clips });
        const flameTorus = new T.Mesh(new T.TorusGeometry(rCore * 0.58, 0.11, 18, 36), flameMat);
        flameTorus.rotation.y = Math.PI / 2;
        flameTorus.position.x = 0.44;
        animRefs.flameMesh = flameTorus;
        rootGroup.add(tagPick(flameTorus, "combustor"));

        // HPT (1 stage on N2) + 4-stage LPT (on N1)
        animRefs.n2Group.add(buildBladedStage(0.22, rCore * 0.80, 34, 0.09, 0.48, 0.78, matHpt, "hpt", false));
        for (let s = 0; s < 4; s++) {
          animRefs.n1Group.add(buildBladedStage(0.18, rCore * (0.82 + s * 0.045), 32, 0.085, 0.44, 1.02 + s * 0.17, matNickel, "lpt", false));
        }

        // Exhaust plug & Reverse blocker doors
        const plug = new T.Mesh(new T.ConeGeometry(0.26, 0.65, 28), matNickel);
        plug.rotation.z = -Math.PI / 2;
        plug.position.x = 2.08;
        rootGroup.add(tagPick(plug, "nozzle"));

        for (let d = 0; d < 4; d++) {
          const piv = new T.Group();
          const ang = (d / 4) * Math.PI * 2 + 0.4;
          piv.position.set(-0.15, Math.cos(ang) * rFan * 0.95, Math.sin(ang) * rFan * 0.95);
          piv.rotation.x = ang;
          const door = new T.Mesh(new T.BoxGeometry(0.42, 0.06, 0.36), matTitanium);
          piv.add(tagPick(door, "nozzle"));
          rootGroup.add(piv);
          animRefs.revDoors.push(piv);
        }

        // Upgrade immediately to high-detail 67k-face Blender PBR turbofan-pd14.glb when served over HTTP!
        if (T.GLTFLoader) {
          if (T.HDRLoader && !scene.userData.hdrRequested) {
            scene.userData.hdrRequested = true;
            try {
              const pmrem = new T.PMREMGenerator(renderer);
              new T.HDRLoader().load("assets/models/pbr/aircraft_workshop_01_1k.hdr", (hdr) => {
                scene.environment = pmrem.fromEquirectangular(hdr).texture;
                hdr.dispose();
              }, undefined, () => {});
            } catch {}
          }
          new T.GLTFLoader().load("assets/models/pbr/turbofan-pd14.glb", (gltf) => {
            if (builtEngineId !== "turbofan") return;
            clearGroup(rootGroup);
            animRefs.n1Group = new T.Group();
            animRefs.n2Group = new T.Group();
            animRefs.revDoors = [];
            rootGroup.add(animRefs.n1Group, animRefs.n2Group);

            const mdl = gltf.scene || gltf.scenes[0];
            mdl.scale.setScalar(1.22);
            const children = mdl.children.slice();
            children.forEach((ch) => {
              const nm = ch.name || "";
              ch.traverse((m) => {
                if (!m.isMesh || !m.material) return;
                const mats = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : [m.material.clone()];
                mats.forEach((mt) => {
                  if (nm === "Nacelle_Right") mt.clippingPlanes = clips;
                  mt.side = T.DoubleSide;
                });
                m.material = Array.isArray(m.material) ? mats : mats[0];
              });
              if (nm === "Rotor_N1_Fan_Booster_LPT") {
                animRefs.n1Group.add(tagPick(ch, "fan"));
              } else if (nm === "Rotor_N2_HPC_HPT") {
                animRefs.n2Group.add(tagPick(ch, "hpc"));
              } else if (nm === "Combustor_Annular") {
                rootGroup.add(tagPick(ch, "combustor"));
              } else if (nm === "Core_Exhaust_Nozzle") {
                rootGroup.add(tagPick(ch, "nozzle"));
              } else if (nm === "Nacelle_Right") {
                ch.position.z -= 0.15;
                rootGroup.add(tagPick(ch, "fan"));
              } else {
                rootGroup.add(tagPick(ch, "fan"));
              }
            });
          }, undefined, () => {});
        }
      } else if (engineId === "supersonic") {
        // Translating inlet shock spike + supersonic core + long afterburner + Mach diamonds!
        const outerGeo = new T.CylinderGeometry(0.62, 0.66, 4.3, 44, 1, true);
        outerGeo.rotateZ(Math.PI / 2);
        outerGeo.translate(0.1, 0, 0);
        rootGroup.add(tagPick(new T.Mesh(outerGeo, matCasing), "hpc"));

        const spike = new T.Mesh(new T.ConeGeometry(0.32, 1.35, 32), matTitanium);
        spike.rotation.z = Math.PI / 2;
        spike.position.x = -2.1;
        animRefs.coneMesh = spike;
        rootGroup.add(tagPick(spike, "cone"));

        const shaft = new T.Mesh(new T.CylinderGeometry(0.10, 0.10, 2.4, 20), matTitanium);
        shaft.rotation.z = Math.PI / 2;
        shaft.position.x = -0.35;
        animRefs.n2Group.add(shaft);

        for (let s = 0; s < 7; s++) {
          animRefs.n2Group.add(buildBladedStage(0.18, 0.56 - s * 0.02, 28, 0.08, 0.44, -1.35 + s * 0.15, matTitanium, "hpc", false));
        }

        const flameMat = new T.MeshBasicMaterial({ color: 0xff6a00, transparent: true, opacity: 0.85, clippingPlanes: clips });
        const comb = new T.Mesh(new T.TorusGeometry(0.38, 0.09, 16, 32), flameMat);
        comb.rotation.y = Math.PI / 2;
        comb.position.x = 0.05;
        animRefs.flameMesh = comb;
        rootGroup.add(tagPick(comb, "combustor"));

        animRefs.n2Group.add(buildBladedStage(0.18, 0.52, 32, 0.10, -0.45, 0.42, matHpt, "hpt", false));

        // Afterburner flameholder rings + Mach diamonds
        for (let r = 0; r < 2; r++) {
          const ring = new T.Mesh(new T.TorusGeometry(0.28 + r * 0.14, 0.025, 12, 32), matNickel);
          ring.rotation.y = Math.PI / 2;
          ring.position.x = 0.92 + r * 0.18;
          rootGroup.add(tagPick(ring, "afterburner"));
        }
        for (let m = 0; m < 5; m++) {
          const dmMat = new T.MeshBasicMaterial({ color: m % 2 === 0 ? 0xff944d : 0x60a5fa, transparent: true, opacity: 0.65, blending: T.AdditiveBlending });
          const dm = new T.Mesh(new T.ConeGeometry(0.36 - m * 0.04, 0.36, 24), dmMat);
          dm.rotation.z = -Math.PI / 2;
          dm.position.x = 2.38 + m * 0.36;
          rootGroup.add(tagPick(dm, "nozzle"));
          animRefs.diamonds.push(dm);
        }
      } else if (engineId === "radial") {
        // 9-cylinder radial engine + cutaway top cylinders + variable-pitch propeller!
        const crankcase = new T.Mesh(new T.CylinderGeometry(0.52, 0.52, 0.68, 32), matCasing);
        crankcase.rotation.z = Math.PI / 2;
        rootGroup.add(tagPick(crankcase, "masterrod"));

        const crankPin = new T.Group();
        animRefs.n1Group.add(crankPin);

        for (let c = 0; c < 9; c++) {
          const ang = (c / 9) * Math.PI * 2;
          const cylGrp = new T.Group();
          cylGrp.rotation.x = ang;
          const isCut = c === 0 || c === 1 || c === 8;
          const cylMat = isCut ? matCasing : matNickel;
          const barrel = new T.Mesh(new T.CylinderGeometry(0.20, 0.19, 0.72, 24, 1, isCut), cylMat);
          barrel.position.y = 0.86;
          cylGrp.add(tagPick(barrel, "cylinders"));

          // Cooling fins
          for (let f = 0; f < 5; f++) {
            const fin = new T.Mesh(new T.CylinderGeometry(0.24, 0.24, 0.02, 24), cylMat);
            fin.position.y = 0.68 + f * 0.10;
            cylGrp.add(fin);
          }

          // Moving aluminum piston + connecting rod
          const piston = new T.Mesh(new T.CylinderGeometry(0.175, 0.175, 0.20, 20), matTitanium);
          piston.position.y = 0.82;
          cylGrp.add(tagPick(piston, "pistons"));
          const spark = new T.Mesh(new T.SphereGeometry(0.08, 12, 12), new T.MeshBasicMaterial({ color: 0xff8800, transparent: true, opacity: 0 }));
          spark.position.y = 1.12;
          cylGrp.add(spark);
          animRefs.pistons.push({ mesh: piston, spark, ang });
          rootGroup.add(cylGrp);
        }

        // 3-blade Variable Pitch Propeller (ВИШ)
        const hub = new T.Mesh(new T.ConeGeometry(0.24, 0.45, 24), matTitanium);
        hub.rotation.z = Math.PI / 2;
        hub.position.x = -0.82;
        animRefs.n1Group.add(tagPick(hub, "prop"));
        for (let b = 0; b < 3; b++) {
          const holder = new T.Group();
          holder.position.x = -0.68;
          holder.rotation.x = (b / 3) * Math.PI * 2;
          const pivot = new T.Group();
          const blade = new T.Mesh(new T.BoxGeometry(0.05, 1.38, 0.20), new T.MeshPhysicalMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.35 }));
          blade.position.y = 0.78;
          pivot.add(tagPick(blade, "prop"));
          holder.add(pivot);
          animRefs.n1Group.add(holder);
          animRefs.propBlades.push(pivot);
        }
      } else {
        // BLDC Outrunner 2212 + 12 copper stator coils + 14 NdFeB magnets + propeller!
        const shaft = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 2.2, 20), matTitanium);
        shaft.rotation.z = Math.PI / 2;
        animRefs.n1Group.add(shaft);

        // 12 copper stator teeth
        for (let k = 0; k < 12; k++) {
          const ang = (k / 12) * Math.PI * 2;
          const coilMat = new T.MeshPhysicalMaterial({ color: 0xd97706, emissive: 0x000000, metalness: 0.75, roughness: 0.28 });
          const tooth = new T.Mesh(new T.BoxGeometry(0.55, 0.34, 0.14), coilMat);
          tooth.position.set(0.15, Math.cos(ang) * 0.42, Math.sin(ang) * 0.42);
          tooth.rotation.x = ang;
          rootGroup.add(tagPick(tooth, "stator"));
          animRefs.coils.push({ mesh: tooth, mat: coilMat, phase: k % 3 });
        }

        // Outer rotating bell + N/S permanent magnets
        const bell = new T.Mesh(new T.CylinderGeometry(0.76, 0.76, 0.72, 36, 1, true), matCasing);
        bell.rotation.z = Math.PI / 2;
        bell.position.x = 0.15;
        animRefs.n1Group.add(tagPick(bell, "bell"));
        for (let m = 0; m < 14; m++) {
          const ang = (m / 14) * Math.PI * 2;
          const magMat = new T.MeshPhysicalMaterial({ color: m % 2 === 0 ? 0xef4444 : 0x3b82f6, metalness: 0.5, roughness: 0.3, clippingPlanes: clips });
          const mag = new T.Mesh(new T.BoxGeometry(0.62, 0.06, 0.16), magMat);
          mag.position.set(0.15, Math.cos(ang) * 0.70, Math.sin(ang) * 0.70);
          mag.rotation.x = ang;
          animRefs.n1Group.add(tagPick(mag, "bell"));
        }

        // 2-blade RC propeller
        for (let b = 0; b < 2; b++) {
          const holder = new T.Group();
          holder.position.x = -0.78;
          holder.rotation.x = b * Math.PI;
          const blade = new T.Mesh(new T.BoxGeometry(0.04, 1.32, 0.18), new T.MeshPhysicalMaterial({ color: 0xe87832, roughness: 0.35 }));
          blade.position.y = 0.68;
          blade.rotation.y = 0.35;
          holder.add(tagPick(blade, "prop"));
          animRefs.n1Group.add(holder);
        }
      }
      builtEngineId = engineId;
    }

    // Orbit drag + wheel zoom + click raycast
    let dragging = false, moved = false, sx = 0, sy = 0;
    canvas.addEventListener("pointerdown", (e) => {
      dragging = true; moved = false; sx = e.clientX; sy = e.clientY;
      canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.hypot(dx, dy) > 4) moved = true;
      sx = e.clientX; sy = e.clientY;
      camYaw -= dx * 0.008;
      camPitch = Math.max(-0.85, Math.min(1.15, camPitch + dy * 0.007));
    });
    canvas.addEventListener("pointerup", (e) => {
      dragging = false;
      if (!moved && onPickPart) {
        const rect = canvas.getBoundingClientRect();
        const mouse = new T.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
        const ray = new T.Raycaster();
        ray.setFromCamera(mouse, camera);
        const hits = ray.intersectObjects(pickables, false);
        const hit = hits.find((h) => h.object.userData?.partId);
        if (hit) onPickPart(hit.object.userData.partId);
      }
    });
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      camDist = Math.max(3.2, Math.min(10.5, camDist + e.deltaY * 0.004));
    }, { passive: false });

    let raf = 0;
    let clock = 0;

    function frame() {
      if (!canvas.isConnected) { renderer.dispose(); return; }
      const w = Math.max(300, canvas.clientWidth || 700);
      const h = Math.max(280, canvas.clientHeight || 400);
      if (canvas.width !== Math.round(w * Math.min(root.devicePixelRatio || 1, 2)) || canvas.height !== Math.round(h * Math.min(root.devicePixelRatio || 1, 2))) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }

      const thermo = computeEngineThermo(state.engineId, { ...state.params, fault: state.fault });
      const wantKey = state.engineId + ":" + (state.engineId === "turbofan" ? Math.round((state.params.bypass || 8.5) * 2) : 0) + ":" + (state.fault === "bird" ? 1 : 0);
      if (builtEngineId !== wantKey) {
        rebuildGeometry(state.engineId, state.params.bypass, state.fault === "bird");
        builtEngineId = wantKey;
      }

      // Update cutaway plane offset from slider (0..180 deg)
      const cutNorm = state.cutDeg / 180;
      clipPlane.constant = 1.15 - cutNorm * 1.45;

      clock += 0.016;
      const n1Speed = (thermo.n1Pct / 100) * 0.28;
      const n2Speed = state.engineId === "turbofan" || state.engineId === "supersonic" ? (thermo.n2Pct / 100) * 0.42 : n1Speed;

      if (animRefs.n1Group) animRefs.n1Group.rotation.x += n1Speed;
      if (animRefs.n2Group) animRefs.n2Group.rotation.x -= n2Speed;

      // Shake camera / engine slightly during compressor surge or bird strike!
      const vib = (thermo.surging ? 0.035 : 0) + (thermo.birdHit ? 0.022 : 0);
      rootGroup.position.y = vib ? Math.sin(clock * 48) * vib : 0;
      rootGroup.position.z = vib ? Math.cos(clock * 41) * vib : 0;

      // Dynamic HPT glow & combustor pulse
      if (animRefs.hptMat) {
        animRefs.hptMat.emissive.setHex(thermo.overheat ? 0xff3b1f : 0x9a3412);
        animRefs.hptMat.emissiveIntensity = thermo.overheat ? 1.8 + Math.sin(clock * 18) * 0.4 : Math.max(0.15, (state.params.throttle / 100) * 0.9);
      }
      if (animRefs.flameMesh) {
        const pulse = thermo.surging ? (0.4 + Math.abs(Math.sin(clock * 22)) * 1.4) : (0.88 + Math.sin(clock * 30) * 0.10);
        animRefs.flameMesh.scale.set(pulse, 1, 1);
        animRefs.flameMesh.position.x = thermo.surging ? -0.65 + Math.sin(clock * 16) * 0.85 : (state.engineId === "supersonic" ? 0.05 : 0.44);
      }
      flameLight.intensity = (state.params.throttle / 100) * (thermo.abOn ? 7.5 : 4.2);

      // Supersonic spike translation & Mach diamonds
      if (animRefs.coneMesh) {
        animRefs.coneMesh.position.x = -1.75 - (thermo.coneShift || 0) * 0.55;
      }
      animRefs.diamonds.forEach((dm, idx) => {
        dm.visible = !!thermo.abOn && !thermo.surging;
        dm.scale.y = 0.9 + Math.sin(clock * 25 + idx) * 0.1;
        dm.scale.z = dm.scale.y;
      });

      // Reverse thrust doors
      animRefs.revDoors.forEach((piv) => {
        piv.rotation.z = thermo.revOn ? -0.82 : 0;
      });

      // Radial engine pistons & variable pitch blades
      if (animRefs.pistons.length) {
        const crankAng = animRefs.n1Group.rotation.x;
        animRefs.pistons.forEach((p) => {
          const phase = crankAng + p.ang;
          p.mesh.position.y = 0.80 + Math.cos(phase) * 0.16;
          const firing = Math.cos(phase * 0.5) > 0.94 && !thermo.feathered;
          p.spark.material.opacity = firing ? 0.92 : 0;
        });
        const pitchRad = ((thermo.pitchDeg || 22) * Math.PI) / 180;
        animRefs.propBlades.forEach((pv) => { pv.rotation.y = pitchRad; });
      }

      // BLDC 3-phase PWM coil commutation & overheat darkening
      if (animRefs.coils.length) {
        const activePhase = Math.floor(clock * (4 + state.params.throttle * 0.25)) % 3;
        animRefs.coils.forEach((c) => {
          if (thermo.overheat) {
            c.mat.color.setHex(0x451a03);
            c.mat.emissive.setHex(0xdc2626);
            c.mat.emissiveIntensity = 0.65;
          } else {
            c.mat.color.setHex(0xd97706);
            c.mat.emissive.setHex(c.phase === activePhase && state.fault !== "phase-loss" ? 0x38bdf8 : 0x000000);
            c.mat.emissiveIntensity = 0.55;
          }
        });
      }

      // Update 3D flow particles
      particlePoints.visible = state.engineId === "turbofan" || state.engineId === "supersonic";
      if (particlePoints.visible) {
        const rBypassMax = state.engineId === "turbofan" ? 0.78 + Math.min(0.4, (state.params.bypass || 8.5) * 0.03) : 0.55;
        const dir = thermo.surging ? Math.sin(clock * 14) : 1;
        for (let i = 0; i < particleCount; i++) {
          const pm = pMeta[i];
          const spd = (0.025 + (state.params.throttle / 100) * 0.085) * (pm.isBypass ? 0.82 : 1.25);
          pm.x += spd * dir;
          if (pm.x > 2.8) pm.x = -2.4;
          if (pm.x < -2.5) pm.x = 2.6;
          pm.ang += pm.isBypass ? 0.02 : 0.08;

          const useBypass = state.engineId === "turbofan" && pm.isBypass;
          const r = useBypass ? (0.56 + pm.rNorm * (rBypassMax - 0.56)) : (0.20 + pm.rNorm * 0.26);
          const revDeflect = thermo.revOn && pm.x > -0.1 ? (pm.x + 0.1) * 1.4 : 0;
          pPositions[i * 3] = thermo.revOn && pm.x > 0.1 ? 0.1 - (pm.x - 0.1) * 0.8 : pm.x;
          pPositions[i * 3 + 1] = Math.cos(pm.ang) * (r + revDeflect);
          pPositions[i * 3 + 2] = Math.sin(pm.ang) * (r + revDeflect);

          // Color by thermodynamic temperature along engine axis!
          let cr = 0.25, cg = 0.68, cb = 1.0; // Cold blue intake
          if (!useBypass) {
            if (pm.x > -0.6 && pm.x <= 0.25) { cr = 0.98; cg = 0.78; cb = 0.22; } // Compressed hot yellow
            else if (pm.x > 0.25 && pm.x <= 1.2) { cr = 1.0; cg = 0.38; cb = 0.08; } // Combustion orange-red
            else if (pm.x > 1.2) { cr = thermo.abOn ? 1.0 : 0.95; cg = thermo.abOn ? 0.55 : 0.45; cb = thermo.abOn ? 0.85 : 0.20; }
          }
          pColors[i * 3] = cr; pColors[i * 3 + 1] = cg; pColors[i * 3 + 2] = cb;
        }
        pGeo.attributes.position.needsUpdate = true;
        pGeo.attributes.color.needsUpdate = true;
      }

      camera.position.set(
        Math.sin(camYaw) * Math.cos(camPitch) * camDist,
        Math.sin(camPitch) * camDist,
        Math.cos(camYaw) * Math.cos(camPitch) * camDist
      );
      camera.lookAt(0.1, 0, 0);
      renderer.render(scene, camera);
      raf = root.requestAnimationFrame(frame);
    }

    raf = root.requestAnimationFrame(frame);
    return {
      destroy() {
        if (raf) root.cancelAnimationFrame(raf);
        if (envRT) envRT.dispose();
        renderer.dispose();
      }
    };
  }

  function renderNavList(listHost, onSelect) {
    if (!listHost) return;
    const wrap = document.createElement("div");
    wrap.className = "st-nav-list";
    for (const eng of ENGINES) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lesson-btn";
      btn.setAttribute("aria-current", String(eng.id === state.engineId));
      btn.innerHTML =
        '<span class="ln">3D</span>' +
        '<span><b>' + esc(eng.name) + '</b><span>' + esc(eng.sub) + '</span></span>';
      btn.onclick = () => {
        state.engineId = eng.id;
        state.params = { ...eng.defaults };
        state.fault = "ok";
        state.selectedPart = Object.keys(eng.parts)[0];
        if (onSelect) onSelect(eng.id);
      };
      wrap.append(btn);
    }
    listHost.append(wrap);
  }

  function renderView(host, engineId, onRefresh) {
    if (!host) return;
    if (state.viewHandle) { state.viewHandle.destroy(); state.viewHandle = null; }
    if (engineId && engineId !== state.engineId) {
      const engNew = getEngine(engineId);
      state.engineId = engNew.id;
      state.params = { ...engNew.defaults };
      state.fault = "ok";
      state.selectedPart = Object.keys(engNew.parts)[0];
    }
    const eng = getEngine(state.engineId);
    if (!eng.parts[state.selectedPart]) state.selectedPart = Object.keys(eng.parts)[0];
    const partInfo = eng.parts[state.selectedPart];
    const thermo = computeEngineThermo(eng.id, { ...state.params, fault: state.fault });

    const specificSlidersHtml = eng.id === "turbofan"
      ? '<label class="ec-ctl"><span>Степень сжатия КВД (πк) <output data-ec-out="opr">' + state.params.opr + '</output></span><input type="range" data-ec-param="opr" min="8" max="45" step="1" value="' + state.params.opr + '"></label>' +
        '<label class="ec-ctl"><span>Двухконтурность (m) <output data-ec-out="bypass">' + state.params.bypass + '</output></span><input type="range" data-ec-param="bypass" min="0.5" max="11.5" step="0.5" value="' + state.params.bypass + '"></label>' +
        '<label class="ec-ctl"><span>Температура газов T4* <output data-ec-out="t4K">' + state.params.t4K + ' К</output></span><input type="range" data-ec-param="t4K" min="1100" max="1950" step="20" value="' + state.params.t4K + '"></label>'
      : eng.id === "supersonic"
        ? '<label class="ec-ctl"><span>Скорость полёта <output data-ec-out="mach">' + state.params.mach.toFixed(2) + ' М</output></span><input type="range" data-ec-param="mach" min="0.8" max="3.2" step="0.1" value="' + state.params.mach + '"></label>' +
          '<label class="ec-ctl"><span>Высота эшелона <output data-ec-out="altKm">' + state.params.altKm + ' км</output></span><input type="range" data-ec-param="altKm" min="1" max="24" step="1" value="' + state.params.altKm + '"></label>' +
          '<label class="ec-ctl"><span>Температура перед ТВД <output data-ec-out="t4K">' + state.params.t4K + ' К</output></span><input type="range" data-ec-param="t4K" min="1150" max="1950" step="25" value="' + state.params.t4K + '"></label>'
        : eng.id === "radial"
          ? '<label class="ec-ctl"><span>Шаг лопастей ВИШ <output data-ec-out="pitchDeg">' + state.params.pitchDeg + '°</output></span><input type="range" data-ec-param="pitchDeg" min="10" max="86" step="2" value="' + state.params.pitchDeg + '"></label>' +
            '<label class="ec-ctl"><span>Высота полёта <output data-ec-out="altKm">' + state.params.altKm + ' км</output></span><input type="range" data-ec-param="altKm" min="0" max="6" step="0.5" value="' + state.params.altKm + '"></label>'
          : '';

    host.innerHTML =
      '<div class="ec-page">' +
        '<header class="ec-hero">' +
          '<div class="ec-hero-copy">' +
            '<span class="llab-badge">3D WEBGL РАЗРЕЗ ДВИГАТЕЛЯ · ЖИВАЯ ТЕРМОГАЗОДИНАМИКА</span>' +
            '<h1>' + esc(eng.name) + '</h1>' +
            '<p class="ec-lead">' + esc(eng.sub) + '</p>' +
            '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px">' +
              (VZ.teacherDeck ? '<button type="button" class="btn btn-primary btn-sm" id="ec-open-deck">Презентация учителю (7 слайдов)</button>' : '') +
              (VZ.lessons?.openXray ? '<button type="button" class="btn btn-ghost btn-sm" id="ec-open-xray">Узлы самолёта с этим двигателем →</button>' : '') +
            '</div>' +
          '</div>' +
          '<figure class="ec-ref-photo"><img src="' + esc(eng.photo) + '" alt="' + esc(eng.photoCaption) + '"><figcaption>' + esc(eng.photoCaption) + '</figcaption></figure>' +
        '</header>' +

        '<section class="ec-bench">' +
          '<div class="ec-top-controls">' +
            '<label class="ec-ctl"><span>РУД (подача топлива / мощность) <output id="ec-thr-out">' + state.params.throttle + '%</output></span><input type="range" id="ec-throttle" min="0" max="105" step="1" value="' + state.params.throttle + '"></label>' +
            '<label class="ec-ctl"><span>3D-вырез корпуса <output id="ec-cut-out">' + state.cutDeg + '°</output></span><input type="range" id="ec-cut" min="0" max="180" step="5" value="' + state.cutDeg + '"></label>' +
            specificSlidersHtml +
          '</div>' +

          '<div class="ec-stage-grid">' +
            '<div class="ec-webgl-wrap">' +
              '<canvas id="ec-webgl" class="ec-webgl" aria-label="3D-разрез работающего двигателя"></canvas>' +
              '<div class="ec-hud-strip" id="ec-hud-strip"></div>' +
              '<div class="ec-canvas-hint">Вращайте 3D-разрез мышью · Колёсико — зум · Кликните по любой ступени или валу прямо внутри двигателя</div>' +
            '</div>' +

            '<aside class="ec-inspector">' +
              '<div class="ec-part-pills">' +
                Object.entries(eng.parts).map(([pid, info]) =>
                  '<button type="button" class="ec-part-btn" data-ec-part="' + pid + '" aria-pressed="' + (pid === state.selectedPart) + '">' + esc(info.title) + '</button>'
                ).join("") +
              '</div>' +
              '<div class="ec-part-card" id="ec-part-card">' +
                '<h3>' + esc(partInfo.title) + '</h3>' +
                '<div class="ec-mat">Сплав / конструкция: <b>' + esc(partInfo.mat) + '</b></div>' +
                '<p>' + esc(partInfo.desc) + '</p>' +
              '</div>' +
            '</aside>' +
          '</div>' +

          '<div class="ec-stations-wrap">' +
            '<div class="ec-stations-title">Параметры потока по сечениям двигателя (расчёт в реальном времени)</div>' +
            '<div class="ec-stations" id="ec-stations"></div>' +
          '</div>' +

          '<div class="ec-faults-bar">' +
            '<div class="ec-faults-head"><strong>Испытательный стенд: «Что будет, если изменить режим или вызвать отказ?»</strong></div>' +
            '<div class="ec-fault-btns">' +
              eng.faults.map((f) =>
                '<button type="button" class="ec-fault-btn" data-ec-fault="' + f.id + '" aria-pressed="' + (state.fault === f.id) + '">' + esc(f.label) + '</button>'
              ).join("") +
            '</div>' +
            '<div class="ec-status" id="ec-status"></div>' +
          '</div>' +
        '</section>' +
      '</div>';

    function updateReadouts() {
      const th = computeEngineThermo(eng.id, { ...state.params, fault: state.fault });
      const hud = host.querySelector("#ec-hud-strip");
      if (hud) {
        hud.innerHTML =
          '<div class="ec-kpi"><span>' + (eng.id === "bldc" ? "Тяга винта" : "Тяга стенда") + '</span><b>' + (eng.id === "bldc" ? th.thrustGf + " гс" : th.thrustKn.toFixed(1) + " кН") + '</b></div>' +
          '<div class="ec-kpi"><span>' + (eng.id === "radial" || eng.id === "bldc" ? "Обороты вала" : "Обороты N1 / N2") + '</span><b>' + (eng.id === "radial" || eng.id === "bldc" ? th.n2Pct + " об/мин" : th.n1Pct + "% / " + th.n2Pct + "%") + '</b></div>' +
          '<div class="ec-kpi ' + (th.overheat ? "is-hot" : "") + '"><span>' + (eng.id === "bldc" ? "Нагрев обмотки" : eng.id === "radial" ? "Темп. головок" : "Темп. газов (ТВД)") + '</span><b>' + (th.t4C != null ? (th.t4C >= 0 ? "+" : "") + th.t4C : "+" + th.egtC) + ' °C</b></div>' +
          '<div class="ec-kpi"><span>КПД (терм. / полётн.)</span><b>' + th.thermalEff + '% / ' + th.propEff + '%</b></div>';
      }
      const stBox = host.querySelector("#ec-stations");
      if (stBox) {
        stBox.innerHTML = th.stations.map((s) =>
          '<div class="ec-st-cell">' +
            '<span class="ec-st-code">' + esc(s.code) + '</span>' +
            (s.custom
              ? '<strong>' + esc(s.custom) + '</strong><small>Темп.: +' + s.tC + ' °C</small>'
              : '<strong>' + s.pKpa.toFixed(0) + ' кПа · ' + (s.tC >= 0 ? "+" : "") + s.tC + ' °C</strong><small>Поток: ' + s.vMs + ' м/с</small>') +
          '</div>'
        ).join("");
      }
      const statusEl = host.querySelector("#ec-status");
      if (statusEl) {
        statusEl.className = "ec-status " + (th.overheat || th.surging || th.birdHit ? "is-danger" : "is-ok");
        statusEl.textContent = th.status;
      }
    }

    function selectPart(partId) {
      if (!eng.parts[partId]) return;
      state.selectedPart = partId;
      host.querySelectorAll("[data-ec-part]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.ecPart === partId)));
      const p = eng.parts[partId];
      const card = host.querySelector("#ec-part-card");
      if (card) {
        card.innerHTML = '<h3>' + esc(p.title) + '</h3><div class="ec-mat">Сплав / конструкция: <b>' + esc(p.mat) + '</b></div><p>' + esc(p.desc) + '</p>';
      }
    }

    updateReadouts();
    const glCanvas = host.querySelector("#ec-webgl");
    state.viewHandle = mountWebGLEngine(glCanvas, selectPart);

    host.querySelector("#ec-throttle").oninput = (e) => {
      state.params.throttle = Number(e.target.value);
      host.querySelector("#ec-thr-out").textContent = state.params.throttle + "%";
      updateReadouts();
    };
    host.querySelector("#ec-cut").oninput = (e) => {
      state.cutDeg = Number(e.target.value);
      host.querySelector("#ec-cut-out").textContent = state.cutDeg + "°";
    };
    host.querySelectorAll("[data-ec-param]").forEach((inp) => {
      inp.oninput = () => {
        const k = inp.dataset.ecParam;
        state.params[k] = Number(inp.value);
        const out = host.querySelector('[data-ec-out="' + k + '"]');
        if (out) {
          const suffix = k === "t4K" ? " К" : k === "mach" ? " М" : k === "altKm" ? " км" : k === "pitchDeg" ? "°" : "";
          out.textContent = (k === "mach" ? state.params[k].toFixed(2) : state.params[k]) + suffix;
        }
        updateReadouts();
      };
    });
    host.querySelectorAll("[data-ec-part]").forEach((btn) => {
      btn.onclick = () => selectPart(btn.dataset.ecPart);
    });
    host.querySelectorAll("[data-ec-fault]").forEach((btn) => {
      btn.onclick = () => {
        state.fault = btn.dataset.ecFault;
        host.querySelectorAll("[data-ec-fault]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
        updateReadouts();
      };
    });
    host.querySelector("#ec-open-deck")?.addEventListener("click", () => VZ.teacherDeck?.open?.("engine-" + eng.id));
    host.querySelector("#ec-open-xray")?.addEventListener("click", () => {
      const xMap = { turbofan: "an225", supersonic: "sr71", radial: "school-glider", bldc: "school-glider" };
      VZ.lessons?.openXray?.(xMap[eng.id] || "tu144");
    });
  }

  VZ.engineCutaway = {
    ENGINES,
    getEngine,
    computeEngineThermo,
    renderNavList,
    renderView,
    get activeId() { return state.engineId; },
    set activeId(v) { state.engineId = v; }
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
