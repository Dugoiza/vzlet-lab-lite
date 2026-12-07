/* Параметрические авиационные модели, камеры и общий рендерер с буфером глубины. */
(function (root) {
  "use strict";
  const P = root.VZ.physics;
  const C = root.VZ.core;
  // Векторные операции берём из физики: в makeViewCamera нужны sub/cross/
  // norm/len, а они были объявлены только внутри модуля физики.
  const { sub, cross, norm, len } = P;

  /* ---------------- построение мешей ---------------- */

  /**
   * Фюзеляж: тело вращения. Каждое сечение — ПЛОСКОЕ кольцо при
   * постоянном x. Раньше точки кольца строились с радиусом по x, из-за
   * чего сечение получалось винтовым и корпус рисовался «чешуёй».
   */
  function fuselageMesh(m, seg) {
    if (!C.hasFuselage(m)) return { verts: [], faces: [] };
    const L = m.fuselage.length;
    const w = m.fuselage.width / 2;
    const h = m.fuselage.height / 2;
    const N = seg || 16;
    const sections=m.fuselage.sections;
    const stations = sections ? sections.length-1 : 18;

    const rings = [];
    for (let i = 0; i <= stations; i++) {
      const t = sections ? sections[i].t : i / stations;
      let prof;
      if (t < 0.16) prof = Math.sin((t / 0.16) * Math.PI / 2) * 0.62 + 0.38 * (t / 0.16);
      else if (t > 0.72) prof = 1 - 0.80 * Math.pow((t - 0.72) / 0.28, 1.25);
      else prof = 1;
      prof = Math.max(0.06, prof);

      const x = t * L;
      // лёгкая «приплюснутость» снизу и подъём оси к хвосту
      const zc = sections ? 0 : h * 0.10 * Math.sin(Math.PI * Math.min(1, t * 1.15)) - h * 0.06 * t;
      const pts = [];
      for (let j = 0; j < N; j++) {
        const a = (j / N) * Math.PI * 2;
        pts.push({
          x,
          y: w * (sections?sections[i].w:prof) * Math.cos(a),
          z: zc + h * (sections?sections[i].h:prof) * Math.sin(a) * (!sections && Math.sin(a) < 0 ? 0.86 : 1)
        });
      }
      rings.push(pts);
    }

    const verts = [];
    const index = [];
    rings.forEach((r) => {
      index.push(verts.length);
      r.forEach((p) => verts.push(p));
    });

    const faces = [];
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < N; j++) {
        const a = index[i] + j;
        const b = index[i] + ((j + 1) % N);
        const c = index[i + 1] + ((j + 1) % N);
        const d = index[i + 1] + j;
        faces.push({ v: [a, b, c, d], group: "fuse" });
      }
    }
    faces.push({ v: Array.from({ length: N }, (_, j) => index[0] + j), group: "fuse" });
    faces.push({ v: Array.from({ length: N }, (_, j) => index[rings.length - 1] + j).reverse(), group: "fuse" });
    return { verts, faces };
  }

  function fuselageRingsBetween(model,start,end){
    if(!C.hasFuselage(model)||start<0||end>model.fuselage.length||start>end)return [];
    const count=16,{verts}=fuselageMesh(model,count);
    const ringCount=verts.length/count;
    const stations=Array.from({length:ringCount},(_,i)=>verts[i*count].x);
    return [start,...stations.filter(x=>x>start&&x<end),end].map(x=>{
      const upper=Math.max(1,stations.findIndex(station=>station>=x)),lower=upper-1;
      const t=(x-stations[lower])/(stations[upper]-stations[lower]);
      return Array.from({length:count},(_,i)=>{
        const a=verts[lower*count+i],b=verts[upper*count+i];
        return {x,y:a.y+t*(b.y-a.y),z:a.z+t*(b.z-a.z)};
      });
    });
  }

  function fitsFuselage(model,points){
    if(!points.length)return false;
    const low={x:Infinity,y:Infinity,z:Infinity},high={x:-Infinity,y:-Infinity,z:-Infinity};
    for(const p of points)for(const axis of ["x","y","z"]){low[axis]=Math.min(low[axis],p[axis]);high[axis]=Math.max(high[axis],p[axis]);}
    const rings=fuselageRingsBetween(model,low.x,high.x);
    if(!rings.length)return false;
    for(const ring of rings){
      for(const y of [low.y,high.y])for(const z of [low.z,high.z]){
        if(!ring.every((a,i)=>{
          const b=ring[(i+1)%ring.length];
          return (b.y-a.y)*(z-a.z)-(b.z-a.z)*(y-a.y)>=-1e-12;
        }))return false;
      }
    }
    return true;
  }

  function fuselageFloorAt(model,station){
    if (!C.hasFuselage(model)) return null;
    const count=16,{verts}=fuselageMesh(model,count),x=station*model.fuselage.length;
    let upper=count;
    while(upper<verts.length-count&&verts[upper].x<x)upper+=count;
    const lower=upper-count,t=(x-verts[lower].x)/(verts[upper].x-verts[lower].x);
    return Math.min(...Array.from({length:count},(_,i)=>verts[lower+i].z*(1-t)+verts[upper+i].z*t));
  }

  /**
   * Крыло (одна половина) по нарисованному контуру: обвод поднимается
   * на угол V и получает каплевидный профиль (включая пользовательский customFoil и реальные UIUC-координаты).
   */
  function sampleUiucFoil(uiuc, x) {
    const loop = uiuc?.loop;
    if (!Array.isArray(loop) || loop.length < 12) return null;
    let leIdx = 0, minX = Infinity;
    for (let i = 0; i < loop.length; i++) {
      if (loop[i][0] < minX) { minX = loop[i][0]; leIdx = i; }
    }
    const interp = (pts, targetX) => {
      if (pts.length < 2) return 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]);
        if (targetX >= lo - 1e-6 && targetX <= hi + 1e-6) {
          const span = b[0] - a[0];
          const t = Math.abs(span) < 1e-9 ? 0 : (targetX - a[0]) / span;
          return a[1] + t * (b[1] - a[1]);
        }
      }
      return pts[pts.length - 1][1];
    };
    const upperPts = loop.slice(0, leIdx + 1);
    const lowerPts = loop.slice(leIdx);
    return {
      upper: interp(upperPts, x),
      lower: interp(lowerPts, x)
    };
  }

  function airfoilSection(foilOrWing, x, customOverride) {
    const xc = Math.max(0, Math.min(1, Number(x) || 0));
    const isObj = foilOrWing && typeof foilOrWing === "object";
    const foilId = isObj ? foilOrWing.airfoil : foilOrWing;
    const cf = customOverride || (isObj ? foilOrWing.customFoil : null);
    if (cf) {
      const uiuc = cf.uiucId && root.VZ.airfoilLibrary?.foils?.[cf.uiucId];
      if (uiuc) {
        const sampled = sampleUiucFoil(uiuc, xc);
        if (sampled) {
          const baseT = Math.max(0.02, uiuc.thickness || 0.12);
          const baseC = uiuc.camber || 0;
          const mid = 0.5 * (sampled.upper + sampled.lower);
          const halfT = 0.5 * (sampled.upper - sampled.lower);
          const rawT = Number(cf.thickness);
          const rawC = Number(cf.camber);
          const scaleT = (Number.isFinite(rawT) ? rawT : baseT) / baseT;
          const deltaC = (Number.isFinite(rawC) ? rawC : baseC) - baseC;
          const camberShift = deltaC * 4 * xc * (1 - xc);
          return {
            upper: mid + camberShift + halfT * scaleT,
            lower: mid + camberShift - halfT * scaleT
          };
        }
      }
      const rawRatio = Number(cf.thickness);
      const rawCamber = Number(cf.camber);
      const rawXt = Number(cf.maxThickPos);
      const rawLe = Number(cf.leRadius);
      const ratio = Math.max(0.015, Math.min(0.26, Number.isFinite(rawRatio) ? rawRatio : 0.12));
      const camber = Math.max(-0.04, Math.min(0.11, Number.isFinite(rawCamber) ? rawCamber : 0));
      const xt = Math.max(0.15, Math.min(0.55, Number.isFinite(rawXt) ? rawXt : 0.30));
      const le = Math.max(0.35, Math.min(1.85, Number.isFinite(rawLe) ? rawLe : 1.0));
      const warpPow = Math.log(0.30) / Math.log(xt);
      const xw = xc <= 0 ? 0 : xc >= 1 ? 1 : Math.pow(xc, warpPow);
      const a0 = 0.2969 * Math.sqrt(le);
      const a4 = -(a0 - 0.126 - 0.3516 + 0.2843 - 0.0021);
      const halfT = 5 * ratio * Math.max(0, a0 * Math.sqrt(xw) - 0.126 * xw - 0.3516 * xw * xw + 0.2843 * xw ** 3 + a4 * xw ** 4);
      const pc = 0.40;
      const center = xc < pc
        ? (camber / (pc * pc)) * (2 * pc * xc - xc * xc)
        : (camber / ((1 - pc) * (1 - pc))) * ((1 - 2 * pc) + 2 * pc * xc - xc * xc);
      return { upper: center + halfT, lower: center - halfT };
    }
    const camber=(C.AIRFOILS[foilId]||C.AIRFOILS.classic).camber;
    const ratio=foilId==="flat"?.014:.105;
    const thickness=5*ratio*(.2969*Math.sqrt(xc)-.126*xc-.3516*xc*xc+.2843*xc**3-.1015*xc**4);
    const center=4*camber*xc*(1-xc);
    return {upper:center+thickness,lower:center-thickness};
  }
  function spanSurface(wing,section,fraction,top){
    const profile=airfoilSection(wing,fraction);
    return C.spanPoint(section,fraction,section.chord*(top?profile.upper:profile.lower));
  }
  function spanProfile(wingOrFoil){
    const fractions=Array.from({length:33},(_,i)=>i/32);
    return [...fractions.map(f=>[f,airfoilSection(wingOrFoil,f).upper]),
      ...fractions.slice(1,-1).reverse().map(f=>[f,airfoilSection(wingOrFoil,f).lower])];
  }
  function sectionWingMesh(wing,side,g,closeRoot){
    const name=side<0?"left":"right",verts=[],faces=[];
    const samples=spanProfile(wing);
    const count=samples.length;
    const add=(row,color)=>faces.push({v:side<0?row.slice().reverse():row,group:"wing",color});
    let prior;
    for(const t of C.spanStations(wing,g,name)){
      const s=C.spanSection(wing,g,name,t);
      if(!s)continue;
      const row=[];
      for(const [f,height] of s.chord>1e-8?samples:[[0,0]]){
        row.push(verts.length);verts.push(C.spanPoint(s,f,s.chord*height));
      }
      if(!prior&&closeRoot&&row.length>1)add(row.slice().reverse());
      if(prior&&(row.length>1||prior.length>1))for(let j=0;j<count;j++){
        const k=(j+1)%count;
        const face=row.length===1?[prior[j],prior[k],row[0]]:prior.length===1?[prior[0],row[k],row[j]]:
          [prior[j],prior[k],row[k],row[j]];
        add(face,t>.96&&j<32?"#E74029":undefined);
      }
      prior=row;
    }
    if(prior?.length>1)add(prior);
    return {verts,faces,worldCoordinates:true};
  }
  function wingHalfMesh(m, side, g, closeRoot) {
    const panel = side < 0 ? g.left : g.right;
    const scale = panel ? panel.scale : 0;
    if (scale <= 0) return { verts: [], faces: [] };
    if(m.wing.spanSections)return sectionWingMesh(m.wing,side,g,closeRoot);

    if (!m.wing.planform) {
      const verts=[],faces=[];
      const fractions=[0,.025,.10,.22,.40,.65,.83,1,.83,.65,.40,.22,.10,.025];
      const count=fractions.length, steps=8;
      for(let i=0;i<=steps;i++){
        const t=i/steps, y=t*g.half*scale, le=g.rootLE.x+t*(g.tipLE.x-g.rootLE.x);
        const chord=g.rootChord+t*(g.tipChord-g.rootChord);
        for(let j=0;j<count;j++){
          const x=fractions[j];
          // Rounded four-digit-family or custom teardrop thickness distribution.
          const profile=airfoilSection(m.wing,x);
          const z=y*Math.tan(m.wing.dihedral)+chord*((j<=7?profile.upper:profile.lower)-(x-.25)*Math.sin(m.wing.incidence+t*(m.wing.twist||0)));
          verts.push({x:le+x*chord,y:side*y,z});
        }
        if(i>0)for(let j=0;j<count;j++){
          const a=(i-1)*count+j,b=(i-1)*count+(j+1)%count;
          const face=[a,b,b+count,a+count];
          faces.push({v:side<0?face.slice().reverse():face,group:"wing",color:i===steps&&j<7?"#E74029":undefined});
        }
      }
      for(const row of closeRoot?[0,steps]:[steps])faces.push({v:Array.from({length:count},(_,j)=>row*count+j),group:"wing"});
      return {verts,faces};
    }

    // Своя половина контура: если у контура непрерывные хорды вдоль размаха,
    // строим настоящий объёмный каплевидный профиль по станциям (как у Спитфайра / планера).
    const pts = panel.outline;
    if (pts.length < 3) return { verts: [], faces: [] };
    if (m.wing.customFoil && root.VZ.planform?.chordAt && panel.reach > 1e-6) {
      const steps = 12;
      const fractions = [0, 0.025, 0.08, 0.18, 0.32, 0.50, 0.70, 0.86, 1, 0.86, 0.70, 0.50, 0.32, 0.18, 0.08, 0.025];
      const count = fractions.length;
      const stationRows = [];
      let validLoft = true;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const rawY = side * (t === 1 ? (panel.reach / scale) * 0.996 : (t * panel.reach) / scale);
        const bounds = root.VZ.planform.chordAt(pts, rawY);
        if (!bounds || bounds[1] - bounds[0] < 1e-5) { validLoft = false; break; }
        stationRows.push({ t, y: side * t * panel.reach, le: bounds[0], chord: bounds[1] - bounds[0] });
      }
      if (validLoft && stationRows.length > 1) {
        const lVerts = [], lFaces = [];
        for (let i = 0; i < stationRows.length; i++) {
          const st = stationRows[i];
          const twistHere = m.wing.incidence + st.t * (m.wing.twist || 0);
          const sinP = Math.sin(twistHere);
          for (let j = 0; j < count; j++) {
            const xf = fractions[j];
            const prof = airfoilSection(m.wing, xf);
            const yProf = j <= 8 ? prof.upper : prof.lower;
            const z = Math.abs(st.y) * Math.tan(m.wing.dihedral) + st.chord * (yProf - (xf - 0.25) * sinP);
            lVerts.push({ x: st.le + xf * st.chord, y: st.y, z });
          }
          if (i > 0) {
            for (let j = 0; j < count; j++) {
              const a = (i - 1) * count + j, b = (i - 1) * count + ((j + 1) % count);
              const face = [a, b, b + count, a + count];
              lFaces.push({ v: side < 0 ? face.slice().reverse() : face, group: "wing", color: i === stationRows.length - 1 && j < 8 ? "#E74029" : undefined });
            }
          }
        }
        for (const rIdx of closeRoot ? [0, stationRows.length - 1] : [stationRows.length - 1]) {
          lFaces.push({ v: Array.from({ length: count }, (_, j) => rIdx * count + j), group: "wing" });
        }
        return { verts: lVerts, faces: lFaces };
      }
    }

    const thick = Math.max(0.006, g.mac * (m.wing.customFoil?.thickness || 0.10));

    const verts = [];
    const top = [];
    const bot = [];
    for (const p of pts) {
      const rel = g.half > 1e-9 ? Math.abs(p.y) / g.half : 0;
      const axis = g.rootLE.x + (g.tipLE.x-g.rootLE.x)*rel + .25*(g.rootChord + (g.tipChord-g.rootChord)*rel);
      const z = g.rise * scale * rel - (p.x-axis)*Math.sin(m.wing.incidence+rel*(m.wing.twist||0));
      const th = (thick / 2) * (1 - 0.45 * rel); // к законцовке тоньше
      top.push(verts.length);
      verts.push({ x: p.x, y: p.y * scale, z: z + th });
      bot.push(verts.length);
      verts.push({ x: p.x, y: p.y * scale, z: z - th });
    }

    const faces = [];
    faces.push({ v: top.slice(), group: "wing" });
    faces.push({ v: bot.slice().reverse(), group: "wing" });
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      if (!closeRoot && pts[i].y === 0 && pts[j].y === 0) continue;
      faces.push({ v: [top[i], top[j], bot[j], bot[i]], group: "wing" });
    }
    return { verts: verts, faces: faces };
  }

  function linkedWingMesh(panel, side, closeRoot, degrees) {
    const {inner,outer,gapM,hinge,section,tessellation}=panel;
    const verts=[],faces=[],indices=new Map();
    const span=Math.abs(section(1).y-section(0).y);
    const inset=gapM/span;
    const stations=[...new Set([0,1,inner,outer,...tessellation])].sort((a,b)=>a-b);
    const sectionAt=new Map();
    function rowAt(t){
      if(!sectionAt.has(t))sectionAt.set(t,section(t));
      return sectionAt.get(t);
    }
    function cut(t,offset){
      const s=rowAt(Math.max(inner,Math.min(outer,t)));
      return Math.max(0,Math.min(1,(s.xH+offset-s.le)/(s.te-s.le)));
    }
    function vertex(s,f,upper,moving){
      const p=s.point?.(f,upper)??{x:s.le+(s.te-s.le)*f,y:s.y,z:upper?s.upper(f):s.lower(f)};
      const key=[moving,p.x,p.y,p.z].join(",");
      if(!indices.has(key)){
        const point=moving&&degrees?root.VZ.tailLinkage.rotate(p,hinge.a,hinge.direction,degrees*Math.PI/180):p;
        indices.set(key,verts.length);
        verts.push(point);
      }
      return indices.get(key);
    }
    function strip(start,end,kind,capStart,capEnd){
      if(end<=start)return;
      const front=kind==="front",moving=kind==="aileron";
      const samples=front?[0,.03,.12,.28,.5,.80,1]:[0,.5,1];
      const ts=[start,...stations.filter(t=>t>start&&t<end),end];
      const rows=ts.map(t=>{
        const s=rowAt(t),split=cut(t,moving?gapM/2:-gapM/2);
        const low=front?0:split,high=front?split:1;
        return samples.map(k=>{
          const f=k===1?high:low+(high-low)*k;
          return [vertex(s,f,false,moving),vertex(s,f,true,moving)];
        });
      });
      function face(ids,color){
        const v=[...new Set(ids)];
        if(v.length<3)return;
        faces.push({v:side<0?v.reverse():v,group:"wing",color,
          ...(moving?{hingeAxis:side<0?"aileronLeft":"aileronRight"}:{})});
      }
      const last=samples.length-1;
      for(let i=0;i<rows.length-1;i++){
        const a=rows[i],b=rows[i+1];
        for(let j=0;j<last;j++){
          face([a[j][1],a[j+1][1],b[j+1][1],b[j][1]],ts[i]>=.875?"#E74029":undefined);
          face([a[j][0],b[j][0],b[j+1][0],a[j+1][0]]);
        }
        if(front||moving)face([a[0][0],a[0][1],b[0][1],b[0][0]]);
        if(!front||(ts[i]>=inner&&ts[i+1]<=outer))
          face([a[last][0],b[last][0],b[last][1],a[last][1]]);
      }
      for(const [row,cap,inboard] of [[rows[0],capStart,true],[rows.at(-1),capEnd,false]]){
        if(cap)for(let j=0;j<last;j++){
          const ids=[row[j][0],row[j+1][0],row[j+1][1],row[j][1]];
          face(inboard?ids:ids.reverse());
        }
      }
    }
    strip(0,1,"front",closeRoot,true);
    strip(0,inner,"aft",closeRoot,true);
    strip(outer,1,"aft",true,true);
    strip(inner+inset,outer-inset,"aileron",true,true);
    return {verts,faces,worldCoordinates:true};
  }

  function htailMesh(m) {
    if (!m.tail.installed) return { verts: [], faces: [] };
    const x0 = m.fuselage.tailStation;
    const s = m.tail.hSpan / 2;
    const c = m.tail.hChord;
    const th = Math.max(0.004, c * 0.09);
    const outline = [[0,0],[.55,s],[1.15,s],[1,0],[1.15,-s],[.55,-s]];
    const v = [1,-1].flatMap(sign => outline.map(([chord,y]) => ({
      x:x0+chord*c, y, z:sign*th*(1-.4*Math.abs(y)/s) - (chord-.25)*c*Math.sin(m.tail.hIncidence)
    })));
    const faces = [{v:[0,1,2,3,4,5],group:"tail"}, {v:[11,10,9,8,7,6],group:"tail"}];
    for(let i=0;i<6;i++) {
      const j=(i+1)%6;
      faces.push({v:[i,j,j+6,i+6],group:"tail"});
    }
    return { verts: v, faces };
  }

  function vtailMesh(m) {
    if (!m.tail.installed) return { verts: [], faces: [] };
    const x0 = m.fuselage.tailStation;
    const hgt = m.tail.vHeight;
    const c = m.tail.vChord;
    const th = Math.max(0.003, c * 0.09);
    const v = [
      { x: x0, y: th, z: 0 }, { x: x0 + c, y: th, z: 0 },
      { x: x0 + c * 0.45, y: th * 0.5, z: hgt }, { x: x0 + c * 1.1, y: th * 0.5, z: hgt },
      { x: x0, y: -th, z: 0 }, { x: x0 + c, y: -th, z: 0 },
      { x: x0 + c * 0.45, y: -th * 0.5, z: hgt }, { x: x0 + c * 1.1, y: -th * 0.5, z: hgt }
    ];
    const faces = [
      { v: [0, 1, 3, 2], group: "tail" },
      { v: [4, 6, 7, 5], group: "tail" },
      { v: [0, 2, 6, 4], group: "tail" },
      { v: [1, 5, 7, 3], group: "tail" },
      { v: [2, 3, 7, 6], group: "tail" }
    ];
    return { verts: v, faces };
  }

  function linkedTailMesh(model,axis,angle){
    const L=root.VZ.tailLinkage,t=model.tail,x=model.fuselage.tailStation,h=L.hinge(model,axis);
    const chord=axis==="pitch"?t.hChord:t.vChord;
    const verts=[],faces=[],gap=Math.min(.0015,chord*.045),edge=Math.min(.0006,chord*.03);
    const pivot=axis==="pitch"?{...h.a,z:h.a.z-(t.mountZ||0)}:h.a;
    function strip(lower,upper,moving){
      const i=verts.length,paint=moving?{color:"#c48b61",hingeAxis:axis}:{};
      for(const p of [...lower,...upper])verts.push(moving?L.rotate(p,pivot,h.direction,angle):p);
      const face=ids=>faces.push({v:ids.map(k=>i+k),group:"tail",...paint});
      face([0,1,2,3]);face([7,6,5,4]);
      for(let k=0;k<4;k++){const next=(k+1)%4;face([k,k+4,next+4,next]);}
    }
    if(axis==="pitch"){
      const s=t.hSpan/2,c=t.hChord,gauge=Math.max(.004,c*.09),rootGap=t.hSpan*.05;
      const edgeX=h.a.x-x;
      const section=(y,chord,sign,bevel)=>({x:x+chord,y,z:sign*(bevel?edge:gauge*(1-.4*Math.abs(y)/s))-(chord-.25*c)*Math.sin(t.hIncidence)});
      const lead=y=>.55*c*Math.abs(y)/s,trail=y=>(1+.15*Math.abs(y)/s)*c;
      function panel(a,b,first,last,bevelA,bevelB,moving){
        const face=side=>[section(a,first(a),side,bevelA),section(b,first(b),side,bevelA),
          section(b,last(b),side,bevelB),section(a,last(a),side,bevelB)];
        strip(face(-1),face(1),moving);
      }
      panel(-rootGap,0,lead,trail,false,false,false);
      panel(0,rootGap,lead,trail,false,false,false);
      for(const [a,b] of [[-s,-rootGap],[rootGap,s]]){
        panel(a,b,lead,()=>edgeX-gap,false,true,false);
        panel(a,b,()=>edgeX+gap,trail,true,false,true);
      }
    }else{
      const height=t.vHeight,c=t.vChord,gauge=Math.max(.003,c*.09);
      const section=(z,chord,sign,bevel)=>({x:x+chord,y:sign*(bevel?edge:gauge*(1-.5*z/height)),z});
      const fixed=side=>[section(0,0,side,false),section(height,.45*c,side,false),
        section(height,h.tipFraction*c-gap,side,true),section(0,h.rootFraction*c-gap,side,true)];
      const moving=side=>[section(0,h.rootFraction*c+gap,side,true),section(height,h.tipFraction*c+gap,side,true),
        section(height,1.1*c,side,false),section(0,c,side,false)];
      strip(fixed(-1),fixed(1),false);strip(moving(-1),moving(1),true);
    }
    return {verts,faces};
  }

  function propRadius(m, drive) {
    return drive?drive.propDiameter/2:Math.max(.05,Math.min(.10,m.fuselage.height*1.6));
  }

  function propMesh(m) {
    if (!m.prop.installed) return { verts: [], faces: [] };
    const drive=m.prop.passportId&&root.VZ.drivePassports.get(m.prop.passportId);
    const mode=m.prop.mountMode||"nose-flush";
    const r = propRadius(m,drive);
    const verts = [],faces=[];
    const blades=drive?2:m.prop.blades||2;

    // Preserve exact legacy geometry for default / nose-flush mode so all existing contracts stay bit-for-bit stable.
    if (mode === "nose-flush") {
      const x = drive?root.VZ.drivePassports.propFront(m.prop,drive):0.006;
      for(let i=0;i<blades;i++){
        const a=i*2*Math.PI/blades+.45,cos=Math.cos(a),sin=Math.sin(a),rings=[];
        for(const [rad,width,twist] of [[.12,.15,-.24],[.3,.24,-.15],[.6,.22,0],[.83,.14,.13],[1,.035,.23]]){
          const centerY=r*cos*rad,centerZ=r*sin*rad,halfWidth=r*width*.5;
          const ring=[];
          for(const [side,depth] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
            ring.push(verts.length);
            verts.push({x:x+twist*side*halfWidth+depth*.0012*(1-rad*.65),
              y:centerY-sin*side*halfWidth,z:centerZ+cos*side*halfWidth});
          }
          rings.push(ring);
        }
        faces.push({v:[...rings[0]].reverse(),group:"prop",color:"#373c3a"});
        for(let j=1;j<rings.length;j++)for(let k=0;k<4;k++){
          faces.push({v:[rings[j-1][k],rings[j-1][(k+1)%4],rings[j][(k+1)%4],rings[j][k]],
            group:"prop",color:k===1?"#3d4545":"#59615b"});
        }
        faces.push({v:rings.at(-1),group:"prop",color:"#4c5551"});
      }
      function cylinder(rearX,frontX,radius,group,colors){
        const rear=[],front=[],count=24;
        for(let i=0;i<count;i++){
          const a=2*Math.PI*i/count,y=radius*Math.cos(a),z=radius*Math.sin(a);
          rear.push(verts.push({x:rearX,y,z})-1);front.push(verts.push({x:frontX,y,z})-1);
        }
        faces.push({v:rear,group,color:colors[0]},{v:[...front].reverse(),group,color:colors[1]});
        for(let i=0;i<count;i++)faces.push({v:[rear[i],rear[(i+1)%count],front[(i+1)%count],front[i]],group,color:colors[2]});
      }
      cylinder(x+.004,x-.009,r*.105,"prop",["#303938","#737b73","#414a48"]);
      if(drive){
        const bodyFront=x+drive.rearMount.frontShaftM,rear=root.VZ.drivePassports.rearFace(m.prop,drive);
        cylinder(rear,bodyFront,drive.motorDiameter/2,"motor",["#272e30","#879397","#485257"]);
        cylinder(bodyFront,x,drive.shaftDiameter/2,"motor",["#6a7177","#a7b0b4","#788386"]);
        cylinder(rear+drive.rearMount.rearShaftM,rear,drive.shaftDiameter/2,"motor",["#6a7177","#a7b0b4","#788386"]);
      }
      return { verts, faces };
    }

    // Embedded / recessed / pylon-top motor mounting modes with birch plywood cradle (#d4ad7a) & sculpted fairings.
    const g = C.wingGeometry(m);
    const wingZ = m.wing.mountZ || 0;
    const motorR = drive ? drive.motorDiameter / 2 : Math.max(0.010, Math.min(0.0145, m.fuselage.width * 0.42));
    const frontShaft = drive ? drive.rearMount.frontShaftM : 0.008;
    const motorLen = drive ? Math.max(0.016, drive.overallLength - drive.rearMount.frontShaftM - drive.rearMount.rearShaftM) : 0.026;
    const shaftR = drive ? drive.shaftDiameter / 2 : 0.002;

    let x, yc = 0, zc = 0;
    if (mode === "wing-embedded") {
      const wingLeadX = Number.isFinite(g.rootLE?.x) ? g.rootLE.x : m.fuselage.wingStation;
      const customNearWing = Number.isFinite(m.prop.x) && Math.abs(m.prop.x - wingLeadX) < 0.08;
      x = drive ? root.VZ.drivePassports.propFront(m.prop, drive) : Math.max(0.012, (customNearWing ? m.prop.x : wingLeadX) - 0.018);
      zc = wingZ + Math.min(0.004, (g.rootChord || 0.12) * 0.02);
    } else if (mode === "pylon-top") {
      x = drive ? root.VZ.drivePassports.propFront(m.prop, drive) : Math.max(0.012, (Number.isFinite(m.prop.x) ? m.prop.x : m.fuselage.wingStation + 0.02) - 0.016);
      zc = Math.max(wingZ, m.fuselage.height * 0.48) + r * 0.56 + 0.014;
    } else {
      // nose-recessed
      x = drive ? root.VZ.drivePassports.propFront(m.prop, drive) : 0.006;
      zc = 0;
    }

    function frustum(rearX, frontX, rRear, rFront, cy, cz, group, colors, count = 20) {
      const rear = [], front = [];
      for (let i = 0; i < count; i++) {
        const a = (2 * Math.PI * i) / count;
        rear.push(verts.push({ x: rearX, y: cy + rRear * Math.cos(a), z: cz + rRear * Math.sin(a) }) - 1);
        front.push(verts.push({ x: frontX, y: cy + rFront * Math.cos(a), z: cz + rFront * Math.sin(a) }) - 1);
      }
      faces.push({ v: rear, group, color: colors[0] }, { v: [...front].reverse(), group, color: colors[1] });
      for (let i = 0; i < count; i++) {
        faces.push({ v: [rear[i], rear[(i + 1) % count], front[(i + 1) % count], front[i]], group, color: colors[2] });
      }
    }

    function addBox(cx, cy, cz, dx, dy, dz, group, color, edgeColor) {
      const hx = dx / 2, hy = dy / 2, hz = dz / 2, base = verts.length;
      const pts = [
        { x: cx - hx, y: cy - hy, z: cz - hz }, { x: cx + hx, y: cy - hy, z: cz - hz },
        { x: cx + hx, y: cy + hy, z: cz - hz }, { x: cx - hx, y: cy + hy, z: cz - hz },
        { x: cx - hx, y: cy - hy, z: cz + hz }, { x: cx + hx, y: cy - hy, z: cz + hz },
        { x: cx + hx, y: cy + hy, z: cz + hz }, { x: cx - hx, y: cy + hy, z: cz + hz }
      ];
      for (const p of pts) verts.push(p);
      const side = edgeColor || color;
      faces.push(
        { v: [base, base + 3, base + 2, base + 1], group, color: side },
        { v: [base + 4, base + 5, base + 6, base + 7], group, color },
        { v: [base, base + 1, base + 5, base + 4], group, color: side },
        { v: [base + 2, base + 3, base + 7, base + 6], group, color: side },
        { v: [base + 1, base + 2, base + 6, base + 5], group, color },
        { v: [base + 3, base, base + 4, base + 7], group, color }
      );
    }

    function addM3BoltCross(fwFrontX, cy, cz, fwRadius) {
      const hOff = Math.min(0.008, fwRadius * 0.62);
      const vOff = Math.min(0.0095, fwRadius * 0.72);
      const boltR = 0.0017;
      for (const [by, bz] of [[-hOff, 0], [hOff, 0], [0, -vOff], [0, vOff]]) {
        frustum(fwFrontX + 0.0005, fwFrontX - 0.0018, boltR, boltR, cy + by, cz + bz, "motor", ["#1e293b", "#475569", "#334155"], 8);
      }
    }

    // 1. Propeller blades + spinner at (x, yc, zc)
    for (let i = 0; i < blades; i++) {
      const a = (i * 2 * Math.PI) / blades + 0.45, cos = Math.cos(a), sin = Math.sin(a), rings = [];
      for (const [rad, width, twist] of [[.12, .15, -.24], [.3, .24, -.15], [.6, .22, 0], [.83, .14, .13], [1, .035, .23]]) {
        const centerY = yc + r * cos * rad, centerZ = zc + r * sin * rad, halfWidth = r * width * 0.5;
        const ring = [];
        for (const [side, depth] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          ring.push(verts.length);
          verts.push({
            x: x + twist * side * halfWidth + depth * 0.0012 * (1 - rad * 0.65),
            y: centerY - sin * side * halfWidth,
            z: centerZ + cos * side * halfWidth
          });
        }
        rings.push(ring);
      }
      faces.push({ v: [...rings[0]].reverse(), group: "prop", color: "#373c3a" });
      for (let j = 1; j < rings.length; j++) for (let k = 0; k < 4; k++) {
        faces.push({
          v: [rings[j - 1][k], rings[j - 1][(k + 1) % 4], rings[j][(k + 1) % 4], rings[j][k]],
          group: "prop", color: k === 1 ? "#3d4545" : "#59615b"
        });
      }
      faces.push({ v: rings.at(-1), group: "prop", color: "#4c5551" });
    }
    frustum(x + 0.004, x - 0.010, r * 0.115, r * 0.03, yc, zc, "prop", ["#303938", "#737b73", "#414a48"], 18);

    // 2. Motor body & shaft
    const bodyFront = x + frontShaft;
    const bodyRear = drive ? root.VZ.drivePassports.rearFace(m.prop, drive) : bodyFront + motorLen;
    frustum(bodyRear, bodyFront, motorR, motorR, yc, zc, "motor", ["#272e30", "#879397", "#485257"], 20);
    frustum(bodyFront, x, shaftR, shaftR, yc, zc, "motor", ["#6a7177", "#a7b0b4", "#788386"], 12);

    // 3. Mode-specific birch plywood mount (#d4ad7a) and flush/sculpted fairing
    const ply = "#d4ad7a", plyEdge = "#b68b57";
    if (mode === "nose-recessed") {
      const cowlFrontR = motorR * 1.12;
      const cowlRearR = Math.max(motorR * 1.24, Math.min(m.fuselage.width, m.fuselage.height) * 0.50);
      const fwFrontX = bodyRear;
      const fwRearX = fwFrontX + 0.0032; // 3 mm birch plywood firewall
      // Sculpted recessed nose cowl fairing
      frustum(fwFrontX + 0.012, bodyFront - 0.002, cowlRearR, cowlFrontR, yc, zc, "motor", ["#94a3b8", "#e2e8f0", "#cbd5e1"], 20);
      // Birch plywood firewall ring + M3 bolt cross
      frustum(fwRearX, fwFrontX, cowlRearR * 1.04, cowlRearR * 1.04, yc, zc, "motor", [plyEdge, ply, plyEdge], 20);
      addM3BoltCross(fwFrontX, yc, zc, cowlRearR * 0.92);
      // Side triangular-style plywood gussets bracing into fuselage sides
      for (const side of [-1, 1]) {
        addBox(fwRearX + 0.012, yc + side * cowlRearR * 0.86, zc, 0.024, 0.003, cowlRearR * 1.15, "motor", ply, plyEdge);
      }
    } else if (mode === "wing-embedded") {
      const fwFrontX = bodyRear;
      const fwRearX = fwFrontX + 0.0032; // 3 mm birch plywood firewall inside wing bay
      const sparX = fwRearX + Math.min(0.056, Math.max(0.024, (g.rootChord || 0.12) * 0.36));
      const bayW = Math.max(motorR * 2.25, 0.030);
      const bayH = Math.max(motorR * 1.35, (g.rootChord || 0.12) * 0.11);
      // Birch plywood spar-box cradle embedded in wing chord plane
      addBox((fwFrontX + fwRearX) * 0.5, yc, zc, 0.0032, bayW, bayH, "motor", ply, plyEdge);
      addM3BoltCross(fwFrontX, yc, zc, Math.min(bayW, bayH) * 0.48);
      const cradleLen = Math.max(0.020, sparX - fwRearX);
      for (const side of [-1, 1]) {
        addBox(fwRearX + cradleLen * 0.5, yc + side * (bayW * 0.46), zc, cradleLen, 0.003, bayH * 0.84, "motor", ply, plyEdge);
      }
      // Upper and lower birch plywood cap plates locking to main spar
      addBox(fwRearX + cradleLen * 0.5, yc, zc + bayH * 0.42, cradleLen, bayW * 0.94, 0.0025, "motor", ply, plyEdge);
      addBox(fwRearX + cradleLen * 0.5, yc, zc - bayH * 0.42, cradleLen, bayW * 0.94, 0.0025, "motor", ply, plyEdge);
      // Streamlined flush nacelle fairing blending smoothly into wing leading edge
      frustum(fwFrontX + 0.004, bodyFront - 0.002, motorR * 1.18, motorR * 1.06, yc, zc, "motor", ["#94a3b8", "#e2e8f0", "#cbd5e1"], 18);
      frustum(sparX + 0.016, fwFrontX + 0.004, motorR * 0.55, motorR * 1.18, yc, zc, "motor", ["#94a3b8", "#cbd5e1", "#dbe3ec"], 18);
    } else if (mode === "pylon-top") {
      const fwFrontX = bodyRear;
      const fwRearX = fwFrontX + 0.0032;
      const podRearX = fwRearX + 0.042;
      // Streamlined motor pod + tailcone
      frustum(fwFrontX, bodyFront - 0.002, motorR * 1.18, motorR * 1.06, yc, zc, "motor", ["#334155", "#94a3b8", "#64748b"], 18);
      frustum(fwRearX, fwFrontX, motorR * 1.20, motorR * 1.20, yc, zc, "motor", [plyEdge, ply, plyEdge], 18);
      addM3BoltCross(fwFrontX, yc, zc, motorR);
      frustum(podRearX, fwRearX, motorR * 0.25, motorR * 1.18, yc, zc, "motor", ["#334155", "#64748b", "#475569"], 18);
      // Swept airfoil-section pylon strut down to fuselage/wing spine
      const baseZ = Math.max(wingZ, m.fuselage.height * 0.34);
      const topZ = zc - motorR * 0.85;
      const topX = (bodyFront + podRearX) * 0.48;
      const botX = topX + 0.014;
      const pyChord = Math.max(0.032, motorLen * 1.35);
      const pyHalfW = 0.0045;
      const pBase = verts.length;
      const topRing = [
        { x: topX - pyChord * 0.45, y: yc, z: topZ },
        { x: topX - pyChord * 0.10, y: yc + pyHalfW, z: topZ },
        { x: topX + pyChord * 0.55, y: yc, z: topZ },
        { x: topX - pyChord * 0.10, y: yc - pyHalfW, z: topZ }
      ];
      const botRing = [
        { x: botX - pyChord * 0.52, y: yc, z: baseZ },
        { x: botX - pyChord * 0.12, y: yc + pyHalfW * 1.25, z: baseZ },
        { x: botX + pyChord * 0.62, y: yc, z: baseZ },
        { x: botX - pyChord * 0.12, y: yc - pyHalfW * 1.25, z: baseZ }
      ];
      for (const p of [...topRing, ...botRing]) verts.push(p);
      for (let k = 0; k < 4; k++) {
        const n = (k + 1) % 4;
        faces.push({ v: [pBase + k, pBase + n, pBase + 4 + n, pBase + 4 + k], group: "motor", color: k < 2 ? "#e2e8f0" : "#cbd5e1" });
      }
      // Birch plywood base saddle bonding pylon into fuselage/wing spine
      addBox(botX, yc, baseZ + 0.0015, pyChord * 1.25, Math.max(0.022, m.fuselage.width * 0.78), 0.0032, "motor", ply, plyEdge);
    }

    return { verts, faces };
  }

  function gearMesh(m,legacyStockGear) {
    const verts=[],faces=[];
    if(!m.gear.installed||root.VZ.gearAssembly?.active(m))return {verts,faces};
    const wheelRadius=m.fuselage.height*.35;
    const drive=m.prop.passportId&&root.VZ.drivePassports.get(m.prop.passportId);
    // Give the model's propeller room above the raised strip markings and seams.
    const propClearance=m.prop.installed&&!legacyStockGear?propRadius(m,drive)+.025:0;
    const supportZ=-Math.max(m.fuselage.height*.9,propClearance-wheelRadius);
    for (const [x,y] of [[.15,0],[.46,-.11],[.46,.11]]) {
      const xc=x*m.fuselage.length, yc=y*m.wing.span, base=verts.length, segments=12;
      for(const offset of [-1,1]) for(let i=0;i<segments;i++){
        const a=2*Math.PI*i/segments;
        verts.push({x:xc+wheelRadius*Math.cos(a),y:yc+offset*wheelRadius*.28,z:supportZ+wheelRadius*Math.sin(a)});
      }
      const cap=Array.from({length:segments},(_,i)=>base+i);
      faces.push({v:cap,group:"gear",contactWheel:true},{v:cap.map(i=>i+segments).reverse(),group:"gear",contactWheel:true});
      for(let i=0;i<segments;i++){
        const j=(i+1)%segments;
        faces.push({v:[base+i,base+j,base+j+segments,base+i+segments],group:"gear",contactWheel:true});
      }
      const n=verts.length,t=wheelRadius*.15;
      verts.push({x:xc-t,y:yc,z:supportZ},{x:xc+t,y:yc,z:supportZ},{x:xc+t,y:0,z:0},{x:xc-t,y:0,z:0});
      faces.push({v:[n,n+1,n+2,n+3],group:"gear"});
    }
    return {verts,faces};
  }

  // The bar meets the actual outer airfoil surface, including incidence,
  // dihedral and a hand-drawn lower outline. This keeps visible joints on
  // the wings instead of driving dark poles through their centre planes.
  function wingAttachment(w, g, y, fraction, top) {
    if(w.spanSections){
      const side=y<0?"left":"right",section=C.spanSection(w,g,side,Math.abs(y)/g[side].reach);
      if(section)return {...spanSurface(w,section,fraction,top),chord:section.chord};
    }
    const rel=Math.min(1,Math.abs(y)/(g.half||1));
    const nominalLE=g.rootLE.x+(g.tipLE.x-g.rootLE.x)*rel;
    const nominalChord=g.rootChord+(g.tipChord-g.rootChord)*rel;
    let le=nominalLE,chord=nominalChord;
    const panel=y<0?g.left:g.right;
    if(w.planform && panel?.outline?.length>2 && panel.scale>0){
      const target=y/panel.scale,cuts=[],outline=panel.outline;
      for(let i=0;i<outline.length;i++){
        const a=outline[i],b=outline[(i+1)%outline.length];
        if((a.y<=target&&b.y>target)||(b.y<=target&&a.y>target))
          cuts.push(a.x+(b.x-a.x)*(target-a.y)/(b.y-a.y));
      }
      if(cuts.length>=2){le=Math.min(...cuts);chord=Math.max(...cuts)-le;}
    }
    const u=Math.max(.01,Math.min(.99,fraction)),x=le+u*chord;
    const pitch=(w.incidence||0)+rel*(w.twist||0);
    let z=Math.abs(y)*Math.tan(w.dihedral||0)+(w.mountZ||0);
    if(w.planform && !w.customFoil){
      const axis=nominalLE+.25*nominalChord;
      const halfThick=Math.max(.006,g.mac*.10)*.5*(1-.45*rel);
      z-=(x-axis)*Math.sin(pitch);
      z+=(top?1:-1)*halfThick;
    }else{
      const profile=airfoilSection(w,u);
      z+=chord*((top?profile.upper:profile.lower)-(u-.25)*Math.sin(pitch));
    }
    return {x,y,z,chord};
  }

  function interplaneStruts(m, lower, upper, lite) {
    const verts=[],faces=[];
    if (!m.upperWing?.installed || !upper.installedArea || !lower.installedArea) return {verts,faces};
    // 6 × 4 mm balsa bars match the volume assumed by core.massProps().
    const section=[[-.003,-.002],[.003,-.002],[.003,.002],[-.003,.002]];
    for(const sign of [-1,1]){
      const side=sign<0?"left":"right";
      const reach=Math.min(lower[side].reach,upper[side].reach);
      if(reach<=0)continue;
      for(const station of [.39,.68]){
        const y=sign*reach*station;
        const lo=wingAttachment(m.wing,lower,y,.33,true);
        const hi=wingAttachment(m.upperWing,upper,y,.33,false);
        const gap=hi.z-lo.z;
        if(gap<.015)continue;
        const foot=.0008,collar=Math.min(.004,gap*.15);
        const z0=lo.z+foot,z3=hi.z-foot;
        const levels=lite?[z0,z3]:[z0,z0+collar,z3-collar,z3];
        const first=verts.length;
        for(const z of levels){
          const t=(z-z0)/(z3-z0),x=lo.x+(hi.x-lo.x)*t;
          for(const [dx,dy] of section)verts.push({x:x+dx,y:y+dy,z});
        }
        faces.push({v:[first+3,first+2,first+1,first],group:"strut",color:"#AEB9B6"});
        const last=first+(levels.length-1)*4;
        faces.push({v:[last,last+1,last+2,last+3],group:"strut",color:"#AEB9B6"});
        for(let ring=0;ring<levels.length-1;ring++)for(let edge=0;edge<4;edge++){
          const a=first+ring*4+edge,b=first+ring*4+(edge+1)%4;
          faces.push({v:[a,b,b+4,a+4],group:"strut",
            color:lite||ring===1?"#D9C5A6":"#AEB9B6"});
        }
        if(!lite){
          // A bonded footprint follows each wing surface. It is a visible
          // zero-thickness joint, so it does not invent uncounted part mass.
          for(const [w,g,top,normal] of [[m.wing,lower,true,1],[m.upperWing,upper,false,-1]]){
            const spanHalf=.005,chordHalf=.009,base=verts.length;
            for(const [dx,dy] of [[-chordHalf,-spanHalf],[chordHalf,-spanHalf],
              [chordHalf,spanHalf],[-chordHalf,spanHalf]]){
              const point=wingAttachment(w,g,y+dy,.33+dx/Math.max(.02,lo.chord),top);
              verts.push({x:point.x,y:point.y,z:point.z+normal*foot});
            }
            faces.push({v:[base,base+1,base+2,base+3],group:"strut",color:"#B9C1BD"});
            faces.push({v:[base+3,base+2,base+1,base],group:"strut",color:"#B9C1BD"});
          }
        }
      }
    }
    return {verts,faces};
  }

  /** Сборка всей модели в один меш. */
  function buildMesh(m, options = {}) {
    const g = C.wingGeometry(m);
    const upper = m.upperWing?.installed && C.upperWingGeometry ? C.upperWingGeometry(m) : null;
    const spread = options.explode || 0;
    const closeRoot = spread !== 0 || !(g.left.area > 0 && g.right.area > 0);
    const makeWing = (model,side,geometry,cap) =>
      (options.webVsp && !model.wing.spanSections && root.VZ.webVsp.mesh(model,side,geometry,cap,options.lite)) ||
      wingHalfMesh(model,side,geometry,cap);
    const ailerons=root.VZ.ailerons?.geometry(m)||{};
    function lowerWing(side){
      const name=side<0?"left":"right",panel=ailerons[name];
      return panel?linkedWingMesh(panel,side,closeRoot,options.aileronInput?.[name]||0):makeWing(m,side,g,closeRoot);
    }
    const L=root.VZ.tailLinkage,command=options.tailInput;
    const sample=command&&L?.display(m,command.axis,command.angle);
    const angle=axis=>sample&&command.axis===axis?sample.outputDeg*Math.PI/180:0;
    const tailored=(axis,legacy)=>m.tail.installed&&L?.config(m,axis)?linkedTailMesh(m,axis,angle(axis)):legacy(m);
    const parts = [
      ["fuse",fuselageMesh(m,options.lite?8:16),0,0,0],
      ["wingL",lowerWing(-1),0,-g.half*.33,g.half*.16],
      ["wingR",lowerWing(1),0,g.half*.33,g.half*.16],
      ["htail",tailored("pitch",htailMesh),m.fuselage.length*.15,0,.04],
      ["vtail",tailored("yaw",vtailMesh),m.fuselage.length*.15,0,.13],
      ["prop",(m.parts||[]).some(p=>p.catalogId==="propeller")?{verts:[],faces:[]}:propMesh(m),-m.fuselage.length*.17,0,0],
      ["gear",gearMesh(m,options.legacyStockGear),0,0,-m.fuselage.length*.13]
    ];
    if(upper?.installedArea){
      // Reuse the same airfoil tessellation as the lower wing. A detached
      // model avoids inheriting a hand-drawn lower planform by accident.
      const upperModel={...m,wing:{...m.wing,...m.upperWing,customFoil:m.upperWing.customFoil,planform:undefined,spanSections:undefined,
        leftInstalled:true,rightInstalled:true,leftSpanScale:1,rightSpanScale:1}};
      const closeUpper=spread!==0;
      parts.push(["upperWingL",makeWing(upperModel,-1,upper,closeUpper),0,-upper.half*.33,upper.half*.16],
        ["upperWingR",makeWing(upperModel,1,upper,closeUpper),0,upper.half*.33,upper.half*.16],
        ["struts",interplaneStruts(m,g,upper,!!options.lite),0,0,0]);
    }
    const verts = [];
    const faces = [];
    if(m.attachment){
      const a=m.attachment;
      parts.push(["attachment",{verts:a.vertices.map(v=>({...v,x:v.x+a.x})),faces:a.faces.map(v=>({v,group:"fuse",color:"#ab7045"}))},0,0,.06]);
    }
    for(const p of m.parts?.length?root.VZ.partGeometry.resolvedParts(m):[]){
      const side=p.controlRod==="aileron-left"?"left":p.controlRod==="aileron-right"?"right":null;
      const rodSample=side&&m.aileronDrive?.rods?.[side]===p.id&&ailerons[side]&&Number.isFinite(options.aileronInput?.shaftDeg)
        ?root.VZ.ailerons.motion(m,side,options.aileronInput.shaftDeg)
        :sample&&L.config(m,command.axis)?.rodId===p.id?sample:null;
      const part=rodSample?{...p,...L.pose(rodSample)}:p;
      parts.push(["custom-"+p.id,root.VZ.partGeometry.mesh(part,!!options.lite),0,0,Math.max(.03,p.size.z)]);
    }
    if(options.showInternalFrame && root.VZ.airframeAdvisor?.buildInternalStructureMesh){
      parts.push(["internal-frame",root.VZ.airframeAdvisor.buildInternalStructureMesh(m),0,0,0]);
    }
    parts.forEach(([part,p,dx,dy,dz]) => {
      const off = verts.length;
      const mount=p.worldCoordinates?0:part==="wingL"||part==="wingR" ? m.wing.mountZ||0 :
        part==="upperWingL"||part==="upperWingR" ? m.upperWing.mountZ||0 : part==="htail" ? m.tail.mountZ||0 : 0;
      p.verts.forEach((v) => verts.push(spread||mount ? {x:v.x+dx*spread,y:v.y+dy*spread,z:v.z+mount+dz*spread} : v));
      p.faces.forEach((f) => faces.push({ ...f, v: f.v.map((i) => i + off), part }));
    });
    return options.webVsp?{verts,faces,webVspParts:parts.filter(([,p])=>p.engine==="WebVSP").map(([id])=>id)}:{verts,faces};
  }

  /* ---------------- камера ---------------- */
  function makeCamera(yaw, pitch, dist, target, fov) {
    return { yaw, pitch, dist, target: target || { x: 0, y: 0, z: 0 }, fov: fov || 38 };
  }

  /** Проекция орбитальной камерой: yaw вокруг z, затем pitch, затем перспектива. */
  function project(cam, p, W, H) {
    const dx = p.x - cam.target.x, dy = p.y - cam.target.y, dz = p.z - cam.target.z;
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const x1 = dx * cy + dy * sy;
    const y1 = -dx * sy + dy * cy;
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const x2 = x1 * cp - dz * sp;
    const z2 = x1 * sp + dz * cp;
    const depth = x2 + cam.dist;
    if (depth < 0.02) return null;
    const f = (H / 2) / Math.tan((cam.fov * Math.PI / 180) / 2);
    return { x: W / 2 - (y1 / depth) * f, y: H / 2 - (z2 / depth) * f, d: depth };
  }

  // Intersect an orbit-camera screen ray with an explicit construction plane.
  // The caller chooses that plane for the active view; no depth is guessed.
  function unprojectToPlane(cam,sx,sy,W,H,axis,value){
    if(![sx,sy,W,H,value].every(Number.isFinite)||W<=0||H<=0||!["x","y","z"].includes(axis))return null;
    const f=(H/2)/Math.tan((cam.fov*Math.PI/180)/2);
    const cy=Math.cos(cam.yaw),syaw=Math.sin(cam.yaw),cp=Math.cos(cam.pitch),sp=Math.sin(cam.pitch);
    const at=depth=>{
      const x2=depth-cam.dist,y1=-(sx-W/2)*depth/f,z2=-(sy-H/2)*depth/f;
      const x1=x2*cp+z2*sp,dz=-x2*sp+z2*cp;
      return {x:cam.target.x+x1*cy-y1*syaw,y:cam.target.y+x1*syaw+y1*cy,z:cam.target.z+dz};
    };
    const a=at(Math.max(.02,cam.dist)),b=at(Math.max(.02,cam.dist)+1);
    const rate=b[axis]-a[axis];
    if(Math.abs(rate)<1e-7)return null;
    const t=(value-a[axis])/rate;
    if(!Number.isFinite(t)||Math.max(.02,cam.dist)+t<.02)return null;
    const point={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t};
    point[axis]=value;
    return point;
  }

  /** Габариты меша: центр и радиус описанной сферы. */
  function meshBounds(mesh) {
    if (!mesh.verts.length) return { c: { x: 0, y: 0, z: 0 }, r: 1 };
    let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9, minz = 1e9, maxz = -1e9;
    for (const v of mesh.verts) {
      if (v.x < minx) minx = v.x; if (v.x > maxx) maxx = v.x;
      if (v.y < miny) miny = v.y; if (v.y > maxy) maxy = v.y;
      if (v.z < minz) minz = v.z; if (v.z > maxz) maxz = v.z;
    }
    const c = { x: (minx + maxx) / 2, y: (miny + maxy) / 2, z: (minz + maxz) / 2 };
    const r = Math.max(maxx - minx, maxy - miny, maxz - minz) / 2 || 1;
    return { c, r, size: { x: maxx - minx, y: maxy - miny, z: maxz - minz } };
  }

  function lateralDimension(model, lower, upper) {
    const spanM = Math.max(lower.installedSpan, upper?.installedSpan || 0);
    if (spanM > 0) return { valueM: spanM, isWingSpan: true };
    // Самодельные детали не задают аэродинамическое крыло, но имеют габарит сборки по Y.
    if (model.parts?.length || model.attachment) {
      const widthM = meshBounds(buildMesh(model, { lite: true })).size?.y;
      if (widthM > 0) return { valueM: widthM, isWingSpan: false };
    }
    return { valueM: null, isWingSpan: true };
  }

  /**
   * Камера, которая вписывает модель в кадр целиком.
   * dist = радиус / sin(fov/2) — так модель занимает кадр независимо от
   * того, 0.3 м это или 2 м. Раньше расстояние считалось по формуле с
   * коэффициентом 4.2, и модель оказывалась крошечной в углу кадра.
   */
  function fitCamera(mesh, yaw, pitch, W, H, fov, margin) {
    const b = meshBounds(mesh);
    const fovRad = (fov || 36) * Math.PI / 180;
    // Та же фокусная длина, что в project(): f = (H/2)/tan(fov/2)
    const f = (H / 2) / Math.tan(fovRad / 2);
    const m = margin || 1.06;
    const halfW = Math.max(1, (W / 2) / m);
    const halfH = Math.max(1, (H / 2) / m);

    // Точное решение: вершина в системе камеры (y2 по горизонтали, z2 по
    // вертикали, x2 — вдоль оси взгляда). Проекция = y2·f/(x2+D).
    // Требуем |y2|·f/(x2+D) ≤ halfW и то же по вертикали → берём максимум D.
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    let need = 0;
    for (const v of mesh.verts) {
      const dx = v.x - b.c.x, dy = v.y - b.c.y, dz = v.z - b.c.z;
      const x1 = dx * cy + dy * sy;
      const y1 = -dx * sy + dy * cy;
      const x2 = x1 * cp - dz * sp;
      const z2 = x1 * sp + dz * cp;
      need = Math.max(need, (Math.abs(y1) * f) / halfW - x2, (Math.abs(z2) * f) / halfH - x2);
    }
    const dist = Math.max(need, b.r * 0.35);
    return { yaw, pitch, dist, target: b.c, fov: fov || 36, bounds: b };
  }

  /* ---------------- камера «взгляд из точки» (игра) ---------------- */
  function makeViewCamera(eye, target, fov, W, H) {
    const fwd = norm(sub(target, eye));
    let right = cross(fwd, { x: 0, y: 0, z: 1 });
    if (len(right) < 1e-6) right = { x: 0, y: 1, z: 0 };
    right = norm(right);
    const up = norm(cross(right, fwd));
    const f = (H / 2) / Math.tan((fov * Math.PI / 180) / 2);
    return { kind: "view", eye, target, fwd, right, up, f, W, H, fov };
  }

  function projectView(cam, p) {
    const dx = p.x - cam.eye.x, dy = p.y - cam.eye.y, dz = p.z - cam.eye.z;
    const z = dx * cam.fwd.x + dy * cam.fwd.y + dz * cam.fwd.z;
    if (z < 0.05) return null;
    const x = dx * cam.right.x + dy * cam.right.y + dz * cam.right.z;
    const y = dx * cam.up.x + dy * cam.up.y + dz * cam.up.z;
    return { x: cam.W / 2 + (x * cam.f) / z, y: cam.H / 2 - (y * cam.f) / z, d: z };
  }

  /** Единая проекция для любого типа камеры. */
  function proj(cam, p, W, H) {
    return cam.kind === "view" ? projectView(cam, p) : project(cam, p, W, H);
  }

  /* ---------------- отрисовка ---------------- */
  function shade(baseHex, lambert) {
    const r = parseInt(baseHex.slice(1, 3), 16);
    const g = parseInt(baseHex.slice(3, 5), 16);
    const b = parseInt(baseHex.slice(5, 7), 16);
    const k = 0.40 + 0.60 * Math.max(0, Math.min(1, lambert));
    return "rgb(" + Math.round(r * k) + "," + Math.round(g * k) + "," + Math.round(b * k) + ")";
  }

  const PALETTE = {
    fuse: "#C9D5E4",
    wing: "#DCE6F3",
    tail: "#D3DEEC",
    prop: "#EFF3F8",
    gear: "#555e63"
  };
  const FLIGHT_SKINS = {
    balsa: {fuse:"#E8D9BD",wing:"#E8D4B4",tail:"#DECCAD"},
    foam: {fuse:"#E9ECE5",wing:"#F0EFE3",tail:"#E2E7E2"},
    paper: {fuse:"#E9DDC7",wing:"#EADCC2",tail:"#DFD1B9"}
  };

  // The sheet is sampled in each part's own chord and span coordinates. The
  // same texels are used by Three.js and the software fallback after clipping.
  let shadowSurface;
  const sheets=new Map();
  const studioModels=new WeakMap();
  function studioSheet(material="paper"){
    const skin=["balsa","foam"].includes(material)?material:"paper";
    if(sheets.has(skin))return sheets.get(skin);
    const width=512,band=256,height=band*4,data=new Uint8Array(width*height*4);
    function noise(x,y){
      const n=Math.imul(x+13,374761393)+Math.imul(y+7,668265263);
      return (Math.imul(n^(n>>>13),1274126177)>>>0)/4294967295;
    }
    function grain(x,y){
      const i=Math.floor(x),j=Math.floor(y);
      let a=x-i,b=y-j;a=a*a*(3-2*a);b=b*b*(3-2*b);
      return (noise(i,j)*(1-a)+noise(i+1,j)*a)*(1-b)+(noise(i,j+1)*(1-a)+noise(i+1,j+1)*a)*b-.5;
    }
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const type=Math.floor(y/band),v=(y%band)/(band-1),u=x/(width-1);
      let color,variation=0;
      if(type===0){
        color=u<.105?[231,64,41]:[247,236,214];
        variation=1.55*grain(u*47,v*34);
        if(Math.abs(u-.221)<.00115)variation-=20;
      }else{
        const wing=type===1,panel=type===1||type===2;
        color=wing&&v>.917?[237,70,48]:type===3?[231,220,199]:[239,216,190];
        const bend=2.1*grain(v*5,u*3)+.6*Math.sin(v*13+u*2.7);
        const fiber=grain(u*164+bend,v*2.1),long=grain(u*43+.45*bend,v*1.8);
        variation=wing&&v>.917?1.7*fiber : (type===3?3.8:12)*fiber+(type===3?3:10)*long+2.2*grain(u*260,v*220);
        if(type!==3&&!(wing&&v>.917)&&skin==="foam"){
          color=[239,237,225];variation=2.5*grain(u*230,v*210)+4.8*grain(u*137,v*111);
        }else if(type!==3&&!(wing&&v>.917)&&skin==="balsa"){
          color=[230,197,151];variation=19*fiber+16*long+2*grain(u*260,v*215);
        }
        if(panel&&((Math.abs(u-.768)<.0026&&v>.50&&v<.88)||
          (Math.abs(v-.50)<.0025&&u>.768&&u<.975)))variation-=36;
      }
      const offset=(y*width+x)*4;
      for(let k=0;k<3;k++)data[offset+k]=Math.max(0,Math.min(255,Math.round(color[k]+variation)));
      data[offset+3]=255;
    }
    const sheet={width,height,data};sheets.set(skin,sheet);return sheet;
  }

  function studioModel(source,cam){
    let details=studioModels.get(source);
    if(!details){
      const verts=source.verts.map(v=>({...v})),mesh={verts,faces:source.faces};
      const groups=new Map(),normals=new Map();
      const types={fuse:0,wingL:1,wingR:1,upperWingL:1,upperWingR:1,htail:2,vtail:3};
      for(const face of source.faces){
        if(!(face.part in types)||face.scientific)continue;
        if(!groups.has(face.part))groups.set(face.part,new Set());
        for(const i of face.v)groups.get(face.part).add(i);
      }
      for(const [part,set] of groups){
        const type=types[part],rows=new Map(),ids=[...set];
        const bounds=axis=>{
          let lo=Infinity,hi=-Infinity;
          for(const i of ids){const v=verts[i][axis];lo=Math.min(lo,v);hi=Math.max(hi,v);}
          return [lo,hi,(lo+hi)/2];
        };
        const [xmin,xmax,cx]=bounds("x"),[ymin,ymax,cy]=bounds("y"),[zmin,zmax,cz]=bounds("z");
        for(const i of ids){
          const v=verts[i],row=rows.get(v.y)||[Infinity,-Infinity];
          row[0]=Math.min(row[0],v.x);row[1]=Math.max(row[1],v.x);rows.set(v.y,row);
          normals.set(i,{x:0,y:0,z:0});
        }
        for(const face of source.faces){
          if(face.part!==part||face.scientific||face.v.length<3)continue;
          const points=face.v.map(i=>verts[i]),a=points[0];
          const b=points[1],c=points[2];
          const n=cross(sub(b,a),sub(c,a)),length=len(n);
          if(!length)continue;
          const center=points.reduce((sum,p)=>({x:sum.x+p.x,y:sum.y+p.y,z:sum.z+p.z}),{x:0,y:0,z:0});
          const orientation=n.x*(center.x/points.length-cx)+n.y*(center.y/points.length-cy)+n.z*(center.z/points.length-cz);
          const sign=orientation<0?-1:1;
          // Smoothing across a cap would turn the tip edge toward the middle of the panel.
          if(type===1&&points.every(p=>Math.abs(p.y-a.y)<1e-9))continue;
          for(const id of face.v){const sum=normals.get(id);sum.x+=sign*n.x/length;sum.y+=sign*n.y/length;sum.z+=sign*n.z/length;}
        }
        for(const i of ids){
          const v=verts[i],row=rows.get(v.y);
          const chord=(type===1||type===2)&&row[1]-row[0]>(xmax-xmin)*.15?row:[xmin,xmax];
          const u=(v.x-chord[0])/(chord[1]-chord[0]||1);
          let t;
          if(type===1)t=part.endsWith("L")?(ymax-v.y)/(ymax-ymin||1):(v.y-ymin)/(ymax-ymin||1);
          else if(type===2)t=Math.abs(v.y-cy)*2/(ymax-ymin||1);
          else t=(v.z-zmin)/(zmax-zmin||1);
          v.paperUV=[(.5+511*u)/512,(type*256+.5+255*t)/1024];
          v.studioType=type;const n=normals.get(i),l=len(n)||1;
          n.x/=l;n.y/=l;n.z/=l;
        }
      }
      details={mesh,normals};studioModels.set(source,details);
    }
    const eye=cam.kind==="view"?cam.eye:{
      x:cam.target.x-cam.dist*Math.cos(cam.yaw)*Math.cos(cam.pitch),
      y:cam.target.y-cam.dist*Math.sin(cam.yaw)*Math.cos(cam.pitch),z:cam.target.z+cam.dist*Math.sin(cam.pitch)};
    const key={x:-.42,y:-.35,z:.84},fill={x:.22,y:.84,z:.49};
    for(const [i,n] of details.normals){
      const v=details.mesh.verts[i],view=norm(sub(eye,v)),h=norm({x:view.x+key.x,y:view.y+key.y,z:view.z+key.z});
      const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
      const diffuse=Math.max(0,dot(n,key)),bounce=Math.max(0,dot(n,fill));
      const spec=Math.pow(Math.max(0,dot(n,h)),v.studioType===0?17:28)*(v.studioType===0?.20:.025);
      const light=Math.min(1.13,.66+.29*diffuse+.085*bounce+spec);
      v.paint=[light,light*(.989+.011*diffuse),light*(.963+.037*diffuse)];
    }
    return details.mesh;
  }

  function studioShadow(ctx,W,H,mesh,cam){
    if(cam.kind==="view"||cam.pitch<=.025)return;
    if(!shadowSurface)shadowSurface=root.document.createElement("canvas");
    const shadow=shadowSurface,s=shadow.getContext("2d"),quality=.65;
    const w=Math.max(1,Math.round(W*quality)),h=Math.max(1,Math.round(H*quality));
    if(shadow.width!==w||shadow.height!==h){shadow.width=w;shadow.height=h;}
    s.setTransform(w/W,0,0,h/H,0,0);s.clearRect(0,0,W,H);
    const bounds=meshBounds(mesh);
    if(!bounds.size)return;
    const ground=bounds.c.z-bounds.size.z*.5-bounds.r*.028;
    const projected=mesh.verts.map(p=>{
      const height=p.z-ground;
      return project(cam,{x:p.x+height*.45,y:p.y+height*.34,z:ground},W,H);
    });
    s.beginPath();
    for(const {ids} of root.VZ.depthRenderer.triangles(mesh)){
      let [a,b,c]=ids.map(i=>projected[i]);if(!a||!b||!c)continue;
      if((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)<0)[b,c]=[c,b];
      s.moveTo(a.x,a.y);s.lineTo(b.x,b.y);s.lineTo(c.x,c.y);s.closePath();
    }
    s.fillStyle="#66594b";s.fill();
    const fade=Math.min(1,cam.pitch/.35),radius=Math.min(13,Math.max(2.2,H*.013));
    ctx.save();const alpha=ctx.globalAlpha;
    if("filter" in ctx){
      ctx.filter="blur("+radius+"px)";ctx.globalAlpha=alpha*.29*fade;ctx.drawImage(shadow,0,0,W,H);
      ctx.filter="blur("+Math.max(1.5,radius*.36)+"px)";ctx.globalAlpha=alpha*.115*fade;ctx.drawImage(shadow,0,0,W,H);
    }else{
      const dpr=ctx.getTransform().a||1;
      ctx.shadowColor="#66594b";ctx.shadowBlur=2*radius*dpr;ctx.shadowOffsetX=2*W*dpr;
      ctx.globalAlpha=alpha*.36*fade;ctx.drawImage(shadow,-2*W,0,W,H);
    }
    ctx.restore();
  }

  function render(ctx, W, H, mesh, cam, opts) {
    if(opts?.studio&&mesh.verts.length){
      studioShadow(ctx,W,H,mesh,cam);
      return root.VZ.depthRenderer.draw(ctx,W,H,studioModel(mesh,cam),cam,{...opts,edges:false},PALETTE);
    }
    const palette=opts?.skin?{...PALETTE,...(FLIGHT_SKINS[opts.skin]||FLIGHT_SKINS.paper)}:PALETTE;
    return root.VZ.depthRenderer.draw(ctx, W, H, mesh, cam, opts || {}, palette);
  }

  /** Сетка на земле — точки, уходящие в перспективу. */
  function renderGround(ctx, W, H, cam, opts) {
    const o = opts || {};
    const step = o.step || 4;
    const count = o.count || 30;
    const center = cam.kind === "view" ? cam.target : cam.target;
    const cx = Math.round(center.x / step) * step;
    const cy = Math.round(center.y / step) * step;
    const span = (count / 2) * step;

    const pts = [];
    for (let i = -count / 2; i <= count / 2; i++) {
      for (let j = -count / 2; j <= count / 2; j++) {
        const p = { x: cx + i * step, y: cy + j * step, z: 0 };
        const s = proj(cam, p, W, H);
        if (s) pts.push({ s, wx: p.x, wy: p.y });
      }
    }
    pts.sort((a, b) => b.s.d - a.s.d);
    for (const p of pts) {
      const fade = Math.max(0, Math.min(1, 1 - p.s.d / (span * 2.4)));
      if (fade <= 0.02) continue;
      const r = 0.7 + 1.4 * fade;
      ctx.beginPath();
      ctx.arc(p.s.x, p.s.y, r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(146,166,190," + (0.14 + 0.34 * fade).toFixed(3) + ")";
      ctx.fill();
    }
  }

  root.VZ.render3d = { buildMesh, propMesh, fitsFuselage, fuselageRingsBetween, fuselageFloorAt, makeCamera, fitCamera, meshBounds, lateralDimension, project, unprojectToPlane, proj, makeViewCamera, projectView, render, renderGround, PALETTE, shade, studioSheet, airfoilSection, spanSurface, spanProfile };
})(typeof globalThis !== "undefined" ? globalThis : this);
