/* ============================================================
   ВЗЛЁТ LAB · ТРУБА: ПОЛЕ СКОРОСТЕЙ
   ============================================================ */
(function (root) {
  "use strict";
  const VZ = root.VZ;
  const C = VZ.core, P = VZ.physics, R3 = VZ.render3d;
  const { F, U } = C;

  const W = () => VZ.ui;
  const S = () => VZ.ui.State;
  const AB=VZ.tunnelComparison;
  const vortexSolver="vortex-surface-balance-v1";
  const el=id=>document.getElementById(id);
  function element(tag,text){
    const node=document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    return node;
  }
  function action(text,run){
    const b=element("button",text);b.type="button";b.className="btn btn-ghost btn-sm";
    b.onclick=()=>{try{run();}catch(error){W().toast(error.message);}};
    return b;
  }
  const metric=(value,delta=false)=>value===null?"—":(delta&&value>0?"+":"")+F.d3(value);
  function downloadComparison(record,extension){
    const csv=extension==="csv",data=csv?AB.csv(record):JSON.stringify(record,null,2);
    const url=URL.createObjectURL(new Blob([data],{type:csv?"text/csv;charset=utf-8":"application/json"}));
    const link=element("a");link.href=url;link.download="vzlet-tube-"+record.id+"."+extension;
    link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function comparisonPanel(box,record,{title,save,fly}){
    const open=box.querySelector("details")?.open??false;
    const c=record.conditions,method=AB.methodFor(record.analysis,c);
    const names=element("p","A · "+record.modelA.name+" / B · "+record.model.name);
    const cond=element("small","Оба при "+F.d1(c.speed)+" м/с · α "+F.d1(c.angle)+"° · ρ "+F.d3(c.rho)+" кг/м³");
    const methodLabel=element("small",method.label);
    const summary=element("dl");summary.className="tunnel-comparison-summary";
    for(const row of record.rows.filter(row=>["lift","drag","inducedDrag",record.analysis==="balance"?"pitch":"mass"].includes(row.id))){
      const item=element("div");item.append(element("dt","Δ "+row.label),element("dd",metric(row.delta,true)+" "+row.unit));summary.append(item);
    }
    const details=element("details");details.open=open;
    details.append(element("summary","Таблица сравнения"));
    const headers=element("tr");
    for(const title of ["Величина","A","B","B − A"]){const node=element("th",title);node.scope="col";headers.append(node);}
    const grid=element("table"),head=element("thead"),body=element("tbody");head.append(headers);
    grid.append(head,body);
    for(const row of record.rows){
      const tr=element("tr"),label=element("th",row.label+(row.unit?", "+row.unit:""));label.scope="row";
      tr.append(label,element("td",metric(row.a)),element("td",metric(row.b)),element("td",metric(row.delta,true)));body.append(tr);
    }
    details.append(grid);
    if(c.controls){
      const degrees=rad=>F.d1(rad*U.R2D)+"°";
      details.append(element("small","β "+degrees(c.beta)+" · Закрылки "+degrees(c.controls.flap)+" · Элероны "+degrees(c.controls.aileron)+
        " · Руль высоты "+degrees(c.controls.elevator)+" · Руль направления "+degrees(c.controls.rudder)));
    }
    details.append(element("small",record.limitations));
    const actions=element("div");actions.className="tunnel-comparison-actions";
    if(save)actions.append(action("Сохранить сравнение",save));
    actions.append(action("CSV",()=>downloadComparison(record,"csv")),
      action("JSON",()=>downloadComparison(record,"json")),
      action("Пара на Полигоне",fly));
    box.replaceChildren(element("strong",title),names,cond,methodLabel,summary,details,actions);
  }

  /* ==========================================================
     2. ТРУБА: поле скоростей вокруг профиля
     ========================================================== */
  const Lab = {
    aoa: 4, speed: 12, foil: "classic", parts: null, baseline: null,

    init() {
      const sel = document.getElementById("lab-foil");
      if (sel && !sel.options.length) {
        sel.innerHTML = Object.values(C.AIRFOILS).map((a) =>
          '<option value="' + a.id + '">' + a.name + "</option>").join("");
      }
      if (sel) {
        const foil = C.AIRFOILS[S().model.wing.airfoil];
        sel.value = foil?.liteApproximation ? "classic" : S().model.wing.airfoil;
        if (foil?.liteApproximation) this.foil = sel.value;
      }
      let restoredConditions;
      const project = model => VZ.tunnelMeasurements.projectId(model);
      if(this.baseline&&project(this.baseline.model)!==project(S().model))this.baseline=null;
      if(!this.baseline){
        try { const saved=JSON.parse(localStorage.getItem("vzlet_lab_baseline")||"null");
          if(saved?.model&&project(saved.model)===project(S().model)){
            this.baseline={...saved,model:C.readModel(saved.model)};
            restoredConditions=saved.conditions;
          }
        } catch { this.baseline=null; }
      }
      this.wire(); this.history();
      if(restoredConditions){
        for(const [id,value] of [["lab-aoa",restoredConditions.angle],["lab-speed",restoredConditions.speed],
          ["lab-density",restoredConditions.rho]]){
          if(Number.isFinite(value))document.getElementById(id).value=String(value);
        }
        this.aoa=Number(document.getElementById("lab-aoa").value);
        this.speed=Number(document.getElementById("lab-speed").value);
        if(S().grade>=9&&restoredConditions.mode==="balance"&&restoredConditions.balanceSolver===vortexSolver){
          el("lab-analysis").value="balance";
          el("lab-balance-method").value=vortexSolver;
          const angles={beta:restoredConditions.beta,...restoredConditions.controls};
          for(const key of ["beta","flap","aileron","elevator","rudder"]){
            if(Number.isFinite(angles[key]))el("lab-"+key).value=String(Math.round(angles[key]*U.R2D));
          }
          el("lab-balance-method").closest("details").open=true;
        }
      }
      this.render();
    },

    wire() {
      const aoa = document.getElementById("lab-aoa");
      const sp = document.getElementById("lab-speed");
      const sel = document.getElementById("lab-foil");
      if (aoa && !aoa.dataset.w) {
        aoa.dataset.w = "1";
        VZ.airflowControls.attach(()=>this.render());
        document.querySelector('[data-flow-scope="balance"]').addEventListener("click",()=>{
          const method=el("lab-balance-method");
          method.closest("details").open=true;
          method.focus();
        });
        const trim = document.getElementById("lab-trim");
        for (const [key,label,min,max] of [["beta","Угол скольжения",-15,15],["flap","Закрылки",0,30],["aileron","Элероны",-20,20],["elevator","Руль высоты",-20,20],["rudder","Руль направления",-20,20]]) {
          const field = document.createElement("label");
          field.textContent = label + ", °";
          const input = document.createElement("input");
          Object.assign(input,{id:"lab-"+key,type:"number",min,max,step:1,value:0,required:true});
          field.append(input);trim.append(field);
        }
        trim.oninput = () => this.render();
        document.getElementById("lab-atmosphere").onclick = () => {
          const altitude = document.getElementById("lab-altitude");
          if (!altitude.value || !altitude.reportValidity()) return;
          this.altitude = Number(altitude.value);
          document.getElementById("lab-density").value = (Math.round(VZ.sectionFlow.densityAt(this.altitude)*1000)/1000).toFixed(3);
          this.render();
        };
        document.getElementById("lab-density").addEventListener("input",() => {this.altitude = null;});
        for (const id of ["lab-density","lab-analysis","lab-balance-method"]) document.getElementById(id).addEventListener("input", () => this.render());
        document.getElementById("lab-record").addEventListener("click", () => this.record());
        el("lab-balance-pin").onclick=()=>{
          try{
            this.baseline=VZ.projectPacket.pinBaseline({...this.run,time:Date.now()});
            this.showComparison(this.run.mode);W().toast("Сборка A закреплена");
          }catch(error){W().toast(error.message);}
        };
        aoa.addEventListener("input", () => { this.aoa = Number(aoa.value); this.render(); });
        sp.addEventListener("input", () => { this.speed = Number(sp.value); this.render(); });
        sel.addEventListener("change", () => { this.foil = sel.value; this.render(); });
        const pbrBtn = document.getElementById("lab-pbr-toggle");
        if (pbrBtn) {
          pbrBtn.addEventListener("click", () => {
            const an = document.getElementById("lab-analysis");
            an.value = an.value === "pbr-tunnel" ? "airplane" : "pbr-tunnel";
            this.render();
          });
        }
      }
      this.aoa = Number(aoa.value); this.speed = Number(sp.value); this.foil = sel.value;
    },

    render() {
      const mode = document.getElementById("lab-analysis").value;
      const m = JSON.parse(JSON.stringify(S().model));
      if(mode!=="airplane"&&mode!=="balance")m.wing.airfoil = this.foil;
      el("lab-balance-method-field").hidden=mode!=="balance";
      el("lab-trim").hidden=mode!=="balance"&&mode!=="airplane";
      const density = document.getElementById("lab-density");
      if (!density.checkValidity() || !density.value) {
        document.getElementById("lab-record").disabled=true;
        el("lab-balance-pin").disabled=true;el("lab-compare").hidden=true;
        if(mode==="airplane"){
          this.run=null;
          const unavailable={model:m,speed:this.speed,angle:this.aoa,rho:null};
          const settings=VZ.airflowControls.prepare(mode,unavailable);
          VZ.airflowScene.leave();
          for(const canvas of [el("lab-canvas"),settings.sectionCanvas].filter(Boolean)){
            const ctx=canvas.getContext("2d");
            ctx.save();ctx.resetTransform();ctx.clearRect(0,0,canvas.width,canvas.height);ctx.restore();
          }
          el("lab-hud").replaceChildren();el("lab-stats").replaceChildren();
          el("lab-legend").hidden=true;el("lab-balance-pin").hidden=true;
          VZ.airflowControls.result(mode,{mode:"invalid",description:"Укажите плотность воздуха от 0,2 до 1,4 кг/м³."},unavailable,settings);
        }else if(mode==="balance"){
          VZ.airflowControls.prepare(mode,{model:m,speed:this.speed,angle:this.aoa,rho:null});
          this.balanceUnavailable("Укажите плотность воздуха от 0,2 до 1,4 кг/м³.");
          this.showComparison(mode);
          el("lab-legend").hidden=true;
        }else if(mode==="span"){
          this.run=null;
          el("lab-hud").replaceChildren();el("lab-stats").replaceChildren();
          const {ctx,W,H}=VZ.ui.fitCanvas(el("lab-canvas"),null);
          ctx.clearRect(0,0,W,H);
          const note=el("lab-note");note.dataset.tone="warn";
          note.querySelector("span:last-child").textContent="Для расчёта нагрузки укажите плотность воздуха в допустимом диапазоне.";
          el("tunnel-explain").open=true;
        }
        density.reportValidity();return;
      }
      const st = mode==="span"||mode==="balance" ? null : C.steadyAero(m, this.speed, this.aoa, Number(density.value));
      this.run = {time:Date.now(),model:m,angle:this.aoa,speed:this.speed,rho:Number(density.value),cl:st?.cl??null,lift:st?.lift??null,drag:st?.drag??null};

      document.getElementById("lab-aoa-o").innerHTML = F.d1(this.aoa) + "<small>°</small>";
      document.getElementById("lab-speed-o").innerHTML = F.d1(this.speed) + "<small>м/с</small>";
      setPct("lab-aoa", this.aoa, -8, 22);
      setPct("lab-speed", this.speed, 3, 30);

      if(st)this.polarInstruments(st);

      this.run.mode = mode;
      this.run.altitude = this.altitude ?? null;
      this.run.method = "Учебная поляра крыла";
      document.getElementById("lab-record").disabled = false;
      const settings=VZ.airflowControls.prepare(mode === "pbr-tunnel" ? "airplane" : mode,this.run);
      const labPbrHost = document.getElementById("lab-pbr-host");
      const labPbrBtn = document.getElementById("lab-pbr-toggle");
      if (labPbrBtn) labPbrBtn.setAttribute("aria-pressed", String(mode === "pbr-tunnel"));
      if (mode !== "pbr-tunnel" && labPbrHost) {
        labPbrHost.hidden = true;
        VZ.pbrHangar3d?.unmountIfInside(labPbrHost);
      }
      if (mode === "pbr-tunnel" && labPbrHost && VZ.pbrHangar3d) {
        VZ.airflowScene.leave();
        labPbrHost.hidden = false;
        const ok = VZ.pbrHangar3d.mount(labPbrHost, {
          mode: "lab",
          compact: true,
          scenario: "tunnel",
          fleetId: "student-project",
          speed: this.speed,
          aoa: this.aoa,
          rho: Number(density.value),
          onSync: ({ aoa }) => {
            if (typeof aoa === "number" && Math.abs(aoa - this.aoa) > 0.05) {
              this.aoa = aoa;
              document.getElementById("lab-aoa").value = String(aoa);
              document.getElementById("lab-aoa-o").innerHTML = F.d1(aoa) + "<small>°</small>";
            }
          }
        });
        if (ok) {
          VZ.pbrHangar3d.syncConditions({
            speed: this.speed,
            aoa: this.aoa,
            rho: Number(density.value),
            flap: Number(document.getElementById("lab-flap")?.value || 0),
            aileron: Number(document.getElementById("lab-aileron")?.value || 0),
            elevator: Number(document.getElementById("lab-elevator")?.value || 0),
            rudder: Number(document.getElementById("lab-rudder")?.value || 0)
          });
        }
      } else if (mode === "lattice") VZ.latticeLab.paint(this.run,settings);
      else if (mode === "profile-polar") VZ.profilePolar.paint(this.run);
      else if (mode === "balance") this.paintBalance();
      else if (mode === "airplane") {
        const field=VZ.airflowScene.paint(document.getElementById("lab-canvas"),m,settings);
        VZ.airflowControls.result(mode,field,this.run,settings);
      }
      else if (mode === "field") {
        const foil = C.AIRFOILS[this.foil];
        const field = VZ.flowField.animate(document.getElementById("lab-canvas"), {...settings,camber:foil.camber,chord:C.wingGeometry(m).mac,
          thin:this.foil==="flat",stall:foil.stall});
        this.run.method = "Поле скоростей Жуковского";
        VZ.airflowControls.result(mode,field,this.run,settings);
      } else if (mode === "flow") this.paintFlow(st); else this.plot(mode, st);
      document.getElementById("lab-legend").hidden = mode !== "flow";
      this.showComparison(mode);
      this.legend();
    },

    polarInstruments(st) {
      document.getElementById("lab-hud").innerHTML =
        hudCell(F.d1(st.lift) + " Н", "подъёмная сила") +
        hudCell(F.d2(st.drag) + " Н", "сопротивление") +
        hudCell(F.d1(st.ld), "качество L/D") +
        hudCell(F.d1(st.cl), "коэффициент CL");

      document.getElementById("lab-stats").innerHTML =
        W().stat("Угол атаки", F.d1(this.aoa) + "°") +
        W().stat("CL", F.d2(st.cl)) +
        W().stat("CD", F.d3(st.cd)) +
        W().stat("Динамическое давление", F.d1(st.q) + " Па") +
        W().stat("Площадь крыла", F.d3(st.area) + " м²") +
        W().stat("Скорость сваливания", F.d1(st.vStall) + " м/с") +
        W().stat("Лучшее качество", F.d1(st.ldMax));

      const note = document.getElementById("lab-note");
      if (st.stalled) {
        note.dataset.tone = "bad";
        note.innerHTML = '<span class="dot"></span><span><b>Срыв потока.</b> Угол ' + F.d1(this.aoa) +
          "° больше критического: поток отрывается, CL падает. Именно так самолёт «проваливается».</span>";
      } else if (this.aoa > 12) {
        note.dataset.tone = "warn";
        note.innerHTML = '<span class="dot"></span><span><b>Близко к срыву.</b> Критический угол около ' +
          F.d1(C.AIRFOILS[this.foil].stall * U.R2D) + "°. Ещё немного — и поток оторвётся.</span>";
      } else {
        note.dataset.tone = "ok";
        note.innerHTML = '<span class="dot"></span><span><b>Поток держится.</b> Подъёмная сила растёт примерно линейно с углом — до срыва.</span>';
      }
      if(note.dataset.tone!=="ok")document.getElementById("tunnel-explain").open=true;
    },

    balanceUnavailable(description) {
      this.run=null;
      el("lab-record").disabled=true;
      el("lab-hud").replaceChildren();
      el("lab-stats").replaceChildren();
      const {ctx,W,H}=VZ.ui.fitCanvas(el("lab-canvas"),null);
      ctx.clearRect(0,0,W,H);
      const notice=el("airflow-unavailable");
      notice.textContent=description;
      notice.hidden=false;
      const note=el("lab-note");
      note.dataset.tone="warn";
      note.lastElementChild.textContent=description;
    },

    paintBalance() {
      const coupled=el("lab-balance-method").value===vortexSolver;
      el("lab-canvas").setAttribute("aria-label","Геометрия модели на аэродинамических весах");
      el("airflow-task").textContent=coupled
        ? "Силы и моменты рассчитаны по циркуляции на крыльях и оперении. Вихревая решётка учитывает влияние поверхностей друг на друга."
        : "Измените скольжение или отклонение рулей и проследите, как меняются силы и моменты относительно центра масс.";
      const read = key => Number(document.getElementById("lab-"+key).value)*U.D2R;
      const valid = [...document.querySelectorAll("#lab-trim input")].every(el=>el.checkValidity());
      if (!valid) return this.balanceUnavailable("Проверьте угол скольжения и отклонения рулей. В каждом поле нужен угол в допустимом диапазоне.");
      const controls = {flap:read("flap"),aileron:read("aileron"),elevator:read("elevator"),rudder:read("rudder")};
      const beta = read("beta"), run = this.run;
      const solve=coupled?VZ.sectionFlow.vortexBalance:VZ.sectionFlow.balance;
      const b=solve(run.model,run.speed,run.rho,this.aoa*U.D2R,beta,controls);
      if(coupled&&b.mode!=="attached"){
        const recovery=b.mode==="separated"?" Уменьшите угол атаки, скольжение или отклонение рулей.":"";
        return this.balanceUnavailable(b.description+recovery);
      }
      const area = C.wingGeometry(run.model).installedArea +
        (run.model.upperWing?.installed ? C.upperWingGeometry(run.model).installedArea : 0);
      Object.assign(run,{controls,beta,lift:b.lift,cl:area ? b.lift/(.5*run.rho*run.speed**2*area) : null,balance:b});
      if(coupled){
        run.balanceSolver=vortexSolver;
        run.method=AB.methodFor("balance",run).label;
        delete run.drag;
        run.inducedDrag=b.drag;
      }else{
        run.method="Баланс сил и моментов поверхностей";
        run.drag=b.drag;
      }
      document.getElementById("lab-hud").innerHTML = hudCell(F.d2(b.lift)+" Н","подъём") + hudCell(F.d2(b.drag)+" Н",coupled?"индуктивное сопротивление":"сопротивление") + hudCell(F.d2(b.side)+" Н","боковая сила");
      document.getElementById("lab-stats").innerHTML = W().stat("Момент крена",F.d3(b.moment.x)+" Н·м") + W().stat("Момент тангажа",F.d3(b.moment.y)+" Н·м") + W().stat("Момент рыскания",F.d3(b.moment.z)+" Н·м") + W().stat("Масса модели",F.int(b.mass*1000)+" г") + W().stat("ЦМ от носа",F.mm(b.cg)+" мм");
      const {ctx,W:width,H:height} = VZ.ui.fitCanvas(document.getElementById("lab-canvas"),null);
      if(width>1 && height>1) {
        ctx.fillStyle="#f8f8f3";ctx.fillRect(0,0,width,height);
        const mesh=R3.buildMesh(run.model),camera=R3.fitCamera(mesh,-.6+beta,.46,width,height,36,1.3);
        R3.render(ctx,width,height,mesh,camera,{edges:false,accent:run.model.skin.accent});
      }
      const note = document.getElementById("lab-note");note.dataset.tone="ok";
      note.lastElementChild.textContent=coupled?AB.methodFor("balance",run).scope:
        "Силы отдельных поверхностей и моменты относительно ЦМ. Отклонения рулей учтены изменением эффективного угла. Контур на сцене показывает исходную геометрию. Вклад фюзеляжа и взаимодействие струй в эту модель весов не входят.";
    },

    record() {
      if (!this.run || document.getElementById("lab-record").disabled || !document.getElementById("lab-density").reportValidity()) return;
      const records = this.readHistory();
      try{
        const snapshot={...this.run,time:Date.now()};
        const run=snapshot.mode==="balance"?VZ.tunnelMeasurements.seal(snapshot):snapshot;
        records.push(run);
        const baseline=VZ.projectPacket.writeExperiment(run,records);
        if(baseline)this.baseline=baseline;
      }catch(error){VZ.ui.toast(error.message);return;}
      this.history();
      this.showComparison(this.run.mode);
      VZ.ui.toast(this.run.mode==="airplane"?"Самолёт A зафиксирован для сравнения":"Опыт записан");
    },
    showComparison(mode){
      const box=el("lab-compare"),button=el("lab-record"),pin=el("lab-balance-pin");
      pin.hidden=mode!=="balance";pin.disabled=button.disabled;
      button.textContent=mode==="airplane"?(this.baseline?"Обновить A":"Сохранить A"):"Записать опыт";
      box.hidden=!AB.methods[mode]||!this.baseline||(mode==="balance"&&button.disabled);
      if(box.hidden){box.replaceChildren();return;}
      let record;
      try{
        record={...AB.compare(mode,this.run,this.baseline.model,this.run.model),id:"ab-"+VZ.edu.uid(),time:Date.now()};
      }catch(error){
        const status=element("p",error.message+" Измените условия опыта или закрепите другую сборку A.");
        status.setAttribute("role","status");
        box.replaceChildren(element("strong","Сравнение A/B недоступно"),status);
        return;
      }
      const save=()=>{
        VZ.projectPacket.writeComparison(record,S().model);this.history();
      };
      comparisonPanel(box,record,{title:"Самолёт A → текущий B",save:()=>{save();W().toast("Сравнение A/B сохранено");},
        fly:()=>{save();VZ.uchDere.useTunnelPair(record);}});
    },
    openComparison(record){
      AB.validate(record);
      const dialog=el("lab-saved-comparison");
      comparisonPanel(dialog.querySelector("[data-comparison-content]"),record,{
        title:new Date(record.time).toLocaleString("ru-RU"),fly:()=>{dialog.close();VZ.uchDere.useTunnelPair(record);}});
      dialog.showModal();
    },
    readHistory() {
      try {
        const records = JSON.parse(localStorage.getItem("vzlet_experiments") || "[]");
        return Array.isArray(records) ? records.filter(r => r?.model && typeof r.model.name === "string" &&
          (AB.flagged(r) || Number.isFinite(r.lift) || Number.isFinite(r.profile?.cl) || Number.isFinite(r.lattice?.stepCount))) : [];
      } catch { return []; }
    },
    history() {
      const out = document.getElementById("lab-records");
      const physical=VZ.tunnelMeasurements, project=physical.projectId(S().model);
      const records=this.readHistory().filter(run=>physical.projectId(run.model)===project);
      const runs=records.slice().reverse().filter(run=>{
        if(!physical.flagged(run))return false;
        try{physical.validateRun(run);return true;}catch{return false;}
      });
      VZ.tunnelMeasurementUI.update({runs,onAdd:(runId,input)=>{
        const saved=VZ.projectPacket.addTunnelMeasurement(runId,input,S().model);
        queueMicrotask(()=>this.history());
        return saved;
      },onStart:()=>{
        const mode=document.getElementById("lab-analysis");
        mode.closest("details").open=true;
        mode.value="balance";
        this.render();
        document.getElementById("lab-record").focus();
      }});
      out.replaceChildren();
      if (!records.length) return;
      const heading = document.createElement("strong");
      heading.textContent = "Журнал опытов · " + records.length;
      out.append(heading);
      const older = document.createElement("details"), summary = document.createElement("summary");
      summary.textContent = "Предыдущие опыты · " + Math.max(0, records.length - 3);
      older.append(summary);
      for (const [i,r] of records.slice().reverse().entries()) {
        if(AB.flagged(r)){
          const row=element("p",new Date(r.time).toLocaleString("ru-RU")+" · A/B ");
          row.append(action("Открыть сравнение",()=>this.openComparison(r)));(i<3?out:older).append(row);continue;
        }
        const line = document.createElement("p");
        line.textContent = new Date(r.time).toLocaleString("ru-RU") + " · " + r.model.name + " · " + (r.method || "Учебная поляра крыла") + " · " + F.d1(r.angle) + "° · " + F.d1(r.speed) + " м/с · " +
          (r.lattice ? "Re решателя " + F.int(r.lattice.reGrid) + " · шаг " + F.int(r.lattice.stepCount) + " · tU/c " + F.d2(r.lattice.convectiveTime) :
           r.profile ? "Re " + F.int(r.profile.re) + " · CL " + F.d3(r.profile.cl) + " · CD " + F.d3(r.profile.cd) :
           r.mode === "pressure" && r.pressure ? "минимальный Cp " + F.d2(Math.min(...r.pressure.map(p => p.cp))) : "подъём " + F.d2(r.lift) + " Н");
        (i < 3 ? out : older).append(line);
      }
      if (records.length > 3) out.append(older);
    },
    wingInstruments(wing) {
      const run=this.run, area=C.wingGeometry(run.model).installedArea, q=.5*run.rho*run.speed**2;
      Object.assign(run,{method:"Несущая линия Прандтля",cl:wing?.cl??null,lift:wing?.lift??null,
        cdi:wing?.cdi??null,inducedDrag:wing?q*area*wing.cdi:null,drag:null,spanLoad:wing?.span??null});
      el("lab-record").disabled=!wing;
      el("lab-hud").innerHTML = hudCell(wing?F.d2(run.lift)+" Н":"—","подъёмная сила") +
        hudCell(wing?F.d2(run.inducedDrag)+" Н":"—","индуктивное сопротивление") +
        hudCell(F.d3(run.cl),"коэффициент CL") + hudCell(F.d3(run.cdi),"коэффициент CDi");
      el("lab-stats").innerHTML = W().stat("Угол атаки",F.d1(run.angle)+"°") +
        W().stat("CL",F.d3(run.cl)) + W().stat("CDi",F.d3(run.cdi)) +
        W().stat("Динамическое давление",F.d1(q)+" Па") + W().stat("Площадь крыла",F.d3(area)+" м²");
      const note=el("lab-note");
      note.dataset.tone=wing?"ok":"warn";
      note.querySelector("span:last-child").textContent=wing?
        "Несущая линия · 15 гармоник. Линейная оценка крыла до срыва. CDi учитывает только индуктивное сопротивление.":
        "Для метода несущей линии нужны обе консоли и угол ниже критического.";
      if(!wing)el("tunnel-explain").open=true;
    },
    plot(mode, st) {
      const {ctx,W,H} = VZ.ui.fitCanvas(document.getElementById("lab-canvas"),null);
      const foil = C.AIRFOILS[this.foil];
      const pressure = mode === "pressure";
      const wingPlot = mode === "span";
      const wing = wingPlot ? VZ.sectionFlow.liftingLine(this.run.model,this.aoa*U.D2R,this.speed,this.run.rho) : null;
      if (wingPlot) this.wingInstruments(wing);
      if (W < 80 || H < 100) return;
      if (wingPlot && !wing) {
        ctx.fillStyle="#fcfcf8";ctx.fillRect(0,0,W,H);ctx.fillStyle="#17212b";ctx.font="16px sans-serif";ctx.fillText("Расчёт вне области применимости",18,H/2);
        return;
      }
      if (pressure) Object.assign(this.run, {method:"Давление на профиле Жуковского",pressure:VZ.sectionFlow.surface(foil.camber,this.aoa*U.D2R,this.foil==="flat")});
      const series = wingPlot ? wing.span : pressure
        ? this.run.pressure.map(p=>({x:p.x,y:p.cp}))
        : Array.from({length:61},(_,i)=>({x:-8+i/2,y:C.liftCoeff(foil,(-8+i/2)*U.D2R)}));
      const lo = Math.min(0,...series.map(p=>p.y)), hi = Math.max(0.1,...series.map(p=>p.y));
      const top=55, bottom=H-55, left=54, right=W-26;
      const xmin=wingPlot?series[0].x:pressure?0:-8, xmax=wingPlot?series.at(-1).x:pressure?1:22;
      const x=v=>left+(right-left)*(v-xmin)/(xmax-xmin);
      const y=v=>pressure ? top+(v-lo)/(hi-lo)*(bottom-top) : bottom-(v-lo)/(hi-lo)*(bottom-top);
      ctx.fillStyle="#fcfcf8";ctx.fillRect(0,0,W,H);ctx.fillStyle="#18252e";ctx.font="600 16px sans-serif";
      ctx.fillText(wingPlot?"Нагрузка крыла · Н/м":pressure?"Распределение давления · Cp":"Поляра · CL(α)",left,29);
      ctx.font="12px monospace";
      for(let i=0;i<=4;i++){
        const v=lo+(hi-lo)*i/4;ctx.strokeStyle="#dce2e5";ctx.beginPath();ctx.moveTo(left,y(v));ctx.lineTo(right,y(v));ctx.stroke();
        ctx.fillText(F.d1(v),4,y(v)+4);
      }
      for(const v of wingPlot?[xmin,xmin/2,0,xmax/2,xmax]:pressure?[0,.25,.5,.75,1]:[-8,0,8,16,22])ctx.fillText(F.d2(v),x(v)-8,bottom+16);
      ctx.fillText(wingPlot?"Положение по размаху, м":pressure?"Доля хорды x/c":"Угол атаки, °",left,bottom+36);
      const draw=(points,color)=>{ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(x(p.x),y(p.y)):ctx.moveTo(x(p.x),y(p.y)));ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke()};
      if(wingPlot)draw(series,"#195dd8");
      else if(pressure){draw(series.slice(0,80),"#195dd8");draw(series.slice(80),"#b64a21");}
      else{draw(series,"#195dd8");ctx.beginPath();ctx.arc(x(this.aoa),y(st.cl),5,0,2*Math.PI);ctx.fillStyle="#d44d1d";ctx.fill();}
      ctx.lineWidth=1;
      if(pressure)document.querySelector("#lab-note span:last-child").textContent="Идеальная несжимаемая жидкость, сечение Жуковского. Синим показана верхняя поверхность, оранжевым — нижняя. Модель применима до отрыва потока.";
    },
    legend() {
      const host = document.getElementById("lab-legend");
      if (!host) return;
      const stops = [0, .2, .4, .6, .8, 1];
      host.innerHTML =
        '<div style="display:flex;height:8px;border-radius:4px;overflow:hidden;margin-bottom:5px">' +
        stops.map((t) => '<i style="flex:1;background:' + speedColor(t) + '"></i>').join("") + "</div>" +
        '<div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--ink-3);font-family:var(--mono)">' +
        "<span>0</span><span>условная интенсивность</span><span>" + "1" + "</span></div>" +
        '<div class="hint" style="margin-top:8px">Линии показывают схему обтекания. Числовые силы рассчитаны отдельно по учебной поляре крыла.</div>';
    },

    paintFlow(st) {
      const cv = document.getElementById("lab-canvas");
      if (!cv) return;
      const { ctx, W: w, H: h } = VZ.ui.fitCanvas(cv, null);
      if (h < 60) return;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
      if (S().grid) {
        ctx.fillStyle = "#E7EDF4";
        for (let y = 12; y < h; y += 24) for (let x = 12; x < w; x += 24) {
          ctx.beginPath(); ctx.arc(x, y, 0.85, 0, Math.PI * 2); ctx.fill();
        }
      }

      const foil = C.AIRFOILS[this.foil];
      const camber = foil.camber;
      const thick = 0.115;
      const a = this.aoa * U.D2R;
      const cx = w * 0.42, cy = h * 0.5;
      const k = Math.min(w * 0.62, h * 1.6);

      // контур профиля в координатах «хорда = 1»
      const outline = [];
      const N = 90;
      for (let i = 0; i <= N; i++) {
        const x = i / N;
        const yt = 5 * thick * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4);
        const yc = camber * 4 * x * (1 - x);
        outline.push({ x, y: yc + yt });
      }
      for (let i = N; i >= 0; i--) {
        const x = i / N;
        const yt = 5 * thick * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4);
        const yc = camber * 4 * x * (1 - x);
        outline.push({ x, y: yc - yt });
      }

      // поворот на угол атаки
      const rot = (p) => ({
        x: (p.x - 0.4) * Math.cos(a) + p.y * Math.sin(a),
        y: -(p.x - 0.4) * Math.sin(a) + p.y * Math.cos(a)
      });

      // поле: линии тока над/под профилем (упрощённая модель обтекания)
      ctx.lineWidth = 1.15;
      const rows = document.documentElement.classList.contains("low-detail") ? 12 : 22;
      for (let r = 0; r < rows; r++) {
        const t = r / (rows - 1);
        const yOff = (t - 0.5) * 2.4;
        const path = [];
        for (let i = 0; i <= 120; i++) {
          const xx = -0.5 + (i / 120) * 1.9;
          // возмущение от профиля: линии «обтекают» его
          let yy = yOff;
          const dist = Math.hypot((xx - 0.4) * 1.1, yOff * 1.6);
          const infl = Math.exp(-dist * dist * 2.4);
          const above = yOff > 0 ? 1 : -1;
          yy += above * infl * 0.16 * (1 + Math.abs(this.aoa) / 12);
          yy -= Math.sin(a) * 0.55 * infl;
          // ускорение над верхней поверхностью
          const speedUp = 1 + infl * 0.55;
          path.push({ x: xx, y: yy, v: speedUp });
        }
        ctx.beginPath();
        path.forEach((p, i) => {
          const sx = cx + (p.x - 0.4) * k, sy = cy - p.y * k;
          if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
        });
        const midV = path[Math.floor(path.length * 0.5)].v;
        ctx.strokeStyle = speedColor(Math.max(0, Math.min(1, (midV - 0.9) / 0.7)));
        ctx.globalAlpha = 0.62;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // тело
      ctx.beginPath();
      outline.forEach((p, i) => {
        const q = rot(p);
        const sx = cx + q.x * k, sy = cy - q.y * k;
        if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
      });
      ctx.closePath();
      ctx.fillStyle = "#fff"; ctx.fill();
      ctx.strokeStyle = "#17212B"; ctx.lineWidth = 1.8; ctx.stroke();

      // точки внутри
      ctx.save();
      ctx.fillStyle = "rgba(25,93,216,0.55)";
      const bb = outline.map(rot).reduce((acc, p) => ({
        x0: Math.min(acc.x0, p.x), x1: Math.max(acc.x1, p.x),
        y0: Math.min(acc.y0, p.y), y1: Math.max(acc.y1, p.y)
      }), { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 });
      const body = new Path2D();
      outline.forEach((p, i) => {
        const q = rot(p);
        const sx = cx + q.x * k, sy = cy - q.y * k;
        if (i) body.lineTo(sx, sy); else body.moveTo(sx, sy);
      });
      body.closePath();
      for (let yy = bb.y0; yy <= bb.y1; yy += 0.028) {
        for (let xx = bb.x0; xx <= bb.x1; xx += 0.028) {
          const sx = cx + xx * k, sy = cy - yy * k;
          if (ctx.isPointInPath(body, sx, sy)) {
            ctx.beginPath(); ctx.arc(sx, sy, 1.15, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
      ctx.restore();

      // хорда и угол
      ctx.strokeStyle = "#C6D2DE"; ctx.setLineDash([5, 5]); ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 0.55 * k, cy); ctx.lineTo(cx + 1.4 * k, cy); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = "#B4561B"; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(cx - 0.55 * k, cy);
      ctx.lineTo(cx - 0.55 * k + 60 * Math.cos(a), cy + 60 * Math.sin(a)); ctx.stroke();
      ctx.font = '11px "JetBrains M", monospace'; ctx.fillStyle = "#B4561B";
      ctx.fillText("α", cx - 0.55 * k + 66 * Math.cos(a), cy + 66 * Math.sin(a));

      // подпись
      ctx.fillStyle = "#8494A4";
      ctx.fillText("сечение крыла · " + F.d1(this.speed) + " м/с · α " + F.d1(this.aoa) + "°", 14, h - 14);
      void st;
    }
  };

  // Ячейка HUD и цвет по скорости живут в интерфейсном слое: кроме трубы
  // они нужны «Что если» и «Занятиям».
  const hudCell = (v, label) => VZ.ui.hudCell(v, label);
  const speedColor = (t) => VZ.ui.speedColor(t);

  function setPct(id, v, min, max) {
    const el = document.getElementById(id);
    if (el) el.style.setProperty("--pct", ((v - min) / (max - min)) * 100 + "%");
  }

  VZ.tools = VZ.tools || {};
  VZ.tools.initLab = () => Lab.init();
  VZ.tools.refreshLab = () => Lab.render();
  VZ.tools.leaveLab = () => {VZ.flowField.stop();VZ.airflowScene.leave();VZ.latticeFlow.leave();};

})(typeof globalThis !== "undefined" ? globalThis : this);
