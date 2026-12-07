(function (root) {
  "use strict";
  root.VZ = root.VZ || {};
  const VZ = root.VZ;

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[ch]));
  }

  const AIRCRAFT = [
    {
      id: "tu144",
      name: "Ту-144 (СССР / NASA ЛЛ)",
      era: "1968 · 2,15 Маха",
      photo: "assets/photos/archive/tu144-nasa.webp",
      shape: "delta",
      engineCutawayId: "supersonic",
      rescueId: null,
      storyId: "tu144-concorde",
      summary: "Первый в мире сверхзвуковой пассажирский лайнер с двойным треугольным крылом, отклоняемым носом и выдвижными «усами» (ПГО).",
      specs: { span: "28,8 м", length: "65,7 м", speed: "2430 км/ч", material: "Дюраль ВАД-23 + титан на кромках" },
      hotspots: [
        { id: "nose", x: 0.12, y: 0.50, pos3d: [-2.85, -0.08, 0.0], layer: "control", name: "Отклоняемый носовой обтекатель", what: "На взлёте и посадке нос опускается вниз на 17°, чтобы пилоты видели полосу при большом угле атаки треугольного крыла.", material: "Стеклопластик + титановый каркас", failEffect: "Без опускания носа лётчики на посадке видят перед собой только небо — полоса полностью перекрыта!" },
        { id: "canard", x: 0.24, y: 0.36, pos3d: [-1.85, 0.16, 0.52], layer: "control", name: "Выдвижные «усы» (ПГО)", what: "Переднее горизонтальное оперение за кабиной выпускается на взлёте и посадке: снижает посадочную скорость с 360 до 315 км/ч!", material: "Высокопрочный алюминий + титановые оси", failEffect: "Посадочная скорость вырастет на 45 км/ч, потребуется предельная длина полосы и тормозные парашюты." },
        { id: "wing", x: 0.56, y: 0.28, pos3d: [0.35, 0.0, 1.35], layer: "frame", name: "Двойное треугольное крыло (кессон)", what: "Тонкий профиль с крутым наплывом разрезает ударную волну на 2 Махах и создаёт мощные несущие жгуты-вихри на посадке.", material: "Монолитные фрезерованные панели + титановый носок", failEffect: "При кинетическом нагреве свыше +130…+150 °C обычный алюминий теряет ресурс — нагруженные зоны усилены титаном." },
        { id: "fuel", x: 0.52, y: 0.50, pos3d: [0.25, 0.02, -0.75], layer: "fuel", name: "Система балансировочной перекачки топлива", what: "На сверхзвуке аэродинамический фокус сдвигается назад — насосы автоматически перекачивают керосин в хвостовой бак!", material: "17 герметичных кессон-баков и 4 магистрали", failEffect: "Без перекачки топлива самолёт стремится опустить нос — элевонам приходится стоять вверх, резко растит сопротивление." },
        { id: "engines", x: 0.72, y: 0.62, pos3d: [1.05, -0.32, 0.58], layer: "engines", name: "4 двигателя в подкрыльевых пакетах", what: "На Ту-144Д стояли экономичные бесфорсажные РД-36-51А с длинными регулируемыми воздухозаборниками для крейсера 2 Маха.", material: "Жаропрочные никелевые и титановые сплавы", failEffect: "Помпаж одного двигателя на 2 Махах вызывает скачок давления в соседнем канале — спасают автоматические створки перепуска." }
      ],
      faults: [
        { id: "ok", label: "Штатный сверхзвук (2,0 Маха)", affected: [], tone: "ok", title: "Все системы в норме", text: "Нос поднят в обтекаемое положение, «усы» убраны в корпус, топливо смещено к хвосту для балансировки, все 4 двигателя дают ровную тягу." },
        { id: "canard-jam", label: "Выпуск носа и «усов» ПГО (посадка)", affected: ["canard"], tone: "warn", title: "Посадочная конфигурация / отказ ПГО", text: "Нос опущен на 17°. Если «усы» не вышли, скорость касания вырастает до 355 км/ч — экипаж выпускает тормозные парашюты сразу после касания!" },
        { id: "fuel-trim", label: "Отказ перекачки топлива на 2 Махах", affected: ["fuel"], tone: "danger", title: "Смещение центровки относительно фокуса!", text: "На сверхзвуке подъёмная сила уходит назад. Без перекачки топлива элевонам приходится сильно отклоняться — экипаж переходит на дозвук." },
        { id: "eng-surge", label: "Помпаж внешнего двигателя №4", affected: ["engines"], tone: "danger", title: "Асимметрия тяги на сверхзвуке", text: "Автоматика мгновенно открывает створки перепуска воздуха, экипаж гасит двигатель и уводит лайнер на безопасный дозвуковой эшелон." }
      ]
    },
    {
      id: "an225",
      name: "Ан-225 «Мрия» (СССР)",
      era: "1988 · 640 тонн",
      photo: "assets/photos/archive/an225-mriya.webp",
      shape: "heavy",
      engineCutawayId: "turbofan",
      rescueId: null,
      storyId: "an225-mriya",
      summary: "Крупнейший грузовой самолёт в истории, созданный в СССР для воздушного старта и перевозки орбитального корабля «Буран».",
      specs: { span: "88,4 м", length: "84,0 м", speed: "850 км/ч", material: "Высокопрочный алюминий + титановые балки" },
      hotspots: [
        { id: "nose-ramp", x: 0.14, y: 0.50, pos3d: [-2.65, -0.05, 0.0], layer: "frame", name: "Откидная носовая грузовая рампа", what: "Нос поднимается вверх на гидроцилиндрах, а передние стойки «приседают» («поклон слона») для загрузки 250 тонн груза.", material: "Силовой титаново-дюралевый шпангоут", failEffect: "При негерметичном замке рампы автоматика блокирует взлётный режим." },
        { id: "center-wing", x: 0.45, y: 0.42, pos3d: [-0.25, 0.36, 0.0], layer: "frame", name: "Мощный центроплан и узлы «Бурана»", what: "Многолонжеронный кессон крыла размахом 88,4 м несёт 640 т взлётной массы и внешние силовые опоры для 80-тонного «Бурана».", material: "Прессованные панели и титановые фитинги", failEffect: "Четырёхкратное резервирование силовых элементов исключает усталостное разрушение." },
        { id: "engines6", x: 0.46, y: 0.24, pos3d: [-0.15, -0.18, 1.65], layer: "engines", name: "6 двухконтурных двигателей Д-18Т", what: "Шесть ТРДД на подкрыльевых пилонах развивают суммарную тягу 140,5 тс — гигант продолжает взлёт даже при отказе любого двигателя!", material: "Титановый вентилятор Ø 2,33 м", failEffect: "Отказ крайнего двигателя компенсируется запасом остальных пяти и мощными разнесёнными рулями направления." },
        { id: "gear32", x: 0.52, y: 0.62, pos3d: [0.15, -0.52, 0.38], layer: "fuel", name: "32-колёсное многоопорное шасси", what: "7 рядов основных тележек по каждому борту (28 колёс + 4 носовых) распределяют давление на бетон обычных аэродромов.", material: "Высокопрочная хромоникелевая сталь 30ХГСНА", failEffect: "Задние четыре ряда тележек сделаны самоориентирующимися для разворота на полосе шириной 60 м!" },
        { id: "twin-tail", x: 0.87, y: 0.34, pos3d: [2.35, 0.52, 0.95], layer: "control", name: "Двухкилевое Н-образное оперение", what: "Обычный центральный киль попал бы в мощный вихревой след за «Бураном»! Разнесённые шайбы-кили работают в чистом потоке.", material: "Кессон из алюминиевых сплавов и композитов", failEffect: "С одним килем при грузе на спине возник бы опасный бафтинг (тряска хвоста)." }
      ],
      faults: [
        { id: "ok", label: "Штатный полёт с грузом 200 т", affected: [], tone: "ok", title: "Все 6 двигателей и 32 колеса в норме", text: "Шесть Д-18Т работают синхронно, четыре независимые гидросистемы дублируют все рули." },
        { id: "one-eng", label: "Отказ крайнего двигателя №6 на взлёте", affected: ["engines6"], tone: "warn", title: "Спасает 6-двигательный запас тяги!", text: "5 оставшихся двигателей сохраняют 83% суммарной тяги! Двухкилевое оперение легко парирует разворачивающий момент." },
        { id: "center-tail-whatif", label: "Что если поставить один киль (с грузом на спине)?", affected: ["twin-tail"], tone: "danger", title: "Вихревое затенение центрального киля!", text: "Спутная струя от «Бурана» бьёт в центральную плоскость симметрии. Именно поэтому инженеры Антонова разнесли два киля по краям стабилизатора!" }
      ]
    },
    {
      id: "ekranoplan",
      name: "Экраноплан КМ (СССР)",
      era: "1966 · «Каспийский монстр»",
      photo: "assets/photos/exhibits/ekranoplan-km-1966.webp",
      shape: "ekranoplan",
      engineCutawayId: "turbofan",
      rescueId: null,
      storyId: "ekranoplan-km",
      summary: "Крылатый корабль Ростислава Алексеева: летел в 3–4 метрах над волнами Каспия со скоростью 500 км/ч на динамической воздушной подушке.",
      specs: { span: "37,6 м", length: "92,0 м", speed: "500 км/ч", material: "Морской сплав АМг-61 (не ржавеет в море)" },
      hotspots: [
        { id: "bow-jets", x: 0.22, y: 0.44, pos3d: [-1.75, 0.24, 0.58], layer: "engines", name: "8 носовых двигателей поддува", what: "На разбеге поворотные сопла направляют раскалённую струю ПОД крыло, создавая воздушную подушку и отрывая 544-тонный корпус от воды!", material: "Морское антикоррозионное исполнение + титановые сопла", failEffect: "Без поддува гидродинамическое сопротивление горба воды не даст тяжёлой лодке выйти на экран." },
        { id: "stub-wing", x: 0.50, y: 0.30, pos3d: [0.0, -0.05, 1.25], layer: "frame", name: "Толстое крыло малого удлинения с шайбами", what: "На высоте 3 м воздух уплотняется между крылом и водой, а концевые поплавки-шайбы запирают подушку с боков!", material: "Сварной морской алюминиево-магниевый сплав АМг-61", failEffect: "При уходе выше 20 м экранный эффект пропадает — аэродинамическое качество падает почти вдвое." },
        { id: "hull", x: 0.48, y: 0.56, pos3d: [-0.2, -0.38, 0.0], layer: "fuel", name: "Глиссирующий корпус-лодка с реданом", what: "Днище разделено на 10 водонепроницаемых отсеков и рассчитано на удары о 3-метровые морские волны на скорости 350 км/ч.", material: "Многослойная сварная обшивка АМг-61", failEffect: "При отказе двигателей экраноплан безопасно садится прямо на воду и держится на плаву как корабль!" },
        { id: "t-tail", x: 0.88, y: 0.28, pos3d: [2.35, 0.88, 0.0], layer: "control", name: "Гигантский Т-образный стабилизатор", what: "Вынесен высоко вверх из зоны скоса потока крыла, автоматически удерживая угол тангажа у поверхности воды.", material: "Мощный киль-пилон с размахом стабилизатора 37 м", failEffect: "Удерживает продольную устойчивость по высоте (фокус по отстоянию от экрана)." }
      ],
      faults: [
        { id: "ok", label: "Крейсер на высоте 3 м над Каспием", affected: [], tone: "ok", title: "Динамическая воздушная подушка стабильна", text: "Индуктивное сопротивление снижено на 45%, носовые двигатели поддува переведены на малый газ." },
        { id: "too-high", label: "Резкий подскок выше 25 м над водой", affected: ["stub-wing", "t-tail"], tone: "danger", title: "Выход из зоны экранного эффекта!", text: "Воздушная подушка под крылом исчезает, лобовое сопротивление резко растёт — требуется плавно вернуть машину на высоту 3–4 м." },
        { id: "engine-out-sea", label: "Отказ маршевых двигателей над морем", affected: ["hull", "bow-jets"], tone: "warn", title: "Безопасная посадка на волны!", text: "Главный козырь экраноплана: с высоты 3 метров он плавно глиссирует на днище с реданом и остаётся непотопляемым судном." }
      ]
    },
    {
      id: "sr71",
      name: "SR-71 «Чёрный дрозд» (США / NASA)",
      era: "1964 · 3,2 Маха",
      photo: "assets/photos/archive/sr71-nasa.webp",
      shape: "sr71",
      engineCutawayId: "supersonic",
      rescueId: null,
      storyId: "sr71-mig25",
      summary: "Самый быстрый серийный самолёт с воздушно-реактивными двигателями (3529 км/ч): 85% титана, нагрев +316 °C и подвижные конусы J58.",
      specs: { span: "16,94 м", length: "32,74 м", speed: "3529 км/ч", material: "Титановый сплав Beta B-120VCA (85%)" },
      hotspots: [
        { id: "chines", x: 0.22, y: 0.50, pos3d: [-1.85, 0.0, 0.38], layer: "frame", name: "Боковые носовые наплывы (скулы)", what: "Превращают носовую часть фюзеляжа в несущее крыло (дают 20% подъёмной силы) и рассеивают радиолокационные лучи.", material: "Титан + жаростойкие радиопоглощающие клинья", failEffect: "На 3,2 Маха носок раскаляется до +316 °C — дюралевый обтекатель расплавился бы за минуты." },
        { id: "cones", x: 0.50, y: 0.28, pos3d: [-0.35, 0.04, 1.05], layer: "engines", name: "Подвижные конусы воздухозаборников J58", what: "Сдвигаются назад на 66 см по числу Маха, запирая ударную волну внутри канала и создавая свыше 50% всей тяги за счёт сжатия!", material: "Титановый конус с компьютерным гидроприводом", failEffect: "При срыве скачка (Unstart) волна вылетает вперёд с пушечным хлопком, вызывая резкий бросок по рысканию!" },
        { id: "corrugated", x: 0.56, y: 0.50, pos3d: [0.35, 0.04, -0.55], layer: "fuel", name: "Гофрированная титановая обшивка и топливо JP-7", what: "Гофры позволяют крылу расширяться при нагреве без коробления, а спецтопливо JP-7 охлаждает кабину и гидравлику перед сгоранием!", material: "Гофрированный титан · малолетучее топливо JP-7", failEffect: "На холодной стоянке панели сжаты и баки сочатся — герметизация наступает после разогрева в сверхзвуковом разгоне." },
        { id: "cant-fins", x: 0.85, y: 0.34, pos3d: [1.85, 0.45, 1.05], layer: "control", name: "Цельноповоротные кили с наклоном внутрь", what: "Установлены прямо на гондолах двигателей J58 под углом 15° внутрь для устойчивости на 3 Махах и малой ЭПР.", material: "Титановый лонжеронный каркас", failEffect: "Мгновенно отклоняются автопилотом при срыве скачка уплотнения в одном из воздухозаборников." }
      ],
      faults: [
        { id: "ok", label: "Крейсер 3,2 Маха · эшелон 25 900 м", affected: [], tone: "ok", title: "Режим турбопрямоточного полёта", text: "Конусы сдвинуты назад, титановый корпус удлинился на 30 см от нагрева +300 °C и полностью герметизировал баки." },
        { id: "unstart", label: "Срыв скачка уплотнения (Unstart) справа!", affected: ["cones"], tone: "danger", title: "Ударная волна выброшена из правого канала!", text: "Тяга справа мгновенно падает, самолёт бросает вправо. Автоматика синхронно выдвигает оба конуса вперёд и «заглатывает» скачок обратно!" },
        { id: "ground-leak", label: "Холодный старт на аэродроме (+18 °C)", affected: ["corrugated"], tone: "warn", title: "Температурные зазоры открыты", text: "Не пугайтесь капель JP-7: топливо не вспыхивает даже от открытого факела. После взлёта и дозаправки от KC-135 нагрев закроет все стыки." }
      ]
    },
    {
      id: "mig25",
      name: "МиГ-25 (СССР · Рекорд 37 650 м)",
      era: "1964 · 3000 км/ч",
      photo: "assets/photos/archive/mig25.webp",
      shape: "mig25",
      engineCutawayId: "supersonic",
      rescueId: null,
      storyId: "sr71-mig25",
      summary: "Советский высотный перехватчик из сварной нержавеющей стали. Обладатель абсолютного мирового рекорда высоты для реактивных самолётов — 37 650 м!",
      specs: { span: "14,01 м", length: "23,82 м", speed: "3000 км/ч", material: "Нержавеющая сталь ВНС-2 (80%) + титан (8%)" },
      hotspots: [
        { id: "steel-body", x: 0.44, y: 0.50, pos3d: [0.0, 0.05, 0.0], layer: "frame", name: "Сварной стальной фюзеляж-несущий бак", what: "Гениальный ответ ОКБ Микояна на дефицит титана: 80% планера сварено автоматами из жаропрочной нержавеющей стали (5 км швов!).", material: "Высокопрочная сталь ВНС-2 / ВНС-5", failEffect: "Выдерживает кинетический нагрев +300 °C и ремонтируется обычной сваркой прямо на военном аэродроме." },
        { id: "intakes", x: 0.36, y: 0.34, pos3d: [-0.85, 0.0, 0.48], layer: "engines", name: "Плоские воздухозаборники с горизонтальными клиньями", what: "Подвижные верхние панели-клинья создают три косых скачка уплотнения, плавно тормозя воздух с 2,83 Маха до дозвука.", material: "Жаропрочная сталь и титан", failEffect: "При отказе привода клиньев лётчик ограничивает число Маха значением 1,8." },
        { id: "thin-wing", x: 0.62, y: 0.26, pos3d: [0.35, 0.08, 1.35], layer: "control", name: "Бритвенно-тонкое трапециевидное крыло (3,7%)", what: "Относительная толщина профиля у конца крыла — всего 3,7% для минимального волнового сопротивления на 3000 км/ч!", material: "Стальной кессон + титановый носок", failEffect: "Высокая нагрузка на крыло требует посадочной скорости 290 км/ч и двухкупольного тормозного парашюта." },
        { id: "r15", x: 0.80, y: 0.50, pos3d: [1.85, 0.0, 0.28], layer: "engines", name: "Два гигантских ТРДФ Р15Б-300", what: "Турбореактивные двигатели диаметром сопла свыше метра развивают по 11 200 кгс тяги на форсаже в разреженной стратосфере!", material: "Жаропрочные никелевые сплавы + посеребрённые экраны (5 кг серебра!)", failEffect: "При превышении 2,83 Маха (разгон до 3,2 Маха) начинается тепловая ползучесть лопаток турбины." }
      ],
      faults: [
        { id: "ok", label: "Перехват на 2,83 Маха · высота 22 км", affected: [], tone: "ok", title: "Штатный стратосферный перехват", text: "Стальная обшивка разогрета до +280 °C, серебряное напыление моторного отсека отражает жар двух форсажных камер." },
        { id: "overmach", label: "Чрезвычайный разгон до 3,2 Маха", affected: ["r15", "steel-body"], tone: "danger", title: "Превышение температурного лимита ТРДФ!", text: "Стальной планер держит удар, но на входе в компрессоры Р15Б-300 температура превышает расчётный порог — требуется сброс газа." }
      ]
    },
    {
      id: "a320-hudson",
      name: "Airbus A320 (Борт «Гудзон» 1549)",
      era: "2009 · Спасены все 155 человек",
      photo: "assets/photos/archive/hudson-1549.webp",
      shape: "airliner",
      engineCutawayId: "turbofan",
      rescueId: "hudson-1549",
      storyId: null,
      summary: "Пассажирский лайнер, потерявший оба двигателя от столкновения со стаей казарок на высоте 850 м, но спасённый системами ВСУ, ВТ и расчётом экипажа.",
      specs: { span: "34,1 м", length: "37,6 м", speed: "840 км/ч", material: "Алюминиевые сплавы + композитное оперение" },
      hotspots: [
        { id: "cfm56", x: 0.44, y: 0.30, pos3d: [-0.25, -0.22, 0.95], layer: "engines", name: "Два двухконтурных ТРДД CFM56-5B", what: "Обеспечивают тягу, отбор воздуха, электрогенераторы и рабочее давление 207 атм в гидросистемах.", material: "Титановый вентилятор + композитный капот", failEffect: "Попадание крупных птиц в оба ядра двигателей остановило генерацию тяги за считаные секунды." },
        { id: "rat", x: 0.49, y: 0.56, pos3d: [0.15, -0.38, 0.18], layer: "control", name: "Выпадающая аварийная ветротурбина (RAT / ВТ)", what: "При обесточивании лайнера из брюха автоматически выпадает двулопастный ветряк: поток воздуха вращает его со скоростью 5000 об/мин, питая рули!", material: "Высокопрочный алюминий + гидронасос синей системы", failEffect: "Даёт базовое управление электродистанционной системе ЭДСУ даже при двух мёртвых двигателях!" },
        { id: "apu", x: 0.90, y: 0.48, pos3d: [2.25, 0.05, 0.0], layer: "engines", name: "Вспомогательная силовая установка (ВСУ) в хвосте", what: "Миниатюрный газотурбинный генератор в хвостовом конусе. Салленбергер запустил ВСУ на 15-й секунде аварии — сохранив все экраны и защиты ЭДСУ!", material: "Компактная газовая турбина с электрогенератором 90 кВА", failEffect: "Ранний запуск ВСУ позволил компьютерам удерживать Normal Law с защитой от сваливания у самой воды!" },
        { id: "ditching", x: 0.30, y: 0.52, pos3d: [-1.05, -0.22, 0.0], layer: "fuel", name: "Клапаны кнопки «Герметизация на воду» (Ditching)", what: "Одна кнопка на верхней панели закрывает все подпольные клапаны наддува и вентиляции, превращая фюзеляж в герметичную лодку.", material: "Электроприводы гермоклапанов нижней обшивки", failEffect: "Удерживает плавучесть лайнера, пока все 155 человек выходят на крылья и надувные плоты." },
        { id: "fbw", x: 0.16, y: 0.50, pos3d: [-2.15, 0.12, 0.0], layer: "control", name: "Цифровой контур ЭДСУ (защита по углу атаки α-Prot)", what: "Пять бортовых компьютеров позволяют пилоту на выравнивании взять джойстик полностью на себя без риска сорваться в штопор!", material: "Многократно резервированная цифровая авионика", failEffect: "Обеспечила минимальную вертикальную скорость в момент касания ледяной воды Гудзона." }
      ],
      faults: [
        { id: "ok", label: "Штатный набор высоты из Ла-Гуардии (850 м)", affected: [], tone: "ok", title: "Оба ТРДД CFM56 на взлётном режиме", text: "Шасси убраны, оба двигателя развивают полную тягу, генераторы и все три гидросистемы в норме." },
        { id: "birdstrike", label: "Птицы в ОБА двигателя! (Авария 1549)", affected: ["cfm56"], tone: "danger", title: "Полная потеря тяги → Автовыпуск ветротурбины ВТ и запуск ВСУ!", text: "Смотрите на брюхо и хвост 3D-модели: двигатели погасли, снизу выпала зелёная ветротурбина ВТ, а в хвосте заработала ВСУ! Качество планирования K ≈ 15." },
        { id: "ditch-prep", label: "Посадочная конфигурация на воду (Закрылки 2)", affected: ["ditching", "apu"], tone: "warn", title: "Закрылки выпущены · Корпус загерметизирован", text: "Посадочная скорость снижена до 240 км/ч, нос приподнят на 10° — лайнер касается воды хвостом и остаётся на плаву!" }
      ]
    },
    {
      id: "tu154-izhma",
      name: "Ту-154М (Борт «Ижма» 514)",
      era: "2010 · Спасены все 81 человек",
      photo: "assets/photos/archive/tu154-izhma.webp",
      shape: "tu154",
      engineCutawayId: "turbofan",
      rescueId: "izhma-514",
      storyId: null,
      summary: "Советский трёхдвигательный лайнер с огромным запасом конструктивной прочности, севший в тайге полностью без бортового электропитания и закрылков.",
      specs: { span: "37,55 м", length: "47,9 м", speed: "950 км/ч", material: "Дюраль Д16АТ / В95 · трёхкратный запас гидросистем" },
      hotspots: [
        { id: "batteries", x: 0.22, y: 0.54, pos3d: [-1.55, -0.22, 0.0], layer: "fuel", name: "Тепловой разгон аккумулятора и отказ сети 27 В", what: "На эшелоне 10 600 м обесточились ВСЕ навигационные приборы, радиостанции, авиагоризонты и электрические перекачивающие насосы.", material: "Щелочные бортовые батареи в тех. отсеке", failEffect: "Штурман следил за креном по стакану с водой на панели! Гидравлика рулей продолжала работать напрямую от вращающихся двигателей." },
        { id: "tank1", x: 0.48, y: 0.50, pos3d: [0.05, -0.08, 0.0], layer: "fuel", name: "Расходный бак №1 (запас 3300 кг на 30 мин)", what: "Из крыльевых баков без электричества керосин перестал качаться, но из центрального расходного бака он шёл к двигателям за счёт эжекции!", material: "Герметичный фюзеляжный кессон-бак", failEffect: "Дал экипажу драгоценные полчаса на снижение под нижнюю кромку облаков и поиск реки Ижма." },
        { id: "flaps", x: 0.56, y: 0.28, pos3d: [0.25, -0.05, 1.35], layer: "control", name: "Трёхщелевые закрылки (остались убранными)", what: "Привод выпуска закрылков и предкрылков на Ту-154М электрический — крыло на посадке осталось абсолютно гладким!", material: "Стреловидное крыло 35° с тремя гидросистемами", failEffect: "Скорость захода выросла с 265 до 380 км/ч — кинетическая энергия при торможении выросла вдвое!" },
        { id: "trijet", x: 0.84, y: 0.48, pos3d: [1.85, 0.12, 0.36], layer: "engines", name: "3 хвостовых двигателя Д-30КУ-154II с ковшами реверса", what: "Механические топливные насосы держали тягу без электросети, а мощные ковши реверса боковых двигателей погасили скорость на полосе 1325 м!", material: "Двухконтурные ТРДД в хвостовой гондоле + S-образный канал", failEffect: "Хвостовое расположение двигателей уберегло их от веток и грунта при выкатывании на 160 м в молодой лес!" }
      ],
      faults: [
        { id: "ok", label: "Штатный крейсер на эшелоне 10 600 м", affected: [], tone: "ok", title: "Три Д-30КУ-154 и все приборы в строю", text: "Три независимые гидросистемы и четыре генератора питают авионику и насосы перекачки топлива." },
        { id: "total-blackout", label: "Полное обесточивание кабины! (Случай Ижма)", affected: ["batteries", "flaps"], tone: "danger", title: "Закрылки убраны · Скорость захода 380 км/ч · Помогает реверс!", text: "Топливо идёт только из центрального бака №1. Механическая проводка и гидронасосы на двигателях сохраняют полное управление рулями!" }
      ]
    },
    {
      id: "school-glider",
      name: "Учебный планер ВЗЛЁТ LAB",
      era: "5–9 классы · Конструктор → Поле",
      photo: "assets/photos/pik-20.webp",
      shape: "glider",
      engineCutawayId: "bldc",
      rescueId: null,
      storyId: "wood-fabric-wing",
      summary: "Учебная схема показывает расположение балласта, нервюр, лонжеронов и органов управления. Сравните их положение до и после разноса деталей.",
      specs: { span: "0,9–1,5 м", length: "0,6–0,9 м", speed: "32–55 км/ч", material: "Бальза, сосна, карбон, пенополистирол" },
      hotspots: [
        { id: "ballast", x: 0.14, y: 0.50, pos3d: [-1.85, -0.02, 0.0], layer: "fuel", name: "Носовой балласт / аккумулятор LiPo (Центровка ЦМ)", what: "Устанавливает центр масс точно на 28–33% средней аэродинамической хорды крыла (впереди аэродинамического фокуса).", material: "Стальной грузик 15–35 г или LiPo 3S", failEffect: "Сдвиг груза назад вызывает резкое кабрирование («свечку»), потерю скорости и сваливание на нос!" },
        { id: "spar", x: 0.45, y: 0.30, pos3d: [-0.25, 0.12, 1.15], layer: "frame", name: "Главный лонжерон крыла", what: "Принимает на себя весь изгибающий момент от подъёмной силы при запуске с руки, с леера или на вираже.", material: "Сосновая рейка 4×4 мм или углепластиковая трубка", failEffect: "Без полки лонжерона крыло складывается «домиком» вверх при первой же перегрузке 3–4g." },
        { id: "ribs", x: 0.48, y: 0.42, pos3d: [-0.15, 0.12, 0.65], layer: "frame", name: "Набор профилированных нервюр", what: "Формируют точную выпукло-вогнутую дужку профиля Clark-Y / NACA, разгоняющую поток над верхней поверхностью.", material: "Лазерная резка из бальзы 2 мм или фанеры", failEffect: "Перекос нервюр при сборке создаёт крутку крыла и уводит планер в спираль." },
        { id: "stab", x: 0.86, y: 0.46, pos3d: [1.95, 0.25, 0.0], layer: "control", name: "Хвостовое оперение (стабилизатор + киль) и тяги", what: "На большом плече хвостовой балки создаёт восстанавливающий момент по углу атаки и скольжению.", material: "Лёгкая бальза + боудены и кабанчики рулей", failEffect: "Люфт тяги или отрыв стабилизатора мгновенно лишает модель продольной устойчивости." }
      ],
      faults: [
        { id: "ok", label: "Точная центровка 30% САХ", affected: [], tone: "ok", title: "Устойчивое планирование с максимальным K", text: "Центр масс расположен на четверти хорды, консоли симметричны, лонжерон разгружает обшивку." },
        { id: "tail-heavy", label: "Задняя центровка (забыли носовой груз)", affected: ["ballast"], tone: "danger", title: "Волнообразное кабрирование и сваливание!", text: "ЦМ сместился за аэродинамический фокус (52% САХ) — любое возмущение задирает нос вертикально вверх." },
        { id: "no-stab", label: "Обрыв тяги хвостового стабилизатора", affected: ["stab"], tone: "danger", title: "Потеря демпфирования по тангажу", text: "Модель кувыркается — проверь этот режим живьём на экране «Что если»!" }
      ]
    }
  ];

  const LAYERS = [
    { id: "skin", label: "Обшивка (вырез)", color: "#94a3b8" },
    { id: "frame", label: "Шпангоуты и нервюры", color: "#38bdf8" },
    { id: "fuel", label: "Балласт", color: "#fbbf24" },
    { id: "engines", label: "Двигатели в 3D", color: "#fb923c" },
    { id: "control", label: "Рули и оперение", color: "#4ade80" }
  ];

  const state = {
    activeId: "tu144",
    depth: 58,       // 0..100% 3D cutaway plane slicing outer skin
    explode: 18,     // 0..100% 3D exploded part separation
    layers: { skin: true, frame: true, fuel: true, engines: true, control: true },
    hotspotId: null,
    faultId: "ok",
    flapTest: 0,
    active3d: null
  };

  function getAircraft(id) {
    return AIRCRAFT.find((a) => a.id === id) || AIRCRAFT[0];
  }

  /* ==========================================================
     НАСТОЯЩИЙ 3D WebGL PBR ДВИЖОК РАЗБОРКИ САМОЛЁТА (Three.js)
     ========================================================== */
  function createGliderViewer(canvas, pinLayer, ac, onSelectHotspot) {
    const T = root.VZField3D;
    if (!T || !canvas) return null;

    let renderer;
    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
    } catch {
      return null;
    }
    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2));
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.localClippingEnabled = true;

    const scene = new T.Scene();
    scene.background = new T.Color(0x07111f);
    if (T.PMREMGenerator && T.RoomEnvironment) {
      const pmrem = new T.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new T.RoomEnvironment(), 0.04).texture;
    }

    const camera = new T.PerspectiveCamera(38, 16 / 9, 0.1, 100);
    let camYaw = 0.68, camPitch = 0.42, camDist = 6.9;

    scene.add(new T.HemisphereLight(0xdbeafe, 0x0f172a, 0.9));
    const keyLight = new T.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(-4, 6, 5);
    scene.add(keyLight);
    const rimLight = new T.DirectionalLight(0x38bdf8, 1.3);
    rimLight.position.set(5, 2, -4);
    scene.add(rimLight);

    // Subtle hangar floor reference grid rings
    const floorMat = new T.MeshBasicMaterial({ color: 0x1e3a5f, wireframe: true, transparent: true, opacity: 0.22 });
    const floor = new T.Mesh(new T.CylinderGeometry(3.4, 3.4, 0.01, 36, 1), floorMat);
    floor.position.y = -0.95;
    scene.add(floor);

    // 3D Cutaway Clipping Plane: slices outer skin longitudinally & diagonally so internal ribs/spars/tanks gleam!
    const clipPlane = new T.Plane(new T.Vector3(0.18, -0.52, -0.84).normalize(), 0.2);

    const rootGrp = new T.Group();
    scene.add(rootGrp);

    const groups = {
      skin: new T.Group(),
      frame: new T.Group(),
      fuel: new T.Group(),
      engines: new T.Group(),
      control: new T.Group()
    };
    Object.values(groups).forEach((g) => rootGrp.add(g));

    const pickables = [];
    const controlFlaps = [];

    function tag(mesh, hotId, layerId) {
      mesh.userData.hotId = hotId;
      mesh.userData.layerId = layerId;
      pickables.push(mesh);
      return mesh;
    }

    // PBR Materials
    const matSkin = new T.MeshPhysicalMaterial({
      color: 0xf8fafc,
      metalness: 0.1,
      roughness: 0.22,
      clearcoat: 0.4,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.94,
      clippingPlanes: [clipPlane]
    });
    const matGlass = new T.MeshPhysicalMaterial({
      color: 0x38bdf8, metalness: 0.1, roughness: 0.08, transparent: true, opacity: 0.55
    });
    const matFrame = new T.MeshPhysicalMaterial({
      color: 0x38bdf8, metalness: 0.82, roughness: 0.24
    });
    const matRib = new T.MeshPhysicalMaterial({
      color: 0x93c5fd, metalness: 0.75, roughness: 0.28
    });
    const matFuel = new T.MeshPhysicalMaterial({
      color: 0xf59e0b, metalness: 0.18, roughness: 0.25, transparent: true, opacity: 0.84
    });
    const matControl = new T.MeshPhysicalMaterial({
      color: 0x22c55e, metalness: 0.45, roughness: 0.30
    });
    const fusR = 0.14, halfSpan = 2.45, sweepX = 0.12;
    const rootChord = 0.52, tipChord = 0.28;

    const defaultHotFrame = ac.hotspots.find((h) => h.layer === "frame")?.id || ac.hotspots[0].id;
    const defaultHotCtrl = ac.hotspots.find((h) => h.layer === "control")?.id || ac.hotspots[0].id;

    // 1. OUTER 3D SKIN (Fuselage Lathe + Wings + Tail)
    const lathePts = [
      new T.Vector2(0.001, -2.55),
      new T.Vector2(fusR * 0.55, -2.05),
      new T.Vector2(fusR, -1.35),
      new T.Vector2(fusR, 1.35),
      new T.Vector2(fusR * 0.62, 2.15),
      new T.Vector2(0.02, 2.65)
    ];
    const fusGeo = new T.LatheGeometry(lathePts, 36);
    fusGeo.rotateZ(-Math.PI / 2); // X along length (-2.55 nose .. +2.65 tail)
    groups.skin.add(tag(new T.Mesh(fusGeo, matSkin), defaultHotFrame, "skin"));

    // Cockpit glass canopy
    const canopy = new T.Mesh(new T.SphereGeometry(fusR * 0.72, 24, 16), matGlass);
    canopy.scale.set(2.1, 0.72, 0.85);
    canopy.position.set(-1.72, fusR * 0.68, 0);
    groups.skin.add(tag(canopy, defaultHotCtrl, "skin"));


    // Sculpted 3D Wings (Skin shell) + Structural Spars & 16 3D Ribs!
    for (const side of [-1, 1]) {
      const nSlices = 8;
      for (let i = 0; i < nSlices; i++) {
        const u0 = i / nSlices, u1 = (i + 1) / nSlices;
        const um = (u0 + u1) * 0.5;
        const zMid = side * (fusR * 0.85 + um * (halfSpan - fusR * 0.85));
        const zSpan = (halfSpan - fusR * 0.85) / nSlices;
        const chord = rootChord * (1 - um) + tipChord * um;
        const xMid = -0.25 + um * sweepX;
        const thick = 0.085 * (1 - um * 0.42);

        // Outer wing skin panel (sliced by clipPlane!)
        const skinPanel = new T.Mesh(new T.BoxGeometry(chord, thick, zSpan * 0.98), matSkin);
        skinPanel.position.set(xMid, -0.04, zMid);
        groups.skin.add(tag(skinPanel, defaultHotFrame, "skin"));

        // 3D Internal Airfoil Rib (Нервюра)!
        const rib = new T.Mesh(new T.BoxGeometry(chord * 0.92, thick * 0.86, 0.026), matRib);
        rib.position.set(xMid, -0.04, zMid);
        groups.frame.add(tag(rib, defaultHotFrame, "frame"));

        // Trailing-edge Control Surfaces (Flaps & Ailerons)
        if (i >= 1) {
          const flapPiv = new T.Group();
          flapPiv.position.set(xMid + chord * 0.42, -0.04, zMid);
          const flap = new T.Mesh(new T.BoxGeometry(chord * 0.24, thick * 0.65, zSpan * 0.92), matControl);
          flap.position.x = chord * 0.12;
          flapPiv.add(tag(flap, defaultHotCtrl, "control"));
          groups.control.add(flapPiv);
          controlFlaps.push({ piv: flapPiv, isOuter: i >= 5, side });
        }
      }

      // Front & Rear Main Wing Spars (Лонжероны)
      const sparLen = Math.hypot(halfSpan, sweepX * 0.85);
      const sparAng = Math.atan2(sweepX * 0.82, halfSpan) * -side;
      for (const xOff of [-0.18, 0.22]) {
        const spar = new T.Mesh(new T.BoxGeometry(0.065, 0.075, sparLen), matFrame);
        spar.position.set(-0.25 + sweepX * 0.42 + xOff, -0.04, side * halfSpan * 0.52);
        spar.rotation.y = sparAng;
        groups.frame.add(tag(spar, defaultHotFrame, "frame"));
      }

    }

    // 14 Fuselage Ring Frames (Шпангоуты) + Longitudinal Keel Beam!
    for (let f = 0; f < 14; f++) {
      const fx = -1.95 + (f / 13) * 3.95;
      const taper = Math.abs(fx) > 1.35 ? 1 - (Math.abs(fx) - 1.35) * 0.42 : 1.0;
      const ring = new T.Mesh(new T.TorusGeometry(fusR * 0.93 * taper, 0.018, 10, 28), matFrame);
      ring.rotation.y = Math.PI / 2;
      ring.position.x = fx;
      groups.frame.add(tag(ring, defaultHotFrame, "frame"));
    }
    const keel = new T.Mesh(new T.BoxGeometry(4.2, 0.045, 0.05), matFrame);
    keel.position.set(0.0, -fusR * 0.75, 0);
    groups.frame.add(tag(keel, defaultHotFrame, "frame"));


    const vFin = new T.Mesh(new T.BoxGeometry(0.68, 0.85, 0.04), matSkin);
    vFin.position.set(2.18, 0.42, 0);
    vFin.rotation.z = -0.24;
    groups.skin.add(tag(vFin, defaultHotCtrl, "skin"));
    const rudder = new T.Mesh(new T.BoxGeometry(0.20, 0.78, 0.045), matControl);
    rudder.position.set(2.48, 0.42, 0);
    groups.control.add(tag(rudder, defaultHotCtrl, "control"));
    const hStab = new T.Mesh(new T.BoxGeometry(0.48, 0.038, 1.35), matControl);
    hStab.position.set(2.28, 0.06, 0);
    groups.control.add(tag(hStab, defaultHotCtrl, "control"));
    const ballast = new T.Mesh(new T.BoxGeometry(0.22, 0.09, 0.09), matFuel);
    ballast.position.set(-2.05, -0.01, 0);
    groups.fuel.add(tag(ballast, "ballast", "fuel"));

    // Floating numbered HTML callout pins projected from 3D world space!
    const pinEls = [];
    if (pinLayer) {
      pinLayer.innerHTML = "";
      ac.hotspots.forEach((hs, i) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "xr-3d-pin";
        btn.dataset.hotId = hs.id;
        btn.title = hs.name;
        btn.textContent = String(i + 1);
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          onSelectHotspot(hs.id);
        });
        pinLayer.appendChild(btn);
        pinEls.push({ el: btn, hs });
      });
    }

    // Pointer Orbit + Wheel Zoom + Raycast Part Selection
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
      camPitch = Math.max(-0.45, Math.min(1.38, camPitch + dy * 0.007));
    });
    canvas.addEventListener("pointerup", (e) => {
      dragging = false;
      if (!moved) {
        const rect = canvas.getBoundingClientRect();
        const mouse = new T.Vector2(
          ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
          -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
        );
        const ray = new T.Raycaster();
        ray.setFromCamera(mouse, camera);
        const hits = ray.intersectObjects(pickables, false).filter((h) => h.object.visible);
        if (hits.length && hits[0].object.userData.hotId) {
          onSelectHotspot(hits[0].object.userData.hotId);
        }
      }
    });
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      camDist = Math.max(3.2, Math.min(11.0, camDist + e.deltaY * 0.004));
    }, { passive: false });

    let rafId = 0;
    let alive = true;
    const projVec = new T.Vector3();

    function syncVisualState() {
      const fault = ac.faults.find((f) => f.id === state.faultId) || ac.faults[0];
      const affected = new Set(fault?.affected || []);

      // Layer visibility
      Object.keys(groups).forEach((k) => {
        groups[k].visible = !!state.layers[k];
      });

      // 3D Cutaway Clipping Plane position from state.depth (0..100)
      const cutFrac = state.depth / 100;
      clipPlane.constant = 2.6 - cutFrac * 4.4;
      matSkin.opacity = Math.max(0.28, 0.96 - cutFrac * 0.52);

      // 3D Exploded Disassembly (Взрыв-схема узлов по вертикали/продольно!)
      const ex = state.explode / 100;
      groups.skin.position.set(0, ex * 0.72, 0);
      groups.frame.position.set(0, 0, 0);
      groups.fuel.position.set(0, -ex * 0.52, 0);
      groups.engines.position.set(-ex * 0.35, -ex * 0.78, 0);
      groups.control.position.set(ex * 0.45, ex * 0.26, 0);

      // Fault colors & special mechanisms!
      const fuelFault = ac.hotspots.some((hs) => hs.layer === "fuel" && affected.has(hs.id));
      matFuel.color.setHex(fuelFault ? 0xef4444 : 0xf59e0b);

      const ctrlFault = ac.hotspots.some((hs) => hs.layer === "control" && affected.has(hs.id));
      matControl.color.setHex(ctrlFault ? 0xf97316 : 0x22c55e);

      const flapAngle = state.flapTest * 0.38;
      for (const fl of controlFlaps) {
        fl.piv.rotation.z = fl.isOuter ? flapAngle * fl.side : -Math.abs(flapAngle);
      }


      // Update projected 2D hotspot pins
      const w = canvas.clientWidth || 640;
      const h = canvas.clientHeight || 360;
      for (const p of pinEls) {
        const [px, py, pz] = p.hs.pos3d || [0, 0, 0];
        const grpOff = groups[p.hs.layer]?.position || { x: 0, y: 0, z: 0 };
        projVec.set(px + grpOff.x, py + grpOff.y, pz + grpOff.z);
        projVec.project(camera);
        const sx2 = (projVec.x * 0.5 + 0.5) * w;
        const sy2 = (-projVec.y * 0.5 + 0.5) * h;
        p.el.style.left = Math.max(18, Math.min(w - 18, sx2)).toFixed(1) + "px";
        p.el.style.top = Math.max(18, Math.min(h - 18, sy2)).toFixed(1) + "px";
        p.el.classList.toggle("is-active", p.hs.id === state.hotspotId);
        p.el.classList.toggle("is-danger", affected.has(p.hs.id));
      }
    }

    function renderLoop() {
      if (!alive || !canvas.isConnected) return;
      const w = Math.max(280, canvas.clientWidth || 680);
      const h = Math.max(260, canvas.clientHeight || 370);
      if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
      camera.position.set(
        Math.cos(camPitch) * Math.cos(camYaw) * camDist,
        Math.sin(camPitch) * camDist,
        Math.cos(camPitch) * Math.sin(camYaw) * camDist
      );
      camera.lookAt(0, 0, 0);
      syncVisualState();
      renderer.render(scene, camera);
      rafId = root.requestAnimationFrame(renderLoop);
    }
    rafId = root.requestAnimationFrame(renderLoop);

    return {
      setViewPreset(preset) {
        if (preset === "top") { camYaw = 0.01; camPitch = 1.34; camDist = 6.8; }
        else if (preset === "side") { camYaw = Math.PI / 2; camPitch = 0.08; camDist = 6.8; }
        else if (preset === "wing") { camYaw = 0.45; camPitch = 0.36; camDist = 4.3; }
        else { camYaw = 0.68; camPitch = 0.42; camDist = 6.9; }
      },
      destroy() {
        alive = false;
        if (rafId && typeof root.cancelAnimationFrame === "function") root.cancelAnimationFrame(rafId);
        renderer.dispose?.();
      }
    };
  }

  const photoIds = {
    tu144: "tu144-1968", an225: "an225-1988", ekranoplan: "ekranoplan-km-1966",
    sr71: "sr71", mig25: "mig25", "a320-hudson": "a320-hudson", "tu154-izhma": "tu154-izhma"
  };

  function archivePhoto(ac) {
    const photo = VZ.exhibitPhotos[photoIds[ac.id]];
    const caption = photo.caption || ac.name;
    return '<figure class="xr-archive-photo"><img src="' + esc(photo.src) + '" alt="' + esc(caption) +
      '"><figcaption>' + esc(caption) + ' · <a href="' + esc(photo.source) +
      '" target="_blank" rel="noopener noreferrer">' + esc(photo.artist) + '</a> · ' +
      esc(photo.license) + '</figcaption></figure>';
  }

  function renderNavList(listHost, onSelect) {
    if (!listHost) return;
    const wrap = document.createElement("div");
    wrap.className = "st-nav-list";
    for (const ac of AIRCRAFT) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lesson-btn";
      btn.setAttribute("aria-current", String(ac.id === state.activeId));
      btn.innerHTML =
        '<span class="ln">' + (ac.id === "school-glider" ? "3D" : "Фото") + '</span>' +
        '<span><b>' + esc(ac.name) + '</b><span>' + esc(ac.era) + '</span></span>';
      btn.onclick = () => {
        state.activeId = ac.id;
        state.hotspotId = ac.hotspots[0]?.id || null;
        state.faultId = "ok";
        if (onSelect) onSelect(ac.id);
      };
      wrap.append(btn);
    }
    listHost.append(wrap);
  }

  function renderView(host, aircraftId, onRefresh) {
    if (!host) return;
    if (state.active3d) {
      state.active3d.destroy();
      state.active3d = null;
    }
    if (aircraftId) state.activeId = aircraftId;
    const ac = getAircraft(state.activeId);
    const isGlider = ac.id === "school-glider";
    const activeHot = ac.hotspots.find((h) => h.id === state.hotspotId) || ac.hotspots[0];
    state.hotspotId = activeHot?.id || null;
    const fault = ac.faults.find((f) => f.id === state.faultId) || ac.faults[0];

    host.innerHTML =
      '<div class="xr-page">' +
        '<header class="xr-hero">' +
          '<div class="xr-hero-copy">' +
            '<span class="llab-badge">' + (isGlider ? "Учебная 3D-схема" : "Архив и устройство самолёта") + '</span>' +
            '<h1>' + esc(ac.name) + '</h1>' +
            '<p class="xr-lead">' + esc(ac.summary) + '</p>' +
            '<div class="xr-specs">' +
              '<span>Размах: <b>' + esc(ac.specs.span) + '</b></span>' +
              '<span>Длина: <b>' + esc(ac.specs.length) + '</b></span>' +
              '<span>Скорость: <b>' + esc(ac.specs.speed) + '</b></span>' +
              '<span>Материал: <b>' + esc(ac.specs.material) + '</b></span>' +
            '</div>' +
            '<div class="xr-hero-actions">' +
              (ac.id === "a320-hudson" ? '<button type="button" class="btn btn-primary btn-sm" data-xr-model>Открыть 3D-модель Airbus A320</button>' : '') +
              (VZ.engineCutaway ? '<button type="button" class="btn btn-primary btn-sm" data-xr-engine="' + esc(ac.engineCutawayId) + '">Учебный разрез двигателя →</button>' : '') +
              (ac.rescueId ? '<button type="button" class="btn btn-orange btn-sm" data-xr-rescue="' + esc(ac.rescueId) + '">Спасти этот борт на карте! →</button>' : '') +
              (ac.storyId ? '<button type="button" class="btn btn-ghost btn-sm" data-xr-story="' + esc(ac.storyId) + '">Секретное досье</button>' : '') +
            '</div>' +
          '</div>' +
        '</header>' +

        '<section class="xr-scanner">' +
          (isGlider ? '<div class="xr-toolbar">' +
            '<label class="xr-depth"><span>3D-вырез обшивки (рентген): <b id="xr-depth-out">' + state.depth + '%</b></span>' +
            '<input type="range" id="xr-depth-slider" min="0" max="100" step="2" value="' + state.depth + '"></label>' +
            '<label class="xr-depth"><span>Взрыв-схема узлов (разборка): <b id="xr-explode-out">' + state.explode + '%</b></span>' +
            '<input type="range" id="xr-explode-slider" min="0" max="100" step="2" value="' + state.explode + '"></label>' +
            '<div class="xr-layer-toggles" role="group" aria-label="Слои конструкции">' +
              LAYERS.filter(layer => layer.id !== "engines").map((l) =>
                '<button type="button" class="xr-layer-btn" data-xr-layer="' + l.id + '" aria-pressed="' + state.layers[l.id] + '">' +
                '<i style="background:' + l.color + '"></i>' + esc(l.label) + '</button>'
              ).join("") +
            '</div>' +
          '</div>' : '') +

          '<div class="xr-stage-grid">' +
            (isGlider ? '<div class="xr-canvas-box">' +
              '<div class="xr-3d-viewport">' +
                '<canvas id="xr-canvas" class="xr-canvas" aria-label="Интерактивный 3D-разбор самолёта по слоям и узлам"></canvas>' +
                '<div id="xr-pin-layer" class="xr-pin-layer" aria-label="Точки узлов на 3D-модели"></div>' +
              '</div>' +
              '<div class="xr-canvas-bar">' +
                '<span>Вращайте 3D-модель мышью, приближайте колесом, кликайте по узлу или цифре</span>' +
                '<div class="xr-cam-btns">' +
                  '<button type="button" class="llab-chip" data-xr-cam="iso">3D-изометрия</button>' +
                  '<button type="button" class="llab-chip" data-xr-cam="wing">Крыло крупным планом</button>' +
                  '<button type="button" class="llab-chip" data-xr-cam="top">Сверху</button>' +
                  '<button type="button" class="llab-chip" id="xr-flap-test">Отклонить рули</button>' +
                '</div>' +
              '</div>' +
            '</div>' : archivePhoto(ac)) +

            '<aside class="xr-inspector" id="xr-inspector">' +
              '<div class="xr-hotspot-tabs">' +
                ac.hotspots.map((hs, i) =>
                  '<button type="button" class="xr-pin-btn" data-xr-hot="' + hs.id + '" aria-pressed="' + (hs.id === activeHot.id) + '">' + (i + 1) + '. ' + esc(hs.name) + '</button>'
                ).join("") +
              '</div>' +
              '<div class="xr-pin-detail" id="xr-pin-detail"></div>' +
            '</aside>' +
          '</div>' +
        '</section>' +

        '<section class="xr-faults">' +
          '<h2>Что меняется при отказе узла</h2>' +
          '<div class="xr-fault-btns">' +
            ac.faults.map((f) =>
              '<button type="button" class="xr-fault-btn tone-' + f.tone + '" data-xr-fault="' + f.id + '" aria-pressed="' + (f.id === fault.id) + '">' + esc(f.label) + '</button>'
            ).join("") +
          '</div>' +
          '<div class="xr-fault-card tone-' + fault.tone + '" id="xr-fault-card">' +
            '<strong>' + esc(fault.title) + '</strong>' +
            '<p>' + esc(fault.text) + '</p>' +
          '</div>' +
        '</section>' +
      '</div>';

    function syncInspectorUI() {
      const hot = ac.hotspots.find((h) => h.id === state.hotspotId) || ac.hotspots[0];
      host.querySelectorAll("[data-xr-hot]").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.xrHot === hot.id));
      });
      const det = host.querySelector("#xr-pin-detail");
      if (det && hot) {
        det.innerHTML =
          '<h3>' + esc(hot.name) + '</h3>' +
          '<p>' + esc(hot.what) + '</p>' +
          '<div class="xr-mat"><span>Конструкционный материал:</span> <b>' + esc(hot.material) + '</b></div>' +
          '<div class="xr-fail-note"><strong>Инженерный риск / отказ:</strong> ' + esc(hot.failEffect) + '</div>';
      }
    }
    syncInspectorUI();

    const canvas = host.querySelector("#xr-canvas");
    const pinLayer = host.querySelector("#xr-pin-layer");
    if (isGlider) state.active3d = createGliderViewer(canvas, pinLayer, ac, (pickedHotId) => {
      state.hotspotId = pickedHotId;
      syncInspectorUI();
    });

    if (isGlider) {
      host.querySelector("#xr-depth-slider").oninput = (e) => {
        state.depth = Number(e.target.value);
        host.querySelector("#xr-depth-out").textContent = state.depth + "%";
      };
      host.querySelector("#xr-explode-slider").oninput = (e) => {
        state.explode = Number(e.target.value);
        host.querySelector("#xr-explode-out").textContent = state.explode + "%";
      };
      host.querySelectorAll("[data-xr-layer]").forEach((btn) => {
        btn.onclick = () => {
          const lid = btn.dataset.xrLayer;
          state.layers[lid] = !state.layers[lid];
          btn.setAttribute("aria-pressed", String(state.layers[lid]));
        };
      });
      host.querySelectorAll("[data-xr-cam]").forEach((btn) => {
        btn.onclick = () => state.active3d?.setViewPreset(btn.dataset.xrCam);
      });
      host.querySelector("#xr-flap-test").onclick = () => {
        state.flapTest = state.flapTest === 0 ? 1 : state.flapTest === 1 ? -1 : 0;
      };
    }
    host.querySelectorAll("[data-xr-hot]").forEach((btn) => {
      btn.onclick = () => {
        state.hotspotId = btn.dataset.xrHot;
        syncInspectorUI();
      };
    });
    host.querySelectorAll("[data-xr-fault]").forEach((btn) => {
      btn.onclick = () => {
        state.faultId = btn.dataset.xrFault;
        const flt = ac.faults.find((f) => f.id === state.faultId) || ac.faults[0];
        host.querySelectorAll("[data-xr-fault]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.xrFault === flt.id)));
        const fc = host.querySelector("#xr-fault-card");
        if (fc) {
          fc.className = "xr-fault-card tone-" + flt.tone;
          fc.innerHTML = '<strong>' + esc(flt.title) + '</strong><p>' + esc(flt.text) + '</p>';
        }
      };
    });
    host.querySelector("[data-xr-model]")?.addEventListener("click", () => {
      const dialog = document.createElement("dialog");
      dialog.className = "xr-model-dialog";
      dialog.setAttribute("aria-label", "Наружная 3D-модель типа Airbus A320");
      dialog.innerHTML = '<header><h2>Airbus A320 · наружная модель типа</h2><button type="button" class="btn btn-ghost">Закрыть</button></header><div class="xr-model-stage"></div>';
      host.append(dialog);
      const stage = dialog.querySelector(".xr-model-stage");
      dialog.querySelector("button").onclick = () => dialog.close();
      dialog.addEventListener("close", () => {
        VZ.pbrHangar3d?.unmountIfInside(stage);
        dialog.remove();
      }, { once: true });
      dialog.showModal();
      if (!VZ.pbrHangar3d?.mount(stage, { mode: "full", fleetId: "airbus-a320", scenario: "cinema" })) {
        stage.textContent = "Для просмотра этой 3D-модели нужен WebGL. Фотография борта доступна в карточке.";
      }
    });
    host.querySelector("[data-xr-engine]")?.addEventListener("click", (e) => {
      VZ.lessons?.openEngines?.(e.currentTarget.dataset.xrEngine);
    });
    host.querySelector("[data-xr-rescue]")?.addEventListener("click", (e) => {
      VZ.lessons?.openRescue?.(e.currentTarget.dataset.xrRescue);
    });
    host.querySelector("[data-xr-story]")?.addEventListener("click", (e) => {
      VZ.lessons?.openStories?.(e.currentTarget.dataset.xrStory);
    });
  }

  VZ.xray = {
    AIRCRAFT,
    LAYERS,
    getAircraft,
    renderNavList,
    renderView,
    get activeId() { return state.activeId; },
    set activeId(v) { state.activeId = v; }
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
