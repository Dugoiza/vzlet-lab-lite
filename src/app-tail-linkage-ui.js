(function(root){
  "use strict";
  const V=root.VZ,L=V.tailLinkage;
  let draft=null,test=null,busy=false;
  const selection=axis=>axis==="pitch"?"htail":"vtail";
  const fmt=n=>V.core.F.d2(n);

  function render(model,axis){
    const saved=L.config(model,axis),other=L.config(model,axis==="pitch"?"yaw":"pitch");
    if(!model.tail.installed&&!saved)return '';
    const servos=model.parts.filter(p=>L.servoPart(p)&&p.id!==other?.servoId);
    if(!saved&&!servos.length)return '';
    const result=L.inspect(model,axis),esc=V.edu.escape;
    const fields=[["arm","Плечо качалки, мм",(saved?.armM??.0105)*1000,4,20],
      ["horn","Плечо кабанчика, мм",(saved?.hornM??.012)*1000,5,25],
      ["travel","Ход качалки в каждую сторону, °",saved?.travelDeg??20,5,60]];
    return `<details class="studio-drive-mount studio-tail-linkage" data-min-grade="8" data-tail-panel${saved?' open':''}>
      <summary>Привод · ${L.names[axis].toLowerCase()}</summary>
      <form data-tail-linkage="${axis}"><fieldset class="studio-drive-mount-fields">
        <label class="tail-servo-choice">Сервопривод<select name="servo" required><option value="">Выберите деталь</option>${servos.map(p=>
          `<option value="${p.id}"${saved?.servoId===p.id?' selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
        ${fields.map(([key,label,value,min,max])=>`<label>${label}<input type="number" name="${key}" step="any" min="${min}" max="${max}" value="${value}" required></label>`).join('')}
      </fieldset><div class="studio-drive-mount-actions">
        <button class="btn btn-sm" type="submit">Предпросмотр</button><button class="btn btn-primary btn-sm" type="button" data-tail-apply disabled>Применить</button>
        <button class="btn btn-ghost btn-sm" type="button" data-tail-cancel hidden>Отмена</button>
      </div></form>
      <div class="tail-motion"${result?.ok?'':' hidden'}><label>Поворот качалки <output data-tail-angle>0,00°</output>
        <input type="range" data-tail-command min="-${saved?.travelDeg??20}" max="${saved?.travelDeg??20}" value="0" step=".5"></label>
        <button class="btn btn-ghost btn-sm" type="button" data-tail-neutral>Нейтраль</button><p data-tail-motion-values role="status"></p></div>
      <p class="studio-drive-status" role="status" data-tail-status data-state="${result&&!result.ok?'error':'info'}">${result?(result.ok?
        `Тяга между шарнирами ${fmt(result.lengthM*1000)} мм`:`${esc(result.message)}`):''}</p>
      ${saved?'<div class="studio-drive-mount-actions"><button class="btn btn-sm" type="button" data-tail-rod>Открыть тягу</button><button class="btn btn-ghost btn-sm" type="button" data-tail-remove>Снять привод</button></div>':''}
      <p class="studio-drive-note">Положение оси HS‑55 задано по модели корпуса. Для изготовления привязки сверяют с образцом.</p>
    </details>`;
  }

  function preview(model){
    if(draft?.base===model&&draft.form.isConnected&&V.ui.State.selection===selection(draft.axis))return draft.model;
    return model;
  }

  function input(model){
    if(test?.model===model&&test.form.isConnected&&V.ui.State.screen==="builder"&&V.ui.State.selection===selection(test.axis))
      return {axis:test.axis,angle:test.angle};
    return null;
  }

  function draw(ctx,cam,width,height,model){
    const selected=V.ui.State.selection;
    if(V.ui.State.screen!=="builder"||V.ui.State.explode||!['htail','vtail'].includes(selected))return;
    const axis=selected==="htail"?"pitch":"yaw",sample=L.display(model,axis,input(model)?.angle);
    if(!sample)return;
    const project=p=>V.render3d.project(cam,p,width,height);
    const points=[sample.pivot,sample.a,sample.b,sample.foot].map(project);
    if(points.some(p=>!p))return;
    ctx.save();ctx.strokeStyle="#a84e28";ctx.lineWidth=2;ctx.setLineDash([4,3]);ctx.beginPath();
    ctx.moveTo(points[0].x,points[0].y);
    for(const p of points.slice(1))ctx.lineTo(p.x,p.y);
    ctx.stroke();ctx.setLineDash([]);
    for(const p of points){ctx.beginPath();ctx.arc(p.x,p.y,3.5,0,Math.PI*2);ctx.fillStyle="#fff6e5";ctx.fill();ctx.stroke();}
    ctx.restore();
  }

  function wire(host){
    const form=host.querySelector('[data-tail-linkage]');if(!form)return;
    const ui=V.ui,base=ui.State.model,axis=form.dataset.tailLinkage;
    const find=name=>host.querySelector(`[data-tail-${name}]`);
    const apply=find('apply'),cancel=find('cancel'),status=find('status'),command=find('command'),motion=command.closest('.tail-motion');
    const submitted=form.querySelector('[type="submit"]');
    const say=(text,state="info")=>{status.dataset.state=state;status.textContent=text;};

    function updateMotion(model){
      const sample=L.display(model,axis,command.valueAsNumber);
      if(!sample)return;
      find('angle').textContent=fmt(sample.inputDeg)+'°';
      find('motion-values').textContent=`Руль ${fmt(sample.outputDeg)}° · тяга ${fmt(sample.lengthM*1000)} мм`;
      test={model,axis,angle:sample.inputDeg,form};ui.drawBuilder();
    }
    function reset(){
      draft=null;test=null;apply.disabled=cancel.hidden=true;command.value='0';
      const saved=L.config(base,axis),check=L.inspect(base,axis);
      motion.hidden=!check?.ok;
      if(saved&&check?.ok){command.min=-saved.travelDeg;command.max=saved.travelDeg;updateMotion(base);}
      else ui.drawBuilder();
    }
    reset();
    command.oninput=()=>updateMotion(preview(base));
    find('neutral').onclick=()=>{command.value='0';updateMotion(preview(base));};
    form.oninput=()=>{if(draft?.form===form){reset();say("");}};
    cancel.onclick=()=>{reset();say("Предпросмотр отменён.");};
    form.onsubmit=event=>{
      event.preventDefault();if(busy||!form.reportValidity())return;
      reset();
      try{
        const data=new FormData(form),values={servoId:String(data.get('servo')),armM:Number(data.get('arm'))/1000,
          hornM:Number(data.get('horn'))/1000,travelDeg:Number(data.get('travel'))};
        const initial=JSON.stringify(base),model=V.core.readModel(L.install(base,axis,values,()=>V.customParts.sample('cylinder').id));
        const check=L.inspect(model,axis);
        draft={base,model,axis,form,initial};
        apply.disabled=cancel.hidden=motion.hidden=false;command.min=-values.travelDeg;command.max=values.travelDeg;
        say(`Предпросмотр. Пределы руля ${fmt(check.ends[0])}° / ${fmt(check.ends[1])}°.`);updateMotion(model);
      }catch(error){say(error.message,"error");}
    };
    async function commit(next){
      if(busy)return;
      busy=true;submitted.disabled=apply.disabled=true;
      try{
        if(await ui.applyAssembly(base,next,selection(axis))){
          draft=null;test=null;ui.renderTree();ui.renderInspector();ui.drawBuilder();
          const details=document.querySelector('[data-tail-panel]');
          if(details){details.open=true;details.querySelector('summary').focus({preventScroll:true});}
        }
      }catch(error){say(error.message,"error");}
      finally{busy=submitted.disabled=false;apply.disabled=draft?.form!==form;}
    }
    apply.onclick=async()=>{
      if(draft?.form!==form)return;
      if(ui.State.model!==base||JSON.stringify(base)!==draft.initial){reset();say("Сборка изменилась. Повторите предпросмотр.","error");return;}
      await commit(draft.model);
    };
    const saved=L.config(base,axis),open=find('rod'),remove=find('remove');
    if(open)open.onclick=()=>ui.selectBuilderPart('custom-'+saved.rodId);
    if(remove)remove.onclick=async()=>{
      const linkages={...base.tail.linkages};delete linkages[axis];
      const tail={...base.tail};
      if(Object.keys(linkages).length)tail.linkages=linkages;else delete tail.linkages;
      await commit({...base,tail,parts:base.parts.filter(p=>p.id!==saved.rodId)});
    };
  }

  function rodExports(part){
    return L.isRod(part)||V.ailerons.isRod(part)?'<div class="studio-cad-exports" data-min-grade="8"><button type="button" data-tail-file="stl">STL · мм</button><button type="button" data-tail-file="3mf">3MF</button></div>':'';
  }

  V.tailLinkageUI={render,wire,preview,input,draw,rodExports};
})(globalThis);
