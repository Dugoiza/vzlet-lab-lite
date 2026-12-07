const test=require("node:test");
const assert=require("node:assert/strict");
const {loadModules}=require("./load.cjs");
const G=loadModules(["app-part-geometry"]).VZ.partGeometry;
const axes=["x","y","z"];
const pt=(x,y)=>({x,y});
const zero={x:0,y:0,z:0};
const concave=[pt(0,0),pt(1,0),pt(1,.5),pt(.5,.5),pt(.5,1),pt(0,1)];
function sample(type="box"){
  return {id:"part-a",name:"Накладка",type,size:{x:.2,y:.1,z:.04},
    position:{x:.3,y:-.1,z:.05},rotation:{x:.41,y:-.62,z:1.17},
    mass:null,material:"balsa",color:"#a0BEcf",...(type==="sketch"?{sketch:structuredClone(concave)}:{})};
}
function near(actual,expected,tol=1e-10){
  assert.ok(Math.abs(actual-expected)<=tol*Math.max(1,Math.abs(expected)),actual+" ≠ "+expected);
}

// Integrate signed tetrahedra independently of the formulae used by the application.
function integrate(mesh,center){
  const p=mesh.verts.map(v=>axes.map(axis=>v[axis]-center[axis]));
  let volume=0;
  const first=[0,0,0], second=[0,0,0], edges=new Map();
  for(const f of mesh.faces){
    assert.equal(f.group,"custom");
    for(let i=0;i<f.v.length;i++){
      const a=f.v[i],b=f.v[(i+1)%f.v.length];
      assert.notEqual(a,b);
      const key=[Math.min(a,b),Math.max(a,b)].join("/");
      const counts=edges.get(key)||[0,0];counts[a<b?0:1]++;edges.set(key,counts);
    }
    for(let i=1;i<f.v.length-1;i++){
      const [a,b,c]=[p[f.v[0]],p[f.v[i]],p[f.v[i+1]]];
      const determinant=a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]);
      const dv=determinant/6;volume+=dv;
      for(let j=0;j<3;j++){
        const x=a[j],y=b[j],z=c[j];
        first[j]+=dv*(x+y+z)/4;
        second[j]+=dv*(x*x+y*y+z*z+x*y+x*z+y*z)/10;
      }
    }
  }
  for(const counts of edges.values())assert.deepEqual(counts,[1,1],"У ребра должны быть две противоположные стороны");
  assert(volume>0,"Нормали должны смотреть наружу");
  return {volume,center:first.map(m=>m/volume),inertia:[second[1]+second[2],second[0]+second[2],second[0]+second[1]].map(v=>v/volume)};
}

test("Объём, плотность материала, ручная масса и момент инерции эллипсоида",()=>{
  const base=.2*.1*.04;
  for(const [type,factor] of [["box",1],["cylinder",Math.PI/4],["sphere",Math.PI/6],["sketch",.75]]){
    const p=sample(type), a=G.properties(p);
    near(a.volume,base*factor);near(a.mass,a.volume*G.densities.balsa);
    for(const axis of axes)near(a.center[axis],p.position[axis]);
    p.material="foam";near(G.properties(p).mass,a.volume*G.densities.foam);
    p.mass=.432;p.material="custom";near(G.properties(p).mass,.432);
  }
  const sphere=sample("sphere");sphere.mass=1.5;sphere.rotation=zero;
  const tensor=G.properties(sphere).inertia;
  near(tensor.xx,1.5*(.1**2+.04**2)/20);
  near(tensor.yy,1.5*(.2**2+.04**2)/20);
  near(tensor.zz,1.5*(.1**2+.2**2)/20);
});

test("Каждая деталь — замкнутая сетка с верной ориентацией и центром при трёх поворотах",()=>{
  for(const type of ["box","cylinder","sphere","sketch"]){
    const p=sample(type), ref=G.properties(p);
    for(const lite of [true,false]){
      const m=G.mesh(p,lite), measured=integrate(m,p.position);
      assert(m.faces.every(f=>f.color===p.color));
      for(const coordinate of measured.center)near(coordinate,0);
      if(type==="box"||type==="sketch"){
        near(measured.volume,ref.volume);
        for(const [i,name] of ["xx","yy","zz"].entries())near(ref.inertia[name],measured.inertia[i]*ref.mass);
      }else{
        assert(measured.volume/ref.volume>(lite?.85:.95));assert(measured.volume<ref.volume);
      }
    }
  }
});

