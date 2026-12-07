(function(root){
  "use strict";
  const VZ=root.VZ=root.VZ||{};
  const gfToN=.00980665;
  const G0=9.80665;
  const rearMount=Object.freeze({id:"m3-cross-16x19",horizontalMm:16,verticalMm:19,threads:4,thread:"M3",
    clearanceMm:3.2,frontShaftM:.0145,rearShaftM:.002});
  const rearMountA2212=Object.freeze({id:"m3-cross-16x19",horizontalMm:16,verticalMm:19,threads:4,thread:"M3",
    clearanceMm:3.2,frontShaftM:.012,rearShaftM:.002});
  const rearMountD2826=Object.freeze({id:"m3-cross-16x19",horizontalMm:16,verticalMm:19,threads:4,thread:"M3",
    clearanceMm:3.2,frontShaftM:.008,rearShaftM:.002});
  const rearMountM2_12x16=Object.freeze({id:"m2-cross-12x16",horizontalMm:12,verticalMm:16,threads:4,thread:"M2",
    clearanceMm:2.2,frontShaftM:.0095,rearShaftM:.0012});
  const rearMountM2_9x9=Object.freeze({id:"m2-cross-9x9",horizontalMm:9,verticalMm:9,threads:4,thread:"M2",
    clearanceMm:2.2,frontShaftM:.004,rearShaftM:.001});
  const clampMount8520=Object.freeze({id:"clamp-8.5mm",horizontalMm:0,verticalMm:0,threads:0,thread:"Зажим Ø8,5 мм",
    clearanceMm:0,frontShaftM:.005,rearShaftM:.001});

  const profiles=[
    {
      id:"tmotor-at2308-1450-apc86-v1",maker:"T-Motor",model:"AT2308",kv:1450,motorKg:.047,
      motorDiameter:.0288,overallLength:.0405,shaftDiameter:.004,propDiameter:.2032,propeller:"APC 8 × 6",
      cells:"3S LiPo (11,1 В)",escMinA:30,dataBasis:"Паспорт производителя",
      source:"https://store.tmotor.com/product/at2308-long-shaft-fixed-wing-motor.html",
      sourceLabel:"Испытание T-Motor",
      drawing:"https://cn.tmotor.com/uploadfile/downloads/tmotor-at2308-motor-2d-drawings.pdf",
      rearMount,
      rows:[[40,11.32,4.21,5990,294],[45,11.31,4.97,6347,333],[50,11.29,5.78,6699,371],
        [55,11.26,6.79,7108,419],[60,11.24,7.95,7586,481],[65,11.21,9.27,7978,554],
        [70,11.18,10.57,8343,607],[75,11.14,12.11,8709,666],[80,11.09,13.98,9099,730],
        [90,11,17.98,9737,843],[100,10.97,19.07,9858,867]]
    },{
      id:"tmotor-at2312-1150-apc96-v1",maker:"T-Motor",model:"AT2312",kv:1150,motorKg:.060,
      motorDiameter:.0284,overallLength:.0445,shaftDiameter:.004,propDiameter:.2286,propeller:"APC 9 × 6",
      cells:"3S LiPo (11,1 В)",escMinA:30,dataBasis:"Паспорт производителя",
      source:"https://store.tmotor.com/product/at2312-long-shaft-fixed-wing-motor.html",
      sourceLabel:"Испытание T-Motor",
      drawing:"https://cn.tmotor.com/uploadfile/downloads/tmotor-at2312-motor-2d-drawings.pdf",
      drawingDiameterMm:28.8,
      rearMount,
      rows:[[40,11.45,3.90,5239,329],[45,11.44,4.58,5554,371],[50,11.42,5.32,5867,418],
        [55,11.40,6.11,6211,474],[60,11.38,6.92,6508,529],[65,11.36,8.11,6885,598],
        [70,11.32,9.55,7258,677],[75,11.29,10.88,7595,742],[80,11.25,12.58,7987,817],
        [90,11.16,16.45,8665,976],[100,11.12,18.03,8960,1029]]
    },{
      id:"a2212-13t-1000-1045-v1",maker:"XXD / OEM",model:"A2212/13T",kv:1000,motorKg:.047,
      motorDiameter:.0275,overallLength:.044,shaftDiameter:.00317,propDiameter:.254,propeller:"10 × 4.5 (1045)",
      cells:"2–3S LiPo (стенд 3S 11,1 В)",escMinA:20,dataBasis:"Опубликованный стенд",
      priceHint:"~350–700 ₽ (ориентировочно на вторичном рынке, дек. 2026)",
      source:"https://www.robotshop.com/products/xxd-a2212-brushless-motor-w-mounting-base-kits-kv-1000",
      sourceLabel:"Спецификация RobotShop (A2212 1000KV)",
      altSource:"https://www.rhydolabz.com/index.php?main_page=product_info&products_id=1843",
      altSourceLabel:"Параметры RhydoLabz",
      benchNote:"Массовый недорогой мотор для учебных тренеров и медленных крыльев с винтом 10×4.5 на 3S (11,1 В). Макс. длительный режим ограничен током ~13 А (60 с).",
      rearMount:rearMountA2212,
      rows:[[40,11.1,2.9,3900,220],[50,11.1,4.4,4900,330],[60,11.1,6.5,6300,500],
        [75,11.1,10.0,7600,720],[100,11.0,12.6,8100,830]]
    },{
      id:"a2212-10t-1400-8040-v1",maker:"XXD / OEM",model:"A2212/10T",kv:1400,motorKg:.047,
      motorDiameter:.0275,overallLength:.044,shaftDiameter:.00317,propDiameter:.2032,propeller:"8 × 4 (8040)",
      cells:"2–3S LiPo (стенд 3S 11,1 В)",escMinA:30,dataBasis:"Опубликованный стенд",
      priceHint:"~350–700 ₽ (ориентировочно на вторичном рынке, дек. 2026)",
      source:"https://www.robotshop.com/products/xxd-a2212-brushless-motor-w-mounting-base-kits-kv-1400",
      sourceLabel:"Спецификация RobotShop (A2212 1400KV)",
      benchNote:"Универсальный бюджетный мотор 1400 KV под винт 8×4 на 3S LiPo. Полный газ (~16 А) применять кратковременно, чтобы не перегреть обмотки.",
      rearMount:rearMountA2212,
      rows:[[40,11.1,3.8,5600,240],[50,11.1,5.6,7100,360],[65,11.1,8.8,8900,560],
        [80,11.1,12.5,10300,760],[100,11.0,16.4,11500,900]]
    },{
      id:"a2212-6t-2200-6040-v1",maker:"XXD / OEM",model:"A2212/6T",kv:2200,motorKg:.047,
      motorDiameter:.0275,overallLength:.044,shaftDiameter:.00317,propDiameter:.1524,propeller:"6 × 4 (6040)",
      cells:"3S LiPo (11,1 В)",escMinA:30,dataBasis:"Опубликованный стенд",
      priceHint:"~400–750 ₽ (ориентировочно на вторичном рынке, дек. 2026)",
      source:"https://www.robotshop.com/products/a2212-6t-2200kv-brushless-dc-motor-for-rc-quadcopters-planes-boats-vehicles-diy-kits",
      sourceLabel:"Спецификация RobotShop (A2212/6T 2200KV)",
      benchNote:"Высокооборотный вариант A2212 для быстрых крыльев и толкающих моделей с малым винтом 6×4 на 3S. Не ставьте винты больше 6 дюймов — ток резко вырастет.",
      rearMount:rearMountA2212,
      rows:[[40,11.1,7.6,12800,320],[50,11.1,11.6,15100,470],[70,11.1,16.2,17400,620],
        [85,11.0,19.5,18600,710],[100,10.9,22.5,19500,800]]
    },{
      id:"emax-mt1806-2280-6040-v1",maker:"EMAX",model:"MT1806",kv:2280,motorKg:.018,
      motorDiameter:.023,overallLength:.0267,shaftDiameter:.002,propDiameter:.1524,propeller:"APC 6 × 4",
      cells:"2–3S LiPo (стенд 3S 11,1 В)",escMinA:15,dataBasis:"Паспорт производителя",
      priceHint:"~500–900 ₽ (ориентировочно на вторичном рынке, дек. 2026)",
      source:"https://robu.in/product/emax-mt1806-brushless-dc-motor-kv2280-original-black-cap-cw/",
      sourceLabel:"Паспорт EMAX MT1806 (Robu)",
      altSource:"https://emaxmodel.com/pages/emax-product-directory",
      altSourceLabel:"Каталог EMAX",
      benchNote:"Лёгкий мотор массой 18 г для моделей 200–400 г. Точка 100% взята из таблицы EMAX (3S, APC 6×4: 11,3 А, 15 160 об/мин, 460 г); промежуточные точки оценены по кривой винта.",
      rearMount:rearMountM2_12x16,
      rows:[[40,11.1,2.1,7800,120],[50,11.1,3.2,9500,180],[70,11.1,5.9,12100,295],
        [85,11.1,8.4,13700,380],[100,11.1,11.3,15160,460]]
    },{
      id:"coreless-8520-1s-65mm-v1",maker:"Chaoli / OEM",model:"8520 Coreless",kv:13500,motorKg:.005,
      motorDiameter:.0085,overallLength:.026,shaftDiameter:.001,propDiameter:.065,propeller:"65 мм микро",
      cells:"1S LiPo (3,7 В)",escMinA:5,dataBasis:"Опубликованный стенд",
      priceHint:"~120–250 ₽ (ориентировочно на вторичном рынке, дек. 2026)",
      source:"https://robu.in/product/8520-magnetic-micro-coreless-motor-for-micro-quadcopters-2xcw-2xccw/",
      sourceLabel:"Спецификация 8520 Coreless (Robu)",
      benchNote:"Коллекторный микромотор 8,5 × 20 мм на 1S LiPo (3,7 В) для комнатных и пенопластовых моделей 40–100 г. Щёточный узел требует охлаждения и имеет ресурс ~10–20 часов.",
      rearMount:clampMount8520,
      rows:[[40,3.7,.7,21000,11],[50,3.7,1.0,26000,16],[70,3.7,1.6,33500,26],
        [85,3.7,2.1,38500,34],[100,3.7,2.6,42000,40]]
    },{
      id:"turnigy-d2826-10-1400-8040-v1",maker:"Turnigy",model:"D2826-10",kv:1400,motorKg:.050,
      motorDiameter:.028,overallLength:.040,shaftDiameter:.00317,propDiameter:.2032,propeller:"8 × 4 (8040)",
      cells:"2–3S LiPo (стенд 3S 11,1 В)",escMinA:30,dataBasis:"Опубликованный стенд",
      priceHint:"~550–1000 ₽ (ориентировочно на вторичном рынке, дек. 2026)",
      source:"https://hobbyking.com/en_us/turnigy-d2826-10-1400kv-brushless-outrunner-motor.html",
      sourceLabel:"Карточка Turnigy D2826-10 (HobbyKing)",
      benchNote:"Популярный мотор 28×30 мм (50 г, до 205 Вт, макс. 21 А) для парковых и учебных моделей 500–900 г. На 3S с винтом 8×4 даёт ~914 г тяги при 18,3 А.",
      rearMount:rearMountD2826,
      rows:[[40,11.1,4.1,5500,240],[50,11.1,6.2,7000,365],[65,11.1,9.7,8800,565],
        [80,11.1,13.7,10200,760],[100,11.0,18.3,11400,914]]
    },{
      id:"racerstar-br1104-4000-5030-v1",maker:"Racerstar",model:"BR1104",kv:4000,motorKg:.0055,
      motorDiameter:.014,overallLength:.014,shaftDiameter:.0015,propDiameter:.127,propeller:"5 × 3 (5030)",
      cells:"2–3S LiPo (стенд 3S 11,1 В)",escMinA:10,dataBasis:"Опубликованный стенд",
      priceHint:"~350–600 ₽ (AliExpress / Авито)",
      source:"https://www.banggood.com/Racerstar-Racing-Edition-1104-BR1104-4000KV-1-2S-Brushless-Motor-For-100-120-150-RC-Multirotor-FPV-Racing-Drone-p-1065661.html",
      sourceLabel:"Спецификация Racerstar BR1104 (Banggood)",
      benchNote:"Надёжный бесколлекторный микромотор 5,5 г для лёгких моделей из потолочки 90–220 г (в отличие от щёточных 8520 не изнашивает щётки).",
      rearMount:rearMountM2_9x9,
      rows:[[40,11.1,1.1,9500,42],[55,11.1,1.8,12200,68],[75,11.1,2.9,15100,108],
        [90,11.1,3.8,17000,134],[100,11.1,4.5,18100,152]]
    },{
      id:"emax-xa2212-980-9060-v1",maker:"EMAX",model:"XA2212",kv:980,motorKg:.051,
      motorDiameter:.0285,overallLength:.030,shaftDiameter:.003,propDiameter:.2286,propeller:"APC 9 × 6",
      cells:"3S LiPo (11,1–12,0 В)",escMinA:20,dataBasis:"Паспорт производителя",
      priceHint:"~700–1100 ₽ (AliExpress / Авито)",
      source:"https://emaxmodel.com/pages/emax-product-directory",
      sourceLabel:"Паспорт EMAX XA2212 (каталог EMAX)",
      benchNote:"«Золотой стандарт» для спокойного школьного тренера 450–850 г с высоким КПД (4,9–7,0 г/Вт) и запасом ресурса подшипников. Опорные точки EMAX @ 12,0 В: 7,1 А / 400 г / 6090 об/мин и 12,3 А / 730 г / 8220 об/мин.",
      rearMount:rearMountA2212,
      rows:[[40,11.1,3.8,4300,220],[60,11.1,7.1,6090,400],[80,11.5,9.6,7250,565],
        [100,12.0,12.3,8220,730]]
    },{
      id:"emax-xa2212-1400-8060-v1",maker:"EMAX",model:"XA2212",kv:1400,motorKg:.051,
      motorDiameter:.0285,overallLength:.030,shaftDiameter:.003,propDiameter:.2032,propeller:"APC 8 × 6",
      cells:"3S LiPo (11,1–12,0 В)",escMinA:30,dataBasis:"Паспорт производителя",
      priceHint:"~750–1150 ₽ (AliExpress / Авито)",
      source:"https://emaxmodel.com/pages/emax-product-directory",
      sourceLabel:"Паспорт EMAX XA2212 (каталог EMAX)",
      benchNote:"Надёжнее безымянных жёлтых A2212: ротор отбалансирован с завода, меньше вибраций и магниты не отклеиваются. Опорные точки EMAX @ 12,0 В: 11,9 А / 520 г / 8250 об/мин и 20,6 А / 940 г / 10750 об/мин.",
      rearMount:rearMountA2212,
      rows:[[40,11.1,6.2,6000,280],[60,11.1,11.9,8250,520],[80,11.5,16.0,9600,740],
        [100,12.0,20.6,10750,940]]
    },{
      id:"sunnysky-x2212-980-1047-v1",maker:"SunnySky",model:"X2212",kv:980,motorKg:.056,
      motorDiameter:.0275,overallLength:.030,shaftDiameter:.00317,propDiameter:.254,propeller:"APC 10 × 4.7",
      cells:"3S LiPo (11,1 В)",escMinA:25,dataBasis:"Паспорт производителя",
      priceHint:"~1100–1600 ₽ (AliExpress / Авито б/у от дронов)",
      source:"https://www.sunnyskyusa.com/products/sunnysky-x2212-brushless-motors",
      sourceLabel:"Таблица SunnySky X2212 (SunnySky USA)",
      benchNote:"Профессиональное качество обработки (японские подшипники EZO/NMB), высокий КПД (5,93 г/Вт при 870 г тяги). Отлично ищется на Авито в разборе от квадрокоптеров.",
      rearMount:rearMountA2212,
      rows:[[40,11.1,3.9,4600,280],[55,11.1,6.2,5700,440],[75,11.1,9.6,7100,660],
        [100,11.1,13.2,8200,870]]
    },{
      id:"sunnysky-x2212-1400-8040-v1",maker:"SunnySky",model:"X2212",kv:1400,motorKg:.056,
      motorDiameter:.0275,overallLength:.030,shaftDiameter:.00317,propDiameter:.2032,propeller:"APC 8 × 4",
      cells:"3S LiPo (11,1 В)",escMinA:35,dataBasis:"Паспорт производителя",
      priceHint:"~1200–1700 ₽",
      source:"https://www.sunnyskyusa.com/products/sunnysky-x2212-brushless-motors",
      sourceLabel:"Таблица SunnySky X2212 (SunnySky USA)",
      benchNote:"Запас тяги до 1,23 кг — хватит даже для тяжёлых копийных моделей и крутого пилотажа; на 70% газа даёт 700 г при всего 12,3 А!",
      rearMount:rearMountA2212,
      rows:[[40,11.1,4.1,6500,300],[55,11.1,7.6,8600,500],[70,11.1,12.3,10200,700],
        [85,11.1,18.0,11800,900],[100,11.1,28.0,13500,1230]]
    }
  ].map(entry=>Object.freeze({...entry,rearMount:entry.rearMount||rearMount,rows:Object.freeze(entry.rows.map(row=>{
    const [percent,voltage,current,rpm,thrustGf]=row;
    return Object.freeze({percent,voltage,current,rpm,thrustGf,thrustN:thrustGf*gfToN});
  }))}));
  const byId=new Map(profiles.map(profile=>[profile.id,profile]));
  const get=id=>byId.get(id);
  const label=p=>`${p.maker} ${p.model} ${p.kv} KV · ${p.propeller}`;
  const isAlternative=part=>part.catalogId==="electric-drive"||part.catalogId==="propeller";
  const hasBattery=model=>(model.parts||[]).some(part=>part.catalogId==="battery"||VZ.equipmentPassports?.isBattery(part));
  const batteryAccounting="installed-first-v1";
  const supportsM3Plate=profile=>Boolean(profile?.rearMount&&profile.rearMount.threads>0&&profile.rearMount.thread==="M3");

  function validate(model){
    const prop=model.prop;
    if(prop.batteryAccounting!==undefined&&prop.batteryAccounting!==batteryAccounting)
      throw Error("Неизвестный способ расчёта массы батареи.");
    if(prop.passportId===undefined)return;
    if(!get(prop.passportId))throw Error("Неизвестный паспорт силовой установки.");
    if(model.parts?.some(isAlternative))throw Error("В сборке есть учебный привод или отдельный винт. Снимите эти детали, чтобы применить паспорт двигателя.");
    if(prop.batteryStation!==undefined&&(!Number.isFinite(prop.batteryStation)||prop.batteryStation<0||prop.batteryStation>1))
      throw Error("Положение батареи должно быть от 0 до 100% длины корпуса.");
    if(prop.motorMass<0||prop.batteryMass<0)throw Error("Масса силовой установки должна быть неотрицательной.");
  }

  function interpolatePoint(profile,percent){
    const clamped=Math.max(0,Math.min(100,percent));
    const first=profile.rows[0];
    let prior={percent:0,voltage:first.voltage,current:0,rpm:0,thrustGf:0,thrustN:0};
    for(const point of profile.rows){
      if(clamped<=point.percent){
        const t=(clamped-prior.percent)/(point.percent-prior.percent);
        const lerp=(a,b)=>a+(b-a)*t;
        return {
          percent:clamped,
          voltage:prior.percent===0?point.voltage:lerp(prior.voltage,point.voltage),
          current:lerp(prior.current,point.current),
          rpm:lerp(prior.rpm,point.rpm),
          thrustGf:lerp(prior.thrustGf,point.thrustGf),
          thrustN:lerp(prior.thrustN,point.thrustN)
        };
      }
      prior=point;
    }
    return {...prior};
  }

  function staticThrust(profile,fraction){
    const percent=fraction*100;
    let priorPercent=0,priorThrust=0;
    for(const point of profile.rows){
      if(percent<=point.percent){
        const t=(percent-priorPercent)/(point.percent-priorPercent);
        return priorThrust+(point.thrustN-priorThrust)*t;
      }
      priorPercent=point.percent;priorThrust=point.thrustN;
    }
    return priorThrust;
  }

  function compatibility(profile,totalMassKg,batteryMah=1000){
    if(!profile)throw Error("Выберите паспорт двигателя для оценки совместимости.");
    if(!Number.isFinite(totalMassKg)||totalMassKg<=0)throw Error("Масса самолёта должна быть больше нуля.");
    if(!Number.isFinite(batteryMah)||batteryMah<=0)throw Error("Ёмкость батареи должна быть больше нуля.");
    const maxThrustN=staticThrust(profile,1);
    const maxThrustGf=maxThrustN/gfToN;
    const weightN=totalMassKg*G0;
    const twr=maxThrustN/weightN;
    let verdict;
    if(twr<0.35){
      verdict={level:"bad",label:"Тяги недостаточно",text:"T/W ниже 0,35 — модель не сможет уверенно набирать высоту. Возьмите более тяговитый мотор или облегчите конструкцию."};
    }else if(twr<0.6){
      verdict={level:"warn",label:"Для плавного полёта",text:"Подойдёт для лёгкого мотопланера и спокойного набора высоты (0,35 ≤ T/W < 0,6)."};
    }else if(twr<=1.2){
      verdict={level:"ok",label:"Оптимальный подбор",text:"Хороший запас тяги для взлёта с полосы и учебного полёта (0,6 ≤ T/W ≤ 1,2)."};
    }else{
      verdict={level:"ok",label:"Высокая тяговооружённость",text:"Большой запас тяги (T/W > 1,2): уверенный вертикальный набор, но следите за током и прочностью крепления."};
    }
    const iMax=Math.max(...profile.rows.map(r=>r.current));
    const escCalcA=Math.ceil(iMax*1.25);
    const escRecommendedA=Math.max(profile.escMinA||0,escCalcA);
    const p50=interpolatePoint(profile,50);
    const p100=interpolatePoint(profile,100);
    const usableAh=(batteryMah/1000)*0.8;
    const flightMin50=p50.current>0?(usableAh/p50.current)*60:0;
    const flightMin100=p100.current>0?(usableAh/p100.current)*60:0;
    return {
      totalMassKg,
      totalMassG:totalMassKg*1000,
      maxThrustN,
      maxThrustGf,
      twr,
      verdict,
      iMax,
      escCalcA,
      escRecommendedA,
      batteryMah,
      usableAh,
      current50:p50.current,
      current100:p100.current,
      flightMin50,
      flightMin100
    };
  }

  function propFront(prop,profile){
    return prop.x-profile.overallLength/2;
  }

  function rearFace(prop,profile){
    return prop.x+profile.overallLength/2-profile.rearMount.rearShaftM;
  }

  const mountRotation=Object.freeze({x:Math.PI/2,y:0,z:Math.PI/2});
  function fastenerCentres(spec){
    if(!spec||!spec.threads)return [];
    const x=spec.horizontalMm/2,y=spec.verticalMm/2;
    return [[-x,0],[x,0],[0,-y],[0,y]];
  }
  function mountPlate(model,id,{width,height,thickness,screws,shaft}){
    const prop=model.prop,profile=prop.installed&&get(prop.passportId);
    if(!profile)throw Error("Установите двигатель с паспортом крепления.");
    const spec=profile.rearMount;
    if(!spec||!spec.threads)
      throw Error(`Мотор ${profile.maker} ${profile.model} крепится зажимом корпуса (${spec?.thread||"без фланца"}), без заднего креста M3.`);
    if(spec.thread!=="M3")
      throw Error(`Мотор ${profile.maker} ${profile.model} имеет фланец ${spec.threads} × ${spec.thread} (${spec.horizontalMm} × ${spec.verticalMm} мм). Автопластина строится только под задний крест 4 × M3.`);
    if(![width,height,thickness,screws,shaft].every(n=>Number.isFinite(n)&&n>=1&&n<=2000))
      throw Error("Введите размеры от 1 до 2000 мм.");
    const shaftMm=Number((profile.shaftDiameter*1000).toFixed(2));
    if(screws<3||shaft<=profile.shaftDiameter*1000)
      throw Error(`Под M3 требуется Ø от 3 мм. Отверстие под вал должно быть больше Ø${shaftMm} мм.`);
    const x=spec.horizontalMm/2,y=spec.verticalMm/2,r=screws/2,bore=shaft/2;
    const holesMm=[...fastenerCentres(spec).map(([u,v])=>[u,v,r]),[0,0,bore]];
    if(holesMm.some(([u,v,radius])=>Math.abs(u)+radius>=width/2||Math.abs(v)+radius>=height/2))
      throw Error("Отверстие выходит на край. Увеличьте пластину или уменьшите диаметр.");
    if(bore+r>=Math.min(x,y)||2*r>=Math.min(2*x,2*y,Math.hypot(x,y)))
      throw Error("Отверстия пересекаются. Уменьшите их диаметры.");
    const size={x:width/1000,y:height/1000,z:thickness/1000};
    const part={id,name:"Моторама · 4 × M3",type:"box",size,material:"plastic",mass:null,color:"#526d60",
      position:{x:rearFace(prop,profile)+size.z/2,y:0,z:0},rotation:{...mountRotation},
      mount:{surface:"motorRear",pattern:spec.id,station:0,offset:{x:0,y:0,z:0}}};
    const holes=holesMm.map(([u,v,radius])=>({x:u/1000,y:v/1000,radiusM:radius/1000}));
    return {part,holes};
  }

  VZ.drivePassports={profiles:Object.freeze(profiles),get,label,validate,interpolatePoint,staticThrust,compatibility,
    supportsM3Plate,hasBattery,isAlternative,propFront,rearFace,fastenerCentres,mountPlate,batteryAccounting};
})(globalThis);
