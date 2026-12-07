const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {loadModules,SRC} = require('./load.cjs');

function setup(data={}) {
  const {VZ}=loadModules(['app-planform','app-part-geometry','app-core','app-physics','app-uch-dere-physics',
    'app-airflow-volume','app-section-flow','app-tunnel-measurements','app-tunnel-comparison']);
  const entries=new Map(Object.entries(data));
  let quotaKey;
  const localStorage={
    get length(){return entries.size;},
    key:index=>[...entries.keys()][index]??null,
    getItem: key=>entries.get(key)??null,
    setItem: (key,value)=>{
      if(key===quotaKey)throw new Error('quota');
      entries.set(key,value);
    },
    removeItem: key=>entries.delete(key)
  };
  const context=vm.createContext({VZ,localStorage,atob});
  for(const module of ['app-curriculum','app-workshop-measurements','app-project-packet']){
    vm.runInContext(fs.readFileSync(path.join(SRC,module+'.js'),'utf8'),context);
  }
  return {VZ,entries,disableWrite:key=>{quotaKey=key;}};
}

const modelKey='vzlet_lab_v2', AKey='vzlet_lab_baseline', journalKey='vzlet_experiments';
function fixture(VZ) {
  const first={...VZ.core.defaultModel(),name:'Самолёт A'};
  const second={...first,name:'Самолёт B',wing:{...first.wing,span:1.3}};
  const run={mode:'airplane',model:first,angle:7,speed:17,rho:1.17,lift:3.2,time:86400000};
  return {state:{model:second,versions:[],level:2,grade:8},run};
}

test('a drawing packet restores B, the recorded A and conditions while leaving class data local',()=>{
  const source=setup(),{state,run}=fixture(source.VZ);
  source.VZ.projectPacket.writeExperiment(run,[run]);
  const packet=source.VZ.projectPacket.snapshot(state);
  const target=setup({'vzlet.edu.v1.class.42':'keep this class'});
  target.VZ.projectPacket.restore(JSON.parse(JSON.stringify(packet)));
  assert.equal(JSON.parse(target.entries.get(modelKey)).model.wing.span,1.3);
  assert.equal(JSON.parse(target.entries.get(AKey)).model.name,'Самолёт A');
  assert.deepEqual(JSON.parse(target.entries.get(AKey)).conditions,{angle:7,speed:17,rho:1.17});
  assert.equal(JSON.parse(target.entries.get(journalKey))[0].lift,3.2);
  assert.equal(target.entries.get('vzlet.edu.v1.class.42'),'keep this class');
});

