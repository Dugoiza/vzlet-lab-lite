const {test}=require("node:test");
const assert=require("node:assert/strict");
const {loadModules}=require("./load.cjs");
const {VZ}=loadModules(["app-planform","app-core","app-physics","app-section-flow"]);
test("конечное крыло при нулевом угле и масштабе скорости",()=>{
  const m=VZ.core.defaultModel(), solve=(a,v)=>VZ.sectionFlow.liftingLine(m,a,v,1.225);
  assert.ok(Math.abs(solve(0,10).cl)<1e-10);
  const r=solve(.08,10), faster=solve(.08,20);
  assert.ok(r.cl>0 && r.cl<5.9*.08 && r.cdi>0);
  assert.ok(Math.abs(faster.lift/r.lift-4)<1e-8);
  const integral=r.span.slice(1).reduce((sum,p,i)=>sum+(p.x-r.span[i].x)*(p.y+r.span[i].y)/2,0);
  assert.ok(Math.abs(integral/r.lift-1)<.01);
  assert.equal(solve(.5,10),null);
});
test("симметричный профиль даёт симметричное давление при нулевом угле",()=>{
  const points=VZ.sectionFlow.surface(0,0,false);
  for(let i=0;i<80;i++)assert.ok(Math.abs(points[i].cp-points[159-i].cp)<1e-9);
});
test("стенд сохраняет симметрию, реагирует на рули и высоту",()=>{
  const m=VZ.core.defaultModel(),rho=VZ.sectionFlow.densityAt(0);
  assert.ok(Math.abs(rho-1.225)<.005);
  assert.ok(Math.abs(VZ.sectionFlow.densityAt(5000)-.736)<.005);
  const solve=(beta=0,changes={})=>VZ.sectionFlow.balance(m,12,rho,.06,beta,{flap:0,elevator:0,rudder:0,aileron:0,...changes});
  const neutral=solve(), left=solve(-.07), right=solve(.07);
  assert.ok(neutral.drag>0 && neutral.lift>0 && Math.abs(neutral.moment.x)<1e-10);
  assert.ok(left.side*right.side<0 && Math.abs(left.side+right.side)<1e-8);
  assert.ok(solve(0,{flap:.1}).lift > neutral.lift);
  assert.ok(solve(0,{aileron:.1}).moment.x * solve(0,{aileron:-.1}).moment.x<0);
  assert.ok(Math.abs(solve(0,{elevator:.1}).moment.y-neutral.moment.y)>.001);
});
test("биплан в весах учитывает две консоли верхнего крыла симметрично",()=>{
  const mono=VZ.core.defaultModel(),bi=VZ.core.defaultModel();bi.upperWing.installed=true;
  const controls={flap:0,elevator:0,rudder:0,aileron:0};
  const solve=(m,c=controls)=>VZ.sectionFlow.balance(m,12,VZ.core.RHO0,.06,0,c);
  const one=solve(mono),two=solve(bi);
  assert(two.lift>one.lift*1.25);
  assert(Math.abs(two.moment.x)<1e-8,'symmetric upper panels must not create roll torque');
  assert(Math.abs(two.side)<1e-8,'symmetric upper panels must not create side force');
  const left=solve(bi,{...controls,aileron:-.1}),right=solve(bi,{...controls,aileron:.1});
  assert(left.moment.x*right.moment.x<0,'opposite aileron deflections must reverse bank');
});
