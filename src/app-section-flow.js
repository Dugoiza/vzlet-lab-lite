(function (root) {
  "use strict";
  // Ideal, incompressible 2-D flow mapped from a circle through z = w + 1/w.
  // The circle passes through +1. Circulation makes the velocity finite there.
  function surface(camber, alpha, thin) {
    const x0 = thin ? -0.015 : -0.09, y0 = 2 * camber;
    const radius = Math.hypot(1 - x0, y0);
    const trailingAngle = Math.atan2(-y0, 1 - x0);
    const circulation = 2 * Math.sin(alpha - trailingAngle);
    const points = [];
    for (let i = 0; i < 160; i++) {
      const theta = trailingAngle + (i + 0.5) * Math.PI / 80;
      const x = x0 + radius * Math.cos(theta), y = y0 + radius * Math.sin(theta);
      const r2 = x*x + y*y;
      const dx = 1 - (x*x - y*y)/(r2*r2), dy = 2*x*y/(r2*r2);
      const tangential = -2*Math.sin(theta-alpha) - circulation;
      const ratio = Math.abs(tangential) / Math.hypot(dx,dy);
      points.push({x:x*(1+1/r2),y:y*(1-1/r2),cp:1-ratio*ratio});
    }
    const left = Math.min(...points.map(p=>p.x)), chord = 2-left;
    return points.map(p=>({x:(p.x-left)/chord,y:p.y/chord,cp:p.cp}));
  }
  // Prandtl lifting line, sine-series collocation on the actual wing outline.
  // Local section angles are in radians. The model assumes attached flow.
  function liftingLine(model,alpha,speed,rho,{harmonics=15}={}) {
    if(!Number.isInteger(harmonics)||harmonics<1||harmonics>63)throw RangeError("Expected 1–63 lifting-line harmonics");
    const VZ=root.VZ, wing=model.wing, foil=VZ.core.AIRFOILS[wing.airfoil];
    if(!wing.leftInstalled || !wing.rightInstalled || Math.abs(alpha)>=foil.stall) return null;
    const g=VZ.core.wingGeometry(model), pts=VZ.planform.flatten(g.planform,32);
    if(wing.spanSections&&VZ.core.spanMaxAngle(wing,g,alpha)>=foil.stall)return null;
    const left=Math.min(...pts.map(p=>p.y))*wing.leftSpanScale/1000;
    const right=Math.max(...pts.map(p=>p.y))*wing.rightSpanScale/1000;
    const b=right-left, center=(right+left)/2, n=harmonics;
    const matrix=[];
    for(let j=1;j<=n;j++){
      const t=Math.PI*j/(n+1), y=center-b*Math.cos(t)/2;
      const side=y<0?"left":"right",span=VZ.core.spanSection(wing,g,side,Math.abs(y)/g[side].reach);
      const section=VZ.planform.chordAt(pts,y*1000/(y<0?wing.leftSpanScale:wing.rightSpanScale));
      const chord=span?.chord??(section?(section[1]-section[0])/1000:0);
      if(chord<.00001) return null;
      const row=Array.from({length:n},(_,i)=>Math.sin((i+1)*t)*(4*b/(foil.clSlope*chord)+(i+1)/Math.sin(t)));
      const angle=alpha+(span?.pitch??(wing.twist||0)*Math.abs(Math.cos(t)));
      if(span&&Math.abs(angle)>=foil.stall)return null;
      row.push(angle+foil.cl0/foil.clSlope);
      matrix.push(row);
    }
    for(let i=0;i<n;i++){
      let pivot=i;
      for(let j=i+1;j<n;j++)if(Math.abs(matrix[j][i])>Math.abs(matrix[pivot][i]))pivot=j;
      if(Math.abs(matrix[pivot][i])<1e-12)return null;
      [matrix[i],matrix[pivot]]=[matrix[pivot],matrix[i]];
      const d=matrix[i][i];
      for(let k=i;k<=n;k++)matrix[i][k]/=d;
      for(let j=0;j<n;j++){
        if(j===i)continue;
        const f=matrix[j][i];
        for(let k=i;k<=n;k++)matrix[j][k]-=f*matrix[i][k];
      }
    }
    const coeff=matrix.map(row=>row[n]), ar=b*b/g.installedArea;
    const cl=Math.PI*ar*coeff[0], cdi=Math.PI*ar*coeff.reduce((s,a,i)=>s+(i+1)*a*a,0);
    const span=Array.from({length:65},(_,j)=>{
      const t=Math.PI*j/64;
      const gamma=2*b*speed*coeff.reduce((s,a,i)=>s+a*Math.sin((i+1)*t),0);
      return {x:center-b*Math.cos(t)/2,y:rho*speed*gamma};
    });
    return {cl,cdi,span,lift:.5*rho*speed*speed*g.installedArea*cl};
  }
  // Tropospheric curve fit, NASA Glenn Beginner's Guide, metric atmosphere.
  function densityAt(altitude) {
    const kelvin = 15.04 - .00649 * altitude + 273.1;
    return 101.29 * (kelvin / 288.08) ** 5.256 / (.2869 * kelvin);
  }
  // Fixed-model balance. Forces are resolved in body/wind axes. Moments use
  // standard aircraft axes (forward, right, down). An optional moment reference
  // is a geometry point in metres (aft, right, up); the default is the model CG.
  function balance(model, speed, rho, alpha, beta, controls, {reference} = {}) {
    const P = root.VZ.physics, C = root.VZ.core;
    const mass = C.massProps(model);
    const origin = reference === undefined ? {x:mass.cgX,y:mass.cgY||0,z:mass.cgZ||0} : reference;
    if (reference !== undefined && (!origin || ![origin.x,origin.y,origin.z].every(Number.isFinite)))
      throw TypeError("Moment reference requires finite x, y, z coordinates in metres");
    const air = P.v3(Math.cos(alpha)*Math.cos(beta),Math.sin(beta),-Math.sin(alpha)*Math.cos(beta));
    const liftAxis = P.v3(Math.sin(alpha),0,Math.cos(alpha));
    const velocity = P.mul(air,speed);
    let force = P.v3(0,0,0), moment = P.v3(0,0,0);
    for (const s of P.buildSurfaces(model)) {
      s.signedLift = true;
      if (s.kind === "wing") {
        const side = s.id.endsWith("L") ? -1 : 1;
        const geometry = s.id.startsWith("upperWing") ? model.upperWing : model.wing;
        if(!geometry.spanSections)s.normal = P.v3(0,-side*Math.sin(geometry.dihedral),Math.cos(geometry.dihedral));
        s.incidence += .35 * (controls.flap - side * controls.aileron);
      } else if (s.kind === "htail") s.incidence -= .5 * controls.elevator;
      else if (s.kind === "vtail") s.incidence -= .5 * controls.rudder;
      const f = P.surfaceForce(s,velocity,rho).F;
      force = P.add(force,f);
      const lever = P.v3(origin.x-s.pos.x,s.pos.y-origin.y,origin.z-s.pos.z);
      moment = P.add(moment,P.cross(lever,P.v3(f.x,f.y,-f.z)));
    }
    return {lift:P.dot(force,liftAxis),drag:-P.dot(force,air),side:force.y,moment,mass:mass.total,cg:mass.cgX};
  }
  function vortexBalance(model,speed,rho,alpha,beta,controls={}, {reference}={}) {
    const {physics:P,core:C,airflowVolume}=root.VZ;
    const method="vortex-surface-balance-v1";
    const unsupported=description=>({method,mode:"unsupported",description});
    if(![speed,rho,alpha,beta].every(Number.isFinite))
      return unsupported("Задайте конечные углы, скорость и плотность воздуха.");
    const mass=C.massProps(model);
    const origin=reference===undefined?P.v3(mass.cgX,mass.cgY??0,mass.cgZ??0):reference;
    if(!origin||![origin.x,origin.y,origin.z].every(Number.isFinite))
      return unsupported("Задайте конечные координаты точки отсчёта момента в метрах.");
    // The tube defines beta from aircraft velocity; the solver takes the
    // oncoming flow's lateral component in geometry axes (aft, right, up).
    const flow=airflowVolume.solve(model,{speed,rho,alpha,beta:-beta,controls,
      spanPanelsPerSide:12,includeFuselage:true,streamlines:false});
    if(flow.mode!=="attached")return {method,mode:flow.mode,description:flow.description};
    if(!flow.panels.length)return unsupported("Установите крыло или оперение для расчёта нагрузок.");
    let force=P.v3(0,0,0),torque=P.v3(0,0,0);
    // Near-field Kutta–Joukowski load at the bound filament's midpoint.
    for(const {a,b,circulation} of flow.panels){
      const mid=P.mul(P.add(a,b),.5);
      const velocity=flow.velocityAt(mid.x,mid.y,mid.z);
      const load=P.mul(P.cross(velocity,P.sub(b,a)),rho*speed*circulation);
      force=P.add(force,load);
      torque=P.add(torque,P.cross(P.sub(mid,origin),load));
    }
    const lift=P.dot(force,P.v3(-Math.sin(alpha),0,Math.cos(alpha)));
    const drag=P.dot(force,flow.freestream);
    const moment=P.v3(-torque.x,torque.y,-torque.z);
    if(![lift,drag,force.y,...Object.values(moment),mass.total,mass.cgX].every(Number.isFinite))
      return unsupported("Не удалось получить конечные нагрузки. Проверьте геометрию и параметры потока.");
    return {method,mode:"attached",lift,drag,side:force.y,moment,mass:mass.total,cg:mass.cgX};
  }
  root.VZ.sectionFlow = { surface,liftingLine,densityAt,balance,vortexBalance };
})(globalThis);
