(function (root) {
  "use strict";
  const VZ = root.VZ;
  function localPlane(mesh,axis,position,part) {
    const [u,v]=["x","y","z"].filter(key=>key!==axis);
    const segments = [];
    const seen = new Set();
    for (const face of mesh.faces) {
      if (part!==undefined && face.part!==part) continue;
      const hits = [];
      for (let i=0;i<face.v.length;i++) {
        const a = mesh.verts[face.v[i]], b = mesh.verts[face.v[(i+1)%face.v.length]];
        if ((a[axis] <= position) === (b[axis] <= position)) continue;
        const t = (position-a[axis])/(b[axis]-a[axis]);
        hits.push([a[u]+t*(b[u]-a[u]),a[v]+t*(b[v]-a[v])]);
      }
      if (hits.length > 2) {
        const span = k => Math.max(...hits.map(p=>p[k])) - Math.min(...hits.map(p=>p[k]));
        const k = span(0) >= span(1) ? 0 : 1;
        hits.sort((a,b)=>a[k]-b[k]);
      }
      for (let i=1;i<hits.length;i+=2) {
        const ends=[hits[i-1],hits[i]], keys=ends.map(p=>p.map(n=>n.toFixed(8)).join(","));
        const key=keys.sort().join(" ");
        if (keys[0]!==keys[1] && !seen.has(key)) { segments.push(ends);seen.add(key); }
      }
    }
    return segments;
  }
  function intersect(mesh,part,axis,position){
    return localPlane(mesh,axis,position,part).map(segment=>segment.map(([u,z])=>[1000*u,-1000*z]));
  }
  const toleranceM = 1e-9;
  const pointKey = coordinates => coordinates.map(n => Math.round(n / toleranceM)).join(",");
  const edgeKey = (a,b) => a < b ? a+"|"+b : b+"|"+a;
  function append(map,key,value) {
    if (!map.has(key)) map.set(key,[]);
    map.get(key).push(value);
  }

  function meshShells({verts,faces}) {
    // Preserve indexed shells even where two independent solids share a wall.
    // Weld remaining seams for tessellations with duplicated facet vertices.
    const indexed = new Map(), seams = new Map();
    const neighbours = faces.map(()=>[]), open = new Set();
    const keys = verts.map(p=>pointKey([p.x,p.y,p.z]));
    faces.forEach(({v},face)=>{
      v.forEach((a,i)=>{
        const b = v[(i+1)%v.length];
        if (keys[a] !== keys[b]) append(indexed,edgeKey(a,b),{face,a,b});
      });
    });
    function join(a,b) {
      neighbours[a.face].push(b.face);
      neighbours[b.face].push(a.face);
    }
    for (const edges of indexed.values()) {
      if (edges.length === 2) join(...edges);
      else for (const edge of edges) append(seams,edgeKey(keys[edge.a],keys[edge.b]),edge);
    }
    for (const edges of seams.values()) {
      if (edges.length === 2) join(...edges);
      else for (const edge of edges) open.add(edge.face);
    }
    const shells = [], visited = new Set();
    for (let i=0;i<faces.length;i++) {
      if (visited.has(i)) continue;
      const pending = [i], polygons = [];
      let minX=Infinity,maxX=-Infinity,closed=true;
      visited.add(i);
      while (pending.length) {
        const j=pending.pop(), polygon=faces[j].v.map(v=>verts[v]);
        polygons.push(polygon);
        for (const p of polygon) { minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x); }
        if (open.has(j)) closed=false;
        for (const k of neighbours[j]) if (!visited.has(k)) {visited.add(k);pending.push(k);}
      }
      shells.push({polygons,minX,maxX,closed});
    }
    return shells;
  }

  function closedLoops(segments) {
    const graph=new Map(),points=new Map();
    for (const [a,b] of segments) {
      const ka=pointKey(a),kb=pointKey(b);
      append(graph,ka,kb);append(graph,kb,ka);
      points.set(ka,a);points.set(kb,b);
    }
    // Branches and open chains cannot define unambiguous material.
    for (const links of graph.values()) if (links.length!==2) return [];
    const loops=[],visited=new Set();
    for (const start of graph.keys()) {
      if (visited.has(start)) continue;
      const loop=[];
      let current=start,previous;
      do {
        loop.push(points.get(current));visited.add(current);
        const [a,b]=graph.get(current);
        [previous,current]=[current,a===previous?b:a];
      } while (current!==start);
      const area2=loop.reduce((sum,[y,z],i)=>{
        const next=loop[(i+1)%loop.length];
        return sum+y*next[1]-z*next[0];
      },0);
      if (Math.abs(area2)>toleranceM*toleranceM) loops.push(loop);
    }
    return loops;
  }

  function sectionGroup(shell,xM) {
    if (xM<shell.minX-toleranceM || xM>shell.maxX+toleranceM) return null;
    const boundary=new Map(),coplanar=new Map();
    const yz=p=>[p.y,p.z];
    function add(a,b,onPlane=false) {
      const ka=pointKey(a),kb=pointKey(b);
      if (ka===kb) return;
      const key=edgeKey(ka,kb);
      if (!onPlane) boundary.set(key,[a,b]);
      else if (!coplanar.delete(key)) coplanar.set(key,[a,b]);
    }
    for (const polygon of shell.polygons) {
      const offsets=polygon.map(p=>Math.abs(p.x-xM)<=toleranceM?0:p.x-xM);
      if (offsets.every(d=>d>0) || offsets.every(d=>d<0)) continue;
      const flat=offsets.every(d=>d===0),hits=[];
      for (let i=0;i<polygon.length;i++) {
        const j=(i+1)%polygon.length,a=polygon[i],b=polygon[j],da=offsets[i],db=offsets[j];
        if (da===0 && db===0) add(yz(a),yz(b),flat);
        if ((da>0)!==(db>0)) {
          const t=da/(da-db);
          hits.push([a.y+t*(b.y-a.y),a.z+t*(b.z-a.z)]);
        }
      }
      if (!hits.length) continue;
      if (hits.length>2) {
        const span=k=>Math.max(...hits.map(p=>p[k]))-Math.min(...hits.map(p=>p[k]));
        const k=span(0)>=span(1)?0:1;
        hits.sort((a,b)=>a[k]-b[k]);
      }
      for (let i=1;i<hits.length;i+=2) add(hits[i-1],hits[i]);
    }
    for (const [key,edge] of coplanar) boundary.set(key,edge);
    if (!boundary.size) return null;
    const segments=[...boundary.values()];
    const loops=shell.closed && shell.maxX-shell.minX>toleranceM ? closedLoops(segments) : [];
    return {loops,segments};
  }

  function prepareAssembly(model) {
    const physicalFuselage = VZ.core.hasFuselage(model);
    const meshBounds = physicalFuselage ? null : VZ.render3d.meshBounds(VZ.render3d.buildMesh(model, { lite: true }));
    const halfX = (meshBounds?.size?.x || 0) / 2;
    const minXM = physicalFuselage ? 0 : meshBounds.c.x - halfX;
    const maxXM = physicalFuselage ? model.fuselage.length : meshBounds.c.x + halfX;
    const entries=[],choices=[];
    function install(id,name,color,mesh) {
      const shells=meshShells(mesh);
      entries.push({id,name,color,shells});
      // An individual shell spans continuous X even for a disconnected part.
      // Prefer the widest reachable shell to avoid selecting an air gap.
      const ranges=shells.map(s=>[Math.max(minXM,s.minX),Math.min(maxXM,s.maxX)])
        .filter(([a,b])=>a<=b).sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]));
      for (const [a,b] of ranges) {
        const xM=(a+b)/2;
        if (shells.some(s=>sectionGroup(s,xM))) {choices.push({id,name,xM});break;}
      }
    }
    for (const p of model.parts?.length?VZ.partGeometry.resolvedParts(model):[]) {
      install(p.id,p.name,p.color,VZ.partGeometry.mesh(p));
    }
    if (model.attachment) {
      const a=model.attachment;
      let id="attachment";
      while (entries.some(p=>p.id===id)) id="_"+id;
      install(id,a.name||"Импортированная деталь","#ab7045",{
        verts:a.vertices.map(p=>({...p,x:p.x+a.x})),faces:a.faces.map(v=>({v}))
      });
    }
    return {model,minXM,maxXM,choices,entries};
  }

  function sectionBounds(points) {
    const bounds={minY:Infinity,maxY:-Infinity,minZ:Infinity,maxZ:-Infinity};
    for (const [y,z] of points) {
      bounds.minY=Math.min(bounds.minY,y);bounds.maxY=Math.max(bounds.maxY,y);
      bounds.minZ=Math.min(bounds.minZ,z);bounds.maxZ=Math.max(bounds.maxZ,z);
    }
    return points.length ? bounds : {minY:0,maxY:0,minZ:0,maxZ:0};
  }

  function assemblyAtX(prepared,stationM) {
    const xM=Math.max(prepared.minXM,Math.min(prepared.maxXM,Number.isFinite(stationM)?stationM:0));
    const hull=(VZ.render3d.fuselageRingsBetween(prepared.model,xM,xM)[0] || []).map(p=>[p.y,p.z]);
    const parts=[],extrema=[...hull];
    for (const {id,name,color,shells} of prepared.entries) {
      const groups=shells.map(s=>sectionGroup(s,xM)).filter(Boolean);
      if (!groups.length) continue;
      const bounds=sectionBounds(groups.flatMap(g=>g.segments.flat()));
      extrema.push([bounds.minY,bounds.minZ],[bounds.maxY,bounds.maxZ]);
      parts.push({id,name,color,groups,bounds,widthM:bounds.maxY-bounds.minY,heightM:bounds.maxZ-bounds.minZ});
    }
    return {xM,hull,parts,bounds:sectionBounds(extrema)};
  }

  function partSections(model, mesh) {
    const names = {
      fuse: "Шпангоут корпуса", wingL: "Нервюра левой консоли", wingR: "Нервюра правой консоли",
      upperWingL: "Нервюра верхней левой консоли", upperWingR: "Нервюра верхней правой консоли",
      htail: "Стабилизатор", vtail: "Киль", prop: "Мотор и винт",
      gear: "Шасси", attachment: model.attachment?.name || "Импортированная деталь"
    };
    const records = new Map(Object.entries(names).map(([id,name]) => [id,{ id, name, faceId:id }]));
    for (const own of model.parts || []) records.set("custom-"+own.id,{id: own.id, name: own.name, faceId:"custom-"+own.id});
    const faces = new Map();
    for (const face of mesh.faces) {
      if (!records.has(face.part)) continue;
      if (!faces.has(face.part)) faces.set(face.part, []);
      faces.get(face.part).push(face);
    }
    return [...records.values()].filter(choice => faces.has(choice.faceId)).map(choice => {
      const ids = new Set(faces.get(choice.faceId).flatMap(face => face.v));
      const axis = /^(wing|upperWing)[LR]$/.test(choice.id) ? "y" : "x";
      let min = Infinity, max = -Infinity;
      for (const i of ids) {
        min = Math.min(min, mesh.verts[i][axis]);
        max = Math.max(max, mesh.verts[i][axis]);
      }
      const left = axis === "y" && choice.id.endsWith("L");
      return { ...choice, axis, start:left ? max : min, end:left ? min : max };
    });
  }

  function partSection(model, mesh, choice, fraction) {
    const position = choice.start + (choice.end - choice.start) * fraction;
    const segments = intersect(mesh, choice.faceId, choice.axis, position);
    if (!segments.length) return { position, svg: "" };
    const extents = axis => segments.flat().reduce(([min,max], point) => [Math.min(min,point[axis]), Math.max(max,point[axis])],[Infinity,-Infinity]);
    const [x0,x1] = extents(0), [y0,y1] = extents(1), width = Math.max(144,x1-x0+10), height = y1-y0+41;
    const point = p => (p[0]-x0+5).toFixed(3)+" "+(p[1]-y0+21).toFixed(3);
    const esc = value => String(value || "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
    const number = VZ.fabrication?.numberOf(model, choice.id);
    const revision = VZ.fabrication?.revisionOf(model) || "";
    const heading = (number ? "№" + number + " · " : "") + choice.name;
    const titleLines = heading.match(/.{1,55}/gu);
    const lines = titleLines.map((text,i)=>'<text x="5" y="' + (5+i*4) + '" font-size="3.2">' + esc(text) + '</text>').join("");
    const signed = Number((position*1000).toFixed(3));
    const d = segments.map(s=>"M "+point(s[0])+" L "+point(s[1])).join(" ");
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'mm" height="'+height+'mm" viewBox="0 0 '+width+' '+height+
      '" data-part-id="' + esc(choice.id) + '" data-part-number="' + esc(number) + '" data-revision="' + esc(revision) +
      '" data-station-mm="' + signed + '"><title>' + esc(heading) + '</title><g font-family="sans-serif" fill="#17212b">' +
      lines + '<text x="5" y="15" font-size="3">Сечение ' + choice.axis.toUpperCase() + ' = ' + signed + ' мм · ред. ' +
      esc(revision.slice(0,8)) + ' · 1:1</text></g><path data-section-contour="true" d="'+d+'" fill="none" stroke="#17212b" stroke-width=".3"/>' +
      '<path d="M 5 '+(height-9)+' h 100" fill="none" stroke="#17212b" stroke-width=".35"/>' +
      '<text x="5" y="'+(height-4)+'" font-family="sans-serif" font-size="3" fill="#17212b">Контроль 100 мм · печать 100%</text></svg>';
    return { position, svg, segments };
  }

  function init() {
    const part = document.getElementById("dr-part"), station = document.getElementById("dr-station");
    if (!part || !station) return;
    const preview = document.getElementById("dr-cross"), download = document.getElementById("dr-cross-save");
    function draw() {
      const model = VZ.ui.State.model, mesh = VZ.render3d.buildMesh(model);
      const entries = partSections(model, mesh);
      const previous = part.value;
      const missing = (previous && !entries.some(row => row.faceId === previous)) || (!previous && part.dataset.selectAgain);
      const options = entries.map(row => {
        const n = VZ.fabrication?.numberOf(model, row.id);
        return new Option((n ? "№"+n+" · " : "") + row.name, row.faceId);
      });
      if (missing) {
        part.dataset.selectAgain = "1";
        part.replaceChildren(new Option("Выберите другое сечение", ""), ...options);
        part.value = "";
        document.getElementById("dr-position").textContent = "";
        preview.textContent = "Ранее выбранной детали больше нет. Выберите деталь из текущей редакции.";
        download.disabled = true;
        return null;
      }
      delete part.dataset.selectAgain;
      part.replaceChildren(...options);
      const choice = entries.find(row => row.faceId===previous) || entries[0];
      if (choice) part.value = choice.faceId;
      const result = choice && partSection(model, mesh, choice, Number(station.value)/100);
      download.disabled = !result?.svg;
      document.getElementById("dr-position").textContent = result
        ? station.value + "% · " + choice.axis.toUpperCase() + " " + Math.round(result.position*1000) + " мм" : "";
      if (!result?.svg) {
        preview.textContent = "Выбранное сечение не пересекает деталь.";
        return null;
      }
      preview.innerHTML = result.svg;
      return { svg:result.svg, id:choice.id, revision:VZ.fabrication?.revisionOf(model) || "" };
    }
    document.getElementById("dr-sections").ontoggle = e => { if(e.currentTarget.open) draw(); };
    part.onchange = draw;
    station.oninput = draw;
    download.onclick = () => {
      const output = draw();
      if (!output) return;
      const url = URL.createObjectURL(new Blob([output.svg],{type:"image/svg+xml"}));
      const link = document.createElement("a");
      link.href = url;
      link.download = "vzlet-" + output.id + "-" + (output.revision ? output.revision + "-" : "") + station.value + "pct.svg";
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),2000);
    };
    VZ.drawing.refreshSection = () => { if(document.getElementById("dr-sections").open) draw(); };
  }
  VZ.sections = { intersect, localPlane, prepareAssembly, assemblyAtX, partSections, partSection };
  if (typeof document!=="undefined") document.addEventListener("DOMContentLoaded",init);
})(globalThis);
