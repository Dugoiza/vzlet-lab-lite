const test=require('node:test');
const assert=require('node:assert/strict');
const {loadModules}=require('./load.cjs');
const {VZ}=loadModules(['app-planform','app-core']);
const C=VZ.core;

const close=(actual,expected,tolerance=1e-9)=>assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} != ${expected}`);

test('old single-wing projects open without adding an upper surface or mass',()=>{
  const old=C.defaultModel();
  delete old.upperWing;
  const model=C.readModel(JSON.parse(JSON.stringify(old)));
  assert.equal(model.upperWing.installed,false);
  assert.equal(C.upperWingGeometry(model).installedArea,0);
  close(C.massProps(model).upperWingMass,0);
  close(C.massProps(model).strutMass,0);
  close(C.steadyAero(model,10,4).area,C.wingGeometry(model).installedArea);
});

test('upper wing is a distinct trapezoid with the same installed geometry contract',()=>{
  const model=C.defaultModel();
  model.upperWing.installed=true;
  model.wing.planform=VZ.planform.fromTrapezoid({halfSpan:700,rootChord:160,tipChord:50,sweep:15});
  const before=JSON.stringify(model.wing.planform);
  const u=C.upperWingGeometry(model);
  close(u.area,model.upperWing.span*(model.upperWing.rootChord+model.upperWing.tipChord)/2,1e-8);
  close(u.installedArea,u.left.area+u.right.area);
  close(u.totalArea,u.installedArea);
  close(u.left.reach+u.right.reach,model.upperWing.span,1e-8);
  close(u.rootLE.x,model.fuselage.wingStation+model.upperWing.xOffset,1e-8);
  assert.ok(u.tipLE.x>u.rootLE.x);
  assert.ok(u.mac>model.upperWing.tipChord&&u.mac<model.upperWing.rootChord);
  assert.equal(JSON.stringify(model.wing.planform),before,'upper geometry mutated the lower custom planform');
});

test('upper surface and four structural struts change mass, vertical CG and inertia',()=>{
  const model=C.defaultModel();
  const base=C.massProps(model);
  model.upperWing.installed=true;
  const mp=C.massProps(model),u=C.upperWingGeometry(model);
  assert.ok(mp.upperWingMass>0);
  assert.ok(mp.strutMass>0);
  close(mp.total-base.total,mp.upperWingMass+mp.strutMass,1e-9);
  assert.ok(mp.cgZ>base.cgZ);
  assert.ok(mp.I.xx>base.I.xx && mp.I.zz>base.I.zz);
  assert.ok(mp.parts.some(p=>p.id==='interplaneStruts'&&p.z>0));
  model.upperWing.span*=1.2;
  assert.ok(C.massProps(model).upperWingMass>mp.upperWingMass);
  close(C.upperWingGeometry(model).installedArea,u.installedArea*1.2,1e-7);
});

test('second section contributes lift and drag with separate foil/incidence and finite stall speed',()=>{
  const model=C.defaultModel();
  model.wing.incidence=0;
  const mono=C.steadyAero(model,10,4);
  model.upperWing.installed=true;
  const biplane=C.steadyAero(model,10,4);
  assert.ok(biplane.area>mono.area);
  assert.ok(biplane.lift>mono.lift);
  assert.ok(biplane.drag>mono.drag);
  assert.ok(biplane.vStall<mono.vStall);
  assert.ok(biplane.interference>.8&&biplane.interference<1);
  assert.ok(biplane.surfaces.upper.area>0);
  model.upperWing.airfoil='cambered';
  model.upperWing.incidence=5*C.D2R;
  const cambered=C.steadyAero(model,10,4);
  assert.ok(cambered.lift>biplane.lift);
  assert.ok(Number.isFinite(cambered.vStall));
  model.upperWing.installed=false;
  close(C.steadyAero(model,10,4).area,mono.area);
});

test('import rejects damaged upper-wing geometry and unknown section',()=>{
  const model=C.defaultModel();
  assert.throws(()=>C.readModel({...model,upperWing:{...model.upperWing,span:0}}));
  assert.throws(()=>C.readModel({...model,upperWing:{...model.upperWing,airfoil:'nonexistent'}}));
  assert.throws(()=>C.readModel({...model,upperWing:{...model.upperWing,mountZ:Infinity}}));
});
