const {test} = require("node:test");
const assert = require("node:assert/strict");
const {loadModules} = require("./load.cjs");

const {VZ} = loadModules(["app-planform","app-field-world","app-field-landscape"]);
const {create,makeDetails} = VZ.fieldLandscape;
const flat = {
  course:{start:{x:0,y:0},headingDegrees:0},
  bounds:{left:-10000,right:10000,bottom:-10000,top:10000},
  at:()=>2
};
function query(details,x0,y0,x1,y1) {
  const faces=[];
  details.pebblesIn({min:{x:x0,y:y0,z:-200},max:{x:x1,y:y1,z:200}},face=>faces.push(face));
  return faces;
}
function meshFaces(T,mesh) {
  mesh.updateMatrixWorld(true);
  const faces=[], {index,attributes}=mesh.geometry;
  for (let n=0; n<index.count; n+=3) {
    const points=[0,1,2].map(k=>{
      const p=new T.Vector3().fromBufferAttribute(attributes.position,index.getX(n+k)).applyMatrix4(mesh.matrixWorld);
      return {x:p.x,y:-p.z,z:p.y};
    });
    faces.push(JSON.stringify(points));
  }
  return faces;
}

test("rock queries reproduce every rendered index in a negative patch and across its edge",async()=>{
  const T=await import("three"),scene=new T.Scene(),details=makeDetails(T,scene,flat);
  const landscape=create(T,scene,flat,null,details);
  landscape.update(-55,-55,2,true);
  const inPatch=mesh=>mesh.position.x===-60 && mesh.position.z===60;
  const meshes=scene.children.filter(inPatch);
  const drawn=meshFaces(T,meshes.find(m=>m.name==="Meadow stones"));
  const grasses=meshFaces(T,meshes.find(m=>m.name==="Meadow grasses"));
  const faces=query(details,-61,-61,-47,-47).filter(f=>f.obstacle.id.startsWith("stone/-5,-5/"));
  assert.ok(faces.length>100 && faces.every(f=>f.obstacle.kind==="rock"));
  const geometry=faces.map(f=>JSON.stringify(f.points)).sort();
  assert.deepEqual(geometry,drawn.sort());
  const collidable=new Set(geometry);
  assert.ok(grasses.length>0 && grasses.every(f=>!collidable.has(f)));
  const chip=faces.find(f=>f.obstacle.id==="stone/-5,-5/3.2");
  const p=chip.points[0];
  assert.ok(p.x<-60.2);
  assert.ok(query(details,p.x,p.y,p.x,p.y).some(f=>f===chip));
  for (let i=10;i<50;i++) query(details,i*12,0,i*12,0);
  assert.ok(query(details,p.x,p.y,p.x,p.y).some(f=>f.obstacle.id===chip.obstacle.id &&
    JSON.stringify(f.points)===JSON.stringify(chip.points)));
  landscape.dispose();
});

test("water, road mask and the takeoff strip exclude stones",async()=>{
  const T=await import("three"),scene=new T.Scene();
  const road=new T.Mesh(new T.BoxGeometry(24,1,24));
  road.position.set(126,2,-126);
  road.userData.name="Подъездные дороги";
  scene.add(road);
  const details=makeDetails(T,scene,flat);
  assert.equal(query(details,121,121,131,131).length,0);
  assert.ok(query(makeDetails(T,new T.Scene(),flat),121,121,131,131).length>0);
  assert.equal(query(details,2,-1,59,1).length,0);
  assert.ok(query(details,2,3,59,5).length>0);
  const submerged=makeDetails(T,scene,{...flat,at:()=>VZ.fieldWorld.seaLevel});
  assert.equal(query(submerged,-24,-24,24,24).length,0);
});

test("low-altitude aircraft keeps only solid rocks nearby when camera detail is reduced",async()=>{
  const T=await import("three"),scene=new T.Scene(),landscape=create(T,scene,flat);
  const aircraft={x:-55,y:-55,z:9.9};
  landscape.update(900,900,100,false,true,aircraft);
  const local=()=>scene.children.filter(m=>m.name.startsWith("Meadow"));
  assert.equal(local().length,9);
  assert.ok(local().every(m=>m.name==="Meadow stones" && Math.abs(m.position.x-aircraft.x)<24));
  landscape.update(-55,-55,2,true,false,aircraft);
  assert.equal(local().filter(m=>m.name==="Meadow stones").length,9);
  assert.equal(local().filter(m=>m.name==="Meadow grasses").length,9);
  landscape.update(900,900,100,false,true,{...aircraft,z:10});
  assert.equal(local().length,0);
  landscape.dispose();
});
