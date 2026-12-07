(function (root) {
  "use strict";

  const VZ = root.VZ;
  const views = {
    orbit: [.85, .55], top: [0, Math.PI / 2],
    side: [Math.PI / 2, 0], front: [0, 0], rear: [Math.PI, 0]
  };
  const stops = [[48,93,180], [31,168,197], [147,200,91], [236,168,55], [222,72,43]];
  const palette = Array.from({length: 41}, (_,index) => {
    const interval = Math.min(3, Math.floor(index/10)), f = index/10-interval;
    return "rgb("+stops[interval].map((c,k)=>Math.round(c+(stops[interval+1][k]-c)*f)).join(",")+")";
  });
  // Fixed across projects so two runs at different angles remain comparable.
  const colorIndex = (ratio,s) => Math.max(0,Math.min(40,Math.round(20+(ratio-1)*20/s.speedWidth)));
  const clamp = (value,min,max) => Math.max(min,Math.min(max,value));
  let scene = null;

  function makeCanvas() {return document.createElement("canvas");}
  const isAnsys=display=>display==="ansys";
  const isNeon=display=>display==="neon";
  const isParticles=display=>display==="particles";
  const isHalftoneTheme=()=>typeof document!=="undefined"&&document.documentElement?.dataset?.theme==="halftone";
  const showsSmoke=display=>display==="smoke"||display==="combined"||isParticles(display)||isAnsys(display)||isNeon(display);
  const showsPressure=display=>display==="surface"||display==="combined"||isAnsys(display)||isNeon(display);
  const isCfdMain=display=>display==="cfd";
  const isCfdSide=s=>s.settings?.display==="combined"&&s.settings?.sectionMode==="cfd";

  function canAnimate(s) {
    const display=s.settings.display;
    if (isCfdMain(display)) {
      return !s.settings.paused && !document.hidden && s.settings.speed>0 && s.canvas.isConnected && !!s.lbm;
    }
    const motion=(s.mainVisible&&(display==="slice"?s.section?.drawMotion:showsSmoke(display)&&s.timed.length))||
      (s.sideVisible&&s.side&&(isCfdSide(s)?!!s.sideLbm:!!s.section));
    return !s.settings.paused && !document.hidden && motion &&
      (s.settings.particleStyle!=="lines" || isCfdSide(s)) && s.settings.speed>0 && s.canvas.isConnected;
  }
  function schedule(s) {
    if(s.frame||(!s.cameraDirty&&!canAnimate(s)))return;
    s.frame=requestAnimationFrame(now=>{
      s.frame=0;
      if(scene!==s)return;
      const cameraDirty=s.cameraDirty;s.cameraDirty=false;
      if(cameraDirty)buildFrame(s);
      if(!canAnimate(s)){s.previousFrame=0;if(cameraDirty)compose(s);return;}
      const interval=s.settings.lowDetail?1000/24:isCfdMain(s.settings.display)?1000/60:1000/45;
      if(!s.previousFrame||now-s.previousFrame>=interval-1){
        if(s.previousFrame)s.elapsed+=Math.min(.12,(now-s.previousFrame)/1000)*s.settings.rate*s.settings.timeScale;
        s.previousFrame=now;compose(s);
      }else if(cameraDirty)compose(s);
      schedule(s);
    });
  }
  function movement(s) {
    cancelAnimationFrame(s.frame);s.frame=0;s.previousFrame=0;schedule(s);
  }

  // Rasterize the aircraft's inverse depth once per camera pose. Even concave
  // planforms are filled by the odd-even scan rule used by the shared renderer.
  function surfaceDepth(mesh,projected,W,H,lowDetail){
    const scale=Math.min(lowDetail?.36:.68,820/W,440/H);
    const width=Math.ceil(W*scale),height=Math.ceil(H*scale);
    const data=new Float32Array(width*height);
    const points=projected.map(p=>p&&({x:p.x*scale,y:p.y*scale,q:1/p.d}));
    for(const face of mesh.faces){
      const poly=face.v.map(i=>points[i]);
      if(poly.some(p=>!p))continue;
      let start=height,end=-1;
      for(const p of poly){start=Math.min(start,p.y);end=Math.max(end,p.y);}
      const from=Math.max(0,Math.ceil(start-.5)),to=Math.min(height-1,Math.floor(end-.5));
      for(let y=from;y<=to;y++){
        const row=y+.5,hits=[];
        let a=poly[poly.length-1];
        for(const b of poly){
          if((a.y>row)!==(b.y>row)){
            const f=(row-a.y)/(b.y-a.y);
            hits.push({x:a.x+f*(b.x-a.x),q:a.q+f*(b.q-a.q)});
          }
          a=b;
        }
        hits.sort((l,r)=>l.x-r.x);
        for(let h=1;h<hits.length;h+=2){
          const left=hits[h-1],right=hits[h],step=(right.q-left.q)/(right.x-left.x||1);
          const lo=Math.max(0,Math.ceil(left.x-.5)),hi=Math.min(width-1,Math.floor(right.x-.5));
          let idx=y*width+lo,q=left.q+(lo+.5-left.x)*step;
          for(let x=lo;x<=hi;x++,idx++,q+=step)if(q>data[idx])data[idx]=q;
        }
      }
    }
    return (x,y,q)=>{
      const i=Math.floor(x*scale),j=Math.floor(y*scale);
      return i>=0&&j>=0&&i<width&&j<height&&q>=data[j*width+i]*.9995;
    };
  }
  function timedLines(lines){
    return lines.filter(line=>line.length>1).map((line,index)=>{
      const times=new Float64Array(line.length);
      for(let i=1;i<line.length;i++){
        const a=line[i-1],b=line[i];
        const length=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
        times[i]=times[i-1]+length/Math.max(.005,(a.ratio+b.ratio)*.5);
      }
      // A stable seed decorrelates neighbouring streamlines without perturbing their paths.
      let seed=Math.imul(index+71,0x9e3779b1);seed=Math.imul(seed^(seed>>>16),0x85ebca6b);
      return {line,times,duration:times[times.length-1],phase:(seed>>>0)/4294967296};
    }).filter(l=>l.duration>1e-7);
  }
  function drawBackdrop(ctx,W,H,mapped,display){
    if(isAnsys(display)){
      const wash=ctx.createLinearGradient(0,0,0,H);
      wash.addColorStop(0,"#fbfcfe");wash.addColorStop(1,"#eef2f7");
      ctx.fillStyle=wash;ctx.fillRect(0,0,W,H);
      ctx.fillStyle="rgba(30, 41, 59, 0.10)";
      for(let y=18;y<H;y+=24)for(let x=18;x<W;x+=24)ctx.fillRect(x,y,1.1,1.1);
      return;
    }
    if(isNeon(display)){
      const wash=ctx.createRadialGradient(W*.48,H*.46,H*.04,W*.5,H*.5,Math.max(W*.72,H*.85));
      wash.addColorStop(0,"#09131f");wash.addColorStop(.55,"#040811");wash.addColorStop(1,"#020308");
      ctx.fillStyle=wash;ctx.fillRect(0,0,W,H);
      return;
    }
    if(isParticles(display)||(isHalftoneTheme()&&!mapped)){
      const wash=ctx.createRadialGradient(W*.48,H*.44,H*.04,W*.5,H*.48,Math.max(W*.76,H*.9));
      wash.addColorStop(0,"#12161d");wash.addColorStop(.55,"#07090d");wash.addColorStop(1,"#030406");
      ctx.fillStyle=wash;ctx.fillRect(0,0,W,H);
      ctx.fillStyle="rgba(241,245,249,.09)";
      for(let y=16;y<H;y+=22)for(let x=16;x<W;x+=22)ctx.fillRect(x,y,1,1);
      return;
    }
    if(mapped){
      const wash=ctx.createLinearGradient(0,0,W*.3,H);wash.addColorStop(0,"#495b61");wash.addColorStop(1,"#293b43");
      ctx.fillStyle=wash;ctx.fillRect(0,0,W,H);
      ctx.fillStyle="rgba(209,225,225,.2)";
      for(let y=18;y<H;y+=24)for(let x=18;x<W;x+=24)ctx.fillRect(x,y,1,1);
      return;
    }
    const wash=ctx.createRadialGradient(W*.46,H*.39,H*.06,W*.48,H*.45,Math.max(W*.69,H*.85));
    wash.addColorStop(0,"#27383f");wash.addColorStop(.65,"#19272d");wash.addColorStop(1,"#101a20");
    ctx.fillStyle=wash;ctx.fillRect(0,0,W,H);
    ctx.fillStyle="rgba(200,225,230,.13)";
    for(let y=14;y<H;y+=28)for(let x=13;x<W;x+=28)ctx.fillRect(x,y,1,1);
  }
  // A projected test section locates the aircraft in a wind tunnel. Its cage
  // is a visual reference volume; the calculated velocity and pressure stay
  // entirely in airflowVolume/airflowMap, never in this drawing code.
  function drawTestSection(ctx,s){
    const R=VZ.render3d,b=R.meshBounds(s.mesh),c=b.c;
    const dx=Math.max(b.size.x*.72,b.r*.68),dy=Math.max(b.size.y*.66,b.r*.62);
    const dz=Math.max(b.size.z*.85,b.r*.54);
    const x0=c.x-dx,x1=c.x+dx,y0=c.y-dy,y1=c.y+dy,z0=c.z-dz,z1=c.z+dz;
    const world=[
      {x:x0,y:y0,z:z0},{x:x0,y:y1,z:z0},
      {x:x1,y:y0,z:z0},{x:x1,y:y1,z:z0},
      {x:x0,y:y0,z:z1},{x:x0,y:y1,z:z1},
      {x:x1,y:y0,z:z1},{x:x1,y:y1,z:z1}
    ];
    const screen=world.map(p=>R.project(s.cam,p,s.w,s.h));
    if(screen.some(p=>!p))return;
    const path=indices=>{
      ctx.beginPath();indices.forEach((i,k)=>k?ctx.lineTo(screen[i].x,screen[i].y):ctx.moveTo(screen[i].x,screen[i].y));ctx.closePath();
    };
    const monoCage=isParticles(s.settings.display)||isHalftoneTheme();
    ctx.save();
    if(!monoCage){
      path([0,1,3,2]);ctx.fillStyle='rgba(42,91,103,.18)';ctx.fill();
      path([0,2,6,4]);ctx.fillStyle='rgba(52,101,112,.09)';ctx.fill();
    }
    const line=(a,b,alpha,width)=>{
      ctx.strokeStyle=monoCage?`rgba(226,232,240,${alpha*.55})`:`rgba(133,195,207,${alpha})`;
      ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    };
    if(!s.settings.lowDetail)for(let n=1;n<6;n++){
      const t=n/6;
      const x=x0+(x1-x0)*t,y=y0+(y1-y0)*t;
      const cross=[R.project(s.cam,{x,y:y0,z:z0},s.w,s.h),R.project(s.cam,{x,y:y1,z:z0},s.w,s.h)];
      const along=[R.project(s.cam,{x:x0,y,z:z0},s.w,s.h),R.project(s.cam,{x:x1,y,z:z0},s.w,s.h)];
      if(cross.every(Boolean))line(...cross,.12,.65);
      if(along.every(Boolean))line(...along,.12,.65);
    }
    for(const [a,b] of [[0,2],[1,3],[4,6],[5,7]])line(screen[a],screen[b],.35,1.05);
    for(const [a,b] of [[0,1],[4,5],[2,3],[6,7],[0,4],[1,5],[2,6],[3,7]]){
      const depth=(screen[a].d+screen[b].d)*.5;
      line(screen[a],screen[b],depth < s.cam.dist ? .43 : .26,depth < s.cam.dist ? 1.25 : .9);
    }
    const gate=(x,label)=>{
      const p=R.project(s.cam,{x,y:y0,z:z1},s.w,s.h);
      if(!p||p.x<8||p.x>s.w-70||p.y<48||p.y>s.h*.36)return;
      ctx.font='600 10px "JetBrains Mono",ui-monospace,monospace';
      ctx.textAlign='left';ctx.textBaseline='bottom';
      ctx.fillStyle='#a4cbd2';ctx.fillText(label,p.x+5,p.y-5);
    };
    gate(x0,'ВХОД');gate(x1,'ВЫХОД');
    if(s.settings.display==="combined"&&s.section&&!isCfdSide(s)){
      const y=s.section.y;
      const plane=[[x0,z0],[x1,z0],[x1,z1],[x0,z1]].map(([x,z])=>R.project(s.cam,{x,y,z},s.w,s.h));
      if(plane.every(Boolean)){
        ctx.beginPath();
        plane.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();
        ctx.fillStyle="rgba(222,244,238,.08)";ctx.fill();
        ctx.setLineDash([5,4]);ctx.strokeStyle="#d9ece3";ctx.lineWidth=1.4;ctx.stroke();
      }
    }
    ctx.restore();
  }

  function ensureLbmSolver(existing, s) {
    if (!VZ.airflowLbm) return null;
    const v = s.settings;
    const aoaDeg = v.alpha * 180 / Math.PI;
    const windMs = v.speed;
    const airfoil = v.cfdAirfoil && v.cfdAirfoil !== "model"
      ? v.cfdAirfoil
      : (s.model.wing.customFoil && VZ.render3d?.spanProfile
          ? VZ.render3d.spanProfile(s.model.wing).map(([x, z]) => ({ x, z }))
          : s.model.wing.airfoil);
    const hasUpperWing = !!s.model.upperWing?.installed;
    if (!existing || existing._lowDetail !== !!v.lowDetail) {
      existing?.dispose?.();
      const solver = VZ.airflowLbm.createSolver({
        airfoil,
        aoaDeg,
        windMs,
        hasUpperWing,
        lowDetail: !!v.lowDetail
      });
      solver._lowDetail = !!v.lowDetail;
      if (windMs > 0) solver.step(v.lowDetail ? 160 : 280);
      return solver;
    }
    existing.setFlow({ airfoil, aoaDeg, windMs, hasUpperWing });
    return existing;
  }

  function updateSection(s,dpr){
    if (isCfdSide(s)) {
      s.section=null;s.sectionKey=null;s.sectionSolution=null;
      const rect = s.side?.getBoundingClientRect();
      const width = Math.round(rect?.width || 0), height = Math.round(rect?.height || 0);
      if (s.side && width >= 2 && height >= 2) {
        const bw = Math.round(width * dpr), bh = Math.round(height * dpr);
        if (s.side.width !== bw || s.side.height !== bh) { s.side.width = bw; s.side.height = bh; }
        s.sideW = width; s.sideH = height;
        s.sideLbm = ensureLbmSolver(s.sideLbm, s);
      }
      return;
    }
    const rect=s.settings.display==="slice"?{width:s.w,height:s.h}:s.side?.getBoundingClientRect();
    const width=Math.round(rect?.width||0),height=Math.round(rect?.height||0);
    if(!rect||width<2||height<2||s.solution.mode!=="attached"){
      s.section=null;s.sectionKey=null;s.sectionSolution=null;
      if(s.side)s.side.getContext("2d").clearRect(0,0,s.side.width,s.side.height);
      return;
    }
    const key=[s.settings.station,s.pressureGain,width,height,dpr].join("|");
    if(s.sectionKey===key&&s.sectionSolution===s.solution)return;
    s.sectionKey=key;s.sectionSolution=s.solution;
    const back=s.sectionBack||(s.sectionBack=makeCanvas());
    back.width=Math.round(width*dpr);back.height=Math.round(height*dpr);
    if(s.side){s.side.width=back.width;s.side.height=back.height;}
    const ctx=back.getContext("2d");ctx.setTransform(dpr,0,0,dpr,0,0);
    s.section=VZ.airflowSection.create({model:s.model,mesh:s.mesh,solution:s.solution,station:s.settings.station,
      width,height,pressureGain:s.pressureGain,lowDetail:s.settings.lowDetail});
    s.section.draw(ctx);
  }

  function buildTipVortices(s) {
    s.tipVortices = [];
    if (!showsSmoke(s.settings.display) || s.solution?.mode !== "attached") return;
    const m = s.model, U = s.solution.freestream || { x: 1, y: 0, z: 0 };
    const steady = VZ.core.steadyAero ? VZ.core.steadyAero(m, s.settings.speed, s.settings.alpha * 180 / Math.PI, s.settings.rho) : null;
    const baseCl = steady ? Math.abs(steady.cl) : 0.35;
    const L = m.fuselage.length;
    const wings = [];
    const g = VZ.core.wingGeometry(m);
    if (g.installedArea > 0) wings.push({ wing: m.wing, g, prefix: "wing" });
    if (m.upperWing?.installed) {
      const ug = VZ.core.upperWingGeometry(m);
      if (ug.installedArea > 0) wings.push({ wing: m.upperWing, g: ug, prefix: "upperWing" });
    }
    // Unit orthogonal basis perpendicular to freestream U
    const ny = { x: -U.y, y: U.x, z: 0 };
    const nyLen = Math.hypot(ny.x, ny.y) || 1;
    ny.x /= nyLen; ny.y /= nyLen;
    const nz = {
      x: U.y * ny.z - U.z * ny.y,
      y: U.z * ny.x - U.x * ny.z,
      z: U.x * ny.y - U.y * ny.x
    };
    const nzLen = Math.hypot(nz.x, nz.y, nz.z) || 1;
    nz.x /= nzLen; nz.y /= nzLen; nz.z /= nzLen;

    for (const { wing, g: wg, prefix } of wings) {
      for (const sign of [-1, 1]) {
        const side = sign < 0 ? "left" : "right";
        const panel = wg[side];
        if (!panel || panel.reach <= 0) continue;
        // Local tip circulation from vortex panels if available
        const tipPanel = s.solution.panels?.filter(p => p.surface === prefix + (sign < 0 ? "L" : "R")).at(-1);
        const circBoost = tipPanel ? clamp(Math.abs(tipPanel.circulation) / Math.max(0.05, s.settings.speed * wg.mac * 0.35), 0.35, 1.4) : 1;
        const clEff = clamp(baseCl * circBoost, 0, 1.8);
        const clNorm = clamp(clEff / 1.15, 0, 1.4);
        const tipX = wg.tipLE.x + 0.78 * wg.tipChord;
        const tipY = sign * panel.reach;
        const tipZ = (wing.mountZ || 0) + panel.reach * Math.tan(wing.dihedral || 0) - 0.52 * wg.tipChord * Math.sin((wing.incidence || 0) + (wing.twist || 0));
        const baseRadius = Math.max(0.008, wg.mac * (0.038 + 0.064 * clNorm));
        const wakeLen = Math.max(L * 0.92, wg.mac * 5.0);
        const turns = 1.4 + 2.5 * clNorm;
        const opacity = clamp(0.08 + 0.58 * clNorm, 0.05, 0.74);
        s.tipVortices.push({
          anchor: { x: tipX, y: tipY, z: tipZ },
          sign,
          U, ny, nz,
          baseRadius,
          wakeLen,
          turns,
          clNorm,
          opacity
        });
      }
    }
  }

  function drawTipVortices(ctx, s) {
    if (!s.tipVortices?.length || !s.cam) return;
    const R = VZ.render3d;
    const steps = s.settings.lowDetail ? 26 : 44;
    const phaseShift = s.elapsed * s.settings.speed * 4.2;
    ctx.save();ctx.lineCap="round";
    if(isParticles(s.settings.display)||isHalftoneTheme()){
      ctx.globalCompositeOperation="lighter";
      ctx.fillStyle="#cbd5e1";
    }
    for (const v of s.tipVortices) {
      if (v.opacity < 0.06) continue;
      for (let strand = 0; strand < 2; strand++) {
        const strandPhase = strand * Math.PI;
        let prev = null;
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const dist = u * v.wakeLen;
          const rad = v.baseRadius * (0.48 + 1.05 * Math.sqrt(u));
          const theta = v.sign * (u * v.turns * Math.PI * 2 - phaseShift * (0.75 + 0.55 * v.clNorm)) + strandPhase;
          const cosT = Math.cos(theta), sinT = Math.sin(theta);
          const wx = v.anchor.x + v.U.x * dist + rad * (cosT * v.ny.x + sinT * v.nz.x);
          const wy = v.anchor.y + v.U.y * dist + rad * (cosT * v.ny.y + sinT * v.nz.y);
          const wz = v.anchor.z + v.U.z * dist + rad * (cosT * v.ny.z + sinT * v.nz.z);
          const p = R.project(s.cam, { x: wx, y: wy, z: wz }, s.w, s.h);
          if (p && prev && s.visibleAt(p.x, p.y, 1 / p.d) && s.visibleAt(prev.x, prev.y, 1 / prev.d)) {
            const fade = Math.sin(Math.PI * Math.pow(u, 0.65)) * (1 - 0.35 * u);
            const alpha = v.opacity * clamp(fade, 0.08, 1);
            if (alpha > 0.025) {
              // Soft outer vortex mist
              ctx.strokeStyle = strand === 0 ? "rgba(104, 228, 255, 1)" : "rgba(165, 240, 255, 1)";
              ctx.globalAlpha = alpha * 0.24;
              ctx.lineWidth = (s.w < 520 ? 2.6 : 4.2) * (1 - 0.35 * u);
              ctx.beginPath();
              ctx.moveTo(prev.x, prev.y);
              ctx.lineTo(p.x, p.y);
              ctx.stroke();
              // Crisp luminous vortex filament core
              ctx.strokeStyle = strand === 0 ? "#8cf0ff" : "#e2fbff";
              ctx.globalAlpha = alpha * 0.78;
              ctx.lineWidth = (s.w < 520 ? 0.9 : 1.45) * (1 - 0.3 * u);
              ctx.beginPath();
              ctx.moveTo(prev.x, prev.y);
              ctx.lineTo(p.x, p.y);
              ctx.stroke();
            }
          }
          prev = p;
        }
      }
    }
    ctx.restore();
  }

  function drawPressureContours(ctx,s){
    const segs=s.displayContours;
    if((!segs||!segs.length)&&!s.suctionPeak)return;
    const cam=s.cam,R=VZ.render3d;
    const cy=Math.cos(cam.yaw),sy=Math.sin(cam.yaw);
    const cp=Math.cos(cam.pitch),sp=Math.sin(cam.pitch);
    const eye={
      x:cam.target.x-cy*cp*cam.dist,
      y:cam.target.y-sy*cp*cam.dist,
      z:cam.target.z+sp*cam.dist
    };
    const lift=Math.max(0.0005,(cam.bounds?.r||0.5)*0.0022);
    ctx.save();
    if(segs?.length){
      const path=new Path2D();
      for(let i=0;i<segs.length;i++){
        const seg=segs[i],n=seg.n;
        const mx=(seg.a.x+seg.b.x)*0.5,my=(seg.a.y+seg.b.y)*0.5,mz=(seg.a.z+seg.b.z)*0.5;
        if(n&&((eye.x-mx)*n.x+(eye.y-my)*n.y+(eye.z-mz)*n.z)<=0)continue;
        const nx=n?n.x*lift:0,ny=n?n.y*lift:0,nz=n?n.z*lift:0;
        const pa=R.project(cam,{x:seg.a.x+nx,y:seg.a.y+ny,z:seg.a.z+nz},s.w,s.h);
        const pb=R.project(cam,{x:seg.b.x+nx,y:seg.b.y+ny,z:seg.b.z+nz},s.w,s.h);
        if(!pa||!pb)continue;
        if(Math.max(pa.x,pb.x)<0||Math.min(pa.x,pb.x)>s.w||Math.max(pa.y,pb.y)<0||Math.min(pa.y,pb.y)>s.h)continue;
        const midX=(pa.x+pb.x)*0.5,midY=(pa.y+pb.y)*0.5,midQ=(1/pa.d+1/pb.d)*0.5;
        if(!s.visibleAt(midX,midY,midQ)&&!s.visibleAt(pa.x,pa.y,1/pa.d)&&!s.visibleAt(pb.x,pb.y,1/pb.d))continue;
        path.moveTo(pa.x,pa.y);path.lineTo(pb.x,pb.y);
      }
      ctx.strokeStyle="rgba(14, 24, 34, 0.62)";
      ctx.lineWidth=1.15;
      ctx.lineCap="round";
      ctx.lineJoin="round";
      ctx.stroke(path);
    }
    const pk=s.suctionPeak;
    if(pk&&Number.isFinite(pk.cp)){
      const facing=!pk.n||((eye.x-pk.x)*pk.n.x+(eye.y-pk.y)*pk.n.y+(eye.z-pk.z)*pk.n.z)>-0.05;
      const liftPk=lift*2;
      const pt=facing?R.project(cam,{
        x:pk.x+(pk.n?.x||0)*liftPk,
        y:pk.y+(pk.n?.y||0)*liftPk,
        z:pk.z+(pk.n?.z||0)*liftPk
      },s.w,s.h):null;
      if(pt&&pt.x>16&&pt.x<s.w-16&&pt.y>16&&pt.y<s.h-16&&s.visibleAt(pt.x,pt.y,1/pt.d)){
        const cpStr=(pk.cp<0?"−":"+")+Math.abs(pk.cp).toFixed(2);
        const label="Cp min "+cpStr;
        ctx.font='600 10.5px "JetBrains M",ui-monospace,monospace';
        const tw=ctx.measureText(label).width;
        const padX=7,boxW=tw+padX*2,boxH=20;
        const goLeft=pt.x>s.w*0.62;
        const lx=clamp(pt.x+(goLeft?-16-boxW:16),8,s.w-boxW-8);
        const ly=clamp(pt.y-26,8,s.h-boxH-8);
        const anchorX=goLeft?lx+boxW:lx,anchorY=ly+boxH*0.5;
        ctx.strokeStyle="rgba(255, 255, 255, 0.72)";
        ctx.lineWidth=2.2;
        ctx.beginPath();ctx.moveTo(pt.x,pt.y);ctx.lineTo(anchorX,anchorY);ctx.stroke();
        ctx.strokeStyle="rgba(14, 24, 34, 0.85)";
        ctx.lineWidth=1.1;
        ctx.beginPath();ctx.moveTo(pt.x,pt.y);ctx.lineTo(anchorX,anchorY);ctx.stroke();
        ctx.beginPath();ctx.arc(pt.x,pt.y,3.4,0,Math.PI*2);
        ctx.fillStyle="#16a2e0";ctx.fill();
        ctx.strokeStyle="#ffffff";ctx.lineWidth=1.6;ctx.stroke();
        ctx.fillStyle="rgba(14, 24, 34, 0.82)";
        ctx.strokeStyle="rgba(125, 211, 252, 0.58)";
        ctx.lineWidth=1;
        ctx.beginPath();
        if(ctx.roundRect)ctx.roundRect(lx,ly,boxW,boxH,4);else ctx.rect(lx,ly,boxW,boxH);
        ctx.fill();ctx.stroke();
        ctx.fillStyle="#e0f6ff";
        ctx.textAlign="left";ctx.textBaseline="middle";
        ctx.fillText(label,lx+padX,ly+boxH*0.5+0.5);
      }
    }
    ctx.restore();
  }

  function buildAnsysSplitMesh(baseMesh, mappedMesh) {
    const src = mappedMesh || baseMesh;
    const faces = src.faces.map((f) => {
      let cy = 0;
      for (const idx of f.v) cy += src.verts[idx].y;
      cy /= Math.max(1, f.v.length);
      // Левая консоль (y < -0.012) — чистая белая CAD-сетка в духе Ansys; правая часть и фюзеляж — спектр Cp
      if (cy < -0.012 && (f.group === "wing" || f.part === "wingL" || f.part === "upperWingL")) {
        return { ...f, color: "#eef2f6", ansysWire: true };
      }
      return f;
    });
    return { ...src, faces };
  }

  function drawAnsysWireHalf(ctx, s, splitMesh) {
    const R = VZ.render3d;
    const pts = splitMesh.verts.map((v) => R.project(s.cam, v, s.w, s.h));
    ctx.save();
    ctx.strokeStyle = "rgba(30, 41, 59, 0.56)";
    ctx.lineWidth = 0.78;
    ctx.lineJoin = "round";
    ctx.beginPath();
    for (const f of splitMesh.faces) {
      if (!f.ansysWire) continue;
      const poly = f.v.map((i) => pts[i]);
      if (poly.some((p) => !p)) continue;
      const midX = poly.reduce((a, p) => a + p.x, 0) / poly.length;
      const midY = poly.reduce((a, p) => a + p.y, 0) / poly.length;
      const midQ = poly.reduce((a, p) => a + 1 / p.d, 0) / poly.length;
      if (!s.visibleAt(midX, midY, midQ * 0.996)) continue;
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let k = 1; k < poly.length; k++) ctx.lineTo(poly[k].x, poly[k].y);
      ctx.closePath();
      // Диагональ триангуляции для точного вида расчётной конечно-элементной сетки Ansys
      if (poly.length === 4) {
        ctx.moveTo(poly[0].x, poly[0].y);
        ctx.lineTo(poly[2].x, poly[2].y);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawAnsysRibbons(ctx, s, phaseOffset = 0) {
    if (!s.paths?.length) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let idx = 0; idx < s.paths.length; idx++) {
      const { line, screen } = s.paths[idx];
      if (!line?.length) continue;
      // В режиме Ansys концентрируем плотные синие ленты над правой половиной крыла и центропланом (как на референсе)
      const meanY = line.reduce((acc, p) => acc + p.y, 0) / line.length;
      if (meanY < -0.025) continue;
      for (let i = 1; i < screen.length; i++) {
        const a = screen[i - 1], b = screen[i];
        if (!a || !b) continue;
        const midX = (a.x + b.x) * 0.5, midY = (a.y + b.y) * 0.5, midQ = (0.5 / a.d) + (0.5 / b.d);
        if (!s.visibleAt(midX, midY, midQ)) continue;
        const ratio = (line[i - 1].ratio + line[i].ratio) * 0.5;
        const pulse = 0.82 + 0.18 * Math.sin(i * 0.28 - phaseOffset * 4.5 + idx * 0.7);
        const fast = clamp((ratio - 0.94) / 0.24, 0, 1);
        const r = Math.round(18 + fast * 20);
        const g = Math.round(92 + fast * 112);
        const bl = Math.round(212 + fast * 38);
        ctx.strokeStyle = `rgba(${r},${g},${bl},${(0.84 * pulse).toFixed(3)})`;
        ctx.lineWidth = s.w < 520 ? 1.5 : 2.15;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function buildNeonMesh(baseMesh, mappedMesh) {
    const src = mappedMesh || baseMesh;
    const L = Math.max(0.2, ...src.verts.map((v) => v.x));
    const faces = src.faces.map((f) => {
      const cp = Number.isFinite(f.cp) ? f.cp : -0.15;
      const mx = f.v.reduce((a, i) => a + src.verts[i].x, 0) / Math.max(1, f.v.length);
      const noseFactor = clamp(1 - mx / (L * 0.18), 0, 1);
      let color;
      if (noseFactor > 0.35 && cp > 0.05) {
        color = noseFactor > 0.68 ? "#ec4899" : "#f59e0b";
      } else if (cp < -0.45) {
        color = "#22d3ee";
      } else if (cp < -0.18) {
        color = "#14b8a6";
      } else {
        color = "#0e3a4c";
      }
      return { ...f, color };
    });
    return { ...src, faces };
  }

  function drawNeonFieldIsolines(ctx, s, phase = 0) {
    const R = VZ.render3d;
    const m = s.model;
    const g = VZ.core.wingGeometry(m);
    const steady = VZ.core.steadyAero(m, s.settings.speed, (s.settings.alpha * 180) / Math.PI, s.settings.rho);
    const clMag = clamp(Math.abs(steady?.cl || 0.45), 0.12, 1.6);
    const L = m.fuselage.length;
    const half = Math.max(0.18, g.half || m.wing.span * 0.5);
    const zPlane = (m.wing.mountZ || 0) - 0.006;

    // Регулярная сетка истинного расчётного поля давления Cp = 1 - (|V|/U∞)² из 3D-решателя вихревых панелей и фюзеляжа
    const NX = s.settings.lowDetail ? 40 : 58;
    const NY = s.settings.lowDetail ? 40 : 58;
    const xMin = -L * 0.36, xMax = L * 1.34;
    const yMin = -half * 1.46, yMax = half * 1.46;
    const rawField = new Float32Array(NX * NY);
    const field = new Float32Array(NX * NY);
    const hasSolved = s.solution?.mode === "attached" && typeof s.solution.velocityAt === "function";
    const zOffset = Math.max(0.022, (g.mac || 0.12) * 0.22);

    for (let j = 0; j < NY; j++) {
      const y = yMin + (j / (NY - 1)) * (yMax - yMin);
      const zSample = zPlane + Math.abs(y) * Math.tan(m.wing.dihedral || 0) + zOffset;
      for (let i = 0; i < NX; i++) {
        const x = xMin + (i / (NX - 1)) * (xMax - xMin);
        if (hasSolved) {
          const zEval = s.solution.inside?.(x, y, zSample) ? zSample + 0.038 : zSample;
          const v = s.solution.velocityAt(x, y, zEval);
          const ratio = Number.isFinite(v?.ratio) ? clamp(v.ratio, 0.25, 1.85) : 1;
          rawField[j * NX + i] = (1 - ratio * ratio) * 6.5;
        } else {
          rawField[j * NX + i] = 0;
        }
      }
    }
    // Лёгкая 3×3 фильтрация дискретных панельных особенностей с полным сохранением асимметрии консолей/хвоста/скольжения
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NX; i++) {
        let sum = 0, wSum = 0;
        for (let dj = -1; dj <= 1; dj++) {
          const jj = clamp(j + dj, 0, NY - 1);
          for (let di = -1; di <= 1; di++) {
            const ii = clamp(i + di, 0, NX - 1);
            const wt = (di === 0 && dj === 0) ? 4 : (di === 0 || dj === 0) ? 2 : 1;
            sum += rawField[jj * NX + ii] * wt;
            wSum += wt;
          }
        }
        field[j * NX + i] = sum / wSum;
      }
    }

    const levels = [
      { v: 0.95, color: "#f43f5e", w: 1.55 },
      { v: 0.55, color: "#fb7185", w: 1.35 },
      { v: 0.26, color: "#f59e0b", w: 1.30 },
      { v: 0.10, color: "#eab308", w: 1.15 },
      { v: -0.08, color: "#84cc16", w: 1.15 },
      { v: -0.24, color: "#22c55e", w: 1.25 },
      { v: -0.48, color: "#10b981", w: 1.35 },
      { v: -0.82, color: "#14b8a6", w: 1.45 },
      { v: -1.25, color: "#06b6d4", w: 1.55 },
      { v: -1.80, color: "#38bdf8", w: 1.65 }
    ];

    const worldAt = (gx, gy) => ({
      x: xMin + (gx / (NX - 1)) * (xMax - xMin),
      y: yMin + (gy / (NY - 1)) * (yMax - yMin),
      z: zPlane + Math.abs(yMin + (gy / (NY - 1)) * (yMax - yMin)) * Math.tan(m.wing.dihedral || 0) * 0.45
    });

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const lv of levels) {
      const iso = lv.v;
      const path = new Path2D();
      for (let j = 0; j < NY - 1; j++) {
        for (let i = 0; i < NX - 1; i++) {
          const v00 = field[j * NX + i] - iso;
          const v10 = field[j * NX + i + 1] - iso;
          const v11 = field[(j + 1) * NX + i + 1] - iso;
          const v01 = field[(j + 1) * NX + i] - iso;
          const mask = (v00 > 0 ? 1 : 0) | (v10 > 0 ? 2 : 0) | (v11 > 0 ? 4 : 0) | (v01 > 0 ? 8 : 0);
          if (mask === 0 || mask === 15) continue;
          const edges = [];
          if ((v00 > 0) !== (v10 > 0)) edges.push([i + v00 / (v00 - v10), j]);
          if ((v10 > 0) !== (v11 > 0)) edges.push([i + 1, j + v10 / (v10 - v11)]);
          if ((v01 > 0) !== (v11 > 0)) edges.push([i + v01 / (v01 - v11), j + 1]);
          if ((v00 > 0) !== (v01 > 0)) edges.push([i, j + v00 / (v00 - v01)]);
          for (let e = 0; e + 1 < edges.length; e += 2) {
            const pA = R.project(s.cam, worldAt(edges[e][0], edges[e][1]), s.w, s.h);
            const pB = R.project(s.cam, worldAt(edges[e + 1][0], edges[e + 1][1]), s.w, s.h);
            if (!pA || !pB) continue;
            const midX = (pA.x + pB.x) * 0.5, midY = (pA.y + pB.y) * 0.5, midQ = (0.5 / pA.d) + (0.5 / pB.d);
            if (!s.visibleAt(midX, midY, midQ)) continue;
            path.moveTo(pA.x, pA.y);
            path.lineTo(pB.x, pB.y);
          }
        }
      }
      ctx.strokeStyle = lv.color;
      ctx.globalAlpha = 0.24;
      ctx.lineWidth = lv.w * 3.1;
      ctx.stroke(path);
      ctx.globalAlpha = 0.88;
      ctx.lineWidth = lv.w;
      ctx.stroke(path);
    }
    ctx.restore();
  }

  function buildFrame(s){
    const rect=s.canvas.getBoundingClientRect(),W=Math.round(rect.width),H=Math.round(rect.height);
    if(W<2||H<2||!s.mesh)return false;
    const R=VZ.render3d,dpr=Math.min(root.devicePixelRatio||1,s.settings.lowDetail?1:1.6);
    const backingWidth=Math.round(W*dpr),backingHeight=Math.round(H*dpr);
    for(const cv of [s.canvas,s.back])if(cv.width!==backingWidth||cv.height!==backingHeight){
      cv.width=backingWidth;cv.height=backingHeight;
    }
    s.w=W;s.h=H;s.dpr=dpr;
    const ctx=s.back.getContext("2d");ctx.setTransform(dpr,0,0,dpr,0,0);
    const disp=s.settings.display;

    if (isCfdMain(disp)) {
      s.lbm = ensureLbmSolver(s.lbm, s);
      s.mapPick = null;
      s.paths = [];
      s.tipVortices = [];
      return true;
    }

    updateSection(s,dpr);
    if(disp==="slice"&&s.solution.mode==="attached"){
      ctx.drawImage(s.sectionBack,0,0,W,H);
      s.mapPick=null;s.paths=[];s.tipVortices=[];
      return true;
    }
    const fixed=s.requestedView!=="orbit",cam=R.fitCamera(s.mesh,s.yaw,s.pitch,W,H,fixed?10:25,W<520?1.48:1.57);
    cam.dist/=s.zoom;s.cam=cam;
    const mapped=s.solution.mode==="attached"&&showsPressure(disp);
    const shown=mapped
      ? (isAnsys(disp) ? buildAnsysSplitMesh(s.mesh, s.displayMesh) : isNeon(disp) ? buildNeonMesh(s.mesh, s.displayMesh) : s.displayMesh)
      : s.mesh;
    drawBackdrop(ctx,W,H,mapped,disp);
    if(!isAnsys(disp)&&!isNeon(disp))drawTestSection(ctx,s);
    s.visibleAt=surfaceDepth(s.mesh,s.mesh.verts.map(p=>R.project(cam,p,W,H)),W,H,s.settings.lowDetail);
    if(isNeon(disp)&&s.solution.mode==="attached")drawNeonFieldIsolines(ctx,s,0);
    R.render(ctx,W,H,shown,cam,{edges:isParticles(disp)||isHalftoneTheme()});
    if(isAnsys(disp)&&s.solution.mode==="attached")drawAnsysWireHalf(ctx,s,shown);
    s.mapPick=mapped?{mesh:shown,projection:shown.verts.map(p=>R.project(cam,p,W,H))}:null;
    if(mapped){
      if(isNeon(disp)){
        ctx.save();ctx.shadowColor="#22d3ee";ctx.shadowBlur=6;
        drawPressureContours(ctx,s);
        ctx.restore();
      }else{
        drawPressureContours(ctx,s);
      }
    }
    s.paths=showsSmoke(disp)?s.timed.map(track=>({...track,screen:track.line.map(p=>R.project(cam,p,W,H))})):[];
    if(isAnsys(disp)){
      drawAnsysRibbons(ctx,s,0);
    }else if(!isParticles(disp)){
      if(s.paths.length&&["lines","both"].includes(s.settings.particleStyle)&&!isNeon(disp))drawPaths(ctx,s);
      if(s.paths.length&&s.settings.particleStyle==="smoke"&&!isNeon(disp))prepareSmoke(s);
    }
    buildTipVortices(s);
    if(!isAnsys(disp))axisKey(ctx,s);
    return true;
  }
  function axisKey(ctx,s){
    if(!s.solution.freestream)return;
    const R=VZ.render3d,origin=s.cam.target,vector=s.solution.freestream;
    const a=R.project(s.cam,origin,s.w,s.h);
    const b=R.project(s.cam,{x:origin.x+vector.x*.05,y:origin.y+vector.y*.05,z:origin.z+vector.z*.05},s.w,s.h);
    if(!a||!b)return;
    const x=s.w<520?47:s.w-47,y=s.h-39,dx=b.x-a.x,dy=b.y-a.y,n=Math.hypot(dx,dy);
    const mono=root.document?.documentElement?.dataset?.theme==="halftone";
    ctx.save();ctx.fillStyle=mono?"rgba(9,11,15,.92)":"rgba(23,37,44,.92)";
    ctx.fillRect(x-32,y-23,64,57);
    if(mono){ctx.strokeStyle="rgba(245,247,250,.22)";ctx.lineWidth=1;ctx.strokeRect(x-31.5,y-22.5,63,56);}
    ctx.strokeStyle=ctx.fillStyle=mono?"#e6ebf4":"#c8dcde";
    ctx.lineWidth=1.8;ctx.beginPath();
    if(n>1){
      const nx=dx/n,ny=dy/n;ctx.moveTo(x-14*nx,y-14*ny);ctx.lineTo(x+14*nx,y+14*ny);
      ctx.lineTo(x+7*nx-4*ny,y+7*ny+4*nx);ctx.moveTo(x+14*nx,y+14*ny);ctx.lineTo(x+7*nx+4*ny,y+7*ny-4*nx);
    }else ctx.arc(x,y,4,0,2*Math.PI);
    ctx.stroke();ctx.font="11px system-ui";ctx.textAlign="center";ctx.fillText("Поток",x,y+27);ctx.restore();
  }
  function drawPaths(ctx,s){
    const buckets=Array.from({length:82},()=>new Path2D());
    const nearThreshold=s.cam.dist+.08*s.cam.bounds.r;
    for(const {line,screen} of s.paths){
      for(let i=1;i<screen.length;i++){
        const a=screen[i-1],b=screen[i];if(!a||!b)continue;
        if(Math.max(a.x,b.x)<0||Math.min(a.x,b.x)>s.w||Math.max(a.y,b.y)<0||Math.min(a.y,b.y)>s.h)continue;
        const dx=b.x-a.x,dy=b.y-a.y;
        const pieces=Math.min(32,Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/5)));
        let x=a.x,y=a.y;
        for(let j=1;j<=pieces;j++){
          const t=j/pieces,m=(j-.5)/pieces,nx=a.x+dx*t,ny=a.y+dy*t,q=(1-m)/a.d+m/b.d;
          if(s.visibleAt((x+nx)*.5,(y+ny)*.5,q)){
            const ratio=line[i-1].ratio+m*(line[i].ratio-line[i-1].ratio);
            const path=buckets[(q>=1/nearThreshold?41:0)+colorIndex(ratio,s)];path.moveTo(x,y);path.lineTo(nx,ny);
          }
          x=nx;y=ny;
        }
      }
    }
    ctx.save();ctx.lineCap="round";
    const dense=s.settings.density==="high",base=dense?.45:s.settings.density==="low"?.74:.59;
    buckets.forEach((p,i)=>{
      const near=i>=41;ctx.globalAlpha=near?base:base*.52;
      ctx.lineWidth=(s.settings.level===1?1.55:1.12)*(near?1:.82);
      ctx.strokeStyle=palette[i%41];ctx.stroke(p);
    });ctx.restore();
  }
  // Sample physical travel time on the solved trajectory. Perspective
  // interpolation keeps the illuminated filament attached to its 3D path.
  function ribbonSample(track,time){
    let lo=0,hi=track.times.length-1;
    while(hi-lo>1){const m=(lo+hi)>>1;if(track.times[m]>time)hi=m;else lo=m;}
    const a=track.screen[lo],b=track.screen[hi];if(!a||!b)return null;
    const f=(time-track.times[lo])/(track.times[hi]-track.times[lo]||1);
    const depth=a.d+f*(b.d-a.d),u=f*b.d/depth;
    const start=track.line[lo],end=track.line[hi];
    return {x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,q:1/depth,
      world:{x:start.x+f*(end.x-start.x),y:start.y+f*(end.y-start.y),z:start.z+f*(end.z-start.z),
        ratio:start.ratio+f*(end.ratio-start.ratio)}};
  }
  function prepareSmoke(s){
    // Upgraded from 18 sparse lines to 36-44 rich laminar ribbons (scaling cleanly in lowDetail)
    const target=s.settings.lowDetail?16:({low:28,normal:38,high:44}[s.settings.density]||38);
    const lanes=Math.min(target,s.paths.length);
    s.smokeLanes=[];s.smokeMarks=[];
    for(let lane=0;lane<lanes;lane++){
      const track=s.paths[Math.floor((lane+.5)*s.paths.length/lanes)];
      const steps=s.settings.lowDetail?60:104,segments=[];
      let a=ribbonSample(track,0);
      for(let i=1;i<=steps;i++){
        const time=track.duration*i/steps,b=ribbonSample(track,time);
        if(a&&b&&s.visibleAt(a.x,a.y,a.q)&&s.visibleAt(b.x,b.y,b.q)&&
          s.visibleAt((a.x+b.x)/2,(a.y+b.y)/2,(a.q+b.q)/2)){
          segments.push({a,b,time:time-track.duration/(2*steps),color:colorIndex(b.world.ratio,s)});
          s.smokeMarks.push(b);
        }
        a=b;
      }
      s.smokeLanes.push({segments,period:track.duration*(.40+.16*track.phase),phase:track.phase});
    }
  }
  function drawSmoke(ctx,s){
    const monoFlow=isHalftoneTheme();
    const bands=Array.from({length:10},()=>({mist:new Path2D(),crest:new Path2D(),colors:new Map()}));
    for(const {segments,period,phase} of s.smokeLanes){
      for(const {a,b,time,color} of segments){
        const t=(time-s.elapsed*s.settings.speed)/period+phase;
        const density=.52+.32*Math.cos(2*Math.PI*t)+.16*Math.cos(4*Math.PI*t+phase*2);
        const weight=clamp(density*clamp(s.cam.dist*b.q,.72,1.18),0,1);
        const bandIdx=Math.round(weight*(bands.length-1));
        const band=bands[bandIdx];
        if(!band.colors.has(color))band.colors.set(color,new Path2D());
        for(const path of [band.mist,band.colors.get(color)]){
          path.moveTo(a.x,a.y);path.lineTo(b.x,b.y);
        }
        if(bandIdx>=7){
          band.crest.moveTo(a.x,a.y);band.crest.lineTo(b.x,b.y);
        }
      }
    }
    s.marks=s.smokeMarks;
    const width=s.w<520?.72:1;
    ctx.save();ctx.lineCap="round";
    if(monoFlow)ctx.globalCompositeOperation="lighter";
    bands.forEach(({mist,crest,colors},i)=>{
      const density=i/(bands.length-1);
      ctx.strokeStyle=monoFlow?"rgba(226,232,240,0.85)":"#c9f3f8";ctx.globalAlpha=(monoFlow?.016:.024)+.062*density;
      ctx.lineWidth=width*(5.2+10.0*density);ctx.stroke(mist);
      ctx.globalAlpha=(monoFlow?.07:.085)+.24*density;ctx.lineWidth=width*(2.4+4.0*density);
      for(const [color,path] of colors){
        ctx.strokeStyle=monoFlow?(color>=24?"#f8fafc":color>=16?"#94a3b8":"#475569"):palette[color];
        ctx.stroke(path);
      }
      ctx.globalAlpha=(monoFlow?.20:.22)+.58*density;ctx.lineWidth=width*(1.05+1.75*density);
      for(const [color,path] of colors){
        ctx.strokeStyle=monoFlow?(color>=26?"#ffffff":color>=18?"#cbd5e1":"#64748b"):palette[color];
        ctx.stroke(path);
      }
      if(i>=7){
        const crestT=(i-7)/2;
        ctx.strokeStyle="#f8fafc";ctx.globalAlpha=.26+.44*crestT;
        ctx.lineWidth=width*(.85+.45*crestT);ctx.stroke(crest);
      }
    });
    // Мягкие летящие микро-частицы поверх дымовых лент для ощущения живого потока
    if(s.smokeLanes.length){
      const perLane=s.settings.lowDetail?4:8;
      const dotPath=new Path2D();
      for(const track of s.paths){
        for(let j=0;j<perLane;j++){
          const t=((s.elapsed*s.settings.speed/track.duration+track.phase+j/perLane)%1)*track.duration;
          const pt=ribbonSample(track,t);
          if(!pt||!s.visibleAt(pt.x,pt.y,pt.q))continue;
          const r=clamp(1.1*s.cam.dist*pt.q,0.85,2.2);
          dotPath.moveTo(pt.x+r,pt.y);dotPath.arc(pt.x,pt.y,r,0,Math.PI*2);
        }
      }
      ctx.globalAlpha=0.72;
      ctx.fillStyle=monoFlow?"#ffffff":"#e0f7ff";
      ctx.fill(dotPath);
    }
    ctx.restore();
  }
  function drawCodropsParticles(ctx,s){
    if(!s.paths?.length||!s.cam)return;
    const mono=isHalftoneTheme();
    const count=s.settings.lowDetail?16:(s.w<520?20:32);
    const tailBuckets=[new Path2D(),new Path2D(),new Path2D()];
    const dotBuckets=[new Path2D(),new Path2D(),new Path2D()];
    const haloPath=new Path2D();
    s.marks=[];
    for(const track of s.paths){
      for(let j=0;j<count;j++){
        const u=(s.elapsed*s.settings.speed/track.duration+track.phase+j/count)%1;
        const t=u*track.duration;
        const head=ribbonSample(track,t);
        if(!head||!s.visibleAt(head.x,head.y,head.q))continue;
        if(j%2===0)s.marks.push(head);
        const ratio=head.world.ratio;
        const bIdx=ratio>1.06?2:ratio<0.95?0:1;
        const pr=clamp((bIdx===2?2.25:bIdx===1?1.55:1.15)*s.cam.dist*head.q*(s.w<520?.75:1),0.85,3.6);
        const tailSpan=track.duration*(0.045+0.062*clamp(ratio,.4,1.9));
        const pPrev=ribbonSample(track,Math.max(0,t-tailSpan));
        if(pPrev&&s.visibleAt(pPrev.x,pPrev.y,pPrev.q)){
          tailBuckets[bIdx].moveTo(pPrev.x,pPrev.y);
          tailBuckets[bIdx].lineTo(head.x,head.y);
        }
        dotBuckets[bIdx].moveTo(head.x+pr,head.y);
        dotBuckets[bIdx].arc(head.x,head.y,pr,0,Math.PI*2);
        if(bIdx===2){
          const hr=pr*2.3;
          haloPath.moveTo(head.x+hr,head.y);
          haloPath.arc(head.x,head.y,hr,0,Math.PI*2);
        }
      }
    }
    ctx.save();
    ctx.lineCap="round";
    ctx.globalCompositeOperation="lighter";
    const tailColors=mono?["#475569","#94a3b8","#ffffff"]:["#3b82f6","#38bdf8","#f8fafc"];
    const dotColors=mono?["#64748b","#cbd5e1","#ffffff"]:["#60a5fa","#67e8f9","#ffffff"];
    ctx.fillStyle=mono?"rgba(226,232,240,0.9)":"rgba(186,230,253,0.9)";
    ctx.globalAlpha=0.14;
    ctx.fill(haloPath);
    for(let b=0;b<3;b++){
      ctx.strokeStyle=tailColors[b];
      ctx.globalAlpha=b===2?0.64:b===1?0.38:0.20;
      ctx.lineWidth=b===2?2.05:b===1?1.35:0.95;
      ctx.stroke(tailBuckets[b]);
      ctx.fillStyle=dotColors[b];
      ctx.globalAlpha=b===2?0.96:b===1?0.74:0.46;
      ctx.fill(dotBuckets[b]);
    }
    ctx.restore();
  }
  function drawTracers(ctx,s){
    const lowerGrade=s.settings.level===1,particles=s.settings.particleStyle==="particles";
    // Upgraded from 1-2 dots to 6-8 sleek glowing comet-tail streaks per streamline
    const count=s.settings.lowDetail?(particles?4:3):particles?(s.w<520?5:8):(s.w<520?4:6);
    ctx.save();
    ctx.lineCap="round";
    for(const track of s.paths){
      for(let j=0;j<count;j++){
        const t=((s.elapsed*s.settings.speed/track.duration+track.phase+j/count)%1)*track.duration;
        const head=ribbonSample(track,t);
        if(!head||!s.visibleAt(head.x,head.y,head.q))continue;
        const ratio=head.world.ratio;
        if(particles)s.marks.push(head);
        const color=palette[colorIndex(ratio,s)];
        const radius=s.w<520?1.35:lowerGrade?2.3:1.75;
        const tailSpan=track.duration*(0.042+0.048*clamp(ratio,.35,2.0))*(s.w<520?.72:1);
        const t0=Math.max(0,t-tailSpan),t1=Math.max(0,t-tailSpan*.52),t2=Math.max(0,t-tailSpan*.20);
        const p0=ribbonSample(track,t0),p1=ribbonSample(track,t1),p2=ribbonSample(track,t2);
        if(p0&&p1&&p2&&s.visibleAt(p1.x,p1.y,p1.q)){
          // Soft outer tail fade
          ctx.strokeStyle=color;ctx.globalAlpha=.28;ctx.lineWidth=radius*1.15;
          ctx.beginPath();ctx.moveTo(p0.x,p0.y);ctx.lineTo(p1.x,p1.y);ctx.lineTo(p2.x,p2.y);ctx.stroke();
          // Vibrant mid-tail
          ctx.globalAlpha=.68;ctx.lineWidth=radius*1.65;
          ctx.beginPath();ctx.moveTo(p1.x,p1.y);ctx.lineTo(p2.x,p2.y);ctx.lineTo(head.x,head.y);ctx.stroke();
          // Bright luminous core near comet head
          ctx.strokeStyle="#f3feff";ctx.globalAlpha=.92;ctx.lineWidth=radius*1.05;
          ctx.beginPath();ctx.moveTo(p2.x,p2.y);ctx.lineTo(head.x,head.y);ctx.stroke();
        }
        ctx.globalAlpha=1;ctx.fillStyle=color;
        ctx.beginPath();
        if(lowerGrade&&p2){
          const dx=head.x-p2.x,dy=head.y-p2.y,n=Math.hypot(dx,dy)||1,tx=dx/n,ty=dy/n;
          ctx.moveTo(head.x+tx*radius*1.2,head.y+ty*radius*1.2);
          ctx.lineTo(head.x-2.1*radius*tx-1.3*radius*ty,head.y-2.1*radius*ty+1.3*radius*tx);
          ctx.lineTo(head.x-2.1*radius*tx+1.3*radius*ty,head.y-2.1*radius*ty-1.3*radius*tx);
          ctx.closePath();
        }else ctx.arc(head.x,head.y,radius,0,Math.PI*2);
        ctx.fill();
        ctx.strokeStyle="rgba(247,252,255,.94)";ctx.lineWidth=1.15;ctx.stroke();
      }
    }
    ctx.restore();
  }
  function compose(s){
    if(!s.w)return;
    const ctx=s.canvas.getContext("2d");
    const stepsPerFrame=s.settings.lowDetail?3:Math.max(2,Math.round(4*clamp(s.settings.rate||1,.5,2)));

    if(isCfdMain(s.settings.display)&&s.lbm){
      if(!s.settings.paused&&s.settings.speed>0&&!document.hidden){
        s.lbm.step(stepsPerFrame);
      }
      ctx.setTransform(s.dpr,0,0,s.dpr,0,0);
      s.lbm.render(ctx,s.w,s.h,s.settings.cfdMode||"smoke");
      VZ.airflowProHud?.drawForceVectors?.(ctx,s.w,s.h,s.model,s.settings.speed,s.settings.alpha*180/Math.PI);
      if(s.probe&&Number.isFinite(s.probe.nxNorm)&&Number.isFinite(s.probe.nyNorm)){
        const live=s.lbm.probe(s.probe.nxNorm,s.probe.nyNorm);
        if(live)drawProbe(ctx,{x:s.probe.nxNorm*s.w,y:s.probe.nyNorm*s.h},VZ.airflowMap.scale(live.cp*s.pressureGain));
      }
      if(!s.lastCfdEmit||performance.now()-s.lastCfdEmit>220){
        s.lastCfdEmit=performance.now();
        s.canvas.dispatchEvent(new CustomEvent("airflow-cfd-metrics",{bubbles:true,detail:s.lbm.metrics()}));
      }
      return;
    }

    ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(s.back,0,0);
    ctx.setTransform(s.dpr,0,0,s.dpr,0,0);
    s.marks=[];
    if(s.side&&isCfdSide(s)&&s.sideLbm){
      if(!s.settings.paused&&s.settings.speed>0&&!document.hidden){
        s.sideLbm.step(stepsPerFrame);
      }
      const sideCtx=s.side.getContext("2d");
      sideCtx.setTransform(s.dpr,0,0,s.dpr,0,0);
      s.sideLbm.render(sideCtx,s.sideW||s.side.width/s.dpr,s.sideH||s.side.height/s.dpr,s.settings.cfdMode||"smoke");
      if(s.sideProbe&&Number.isFinite(s.sideProbe.nxNorm)&&Number.isFinite(s.sideProbe.nyNorm)){
        const live=s.sideLbm.probe(s.sideProbe.nxNorm,s.sideProbe.nyNorm);
        if(live)drawProbe(sideCtx,{x:s.sideProbe.nxNorm*(s.sideW||s.side.width/s.dpr),y:s.sideProbe.nyNorm*(s.sideH||s.side.height/s.dpr)},VZ.airflowMap.scale(live.cp*s.pressureGain));
      }
    }else if(s.side&&s.section){
      const sideCtx=s.side.getContext("2d");
      sideCtx.setTransform(1,0,0,1,0,0);sideCtx.drawImage(s.sectionBack,0,0);
      sideCtx.setTransform(s.dpr,0,0,s.dpr,0,0);
      s.section.drawMotion(sideCtx,s.elapsed*s.settings.speed);
      const p=s.sideProbe&&s.section.point(s.sideProbe);
      if(p)drawProbe(sideCtx,p,VZ.airflowMap.scale(s.sideProbe.cp*s.pressureGain));
    }
    if(s.settings.display==="slice"&&s.section){
      s.section.drawMotion?.(ctx,s.elapsed*s.settings.speed);
      const p=s.probe&&s.section.point(s.probe);
      if(p)drawProbe(ctx,p,palette[colorIndex(s.probe.ratio,s)]);
      return;
    }
    if(isParticles(s.settings.display)){
      if(s.paths.length){
        drawCodropsParticles(ctx,s);
        drawTipVortices(ctx,s);
      }
    }else if(isAnsys(s.settings.display)){
      if(s.paths.length)drawTipVortices(ctx,s);
    }else if(isNeon(s.settings.display)){
      if(s.paths.length)drawTipVortices(ctx,s);
    }else if(s.paths.length&&s.settings.particleStyle!=="lines"){
      ctx.lineCap="round";
      if(s.settings.particleStyle==="smoke")drawSmoke(ctx,s);else drawTracers(ctx,s);
      drawTipVortices(ctx,s);
    }
    VZ.airflowProHud?.drawForceVectors?.(ctx,s.w,s.h,s.model,s.settings.speed,s.settings.alpha*180/Math.PI,s.cam);
    if(s.probe){
      const p=VZ.render3d.project(s.cam,s.probe,s.w,s.h);
      if(p&&s.visibleAt(p.x,p.y,1/p.d)){
        drawProbe(ctx,p,s.settings.display==="surface"||s.probe.source==="surface"?VZ.airflowMap.scale(s.probe.cp*s.pressureGain):palette[colorIndex(s.probe.ratio,s)]);
      }
    }
  }
  function drawProbe(ctx,p,color){
    ctx.save();
    ctx.beginPath();ctx.arc(p.x,p.y,6.5,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
    ctx.strokeStyle="white";ctx.lineWidth=4;ctx.stroke();
    ctx.strokeStyle="#14292f";ctx.lineWidth=1.6;ctx.stroke();
    ctx.beginPath();
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      ctx.moveTo(p.x+dx*8,p.y+dy*8);ctx.lineTo(p.x+dx*13,p.y+dy*13);
    }
    ctx.strokeStyle="white";ctx.lineWidth=3.5;ctx.stroke();
    ctx.strokeStyle="#14292f";ctx.lineWidth=1.5;ctx.stroke();ctx.restore();
  }
  function invalidate(s){if(buildFrame(s))compose(s);}
  function pose(s,name){
    if(!Object.hasOwn(views,name))return;
    [s.yaw,s.pitch]=views[name];s.zoom=1;s.requestedView=name;
  }
  function zoomBy(factor){
    if(!scene||!Number.isFinite(factor)||factor<=0)return;
    scene.zoom=clamp(scene.zoom*factor,.52,2.2);invalidate(scene);
  }
  function setView(name){if(scene){pose(scene,name);invalidate(scene);}}
  function resetCfd(){
    if(!scene)return;
    if(scene.lbm){scene.lbm.dispose();scene.lbm=null;}
    if(scene.sideLbm){scene.sideLbm.dispose();scene.sideLbm=null;}
    invalidate(scene);
  }
  function stepCfd(steps=8){
    if(!scene)return;
    if(isCfdMain(scene.settings.display)&&scene.lbm){scene.lbm.step(steps);compose(scene);}
    else if(isCfdSide(scene)&&scene.sideLbm){scene.sideLbm.step(steps);compose(scene);}
  }
  function markOrbit(s){
    if(s.requestedView==="orbit")return;
    s.requestedView="orbit";
    s.canvas.dispatchEvent(new CustomEvent("airflow-camera-orbit"));
  }
  function probeAt(s,x,y,side=false){
    function pick(value,source){
      const detail=value&&s.settings.display==="combined"?{...value,source}:value;
      if(side)s.sideProbe=detail;else s.probe=detail;
      compose(s);s.canvas.dispatchEvent(new CustomEvent("airflow-probe",{bubbles:true,detail}));
    }
    if(!side&&isCfdMain(s.settings.display)&&s.lbm){
      const nxNorm=clamp(x/Math.max(1,s.w),0,1),nyNorm=clamp(y/Math.max(1,s.h),0,1);
      const val=s.lbm.probe(nxNorm,nyNorm);
      pick(val?{...val,nxNorm,nyNorm,source:"cfd"}:null,"cfd");
      return;
    }
    if(side&&isCfdSide(s)&&s.sideLbm){
      const w=s.sideW||s.side.getBoundingClientRect().width||1,h=s.sideH||s.side.getBoundingClientRect().height||1;
      const nxNorm=clamp(x/w,0,1),nyNorm=clamp(y/h,0,1);
      const val=s.sideLbm.probe(nxNorm,nyNorm);
      pick(val?{...val,nxNorm,nyNorm,source:"cfd"}:null,"cfd");
      return;
    }
    if(s.solution.mode!=="attached"){pick(null);return;}
    if(side||s.settings.display==="slice"){pick(s.section?.probe(x,y)||null,"slice");return;}
    let closest=13*13,best=null;
    if(s.mapPick){
      let front=0,picked=null;
      const {mesh,projection}=s.mapPick;
      for(const face of mesh.faces){
        const a=projection[face.v[0]];if(!a)continue;
        for(let i=2;i<face.v.length;i++){
          const b=projection[face.v[i-1]],c=projection[face.v[i]];if(!b||!c)continue;
          const determinant=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);if(!determinant)continue;
          const u=((b.y-c.y)*(x-c.x)+(c.x-b.x)*(y-c.y))/determinant;
          const v=((c.y-a.y)*(x-c.x)+(a.x-c.x)*(y-c.y))/determinant,w=1-u-v;
          if(u<0||v<0||w<0)continue;
          const q=u/a.d+v/b.d+w/c.d;
          if(q>front){front=q;picked=face.at?{...face.at,cp:face.cp}:null;}
        }
      }
      if(picked||(s.settings.display!=="combined"&&!isAnsys(s.settings.display))){pick(picked,"surface");return;}
    }
    if(isParticles(s.settings.display)||(!isAnsys(s.settings.display)&&["smoke","particles"].includes(s.settings.particleStyle))){
      for(const p of s.marks||[]){
        const ds=(p.x-x)**2+(p.y-y)**2;
        if(ds<closest&&s.visibleAt(p.x,p.y,p.q)&&s.visibleAt(x,y,p.q)){closest=ds;best=p.world;}
      }
    }else for(const {line,screen} of s.paths)for(let k=1;k<screen.length;k++){
      const a=screen[k-1],b=screen[k];if(!a||!b)continue;
      const dx=b.x-a.x,dy=b.y-a.y;
      const u=clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
      const px=a.x+u*dx,py=a.y+u*dy,ds=(px-x)**2+(py-y)**2,q=(1-u)/a.d+u/b.d;
      if(ds>=closest||!s.visibleAt(px,py,q)||!s.visibleAt(x,y,q))continue;
      const t=u*a.d/((1-u)*b.d+u*a.d),start=line[k-1],end=line[k];closest=ds;
      best={};for(const axis of ["x","y","z","ratio"])best[axis]=start[axis]+t*(end[axis]-start[axis]);
    }
    pick(best,"smoke");
  }
  function setCompanion(s,canvas){
    if(s.side===canvas)return false;
    if(s.side){
      s.sideAbort.abort();s.sizeObserver?.unobserve(s.side);s.intersection?.unobserve(s.side);
      s.side.getContext("2d").clearRect(0,0,s.side.width,s.side.height);
    }
    s.side=canvas;s.sectionKey=null;s.sideProbe=null;s.sideVisible=!!canvas;
    if(!canvas)return true;
    s.sideAbort=new AbortController();
    const bound={signal:s.sideAbort.signal};
    let sideDrawing=false;
    canvas.addEventListener("pointerdown",e=>{
      if(!isCfdSide(s)||!s.sideLbm)return;
      sideDrawing=true;
      canvas.setPointerCapture?.(e.pointerId);
      const box=canvas.getBoundingClientRect();
      s.sideLbm.injectDye((e.clientX-box.left)/Math.max(1,box.width),(e.clientY-box.top)/Math.max(1,box.height),0.04,1.25);
      compose(s);
    },bound);
    canvas.addEventListener("pointermove",e=>{
      if(!sideDrawing||!isCfdSide(s)||!s.sideLbm)return;
      const box=canvas.getBoundingClientRect();
      s.sideLbm.injectDye((e.clientX-box.left)/Math.max(1,box.width),(e.clientY-box.top)/Math.max(1,box.height),0.04,1.15);
      if(s.settings.paused)compose(s);
    },bound);
    const stopSide=()=>{sideDrawing=false;};
    canvas.addEventListener("pointerup",stopSide,bound);
    canvas.addEventListener("pointercancel",stopSide,bound);
    canvas.addEventListener("click",e=>{
      const box=canvas.getBoundingClientRect();probeAt(s,e.clientX-box.left,e.clientY-box.top,true);
    },bound);
    canvas.addEventListener("keydown",e=>{
      if(e.key!=="Enter")return;
      e.preventDefault();
      const box=canvas.getBoundingClientRect();probeAt(s,box.width*.5,box.height*.32,true);
    },bound);
    s.sizeObserver?.observe(canvas);s.intersection?.observe(canvas);
    return true;
  }
  function attach(canvas){
    const s={canvas,back:makeCanvas(),mainVisible:true,zoom:1,frame:0,previousFrame:0,elapsed:0,timed:[],paths:[],tipVortices:[],w:0,abort:new AbortController()};
    scene=s;pose(s,"orbit");
    const bound={signal:s.abort.signal},pointers=new Map();let tap=null,wandActive=false;
    const separation=()=>{const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y);};
    canvas.addEventListener("pointerdown",e=>{
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);
      if(isCfdMain(s.settings.display)&&s.lbm){
        wandActive=true;
        const box=canvas.getBoundingClientRect();
        s.lbm.injectDye((e.clientX-box.left)/Math.max(1,box.width),(e.clientY-box.top)/Math.max(1,box.height),0.036,1.35);
        compose(s);
      }else if(s.settings.display!=="slice")canvas.style.cursor="grabbing";
      tap=pointers.size===1?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;
    },bound);
    canvas.addEventListener("pointermove",e=>{
      const old=pointers.get(e.pointerId);
      if(isCfdMain(s.settings.display)&&s.lbm){
        if(wandActive){
          const box=canvas.getBoundingClientRect();
          s.lbm.injectDye((e.clientX-box.left)/Math.max(1,box.width),(e.clientY-box.top)/Math.max(1,box.height),0.036,1.25);
          if(s.settings.paused)compose(s);
        }
        if(old&&Math.hypot(e.clientX-old.x,e.clientY-old.y)>=4)tap=null;
        return;
      }
      if(!old)return;
      if(tap&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<4)return;
      tap=null;
      if(s.settings.display==="slice")return;
      const before=pointers.size===2?separation():0;
      pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(before>1)s.zoom=clamp(s.zoom*separation()/before,.52,2.2);
      else if(pointers.size===1){
        markOrbit(s);
        s.yaw+=(e.clientX-old.x)*.0075;s.pitch=clamp(s.pitch+(e.clientY-old.y)*.006,-1.55,1.55);
      }
      s.cameraDirty=true;schedule(s);
    },bound);
    const release=e=>{pointers.delete(e.pointerId);wandActive=false;if(!pointers.size)canvas.style.cursor="";};
    canvas.addEventListener("pointerup",e=>{
      if(tap?.id===e.pointerId&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<4){
        const box=canvas.getBoundingClientRect();probeAt(s,e.clientX-box.left,e.clientY-box.top);
      }
      tap=null;release(e);
    },bound);canvas.addEventListener("pointercancel",release,bound);
    canvas.addEventListener("lostpointercapture",release,bound);
    canvas.addEventListener("wheel",e=>{if(s.settings.display==="slice"||isCfdMain(s.settings.display))return;e.preventDefault();zoomBy(Math.exp(-clamp(e.deltaY,-80,80)*.0025));},{...bound,passive:false});
    canvas.addEventListener("keydown",e=>{
      if(e.key==="Enter"){e.preventDefault();probeAt(s,s.w*.5,s.h*.5);return;}
      if(s.settings.display==="slice"||isCfdMain(s.settings.display))return;
      if(["+","=","-"].includes(e.key)){e.preventDefault();zoomBy(e.key==="-"?1/1.12:1.12);return;}
      const steps={ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowUp:[0,.1],ArrowDown:[0,-.1]};
      if(!steps[e.key])return;e.preventDefault();markOrbit(s);s.yaw+=steps[e.key][0];s.pitch=clamp(s.pitch+steps[e.key][1],-1.55,1.55);invalidate(s);
    },bound);
    document.addEventListener("visibilitychange",()=>movement(s),bound);
    if(root.ResizeObserver){s.sizeObserver=new ResizeObserver(()=>{if(scene===s&&s.mesh)invalidate(s);});s.sizeObserver.observe(canvas);}
    if(root.IntersectionObserver){
      s.intersection=new IntersectionObserver(entries=>{
        if(s!==scene)return;
        for(const entry of entries){
          if(entry.target===canvas)s.mainVisible=entry.isIntersecting;
          if(entry.target===s.side)s.sideVisible=entry.isIntersecting;
        }
        movement(s);
      });s.intersection.observe(canvas);
    }
    return s;
  }
  function leave(){
    if(!scene)return;
    cancelAnimationFrame(scene.frame);setCompanion(scene,null);scene.abort.abort();scene.sizeObserver?.disconnect();scene.intersection?.disconnect();
    scene.lbm?.dispose?.();scene.sideLbm?.dispose?.();
    scene.canvas.style.cursor="";scene.canvas.style.touchAction="";scene=null;
  }
  function paint(canvas,model,options={}){
    if(scene&&scene.canvas!==canvas)leave();
    const s=scene||attach(canvas);
    const previous=s.settings||{};
    s.settings={speed:10,alpha:4*Math.PI/180,beta:0,rho:1.225,level:2,rate:1,timeScale:1/48,density:"normal",particleStyle:"smoke",display:"smoke",station:35,view:"orbit",cfdMode:"smoke",cfdAirfoil:"model",sectionMode:"slice",...options};
    if(s.settings.paused===undefined)s.settings.paused=!!root.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const v=s.settings;
    const sideChange=setCompanion(s,v.display==="combined"?v.sectionCanvas||null:null);
    s.model=model;
    s.pressureGain=v.scaleMode==="wide"?1:3;
    s.speedWidth=v.scaleMode==="wide"?.35:.065;

    if (isCfdMain(v.display)) {
      s.mesh = s.mesh || VZ.render3d.buildMesh(model, { lite: !!v.lowDetail });
      s.solution = {
        mode: v.speed === 0 ? "still" : "attached",
        method: "Учебная модель потока 2D · TRT D2Q9",
        description: v.speed === 0
          ? "Поток остановлен: скорость набегающего воздуха равна нулю."
          : "Двумерная модель потока по методу решётки Больцмана TRT D2Q9. Отскок на профиле и 24 источника дыма.",
        lines: [],
        panels: [],
        spanPanelsPerSide: 0,
        range: [0, 1.8]
      };
      s.timed = [];
      invalidate(s);
      movement(s);
      return {
        mode: s.solution.mode,
        description: s.solution.description,
        method: s.solution.method,
        speedWidth: s.speedWidth,
        pressureGain: s.pressureGain,
        spanPanelsPerSide: 0,
        wingPanelCount: 0,
        lineCount: 24,
        minRatio: 0,
        maxRatio: 1.8,
        cfdMetrics: s.lbm?.metrics() || null
      };
    }

    const key=JSON.stringify([model,v.speed,v.alpha,v.beta,v.rho,!!v.lowDetail,v.spanPanelsPerSide,v.density,v.seed||"volume"]);
    const physicalChange=key!==s.physicalKey||previous.display==="cfd";
    if(physicalChange){
      s.mappedSolution=null;s.displayMesh=null;s.displayContours=null;s.suctionPeak=null;
      s.physicalKey=key;s.probe=null;s.sideProbe=null;s.mesh=VZ.render3d.buildMesh(model,{lite:!!v.lowDetail});
      s.solution=VZ.airflowVolume.solve(model,v);s.timed=s.solution.mode==="attached"?timedLines(s.solution.lines):[];s.elapsed=0;
      s.wingPanelCount=s.solution.panels.filter(p=>["wingL","wingR","upperWingL","upperWingR"].includes(p.surface)).length;
    }
    const mapChange=physicalChange||previous.display!==v.display||previous.station!==v.station||previous.scaleMode!==v.scaleMode||previous.sectionMode!==v.sectionMode||previous.cfdMode!==v.cfdMode||previous.cfdAirfoil!==v.cfdAirfoil;
    if(mapChange){
      if(previous.display!==v.display||previous.station!==v.station||previous.sectionMode!==v.sectionMode){s.probe=null;s.sideProbe=null;}
      if(s.solution.mode==="attached"&&showsPressure(v.display)){
        if(s.mappedSolution!==s.solution){
          s.displayMesh=VZ.airflowMap.surface(s.mesh,s.solution,model,v.lowDetail);
          s.displayContours=VZ.airflowMap.isolines(s.displayMesh);
          s.suctionPeak=VZ.airflowMap.suctionPeak(s.displayMesh);
          s.mappedSolution=s.solution;
        }
        for(const f of s.displayMesh.faces)if(f.scientific)f.color=VZ.airflowMap.scale(f.cp*s.pressureGain);
      }
    }
    const viewChange=v.view!==s.requestedView&&v.view!==previous.view;
    if(viewChange)pose(s,v.view);
    if(mapChange||sideChange||viewChange||!s.w||previous.level!==v.level||previous.particleStyle!==v.particleStyle)invalidate(s);
    else compose(s);
    if(physicalChange||v.display!==previous.display||v.paused!==previous.paused||v.rate!==previous.rate||v.timeScale!==previous.timeScale||
      v.particleStyle!==previous.particleStyle||v.sectionMode!==previous.sectionMode)movement(s);
    else schedule(s);
    const result=s.solution;
    return {mode:result.mode,description:result.description,method:result.method,speedWidth:s.speedWidth,
      pressureGain:s.pressureGain,spanPanelsPerSide:result.spanPanelsPerSide,wingPanelCount:s.wingPanelCount,
      lineCount:result.lines.length,minRatio:result.range?.[0],maxRatio:result.range?.[1]};
  }
  function redraw(){if(scene)compose(scene);}
  VZ.airflowScene={paint,leave,setView,zoomBy,resetCfd,stepCfd,redraw,speedColors:stops.map(color=>`rgb(${color.join(",")})`)};
})(typeof globalThis!=="undefined"?globalThis:this);
