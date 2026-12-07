(function(root){
  "use strict";
  const V=root.VZ;
  const method="surface-balance-v1";
  const vortexMethod="vortex-surface-balance-v1";
  const vortexLabel="Вихревые весы";
  const format="vzlet-tunnel-measurement-v1";
  const deg=180/Math.PI;
  const controlLimits={flap:[0,30],aileron:[-20,20],elevator:[-20,20],rudder:[-20,20]};
  const fields=Object.freeze([
    {id:"lift",label:"Подъёмная сила",unit:"Н",axis:"Положительная компонента вверх поперёк продольного направления потока."},
    {id:"drag",label:"Сопротивление",unit:"Н",axis:"Положительное значение означает силу против вектора скорости модели."},
    {id:"side",label:"Боковая сила",unit:"Н",axis:"Положительная компонента вправо по поперечной оси модели."},
    {id:"roll",label:"Момент крена",unit:"Н·м",axis:"Вокруг оси вперёд, положительный по правилу правой руки."},
    {id:"pitch",label:"Момент тангажа",unit:"Н·м",axis:"Вокруг оси вправо, положительный по правилу правой руки."},
    {id:"yaw",label:"Момент рыскания",unit:"Н·м",axis:"Вокруг оси вниз, положительный по правилу правой руки."}
  ]);
  const fieldIds=new Set(fields.map(field=>field.id));
  const inducedDragField={id:"inducedDrag",label:"Индуктивное сопротивление",unit:"Н",
    axis:"Расчётная составляющая вдоль потока. В приближении ближнего поля она может быть отрицательной, в том числе при влиянии фюзеляжа. По её знаку нельзя судить о тяге или суммарном сопротивлении."};
  const vortexFields=fields.map(field=>field.id==="drag"?inducedDragField:field);
  const measurableFields=run=>run.balanceSolver===vortexMethod?fields.filter(field=>field.id!=="drag"):fields;
  const validId=value=>typeof value==="string"&&/^[a-z0-9-]{1,80}$/i.test(value);
  const finite=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
  const fieldsOnly=(value,allowed)=>value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).every(key=>allowed.includes(key));
  const projectId=model=>model?.eduProjectId??null;
  const flagged=run=>run&&(["measurementMethod","measurements","balanceSolver"].some(key=>Object.hasOwn(run,key))||
    Object.hasOwn(run.balance??{},"inducedDrag")||(run.mode==="balance"&&Object.hasOwn(run,"inducedDrag")));
  const ident=()=>"t-"+Array.from(root.crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,"0")).join("");

  function calculated(balance){
    return {lift:balance?.lift,drag:balance?.drag,side:balance?.side,
      roll:balance?.moment?.x,pitch:balance?.moment?.y,yaw:balance?.moment?.z};
  }

  function conditions(run){
    return {speedMps:run.speed,alphaDeg:run.angle,rhoKgM3:run.rho,betaDeg:run.beta*deg,
      controlsDeg:Object.fromEntries(Object.keys(controlLimits).map(key=>[key,run.controls[key]*deg]))};
  }

  function validateMeasurement(value,isVortex){
    const date=value?.date;
    const timestamp=typeof date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(date)?Date.parse(date):NaN;
    if(!fieldsOnly(value,["id","date","protocol","confirmed","readings"])||!validId(value.id)||
      !Number.isFinite(timestamp)||new Date(timestamp).toISOString().slice(0,10)!==date||
      typeof value.protocol!=="string"||!value.protocol.trim()||value.protocol.length>180||value.confirmed!==true)
      throw Error("Укажите дату, протокол и подтвердите совпадение условий замера с расчётом.");
    if(!value.readings||typeof value.readings!=="object"||Array.isArray(value.readings))throw Error("Нет результатов замера.");
    const readings=Object.entries(value.readings);
    if(!readings.length||readings.some(([id,row])=>!fieldIds.has(id)||(isVortex&&id==="drag")||!fieldsOnly(row,["value","uncertainty"])||
      !finite(row.value,-1e6,1e6)||(row.uncertainty!==null&&!finite(row.uncertainty,0,1e6))))
      throw Error("Введите хотя бы одно измерение. Неопределённость может быть нулевой или положительной.");
    return value;
  }

  function validateRun(run){
    const isVortex=run?.balanceSolver===vortexMethod;
    if(run?.mode!=="balance"||(!isVortex&&Object.hasOwn(run,"balanceSolver"))||run.measurementMethod!==(isVortex?vortexMethod:method)||!validId(run.id)||
      !finite(run.time,0,8640000000000000)||!finite(run.speed,3,30)||!finite(run.angle,-8,22)||!finite(run.rho,.2,1.4)||
      !finite(run.beta,-15/deg-1e-12,15/deg+1e-12)||!fieldsOnly(run.controls,Object.keys(controlLimits))||
      !Object.entries(controlLimits).every(([key,[min,max]])=>finite(run.controls[key],min/deg-1e-12,max/deg+1e-12))||
      !Array.isArray(run.measurements)||run.measurements.length>40)
      throw Error("Сохраните опыт в режиме «Аэродинамические весы» с допустимыми условиями.");
    const model=V.core.readModel(run.model);
    const estimate=calculated(run.balance);
    const solver=isVortex?V.sectionFlow.vortexBalance:V.sectionFlow.balance;
    const solved=solver(model,run.speed,run.rho,run.angle/deg,run.beta,run.controls);
    if(isVortex){
      if(solved.mode!=="attached")throw Error(solved.description||"Вихревой расчёт для этих условий недоступен.");
      if(!fieldsOnly(run,["mode","model","time","speed","angle","rho","beta","controls","lift","inducedDrag","id",
          "measurementMethod","measurements","balanceSolver","balance","cl","altitude","method"])||
          run.method!==vortexLabel||!fieldsOnly(run.balance,["mode","lift","inducedDrag","side","moment","mass","cg"])||
          run.balance.mode!=="attached"||!fieldsOnly(run.balance.moment,["x","y","z"])||
          run.lift!==run.balance.lift||
          run.inducedDrag!==run.balance.inducedDrag||run.balance.mass!==solved.mass||run.balance.cg!==solved.cg)
        throw Error("В записи вихревых весов неверно указаны результаты расчёта.");
      estimate.drag=run.balance.inducedDrag;
      if(Object.hasOwn(run,"cl")){
        const area=V.core.wingGeometry(model).installedArea+(model.upperWing?.installed?V.core.upperWingGeometry(model).installedArea:0);
        const cl=area?solved.lift/(.5*run.rho*run.speed**2*area):null;
        if(cl===null?run.cl!==null:!Number.isFinite(run.cl)||Math.abs(run.cl-cl)>1e-8*Math.max(1,Math.abs(cl)))
          throw Error("Коэффициент подъёмной силы записи не соответствует условиям расчёта.");
      }
    }
    const reproduced=calculated(solved);
    if(fields.some(({id})=>!Number.isFinite(estimate[id])||!Number.isFinite(reproduced[id])||
        Math.abs(estimate[id]-reproduced[id])>1e-8*Math.max(1,Math.abs(reproduced[id]))))
      throw Error("Силы и моменты записи не соответствуют сохранённой сборке и условиям.");
    const ids=new Set();
    for(const item of run.measurements){
      validateMeasurement(item,isVortex);
      if(ids.has(item.id))throw Error("В опыте есть повторная запись замера.");
      ids.add(item.id);
    }
    return run;
  }

  function seal(run,id=ident()){
    if(run.balanceSolver===vortexMethod){
      const b=run.balance;
      if(b?.mode!=="attached")throw Error(b?.description||"Вихревой расчёт для этих условий недоступен.");
      const balance={mode:b.mode,lift:b.lift,inducedDrag:b.drag,side:b.side,
        moment:{x:b.moment.x,y:b.moment.y,z:b.moment.z},mass:b.mass,cg:b.cg};
      return validateRun({...run,balance,inducedDrag:b.drag,id,method:vortexLabel,measurementMethod:vortexMethod,measurements:[]});
    }
    return validateRun({...run,id,measurementMethod:method,measurements:[]});
  }

  function add(run,input,id=ident()){
    validateRun(run);
    if(run.measurements.length>=40)throw Error("В этом опыте уже 40 замеров. Создайте ещё один опыт при тех же условиях.");
    const item=validateMeasurement({...input,id,protocol:typeof input.protocol==="string"?input.protocol.trim():input.protocol},run.balanceSolver===vortexMethod);
    if(run.measurements.some(other=>other.id===item.id))throw Error("В опыте уже есть этот замер.");
    return {run:{...run,measurements:[...run.measurements,item]},measurement:item};
  }

  function report(run,measurement){
    validateRun(run);
    const observed=run.measurements.find(item=>item.id===measurement?.id);
    if(!observed)throw Error("Замер отсутствует в этом опыте.");
    const estimate=calculated(run.balance), mass=V.core.massProps(run.model);
    const isVortex=run.balanceSolver===vortexMethod;
    const rows=(isVortex?vortexFields:fields).map(field=>{
      if(field===inducedDragField)return {...field,calculated:run.balance.inducedDrag,measured:null,uncertainty:null,delta:null};
      const row=observed.readings[field.id];
      return {...field,calculated:estimate[field.id],measured:row?.value??null,uncertainty:row?.uncertainty??null,
        delta:row?row.value-estimate[field.id]:null};
    });
    return {format:isVortex?"vzlet-tunnel-measurement-v2":format,status:"reported-measurement",acceptance:"not-assessed",limitations:[
      isVortex?"Вихревые весы учитывают взаимодействие несущих поверхностей в присоединённом потоке. Для сопротивления рассчитана только индуктивная составляющая.":"Расчёт учитывает силы отдельных поверхностей. Вклад фюзеляжа и взаимодействие струй в метод не входят.",
      "Условия и происхождение измерений подтверждены при вводе. Оценка физической приёмки требует утверждённых допусков."
    ],run:{id:run.id,method:run.measurementMethod,time:run.time,model:run.model,conditions:conditions(run),
      momentReferenceM:{x:mass.cgX,y:mass.cgY,z:mass.cgZ},momentReferenceFrame:"Оси модели: X от носа к хвосту, Y вправо, Z вверх"},
      measurement:observed,rows};
  }

  function csv(data){
    const c=data.run.conditions,controls=c.controlsDeg,p=data.run.momentReferenceM;
    const columns=["run_id","method","model","run_at","measurement_date","protocol","speed_mps","alpha_deg","rho_kg_m3",
      "beta_deg","flap_deg","aileron_deg","elevator_deg","rudder_deg","cg_x_m","cg_y_m","cg_z_m",
      "quantity","unit","axis","calculated","measured","uncertainty","delta_measured_minus_calculated"];
    const shared=[data.run.id,data.run.method,data.run.model.name,new Date(data.run.time).toISOString(),data.measurement.date,
      data.measurement.protocol,c.speedMps,c.alphaDeg,c.rhoKgM3,c.betaDeg,controls.flap,controls.aileron,controls.elevator,
      controls.rudder,p.x,p.y,p.z];
    const escape=value=>{
      if(value==null)return "";
      if(typeof value==="number")return String(value);
      const safe=/^[\t\r\n]|^\s*[=+@-]/.test(value)?"'"+value:value;
      return '"'+safe.replaceAll('"','""')+'"';
    };
    return [columns.join(","),...data.rows.map(row=>[...shared,row.id,row.unit,row.axis,row.calculated,row.measured,row.uncertainty,row.delta]
      .map(escape).join(","))].join("\r\n")+"\r\n";
  }

  V.tunnelMeasurements={method,vortexMethod,fields,measurableFields,projectId,flagged,conditions,seal,validateRun,add,report,csv};
})(globalThis);