test('mixed balance methods and a signed induced load survive packet transfer, refit and report export',()=>{
  const source=setup(),{VZ}=source,{state}=fixture(VZ);
  const api=VZ.tunnelMeasurements,AB=VZ.tunnelComparison,packet=VZ.projectPacket;
  const model=state.model=VZ.core.defaultModel(),rad=VZ.core.U.D2R;
  model.tail.installed=false;
  model.wing.incidence=.1;
  model.wing.mountZ=.02;
  const base={mode:'balance',time:86400000,model,speed:10,rho:1.225,angle:-.1/rad,beta:0,
    controls:{flap:0,aileron:0,elevator:0,rudder:0}};
  const makeRun=(solver,id,options={})=>{
    const balance=solver(model,base.speed,base.rho,base.angle*rad,base.beta,base.controls);
    return api.seal({...base,...options,balance,lift:balance.lift},id);
  };
  const old=makeRun(VZ.sectionFlow.balance,'old'),fresh=makeRun(VZ.sectionFlow.vortexBalance,'new',{balanceSolver:api.vortexMethod});
  const measurement={date:'2026-11-30',protocol:'Стенд 2',confirmed:true,readings:{lift:{value:100,uncertainty:null}}};
  const legacy=api.add(old,{...measurement,readings:{drag:{value:.2,uncertainty:.01}}},'old-row').run;
  const modern=api.add(fresh,measurement,'new-row').run;
  assert.equal(Object.hasOwn(legacy,'balanceSolver'),false);
  assert.ok(modern.inducedDrag<0);
  assert.equal(modern.balance.inducedDrag,modern.inducedDrag);
  for(const id of ['drag','inducedDrag']){
    assert.throws(()=>api.add(fresh,{...measurement,readings:{[id]:{value:.2,uncertainty:null}}},'invalid-drag'));
  }
  assert.equal(api.flagged({mode:'span',inducedDrag:.001}),false);
  const b={...model,name:'Сборка B',ballast:{mass:.02,x:.3}};
  const oldAB={...AB.compare('balance',base,model,b),id:'ab-old',time:86400001};
  const newAB={...AB.compare('balance',modern,model,b),id:'ab-new',time:86400002};
  assert.equal(oldAB.format,'vzlet-tunnel-ab-v1');
  assert.equal(newAB.format,'vzlet-tunnel-ab-v2');
  assert.equal(newAB.method,modern.measurementMethod);
  assert.equal(newAB.rows.find(row=>row.id==='inducedDrag').a,modern.inducedDrag);
  assert.ok(newAB.rows.find(row=>row.id==='cdi').a<0);
  assert.ok(!newAB.rows.some(row=>['drag','cd'].includes(row.id)));
  assert.match(AB.csv(newAB),/"inducedDrag"/);
  packet.writeExperiment(modern,[legacy,modern]);
  packet.pinBaseline(modern);
  packet.writeComparison(oldAB,model);
  packet.writeComparison(newAB,model);
  const exported=packet.snapshot(state),destination=setup(),restored=destination.VZ.projectPacket;
  restored.restore(JSON.parse(JSON.stringify(exported)));
  assert.equal(destination.entries.get(journalKey),JSON.stringify([legacy,modern,oldAB,newAB]));
  assert.deepEqual(JSON.parse(destination.entries.get(AKey)).conditions,{mode:'balance',...newAB.conditions});
  const reloaded=JSON.parse(destination.entries.get(journalKey));
  const [oldReport,newReport]=reloaded.slice(0,2).map(run=>destination.VZ.tunnelMeasurements.report(run,run.measurements[0]));
  assert.equal(oldReport.format,'vzlet-tunnel-measurement-v1');
  assert.equal(oldReport.rows.find(row=>row.id==='drag').measured,.2);
  assert.equal(newReport.format,'vzlet-tunnel-measurement-v2');
  assert.equal(newReport.rows.find(row=>row.id==='lift').delta,100-modern.lift);
  const induced=newReport.rows.find(row=>row.id==='inducedDrag');
  assert.deepEqual([induced.calculated,induced.measured,induced.uncertainty,induced.delta],[modern.inducedDrag,null,null,null]);
  assert.match(api.csv(newReport),/"inducedDrag","Н","[^"]+",-[^,\r\n]+,,,\r\n/);
  assert.ok(!newReport.rows.some(row=>row.id==='drag'));
  const before=new Map(destination.entries);
  for(const corrupt of [
    rows=>{rows[1].measurementMethod=api.method;},rows=>{delete rows[1].balanceSolver;},
    rows=>{rows[1].balance.inducedDrag*=-1;rows[1].inducedDrag*=-1;},
    rows=>{rows[1].measurements[0].readings.drag={value:.1,uncertainty:null};},
    rows=>{rows[3].method=api.method;},rows=>{rows[3].format=oldAB.format;},
    rows=>{rows[3].conditions.controls.unsupported=1;},rows=>{rows[3].rows.find(row=>row.id==='cdi').a*=-1;}
  ]){
    const rows=structuredClone(reloaded);corrupt(rows);
    assert.throws(()=>restored.restore({...exported,entries:{...exported.entries,[journalKey]:JSON.stringify(rows)}}));
    assert.deepEqual(destination.entries,before);
  }
  const pinned=JSON.parse(destination.entries.get(AKey));
  pinned.conditions.controls.flap=2;
  assert.throws(()=>restored.restore({...exported,entries:{...exported.entries,[AKey]:JSON.stringify(pinned)}}));
  assert.deepEqual(destination.entries,before);
  pinned.conditions.controls.flap=0;
  pinned.conditions.angle=22;
  assert.throws(()=>restored.restore({...exported,entries:{...exported.entries,[AKey]:JSON.stringify(pinned)}}));
  assert.deepEqual(destination.entries,before);
  const stalled=structuredClone(model);
  stalled.upperWing.installed=true;stalled.upperWing.incidence=.45;
  assert.throws(()=>AB.compare('balance',modern,stalled,b),/Самолёт A/);
  assert.throws(()=>AB.compare('balance',modern,b,stalled),/Самолёт B/);
  const refusal=VZ.sectionFlow.vortexBalance(stalled,base.speed,base.rho,base.angle*rad,base.beta,base.controls);
  assert.notEqual(refusal.mode,'attached');
  assert.throws(()=>api.seal({...modern,model:stalled,balance:refusal},'failed'));
  assert.throws(()=>packet.pinBaseline({...modern,model:stalled,balance:refusal}));
});

