const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadModules } = require('./load.cjs');

const { VZ } = loadModules(['app-planform','app-equipment-passports','app-part-geometry','app-drive-passports','app-core','app-physics','app-render3d']);
const { core: C, equipmentPassports: E, partGeometry: G, drivePassports: D, render3d: R } = VZ;
const batteryId = 'tattu-850-3s-xt30-v1';
const escId = 'skywalker-30a-v2-mini-v1';
const servoId = 'hitec-hs55-v1';
const receiverId = 'flysky-fs-ia6b-v1';
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-10, `${a} ≠ ${b}`);

test('a passport pack replaces the estimate at its actual installed position even on a manual drive',()=>{
  const model=C.defaultModel();model.prop.installed=true;
  const original=C.massProps(model);
  const stock=G.preset('battery',model,'legacy-battery');
  const battery=G.preset(batteryId,model,'passport-battery');
  model.parts=[stock];
  near(C.massProps(model).total-original.total,.032);
  model.parts=[battery];
  const revised=C.massProps(C.readModel(JSON.parse(JSON.stringify(model))));
  near(revised.total-original.total,.076-model.prop.batteryMass);
  near(revised.total*revised.cgX-original.total*original.cgX,.076*battery.position.x-model.prop.batteryMass*model.prop.x);
  model.prop.passportId='tmotor-at2308-1450-apc86-v1';
  const powered=C.massProps(model);
  assert.equal(D.hasBattery(model),true);
  assert.equal(powered.parts.find(row=>row.id==='prop-battery-estimate').m,0);
  model.parts=[];
  near(C.massProps(model).total-powered.total,model.prop.batteryMass-.076);
  assert.throws(()=>C.readModel({...model,parts:[{...battery,size:{...battery.size,y:.034}}]}),/Габариты паспортной/);
});

test('documented equipment margins and current or PWM deficits remain distinguishable',()=>{
  const model=C.defaultModel();Object.assign(model.prop,{installed:true,passportId:'tmotor-at2308-1450-apc86-v1'});
  model.parts=[batteryId,escId,receiverId,servoId].map((id,i)=>G.preset(id,model,'part-'+i));
  const report=E.inspect(model);
  assert.ok(report.some(row=>row.level==='ok'&&/3S.*2–4S/.test(row.text)));
  assert.ok(report.some(row=>row.level==='ok'&&/19,07.*30/.test(row.text)));
  assert.ok(report.some(row=>row.level==='review'&&/0,45.*приёмника/.test(row.text)));
  assert.ok(report.some(row=>row.level==='review'&&/XT30.*нет силового разъёма/.test(row.text)));
  for(let i=0;i<6;i++)model.parts.push(G.preset(servoId,model,'other-'+i,.6+i*.045));
  assert.ok(E.inspect(model).some(row=>row.level==='error'&&/3,15/.test(row.text)));
  assert.ok(E.inspect(model).some(row=>row.level==='error'&&/PWM/.test(row.text)));
  model.parts.push(G.preset('battery',model,'old-pack'));
  assert.ok(E.inspect(model).some(row=>row.level==='review'&&/один паспортный аккумулятор/.test(row.text)));
  model.parts.push(G.preset('electric-drive',model,'drive-with-power'));
  assert.ok(E.inspect(model).some(row=>row.level==='review'&&/электромотор с питанием и отдельный аккумулятор/.test(row.text)));
});

test('PWM counts manual throttle and can diagnose a receiver without a regulator',()=>{
  const model=C.defaultModel();
  model.prop.installed=false;
  model.parts=[G.preset(receiverId,model,'rx')];
  const servo=i=>G.preset(servoId,model,`servo-${i}`,.55+i*.05);
  const conflict=()=>E.inspect(model).find(row=>row.level==='error'&&/PWM/.test(row.text));
  model.parts.push(...Array.from({length:6},(_,i)=>servo(i)));
  assert.equal(conflict(),undefined);
  model.prop.installed=true;
  model.parts.push(G.preset(escId,model,'esc'));
  assert.match(conflict().text,/7 PWM.*6/);
  model.parts.pop();
  model.prop.installed=false;
  model.parts.push(servo(6));
  assert.match(conflict().text,/7 PWM.*6/);
});

test('placement uses resolved offsets and distinguishes a parent tray from foreign hardware',()=>{
  const model=C.defaultModel();
  Object.assign(model.fuselage,{width:.1,height:.1});
  const pack=G.preset(batteryId,model,'pack'),esc=G.preset(escId,model,'esc');
  const {part:tray}=E.batteryTray(pack,'tray',{gap:1,floor:2,wall:2,rise:6,slotWidth:12,slotHeight:2});
  const move=(part,position)=>({...part,mount:null,position});
  const onPack=move(esc,{...pack.position});
  model.parts=[pack,tray,onPack];
  assert.deepEqual(JSON.parse(JSON.stringify(E.placement(model,'pack'))),[
    {level:'error',kind:'overlap',partIds:['pack','esc']}
  ]);
  model.parts[2]=move(esc,{...pack.position,z:pack.position.z-.014});
  assert.ok(E.placement(model,'esc').some(issue=>issue.kind==='clearance'&&issue.partIds.includes('tray')));
  model.parts[2]={...esc,mount:{...esc.mount,offset:{x:0,y:.2,z:0}}};
  assert.equal(E.placement(model,'esc')[0].kind,'outside');
  model.parts[2]=move(esc,{...esc.position,y:.2});
  assert.equal(E.placement(model,'esc')[0].kind,'outside');
});

test('parallel narrow boxes can share a world AABB and retain a gap after rotation',()=>{
  const size={x:.06,y:.008,z:.008},rotation={x:0,y:0,z:Math.PI/4};
  const box=(x,y)=>G.orientedBox({size,rotation,position:{x,y,z:0}});
  const distance=.01/Math.SQRT2;
  assert.equal(G.boxesOverlap(box(0,0),box(-distance,distance)),false);
  assert.equal(G.boxesOverlap(box(0,0),box(-distance/2,distance/2)),true);
});

test('the tray envelope includes battery tolerances and follows the pack until the parent disappears',()=>{
  const model=C.defaultModel(),pack=G.preset(batteryId,model,'pack-test');
  model.parts.push(pack);
  const settings={gap:1,floor:2,wall:2,rise:6,slotWidth:12,slotHeight:2};
  const {part,operations,openingMm}=E.batteryTray(pack,'tray-test',settings);
  near(openingMm,34);
  near(part.size.x,.065);near(part.size.y,.038);near(part.size.z,.008);
  near(operations[1].tool.sizeM.y,.04);
  model.parts.push(part);
  const pose=G.resolvedPart(part,model);
  near(pose.position.z-.004+.002,pack.position.z-.011);
  assert.equal(R.fitsFuselage(model,G.mesh(pose,true).verts),false);
  const next={...model,fuselage:{...model.fuselage,width:.09,height:.085},parts:[{...pack,mount:null,
    position:{x:.22,y:0,z:0},rotation:{x:0,y:0,z:Math.PI/4}},part]};
  const rotated=G.resolvedPart(part,next);
  near(rotated.position.x,.22);near(rotated.rotation.z,Math.PI/4);
  assert.equal(R.fitsFuselage(next,G.mesh(rotated,true).verts),true);
  const removed=G.reconcileSupports(next,{...next,parts:[part]}).parts[0];
  assert.deepEqual(removed.position,rotated.position);assert.equal(removed.supportConflict.kind,'parent-deleted');
  assert.throws(()=>E.batteryTray(pack,'tray-test',{...settings,slotHeight:6}),/вырез|прорезь/i);
});
