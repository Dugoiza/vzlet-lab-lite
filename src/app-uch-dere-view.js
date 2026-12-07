(function (root) {
  "use strict";
  const VZ = root.VZ;
  const P = VZ.physics;
  const point = (T, p) => new T.Vector3(p.x, p.z, -p.y);
  const mix = (a, b, t) => a + (b - a) * t;
  const cap = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const radians = Math.PI / 180;
  const latitude = 43.68 * radians;
  const declination = 20.8 * radians;
  const classicGroundViews = {
    meadow: { eye: [-42, -9, 1.65], target: [15, 1.5, 1.10], fov: 49 },
    roadside: { eye: [73, -81.5, 1.64], target: [42, -67, 1.4], fov: 50 }
  };

  function solarDirection(vector, hour) {
    // Approximate local summer sun. World X is east and negative Z is north.
    const angle = (hour - 12.35) * Math.PI / 12;
    const alongMeridian = Math.cos(declination) * Math.cos(angle);
    return vector.set(
      -Math.cos(declination) * Math.sin(angle),
      Math.sin(latitude) * Math.sin(declination) + Math.cos(latitude) * alongMeridian,
      Math.sin(latitude) * alongMeridian - Math.cos(latitude) * Math.sin(declination)
    );
  }

  function makeSky(T, panorama) {
    const material = new T.ShaderMaterial({
      side: T.DoubleSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        low: { value: new T.Color() }, high: { value: new T.Color() },
        sunlight: { value: new T.Color() }, sun: { value: new T.Vector3() },
        daylight: { value: 1 }, dusk: { value: 0 },
        panorama: { value: panorama }, hasPanorama: { value: !!panorama }
      },
      vertexShader: [
        "varying vec3 direction;",
        "void main() {",
        "  direction = position;",
        "  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "  gl_Position = p.xyww;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "varying vec3 direction;",
        "uniform vec3 low, high, sunlight, sun;",
        "uniform float daylight, dusk;",
        "uniform sampler2D panorama;",
        "uniform bool hasPanorama;",
        "void main() {",
        "  vec3 ray = normalize(direction);",
        "  float y = max(0.0, ray.y);",
        "  float disk = max(0.0, dot(ray, sun));",
        "  vec3 light = mix(low, high, pow(y, 0.47));",
        "  if (hasPanorama) {",
        "    vec2 uv = vec2(fract(atan(ray.z, ray.x) * 0.15915494 + 0.454), asin(clamp(ray.y, -1.0, 1.0)) * 0.31830989 + 0.5);",
        "    vec3 photo = texture2D(panorama, uv).rgb;",
        "    vec3 illumination = mix(vec3(0.015, 0.026, 0.070), vec3(0.97, 1.0, 1.07), daylight);",
        "    photo *= illumination * mix(vec3(1.0), vec3(1.45, 0.92, 0.74), dusk * pow(disk, 3.0));",
        "    float horizon = smoothstep(-0.029, 0.16, ray.y);",
        "    light = mix(light, photo, horizon * (0.36 + 0.57 * daylight));",
        "  }",
        "  light += sunlight * (0.24*dusk*pow(disk, 9.0) + daylight*(0.23*pow(disk, 48.0) + 4.2*smoothstep(0.99993, 0.999989, disk)));",
        "  gl_FragColor = vec4(light, 1.0);",
        "  #include <tonemapping_fragment>",
        "  #include <colorspace_fragment>",
        "}"
      ].join("\n")
    });
    const sky = new T.Mesh(new T.SphereGeometry(900, 20, 12), material);
    sky.frustumCulled = false;
    sky.renderOrder = -100;
    return sky;
  }

  function lightThroughLeaves(material, sun, strength) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.fieldSun = sun;
      shader.uniforms.fieldLeafLight = strength;
      shader.fragmentShader = shader.fragmentShader.replace("void main()", `
        uniform vec3 fieldSun;
        uniform float fieldLeafLight;
        void main()`);
      shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", `
        #include <emissivemap_fragment>
        vec3 viewSun = (viewMatrix * vec4(fieldSun, 0.0)).xyz;
        float backlight = max(0.0, -dot(normal, viewSun));
        float towardSun = max(0.0, -dot(normalize(vViewPosition), viewSun));
        float throughLeaf = (0.04 + 0.30 * backlight * backlight) * (0.45 + 0.55 * towardSun);
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.04, 1.10, 0.59) * throughLeaf * fieldLeafLight;
      `);
    };
  }

  function clipChaseCanopy(material, bounds, farDepth, marked = false) {
    const lighting = material.onBeforeCompile;
    const cacheKey = material.customProgramCacheKey();
    material.customProgramCacheKey = () => cacheKey + "/chase-canopy/" + marked;
    material.onBeforeCompile = function(shader, renderer) {
      lighting.call(this, shader, renderer);
      shader.uniforms.fieldChaseBounds = bounds;
      shader.uniforms.fieldChaseFar = farDepth;
      if (marked) {
        shader.vertexShader = "attribute float fieldCrown; varying float fieldIsCrown;\n" +
          shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nfieldIsCrown = fieldCrown;");
        shader.fragmentShader = "varying float fieldIsCrown;\n" + shader.fragmentShader;
      }
      shader.fragmentShader = "uniform vec4 fieldChaseBounds; uniform float fieldChaseFar;\n" +
        shader.fragmentShader.replace("#include <alphatest_fragment>", `
          #include <alphatest_fragment>
          float depth = vViewPosition.z;
          if (depth > 0.0 && depth < fieldChaseFar ${marked ? "&& fieldIsCrown > 0.5" : ""}) {
            vec2 at = -vViewPosition.xy;
            vec2 outside = max(fieldChaseBounds.xy * depth - at, at - fieldChaseBounds.zw * depth);
            float edge = length(max(outside, 0.0));
            // A small physical margin softens cutouts passing very close to the lens.
            float fade = 1.0 - smoothstep(0.018 + depth * 0.009, 0.095 + depth * 0.045, edge);
            fade *= smoothstep(0.0, 0.08, fieldChaseFar - depth);
            if (fade >= 1.0) discard;
            if (fade > 0.0) {
              vec3 seed = fract(gl_FragCoord.xyx * 0.1031);
              seed += dot(seed, seed.yzx + 33.33);
              if (fade > fract((seed.x + seed.y) * seed.z)) discard;
            }
          }
        `);
    };
  }

  function applyTurfDetail(material, texture) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.fieldTurfDetail = { value: texture };
      shader.vertexShader = "varying vec3 fieldGroundPoint;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace("#include <worldpos_vertex>", `
        #include <worldpos_vertex>
        fieldGroundPoint = (modelMatrix * vec4(transformed, 1.0)).xyz;
      `);
      shader.fragmentShader = "varying vec3 fieldGroundPoint;\nuniform sampler2D fieldTurfDetail;\n" + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
        #include <map_fragment>
        float range = length(fieldGroundPoint - cameraPosition);
        float closeDetail = 1.0 - smoothstep(6.0, 34.0, range);
        float grain = texture2D(fieldTurfDetail, fieldGroundPoint.xz / 2.7).r;
        float greenery = smoothstep(0.0, 0.027, diffuseColor.g - diffuseColor.r);
        diffuseColor.rgb *= 1.0 + vec3(0.86, 1.0, 0.72) * (grain - 0.5) * closeDetail;
        diffuseColor.rgb *= mix(vec3(1.0), vec3(1.02, 1.15, 0.91), greenery);
      `);
    };
  }

  function shadowTexture(T) {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    const gradient = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
    gradient.addColorStop(0, "rgba(19,24,15,.88)");
    gradient.addColorStop(.32, "rgba(19,24,15,.55)");
    gradient.addColorStop(1, "rgba(19,24,15,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    return new T.CanvasTexture(canvas);
  }

  function softShadow(T) {
    const material = new T.MeshBasicMaterial({ map: shadowTexture(T), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const shadow = new T.Mesh(new T.PlaneGeometry(1, 1), material);
    shadow.rotation.x = -Math.PI / 2;
    return shadow;
  }

  function builtAircraft(T, run) {
    const model = run.model;
    const source = run.airframe?.source??VZ.render3d.buildMesh(model,{legacyStockGear:true});
    const plane = new T.Group();
    const primary = new T.Color(model.skin.color || "#edf0eb");
    const accent = new T.Color(model.skin.accent || "#1860b5");
    const motor = new T.Color("#485257");
    const tail = new T.Color("#142b3d").lerp(accent, 0.55);
    const cg = run.mass.cgX;
    const detailed=VZ.gearAssembly.active(model);
    const cgY=detailed||run.airframe?run.mass.cgY:0,cgZ=detailed||run.airframe?run.mass.cgZ:0;
    const half = model.wing.span * 0.5;
    const paint = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.32 });
    const bucket=at=>({at,map:new Map(),indices:[],vertices:[],colors:[]});
    const body=bucket({x:cg,y:cgY,z:cgZ}),moving={},rodParts=new Map();
    const localPoint=(p,at)=>new T.Vector3(at.x-p.x,p.z-at.z,at.y-p.y);
    if(run.actuation){
      for(const [axis,data] of Object.entries(run.actuation)){
        const h=VZ.tailLinkage.hinge(model,axis),neutral=VZ.tailLinkage.display(model,axis,0);
        const item={surface:bucket(h.a),axis:new T.Vector3(h.direction.x,-h.direction.z,h.direction.y)};
        if(data.status==="ready"&&neutral){
          item.rod=bucket(VZ.tailLinkage.pose(neutral).position);
          item.rodDirection=localPoint(neutral.b,neutral.a).normalize();
          const id='custom-'+model.tail.linkages[axis].rodId;
          item.contactRod=run.airframe?.rods.get(id);
          rodParts.set(id,item.rod);
        }
        moving[axis]=item;
      }
    }

    if(run.ailerons){
      const geometry=VZ.ailerons.geometry(model);
      for(const [side,axis] of [["left","aileronLeft"],["right","aileronRight"]]){
        const h=geometry[side]?.hinge;
        if(!h)continue;
        const mechanism=run.rollActuator?.sides[side];
        const item={side,surface:bucket(h.a),axis:new T.Vector3(h.direction.x,-h.direction.z,h.direction.y)};
        if(mechanism){
          const neutral=mechanism.pose(0);
          item.pose=mechanism.pose;
          item.rod=bucket(VZ.tailLinkage.pose(neutral).position);
          item.rodDirection=localPoint(neutral.b,neutral.a).normalize();
          const id="custom-"+model.aileronDrive.rods[side];
          item.contactRod=run.airframe?.rods.get(id);
          rodParts.set(id,item.rod);
        }
        moving[axis]=item;
      }
    }

    const partColors=new Map();
    function index(dest,i,group,faceColor) {
      const {at,map,vertices,colors}=dest;
      if (map.has(i)) return map.get(i);
      const v = source.verts[i];
      const position = vertices.length / 3;
      const strip = Math.abs(v.y) / half;
      if(faceColor&&!partColors.has(faceColor))partColors.set(faceColor,new T.Color(faceColor));
      const color = faceColor?partColors.get(faceColor):group === "motor" ? motor : group === "wing" && strip > 0.84 ? accent :
        group === "tail" && v.z > model.tail.vHeight * 0.48 ? tail :
        group === "fuse" && v.x < model.fuselage.length * 0.12 ? accent : primary;
      vertices.push(at.x-v.x,v.z-at.z,at.y-v.y);
      colors.push(color.r, color.g, color.b);
      map.set(i, position);
      return position;
    }

    if(run.airframe){
      for(const {ids,material:{face}} of run.airframe.triples){
        if(face.group==="prop")continue;
        const dest=moving[face.hingeAxis]?.surface??rodParts.get(face.part)??body;
        const color=(detailed&&face.group==="custom")||moving[face.hingeAxis]?face.color:null;
        dest.indices.push(...ids.map(i=>index(dest,i,face.group,color)));
      }
    }else for (let f = 0; f < source.faces.length; f++) {
      const face = source.faces[f];
      if (face.group === "prop") continue;
      const verts = face.v;
      const dest=moving[face.hingeAxis]?.surface??rodParts.get(face.part)??body;
      const faceColor=(detailed&&face.group==="custom")||moving[face.hingeAxis]?face.color:null;
      if (face.group === "wing" && verts.length > 4) {
        const contour = verts.map((i) => new T.Vector2(source.verts[i].x, source.verts[i].y));
        const reverse = T.ShapeUtils.isClockWise(contour);
        for (const tri of T.ShapeUtils.triangulateShape(contour, [])) {
          const order = reverse ? [tri[0], tri[2], tri[1]] : tri;
          dest.indices.push(...order.map((j) => index(dest,verts[j],face.group,faceColor)));
        }
      } else {
        for (let i = 1; i < verts.length - 1; i++) {
          dest.indices.push(...[verts[0],verts[i],verts[i+1]].map(j=>index(dest,j,face.group,faceColor)));
        }
      }
    }

    function mount(dest){
      const geometry=new T.BufferGeometry();
      geometry.setAttribute("position",new T.BufferAttribute(new Float32Array(dest.vertices),3));
      geometry.setAttribute("color",new T.BufferAttribute(new Float32Array(dest.colors),3));
      geometry.setIndex(dest.indices);geometry.computeVertexNormals();
      const mesh=new T.Mesh(geometry,paint);
      mesh.castShadow=true;mesh.receiveShadow=true;mesh.position.copy(localPoint(dest.at,body.at));plane.add(mesh);
      return mesh;
    }
    mount(body);
    for(const item of Object.values(moving)){
      item.surfaceMesh=mount(item.surface);
      if(item.rod)item.rodMesh=mount(item.rod);
    }
    plane.userData.moveSurfaces=(angles,ailerons)=>{
      for(const [axis,item] of Object.entries(moving)){
        const row=item.side?ailerons?.[item.side]:angles?.[axis];
        item.surfaceMesh.quaternion.setFromAxisAngle(item.axis,(row?.surfaceDeg??0)*Math.PI/180);
        if(item.contactRod){
          const {position,rotation}=VZ.fieldAirframe.rodMotion(item.contactRod,angles,ailerons);
          item.rodMesh.position.copy(localPoint(position,body.at));
          item.rodMesh.quaternion.set(rotation.x,rotation.z,-rotation.y,rotation.w);
        }else if(item.rodMesh){
          const sample=item.side?item.pose(row?.status==="ready"?ailerons.shaftDeg:0):VZ.tailLinkage.display(model,axis,row?.shaftDeg??0);
          if(sample){
            item.rodMesh.position.copy(localPoint(VZ.tailLinkage.pose(sample).position,body.at));
            item.rodMesh.quaternion.setFromUnitVectors(item.rodDirection,localPoint(sample.b,sample.a).normalize());
          }
        }
      }
    };
    plane.userData.propeller = null;

    if (model.prop.installed) {
      const drive=model.prop.passportId&&VZ.drivePassports.get(model.prop.passportId);
      const planeProp=run.airframe&&VZ.fieldAirframe.propeller(model,detailed);
      const radius = planeProp?planeProp.radius:detailed?VZ.gearAssembly.propRadius(model):drive ? drive.propDiameter/2 : Math.max(0.058, model.fuselage.height * 1.55);
      const prop = new T.Group();
      prop.position.x = drive ? cg-VZ.drivePassports.propFront(model.prop,drive) : cg + 0.009;
      if(detailed)prop.position.set(cg-VZ.gearAssembly.propX(model),-cgZ,cgY);
      if(planeProp)prop.position.set(cg-planeProp.x,-cgZ,cgY);
      const blade = new T.Mesh(new T.PlaneGeometry(0.014, radius * 2), new T.MeshStandardMaterial({ color: 0x182027, side: T.DoubleSide, roughness: 0.62 }));
      blade.rotation.y = Math.PI / 2;
      prop.add(blade);
      const blur = new T.Mesh(new T.PlaneGeometry(radius * 2, radius * 2), new T.MeshBasicMaterial({
        color: 0x494b4d, map: shadowTexture(T), transparent: true, opacity: 0.55, depthWrite: false, side: T.DoubleSide
      }));
      blur.rotation.y = Math.PI / 2;
      prop.add(blur);
      plane.add(prop);
      plane.userData.propeller = { prop, blade, blur };
    }

    if (run.gear&&!detailed&&!run.airframe) {
      const rubber = new T.MeshStandardMaterial({ color: 0x272824, roughness: 0.95 });
      const wire = new T.MeshStandardMaterial({ color: 0x9aabac, metalness: 0.46, roughness: 0.38 });
      const base = model.fuselage.width * 1.6;
      for (const sign of [-1, 1]) {
        const wheel = new T.Mesh(new T.CylinderGeometry(0.029, 0.029, 0.017, 14), rubber);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(-0.022, -run.clearance + 0.029, sign * base);
        plane.add(wheel);
        const leg = new T.Mesh(new T.CylinderGeometry(0.003, 0.003, run.clearance, 6), wire);
        leg.position.set(-0.022, -run.clearance * 0.45, sign * base * 0.51);
        leg.rotation.x = sign * -0.68;
        plane.add(leg);
      }
      const caster = new T.Mesh(new T.CylinderGeometry(0.021, 0.021, 0.013, 12), rubber);
      caster.rotation.x = Math.PI / 2;
      caster.position.set(cg - model.fuselage.length * 0.8, -run.clearance + 0.036, 0);
      plane.add(caster);
    }
    return plane;
  }

  function disposeMesh(object) {
    const materials = new Set();
    const textures = new Set();
    object.traverse((node) => {
      if (node.geometry) node.geometry.dispose();
      if (node.material) {
        const mat = node.material;
        materials.add(mat);
        if (mat.map) textures.add(mat.map);
      }
    });
    materials.forEach((material) => material.dispose());
    textures.forEach((texture) => texture.dispose());
  }

  function readEmbedded(element) {
    const base64 = element.textContent.trim();
    let bytes;
    if (Uint8Array.fromBase64) bytes = Uint8Array.fromBase64(base64);
    else {
      const binary = atob(base64);
      bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  async function readAsset(element) {
    if (element.dataset.src) {
      const response = await fetch(element.dataset.src);
      if (!response.ok) throw new Error("Недоступен ресурс сцены: " + element.dataset.src);
      return response.arrayBuffer();
    }
    return readEmbedded(element);
  }

  async function readSky(T, element) {
    if (!element) return null;
    const image = new T.HDRLoader().parse(await readAsset(element));
    const texture = new T.DataTexture(image.data, image.width, image.height, T.RGBAFormat, image.type);
    texture.mapping = T.EquirectangularReflectionMapping;
    texture.colorSpace = T.LinearSRGBColorSpace;
    texture.minFilter = T.LinearFilter;
    texture.magFilter = T.LinearFilter;
    texture.flipY = true;
    texture.needsUpdate = true;
    return texture;
  }

  async function loadSite(T, element) {
    let glb = await readAsset(element);
    if (element.dataset.encoding === "gzip") {
      const stream = new Blob([glb]).stream().pipeThrough(new DecompressionStream("gzip"));
      glb = await new Response(stream).arrayBuffer();
    }
    return (await new T.GLTFLoader().parseAsync(glb, "")).scene;
  }

  async function create(canvas, glb, legacyGround, skyAsset, turfAsset, options = {}) {
    const T = root.VZField3D;
    const isSchool86 = options.mapId === "school86" && !!VZ.fieldSchool86 && !!options.school86Data;
    const isAirfield = options.mapId === "airfield" && !!VZ.fieldAirfield && !!VZ.fieldSchool86 && !!options.school86Data;
    const isRichWorld = isSchool86 || isAirfield;
    const renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: isRichWorld ? "high-performance" : "low-power",
    });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = (isRichWorld && T.PCFSoftShadowMap) ? T.PCFSoftShadowMap : T.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = T.AgXToneMapping;
    renderer.toneMappingExposure = 1.18;

    const activeGroundViews = isAirfield
      ? VZ.fieldAirfield.groundViews
      : isSchool86
        ? VZ.fieldSchool86.groundViews
        : classicGroundViews;
    let site = null, heroScene = null, assetLib = null, planeScene = null, turfDetail, panorama, satTextures = null;
    try {
      const loader = new T.TextureLoader();
      const loadImgAsset = (el, fallbackMime = "image/jpeg") => {
        if (!el) return Promise.resolve(null);
        const mime = el.dataset.mime || fallbackMime;
        const url = el.dataset.src || ("data:" + mime + ";base64," + el.textContent.trim());
        return loader.loadAsync(url);
      };
      const turf = loadImgAsset(turfAsset, "image/jpeg");
      if (isRichWorld) {
        const sat = options.satAssets || {};
        const heroTask = isSchool86 && options.heroGlb
          ? loadSite(T, options.heroGlb).catch((err) => { console.error("heroGlb error:", err); return null; })
          : Promise.resolve(null);
        const libTask = glb
          ? loadSite(T, glb).catch((err) => { console.error("libGlb error:", err); return null; })
          : Promise.resolve(null);
        const planeTask = options.planeGlb
          ? loadSite(T, options.planeGlb).catch((err) => { console.error("planeGlb error:", err); return null; })
          : Promise.resolve(null);
        const [td, pan, satCore, satMid, satWide, hScene, aLib, pScene] = await Promise.all([
          turf,
          readSky(T, skyAsset),
          loadImgAsset(sat.core, "image/webp"),
          loadImgAsset(sat.mid, "image/webp"),
          loadImgAsset(sat.wide, "image/webp"),
          heroTask,
          libTask,
          planeTask,
        ]);
        turfDetail = td;
        panorama = pan;
        heroScene = hScene;
        assetLib = aLib;
        planeScene = pScene;
        if (satCore && satMid && satWide) {
          satTextures = { core: satCore, mid: satMid, wide: satWide };
        }
      } else {
        [site, turfDetail, panorama] = await Promise.all([loadSite(T, glb), turf, readSky(T, skyAsset)]);
      }
    } catch (error) {
      renderer.dispose();
      throw error;
    }

    let ground, details, scenery, cameraScenery;
    if (isAirfield) {
      ground = VZ.fieldAirfield.createGround(options.school86Data);
      scenery = VZ.fieldAirfield.createScenery(options.school86Data, ground);
      ground.scenery = scenery;
      cameraScenery = scenery;
    } else if (isSchool86) {
      ground = VZ.fieldSchool86.createGround(options.school86Data);
      scenery = VZ.fieldSchool86.createScenery(options.school86Data, ground);
      ground.scenery = scenery;
      cameraScenery = scenery;
    } else {
      const surveyed = VZ.fieldGround.fromScene(site, legacyGround);
      ground = VZ.fieldLandscape && VZ.fieldWorld ? VZ.fieldWorld.extend(surveyed) : surveyed;
      details = VZ.fieldLandscape?.makeDetails(T, site, ground);
      scenery = VZ.fieldObstacles.fromScene(T, site, ground, details);
      cameraScenery = scenery.legacy ?? scenery;
      for (let surface = ground; surface?.trianglesIn; surface = surface.legacy) surface.scenery = scenery;
      if (ground.region) {
        const { left, right, bottom, top } = surveyed.bounds;
        site.traverse(node => {
          if (node.userData.name !== "Чёрное море") return;
          node.traverse(mesh => {
            if (!mesh.isMesh) return;
            const positions = mesh.geometry.attributes.position;
            for (let i = 0; i < positions.count; i++) {
              positions.setX(i, cap(positions.getX(i), left, right));
              positions.setZ(i, cap(positions.getZ(i), -top, -bottom));
            }
            positions.needsUpdate = true; mesh.geometry.computeBoundingBox(); mesh.geometry.computeBoundingSphere();
          });
        });
      }
    }
    const scene = new T.Scene();
    let pmrem = null, envRT = null;
    if (isRichWorld && panorama && T.PMREMGenerator) {
      try {
        pmrem = new T.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader?.();
        envRT = pmrem.fromEquirectangular(panorama);
      } catch {
        envRT = null;
      }
    }
    scene.environment = envRT ? envRT.texture : panorama;
    scene.environmentRotation.y = -0.29;
    scene.fog = new T.FogExp2(0xbacdd2, 0.00125);
    const camera = new T.PerspectiveCamera(58, 1, 0.05, 6300);
    const mapCamera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 3500);
    const map = ground.mapViewport || { centerX: -31.84, centerY: -21.85, width: 259.32, height: 215.47, upDegrees: -0.988 };
    const north = map.upDegrees * Math.PI / 180;
    mapCamera.up.set(Math.sin(north), 0, -Math.cos(north));
    mapCamera.position.set(map.centerX, 420, -map.centerY);
    mapCamera.lookAt(map.centerX, 0, -map.centerY);
    const sky = makeSky(T, panorama);
    scene.add(sky);
    if (site) scene.add(site);
    const chaseBounds = { value: new Float32Array(4) };
    const chaseFar = { value: 0 };
    const sunDirection = new T.Vector3();
    const foliageSun = { value: sunDirection };
    const foliageLight = { value: 0 };
    const anisotropy = Math.min(isRichWorld ? 16 : 8, renderer.capabilities.getMaxAnisotropy());
    if (turfDetail) {
      turfDetail.wrapS = turfDetail.wrapT = T.RepeatWrapping;
      turfDetail.anisotropy = anisotropy;
    }
    if (satTextures) {
      for (const tex of Object.values(satTextures)) {
        tex.colorSpace = T.SRGBColorSpace;
        tex.anisotropy = anisotropy;
      }
    }

    let landscape = null, worldScene = null, windsock = null, windsockYaw = 0;
    const streamRig = (isRichWorld && VZ.fieldWorldStream)
      ? VZ.fieldWorldStream.create(T, options.school86Data, ground, { anisotropy })
      : null;
    if (streamRig) scene.add(streamRig.group);

    if (isAirfield) {
      worldScene = VZ.fieldAirfield.createScene(T, scene, ground, options.school86Data, {
        turfDetail, satTextures, assetLib, planeScene, anisotropy,
        clipChaseCanopy, lightThroughLeaves, chaseBounds, chaseFar, foliageSun, foliageLight
      });
      windsock = worldScene.windsock;
    } else if (isSchool86) {
      worldScene = VZ.fieldSchool86.createScene(T, scene, ground, options.school86Data, {
        turfDetail, satTextures, heroScene, assetLib, planeScene, anisotropy,
        clipChaseCanopy, lightThroughLeaves, chaseBounds, chaseFar, foliageSun, foliageLight
      });
      windsock = worldScene.windsock;
    } else {
      landscape = VZ.fieldLandscape?.create(T, scene, ground, turfDetail, details,
        material => clipChaseCanopy(material, chaseBounds, chaseFar, true));
      const siteMaterials = new Set();
      site.traverse((node) => {
        if (!node.isMesh) return;
        node.receiveShadow = true;
        node.castShadow = !/terrain|ground|grass|field|water|far|ocean/i.test(node.name);
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        materials.forEach((material) => siteMaterials.add(material));
      });
      for (const material of siteMaterials) {
        if (material.map) material.map.anisotropy = anisotropy;
        if (!material.isMeshStandardMaterial) continue;
        if (turfDetail && /луговой газон|граница дёрна/i.test(material.name)) {
          applyTurfDetail(material, turfDetail);
        } else if (/grass_medium_01/i.test(material.name)) {
          material.color.multiply(new T.Color(0.99, 1.25, 0.84));
          material.alphaTest = 0.33;
          lightThroughLeaves(material, foliageSun, foliageLight);
        } else if (/^lawn_lod/i.test(material.name)) {
          material.color.multiply(new T.Color(0.83, 1.08, 0.77));
          lightThroughLeaves(material, foliageSun, foliageLight);
        } else if (/leaves|_twig|leafatlas|needles|хвоя кедра/i.test(material.name)) {
          lightThroughLeaves(material, foliageSun, foliageLight);
        }
        if (/leaves|_twig|leafatlas|needles|хвоя кедра|^tree-(?:TBI|TBE|TOK|TLI)-(?:side|top)$|^mediterranean-villa_bougainvillea_x$/i.test(material.name)) {
          clipChaseCanopy(material, chaseBounds, chaseFar);
        }
      }
      windsock = site.getObjectByName("Windsock_Cloth");
      windsockYaw = windsock?.rotation.y || 0;
    }
    // Прокси-сферы достопримечательностей для интерактивного выбора (Object Inspector)
    const landmarkGroup = new T.Group();
    landmarkGroup.name = "WorldLandmarks";
    if (worldScene?.landmarks?.length) {
      const lmMat = new T.MeshBasicMaterial({ visible: false });
      for (const lm of worldScene.landmarks) {
        const lmMesh = new T.Mesh(new T.SphereGeometry(lm.radius || 5, 8, 6), lmMat);
        lmMesh.position.set(lm.pos.x, lm.pos.z, -lm.pos.y);
        lmMesh.userData.landmark = lm;
        landmarkGroup.add(lmMesh);
      }
    }
    scene.add(landmarkGroup);

    // Следы колёс шасси при разбеге и пробеге (кольцевой InstancedMesh без перерасхода памяти)
    const MAX_TRACKS = 220;
    const trackGeom = new T.PlaneGeometry(0.14, 0.56);
    trackGeom.rotateX(-Math.PI / 2);
    const trackMat = new T.MeshStandardMaterial({
      color: 0x1b1e21, transparent: true, opacity: 0.42, roughness: 0.96, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4,
    });
    const trackMesh = new T.InstancedMesh(trackGeom, trackMat, MAX_TRACKS);
    trackMesh.frustumCulled = false;
    trackMesh.count = 0;
    scene.add(trackMesh);
    let trackCount = 0, trackCursor = 0, lastTrackPos = null;
    const trackDummy = new T.Object3D();

    // Погодные частицы (дождь при пресете "rain")
    const RAIN_COUNT = 750;
    const rainPos = new Float32Array(RAIN_COUNT * 3);
    for (let i = 0; i < RAIN_COUNT; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 44;
      rainPos[i * 3 + 1] = Math.random() * 22;
      rainPos[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const rainGeom = new T.BufferGeometry();
    rainGeom.setAttribute("position", new T.BufferAttribute(rainPos, 3));
    const rainPoints = new T.Points(rainGeom, new T.PointsMaterial({
      color: 0xd9ecff, size: 0.14, transparent: true, opacity: 0.46, depthWrite: false,
    }));
    rainPoints.visible = false;
    rainPoints.frustumCulled = false;
    scene.add(rainPoints);

    const hemi = new T.HemisphereLight(0xe1efff, 0x8c8165, 1.55);
    const sun = new T.DirectionalLight(0xffefd8, 2.55);
    sun.castShadow = true;
    let currentShadowRes = isRichWorld ? 2048 : 2048;
    sun.shadow.mapSize.set(currentShadowRes, currentShadowRes);
    scene.add(hemi, sun, sun.target);

    // Многоуровневая постобработка (High: Bloom+SMAA, Ultra: GTAO+Bloom+SMAA+Output)
    let composer = null, renderPass = null, gtaoPass = null, bloomPass = null, smaaPass = null, composerFailed = false;
    function ensureUltraComposer(w, h, pr, withGtao) {
      if (!isRichWorld || composerFailed || !T.EffectComposer || !T.RenderPass || !T.OutputPass) return null;
      if (composer) {
        if (gtaoPass) gtaoPass.enabled = !!withGtao;
        return composer;
      }
      try {
        const pw = Math.max(1, Math.round(w * pr));
        const ph = Math.max(1, Math.round(h * pr));
        composer = new T.EffectComposer(renderer);
        composer.setPixelRatio(pr);
        composer.setSize(w, h);
        renderPass = new T.RenderPass(scene, camera);
        composer.addPass(renderPass);
        if (T.GTAOPass) {
          gtaoPass = new T.GTAOPass(scene, camera, pw, ph);
          gtaoPass.output = T.GTAOPass.OUTPUT.Default;
          gtaoPass.blendIntensity = 0.56;
          gtaoPass.enabled = !!withGtao;
          gtaoPass.updateGtaoMaterial?.({
            radius: 0.40,
            distanceExponent: 1.35,
            thickness: 0.85,
            scale: 1.0,
            samples: 14,
            distanceFallOff: 1.0,
            screenSpaceRadius: false,
          });
          composer.addPass(gtaoPass);
        }
        if (T.UnrealBloomPass) {
          bloomPass = new T.UnrealBloomPass(new T.Vector2(pw, ph), 0.11, 0.34, 0.91);
          composer.addPass(bloomPass);
        }
        if (T.SMAAPass) {
          smaaPass = new T.SMAAPass(pw, ph);
          composer.addPass(smaaPass);
        }
        composer.addPass(new T.OutputPass());
        return composer;
      } catch (err) {
        console.warn("Ultra composer fallback:", err);
        composerFailed = true;
        composer = null;
        return null;
      }
    }
    const shadow = softShadow(T);
    const contactMarker=new T.Mesh(new T.SphereGeometry(.018,14,8),new T.MeshBasicMaterial({color:0xf2813b}));
    contactMarker.visible=false;scene.add(contactMarker);
    const wheelMarker = new T.Mesh(new T.RingGeometry(.019, .026, 32),
      new T.MeshBasicMaterial({color:0x9ee9ff, depthTest:false, depthWrite:false}));
    wheelMarker.visible = false;
    wheelMarker.renderOrder = 2;
    scene.add(wheelMarker);
    scene.add(shadow);
    const landing = new T.Mesh(new T.RingGeometry(2.6, 3, 56), new T.MeshBasicMaterial({
      color: 0xf3bb51, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3
    }));
    landing.rotation.x = -Math.PI / 2;
    const target = ground.course.target;
    landing.position.set(target.x, ground.at(target.x, target.y) + 0.026, -target.y);
    landing.visible = false;
    scene.add(landing);
    const mapMarker=new T.Mesh(new T.RingGeometry(.73,1,32),new T.MeshBasicMaterial({color:0xffb463,
      side:T.DoubleSide,depthTest:false,toneMapped:false}));
    mapMarker.rotation.x=-Math.PI/2;mapMarker.renderOrder=3;mapMarker.visible=false;
    scene.add(mapMarker);
    const comparisons = new T.Group();
    scene.add(comparisons);
    const ghostGroup = new T.Group();
    ghostGroup.name = "GhostFlightTrail";
    scene.add(ghostGroup);
    let plane;
    let lastHour = -1;
    let shadowView;
    let fogDensity = 0.00125;
    let size = { width: 0, height: 0 };
    let offset = 0,lastMode=null,lastPoint=null, cursor=null;
    let mapZoom=1,mapCenter=null,tilted=false,shownCenter={x:map.centerX,y:map.centerY},shownWidth=map.width;
    const offsetX=map.centerX-ground.course.start.x,offsetY=map.centerY-ground.course.start.y;
    function mapAdjust(factor){
      if(factor){mapZoom=cap(mapZoom*factor,.32,18);return;}
      mapZoom=1;mapCenter=null;
    }
    function mapTilt(){tilted=!tilted;return tilted;}
    function mapFrame(runs){
      const points=runs.flatMap(run=>run.trail);
      const left=Math.min(...points.map(p=>p.x)),right=Math.max(...points.map(p=>p.x));
      const bottom=Math.min(...points.map(p=>p.y)),top=Math.max(...points.map(p=>p.y));
      const aspect=size.width&&size.height?size.width/size.height:1;
      const half=Math.max((top-bottom)/2,(right-left)/(2*aspect));
      mapCenter={x:(left+right)/2,y:(bottom+top)/2};
      mapZoom=cap((half*1.55+5)/Math.max(map.height/2,map.width/(2*aspect)),.32,18);
    }
    function mapPan(dx,dy){
      if(!size.width||(!dx&&!dy))return;
      const {x,y}=mapCenter??shownCenter, metres=shownWidth/size.width;
      mapCenter={x:x-(dx*Math.cos(north)-dy*Math.sin(north))*metres,
        y:y+(dx*Math.sin(north)+dy*Math.cos(north))*metres};
    }
    const freeState = {
      pos: new T.Vector3(),
      yaw: 0,
      pitch: -0.06,
      speed: 14,
      walkMode: false,
      walkPhase: 0,
      initialized: false,
    };
    const camLerp = {
      active: false,
      elapsed: 0,
      duration: 0.42,
      fromPos: new T.Vector3(),
      fromAim: new T.Vector3(),
      fromFov: 52,
    };
    let prevCamMode = null;
    const prevCamPos = new T.Vector3();
    const prevCamAim = new T.Vector3();
    let prevCamFov = 54;
    let lastWeatherPreset = "clear";
    let weatherFogMult = 1.0;

    const events = new AbortController();
    canvas.addEventListener("pointerdown", (e) => {
      cursor = {x:e.clientX,y:e.clientY};
      canvas.setPointerCapture(e.pointerId);
    }, { signal: events.signal });
    canvas.addEventListener("pointermove", (e) => {
      if (!cursor) return;
      const dx=e.clientX-cursor.x,dy=e.clientY-cursor.y;
      if(lastMode==="overview")mapPan(dx,dy);
      else if(lastMode==="free"){
        freeState.yaw -= dx * 0.0045;
        freeState.pitch = cap(freeState.pitch - dy * 0.0045, -1.36, 1.36);
      }
      else offset=cap(offset-dx*.006,-2.6,2.6);
      cursor={x:e.clientX,y:e.clientY};
    }, { signal: events.signal });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach((ev) => {
      canvas.addEventListener(ev, () => { cursor = null; }, { signal: events.signal });
    });
    canvas.addEventListener("wheel",event=>{
      if(lastMode==="overview"){
        event.preventDefault();mapAdjust(Math.exp(cap(event.deltaY,-100,100)*.004));
      } else if (lastMode==="free") {
        event.preventDefault();
        freeState.speed = cap(freeState.speed * Math.exp(-cap(event.deltaY, -100, 100) * 0.002), 2.5, 65);
      }
    },{passive:false, signal: events.signal});

    function frameShadows(view, shadowRes = currentShadowRes) {
      if (shadowRes !== currentShadowRes && isRichWorld) {
        currentShadowRes = shadowRes;
        sun.shadow.map?.dispose?.();
        sun.shadow.map = null;
        sun.shadow.mapSize.set(shadowRes, shadowRes);
        renderer.shadowMap.needsUpdate = true;
      }
      if (shadowView === (view || null)) return;
      shadowView = view || null;
      const radius = view ? (isAirfield ? 84 : 52) : 150;
      if (view) {
        const x = mix(view.eye[0], view.target[0], 0.55);
        const y = mix(view.eye[1], view.target[1], 0.55);
        sun.target.position.set(x, ground.at(x, y) + 2.5, -y);
      } else {
        sun.target.position.set(map.centerX * 0.65, 0, -map.centerY * 0.65);
      }
      Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 10, far: 670 });
      sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.bias = isRichWorld ? (view ? -0.00005 : -0.00014) : (view ? -0.00008 : -0.00020);
      sun.shadow.normalBias = isRichWorld ? (view ? 0.026 : 0.11) : (view ? 0.045 : 0.18);
      sun.shadow.radius = isRichWorld ? (view ? 1.8 : 1.3) : (view ? 2.2 : 1.4);
      sun.position.copy(sunDirection).multiplyScalar(290).add(sun.target.position);
      renderer.shadowMap.needsUpdate = true;
    }

    function daylight(hour, weatherPreset = lastWeatherPreset) {
      if (lastHour === hour && lastWeatherPreset === weatherPreset) return;
      lastHour = hour;
      lastWeatherPreset = weatherPreset;
      const unit = solarDirection(sunDirection, hour);
      const elevation = unit.y;
      const visible = cap((elevation + 0.147) / 0.32, 0, 1);
      const direct = cap((elevation + 0.005) / 0.36, 0, 1);
      const overcast = weatherPreset === "rain" ? 0.55 : weatherPreset === "cloudy" ? 0.32 : weatherPreset === "haze" ? 0.18 : 0.0;
      foliageLight.value = direct * (1 - overcast * 0.65);
      const dusk = cap((elevation + 0.161) / 0.10, 0, 1) * (1 - cap((elevation - 0.015) / 0.38, 0, 1));
      const sunsetBoost = weatherPreset === "sunset" ? Math.max(dusk, 0.72) : dusk;
      const lightColor = new T.Color(0xfff3da).lerp(new T.Color(0xff984d), sunsetBoost * 0.82);
      if (overcast > 0) lightColor.lerp(new T.Color(0xb8c5d0), overcast * 0.65);
      const uniforms = sky.material.uniforms;
      uniforms.sun.value.copy(unit);
      uniforms.sunlight.value.copy(lightColor);
      uniforms.daylight.value = visible * (1 - overcast * 0.45);
      uniforms.dusk.value = sunsetBoost * (1 - overcast * 0.55);
      uniforms.high.value.set(0x111d3b).lerp(new T.Color(0x4c8ec8), visible)
        .lerp(new T.Color(0x3a5284), sunsetBoost * 0.45).lerp(new T.Color(0x6d7d8c), overcast);
      uniforms.low.value.set(0x263753).lerp(new T.Color(0xcbdde3), visible)
        .lerp(new T.Color(0xf0a66e), sunsetBoost * 0.55).lerp(new T.Color(0x9eaab4), overcast);
      scene.fog.color.copy(uniforms.low.value).lerp(lightColor, sunsetBoost * 0.48);
      weatherFogMult = weatherPreset === "haze" ? 1.85 : weatherPreset === "rain" ? 1.95 : weatherPreset === "cloudy" ? 1.35 : 1.0;
      fogDensity = mix(0.00085, 0.00131, visible) * weatherFogMult;
      scene.environmentIntensity = mix(0.04, isRichWorld ? 0.90 : 0.30, visible) * (1 - overcast * 0.35);
      hemi.color.set(0x7a91c8).lerp(new T.Color(0xd4e4ff), visible).lerp(new T.Color(0xaab8c4), overcast * 0.6);
      hemi.intensity = mix(0.52, 1.12, visible);
      sun.color.copy(lightColor);
      sun.position.copy(unit).multiplyScalar(290).add(sun.target.position);
      sun.intensity = 2.9 * direct * (1 - overcast * 0.62);
      shadow.material.opacity = 0.84 * direct * (1 - overcast * 0.5);
      if (worldScene?.clouds?.mesh?.material) {
        worldScene.clouds.mesh.material.opacity = cap(0.09 + overcast * 0.42, 0.09, 0.45);
      }
      renderer.shadowMap.needsUpdate = true;
    }

    let airframeExtremes = [];
    const chaseCorners = [];
    const modelToView = camera.matrixWorld.clone();
    const cornerView = new T.Vector3();
    function syncChaseBounds() {
      plane.updateMatrixWorld();
      camera.updateMatrixWorld();
      modelToView.multiplyMatrices(camera.matrixWorldInverse, plane.matrixWorld);
      let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity, far = 0;
      for (const corner of chaseCorners) {
        cornerView.copy(corner).applyMatrix4(modelToView);
        const depth = Math.max(camera.near, -cornerView.z);
        const x = cornerView.x / depth, y = cornerView.y / depth;
        left = Math.min(left, x); right = Math.max(right, x);
        bottom = Math.min(bottom, y); top = Math.max(top, y);
        far = Math.max(far, depth);
      }
      const bounds = chaseBounds.value;
      bounds[0] = left; bounds[1] = bottom; bounds[2] = right; bounds[3] = top;
      chaseFar.value = far + 0.08;
    }
    let lastSetupRun = null;
    function setup(run) {
      if (plane) {
        scene.remove(plane);
        disposeMesh(plane);
      }
      if (run !== lastSetupRun || run.state.t === 0) {
        lastSetupRun = run;
        trackCount = 0;
        trackCursor = 0;
        trackMesh.count = 0;
        lastTrackPos = null;
      }
      plane = builtAircraft(T, run);
      scene.add(plane);
      const min = new T.Vector3(Infinity, Infinity, Infinity), max = min.clone().negate();
      plane.updateMatrixWorld();
      plane.traverse(node => {
        if (!node.isMesh) return;
        const positions = node.geometry.attributes.position;
        for (let i = 0; i < positions.count; i++) {
          cornerView.fromBufferAttribute(positions, i).applyMatrix4(node.matrixWorld);
          min.min(cornerView); max.max(cornerView);
        }
      });
      chaseCorners.length = 0;
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
        chaseCorners.push(new T.Vector3(x, y, z));
      }
      const airframe = run.airframe;
      const vertices = airframe?.source.verts ?? [];
      const extremes = new Map();
      for(const p of vertices)for(const [axis,sign] of [["x",-1],["x",1],["y",-1],["y",1]]){
        const key=axis+sign;
        if(!extremes.has(key)||p[axis]*sign>extremes.get(key)[axis]*sign)extremes.set(key,p);
      }
      airframeExtremes = Array.from(extremes.values(),airframe?.toBody);
    }

    function tracks(runs) {
      for (const child of comparisons.children.slice()) {
        comparisons.remove(child);
        disposeMesh(child);
      }
      runs.forEach((run, i) => {
        const geometry = new T.BufferGeometry().setFromPoints(run.trail.map((p) => point(T, p)));
        const color = i === 0 ? 0x51aaff : 0xffa249;
        const line = new T.Line(geometry, new T.LineBasicMaterial({ color, toneMapped: false }));
        comparisons.add(line);
      });
    }

    function ghostTrail(trailPoints) {
      for (const child of ghostGroup.children.slice()) {
        ghostGroup.remove(child);
        disposeMesh(child);
      }
      if (!Array.isArray(trailPoints) || trailPoints.length < 2) return;
      const pts = trailPoints.map((p) => point(T, p));
      const geometry = new T.BufferGeometry().setFromPoints(pts);
      const line = new T.Line(geometry, new T.LineBasicMaterial({
        color: 0x38bdf8, transparent: true, opacity: 0.72, toneMapped: false
      }));
      ghostGroup.add(line);
      // Отметки высот призрачной траектории через каждые ~12 точек
      const step = Math.max(4, Math.floor(pts.length / 16));
      const markerGeom = new T.SphereGeometry(0.14, 8, 6);
      const markerMat = new T.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.78, toneMapped: false });
      for (let i = step; i < pts.length; i += step) {
        const dot = new T.Mesh(markerGeom, markerMat);
        dot.position.copy(pts[i]);
        ghostGroup.add(dot);
      }
    }

    const cameraRay = new T.Raycaster().ray;
    const rayTriangle = [new T.Vector3(),new T.Vector3(),new T.Vector3()];
    const rayHit = new T.Vector3();
    function cameraPathBlocked(from, to) {
      const direction = cameraRay.direction.subVectors(to, from);
      const length = direction.length();
      if(length<.01)return false;
      direction.divideScalar(length);
      // A wingtip resting on the surface can still be seen from its clear side.
      cameraRay.origin.copy(from).addScaledVector(direction,.003);
      // Keep the near plane clear, including geometry just behind the camera.
      const margin = .14;
      const end = rayHit.copy(to).addScaledVector(direction,margin);
      const min = P.v3(Math.min(from.x,end.x),-Math.max(from.z,end.z),Math.min(from.y,end.y));
      const max = P.v3(Math.max(from.x,end.x),-Math.min(from.z,end.z),Math.max(from.y,end.y));
      function blocks(a,b,c) {
        [a,b,c].forEach((p,i)=>rayTriangle[i].set(p.x,p.z,-p.y));
        const hit = cameraRay.intersectTriangle(...rayTriangle,false,rayHit);
        return !!hit && hit.distanceToSquared(from) <= (length+margin)**2;
      }
      for(const patch of (ground.contactTrianglesIn??ground.trianglesIn)(min.x,min.y,max.x,max.y)){
        if(patch.maxHeight<min.z)continue;
        const {x,y,h,dx,dy,dh,ex,ey,eh}=patch;
        if(blocks(P.v3(x,y,h),P.v3(x+dx,y+dy,h+dh),P.v3(x+ex,y+ey,h+eh)))return true;
      }
      return cameraScenery.trianglesIn({min,max}).some(({points})=>blocks(...points));
    }

    function syncCamera(run, mode, impact, viewOpts = {}) {
      const { pos, q } = run.state;
      const forward = point(T, P.qRotate(q, P.v3(1, 0, 0)));
      const up = point(T, P.qRotate(q, P.v3(0, 0, 1)));
      const center = point(T, pos);
      const aim = center.clone();
      const roll = new T.Vector3(0, 1, 0);
      const narrowChase = mode === "chase" && camera.aspect < .9;
      let fov = 57;
      if (mode === "free") {
        if (!freeState.initialized) {
          freeState.pos.copy(prevCamMode ? prevCamPos : camera.position);
          const d = (prevCamMode ? prevCamAim : aim).clone().sub(freeState.pos).normalize();
          if (d.lengthSq() > 0.1) {
            freeState.yaw = Math.atan2(d.x, -d.z);
            freeState.pitch = cap(Math.asin(cap(d.y, -0.95, 0.95)), -1.36, 1.36);
          }
          freeState.initialized = true;
        }
        const dt = cap(viewOpts.dt ?? 0.016, 0.001, 0.06);
        const inp = viewOpts.freeInput || {};
        freeState.walkMode = !!inp.walkMode;
        const speed = freeState.walkMode ? (inp.boost ? 6.5 : 3.4) : freeState.speed * (inp.boost ? 2.4 : 1.0);
        const fwd = new T.Vector3(Math.sin(freeState.yaw) * Math.cos(freeState.pitch),
          freeState.walkMode ? 0 : Math.sin(freeState.pitch),
          -Math.cos(freeState.yaw) * Math.cos(freeState.pitch)).normalize();
        const rightVec = new T.Vector3(Math.cos(freeState.yaw), 0, Math.sin(freeState.yaw));
        const move = new T.Vector3();
        if (inp.forward) move.addScaledVector(fwd, inp.forward);
        if (inp.right) move.addScaledVector(rightVec, inp.right);
        if (!freeState.walkMode && inp.up) move.y += inp.up;
        if (move.lengthSq() > 0.001) {
          move.normalize().multiplyScalar(speed * dt);
          freeState.pos.add(move);
          freeState.pos.x = cap(freeState.pos.x, -1850, 1850);
          freeState.pos.z = cap(freeState.pos.z, -1850, 1850);
          if (freeState.walkMode) freeState.walkPhase += dt * 7.5;
        }
        const gY = ground.at(freeState.pos.x, -freeState.pos.z);
        if (freeState.walkMode) {
          freeState.pos.y = gY + 1.72 + Math.sin(freeState.walkPhase) * 0.025;
        } else {
          freeState.pos.y = Math.max(freeState.pos.y, gY + 0.35);
        }
        camera.position.copy(freeState.pos);
        const lookDir = new T.Vector3(
          Math.sin(freeState.yaw) * Math.cos(freeState.pitch),
          Math.sin(freeState.pitch),
          -Math.cos(freeState.yaw) * Math.cos(freeState.pitch)
        );
        aim.copy(camera.position).addScaledVector(lookDir, 25);
        camera.up.copy(roll);
        fov = 56;
      } else if (mode === "fpv") {
        camera.position.copy(center).addScaledVector(forward, run.mass.cgX + 0.026).addScaledVector(up, run.model.fuselage.height * 0.55);
        const floor = ground.at(camera.position.x,-camera.position.z);
        camera.position.y = Math.max(camera.position.y,floor+.08);
        aim.copy(camera.position).addScaledVector(forward, 9).addScaledVector(up, -0.05);
        camera.up.copy(up);
        fov = 72;
      } else if (mode === "pilot") {
        const { x, y } = ground.course.pilot;
        camera.position.set(x, ground.at(x, y) + 1.68, -y);
        camera.up.copy(roll);
        fov = cap(58 - center.distanceTo(camera.position) * 0.11, 32, 58);
      } else if (activeGroundViews[mode]) {
        const view = activeGroundViews[mode];
        const [x, y, height] = view.eye;
        const [tx, ty, aimHeight] = view.target;
        camera.position.set(x, ground.at(x, y) + height, -y);
        aim.set(tx, ground.at(tx, ty) + aimHeight, -ty);
        camera.up.copy(roll);
        fov = view.fov;
      } else {
        const back = cap(run.model.wing.span * 2.0, 1.25, 2.9);
        const heading = Math.atan2(forward.z, forward.x) + offset;
        const horizontal = new T.Vector3(), right = new T.Vector3();
        const rise = mix(0.88, 0.44, cap((center.y - ground.at(pos.x, pos.y)) * 0.35, 0, 1));
        function place(angle,height) {
          horizontal.set(Math.cos(angle),0,Math.sin(angle));
          right.crossVectors(horizontal,roll);
          camera.position.copy(center).addScaledVector(horizontal,-back).addScaledVector(right,back*.31);
          camera.position.y = Math.max(center.y+height,ground.at(camera.position.x,-camera.position.z)+.27);
        }
        place(heading,rise);
        const targets = impact ? [center,...airframeExtremes.map(v=>point(T,P.add(pos,P.qRotate(q,v))))] : [center];
        const visible = () => targets.reduce((count,target)=>count+Number(!cameraPathBlocked(target,camera.position)),0);
        let bestScore = visible();
        const rerouted = bestScore<targets.length;
        if(rerouted){
          const best = camera.position.clone();
          function consider() {
            const score = visible();
            if(score>bestScore){bestScore=score;best.copy(camera.position);}
          }
          if(impact){
            camera.position.copy(center).addScaledVector(horizontal,-.28).addScaledVector(right,back*.24);
            camera.position.y += back*1.38;
            consider();
          }
          for(const angle of [Math.PI/3,-Math.PI/3,2*Math.PI/3,-2*Math.PI/3,Math.PI]){
            if(bestScore===targets.length)break;
            place(heading+angle,impact?back*1.15:rise);
            consider();
          }
          camera.position.copy(best);
        }
        camera.up.copy(roll).lerp(up, 0.13).normalize();
        if(!impact&&!rerouted&&!narrowChase){
          aim.addScaledVector(horizontal, back * .91);
          aim.y += 0.29 + forward.y * 0.30;
        }
      }
      if (mode !== prevCamMode && !camLerp.active && prevCamMode && prevCamMode !== "overview" && mode !== "fpv" && prevCamMode !== "fpv") {
        camLerp.active = true;
        camLerp.elapsed = 0;
        camLerp.fromPos.copy(prevCamPos);
        camLerp.fromAim.copy(prevCamAim);
        camLerp.fromFov = prevCamFov;
      }
      if (camLerp.active) {
        camLerp.elapsed += cap(viewOpts.dt ?? 0.016, 0.001, 0.06);
        const u = cap(camLerp.elapsed / camLerp.duration, 0, 1);
        const s = u * u * (3 - 2 * u);
        camera.position.lerpVectors(camLerp.fromPos, camera.position, s);
        aim.lerpVectors(camLerp.fromAim, aim, s);
        fov = mix(camLerp.fromFov, fov, s);
        if (u >= 1) camLerp.active = false;
      }
      prevCamMode = mode;
      prevCamPos.copy(camera.position);
      prevCamAim.copy(aim);
      prevCamFov = fov;
      camera.fov = fov;
      // Place the model between the telemetry and the touch controls.
      if(narrowChase)camera.setViewOffset(size.width,size.height,0,size.height*.08,size.width,size.height);
      else if(camera.view?.enabled)camera.clearViewOffset();
      camera.lookAt(aim);
      camera.updateProjectionMatrix();
    }

    let lastUltraPr = 0;
    let activeQuality = "high";
    let avgFrameMs = 16.7;
    let lastDrawNow = 0;
    const QUALITY_MAP = {
      low: { prMax: 1.0, shadow: false, shadowRes: 1024, post: false, gtao: false, detail: false },
      medium: { prMax: 1.25, shadow: true, shadowRes: 2048, post: false, gtao: false, detail: true },
      high: { prMax: 1.5, shadow: true, shadowRes: 2048, post: true, gtao: false, detail: true },
      ultra: { prMax: 2.0, shadow: true, shadowRes: 4096, post: true, gtao: true, detail: true },
    };

    function draw(run, mode, wind, hour, castShadows, targetVisible, power, viewOpts = {}) {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height) return;
      const nowMs = performance.now();
      if (lastDrawNow > 0) {
        const elap = cap(nowMs - lastDrawNow, 2, 200);
        avgFrameMs = avgFrameMs * 0.88 + elap * 0.12;
      }
      lastDrawNow = nowMs;
      lastMode=mode;
      const qName = QUALITY_MAP[viewOpts.quality] ? viewOpts.quality : (castShadows ? (isRichWorld ? "high" : "medium") : "low");
      activeQuality = qName;
      const qc = QUALITY_MAP[qName];
      const effectiveShadow = castShadows && qc.shadow;
      const targetPr = isRichWorld
        ? Math.min(root.devicePixelRatio || 1, qc.prMax)
        : Math.min(root.devicePixelRatio || 1, 1.35, 1536 / width, 940 / height);
      if (width !== size.width || height !== size.height || Math.abs(targetPr - lastUltraPr) > 0.01) {
        size = { width, height };
        lastUltraPr = targetPr;
        renderer.setPixelRatio(targetPr);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        if (composer) {
          composer.setPixelRatio(targetPr);
          composer.setSize(width, height);
          const pw = Math.max(1, Math.round(width * targetPr));
          const ph = Math.max(1, Math.round(height * targetPr));
          gtaoPass?.setSize?.(pw, ph);
          bloomPass?.setSize?.(pw, ph);
          smaaPass?.setSize?.(pw, ph);
        }
        renderer.shadowMap.needsUpdate = true;
      }
      if (renderer.shadowMap.enabled !== effectiveShadow) {
        renderer.shadowMap.enabled = effectiveShadow;
        renderer.shadowMap.needsUpdate = true;
      }
      frameShadows(activeGroundViews[mode], qc.shadowRes);
      const weatherPreset = viewOpts.weather || "clear";
      daylight(hour, weatherPreset);
      scene.fog.density = mode === "overview" ? 0 : fogDensity;
      landing.visible = targetVisible;
      if (windsock && Math.hypot(wind.x, wind.y) > 0.04) windsock.rotation.y = windsockYaw + Math.atan2(wind.y, wind.x);
      const { pos, q } = run.state;
      plane.visible = mode !== "fpv";
      plane.position.copy(point(T, pos));
      plane.quaternion.set(q.x, q.z, -q.y, q.w);
      plane.userData.moveSurfaces(run.record?run.state.linkages:run.actuation,run.record?run.state.ailerons:run.ailerons);
      const contact=run.record?run.state.groundContact:run.contact;
      const result=run.record?run.state.result:run.result;
      const impact=result==="hard"||result==="obstacle"?contact?.point:null;
      contactMarker.visible=!!impact&&mode!=="fpv";
      if(impact)contactMarker.position.copy(point(T,P.v3(impact.x,impact.y,impact.z+(contact.obstacle?0:.009))));
      const wheelRock = run.record ? run.state.wheelRock : run.wheelRock;
      wheelMarker.visible = !!wheelRock && !impact && mode !== "fpv";
      if (wheelMarker.visible) wheelMarker.position.copy(point(T, wheelRock.point));
      const propeller = plane.userData.propeller;
      if (propeller) {
        propeller.blade.visible = !power;
        propeller.blur.visible = !!power;
        propeller.prop.rotation.x = run.state.t * (power ? 79 : 2);
        if(impact&&contact.part==="prop"){
          const p=P.qRotate({x:-q.x,y:-q.y,z:-q.z,w:q.w},P.sub(impact,pos));
          propeller.prop.rotation.x=-Math.atan2(p.y+propeller.prop.position.z,p.z-propeller.prop.position.y);
        }
      }

      const floor = ground.at(pos.x, pos.y);
      const heightAbove = Math.max(0, pos.z - floor);
      // Следы шин на ВПП/грунте при разбеге и пробеге
      if ((run.phase === "roll" || run.phase === "braking") && heightAbove < 0.09 && !run.record) {
        if (!lastTrackPos || Math.hypot(pos.x - lastTrackPos.x, pos.y - lastTrackPos.y) >= 0.48) {
          const fwdVec = point(T, P.qRotate(q, P.v3(1, 0, 0)));
          const sideVec = new T.Vector3(-fwdVec.z, 0, fwdVec.x).normalize();
          const yawTrack = Math.atan2(fwdVec.x, fwdVec.z);
          const gearHalf = Math.max(0.08, Math.min(0.45, run.model.wing.span * 0.11));
          for (const side of [-1, 1]) {
            const wx = pos.x + sideVec.x * side * gearHalf;
            const wy = pos.y - sideVec.z * side * gearHalf;
            trackDummy.position.set(wx, ground.at(wx, wy) + 0.032, -wy);
            trackDummy.rotation.set(0, yawTrack, 0);
            trackDummy.updateMatrix();
            trackMesh.setMatrixAt(trackCursor, trackDummy.matrix);
            trackCursor = (trackCursor + 1) % MAX_TRACKS;
            trackCount = Math.min(MAX_TRACKS, trackCount + 1);
          }
          trackMesh.count = trackCount;
          trackMesh.instanceMatrix.needsUpdate = true;
          lastTrackPos = { x: pos.x, y: pos.y };
        }
      }
      shadow.position.set(pos.x - sunDirection.x * heightAbove * 0.58, floor + 0.022, -pos.y - sunDirection.z * heightAbove * 0.58);
      const span = run.model.wing.span;
      shadow.scale.set(0.52 + span * 0.46 + heightAbove * 0.07, span + 0.22 + heightAbove * 0.08, 1);
      shadow.visible = effectiveShadow && heightAbove < 12;
      shadow.material.opacity = (0.82 - heightAbove * 0.057) * Math.min(1, sun.intensity);
      const activeCamera = mode === "overview" ? mapCamera : camera;
      mapMarker.visible=activeCamera===mapCamera;
      let landscapeHeight;
      const detail = qc.detail && !document.documentElement.classList.contains("low-detail");
      if(activeCamera===mapCamera){
        shownCenter=mapCenter??{x:pos.x+offsetX,y:pos.y+offsetY};
        const {x,y}=shownCenter,floor=ground.at(x,y);
        const baseHalf=Math.max(map.height/2,map.width/(2*camera.aspect));
        const loadedHalf=detail?1728:1344;
        const zoom=Math.min(mapZoom,loadedHalf/(baseHalf*Math.max(tilted?1.2:1,camera.aspect)));
        const halfHeight=baseHalf*zoom,halfWidth=halfHeight*camera.aspect;
        shownWidth=2*halfWidth;
        Object.assign(mapCamera,{top:halfHeight,bottom:-halfHeight,left:-halfWidth,right:halfWidth});
        const elevation=Math.max(590,floor+(tilted?halfHeight*.55+620:450),pos.z+170);
        const shift=tilted?(elevation-floor)*.58:0;
        if(tilted)mapCamera.up.set(0,1,0);else mapCamera.up.set(Math.sin(north),0,-Math.cos(north));
        mapCamera.position.set(x-Math.sin(north)*shift,elevation,-y+Math.cos(north)*shift);
        mapCamera.far=Math.max(3500,elevation+halfHeight*.75+1750);
        mapCamera.lookAt(x,floor,-y);mapCamera.updateProjectionMatrix();
        mapMarker.position.set(pos.x,pos.z+.8,-pos.y);
        mapMarker.scale.setScalar(7*shownWidth/width);
        landscapeHeight=Math.max(42,Math.hypot(halfWidth,halfHeight)*.5);
      }else{
        syncCamera(run, mode, impact, viewOpts);
        landscapeHeight=Math.max(0,camera.position.y-ground.at(camera.position.x,-camera.position.z));
      }
      const {x,y}=activeCamera===mapCamera?shownCenter:{x:camera.position.x,y:-camera.position.z};
      landscape?.update(x,y,landscapeHeight,detail,mode==="overview"&&!tilted,pos);
      worldScene?.update(nowMs * 0.001, wind, detail, mode === "overview", pos);
      streamRig?.update(x, y, landscapeHeight, mode === "overview");
      // Анимация дождя вокруг камеры
      rainPoints.visible = weatherPreset === "rain" && activeCamera === camera;
      if (rainPoints.visible) {
        rainPoints.position.set(camera.position.x, Math.max(camera.position.y - 6, ground.at(x, y)), camera.position.z);
        const attr = rainGeom.attributes.position;
        const stepDrop = cap(viewOpts.dt ?? 0.016, 0.004, 0.05) * 19.5;
        for (let i = 0; i < RAIN_COUNT; i++) {
          let ry = attr.getY(i) - stepDrop;
          if (ry < 0) ry += 22;
          attr.setY(i, ry);
        }
        attr.needsUpdate = true;
      }
      lastPoint={x,y,width:shownWidth,region:ground.region?.(x,y)??"survey",tiles:landscape?.stats()};
      if (wheelMarker.visible) wheelMarker.quaternion.copy(activeCamera.quaternion);
      sky.position.copy(activeCamera.position);
      if (mode === "chase") syncChaseBounds();
      else chaseFar.value = 0;
      const fx = (isRichWorld && qc.post && activeCamera === camera) ? ensureUltraComposer(width, height, lastUltraPr || 1, qc.gtao) : null;
      if (fx && renderPass) {
        renderPass.camera = activeCamera;
        if (gtaoPass) gtaoPass.camera = activeCamera;
        try {
          fx.render();
        } catch (err) {
          console.warn("Ultra render fallback:", err);
          composerFailed = true;
          renderer.render(scene, activeCamera);
        }
      } else {
        renderer.render(scene, activeCamera);
      }
    }

    const pickRaycaster = new T.Raycaster();
    function pickLandmark(ndcX, ndcY) {
      if (!landmarkGroup.children.length || lastMode === "overview") return null;
      pickRaycaster.setFromCamera(new T.Vector2(ndcX, ndcY), camera);
      const hits = pickRaycaster.intersectObjects(landmarkGroup.children, false);
      return hits.length ? hits[0].object.userData.landmark : null;
    }

    function flyToLandmark(eyeArr, targetArr) {
      if (!eyeArr || !targetArr) return;
      camLerp.active = true;
      camLerp.elapsed = 0;
      camLerp.fromPos.copy(camera.position);
      camLerp.fromAim.copy(prevCamAim);
      camLerp.fromFov = camera.fov;
      freeState.pos.set(eyeArr[0], eyeArr[2], -eyeArr[1]);
      const tPos = new T.Vector3(targetArr[0], targetArr[2], -targetArr[1]);
      const dir = tPos.sub(freeState.pos).normalize();
      freeState.yaw = Math.atan2(dir.x, -dir.z);
      freeState.pitch = cap(Math.asin(cap(dir.y, -0.95, 0.95)), -1.36, 1.36);
      freeState.walkMode = false;
      freeState.initialized = true;
    }

    function dispose() {
      events.abort();
      landscape?.dispose();
      streamRig?.dispose?.();
      composer?.dispose?.();
      envRT?.dispose?.();
      pmrem?.dispose?.();
      disposeMesh(scene);
      if (assetLib) disposeMesh(assetLib);
      if (planeScene) disposeMesh(planeScene);
      panorama?.dispose();
      turfDetail?.dispose();
      if (satTextures) {
        for (const tex of Object.values(satTextures)) tex.dispose();
      }
      renderer.dispose();
    }

    return {
      draw, setup, tracks, ghostTrail, ground,
      mapId: isAirfield ? "airfield" : isSchool86 ? "school86" : "classic",
      mapAdjust, mapPan, mapTilt, mapFrame,
      mapStatus: () => lastPoint,
      pickLandmark,
      flyToLandmark,
      setStreamMode: (m) => streamRig?.setMode(m) || "offline",
      getStreamMode: () => streamRig?.getMode() || "offline",
      perfStats: () => ({
        fps: Math.round(1000 / Math.max(1, avgFrameMs)),
        drawCalls: renderer.info?.render?.calls ?? 0,
        triangles: renderer.info?.render?.triangles ?? 0,
        textures: renderer.info?.memory?.textures ?? 0,
        quality: activeQuality,
        stream: streamRig?.stats() ?? null,
      }),
      dispose,
    };
  }

  VZ.uchDereView = { create };
})(globalThis);
