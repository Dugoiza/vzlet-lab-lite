const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadModules}=require('./load.cjs');

function fixture(){
  const {VZ}=loadModules(['app-planform','app-part-geometry','app-core','app-curriculum','app-workshop-measurements']);
  const model=VZ.core.defaultModel();
  model.eduProjectId='project-1';
  const zero={x:0,y:0,z:0};
  const parent={id:'parent',type:'box',name:'Опора',material:'plastic',color:'#889977',
    size:{x:.04,y:.02,z:.01},position:{x:.40,y:.10,z:.02},rotation:{...zero,z:Math.PI/2},mass:.020};
  const part={...parent,id:'holder',name:'Держатель',mass:null,position:zero,rotation:zero,
    joint:{parentId:parent.id,offset:{x:.03,y:.015,z:0},rotation:zero}};
  model.parts=[parent,part];
  const module=VZ.workshopMeasurements;
  const record={id:'measurement-1',project:model.eduProjectId,date:'2026-11-30T16:00:00Z',
    partId:part.id,partName:part.name,sizeMm:[39.85,20,10.08],massG:23.25,material:'PLA',
    printer:'Тестовый принтер',slicer:'Тестовый слайсер',profile:'0,2 мм',fit:'tight',note:'',
    reference:module.partReference(part,model)};
  return {VZ,model,module,record};
}

test('measured mass updates the real mass moments of a joint-mounted part in SI',()=>{
  const {model,module,record}=fixture();
  const source=JSON.stringify(model);
  const result=module.preview(model,record);
  const delta=(record.massG-record.reference.massG)/1000;
  const partX=.4-.015;
  const knownX=(result.before.total*result.before.cgX+delta*partX)/(result.before.total+delta);
  assert.ok(Math.abs(result.after.total-result.before.total-delta)<1e-12);
  assert.ok(Math.abs(result.after.cgX-knownX)<1e-12);
  assert.equal(JSON.stringify(model),source);
  assert.equal(result.next.parts[1].mass,.02325);
  assert.deepEqual(result.next.parts[1].size,model.parts[1].size);
});

test('provenance survives serialization and rejects a changed outline or a different project',()=>{
  const {VZ,model,module,record}=fixture();
  const reopened=VZ.core.readModel(JSON.parse(JSON.stringify(model)));
  assert.equal(module.revisionKey(reopened),record.reference.modelKey);
  const other={...reopened,eduProjectId:'other'};
  assert.throws(()=>module.preview(other,record),/другому проекту/);
  reopened.parts[1].size={...reopened.parts[1].size,x:.043};
  assert.throws(()=>module.preview(reopened,record),/Форма или материал/);
  assert.throws(()=>module.validate({...record,massG:NaN}),/недопустимые данные/);
  assert.throws(()=>module.validate({...record,image:'data:image/svg+xml;base64,AA=='}),/недопустимые данные/);
});

test('editing an adopted part invalidates the evidence stamp and applied status',()=>{
  const {VZ,model,module,record}=fixture();
  const {next}=module.preview(model,record);
  next.workshopRevision={id:'revision-2',label:'По замеру',measurementId:record.id,designKey:module.revisionKey(next)};
  const loaded=VZ.core.readModel(JSON.parse(JSON.stringify(next)));
  assert.equal(module.revision(loaded)?.id,'revision-2');
  assert.equal(module.applied(loaded,record),true);
  loaded.parts[1]={...loaded.parts[1],mass:.011};
  assert.equal(module.revision(loaded),null);
  assert.equal(module.applied(loaded,record),false);
  loaded.parts.pop();
  assert.equal(module.applied(loaded,record),false);
});
