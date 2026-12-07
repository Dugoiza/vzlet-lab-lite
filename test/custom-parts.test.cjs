const test = require("node:test");
const assert = require("node:assert/strict");
const {loadModules} = require("./load.cjs");
const {VZ} = loadModules(["app-planform","app-part-geometry","app-core","app-physics","app-render3d","app-drawing"]);
const C=VZ.core;
function part(id,type,x,y,z) {
  return {id,type,name:"Деталь <"+id+">",size:{x:.09,y:.03,z:.02},position:{x,y,z},rotation:{x:.2,y:.1,z:0},
    mass:.025,material:"foam",color:"#669988"};
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10, a+" vs "+b);

test("два новых тела сохраняются рядом с геометрией старого OBJ и участвуют в общей центровке",()=>{
  const base=C.defaultModel();delete base.parts;
  base.attachment={name:"Старая деталь",x:.32,mass:.005,vertices:[{x:0,y:0,z:0},{x:.01,y:0,z:0},{x:0,y:.01,z:0}],faces:[[0,1,2]]};
  const old=C.readModel(base),start=C.massProps(old);
  assert.deepEqual(old.parts,[]);
  const a=part("one","cylinder",.18,.09,.04),b=part("two","box",.1,.02,-.03);
  const m=C.readModel(JSON.parse(JSON.stringify({...old,parts:[a,b]})));
  const mp=C.massProps(m),mesh=VZ.render3d.buildMesh(m);
  near(mp.total,start.total+.05);near(mp.cgX,(start.total*start.cgX+.025*(.18+.1))/mp.total);
  near(mp.cgY,.025*(.09+.02)/mp.total);near(mp.cgZ,.025*(.04-.03)/mp.total);
  assert.ok(mp.I.xx>start.I.xx && mp.I.yy>start.I.yy && mp.I.zz>start.I.zz);
  assert.ok(mesh.faces.some(f=>f.part==="attachment"));
  for(const p of m.parts){
    const expected=VZ.partGeometry.mesh(p);
    const faces=mesh.faces.filter(f=>f.part==="custom-"+p.id);
    assert.equal(faces.length,expected.faces.length);
    assert.deepEqual(mesh.verts[faces[0].v[0]],expected.verts[expected.faces[0].v[0]]);
    assert.ok(faces.every(f=>f.color===p.color));
  }
  assert.deepEqual(C.readModel(JSON.parse(JSON.stringify(m))),m);
  assert.throws(()=>C.readModel({...m,parts:[a,a]}));
});

test("свободный многоугольник и примитив выходят на все три проекции одного чертежа",()=>{
  const m=C.defaultModel();
  const contour=part("tail-fin","sketch",.24,0,.05);
  contour.sketch=[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:.5,y:.6},{x:0,y:1}];
  m.parts=[contour,part("float","sphere",.19,-.14,-.02)];
  VZ.ui={State:{model:m}};
  const svg=VZ.drawing.build();
  for(const p of m.parts){
    assert.equal(svg.split('data-part-id="'+p.id+'"').length-1,3);
    assert.ok(svg.includes("Деталь &lt;"+p.id+"&gt;"));
  }
  assert.doesNotMatch(svg,/NaN|Infinity/);
});