test("Вращение применяется вокруг местного центроида в порядке X, Y, Z",()=>{
  const p=sample(),half=axes.map(a=>-p.size[a]/2);
  let [x,y,z]=half;
  function turn(a,b,angle){return [a*Math.cos(angle)-b*Math.sin(angle),a*Math.sin(angle)+b*Math.cos(angle)];}
  [y,z]=turn(y,z,p.rotation.x);[z,x]=turn(z,x,p.rotation.y);[x,y]=turn(x,y,p.rotation.z);
  const first=G.mesh(p).verts[0];
  [x,y,z].forEach((v,i)=>near(first[axes[i]],p.position[axes[i]]+v));
});

test("Вогнутый эскиз допускает оба обхода, конечную точку и прямые участки",()=>{
  const p=sample("sketch"), ref=G.properties(p);
  p.sketch=[pt(0,0),pt(.5,0),...concave.slice(1),pt(0,0)].reverse();
  assert.equal(G.validate([p])[0],p);
  near(G.properties(p).volume,ref.volume);
  integrate(G.mesh(p),p.position);
  p.rotation=zero;p.size={x:1,y:1,z:1};p.position=zero;
  const mesh=G.mesh(p);
  const minX=Math.min(...mesh.verts.map(v=>v.x)), minY=Math.min(...mesh.verts.map(v=>v.y));
  for(const face of mesh.faces.filter(f=>f.v.every(i=>mesh.verts[i].z===.5))){
    const tri=face.v.map(i=>mesh.verts[i]);
    const x=tri.reduce((s,v)=>s+v.x,0)/3-minX, y=tri.reduce((s,v)=>s+v.y,0)/3-minY;
    assert(x<=.5||y<=.5,"Крышка заполнила вырез Г-образного эскиза");
  }
  const inset=sample("sketch");
  inset.sketch=concave.map(p=>pt(.14+.45*p.x,.36+.24*p.y));
  near(G.properties(inset).volume,ref.volume);
});

test("Проверка отклоняет самопересечения, касания, пустое сечение и правки ранее проверенных точек",()=>{
  const bad=[
    [pt(0,0),pt(1,1),pt(0,1),pt(1,0)],
    [pt(0,0),pt(1,0),pt(1,1),pt(.5,0),pt(0,1)],
    [pt(0,0),pt(.4,.4),pt(1,1)],
    [pt(0,0),pt(1,0),pt(1,0),pt(0,1)],
    [pt(0,0),pt(2,0),pt(0,1)]
  ];
  for(const sketch of bad)assert.throws(()=>G.validate([{...sample("sketch"),sketch}]),/эскиз|точк/i);
  const p=sample("sketch");const before=G.properties(p).volume;
  p.sketch[2].y=.3;
  assert.notEqual(G.properties(p).volume,before);
  delete p.sketch[2];
  assert.throws(()=>G.mesh(p),/Точки/);
});

test("Диапазоны, материалы, идентификаторы и предел числа деталей",()=>{
  assert.deepEqual(G.validate([]),[]);
  const parts=Array.from({length:64},(_,i)=>({...sample(),id:"part-"+i}));
  assert.equal(G.validate(parts),parts);assert.throws(()=>G.validate([...parts,sample()]),/64/);
  assert.throws(()=>G.validate([sample(),{...sample(),id:"PART-A"}]),/идентификатор/);
  for(const patch of [{name:"  "},{id:"1-борт"},{type:"none"},{color:"#fff"},{material:"steel"},
    {size:{x:0,y:1,z:1}},{position:{x:4,y:0,z:0}},{rotation:{x:0,y:NaN,z:0}},{mass:0},{mass:6},{material:"custom",mass:null}]){
    assert.throws(()=>G.validate([{...sample(),...patch}]));
  }
});
