/* Solid model components. Dimensions are full lengths in metres. The rotation
   acts about the volume centroid, first around x, then y, then z. */
(function (root) {
  "use strict";
  const VZ = root.VZ = root.VZ || {};
  const densities = Object.freeze({foam: 30, balsa: 160, plastic: 1050, rubber: 1150, steel: 7850}); // nominal kg/m³
  const axes = ["x", "y", "z"];
  const types = new Set(["box", "cylinder", "sphere", "sketch", "brep"]);
  const mountSurfaces = new Set(["fuselage", "wingL", "wingR", "tail", "motorRear"]);
  const planeOperations = new Set(["split","symmetry"]);
  const outlines = new WeakMap();
  const brepIds = new WeakMap();
  const brepPartLimit = 256 * 1024;
  const brepRecipeLimit = 512 * 1024;
  const eps = 1e-12;

  function between(n, low, high) {
    return Number.isFinite(n) && n >= low && n <= high;
  }
  function checkVector(vector, low, high, label) {
    for (const axis of axes) {
      if (!between(vector?.[axis], low, high)) throw Error(label + " по оси " + axis.toUpperCase() + " выходит за допустимый диапазон.");
    }
  }
  function checkMount(mount){
    if(!mountSurfaces.has(mount?.surface)||!between(mount.station,0,1)||
      (mount.surface.startsWith("wing")&&!between(mount.chord,0,1))||
      (mount.surface==="motorRear"&&(mount.station!==0||typeof mount.pattern!=="string"||!/^[a-z\d-]{1,50}$/.test(mount.pattern))))
      throw Error("Точка крепления детали недопустима.");
    checkVector(mount.offset,-3,3,"Смещение крепления");
  }
  function checkAnchor(anchor){
    checkVector(anchor?.point,-2,2,"Точка опоры");
    checkVector(anchor.normal,-1.00001,1.00001,"Нормаль опоры");
    if(Math.abs(Math.hypot(...axes.map(axis=>anchor.normal[axis]))-1)>1e-4)
      throw Error("Направление опорной грани недопустимо.");
    if(anchor.boxFraction!=null)checkVector(anchor.boxFraction,-.50001,.50001,"Координаты грани");
  }
  function cross(a, b, c) {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  }
  function samePoint(a, b) {
    return Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps;
  }
  function onEdge(p, a, b) {
    return Math.abs(cross(a, b, p)) <= eps &&
      p.x >= Math.min(a.x, b.x) - eps && p.x <= Math.max(a.x, b.x) + eps &&
      p.y >= Math.min(a.y, b.y) - eps && p.y <= Math.max(a.y, b.y) + eps;
  }
  function intersects(a, b, c, d) {
    const abC = cross(a,b,c), abD = cross(a,b,d), cdA = cross(c,d,a), cdB = cross(c,d,b);
    return ((abC > eps && abD < -eps || abC < -eps && abD > eps) &&
            (cdA > eps && cdB < -eps || cdA < -eps && cdB > eps)) ||
      onEdge(a,c,d) || onEdge(b,c,d) || onEdge(c,a,b) || onEdge(d,a,b);
  }

  // Ear clipping keeps the re-entrant corners of a simple concave outline.
  function triangulate(points) {
    const ring = points.map((_, i) => i), triangles = [];
    while (ring.length > 3) {
      let clipped = false;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[(i + ring.length - 1) % ring.length], b = ring[i], c = ring[(i + 1) % ring.length];
        if (cross(points[a], points[b], points[c]) <= eps) continue;
        const occupied = ring.some(j => j !== a && j !== b && j !== c &&
          cross(points[a], points[b], points[j]) >= -eps &&
          cross(points[b], points[c], points[j]) >= -eps &&
          cross(points[c], points[a], points[j]) >= -eps);
        if (occupied) continue;
        triangles.push([a,b,c]);
        ring.splice(i,1);
        clipped = true;
        break;
      }
      if (!clipped) throw Error("Не удалось построить поверхность эскиза. Разведите совпадающие стороны и вершины.");
    }
    triangles.push(ring.slice());
    return triangles;
  }

  function outline(sketch) {
    if (!Array.isArray(sketch) || sketch.length < 3 || sketch.length > 64)
      throw Error("Для эскиза укажите от 3 до 64 точек.");
    const cached = outlines.get(sketch);
    if (cached && cached.coordinates.length === sketch.length * 2 &&
        cached.coordinates.every((v,i) => sketch[Math.floor(i/2)]?.[i%2 ? "y" : "x"] === v)) return cached;
    for (const p of sketch) {
      if (!between(p?.x,0,1) || !between(p?.y,0,1)) throw Error("Точки эскиза должны находиться внутри поля от 0 до 1.");
    }
    const source = sketch.slice();
    if (samePoint(source[0], source[source.length-1])) source.pop();
    if (source.length < 3) throw Error("Контур должен содержать хотя бы три разные вершины.");
    const xs = source.map(p => p.x), ys = source.map(p => p.y);
    const left = Math.min(...xs), bottom = Math.min(...ys);
    const width = Math.max(...xs) - left, height = Math.max(...ys) - bottom;
    if (width <= eps || height <= eps) throw Error("Контур эскиза должен охватывать площадь.");
    const points = source.map(p => ({x:(p.x-left)/width, y:(p.y-bottom)/height}));
    const n = points.length;
    for (let i=0; i<n; i++) {
      const a=points[i], b=points[(i+1)%n];
      if (samePoint(a,b)) throw Error("В эскизе совпадают соседние точки.");
      for (let j=i+2; j<n; j++) {
        if (i===0 && j===n-1) continue;
        if (intersects(a,b,points[j],points[(j+1)%n])) throw Error("Стороны эскиза пересекаются или касаются друг друга.");
      }
    }
    for (let i=points.length-1; i>=0; i--) {
      const a=points[(i+points.length-1)%points.length], b=points[i], c=points[(i+1)%points.length];
      if (Math.abs(cross(a,b,c)) > eps) continue;
      if (!onEdge(b,a,c)) throw Error("Две стороны эскиза наложены друг на друга.");
      points.splice(i,1);
    }
    let twiceArea=0, firstX=0, firstY=0;
    for (let i=0; i<points.length; i++) {
      const a=points[i], b=points[(i+1)%points.length], det=a.x*b.y-b.x*a.y;
      twiceArea+=det; firstX+=(a.x+b.x)*det; firstY+=(a.y+b.y)*det;
    }
    if (points.length<3 || Math.abs(twiceArea)<=eps) throw Error("Площадь эскиза слишком мала. Раздвиньте точки.");
    const cx=firstX/(3*twiceArea), cy=firstY/(3*twiceArea);
    if (twiceArea<0) points.reverse();
    for (const p of points) { p.x-=cx; p.y-=cy; }
    twiceArea=Math.abs(twiceArea);
    let xx=0, xy=0, yy=0;
    for (let i=0; i<points.length; i++) {
      const a=points[i], b=points[(i+1)%points.length], det=a.x*b.y-b.x*a.y;
      xx+=(a.x*a.x+a.x*b.x+b.x*b.x)*det;
      yy+=(a.y*a.y+a.y*b.y+b.y*b.y)*det;
      xy+=(2*a.x*a.y+a.x*b.y+b.x*a.y+2*b.x*b.y)*det;
    }
    const shape={points,cx,cy, triangles:triangulate(points), area:twiceArea/2,
      xx:xx/(6*twiceArea), yy:yy/(6*twiceArea), xy:xy/(12*twiceArea),
      coordinates:sketch.flatMap(p=>[p.x,p.y])};
    outlines.set(sketch,shape);
    return shape;
  }

  function checkPart(part) {
    if (!part || typeof part.id!=="string" || !/^[a-z][a-z0-9-]{0,55}$/i.test(part.id))
      throw Error("Идентификатор детали должен начинаться с латинской буквы и содержать не более 56 букв, цифр и дефисов.");
    if (typeof part.name!=="string" || !part.name.trim() || part.name.length>80) throw Error("Введите название детали длиной до 80 символов.");
    if (!types.has(part.type)) throw Error("Неизвестный тип геометрии детали.");
    const hardware=VZ.gearRetainers?.profile(part.catalogId);
    if(hardware?.size.z===.0005)checkVector(part.size,.0005,2,"Размер крепежа");
    else checkVector(part.size,.001,2,"Размер (от 1 до 2000 мм)");
    checkVector(part.position,-3,3,"Положение (от −3000 до 3000 мм)");
    checkVector(part.rotation,-2*Math.PI,2*Math.PI,"Угол поворота (от −360 до 360°)");
    if (typeof part.material!=="string" || (!Object.hasOwn(densities,part.material) && part.material!=="custom") ||
      ((part.material==="steel"||part.material==="rubber")&&!VZ.gearAssembly?.isPart(part)&&
        !(part.material==="steel"&&(VZ.tailLinkage?.isRod(part)||VZ.ailerons?.isRod(part))))) throw Error("Выберите материал детали.");
    if (part.mass===null && part.material==="custom") throw Error("Для своего материала введите массу детали.");
    if (part.mass!==null && !between(part.mass,.00001,5)) throw Error("Масса детали должна быть от 0,01 до 5000 г.");
    if (typeof part.color!=="string" || !/^#[\da-f]{6}$/i.test(part.color)) throw Error("Цвет детали должен иметь вид #RRGGBB.");
    if(part.catalogId!=null && (typeof part.catalogId!=="string" || !catalog.some(item=>item.id===part.catalogId)))
      throw Error("Неизвестный тип готовой детали.");
    VZ.equipmentPassports?.validatePart(part);
    VZ.gearAssembly?.validatePart(part);
    if(part.controlRod!==undefined&&(!(VZ.tailLinkage?.isRod(part)||VZ.ailerons?.isRod(part))||part.catalogId||part.type!=="cylinder"||
      Math.abs(part.size.x-.002)>1e-8||Math.abs(part.size.y-.002)>1e-8))throw Error("Повреждены габариты рулевой тяги.");
    if(part.batteryTray!==undefined&&(part.batteryTray!==true||!canBuildSolid(part)))throw Error("Повреждён лоток аккумулятора.");
    if(part.sparPath!==undefined){
      if(!/^spar-(left|right)$/.test(part.catalogId)||!Array.isArray(part.sparPath)||part.sparPath.length<2||part.sparPath.length>280||
        !part.sparPath.every((p,i)=>p&&(!i||p.y>part.sparPath[i-1].y)))throw Error("Повреждён путь лонжерона.");
      for(const p of part.sparPath)checkVector(p,-2,2,"Точка пути лонжерона");
    }
    if(part.type==="brep"){
      checkBrep(part.brep);
      if(part.catalogId||part.sketch||part.cad?.kind!=="profile-solid"||
        typeof part.brep.name!=="string"||!part.brep.name.trim()||part.brep.name.length>255||
        (part.brep.sourceSha256!=null&&!/^[\da-f]{64}$/.test(part.brep.sourceSha256)))
        throw Error("Импортированное тело или сведения о файле STEP повреждены.");
    }else if(part.brep!=null)throw Error("Импортированная геометрия указана для несовместимой детали.");
    if(part.mount!=null)checkMount(part.mount);
    if(part.joint!=null){
      if(part.mount)throw Error("Деталь не может одновременно иметь две привязки.");
      const joint=part.joint;
      if(typeof joint.parentId!=="string"||!joint.parentId||joint.parentId===part.id)
        throw Error("Выберите другую деталь для соединения.");
      checkVector(joint.offset,-3,3,"Смещение соединения");
      checkVector(joint.rotation,-Math.PI*2,Math.PI*2,"Поворот соединения");
      if(joint.anchor!=null)checkAnchor(joint.anchor);
    }
    if(part.supportConflict!=null){
      const conflict=part.supportConflict;
      if(part.mount||part.joint)throw Error("Конфликтующая опора должна сохранять свободное положение.");
      if(conflict.kind==="mount-lost"){
        checkMount(conflict.mount);
        const frame=conflict.wingFrame;
        if(frame!=null&&(!conflict.mount.surface.startsWith("wing")||!Number.isFinite(frame.chordM)||frame.chordM<0||
          !Number.isFinite(frame.reachM)||frame.reachM<=0||!Number.isFinite(frame.pitchRad)||
          !Object.hasOwn(VZ.core.AIRFOILS,frame.airfoil)))throw Error("Параметры прежнего сечения крыла повреждены.");
      }
      else if(!["parent-deleted","face-lost"].includes(conflict.kind)||
        typeof conflict.parentId!=="string"||!/^[a-z][a-z0-9-]{0,55}$/i.test(conflict.parentId)||
        typeof conflict.parentName!=="string"||!conflict.parentName.trim()||conflict.parentName.length>80)
        throw Error("Неизвестный конфликт опоры.");
    }
    if(part.attachPoints!=null){
      if(!Array.isArray(part.attachPoints)||part.attachPoints.length>8)throw Error("У детали может быть до восьми точек соединения.");
      const ids=new Set();
      for(const point of part.attachPoints){
        if(!point||typeof point.id!=="string"||!/^[a-z][a-z0-9-]*$/i.test(point.id)||ids.has(point.id))throw Error("Идентификатор точки соединения неверен.");
        ids.add(point.id);checkVector(point.position,-2,2,"Координата соединения");
      }
    }
    if(part.cad!=null){
      const cad=part.cad,mesh=cad.mesh;
      let maxVolume=part.size.x*part.size.y*part.size.z;
      if(cad.kind==="profile-solid"){
        checkHoles(cad.holes);
        const operations=checkSolidOperations(cad.operations,0,{operations:0,points:0,bytes:part.brep?.text.length||0});
        checkSolidSection(cad.section,part.type==="brep"||operations.length>0);
        maxVolume=solidVolumeBound(maxVolume,operations);
        const inertia=cad.inertiaM2;
        if(cad.schema!==2||!canBuildSolid(part)||cad.signature!==solidSignature(part,cad.holes,operations)||
          !["xx","yy","zz"].every(key=>between(inertia?.[key],0,8))||
          !["xy","xz","yz"].every(key=>between(inertia?.[key],-8,8)))
          throw Error("Повреждены параметры точного тела.");
      }else if(cad.kind!=="airfoil-rib"||cad.schema!==1||!["rib-left","rib-right"].includes(part.catalogId)||
        !between(cad.holeRadiusM,.0002,.02)){
        throw Error("Неизвестный тип точной CAD-геометрии.");
      }
      if(
        typeof cad.signature!=="string"||cad.signature.length>(cad.kind==="profile-solid"?48000:8000)||
        !between(cad.volumeM3,1e-12,maxVolume*(1+1e-10))||
        !mesh||!Array.isArray(mesh.vertices)||!Array.isArray(mesh.triangles)||
        mesh.vertices.length<9||mesh.vertices.length>(cad.kind==="profile-solid"?48000:12000)||mesh.vertices.length%3||
        mesh.triangles.length<3||mesh.triangles.length>(cad.kind==="profile-solid"?96000:24000)||mesh.triangles.length%3)
        throw Error("Повреждённая точная CAD-геометрия детали.");
      checkVector(cad.centroidM,-2,2,"Центр CAD-детали");
      if(!mesh.vertices.every(v=>between(v,-2,2))||
        !mesh.triangles.every(i=>Number.isInteger(i)&&i>=0&&i<mesh.vertices.length/3))
        throw Error("Повреждённая сетка CAD-детали.");
    }
    return part.type==="sketch" ? outline(part.sketch) : null;
  }
  function validate(parts) {
    if (!Array.isArray(parts) || parts.length>64) throw Error("В модели может быть до 64 пользовательских деталей.");
    const ids=new Set();
    for (const part of parts) {
      checkPart(part);
      const id=part.id.toLowerCase();
      if (ids.has(id)) throw Error("У двух деталей одинаковый идентификатор.");
      ids.add(id);
    }
    const byId=new Map(parts.map(part=>[part.id,part]));
    const visited=new Set(),active=new Set();
    function visit(part){
      if(visited.has(part.id))return;
      if(active.has(part.id))throw Error("Соединения деталей образуют цикл.");
      active.add(part.id);
      if(part.joint){
        const parent=byId.get(part.joint.parentId);
        if(!parent)throw Error("В соединении отсутствует ведущая деталь.");
        visit(parent);
      }
      active.delete(part.id);visited.add(part.id);
    }
    parts.forEach(visit);
    return parts;
  }
  function rotation(angles) {
    const cx=Math.cos(angles.x), sx=Math.sin(angles.x), cy=Math.cos(angles.y), sy=Math.sin(angles.y);
    const cz=Math.cos(angles.z), sz=Math.sin(angles.z);
    return [[cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx],
      [sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx],[-sy,cy*sx,cy*cx]];
  }
  function transpose(a){return a[0].map((_,i)=>a.map(row=>row[i]));}
  function multiply(a,b){return a.map(row=>b[0].map((_,i)=>row.reduce((sum,v,j)=>sum+v*b[j][i],0)));}
  function rotateVector(a,v){return Object.fromEntries(axes.map((axis,i)=>[axis,a[i].reduce((sum,n,j)=>sum+n*v[axes[j]],0)]));}
  function orientedBox(part,size=part.size){
    const basis=transpose(rotation(part.rotation)),half=axes.map(axis=>size[axis]/2);
    const center=axes.map(axis=>part.position[axis]),vertices=[];
    for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){
      const signs=[x,y,z];
      vertices.push(Object.fromEntries(axes.map((axis,i)=>[axis,center[i]+basis.reduce(
        (sum,d,j)=>sum+d[i]*half[j]*signs[j],0)])));
    }
    return {basis,half,center,vertices};
  }

  function boxesOverlap(a,b){
    const dot=(u,v)=>u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
    const cross=(u,v)=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const separation=b.center.map((value,i)=>value-a.center[i]);
    const extent=(box,axis)=>box.basis.reduce((sum,dir,i)=>sum+box.half[i]*Math.abs(dot(dir,axis)),0);
    const candidates=[...a.basis,...b.basis,...a.basis.flatMap(u=>b.basis.map(v=>cross(u,v)))];
    return candidates.every(axis=>{
      const length=Math.hypot(...axis);
      return length<1e-10||extent(a,axis)+extent(b,axis)-Math.abs(dot(separation,axis))>length*1e-7;
    });
  }

  function anglesFromMatrix(a){
    const sinY=-a[2][0],cosY=Math.hypot(a[0][0],a[1][0]);
    const y=Math.abs(sinY)<1-1e-12?Math.asin(sinY):Math.atan2(sinY,cosY);
    return cosY>1e-12?
      {x:Math.atan2(a[2][1],a[2][2]),y,z:Math.atan2(a[1][0],a[0][0])}:
      {x:0,y,z:Math.atan2(-a[0][1],a[1][1])};
  }
  function pitchRotation(angles,deltaRad){
    return anglesFromMatrix(multiply(rotation({x:0,y:deltaRad,z:0}),rotation(angles)));
  }

  function cadSignature(part,holeRadiusM){
    return JSON.stringify([part.type,part.catalogId,part.size.x,part.size.y,part.size.z,
      part.sketch,holeRadiusM]);
  }
  function canBuildSolid(part){
    return (!part.catalogId||part.catalogId==="gear-leg"&&part.axleDrilled===true)&&
      (part.type==="box"||part.type==="sketch"||part.type==="brep");
  }
  function canUseSolidOperand(part){
    if(canBuildSolid(part))return true;
    const id=part.catalogId;
    if(id==="frame")return part.type==="sketch"&&Math.min(part.size.x,part.size.y)*.78/2>=.0005;
    if(id==="rib-left"||id==="rib-right")return part.type==="sketch";
    if(id==="gear-leg")return part.type==="box";
    return part.type==="cylinder"&&(!id||["gear-axle","gear-hub","gear-tire","gear-shim-624303065"].includes(id));
  }
  function canConsumeSolidOperand(part,model){
    if(!canUseSolidOperand(part))return false;
    if(model.gear&&VZ.gearAssembly?.active(model)&&VZ.gearAssembly.isPart(part))return false;
    return !Object.values(model.tail?.linkages??{}).some(link=>link.rodId===part.id)&&
      !Object.values(model.aileronDrive?.rods??{}).includes(part.id);
  }
  function checkBrep(brep){
    if(typeof brep?.text!=="string"||brep.text.length>brepPartLimit||
      !/^\s*CASCADE Topology V3, \(c\) Open Cascade\b/.test(brep.text)||typeof brep.mirrored!=="boolean"||
      (brep.scale!==undefined&&!between(brep.scale,.0005,2000)))
      throw Error("Повреждена геометрия STEP. Импортируйте одно тело меньшего размера.");
  }
  function brepSignature(brep){
    const {text,mirrored}=brep;
    const cached=brepIds.get(brep);
    let id=cached?.text===text?cached.id:null;
    if(!id){
      let hash=0xcbf29ce484222325n;
      for(let i=0;i<text.length;i++)hash=BigInt.asUintN(64,(hash^BigInt(text.charCodeAt(i)))*0x100000001b3n);
      id=hash.toString(16);
      brepIds.set(brep,{text,id});
    }
    return brep.scale===undefined?[id,mirrored]:[id,mirrored,brep.scale];
  }
  function brepRecipe({text,mirrored,scale}){
    return scale===undefined?{text,mirrored}:{text,mirrored,scale};
  }
  function checkHoles(holes){
    if(!Array.isArray(holes)||holes.length>12||!holes.every(h=>
      between(h?.x,-2,2)&&between(h?.y,-2,2)&&between(h?.radiusM,.0002,.5)))
      throw Error("Можно задать до 12 отверстий с радиусом от 0,2 до 500 мм.");
  }
  function checkSolidEdge(edge){
    if(!edge||typeof edge.curveType!=="string"||!/^[A-Z_]{3,24}$/.test(edge.curveType)||
      !between(edge.lengthM,1e-7,128)||!Array.isArray(edge.witnessM)||edge.witnessM.length!==5)
      throw Error("Повреждена геометрическая привязка ребра.");
    for(const point of edge.witnessM)checkVector(point,-2,2,"Точка ребра");
  }
  function checkSolidOperations(operations=[],depth=0,budget={operations:0,points:0,bytes:0}){
    if(!Array.isArray(operations)||operations.length>16)
      throw Error("Можно задать до 16 операций с твёрдым телом.");
    budget.operations+=operations.length;
    if(depth>3||budget.operations>64)throw Error("Упростите историю деталей-инструментов.");
    for(const operation of operations){
      switch(operation?.kind){
        case "bore-resize": {
          const {edge,diameterM}=operation;
          checkSolidEdge(edge);
          if(edge.curveType!=="CIRCLE")throw Error("Выберите круглое ребро отверстия.");
          if(!between(diameterM,.0004,1))throw Error("Диаметр отверстия должен быть от 0,4 до 1000 мм.");
          break;
        }
        case "edge-treatment": {
          const {edge,mode,sizeM,chain}=operation;
          if(!["chamfer","fillet"].includes(mode)||!between(sizeM,.0001,2))
            throw Error("Укажите ребро и размер от 0,1 до 2000 мм.");
          checkSolidEdge(edge);
          if(chain!==undefined){
            if(!Array.isArray(chain)||chain.length<2||chain.length>32)throw Error("Касательная цепочка должна содержать от 2 до 32 рёбер.");
            chain.forEach(checkSolidEdge);
          }
          break;
        }
        case "face-offset": {
          const {pointM,normal,distanceM}=operation;
          checkVector(pointM,-2,2,"Точка грани");
          checkVector(normal,-1.00001,1.00001,"Нормаль грани");
          if(!between(Math.abs(distanceM),.0001,2)||Math.abs(Math.hypot(normal.x,normal.y,normal.z)-1)>1e-6)
            throw Error("Введите смещение грани от 0,1 до 2000 мм по модулю.");
          break;
        }
        case "drill": {
          const {centerM,direction,radiusM,lengthM}=operation;
          checkVector(centerM,-2,2,"Центр резца");
          checkVector(direction,-1,1,"Направление резца");
          if(!between(radiusM,.0002,.5)||!between(lengthM,.001,2)||
            Math.abs(Math.hypot(direction.x,direction.y,direction.z)-1)>1e-8||
            axes.some(axis=>Math.abs(centerM[axis])+lengthM*Math.abs(direction[axis])/2+
              radiusM*Math.sqrt(Math.max(0,1-direction[axis]**2))>2+1e-10))
            throw Error("Проверьте направление и габариты цилиндрического резца.");
          break;
        }
        case "split":
        case "symmetry":
          if(!axes.includes(operation.axis)||!between(operation.atM,-2,2)||
            !["negative","positive"].includes(operation.keep))
            throw Error("Укажите координату и сторону плоскости "+(operation.kind==="symmetry"?"симметрии.":"разреза."));
          if(operation.fragmentPointM!==undefined){
            checkVector(operation.fragmentPointM,-2,2,"Точка фрагмента");
            if(operation.kind!=="split"||(operation.fragmentPointM[operation.axis]-operation.atM)*
              (operation.keep==="positive"?1:-1)<-1e-9)throw Error("Точка должна лежать на выбранном фрагменте.");
          }
          break;
        case "union":
        case "subtract":
        case "intersect": {
          const tool=operation.tool;
          if(tool?.body){
            const {body,sourceId,sourceName,positionM,rotationRad}=tool;
            if(typeof sourceId!=="string"||!/^[a-z][a-z0-9-]{0,55}$/i.test(sourceId)||
              typeof sourceName!=="string"||!sourceName.trim()||sourceName.length>80)
              throw Error("Повреждён снимок детали-инструмента.");
            if(body.ellipse!==undefined){
              const {outerM,innerM}=body.ellipse??{};
              const valid=pair=>Array.isArray(pair)&&pair.length===2&&
                between(pair[0],.0005,1)&&between(pair[1],.0005,1);
              if(body.brep!==undefined||body.profile!==undefined||!valid(outerM)||
                (innerM!==undefined&&(!valid(innerM)||innerM[0]>=outerM[0]||innerM[1]>=outerM[1]))||
                !between(body.thicknessM,.0001,2)||!Array.isArray(body.holes)||body.holes.length||
                !Array.isArray(body.operations)||body.operations.length)
                throw Error("Повреждён эллиптический контур детали-инструмента.");
            }else if(body.brep){
              checkBrep(body.brep);
              checkVector(body.sizeM,.001,2,"Габарит тела STEP");
              budget.bytes+=body.brep.text.length;
              if(budget.bytes>brepRecipeLimit)throw Error("Упростите историю импортированных тел. Предел 512 КиБ.");
            }else{
              if(!between(body.thicknessM,.001,2)||!Array.isArray(body.profile)||
                body.profile.length<3||body.profile.length>64||
                !body.profile.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>between(n,-2,2))))
                throw Error("Повреждён контур детали-инструмента.");
              budget.points+=body.profile.length;
              if(budget.points>512)throw Error("Упростите контуры деталей-инструментов.");
            }
            checkVector(positionM,-4,4,"Смещение детали-инструмента");
            checkVector(rotationRad,-Math.PI,Math.PI,"Поворот детали-инструмента");
            checkHoles(body.holes);
            if(!Array.isArray(body.operations))throw Error("Повреждена история детали-инструмента.");
            checkSolidOperations(body.operations,depth+1,budget);
            break;
          }
          const {sizeM,centerM}=operation.tool||{};
          checkVector(sizeM,.001,2,"Размер инструмента (от 1 до 2000 мм)");
          checkVector(centerM,-2,2,"Центр инструмента");
          if(axes.some(axis=>Math.abs(centerM[axis])+sizeM[axis]/2>2))
            throw Error("Брусок-инструмент должен помещаться в пределах ±2000 мм от начала координат.");
          break;
        }
        default:
          throw Error("Неизвестная операция с твёрдым телом.");
      }
    }
    return operations;
  }
  function solidVolumeBound(initial,operations){
    return operations.reduce((sum,{kind,tool,distanceM,sizeM})=>{
      if(kind==="symmetry")return sum*2;
      if(kind==="face-offset"&&distanceM>0)return sum+48*distanceM;
      if(kind==="edge-treatment")return sum+48*sizeM;
      if(kind!=="union")return sum;
      if(!tool.body)return sum+tool.sizeM.x*tool.sizeM.y*tool.sizeM.z;
      if(tool.body.ellipse){
        const [rx,ry]=tool.body.ellipse.outerM;
        return sum+4*rx*ry*tool.body.thicknessM;
      }
      if(tool.body.brep){
        const {x,y,z}=tool.body.sizeM;
        return sum+solidVolumeBound(x*y*z,tool.body.operations);
      }
      const {profile,thicknessM,operations:nested}=tool.body;
      const extent=axis=>{
        const coordinates=profile.map(point=>point[axis]);
        return Math.max(...coordinates)-Math.min(...coordinates);
      };
      return sum+solidVolumeBound(extent(0)*extent(1)*thicknessM,nested);
    },initial);
  }
  function checkSolidSection(section,allowed){
    if(section==null)return;
    const {zM,loops}=section;
    if(!allowed||!between(zM,-2,2)||!Array.isArray(loops)||!loops.length||
      loops.length>128||!loops.every(loop=>Array.isArray(loop)&&loop.length>=3&&loop.length<=24000&&
        loop.every(point=>Array.isArray(point)&&point.length===2&&point.every(value=>between(value,-2,2))))||
      loops.reduce((sum,loop)=>sum+loop.length,0)>24000)
      throw Error("Повреждено сечение точного тела.");
  }
  function solidSignature(part,holes,operations=[]){
    const vector=point=>axes.map(axis=>point[axis]);
    const edgeRow=({curveType,lengthM,witnessM})=>[curveType,lengthM,witnessM.map(vector)];
    const holeRows=items=>items.map(({x,y,radiusM})=>[x,y,radiusM]);
    const operationRows=items=>items.map(operation=>{
      if(planeOperations.has(operation.kind))return [operation.kind,operation.axis,operation.atM,operation.keep,
        ...(operation.fragmentPointM?[vector(operation.fragmentPointM)]:[])];
      if(operation.kind==="bore-resize")return [operation.kind,operation.diameterM,...edgeRow(operation.edge)];
      if(operation.kind==="face-offset")return [operation.kind,vector(operation.pointM),vector(operation.normal),operation.distanceM];
      if(operation.kind==="edge-treatment")return [operation.kind,operation.mode,operation.sizeM,...edgeRow(operation.edge),
        ...(operation.chain?[operation.chain.map(edgeRow)]:[])];
      if(operation.kind==="drill")return [operation.kind,vector(operation.centerM),vector(operation.direction),operation.radiusM,operation.lengthM];
      const tool=operation.tool;
      if(!tool.body)return [operation.kind,...vector(tool.sizeM),...vector(tool.centerM)];
      const {body,sourceId,sourceName,positionM,rotationRad}=tool;
      if(body.brep)return [operation.kind,sourceId,sourceName,vector(positionM),vector(rotationRad),
        brepSignature(body.brep),vector(body.sizeM),holeRows(body.holes),operationRows(body.operations)];
      return [operation.kind,sourceId,sourceName,vector(positionM),vector(rotationRad),
        body.ellipse?["ellipse",body.ellipse.outerM,body.ellipse.innerM??null]:body.profile,
        body.thicknessM,holeRows(body.holes),operationRows(body.operations)];
    });
    const fields=[part.type,part.size.x,part.size.y,part.size.z,part.sketch,holeRows(holes)];
    if(part.brep)fields.push(brepSignature(part.brep));
    if(operations.length)fields.push(operationRows(operations));
    const signature=JSON.stringify(fields);
    if(signature.length>48000)throw Error("История точного тела слишком велика.");
    return signature;
  }
  function solidInput(part,holes,operations=[]){
    const sketch=checkPart(part);
    if(!canBuildSolid(part))throw Error("Выберите брусок, деталь из эскиза или тело STEP.");
    checkHoles(holes);
    checkSolidOperations(operations,0,{operations:0,points:0,bytes:part.brep?.text.length||0});
    const {x,y,z}=part.size;
    if(part.brep)return {brep:brepRecipe(part.brep),sizeM:{x,y,z},holes,operations};
    return profileInput(sketch,x,y,z,holes,operations);
  }
  function profileInput(sketch,x,y,z,holes,operations){
    const profile=sketch?sketch.points.map(p=>[p.x*x,p.y*y]):
      [[-x/2,-y/2],[x/2,-y/2],[x/2,y/2],[-x/2,y/2]];
    return {profile,thicknessM:z,holes,operations};
  }
  function activeCad(part){
    const cad=part.cad;
    if(!cad)return null;
    const signature=cad.kind==="profile-solid"?solidSignature(part,cad.holes,cad.operations):cadSignature(part,cad.holeRadiusM);
    return cad.signature===signature?cad:null;
  }

  function properties(part) {
    const sketch=checkPart(part);
    const cad=activeCad(part);
    const {x,y,z}=part.size;
    let volume=x*y*z, xx=x*x/12, yy=y*y/12, zz=z*z/12, xy=0;
    if (part.type==="cylinder") {
      volume*=Math.PI/4; xx=x*x/16; yy=y*y/16;
    } else if (part.type==="sphere") {
      volume*=Math.PI/6; xx=x*x/20; yy=y*y/20; zz=z*z/20;
    } else if (sketch) {
      volume*=sketch.area; xx=x*x*sketch.xx; yy=y*y*sketch.yy; xy=x*y*sketch.xy;
    }
    if(part.catalogId==="frame"){
      const inner=.78;
      volume=x*y*z*Math.PI/4*(1-inner*inner);
      xx=x*x*(1+inner*inner)/16;
      yy=y*y*(1+inner*inner)/16;
    }
    const bore=VZ.gearAssembly?.bore(part);
    if(bore!==undefined){
      volume-=bore*bore*z*Math.PI/4;
      xx=(x*x*x*y-bore**4)/(16*(x*y-bore*bore));
      yy=(x*y*y*y-bore**4)/(16*(x*y-bore*bore));
    }
    let sparCenter;
    if(part.catalogId?.startsWith("spar-")){
      const path=part.sparPath,length=path?path.at(-1).y-path[0].y:y;
      volume=x*length*z*(.32*.56+2*.22);
      if(path)sparCenter=Object.fromEntries(axes.map(axis=>[axis,path.slice(1).reduce((sum,p,i)=>sum+
        (p[axis]+path[i][axis])*.5*(p.y-path[i].y)/length,0)]));
    }
    if(part.catalogId?.startsWith("aileron-"))volume=x*y*z*.57;
    if(part.catalogId==="propeller")volume=x*y*z*.43;
    if(part.catalogId==="electric-drive")volume=x*y*z*.70;
    if(cad)volume=cad.volumeM3;
    const mass=part.mass ?? volume*densities[part.material];
    // Diagonal of R*covariance*Rᵀ. The in-plane cross moment matters for asymmetric sketches.
    const matrix=rotation(part.rotation);
    const moment=matrix.map(([a,b,c])=>a*a*xx+b*b*yy+c*c*zz+2*a*b*xy);
    const local=cad?.centroidM||sparCenter||{x:0,y:0,z:0};
    const center={};
    for(let i=0;i<3;i++)center[axes[i]]=part.position[axes[i]]+
      matrix[i][0]*local.x+matrix[i][1]*local.y+matrix[i][2]*local.z;
    let inertia={xx:mass*(moment[1]+moment[2]),yy:mass*(moment[0]+moment[2]),zz:mass*(moment[0]+moment[1])};
    if(cad?.kind==="profile-solid"){
      const {xx,yy,zz,xy,xz,yz}=cad.inertiaM2;
      const world=multiply(multiply(matrix,[[xx,xy,xz],[xy,yy,yz],[xz,yz,zz]]),transpose(matrix));
      inertia={xx:mass*world[0][0],yy:mass*world[1][1],zz:mass*world[2][2],
        xy:mass*world[0][1],xz:mass*world[0][2],yz:mass*world[1][2]};
    }
    return {volume,mass,center,inertia};
  }

  function mesh(part,lite=false) {
    const sketch=checkPart(part), matrix=rotation(part.rotation);
    const cad=lite&&part.cad?.kind!=="profile-solid"?null:activeCad(part);
    if(cad){
      const vertices=cad.mesh.vertices,indices=cad.mesh.triangles,verts=[],faces=[];
      for(let i=0;i<vertices.length;i+=3){
        const point={};
        for(let a=0;a<3;a++)point[axes[a]]=part.position[axes[a]]+
          matrix[a][0]*vertices[i]+matrix[a][1]*vertices[i+1]+matrix[a][2]*vertices[i+2];
        verts.push(point);
      }
      for(let i=0;i<indices.length;i+=3)faces.push({v:indices.slice(i,i+3),group:"custom",color:part.color});
      return {verts,faces};
    }
    const verts=[], faces=[], segments=lite?12:part.catalogId?48:24;
    function vertex(x,y,z) {
      const v={};
      for (let i=0;i<3;i++) v[axes[i]]=part.position[axes[i]]+matrix[i][0]*x+matrix[i][1]*y+matrix[i][2]*z;
      verts.push(v);
      return verts.length-1;
    }
    const face=(indices,color=part.color)=>faces.push({v:indices,group:"custom",color});
    function sides(lower,upper) {
      for(let i=0;i<lower.length;i++){
        const j=(i+1)%lower.length;
        face([lower[i],lower[j],upper[j],upper[i]]);
      }
    }
    const {x,y,z}=part.size;
    function box(cx,cy,cz,sx,sy,sz,color){
      const v=[];
      for(const zz of [-1,1])for(const yy of [-1,1])for(const xx of [-1,1])
        v.push(vertex(cx+xx*sx/2,cy+yy*sy/2,cz+zz*sz/2));
      for(const ids of [[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]])
        face(ids.map(i=>v[i]),color);
    }
    function cylinder(cx,cy,cz,rx,ry,depth,color,count=segments){
      const low=[],high=[];
      for(let i=0;i<count;i++){
        const theta=i*2*Math.PI/count,px=cx+rx*Math.cos(theta),py=cy+ry*Math.sin(theta);
        low.push(vertex(px,py,cz-depth/2));high.push(vertex(px,py,cz+depth/2));
      }
      face([...low].reverse(),color);face(high,color);sides(low,high);
      for(let i=faces.length-count;i<faces.length;i++)if(faces[i])faces[i].color=color;
    }
    function annulus(cx,cy,cz,rx,ry,inside,depth,outerColor,sideColor,insideY=inside){
      const count=segments,lo=[],li=[],ho=[],hi=[];
      const innerX=rx*inside,innerY=ry*insideY;
      for(let i=0;i<count;i++){
        const a=i*2*Math.PI/count,u=Math.cos(a),v=Math.sin(a);
        lo.push(vertex(cx+rx*u,cy+ry*v,cz-depth/2));
        li.push(vertex(cx+innerX*u,cy+innerY*v,cz-depth/2));
        ho.push(vertex(cx+rx*u,cy+ry*v,cz+depth/2));
        hi.push(vertex(cx+innerX*u,cy+innerY*v,cz+depth/2));
      }
      for(let i=0;i<count;i++){
        const j=(i+1)%count;
        face([lo[i],lo[j],ho[j],ho[i]],outerColor);
        face([li[j],li[i],hi[i],hi[j]],outerColor);
        face([lo[j],lo[i],li[i],li[j]],sideColor);
        face([ho[i],ho[j],hi[j],hi[i]],sideColor);
      }
    }
    function loft(rings,color){
      const ids=rings.map(r=>r.map(p=>vertex(p.x,p.y,p.z)));
      face([...ids[0]].reverse(),color);
      for(let i=1;i<ids.length;i++){
        for(let j=0;j<ids[i].length;j++){
          const k=(j+1)%ids[i].length;
          face([ids[i-1][j],ids[i-1][k],ids[i][k],ids[i][j]],color);
        }
      }
      face(ids.at(-1),color);
    }
    const kind=catalog.find(item=>item.id===part.catalogId)?.kind;
    const bore=VZ.gearAssembly?.bore(part);
    if(bore!==undefined){
      annulus(0,0,0,x/2,y/2,bore/x,z,part.color,part.color,bore/y);
      const hardware=VZ.gearRetainers?.profile(part.catalogId);
      if(hardware?.screw){
        const start=bore/2+(part.retainerTight ? 0 : .0005),count=12;
        const rings=[start,start+.003].map(cx=>Array.from({length:count},(_,i)=>{
          const a=i*2*Math.PI/count;
          return vertex(cx,.001*Math.cos(a),.001*Math.sin(a));
        }));
        face([...rings[0]].reverse(),"#454f55");face(rings[1],"#414b51");sides(...rings);
      }
      return {verts,faces};
    }
    const equipment=VZ.equipmentPassports?.get(part.catalogId);
    if(equipment){
      box(0,0,-z*.07,x,y,z*.86,part.color);
      if(kind==="servo"){
        cylinder(x*.22,0,z*.43,y*.34,y*.34,z*.14,"#c5c9bd",lite?8:16);
      }else{
        box(0,0,z*.43,x*.91,y*.91,z*.14,kind==="battery"?"#c48043":kind==="esc"?"#536b60":"#516063");
        if(!lite)for(const t of [-.30,-.18,-.06,.06,.18,.30])
          box(x*.468,t*y,-z*.08,x*.064,y*.050,z*.22,t<0?"#ca8b67":"#b5b9ae");
      }
      return {verts,faces};
    }
    if(kind==="frame"){
      annulus(0,0,0,x/2,y/2,.78,z,part.color,"#ad8d61");
      return {verts,faces};
    }
    if(kind==="spar"){
      if(part.sparPath){
        const section=[[-.5,-.5],[.5,-.5],[.5,-.28],[.16,-.28],[.16,.28],[.5,.28],[.5,.5],[-.5,.5],[-.5,.28],[-.16,.28],[-.16,-.28],[-.5,-.28]];
        const rings=part.sparPath.map(p=>section.map(([u,v])=>({x:p.x+u*x,y:p.y,z:p.z+v*z})));
        const rows=rings.map(ring=>ring.map(p=>vertex(p.x,p.y,p.z)));
        for(let i=1;i<rows.length;i++)sides(rows[i-1],rows[i]);
        const triangles=triangulate(section.map(([x,y])=>({x,y})));
        for(const [a,b,c] of triangles){face([rows[0][a],rows[0][b],rows[0][c]]);face([rows.at(-1)[c],rows.at(-1)[b],rows.at(-1)[a]]);}
        return {verts,faces};
      }
      box(0,0,0,x*.32,y,z*.56,part.color);
      box(0,0,z*.39,x,y,z*.22,"#b29061");
      box(0,0,-z*.39,x,y,z*.22,"#b29061");
      return {verts,faces};
    }
    if(kind==="aileron"){
      const section=(at,scale)=>[
        {x:-x*.5*scale,y:at,z:-z*.45},{x:x*.34*scale,y:at,z:-z*.30},
        {x:x*.5*scale,y:at,z:0},{x:x*.34*scale,y:at,z:z*.30},
        {x:-x*.5*scale,y:at,z:z*.45}];
      loft([section(-y/2,.88),section(0,1),section(y/2,.74)],part.color);
      if(!lite){
        for(const t of [-.35,.35])cylinder(-x*.45,t*y,0,z*.18,z*.18,z*.7,"#80694b",8);
      }
      return {verts,faces};
    }
    if(kind==="motor"){
      cylinder(0,0,0,x*.48,y*.48,z*.70,"#5b6467");
      cylinder(0,0,-z*.37,x*.43,y*.43,z*.14,"#313d40");
      cylinder(0,0,z*.37,x*.43,y*.43,z*.14,"#849193");
      cylinder(0,0,-z*.53,x*.12,y*.12,z*.32,"#c5c7bb",lite?8:16);
      if(!lite)for(const t of [-.17,0,.17])
        annulus(0,0,t*z,x*.485,y*.485,.91,z*.045,"#838f90","#657175");
      return {verts,faces};
    }
    if(kind==="propeller"){
      for(const sign of [-1,1]){
        const rings=[];
        for(const [t,w,twist] of [[.06,.28,-.27],[.20,.52,-.16],[.5,.70,0],[.82,.47,.15],[1,.08,.24]]){
          const cx=sign*x*.5*t,half=y*w*.5,thick=z*(.6-.35*t)*.5;
          rings.push([
            {x:cx,y:-half,z:-thick+twist*half},
            {x:cx,y:half,z:-thick-twist*half},
            {x:cx,y:half,z:thick-twist*half},
            {x:cx,y:-half,z:thick+twist*half}
          ]);
        }
        loft(rings,part.color);
      }
      cylinder(0,0,0,y*.6,y*.6,z*2.2,"#42494b",lite?8:16);
      return {verts,faces};
    }
    if(kind==="wheel"){
      annulus(0,0,0,x*.5,y*.5,.38,z,"#202929","#343c3b");
      cylinder(0,0,0,x*.18,y*.18,z*1.06,"#b7b9ae",lite?8:16);
      if(!lite)annulus(0,0,z*.535,x*.19,y*.19,.3,z*.04,"#626b6b","#85908e");
      return {verts,faces};
    }
    if(kind==="battery"||kind==="controller"){
      box(0,0,0,x,y,z,part.color);
      if(!lite){
        box(0,0,z*.502,x*.72,y*.55,z*.025,kind==="battery"?"#d5e5d9":"#253838");
        for(const sign of [-1,1]){
          box(sign*x*.31,0,z*.55,x*.13,y*.22,z*.13,kind==="battery"?"#aeb7a7":"#c9b17c");
        }
        if(kind==="controller")for(const t of [-.22,-.08,.08,.22])
          box(t*x,0,z*.58,x*.045,y*.21,z*.04,"#8ca09a");
      }
      return {verts,faces};
    }
    if(kind==="nose"){
      const rings=[];
      for(const [u,r] of [[-.5,.05],[-.3,.44],[0,.82],[.3,1],[.5,.95]]){
        const ring=[];
        for(let i=0;i<segments;i++){
          const a=2*Math.PI*i/segments;
          ring.push({x:u*x,y:Math.cos(a)*y*r/2,z:Math.sin(a)*z*r/2});
        }
        rings.push(ring);
      }
      loft(rings,part.color);
      return {verts,faces};
    }
    if (part.type==="sphere") {
      const south=vertex(0,0,-z/2), latitudeBands=segments/2;
      let previous;
      for(let band=1;band<latitudeBands;band++){
        const lat=Math.PI*(band/latitudeBands-.5);
        const ring=Array.from({length:segments},(_,i)=>{
          const lon=2*Math.PI*i/segments;
          return vertex(x*Math.cos(lat)*Math.cos(lon)/2,y*Math.cos(lat)*Math.sin(lon)/2,z*Math.sin(lat)/2);
        });
        if(previous) sides(previous,ring);
        else for(let i=0;i<segments;i++) face([south,ring[(i+1)%segments],ring[i]]);
        previous=ring;
      }
      const north=vertex(0,0,z/2);
      for(let i=0;i<segments;i++)face([north,previous[i],previous[(i+1)%segments]]);
    } else {
      let points;
      if(sketch) points=sketch.points;
      else if(part.type==="box") points=[{x:-.5,y:-.5},{x:.5,y:-.5},{x:.5,y:.5},{x:-.5,y:.5}];
      else points=Array.from({length:segments},(_,i)=>({x:Math.cos(2*Math.PI*i/segments)/2,y:Math.sin(2*Math.PI*i/segments)/2}));
      const lower=points.map(p=>vertex(p.x*x,p.y*y,-z/2)), upper=points.map(p=>vertex(p.x*x,p.y*y,z/2));
      const caps=sketch?sketch.triangles:Array.from({length:points.length-2},(_,i)=>[0,i+1,i+2]);
      for(const [a,b,c] of caps){face([lower[c],lower[b],lower[a]]);face([upper[a],upper[b],upper[c]]);}
      sides(lower,upper);
    }
    return {verts,faces};
  }

  // Each site is attached to the actual parametric aircraft. A wing site reads
  // the installed outline at the requested span station, including a drawn
  // planform, rather than using a fixed rectangular wing approximation.
  function mountPoint(model,mount,part){
    if(!mount)return null;
    if(mount.surface==="motorRear"){
      const prop=model.prop,passports=VZ.drivePassports,profile=prop?.installed&&passports?.get(prop.passportId);
      if(!profile||profile.rearMount.id!==mount.pattern)return null;
      return {x:passports.rearFace(prop,profile)+(part?.size.z||0)/2,y:0,z:0};
    }
    const f=model.fuselage;
    if(mount.surface==="fuselage")
      return VZ.core.hasFuselage(model) ? {x:f.length*mount.station,y:0,z:0} : null;
    if(mount.surface==="tail")return model.tail.installed?
      {x:f.tailStation+model.tail.hChord*mount.station,y:0,z:model.tail.mountZ||0}:null;
    const wing=VZ.core.wingGeometry(model),left=mount.surface==="wingL",panel=left?wing.left:wing.right;
    if(!panel?.outline?.length||panel.scale<=0)return null;
    if(model.wing.spanSections){
      const C=VZ.core,s=C.spanSection(model.wing,wing,left?"left":"right",mount.station);
      if(!s)return null;
      if(/^rib-(left|right)$/.test(part?.catalogId)){
        const center=ribCenter(model.wing.airfoil);
        return C.spanPoint(s,mount.chord+center.x-.43,s.chord*center.z);
      }
      return C.spanPoint(s,mount.chord);
    }
    const sign=left?-1:1,physicalY=sign*panel.reach*mount.station,rawY=physicalY/panel.scale;
    const hits=[];
    for(let i=0;i<panel.outline.length;i++){
      const a=panel.outline[i],b=panel.outline[(i+1)%panel.outline.length];
      if(Math.abs(a.y-b.y)<1e-9){if(Math.abs(a.y-rawY)<1e-9)hits.push(a.x,b.x);continue;}
      const t=(rawY-a.y)/(b.y-a.y);
      if(t>=-1e-8&&t<=1+1e-8)hits.push(a.x+(b.x-a.x)*t);
    }
    if(hits.length<2)return null;
    const le=Math.min(...hits),te=Math.max(...hits);
    const incidence=(model.wing.incidence||0)+mount.station*(model.wing.twist||0);
    return {x:le+(te-le)*mount.chord,y:physicalY,
      z:(model.wing.mountZ||0)+Math.abs(physicalY)*Math.tan(model.wing.dihedral)-
        (te-le)*(mount.chord-.25)*Math.sin(incidence)};
  }
  function reshapeSpar(part,model){
    if(!part.mount||!part.catalogId?.startsWith("spar-"))return part;
    if(!model.wing.spanSections){
      if(!part.sparPath)return part;
      const next={...part,attachPoints:[{id:"root",position:dot(0,-part.size.y/2,0)},{id:"tip",position:dot(0,part.size.y/2,0)}]};
      delete next.sparPath;return next;
    }
    const g=VZ.core.wingGeometry(model),side=part.mount.surface==="wingL"?"left":"right",reach=g[side].reach;
    if(!reach)return part;
    const {station,chord}=part.mount,delta=part.size.y/(2*reach);
    const first=Math.max(0,station-delta),last=Math.min(1,station+delta),center=mountPoint(model,part.mount);
    const stations=[first,...VZ.core.spanStations(model.wing,g,side).filter(t=>t>first+1e-9&&t<last-1e-9),last];
    const path=stations.map(t=>{
      const C=VZ.core,s=C.spanSection(model.wing,g,side,t),p=C.spanPoint(s,chord);
      return dot(p.x-center.x,p.y-center.y,p.z-center.z);
    }).sort((a,b)=>a.y-b.y);
    if(JSON.stringify(path)===JSON.stringify(part.sparPath))return part;
    const ends=side==="left"?[path.at(-1),path[0]]:[path[0],path.at(-1)];
    return {...part,sparPath:path,attachPoints:[{id:"root",position:ends[0]},{id:"tip",position:ends[1]}]};
  }
  function resolvedPart(part,model,seen=new Set()){
    if(part.joint){
      if(seen.has(part.id))throw Error("Соединения деталей образуют цикл.");
      const next=new Set(seen);next.add(part.id);
      const rawParent=model.parts?.find(p=>p.id===part.joint.parentId);
      if(!rawParent)throw Error("В соединении отсутствует ведущая деталь.");
      const parent=resolvedPart(rawParent,model,next),matrix=rotation(parent.rotation);
      const offset=rotateVector(matrix,part.joint.offset);
      return {...part,position:Object.fromEntries(axes.map(axis=>[axis,parent.position[axis]+offset[axis]])),
        rotation:anglesFromMatrix(multiply(matrix,rotation(part.joint.rotation)))};
    }
    if(!part.mount)return part;
    const point=mountPoint(model,part.mount,part);
    if(!point)return part;
    const offset=part.mount.offset;
    return {...part,position:{x:point.x+offset.x,y:point.y+offset.y,z:point.z+offset.z}};
  }
  function motorMountFit(part,model){
    if(part.mount?.surface!=="motorRear")return null;
    const D=VZ.drivePassports,prop=model.prop,profile=prop.installed&&D.get(prop.passportId);
    if(!profile||profile.rearMount.id!==part.mount.pattern)
      return {ok:false,text:"Фланец двигателя недоступен."};
    const {position,rotation:angles}=resolvedPart(part,model),matrix=rotation(angles),face=D.rearFace(prop,profile);
    const tolerance=.000001;
    if(Math.hypot(matrix[1][2],matrix[2][2])>tolerance||Math.abs(position.x-part.size.z/2-face)>tolerance)
      return {ok:false,text:"Пластина отходит от фланца. Проверьте смещение и поворот."};
    const cad=activeCad(part);
    if(cad?.kind!=="profile-solid"||cad.operations?.length)
      return {ok:false,text:"После изменения тела проверьте посадку и сквозные отверстия."};
    const inverse=transpose(matrix);
    const required=[...D.fastenerCentres(profile.rearMount).map(([y,z])=>[y/1000,z/1000,.0015,-tolerance]),
      [0,0,profile.shaftDiameter/2,0]];
    const matched=new Set();
    for(const [y,z,radius,minGap] of required){
      const local=rotateVector(inverse,{x:face-position.x,y:y-position.y,z:z-position.z});
      const index=cad.holes.findIndex((hole,i)=>!matched.has(i)&&
        hole.radiusM-Math.hypot(hole.x-local.x,hole.y-local.y)-radius>minGap);
      if(index<0)
        return {ok:false,text:"Отверстия пластины не совпадают с винтами или валом двигателя."};
      matched.add(index);
    }
    return {ok:true,text:"Задний фланец двигателя · отверстия совпадают по модели."};
  }
  function jointFromWorld(part,model,parentId,anchor=part.joint?.parentId===parentId?part.joint.anchor:undefined){
    if(parentId===part.id)throw Error("Нельзя соединить деталь с самой собой.");
    const rawParent=model.parts?.find(p=>p.id===parentId);
    if(!rawParent)throw Error("Ведущая деталь не найдена.");
    const parent=resolvedPart(rawParent,model),world=resolvedPart(part,model);
    const inverse=transpose(rotation(parent.rotation));
    const delta=Object.fromEntries(axes.map(axis=>[axis,world.position[axis]-parent.position[axis]]));
    return {...part,mount:null,supportConflict:undefined,position:{...world.position},rotation:{...world.rotation},
      joint:{parentId,offset:rotateVector(inverse,delta),
        rotation:anglesFromMatrix(multiply(inverse,rotation(world.rotation))),...(anchor?{anchor}:{})}};
  }
  function groupRoots(model,ids){
    const byId=new Map(model.parts.map(part=>[part.id,part]));
    return model.parts.filter(part=>{
      if(!ids.has(part.id))return false;
      let parent=byId.get(part.joint?.parentId);
      while(parent){
        if(ids.has(parent.id))return false;
        parent=byId.get(parent.joint?.parentId);
      }
      return true;
    });
  }

  function transformGroup(model,ids,{offset,turn}){
    const roots=groupRoots(model,ids);
    const fixed=roots.find(part=>part.joint?.anchor);
    if(fixed)throw Error("Добавьте опору в группу: "+model.parts.find(part=>part.id===fixed.joint.parentId).name);
    let matrix,guide;
    if(turn){
      const {axis,angle,reference}=turn;
      const unit=Object.fromEntries(axes.map(key=>[key,Number(key===axis)]));
      const angles=Object.fromEntries(axes.map(key=>[key,unit[key]*angle]));
      const ref=reference&&model.parts.find(part=>part.id===reference&&ids.has(part.id));
      const basis=ref?rotation(resolvedPart(ref,model).rotation):null;
      matrix=basis?multiply(multiply(basis,rotation(angles)),transpose(basis)):rotation(angles);
      const selected=model.parts.filter(part=>ids.has(part.id)).map(part=>resolvedPart(part,model).position);
      const pivot=turn.pivot??Object.fromEntries(axes.map(key=>[key,
        selected.reduce((sum,point)=>sum+point[key],0)/selected.length]));
      guide={pivot,axis,direction:basis?rotateVector(basis,unit):unit};
      if(angle===0)return {model,guide};
    }
    const rootIds=new Set(roots.map(part=>part.id));
    const parts=model.parts.map(part=>{
      if(!rootIds.has(part.id))return part;
      const world=resolvedPart(part,model);
      const origin=guide?.pivot;
      const delta=matrix?rotateVector(matrix,Object.fromEntries(axes.map(key=>[key,world.position[key]-origin[key]]))):offset;
      const position=Object.fromEntries(axes.map(key=>[key,(origin??world.position)[key]+delta[key]]));
      const next={...part,position,rotation:matrix?anglesFromMatrix(multiply(matrix,rotation(world.rotation))):world.rotation};
      if(part.joint)return jointFromWorld({...next,joint:null},model,part.joint.parentId);
      if(!part.mount)return next;
      const mount={...part.mount,offset:Object.fromEntries(axes.map(key=>[key,part.mount.offset[key]+position[key]-world.position[key]]))};
      return {...next,mount};
    });
    validate(parts);
    return {model:{...model,parts},guide};
  }

  function groupScaleIssue(model,ids){
    const locked=model.parts.find(part=>ids.has(part.id)&&(part.catalogId||part.controlRod||part.mount?.surface==="motorRear"));
    if(locked)return "Снимите выбор с детали «"+locked.name+"». Её размеры задаёт конструкция или паспорт.";
    const anchored=model.parts.find(part=>ids.has(part.id)&&part.joint?.anchor&&!ids.has(part.joint.parentId));
    if(anchored)return "Добавьте опору в группу: "+model.parts.find(part=>part.id===anchored.joint.parentId).name;
    return "";
  }

  function scaleSolid(part,next,factor){
    const metre=n=>n*factor;
    const vector=point=>Object.fromEntries(axes.map(axis=>[axis,metre(point[axis])]));
    const edge=item=>({...item,lengthM:metre(item.lengthM),witnessM:item.witnessM.map(vector)});
    const holes=items=>items.map(({x,y,radiusM})=>({x:metre(x),y:metre(y),radiusM:metre(radiusM)}));
    const brep=source=>{
      const scaled={...source,scale:metre(source.scale??1)};
      if(scaled.scale===1)delete scaled.scale;
      return scaled;
    };
    function operations(items){
      return items.map(operation=>{
        if(planeOperations.has(operation.kind))return {...operation,atM:metre(operation.atM),
          ...(operation.fragmentPointM&&{fragmentPointM:vector(operation.fragmentPointM)})};
        if(operation.kind==="bore-resize")return {...operation,diameterM:metre(operation.diameterM),edge:edge(operation.edge)};
        if(operation.kind==="face-offset")return {...operation,pointM:vector(operation.pointM),distanceM:metre(operation.distanceM)};
        if(operation.kind==="edge-treatment"){
          return {...operation,sizeM:metre(operation.sizeM),edge:edge(operation.edge),
            ...(operation.chain?{chain:operation.chain.map(edge)}:{})};
        }
        if(operation.kind==="drill")return {...operation,centerM:vector(operation.centerM),radiusM:metre(operation.radiusM),lengthM:metre(operation.lengthM)};
        const {tool}=operation;
        if(!tool.body)return {...operation,tool:{sizeM:vector(tool.sizeM),centerM:vector(tool.centerM)}};
        const {body}=tool;
        const input=body.brep?{brep:brep(body.brep),sizeM:vector(body.sizeM)}:body.ellipse?
          {ellipse:{outerM:body.ellipse.outerM.map(metre),...(body.ellipse.innerM&&{innerM:body.ellipse.innerM.map(metre)})},thicknessM:metre(body.thicknessM)}:
          {profile:body.profile.map(point=>point.map(metre)),thicknessM:metre(body.thicknessM)};
        return {...operation,tool:{...tool,positionM:vector(tool.positionM),body:{...input,
          holes:holes(body.holes),operations:operations(body.operations)}}};
      });
    }
    const cad=activeCad(part),scaledHoles=holes(cad.holes),scaledOps=operations(cad.operations??[]);
    if(part.brep)next.brep=brep(part.brep);
    const inertiaM2=Object.fromEntries(Object.entries(cad.inertiaM2).map(([key,value])=>[key,value*factor**2]));
    next.cad={...cad,holes:scaledHoles,operations:scaledOps,signature:solidSignature(next,scaledHoles,scaledOps),
      volumeM3:cad.volumeM3*factor**3,centroidM:vector(cad.centroidM),inertiaM2,
      mesh:{...cad.mesh,vertices:cad.mesh.vertices.map(metre)}};
    if(cad.section)next.cad.section={zM:metre(cad.section.zM),loops:cad.section.loops.map(loop=>loop.map(point=>point.map(metre)))};
  }

  function scaleGroup(model,ids,factor,pivot){
    if(!Number.isFinite(factor)||factor<=0)throw Error("Введите масштаб больше 0 %.");
    const issue=groupScaleIssue(model,ids);
    if(issue)throw Error(issue);
    const originals=new Map(resolvedParts(model).map(part=>[part.id,part]));
    const selected=[...originals.values()].filter(part=>ids.has(part.id));
    if(!selected.length)return {model};
    pivot??=Object.fromEntries(axes.map(axis=>[axis,selected.reduce((sum,part)=>sum+part.position[axis],0)/selected.length]));
    const guide={pivot};
    if(factor===1)return {model,guide};
    const scale=point=>Object.fromEntries(axes.map(axis=>[axis,point[axis]*factor]));
    const world=new Map(),updated=new Map(),byId=new Map(model.parts.map(part=>[part.id,part]));
    function edit(part){
      if(updated.has(part.id))return updated.get(part.id);
      const prior=originals.get(part.id),selected=ids.has(part.id),joint=part.joint;
      if(joint)edit(byId.get(joint.parentId));
      let next=part,position=prior.position;
      if(selected){
        position=Object.fromEntries(axes.map(axis=>[axis,pivot[axis]+(position[axis]-pivot[axis])*factor]));
        next={...part,size:scale(part.size),position};
        if(part.attachPoints)next.attachPoints=part.attachPoints.map(point=>({...point,position:scale(point.position)}));
        if(part.cad)scaleSolid(part,next,factor);
        if(part.mount){
          const at=mountPoint(model,part.mount,next);
          if(!at)throw Error("Поверхность крепления недоступна: "+part.name);
          next.mount={...part.mount,offset:Object.fromEntries(axes.map(axis=>[axis,position[axis]-at[axis]]))};
        }
      }
      if(joint){
        const parent=world.get(joint.parentId),basis=rotation(parent.rotation),anchor=joint.anchor;
        let offset=joint.offset;
        if(selected)offset=rotateVector(transpose(basis),Object.fromEntries(axes.map(axis=>[axis,position[axis]-parent.position[axis]])));
        if(anchor&&ids.has(joint.parentId)){
          const point=scale(anchor.point);
          if(!selected)offset=Object.fromEntries(axes.map(axis=>[axis,offset[axis]+point[axis]-anchor.point[axis]]));
          next={...next,joint:{...joint,offset,anchor:{...anchor,point}}};
        }else if(selected)next.joint={...joint,offset};
        const relative=rotateVector(basis,offset);
        position=Object.fromEntries(axes.map(axis=>[axis,parent.position[axis]+relative[axis]]));
      }
      if(next!==part){
        try{checkPart(next);}
        catch(error){throw Error(part.name+" — "+error.message,{cause:error});}
      }
      world.set(part.id,{position,rotation:prior.rotation});
      updated.set(part.id,next);
      return next;
    }
    return {model:{...model,parts:model.parts.map(edit)},guide};
  }
  const difference=(a,b)=>axes.map(axis=>a[axis]-b[axis]);
  const scalar=(a,b)=>a.reduce((sum,value,i)=>sum+value*b[i],0);
  function faceStillExists(local,point,normal){
    const vertices=local.verts, direction=normal&&axes.map(axis=>normal[axis]), tolerance=normal ? .00012 : 1e-8;
    for(const {v} of local.faces){
      const a=vertices[v[0]], p=difference(point,a);
      for(let i=1;i+1<v.length;i++){
        const u=difference(vertices[v[i]],a),w=difference(vertices[v[i+1]],a);
        const n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];
        const area=Math.hypot(...n);
        if(area<1e-13||(direction&&scalar(n,direction)<.985*area)||Math.abs(scalar(p,n))>tolerance*area)continue;
        const uu=scalar(u,u),ww=scalar(w,w),uw=scalar(u,w),pu=scalar(p,u),pw=scalar(p,w),det=uu*ww-uw*uw;
        const x=(ww*pu-uw*pw)/det,y=(uu*pw-uw*pu)/det;
        if(x>=-1e-6&&y>=-1e-6&&x+y<=1+1e-6)return true;
      }
    }
    return false;
  }
  const origin={x:0,y:0,z:0};
  const localMesh=part=>mesh({...part,position:origin,rotation:origin});
  function localFace(part,model,worldPoint,worldNormal){
    const parent=resolvedPart(part,model),inverse=transpose(rotation(parent.rotation));
    const delta=Object.fromEntries(axes.map(axis=>[axis,worldPoint[axis]-parent.position[axis]]));
    return {pointM:rotateVector(inverse,delta),normal:rotateVector(inverse,worldNormal)};
  }

  function worldFace(part,model,pointM,normal){
    const world=resolvedPart(part,model),basis=rotation(world.rotation),point=rotateVector(basis,pointM);
    return {point:Object.fromEntries(axes.map(axis=>[axis,point[axis]+world.position[axis]])),normal:rotateVector(basis,normal)};
  }
  function worldSegments(part,model,coordinates){
    const world=resolvedPart(part,model),basis=rotation(world.rotation),points=[];
    for(let i=0;i<coordinates.length;i+=3){
      const point=rotateVector(basis,{x:coordinates[i],y:coordinates[i+1],z:coordinates[i+2]});
      points.push(Object.fromEntries(axes.map(axis=>[axis,point[axis]+world.position[axis]])));
    }
    return points;
  }
  function joinFace(part,model,parentId,worldPoint,worldNormal){
    const raw=model.parts.find(item=>item.id===parentId);
    if(!raw||part.id===parentId)throw Error("Выберите грань другой детали.");
    const {pointM:point,normal}=localFace(raw,model,worldPoint,worldNormal);
    const anchor={point,normal};
    const faceAxis=axes.find(axis=>Math.abs(normal[axis])>.99999);
    if(raw.type==="box"&&!raw.catalogId&&faceAxis&&
      Math.abs(point[faceAxis]-Math.sign(normal[faceAxis])*raw.size[faceAxis]/2)<1e-7){
      const fractions=Object.fromEntries(axes.map(axis=>[axis,point[axis]/raw.size[axis]]));
      if(axes.every(axis=>Math.abs(fractions[axis])<=.50001))anchor.boxFraction=fractions;
    }
    checkAnchor(anchor);
    if(!faceStillExists(localMesh(raw),point,normal))throw Error("Эта грань недоступна для крепления.");
    return jointFromWorld(part,model,parentId,anchor);
  }
  function jointFacesTouch(part, support, model) {
    const { point, normal } = part.joint.anchor;
    if (!faceStillExists(localMesh(support), point, normal)) return false;
    const face = worldFace(support, model, point, normal);
    const opposite = Object.fromEntries(axes.map(axis => [axis, -face.normal[axis]]));
    const child = localFace(part, model, face.point, opposite);
    return faceStillExists(localMesh(part), child.pointM, child.normal);
  }
  function supportGeometry(part){
    return JSON.stringify([part.type,part.catalogId,...axes.map(axis=>part.size[axis]),
      part.sketch,activeCad(part)?.signature,part.sparPath]);
  }
  function reconcileSupports(previous,candidate,movedAnchors){
    const before=new Map(previous.parts.map(part=>[part.id,part]));
    const after=new Map(candidate.parts.map(part=>[part.id,part]));
    const meshes=new Map();
    function lose(part,conflict){
      const original=before.get(part.id);
      const pose=original?resolvedPart(original,previous):part;
      return {...part,position:pose.position,rotation:pose.rotation,
        joint:null,mount:null,supportConflict:conflict};
    }
    const parts=candidate.parts.map(part=>{
      if(part.mount&&!mountPoint(candidate,part.mount)){
        const original=before.get(part.id);
        const wingFrame=original&&VZ.wingDependencies?.capture(original,previous);
        return lose(part,{kind:"mount-lost",mount:part.mount,...(wingFrame?{wingFrame}:{})});
      }
      const joint=part.joint;
      if(!joint)return part;
      const parent=after.get(joint.parentId),oldParent=before.get(joint.parentId);
      if(!parent){
        if(!oldParent)return part;
        return lose(part,{kind:"parent-deleted",parentId:oldParent.id,parentName:oldParent.name});
      }
      const anchor=joint.anchor;
      if(!anchor||oldParent&&(parent===oldParent||supportGeometry(oldParent)===supportGeometry(parent)))return part;
      const moved=movedAnchors?.get(part.id);
      if(moved===null)return lose(part,{kind:"face-lost",parentId:parent.id,parentName:parent.name});
      const point=moved??(anchor.boxFraction&&parent.type==="box"&&!parent.catalogId?
        Object.fromEntries(axes.map(axis=>[axis,anchor.boxFraction[axis]*parent.size[axis]])):anchor.point);
      if(!meshes.has(parent.id))meshes.set(parent.id,localMesh(parent));
      if(!faceStillExists(meshes.get(parent.id),point,anchor.normal))
        return lose(part,{kind:"face-lost",parentId:parent.id,parentName:parent.name});
      const offset=Object.fromEntries(axes.map(axis=>[axis,joint.offset[axis]+point[axis]-anchor.point[axis]]));
      const target={...anchor,point};
      if(moved)delete target.boxFraction;
      return {...part,joint:{...joint,offset,anchor:target}};
    });
    return {...candidate,parts};
  }
  function restoreMount(part,model){
    const mount=part.supportConflict?.mount;
    if(!mount||!mountPoint(model,mount))throw Error("Сначала установите поверхность, к которой крепилась деталь.");
    return resolvedPart({...part,mount,supportConflict:undefined},model);
  }
  function splitPairIssue(part,model,consumed=new Set()){
    if(!part||!model.parts.some(item=>item.id===part.id)||consumed.has(part.id))return "Исходная деталь отсутствует в сборке.";
    if(part.joint&&(consumed.has(part.joint.parentId)||!model.parts.some(item=>item.id===part.joint.parentId)))
      return "Для разделения сохраните ведущую деталь соединения.";
    if(part.axleDrilled||part.gearUpperSocket||part.gearFrameWeb)return "Деталь шасси должна сохранять посадочные поверхности.";
    if(part.mount?.surface==="motorRear")return "Перед разделением отсоедините пластину от фланца двигателя.";
    if(part.batteryTray)return "Лоток аккумулятора должен оставаться одной деталью.";
    const drive=model.aileronDrive;
    if(part.controlRod||Object.values(model.tail?.linkages??{}).some(link=>link.rodId===part.id||link.servoId===part.id)||
      drive?.servoId===part.id||Object.values(drive?.rods??{}).includes(part.id))
      return "Перед разделением освободите деталь от привода управления.";
    if(!canBuildSolid(part))return "Разделить можно брусок, деталь из эскиза или тело STEP.";
    if(model.parts.filter(item=>!consumed.has(item.id)).length>=64)return "Для второй части нужно место в дереве из 64 деталей.";
    return "";
  }

  function splitPairAssembly(model,source,caches,{axis,atM},newId,consumed=new Set()){
    const issue=splitPairIssue(source,model,consumed);
    if(issue)throw Error(issue);
    if(typeof newId!=="string"||!/^[a-z][a-z0-9-]{0,55}$/i.test(newId)||
      model.parts.some(item=>item.id.toLowerCase()===newId.toLowerCase()))throw Error("Второй части нужен новый идентификатор.");
    if(!axes.includes(axis)||!Number.isFinite(atM))throw Error("Задайте плоскость разделения.");
    let baseSignature;
    for(const side of ["negative","positive"]){
      const cad=caches?.[side],op=cad?.operations?.at(-1);
      if(cad?.kind!=="profile-solid"||op?.kind!=="split"||op.axis!==axis||op.atM!==atM||op.keep!==side)
        throw Error("Для разделения нужны два точных тела по обе стороны одной плоскости.");
      checkPart({...source,cad});
      const signature=solidSignature(source,cad.holes,cad.operations.slice(0,-1));
      if(baseSignature!==undefined&&signature!==baseSignature)throw Error("Половины должны иметь общую заготовку и историю.");
      baseSignature=signature;
    }
    const world=resolvedPart(source,model),anchor=source.joint?.anchor;
    const parent=anchor&&model.parts.find(item=>item.id===source.joint.parentId);
    const contact=parent?worldFace(parent,model,anchor.point,anchor.normal).point:mountPoint(model,source.mount,source);
    const coordinate=contact?localFace(source,model,contact,origin).pointM[axis]:0;
    const sideOf=(n,seam)=>Math.abs(n-atM)<=1e-10?seam:n<atM?"negative":"positive";
    const first=sideOf(coordinate,"negative"),second=first==="negative"?"positive":"negative";
    function half(side){
      const branch={...source,cad:caches[side]};
      if(source.mass!==null){
        branch.mass=source.mass*(branch.cad.volumeM3/(caches.negative.volumeM3+caches.positive.volumeM3));
        if(branch.mass<.00001)throw Error("После разделения масса каждой части должна быть не меньше 0,01 г.");
      }
      if(source.attachPoints)branch.attachPoints=source.attachPoints.filter(p=>sideOf(p.position[axis],first)===side);
      return branch;
    }
    const primary=half(first),companion={...half(second),id:newId,position:{...world.position},rotation:{...world.rotation},
      mount:null,joint:null,supportConflict:undefined};
    const usedNames=new Set(model.parts.map(part=>part.name));
    for(let i=2;;i++){
      const suffix=" · часть "+i;
      companion.name=source.name.slice(0,80-suffix.length).trimEnd()+suffix;
      if(!usedNames.has(companion.name))break;
    }
    const halves={[first]:primary,[second]:companion},meshes=new Map();
    function supports(part,anchor){
      if(!meshes.has(part.id))meshes.set(part.id,localMesh(part));
      return faceStillExists(meshes.get(part.id),anchor.point,anchor.normal);
    }
    const parts=model.parts.filter(part=>!consumed.has(part.id)).flatMap(part=>{
      if(part.id===source.id)return [primary,companion];
      const joint=part.joint;
      if(joint?.parentId!==source.id)return [part];
      const {anchor}=joint,point=anchor?.point??joint.offset;
      let target=halves[sideOf(point[axis],first)];
      if(anchor&&Math.abs(point[axis]-atM)<=1e-10&&!supports(target,anchor)&&supports(companion,anchor))target=companion;
      if(target===primary)return [part];
      return [{...part,joint:{...joint,parentId:target.id}}];
    });
    const reconciled=reconcileSupports(model,{...model,parts}).parts;
    validate(reconciled);
    const reparented=reconciled.filter(part=>part.joint?.parentId===companion.id).length;
    return {parts:reconciled,primary:reconciled.find(part=>part.id===primary.id),companion,reparented};
  }
  function containsFragmentPoint(local,point){
    if(faceStillExists(local,point,null))return true;
    // The signed solid angle of a closed, oriented triangle mesh is 4π inside and zero outside.
    let angle=0;
    for(const {v} of local.faces){
      const [a,b,c]=v.map(i=>difference(local.verts[i],point));
      const la=Math.hypot(...a),lb=Math.hypot(...b),lc=Math.hypot(...c);
      const cross=[b[1]*c[2]-b[2]*c[1],b[2]*c[0]-b[0]*c[2],b[0]*c[1]-b[1]*c[0]];
      angle+=2*Math.atan2(scalar(a,cross),la*lb*lc+scalar(a,b)*lc+scalar(b,c)*la+scalar(c,a)*lb);
    }
    return Math.abs(angle)>2*Math.PI;
  }

  function splitFragmentsAssembly(model,source,fragments,{axis,atM},allocateId,consumed=new Set()){
    const issue=splitPairIssue(source,model,consumed);
    if(issue)throw Error(issue);
    if(!Array.isArray(fragments)||!axes.includes(axis)||!between(atM,-2,2)||
      !["negative","positive"].every(side=>fragments.some(f=>f?.keep===side)))
      throw Error("Для разделения нужны точные тела по обе стороны одной плоскости.");
    const retained=model.parts.filter(part=>!consumed.has(part.id));
    if(retained.length+fragments.length-1>64)throw Error("Для всех фрагментов нужно место в дереве из 64 деталей.");
    let baseSignature;
    const signatures=new Set();
    const branches=fragments.map(({keep,cad})=>{
      const op=cad?.operations?.at(-1);
      if(cad?.kind!=="profile-solid"||op?.kind!=="split"||op.axis!==axis||op.atM!==atM||op.keep!==keep||
        !["negative","positive"].includes(keep)||(fragments.filter(f=>f.keep===keep).length>1)!==!!op.fragmentPointM||
        signatures.has(cad.signature))throw Error("Не удалось опознать фрагмент точного тела.");
      signatures.add(cad.signature);
      const branch={...source,cad};
      checkPart(branch);
      const common=solidSignature(source,cad.holes,cad.operations.slice(0,-1));
      if(baseSignature!==undefined&&common!==baseSignature)throw Error("Фрагменты должны иметь общую заготовку и историю.");
      baseSignature=common;
      return branch;
    });
    if(branches.length===2){
      const caches=Object.fromEntries(fragments.map(({keep,cad})=>[keep,cad]));
      const {parts,primary,companion,reparented}=splitPairAssembly(model,source,caches,{axis,atM},allocateId(),consumed);
      return {parts,primary,companions:[companion],reparented};
    }
    const world=resolvedPart(source,model),meshes=new Map();
    const keep=branch=>branch.cad.operations.at(-1).keep;
    function matches(point,normal){
      const delta=point[axis]-atM;
      return branches.filter(branch=>{
        if(Math.abs(delta)>1e-10&&keep(branch)!==(delta<0?"negative":"positive"))return false;
        if(!meshes.has(branch))meshes.set(branch,localMesh(branch));
        return normal?faceStillExists(meshes.get(branch),point,normal):containsFragmentPoint(meshes.get(branch),point);
      });
    }
    function owner(point,normal,preferred){
      const hits=matches(point,normal);
      if(hits.length===1)return hits[0];
      if(Math.abs(point[axis]-atM)<=1e-10&&hits.length===2&&keep(hits[0])!==keep(hits[1]))
        return hits.includes(preferred)?preferred:hits.find(branch=>keep(branch)==="negative");
      return null;
    }
    const anchor=source.joint?.anchor,parent=anchor&&model.parts.find(part=>part.id===source.joint.parentId);
    const contact=parent?worldFace(parent,model,anchor.point,anchor.normal).point:mountPoint(model,source.mount,source);
    const point=contact?localFace(source,model,contact,origin).pointM:origin;
    let primary=owner(point,null,null);
    if(!primary){
      if(source.joint||source.mount||matches(point,null).length)throw Error("Нельзя однозначно определить фрагмент у опоры исходной детали.");
      // A free local origin can lie in empty space. Keep its ID on the largest branch (worker order breaks ties).
      primary=branches.reduce((best,b)=>b.cad.volumeM3>best.cad.volumeM3?b:best);
    }
    const companions=branches.filter(branch=>branch!==primary);
    const total=branches.reduce((sum,b)=>sum+b.cad.volumeM3,0);
    for(const branch of branches){
      if(source.mass!==null){
        branch.mass=source.mass*(branch.cad.volumeM3/total);
        if(branch.mass<.00001)throw Error("После разделения масса каждой части должна быть не меньше 0,01 г.");
      }
      if(source.attachPoints)branch.attachPoints=[];
    }
    for(const authored of source.attachPoints??[]){
      const target=owner(authored.position,null,primary);
      if(!target)throw Error("Нельзя определить фрагмент для точки «"+authored.id+"».");
      target.attachPoints.push(authored);
    }
    const ids=new Set(model.parts.map(part=>part.id.toLowerCase())),names=new Set(model.parts.map(part=>part.name));
    let number=2;
    for(const branch of companions){
      const id=allocateId();
      if(typeof id!=="string"||!/^[a-z][a-z0-9-]{0,55}$/i.test(id)||ids.has(id.toLowerCase()))
        throw Error("Каждой части нужен новый идентификатор.");
      ids.add(id.toLowerCase());
      let name;
      do{
        const suffix=" · часть "+number++;
        name=source.name.slice(0,80-suffix.length).trimEnd()+suffix;
      }while(names.has(name));
      names.add(name);
      Object.assign(branch,{id,name,position:{...world.position},rotation:{...world.rotation},
        mount:null,joint:null,supportConflict:undefined});
    }
    const parts=retained.flatMap(part=>{
      if(part.id===source.id)return [primary,...companions];
      const joint=part.joint;
      if(joint?.parentId!==source.id)return [part];
      const target=owner(joint.anchor?.point??joint.offset,joint.anchor?.normal,primary);
      if(!target)return [{...detached(part,model),supportConflict:{kind:"face-lost",parentId:source.id,parentName:source.name}}];
      return [target===primary?part:{...part,joint:{...joint,parentId:target.id}}];
    });
    const reconciled=reconcileSupports(model,{...model,parts}).parts;
    validate(reconciled);
    const newIds=new Set(companions.map(branch=>branch.id));
    return {parts:reconciled,primary:reconciled.find(p=>p.id===primary.id),companions,
      reparented:reconciled.filter(p=>newIds.has(p.joint?.parentId)).length};
  }
  function solidOperand(part,model,targetId){
    if(!canUseSolidOperand(part))throw Error("Точная форма этой детали-инструмента не поддерживается.");
    const cad=activeCad(part);
    let body;
    if(canBuildSolid(part))body=solidInput(part,cad?.holes??[],cad?.operations??[]);
    else{
      const sketch=checkPart(part),{x,y,z}=part.size;
      if(part.type==="cylinder"||part.catalogId==="frame"){
        const outerM=[x/2,y/2],bore=VZ.gearAssembly?.bore(part);
        const innerM=part.catalogId==="frame"?outerM.map(r=>.78*r):bore===undefined?null:[bore/2,bore/2];
        body={ellipse:{outerM,...(innerM&&{innerM})},thicknessM:z,holes:[],operations:[]};
      }else{
        body=profileInput(sketch,x,y,z,[],[]);
        if(cad?.kind==="airfoil-rib"){
          // The rib worker drills halfway between the skins at 42% of the chord.
          const stationM=(.42-sketch.cx)*x,hits=[];
          for(const [i,a] of body.profile.entries()){
            const b=body.profile[(i+1)%body.profile.length];
            if(Math.abs(b[0]-a[0])>1e-9*x&&stationM>=Math.min(a[0],b[0])&&stationM<=Math.max(a[0],b[0]))
              hits.push(a[1]+(b[1]-a[1])*(stationM-a[0])/(b[0]-a[0]));
          }
          const low=Math.min(...hits),high=Math.max(...hits);
          if(hits.length<2||cad.holeRadiusM>(high-low)*.5*.75)throw Error("Отверстие нервюры выходит за границы профиля.");
          body.holes.push({x:stationM,y:(high+low)/2,radiusM:cad.holeRadiusM});
        }
      }
    }
    const {offset,rotation}=jointFromWorld(part,model,targetId).joint;
    return {sourceId:part.id,sourceName:part.name,positionM:offset,rotationRad:rotation,
      body:JSON.parse(JSON.stringify(body))};
  }
  function detached(part,model){
    const world=resolvedPart(part,model);
    return {...part,mount:null,joint:null,supportConflict:undefined,position:{...world.position},rotation:{...world.rotation}};
  }
  function retargetMount(part,model,position,axis){
    if(!part.mount)return {...part,position};
    const mount={...part.mount,offset:{...part.mount.offset}};
    if(mount.surface==="wingL"||mount.surface==="wingR"){
      const wing=VZ.core.wingGeometry(model);
      const reach=mount.surface==="wingL"?wing.left?.reach:wing.right?.reach;
      if(!reach)throw Error("Консоль крыла не установлена.");
      if(!axis||axis==="y")mount.station=Math.max(.03,Math.min(.97,Math.abs(position.y)/reach));
      if(part.catalogId!=="rib-left"&&part.catalogId!=="rib-right"){
        const front=mountPoint(model,{...mount,chord:0}),back=mountPoint(model,{...mount,chord:1});
        if(front&&back&&Math.abs(back.x-front.x)>1e-6)
          mount.chord=Math.max(.03,Math.min(.97,(position.x-front.x)/(back.x-front.x)));
      }
    }else if(mount.surface==="fuselage"){
      if(!axis||axis==="x")mount.station=Math.max(0,Math.min(1,position.x/model.fuselage.length));
    }else if(mount.surface==="tail"){
      if(!axis||axis==="x")mount.station=Math.max(0,Math.min(1,(position.x-model.fuselage.tailStation)/model.tail.hChord));
    }
    if(mount.surface==="motorRear"){
      const site=mountPoint(model,mount,part);
      if(site)for(const key of axis?[axis]:axes)mount.offset[key]=Math.max(-3,Math.min(3,position[key]-site[key]));
    }else if(axis&&axis!=="y"||axis==="y"&&mount.surface!=="wingL"&&mount.surface!=="wingR"){
      const site=mountPoint(model,mount);
      if(site)mount.offset[axis]=Math.max(-3,Math.min(3,position[axis]-site[axis]));
    }
    let updated={...part,mount};
    if((part.catalogId==="rib-left"||part.catalogId==="rib-right")&&
       Math.abs(mount.station-part.mount.station)>1e-5){
      const from=preset(part.catalogId,model,part.id,part.mount.station);
      const built=preset(part.catalogId,model,part.id,mount.station);
      const x=built.size.x/from.size.x,y=built.size.y/from.size.y;
      let pitchDelta=(model.wing.twist||0)*(mount.station-part.mount.station);
      if(model.wing.spanSections){
        const C=VZ.core,g=C.wingGeometry(model),side=mount.surface==="wingL"?"left":"right";
        pitchDelta=C.spanSection(model.wing,g,side,mount.station).pitch-C.spanSection(model.wing,g,side,part.mount.station).pitch;
      }
      updated={...updated,size:{...part.size,x:part.size.x*x,y:part.size.y*y},
        rotation:pitchRotation(part.rotation,pitchDelta),
        attachPoints:part.attachPoints?.map(point=>({...point,position:{...point.position,
          x:point.position.x*x,y:point.position.y*y}}))};
      delete updated.cad;
    }
    return resolvedPart(reshapeSpar(updated,model),model);
  }
  function resolvedParts(model){return (model.parts||[]).map(part=>resolvedPart(part,model));}
  function snap(part,model,distance=.025,surfaces=["fuselage","wingL","wingR","tail"]){
    let closest=null;
    for(const surface of surfaces){
      for(const station of surface==="fuselage"?[.08,.25,.42,.6,.82]:surface==="tail"?[.35,.7]:[.2,.35,.5,.75,.9]){
        const mount={surface,station,chord:.3,offset:{x:0,y:0,z:0}},point=mountPoint(model,mount);
        if(!point)continue;
        const d=Math.hypot(...axes.map(a=>point[a]-part.position[a]));
        if(d<=distance && (!closest||d<closest.distance))closest={distance:d,point,mount};
      }
    }
    return closest?{...part,position:closest.point,mount:closest.mount,joint:null,supportConflict:undefined}:part;
  }
  function mirrorSolidOperations(operations){
    const edge=item=>({...item,witnessM:item.witnessM.map(point=>({...point,y:-point.y}))});
    return operations.map(operation=>{
      if(planeOperations.has(operation.kind)){
        return {...operation,...(operation.axis==="y"&&{atM:-operation.atM,keep:operation.keep==="negative"?"positive":"negative"}),
          ...(operation.fragmentPointM&&{fragmentPointM:{...operation.fragmentPointM,y:-operation.fragmentPointM.y}})};
      }
      if(operation.kind==="face-offset")return {...operation,pointM:{...operation.pointM,y:-operation.pointM.y},
        normal:{...operation.normal,y:-operation.normal.y}};
      if(operation.kind==="bore-resize")return {...operation,edge:edge(operation.edge)};
      if(operation.kind==="edge-treatment"){
        return {...operation,edge:edge(operation.edge),...(operation.chain?{chain:operation.chain.map(edge)}:{})};
      }
      if(operation.kind==="drill")return {...operation,centerM:{...operation.centerM,y:-operation.centerM.y},
        direction:{...operation.direction,y:-operation.direction.y}};
      const {tool}=operation;
      if(!tool.body)return {...operation,tool:{...tool,centerM:{...tool.centerM,y:-tool.centerM.y}}};
      const {body,positionM,rotationRad}=tool;
      return {...operation,tool:{...tool,positionM:{...positionM,y:-positionM.y},
        rotationRad:{...rotationRad,x:-rotationRad.x,z:-rotationRad.z},body:{...body,
          ...(body.brep?{brep:{...body.brep,mirrored:!body.brep.mirrored}}:body.ellipse?
            {ellipse:{outerM:[...body.ellipse.outerM],...(body.ellipse.innerM&&{innerM:[...body.ellipse.innerM]})}}:
            {profile:body.profile.map(([x,y])=>[x,-y]).reverse()}),
          holes:body.holes.map(h=>({...h,y:-h.y})),operations:mirrorSolidOperations(body.operations)}}};
    });
  }
  function mirror(part,model){
    const source=resolvedPart(part,model),position={...source.position,y:-source.position.y};
    const copy={...part,position,joint:null,supportConflict:undefined,rotation:{...source.rotation,x:-source.rotation.x,z:-source.rotation.z}};
    if(part.sparPath){
      copy.sparPath=part.sparPath.map(p=>({...p,y:-p.y})).reverse();
      copy.attachPoints=part.attachPoints?.map(p=>({...p,position:{...p.position,y:-p.position.y}}));
    }
    if(canBuildSolid(part)){
      if(part.brep)copy.brep={...part.brep,mirrored:!part.brep.mirrored};
      if(part.sketch)copy.sketch=part.sketch.map(p=>({x:p.x,y:1-p.y}));
      if(part.attachPoints)copy.attachPoints=part.attachPoints.map(({id,position})=>({id,position:{...position,y:-position.y}}));
      const cad=activeCad(part);
      if(cad?.kind==="profile-solid"){
        const holes=cad.holes.map(h=>({...h,y:-h.y}));
        const operations=mirrorSolidOperations(cad.operations||[]);
        const {vertices,triangles}=cad.mesh;
        const section=cad.section&&{zM:cad.section.zM,
          loops:cad.section.loops.map(loop=>loop.map(([x,y])=>[x,-y]).reverse())};
        copy.cad={...cad,holes,operations,section,signature:solidSignature(copy,holes,operations),
          centroidM:{...cad.centroidM,y:-cad.centroidM.y},
          inertiaM2:{...cad.inertiaM2,xy:-cad.inertiaM2.xy,yz:-cad.inertiaM2.yz},
          mesh:{vertices:vertices.map((v,i)=>i%3===1?-v:v),
            triangles:triangles.map((v,i)=>i%3===0?v:triangles[i+(i%3===1?1:-1)])}};
      }
    }
    if(part.mount?.surface==="wingL"||part.mount?.surface==="wingR"){
      const mount={...part.mount,surface:part.mount.surface==="wingL"?"wingR":"wingL",offset:{...part.mount.offset,y:-part.mount.offset.y}};
      copy.mount=mount;
      return resolvedPart(reshapeSpar(copy,model),model);
    }
    if(part.mount)copy.mount=null;
    return copy;
  }

  const catalog=[
    {id:"rib-left",name:"Нервюра · левая",category:"Каркас крыла",grade:5,kind:"rib",side:"wingL"},
    {id:"rib-right",name:"Нервюра · правая",category:"Каркас крыла",grade:5,kind:"rib",side:"wingR"},
    {id:"spar-left",name:"Лонжерон · левый",category:"Каркас крыла",grade:6,kind:"spar",side:"wingL"},
    {id:"spar-right",name:"Лонжерон · правый",category:"Каркас крыла",grade:6,kind:"spar",side:"wingR"},
    {id:"aileron-left",name:"Элерон · левый",category:"Управление",grade:8,kind:"aileron",side:"wingL"},
    {id:"aileron-right",name:"Элерон · правый",category:"Управление",grade:8,kind:"aileron",side:"wingR"},
    {id:"frame",name:"Шпангоут корпуса",category:"Каркас корпуса",grade:6,kind:"frame"},
    {id:"nose",name:"Носовая вставка",category:"Каркас корпуса",grade:5,kind:"nose"},
    {id:"electric-drive",name:"Электромотор с питанием",category:"Силовая установка",grade:8,kind:"motor"},
    {id:"propeller",name:"Двухлопастный винт",category:"Силовая установка",grade:8,kind:"propeller"},
    {id:"wheel-left",name:"Колесо · левое",category:"Шасси",grade:6,kind:"wheel",side:"wingL"},
    {id:"wheel-right",name:"Колесо · правое",category:"Шасси",grade:6,kind:"wheel",side:"wingR"},
    ...(VZ.gearAssembly?.catalog??[]),
    {id:"battery",name:"Аккумулятор",category:"Электроника",grade:8,kind:"battery"},
    {id:"controller",name:"Контроллер",category:"Электроника",grade:8,kind:"controller"},
    ...(VZ.equipmentPassports?.catalog??[])
  ];
  const dot=(x,y,z)=>({x,y,z});
  const ribCenters=new Map();
  function ribCenter(airfoil){
    if(!ribCenters.has(airfoil)){
      const profile=profileShape(airfoil),center=outline(profile.sketch);
      ribCenters.set(airfoil,{x:center.cx,z:profile.lowest+profile.thickness*center.cy});
    }
    return ribCenters.get(airfoil);
  }
  function profileShape(airfoil){
    if(!VZ.render3d?.airfoilSection)throw Error("Загрузите библиотеку сечений крыла.");
    const points=VZ.render3d.spanProfile(airfoil),lowest=Math.min(...points.map(p=>p[1])),highest=Math.max(...points.map(p=>p[1]));
    return {sketch:points.map(([x,z])=>({x,y:(z-lowest)/(highest-lowest)})),thickness:highest-lowest,lowest};
  }
  function preset(id,model,partId,stationOverride){
    const item=catalog.find(p=>p.id===id);
    if(!item)throw Error("Неизвестная готовая деталь.");
    const m=model,f=m.fuselage,wing=VZ.core.wingGeometry(m),left=item.side==="wingL";
    let mount={surface:item.side||"fuselage",station:.35,chord:.4,offset:dot(0,0,0)};
    let type="box",material="balsa",size=dot(.04,.02,.01),rotation=dot(0,0,0),sketch,mass=null;
    let color="#c9aa7d",attachPoints=[];
    const equipment=VZ.equipmentPassports?.get(id);
    const gear=VZ.gearAssembly?.spec(id);
    if(gear){
      ({type,material,color}=gear);size={...gear.size};mass=gear.massG===undefined?null:gear.massG/1000;
      mount.station=Number.isFinite(stationOverride)?stationOverride:.45;
      mount.offset.z=-f.height/2-.025;
      if(type==="cylinder")rotation.x=Math.PI/2;
    }else if(equipment){
      size=VZ.equipmentPassports.metric(equipment.sizeMm);mass=equipment.massG/1000;
      material="custom";color=equipment.color;
      mount.station=Number.isFinite(stationOverride)?stationOverride:equipment.station;
      mount.offset.z=equipment.kind==="battery"?-.004:0;
    }else if(item.kind==="rib"){
      const profile=profileShape(m.wing.airfoil);
      const panel=left?wing.left:wing.right;
      if(!panel.scale)throw Error("Для нервюры сначала установите соответствующую консоль.");
      mount.station=Number.isFinite(stationOverride)?stationOverride:.35;mount.chord=.43;
      const probe=mountPoint(m,mount),root=mountPoint(m,{...mount,chord:0}),trail=mountPoint(m,{...mount,chord:1});
      const section=VZ.core.spanSection(m.wing,wing,left?"left":"right",mount.station);
      const chord=section?.chord??(trail?.x-root?.x);
      if(!probe||!(chord>.005))throw Error("Не удалось получить сечение крыла для нервюры.");
      type="sketch";sketch=profile.sketch;size=dot(chord,Math.max(.001,profile.thickness*chord),.003);
      rotation=dot(Math.PI/2,0,0);mount.offset=dot(0,0,.0005);
      if(section)rotation=pitchRotation(rotation,section.pitch);
      attachPoints=[{id:"front",position:dot(-.15*chord,0,0)},{id:"rear",position:dot(.15*chord,0,0)}];
    } else if(item.kind==="spar"){
      const panel=left?wing.left:wing.right;
      if(!panel.scale)throw Error("Для лонжерона сначала установите соответствующую консоль.");
      mount.station=.5;mount.chord=.28;
      size=dot(.007,panel.reach*.9,.011);mount.offset=dot(0,0,.003);
      attachPoints=[{id:"root",position:dot(0,-size.y/2,0)},{id:"tip",position:dot(0,size.y/2,0)}];
    } else if(item.kind==="aileron"){
      const panel=left?wing.left:wing.right;
      if(!panel.scale)throw Error("Для элерона сначала установите соответствующую консоль.");
      mount.station=.76;mount.chord=.87;
      const front=mountPoint(m,{...mount,chord:0}),back=mountPoint(m,{...mount,chord:1});
      size=dot(Math.max(.008,(back.x-front.x)*.24),panel.reach*.27,.004);
      mount.offset=dot(0,0,.002);color="#d9854a";
      attachPoints=[{id:"hinge-root",position:dot(-size.x/2,-size.y/2,0)},{id:"hinge-tip",position:dot(-size.x/2,size.y/2,0)}];
    } else if(item.kind==="frame"){
      mount.station=Number.isFinite(stationOverride)?stationOverride:.42;rotation=dot(0,Math.PI/2,0);type="sketch";
      sketch=Array.from({length:20},(_,i)=>({x:(Math.cos(2*Math.PI*i/20)+1)/2,y:(Math.sin(2*Math.PI*i/20)+1)/2}));
      size=dot(f.height*.84,f.width*.84,.003);attachPoints=[{id:"top",position:dot(size.x/2,0,0)},{id:"bottom",position:dot(-size.x/2,0,0)}];
    } else if(item.kind==="nose"){
      mount.station=.075;type="sphere";size=dot(.05,f.width*.9,f.height*.9);color="#dd6f4a";
      attachPoints=[{id:"rear",position:dot(size.x/2,0,0)}];
    } else if(item.kind==="motor"){
      mount.station=.05;mount.offset=dot(-.013,0,0);type="cylinder";rotation=dot(0,Math.PI/2,0);
      size=dot(.032,.032,.05);material="custom";mass=.06;color="#5c6872";
      attachPoints=[{id:"shaft",position:dot(0,0,-size.z/2)},{id:"housing",position:dot(0,0,size.z/2)}];
    } else if(item.kind==="propeller"){
      mount.station=.01;mount.offset=dot(-.018,0,0);rotation=dot(0,Math.PI/2,0);
      size=dot(.16,.014,.003);material="balsa";color="#b5a480";
      attachPoints=[{id:"shaft",position:dot(0,0,0)}];
    } else if(item.kind==="wheel"){
      mount.surface="fuselage";mount.station=.5;mount.offset=dot(0,left?-.062:.062,-f.height*.78);
      type="cylinder";rotation=dot(Math.PI/2,0,0);size=dot(.026,.026,.01);
      material="plastic";color="#424c4b";attachPoints=[{id:"axle",position:dot(0,0,0)}];
    } else if(item.kind==="battery"){
      mount.station=.23;mount.offset=dot(0,0,-.007);size=dot(.058,.026,.012);
      material="custom";mass=.032;color="#438d83";attachPoints=[{id:"power",position:dot(size.x/2,0,0)}];
    } else if(item.kind==="controller"){
      mount.station=.34;mount.offset=dot(0,0,-.004);size=dot(.032,.022,.008);
      material="custom";mass=.006;color="#667a76";attachPoints=[{id:"signal",position:dot(size.x/2,0,0)}];
    }
    const point=mountPoint(m,mount);
    if(!point)throw Error("Точка крепления не существует для этой модели.");
    const position=dot(...axes.map(a=>point[a]+mount.offset[a]));
    const part=reshapeSpar({id:partId||"p-"+Math.random().toString(36).slice(2),name:item.name,
      catalogId:item.id,type,material,mass,color,size,position,rotation,mount,attachPoints},m);
    if(sketch)part.sketch=sketch;
    checkPart(part);
    return m.wing.spanSections&&item.kind==="rib"?resolvedPart(part,m):part;
  }
  VZ.partGeometry={validate,mesh,properties,densities,mountPoint,motorMountFit,resolvedPart,resolvedParts,localFace,worldFace,worldSegments,joinFace,reconcileSupports,restoreMount,
    jointFromWorld,jointFacesTouch,groupRoots,transformGroup,groupScaleIssue,scaleGroup,detached,retargetMount,snap,mirror,cadSignature,activeCad,catalog,preset,profileShape,pitchRotation,
    canBuildSolid,canUseSolidOperand,canConsumeSolidOperand,splitPairIssue,splitPairAssembly,splitFragmentsAssembly,solidInput,solidSignature,solidOperand,orientedBox,boxesOverlap,reshapeSpar};
})(globalThis);
