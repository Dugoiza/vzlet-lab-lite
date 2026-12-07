/* Full portable project packets and optional revisioned exchange. */
(function (root) {
  "use strict";
  const FORMAT = "vzlet-platform-packets-v1";
  const META = "vzlet-platform-sync-v1";
  const SERVICE = "vzlet-platform-service-v1";
  const DB = "vzlet-platform-outbox-v1";
  const LIMIT = 16 * 1024 * 1024;
  const projectKey = key => typeof key==="string" && key.startsWith("vzlet") && !key.startsWith("vzlet-platform-");
  const sharePattern = /^[0-9a-f]{32}\.[0-9a-f]{64}$/;
  function randomHex(bytes) {
    return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), v => v.toString(16).padStart(2,"0")).join("");
  }
  function localState() {
    const out = Object.create(null);
    for (let i=0;i<localStorage.length;i++) {
      const key = localStorage.key(i);
      if (projectKey(key)) out[key]=localStorage.getItem(key);
    }
    return out;
  }
  function snapshot() {
    const entries=localState(), state=root.VZ.ui.State;
    const saved=JSON.parse(entries.vzlet_lab_v2||"{}");
    entries.vzlet_lab_v2=JSON.stringify({...saved,model:state.model,versions:state.versions,level:state.level});
    const packet = {format:FORMAT,created:new Date().toISOString(),entries};
    if(new Blob([JSON.stringify(packet)]).size>LIMIT) throw Error("Размер пакета превышает 16 МБ.");
    return packet;
  }
  function inspectStoredText(key,value) {
    if(!key.startsWith("vzlet.edu.v1.submission."))return value;
    const submission=JSON.parse(value);
    if(!submission?.proof?.drawing)return value;
    const source=submission.proof.drawing;
    if(typeof source!=="string" || source.length>1024*1024 || /<!DOCTYPE/i.test(source))throw Error("Неизвестный формат чертежа работы.");
    const doc=new DOMParser().parseFromString(source,"image/svg+xml");
    const elements=new Set(["svg","g","title","desc","circle","ellipse","line","path","polygon","polyline","rect","text","tspan"]);
    if(doc.documentElement.localName!=="svg" || Array.from(doc.querySelectorAll("*")).some(node=>
      node.namespaceURI!=="http://www.w3.org/2000/svg" || !elements.has(node.localName) ||
      Array.from(node.attributes).some(a=>/^on/i.test(a.localName)||["href","style"].includes(a.localName)||/url\s*\(/i.test(a.value))
    ))throw Error("Чертёж содержит неподдерживаемые элементы.");
    // The cabinet displays this field as an isolated SVG image. Retain its exact bytes in the packet.
    delete submission.proof.drawing;
    return JSON.stringify(submission);
  }
  function validate(packet) {
    if (!packet || packet.format!==FORMAT || typeof packet.entries!=="object" || Array.isArray(packet.entries) || !packet.entries) throw Error("Выберите файл .vzlet.json с полным проектом.");
    for(const [key,value] of Object.entries(packet.entries)) {
      if(!projectKey(key)||typeof value!=="string") throw Error("В пакете есть неизвестное хранилище.");
      if (/<\s*(?:script\b|iframe\b|object\b|embed\b|svg\b|img\b|[a-z]+\s+[^>]*\bon[a-z]+\s*=)/i.test(inspectStoredText(key,value))) throw Error("В пакете обнаружена активная HTML-разметка.");
      if(key.startsWith("vzlet.edu.v1.partMeasurement.")){
        const record=root.VZ.workshopMeasurements.validate(JSON.parse(value));
        if(key!=="vzlet.edu.v1.partMeasurement."+record.id)throw Error("Неверный ключ замера детали.");
      }
    }
    const saved=JSON.parse(packet.entries.vzlet_lab_v2||"null");
    if (!saved || !Array.isArray(saved.versions)) throw Error("В пакете нет проекта с версиями.");
    for(const version of [{model:saved.model},...saved.versions]){
      const m=version?.model;
      if(!m || typeof m.name!=="string" || !m.wing || !m.skin || !Number.isFinite(root.VZ.core.massProps(m).total)) throw Error("Не удалось прочитать модель планера.");
    }
    if(Object.hasOwn(packet.entries,"vzlet_experiments"))root.VZ.projectPacket.validateJournal(packet.entries.vzlet_experiments);
    return packet;
  }
  function apply(packet,channel) {
    validate(packet);
    const before=localState(), previous=localStorage.getItem(META);
    try {
      Object.keys(before).forEach(k=>localStorage.removeItem(k));
      Object.entries(packet.entries).forEach(([k,v])=>localStorage.setItem(k,v));
      if(channel) localStorage.setItem(META,JSON.stringify(channel)); else localStorage.removeItem(META);
    } catch(error) {
      Object.keys(localState()).forEach(k=>localStorage.removeItem(k));
      Object.entries(before).forEach(([k,v])=>localStorage.setItem(k,v));
      if(previous!==null)localStorage.setItem(META,previous);else localStorage.removeItem(META);
      throw Error("Недостаточно локального места для проекта.");
    }
    location.reload();
  }
  function download(packet) {
    const model=JSON.parse(packet.entries.vzlet_lab_v2).model;
    const url=URL.createObjectURL(new Blob([JSON.stringify(packet)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download=(model.name||"Планер").replace(/[<>:"/\\|?*\u0000-\u001f]/g,"_").slice(0,70)+".vzlet.json";
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2500);
  }
  function downloadProject() {
    const packet=root.VZ.projectPacket.snapshot(root.VZ.ui.State);
    if(new Blob([JSON.stringify(packet)]).size>LIMIT)throw Error("Размер пакета превышает 16 МБ.");
    download(packet);
  }
  async function importProject(packet) {
    if(await outbox("get").catch(()=>null))throw Error("Сначала отправьте или снимите с очереди отложенную копию.");
    if(packet?.format===FORMAT){
      validate(packet);
      if(confirm("Заменить текущую локальную работу содержимым полного пакета?"))apply(packet,null);
      return;
    }
    const project=root.VZ.projectPacket;
    project.validate(packet);
    if(!confirm("Заменить текущий планер и связанные записи аэротрубы и Полигона? Дневник мастерской из файла добавится к местным записям."))return;
    project.restore(packet);
    location.reload();
  }
  function currentChannel() {try{return JSON.parse(localStorage.getItem(META))||null;}catch{return null;}}
  let database;
  function outbox(op,record) {
    if(!database) database=new Promise((resolve,reject)=>{
      const req=indexedDB.open(DB,1);
      req.onupgradeneeded=()=>req.result.createObjectStore("pending");
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>{database=null;reject(req.error);};
    });
    return database.then(db=>new Promise((resolve,reject)=>{
      const tx=db.transaction("pending",op==="get"?"readonly":"readwrite");
      const store=tx.objectStore("pending");
      if(op==="delete"){
        let removed=false;
        const req=store.get("packet");
        req.onsuccess=()=>{
          if(req.result?.requestId===record){
            store.delete("packet");
            removed=true;
          }
        };
        tx.oncomplete=()=>resolve(removed);
      }else{
        const req=op==="get"?store.get("packet"):store.add(record,"packet");
        tx.oncomplete=()=>resolve(req.result);
      }
      tx.onabort=()=>reject(tx.error||Error("Очередь сейчас недоступна."));
    }));
  }
  function endpoint() {
    if(location.hostname==="tauri.localhost") return localStorage.getItem(SERVICE)||"http://127.0.0.1:4876";
    return location.origin;
  }
  async function transfer(channel,method,body) {
    const [id,secret]=channel.code.split(".");
    const response=await fetch((channel.origin || endpoint())+"/api/projects/"+id,{
      method,cache:"no-store",credentials:"omit",
      headers:{"Authorization":"Bearer "+secret,...(body?{"Content-Type":"application/json"}:{})},
      ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(12000)
    });
    if(!response.ok){
      if(response.status===409) throw Error("Конфликт версий. Локальный пакет остался в очереди. Скачайте его перед загрузкой версии сервера.");
      if([403,404].includes(response.status)) throw Error("Сервер не нашёл доступную копию по этому коду.");
      throw Error("Сервис обмена вернул ошибку "+response.status+".");
    }
    return response.json();
  }
  let sending=false;
  async function flush() {
    if(sending) return;
    sending=true;
    try {
      const record=await outbox("get");if(!record)return;
      const result=await transfer(record.channel,"PUT",{base:record.channel.rev,requestId:record.requestId,packet:record.packet});
      if(!Number.isSafeInteger(result.rev)||result.rev<=0) throw Error("Сервис вернул неизвестный формат.");
      const linked=currentChannel();
      if ((!linked || linked.code===record.channel.code) && (!linked || linked.rev<result.rev))
        localStorage.setItem(META,JSON.stringify({...record.channel,rev:result.rev}));
      await outbox("delete",record.requestId);message("Отправлена версия "+result.rev+".");
    } catch(err) {
      message(err instanceof TypeError || err.name==="TimeoutError" ? "Сервис обмена недоступен. Пакет остаётся в очереди до подключения." : err.message);
    } finally {sending=false;await refresh();}
  }
  async function enqueue(){
    if(await outbox("get")){await flush();return;}
    const channel=currentChannel()||{code:randomHex(16)+"."+randomHex(32),rev:0,origin:endpoint()};
    const record={channel,requestId:randomHex(16),packet:snapshot()};
    await outbox("add",record);await flush();
  }
  let panel,status,codeInput,queueHelp,offlineStatus;
  function message(text){if(status)status.textContent=text;}
  async function refresh(){
    if(!panel)return;
    const linked=currentChannel(), pending=await outbox("get").catch(()=>null);
    if(linked && !codeInput.value)codeInput.value=linked.code;
    queueHelp.hidden=!pending;queueHelp.style.display=pending?"flex":"none";
    panel.querySelector("[data-send]").textContent=pending?"Повторить отправку":"Отправить текущую версию";
    panel.querySelector("[data-channel]").textContent=linked?"Связан с серверной версией "+linked.rev+".":"Первое успешное отправление создаст код доступа.";
  }
  function button(label,fn){
    const b=document.createElement("button");b.type="button";b.className="btn btn-ghost btn-sm";b.textContent=label;
    b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){message(e.message);}finally{b.disabled=false;}};
    return b;
  }
  function connect() {
    if(document.getElementById("vzlet-transfer-button")||!root.VZ?.ui)return;
    const anchor=document.getElementById("btn-export")?.parentElement || document.querySelector(".hangar-side");
    if(!anchor)return;
    panel=document.createElement("dialog");panel.id="vzlet-transfer-panel";panel.setAttribute("aria-labelledby","vzlet-transfer-title");
    panel.style.cssText="width:min(94vw,570px);max-height:88vh;overflow:auto;padding:22px;border:1px solid #a8b7c1;border-radius:8px;background:#fff;color:#18232b";
    panel.innerHTML='<h2 id="vzlet-transfer-title">Перенос проекта</h2><p>Полный пакет включает планер, сохранённые варианты и локальные записи лаборатории.</p><div data-files></div><p data-offline></p><details><summary>Синхронизация через сервер</summary><p data-channel></p><label>Код доступа к проекту <input data-code autocomplete="off" spellcheck="false" style="display:block;width:100%"></label><p>Код разрешает чтение и запись. Передавайте его только участникам проекта.</p><div data-cloud></div><div data-queue hidden></div></details><p role="status" aria-live="polite"></p><div data-end></div>';
    document.body.append(panel);status=panel.querySelector('[role="status"]');codeInput=panel.querySelector("[data-code]");queueHelp=panel.querySelector("[data-queue]");offlineStatus=panel.querySelector("[data-offline]");
    const open=button("Перенос проекта",async()=>{panel.showModal();await refresh();});
    open.id="vzlet-transfer-button";anchor.append(open);
    const file=document.createElement("input");file.type="file";file.accept=".json,application/json";file.hidden=true;panel.append(file);
    const busyMessage="Сначала отправьте или снимите с очереди отложенную копию.";
    async function readyToReplace(){if(await outbox("get").catch(()=>null))throw Error(busyMessage);}
    if(location.hostname==="tauri.localhost"){
      const connection=document.createElement("div");
      const label=document.createElement("label");
      label.textContent="Адрес школьного сервера";
      const address=document.createElement("input");
      address.type="url";address.value=endpoint();address.autocomplete="off";
      address.style.cssText="display:block;width:100%";
      label.append(address);connection.append(label);
      connection.append(button("Применить адрес",async()=>{
        await readyToReplace();
        const parsed=new URL(address.value.trim());
        if(parsed.username || parsed.password || parsed.pathname!=="/" || parsed.search || parsed.hash ||
          (parsed.protocol!=="https:" && parsed.origin!=="http://127.0.0.1:4876"))throw Error("Введите корневой HTTPS-адрес школьного сервера или http://127.0.0.1:4876.");
        if(parsed.origin!==endpoint()){
          localStorage.setItem(SERVICE,parsed.origin);localStorage.removeItem(META);codeInput.value="";
          await refresh();
        }
        message("Адрес сервера сохранён.");
      }));
      panel.querySelector("[data-channel]").before(connection);
    }
    file.onchange=async()=>{try{const f=file.files[0];if(!f)return;await readyToReplace();if(f.size>LIMIT)throw Error("Пакет больше 16 МБ.");const packet=validate(JSON.parse(await f.text()));if(confirm("Заменить текущую локальную работу содержимым выбранного пакета?"))apply(packet,null);}catch(e){message(e.message);}finally{file.value="";}};
    const files=panel.querySelector("[data-files]");files.append(button("Скачать полный пакет",()=>download(snapshot())),button("Открыть полный пакет",()=>file.click()));
    const send=button("Отправить текущую версию",enqueue);send.dataset.send="";
    const pull=button("Открыть версию сервера",async()=>{
      await readyToReplace();const code=codeInput.value.trim();if(!sharePattern.test(code))throw Error("Вставьте полный код доступа с другого устройства.");
      const result=await transfer({code},"GET");validate(result.packet);
      if(confirm("Заменить текущую локальную работу версией "+result.rev+" с сервера?"))apply(result.packet,{code,rev:result.rev,origin:endpoint()});
    });
    panel.querySelector("[data-cloud]").append(send,pull);
    queueHelp.append(button("Скачать отложенную копию",async()=>{const r=await outbox("get");if(r)download(r.packet);}),button("Снять с очереди",async()=>{const r=await outbox("get");if(!r||sending||!confirm("Отменить отправку отложенной копии? Текущая локальная работа сохранится."))return;await outbox("delete",r.requestId);message("Отправка отменена.");await refresh();}));
    if(location.protocol==="file:") panel.querySelector("details").hidden=true;
    const close=button("Закрыть",()=>panel.close());panel.querySelector("[data-end]").append(close);
    for(const section of panel.querySelectorAll("div[data-files],div[data-cloud],div[data-queue]"))section.style.cssText="display:flex;flex-wrap:wrap;gap:8px;margin:12px 0";
    offlineStatus.textContent=location.protocol==="file:" || location.hostname==="tauri.localhost" ? "Интерфейс открыт из локального комплекта." : "";
    if(location.hostname!=="tauri.localhost" && /^https?:$/.test(location.protocol) && document.querySelector('link[rel="manifest"]') && "serviceWorker" in navigator){
      offlineStatus.textContent="Подготавливается офлайн-копия.";
      navigator.serviceWorker.register("./sw.js").then(()=>navigator.serviceWorker.ready).then(()=>{offlineStatus.textContent="Комплект доступен офлайн в этом браузере.";}).catch(()=>{offlineStatus.textContent="Офлайн-кэш браузера не подготовлен.";});
    }
    root.addEventListener("online",flush);flush().catch(()=>{});
  }
  root.VZ=root.VZ||{};root.VZ.platform={snapshot,validate,downloadProject,importProject};
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",connect);else connect();
})(globalThis);
