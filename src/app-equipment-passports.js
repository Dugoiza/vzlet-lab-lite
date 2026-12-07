(function(root){
  "use strict";
  const VZ=root.VZ=root.VZ||{};
  const profiles=[
    {id:"tattu-850-3s-xt30-v1",name:"Tattu 850 мА·ч · 3S XT30",role:"Аккумулятор",kind:"battery",
      sku:"TA-45C-850-3S1P-XT30",sizeMm:[60,30,22],sizeToleranceMm:[5,2,2],massG:76,massToleranceG:20,station:.27,color:"#4e5049",
      cells:3,voltage:11.1,capacityMah:850,cellC:45,connector:"XT30",
      source:"https://genstattu.com/tattu-850mah-11-1v-45c-3s1p-lipo-battery-pack-with-xt30-plug.html"},
    {id:"skywalker-30a-v2-mini-v1",name:"Hobbywing Skywalker 30A V2 Mini",role:"Регулятор",kind:"esc",
      sku:"30205202",sizeMm:[44,18,10],massG:23,station:.16,color:"#466261",inputCells:[2,4],continuousA:30,peakA:50,becV:5,becA:3,
      connector:"Провода без силового разъёма",
      source:"https://www.hobbywing.com/en/uploads/file/20250930/64b726be7a56c9f415385f77683cdc46.pdf"},
    {id:"hitec-hs55-v1",name:"Hitec HS-55",role:"Сервопривод",kind:"servo",sku:"HS-55",sizeMm:[22.8,11.6,24],massG:8,
      station:.61,color:"#343f4f",voltageRange:[4.8,6],stallA:.45,torqueKgfCm:[1.2,1.5],secondsPer60LowV:.17,
      source:"https://hitecrcd.com/hs-55-economy-feather-servo/?setCurrencyId=1"},
    {id:"flysky-fs-ia6b-v1",name:"FlySky FS-iA6B",role:"Приёмник",kind:"receiver",sku:"FS-iA6B",sizeMm:[47,26.2,15],massG:10,
      station:.44,color:"#343d3e",voltageRange:[4,8.4],pwmChannels:6,protocol:"AFHDS 2A",
      source:"https://www.flysky-cn.com/ia6b-canshu"}
  ].map(profile=>Object.freeze({...profile,sizeMm:Object.freeze(profile.sizeMm)}));
  const byId=new Map(profiles.map(profile=>[profile.id,profile]));
  const get=id=>byId.get(id);
  const isBattery=part=>part.catalogId==="battery"||get(part.catalogId)?.kind==="battery";
  const vector=(x,y,z)=>({x,y,z});
  const metric=mm=>vector(...mm.map(value=>value/1000));

  function validatePart(part){
    const profile=get(part.catalogId);
    if(!profile)return;
    if(part.type!=="box"||part.mass===null||Object.entries(metric(profile.sizeMm)).some(([axis,size])=>Math.abs(part.size[axis]-size)>1e-10))
      throw Error("Габариты паспортной детали должны совпадать с её моделью. Для произвольного размера выберите учебную деталь.");
  }

  function inspect(model){
    const installed=model.parts.map(part=>get(part.catalogId)).filter(Boolean);
    if(!installed.length)return [];
    const batteries=model.parts.filter(isBattery),escs=installed.filter(p=>p.kind==="esc");
    const battery=batteries.length===1&&get(batteries[0].catalogId),esc=escs.length===1&&escs[0];
    const receivers=installed.filter(p=>p.kind==="receiver"),servos=installed.filter(p=>p.kind==="servo");
    const bundledDrive=model.parts.some(part=>part.catalogId==="electric-drive");
    const messages=[];
    const add=(level,text)=>messages.push({level,text});
    if(!battery||!esc)add("review","Для сверки питания оставьте один паспортный аккумулятор и один паспортный регулятор.");
    if(bundledDrive&&batteries.length)add("review","В сборке есть учебный электромотор с питанием и отдельный аккумулятор. Уточните состав и массу.");
    if(esc&&battery){
      const [low,high]=esc.inputCells;
      if(battery.cells<low||battery.cells>high)add("error","Число секций аккумулятора вне диапазона регулятора.");
      else add("ok",`${battery.cells}S входит в диапазон регулятора ${low}–${high}S.`);
      add("review",`На аккумуляторе ${battery.connector}. У регулятора нет силового разъёма.`);
    }
    const drive=model.prop.installed&&VZ.drivePassports?.get(model.prop.passportId);
    if(esc&&drive){
      const measured=Math.max(...drive.rows.map(point=>point.current));
      add(measured>esc.continuousA?"error":"ok",`Ток в таблице двигателя до ${measured.toLocaleString("ru-RU")} А. Длительный ток регулятора ${esc.continuousA} А.`);
    }
    if(esc){
      for(const part of new Set([...receivers,...servos])){
        const [low,high]=part.voltageRange;
        add(esc.becV<low||esc.becV>high?"error":"ok",`BEC ${esc.becV} В · диапазон ${part.sku} ${low.toLocaleString("ru-RU")}–${high.toLocaleString("ru-RU")} В.`);
      }
      if(servos.length){
        const stalled=servos.reduce((sum,part)=>sum+part.stallA,0);
        add(stalled>esc.becA?"error":"review",`Паспортный ток остановленных сервоприводов ${stalled.toLocaleString("ru-RU",{maximumFractionDigits:2})} А. Нагрузка приёмника и остальных устройств требует замера.`);
      }
    }
    const pwmInputs=servos.length+Math.max(escs.length,Number(model.prop.installed||bundledDrive));
    if(receivers.length===1&&pwmInputs>receivers[0].pwmChannels)
      add("error",`Для подключений нужно ${pwmInputs} PWM-каналов. У приёмника ${receivers[0].pwmChannels}.`);
    return messages;
  }

  function envelope(part,model){
    const G=VZ.partGeometry,profile=get(part.catalogId);
    const size=profile?.sizeToleranceMm?metric(profile.sizeMm.map((value,i)=>value+profile.sizeToleranceMm[i])):part.size;
    return G.orientedBox(G.resolvedPart(part,model),size);
  }

  function placement(model,focusId){
    const G=VZ.partGeometry,byId=new Map(model.parts.map(part=>[part.id,part]));
    const bodies=[],issues=[];
    for(const part of model.parts){
      const profile=get(part.catalogId);
      if(!profile&&!part.batteryTray&&!part.gearUpperSocket)continue;
      const box=envelope(part,model);
      bodies.push({part,profile,envelope:box});
      if(!profile||(focusId&&part.id!==focusId))continue;
      let support=part;
      while(support?.joint)support=byId.get(support.joint.parentId);
      if((!support.mount||support.mount.surface==="fuselage")&&!VZ.render3d.fitsFuselage(model,box.vertices)){
        issues.push({level:"review",kind:"outside",partIds:[part.id]});
      }
    }
    for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++){
      const a=bodies[i],b=bodies[j],partIds=[a.part.id,b.part.id];
      if(focusId&&!partIds.includes(focusId)||!a.profile&&!b.profile)continue;
      if(a.part.batteryTray&&a.part.joint?.parentId===b.part.id||b.part.batteryTray&&b.part.joint?.parentId===a.part.id)continue;
      if(!G.boxesOverlap(a.envelope,b.envelope))continue;
      const both=!!(a.profile&&b.profile);
      issues.push({level:both?"error":"review",kind:both?"overlap":"clearance",partIds});
    }
    return issues;
  }

  function batteryTray(battery,id,{gap,floor,wall,rise,slotWidth,slotHeight}){
    const profile=get(battery.catalogId);
    if(profile?.kind!=="battery")throw Error("Выберите паспортный аккумулятор.");
    if(!Number.isFinite(gap)||gap<.1||gap>50||![floor,wall,rise,slotWidth,slotHeight].every(n=>Number.isFinite(n)&&n>=1&&n<=50))
      throw Error("Задайте зазор от 0,1 мм, остальные размеры от 1 мм. Верхний предел 50 мм.");
    const [length,width,height]=profile.sizeMm,[lengthTolerance,widthTolerance]=profile.sizeToleranceMm;
    const outerX=length+lengthTolerance,innerY=width+widthTolerance+2*gap,outerY=innerY+2*wall;
    if(slotWidth>=outerX-2*wall||slotHeight>=rise)
      throw Error("Вырез ленты выходит за стенки лотка. Уменьшите прорезь или увеличьте стенки.");
    const thickness=floor+rise,baseTop=(floor-rise)/2;
    const zero=vector(0,0,0);
    const part={id,type:"box",name:"Лоток аккумулятора",size:metric([outerX,outerY,thickness]),position:{...battery.position},rotation:{...zero},
      material:"plastic",mass:null,color:"#516b5c",batteryTray:true,
      joint:{parentId:battery.id,offset:metric([0,0,-height/2-baseTop]),rotation:{...zero}}};
    const cut=(size,at)=>({kind:"subtract",tool:{sizeM:metric(size),centerM:metric([0,0,at])}});
    const operations=[cut([outerX+2,innerY,rise+2],baseTop+(rise+2)/2),
      cut([slotWidth,outerY+2,slotHeight],baseTop+rise/2)];
    return {part,operations,openingMm:innerY};
  }

  const catalog=profiles.map(profile=>({id:profile.id,name:profile.name,kind:profile.kind,category:"Аппаратура по паспорту",grade:8}));
  VZ.equipmentPassports={get,isBattery,validatePart,inspect,envelope,placement,batteryTray,catalog,metric};
})(globalThis);