test('a saved balance comparison keeps two assemblies, common conditions and their matching flights',()=>{
  const source=setup(),{VZ}=source,{state,run}=fixture(VZ), AB=VZ.tunnelComparison;
  const a={...run.model,eduProjectId:'club-a',ballast:{mass:.05,x:.15}};
  const b={...a,name:'=Самолёт B',ballast:{...a.ballast,x:.31}};
  state.model={...b,wing:{...b.wing,span:1.25}};
  const conditions={angle:7,speed:17,rho:1.17,beta:-.035,controls:{flap:.05,aileron:.03,elevator:-.02,rudder:0}};
  const record={...AB.compare('balance',conditions,a,b),id:'ab-check',time:86400000};
  const row=id=>record.rows.find(row=>row.id===id);
  assert.equal(row('lift').delta,0);
  assert.equal(row('cd').delta,0);
  assert.notEqual(row('cg').delta,0);
  assert.notEqual(row('pitch').delta,0);
  assert.match(AB.csv(record),/"'=Самолёт B"/);
  assert.throws(()=>AB.compare('balance',conditions,a,{...b,eduProjectId:'another'}),/одного проекта/);
  VZ.projectPacket.writeComparison(record,state.model);
  VZ.projectPacket.writeComparison(record,state.model);
  const p=VZ.uchDerePhysics,ground=p.terrain(require('./fixtures/synthetic-heightfield.cjs'));
  const records=[];
  p.comparison(a,b,ground,{speed:0,bearing:0,gust:0},15,r=>records.push(r));
  const key='vzlet_lab_uch_dere_last_recordings';
  source.entries.set(key,JSON.stringify(records));
  const packet=VZ.projectPacket.snapshot(state);
  const serialized=JSON.parse(JSON.stringify(packet));
  const destination=setup();
  destination.VZ.projectPacket.restore(serialized);
  assert.equal(destination.entries.get(journalKey),JSON.stringify([record]));
  assert.equal(destination.entries.get(key),source.entries.get(key));
  const changed=JSON.parse(serialized.entries[journalKey]);changed[0].rows.find(row=>row.id==='pitch').b+=.01;
  const before=new Map(destination.entries);
  assert.throws(()=>destination.VZ.projectPacket.restore({...serialized,entries:{...serialized.entries,[journalKey]:JSON.stringify(changed)}}),/не соответствуют/);
  assert.deepEqual(destination.entries,before);
});

test('portable experiments reject explicitly foreign variants and baselines while older untagged variants can open',()=>{
  const source=setup(),{state,run}=fixture(source.VZ);
  state.model.eduProjectId='current-project';
  run.model.eduProjectId='current-project';
  const other={...run.model,eduProjectId:'another-project'};
  state.versions=[{label:'A',model:run.model},{label:'Other',model:other}];
  source.VZ.projectPacket.writeExperiment(run,[run]);
  const packet=source.VZ.projectPacket.snapshot(state);
  const own=JSON.parse(packet.entries[modelKey]),baseline=JSON.parse(packet.entries[AKey]);
  assert.deepEqual(own.versions.map(row=>row.label),['A']);
  assert.equal(state.versions.length,2);
  const target=setup(), before=new Map(target.entries);
  for(const entry of [{[modelKey]:JSON.stringify({...own,versions:[{label:'Other',model:other}]})},
    {[AKey]:JSON.stringify({...baseline,model:other})}]){
    assert.throws(()=>target.VZ.projectPacket.restore({...packet,entries:{...packet.entries,...entry}}),/другого проекта/);
    assert.deepEqual(target.entries,before);
  }
  delete other.eduProjectId;
  target.VZ.projectPacket.restore({...packet,entries:{...packet.entries,
    [modelKey]:JSON.stringify({...own,versions:[{label:'Legacy',model:other}]})}});
  assert.equal(JSON.parse(target.entries.get(modelKey)).versions[0].label,'Legacy');
});

