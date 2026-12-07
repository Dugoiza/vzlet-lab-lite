(function(root){
  "use strict";
  const V=root.VZ,A=V.ailerons;
  const fields=[
    ["inner","Начало от корня, %",.1,.85,100],["outer","Конец от корня, %",.25,.98,100],
    ["fraction","Шарнир от передней кромки, %",.55,.92,100],["gapM","Зазор, мм",.0004,.005,1000],
    ["armM","Плечо качалки, мм",.004,.018,1000],["hornM","Плечо кабанчика, мм",.006,.025,1000],
    ["clockDeg","Угол плеч качалки, °",-45,45,1],["travelDeg","Ход в каждую сторону, °",5,40,1]
  ];
  const visible=()=>V.ui.State.screen==="builder"&&V.ui.State.grade>=8&&["wing","wingL","wingR"].includes(V.ui.State.selection);
  const fmt=n=>V.core.F.d2(n);
  let draft=null,moving=null;

  function render(model){
    const saved=model.aileronDrive,result=A.inspect(model);
    const assigned=model.wiring?.channels.roll?.partId;
    const occupied=new Set([V.tailLinkage.config(model,"pitch")?.servoId,V.tailLinkage.config(model,"yaw")?.servoId]);
    const servos=model.parts.filter(part=>V.tailLinkage.servoPart(part)&&!occupied.has(part.id));
    if(!saved&&!servos.length)return "";
    const values={...A.defaults,...saved};
    const selection=saved?.servoId??assigned??(servos.length===1?servos[0].id:null);
    return `<details class="studio-drive-mount studio-aileron" data-min-grade="8"${saved?" open":""}>
      <summary>Элероны · общий привод</summary>
      ${saved?'<details class="studio-aileron-settings"><summary>Геометрия и размеры</summary>':''}<form data-aileron-form>
        <fieldset class="studio-drive-mount-fields">
          <label class="tail-servo-choice">Сервопривод<select name="servo" required><option value="">Выберите деталь</option>
          ${servos.map(p=>`<option value="${p.id}"${selection===p.id?" selected":""}>${V.edu.escape(p.name)}</option>`).join("")}</select></label>
          ${fields.map(([key,label,min,max,scale])=>`<label>${label}<input type="number" name="${key}" required min="${min*scale}" max="${max*scale}"
            step="any" value="${Number((values[key]*scale).toFixed(5))}"></label>`).join("")}
        </fieldset>
        <div class="studio-drive-mount-actions">
          <button class="btn btn-sm" type="submit">Предпросмотр</button>
          <button class="btn btn-primary btn-sm" type="button" data-aileron-apply disabled>Применить</button>
          <button class="btn btn-ghost btn-sm" type="button" data-aileron-cancel hidden>Отмена</button>
        </div>
      </form>${saved?'</details>':''}
      <div class="tail-motion" data-aileron-motion${saved?"":" hidden"}>
        <label>Поворот качалки <output data-aileron-angle>0,00°</output>
          <input type="range" data-aileron-command min="-${values.travelDeg}" max="${values.travelDeg}" value="0" step=".5"></label>
        <button class="btn btn-ghost btn-sm" type="button" data-aileron-neutral>Нейтраль</button>
        <dl>${A.sides.map(side=>`<div><dt>${A.names[side]}</dt><dd data-aileron-side="${side}">${result[side]?.ok?
          `${fmt(result[side].lengthM*1000)} мм между шарнирами`:V.edu.escape(result[side]?.message??"")}</dd></div>`).join("")}</dl>
      </div>
      ${saved?`<div class="studio-drive-mount-actions">${A.sides.filter(side=>model.parts.some(part=>part.id===saved.rods[side])).map(side=>
        `<button class="btn btn-sm" type="button" data-aileron-rod="${side}">${side==="left"?"Левая тяга":"Правая тяга"}</button>`).join("")}
        <button class="btn btn-ghost btn-sm" type="button" data-aileron-remove>Снять привод</button></div>`:""}
      <p class="studio-drive-status" role="status" data-aileron-status></p>
      <p class="studio-drive-note">Для Полигона назначьте эту же серву на элероны в проводке. Ход на собранном крыле и зазоры под нагрузкой проверяются на стенде.</p>
    </details>`;
  }

  const preview=model=>visible()&&draft?.base===model&&draft.form.isConnected?draft.model:model;

  function input(model){
    if(!visible()||moving?.model!==model||!moving.form.isConnected)return null;
    return {shaftDeg:moving.angle,...Object.fromEntries(A.sides.map(side=>[side,A.motion(model,side,moving.angle)?.surfaceDeg??0]))};
  }

  function draw(ctx,cam,width,height,model){
    if(!visible()||!model.aileronDrive||V.ui.State.explode)return;
    const angle=input(model)?.shaftDeg??0;
    ctx.save();ctx.lineJoin="round";ctx.lineCap="round";
    for(const side of A.sides){
      const pose=A.motion(model,side,angle),hinge=A.geometry(model)[side]?.hinge;
      if(!pose||!hinge)continue;
      const points=[pose.pivot,pose.a,pose.b,pose.foot,hinge.a,hinge.b].map(p=>V.render3d.project(cam,p,width,height));
      if(points.some(point=>!point))continue;
      const color=side==="left"?"#638295":"#ac612d";
      ctx.lineWidth=2;ctx.strokeStyle=color;ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(points[4].x,points[4].y);
      ctx.lineTo(points[5].x,points[5].y);ctx.stroke();ctx.setLineDash([]);
      ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);
      for(const p of points.slice(1,4))ctx.lineTo(p.x,p.y);
      ctx.lineWidth=4;ctx.strokeStyle="#f5f4e9";ctx.stroke();ctx.lineWidth=2;ctx.strokeStyle=color;ctx.stroke();
      for(const p of points.slice(0,4)){
        ctx.beginPath();ctx.arc(p.x,p.y,3.5,0,Math.PI*2);ctx.fillStyle="#fff9ea";ctx.fill();ctx.stroke();
      }
    }
    ctx.restore();
  }

  function bind(host){
    const form=host.querySelector('[data-aileron-form]');if(!form)return;
    const ui=V.ui,base=ui.State.model,selection=ui.State.selection;
    const find=name=>host.querySelector('[data-aileron-'+name+']');
    const command=find('command'),apply=find('apply'),cancel=find('cancel'),status=find('status');
    const caption=find('angle'),motion=find('motion'),neutral=find('neutral');
    const submitted=form.querySelector('button[type=submit]');
    const note=(text,error=false)=>{status.dataset.state=error?'error':'info';status.textContent=text;};
    let busy=false;

    function show(model){
      const config=model.aileronDrive;
      motion.hidden=!config;
      if(config){
        const angle=command.valueAsNumber;
        moving={model,form,angle};caption.textContent=fmt(angle)+'°';
        for(const side of A.sides){
          const output=host.querySelector(`[data-aileron-side="${side}"]`),pose=A.motion(model,side,angle);
          const down=pose?.surfaceDeg*(side==='left'?-1:1);
          const direction=down>0?'вниз':down<0?'вверх':'нейтраль';
          output.textContent=pose?`${fmt(pose.surfaceDeg)}° ${direction} · тяга ${fmt(pose.lengthM*1000)} мм`:A.inspect(model)[side]?.message;
          output.dataset.state=pose?'ready':'fault';
        }
      }
      ui.drawBuilder();
    }
    function reset(){
      draft=moving=null;apply.disabled=cancel.hidden=true;
      command.min=-(base.aileronDrive?.travelDeg??A.defaults.travelDeg);
      command.max=-Number(command.min);command.value='0';show(base);
    }
    command.oninput=()=>show(preview(base));
    neutral.onclick=()=>{command.value='0';show(preview(base));};
    cancel.onclick=()=>{reset();note('Предпросмотр отменён.');};
    form.oninput=()=>{if(draft?.form===form){reset();note('');}};
    form.onsubmit=event=>{
      event.preventDefault();if(busy)return;
      reset();
      try{
        const data=new FormData(form),settings=Object.fromEntries(fields.map(([key,,,,scale])=>[key,Number(data.get(key))/scale]));
        settings.servoId=String(data.get('servo'));
        const model=V.core.readModel(A.install(base,settings,()=>V.customParts.sample('cylinder').id));
        draft={base,model,form};apply.disabled=cancel.hidden=false;
        command.min=-settings.travelDeg;command.max=settings.travelDeg;command.value='0';
        note('Переместите ползунок, чтобы проверить ход.');show(model);
      }catch(error){note(error.message,true);}
    };
    async function commit(model){
      if(busy)return;
      busy=submitted.disabled=apply.disabled=true;
      try{
        if(await ui.applyAssembly(base,model,selection)){
          draft=moving=null;ui.renderTree();ui.renderInspector();ui.drawBuilder();
          host.querySelector('.studio-aileron summary')?.focus({preventScroll:true});
        }
      }catch(error){note(error.message,true);}
      finally{busy=submitted.disabled=false;apply.disabled=draft?.form!==form;}
    }
    apply.onclick=()=>{if(draft?.form===form)commit(draft.model);};
    const saved=base.aileronDrive;
    for(const button of host.querySelectorAll('[data-aileron-rod]'))button.onclick=()=>ui.selectBuilderPart('custom-'+saved.rods[button.dataset.aileronRod]);
    const remove=find('remove');
    if(remove)remove.onclick=()=>{
      const next={...base,parts:base.parts.filter(part=>!Object.values(saved.rods).includes(part.id))};
      delete next.aileronDrive;
      commit(next);
    };
  }

  V.aileronUI={render,bind,preview,input,draw};
})(globalThis);
