(function(root){
  "use strict";
  const V=root.VZ, F=V.core.F;
  const el=id=>document.getElementById(id);
  const number=(value,decimals=1)=>Number.isFinite(value)?value.toLocaleString("ru-RU",{maximumFractionDigits:decimals}):"—";

  function paint(run,settings){
    // This experiment has its own results. The whole-aircraft force estimate
    // produced by the older views must never appear as an Aeolus result.
    Object.assign(run,{method:"Aeolus · двумерное вязкое течение",lift:null,drag:null,cl:null,lattice:null});
    el("lab-record").disabled=true;
    el("lattice-reset-beta").onclick=()=>{el("lab-beta").value="0";V.tools.refreshLab();};
    el("airflow-task").textContent="Измените угол и сравните след за тем же сечением. На паузе продвигайте расчёт по шагам.";
    el("airflow-object").textContent="Aeolus · сечение крыла на 35% консоли";
    el("airflow-orbit-hint").textContent="Нажмите на поле для замера местной скорости";
    el("airflow-quantity-label").textContent="Относительная скорость |v|/U";
    el("airflow-colorbar").hidden=false;
    el("pressure-colorbar").hidden=true;
    el("airflow-scale").replaceChildren(...["0","0,41","0,83","1,24","≥1,65"].map(text=>{
      const span=document.createElement("span");span.textContent=text;return span;
    }));

    function report(state){
      if(V.ui.State.screen!=="lab"||el("lab-analysis").value!=="lattice")return;
      const solved=state.mode==="attached",still=state.mode==="still",ready=solved||still;
      run.flowState=state.mode;
      el("tunnel-state").hidden=false;
      el("tunnel-state").dataset.running=String(solved&&!settings.paused);
      el("tunnel-state").textContent=state.mode==="starting"?"Подготовка решётки":ready?(settings.paused?"На паузе":still?"Воздух неподвижен":"Расчёт идёт"):"Расчёт недоступен";
      el("lab-record").disabled=!solved||state.stepCount===0;
      el("airflow-play").disabled=!ready&&state.mode!=="starting";
      el("lattice-step").disabled=!solved;
      el("lattice-reset-beta").hidden=!(state.mode==="unsupported"&&Math.abs(settings.beta)>1e-9);
      el("lab-hud").innerHTML=
        V.ui.hudCell(number(state.rePhysical,0),"Re профиля · воздух")+
        V.ui.hudCell(number(state.reGrid,0),"Re в решателе")+
        V.ui.hudCell(number(state.convectiveTime,2),"время · tU/c")+
        V.ui.hudCell(number(state.stepCount,0),"шагов расчёта");
      el("lab-stats").innerHTML=ready?
        V.ui.stat("Хорда сечения",number(state.chordM*1000,1)+" мм")+
        V.ui.stat("Эффективный угол",number(state.effectiveAngle,1)+"°")+
        V.ui.stat("Сетка",state.nx+" × "+state.ny)+
        V.ui.stat("Скорость в следе / U",number(state.wakeRatio,3)):"";
      const note=el("lab-note");note.dataset.tone=ready?"ok":state.mode==="starting"?"warn":"bad";
      note.lastElementChild.textContent=ready?
        "Учебное двумерное течение. Re решателя ограничено разрешением сетки и отличается от Re в воздухе. Силы самолёта этим опытом не определяются.":state.description;
      el("airflow-colorbar").hidden=!solved;
      if(ready){
        run.lattice={profile:state.profile,rePhysical:state.rePhysical,reGrid:state.reGrid,
          chordM:state.chordM,effectiveAngle:state.effectiveAngle,stepCount:state.stepCount,
          convectiveTime:state.convectiveTime,nx:state.nx,ny:state.ny,wakeRatio:state.wakeRatio};
      }else if(state.mode==="unsupported"){
        const {ctx,W,H}=V.ui.fitCanvas(el("lab-canvas"),null);
        ctx.fillStyle="#f5f5ef";ctx.fillRect(0,0,W,H);
        ctx.font='600 18px "Inter V", sans-serif';ctx.fillStyle="#26352c";
        ctx.textAlign="center";ctx.fillText("Для этого сечения расчёт недоступен",W/2,H/2);
      }
    }
    const state=V.latticeFlow.paint(el("lab-canvas"),run,{...settings,onStatus:report});
    report(state);
  }
  V.latticeLab={paint};
})(globalThis);