test('physical balance runs retain their own project identity and protect existing records on restore',()=>{
  const source=setup(),{VZ}=source;
  const model={...VZ.core.defaultModel(),name:'Одинаковое название',eduProjectId:'club-a'};
  const foreign={...model,eduProjectId:'club-b'};
  function runFor(active,id){
    const speed=12,rho=1.2,angle=4,beta=0,controls={flap:0,aileron:0,elevator:0,rudder:0};
    const balance=VZ.sectionFlow.balance(active,speed,rho,angle*Math.PI/180,beta,controls);
    return VZ.tunnelMeasurements.seal({mode:'balance',time:86400000,model:active,speed,rho,angle,beta,controls,balance,lift:balance.lift},id);
  }
  const first=runFor(model,'balance-a'), second=runFor(foreign,'balance-b');
  source.VZ.projectPacket.writeExperiment(second,[first,second]);
  const readings={protocol:'Весы. Серия 17',date:'2026-11-30',confirmed:true,readings:{lift:{value:1.45,uncertainty:.05}}};
  const before=source.entries.get(journalKey);
  assert.throws(()=>source.VZ.projectPacket.addTunnelMeasurement(second.id,readings,model,'sample-a'),/этого проекта/);
  source.disableWrite(journalKey);
  assert.throws(()=>source.VZ.projectPacket.addTunnelMeasurement(first.id,readings,model,'sample-a'),/Прежние данные сохранены/);
  assert.equal(source.entries.get(journalKey),before);
  source.disableWrite(undefined);
  source.VZ.projectPacket.addTunnelMeasurement(first.id,readings,model,'sample-a');
  const packet=source.VZ.projectPacket.snapshot({model,versions:[],level:3,grade:9});
  assert.deepEqual(JSON.parse(packet.entries[journalKey]).map(run=>run.id),['balance-a']);
  const destination=setup({[journalKey]:JSON.stringify([second])});
  destination.VZ.projectPacket.restore(packet);
  const restored=destination.entries.get(journalKey);
  assert.deepEqual(JSON.parse(restored).map(run=>run.id),['balance-b','balance-a']);
  destination.VZ.projectPacket.restore(packet);
  assert.equal(destination.entries.get(journalKey),restored);
  const wrong={...packet,entries:{...packet.entries,[journalKey]:JSON.stringify([second])}};
  assert.throws(()=>destination.VZ.projectPacket.restore(wrong),/другого проекта/);
  const tampered=JSON.parse(packet.entries[journalKey]);tampered[0].angle=0;
  assert.throws(()=>destination.VZ.projectPacket.validate({...packet,entries:{...packet.entries,[journalKey]:JSON.stringify(tampered)}}),/Силы и моменты/);
});

