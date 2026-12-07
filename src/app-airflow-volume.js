(function (root) {
  "use strict";
  const VZ = root.VZ;
  const PI = Math.PI, RAD = PI / 180, INV4PI = 1 / (4 * PI);
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const magnitude = (x, y, z) => Math.sqrt(x*x + y*y + z*z);
  const caption = "Расчёт присоединённого потока. Крыло и оперение моделируются вихревыми панелями, фюзеляж — источниками по сечениям. Цвет струй показывает местную скорость.";

  // Use the same ring stations as the displayed fuselage. The strengths of
  // slender-body sources are Ux*dA; nose and tail closures balance total flux.
  function makeBody(f, U) {
    const stations = (f.sections || Array.from({length:19}, (_,i) => ({t:i/18}))).map(s => {
      const t = s.t;
      const profile = Math.max(.06, t < .16 ? .62*Math.sin(PI*t/.32) + .38*t/.16
        : t > .72 ? 1 - .8*((t-.72)/.28)**1.25 : 1);
      const b = f.width * (s.w ?? profile) / 2, c = f.height * (s.h ?? profile) / 2;
      return {x:t*f.length, b, c, bottom:f.sections ? c : .86*c,
        z:f.sections ? 0 : .5*f.height*(.10*Math.sin(PI*Math.min(1,t*1.15))-.06*t)};
    });
    const area = s => PI*s.b*(s.c+s.bottom)/2;
    const sources = [];
    for (let i=0;i<=stations.length;i++) {
      const a = stations[Math.max(i-1,0)], b = stations[Math.min(i,stations.length-1)];
      const q = U.x * ((i === stations.length ? 0 : area(b)) - (i === 0 ? 0 : area(a))) * INV4PI;
      if (q) sources.push({x:(a.x+b.x)/2, z:(a.z+b.z)/2, q,
        core2:Math.max(1e-10, (.36*Math.max(a.b,b.b,a.c,b.c))**2, ((b.x-a.x)*.3)**2)});
    }
    function section(x) {
      if (x < 0 || x > f.length) return null;
      let lo=0,hi=stations.length-1;
      while (hi-lo>1) {const m=(lo+hi)>>1;if(stations[m].x>x)hi=m;else lo=m;}
      const a=stations[lo],b=stations[hi], dx=Math.max(1e-10,b.x-a.x);
      const t=clamp((x-a.x)/dx,0,1);
      return {b:a.b+(b.b-a.b)*t,c:a.c+(b.c-a.c)*t,bottom:a.bottom+(b.bottom-a.bottom)*t,
        z:a.z+(b.z-a.z)*t, db:(b.b-a.b)/dx,dc:(b.c-a.c)/dx,dd:(b.bottom-a.bottom)/dx,dz:(b.z-a.z)/dx};
    }
    const width=Math.max(...stations.map(s=>s.b)), height=Math.max(...stations.map(s=>s.c+Math.abs(s.z)));
    function inside(x,y,z) {
      if(Math.abs(y)>width||Math.abs(z)>height)return false;
      const s=section(x);if(!s)return false;
      const h=z>=s.z?s.c:s.bottom;
      return h>0&&s.b>0&&(y/s.b)**2+((z-s.z)/h)**2<1;
    }
    function addSources(v,x,y,z) {
      for(const s of sources){
        const dx=x-s.x,dz=z-s.z,r2=dx*dx+y*y+dz*dz+s.core2,k=s.q/(r2*Math.sqrt(r2));
        v.x+=k*dx;v.y+=k*y;v.z+=k*dz;
      }
    }
    // Discrete axial sources approximate the thickness disturbance. Restore
    // impermeability locally using the gradient of the actual elliptical ring.
    // The transverse doublet gives the classical cylinder limit at each ring.
    function correct(v,x,y,z) {
      if (Math.abs(y)>6*width||Math.abs(z)>6*height)return;
      const s=section(x);if(!s||s.b<1e-8||s.c<1e-8)return;
      const h=z>=s.z?s.c:s.bottom,dh=z>=s.z?s.dc:s.dd;
      const ny=y/s.b,nz=(z-s.z)/h,r2=ny*ny+nz*nz;
      if(r2<.4 || r2>36)return;
      const d=(ny*U.y/s.b+nz*U.z/h)/r2;
      const taper=clamp((36-r2)/12,0,1);
      v.y+=taper*(U.y-2*s.b*d*ny)/r2;
      v.z+=taper*(U.z-2*h*d*nz)/r2;
      if(r2>3)return;
      const gx=-(ny*ny*s.db/s.b+nz*nz*dh/h+nz*s.dz/h),gy=ny/s.b,gz=nz/h;
      const normal=(v.x*gx+v.y*gy+v.z*gz)/(gx*gx+gy*gy+gz*gz);
      const weight=clamp((Math.sqrt(3)-Math.sqrt(r2))/(Math.sqrt(3)-1),0,1);
      v.x-=normal*gx*weight;v.y-=normal*gy*weight;v.z-=normal*gz*weight;
    }
    return {inside, addSources, correct, width, height};
  }

  function sectionLookup(outline) {
    const bins=Array.from({length:64},()=>[]);
    let ymin=Infinity,ymax=-Infinity;
    for(const p of outline){ymin=Math.min(ymin,p.y);ymax=Math.max(ymax,p.y);}
    const index=y=>clamp(Math.floor((y-ymin)/Math.max(ymax-ymin,1e-12)*64),0,63);
    for(let i=0,j=outline.length-1;i<outline.length;j=i++){
      const a=outline[j],b=outline[i];
      if(a.y===b.y)continue;
      const edge={x:a.x,y:a.y,lo:Math.min(a.y,b.y),hi:Math.max(a.y,b.y),slope:(b.x-a.x)/(b.y-a.y)};
      for(let k=index(edge.lo);k<=index(edge.hi);k++)bins[k].push(edge);
    }
    return y=>{
      let first=Infinity,last=-Infinity;
      for(const edge of bins[index(y)]){
        if(y<edge.lo||y>=edge.hi)continue;
        const x=edge.x+(y-edge.y)*edge.slope;first=Math.min(first,x);last=Math.max(last,x);
      }
      return last>first?[first,last]:null;
    };
  }

  function makeSurfaces(model,g,foil,low,wingStrips,upperGeometry,upperFoil) {
    const panels=[], surfaces=[], w=model.wing, tail=model.tail;
    // Each strip is specified in its cross-span coordinate. Use quarter-chord
    // bound filaments and three-quarter-chord flow-tangency control points.
    function add(name,span,n,section,vertical,camberOffset,knots=[]) {
      const makePoint=(s,f) => vertical ? {x:s.le+f*s.c,y:0,z:s.at}
        : s.span?VZ.core.spanPoint(s.span,f):{x:s.le+f*s.c,y:s.at,z:s.z-(f-.25)*s.c*Math.sin(s.i)};
      const stations=[...new Set([...Array.from({length:n+1},(_,i)=>i/n),...knots])].sort((a,b)=>a-b);
      for(let i=1;i<stations.length;i++){
        const lo=section(stations[i-1]),hi=section(stations[i]),mid=section(knots.length?(stations[i-1]+stations[i])/2:(i-.5)/n);
        if(!lo||!hi||!mid||mid.c<1e-7)continue;
        let a=makePoint(lo,.25),b=makePoint(hi,.25);
        if(!vertical&&a.y>b.y)[a,b]=[b,a];
        const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z, len2=dx*dx+dy*dy+dz*dz;
        if(len2<1e-12)continue;
        const tangent=vertical?0:-(mid.slope??Math.sin(mid.i));
        const nx=vertical?0:-tangent*dy, ny=vertical?1:tangent*dx-dz, nz=vertical?0:dy;
        const h=magnitude(nx,ny,nz);
        panels.push({name,a,b,dx,dy,dz,len2,core2:(.085*Math.min(Math.sqrt(len2),mid.c))**2,
          cp:makePoint(mid,.75),normal:{x:nx/h,y:ny/h,z:nz/h},camberOffset,gamma:0});
      }
      surfaces.push({name,span,section,vertical});
    }
    function addWing(wing,geometry,airfoil,prefix){
      for(const sign of [-1,1]){
        const side=sign<0?"left":"right",panel=geometry[side];if(!panel.reach)continue;
        const knots=wing.spanSections?.[side];
        const cutAt=wing.planform?sectionLookup(panel.outline):null;
        const tRatio = Number(wing.customFoil?.thickness) || (wing.airfoil==="flat"?.014:.105);
        const section=t=>{
          if(knots){
            const s=VZ.core.spanSection(wing,geometry,side,t);
            return s&&{span:s,at:s.y,le:s.le,c:s.chord,z:s.z,i:s.pitch,slope:s.slope,camber:airfoil.camber,
              thick:tRatio*s.chord,wing:true};
          }
          const at=sign*panel.reach*t, rel=panel.reach*t/(panel.scale*geometry.half);
          let le=geometry.rootLE.x+(geometry.tipLE.x-geometry.rootLE.x)*rel;
          let c=geometry.rootChord+(geometry.tipChord-geometry.rootChord)*rel;
          if(cutAt){
            const cut=cutAt(sign*panel.reach*clamp(t,.000001,.999999)/panel.scale);
            if(!cut)return null;
            le=cut[0];c=cut[1]-cut[0];
          }
          const i=wing.incidence+rel*(wing.twist||0);
          const baseQuarter=geometry.rootLE.x+(geometry.tipLE.x-geometry.rootLE.x)*rel+
            .25*(geometry.rootChord+(geometry.tipChord-geometry.rootChord)*rel);
          const legacySlab=!!(wing.planform&&!wing.customFoil);
          return {at,le,c,i,z:(wing.mountZ||0)+Math.abs(at)*Math.tan(wing.dihedral)-(le+.25*c-baseQuarter)*Math.sin(i),
            thick:legacySlab ? .5*Math.max(.006,.1*geometry.mac)*(1-.45*rel) : tRatio*c,
            camber:legacySlab?0:airfoil.camber, custom:legacySlab, wing:true};
        };
        add(prefix+(sign<0?"L":"R"),sign*panel.reach,wingStrips,section,false,airfoil.cl0/airfoil.clSlope,knots?.map(row=>row.t));
      }
    }
    addWing(w,g,foil,"wing");
    if(upperGeometry?.installedArea>0)addWing(model.upperWing,upperGeometry,upperFoil,"upperWing");
    if(tail.installed) {
      for(const sign of [-1,1]) {
        const span=sign*tail.hSpan/2;
        add("htail",span,low?2:3,t=>({at:t*span,le:model.fuselage.tailStation+.55*tail.hChord*t,
          c:tail.hChord*(1-.4*t),z:(tail.mountZ||0)-.45*tail.hChord*t*Math.sin(tail.hIncidence),
          i:tail.hIncidence,thick:Math.max(.004,tail.hChord*.09)*(1-.4*t),camber:0}),false,0);
      }
      add("vtail",tail.vHeight,low?2:3,t=>({at:t*tail.vHeight,
        le:model.fuselage.tailStation+.45*tail.vChord*t,c:tail.vChord*(1-.35*t),
        thick:Math.max(.003,tail.vChord*.09)*(1-.5*t)}),true,0);
    }
    function inside(x,y,z){
      for(const s of surfaces){
        const t=(s.vertical?z:y)/s.span;
        if(t<0||t>1)continue;
        const sec=s.section(t);if(!sec||sec.c<=1e-9)continue;
        const span=sec.span,dx=span?x-span.le-.25*span.chord:0,dz=span?z-span.z:0;
        const u=span?.chord?(dx*span.cos-dz*span.sin)/sec.c+.25:(x-sec.le)/sec.c;
        if(u<0||u>1)continue;
        if(s.vertical){if(Math.abs(y)<=sec.thick)return true;continue;}
        const height=4*sec.camber*u*(1-u)*sec.c;
        const thick=sec.wing&&!sec.custom?sec.thick*5*(.2969*Math.sqrt(u)-.126*u-.3516*u*u+.2843*u**3-.1015*u**4):sec.thick;
        const gap=span?dx*span.sin+dz*span.cos-height:z-(sec.z+sec.c*(4*sec.camber*u*(1-u)-(u-.25)*Math.sin(sec.i)));
        if(Math.abs(gap)<=thick+1e-6)return true;
      }
      return false;
    }
    return {panels,inside,surfaces};
  }

  // The optional parts have no prescribed propeller wake or drag model. Clip
  // a streamline at a mesh intersection even for a zero-thickness blade.
  function meshBlocker(model) {
    if(!VZ.render3d||!(model.prop?.installed||model.gear?.installed||model.attachment||model.parts?.length))return null;
    const mesh=VZ.render3d.buildMesh(model,{lite:true}), triangles=[];
    for(const f of mesh.faces){
      if(!["prop","gear","attachment"].includes(f.part)&&!f.part?.startsWith("custom-"))continue;
      const a=mesh.verts[f.v[0]];
      for(let i=1;i<f.v.length-1;i++){
        const b=mesh.verts[f.v[i]], c=mesh.verts[f.v[i+1]];
        triangles.push({a,b,c});
      }
    }
    function tree(ts) {
      const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
      for(const {a,b,c} of ts)for(const p of [a,b,c]){
        min[0]=Math.min(min[0],p.x);min[1]=Math.min(min[1],p.y);min[2]=Math.min(min[2],p.z);
        max[0]=Math.max(max[0],p.x);max[1]=Math.max(max[1],p.y);max[2]=Math.max(max[2],p.z);
      }
      if(ts.length<=10)return {min,max,ts};
      const span=max.map((v,i)=>v-min[i]),axis=["x","y","z"][span.indexOf(Math.max(...span))];
      ts.sort((p,q)=>(p.a[axis]+p.b[axis]+p.c[axis])-(q.a[axis]+q.b[axis]+q.c[axis]));
      const m=ts.length>>1;return {min,max,left:tree(ts.slice(0,m)),right:tree(ts.slice(m))};
    }
    if(!triangles.length)return null;
    const rootNode=tree(triangles);
    function hit(node,x,y,z,dx,dy,dz) {
      if(Math.max(x,x+dx)<node.min[0]||Math.min(x,x+dx)>node.max[0]||
         Math.max(y,y+dy)<node.min[1]||Math.min(y,y+dy)>node.max[1]||
         Math.max(z,z+dz)<node.min[2]||Math.min(z,z+dz)>node.max[2])return false;
      if(!node.ts)return hit(node.left,x,y,z,dx,dy,dz)||hit(node.right,x,y,z,dx,dy,dz);
      for(const {a,b,c} of node.ts) {
        const ex=b.x-a.x,ey=b.y-a.y,ez=b.z-a.z,fx=c.x-a.x,fy=c.y-a.y,fz=c.z-a.z;
        const px=dy*fz-dz*fy,py=dz*fx-dx*fz,pz=dx*fy-dy*fx,det=ex*px+ey*py+ez*pz;
        if(Math.abs(det)<1e-14)continue;
        const tx=x-a.x,ty=y-a.y,tz=z-a.z,u=(tx*px+ty*py+tz*pz)/det;
        if(u<0||u>1)continue;
        const qx=ty*ez-tz*ey,qy=tz*ex-tx*ez,qz=tx*ey-ty*ex,v=(dx*qx+dy*qy+dz*qz)/det;
        if(v<0||u+v>1)continue;
        const t=(fx*qx+fy*qy+fz*qz)/det;if(t>=0&&t<=1)return true;
      }
      return false;
    }
    return (x,y,z,dx,dy,dz)=>hit(rootNode,x,y,z,dx,dy,dz);
  }

  // Biot–Savart for a finite bound segment plus two semi-infinite wake rays.
  // Add a finite vortex core in squared cross-product denominators.
  function horseshoe(v,p,U,x,y,z,strength) {
    const ax=x-p.a.x,ay=y-p.a.y,az=z-p.a.z,bx=x-p.b.x,by=y-p.b.y,bz=z-p.b.z;
    const na=1/Math.sqrt(ax*ax+ay*ay+az*az+p.core2),nb=1/Math.sqrt(bx*bx+by*by+bz*bz+p.core2);
    const kx=p.dy*az-p.dz*ay,ky=p.dz*ax-p.dx*az,kz=p.dx*ay-p.dy*ax;
    const k=(p.dx*(ax*na-bx*nb)+p.dy*(ay*na-by*nb)+p.dz*(az*na-bz*nb))/
      (kx*kx+ky*ky+kz*kz+p.core2*p.len2);
    const a1=U.y*az-U.z*ay,a2=U.z*ax-U.x*az,a3=U.x*ay-U.y*ax;
    const b1=U.y*bz-U.z*by,b2=U.z*bx-U.x*bz,b3=U.x*by-U.y*bx;
    const ka=(1+(U.x*ax+U.y*ay+U.z*az)*na)/(a1*a1+a2*a2+a3*a3+p.core2);
    const kb=(1+(U.x*bx+U.y*by+U.z*bz)*nb)/(b1*b1+b2*b2+b3*b3+p.core2);
    v.x+=strength*(kx*k+b1*kb-a1*ka);v.y+=strength*(ky*k+b2*kb-a2*ka);v.z+=strength*(kz*k+b3*kb-a3*ka);
  }

  function strengths(panels,body,U) {
    const matrix=panels.map(p=>{
      const {x,y,z}=p.cp,n=p.normal,v={...U};
      body?.addSources(v,x,y,z);body?.correct(v,x,y,z);
      const row=panels.map(q=>{
        const f={x:0,y:0,z:0};horseshoe(f,q,U,x,y,z,INV4PI);
        return f.x*n.x+f.y*n.y+f.z*n.z;
      });
      row.push(-(v.x*n.x+v.y*n.y+v.z*n.z+p.camberOffset));return row;
    });
    const n=matrix.length;
    for(let j=0;j<n;j++){
      let best=j;
      for(let i=j+1;i<n;i++)if(Math.abs(matrix[i][j])>Math.abs(matrix[best][j]))best=i;
      if(Math.abs(matrix[best][j])<1e-9)return false;
      [matrix[j],matrix[best]]=[matrix[best],matrix[j]];
      const d=matrix[j][j];for(let k=j;k<=n;k++)matrix[j][k]/=d;
      for(let i=0;i<n;i++){
        if(i===j)continue;const f=matrix[i][j];
        for(let k=j;k<=n;k++)matrix[i][k]-=f*matrix[j][k];
      }
    }
    panels.forEach((p,i)=>{p.gamma=matrix[i][n];});
    return true;
  }

  function solve(model,settings={}) {
    const speed=settings.speed??10,alpha=settings.alpha??0,beta=settings.beta??0,rho=settings.rho??1.225;
    const low=!!settings.lowDetail;
    const grade=Number(settings.grade);
    const density=settings.density || (grade>0&&grade<=6?"low":grade>=9?"high":"normal");
    const seedRegion=["wing","wake"].includes(settings.seed)?settings.seed:"volume";
    const U={x:Math.cos(alpha)*Math.cos(beta),y:Math.sin(beta),z:Math.sin(alpha)*Math.cos(beta)};
    const result={mode:"attached",description:caption,referenceSpeed:speed,rho,density,seed:seedRegion,freestream:U,
      lines:[],range:[0,0],panels:[],excluded:"Струя винта, след шасси и аэродинамика импортированных деталей не рассчитываются."};
    const stop=(mode,description)=>Object.assign(result,{mode,description});
    if(![alpha,beta,speed,rho].every(Number.isFinite)||rho<=0||speed<0)return stop("unsupported","Нужны конечные углы, положительная плотность и скорость от нуля.");
    if(speed===0)return stop("still","Поток остановлен. Относительная скорость не определена.");
    if(Math.abs(beta)>15*RAD)return stop("unsupported","Скольжение больше 15°. Линейная модель выходит за область применимости.");
    const w=model.wing,t=model.tail,foil=(VZ.core.effectiveAirfoil?VZ.core.effectiveAirfoil(w):null)||VZ.core.AIRFOILS[w.airfoil],g=VZ.core.wingGeometry(model);
    const upper=model.upperWing?.installed?VZ.core.upperWingGeometry(model):null;
    const upperFoil=upper?((VZ.core.effectiveAirfoil?VZ.core.effectiveAirfoil(model.upperWing):null)||VZ.core.AIRFOILS[model.upperWing.airfoil]):null;
    if(!(g.installedArea+(upper?.installedArea||0))&&seedRegion!=="volume")return stop("unsupported","Установите консоль крыла, чтобы исследовать её поверхность или законцовочный след.");
    const controls=settings.controls;
    let offsets;
    if(controls!==undefined){
      if(!controls||typeof controls!=="object"||Array.isArray(controls))
        return stop("unsupported","Нужны углы отклонения рулей в радианах.");
      const {flap=0,aileron=0,elevator=0,rudder=0}=controls;
      if(![flap,aileron,elevator,rudder].every(Number.isFinite)||flap<0||flap>30*RAD||
        [aileron,elevator,rudder].some(angle=>Math.abs(angle)>20*RAD))
        return stop("unsupported","Закрылки допускают 0…30°, элероны и рули — от −20° до 20°.");
      offsets={wingL:.35*(flap+aileron),wingR:.35*(flap-aileron),htail:-.5*elevator,vtail:-.5*rudder};
      offsets.upperWingL=offsets.wingL;
      offsets.upperWingR=offsets.wingR;
    }
    function stalledWing(wing,geometry,airfoil){
      if(!geometry?.installedArea)return false;
      return ["left","right"].some(side=>{
        if(!geometry[side].reach)return false;
        const effective=alpha+wing.incidence+(side==="left"?offsets.wingL:offsets.wingR);
        const twists=wing.spanSections?.[side]?.map(row=>row.twist)??[0,wing.twist||0];
        return twists.some(twist=>Math.abs(effective+twist)>=airfoil.stall);
      });
    }
    const wingAngle=VZ.core.spanMaxAngle(w,g,alpha);
    const upperAngle=upper?Math.abs(alpha+model.upperWing.incidence):0;
    const stalled=offsets ? stalledWing(w,g,foil)||stalledWing(model.upperWing,upper,upperFoil)||
      (t.installed&&(Math.abs(alpha+t.hIncidence+offsets.htail)>=16*RAD||
        Math.abs(Math.atan2(U.y,U.x)+offsets.vtail)>=16*RAD)) :
      (g.installedArea>0&&wingAngle>=foil.stall)||
      (upper?.installedArea>0&&upperAngle>=upperFoil.stall)||
      (t.installed&&Math.abs(alpha+t.hIncidence)>=16*RAD);
    if(stalled)return stop("separated","Критический местный угол несущей поверхности. Модель присоединённого потока неприменима.");
    if(Math.abs(alpha)>18*RAD)return stop("unsupported","Угол атаки больше 18°. Модель малых углов неприменима.");
    const wingStrips=settings.spanPanelsPerSide??(low?3:6);
    if(!Number.isInteger(wingStrips)||wingStrips<1||wingStrips>48)
      return stop("unsupported","Число базовых панелей на консоль должно быть целым от 1 до 48.");
    const body=settings.includeFuselage===false?null:makeBody(model.fuselage,U);
    if(!body)result.description="Расчёт присоединённого потока без фюзеляжа. Несущие поверхности моделируются вихревыми панелями.";
    const surfaces=makeSurfaces(model,g,foil,low,wingStrips,upper,upperFoil),panels=surfaces.panels;
    // Model hinge effectiveness by rotating only the tangency normal. Wake
    // direction and bound filaments still follow the undeformed geometry.
    if(offsets)for(const p of panels){
      const angle=offsets[p.name];
      if(!angle)continue;
      const n=p.normal,lateral=p.name==="vtail"?"y":"z";
      const c=Math.cos(angle),s=Math.sin(angle),oldX=n.x;
      n.x=c*oldX+s*n[lateral];
      n[lateral]=c*n[lateral]-s*oldX;
    }
    if(!strengths(panels,body,U))return stop("unsupported","Не удалось устойчиво рассчитать циркуляцию для этой геометрии.");
    result.spanPanelsPerSide=wingStrips;
    result.panels=panels.map(p=>({surface:p.name,a:p.a,b:p.b,circulation:p.gamma*speed}));
    const obstacles=(x,y,z)=>body?.inside(x,y,z)||surfaces.inside(x,y,z);
    function velocityAt(x,y,z) {
      const v={...U};body?.addSources(v,x,y,z);
      for(const p of panels)if(Math.abs(p.gamma)>1e-12)horseshoe(v,p,U,x,y,z,p.gamma*INV4PI);
      body?.correct(v,x,y,z);v.ratio=magnitude(v.x,v.y,v.z);return v;
    }
    result.velocityAt=velocityAt;result.inside=obstacles;
    if(settings.streamlines===false)return result;
    const meshHit=meshBlocker(model);
    const L=model.fuselage.length, left=Math.max(g.left.reach,upper?.left.reach||0,t.installed?t.hSpan/2:0,(body?.width??0)*2);
    const right=Math.max(g.right.reach,upper?.right.reach||0,t.installed?t.hSpan/2:0,(body?.width??0)*2);
    const chord=Math.max(g.mac||0,upper?.mac||0,L*.085),span=Math.max(left,right);
    const xmin=-.31*L, tail=t.installed?model.fuselage.tailStation+Math.max(1.15*t.hChord,1.1*t.vChord):0;
    const xmax=Math.max(L,g.rootTE.x,g.tipTE.x,upper?.rootTE.x||0,upper?.tipTE.x||0,tail)+.52*Math.max(L,span);
    const refX=g.installedArea>0?g.rootLE.x+.3*chord:upper?.installedArea>0?upper.rootLE.x+.3*chord:L*.48;
    const levels=low?0:density==="high"?2:density==="low"?0:1;
    const nY=[5,7,11][levels],nZ=[3,5,7][levels],totalSteps=[43,68,87][levels];
    const step=(xmax-xmin)/totalSteps,lines=result.lines;
    let min=Infinity,max=0;
    const seeds=[];
    for(let iz=0;seedRegion==="volume"&&iz<nZ;iz++){
      const tZ=2*iz/(nZ-1)-1;
      for(let iy=0;iy<nY;iy++){
        const tY=2*iy/(nY-1)-1, y=tY*(tY<0?left:right)*1.12;
        const zMid=upper ? ((w.mountZ||0)+(model.upperWing.mountZ||0))*.5 : w.mountZ||0;
        const z=zMid+Math.abs(y)*Math.tan(w.dihedral)+tZ*Math.max(chord*.92,(body?.height??0)*2.8,
          upper ? Math.abs((model.upperWing.mountZ||0)-(w.mountZ||0))*.75+chord*.25 : 0);
        seeds.push({y,z});
      }
    }
    for(const sign of body&&seedRegion==="volume"?[-1,1]:[]) {
      seeds.push({y:sign*body.width*1.35,z:0},{y:sign*body.width*.7,z:body.height*.98});
    }
    // Place physical probes close to each installed half-wing. Integrate both
    // upstream and downstream from a probe so the resulting streamline really
    // passes near the chosen surface or through the tip wake.
    for(const s of surfaces.surfaces.filter(p=>["wingL","wingR","upperWingL","upperWingR"].includes(p.name))){
      const stations=seedRegion==="volume" ? (low?[.55,.94]:[.39,.74,.96])
        : seedRegion==="wing" ? (levels===0?[.18,.45,.72,.94]:levels===1?[.12,.29,.48,.67,.83,.96]:[.10,.22,.35,.48,.6,.72,.83,.92,.98]) : [];
      for(const t of stations){
        const sec=s.section(t);if(!sec)continue;
        const f=.28,zc=sec.z+sec.c*(4*sec.camber*f*(1-f)-(f-.25)*Math.sin(sec.i));
        const gap=sec.custom?sec.thick+.035*sec.c : (.032+.5*(sec.thick/sec.c))*sec.c;
        const heights=seedRegion==="wing"&&levels>0 ? [-2,-1,1,2] : [-1,1];
        for(const h of heights)seeds.push({x:sec.le+sec.c*f,y:sec.at,z:zc+h*gap});
      }
      if(seedRegion!=="wing"){
        const sec=s.section(.9999);if(!sec)continue;
        const rings=seedRegion==="wake"?(levels===0?[.105]:[.095,.19]):[.11];
        const angles=seedRegion==="wake"?(levels===0?8:levels===1?12:16):4;
        // The wake leaves the quarter-chord filament in direction U. Probe a
        // ring around each actual wake axis, moving with both alpha and beta.
        const runX=.95*sec.c, centerX=sec.le+.25*sec.c+runX;
        const centerY=sec.at+runX*U.y/U.x,centerZ=sec.z+runX*U.z/U.x;
        for(const r of rings)for(let k=0;k<angles;k++){
          const angle=(k+.5)*2*PI/angles,dy=r*sec.c*Math.cos(angle)*Math.sign(s.span),dz=r*sec.c*Math.sin(angle);
          seeds.push({x:centerX,y:centerY+dy,z:centerZ+dz});
        }
      }
    }
    function integrate(x,y,z,signedStep,limit) {
      const line=[];
      const count=Math.ceil(Math.abs((limit-x)/signedStep));
      for(let i=0;i<=count;i++) {
        if(obstacles(x,y,z))break;
        const v=velocityAt(x,y,z);
        if(v.x<.08||!Number.isFinite(v.ratio))break;
        line.push({x,y,z,ratio:v.ratio});
        if(i===count)break;
        const dx=Math.sign(signedStep)*Math.min(Math.abs(signedStep),Math.abs(limit-x));
        const mid=velocityAt(x+.5*dx,y+.5*dx*v.y/v.x,z+.5*dx*v.z/v.x);
        if(mid.x<.08)break;
        const dy=dx*mid.y/mid.x,dz=dx*mid.z/mid.x;
        // Stop a path that intersects a solid between two integration points.
        // Refine the test near thin surfaces, including at their leading edges.
        let blocked=meshHit&&meshHit(x,y,z,dx,dy,dz);
        for(let k=1;k<=6;k++)if(obstacles(x+dx*k/6,y+dy*k/6,z+dz*k/6)){blocked=true;break;}
        if(blocked)break;
        x+=dx;y+=dy;z+=dz;
      }
      return line;
    }
    for(const seed of seeds) {
      let line;
      if(seed.x===undefined)line=integrate(xmin,seed.y+(xmin-refX)*U.y/U.x,seed.z+(xmin-refX)*U.z/U.x,step,xmax);
      else{
        const probeStep=Math.min(step,.13*chord);
        const upstream=integrate(seed.x,seed.y,seed.z,-probeStep,xmin);
        upstream.shift();upstream.reverse();
        line=upstream.concat(integrate(seed.x,seed.y,seed.z,probeStep,xmax));
      }
      if(line.length>=2){lines.push(line);for(const p of line){min=Math.min(min,p.ratio);max=Math.max(max,p.ratio);}}
    }
    result.range=Number.isFinite(min)?[min,max]:[0,0];
    return result;
  }
  // Primary formulation references: Drela/Youngren, AVL User Primer, §§ 2–3
  // https://web.mit.edu/drela/Public/web/avl/AVL_User_Primer.pdf
  // MIT Unified Engineering, Fluids Lecture 15 (cylinder/doublet superposition).
  // https://web.mit.edu/16.unified/www/FALL/fluids/Lectures/f15.pdf
  VZ.airflowVolume={solve};
})(globalThis);
