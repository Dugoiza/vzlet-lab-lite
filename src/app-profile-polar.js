(function(root){
  "use strict";
  const V=root.VZ, {F}=V.core;
  const el=id=>document.getElementById(id);
  const metrics=(value,label)=>V.ui.hudCell(value,label);
  const missing="—";

  function grid(ctx,area,{name,key,color},data){
    const {left,right,top,bottom}=area;
    const valid=data.points.filter(p=>p.valid);
    const extent=valid.map(p=>p[key]);
    const low=Math.min(0,...extent),high=Math.max(key==="CL"?.25:.012,...extent);
    const x=alpha=>left+(alpha+8)/30*(right-left);
    const y=value=>bottom-(value-low)/(high-low)*(bottom-top);
    ctx.textBaseline="middle";ctx.font='11px "JetBrains M", monospace';ctx.fillStyle="#516057";
    for(let i=0;i<=4;i++){
      const v=low+(high-low)*i/4, row=y(v);
      ctx.strokeStyle=i===0?"#99a49a":"#dde1d6";ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(left,row);ctx.lineTo(right,row);ctx.stroke();
      ctx.textAlign="right";ctx.fillText(key==="CL"?F.d2(v):F.d3(v),left-8,row);
    }
    for(const alpha of [-8,0,8,16,22]){
      ctx.strokeStyle="#dde1d6";
      ctx.beginPath();ctx.moveTo(x(alpha),top);ctx.lineTo(x(alpha),bottom);ctx.stroke();
      if(key==="CD"){ctx.textAlign="center";ctx.fillText(alpha+"°",x(alpha),bottom+15);}
    }
    ctx.textAlign="left";ctx.font='600 13px "Inter V", sans-serif';ctx.fillStyle="#222a24";
    ctx.fillText(name,left,top-14);
    const current=x(data.selected.alpha);
    ctx.strokeStyle="#a5a89a";ctx.setLineDash([4,4]);
    ctx.beginPath();ctx.moveTo(current,top);ctx.lineTo(current,bottom);ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();let pen=false;
    for(const p of data.points){
      if(!p.valid){pen=false;continue;}
      if(pen)ctx.lineTo(x(p.alpha),y(p[key]));
      else ctx.moveTo(x(p.alpha),y(p[key]));
      pen=true;
    }
    ctx.strokeStyle=color;ctx.lineWidth=2.5;ctx.stroke();
    if(data.selected.valid){
      ctx.beginPath();ctx.arc(current,y(data.selected[key]),5,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
      ctx.lineWidth=1.5;ctx.strokeStyle="#fff";ctx.stroke();
    }
  }

  function chart(data){
    const canvas=el("lab-canvas");
    const {ctx,W,H}=V.ui.fitCanvas(canvas,null);
    ctx.textAlign="left";ctx.textBaseline="alphabetic";
    ctx.fillStyle="#fafbf6";ctx.fillRect(0,0,W,H);
    ctx.fillStyle="#222a24";ctx.font='650 '+(W<440?17:22)+'px "Inter V", sans-serif';
    ctx.fillText("Поляра сечения крыла",20,32);
    ctx.font='11px "JetBrains M", monospace';ctx.fillStyle="#516057";
    const subtitle=data.reason?"NeuralFoil · расчёт недоступен":
      data.selected.valid?"NeuralFoil · 35 % полуразмаха":"NeuralFoil · уверенность выбранной точки ниже 65 %";
    ctx.fillText(subtitle,20,52);
    if(data.reason || H<200 || W<180)return;
    const left=W<440?57:68,right=W-25,top=86,bottom=H-37;
    const middle=top+(bottom-top)/2;
    grid(ctx,{left,right,top,bottom:middle-21},{name:"Коэффициент подъёмной силы · CL",key:"CL",color:"#264d93"},data);
    grid(ctx,{left,right,top:middle+22,bottom},{name:"Коэффициент сопротивления · CD",key:"CD",color:"#ad4b29"},data);
    ctx.textAlign="right";ctx.font='11px "JetBrains M", monospace';ctx.fillStyle="#516057";
    ctx.fillText("Угол атаки в трубе",right,H-8);
  }

  function paint(run){
    const data=V.neuralfoil.evaluate(run);
    const result=data.selected,show=!!result?.valid;
    run.method="Поляра сечения · NeuralFoil";
    if(show)run.profile={re:data.re,chord:data.chord,effectiveAngle:run.angle+data.alphaOffset,
      cl:result.CL,cd:result.CD,cm:result.CM,confidence:result.analysis_confidence};
    run.cl=null;run.lift=null;run.drag=null;
    el("lab-record").disabled=!show;
    el("lab-hud").innerHTML=metrics(show?F.d3(result.CL):missing,"сечение · CL")+
      metrics(show?F.d3(result.CD):missing,"сечение · CD")+
      metrics(show?F.d3(result.CM):missing,"момент · CM")+
      metrics(result?F.int(data.re):missing,"число Рейнольдса");
    el("lab-stats").innerHTML=result?V.ui.stat("Хорда сечения",F.mm(data.chord)+" мм")+
      V.ui.stat("Угол сечения к потоку",F.d1(run.angle+data.alphaOffset)+"°")+
      V.ui.stat("Уверенность модели",F.pct(result.analysis_confidence)):"";
    const note=el("lab-note");
    note.dataset.tone=show?"ok":"warn";
    note.querySelector("span:last-child").textContent=data.reason||(!show?
      "Уверенность ниже 65 %. Коэффициенты для этой точки и запись опыта недоступны.":
      "Двумерное сечение. Разрывы показывают точки с уверенностью ниже 65 %. Вязкость воздуха принята равной 1,81·10⁻⁵ Па·с.");
    chart(data);
  }
  V.profilePolar={paint};
})(globalThis);
