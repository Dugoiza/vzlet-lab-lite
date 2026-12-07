const test=require("node:test");
const assert=require("node:assert/strict");
const {loadModules}=require("./load.cjs");
const {VZ}=loadModules(["app-planform","app-core","app-physics","app-render3d","app-museum-data","app-aircraft"]);
test("Установленные консоли занимают разные стороны в 3D, а снятие меняет массу и силы",()=>{
  const m=VZ.core.defaultModel(), mesh=VZ.render3d.buildMesh(m);
  for(const [id,sign] of [["wingL",-1],["wingR",1]]) {
    const y=mesh.faces.filter(f=>f.part===id).flatMap(f=>f.v.map(i=>mesh.verts[i].y*sign));
    assert.ok(Math.min(...y)>=-1e-8);
    assert.ok(Math.abs(Math.max(...y)-m.wing.span/2)<1e-8);
  }
  const full=VZ.core.steadyAero(m,10,5),mass=VZ.core.massProps(m);
  m.wing.leftInstalled=false;
  const half=VZ.core.steadyAero(m,10,5),surfaces=VZ.physics.buildSurfaces(m);
  assert.ok(Math.abs(half.area*2-full.area)<1e-9);
  assert.ok(Math.abs(half.lift*2-full.lift)<1e-9);
  assert.ok(Math.abs(VZ.core.massProps(m).wingMass*2-mass.wingMass)<1e-9);
  assert.ok(!surfaces.some(s=>s.id==="wingL"));
  assert.ok(Math.abs(surfaces.find(s=>s.id==="wingR").area-half.area)<1e-9);
  assert.ok(!VZ.render3d.buildMesh(m).faces.some(f=>f.part==="wingL"));
});
test("Визуальный разнос не меняет сохранённую геометрию",()=>{
  const m=VZ.core.defaultModel();m.gear.installed=true;
  const before=JSON.stringify(m), home=VZ.render3d.buildMesh(m),out=VZ.render3d.buildMesh(m,{explode:1});
  assert.ok(home.faces.some(f=>f.part==="gear"));assert.equal(home.verts.length,out.verts.length);
  assert.notDeepEqual(home.verts,out.verts);assert.equal(JSON.stringify(m),before);
});
test("Каталог хранит различные геометрии, разборка изолирует только выбранный узел",()=>{
  for(const a of VZ.aircraft.aircraft){
    const full=VZ.aircraft.meshFor(a),open=VZ.aircraft.meshFor(a,1),solo=VZ.aircraft.meshFor(a,1,"left");
    assert.equal(new Set(full.faces.map(f=>f.part)).size,7);
    assert.ok(solo.faces.length>0&&solo.faces.every(f=>f.part==="left"));
    assert.equal(full.verts.length,open.verts.length);
    const y=full.verts.map(v=>v.y), width=Math.max(...y)-Math.min(...y);
    // The FlightGear exhibit is an original artistic mesh, independently sourced from its POH.
    assert.ok(Math.abs(width-a.span)<(a.id==="skyhawk"?.05*a.span:1e-9));
    assert.ok(full.verts.every(v=>[v.x,v.y,v.z].every(Number.isFinite)));
  }
  assert.notDeepEqual(VZ.aircraft.meshFor(VZ.aircraft.aircraft[0]).verts,VZ.aircraft.meshFor(VZ.aircraft.aircraft[1]).verts);
  const imported=VZ.aircraft.aircraft[0];
  assert.ok(VZ.aircraft.meshFor(imported,0,"",true).faces.length < VZ.aircraft.meshFor(imported).faces.length);
});
test("Учебные копии сохраняют масштаб, прототип и расположение несущих поверхностей",()=>{
  const [high,low]=VZ.aircraft.aircraft.map(a=>{
    const m=VZ.core.readModel(VZ.aircraft.studyModel(a));
    assert.equal(m.referenceAircraft.source,a.source);
    assert.equal(m.wing.span,a.span/12);assert.equal(m.fuselage.length,a.length/12);
    assert.equal(m.prop.blades,a.bladeCount);assert.ok(m.gear.installed);
    return m;
  });
  assert.ok(high.wing.mountZ>0 && low.wing.mountZ<0);
  assert.ok(low.tail.mountZ>high.tail.mountZ);
  for(const m of [high,low]){
    const mesh=VZ.render3d.buildMesh(m);
    const root=mesh.faces.filter(f=>f.part==="wingL").flatMap(f=>f.v.map(i=>mesh.verts[i])).filter(v=>Math.abs(v.y)<1e-8);
    const avg=root.reduce((s,v)=>s+v.z,0)/root.length;assert.equal(Math.sign(avg),Math.sign(m.wing.mountZ));
  }
});
test("Поперечный срез действительно пересекает грани и сохраняет метры исходной сетки",()=>{
  for(const a of VZ.aircraft.aircraft){
    const full=VZ.aircraft.meshFor(a),x=full.verts.map(p=>p.x);
    const plane=(Math.min(...x)+Math.max(...x))/2,cut=VZ.aircraft.cutExterior(full,.5);
    assert.ok(cut.sectionLines.length>0);assert.ok(cut.faces.length>0);
    assert.ok(cut.verts.every(p=>p.x<=plane+1e-8));
    assert.ok(cut.faces.every(f=>f.v.length===3&&f.v.every(i=>i>=0&&i<cut.verts.length)));
    for(const edge of cut.sectionLines)for(const i of edge)assert.ok(Math.abs(cut.verts[i].x-plane)<1e-8);
    assert.equal(VZ.aircraft.cutExterior(full,1),full);
  }
});
test("Чтение старой модели заполняет пропущенные разделы и проверяет параметры",()=>{
  const m=VZ.core.defaultModel();delete m.gear;delete m.wing.leftSpanScale;
  const imported=VZ.core.readModel(m);assert.equal(imported.gear.installed,false);
  assert.ok(Number.isFinite(VZ.core.steadyAero(imported,10,4).lift));
  m.wing.airfoil="missing";assert.throws(()=>VZ.core.readModel(m));
});
