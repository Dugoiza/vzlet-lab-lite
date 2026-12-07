const assert=require('node:assert/strict');
const {test}=require('node:test');
const {loadModules}=require('./load.cjs');
function fixture(){
 const {VZ}=loadModules(['app-planform','app-core','app-physics','app-render3d','../assets/vendor/aeolus-section']);
 return {v:VZ,m:VZ.core.defaultModel(),o:{alpha:6,speed:12,rho:1.225,lowDetail:true}};
}
test('the section uses CAD surfaces, the actual chord and its local pitch',()=>{
 const {v,m,o}=fixture();m.wing.twist=-4*Math.PI/180;
 const s=v.aeolusSection.projectOptions(m,o);
 assert.equal(s.sectionName,'Симметричный');assert(Math.abs(s.chordM-.1053)<1e-10);
 assert(Math.abs(s.alphaDeg-6.6)<1e-10);
 for(const [x,z] of s.outline){const {upper,lower}=v.render3d.airfoilSection('classic',x);assert(Math.min(Math.abs(z-upper),Math.abs(z-lower))<1e-12);}
 m.wing.airfoil='flat';assert.throws(()=>v.aeolusSection.create(v.aeolusSection.projectOptions(m,o)),/тонкую пластину/);
});
test('drawn wing uses a closed mesh slice of the installed panel',()=>{
 const {v,m,o}=fixture();
 m.wing.planform=v.planform.fromTrapezoid({halfSpan:370,rootChord:140,tipChord:85,sweep:4});
 m.wing.rightInstalled=false;m.wing.leftSpanScale=.72;
 const s=v.aeolusSection.projectOptions(m,o);
 assert.equal(s.side,'left');assert.equal(s.outline.length,4);assert(Math.abs(s.chordM-.12075)<1e-9);
 assert(s.outline.every(([x,z])=>x>=0&&x<=1&&Number.isFinite(z)));
 assert(v.aeolusSection.create(s).grid.solidCount>0);
 const original=v.render3d.buildMesh;
 v.render3d.buildMesh=(...args)=>{const mesh=original(...args);const cap=mesh.faces.findIndex(f=>f.part==='wingL');mesh.faces.splice(cap,1);return mesh;};
 assert.throws(()=>v.aeolusSection.projectOptions(m,o),/замкнутый контур/);
 m.wing.leftInstalled=false;assert.throws(()=>v.aeolusSection.projectOptions(m,o),/консоль/);
});
test('the empty domain keeps uniform flow, zero-speed stays at rest and crossflow is explicit',()=>{
 const {v,m,o}=fixture();
 assert.throws(()=>v.aeolusSection.projectOptions(m,{...o,beta:2}),/скольжения/);
 const options=v.aeolusSection.projectOptions(m,o);
 const moving=v.aeolusSection.create({...options,outline:[]});moving.advance(65);const f=moving.sample();
 assert(Math.abs(f.wakeRatio-1)<1e-8);assert.equal(moving.grid.reGrid,150);assert(moving.grid.rePhysical>80000);
 const rest=v.aeolusSection.create({...options,speedMps:0});rest.advance(65);
 assert.equal(rest.sample().stepCount,0);assert.equal(rest.sample().maxRatio,0);
});

