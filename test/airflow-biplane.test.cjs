const test=require('node:test');
const assert=require('node:assert/strict');
const {loadModules}=require('./load.cjs');
const {VZ}=loadModules(['app-planform','app-core','app-physics','app-render3d','app-airflow-volume','app-airflow-map']);
const solve=model=>VZ.airflowVolume.solve(model,{speed:12,rho:1.225,alpha:.07,beta:0,lowDetail:true});

test('existing vortex-panel solver includes both installed wing planes and their interaction',()=>{
  const mono=VZ.core.defaultModel(),bi=VZ.core.defaultModel();bi.upperWing.installed=true;
  const plain=solve(mono),joined=solve(bi);
  assert.equal(plain.mode,'attached');assert.equal(joined.mode,'attached');
  const upper=joined.panels.filter(p=>p.surface.startsWith('upperWing'));
  assert(upper.length>=6);
  assert.equal(plain.panels.some(p=>p.surface.startsWith('upperWing')),false);
  assert(upper.every(p=>Number.isFinite(p.circulation)));
  const upperZ=upper.reduce((sum,p)=>sum+(p.a.z+p.b.z)*.5,0)/upper.length;
  const lower=joined.panels.filter(p=>p.surface==='wingL'||p.surface==='wingR');
  const lowerZ=lower.reduce((sum,p)=>sum+(p.a.z+p.b.z)*.5,0)/lower.length;
  assert(upperZ>lowerZ+.05,'upper wing panel must follow its actual raised geometry');
  const sum=(r)=>r.panels.filter(p=>p.surface==='wingR').reduce((v,p)=>v+p.circulation,0);
  assert(Math.abs(sum(joined)-sum(plain))>.001,'the coupled panel solve must change the lower-wing circulation');
  assert(joined.lines.length>0 && joined.lines.every(line=>line.every(p=>Number.isFinite(p.ratio))));
});

test('pressure map samples the solved field on upper wing faces',()=>{
  const bi=VZ.core.defaultModel();bi.upperWing.installed=true;
  const field=solve(bi),mesh=VZ.render3d.buildMesh(bi,{lite:true});
  const mapped=VZ.airflowMap.surface(mesh,field,bi,true);
  for(const part of ['upperWingL','upperWingR']){
    const measured=mapped.faces.filter(f=>f.part===part&&f.scientific);
    assert(measured.length>0,`${part} must be mapped from the actual field`);
    for(const face of measured){
      assert(Number.isFinite(face.cp)&&Number.isFinite(face.at.ratio));
      assert.equal(face.cp,1-field.velocityAt(face.at.x,face.at.y,face.at.z).ratio**2);
    }
  }
});

test('upper-wing stall is outside the attached-flow solver range',()=>{
  const bi=VZ.core.defaultModel();bi.upperWing.installed=true;bi.upperWing.incidence=.25;
  assert.equal(solve(bi).mode,'separated');
});
