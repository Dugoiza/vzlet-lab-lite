(function(root){
  "use strict";
  const V=root.VZ;
  const format="vzlet-tunnel-ab-v1";
  const controls={flap:[0,30],aileron:[-20,20],elevator:[-20,20],rudder:[-20,20]};
  const methods={
    airplane:{id:"steady-wing-v1",label:"Учебная поляра крыла",scope:"Силы крыла по учебной модели. Скольжение и отклонения рулей здесь не учитываются."},
    balance:{id:"surface-balance-v1",label:"Аэродинамические весы",scope:"Силы отдельных поверхностей и моменты относительно ЦМ каждой сборки. Вклад фюзеляжа и взаимодействие струй не входят в расчёт."}
  };
  const vortex={id:"vortex-surface-balance-v1",label:"Вихревые весы",scope:"Вихревая решётка учитывает взаимодействие крыльев и оперения в присоединённом потоке. Индуктивное сопротивление и CDi рассчитаны без профильного сопротивления и без нагрузок на фюзеляж и оборудование. Приближение ближнего поля может дать отрицательную составляющую. По её знаку нельзя судить о тяге или суммарном сопротивлении. Моменты отсчитаны от ЦМ каждой сборки."};
  function methodFor(mode,run){
    if(!Object.hasOwn(methods,mode))throw Error("Неизвестный режим сравнения.");
    if(!Object.hasOwn(run,"balanceSolver"))return methods[mode];
    if(mode==="balance"&&run.balanceSolver===vortex.id)return vortex;
    throw Error("Неизвестный метод для этих условий сравнения.");
  }
  const definitions=[
    ["span","Размах","м"],["area","Опорная площадь крыльев","м²"],
    ["mass","Масса","кг"],["cg","ЦМ от носа","м"],
    ["lift","Подъёмная сила","Н"],["drag","Сопротивление","Н"],["inducedDrag","Индуктивное сопротивление","Н"],
    ["cl","CL",""],["cd","CD",""],["cdi","CDi",""],
    ["side","Боковая сила","Н"],["roll","Момент крена","Н·м"],
    ["pitch","Момент тангажа","Н·м"],["yaw","Момент рыскания","Н·м"]
  ];
  const finite=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;
  const owns=(a,b)=>(a.eduProjectId??null)===(b.eduProjectId??null);
  const flagged=run=>run?.mode==="comparison";

  function conditions(mode,run){
    const {speed,angle,rho}=run;
    if(!finite(speed,3,30)||!finite(angle,-8,22)||!finite(rho,.2,1.4))throw Error("Проверьте условия сравнения.");
    if(mode==="airplane")return {speed,angle,rho};
    const rad=V.core.U.D2R;
    if(!finite(run.beta,-15*rad-1e-12,15*rad+1e-12)||!run.controls||
      !Object.entries(controls).every(([key,[min,max]])=>finite(run.controls[key],min*rad-1e-12,max*rad+1e-12)))
      throw Error("Проверьте скольжение и отклонения рулей.");
    const c={speed,angle,rho,beta:run.beta,controls:Object.fromEntries(Object.keys(controls).map(key=>[key,run.controls[key]]))};
    if(run.balanceSolver===vortex.id)c.balanceSolver=vortex.id;
    return c;
  }

  function calculate(model,mode,c,variant){
    const C=V.core,wing=C.wingGeometry(model),upper=model.upperWing?.installed&&C.upperWingGeometry(model);
    const span=Math.max(wing.installedSpan,upper?.installedSpan??0),area=wing.installedArea+(upper?.installedArea??0);
    const mass=C.massProps(model),base={span,area,mass:mass.total,cg:mass.cgX};
    if(mode==="airplane"){
      const r=C.steadyAero(model,c.speed,c.angle,c.rho);
      return {...base,lift:r.lift,drag:r.drag,cl:area?r.cl:null,cd:area?r.cd:null};
    }
    const isVortex=c.balanceSolver===vortex.id;
    const solver=isVortex?V.sectionFlow.vortexBalance:V.sectionFlow.balance;
    const r=solver(model,c.speed,c.rho,c.angle*C.U.D2R,c.beta,c.controls);
    if(isVortex&&r.mode!=="attached")throw Error("Самолёт "+variant+". "+(r.description||"Вихревой расчёт недоступен."));
    const qS=.5*c.rho*c.speed**2*area;
    return {...base,lift:r.lift,[isVortex?"inducedDrag":"drag"]:r.drag,cl:qS?r.lift/qS:null,[isVortex?"cdi":"cd"]:qS?r.drag/qS:null,
      side:r.side,roll:r.moment.x,pitch:r.moment.y,yaw:r.moment.z};
  }

  function compare(mode,run,modelA,modelB){
    if(!Object.hasOwn(methods,mode)||!owns(modelA,modelB))throw Error("Для сравнения выберите две версии одного проекта.");
    const method=methodFor(mode,run);
    const input=conditions(mode,run),a=calculate(modelA,mode,input,"A"),b=calculate(modelB,mode,input,"B");
    return {format:method===vortex?"vzlet-tunnel-ab-v2":format,mode:"comparison",analysis:mode,method:method.id,limitations:method.scope,conditions:input,modelA,model:modelB,
      rows:definitions.filter(([key])=>Object.hasOwn(a,key)).map(([id,label,unit])=>({id,label,unit,
        a:a[id],b:b[id],delta:a[id]===null||b[id]===null?null:b[id]-a[id]}))};
  }

  function validate(record){
    if(!flagged(record)||![format,"vzlet-tunnel-ab-v2"].includes(record.format)||!/^ab-[a-z\d-]{1,72}$/i.test(record.id)||
      !finite(record.time,0,8640000000000000)||!Array.isArray(record.rows))throw Error("В пакете повреждена запись сравнения A/B.");
    const expected=compare(record.analysis,record.conditions,V.core.readModel(record.modelA),V.core.readModel(record.model));
    if(expected.method===vortex.id){
      const onlyKeys=(obj,names)=>obj&&typeof obj==="object"&&!Array.isArray(obj)&&Object.keys(obj).every(key=>names.includes(key));
      if(!onlyKeys(record,[...Object.keys(expected),"id","time"])||
        !onlyKeys(record.conditions,Object.keys(expected.conditions))||!onlyKeys(record.conditions.controls,Object.keys(controls))||
        record.rows.some(row=>!onlyKeys(row,["id","label","unit","a","b","delta"])))
        throw Error("В записи вихревого сравнения обнаружены неизвестные поля.");
    }
    if(record.format!==expected.format||record.method!==expected.method||record.limitations!==expected.limitations||record.rows.length!==expected.rows.length||record.rows.some((row,i)=>{
      const ref=expected.rows[i];
      return row?.id!==ref.id||row.label!==ref.label||row.unit!==ref.unit||["a","b","delta"].some(key=>
        ref[key]===null?row[key]!==null:!Number.isFinite(row[key])||Math.abs(row[key]-ref[key])>1e-10*Math.max(1,Math.abs(ref[key])));
    }))throw Error("Результаты сравнения не соответствуют сохранённым моделям и условиям.");
    return record;
  }

  function csv(record){
    const c=record.conditions,rad=V.core.U.D2R;
    const quote=value=>{
      if(value==null)return "";
      if(typeof value==="number")return String(value);
      return '"'+(/^[\t\r\n]|^\s*[=+@-]/.test(value)?"'":"")+value.replaceAll('"','""')+'"';
    };
    const common=[record.id,new Date(record.time).toISOString(),record.method,record.modelA.name,record.model.name,c.speed,c.angle,c.rho,
      c.beta===undefined?null:c.beta/rad,...Object.keys(controls).map(key=>c.controls?c.controls[key]/rad:null)];
    const header="id,time,method,model_a,model_b,speed_mps,alpha_deg,rho_kg_m3,beta_deg,flap_deg,aileron_deg,elevator_deg,rudder_deg,quantity,unit,a,b,delta_b_minus_a";
    return header+"\r\n"+record.rows.map(row=>[...common,row.id,row.unit,row.a,row.b,row.delta].map(quote).join(",")).join("\r\n")+"\r\n";
  }

  V.tunnelComparison={compare,validate,csv,methods,methodFor,conditions,flagged};
})(globalThis);
