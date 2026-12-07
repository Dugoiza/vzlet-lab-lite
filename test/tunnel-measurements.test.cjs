const {test} = require('node:test');
const assert = require('node:assert/strict');
const {loadModules} = require('./load.cjs');

function setup(){
  const {VZ} = loadModules(['app-planform','app-part-geometry','app-core','app-physics','app-section-flow','app-tunnel-measurements']);
  const model=VZ.core.defaultModel(), rad=n=>n*Math.PI/180;
  const conditions={speed:14,angle:6.5,rho:1.18,beta:rad(-4),controls:{flap:rad(5),aileron:rad(3),elevator:rad(-2),rudder:rad(4)}};
  const balance=VZ.sectionFlow.balance(model,conditions.speed,conditions.rho,rad(conditions.angle),conditions.beta,conditions.controls);
  const run=VZ.tunnelMeasurements.seal({mode:'balance',model,time:86400000,...conditions,balance,lift:balance.lift},'calculation-one');
  return {api:VZ.tunnelMeasurements,run};
}

const readings={lift:{value:0,uncertainty:.15},pitch:{value:-.38,uncertainty:null}};
const input={date:'2026-11-30',protocol:'=Опыт пользователя, серия 7',confirmed:true,readings};

test('comparison keeps the frozen mixed axes, signed values and explicitly missing channels',()=>{
  const {api,run}=setup(), saved=api.add(run,input,'sample-one');
  const report=api.report(saved.run,saved.measurement);
  assert.equal(run.measurements.length,0);
  assert.equal(report.acceptance,'not-assessed');
  assert.equal(report.run.conditions.speedMps,14);
  assert.equal(report.run.conditions.alphaDeg,6.5);
  assert.ok(Math.abs(report.run.conditions.betaDeg+4)<1e-10);
  assert.ok(Math.abs(report.run.conditions.controlsDeg.elevator+2)<1e-10);
  const lift=report.rows.find(row=>row.id==='lift'), pitch=report.rows.find(row=>row.id==='pitch'), drag=report.rows.find(row=>row.id==='drag');
  assert.equal(lift.measured,0);
  assert.equal(lift.delta,-run.balance.lift);
  assert.equal(lift.uncertainty,.15);
  assert.equal(pitch.unit,'Н·м');
  assert.equal(pitch.delta,input.readings.pitch.value-run.balance.moment.y);
  assert.equal(pitch.uncertainty,null);
  assert.equal(drag.measured,null);
  assert.equal(drag.delta,null);
  assert.match(api.csv(report),/"'=Опыт пользователя, серия 7"/);
  assert.match(api.csv(report),/"lift","Н","[^"]+",[^,]+,0,0.15,/);
});

test('method precision rejects a changed estimate and incomplete or impossible measurement input',()=>{
  const {api,run}=setup();
  const altered=structuredClone(run);
  altered.balance.moment.y*=-1;
  assert.throws(()=>api.validateRun(altered),/Силы и моменты/);
  for(const changes of [{confirmed:false},{date:'2026-02-31'},{readings:{}},
    {readings:{side:{value:-2,uncertainty:-.1}}},{readings:{lift:{uncertainty:3}}},{readings:{forceX:{value:2,uncertainty:null}}}])
    assert.throws(()=>api.add(run,{...input,...changes},'sample-one'));
  assert.throws(()=>api.validateRun({...run,measurementMethod:'unversioned'}),/с допустимыми условиями/);
  const saved=api.add(run,input,'sample-1');
  assert.throws(()=>api.add(saved.run,input,'sample-1'),/уже есть этот замер/);
});
