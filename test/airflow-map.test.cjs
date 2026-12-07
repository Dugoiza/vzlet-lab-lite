const test=require("node:test");
const assert=require("node:assert/strict");
const {loadModules}=require("./load.cjs");
const {VZ}=loadModules(["app-planform","app-core","app-physics","app-render3d","app-airflow-volume","app-airflow-map"]);

test("карта и передвижное сечение используют исходное поле скоростей выбранного самолёта",()=>{
  const m=VZ.core.defaultModel(),mesh=VZ.render3d.buildMesh(m);
  const field=VZ.airflowVolume.solve(m,{alpha:.08,speed:14,lowDetail:true});
  for(const mapped of [VZ.airflowMap.surface(mesh,field,m,true),VZ.airflowMap.slice(mesh,field,m,-45,true)]){
    const measurements=mapped.faces.filter(f=>f.at);
    assert(measurements.length>100);
    assert(measurements.some(f=>f.cp<-.1));
    for(const face of measurements){
      const {x,y,z}=face.at,v=field.velocityAt(x,y,z);
      assert.equal(face.cp,1-v.ratio**2);assert.equal(face.color,VZ.airflowMap.scale(face.cp));
      assert.equal(field.inside(x,y,z),false);
      if(face.group==="slice")assert(y<0);
    }
  }
});
