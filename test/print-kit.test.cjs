const {test}=require('node:test');
const assert=require('node:assert/strict');
const {webcrypto,createHash}=require('node:crypto');
const {loadModules}=require('./load.cjs');

function fixture(){
  const {VZ,sandbox}=loadModules(['app-planform','app-part-geometry','app-core','app-curriculum',
    'app-workshop-measurements','app-print-mesh','app-cad-bridge','app-print-kit']);
  sandbox.crypto=webcrypto;
  const model=VZ.core.defaultModel(),zero={x:0,y:0,z:0};
  const part={id:'holder',type:'box',name:'Держатель',material:'plastic',color:'#889977',
    size:{x:.04,y:.02,z:.01},position:zero,rotation:zero,mass:null};
  model.eduProjectId='project-1';
  model.parts=[part];
  return {VZ,sandbox,model,part,kit:VZ.printKit};
}
for(const format of ['stl','3mf'])test('portable '+format+' preserves the exact printable file and original revision',async()=>{
  const {kit,model,part,VZ}=fixture();
  const source=VZ.cadBridge.partPrintBytes(part,format);
  const pending=kit.create(model,part,format);
  part.name='Переименована';
  const {receipt,bytes}=await pending;
  assert.equal(receipt.partName,'Держатель');
  assert.equal(receipt.specimen.sha256,createHash('sha256').update(source).digest('hex'));
  assert.deepEqual(await kit.read(new Blob([bytes])),receipt);
  part.position={x:.3,y:.2,z:.1};
  part.mass=.05;
  assert.deepEqual(await kit.checkCurrent(model,receipt),receipt);
  await assert.rejects(kit.checkCurrent({...model,eduProjectId:'other'},receipt),/проект/);
  part.material='foam';
  await assert.rejects(kit.checkCurrent(model,receipt),/Материал/);
  part.material='plastic';
  part.size.x+=.001;
  await assert.rejects(kit.checkCurrent(model,receipt),/Форма/);
});
test('rejects corrupted CRC, directory, altered payload with recomputed CRC, path, oversized and aborted reads',async()=>{
  const {kit,model,part,VZ,sandbox}=fixture();
  const {receipt,bytes}=await kit.create(model,part,'stl');
  for(const index of [50,bytes.length-1]){
    const altered=bytes.slice();altered[index]^=1;
    await assert.rejects(kit.read(new Blob([altered])),/архив/);
  }
  const source=VZ.cadBridge.partPrintBytes(part,'stl');
  source[0]^=1;
  for(const [name,pattern] of [[receipt.specimen.name,/SHA-256/],['../model.stl',/архив/]]){
    const zip=VZ.zipStore([['passport.json',JSON.stringify(receipt)],[name,source]]);
    await assert.rejects(kit.read(new Blob([zip])),pattern);
  }
  await assert.rejects(kit.read({size:1e9}),/Размер/);
  await assert.rejects(kit.read(new Blob([bytes]),AbortSignal.abort()),{name:'AbortError'});
  delete sandbox.crypto;
  await assert.rejects(kit.read(new Blob([bytes])),/SHA-256 недоступен/);
});
