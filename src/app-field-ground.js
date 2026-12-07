(function (root) {
  "use strict";
  const VZ = root.VZ;
  const surfaceNodes = [
    "Уч-Дере · рельеф Copernicus", "Чёрное море", "Газон на контурах просветов",
    "Плавный край дёрна у хвойных", "Подъездные дороги", "Учебная стартовая метка"
  ];
  const shoulderNodes = ["Светлый гравий за краем асфальта", "Лесная подстилка у гравийной обочины"];

  function triangle(a,b,c){
    const {x,y,z:h}=a,dx=b.x-x,dy=b.y-y,ex=c.x-x,ey=c.y-y;
    const det=dx*ey-dy*ex;
    if(Math.abs(det)<1e-10)return null;
    return {x,y,h,dx,dy,ex,ey,dh:b.z-h,eh:c.z-h,inv:1/det,
      left:Math.min(x,b.x,c.x),right:Math.max(x,b.x,c.x),bottom:Math.min(y,b.y,c.y),top:Math.max(y,b.y,c.y),
      maxHeight:Math.max(h,b.z,c.z)};
  }

  function fromScene(site, legacy) {
    const layers = new Map(), shoulders = new Map();
    const bounds = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity };
    // Each level indexes triangles of a similar size, from runway paint to distant hills.
    const cellKey = (i, j) => i * 65536 + j;
    function add(layer, a, b, c, base) {
      const groundPoint=p=>({x:p.x,y:-p.z,z:p.y});
      const patch=triangle(groundPoint(a),groundPoint(b),groundPoint(c));
      if(!patch)return;
      const {left,right,bottom,top}=patch;
      if (base) {
        bounds.left = Math.min(bounds.left, left);
        bounds.right = Math.max(bounds.right, right);
        bounds.bottom = Math.min(bounds.bottom, bottom);
        bounds.top = Math.max(bounds.top, top);
      }
      const size = 2 ** Math.ceil(Math.log2(Math.max(4, right-left, top-bottom)));
      if (!layer.has(size)) layer.set(size, new Map());
      const cells = layer.get(size);
      for (let i = Math.floor(left/size); i <= Math.floor(right/size); i++) {
        for (let j = Math.floor(bottom/size); j <= Math.floor(top/size); j++) {
          const key = cellKey(i, j);
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push(patch);
        }
      }
    }

    site.updateMatrixWorld(true);
    site.traverse(node => {
      const name = node.userData.name;
      const layer = shoulderNodes.includes(name) ? shoulders : surfaceNodes.includes(name) ? layers : null;
      if (!layer) return;
      node.traverse(mesh => {
        if (!mesh.isMesh) return;
        const geometry = mesh.geometry, pos = geometry.attributes.position, index = geometry.index;
        const vertices = Array.from({length: pos.count}, (_, i) =>
          new root.VZField3D.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
        for (let i = 0, count = index?.count ?? pos.count; i < count; i += 3) {
          const at = k => vertices[index ? index.getX(k) : k];
          add(layer, at(i), at(i+1), at(i+2), name === surfaceNodes[0]);
        }
      });
    });
    if (!Number.isFinite(bounds.left)) throw Error("В сцене отсутствует поверхность рельефа Уч-Дере.");
    function surface(index, previous, version) {
      return {
      ...legacy, legacy:previous, bounds, version,
      contains(x, y) {
        return x >= bounds.left && x <= bounds.right && y >= bounds.bottom && y <= bounds.top;
      },
      trianglesIn(left, bottom, right, top) {
        const result = new Set();
        if(!(left<=bounds.right && right>=bounds.left && bottom<=bounds.top && top>=bounds.bottom))return result;
        for (const [size, cells] of index) {
          for (let i = Math.floor(left/size); i <= Math.floor(right/size); i++) {
            for (let j = Math.floor(bottom/size); j <= Math.floor(top/size); j++) {
              for (const t of cells.get(cellKey(i,j)) ?? []) {
                if (t.right>=left && t.left<=right && t.top>=bottom && t.bottom<=top) result.add(t);
              }
            }
          }
        }
        return result;
      },
      at(x, y) {
        let height = -Infinity;
        for (const [size, cells] of index) {
          const cell = cells.get(cellKey(Math.floor(x/size), Math.floor(y/size)));
          if (!cell) continue;
          for (const t of cell) {
            const px = x-t.x, py = y-t.y;
            const u = (px*t.ey-py*t.ex)*t.inv, v = (t.dx*py-t.dy*px)*t.inv;
            if (u >= -1e-9 && v >= -1e-9 && u+v <= 1+1e-9) {
              height = Math.max(height, t.h + u*t.dh + v*t.eh);
            }
          }
        }
        return Number.isFinite(height) ? height : legacy.at(x, y);
      }
      };
    }
    const previous = surface(layers, legacy, "uch-dere-surface/2");
    return {...surface([...layers,...shoulders], previous, "uch-dere-surface/3"), continuousContact:true};
  }

  function uv(t, x, y) {
    const px=x-t.x, py=y-t.y;
    return [(px*t.ey-py*t.ex)*t.inv,(t.dx*py-t.dy*px)*t.inv];
  }

  function clipFace(face, distance) {
    const polygon=[];
    let previous=face.at(-1), d0=distance(previous);
    for(const point of face){
      const d1=distance(point);
      if((d0<0)!==(d1<0)){
        const fraction=d0/(d0-d1);
        polygon.push(previous.map((v,i)=>v+(point[i]-v)*fraction));
      }
      if(d1>=0)polygon.push(point);
      previous=point;d0=d1;
    }
    return polygon;
  }

  function meshContact(triangles, points, faces, initialHeight) {
    let height=initialHeight;
    const low=Math.min(...points.map(p=>p.z));
    for(const t of triangles){
      if(t.maxHeight-low<=height)continue;
      const projected=points.map(p=>[...uv(t,p.x,p.y),p.z]);
      for(const indices of faces){
        // On the overlap of a tyre face and a terrain triangle the height difference is linear.
        const face=indices.map(i=>projected[i]);
        if(face.every(p=>t.maxHeight-p[2]<=height))continue;
        const u=clipFace(face,p=>p[0]);if(!u.length)continue;
        const v=clipFace(u,p=>p[1]);if(!v.length)continue;
        for(const [a,b,z] of clipFace(v,p=>1-p[0]-p[1])){
          height=Math.max(height,t.h+a*t.dh+b*t.eh-z);
        }
      }
    }
    return height;
  }

  function intersectSupport(terrain,points,faces,threshold){
    let height=threshold,support=null;
    const low=points.reduce((z,p)=>Math.min(z,p.z),Infinity);
    for(const t of terrain){
      if(t.maxHeight-low<=height)continue;
      function consider([a,b,z]){
        const worldZ=t.h+a*t.dh+b*t.eh;
        const gap=worldZ-z;
        if(gap>height){
          height=gap;support={height,point:{x:t.x+a*t.dx+b*t.ex,y:t.y+a*t.dy+b*t.ey,z:worldZ}};
        }
      }
      const projected=points.map(p=>[...uv(t,p.x,p.y),p.z]);
      // The separating height is affine over each overlap polygon.
      const heightAt=([a,b,z])=>t.h+a*t.dh+b*t.eh-z;
      const inside=([a,b])=>a>=0&&b>=0&&a+b<=1;
      for(const p of projected)if(inside(p))consider(p);
      const possible=projected.map(p=>heightAt(p));
      for(const ids of faces){
        if(ids.every(i=>possible[i]<=height))continue;
        const face=ids.map(i=>projected[i]);
        if(face.every(p=>p[0]<0)||face.every(p=>p[1]<0)||face.every(p=>p[0]+p[1]>1))continue;
        const u=clipFace(face,p=>p[0]);if(!u.length)continue;
        const v=clipFace(u,p=>p[1]);if(!v.length)continue;
        for(const p of clipFace(v,p=>1-p[0]-p[1]))consider(p);
      }
    }
    return support;
  }

  VZ.fieldGround = { fromScene, triangle, meshContact, intersectSupport };
})(globalThis);

