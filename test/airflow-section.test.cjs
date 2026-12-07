const test = require("node:test");
const assert = require("node:assert/strict");
const {loadModules} = require("./load.cjs");
const {VZ} = loadModules(["app-planform","app-core","app-physics","app-render3d","app-airflow-volume","app-airflow-map","app-airflow-section"]);

test("planar pressure probes use each installed semi-span, preserve coordinates and reject solids", () => {
  const model=VZ.core.defaultModel();
  model.wing.leftSpanScale=.6;
  const geometry=VZ.core.wingGeometry(model);
  assert(geometry.left.reach<geometry.right.reach);
  const mesh=VZ.render3d.buildMesh(model);
  const solution=VZ.airflowVolume.solve(model,{speed:12,alpha:.07,lowDetail:true});
  for (const station of [-100,-65,0,65,100]) {
    const frame=VZ.airflowSection.create({model,mesh,solution,station,width:800,height:400,lowDetail:true});
    const expectedY=(station<0?geometry.left:geometry.right).reach*station/100;
    assert.equal(frame.y,expectedY);
    const sample=frame.probe(200,100);
    assert(sample);
    assert.equal(sample.y,expectedY);
    assert.equal(sample.cp,1-solution.velocityAt(sample.x,sample.y,sample.z).ratio**2);
    const screen=frame.point(sample);
    assert(Math.hypot(screen.x-200,screen.y-100)<1e-8);
    assert.equal(frame.point({...sample,y:sample.y+.01}),null);
    assert.equal(frame.probe(0,0),null);
    let blocked=0;
    for (let row=80;row<350;row+=2) for (let col=100;col<750;col+=8) {
      if (frame.probe(col,row)===null) blocked++;
    }
    assert(blocked>0);
  }
  const still=VZ.airflowVolume.solve(model,{speed:0});
  assert.equal(VZ.airflowSection.create({model,mesh,solution:still,station:50,width:800,height:400}),null);
});
