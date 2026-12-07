(function (root) {
  "use strict";
  const VZ=root.VZ;
  const format="vzlet-project-v1";
  const keys=Object.freeze({model:"vzlet_lab_v2",baseline:"vzlet_lab_baseline",journal:"vzlet_experiments",
    recordings:"vzlet_lab_uch_dere_last_recordings"});
  const workshopFields={
    measurement:["span","mass","note","reference"],trial:["alt","speed","dist","time","note","prediction","model"],
    photo:["image","caption"],log:["text"],stages:["id","done"]
  };
  const tunnel=()=>VZ.tunnelMeasurements;
  const comparison=run=>VZ.tunnelComparison?.flagged(run);
  const belongs=(run,model)=>tunnel().projectId(run?.model)===tunnel().projectId(model);
  function conflictingProject(candidate,model){
    const left=tunnel().projectId(candidate),right=tunnel().projectId(model);
    return left!==null&&right!==null&&left!==right;
  }

  const bounded=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
  const shortText=(s,max)=>typeof s==="string"&&s.length>0&&s.length<=max;
  const validId=id=>shortText(id,80)&&/^[A-Za-z0-9-]+$/.test(id);
  const onlyFields=(obj,names)=>obj && typeof obj==="object" && !Array.isArray(obj) &&
    Object.keys(obj).every(key=>names.includes(key));

  function jpeg(image){
    if(!shortText(image,2*1024*1024)||!image.startsWith("data:image/jpeg;base64,/9j/"))return false;
    const encoded=image.slice("data:image/jpeg;base64,".length);
    if(encoded.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return false;
    const bytes=atob(encoded);
    return bytes.endsWith("\xff\xd9");
  }

  function workshopRecord(type,row,pid){
    if(type==="stages")
      return onlyFields(row,workshopFields.stages)&&row.id===pid&&Array.isArray(row.done)&&
        row.done.every(n=>Number.isInteger(n)&&n>=0&&n<5)&&new Set(row.done).size===row.done.length;
    if(!onlyFields(row,["id","project","date","modelKey",...workshopFields[type]])||!validId(row.id)||
        row.project!==pid||!shortText(row.date,64)||!Number.isFinite(Date.parse(row.date))||
        (row.modelKey!==undefined && !(typeof row.modelKey==="string" && /^[\da-f]{16}$/.test(row.modelKey))))return false;
    if(type==="log")return shortText(row.text,1200);
    if(type==="photo")return shortText(row.caption,160)&&jpeg(row.image);
    if(type==="measurement"){
      const ref=row.reference;
      return bounded(row.span,.1,20000)&&bounded(row.mass,.1,50000)&&shortText(row.note,500)&&
        onlyFields(ref,["span","mass","name"])&&Number.isFinite(ref.span)&&ref.span>0&&
        Number.isFinite(ref.mass)&&ref.mass>0&&typeof ref.name==="string";
    }
    const estimate=row.prediction;
    VZ.core.readModel(row.model);
    return row.model.eduProjectId===pid && (row.modelKey===undefined ||
      row.modelKey===VZ.workshopMeasurements.revisionKey(row.model))&&
      bounded(row.alt,.1,50)&&bounded(row.speed,.1,50)&&bounded(row.dist,0,10000)&&bounded(row.time,.1,2000)&&
      shortText(row.note,600)&&onlyFields(estimate,["dist","time","landed"])&&Number.isFinite(estimate.dist)&&
      estimate.dist>=0&&Number.isFinite(estimate.time)&&estimate.time>=0&&typeof estimate.landed==="boolean";
  }

  function validateWorkshop(groups,pid){
    if(!validId(pid)||!onlyFields(groups,Object.keys(workshopFields)))throw new Error("Неизвестный журнал мастерской.");
    for(const [type,rows] of Object.entries(groups)){
      if(!Array.isArray(rows)||rows.some(row=>!workshopRecord(type,row,pid))||
          new Set(rows.map(row=>row.id)).size!==rows.length)
        throw new Error("В журнале мастерской есть повреждённая, чужая или повторная запись.");
    }
  }

  function canonical(data) {
    return JSON.stringify(data,(_key,value)=>
      value && typeof value==="object" && !Array.isArray(value)
        ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])) : value);
  }

  const assembly=model=>canonical(VZ.core.readModel(model));

  function projectAssemblies(saved,baseline,journal=[]) {
    const models=[saved.model,...saved.versions.map(version=>version.model)];
    if(baseline)models.push(baseline.model);
    for(const run of journal)if(comparison(run)&&belongs(run,saved.model))models.push(run.modelA,run.model);
    return new Set(models.filter(model=>belongs({model},saved.model)).map(assembly));
  }

  function conditions(value) {
    if(!value||![value.angle,value.speed,value.rho].every(Number.isFinite)||
      value.angle < -8||value.angle > 22||value.speed < 3||value.speed > 30||value.rho < .2||value.rho > 1.4)
      throw new Error("Недопустимые условия опыта в аэротрубе.");
    if(Object.hasOwn(value,"balanceSolver")){
      if(value.mode!=="balance"||value.balanceSolver!==tunnel().vortexMethod)
        throw Error("Неизвестный метод закреплённого опыта.");
      return {mode:value.mode,...VZ.tunnelComparison.conditions(value.mode,value)};
    }
    return {angle:value.angle,speed:value.speed,rho:value.rho};
  }

  function checkPinnedFlow(model,c){
    if(c.balanceSolver!==tunnel().vortexMethod)return;
    const result=VZ.sectionFlow.vortexBalance(model,c.speed,c.rho,c.angle*VZ.core.U.D2R,c.beta,c.controls);
    if(result.mode!=="attached")throw Error(result.description||"Вихревой расчёт для этой сборки недоступен.");
  }

  function decode(key,value) {
    if(typeof value!=="string")throw new Error("Запись проекта должна быть строкой JSON.");
    const data=JSON.parse(value);
    if(/<\s*(?:script\b|iframe\b|object\b|embed\b|svg\b|img\b|[a-z]+\s+[^>]*\bon[a-z]+\s*=)/i.test(JSON.stringify(data)))
      throw new Error("В пакете обнаружена активная HTML-разметка.");
    if(key===keys.model){
      if(!data||!Array.isArray(data.versions))throw new Error("В пакете нет модели и вариантов.");
      VZ.core.readModel(data.model);
      for(const variant of data.versions){
        if(typeof variant?.label!=="string")throw new Error("В пакете повреждён вариант модели.");
        VZ.core.readModel(variant.model);
      }
    }else if(key===keys.baseline){
      const model=VZ.core.readModel(data?.model);
      if(!Number.isFinite(data.time))throw new Error("В пакете повреждена запись самолёта A.");
      if(data.conditions!==undefined){
        const checked=conditions(data.conditions);
        if((Object.hasOwn(data.conditions,"balanceSolver")||data.conditions.mode==="balance")&&canonical(checked)!==canonical(data.conditions))
          throw Error("В пакете повреждены условия закреплённого опыта.");
        checkPinnedFlow(model,checked);
      }
    }else if(key===keys.journal){
      if(!Array.isArray(data))throw new Error("В пакете повреждён журнал аэротрубы.");
      const ids=new Set();
      for(const run of data){
        if(comparison(run)){
          VZ.tunnelComparison.validate(run);
          if(ids.has(run.id))throw new Error("В журнале повторяется идентификатор расчёта.");
          ids.add(run.id);continue;
        }
        VZ.core.readModel(run?.model);
        if(![run.time,run.angle,run.speed].every(Number.isFinite)||
          !(Number.isFinite(run.lift)||Number.isFinite(run.profile?.cl)||Number.isFinite(run.lattice?.stepCount)))
          throw new Error("В пакете повреждён опыт аэротрубы.");
        if(tunnel().flagged(run)){
          tunnel().validateRun(run);
          if(ids.has(run.id))throw new Error("В журнале повторяется идентификатор расчёта.");
          ids.add(run.id);
        }
      }
    }else if(key===keys.recordings){
      if(!Array.isArray(data))throw new Error("В пакете повреждены записи полёта.");
      data.forEach(record=>VZ.uchDerePhysics.validateRecording(record));
    }else{
      throw new Error("Пакет проекта содержит неизвестное хранилище.");
    }
    return data;
  }

  function validate(packet) {
    if(packet?.format!==format||!packet.entries||typeof packet.entries!=="object"||
      Array.isArray(packet.entries)||!Object.hasOwn(packet.entries,keys.model))
      throw new Error("В файле отсутствует переносимый проект.");
    const decoded=Object.fromEntries(Object.entries(packet.entries).map(([key,value])=>[key,decode(key,value)]));
    const saved=decoded[keys.model],baseline=decoded[keys.baseline];
    if(saved.versions.some(version=>conflictingProject(version.model,saved.model))||conflictingProject(baseline?.model,saved.model))
      throw Error("В пакете есть версия или самолёт A другого проекта.");
    if(decoded[keys.journal]?.some(run=>(comparison(run)||tunnel().flagged(run))&&!belongs(run,saved.model)))
      throw Error("В пакете есть опыт другого проекта.");
    if(decoded[keys.recordings]){
      const models=projectAssemblies(saved,baseline,decoded[keys.journal]);
      if(decoded[keys.recordings].some(record=>!models.has(assembly(record.model))))
        throw new Error("Запись полёта не относится к сборкам проекта.");
    }
    if(Object.hasOwn(packet,"partMeasurements")){
      if(!Array.isArray(packet.partMeasurements))throw new Error("В пакете повреждён журнал замеров деталей.");
      const ids=new Set();
      for(const record of packet.partMeasurements){
        VZ.workshopMeasurements.validate(record);
        if(record.project!==decoded[keys.model].model.eduProjectId||ids.has(record.id))
          throw new Error("В журнале замеров есть чужая или повторная запись.");
        ids.add(record.id);
      }
    }
    if(Object.hasOwn(packet,"workshop"))validateWorkshop(packet.workshop,decoded[keys.model].model.eduProjectId);
    return packet;
  }

  function snapshot(state) {
    const saved={model:state.model,versions:state.versions.filter(version=>belongs(version,state.model)),level:state.level,grade:state.grade};
    const entries={[keys.model]:JSON.stringify(saved)};
    const baseline=localStorage.getItem(keys.baseline);
    if(baseline!==null&&belongs(JSON.parse(baseline),state.model))entries[keys.baseline]=baseline;
    const journal=localStorage.getItem(keys.journal);
    if(journal!==null){
      const owned=decode(keys.journal,journal).filter(run=>belongs(run,state.model));
      if(owned.length)entries[keys.journal]=JSON.stringify(owned);
    }
    const recent=localStorage.getItem(keys.recordings);
    if(recent!==null){
      const records=JSON.parse(recent);
      if(!Array.isArray(records))throw new Error("Повреждены локальные записи полёта.");
      const models=projectAssemblies(saved,entries[keys.baseline] && JSON.parse(entries[keys.baseline]),
        entries[keys.journal]&&JSON.parse(entries[keys.journal]));
      const owned=records.filter(record=>models.has(assembly(record?.model)));
      if(owned.length)entries[keys.recordings]=JSON.stringify(owned);
    }
    const packet={format,created:new Date().toISOString(),entries};
    const pid=state.model.eduProjectId;
    if(pid){
      const records=VZ.workshopMeasurements.measurements(pid);
      if(records.length)packet.partMeasurements=records;
      const workshop={};
      for(const type of Object.keys(workshopFields)){
        const rows=type==="stages"?[VZ.edu.read(type,pid)].filter(Boolean):VZ.edu.all(type).filter(row=>row.project===pid);
        if(rows.length)workshop[type]=rows;
      }
      if(Object.keys(workshop).length)packet.workshop=workshop;
    }
    return validate(packet);
  }

  function replace(changes) {
    const before=changes.map(([key])=>localStorage.getItem(key));
    const write=(key,value)=>value===null?localStorage.removeItem(key):localStorage.setItem(key,value);
    let count=0;
    try{
      for(const [key,value] of changes){
        if(value!==before[count])write(key,value);
        count++;
      }
    }catch(error){
      try{
        while(count>0){
          count--;
          if(changes[count][1]!==before[count])write(changes[count][0],before[count]);
        }
      }catch(restoreError){
        throw new Error("Хранилище недоступно. Не удалось полностью восстановить прежние записи.",{cause:restoreError});
      }
      throw new Error("Браузер не записал изменения. Прежние данные сохранены.",{cause:error});
    }
  }

  function restore(packet) {
    const {entries}=validate(packet);
    const model=JSON.parse(entries[keys.model]).model;
    const incoming=entries[keys.journal]===undefined?[]:JSON.parse(entries[keys.journal]).filter(run=>belongs(run,model));
    let unrelated=[];
    const previous=localStorage.getItem(keys.journal);
    try{
      const rows=JSON.parse(previous);
      if(Array.isArray(rows))unrelated=rows.filter(run=>run?.model&&!belongs(run,model));
    }catch{unrelated=[];}
    const mergedJournal=[...unrelated,...incoming];
    const journal=mergedJournal.length?JSON.stringify(mergedJournal):null;
    if(journal!==null)decode(keys.journal,journal);
    const changes=Object.values(keys).map(key=>[key,key===keys.journal?journal:entries[key]??null]);
    const groups=Object.entries(packet.workshop??{});
    groups.push(["partMeasurement",packet.partMeasurements??[]]);
    for(const [type,rows] of groups)for(const record of rows){
      const key="vzlet.edu.v1."+type+"."+record.id,value=JSON.stringify(record);
      const previous=localStorage.getItem(key);
      if(previous!==null){
        if(previous!==value && canonical(JSON.parse(previous))!==canonical(record))
          throw new Error("На устройстве уже есть другая запись мастерской с этим идентификатором. Проект сохранён без изменений.");
        continue;
      }
      changes.push([key,value]);
    }
    replace(changes);
  }

  function writeExperiment(run,history) {
    if(tunnel().flagged(run))tunnel().validateRun(run);
    const changes=[[keys.journal,JSON.stringify(history)]];
    if(run.mode==="airplane"){
      const baseline={model:run.model,time:run.time,conditions:conditions(run)};
      changes.unshift([keys.baseline,JSON.stringify(baseline)]);
      replace(changes);
      return baseline;
    }
    replace(changes);
    return null;
  }

  function pinBaseline(run){
    if(Object.hasOwn(run,"balanceSolver")&&run.balance?.mode!=="attached")
      throw Error(run.balance?.description||"Вихревой расчёт для этой сборки недоступен.");
    const baseline={model:run.model,time:run.time,conditions:conditions(run)};
    checkPinnedFlow(baseline.model,baseline.conditions);
    replace([[keys.baseline,JSON.stringify(baseline)]]);
    return baseline;
  }

  function writeComparison(record,model){
    VZ.tunnelComparison.validate(record);
    if(!belongs(record,model))throw Error("Сравнение относится к другому проекту.");
    const history=decode(keys.journal,localStorage.getItem(keys.journal)??"[]");
    const stored=history.find(run=>run.id===record.id);
    if(stored){
      if(canonical(stored)===canonical(record))return;
      throw Error("В журнале уже есть другая запись с этим идентификатором.");
    }
    history.push(record);
    replace([[keys.journal,JSON.stringify(history)]]);
  }

  function addTunnelMeasurement(runId,input,model,measurementId){
    const history=decode(keys.journal,localStorage.getItem(keys.journal)??"[]");
    const index=history.findIndex(run=>run.id===runId&&tunnel().flagged(run)&&belongs(run,model));
    if(index<0)throw Error("Расчёт больше не доступен в журнале этого проекта.");
    const {run,measurement}=tunnel().add(history[index],input,measurementId);
    history[index]=run;
    const value=JSON.stringify(history);
    decode(keys.journal,value);
    replace([[keys.journal,value]]);
    return measurement;
  }

  VZ.projectPacket={format,snapshot,validate,restore,writeExperiment,pinBaseline,writeComparison,addTunnelMeasurement,
    validateJournal:value=>decode(keys.journal,value)};
})(globalThis);
