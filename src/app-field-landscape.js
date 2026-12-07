(function (root) {
  "use strict";
  const TILE = 384, STEP = 24, CELLS = TILE / STEP, PATCH = 12;
  const mix = (a, b, t) => a + (b - a) * t;
  const saturate = n => Math.min(1, Math.max(0, n));
  const key = (i, j) => i + "," + j;
  const stoneGeometry = new WeakMap();

  function randomAt(i, j, seed) {
    let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
    h = Math.imul(h ^ h >>> 16, 0x85ebca6b);
    return ((h ^ h >>> 13) >>> 0) / 4294967296;
  }

  function noise(x, y, size, seed) {
    const i = Math.floor(x / size), j = Math.floor(y / size);
    const u = x / size - i, v = y / size - j;
    const s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v);
    return mix(mix(randomAt(i, j, seed), randomAt(i + 1, j, seed), s),
      mix(randomAt(i, j + 1, seed), randomAt(i + 1, j + 1, seed), s), t);
  }

  // Rasterize the surveyed asphalt and shoulders once. Conservative cells also keep grass off the kerb.
  function roadMask(T, scene) {
    const mask = new Set(), point = new T.Vector3(), cell = 2;
    scene.updateMatrixWorld(true);
    scene.traverse(node => {
      if (node.userData.name !== "Подъездные дороги" && node.userData.name !== "Учебная стартовая метка") return;
      node.traverse(mesh => {
        if (!mesh.isMesh) return;
        const { attributes, index } = mesh.geometry;
        const points = Array.from({ length: attributes.position.count }, (_, i) => {
          point.fromBufferAttribute(attributes.position, i).applyMatrix4(mesh.matrixWorld);
          return [Math.floor(point.x / cell), Math.floor(-point.z / cell)];
        });
        for (let i = 0; i < (index ? index.count : points.length); i += 3) {
          const [a, b, c] = [i, i + 1, i + 2].map(k => points[index ? index.getX(k) : k]);
          for (let x = Math.min(a[0], b[0], c[0]); x <= Math.max(a[0], b[0], c[0]); x++) {
            for (let y = Math.min(a[1], b[1], c[1]); y <= Math.max(a[1], b[1], c[1]); y++) mask.add(key(x, y));
          }
        }
      });
    });
    return (x, y) => mask.has(key(Math.floor(x / cell), Math.floor(y / cell)));
  }

  const woods = (x, y) => 0.74 * noise(x, y, 290, 22) + 0.26 * noise(x, y, 82, 43);

  function batch() { return { pos: [], col: [], idx: [] }; }
  function vertex(b, x, h, y, color, light) {
    b.pos.push(x, h, -y);
    if (color) b.col.push(color.r * light, color.g * light, color.b * light);
    return b.pos.length / 3 - 1;
  }

  // Rings give canopies overlapping lobes and stones a flat, partly buried base.
  function solid(b, x, y, base, width, height, color, phase, sides, shape) {
    const start = b.pos.length / 3;
    for (let level = 0; level < shape.length; level++) {
      const [elevation, radius] = shape[level];
      for (let k = 0; k < sides; k++) {
        const angle = phase + k * 2 * Math.PI / sides;
        const r = width * radius * (0.94 + 0.08 * Math.sin(3 * angle + level));
        vertex(b, x + Math.cos(angle) * r, base + height * elevation,
          y + Math.sin(angle) * r * 0.85, color, 0.77 + 0.20 * elevation + 0.08 * Math.cos(angle));
      }
      if (!level) continue;
      for (let k = 0; k < sides; k++) {
        const a = start + (level - 1) * sides + k, c = start + (level - 1) * sides + (k + 1) % sides;
        b.idx.push(a, c, a + sides, c, c + sides, a + sides);
      }
    }
    const cap = start + (shape.length - 1) * sides;
    for (let k = 1; k < sides - 1; k++) b.idx.push(cap, cap + k, cap + k + 1);
  }
  const crown = [[0, 0.43], [0.26, 1], [0.73, 0.82], [1, 0.24]];
  const cypress = [[0, 0.67], [0.28, 1], [0.79, 0.48], [1, 0.06]];
  const trunk = [[0, 1], [1, 0.72]];
  const pebble = [[0, 0.85], [0.42, 1], [1, 0.48]];
  const meadowLandingLane = {startX:-14,startY:15.5,endX:3,endY:7.8,halfWidth:2};

  function forEachTree(ground, i, j, visit) {
    const ox = i*TILE, oy = j*TILE, sea = root.VZ.fieldWorld.seaLevel;
    for (let k = 0; k < 76; k++) {
      const r = s => randomAt(i, j, k * 71 + s);
      const anchorX = r(1)*TILE, anchorY = r(2)*TILE;
      const density = saturate((woods(ox+anchorX, oy+anchorY)-0.32)*2.6);
      if (r(3) > density) continue;
      const family = 1 + Math.floor(3*density*r(4));
      for (let member = 0; member < family; member++) {
        const seed = 8 + member*16;
        const x = anchorX + (member ? (r(seed)-0.5)*31 : 0);
        const y = anchorY + (member ? (r(seed+1)-0.5)*31 : 0);
        if (x < 0 || y < 0 || x >= TILE || y >= TILE) continue;
        const h = ground.at(ox+x, oy+y);
        if (h < sea+1.2) continue;
        const tall = 5 + 9*r(seed+2), narrow = r(seed+3) > 0.78, phase = 6.28*r(seed+4);

        visit({x,y,h,tall,narrow,phase,leafIndex:6+Math.floor(3*r(seed+5)),lobe:0.42+0.12*r(seed+6),id:k+"."+member});
      }
    }
  }

  function trunkSolid(b, tree, color) {
    const {x,y,h,tall,phase} = tree;
    solid(b,x,y,h-0.35,0.14+tall*0.015,tall*0.47,color,phase,4,trunk);
  }

  function surveyTile(bounds,i,j) {
    return i*TILE >= bounds.left && (i+1)*TILE <= bounds.right &&
      j*TILE >= bounds.bottom && (j+1)*TILE <= bounds.top;
  }

  function trunkSource(ground) {
    const tiles = new Map();
    return function trunksIn(bounds, append) {
      if (![bounds.min.x,bounds.min.y,bounds.max.x,bounds.max.y].every(v=>Number.isSafeInteger(Math.floor(v/TILE)))) return;
      // Trunk rings extend at most 0.36 m past their anchor, including over a tile edge.
      for (let i=Math.floor((bounds.min.x-0.36)/TILE); i<=Math.floor((bounds.max.x+0.36)/TILE); i++) {
        for (let j=Math.floor((bounds.min.y-0.36)/TILE); j<=Math.floor((bounds.max.y+0.36)/TILE); j++) {
          if (surveyTile(ground.bounds,i,j)) continue;
          const id=key(i,j), ox=i*TILE, oy=j*TILE;
          let trees=tiles.get(id);
          if (!trees) {
            trees=[];
            forEachTree(ground,i,j,tree=>trees.push(tree));
            if (tiles.size>=16) tiles.delete(tiles.keys().next().value);
            tiles.set(id,trees);
          }
          for (const tree of trees) {
            const x=ox+tree.x, y=oy+tree.y, base=tree.h-0.35;
            if (x+0.36<bounds.min.x || x-0.36>bounds.max.x || y+0.36<bounds.min.y || y-0.36>bounds.max.y ||
                base-0.0001>bounds.max.z || base+tree.tall*0.47+0.0001<bounds.min.z) continue;
            if (!tree.faces) {
              const b=batch(), points=[];
              trunkSolid(b,tree,null);
              for (let n=0;n<b.pos.length;n+=3) {
                points.push({x:ox+Math.fround(b.pos[n]),y:oy-Math.fround(b.pos[n+2]),z:Math.fround(b.pos[n+1])});
              }
              const obstacle={id:"woodland/"+id+"/"+tree.id,kind:"tree"};
              tree.faces=[];
              for (let n=0;n<b.idx.length;n+=3) {
                tree.faces.push({points:[points[b.idx[n]],points[b.idx[n+1]],points[b.idx[n+2]]],obstacle});
              }
            }
            for (const face of tree.faces) append(face);
          }
        }
      }
    };
  }

  function stoneSolid(b, stone, color) {
    solid(b, stone.x, stone.y, stone.base, stone.width, stone.height, color, stone.phase, stone.sides, pebble);
  }

  function makeDetails(T, site, ground) {
    const sea = root.VZ.fieldWorld.seaLevel, cache = new Map();
    const onRoad = roadMask(T, site);
    const {start, headingDegrees} = ground.course;
    const bearing = headingDegrees * Math.PI / 180;
    const forwardX = Math.cos(bearing), forwardY = Math.sin(bearing);
    function takeoffStrip(x, y) {
      const dx = x-start.x, dy = y-start.y, along = dx*forwardX + dy*forwardY;
      return along > -3 && along < 63 && Math.abs(dy*forwardX - dx*forwardY) < 2.1;
    }
    function clearsLandingLane(x,y,width) {
      if (ground.version !== "uch-dere-expanse/5") return true;
      const {startX,startY,endX,endY,halfWidth}=meadowLandingLane;
      const clearance=halfWidth+1.02*width+0.000002;
      if (x<startX-clearance || x>endX+clearance || y<endY-clearance || y>startY+clearance) return true;
      const dx=endX-startX, dy=endY-startY;
      const t=saturate(((x-startX)*dx+(y-startY)*dy)/(dx*dx+dy*dy));
      return (x-startX-t*dx)**2+(y-startY-t*dy)**2 > clearance**2;
    }
    function sample(i, j) {
      const id = key(i,j);
      if (cache.has(id)) return cache.get(id);
      const ox = i*PATCH, oy = j*PATCH, stones = [], grasses = [];
      for (let k = 0; k < 34; k++) {
        const r = s => randomAt(i, j, 374 + k*13 + s);
        const x = r(0)*PATCH, y = r(1)*PATCH, wx = ox+x, wy = oy+y;
        if (onRoad(wx, wy) || takeoffStrip(wx, wy)) continue;
        const h = ground.at(wx, wy);
        if (h <= sea+0.02) continue;
        const phase = r(2)*Math.PI*2;
        if (r(3) >= 0.32 && h >= sea+0.8) {
          grasses.push({x,y,h,phase,k});
          continue;
        }
        const w = 0.025 + 0.098*r(4)**2, color = 10+Math.floor(2*r(6));
        if (clearsLandingLane(wx,wy,w)) {
          stones.push({x,y,base:h-w*0.18,width:w,height:w*(0.48+r(5)*0.42),phase,sides:5,color,id:k});
        }
        for (let chip = 0; chip < 3; chip++) {
          const a = phase + 2.4*chip, offset = w*(1.6+3*r(7+chip));
          const dx = Math.cos(a)*offset, dy = Math.sin(a)*offset;
          if (onRoad(wx+dx, wy+dy) || takeoffStrip(wx+dx, wy+dy)) continue;
          const size = w*(0.21+0.26*r(9+chip)), elevation = ground.at(wx+dx, wy+dy);
          if (elevation > sea+0.02 && clearsLandingLane(wx+dx,wy+dy,size)) stones.push({x:x+dx,y:y+dy,base:elevation-size*0.22,
            width:size,height:size*0.74,phase:a,sides:4,color,id:k+"."+chip});
        }
      }
      const result = {stones,grasses};
      if (cache.size >= 32) cache.delete(cache.keys().next().value);
      cache.set(id,result);
      return result;
    }
    function pebblesIn({min,max}, append) {
      // The farthest chip extends 0.123 * (4.6 + 0.47 * 1.02) m from the seed.
      const halo = 0.63;
      const left = Math.floor((min.x-halo)/PATCH), right = Math.floor((max.x+halo)/PATCH);
      const bottom = Math.floor((min.y-halo)/PATCH), top = Math.floor((max.y+halo)/PATCH);
      if (![left,right,bottom,top].every(Number.isSafeInteger)) return;
      for (let j=bottom; j<=top; j++) for (let i=left; i<=right; i++) {
        const ox=i*PATCH, oy=j*PATCH;
        for (const stone of sample(i,j).stones) {
          const radius=1.02*stone.width+0.000002, x=ox+stone.x, y=oy+stone.y;
          if (x+radius<min.x || x-radius>max.x || y+radius<min.y || y-radius>max.y ||
              Math.fround(stone.base)>max.z || Math.fround(stone.base+stone.height)<min.z) continue;
          if (!stone.faces) {
            const b=batch(), points=[];
            stoneSolid(b,stone,null);
            for (let n=0;n<b.pos.length;n+=3) {
              points.push({x:ox+Math.fround(b.pos[n]),y:oy-Math.fround(b.pos[n+2]),z:Math.fround(b.pos[n+1])});
            }
            const obstacle={kind:"rock",id:"stone/"+key(i,j)+"/"+stone.id};
            stone.faces=[];
            for (let n=0;n<b.idx.length;n+=3) {
              stone.faces.push({obstacle,points:[points[b.idx[n]],points[b.idx[n+1]],points[b.idx[n+2]]]});
            }
            stoneGeometry.set(obstacle,{faces:stone.faces,width:stone.width,
              protrusion:Math.max(...points.map(p=>p.z-ground.at(p.x,p.y)))});
          }
          for (const face of stone.faces) append(face);
        }
      }
    }
    return {sample,pebblesIn};
  }

  function create(T, scene, ground, turfTexture, details = makeDetails(T,scene,ground), configureWoodland) {
    const sea = root.VZ.fieldWorld.seaLevel, bounds = ground.bounds;
    const tiles = new Map(), patches = new Map(), grassPatches = new Map();
    const palette = [0x95a073, 0x79834f, 0x3d6043, 0xb9b099, 0x747d73, 0x666c64,
      0x435b3c, 0x3c5844, 0x59693f, 0x554c3d, 0x918d79, 0x817e70, 0x677b49, 0x9c995d].map(n => new T.Color(n));
    const land = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 });
    const water = new T.MeshStandardMaterial({ color: new T.Color(0.043735, 0.127438, 0.194618),
      roughness: 0.24, metalness: 0.12, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const foliage = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, flatShading: true, side: T.DoubleSide });
    const woodland = foliage.clone();
    configureWoodland?.(woodland);
    // One repeating, mipmapped canopy texture serves the satellite and ground views at different scales.
    const pixels = 128, coverBytes = new Uint8Array(pixels*pixels*4);
    function periodicNoise(x, y, cells, seed) {
      const px = x*cells/pixels, py = y*cells/pixels, i = Math.floor(px), j = Math.floor(py);
      const u = px-i, v = py-j, sx = u*u*(3-2*u), sy = v*v*(3-2*v);
      const sample = (a,b) => randomAt(a%cells, b%cells, seed);
      return mix(mix(sample(i,j),sample(i+1,j),sx),mix(sample(i,j+1),sample(i+1,j+1),sx),sy);
    }
    for (let j = 0; j < pixels; j++) for (let i = 0; i < pixels; i++) {
      const off = 4*(j*pixels+i);
      coverBytes[off] = 255*periodicNoise(i,j,8,23);
      coverBytes[off+1] = 255*periodicNoise(i,j,27,61);
      coverBytes[off+2] = 255*periodicNoise(i,j,51,13);
      coverBytes[off+3] = 255;
    }
    const coverTexture = new T.DataTexture(coverBytes,pixels,pixels,T.RGBAFormat);
    coverTexture.wrapS = coverTexture.wrapT = T.RepeatWrapping;
    coverTexture.magFilter = T.LinearFilter;
    coverTexture.minFilter = turfTexture?.minFilter ?? T.LinearFilter;
    coverTexture.generateMipmaps = true;
    coverTexture.needsUpdate = true;
    const mapMode = {value:0};
    land.onBeforeCompile = shader => {
      shader.uniforms.fieldMap = mapMode;
      shader.uniforms.fieldCover = {value:coverTexture};
      if (turfTexture) shader.uniforms.fieldTurf = {value:turfTexture};
      shader.vertexShader = "varying vec3 fieldPoint;\nvarying vec2 fieldSlope;\n" +
        shader.vertexShader.replace("#include <begin_vertex>", `
          #include <begin_vertex>
          fieldPoint = position;
          fieldPoint.xz += mod(modelMatrix[3].xz, vec2(49152.0));
          fieldSlope = normal.xz / max(0.3, normal.y);
        `);
      shader.fragmentShader = `
        varying vec3 fieldPoint;
        varying vec2 fieldSlope;
        uniform float fieldMap;
        uniform sampler2D fieldCover;
        ${turfTexture ? "uniform sampler2D fieldTurf;" : ""}
      ` + shader.fragmentShader.replace("#include <color_fragment>", `
        #include <color_fragment>
        vec2 coord = fieldPoint.xz;
        vec3 cover = texture2D(fieldCover, coord/384.0).rgb;
        vec2 oblique = mat2(0.8, -0.6, 0.6, 0.8) * coord;
        float thicket = texture2D(fieldCover, oblique/192.0).g;
        float forest = smoothstep(0.005, 0.052, diffuseColor.g - diffuseColor.r);
        float edge = smoothstep(0.30, 0.73, cover.r*0.48 + cover.g*0.23 + thicket*0.29);
        float flecks = (cover.b-0.5)*0.20 + (thicket-0.5)*0.21;
        diffuseColor.rgb *= 1.0 + flecks + (edge-0.5)*mix(0.13,0.61,forest);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(0.72,0.90,0.79), forest*edge*0.58);
        ${turfTexture ? "diffuseColor.rgb *= 0.78 + 0.50*texture2D(fieldTurf, coord/3.0).r;" : ""}
        float elevation = fieldPoint.y - (${sea.toFixed(7)});
        float sand = 1.0 - smoothstep(0.04, 1.65, elevation);
        vec3 beach = mix(vec3(0.23,0.255,0.22), vec3(0.43,0.395,0.29), smoothstep(0.025,0.43,elevation));
        diffuseColor.rgb = mix(diffuseColor.rgb, beach*(0.82+0.20*cover.g+0.17*texture2D(fieldCover, coord/8.0).b), sand*0.87);
        float swash = 1.0 - smoothstep(0.0015, 0.037, elevation);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.043735,0.127438,0.194618), swash);
        float shade = clamp(dot(fieldSlope, vec2(-3.5,-2.1)), -0.62, 0.72);
        diffuseColor.rgb *= 1.0 + shade*mix(0.25,0.85,fieldMap);
        if (fieldMap > 0.5) {
          float band = elevation / 25.0;
          float dy = max(0.0001, fwidth(band));
          float distancePx = abs(fract(band+0.5)-0.5) / dy;
          float major = step(abs(mod(floor(band+0.5)+2.5,5.0)-2.5), 0.25);
          float ink = (1.0-smoothstep(0.18+0.15*major, 1.08+0.30*major, distancePx));
          ink *= smoothstep(0.001,0.008,dy*25.0) * smoothstep(1.5,4.0,elevation);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.037,0.056,0.040), ink*(0.42+0.18*major));
        }
      `).replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.24, swash);")
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.12, swash);");
    };
    let focusX, focusY, lastRadius, pending = [], microX, microY, planeX, planeY, dead = false;
    const scratch = new T.Color();
    function meshFor(b, materials, i, j, name) {
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.BufferAttribute(new Float32Array(b.pos), 3));
      g.setAttribute("color", new T.BufferAttribute(new Float32Array(b.col), 3));
      g.setIndex(b.idx);
      g.computeVertexNormals();
      const mesh = new T.Mesh(g, materials);
      mesh.position.set(i, 0, -j);
      mesh.name = name;
      mesh.receiveShadow = true;
      return mesh;
    }

    function terrain(i, j) {
      const ox = i * TILE, oy = j * TILE, b = batch(), wet = [];
      const trees = batch(), crownFlags = [];
      function groundVertex(lx, ly, sampledHeight) {
        const x = ox + lx, y = oy + ly, h = sampledHeight ?? ground.at(x, y), above = h - sea;
        scratch.copy(palette[0]).lerp(palette[1], noise(x, y, 130, 17));
        scratch.lerp(palette[2], saturate((woods(x, y) - 0.32) * 2.9));
        scratch.lerp(palette[4], saturate((above - 320) / 190) * 0.65);
        scratch.lerp(palette[3], 1 - saturate(above / 1.8));
        return vertex(b, lx, h, ly, scratch, 0.90 + 0.17 * noise(x, y, 48, 15));
      }
      for (let v = 0; v <= CELLS; v++) {
        for (let u = 0; u <= CELLS; u++) groundVertex(u * STEP, v * STEP);
      }
      function tri(a, c, d) {
        const list = [a, c, d].every(n => b.pos[3*n+1] <= sea + 0.0001) ? wet : b.idx;
        list.push(a, c, d);
      }
      function fanTriangles(fan, apex) {
        const reversed = fan.edge === "west" || fan.edge === "north";
        let previous;
        for (const point of fan.vertices) {
          const next = groundVertex(point.x-ox, point.y-oy, point.height);
          if (previous !== undefined) {
            if (reversed) tri(next, previous, apex);
            else tri(previous, next, apex);
          }
          previous = next;
        }
      }
      for (let v = 0; v < CELLS; v++) {
        for (let u = 0; u < CELLS; u++) {
          const a = v * (CELLS+1) + u, e = a+1, n = a+CELLS+1, ne = n+1;
          const fan = ground.seamFan(ox+u*STEP, oy+v*STEP);
          if (fan && (fan.edge === "west" || fan.edge === "south")) fanTriangles(fan, fan.edge === "west" ? e : n);
          else tri(a, e, n);
          if (fan && (fan.edge === "east" || fan.edge === "north")) fanTriangles(fan, fan.edge === "east" ? n : e);
          else tri(e, ne, n);
        }
      }
      const dryCount = b.idx.length;
      b.idx.push(...wet);
      const result = [meshFor(b, [land, water], ox, oy, "Coastal terrain")];
      if (dryCount) result[0].geometry.addGroup(0, dryCount, 0);
      if (wet.length) result[0].geometry.addGroup(dryCount, wet.length, 1);
      forEachTree(ground, i, j, tree => {
        const {x,y,h,tall,narrow,phase,leafIndex,lobe} = tree, leaf = palette[leafIndex];
        trunkSolid(trees, tree, palette[9]);
        while (crownFlags.length < trees.pos.length / 3) crownFlags.push(0);
        if (narrow) {
          solid(trees, x, y, h+tall*0.17, tall*0.135, tall*0.83, leaf, phase, 6, cypress);
        } else {
          const dx = Math.cos(phase)*tall, dy = Math.sin(phase)*tall;
          solid(trees, x-dx*0.075, y-dy*0.075, h+tall*0.34, tall*0.25, tall*0.66, leaf, phase, 7, crown);
          solid(trees, x+dx*0.13, y+dy*0.13, h+tall*0.27, tall*0.24,
            tall*lobe, leaf, phase+0.73, 6, crown);
        }
        while (crownFlags.length < trees.pos.length / 3) crownFlags.push(1);
      });
      if (trees.idx.length) {
        const mesh = meshFor(trees, woodland, ox, oy, "Coastal woodland");
        mesh.geometry.setAttribute("fieldCrown", new T.BufferAttribute(new Uint8Array(crownFlags), 1));
        result.push(mesh);
      }
      result.forEach(mesh => scene.add(mesh));
      return result;
    }

    function patch(i, j, grass) {
      const b = batch(), {stones,grasses} = details.sample(i,j);
      if (grass) {
        for (const {x,y,h,phase,k} of grasses) {
          const r = s => randomAt(i,j,374+k*13+s);
          for (let blade = 0; blade < 5; blade++) {
            const angle = phase + blade*2.40, dx = Math.cos(angle), dy = Math.sin(angle);
            const w = 0.009 + r(7)*0.009, height = 0.055 + 0.13*r(8+blade);
            const color = palette[12 + (r(9) > 0.76 ? 1 : 0)];
            const a = vertex(b, x+dx*w-dy*w, h-0.012, y+dy*w+dx*w, color, 0.73);
            vertex(b, x+dx*w+dy*w, h-0.012, y+dy*w-dx*w, color, 0.8);
            vertex(b, x+dx*height*0.6, h+height, y+dy*height*0.6, color, 1.1);
            b.idx.push(a, a+1, a+2);
          }
        }
      } else {
        for (const stone of stones) stoneSolid(b,stone,palette[stone.color]);
      }
      if (!b.idx.length) return [];
      const mesh = meshFor(b, foliage, i*PATCH, j*PATCH, grass ? "Meadow grasses" : "Meadow stones");
      scene.add(mesh);
      return [mesh];
    }

    function evict(cache, retain) {
      for (const [id, meshes] of cache) {
        if (retain.has(id)) continue;
        meshes.forEach(mesh => { scene.remove(mesh); mesh.geometry.dispose(); });
        cache.delete(id);
      }
    }
    function update(x, y, height, detail = true, overview = false, aircraftPos) {
      if (dead || !Number.isFinite(x) || !Number.isFinite(y)) return;
      mapMode.value = overview ? 1 : 0;
      const cx = Math.floor(x/TILE), cy = Math.floor(y/TILE), radius = detail ? 5 : 4;
      if (cx !== focusX || cy !== focusY || radius !== lastRadius) {
        const retain = new Set();
        pending = [];
        for (let j = cy-radius; j <= cy+radius; j++) {
          for (let i = cx-radius; i <= cx+radius; i++) {
            if (surveyTile(bounds,i,j)) continue;
            const id = key(i, j);
            retain.add(id);
            if (!tiles.has(id)) pending.push({ i, j, id, distance: (i-cx)**2+(j-cy)**2 });
          }
        }
        pending.sort((a,b) => a.distance-b.distance);
        evict(tiles, retain);
        focusX = cx; focusY = cy; lastRadius = radius;
      }
      for (let budget = detail ? 3 : 2; budget && pending.length; budget--) {
        const { i, j, id } = pending.shift();
        tiles.set(id, terrain(i,j));
      }
      const active = detail && height < 42;
      const mx = active ? Math.floor(x/PATCH) : null, my = active ? Math.floor(y/PATCH) : null;
      const low = aircraftPos && aircraftPos.z-ground.at(aircraftPos.x,aircraftPos.y)<8;
      const ax = low ? Math.floor(aircraftPos.x/PATCH) : null, ay = low ? Math.floor(aircraftPos.y/PATCH) : null;
      if (mx === microX && my === microY && ax === planeX && ay === planeY) return;
      const near = new Set(), grassy = new Set();
      function include(px,py,withGrass) {
        for (let j = py-1; j <= py+1; j++) for (let i = px-1; i <= px+1; i++) {
          const id = key(i,j);
          near.add(id);
          if (!patches.has(id)) patches.set(id, patch(i,j,false));
          if (withGrass) {
            grassy.add(id);
            if (!grassPatches.has(id)) grassPatches.set(id,patch(i,j,true));
          }
        }
      }
      if (active) include(mx,my,true);
      if (low && (ax !== mx || ay !== my)) include(ax,ay,false);
      evict(patches, near);
      evict(grassPatches, grassy);
      microX = mx; microY = my; planeX = ax; planeY = ay;
    }
    function dispose() {
      dead = true;
      pending = [];
      evict(tiles, new Set()); evict(patches, new Set()); evict(grassPatches, new Set());
      [land, water, foliage, woodland, coverTexture].forEach(m => m.dispose());
    }
    function stats() {
      return { tiles: tiles.size, pending: pending.length, patches: patches.size };
    }
    return { update, stats, dispose };
  }

  root.VZ.fieldLandscape = { create, trunkSource, makeDetails, stoneGeometry:obstacle=>stoneGeometry.get(obstacle) };
})(globalThis);








