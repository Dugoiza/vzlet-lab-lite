(function(root){
  "use strict";
  const V=root.VZ=root.VZ||{};
  const axes=["roll","pitch","yaw"];
  const names={battery:"Аккумулятор → регулятор",motor:"Регулятор → двигатель",bec:"Регулятор ↔ приёмник",roll:"Элероны",pitch:"Руль высоты",yaw:"Руль направления"};
  const branches=Object.keys(names);
  const id=value=>typeof value==="string"&&/^[a-z][a-z0-9-]{0,55}$/i.test(value);
  const between=(value,[low,high])=>value>=low&&value<=high;
  const object=value=>value&&typeof value==="object"&&!Array.isArray(value);
  const profile=part=>V.equipmentPassports.get(part?.catalogId);

  function validate(model){
    const w=model.wiring;
    if(w===undefined)return;
    if(!object(w)||w.schema!==1||![w.batteryId,w.escId,w.receiverId].every(id)||!object(w.channels)||
      Object.keys(w.channels).some(axis=>!axes.includes(axis))||!Array.isArray(w.open)||
      new Set(w.open).size!==w.open.length||w.open.some(key=>!branches.includes(key)))throw Error("Повреждена схема проводки.");
    const rows=Object.values(w.channels);
    if(rows.some(row=>!object(row)||!id(row.partId)))throw Error("Для каждого выбранного канала укажите сервопривод.");
    const devices=[w.batteryId,w.escId,w.receiverId,...rows.map(row=>row.partId)];
    if(new Set(devices.map(value=>value.toLowerCase())).size!==devices.length)
      throw Error("Каждый прибор можно назначить только один раз.");
    const channels=[w.throttleChannel,...rows.map(row=>row.channel)];
    const receiver=profile(model.parts.find(part=>part.id===w.receiverId));
    const max=receiver?.kind==="receiver"?receiver.pwmChannels:6;
    if(channels.some(channel=>!Number.isInteger(channel)||channel<1||channel>max))throw Error(`Выберите каналы CH1–CH${max}.`);
    if(new Set(channels).size!==channels.length)throw Error("Два прибора назначены на один канал. Выберите свободный канал.");
  }

  function inspect(model){
    const w=model.wiring;
    if(!w)return null;
    const get=(id,kind)=>model.parts.find(part=>part.id===id&&profile(part)?.kind===kind);
    const battery=get(w.batteryId,"battery"),esc=get(w.escId,"esc"),receiver=get(w.receiverId,"receiver");
    const servos=Object.fromEntries(axes.map(axis=>[axis,get(w.channels[axis]?.partId,"servo")]));
    const pack=profile(battery),reg=profile(esc),radio=profile(receiver);
    const closed=key=>!w.open.includes(key);
    const bus=!!(pack&&reg&&between(pack.cells,reg.inputCells)&&closed("battery"));
    const receiverPower=!!(bus&&radio&&between(reg.becV,radio.voltageRange)&&closed("bec"));
    const motor=!!(receiverPower&&model.prop.installed&&closed("motor"));
    const channels=Object.fromEntries(axes.map(axis=>[axis,!!(receiverPower&&servos[axis]&&
      between(reg.becV,profile(servos[axis]).voltageRange)&&closed(axis))]));
    const missing={battery:!battery||!esc,motor:!esc||!model.prop.installed,bec:!esc||!receiver,
      ...Object.fromEntries(axes.map(axis=>[axis,!receiver||!servos[axis]]))};
    const active={battery:bus,motor,bec:receiverPower,...channels};
    const links=branches.filter(key=>!axes.includes(key)||w.channels[key]).map(key=>({key,
      channel:key==="bec"?w.throttleChannel:w.channels[key]?.channel,
      state:missing[key]?"missing":!closed(key)?"open":active[key]?"ready":"inactive"}));
    const used=[w.throttleChannel,...Object.values(w.channels).map(row=>row.channel)];
    const free=Array.from({length:radio?.pwmChannels??0},(_,i)=>i+1).filter(channel=>!used.includes(channel));
    return {battery,esc,receiver,servos,links,free,power:{battery:bus,receiver:receiverPower,motor,channels}};
  }

  V.wiring={axes,names,branches,validate,inspect,profile};
})(globalThis);
