/* Учебные наружные компоновки и поузловой 3D-разбор эволюции авиации (1903 → 2025). */
(function (root) {
  "use strict";
  const R = root.VZ.render3d;
  const aircraft = [
    { id: "skyhawk", name: "Cessna 172P Skyhawk", type: "Подкосный высокоплан", length: 8.20, span: 10.97, height: 2.68, mtow: 1089,
      engine: "Lycoming O-320-D2J", bladeCount: 2, sourceName: "Cessna 172P · POH", source: "https://www.cpaviation.com/images/downloads/Cessna%20172P.pdf" },
    { id: "da40", name: "Diamond DA40 NG", type: "Свободнонесущий низкоплан", length: 8.06, span: 11.63, height: 1.97, mtow: 1310,
      engine: "Austro Engine AE300", bladeCount: 3, sourceName: "Diamond Aircraft", source: "https://www.diamondaircraft.com/en/private-pilots/aircraft/da40/tech-specs" }
  ];
  const components = [
    ["body", "Фюзеляж", "Соединяет крыло, кабину и оперение. Сужение хвостовой части хорошо видно в проекции сверху.", [0,0,0]],
    ["left", "Левая консоль", "Левую сторону определяют по направлению движения самолёта. Проследите переднюю и заднюю кромки до законцовки.", [0,-1.8,.65]],
    ["right", "Правая консоль", "Эта часть крыла передаёт нагрузку на фюзеляж. Сравните её с левой консолью в виде спереди.", [0,1.8,.65]],
    ["cabin", "Кабина", "Остекление обозначает положение экипажа относительно крыла. Сравните обзор у высокоплана и низкоплана.", [0,0,1.4]],
    ["tail", "Оперение", "Горизонтальные поверхности участвуют в управлении тангажом, вертикальная поверхность — рысканием.", [1.45,0,.65]],
    ["power", "Мотор и винт", "Винт передаёт энергию двигателя воздуху. Сравните число лопастей у двух учебных самолётов.", [-1.35,0,.2]],
    ["gear", "Шасси", "Две основные опоры и носовая опора образуют треугольник контакта с землёй.", [0,0,-1.1]]
  ];
  function studyModel(a) {
    const m=root.VZ.core.defaultModel(),high=a.highWing??(a.id==="skyhawk"),scale=12;
    const L=a.length/scale;
    m.referenceAircraft={id:a.id,name:a.name,source:a.source,scale};
    m.name=a.name+" · учебная модель 1:12";
    Object.assign(m.fuselage,{length:L,width:high?.087:.084,height:high?.095:.087,wingStation:L*(high?.29:.31),tailStation:L*.84,
      sections:[[0,.13,.13],[.10,.66,.59],[.25,1,.91],[.40,1,1],[.55,.79,.78],[.78,.34,.38],[1,.065,.09]].map(([t,w,h])=>({t,w,h}))});
    Object.assign(m.wing,{span:a.span/scale,rootChord:high?.138:.145,tipChord:high?.089:.052,dihedral:(high?2:4)*Math.PI/180,
      sweep:(high?1:5)*Math.PI/180,mountZ:m.fuselage.height*(high?.44:-.32),airfoil:high?"cambered":"laminar"});
    Object.assign(m.tail,{hSpan:L*.43,hChord:L*.13,vChord:L*.13,vHeight:L*.16,mountZ:high?.012:L*.15,arm:m.fuselage.tailStation-m.fuselage.wingStation});
    Object.assign(m.prop,{installed:true,blades:a.bladeCount});
    m.gear.installed=true;m.skin.id="foam";
    return m;
  }
  function startProject(a){
    const ui=root.VZ.ui,s=ui.State,old=s.model;
    s.versions.push({label:old.name,model:JSON.parse(JSON.stringify(old))});
    s.model=studyModel(a);s.model.eduProjectId=root.VZ.edu.uid();s.selection="wing";s.editor="assembly";s.explode=0;
    s.viewMode="iso";s.userYaw=0;s.userPitch=0;s.view.dist=1;
    ui.touch();ui.save();ui.go("builder");ui.toast("Создана учебная модель · предыдущая сборка сохранена в ангаре");
  }
  const abc = (x,y,z) => ({x,y,z});
  const paint = {skin:"#ebede9",glass:"#617781",rubber:"#333941",metal:"#99a3a7",stripe:"#db6039"};
  const decoded = new Map();
  function binary(base64) {return Uint8Array.from(atob(base64),c=>c.charCodeAt(0));}
  function museumModel(lite) {
    const lod=lite?"compact":"museum";
    if(decoded.has(lod))return decoded.get(lod);
    const bytes=binary(root.VZ.museumData[lod]);
    const dv=new DataView(bytes.buffer), jsonLength=dv.getUint32(12,true);
    const gltf=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+jsonLength)));
    const binOffset=20+jsonLength+8;
    const widths={SCALAR:1,VEC3:3,VEC4:4};
    const types={5121:Uint8Array,5123:Uint16Array,5126:Float32Array};
    function stream(index){
      const a=gltf.accessors[index],bv=gltf.bufferViews[a.bufferView];
      return new types[a.componentType](bytes.buffer,binOffset+(bv.byteOffset||0)+(a.byteOffset||0),a.count*widths[a.type]);
    }
    const srgb=n=>Math.round(255*(n<=.0031308?12.92*n:1.055*Math.pow(n,1/2.4)-.055));
    const groups=gltf.meshes.map(mesh=>{
      const p=mesh.primitives[0],pos=stream(p.attributes.POSITION),idx=stream(p.indices),col=stream(p.attributes.COLOR_0);
      const verts=[],faces=[],normals=[];
      for(let i=0;i<pos.length;i+=3){verts.push(abc(pos[i],-pos[i+2],pos[i+1]));normals.push([0,0,0]);}
      for(let i=0;i<idx.length;i+=3){
        const indices=[idx[i],idx[i+1],idx[i+2]];
        const [a,b,c]=indices.map(j=>verts[j]);
        const u=[b.x-a.x,b.y-a.y,b.z-a.z],v=[c.x-a.x,c.y-a.y,c.z-a.z];
        const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
        for(const j of indices)for(let k=0;k<3;k++)normals[j][k]+=n[k];
        const rgb=[0,1,2].map(c=>srgb(indices.reduce((a,v)=>a+col[4*v+c],0)/765));
        faces.push({v:indices,group:mesh.name,part:mesh.name,color:"#"+rgb.map(n=>n.toString(16).padStart(2,"0")).join("")});
      }
      verts.forEach((p,i)=>{
        const n=normals[i],len=Math.hypot(...n)||1;
        const light=.70+.30*Math.max(0,(-.32*n[0]-.44*n[1]+.84*n[2])/len);
        p.paint=[0,1,2].map(k=>light*srgb(col[4*i+k]/255)/255);
      });
      return {part:mesh.name,verts,faces};
    });
    decoded.set(lod,groups);return groups;
  }
  function meshFor(spec, spread = 0, solo = "", lite = false) {
    const verts=[], faces=[], L=spec.length, half=spec.span/2, H=spec.height;
    const shifts = Object.fromEntries(components.map(([id,,,offset])=>[id, offset]));
    if(spec.id==="skyhawk"){
      for(const piece of museumModel(lite)){
        if(solo&&piece.part!==solo)continue;
        const start=verts.length,[dx,dy,dz]=shifts[piece.part];
        for(const p of piece.verts)verts.push({x:p.x+dx*spread,y:p.y+dy*spread,z:p.z+dz*spread,paint:p.paint,part:piece.part});
        for(const f of piece.faces)faces.push({...f,v:f.v.map(i=>i+start)});
      }
      return {verts,faces};
    }
    function patch(part, rings, color, bands) {
      if (solo && solo!==part) return;
      const start=verts.length, n=rings[0].length, [dx,dy,dz]=shifts[part];
      rings.forEach(ring=>ring.forEach(p=>verts.push(abc(p.x+spread*dx,p.y+spread*dy,p.z+spread*dz))));
      const face=(indices,fill)=>faces.push({v:indices.map(i=>i+start),part,group:part,color:fill});
      face(Array.from({length:n},(_,i)=>n-1-i),color);
      for(let i=1;i<rings.length;i++) for(let j=0;j<n;j++) {
        const a=(i-1)*n+j,b=(i-1)*n+(j+1)%n;
        face([a,b,b+n,a+n],bands ? bands(i,j,n) : color);
      }
      face(Array.from({length:n},(_,i)=>(rings.length-1)*n+i),color);
    }
    function body(part, stations, color, bands) {
      const n=lite?10:20;
      patch(part,stations.map(([x,w,h,z])=>Array.from({length:n},(_,j)=>{
        const a=j*Math.PI*2/n;return abc(x*L,w*Math.cos(a),z+h*Math.sin(a));
      })),color,bands);
    }
    // Tube between two given points. The local cross-section frame is normal to the line.
    function tube(part,a,b,r,color,segments=6) {
      const vx=b.x-a.x,vy=b.y-a.y,vz=b.z-a.z, len=Math.hypot(vx,vy,vz);
      if (!len) return;
      const d=abc(vx/len,vy/len,vz/len);
      const horiz=Math.hypot(d.x,d.y);
      const u=horiz>1e-8?abc(-d.y/horiz,d.x/horiz,0):abc(1,0,0);
      const v=abc(d.y*u.z-d.z*u.y,d.z*u.x-d.x*u.z,d.x*u.y-d.y*u.x);
      patch(part,[a,b].map(p=>Array.from({length:segments},(_,j)=>{
        const t=2*Math.PI*j/segments,c=r*Math.cos(t),s=r*Math.sin(t);
        return abc(p.x+c*u.x+s*v.x,p.y+c*u.y+s*v.y,p.z+c*u.z+s*v.z);
      })),color);
    }
    // Rounded leading edge, cambered upper surface, tapered tip.
    function foil(part, sections, color) {
      const outline=[[0,0],[.055,.62],[.20,1],[.42,.87],[.72,.45],[1,.02],[.72,-.24],[.39,-.32],[.13,-.32]];
      patch(part,sections.map(([x,y,z,chord,thickness])=>outline.map(([a,b])=>abc(x+a*chord,y,z+b*thickness))),color);
    }
    const cw=.60, cabX=.32, wingZ=-.15;
    body("body",[[.15,.43,.40,-.05],[.24,cw,.47,-.03],[.36,cw,.50,-.04],[.48,.53,.38,-.05],[.67,.30,.24,-.02],[.89,.12,.11,.11],[.985,.035,.04,.14]],paint.skin,(i,j,n)=>{
      const t=(j+.5)/n;return i<6&&((t>.51&&t<.59)||(t>.91&&t<.99))?paint.stripe:paint.skin;
    });
    body("cabin",[[cabX-.135,.34,.02,.28],[cabX-.07,cw*.88,.36,.35],[cabX+.01,cw*.91,.41,.35],[cabX+.09,.49,.25,.36],[cabX+.16,.22,.022,.28]],paint.glass);
    // The front cowling and spinner belong to the power assembly.
    body("power",[[.005,.11,.12,-.04],[.035,.24,.23,-.04],[.065,.36,.36,-.06],[.15,.43,.40,-.05]],paint.skin);
    for(let j=0;j<spec.bladeCount;j++){
      const angle=(j/spec.bladeCount)*2*Math.PI+.36;
      const bladeSection=(r,x,width)=>[[x-.027,-width],[x+.027,-width],[x+.027,width],[x-.027,width]].map(([sx,a])=>
        abc(sx,Math.cos(angle)*r-Math.sin(angle)*a,-.04+Math.sin(angle)*r+Math.cos(angle)*a));
      patch("power",[bladeSection(.06,.025*L,.035),bladeSection(.56,.024*L,.10),bladeSection(.86,.022*L,.035)],paint.rubber);
    }
    const tipX=.37;
    for(const side of [-1,1]){
      const part=side<0?"left":"right";
      foil(part,[[L*.28,side*.43,wingZ,1.54,.135],[L*.28,side*half*.55,wingZ+.12,1.49,.12],[L*tipX,side*half*.975,wingZ+.28,.69,.076],[L*(tipX+.017),side*half,wingZ+.3,.48,.045]],paint.skin);
      const tailZ=1.04;
      foil("tail",[[L*.835,side*.05,tailZ,1.02,.080],[L*.886,side*(1.64),tailZ+.06,.47,.048]],paint.skin);
    }
    // Thin vertical tail with a swept leading edge.
    const finTop=1.10;
    const fin=[[.76*L,.12],[.91*L,finTop],[.978*L,finTop],[.99*L,.16]];
    patch("tail",[-.045,.045].map(y=>fin.map(([x,z])=>abc(x,y,z))),paint.skin);
    const wheelRadius=.19, ground=finTop-H;
    const wheel=(x,y)=>tube("gear",abc(x,y-.085,ground+wheelRadius),abc(x,y+.085,ground+wheelRadius),wheelRadius,paint.rubber,lite?10:16);
    for(const side of [-1,1]){
      tube("gear",abc(L*.40,side*.42,-.27),abc(L*.42,side*1.16,ground+wheelRadius),.060,paint.metal);
      wheel(L*.42,side*1.16);
    }
    tube("gear",abc(L*.14,0,-.26),abc(L*.14,0,ground+wheelRadius),.058,paint.metal);
    wheel(L*.14,0);
    return {verts,faces};
  }

  function cutExterior(mesh,fraction) {
    if(fraction>=1||!mesh.verts.length)return mesh;
    const verts=[],faces=[],sectionLines=[],original=new Map(),cuts=new Map();
    let min=Infinity,max=-Infinity;
    for(const p of mesh.verts){min=Math.min(min,p.x);max=Math.max(max,p.x);}
    const plane=min+(max-min)*fraction;
    function keep(i){if(!original.has(i)){original.set(i,verts.length);verts.push(mesh.verts[i]);}return original.get(i);}
    function intercept(i,j){
      const key=i<j?i+"-"+j:j+"-"+i;
      if(cuts.has(key))return cuts.get(key);
      const a=mesh.verts[i],b=mesh.verts[j],t=(plane-a.x)/(b.x-a.x);
      const p={x:plane,y:a.y+t*(b.y-a.y),z:a.z+t*(b.z-a.z),part:a.part};
      if(a.paint)p.paint=a.paint.map((v,k)=>v+t*(b.paint[k]-v));
      const index=verts.length;verts.push(p);cuts.set(key,index);return index;
    }
    for(const face of mesh.faces){
      const polygon=[],edge=[];
      let i=face.v.at(-1);
      for(const j of face.v){
        const before=mesh.verts[i].x<=plane,after=mesh.verts[j].x<=plane;
        if(before!==after){const ix=intercept(i,j);polygon.push(ix);edge.push(ix);}
        if(after)polygon.push(keep(j));
        i=j;
      }
      if(edge.length===2)sectionLines.push(edge);
      for(let j=2;j<polygon.length;j++)faces.push({...face,v:[polygon[0],polygon[j-1],polygon[j]]});
    }
    return {verts,faces,sectionLines};
  }

  /* ============================================================
     СОСТОЯНИЕ И УТИЛИТЫ РЕЖИМА «ЭВОЛЮЦИЯ И РАЗБОР 3D» + МУЗЕЙ
     ============================================================ */
  const state = {
    mode: "pbr",
    evoId: "wright-1903",
    evoPart: "wingL",
    evoExplode: 0,
    evoSolo: false,
    evoXray: false,
    evoGuides: true,
    evoPlaying: false,
    evoAnimDir: 1,
    evoHoldTimer: 0,
    returnScreen: null,
    aircraftId: "skyhawk",
    part: "left",
    spread: 0,
    solo: false,
    yaw: .91,
    pitch: .34,
    zoom: 1,
    pov: "iso",
    quiz: null,
    section: 100,
    ruler: false,
    points: []
  };

  let cachedScene = null;
  let lastScene = null;
  let animRaf = 0;
  let lastAnimTime = 0;
  let glState = null;

  const active = () => aircraft.find(a => a.id === state.aircraftId) || aircraft[0];
  const evo = () => root.VZ.aircraftEvolution;

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, ch => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[ch]));
  }

  function cleanupWebGL() {
    if (!glState) return;
    try {
      for (const g of glState.geometries) g.dispose();
      for (const m of glState.materials) m.dispose();
      glState.renderer.dispose();
    } catch {}
    glState = null;
  }

  function stopAnimation() {
    state.evoPlaying = false;
    if (animRaf) {
      cancelAnimationFrame(animRaf);
      animRaf = 0;
    }
    const btn = document.getElementById("evo-play-btn");
    if (btn) {
      btn.setAttribute("aria-pressed", "false");
      btn.textContent = "▶ Анимация разбора";
    }
  }

  function setEvolutionAircraft(id, options = {}) {
    const ev = evo();
    if (!ev) return;
    const spec = ev.getById(id);
    state.mode = "evolution";
    state.evoId = spec.id;
    state.evoPart = "wingL";
    state.evoSolo = false;
    state.returnScreen = options.returnScreen || null;
    if (options.autoplay) {
      state.evoExplode = 0;
      state.evoAnimDir = 1;
      state.evoHoldTimer = 0;
      state.evoPlaying = true;
    }
  }

  /* ============================================================
     THREE.JS WEBGL PBR РЕНДЕРЕР + SOFTWARE DEPTH FALLBACK
     ============================================================ */
  function buildThreeScene(T, evoMesh, spec) {
    const scene = new T.Scene();
    const hemi = new T.HemisphereLight(0xf8fbff, 0x6c7a89, 1.85);
    scene.add(hemi);
    const key = new T.DirectionalLight(0xfffcf5, 2.25);
    key.position.set(-spec.length * 0.8, -spec.span * 0.6, spec.length * 1.4);
    scene.add(key);
    const rim = new T.DirectionalLight(0xdbeafe, 0.95);
    rim.position.set(spec.length * 1.1, spec.span * 0.9, -spec.height * 0.4);
    scene.add(rim);

    const geometries = [];
    const materials = [];
    const pickTargets = [];

    const buckets = new Map();
    for (const face of evoMesh.faces) {
      if (face.v.length < 3) continue;
      const isSelected = !state.evoSolo && face.part === state.evoPart;
      const isSkin = !!face.skin && state.evoXray && face.part !== "frame_ribs" && face.part !== state.evoPart;
      const keyStr = `${face.part}|${face.color}|${isSelected ? 1 : 0}|${isSkin ? 1 : 0}`;
      let b = buckets.get(keyStr);
      if (!b) {
        b = { part: face.part, color: face.color, isSelected, isSkin, positions: [] };
        buckets.set(keyStr, b);
      }
      for (let k = 2; k < face.v.length; k++) {
        const i0 = face.v[0], i1 = face.v[k - 1], i2 = face.v[k];
        const a = evoMesh.verts[i0], b1 = evoMesh.verts[i1], c = evoMesh.verts[i2];
        b.positions.push(a.x, a.y, a.z, b1.x, b1.y, b1.z, c.x, c.y, c.z);
      }
    }

    for (const b of buckets.values()) {
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(b.positions, 3));
      geo.computeVertexNormals();
      geometries.push(geo);

      const baseCol = new T.Color(b.color || "#cbd5e1");
      if (b.isSelected) baseCol.lerp(new T.Color("#e87832"), 0.34);
      const isMetal = b.part === "engines" || b.part === "gear";
      const isGlass = b.part === "cabin";
      const isRib = b.part === "frame_ribs";
      const mat = new T.MeshStandardMaterial({
        color: baseCol,
        side: T.DoubleSide,
        roughness: isMetal ? 0.35 : isGlass ? 0.18 : isRib ? 0.55 : 0.62,
        metalness: isMetal ? 0.58 : isGlass ? 0.15 : 0.08,
        transparent: b.isSkin || isGlass,
        opacity: b.isSkin ? 0.20 : isGlass ? 0.72 : 1.0,
        depthWrite: !b.isSkin,
        emissive: b.isSelected ? new T.Color("#e87832") : new T.Color(0x000000),
        emissiveIntensity: b.isSelected ? 0.22 : 0
      });
      materials.push(mat);

      const mesh = new T.Mesh(geo, mat);
      mesh.userData.part = b.part;
      mesh.renderOrder = b.isSkin ? 2 : isRib ? 1 : 0;
      scene.add(mesh);
      if (!b.isSkin) pickTargets.push(mesh);
    }

    if (state.evoGuides && evoMesh.guideLines?.length) {
      for (const gl of evoMesh.guideLines) {
        const lineGeo = new T.BufferGeometry().setFromPoints([
          new T.Vector3(gl.from.x, gl.from.y, gl.from.z),
          new T.Vector3(gl.to.x, gl.to.y, gl.to.z)
        ]);
        const lineMat = new T.LineBasicMaterial({
          color: gl.part === state.evoPart ? 0xe87832 : 0x195dd8,
          transparent: true,
          opacity: gl.part === state.evoPart ? 0.95 : 0.58
        });
        geometries.push(lineGeo);
        materials.push(lineMat);
        scene.add(new T.Line(lineGeo, lineMat));
      }
    }

    return { scene, geometries, materials, pickTargets };
  }

  function ensureWebGL(host) {
    const T = root.VZField3D;
    let low = false;
    try { low = localStorage.getItem("vzlet_low_detail") === "1"; } catch {}
    if (!T?.WebGLRenderer || low) return null;

    const glCanvas = host.querySelector("#aircraft-gl-canvas");
    if (!glCanvas) return null;
    if (glState && glState.canvas === glCanvas) return glState;

    cleanupWebGL();
    try {
      const renderer = new T.WebGLRenderer({ canvas: glCanvas, alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.setClearColor(0x000000, 0);
      const camera = new T.PerspectiveCamera(36, 1, 0.01, 5000);
      camera.up.set(0, 0, 1);
      glState = { T, canvas: glCanvas, renderer, camera, geometries: [], materials: [], pickTargets: [], scene: null, cacheKey: "" };
      return glState;
    } catch {
      return null;
    }
  }

  function drawCallout(ctx, W, H, mesh, cam, label, highlightPart) {
    if (W <= 310 || !label) return;
    const ids = new Set(mesh.faces.filter(f => f.part === highlightPart).flatMap(f => f.v));
    if (!ids.size) return;
    const point = abc(0, 0, 0);
    for (const i of ids) {
      const p = mesh.verts[i];
      point.x += p.x / ids.size;
      point.y += p.y / ids.size;
      point.z += p.z / ids.size;
    }
    const p = R.project(cam, point, W, H);
    if (!p) return;
    ctx.save();
    ctx.font = '600 12px "Inter V", Inter, Arial, sans-serif';
    const width = ctx.measureText(label).width + 18;
    const x = Math.max(8, Math.min(W - width - 8, p.x + (p.x < W * 0.5 ? -width - 34 : 34)));
    const y = Math.max(8, Math.min(H - 34, p.y - 52));
    ctx.strokeStyle = "#b4561b";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(x + width / 2, y + 11);
    ctx.stroke();
    ctx.fillStyle = "#e87832";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.fillRect(x, y, width, 24);
    ctx.strokeStyle = "#c6d2de";
    ctx.strokeRect(x, y, width, 24);
    ctx.fillStyle = "#17212b";
    ctx.fillText(label, x + 9, y + 16);
    ctx.restore();
  }

  function drawEvolution() {
    const ev = evo();
    const host = document.getElementById("aircraft-explorer");
    const canvas = document.getElementById("aircraft-canvas");
    if (!ev || !host || !canvas) return;
    const { ctx, W, H } = root.VZ.ui.fitCanvas(canvas, null);
    if (W < 10 || H < 10) return;

    const spec = ev.getById(state.evoId);
    let low = false;
    try { low = localStorage.getItem("vzlet_low_detail") === "1"; } catch {}
    const solo = state.evoSolo ? state.evoPart : "";
    const mesh = ev.buildEvolutionMesh(spec.id, state.evoExplode, { solo, lite: low });
    const full = state.evoExplode === 0 && !solo ? mesh : ev.buildEvolutionMesh(spec.id, state.evoExplode, { lite: low });

    const cam = R.fitCamera(full, state.yaw, state.pitch, W, H, 36, 1.24);
    cam.dist *= state.zoom;
    ctx.clearRect(0, 0, W, H);

    const gl = ensureWebGL(host);
    const glCanvas = host.querySelector("#aircraft-gl-canvas");
    if (gl && glCanvas) {
      glCanvas.hidden = false;
      const T = gl.T;
      const cacheKey = `${spec.id}|${state.evoExplode.toFixed(4)}|${solo}|${state.evoPart}|${state.evoXray}|${state.evoGuides}`;
      if (gl.cacheKey !== cacheKey) {
        for (const g of gl.geometries) g.dispose();
        for (const m of gl.materials) m.dispose();
        const built = buildThreeScene(T, mesh, spec);
        gl.scene = built.scene;
        gl.geometries = built.geometries;
        gl.materials = built.materials;
        gl.pickTargets = built.pickTargets;
        gl.cacheKey = cacheKey;
      }
      const eye = {
        x: cam.target.x - cam.dist * Math.cos(cam.yaw) * Math.cos(cam.pitch),
        y: cam.target.y - cam.dist * Math.sin(cam.yaw) * Math.cos(cam.pitch),
        z: cam.target.z + cam.dist * Math.sin(cam.pitch)
      };
      gl.camera.fov = cam.fov;
      gl.camera.aspect = W / H;
      gl.camera.near = Math.max(0.01, cam.dist * 0.02);
      gl.camera.far = Math.max(200, cam.dist * 20);
      gl.camera.position.set(eye.x, eye.y, eye.z);
      gl.camera.lookAt(cam.target.x, cam.target.y, cam.target.z);
      gl.camera.updateProjectionMatrix();
      gl.renderer.setSize(W, H, false);
      gl.renderer.render(gl.scene, gl.camera);
      lastScene = { canvas, W, H, mesh, cam, gl, isEvolution: true };
    } else {
      if (glCanvas) glCanvas.hidden = true;
      let renderMesh = mesh;
      if (state.evoXray && !state.evoSolo) {
        renderMesh = {
          verts: mesh.verts,
          faces: mesh.faces.filter(f => !f.skin || f.part === state.evoPart)
        };
      }
      if (renderMesh.faces.length) {
        R.render(ctx, W, H, renderMesh, cam, { edges: true, highlight: state.evoPart });
      }
      if (state.evoGuides && mesh.guideLines?.length) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.4;
        for (const glLine of mesh.guideLines) {
          const p0 = R.project(cam, glLine.from, W, H);
          const p1 = R.project(cam, glLine.to, W, H);
          if (!p0 || !p1) continue;
          ctx.strokeStyle = glLine.part === state.evoPart ? "#e87832" : "#195dd8";
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
        ctx.restore();
      }
      lastScene = { canvas, W, H, mesh: renderMesh, cam, gl: null, isEvolution: true };
    }

    if (!state.evoSolo) {
      const partMeta = ev.partsFor(spec).find(p => p.id === state.evoPart);
      if (partMeta) drawCallout(ctx, W, H, mesh, cam, partMeta.label, state.evoPart);
    }
  }

  /* ============================================================
     МУЗЕЙНЫЙ РЕНДЕР (CESSNA GLB / DA40 / CUTEXTERIOR)
     ============================================================ */
  function preview(canvas, spec, interactive = false) {
    const { ctx, W, H } = root.VZ.ui.fitCanvas(canvas, null);
    if (W < 10 || H < 10) return;
    const lite = !interactive || localStorage.getItem("vzlet_low_detail") === "1", solo = interactive && state.solo ? state.part : "";
    const key = [spec.id, state.spread, solo, lite, state.section].join("/");
    let full, mesh;
    if (interactive && cachedScene?.key === key) ({ full, mesh } = cachedScene);
    else {
      full = meshFor(spec, interactive ? state.spread : 0, solo, lite); mesh = interactive ? cutExterior(full, state.section / 100) : full;
      if (interactive) cachedScene = { key, full, mesh };
    }
    const cam = R.fitCamera(full, interactive ? state.yaw : .91, interactive ? state.pitch : .27, W, H, 32, 1.18);
    if (interactive) cam.dist *= state.zoom;
    ctx.clearRect(0, 0, W, H);
    const highlighted = interactive ? state.part : null;
    if (mesh.faces.length)
      R.render(ctx, W, H, mesh, cam, { edges: false, highlight: highlighted });
    if (interactive) {
      lastScene = { canvas, W, H, mesh, cam, isEvolution: false };
      if (mesh.sectionLines) {
        ctx.strokeStyle = "#b45129"; ctx.lineWidth = 1; ctx.beginPath();
        for (const edge of mesh.sectionLines) {
          const [a, b] = edge.map(i => R.project(cam, mesh.verts[i], W, H)); if (a && b) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
        }
        ctx.stroke();
      }
      if (state.ruler) {
        const points = state.points.map(p => R.project(cam, p, W, H)).filter(Boolean);
        ctx.lineWidth = 2; ctx.strokeStyle = "#c23b13"; ctx.fillStyle = "white";
        if (points.length === 2) { ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y); ctx.lineTo(points[1].x, points[1].y); ctx.stroke(); }
        points.forEach((p, i) => {
          ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.font = 'bold 13px Arial'; ctx.strokeStyle = "white"; ctx.lineWidth = 3; ctx.strokeText(i ? "B" : "A", p.x + 8, p.y - 5);
          ctx.fillStyle = "#aa3719"; ctx.fillText(i ? "B" : "A", p.x + 8, p.y - 5); ctx.strokeStyle = "#c23b13"; ctx.fillStyle = "white"; ctx.lineWidth = 2;
        });
      } else if (W > 310 && !state.solo && !state.quiz && state.section === 100) {
        const label = components.find(c => c[0] === state.part)?.[1];
        if (label) drawCallout(ctx, W, H, mesh, cam, label, state.part);
      }
    }
  }

  function draw() {
    if (state.mode === "evolution" && evo()) {
      drawEvolution();
      return;
    }
    const canvas = document.getElementById("aircraft-canvas");
    if (canvas) preview(canvas, active(), true);
  }

  function pick(x, y) {
    if (!lastScene) return;
    if (!lastScene.isEvolution && state.quiz) return;

    if (lastScene.isEvolution && lastScene.gl?.pickTargets?.length) {
      const gl = lastScene.gl;
      const ndc = new gl.T.Vector2((x / lastScene.W) * 2 - 1, -(y / lastScene.H) * 2 + 1);
      const raycaster = new gl.T.Raycaster();
      raycaster.setFromCamera(ndc, gl.camera);
      const hits = raycaster.intersectObjects(gl.pickTargets, false);
      if (hits.length && hits[0].object?.userData?.part) {
        state.evoPart = hits[0].object.userData.part;
        updateEvolutionUI();
        return;
      }
    }

    const { mesh, cam, W, H } = lastScene;
    const projected = mesh.verts.map(v => R.project(cam, v, W, H));
    let best = Infinity, selected = null, vertex = null;
    for (const f of mesh.faces) {
      for (let n = 2; n < f.v.length; n++) {
        const ids = [f.v[0], f.v[n - 1], f.v[n]], [a, b, c] = ids.map(i => projected[i]);
        if (!a || !b || !c) continue;
        const denom = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
        if (Math.abs(denom) < 1e-9) continue;
        const u = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / denom;
        const v = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / denom, w = 1 - u - v;
        if (u < 0 || v < 0 || w < 0) continue;
        const depth = 1 / (u / a.d + v / b.d + w / c.d);
        if (depth >= best) continue;
        best = depth; selected = f.part;
        vertex = ids.reduce((closer, i) => Math.hypot(projected[i].x - x, projected[i].y - y) < Math.hypot(projected[closer].x - x, projected[closer].y - y) ? i : closer);
      }
    }
    if (lastScene.isEvolution) {
      if (selected) {
        state.evoPart = selected;
        updateEvolutionUI();
      }
      return;
    }
    if (state.ruler && vertex !== null) {
      if (state.points.length === 2) state.points = [];
      state.points.push(mesh.verts[vertex]); updateMuseumUI(); return;
    }
    if (selected) { state.part = selected; updateMuseumUI(); }
  }

  /* ============================================================
     АНИМАЦИЯ РАЗБОРА (PLAY / PAUSE)
     ============================================================ */
  function stepAnimation(now) {
    if (!state.evoPlaying || state.mode !== "evolution" || root.VZ.ui?.State?.screen !== "aircraft") {
      animRaf = 0;
      return;
    }
    if (!lastAnimTime) lastAnimTime = now;
    const dt = Math.min(0.05, (now - lastAnimTime) / 1000);
    lastAnimTime = now;

    if (state.evoHoldTimer > 0) {
      state.evoHoldTimer -= dt;
    } else {
      state.evoExplode += state.evoAnimDir * dt * 0.42;
      if (state.evoExplode >= 1) {
        state.evoExplode = 1;
        state.evoAnimDir = -1;
        state.evoHoldTimer = 1.1;
      } else if (state.evoExplode <= 0) {
        state.evoExplode = 0;
        state.evoAnimDir = 1;
        state.evoHoldTimer = 0.7;
      }
    }

    const slider = document.getElementById("air-spread");
    const out = document.getElementById("spread-output");
    if (slider) slider.value = String(Math.round(state.evoExplode * 100));
    if (out) out.textContent = Math.round(state.evoExplode * 100) + " %";
    drawEvolution();
    animRaf = requestAnimationFrame(stepAnimation);
  }

  function togglePlay() {
    if (state.evoPlaying) {
      stopAnimation();
      return;
    }
    state.evoPlaying = true;
    if (state.evoExplode >= 0.99) state.evoAnimDir = -1;
    else if (state.evoExplode <= 0.01) state.evoAnimDir = 1;
    state.evoHoldTimer = 0;
    lastAnimTime = 0;
    const btn = document.getElementById("evo-play-btn");
    if (btn) {
      btn.setAttribute("aria-pressed", "true");
      btn.textContent = "❚❚ Пауза";
    }
    animRaf = requestAnimationFrame(stepAnimation);
  }

  /* ============================================================
     UI ОБНОВЛЕНИЕ И РЕНДЕРИНГ ЭКРАНА #scr-aircraft
     ============================================================ */
  function updateEvolutionUI() {
    const host = document.getElementById("aircraft-explorer");
    const ev = evo();
    if (!host || !ev) return;
    const spec = ev.getById(state.evoId);
    const parts = ev.partsFor(spec);
    if (!parts.some(p => p.id === state.evoPart)) state.evoPart = parts[0].id;
    const partMeta = parts.find(p => p.id === state.evoPart);
    const detail = spec.partsInfo?.[state.evoPart] || {};

    const info = host.querySelector(".air-info");
    if (info) {
      info.querySelector("h3").textContent = partMeta.label;
      info.querySelector("[data-part-what]").textContent = detail.what || "";
      info.querySelector("[data-part-evo]").textContent = detail.evo || "";
      info.querySelector("[data-part-specs]").textContent = detail.specs || "";
      const soloBtn = info.querySelector("[data-solo]");
      soloBtn.setAttribute("aria-pressed", String(state.evoSolo));
      soloBtn.textContent = state.evoSolo ? "Показать все узлы" : "Только этот узел";
    }
    host.querySelectorAll("[data-part]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.part === state.evoPart)));
    const spreadEl = host.querySelector("#air-spread");
    if (spreadEl) {
      spreadEl.disabled = state.evoSolo;
      spreadEl.value = Math.round(state.evoExplode * 100);
    }
    const outEl = host.querySelector("#spread-output");
    if (outEl) outEl.textContent = Math.round(state.evoExplode * 100) + " %";
    const xrayBtn = host.querySelector("#evo-xray-btn");
    if (xrayBtn) xrayBtn.setAttribute("aria-pressed", String(state.evoXray));
    const guidesBtn = host.querySelector("#evo-guides-btn");
    if (guidesBtn) guidesBtn.setAttribute("aria-pressed", String(state.evoGuides));

    drawEvolution();
  }

  function wireStageEvents(host) {
    const cv = host.querySelector("#aircraft-canvas");
    if (!cv) return;
    let drag = null;
    function markView(name) {
      state.pov = name;
      host.querySelectorAll("[data-pov]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.pov === name)));
    }
    markView(state.pov);

    cv.onpointerdown = e => {
      if (drag) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch, moved: false };
      cv.setPointerCapture(e.pointerId);
    };
    cv.onpointermove = e => {
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) < 4 && !drag.moved) return;
      if (!drag.moved) markView("");
      drag.moved = true;
      state.yaw = drag.yaw + dx * .009;
      state.pitch = Math.max(-1.5, Math.min(1.5, drag.pitch + dy * .007));
      draw();
    };
    cv.onpointerup = e => {
      if (!drag || drag.id !== e.pointerId) return;
      if (!drag.moved) {
        const b = cv.getBoundingClientRect();
        pick(e.clientX - b.left, e.clientY - b.top);
      }
      drag = null;
    };
    cv.onpointercancel = () => { drag = null; };
    cv.onwheel = e => {
      e.preventDefault();
      state.zoom = Math.max(.45, Math.min(2.4, state.zoom * Math.exp(Math.sign(e.deltaY) * .095)));
      draw();
    };
    cv.onkeydown = e => {
      const moves = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1] };
      if (!moves[e.key]) return;
      e.preventDefault();
      markView("");
      state.yaw += moves[e.key][0];
      state.pitch = Math.max(-1.5, Math.min(1.5, state.pitch + moves[e.key][1]));
      draw();
    };

    host.querySelectorAll("[data-pov]").forEach(b => b.onclick = () => {
      const views = { iso: [.91, .32], top: [0, Math.PI / 2], side: [Math.PI / 2, 0], front: [0, 0] };
      [state.yaw, state.pitch] = views[b.dataset.pov];
      markView(b.dataset.pov);
      state.zoom = 1;
      draw();
    });
  }

  function photoFigure(id, caption) {
    const photo = root.VZ.exhibitPhotos?.[id];
    if (!photo) return "";
    return `<figure class="air-archive"><img src="${esc(photo.src)}" alt="${esc(caption)}">
      <figcaption>${esc(caption)} · <a href="${esc(photo.source)}" target="_blank" rel="noopener noreferrer">${esc(photo.artist)}</a>
      · ${photo.licenseUrl ? `<a href="${esc(photo.licenseUrl)}" target="_blank" rel="noopener noreferrer">${esc(photo.license)}</a>` : esc(photo.license)}</figcaption></figure>`;
  }

  function partNotes(entries) {
    return '<section class="air-part-notes"><h2>Узлы конструкции</h2>' + entries.map(([label, ...notes]) =>
      `<details><summary>${esc(label)}</summary>${notes.filter(Boolean).map(text => `<p>${esc(text)}</p>`).join("")}</details>`
    ).join("") + "</section>";
  }

  function renderEvolutionScreen(host) {
    const ev = evo();
    const list = ev.list;
    const idx = Math.max(0, list.findIndex(a => a.id === state.evoId));
    const spec = list[idx];
    const historicalPhoto = root.VZ.exhibitPhotos?.[spec.id];
    const photoView = spec.id !== "school86-rc-2025";
    if (photoView) {
      stopAnimation();
      cleanupWebGL();
      ev.navState.autoplayRequested = false;
    }
    const parts = ev.partsFor(spec);
    if (!parts.some(p => p.id === state.evoPart)) state.evoPart = parts[0].id;
    const prevSpec = idx > 0 ? list[idx - 1] : null;
    const nextSpec = idx < list.length - 1 ? list[idx + 1] : null;

    const fmtDim = n => n < 2 ? Math.round(n * 1000) + " мм" : n.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " м";
    const fmtMass = kg => kg < 10 ? Math.round(kg * 1000) + " г" : kg >= 1000 ? (kg / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 1 }) + " т" : kg.toLocaleString("ru-RU") + " кг";

    const backLinks = [];
    if (state.returnScreen === "lessons") {
      backLinks.push('<a class="air-back air-back-story" href="#lessons" data-go="lessons">← Назад к истории</a>');
    }
    backLinks.push('<a class="air-back" href="#hangar" data-go="hangar">← Ангар</a>');

    host.innerHTML =
      `<header class="air-head evo-head">` +
        `<div>` +
          `<div class="evo-crumbs">${backLinks.join('<span class="evo-crumb-sep">·</span>')}<span class="evo-era-pill">${esc(spec.era)}</span></div>` +
          `<h1>${esc(spec.name)}</h1>` +
          `<p>${esc(spec.type)}</p>` +
        `</div>` +
        `<div class="evo-head-actions">` +
          (spec.id === "wright-1903" ? '<button type="button" class="evo-btn-primary" id="evo-mode-pbr">Музейный 3D-скан Wright Flyer</button>' : "") +
          (spec.id === "skyhawk-1956" ? '<button type="button" class="evo-btn-primary" id="evo-mode-museum">3D-модель Cessna 172P и линейка</button>' : "") +
          `<button type="button" class="evo-btn-ghost" id="evo-open-builder">Создать учебный проект</button>` +
        `</div>` +
      `</header>` +

      `<nav class="evo-timeline" aria-label="Хронологическая шкала эволюции авиации">` +
        `<button type="button" class="evo-step-btn" id="evo-prev" ${!prevSpec ? "disabled" : ""} title="${prevSpec ? esc(prevSpec.name) : ""}">← Прошлый век</button>` +
        `<div class="evo-years" role="tablist">${list.map(a =>
          `<button type="button" role="tab" class="evo-year-pill" data-evo-id="${esc(a.id)}" aria-selected="${a.id === spec.id}">` +
            `<b>${a.year}</b><span>${esc(a.shortName)}</span>` +
          `</button>`
        ).join("")}</div>` +
        `<button type="button" class="evo-step-btn" id="evo-next" ${!nextSpec ? "disabled" : ""} title="${nextSpec ? esc(nextSpec.name) : ""}">Следующая эпоха →</button>` +
      `</nav>` +

      (photoView ? photoFigure(spec.id, historicalPhoto?.caption || spec.shortName) +
        partNotes(parts.map(part => {
          const note = spec.partsInfo[part.id] || {};
          return [part.label, note.what, note.specs, note.evo];
        })) :
        '<h2>Учебная схема узлов</h2>' +
      `<div class="air-layout evo-layout">` +
        `<div class="air-scene evo-scene">` +
          `<div class="evo-toolbar">` +
            `<div class="air-views">` +
              [['iso', 'Изометрия'], ['top', 'Сверху'], ['side', 'Сбоку'], ['front', 'Нос']].map(([v, l]) => `<button type="button" data-pov="${v}">${l}</button>`).join('') +
            `</div>` +
            `<div class="evo-toggles">` +
              `<button type="button" id="evo-play-btn" class="evo-play-btn" aria-pressed="${state.evoPlaying}">${state.evoPlaying ? "❚❚ Пауза" : "▶ Анимация разбора"}</button>` +
              `<button type="button" id="evo-xray-btn" aria-pressed="${state.evoXray}">Сквозь обшивку</button>` +
              `<button type="button" id="evo-guides-btn" aria-pressed="${state.evoGuides}">Направляющие</button>` +
            `</div>` +
          `</div>` +
          `<div class="evo-stage-box">` +
            `<canvas id="aircraft-gl-canvas" aria-hidden="true"></canvas>` +
            `<canvas id="aircraft-canvas" tabindex="0" aria-label="Интерактивный 3D-разбор узлов самолёта. Перетаскивание поворачивает модель, колесо меняет масштаб, клик выбирает узел."></canvas>` +
          `</div>` +
          `<label class="air-range" for="air-spread">` +
            `<span>Разнести узлы</span>` +
            `<input id="air-spread" type="range" min="0" max="100" value="${Math.round(state.evoExplode * 100)}">` +
            `<output id="spread-output">${Math.round(state.evoExplode * 100)} %</output>` +
          `</label>` +
        `</div>` +

        `<aside class="air-aside evo-aside">` +
          `<h2>Узлы конструкции (${parts.length})</h2>` +
          `<div class="air-parts">${parts.map((p, i) =>
            `<button type="button" data-part="${p.id}" aria-pressed="${p.id === state.evoPart}">` +
              `<span>${String(i + 1).padStart(2, "0")}</span>` +
              `<i class="evo-dot" style="background:${p.swatch}" aria-hidden="true"></i>` +
              `<b>${esc(p.label)}</b>` +
            `</button>`
          ).join("")}</div>` +
          `<div class="air-info evo-part-card">` +
            `<h3></h3>` +
            `<p class="evo-part-what" data-part-what></p>` +
            `<div class="evo-part-block"><span>Как эволюционировал узел</span><p data-part-evo></p></div>` +
            `<div class="evo-part-block"><span>Инженерные данные</span><p class="evo-mono" data-part-specs></p></div>` +
            `<button type="button" data-solo></button>` +
          `</div>` +
        `</aside>` +
      `</div>`) +

      `<dl class="air-facts evo-facts">` +
        [
          [fmtDim(spec.span), "Размах крыла"],
          [fmtDim(spec.length), "Длина"],
          [fmtDim(spec.height), "Высота"],
          [fmtMass(spec.mtow), "Взлётная масса"],
          [spec.speedKmh.toLocaleString("ru-RU") + " км/ч", "Макс. скорость"],
          [spec.engine, "Силовая установка"]
        ].map(([v, k]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("") +
      `</dl>` +

      `<div class="evo-dossier">` +
        `<p><strong>Инженерный прорыв (${esc(spec.firstFlight)}):</strong> ${esc(spec.breakthrough)}</p>` +
        `<p class="air-source">Паспорт и архивные данные: <a href="${esc(spec.source)}" target="_blank" rel="noopener noreferrer">${esc(spec.sourceName)} ↗</a></p>` +
      `</div>`;

    wireStageEvents(host);

    host.querySelector("#evo-prev")?.addEventListener("click", () => {
      if (!prevSpec) return;
      stopAnimation();
      setEvolutionAircraft(prevSpec.id, { returnScreen: state.returnScreen, autoplay: false });
      renderEvolutionScreen(host);
    });
    host.querySelector("#evo-next")?.addEventListener("click", () => {
      if (!nextSpec) return;
      stopAnimation();
      setEvolutionAircraft(nextSpec.id, { returnScreen: state.returnScreen, autoplay: false });
      renderEvolutionScreen(host);
    });
    host.querySelectorAll("[data-evo-id]").forEach(btn => {
      btn.addEventListener("click", () => {
        stopAnimation();
        setEvolutionAircraft(btn.dataset.evoId, { returnScreen: state.returnScreen, autoplay: false });
        renderEvolutionScreen(host);
      });
    });

    host.querySelector("#evo-play-btn")?.addEventListener("click", togglePlay);
    host.querySelector("#evo-xray-btn")?.addEventListener("click", () => {
      state.evoXray = !state.evoXray;
      updateEvolutionUI();
    });
    host.querySelector("#evo-guides-btn")?.addEventListener("click", () => {
      state.evoGuides = !state.evoGuides;
      updateEvolutionUI();
    });
    host.querySelector("#air-spread")?.addEventListener("input", e => {
      stopAnimation();
      state.evoExplode = Number(e.target.value) / 100;
      updateEvolutionUI();
    });
    host.querySelectorAll("[data-part]").forEach(btn => {
      btn.addEventListener("click", () => {
        state.evoPart = btn.dataset.part;
        updateEvolutionUI();
      });
    });
    host.querySelector("[data-solo]")?.addEventListener("click", () => {
      state.evoSolo = !state.evoSolo;
      updateEvolutionUI();
    });
    host.querySelector("#evo-open-builder")?.addEventListener("click", () => {
      stopAnimation();
      ev.openInBuilder(spec.id);
    });
    host.querySelector("#evo-mode-pbr")?.addEventListener("click", () => {
      stopAnimation();
      cleanupWebGL();
      state.mode = "pbr";
      renderPbrLabScreen(host, spec.id === "wright-1903" ? "wright-flyer" : "cessna-172");
    });
    host.querySelector("#evo-mode-museum")?.addEventListener("click", () => {
      stopAnimation();
      cleanupWebGL();
      state.mode = "museum";
      if (spec.id === "skyhawk-1956") state.aircraftId = "skyhawk";
      renderMuseumScreen(host);
    });

    updateEvolutionUI();

    if (ev.navState.autoplayRequested) {
      ev.navState.autoplayRequested = false;
      state.evoPlaying = true;
      state.evoExplode = 0;
      state.evoAnimDir = 1;
      state.evoHoldTimer = 0;
      lastAnimTime = 0;
      const playBtn = host.querySelector("#evo-play-btn");
      if (playBtn) {
        playBtn.setAttribute("aria-pressed", "true");
        playBtn.textContent = "❚❚ Пауза";
      }
      animRaf = requestAnimationFrame(stepAnimation);
    } else if (state.evoPlaying) {
      lastAnimTime = 0;
      animRaf = requestAnimationFrame(stepAnimation);
    }
  }

  /* ============================================================
     МУЗЕЙНЫЙ ЭКРАН (CESSNA GLB / DA40 / ЛИНЕЙКА / САМОПРОВЕРКА)
     ============================================================ */
  function updateMuseumUI() {
    const host = document.getElementById("aircraft-explorer"); if (!host) return;
    const entry = components.find(c => c[0] === state.part);
    const info = host.querySelector(".air-info");
    if (info && entry) {
      info.querySelector("h3").textContent = entry[1]; info.querySelector("p").textContent = entry[2];
      host.querySelectorAll("[data-part]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.part === state.part)));
      const solo = info.querySelector("[data-solo]"); solo.setAttribute("aria-pressed", String(state.solo));
      solo.textContent = state.solo ? "Показать все узлы" : "Только этот узел";
    }
    const spreadEl = host.querySelector("#air-spread");
    if (spreadEl) {
      spreadEl.disabled = state.solo || state.ruler || state.section < 100;
      spreadEl.value = Math.round(state.spread * 100);
    }
    const spreadOut = host.querySelector("#spread-output");
    if (spreadOut) spreadOut.textContent = Math.round(state.spread * 100) + " %";
    const instruments = host.querySelector(".air-instruments");
    if (instruments) {
      instruments.hidden = !!state.quiz;
      instruments.querySelector("[data-ruler]").setAttribute("aria-pressed", String(state.ruler));
      instruments.querySelector("#air-section").value = state.section;
      instruments.querySelector("[data-section-output]").textContent = state.section + " %";
      const [a, b] = state.points;
      const result = b ? "A–B " + Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " м по сетке. Следующее нажатие начнёт новое измерение." : a ? "Укажите вершину B на поверхности." : "Укажите две точки на поверхности. Линейка привяжется к вершинам.";
      instruments.querySelector("[data-ruler-output]").textContent = state.ruler ? result : state.section < 100 ? "Открытый срез наружной оболочки. Внутренние механизмы не моделируются." : "";
    }
    draw();
  }

  function shuffled(list) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  }

  function showQuiz(host) {
    const aside = host.querySelector(".air-aside"), q = state.quiz;
    aside.replaceChildren();
    const heading = document.createElement("h2"); heading.textContent = "Самопроверка"; aside.append(heading);
    function text(message) { const p = document.createElement("p"); p.textContent = message; aside.append(p); return p; }
    function button(label, action) { const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.onclick = action; aside.append(b); return b; }
    function exit() { state.quiz = null; renderMuseumScreen(host); }
    if (q.index === q.order.length) {
      text("Верных ответов " + q.score + " из " + q.order.length + ".");
      try { localStorage.setItem("vzlet_aircraft_quiz_" + state.aircraftId, JSON.stringify({ score: q.score, total: q.order.length, date: new Date().toISOString() })); } catch {}
      button("Вернуться к экспонату", exit); return;
    }
    const target = q.order[q.index]; state.part = target[0]; state.solo = false;
    text("Узел " + (q.index + 1) + " из " + q.order.length + ". Как называется выделенная часть?");
    const choices = shuffled([target, ...shuffled(components.filter(c => c !== target)).slice(0, 3)]);
    const feedback = document.createElement("p"); feedback.setAttribute("role", "status");
    const answers = [];
    for (const [id, label] of choices) {
      const b = button(label, () => {
        const ok = id === target[0]; if (ok) q.score++;
        feedback.textContent = ok ? "Верно. " + target[2] : "Это " + target[1].toLocaleLowerCase("ru") + ". " + target[2];
        answers.forEach(a => a.disabled = true);
        button(q.index + 1 === q.order.length ? "Посмотреть результат" : "Следующий узел", () => { q.index++; showQuiz(host); });
      });
      b.dataset.answer = id; answers.push(b);
    }
    aside.append(feedback); button("Завершить самопроверку", exit).className = "air-exit";
    draw();
  }

  function renderMuseumScreen(host) {
    const a = active(), number = n => n.toLocaleString("ru-RU", { minimumFractionDigits: 2 });
    host.innerHTML = '<header class="air-head"><div><div class="evo-crumbs"><a class="air-back" href="#hangar" data-go="hangar">← Ангар</a>' +
      (evo() ? '<button type="button" class="evo-link-btn" id="evo-mode-atlas">← Атлас эволюции 1903→2025</button>' : '') +
      '</div><h1>' + a.name + '</h1><p>' + a.type + '</p></div><label>Экспонат <select>' + aircraft.map(s => '<option value="' + s.id + '" ' + (s.id === a.id ? 'selected' : '') + '>' + s.name + '</option>').join('') + '</select></label></header>' +
      '<div class="air-layout"><div class="air-scene"><div class="air-views">' + [['iso', 'Общий вид'], ['top', 'Сверху'], ['side', 'Сбоку'], ['front', 'Спереди']].map(([v, l]) => '<button data-pov="' + v + '">' + l + '</button>').join('') + '</div><canvas id="aircraft-canvas" tabindex="0" aria-label="Трёхмерная схема. Стрелки поворачивают модель, щелчок выбирает узел."></canvas><label class="air-range" for="air-spread">Разнос узлов <input id="air-spread" type="range" min="0" max="100" value="' + Math.round(state.spread * 100) + '"><output id="spread-output"></output></label></div>' +
      '<aside class="air-aside"><h2>Узлы самолёта</h2><div class="air-parts">' + components.map(([id, name], i) => '<button data-part="' + id + '"><span>' + String(i + 1).padStart(2, "0") + '</span>' + name + '</button>').join('') + '</div><div class="air-info"><h3></h3><p></p><button data-solo></button></div></aside></div>' +
      '<dl class="air-facts">' + [[number(a.span) + ' м', 'Размах'], [number(a.length) + ' м', 'Длина'], [number(a.height) + ' м', 'Высота'], [a.mtow.toLocaleString("ru-RU") + ' кг', 'Макс. взлётная масса'], [a.engine, 'Двигатель']].map(([v, k]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl><p class="air-source">' + (a.id === "da40" ? "Фотография полноразмерного самолёта. " : "Трёхмерная модель FlightGear. ") + 'Размеры и масса относятся к полноразмерному самолёту. <a href="' + a.source + '" target="_blank" rel="noopener noreferrer">Паспорт ' + a.sourceName + ' ↗</a></p>';

    if (a.id === "da40") {
      const layout = host.querySelector(".air-layout");
      layout.innerHTML = photoFigure("da40", a.name) + partNotes([
        ["Крыло", a.type, "Размах " + number(a.span) + " м"],
        ["Фюзеляж", "Длина " + number(a.length) + " м, высота " + number(a.height) + " м"],
        ["Силовая установка", a.engine, "Число лопастей винта — " + a.bladeCount]
      ]);
      const study = document.createElement("button");
      study.type = "button"; study.className = "btn btn-ghost"; study.textContent = "Создать учебный проект";
      study.onclick = () => startProject(a); layout.after(study);
      host.querySelector("select").onchange = e => {
        Object.assign(state, { aircraftId: e.target.value, solo: false, quiz: null, points: [], section: 100 });
        renderMuseumScreen(host);
      };
      host.querySelector("#evo-mode-atlas").onclick = () => { state.mode = "evolution"; renderEvolutionScreen(host); };
      return;
    }

    if (a.id === "skyhawk") {
      const credit = document.createElement("p"); credit.className = "air-source";
      credit.innerHTML = 'Объёмный экспонат — <a href="https://github.com/c172p-team/c172p/tree/63ba85273b7f44637eb4683dcdc8f97af7821653" target="_blank" rel="noopener noreferrer">C172P team и соавторы, FlightGear</a> · GPL-2.0. Для урока упрощены поверхности, окраска и группировка наружных деталей. <button type="button" data-download="museum">Модель GLB</button> <button type="button" data-download="sources">Исходники и лицензия</button>';
      host.appendChild(credit);
      credit.querySelectorAll("button").forEach(b => b.onclick = async () => {
        const source = b.dataset.download === "sources";
        b.disabled = true;
        try {
          const embedded = root.VZ.museumData[b.dataset.download];
          let data = embedded ? binary(embedded) : null;
          if (!data && source) {
            const response = await fetch("assets/models/c172p/source-gpl2.zip");
            if (!response.ok) throw Error("Архив исходников недоступен");
            data = await response.arrayBuffer();
          }
          if (!data) throw Error("Модель недоступна");
          const blob = new Blob([data], { type: source ? "application/zip" : "model/gltf-binary" });
          const url = URL.createObjectURL(blob), link = document.createElement("a");
          link.href = url; link.download = source ? "c172p-source-gpl2.zip" : "c172p-exterior.glb"; link.click(); setTimeout(() => URL.revokeObjectURL(url), 3000);
        } catch (error) { root.VZ.ui.toast(error.message); }
        finally { b.disabled = false; }
      });
    }

    const aside = host.querySelector(".air-aside");
    const quiz = document.createElement("button"); quiz.type = "button"; quiz.className = "air-quiz"; quiz.textContent = "Проверить себя без подписей";
    quiz.onclick = () => { Object.assign(state, { quiz: { order: shuffled(components), index: 0, score: 0 }, spread: .75, points: [], section: 100, ruler: false, solo: false }); updateMuseumUI(); aside.classList.add("quizzing"); showQuiz(host); };
    aside.append(quiz);
    const study = document.createElement("div"); study.className = "air-study";
    study.innerHTML = '<button type="button" data-study>Создать учебную модель</button><small>Масштаб 1:12. Размах и длина перенесены из паспорта. Сечения, материалы и тяга заданы для школьной сборки.</small>';
    host.querySelector(".air-head").after(study);
    study.querySelector("button").onclick = () => startProject(a);
    const tools = document.createElement("div"); tools.className = "air-instruments";
    tools.innerHTML = '<button type="button" data-ruler>Линейка</button><label>Сечение от носа <input aria-label="Сечение от носа" id="air-section" type="range" min="0" max="100"><output data-section-output></output></label><small data-ruler-output role="status"></small>';
    host.querySelector(".air-range").before(tools);

    wireStageEvents(host);
    host.querySelector("#evo-mode-atlas")?.addEventListener("click", () => {
      state.mode = "evolution";
      renderEvolutionScreen(host);
    });
    host.querySelector("#air-spread").oninput = e => { state.spread = Number(e.target.value) / 100; updateMuseumUI(); };
    host.querySelector("[data-solo]").onclick = () => { state.solo = !state.solo; state.points = []; updateMuseumUI(); };
    host.querySelectorAll("[data-part]").forEach(b => b.onclick = () => { state.part = b.dataset.part; if (state.solo) state.points = []; updateMuseumUI(); });
    host.querySelector("[data-ruler]").onclick = () => { state.ruler = !state.ruler; state.spread = 0; state.points = []; updateMuseumUI(); };
    host.querySelector("#air-section").oninput = e => { state.section = Number(e.target.value); state.spread = 0; state.points = []; updateMuseumUI(); };
    host.querySelector("select").onchange = e => { Object.assign(state, { aircraftId: e.target.value, solo: false, quiz: null, ruler: false, points: [], section: 100 }); renderMuseumScreen(host); };

    updateMuseumUI();
    if (state.quiz) { aside.classList.add("quizzing"); showQuiz(host); }
  }

  function renderPbrLabScreen(host, fleetId = "cessna-172") {
    if (!root.VZ.pbrHangar3d) {
      renderEvolutionScreen(host);
      return;
    }
    host.innerHTML =
      '<header class="air-head" style="padding:10px 18px;border-bottom:1px solid var(--rule);background:#fff">' +
        '<div>' +
          '<div class="evo-crumbs"><a class="air-back" href="#hangar" data-go="hangar">← Ангар</a></div>' +
          '<h1 style="font-size:19px">Интерактивная 3D PBR-лаборатория: разборка, механизмы и труба</h1>' +
        '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="btn btn-ghost btn-sm" id="pbr-go-evolution">Исторический атлас 1903 → 2025</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" id="pbr-go-museum">Линейка и самопроверка</button>' +
        '</div>' +
      '</header>' +
      '<div id="aircraft-pbr-stage" style="height:calc(100dvh - 120px);min-height:520px;width:100%"></div>';

    const stage = host.querySelector("#aircraft-pbr-stage");
    const scr = document.getElementById("scr-aircraft");
    if (scr) scr.scrollTop = 0;
    const ok = root.VZ.pbrHangar3d.mount(stage, { mode: "full", fullscreen: false, fleetId });
    if (!ok) {
      if (fleetId === "wright-flyer") {
        state.mode = "evolution";
        state.evoId = "wright-1903";
        renderEvolutionScreen(host);
        root.VZ.ui.toast("Для музейного скана нужен WebGL. Открыта архивная фотография.");
      } else {
        state.mode = "museum";
        state.aircraftId = "skyhawk";
        renderMuseumScreen(host);
      }
      return;
    }
    host.querySelector("#pbr-go-evolution")?.addEventListener("click", () => {
      root.VZ.pbrHangar3d.unmountIfInside(stage);
      state.mode = "evolution";
      renderEvolutionScreen(host);
    });
    host.querySelector("#pbr-go-museum")?.addEventListener("click", () => {
      root.VZ.pbrHangar3d.unmountIfInside(stage);
      state.mode = "museum";
      renderMuseumScreen(host);
    });
  }

  function init() {
    const host = document.getElementById("aircraft-explorer"); if (!host) return;
    stopAnimation();
    cleanupWebGL();
    const ev = evo();
    if (ev && ev.navState.activeId && state.mode === "evolution") {
      state.evoId = ev.navState.activeId;
      state.returnScreen = ev.navState.returnScreen || state.returnScreen;
    }
    if (state.mode === "pbr" && root.VZ.pbrHangar3d) {
      renderPbrLabScreen(host);
    } else if (state.mode === "evolution" && ev) {
      renderEvolutionScreen(host);
    } else {
      renderMuseumScreen(host);
    }
  }

  function hangar() {
    const host = document.getElementById("civil-exhibits"); if (!host) return;
    if (!host.children.length) {
      host.innerHTML = '<h2>Самолёты в ангаре</h2><div class="air-collection">' + aircraft.map(a => {
        const photo = root.VZ.exhibitPhotos[a.id === "skyhawk" ? "skyhawk-1956" : a.id];
        return `<button type="button" data-exhibit="${a.id}">${photo?.src ? `<img src="${esc(photo.src)}" alt="">` : ""}
          <span><b>${esc(a.name)}</b><small>${esc(a.type)} · ${a.span.toLocaleString("ru-RU")} м</small></span>
          <i aria-hidden="true">Открыть →</i></button>`;
      }).join("") + '</div>';
      const bar = document.createElement("div");
      bar.className = "evo-hangar-bar";
      const pbrOpen = document.createElement("button"); pbrOpen.type = "button"; pbrOpen.className = "btn btn-primary";
      pbrOpen.textContent = root.VZ.sourceProfile ? "3D-разбор доступен в полной сборке" : "Открыть полноэкранный 3D PBR-разбор и механизмы →";
      pbrOpen.disabled = !!root.VZ.sourceProfile;
      pbrOpen.onclick = () => { state.mode = "pbr"; root.VZ.ui.go("aircraft"); };
      bar.appendChild(pbrOpen);
      const library = document.createElement("button"); library.type = "button"; library.className = "btn btn-ghost";
      library.textContent = "Открыть библиотеку самолётов"; library.onclick = () => root.VZ.library.open();
      bar.appendChild(library);
      if (evo()) {
        const atlasBtn = document.createElement("button"); atlasBtn.type = "button"; atlasBtn.className = "btn btn-ghost";
        atlasBtn.textContent = "Атлас эволюции (1903 → 2025)";
        atlasBtn.onclick = () => evo().openAircraft(state.evoId || "wright-1903", { returnScreen: "hangar", autoplay: true });
        bar.appendChild(atlasBtn);
      }
      host.insertBefore(bar, host.firstElementChild.nextSibling);
      host.querySelectorAll("[data-exhibit]").forEach(btn => btn.onclick = () => {
        if (btn.dataset.exhibit === "skyhawk" && root.VZ.pbrHangar3d) {
          state.mode = "pbr";
          root.VZ.ui.go("aircraft");
          root.VZ.pbrHangar3d.loadFleetModel("cessna-172");
          root.VZ.pbrHangar3d.setScenario("explode");
          return;
        }
        Object.assign(state, { mode: "museum", aircraftId: btn.dataset.exhibit, solo: false, quiz: null, part: "left", spread: 0, zoom: 1, pov: "iso", yaw: .91, pitch: .34, section: 100, ruler: false, points: [] });
        root.VZ.ui.go("aircraft");
      });
    }

  }

  root.VZ.aircraft = { aircraft, components, studyModel, meshFor, cutExterior, init, hangar, draw, setEvolutionAircraft };
})(typeof globalThis !== "undefined" ? globalThis : this);
