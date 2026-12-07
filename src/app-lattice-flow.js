/* Aeolus D2Q9, a viscous two-dimensional section experiment. The application owns the controls. */
(function(root){
  "use strict";
  const V=root.VZ;
  let active=null;
  const method="Aeolus D2Q9 · BGK · двумерная вязкая решётка";
  function leave(){
    if(!active)return;
    const s=active;active=null;s.abort.abort();s.observer?.disconnect();s.worker?.dispose();
  }
  function unsupported(canvas,why){
    leave();const ctx=canvas.getContext("2d");
    if(ctx){ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);}
    return {mode:"unsupported",method,description:why};
  }
  function paint(canvas,run,options={}){
    let setup;
    try{
      setup=V.aeolusSection.projectOptions(run.model,{alpha:run.angle,speed:run.speed,rho:run.rho,beta:options.beta??run.beta??0,lowDetail:options.lowDetail});
      if(!Number.isFinite(setup.alphaDeg)||Math.abs(setup.alphaDeg)>30)throw Error("Эффективный угол сечения должен оставаться в пределах ±30°.");
      if(!Number.isFinite(setup.speedMps)||setup.speedMps<0)throw Error("Скорость потока должна быть конечной и положительной или нулевой.");
    }catch(error){return unsupported(canvas,error.message);}
    const key=JSON.stringify([run.model.wing.airfoil,setup.outline,setup.chordM,setup.alphaDeg,setup.speedMps,setup.nuM2s,setup.lowDetail]);
    const paused=options.paused??root.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if(active?.key===key&&active.canvas===canvas){
      const s=active;s.callback=options.onStatus;
      if(s.paused!==paused){s.paused=paused;if(paused||document.hidden)s.worker?.pause();else s.worker?.resume();}
      return s.state;
    }
    leave();const abort=new AbortController(),view=V.aeolusView.create(canvas);
    const s={key,canvas,abort,view,paused,callback:options.onStatus,grid:null,lastReport:0,
      state:{mode:"starting",method,description:"Локальный решатель подготавливает сетку сечения."}};
    active=s;
    function report(value){s.state=value;s.callback?.(value);}
    try{
      s.worker=V.aeolusSection.start(setup,msg=>{
        if(active!==s)return;
        if(msg.kind==="error"){s.worker?.dispose();s.worker=null;s.observer?.disconnect();report({mode:"unsupported",method,description:msg.message});return;}
        if(msg.kind==="grid"){s.grid=msg;s.view.setGrid(msg);return;}
        if(msg.kind!=="frame"||!s.grid)return;
        s.view.setFrame(msg);const g=s.grid,still=g.u0===0;
        const next={mode:still?"still":"attached",method,profile:setup.sectionName,side:setup.side,station:setup.station,
          shapeCells:g.solidCount,nx:g.nx,ny:g.ny,rePhysical:g.rePhysical,reGrid:g.reGrid,stepCount:msg.stepCount,
          convectiveTime:msg.convectiveTime,wakeRatio:still?null:msg.wakeRatio,minRatio:still?null:msg.minRatio,maxRatio:still?null:msg.maxRatio,
          chordM:g.chordM,effectiveAngle:g.alphaDeg,paused:s.paused,
          description:still?"При нулевой скорости воздух неподвижен.":"Двумерная вязкая модель сечения. Вязкость решётки ограничивает Re для разрешения школьного компьютера. Цвет и метки показывают местные скорости."};
        const force=s.state.mode!==next.mode||s.paused||msg.stepCount===0;
        s.state=next;
        if(force||performance.now()-s.lastReport>260){s.lastReport=performance.now();s.callback?.(next);}
      },paused||document.hidden);
      const opt={signal:abort.signal};
      document.addEventListener("visibilitychange",()=>{if(document.hidden||s.paused)s.worker?.pause();else s.worker?.resume();},opt);
      window.addEventListener("pagehide",leave,opt);
      canvas.addEventListener("click",e=>{
        const rect=canvas.getBoundingClientRect(),point=s.view.probe(e.clientX-rect.left,e.clientY-rect.top);
        canvas.dispatchEvent(new CustomEvent("airflow-probe",{detail:point}));
      },opt);
      s.observer=new ResizeObserver(()=>s.view.redraw());s.observer.observe(canvas);
    }catch(error){return unsupported(canvas,error.message);}
    return s.state;
  }
  function step(){if(active?.paused)active.worker?.step();}
  V.latticeFlow={paint,step,leave};
})(globalThis);
