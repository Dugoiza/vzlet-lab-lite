(function (root) {
  "use strict";
  const V = root.VZ;
  let api, pending, failure;
  const meshes = new Map();
  const fractions = [1,.94,.83,.73,.65,.53,.40,.30,.22,.16,.10,.055,.025,.01,0];
  const degrees = 180 / Math.PI;

  async function bytes(id) {
    const payload = document.getElementById(id);
    if (!payload) throw Error("Файлы WebVSP недоступны.");
    if (payload.dataset.src) {
      const response = await fetch(payload.dataset.src);
      if (!response.ok) throw Error("Файлы WebVSP недоступны.");
      return new Uint8Array(await response.arrayBuffer());
    }
    return Uint8Array.from(atob(payload.textContent.trim()), char => char.charCodeAt(0));
  }

  function load() {
    return pending ??= (async () => {
      if (V.sourceProfile) {
        if (!V.sourceProfile.webvsp) return;
        const modulePath = document.getElementById("webvsp-module")?.dataset.src;
        if (modulePath !== "assets/vendor/webvsp/webvsp_wasm.mjs") throw Error("Неверный локальный путь WebVSP.");
        const [wasm, binary] = await Promise.all([
          import(new URL(modulePath, document.URL).href), bytes("webvsp-binary")
        ]);
        await wasm.default({module_or_path:binary});
        api = wasm;
        return;
      }
      const [module, binary] = await Promise.all([bytes("webvsp-module"),bytes("webvsp-binary")]);
      const url = URL.createObjectURL(new Blob([module],{type:"text/javascript"}));
      try {
        const wasm = await import(url);
        await wasm.default({module_or_path:binary});
        api = wasm;
      } finally {
        URL.revokeObjectURL(url);
      }
    })().catch(error => { failure = error; });
  }

  function mesh(model, side, geometry, closeRoot, lite) {
    if (!api || model.wing.planform) return null;
    const wing = model.wing, panel = side < 0 ? geometry.left : geometry.right;
    if (!panel?.reach) return null;
    const {rootChord,tipChord,rootLE,tipLE,half} = geometry;
    const {incidence,twist=0,dihedral,airfoil} = wing;
    const steps = lite ? 4 : 8;
    const key = [side,closeRoot,steps,panel.reach,half,rootChord,tipChord,rootLE.x,tipLE.x,
      incidence,twist,dihedral,airfoil,wing.customFoil?JSON.stringify(wing.customFoil):""].join("|");
    if (meshes.has(key)) return meshes.get(key);
    const profile = fractions.flatMap(x=>[x,V.render3d.airfoilSection(wing,x).upper])
      .concat(fractions.slice(0,-1).reverse().flatMap(x=>[x,V.render3d.airfoilSection(wing,x).lower]));
    const points = profile.length / 2, span = panel.reach;
    const slope = (tipLE.x-rootLE.x)/span;
    if (Math.abs(slope)>20) return null;
    const {positions,indices} = api.generate_wing_mesh_with_sections(
      Uint32Array.of(12,12),new Float32Array(),Float32Array.from([...profile,...profile]),
      Uint32Array.of(points,points),2,points,
      Float32Array.of(span,rootChord,tipChord,Math.atan(slope)*degrees,dihedral*degrees,0,.25),
      1,Uint32Array.of(steps)
    );
    if (positions.length !== 3 * points * (steps+1) || !positions.every(Number.isFinite)) return null;
    const verts = [];
    for (let i=0;i<positions.length;i+=3) {
      const [x,y,z] = positions.subarray(i,i+3), t=Math.round((y/span)*steps)/steps;
      const chord = rootChord+t*(tipChord-rootChord);
      const pivot = t*(tipLE.x-rootLE.x)+.25*chord;
      verts.push({x:rootLE.x+x,y:y*side,z:z-(x-pivot)*Math.sin(incidence+t*twist)});
    }
    const faces = [];
    const face = v=>faces.push({v:side<0?v.slice().reverse():v,group:"wing"});
    for(let i=0;i<indices.length;i+=3)face(Array.from(indices.subarray(i,i+3)));
    for(let i=0;i<steps;i++){
      const a=i*points,b=a+points-1;
      face([b,b+points,a+points,a]);
    }
    for(const row of closeRoot?[0,steps]:[steps]){
      const cap=Array.from({length:points},(_,i)=>row*points+i);
      face(row===0?cap:cap.reverse());
    }
    const result = {verts,faces,engine:"WebVSP"};
    if(meshes.size>=32)meshes.delete(meshes.keys().next().value);
    meshes.set(key,result);
    return result;
  }

  V.webVsp = {load,mesh,status:()=>api?"ready":failure||(V.sourceProfile&&!V.sourceProfile.webvsp)?"unavailable":"loading"};
})(globalThis);
