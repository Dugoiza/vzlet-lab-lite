const test=require("node:test"),assert=require("node:assert/strict");
const {loadModules}=require("./load.cjs");
const {VZ,sandbox}=loadModules(["app-planform","app-core","app-physics","app-depth-renderer","app-render3d"]);
const R=VZ.render3d;

test("луч камеры пересекает выбранную плоскость без скачка при смене ракурса",()=>{
  const point={x:.31,y:-.13,z:.05},W=950,H=560;
  for(const [yaw,pitch,axis] of [[.76,.68,"z"],[0,Math.PI/2-.001,"z"],[-Math.PI/2+.24,.11,"y"],[0,.001,"x"]]){
    const cam=R.makeCamera(yaw,pitch,1.8,{x:.32,y:0,z:0},22);
    const pixel=R.project(cam,point,W,H);
    const world=R.unprojectToPlane(cam,pixel.x,pixel.y,W,H,axis,point[axis]);
    assert.ok(world,`ray intersects ${axis} plane`);
    for(const coordinate of ["x","y","z"])assert.ok(Math.abs(world[coordinate]-point[coordinate])<1e-8,`${axis} view ${coordinate}`);
  }
  const parallel=R.makeCamera(0,0,1,{x:0,y:0,z:0},22);
  assert.equal(R.unprojectToPlane(parallel,W/2,H/2,W,H,"z",.1),null);
});

for(const drawn of [false,true])test("Внутренние крышки крыла скрыты, отделённые закрыты: "+(drawn?"эскиз":"профиль"),()=>{
  const m=VZ.core.defaultModel();
  if(drawn)m.wing.planform=VZ.planform.fromTrapezoid({halfSpan:450,rootChord:120,tipChord:78,sweep:3});
  const caps=(mesh,y)=>mesh.faces.filter(f=>f.group==="wing"&&f.v.every(i=>Math.abs(Math.abs(mesh.verts[i].y)-y)<1e-9));
  assert.equal(caps(R.buildMesh(m),0).length,0);
  assert.equal(caps(R.buildMesh(m,{explode:.5}),.5*.33*.45).length,2);
  m.wing.rightInstalled=false;assert.equal(caps(R.buildMesh(m),0).length,1);
});

test("Программная глубина, вогнутый контур, точные научные цвета, дубликаты и отсечение ближней плоскостью",()=>{
  const W=160,H=110;
  // Minimal ImageData adapter; the test exercises the application rasterizer.
  let captured;
  sandbox.document={createElement:()=>({width:1,height:1,getContext:()=>({
    createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),
    putImageData:image=>{captured=image;}
  })})};
  const ctx={getTransform:()=>({a:1,b:0,c:0,d:1}),drawImage:()=>{}};
  const cam=R.makeViewCamera({x:0,y:0,z:0},{x:1,y:0,z:0},50,W,H);
  const at=(x,y,d)=>({x:d,y:(.5-x)*W*d/cam.f,z:(.5-y)*H*d/cam.f});
  const sample=(u,v)=>{
    const i=4*(Math.floor(v*captured.height)*captured.width+Math.floor(u*captured.width));
    return Array.from(captured.data.slice(i,i+4));
  };
  const draw=(verts,faces)=>R.render(ctx,W,H,{verts,faces},cam,{edges:false});
  const quad=[[.1,.1],[.9,.1],[.9,.9],[.1,.9]];
  const red={v:[0,1,2,3],group:"custom",scientific:true,color:"#d03024"};
  const blue={v:[4,5,6,7],group:"custom",scientific:true,color:"#2468d0"};
  const verts=quad.map(([x,y],i)=>at(x,y,[.8,2.4,2.4,.8][i])).concat(quad.map(([x,y])=>at(x,y,1.45)));
  for(const faces of [[red,blue],[blue,red]]){
    draw(verts,faces);assert.deepEqual(sample(.2,.5),[208,48,36,255]);assert.deepEqual(sample(.8,.5),[36,104,208,255]);
  }
  for(const faces of [[red,{...blue,v:[3,2,1,0],scientific:false}],[{...blue,v:[3,2,1,0],scientific:false},red]]){
    draw(verts,faces);assert.deepEqual(sample(.2,.5),[208,48,36,255]);
  }
  const footprint=[[.1,.1],[.9,.1],[.9,.45],[.45,.45],[.45,.9],[.1,.9]];
  draw(footprint.map(([x,y])=>at(x,y,1)),[{...red,v:[0,1,2,3,4,5]}]);
  assert.deepEqual(sample(.22,.7),[208,48,36,255]);assert.equal(sample(.7,.7)[3],0);
  draw([{x:-.4,y:0,z:.04},{x:.7,y:.4,z:-.28},{x:.7,y:-.4,z:-.28}],[{...red,v:[0,1,2]}]);
  assert.ok(captured.data.some(x=>x===208));assert.equal(VZ.depthRenderer.draw.lastBackend,"software-z");
});