test('measurements transfer only for the current project, with additive, conflict-safe and atomic import',()=>{
  const key=id=>'vzlet.edu.v1.partMeasurement.'+id;
  const source=setup(),{state}=fixture(source.VZ);
  state.model.eduProjectId='project-one';
  const sample={id:'sample-one',project:'project-one',date:'2026-11-30T11:00:00.000Z',
    partId:'rib-one',partName:'Нервюра',sizeMm:[30,40,3],massG:3.1,material:'PLA',note:'',
    printer:'',slicer:'',profile:'',fit:'untested',reference:{partKey:'test-key',sizeMm:[30,40,3],
      massG:3,material:'pla',modelKey:'0123456789abcdef'}};
  const foreign={...sample,id:'sample-two',project:'project-two'};
  source.VZ.edu.write('partMeasurement',sample);
  source.VZ.edu.write('partMeasurement',foreign);
  const packet=JSON.parse(JSON.stringify(source.VZ.projectPacket.snapshot(state)));
  assert.deepEqual(packet.partMeasurements,[sample]);
  const target=setup({[key(foreign.id)]:JSON.stringify(foreign)});
  const before=new Map(target.entries);
  for(const invalid of [[foreign],[sample,sample],[{...sample,image:'data:text/plain,garbage'}]]){
    assert.throws(()=>target.VZ.projectPacket.restore({...packet,partMeasurements:invalid}));
    assert.deepEqual(target.entries,before);
  }
  target.disableWrite(key(sample.id));
  assert.throws(()=>target.VZ.projectPacket.restore(packet),/Прежние данные сохранены/);
  assert.deepEqual(target.entries,before);
  target.disableWrite(undefined);
  target.VZ.projectPacket.restore(packet);
  target.entries.set(key(sample.id),JSON.stringify(Object.fromEntries(Object.entries(sample).reverse()),null,2));
  target.VZ.projectPacket.restore(packet);
  assert.deepEqual(JSON.parse(target.entries.get(key(sample.id))),sample);
  assert.deepEqual(JSON.parse(target.entries.get(key(foreign.id))),foreign);
  const imported=new Map(target.entries);
  assert.throws(()=>target.VZ.projectPacket.restore({...packet,partMeasurements:[{...sample,massG:3.2}]}),/идентификатором/);
  assert.deepEqual(target.entries,imported);
});

test('invalid and interrupted imports preserve the previous project and comparison',()=>{
  const a=setup(),{state,run}=fixture(a.VZ);
  a.VZ.projectPacket.writeExperiment(run,[run]);
  const incoming=a.VZ.projectPacket.snapshot(state);
  const oldModel=JSON.stringify({...state,model:{...state.model,name:'Работа ученика'}});
  const target=setup({[modelKey]:oldModel,[AKey]:'previous baseline',[journalKey]:'previous journal'});
  const invalid={...incoming,entries:{...incoming.entries,[AKey]:JSON.stringify({...run,conditions:{...run,rho:-1}})}};
  assert.throws(()=>target.VZ.projectPacket.restore(invalid),/условия опыта/);
  assert.equal(target.entries.get(modelKey),oldModel);
  target.disableWrite(AKey);
  assert.throws(()=>target.VZ.projectPacket.restore(incoming),/Прежние данные сохранены/);
  assert.equal(target.entries.get(modelKey),oldModel);
  assert.equal(target.entries.get(AKey),'previous baseline');
  assert.equal(target.entries.get(journalKey),'previous journal');
});

