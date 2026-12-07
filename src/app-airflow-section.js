(function (root) {
  "use strict";
  const VZ = root.VZ;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  // Intersect each polygon separately. Sorting crossings along the face also
  // permits a concave planform to produce several disjoint intervals.
  function cutMesh(mesh, y) {
    const parts = new Map();
    for (const face of mesh.faces) {
      const cuts = [];
      let a = mesh.verts[face.v[face.v.length - 1]];
      for (const i of face.v) {
        const b = mesh.verts[i];
        if ((a.y > y) !== (b.y > y)) {
          const t = (y - a.y) / (b.y - a.y);
          cuts.push({x:a.x + t * (b.x - a.x), z:a.z + t * (b.z - a.z)});
        }
        a = b;
      }
      if (cuts.length < 2) continue;
      if (cuts.length > 2) {
        const xs = cuts.map(p => p.x), zs = cuts.map(p => p.z);
        const axis = Math.max(...xs)-Math.min(...xs) >= Math.max(...zs)-Math.min(...zs) ? "x" : "z";
        cuts.sort((p,q) => p[axis]-q[axis]);
      }
      if (!parts.has(face.part)) parts.set(face.part, []);
      for (let k=1; k<cuts.length; k+=2) parts.get(face.part).push([cuts[k-1], cuts[k]]);
    }
    return [...parts.values()];
  }
  function crossings(segments, z) {
    const xs = [];
    for (const [a,b] of segments) {
      if ((a.z > z) !== (b.z > z)) xs.push(a.x + (z-a.z)*(b.x-a.x)/(b.z-a.z));
    }
    return xs.sort((a,b) => a-b);
  }
  function tickStep(minimum) {
    const exponent = 10 ** Math.floor(Math.log10(minimum));
    return exponent * [1,2,5,10].find(n => n*exponent >= minimum);
  }

  function create({model, mesh, solution, station, width, height, pressureGain=1, lowDetail=false}) {
    if (solution.mode !== "attached" || width <= 0 || height <= 0) return null;
    const side = station < 0 ? "left" : "right";
    const lower = VZ.core.wingGeometry(model);
    const upper = model.upperWing?.installed ? VZ.core.upperWingGeometry(model) : null;
    const reach = Math.max(lower[side].reach, upper?.[side].reach || 0);
    const y = clamp(station,-100,100) * reach / 100;
    // Approach a tip from its physical interior to retain the coplanar end cap.
    const cutY = Math.abs(station) >= 100 ? y*(1-1e-10) : y;
    const profiles = cutMesh(mesh, cutY);
    const vertices = profiles.flat(2);
    const xs = vertices.map(p => p.x), zs = vertices.map(p => p.z);
    const minX = xs.length ? Math.min(...xs) : lower.rootLE.x;
    const maxX = xs.length ? Math.max(...xs) : lower.rootTE.x;
    const minZ = zs.length ? Math.min(...zs) : model.wing.mountZ || 0;
    const maxZ = zs.length ? Math.max(...zs) : minZ;
    const chord = Math.max(maxX-minX, model.fuselage.length*.045, .001);
    const left = width < 500 ? 40 : 54, right = width-12;
    const top = Math.min(30, height*.14), bottom = height-33;
    const plotWidth = Math.max(1,right-left), plotHeight = Math.max(1,bottom-top);
    const scale = Math.min(plotWidth/(1.65*chord), plotHeight/(maxZ-minZ+.32*chord));
    const xCenter = (minX+maxX)/2+.04*chord, zCenter = (minZ+maxZ)/2;
    const xmin = xCenter-plotWidth/(2*scale), zmax = zCenter+plotHeight/(2*scale);
    const sx = x => left+(x-xmin)*scale, sy = z => top+(zmax-z)*scale;
    const wx = px => xmin+(px-left)/scale, wz = py => zmax-(py-top)/scale;
    const onPlot = (px,py) => px>=left && px<=right && py>=top && py<=bottom;
    function inModel(x,z) {
      if (solution.inside(x,y,z)) return true;
      if (x<minX || x>maxX || z<minZ || z>maxZ) return false;
      return profiles.some(segments => {
        const xs = crossings(segments,z);
        for (let i=1;i<xs.length;i+=2) if (x>=xs[i-1] && x<=xs[i]) return true;
        return false;
      });
    }
    function probe(px,py) {
      if (!onPlot(px,py)) return null;
      const x=wx(px), z=wz(py);
      if (inModel(x,z)) return null;
      const {ratio}=solution.velocityAt(x,y,z);
      return {x,y,z,ratio,cp:1-ratio**2};
    }
    function point(world) {
      if (!world || Math.abs(world.y-y)>1e-8 || !Number.isFinite(world.y)) return null;
      const x=sx(world.x), py=sy(world.z);
      return onPlot(x,py) ? {x,y:py} : null;
    }
    let texture;
    function heatmap(ctx) {
      if (texture) return texture;
      texture=ctx.canvas.ownerDocument.createElement("canvas");
      texture.width=Math.ceil(Math.min(lowDetail?100:180,plotWidth/3));
      texture.height=Math.max(1,Math.ceil(Math.min(lowDetail?75:125,texture.width*plotHeight/plotWidth)));
      const g=texture.getContext("2d"), pixels=g.createImageData(texture.width,texture.height);
      for (let j=0;j<texture.height;j++) for (let i=0;i<texture.width;i++) {
        const x=wx(left+(i+.5)*plotWidth/texture.width), z=wz(top+(j+.5)*plotHeight/texture.height);
        const ratio=solution.inside(x,y,z) ? null : solution.velocityAt(x,y,z).ratio;
        const color=ratio===null ? 0x263842 : parseInt(VZ.airflowMap.scale((1-ratio**2)*pressureGain).slice(1),16);
        const off=4*(j*texture.width+i);
        pixels.data[off]=color>>16; pixels.data[off+1]=(color>>8)&255;
        pixels.data[off+2]=color&255; pixels.data[off+3]=255;
      }
      g.putImageData(pixels,0,0);
      return texture;
    }
    function drawSolids(ctx) {
      ctx.fillStyle="#263842"; ctx.strokeStyle="#e7f1eb"; ctx.lineWidth=1.4;
      for (const segments of profiles) {
        for (let row=Math.max(top,Math.floor(sy(maxZ)));row<Math.min(bottom,sy(minZ)+1);row++) {
          const xs=crossings(segments,wz(row+.5));
          for (let i=1;i<xs.length;i+=2) ctx.fillRect(sx(xs[i-1]),row,(xs[i]-xs[i-1])*scale,1);
        }
        ctx.beginPath();
        for (const [a,b] of segments) { ctx.moveTo(sx(a.x),sy(a.z)); ctx.lineTo(sx(b.x),sy(b.z)); }
        ctx.stroke();
      }
    }
    function axes(ctx) {
      const step=tickStep((width<500?56:80)/scale);
      const digits=Math.max(0,-Math.floor(Math.log10(step)+1e-8));
      const tick=n=>(n*step).toFixed(digits).replace(".",",");
      ctx.font='11px ui-monospace, monospace'; ctx.fillStyle="#33484c"; ctx.lineWidth=1;
      ctx.strokeStyle="rgba(26,54,60,.15)"; ctx.beginPath();
      ctx.textAlign="center";
      for (let i=Math.ceil(xmin/step);sx(i*step)<right-35;i++) {
        const x=sx(i*step);
        ctx.moveTo(x,top); ctx.lineTo(x,bottom+4); ctx.fillText(tick(i),x,bottom+16);
      }
      ctx.textAlign="right";
      for (let i=Math.ceil(wz(bottom)/step);sy(i*step)>top+10;i++) {
        const py=sy(i*step);
        ctx.moveTo(left-4,py); ctx.lineTo(right,py); ctx.fillText(tick(i),left-6,py+4);
      }
      ctx.stroke(); ctx.fillText("X, м",right,height-8); ctx.fillText("Z, м",left-5,top+3);
      ctx.strokeStyle="#667a77"; ctx.strokeRect(left,top,plotWidth,plotHeight);
    }

    // Short paths integrated in X/Z at fixed Y show the local projection of
    // the 3D field. Equal integration intervals make marker speed meaningful.
    const tracks=[];
    const cols=Math.max(2,Math.round(plotWidth/(lowDetail?100:85)));
    const rows=Math.max(2,Math.round(plotHeight/(lowDetail?85:68)));
    const dt=Math.min(plotWidth/cols*.58,44)/(8*scale);
    for (let j=0;j<rows;j++) for (let i=0;i<cols;i++) {
      let x=wx(left+(i+.17+.12*(j%2))*plotWidth/cols), z=wz(top+(j+.5)*plotHeight/rows);
      const path=[];
      for (let k=0;k<=8;k++) {
        if (!onPlot(sx(x),sy(z)) || inModel(x,z)) break;
        path.push([sx(x),sy(z)]);
        const a=solution.velocityAt(x,y,z), mx=x+.5*dt*a.x, mz=z+.5*dt*a.z;
        if (inModel(mx,mz)) break;
        const b=solution.velocityAt(mx,y,mz); x+=dt*b.x; z+=dt*b.z;
      }
      if (path.length>=4) tracks.push({path, phase:((i*.618+j*.382)%1)});
    }
    function drawMotion(ctx,distance) {
      ctx.save(); ctx.fillStyle="#152c37"; ctx.beginPath();
      for (const {path,phase} of tracks) {
        const t=(distance/dt+phase*(path.length-1))%(path.length-1);
        const k=Math.floor(t), f=t-k, a=path[k], b=path[k+1];
        const x=a[0]+f*(b[0]-a[0]), py=a[1]+f*(b[1]-a[1]);
        ctx.moveTo(x+2.2,py); ctx.arc(x,py,2.2,0,Math.PI*2);
      }
      ctx.fill(); ctx.restore();
    }
    function draw(ctx) {
      ctx.save(); ctx.fillStyle="#f1f4ef"; ctx.fillRect(0,0,width,height);
      ctx.imageSmoothingEnabled=true; ctx.drawImage(heatmap(ctx),left,top,plotWidth,plotHeight);
      axes(ctx);
      ctx.strokeStyle="rgba(25,54,60,.52)"; ctx.lineWidth=1.15; ctx.beginPath();
      for (const {path} of tracks) {
        ctx.moveTo(...path[0]); for (const p of path.slice(1)) ctx.lineTo(...p);
        const a=path[path.length-2], b=path[path.length-1], angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
        for (const tilt of [-.56,.56]) {
          ctx.moveTo(...b); ctx.lineTo(b[0]-4*Math.cos(angle+tilt),b[1]-4*Math.sin(angle+tilt));
        }
      }
      ctx.stroke(); drawSolids(ctx); ctx.restore();
    }
    return {y,draw,drawMotion,point,probe};
  }
  VZ.airflowSection={create};
})(globalThis);
