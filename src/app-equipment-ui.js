(function(root){
  "use strict";
  const VZ=root.VZ,P=VZ.equipmentPassports;
  let job=null;
  const fmt=value=>VZ.core.F.d2(value);
  const fields=[["gap","Зазор с каждой стороны",1,.1],["floor","Дно",2,1],["wall","Стенка",2,1],
    ["rise","Высота борта",6,1],["slotWidth","Прорезь под ленту · ширина",12,1],["slotHeight","Прорезь под ленту · высота",2,1]];
  const findTray=(model,parentId)=>model.parts.find(p=>p.batteryTray===true&&p.joint?.parentId===parentId);

  function values(p){
    const rows=[["Габарит корпуса",p.sizeMm.map(fmt).join(" × ")+" мм"],["Паспортная масса",fmt(p.massG)+" г"]];
    if(p.kind==="battery")rows.push(["Маркировка",`${p.cells}S · ${fmt(p.voltage)} В · ${p.capacityMah} мА·ч`],
      ["Разряд по ячейкам",p.cellC+"C"],["Силовой разъём",p.connector]);
    if(p.kind==="esc")rows.push(["Питание",p.inputCells.join("–")+"S LiPo"],["Длительный / пиковый ток",`${p.continuousA} / ${p.peakA} А`],
      ["Выход BEC",`${p.becV} В · ${p.becA} А`],["Силовой вход",p.connector]);
    if(p.voltageRange)rows.push(["Питание",p.voltageRange.map(fmt).join("–")+" В"]);
    if(p.kind==="servo")rows.push(["Ток при остановке",fmt(p.stallA)+" А"],["Момент при остановке",p.torqueKgfCm.map(fmt).join("–")+" кгс·см"]);
    if(p.kind==="receiver")rows.push(["Управление",p.protocol+" · PWM, "+p.pwmChannels+" каналов"]);
    return rows;
  }

  function render(part,model){
    const p=P.get(part.catalogId);
    if(!p)return "";
    const rows=values(p).map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join("");
    const tolerance=p.sizeToleranceMm?`<p class="studio-drive-note">Допуск корпуса ±${p.sizeToleranceMm.join(" / ±")} мм. Допуск массы ±${p.massToleranceG} г.</p>`:"";
    const chosen=p.kind==="battery"&&findTray(model,part.id);
    return `<section class="studio-drive-passport studio-equipment"><details${chosen?"":" open"}><summary>Паспорт · ${p.role}</summary>
      <p class="studio-drive-note">${p.name} · ${p.sku}</p><dl>${rows}</dl>${tolerance}
      <p class="studio-drive-note" data-equipment-mass-mode></p>
      <a href="${p.source}" target="_blank" rel="noopener noreferrer">Данные производителя</a></details>
      <div class="studio-equipment-placement" data-equipment-placement role="status"></div>
      ${p.kind==="battery"?trayForm(chosen)+'<span data-equipment-fit role="status"></span>':""}</section>`;
  }

  function trayForm(installed){
    if(installed)return '<button type="button" class="btn btn-ghost btn-sm" data-tray-open>Открыть лоток</button>';
    return `<details class="studio-drive-mount"><summary>Лоток под аккумулятор</summary><form data-tray-build>
      <p class="studio-drive-note">Ширина учитывает максимальный размер по паспорту. Торцы открыты, лента проходит через оба борта. Размеры в мм.</p>
      <fieldset class="studio-drive-mount-fields" aria-label="Параметры лотка, мм">${fields.map(([key,label,initial,min])=>
        `<label>${label}<input type="number" name="${key}" step="any" min="${min}" max="50" value="${initial}" required></label>`).join("")}</fieldset>
      <div class="studio-drive-mount-actions"><button type="submit" class="btn btn-primary btn-sm">Построить лоток</button><button type="button" data-tray-cancel hidden>Отмена</button></div>
      <p data-tray-status role="status" class="studio-drive-status"></p></form></details>`;
  }

  function power(model){
    const report=P.inspect(model);
    if(!report.length)return "";
    const errors=report.filter(row=>row.level==="error").length;
    const placement=P.placement(model);
    return `<details class="studio-power-check" data-has-error="${!!errors}"><summary>Сверка питания по паспортам${errors?" · требуется правка":""}</summary><ul>${report.map(row=>
      `<li data-level="${row.level}">${row.text}</li>`).join("")}</ul><p class="studio-drive-note">Падение напряжения батареи и полная нагрузка BEC требуют стендовых замеров.</p></details>`+
      (placement.length?`<details class="studio-power-check" data-equipment-layout data-has-error="${placement.some(row=>row.level==="error")}" open>
        <summary>Размещение аппаратуры</summary><ul>${placement.map(row=>`<li data-level="${row.level}">${VZ.edu.escape(placementText(row,model))}</li>`).join("")}</ul></details>`:"");
  }

  function placementText(issue,model,selectedId){
    const name=id=>model.parts.find(p=>p.id===id)?.name??"деталь";
    if(issue.kind==="outside")return `${selectedId?"Корпус детали":name(issue.partIds[0])} · габаритная зона выходит за наружный контур фюзеляжа.`;
    if(selectedId){
      const other=name(issue.partIds.find(id=>id!==selectedId));
      return issue.kind==="overlap"?`Пересечение габаритов с «${other}». Сместите одну из деталей.`:`Проверьте зазор до «${other}». Габаритные зоны пересекаются.`;
    }
    const [a,b]=issue.partIds.map(name);
    return issue.kind==="overlap"?`Габариты «${a}» и «${b}» пересекаются. Сместите одну из деталей.`:`Проверьте зазор между «${a}» и «${b}».`;
  }

  function syncFit(host,part,model){
    const mass=host.querySelector("[data-equipment-mass-mode]"),profile=P.get(part.catalogId);
    if(mass&&profile){
      const same=Math.abs(part.mass*1000-profile.massG)<1e-8;
      mass.textContent="ЦМ принят в центре габарита. "+(same?"В расчёте применяется паспортная масса.":"В расчёте применяется масса, заданная в сборке.");
    }
    const layout=host.querySelector("[data-equipment-placement]");
    if(layout){
      const issues=P.placement(model,part.id);
      layout.hidden=!issues.length;
      const rows=issues.map(issue=>{
        const row=document.createElement("p");
        row.dataset.level=issue.level;row.textContent=placementText(issue,model,part.id);return row;
      });
      layout.replaceChildren(...rows);
    }
    const status=host.querySelector("[data-equipment-fit]");
    if(!status)return;
    const fits=VZ.render3d.fitsFuselage(model,VZ.partGeometry.mesh(VZ.partGeometry.resolvedPart(part,model),true).verts);
    status.dataset.level=fits?"ok":"error";
    status.textContent=fits?"Габариты внутри наружного контура корпуса. Зазоры до каркаса проверьте отдельно.":
      "Габариты выходят за контур корпуса. Проверьте расположение и размеры.";
  }

  function drawPlacement(ctx,cam,width,height,model){
    const {selection,screen,explode}=VZ.ui.State;
    if(screen!=="builder"||explode||!selection?.startsWith("custom-"))return;
    const id=selection.slice(7),part=model.parts.find(p=>p.id===id);
    if(!part||!P.get(part.catalogId))return;
    const ids=new Set(P.placement(model,id).filter(issue=>issue.level==="error").flatMap(issue=>issue.partIds));
    if(!ids.size)return;
    ctx.save();ctx.lineWidth=2;ctx.strokeStyle="#a83227";
    for(const target of model.parts.filter(p=>ids.has(p.id))){
      const points=P.envelope(target,model).vertices.map(p=>VZ.render3d.project(cam,p,width,height));
      ctx.setLineDash(target.id===id?[]:[4,4]);ctx.beginPath();
      for(const [i,p] of points.entries())for(const bit of [1,2,4]){
        const j=i^bit,q=points[j];
        if(j>i&&p&&q){ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);}
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function cancel(){job?.abort();job=null;}

  function openPart(id){
    const ui=VZ.ui;ui.State.selection="custom-"+id;ui.State.inspTab="geo";
    ui.renderTree();ui.renderInspector();ui.drawBuilder();
  }

  function bind(host,batteryId){
    const open=host.querySelector("[data-tray-open]"),form=host.querySelector("[data-tray-build]");
    if(open)open.onclick=()=>{const tray=findTray(VZ.ui.State.model,batteryId);if(tray)openPart(tray.id);};
    if(!form)return;
    const fields=form.querySelector("fieldset"),submit=form.querySelector('[type="submit"]');
    const stop=form.querySelector("[data-tray-cancel]"),status=form.querySelector("[data-tray-status]");
    stop.onclick=cancel;
    form.oninput=()=>{if(!job)status.textContent="";};
    form.onsubmit=async event=>{
      event.preventDefault();
      if(job)return;
      const ui=VZ.ui,model=ui.State.model,battery=model.parts.find(p=>p.id===batteryId);
      if(!battery)return;
      const existing=findTray(model,batteryId);
      if(existing){openPart(existing.id);return;}
      const initial=JSON.stringify(model),settings=Object.fromEntries([...new FormData(form)].map(([key,value])=>[key,Number(value)]));
      const run=job=new AbortController();
      fields.disabled=submit.disabled=true;stop.hidden=false;status.textContent="Строим основание, борта и проход ленты…";
      try{
        if(model.parts.length>=64)throw Error("В сборке уже 64 детали.");
        const {part,operations}=P.batteryTray(battery,VZ.customParts.sample("box").id,settings);
        const cad=await VZ.cadBridge.solid(part,[],run.signal,operations);
        if(run.signal.aborted||!form.isConnected||ui.State.screen!=="builder")return;
        if(model!==ui.State.model||initial!==JSON.stringify(model))throw Error("Сборка изменилась. Постройте лоток ещё раз.");
        const tray={...VZ.partGeometry.resolvedPart(part,model),cad};
        if(!await ui.applyAssembly(model,{...model,parts:[...model.parts,tray]},"custom-"+tray.id,run.signal))return;
        job=null;openPart(tray.id);ui.toast("Лоток закреплён под аккумулятором");
      }catch(error){if(!run.signal.aborted)status.textContent=error.message;}
      finally{
        if(job===run)job=null;
        if(!job&&form.isConnected){
          fields.disabled=submit.disabled=false;stop.hidden=true;
          if(run.signal.aborted)status.textContent="Построение отменено.";
        }
      }
    };
  }

  VZ.equipmentUI={render,power,bind,syncFit,drawPlacement,cancel};
})(globalThis);