test('workshop journal validates ownership, inputs and image type, merges idempotently and rolls back late failures',()=>{
  const source=setup(),{state}=fixture(source.VZ),pid='project-one';
  state.model.eduProjectId=pid;
  const common={project:pid,date:'2026-11-30T11:00:00Z'};
  const measure={...common,id:'m1',span:1200,mass:85,note:'test',reference:{span:1201,mass:87,name:'A'}};
  const note={...common,id:'n1',text:'test'};
  const trial={...common,id:'t1',model:state.model,alt:5,speed:10,dist:14,time:2,note:'test',
    prediction:{dist:15,time:2,landed:true}};
  const stages={id:pid,done:[0,2]};
  for(const [type,row] of Object.entries({measurement:measure,trial,log:note,stages})){
    source.VZ.edu.write(type,row);
    source.VZ.edu.write(type,{...row,id:'other-project',project:'other-project'});
  }
  const packet=JSON.parse(JSON.stringify(source.VZ.projectPacket.snapshot(state)));
  const expected={measurement:[measure],trial:[trial],log:[note],stages:[stages]};
  assert.deepEqual(packet.workshop,expected);
  const target=setup({'vzlet.edu.v1.stages.other-project':'{"id":"other-project","done":[4]}'});
  const initial=new Map(target.entries);
  for(const patch of [{measurement:[{...measure,mass:50001}]},{measurement:[{...measure,project:'other-project'}]},
    {measurement:[{...measure,image:'https://example.invalid/tracker'}]},
    {trial:[{...trial,modelKey:'abc'}]},{trial:[{...trial,modelKey:'1111111111111111'}]},
    {trial:[{...trial,model:{...trial.model,eduProjectId:'other-project'}}]},
    {trial:[{...trial,speed:0}]},{trial:[{...trial,prediction:{dist:1,time:null,landed:true}}]},
    {photo:[{...common,id:'p1',image:'data:image/jpeg;base64,cGxhaW4=',caption:'x'}]},
    {photo:[{...common,id:'p1',image:'data:image/png;base64,iVBORw0K',caption:'x'}]},
    {photo:[{...common,id:'p1',image:'data:image/jpeg;base64,/9j/'+('A'.repeat(2*1024*1024)),caption:'x'}]},
    {log:[note,note]},{log:[{...note,text:'x'.repeat(1201)}]},
    {stages:[{id:pid,done:[4,4]}]},{stages:[{id:'other-project',done:[]}]},{class:[]}]){
    assert.throws(()=>target.VZ.projectPacket.restore({...packet,workshop:{...expected,...patch}}));
    assert.deepEqual(target.entries,initial);
  }
  target.disableWrite('vzlet.edu.v1.stages.'+pid);
  assert.throws(()=>target.VZ.projectPacket.restore(packet),/Прежние данные сохранены/);
  assert.deepEqual(target.entries,initial);
  target.disableWrite(undefined);
  target.VZ.projectPacket.restore(packet);
  const before=new Map(target.entries);
  target.VZ.projectPacket.restore(packet);
  assert.deepEqual(target.entries,before);
  assert.throws(()=>target.VZ.projectPacket.restore({...packet,workshop:{stages:[{id:pid,done:[3]}]}}),/идентификатором/);
  assert.deepEqual(target.entries,before);
  delete packet.workshop;
  target.VZ.projectPacket.restore(packet);
  assert.deepEqual(target.entries,before);
});

test('project flights survive transfer and reproduce exactly, while another assembly with the same name stays local',()=>{
  const source=setup(), {state,run}=fixture(source.VZ);
  const p=source.VZ.uchDerePhysics, ground=p.terrain(require('./fixtures/synthetic-heightfield.cjs'));
  const flightKey='vzlet_lab_uch_dere_last_recordings';
  const variant=structuredClone(state.model);
  variant.wing.span*=.9;
  state.versions.push({model:variant,label:'Вариант'});
  const foreign=structuredClone(variant);
  foreign.tail.hSpan*=.8;
  const records=[state.model,variant,run.model,foreign].map(model=>{
    const config={start:'air',altitude:18,speed:10,limit:null};
    const flight=p.createRun(model,ground,config.start,config.altitude,config.speed);
    const recording=p.startRecording(flight,config);
    p.recordStep(recording,flight,p.neutral,p.courseWeather);
    p.finishRecording(recording,flight);
    return recording;
  });
  source.VZ.projectPacket.writeExperiment(run,[run]);
  source.entries.set(flightKey,JSON.stringify(records));
  const packet=source.VZ.projectPacket.snapshot(state);
  const target=setup(), restore=target.VZ.projectPacket.restore;
  restore(packet);
  const reopened=JSON.parse(target.entries.get(flightKey));
  assert.equal(JSON.stringify(reopened),JSON.stringify(records.slice(0,3)));
  assert.ok(reopened.every(r=>p.recalculate(r,ground)));
  const before=new Map(target.entries);
  for(const invalid of [records,[{...records[0],ticks:8}]]){
    assert.throws(()=>restore({...packet,entries:{...packet.entries,[flightKey]:JSON.stringify(invalid)}}));
    assert.deepEqual(target.entries,before);
  }
  delete packet.entries[flightKey];
  restore(packet);
  assert.equal(target.entries.has(flightKey),false);
  target.disableWrite(flightKey);
  const emptyBefore=new Map(target.entries);
  const different={...state,grade:7};
  const changed=source.VZ.projectPacket.snapshot(different);
  assert.throws(()=>restore(changed),/Прежние данные сохранены/);
  assert.deepEqual(target.entries,emptyBefore);
});
