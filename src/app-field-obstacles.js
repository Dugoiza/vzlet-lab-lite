(function (root) {
  "use strict";

  function kindFor(nodeNames, material) {
    const name = material.name || "";
    if (material.visible === false || material.alphaTest > 0 ||
        /листв|leaves|leafatlas|bougainvillea|сквозная сетка/i.test(name)) return null;
    if (/bark|trunk|фотографическая кора/i.test(name)) return "tree";
    if (/камни на обочинах|известняк/i.test(nodeNames) || /limestone_boulders/i.test(name)) return "rock";
    if (/тренировочные ворота/i.test(nodeNames)) return "gate";
    if (/стойка ветроуказателя|деревянные опоры|деревянная опора/i.test(nodeNames)) return "pole";
    if (/провода у дороги/i.test(nodeNames) || /тёмные кабели/i.test(name)) return "wire";
    if (/сетка и серые панели|секция оцинкованной сетки|секция серого профнастила/i.test(nodeNames)) return "fence";
    if (/постройки|павильон|примыкающий|цоколи домов|дома на опушке|дом на склоне|каменный дом|низкое здание/i.test(nodeNames)) return "building";
    return null;
  }

  // The first tree indexes instances in world space. The second indexes triangles in
  // geometry space and is built only when an aircraft first comes near that geometry.
  function hierarchy(items) {
    if (!items.length) return null;
    const box = items[0].box.clone();
    for (let i = 1; i < items.length; i++) box.union(items[i].box);
    if (items.length <= 12) return {box, items};
    const dx=box.max.x-box.min.x, dy=box.max.y-box.min.y, dz=box.max.z-box.min.z;
    const axis=dx>dy && dx>dz ? "x" : dy>dz ? "y" : "z";
    items.sort((a,b)=>(a.box.min[axis]+a.box.max[axis])-(b.box.min[axis]+b.box.max[axis]));
    const mid=Math.floor(items.length/2);
    return {box, left:hierarchy(items.slice(0,mid)), right:hierarchy(items.slice(mid))};
  }

  function visit(tree, box, fn) {
    if (!tree || !box.intersectsBox(tree.box)) return;
    if (tree.items) {
      for (const item of tree.items) if (box.intersectsBox(item.box)) fn(item);
    } else {
      visit(tree.left,box,fn);
      visit(tree.right,box,fn);
    }
  }

  function faceOverlaps(bounds, points) {
    for (const axis of ["x","y","z"]) {
      if (points.every(p=>p[axis]<bounds.min[axis]) || points.every(p=>p[axis]>bounds.max[axis])) return false;
    }
    return true;
  }

  function fromScene(T, site, ground, details) {
    site.updateWorldMatrix(true,true);
    const instances=[], parts=new WeakMap(), counts={};
    let serial=0;
    const readPoint = new T.Vector3();
    function geometryPart(g,start,end) {
      if (!parts.has(g)) parts.set(g,new Map());
      const known=parts.get(g), key=start+"/"+end;
      if (known.has(key)) return known.get(key);
      const position=g.attributes.position, index=g.index;
      function vertex(offset) {
        return readPoint.fromBufferAttribute(position,index ? index.getX(offset) : offset);
      }
      const part={vertex, getTree() {
        if (part.tree) return part.tree;
        const faces=[];
        for (let offset=start; offset+2<end; offset+=3) {
          const box=g.boundingBox.clone().makeEmpty();
          for (let k=0;k<3;k++) box.expandByPoint(vertex(offset+k));
          faces.push({offset,box});
        }
        part.tree=hierarchy(faces);
        return part.tree;
      }};
      known.set(key,part);
      return part;
    }
    site.traverseVisible(mesh=>{
      if (!mesh.isMesh) return;
      const g=mesh.geometry;
      if (!g.attributes.position) return;
      let names="";
      for (let node=mesh;node;node=node.parent) {
        names+=" "+(node.userData.name||"")+" "+node.name;
        if (node===site) break;
      }
      const count=g.index?.count ?? g.attributes.position.count;
      const groups=Array.isArray(mesh.material) ? g.groups : [{start:0,count}];
      for (const group of groups) {
        const mat=Array.isArray(mesh.material) ? mesh.material[group.materialIndex] : mesh.material;
        const kind=mat && kindFor(names,mat);
        if (!kind) continue;
        const start=Math.max(group.start,g.drawRange.start);
        const end=Math.min(group.start+group.count,g.drawRange.start+g.drawRange.count,count);
        if (end-start<3) continue;
        if (!g.boundingBox) g.computeBoundingBox();
        const part=geometryPart(g,start,end), sourceId=serial++;
        for (let i=0;i<(mesh.isInstancedMesh ? mesh.count : 1);i++) {
          const matrix=mesh.matrixWorld.clone();
          if (mesh.isInstancedMesh) {
            mesh.getMatrixAt(i,matrix);
            matrix.premultiply(mesh.matrixWorld);
          }
          if (!matrix.determinant()) continue;
          const box=g.boundingBox.clone().applyMatrix4(matrix);
          const obstacle={kind,id:"survey/"+sourceId+"/"+i};
          instances.push({box,part,matrix,inverse:matrix.clone().invert(),obstacle});
          counts[kind]=(counts[kind]||0)+1;
        }
      }
    });
    const tree=hierarchy(instances);
    const trunksIn=ground?.seamFan && root.VZ.fieldLandscape?.trunkSource(ground);
    function trianglesIn(bounds, includePebbles) {
      const result=[];
      for (const axis of ["x","y","z"]) {
        if (!Number.isFinite(bounds?.min?.[axis]) || !Number.isFinite(bounds?.max?.[axis]) ||
            bounds.min[axis]>bounds.max[axis]) return result;
      }
      if (tree) {
        const worldBox=tree.box.clone(), {min,max}=bounds;
        worldBox.min.set(min.x,min.z,-max.y);
        worldBox.max.set(max.x,max.z,-min.y);
        visit(tree,worldBox,instance=>{
          const {matrix,part,obstacle}=instance;
          const localBox=worldBox.clone().applyMatrix4(instance.inverse);
          visit(part.getTree(),localBox,({offset})=>{
            const points=[];
            for (let k=0;k<3;k++) {
              const p=part.vertex(offset+k).applyMatrix4(matrix);
              points.push({x:p.x,y:-p.z,z:p.y});
            }
            if (faceOverlaps(bounds,points)) result.push({points,obstacle});
          });
        });
      }
      function append(face) {
        if (faceOverlaps(bounds,face.points)) result.push(face);
      }
      if (trunksIn) trunksIn(bounds,append);
      if (includePebbles) details.pebblesIn(bounds,append);
      return result;
    }
    const legacy={version:"uch-dere-solids/1",trianglesIn:bounds=>trianglesIn(bounds,false),counts};
    return details ? {version:"uch-dere-solids/2",legacy,trianglesIn:bounds=>trianglesIn(bounds,true),counts} : legacy;
  }

  root.VZ.fieldObstacles={fromScene};
})(globalThis);
