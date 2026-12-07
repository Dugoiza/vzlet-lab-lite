(function(root){
  "use strict";
  const V=root.VZ,W=V.wiring;
  const escape=value=>String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const states={ready:"Подключено",open:"Разомкнуто",missing:"Нет детали",inactive:"Нет питания или сигнала"};
  const colors={battery:"#c75e42",motor:"#cba14a",bec:"#608e64",roll:"#5289a7",pitch:"#796bac",yaw:"#317b77"};
  let focused=null;
  const description=row=>states[row.state]+(row.status==="routed"?` · ${V.core.F.d1(row.lengthM*1000)} мм`:
    row.status==="review"?" · проверьте укладку":"");

  function render(part,model){
    const receiver=W.profile(part);
    if(receiver?.kind!=="receiver")return "";
    const saved=model.wiring?.receiverId===part.id?model.wiring:null;
    const choices=kind=>model.parts.filter(p=>W.profile(p)?.kind===kind);
    const only=kind=>choices(kind).length===1?choices(kind)[0].id:"";
    const devices=(kind,selected,placeholder)=>{
      const list=choices(kind);
      return `<option value="">${placeholder}</option>${selected&&!list.some(p=>p.id===selected)?`<option value="${selected}" selected>Деталь отсутствует</option>`:""}`+
        list.map(p=>`<option value="${p.id}"${p.id===selected?" selected":""}>${escape(p.name)}</option>`).join("");
    };
    const channels=value=>Array.from({length:receiver.pwmChannels},(_,i)=>
      `<option value="${i+1}"${i+1===value?" selected":""}>CH${i+1}</option>`).join("");
    const defaults=Object.fromEntries(["pitch","yaw"].map(axis=>[axis,V.tailLinkage.config(model,axis)?.servoId]));
    const remaining=choices("servo").filter(p=>!Object.values(defaults).includes(p.id));
    if(remaining.length===1)defaults.roll=remaining[0].id;
    const lists=saved?V.wiringRouting.routes(model):[];
    const free=saved?W.inspect(model).free:[];
    return `<section class="studio-wiring" data-min-grade="8" aria-labelledby="studio-wiring-title">
      <h3 id="studio-wiring-title">Проводка</h3>
      <details${saved?"":" open"}><summary>${saved?"Изменить подключения":"Назначить приборы и каналы"}</summary>
        <form data-wiring-form>
          <label>Аккумулятор<select name="battery" required>${devices("battery",saved?.batteryId??only("battery"),"Выберите аккумулятор")}</select></label>
          <label>Регулятор<select name="esc" required>${devices("esc",saved?.escId??only("esc"),"Выберите регулятор")}</select></label>
          <label>Газ и питание BEC<select name="throttle" required>${channels(saved?.throttleChannel??3)}</select></label>
          ${W.axes.map((axis,i)=>`<fieldset><legend>${W.names[axis]}</legend>
            <label>Сервопривод<select name="${axis}">${devices("servo",saved?saved.channels[axis]?.partId:defaults[axis],"Без сервопривода")}</select></label>
            <label>Канал<select name="${axis}Channel">${channels(saved?.channels[axis]?.channel??[1,2,4][i])}</select></label></fieldset>`).join("")}
          <button class="btn btn-primary btn-sm" type="submit">Применить проводку</button>
        </form>
      </details>
      ${saved?`<p class="studio-wiring-free">${free.length?"Свободны · "+free.map(ch=>"CH"+ch).join(", "):"Все каналы заняты"}</p>
      <ul class="studio-wiring-branches">${lists.map(row=>`<li data-wiring-link="${row.key}" data-state="${row.state}">
        <button class="studio-wiring-focus" type="button" data-wiring-focus="${row.key}" aria-pressed="${row.key===focused}"${!row.points.length?" disabled":""}>
          <span class="studio-wiring-dot" style="--wire:${colors[row.key]}"></span><span>${row.channel?`CH${row.channel} · `:""}${W.names[row.key]}</span></button>
        <p>${description(row)}</p>
        <button class="studio-wiring-switch" type="button" data-wiring-toggle="${row.key}" aria-label="${row.state==="open"?"Соединить":"Разомкнуть"} · ${W.names[row.key]}"${row.state==="missing"?" disabled":""}>${row.state==="open"?"Соединить":"Разомкнуть"}</button>
      </li>`).join("")}</ul>
      <p>Выходы и трассы расчётные. Сверьте укладку, полярность и силовой разъём на сборке. В Полигоне отказ выставляет соответствующий привод в нейтраль.</p>`:""}
      <p data-wiring-error role="status" class="studio-drive-status"></p>
    </section>`;
  }

  function bind(host,receiverId){
    const panel=host.querySelector(".studio-wiring");
    if(!panel)return;
    const change=async (button,transform,restoreFocus)=>{
      const status=panel.querySelector("[data-wiring-error]"),base=V.ui.State.model;
      button.disabled=true;status.textContent="";
      try{
        const candidate={...base,wiring:transform(base.wiring)};
        W.validate(candidate);
        if(await V.ui.applyAssembly(base,candidate,"custom-"+receiverId)){
          V.ui.renderAll();
          (restoreFocus?host.querySelector(restoreFocus):host.querySelector(".studio-wiring summary"))?.focus({preventScroll:true});
        }
      }catch(error){status.textContent=error.message;}
      finally{button.disabled=false;}
    };
    const form=panel.querySelector("form");
    form.addEventListener("submit",event=>{
      event.preventDefault();
      const data=new FormData(form);
      const channels=Object.fromEntries(W.axes.filter(axis=>data.get(axis)).map(axis=>[axis,
        {partId:data.get(axis),channel:Number(data.get(axis+"Channel"))}]));
      change(event.submitter??form.querySelector("button"),current=>({schema:1,batteryId:data.get("battery"),escId:data.get("esc"),
        receiverId,throttleChannel:Number(data.get("throttle")),channels,
        open:current?.receiverId===receiverId?current.open.filter(key=>!W.axes.includes(key)||channels[key]):[]}));
    });
    for(const button of panel.querySelectorAll("[data-wiring-toggle]"))button.onclick=()=>{
      const key=button.dataset.wiringToggle;
      change(button,current=>({...current,open:current.open.includes(key)?current.open.filter(value=>value!==key):[...current.open,key]}),
        `[data-wiring-toggle="${key}"]`);
    };
    for(const button of panel.querySelectorAll("[data-wiring-focus]"))button.onclick=()=>{
      const key=button.dataset.wiringFocus;
      focused=focused===key?null:key;
      for(const b of panel.querySelectorAll("[data-wiring-focus]"))b.setAttribute("aria-pressed",String(b.dataset.wiringFocus===focused));
      V.ui.drawBuilder();
    };
  }

  function sync(host,part,model){
    if(part.id!==model.wiring?.receiverId||!host.querySelector("[data-wiring-link]"))return;
    for(const row of V.wiringRouting.routes(model)){
      const item=host.querySelector(`[data-wiring-link="${row.key}"]`);
      if(item)item.querySelector("p").textContent=description(row);
    }
  }

  function draw(ctx,cam,width,height,model,selection){
    const receiver=model.wiring?.receiverId;
    if(!receiver||selection!=="custom-"+receiver||!model.parts.some(p=>p.id===receiver))return;
    ctx.save();ctx.lineCap="round";ctx.lineJoin="round";
    for(const row of V.wiringRouting.routes(model)){
      const points=row.points.map(p=>V.render3d.project(cam,p,width,height));
      if(!points.length||points.some(p=>!p))continue;
      const active=focused===row.key;
      ctx.globalAlpha=focused&&!active ? .36 : 1;
      const open=row.state==="open";
      const route=open?points.slice(0,-1):points;
      ctx.beginPath();ctx.moveTo(route[0].x,route[0].y);
      for(const p of route.slice(1))ctx.lineTo(p.x,p.y);
      ctx.setLineDash(row.status==="review"?[3,4]:[]);
      ctx.lineWidth=active?8:5;ctx.strokeStyle="#263732";ctx.stroke();
      ctx.lineWidth=active?4:2.5;ctx.strokeStyle=open?"#f18b72":colors[row.key];ctx.stroke();
      ctx.setLineDash([]);
      for(const p of [points[0],route.at(-1)]){
        ctx.beginPath();ctx.arc(p.x,p.y,active?4.5:3,0,Math.PI*2);
        ctx.fillStyle="#fffdf3";ctx.fill();ctx.lineWidth=1.5;ctx.strokeStyle=open?"#9c2d20":"#263732";ctx.stroke();
      }
    }
    ctx.restore();
  }

  V.wiringUI={render,bind,sync,draw};
})(globalThis);
