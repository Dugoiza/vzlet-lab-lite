(function (root) {
  "use strict";
  const VZ = root.VZ;
  const C = VZ.core;
  const P = VZ.physics;
  const stepSeconds = 1 / 240;
  const neutral = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
  const defaultCourse = { start: { x: -45, y: 0 }, headingDegrees: 0, target: { x: 18, y: 0 }, pilot: { x: -31, y: -11 } };
  const courseWeather = { speed: 2, bearing: 295, gust: 0.8 };
  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  const legacyEngine="vzlet-uch-dere/1",gearEngine="vzlet-uch-dere/2-gear",linkageEngine="vzlet-uch-dere/3-linkage";
  const wiringEngine="vzlet-uch-dere/4-wiring";
  const aileronEngine="vzlet-uch-dere/5-ailerons";
  const meshTyreContact="tyre-mesh/1";
  const jamModel="servo-hold/1";
  const thrustLossModel="thrust-limit/1";
  const jamNames={pitch:"Руль высоты",yaw:"Руль направления",roll:"Элероны"};
  const hasLinkages=model=>Object.keys(model.tail.linkages??{}).length>0;
  const engineFor=(model,wheelSetup)=>model.aileronDrive?aileronEngine:model.wiring?wiringEngine:
    hasLinkages(model)?linkageEngine:wheelSetup?gearEngine:legacyEngine;

  function connectedControls(model,aileronServo){
    if(!model.wiring)return {battery:false,receiver:false,motor:false,channels:{roll:false,pitch:false,yaw:false}};
    const {power}=VZ.wiring.inspect(model);
    for(const axis of ["pitch","yaw"]){
      const servo=VZ.tailLinkage.config(model,axis)?.servoId;
      power.channels[axis]=power.channels[axis]&&servo===model.wiring.channels[axis]?.partId;
    }
    if(aileronServo!==undefined){
      const roll=model.wiring.channels.roll;
      power.channels.roll=power.channels.roll&&roll?.partId===aileronServo;
    }
    return power;
  }

  function availableJams(model,engine=engineFor(model)){
    const physicalRoll=engine===aileronEngine;
    const wired=physicalRoll||engine===wiringEngine;
    if(!wired&&engine!==linkageEngine)return [];
    const actuator=physicalRoll?VZ.ailerons.actuator(model):null;
    const power=wired?connectedControls(model,physicalRoll?(actuator?.servoId??null):undefined):null;
    const result=["pitch","yaw"].filter(axis=>(!power||power.channels[axis])&&VZ.tailLinkage.inspect(model,axis)?.ok);
    if(power?.channels.roll&&Object.keys(actuator?.sides??{}).length)result.push("roll");
    return result;
  }

  function validJam(spec){
    return spec?.model===jamModel&&Object.hasOwn(jamNames,spec.axis)&&Number.isSafeInteger(spec.tick)&&
      spec.tick>=Math.round(.2/stepSeconds)&&spec.tick<=Math.round(20/stepSeconds);
  }

  function canLoseThrust(model,engine=engineFor(model)){
    return C.propThrust(model.prop,1)>0&&
      (engine!==wiringEngine&&engine!==aileronEngine||VZ.wiring.inspect(model).power.motor);
  }

  function validThrustLoss(spec){
    return spec?.model===thrustLossModel&&Number.isSafeInteger(spec.delayTicks)&&
      spec.delayTicks>=Math.round(.2/stepSeconds)&&spec.delayTicks<=Math.round(20/stepSeconds)&&
      Number.isFinite(spec.remaining)&&spec.remaining>=0&&spec.remaining<1;
  }

  function thrustLossDue(run){
    return run.thrustLossSpec&&!run.thrustLoss&&run.phase==="air"&&run.airTicks===run.thrustLossSpec.delayTicks;
  }

  function activateJam(run){
    const {axis,tick}=run.jamSpec;
    if(run.jamStep++!==tick)return;
    const shaftDeg=(axis==="roll"?run.ailerons:run.actuation[axis]).shaftDeg;
    run.jam={axis,tick,shaftDeg};
  }

  function linkageDeflection(actuator,shaftDeg){
    const surfaceDeg=actuator.solve(shaftDeg);
    return {surfaceDeg,effectiveDeg:surfaceDeg*actuator.effect*(.85-.43*Math.abs(surfaceDeg)*C.D2R)};
  }

  function terrain(grid) {
    const { minX, minY, step, width, height, heights } = grid;
    return {
      version: "uch-dere-heightfield/1",
      course: grid.course || defaultCourse,
      mapViewport: grid.mapViewport,
      contains(x, y) {
        return x >= minX && y >= minY &&
          x <= minX + step * (width - 1) && y <= minY + step * (height - 1);
      },
      at(x, y) {
        const fx = clamp((x - minX) / step, 0, width - 1);
        const fy = clamp((y - minY) / step, 0, height - 1);
        const i = Math.min(width - 2, Math.floor(fx));
        const j = Math.min(height - 2, Math.floor(fy));
        const k = j * width + i;
        const u = fx - i;
        const v = fy - j;
        const near = heights[k] + (heights[k + 1] - heights[k]) * u;
        const far = heights[k + width] + (heights[k + width + 1] - heights[k + width]) * u;
        return near + (far - near) * v;
      }
    };
  }

  function windAt(weather, t, out = P.v3(0, 0, 0)) {
    const angle = (90 - weather.bearing) * C.D2R;
    const pulse = 0.64 * Math.sin(t * 0.89) + 0.25 * Math.sin(t * 2.17) + 0.11 * Math.sin(t * 4.31);
    const speed = weather.speed + weather.gust * pulse;
    const side = weather.gust * 0.22 * Math.sin(t * 1.32 + 0.4);
    out.x = speed * Math.cos(angle) - side * Math.sin(angle);
    out.y = speed * Math.sin(angle) + side * Math.cos(angle);
    out.z = weather.gust * (0.23 * Math.sin(t * 1.53) + 0.12 * Math.sin(t * 3.52 + 0.7));
    return out;
  }

  function contactAt(run,pos,q){
    if(run.airframe)return VZ.fieldAirframe.supportAt(run,pos,q);
    const {ground,mass,wheelSetup}=run;
    let contact={height:ground.at(pos.x,pos.y)+run.bodyClearance,wheel:null};
    for(const wheel of run.propContact?[...wheelSetup.wheels,run.propContact]:wheelSetup.wheels){
      const p=P.qRotate(q,P.v3(mass.cgX-wheel.position.x,wheel.position.y-mass.cgY,wheel.position.z-mass.cgZ));
      const axis=P.qRotate(q,P.v3(-wheel.axis.x,wheel.axis.y,wheel.axis.z));
      const x0=pos.x+p.x,y0=pos.y+p.y,d=.01;
      const down=P.v3((ground.at(x0+d,y0)-ground.at(x0-d,y0))/(2*d),
        (ground.at(x0,y0+d)-ground.at(x0,y0-d))/(2*d),-1);
      const axial=down.x*axis.x+down.y*axis.y+down.z*axis.z;
      const radial=P.v3(down.x-axial*axis.x,down.y-axial*axis.y,down.z-axial*axis.z);
      const length=Math.hypot(radial.x,radial.y,radial.z),scale=length>1e-8?wheel.radius/length:0;
      for(const side of [-wheel.halfWidth,0,wheel.halfWidth]){
        const x=x0+radial.x*scale+axis.x*side,y=y0+radial.y*scale+axis.y*side;
        const height=ground.at(x,y)-p.z-radial.z*scale-axis.z*side;
        if(height>contact.height)contact={height,wheel:wheel.id};
      }
      const tyre=run.tyreMeshes?.get(wheel.id);
      if(tyre){
        const r=tyre.radius+wheel.halfWidth;
        const terrain=ground.trianglesIn(x0-r,y0-r,x0+r,y0+r);
        const maxHeight=Math.max(...Array.from(terrain,t=>t.maxHeight));
        const depth=tyre.radius*Math.sqrt(Math.max(0,1-axis.z**2))+wheel.halfWidth*Math.abs(axis.z);
        if(maxHeight-p.z+depth>contact.height){
          const points=tyre.verts.map(v=>{
            const point=P.qRotate(q,v);
            return {x:pos.x+point.x,y:pos.y+point.y,z:point.z};
          });
          const height=VZ.fieldGround.meshContact(terrain,points,tyre.faces,contact.height);
          if(height>contact.height)contact={height,wheel:wheel.id};
        }
      }
    }
    return contact;
  }

  const stockGearContact = "airframe-mesh/2";
  const wheelRollout = "wheel-rollout/1";
  const usesAirframeContact = id => id === VZ.fieldAirframe.version || id === stockGearContact;
  const stockGearRestDegrees = 3;

  // Surveyed start points. Keep previous sites here when adding a course for a later terrain.
  const meadowSites = {
    departure: { x: -38, y: 26, headingDegrees: -24 },
    approach: { x: -32, y: 34, headingDegrees: -32 }
  };

  function meadowDeparture(ground, start, mode, weather) {
    if (start === "roll" || mode === "range" || ground.version !== "uch-dere-expanse/5") return undefined;
    const site = mode === "landing" ? meadowSites.approach : meadowSites.departure;
    return start === "hand" ? {...site, wind: windAt(weather, 0)} : {...site};
  }

  function createRun(model, ground, start, altitude, speed = 10, engine, contactModel, sceneryModel, jamSpec, thrustLossSpec, departure, wheelModel, rolloutModel) {
    const useAirframe=!!VZ.fieldAirframe&&(usesAirframeContact(contactModel)||contactModel===undefined&&!!ground.trianglesIn);
    let scenery;
    if(useAirframe&&VZ.fieldSweep&&sceneryModel!==null){
      for(let source=ground.scenery;source;source=source.legacy){
        const id=source.version??VZ.fieldSweep.version;
        if(sceneryModel!==undefined&&id!==sceneryModel)continue;
        if(VZ.fieldSweep.supports(id)&&typeof source.trianglesIn==="function")scenery=source;
        if(!scenery)throw Error("Версия геометрии объектов Полигона не поддерживается.");
        break;
      }
    }
    if(sceneryModel!=null&&!scenery)throw Error("Для записи требуется другая версия геометрии объектов Полигона.");
    const mass = C.massProps(model);
    const wheelSetup=VZ.gearAssembly?.active(model)?VZ.gearAssembly.inspect(model,mass):null;
    const propContact=wheelSetup&&model.prop.installed?{id:null,position:P.v3(VZ.gearAssembly.propX(model),0,0),
      axis:P.v3(1,0,0),radius:VZ.gearAssembly.propRadius(model),halfWidth:0}:null;
    const gear=wheelSetup?wheelSetup.roll:model.gear.installed;
    const bodyClearance=model.fuselage.height*.5+.014+mass.cgZ;
    const tyreMeshes=!useAirframe&&wheelSetup&&ground.trianglesIn&&contactModel!==null?new Map(wheelSetup.wheels.map(wheel=>{
      const G=VZ.partGeometry,part=G.resolvedPart(model.parts.find(p=>p.id===wheel.id),model);
      const mesh=G.mesh(part);
      return [wheel.id,{radius:Math.max(part.size.x,part.size.y)/2,
        verts:mesh.verts.map(v=>P.v3(mass.cgX-v.x,v.y-mass.cgY,v.z-mass.cgZ)),faces:mesh.faces.map(f=>f.v)}];
    })):null;
    let clearance=model.fuselage.height*.5+(gear ? .065 : .014);
    const origin = departure ? {x: departure.x, y: departure.y} : ground.course.start;
    const heading = (departure?.headingDegrees ?? ground.course.headingDegrees) * C.D2R;
    const groundHeight = ground.at(origin.x, origin.y);
    const rollPitch=wheelSetup?0:stockGearRestDegrees*C.D2R;
    const attitude=P.qFromEuler(0,start==="roll"?rollPitch:4*C.D2R,-heading);
    const groundContact=wheelSetup?contactAt({ground,mass,wheelSetup,bodyClearance,propContact,tyreMeshes},origin,P.qFromEuler(0,0,-heading)):null;
    if(groundContact)clearance=groundContact.height-groundHeight;
    const wing = C.wingGeometry(model);
    const upperWing = model.upperWing?.installed ? C.upperWingGeometry(model) : null;
    const foil = C.AIRFOILS[model.wing.airfoil] || C.AIRFOILS.classic;
    const upperFoil = upperWing ? (C.AIRFOILS[model.upperWing.airfoil] || C.AIRFOILS.classic) : null;
    const trimSpeed = 8.3;
    const liftingArea = wing.installedArea + (upperWing?.installedArea || 0);
    const requiredCl = mass.total * C.G0 / (0.5 * C.RHO0 * trimSpeed ** 2 * Math.max(0.005, liftingArea));
    const lowerLift0 = model.wing.spanSections?["left","right"].reduce((sum,side)=>{
      const s=C.spanMean(model.wing,wing,side);
      return sum+(s?wing[side].area*(foil.cl0+foil.clSlope*s.pitch):0);
    },0):wing.installedArea*(foil.cl0 + foil.clSlope*model.wing.incidence);
    const upperLift0 = upperWing ? upperWing.installedArea*(upperFoil.cl0 + upperFoil.clSlope*model.upperWing.incidence) : 0;
    const cl0 = (lowerLift0 + upperLift0)/Math.max(liftingArea,0.005);
    const clSlope = (wing.installedArea*foil.clSlope + (upperWing?.installedArea||0)*(upperFoil?.clSlope||0))/Math.max(liftingArea,0.005);
    const trim = clamp((requiredCl - cl0) / Math.max(clSlope,0.001) + 0.014, 0.018, 0.16);
    const height = start === "roll" ? clearance : start === "hand" ? 1.65 : altitude;
    const movingSpeed = start === "roll" ? 0 : speed;
    const initialWind = departure?.wind ?? P.v3(0, 0, 0);
    const state = P.initialState({
      pos: P.v3(origin.x, origin.y, groundHeight + height),
      vel: P.v3(Math.cos(heading) * movingSpeed + initialWind.x, Math.sin(heading) * movingSpeed + initialWind.y, initialWind.z)
    });
    state.q = attitude;
    const run = {
      model, mass, ground, clearance, state, gear, groundHeight, trim, origin, wheelSetup,bodyClearance,propContact,tyreMeshes,
      departure, contact:start==="roll"?groundContact:null,
      surfaces: P.buildSurfaces(model),
      env: { rho: C.RHO0, gravity: C.G0, wind: {...initialWind}, wing, upperWing },
      phase: start === "roll" ? "roll" : "air",
      airborne: 0, range: 0, maxAltitude: Math.max(0, height - clearance), maxSpeed: 0,
      info: { speed: start === "roll" ? 0 : speed, lift: 0 },
      trail: [P.v3(state.pos.x, state.pos.y, state.pos.z)],
      nextPoint: 0.12,
      touchdown: null,
      result: null
    };
    run.engine=engine??engineFor(model,wheelSetup);
    if(run.engine===wiringEngine)run.wiring=connectedControls(model);
    if(run.engine===aileronEngine){
      run.rollActuator=VZ.ailerons.actuator(model);
      run.wiring=connectedControls(model,run.rollActuator?.servoId??null);
      run.env.aileronPanels=[];
      for(const side of ["left","right"]){
        const wingId=side==="left"?"wingL":"wingR";
        const wingSurface=run.surfaces.find(s=>s.id===wingId);
        if(!wingSurface)continue;
        for(const panel of run.rollActuator?.sides[side]?.panels??[]){
          // Plain flap, thin-airfoil theory: map x_h/c=(1-cos(theta_h))/2.
          // The local wing polar approximates finite angles and separated flow.
          const theta=Math.acos(clamp(1-2*panel.hingeFraction,-1,1));
          const effect=1-(theta-Math.sin(theta))/Math.PI;
          const surface={...wingSurface,pos:panel.position,area:panel.area,incidence:panel.incidence};
          const sign=side==="left"?-1:1;
          run.env.aileronPanels.push({side,surface,radiansPerDegree:effect*sign*C.D2R});
        }
      }
      updateAilerons(run,neutral,0);
    }
    if(run.engine===linkageEngine||run.wiring){
      run.actuators=VZ.tailLinkage.flightActuators(model);
      run.actuation={};
      run.env.linkageIncidence={};
      updateLinkages(run,neutral,0);
    }
    if(jamSpec){
      if(!validJam(jamSpec)||!availableJams(model,run.engine).includes(jamSpec.axis))throw Error("Для заклинивания нужен рабочий рулевой привод.");
      run.jamSpec={model:jamModel,axis:jamSpec.axis,tick:jamSpec.tick};
      run.jamStep=0;
    }
    if(thrustLossSpec!==undefined){
      if(!validThrustLoss(thrustLossSpec)||!canLoseThrust(model,run.engine))throw Error("Для потери тяги нужна работающая силовая установка и допустимые параметры отказа.");
      run.thrustLossSpec={model:thrustLossModel,delayTicks:thrustLossSpec.delayTicks,remaining:thrustLossSpec.remaining};
      run.thrustLoss=null;
      run.commandedThrottle=0;
      run.inputTick=0;
      run.airTicks=0;
    }
    if(useAirframe){
      const useStockGear=gear&&model.prop.installed&&!wheelSetup&&(contactModel===undefined||contactModel===stockGearContact);
      run.contactModel=useStockGear?stockGearContact:VZ.fieldAirframe.version;
      run.airframe=VZ.fieldAirframe.prepare(run,{legacyStockGear:!useStockGear});
      if(scenery)run.scenery=scenery;
      const pose=P.qFromEuler(0,rollPitch,-heading);
      const support=contactAt(run,origin,pose);
      run.clearance=support.height-groundHeight;
      if(start==="roll"){
        run.contact=support;state.pos.z=support.height;run.trail[0].z=support.height;
      }
      run.maxAltitude=Math.max(0,state.pos.z-groundHeight-run.clearance);
    }
    const wheelSupport = VZ.fieldWheelRock;
    if (wheelModel !== null && wheelSupport && scenery && scenery.version === VZ.fieldSweep.stoneVersion &&
        gear && run.airframe.pieces.some(group => group.wheel)) {
      run.wheelModel = wheelSupport.version;
    }
    if (wheelModel != null && wheelModel !== run.wheelModel) throw Error("Версия модели колёс недоступна для этой записи.");
    if (rolloutModel !== null && useAirframe && gear) run.rolloutModel = wheelRollout;
    if (rolloutModel != null && rolloutModel !== run.rolloutModel) throw Error("Версия модели пробега недоступна для этой записи.");
    return run;
  }

  function updateLinkages(run,controls,dt){
    if(!run.actuators.yaw)run.env.linkageIncidence.yaw=run.wiring?0:clamp(controls.yaw||0,-1,1)*.01;
    for(const [axis,actuator] of Object.entries(run.actuators)){
      const command=clamp(controls[axis]||0,-1,1);
      const data={status:"fault",command,shaftDeg:0,surfaceDeg:0,effectiveDeg:0};
      if(actuator.solve&&(!run.wiring||run.wiring.channels[axis])){
        const previous=run.actuation[axis]?.shaftDeg??0,delta=dt*actuator.rate;
        data.shaftDeg=run.jam?.axis===axis?run.jam.shaftDeg:previous+clamp(-command*actuator.travelDeg-previous,-delta,delta);
        try{
          Object.assign(data,linkageDeflection(actuator,data.shaftDeg));
          data.status="ready";
        }catch{data.shaftDeg=0;}
      }
      run.actuation[axis]=data;
      run.env.linkageIncidence[axis]=(axis==="pitch"?1:-1)*data.effectiveDeg*C.D2R;
    }
  }

  function aileronPosition(mechanism,shaftDeg){
    if(mechanism){
      try{
        const {surfaceDeg}=mechanism.pose(shaftDeg);
        if(Number.isFinite(surfaceDeg))return {status:"ready",surfaceDeg};
      }catch{
        // A linkage can bind between the positions sampled during installation.
      }
    }
    return {status:"fault",surfaceDeg:0};
  }

  function updateAilerons(run,controls,dt){
    const actuator=run.rollActuator,command=clamp(controls.roll||0,-1,1);
    const powered=!!(actuator&&run.wiring.channels.roll);
    const previous=run.ailerons?.shaftDeg??0;
    const shaftDeg=run.jam?.axis==="roll"?run.jam.shaftDeg:
      powered?previous+clamp(-command*actuator.travelDeg-previous,-dt*actuator.rate,dt*actuator.rate):0;
    const state={shaftDeg,command};
    for(const side of ["left","right"])state[side]=aileronPosition(powered&&actuator.sides[side],shaftDeg);
    run.ailerons=state;
    run.env.aileronAngles=state;
  }

  function groundControl(run,controls,axis){
    if(run.wiring&&!run.wiring.channels[axis])return 0;
    const linked=run.actuation?.[axis];
    return linked?clamp(-linked.surfaceDeg/20,-1,1):controls[axis];
  }

  function headingVelocity(yaw,speed){
    return P.v3(Math.cos(yaw)*speed,-Math.sin(yaw)*speed,0);
  }

  function wheelBrakingVelocity(vel,yaw,brakeStepMps,sideStepMps){
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const along=vel.x*c-vel.y*s,across=vel.x*s+vel.y*c;
    const brake=clamp(along,-brakeStepMps,brakeStepMps);
    const side=clamp(across,-sideStepMps,sideStepMps);
    // Share the available tyre load between braking and lateral slip (friction ellipse).
    const scale=1/Math.max(1,Math.hypot(brake/brakeStepMps,side/sideStepMps));
    const alongMps=along-brake*scale,acrossMps=across-side*scale;
    return P.v3(c*alongMps+s*acrossMps,-s*alongMps+c*acrossMps,0);
  }

  function placeOnGround(run, yaw, pitch, velocity, roll = 0) {
    const st = run.state;
    st.q = P.qFromEuler(roll, pitch, yaw);
    if(run.wheelSetup||run.airframe)run.contact=contactAt(run,st.pos,st.q);
    st.pos.z = run.wheelSetup||run.airframe?run.contact.height:run.ground.at(st.pos.x, st.pos.y) + run.clearance;
    st.vel = velocity;
    st.omega = P.v3(0, 0, 0);
  }

  function finish(run, result) {
    run.result = result;
    run.phase = "ended";
    run.trail.push({ ...run.state.pos });
  }

  function supportAllowsLanding(run,contact){
    return !!contact.wheel||!run.gear&&!run.wheelSetup&&contact.part==="fuse";
  }

  function touchdown(run,contact,sink,speed){
    const {state:{pos},origin,ground:{course:{target}}}=run;
    run.range=Math.hypot(pos.x-origin.x,pos.y-origin.y);
    run.touchdown={range:run.range,sink,speed,error:Math.hypot(pos.x-target.x,pos.y-target.y),
      wheel:contact.wheel,part:contact.part,point:contact.point};
  }
  function stopAtImpact(run,contact){
    run.contact=contact;
    run.state.pos.z=contact.height;
    run.state.vel=P.v3(0,0,0);run.state.omega=P.v3(0,0,0);
    finish(run,"hard");
  }

  const quatKeys=["x","y","z","w"];
  const quatDot=(a,b)=>quatKeys.reduce((sum,k)=>sum+a[k]*b[k],0);
  function poseAt(start,end,t){
    const sign=quatDot(start.q,end.q)<0?-1:1;
    return {pos:P.add(start.pos,P.mul(P.sub(end.pos,start.pos),t)),
      q:P.qNorm(Object.fromEntries(quatKeys.map(k=>[k,start.q[k]+(sign*end.q[k]-start.q[k])*t])))};
  }

  function firstContact(run,lastPos,lastQ,lastSupport,endSupport){
    const st=run.state,endPos=st.pos,endQ=st.q;
    if(lastPos.z<=lastSupport.height)return {contact:endSupport,fraction:0};
    let lo=0,hi=1,contact=endSupport;
    for(let i=0;i<(run.scenery?16:8);i++){
      const fraction=(lo+hi)/2;
      const {pos,q}=poseAt({pos:lastPos,q:lastQ},{pos:endPos,q:endQ},fraction);
      const support=VZ.fieldAirframe.supportAt(run,pos,q);
      if(pos.z>support.height){lo=fraction;continue;}
      hi=fraction;contact=support;st.pos=pos;st.q=q;
    }
    return {contact,fraction:hi};
  }

  function interpolatedPose(run,start,end,t){
    if(t===0)return start;
    if(t===1)return end;
    const pose=poseAt(start,end,t);
    const interpolate=(previous,next)=>previous+(next-previous)*t;
    if(end.angles){
      pose.angles=Object.fromEntries(Object.entries(end.angles).map(([axis,row])=>{
        const from=start.angles[axis],actuator=run.actuators[axis];
        if(from.status!=="ready"||row.status!=="ready"||from.shaftDeg===row.shaftDeg)return [axis,row];
        const shaftDeg=interpolate(from.shaftDeg,row.shaftDeg);
        try{
          return [axis,{...row,shaftDeg,...linkageDeflection(actuator,shaftDeg)}];
        }catch{return [axis,row];}
      }));
    }
    if(end.ailerons){
      const shaftDeg=interpolate(start.ailerons.shaftDeg,end.ailerons.shaftDeg);
      const {rollActuator,wiring}=run;
      pose.ailerons={...end.ailerons,shaftDeg};
      for(const side of ["left","right"])pose.ailerons[side]=aileronPosition(wiring.channels.roll&&rollActuator?.sides[side],shaftDeg);
    }
    return pose;
  }

  function sceneryHit(run,start,end,scenery=run.scenery,ignoreContact){
    const {airframe}=run;
    if(!scenery)return null;
    const servoTravel=Math.max(Math.abs((end.ailerons?.shaftDeg??0)-(start.ailerons?.shaftDeg??0)),
      ...Object.entries(end.angles??{}).map(([axis,row])=>Math.abs(row.shaftDeg-(start.angles?.[axis]?.shaftDeg??0))));
    const angle=2*Math.acos(clamp(Math.abs(quatDot(start.q,end.q)),0,1))+servoTravel*C.D2R;
    const segments=Math.max(1,Math.ceil(angle*Math.sqrt(airframe.radius/.0004)));
    const stateAt=t=>interpolatedPose(run,start,end,t);
    let before=start;
    for(let i=0;i<segments;i++){
      const after=stateAt((i+1)/segments);
      const hit=VZ.fieldSweep.sweep(scenery,airframe,group=>[before,after].map(({pos,q,angles,ailerons})=>
        VZ.fieldAirframe.worldPoints(airframe,group,pos,q,angles,ailerons)),before.pos,after.pos,ignoreContact);
      if(hit){
        const fraction=(i+hit.fraction)/segments;
        let pose=stateAt(fraction);
        if(hit.terrainSide){
          const penetrates=({pos,q,...controls})=>{
            const support=VZ.fieldAirframe.supportAt(run,pos,q,false,controls);
            return support && support.height>pos.z+1e-8;
          };
          // The triangle sweep follows a chord. Refine against the rotating mesh
          // and keep its last clear pose when the vertical edge is already under a vertex.
          if(penetrates(pose)){
            let lo=0,hi=fraction;
            pose=start;
            for(let step=0;step<20;step++){
              const middle=(lo+hi)/2, test=stateAt(middle);
              if(penetrates(test))hi=middle;
              else {lo=middle;pose=test;}
            }
          }
        }
        return {...hit,fraction,pose};
      }
      before=after;
    }
    return null;
  }

  function terrainFaces(patches,low,solid){
    const tops=patches.map(t=>({points:[P.v3(t.x,t.y,t.h),P.v3(t.x+t.dx,t.y+t.dy,t.h+t.dh),
      P.v3(t.x+t.ex,t.y+t.ey,t.h+t.eh)]}));
    if(!solid)return tops;
    const sides=[];
    // Include the vertical boundary under each top facet. Internal faces cannot be
    // the first hit when the aircraft starts outside the union of terrain prisms.
    for(const {points} of tops){
      const bottom=Math.min(low,...points.map(p=>p.z))-1e-6;
      for(let i=0;i<points.length;i++){
        const a=points[i],b=points[(i+1)%points.length];
        if(Math.max(a.z,b.z)<low)continue;
        const c=P.v3(a.x,a.y,bottom),d=P.v3(b.x,b.y,bottom);
        const terrainSide=P.norm(P.v3(b.y-a.y,a.x-b.x,0));
        sides.push({points:[a,b,c],terrainSide},{points:[b,d,c],terrainSide});
      }
    }
    return tops.concat(sides);
  }

  function fieldImpact(run,start,end){
    const {ground,airframe}=run,r=airframe.radius+1e-7;
    const query=ground.contactTrianglesIn??ground.trianglesIn;
    const low=Math.min(start.pos.z,end.pos.z)-r;
    const patches=Array.from(query(Math.min(start.pos.x,end.pos.x)-r,Math.min(start.pos.y,end.pos.y)-r,
      Math.max(start.pos.x,end.pos.x)+r,Math.max(start.pos.y,end.pos.y)+r)).filter(t=>t.maxHeight>=low);
    if(!patches.length)return sceneryHit(run,start,end);
    const support=VZ.fieldAirframe.supportAt(run,start.pos,start.q,true,start);
    if(support&&start.pos.z<=support.height)return {pose:start,fraction:0,support,startSupport:support};
    const terrain=terrainFaces(patches,low,ground.solidTerrain);
    const hit=sceneryHit(run,start,end,{trianglesIn:box=>terrain.concat(Array.from(run.scenery?.trianglesIn(box)??[]))});
    if(!hit||hit.obstacle)return hit;
    if(hit.terrainSide){
      // A lateral impact stops on the edge at its current altitude.
      hit.support={height:hit.pose.pos.z,point:hit.point,part:hit.part,wheel:hit.wheel};
      return hit;
    }
    const {pos,q}=hit.pose,atHit=VZ.fieldAirframe.supportAt(run,pos,q,false,hit.pose);
    // At an exact edge the projected overlap polygon can round to empty.
    hit.support=atHit&&atHit.height>=pos.z-.00005?atHit:{height:pos.z,point:hit.point,part:hit.part,wheel:hit.wheel};
    hit.startSupport=support??VZ.fieldAirframe.supportAt(run,start.pos,start.q,false,start);
    return hit;
  }

  function landAirframe(run,support,sink,speed){
    const st=run.state,euler=P.qToEuler(st.q);
    touchdown(run,support,sink,speed);
    const gentle=supportAllowsLanding(run,support)&&sink<(run.gear?2.9:2.25)&&Math.abs(euler.roll)<.47&&
      euler.pitch>-.31&&euler.pitch<.52&&speed<(run.gear?19:15);
    if(gentle){
      run.contact=support;st.pos.z=support.height;
      st.vel=run.rolloutModel&&support.wheel?P.v3(st.vel.x,st.vel.y,0):headingVelocity(euler.yaw,speed);
      st.omega=P.v3(0,0,0);run.phase="braking";
    }else stopAtImpact(run,support);
  }

  function stopAtObstacle(run,hit){
    const {pose,part,wheel,point,obstacle,fraction}=hit;
    const {state:st}=run,speed=P.len(st.vel);
    st.pos={...pose.pos};st.q={...pose.q};
    st.vel=P.v3(0,0,0);st.omega=P.v3(0,0,0);
    if(pose.angles)run.actuation=pose.angles;
    if(pose.ailerons)run.ailerons=pose.ailerons;
    run.range=Math.hypot(st.pos.x-run.origin.x,st.pos.y-run.origin.y);
    run.contact={part,wheel,point,obstacle};
    run.obstacleImpact={...run.contact,fraction,speed};
    finish(run,"obstacle");
  }

  // В режиме школьного радиоуправления сервоприводы стабилизируют углы,
  // а тяга, аэродинамические силы и срыв по-прежнему меняют движение модели.
  function trimAttitude(run, attitude, input, dt) {
    if(run.actuators)return;
    const { state: st, env, ground } = run;
    const air = P.sub(st.vel, env.wind);
    const horizontal = Math.hypot(air.x, air.y);
    const gamma = Math.atan2(air.z, Math.max(horizontal, 1.75));
    const agl = st.pos.z - ground.at(st.pos.x, st.pos.y);
    const nearGround = agl < 3;
    const elevator = input.pitch * (nearGround ? 0.15 : 0.25);
    const goalPitch = clamp(gamma + run.trim + elevator, -0.47, 0.55);
    const goalRoll = input.roll * (nearGround ? 0.72 : 1.03);
    const authority = clamp(horizontal / 5, 0.28, 1.25);
    const dp = (goalPitch - attitude.pitch) * 4.8 * authority;
    const dr = (goalRoll - attitude.roll) * 4.1 * authority;
    const dy = input.yaw * 0.58 * authority + Math.tan(attitude.roll) * C.G0 / Math.max(horizontal, 5) * 0.74;
    st.q = P.qFromEuler(attitude.roll + dr * dt, attitude.pitch + dp * dt, attitude.yaw + dy * dt);
    st.omega = P.v3(dr * 0.18, -dp * 0.18, -dy * 0.18);
  }

  function stepRun(run, controls, weather, limit = Infinity) {
    if (run.result) return;
    const { state: st, ground, env, mass } = run;
    const dt = stepSeconds;
    const lastPos = st.pos,lastQ=st.q,airframe=run.airframe;
    const continuous=airframe&&ground.continuousContact&&VZ.fieldSweep&&run.phase==="air";
    const startPose=run.scenery||continuous?{pos:lastPos,q:lastQ,angles:run.actuation&&{...run.actuation},ailerons:run.ailerons}:null;
    const currentPose=()=>({pos:st.pos,q:st.q,angles:run.actuation,ailerons:run.ailerons});
    const obstacle=()=>startPose&&sceneryHit(run,startPose,currentPose());
    const attitude = P.qToEuler(st.q);
    const previousContact=airframe?run.contact:run.wheelSetup?contactAt(run,lastPos,st.q):null;
    windAt(weather, st.t, env.wind);
    if(run.jamSpec&&!run.jam)activateJam(run);
    if(run.thrustLossSpec){
      run.commandedThrottle=controls.throttle;
      if(thrustLossDue(run)){
        run.env.thrustFraction=run.thrustLossSpec.remaining;
        run.thrustLoss={tick:run.inputTick,remaining:run.env.thrustFraction};
      }
      if(run.phase==="air")run.airTicks++;
      run.inputTick++;
    }
    if(run.ailerons)updateAilerons(run,controls,dt);
    if(run.actuators)updateLinkages(run,controls,dt);
    const applied=run.wiring?{throttle:run.wiring.motor?controls.throttle:0,
      roll:run.wiring.channels.roll?controls.roll:0,pitch:0,yaw:0}:controls;
    const info = P.step(run.model, mass, run.surfaces, st, applied, dt, env);
    let localHeight = airframe?(run.phase==="air"?-Infinity:VZ.fieldAirframe.supportAt(run,st.pos,st.q,true)?.height??-Infinity):
      run.wheelSetup?contactAt(run,st.pos,st.q).height:ground.at(st.pos.x, st.pos.y) + run.clearance;
    const forwardSpeed = Math.hypot(st.vel.x, st.vel.y);
    run.info = info;
    run.range = Math.hypot(st.pos.x - run.origin.x, st.pos.y - run.origin.y);
    run.maxSpeed = Math.max(run.maxSpeed, info.speed);

    if (run.phase === "roll" || run.phase === "braking") {
      const forward = Math.max(0, st.vel.x * Math.cos(attitude.yaw) - st.vel.y * Math.sin(attitude.yaw));
      const weight = mass.total * C.G0;
      const load = clamp(1 - info.lift / weight, 0.05, 1.4);
      const braking = run.phase === "braking";
      const wheelBraking = braking && run.rolloutModel && previousContact?.wheel;
      const friction = braking ? (run.gear ? 1.9 : 5.2) : 0.73;
      let speed = Math.max(0, forward - friction * load * dt);
      const pitchInput=groundControl(run,controls,"pitch"),yawInput=groundControl(run,controls,"yaw");
      const yaw = attitude.yaw + yawInput * 0.52 * clamp(speed / 5, 0, 1) * dt;
      const neutralPitch=run.contactModel===stockGearContact?stockGearRestDegrees:2;
      const targetPitch=(braking?neutralPitch:clamp(neutralPitch+pitchInput*7,-2,9))*C.D2R;
      const pitch=run.wheelSetup||airframe?attitude.pitch+clamp(targetPitch-attitude.pitch,-.8*dt,.8*dt):targetPitch;
      const clearToFly = !braking && pitchInput > 0 && speed > 4.9 && info.lift > weight * 1.14 && st.vel.z > 0 &&
        (!previousContact||st.pos.z>localHeight && st.vel.z>(localHeight-previousContact.height)/dt);
      if (clearToFly) {
        run.phase = "air";
        run.wheelRock=null;
        run.contact=null;
        st.pos.z = Math.max(st.pos.z, localHeight);
        if(!run.wheelSetup&&!airframe)trimAttitude(run, attitude, controls, dt);
        const hit=obstacle();if(hit)stopAtObstacle(run,hit);
      } else {
        const velocity=wheelBraking?wheelBrakingVelocity(st.vel,yaw,friction*load*dt,.45*C.G0*load*dt):headingVelocity(yaw,speed);
        if(wheelBraking)speed=Math.hypot(velocity.x,velocity.y);
        st.pos.x = lastPos.x + velocity.x * dt;
        st.pos.y = lastPos.y + velocity.y * dt;
        if(wheelBraking)run.range=Math.hypot(st.pos.x-run.origin.x,st.pos.y-run.origin.y);
        const roll=airframe&&braking?attitude.roll+clamp(-attitude.roll,-dt,dt):0;
        placeOnGround(run, yaw, pitch, velocity, roll);
        if(run.wheelSetup||airframe)st.vel.z=(st.pos.z-lastPos.z)/dt;
        let hit=obstacle();
        if(run.wheelModel){
          const solved=VZ.fieldWheelRock.solve(run,startPose,currentPose(),speed,dt,hit,
            (from,to,ignore)=>sceneryHit(run,from,to,run.scenery,ignore),
            (from,to,t)=>interpolatedPose(run,from,to,t));
          run.wheelRock=solved?.rock??null;
          if(solved){
            const {pose,contact}=solved;
            st.pos=pose.pos;st.q=pose.q;
            if(pose.angles)run.actuation=pose.angles;
            if(pose.ailerons)run.ailerons=pose.ailerons;
            st.vel=wheelBraking?P.mul(velocity,speed?solved.speed/speed:0):headingVelocity(P.qToEuler(st.q).yaw,solved.speed);
            st.vel.z=(st.pos.z-lastPos.z)/dt;
            speed=solved.speed;
            run.contact=contact;
            run.range=Math.hypot(st.pos.x-run.origin.x,st.pos.y-run.origin.y);
            hit=solved.hit;
          }
        }
        const supportAtHit=hit&&VZ.fieldAirframe.supportAt(run,hit.pose.pos,hit.pose.q,false,hit.pose);
        if(hit&&supportAtHit&&supportAllowsLanding(run,supportAtHit))stopAtObstacle(run,hit);
        else if(airframe&&!supportAllowsLanding(run,run.contact)){
          touchdown(run,run.contact,Math.max(0,(run.contact.height-(previousContact?.height??lastPos.z))/dt),speed);
          stopAtImpact(run,run.contact);
        }else if(hit)stopAtObstacle(run,hit);
        else if(!airframe&&run.wheelSetup&&run.contact.wheel===null)finish(run,"hard");
        else if (braking && speed < 0.18) {
          if(wheelBraking)st.vel=P.v3(0,0,0);
          finish(run, "landed");
        }
      }
    } else {
      run.airborne += dt;
      trimAttitude(run, attitude, controls, dt);
      if(continuous){
        const hit=fieldImpact(run,startPose,{pos:st.pos,q:st.q,angles:run.actuation,ailerons:run.ailerons});
        if(hit?.obstacle)stopAtObstacle(run,hit);
        else if(hit){
          const {pos,q,angles,ailerons}=hit.pose;
          st.pos={...pos};st.q={...q};
          if(angles)run.actuation=angles;
          if(ailerons)run.ailerons=ailerons;
          if(hit.terrainSide){
            const arm=P.sub(hit.support.point,st.pos);
            const speedAtContact=P.add(st.vel,P.cross(P.qRotate(st.q,st.omega),arm));
            touchdown(run,hit.support,Math.abs(P.dot(speedAtContact,hit.terrainSide)),forwardSpeed);
            stopAtImpact(run,hit.support);
          }else{
            const rise=hit.support.height-hit.startSupport.height;
            landAirframe(run,hit.support,Math.max(0,-st.vel.z+(hit.fraction?rise/(dt*hit.fraction):0)),forwardSpeed);
          }
        }
      }else if(airframe){
        const hit=obstacle();
        const supportAtHit=hit&&VZ.fieldAirframe.supportAt(run,hit.pose.pos,hit.pose.q,true,hit.pose);
        const contact=VZ.fieldAirframe.supportAt(run,st.pos,st.q,true);
        const groundAtEnd=contact&&st.pos.z<=contact.height;
        const groundAtHit=supportAtHit&&hit.pose.pos.z<=supportAtHit.height;
        if(groundAtEnd||groundAtHit){
          if(!groundAtEnd){st.pos={...hit.pose.pos};st.q={...hit.pose.q};}
          const endSupport=groundAtEnd?contact:supportAtHit;
          const old=contactAt(run,lastPos,lastQ),sink=Math.max(0,-st.vel.z+(endSupport.height-old.height)/dt);
          const {contact:first,fraction}=firstContact(run,lastPos,lastQ,old,endSupport);
          if(hit&&!groundAtHit&&hit.fraction<fraction)stopAtObstacle(run,hit);
          else landAirframe(run,first,sink,forwardSpeed);
        }else if(hit)stopAtObstacle(run,hit);
      }else{
      const contact=run.wheelSetup?contactAt(run,st.pos,st.q):null;
      if(contact)localHeight=contact.height;
      const surfaceRise=contact?contact.height-previousContact.height:0;
      if (st.pos.z <= localHeight && (contact?st.vel.z<=surfaceRise/dt:st.vel.z<=0||localHeight>lastPos.z)) {
        const rise=contact?surfaceRise:ground.at(st.pos.x, st.pos.y) - ground.at(lastPos.x, lastPos.y);
        const sink = Math.max(0, -st.vel.z + rise / dt);
        const euler = P.qToEuler(st.q);
        const target = ground.course.target;
        run.touchdown = { range: run.range, sink, speed: forwardSpeed, error: Math.hypot(st.pos.x - target.x, st.pos.y - target.y) };
        if(contact)run.touchdown.wheel=contact.wheel;
        const gentle = (!contact||contact.wheel&&run.gear) && sink < (run.gear ? 2.9 : 2.25) && Math.abs(euler.roll) < 0.47 &&
          euler.pitch > -0.31 && euler.pitch < 0.52 && forwardSpeed < (run.gear ? 19 : 15);
        placeOnGround(run, euler.yaw, gentle ? 0.035 : 0, headingVelocity(euler.yaw,gentle?forwardSpeed:0));
        if (gentle) run.phase = "braking";
        else finish(run, "hard");
      }
      }
    }

    run.maxAltitude = Math.max(run.maxAltitude, st.pos.z - run.groundHeight - run.clearance);
    const openWorld=ground.openWorld||ground.version==="uch-dere-expanse/3"||ground.version==="uch-dere-expanse/4";
    if (!run.result && (!ground.contains(st.pos.x, st.pos.y) || !Number.isFinite(st.pos.z) || (!openWorld && st.pos.z > 450))) finish(run, "boundary");
    if (!run.result && st.t >= limit) finish(run, "time");
    if (st.t >= run.nextPoint && !run.result) {
      run.nextPoint = st.t + 0.12;
      run.trail.push({ ...st.pos });
      if (run.trail.length > 1600) run.trail.shift();
    }
  }

  function sample(run, tick) {
    return {
      tick, t: run.state.t, pos: { ...run.state.pos }, vel: { ...run.state.vel }, q: { ...run.state.q },
      omega: { ...run.state.omega }, wind: { ...run.env.wind }, phase: run.phase, result: run.result,
      airborne: run.airborne, range: run.range, airspeed: run.info.speed,
      ...(run.wheelRock?{wheelRock:structuredClone(run.wheelRock)}:{}),
      ...(run.jam?{jam:{...run.jam}}:{}),
      ...(run.thrustLoss?{thrustLoss:{...run.thrustLoss}}:{}),
      ...(run.airframe?{groundContact:run.contact?{wheel:run.contact.wheel,part:run.contact.part,point:run.contact.point,
        ...(run.contact.obstacle?{obstacle:run.contact.obstacle}:{})}:null}:
        run.wheelSetup?{groundContact:run.contact?{wheel:run.contact.wheel}:null}:{}),
      ...(run.actuation?{linkages:{...run.actuation}}:{}),
      ...(run.ailerons?{ailerons:run.ailerons}:{}),
      ...(run.wiring?{wiring:run.wiring}:{}),
      loads: tick ? { lift: run.info.lift, drag: run.info.drag, thrust: run.info.thrust,
        controls: { ...run.info.controlLoads } } : null
    };
  }

  function startRecording(run, launch) {
    return {
      format: "vzlet-field-run/1", engine: run.engine, stepSeconds, windModel: "harmonic-v1-fixed-phase",
      tickConvention: "input at tick N advances the state from tick N to tick N+1",
      units: { t: "s", pos: "m", vel: "m/s", wind: "m/s", airspeed: "m/s", omega: "rad/s", loads: "N" },
      terrain: run.ground.version ?? "uch-dere-heightfield/1", clearance: run.clearance,
      ...(run.airframe?{contactModel:run.contactModel}:run.tyreMeshes?{contactModel:meshTyreContact}:{}),
      ...(run.scenery?{sceneryModel:run.scenery.version??VZ.fieldSweep.version}:{}),
      ...(run.wheelModel?{wheelModel:run.wheelModel}:{}),
      ...(run.rolloutModel?{rolloutModel:run.rolloutModel}:{}),
      model: structuredClone(run.model), launch: structuredClone({...launch,...(run.departure ? {departure:run.departure} : {}),...(run.jamSpec?{jam:run.jamSpec}:{}),
        ...(run.thrustLossSpec?{thrustLoss:run.thrustLossSpec}:{})}), ticks: 0, inputs: [],
      frames: [sample(run, 0)], events: [{ tick: 0, type: "start", phase: run.phase }]
    };
  }

  function rockChanged(previous,current){
    return previous?.wheel!==current?.wheel || previous?.obstacle.id!==current?.obstacle.id ||
      previous?.blocked!==current?.blocked;
  }

  function recordStep(record, run, controls, weather) {
    if (run.result) return;
    const prev = record.inputs.at(-1);
    if (!prev || controls.roll !== prev.controls.roll || controls.pitch !== prev.controls.pitch ||
        controls.yaw !== prev.controls.yaw || controls.throttle !== prev.controls.throttle ||
        weather.speed !== prev.weather.speed || weather.bearing !== prev.weather.bearing || weather.gust !== prev.weather.gust) {
      record.inputs.push({ tick: record.ticks, controls: { ...controls }, weather: { ...weather } });
    }
    const phase = run.phase;
    const contact = run.touchdown;
    const previousRock=run.wheelRock;
    const previousFrame=previousRock&&record.frames.at(-1).tick!==record.ticks?sample(run,record.ticks):null;
    const beforeJam=run.jam;
    const lossDue=thrustLossDue(run);
    if((lossDue||run.jamSpec?.tick===record.ticks)&&record.frames.at(-1).tick!==record.ticks)record.frames.push(sample(run,record.ticks));
    stepRun(run, controls, weather, record.launch.limit ?? Infinity);
    const tick = ++record.ticks;
    const triggered=!beforeJam&&!!run.jam;
    if(triggered)record.events.push({type:"jam",...run.jam});
    if(lossDue)record.events.push({type:"thrust-loss",...run.thrustLoss});
    if (run.touchdown && (!contact || run.airframe && contact !== run.touchdown)) {
      record.events.push({ tick, type: "touchdown", ...run.touchdown });
    }
    const rock=run.wheelRock;
    const changedRock=rockChanged(previousRock,rock);
    if(previousFrame && record.frames.at(-1).tick!==previousFrame.tick &&
      (changedRock || previousRock.riseM>(rock?.riseM??0) && previousRock.riseM>(record.frames.at(-1).wheelRock?.riseM??0))){
      record.frames.push(previousFrame);
    }
    if(rock&&changedRock)record.events.push({tick,type:"wheel-rock",phase,...structuredClone(rock)});
    if (phase !== run.phase) record.events.push({ tick, type: run.result || run.phase, phase: run.phase, ...run.obstacleImpact });
    if (tick % 48 === 0 || changedRock || phase !== run.phase || triggered || lossDue) record.frames.push(sample(run, tick));
  }

  function finishRecording(record, run) {
    if (record.frames.at(-1).tick !== record.ticks) record.frames.push(sample(run, record.ticks));
    record.result = run.result || "stopped";
  }

  function recordGround(record, ground) {
    for (let surface = ground; surface; surface = surface.legacy) {
      if (record.terrain === (surface.version ?? "uch-dere-heightfield/1")) return surface;
    }
    throw Error("Для записи требуется другая версия рельефа.");
  }

  function recalculate(record, ground) {
    ground = recordGround(record, ground);
    const { start, altitude, speed } = record.launch;
    if(record.contactModel&&!ground.trianglesIn)throw Error("Для записи требуется геометрия контактной поверхности.");
    const run = createRun(record.model, ground, start, altitude, speed, record.engine, record.contactModel??null, record.sceneryModel??null,record.launch.jam,record.launch.thrustLoss,record.launch.departure,record.wheelModel??null,record.rolloutModel??null);
    const calculated = startRecording(run, record.launch);
    let index = 0;
    for (let tick = 0; tick < record.ticks && !run.result; tick++) {
      if (record.inputs[index + 1]?.tick === tick) index++;
      const { controls, weather } = record.inputs[index];
      recordStep(calculated, run, controls, weather);
    }
    finishRecording(calculated, run);
    return calculated.rolloutModel===record.rolloutModel&&calculated.wheelModel===record.wheelModel&&calculated.engine===record.engine&&calculated.sceneryModel===record.sceneryModel&&calculated.clearance===record.clearance&&calculated.ticks === record.ticks && calculated.result === record.result &&
      JSON.stringify(calculated.frames) === JSON.stringify(record.frames) &&
      JSON.stringify(calculated.events) === JSON.stringify(record.events);
  }

  function validateRecording(record) {
    const invalid = () => { throw Error("Повреждена запись полёта или её версия не поддерживается."); };
    const finite = (obj, keys) => obj && keys.every(k => Number.isFinite(obj[k]));
    const vector = v => finite(v, ["x", "y", "z"]);
    if (record?.format !== "vzlet-field-run/1" || ![legacyEngine,gearEngine,linkageEngine,wiringEngine,aileronEngine].includes(record.engine) ||
        !["uch-dere-heightfield/1", "uch-dere-surface/2", "uch-dere-surface/3", "uch-dere-expanse/3", "uch-dere-expanse/4", "uch-dere-expanse/5"].includes(record.terrain) || record.windModel !== "harmonic-v1-fixed-phase" ||
        record.stepSeconds !== stepSeconds || !Number.isSafeInteger(record.ticks) || record.ticks < 0 ||
        !Number.isFinite(record.clearance) || !Array.isArray(record.frames) || !record.frames.length ||
        record.frames[0]?.tick !== 0 || record.frames.at(-1)?.tick !== record.ticks ||
        !Array.isArray(record.inputs) || (record.ticks && record.inputs[0]?.tick !== 0) ||
        !Array.isArray(record.events) || !finite(record.launch, ["altitude","speed"]) ||
        !["roll","hand","air"].includes(record.launch.start) ||
        !(record.launch.limit === null || Number.isFinite(record.launch.limit))) invalid();
    const departure = record.launch.departure;
    if (departure !== undefined) {
      const first = record.frames[0];
      const knownSite = Object.values(meadowSites).some(site => departure && site.x === departure.x &&
        site.y === departure.y && site.headingDegrees === departure.headingDegrees);
      if (!knownSite || record.terrain !== "uch-dere-expanse/5" || record.launch.start === "roll" ||
          departure.x !== first.pos?.x || departure.y !== first.pos?.y) invalid();
      if (record.launch.start === "hand") {
        if (!vector(departure.wind) || ["x","y","z"].some(axis => departure.wind[axis] !== first.wind?.[axis])) invalid();
      } else if (departure.wind !== undefined) invalid();
    }
    const model = C.readModel(record.model);
    const detailed=!!VZ.gearAssembly?.active(model);
    const airframe=!!VZ.fieldAirframe&&usesAirframeContact(record.contactModel);
    if(record.contactModel===stockGearContact&&(detailed||!model.gear.installed||!model.prop.installed))invalid();
    const scenery=airframe&&VZ.fieldSweep?.supports(record.sceneryModel);
    if(record.rolloutModel!==undefined && (!airframe || record.rolloutModel!==wheelRollout ||
        !(detailed?VZ.gearAssembly.inspect(model,C.massProps(model)).roll:model.gear.installed)))invalid();
    if(record.sceneryModel!==undefined&&!scenery)invalid();
    if(record.wheelModel!==undefined && (!scenery || record.sceneryModel!==VZ.fieldSweep.stoneVersion ||
        !VZ.fieldWheelRock || record.wheelModel!==VZ.fieldWheelRock.version ||
        !(detailed?VZ.gearAssembly.inspect(model,C.massProps(model)).roll:model.gear.installed)))invalid();
    if(record.contactModel!==undefined&&(record.terrain==="uch-dere-heightfield/1"||!airframe&&
      (record.contactModel!==meshTyreContact||!detailed)))invalid();
    const physicalRoll=record.engine===aileronEngine;
    const wired=record.engine===wiringEngine||physicalRoll,linked=record.engine===linkageEngine||wired;
    if((physicalRoll?!model.aileronDrive:wired?!model.wiring:linked?!hasLinkages(model):detailed!==(record.engine===gearEngine))||detailed&&record.launch.start==="roll"&&
      (!model.prop.installed||!VZ.gearAssembly.inspect(model,C.massProps(model)).roll))invalid();
    const tires=new Set(model.parts.filter(p=>p.catalogId==="gear-tire").map(p=>p.id));
    const validContact=contact=>contact&&VZ.fieldAirframe.validPart(model,contact.part)&&vector(contact.point)&&
      (contact.wheel===null||detailed&&tires.has(contact.wheel)||!detailed&&model.gear.installed&&contact.wheel==="gear");
    const validRock=rock=>validContact(rock)&&rock.wheel!==null&&rock.part===(detailed?"custom-"+rock.wheel:"gear")&&
      rock.obstacle?.kind==="rock"&&VZ.fieldSweep.valid(rock.obstacle,record.sceneryModel)&&rock.obstacle.id.startsWith("stone/")&&
      finite(rock,["riseM","beforeMps","afterMps"])&&rock.riseM>=0&&rock.beforeMps>=rock.afterMps&&rock.afterMps>=0&&
      typeof rock.blocked==="boolean";
    const rockEvents=record.events.filter(e=>e?.type==="wheel-rock");
    let rockIndex=0;
    const axes=linked?Object.keys(model.tail.linkages??{}):[];
    const actuator=physicalRoll?VZ.ailerons.actuator(model):null;
    const power=wired?connectedControls(model,physicalRoll?(actuator?.servoId??null):undefined):null;
    const expected=JSON.stringify(power);
    const spec=record.launch.jam;
    if(spec!==undefined&&(!validJam(spec)||!availableJams(model,record.engine).includes(spec.axis)))invalid();
    const jamEvents=record.events.filter(event=>event?.type==="jam");
    const occurs=spec&&spec.tick<record.ticks;
    const captured=occurs?record.frames.find(f=>f?.tick===spec.tick):null;
    const frozen=occurs?jamEvents[0]:null;
    const axisState=(f,axis)=>axis==="roll"?f?.ailerons:f?.linkages?.[axis];
    if(occurs){
      const row=axisState(captured,spec.axis);
      if(jamEvents.length!==1||!finite(frozen,["shaftDeg"])||frozen.tick!==spec.tick||frozen.axis!==spec.axis||
        row?.shaftDeg!==frozen.shaftDeg||!record.frames.some(f=>f?.tick===spec.tick+1))invalid();
      if(spec.axis!=="roll"){
        let pose;
        try{pose=linkageDeflection(VZ.tailLinkage.flightActuators(model)[spec.axis],frozen.shaftDeg);}
        catch{invalid();}
        if(row.surfaceDeg!==pose.surfaceDeg||row.effectiveDeg!==pose.effectiveDeg)invalid();
      }
    }else if(jamEvents.length)invalid();
    for (const [i, f] of record.frames.entries()) {
      if (!Number.isSafeInteger(f?.tick) || (i && (f.tick <= record.frames[i-1].tick || f.tick-record.frames[i-1].tick > 48)) ||
          !finite(f, ["t","airspeed","range","airborne"]) || !vector(f.pos) || !vector(f.vel) ||
          !vector(f.wind) || !vector(f.omega) || !finite(f.q, ["x","y","z","w"]) ||
          (airframe?f.groundContact!==null&&!validContact(f.groundContact):
            detailed&&f.groundContact!==null&&!(f.groundContact&&(f.groundContact.wheel===null||tires.has(f.groundContact.wheel))))) invalid();
      const rock=f.wheelRock;
      if(rock!==undefined){
        if(!record.wheelModel || !validRock(rock) || !f.tick || !["roll","braking","ended"].includes(f.phase))invalid();
        if(rockChanged(record.frames[i-1]?.wheelRock,rock)){
          const event=rockEvents[rockIndex++];
          if(!event || event.tick!==f.tick || !["roll","braking"].includes(event.phase) ||
              f.phase!=="ended"&&event.phase!==f.phase || !validRock(event) ||
              ["wheel","part","riseM","beforeMps","afterMps","blocked"].some(k=>event[k]!==rock[k]) ||
              event.obstacle.id!==rock.obstacle.id || ["x","y","z"].some(k=>event.point[k]!==rock.point[k]))invalid();
        }
      }
      const obstacle=f.groundContact?.obstacle;
      if(f.result==="obstacle"?!(scenery&&VZ.fieldSweep.valid(obstacle,record.sceneryModel)&&i===record.frames.length-1):obstacle!==undefined)invalid();
      if(wired&&JSON.stringify(f.wiring)!==expected)invalid();
      if(physicalRoll){
        const row=f.ailerons;
        if(!finite(row,["command","shaftDeg"])||Math.abs(row.command)>1||
          Math.abs(row.shaftDeg)>(actuator?.travelDeg??0)+1e-8||!power.channels.roll&&row.shaftDeg!==0)invalid();
        for(const side of ["left","right"]){
          const sample=aileronPosition(power.channels.roll&&actuator?.sides[side],row.shaftDeg),saved=row[side];
          if(!finite(saved,["surfaceDeg"])||saved.status!==sample.status||
            Math.abs(saved.surfaceDeg-sample.surfaceDeg)>1e-8)invalid();
        }
      }
      if(linked&&(!f.linkages||Object.keys(f.linkages).length!==axes.length||axes.some(axis=>{
        const row=f.linkages[axis];
        return !finite(row,["command","shaftDeg","surfaceDeg","effectiveDeg"])||!['ready','fault'].includes(row.status)||
          Math.abs(row.command)>1||Math.abs(row.shaftDeg)>model.tail.linkages[axis].travelDeg+1e-8||Math.abs(row.surfaceDeg)>30||
          Math.abs(row.effectiveDeg)>Math.abs(row.surfaceDeg)||
          row.status==='fault'&&(row.shaftDeg!==0||row.surfaceDeg!==0||row.effectiveDeg!==0);
      })))invalid();
      if(occurs&&f.tick>spec.tick){
        if(!f.jam||f.jam.axis!==spec.axis||f.jam.tick!==spec.tick||f.jam.shaftDeg!==frozen.shaftDeg)invalid();
        const current=axisState(f,spec.axis),held=axisState(captured,spec.axis);
        if(current?.shaftDeg!==frozen.shaftDeg)invalid();
        if(spec.axis==="roll"){
          if(["left","right"].some(side=>current[side].surfaceDeg!==held[side].surfaceDeg))invalid();
        }else if(current.surfaceDeg!==held.surfaceDeg||current.effectiveDeg!==held.effectiveDeg)invalid();
      }else if(f.jam!==undefined)invalid();
    }
    if(rockIndex!==rockEvents.length)invalid();
    if(airframe&&record.events.some(event=>event?.type==="touchdown"&&(!validContact(event)||!finite(event,["range","sink","speed","error"]))))invalid();
    const obstacleEvents=record.events.filter(event=>event?.type==="obstacle");
    if(record.result==="obstacle"){
      const [event]=obstacleEvents,frame=record.frames.at(-1),contact=frame.groundContact;
      if(!scenery||obstacleEvents.length!==1||!validContact(event)||!VZ.fieldSweep.valid(event.obstacle,record.sceneryModel)||event.tick!==record.ticks||
        event.phase!=="ended"||frame.phase!=="ended"||frame.result!=="obstacle"||
        !finite(event,["fraction","speed"])||event.fraction<0||event.fraction>1||event.speed<0||
        !contact||contact.part!==event.part||contact.wheel!==event.wheel||contact.obstacle?.id!==event.obstacle.id||
        contact.obstacle.kind!==event.obstacle.kind||["x","y","z"].some(k=>contact.point[k]!==event.point[k]))invalid();
    }else if(obstacleEvents.length||record.frames.at(-1).result==="obstacle")invalid();
    for (const [i, input] of record.inputs.entries()) {
      if (!Number.isSafeInteger(input?.tick) || input.tick >= record.ticks || (i && input.tick <= record.inputs[i-1].tick) ||
          !finite(input.controls, ["pitch","roll","yaw","throttle"]) || !finite(input.weather, ["speed","bearing","gust"])) invalid();
    }
    validateRecordedThrust(record,model,invalid);
    return { ...record, model };
  }

  function validateRecordedThrust(record,model,invalid){
    const spec=record.launch.thrustLoss;
    const events=record.events.filter(event=>event?.type==="thrust-loss");
    if(spec===undefined){
      if(events.length||record.frames.some(frame=>frame.thrustLoss!==undefined))invalid();
      return;
    }
    if(!validThrustLoss(spec)||!canLoseThrust(model,record.engine))invalid();
    const expectedStart=record.launch.start==="roll"?"roll":"air";
    if(record.frames[0].phase!==expectedStart)invalid();
    let airTicks=0,triggerTick=null,inputIndex=0;
    for(const [i,frame] of record.frames.entries()){
      const prev=record.frames[i-1];
      if(prev?.phase==="air"){
        const interval=frame.tick-prev.tick;
        if(triggerTick===null&&airTicks+interval>spec.delayTicks){
          triggerTick=prev.tick+spec.delayTicks-airTicks;
          if(prev.tick!==triggerTick||frame.tick!==triggerTick+1)invalid();
        }
        airTicks+=interval;
      }
      if(triggerTick!==null){
        if(frame.thrustLoss?.tick!==triggerTick||frame.thrustLoss.remaining!==spec.remaining)invalid();
      }else if(frame.thrustLoss!==undefined)invalid();
      if(i){
        while(record.inputs[inputIndex+1]?.tick<frame.tick)inputIndex++;
        const thrust=C.propThrust(model.prop,record.inputs[inputIndex].controls.throttle)*(triggerTick===null?1:spec.remaining);
        if(frame.loads?.thrust!==thrust)invalid();
      }
    }
    if(triggerTick===null?events.length:events.length!==1||events[0].tick!==triggerTick||events[0].remaining!==spec.remaining)invalid();
  }

  function comparison(a, b, ground, weather, altitude, onRecord, jam) {
    const inputs=jam?[{...neutral,[jam.axis]:.32},{...neutral,[jam.axis]:-.32}]:null;
    const controlsAt=tick=>inputs?inputs[Number(tick>=jam.tick)]:neutral;
    return [a, b].map((model,index) => {
      const run = createRun(model, ground, "air", altitude, 10,undefined,undefined,undefined,index?jam:undefined);
      return runComparison(run,weather,altitude,onRecord,controlsAt,jam?jam.tick*stepSeconds+1.8:55);
    });
  }

  function thrustComparison(model,ground,weather,altitude,onRecord,spec){
    if(!validThrustLoss(spec)||!canLoseThrust(model))throw Error("Недоступна проверка потери тяги.");
    const controls={...neutral,throttle:1};
    return [undefined,spec].map(loss=>{
      const run=createRun(model,ground,"air",altitude,10,undefined,undefined,undefined,undefined,loss);
      return runComparison(run,weather,altitude,onRecord,()=>controls,spec.delayTicks*stepSeconds+2);
    });
  }

  function runComparison(run,weather,altitude,onRecord,controlsAt,limit){
    if (onRecord) {
      const record = startRecording(run, { start: "air", altitude, speed: 10, limit, mode: "comparison" });
      while (!run.result) recordStep(record, run, controlsAt(record.ticks), weather);
      finishRecording(record, run);
      onRecord(record);
    } else {
      for(let tick=0;!run.result;tick++)stepRun(run,controlsAt(tick),weather,limit);
    }
    return run;
  }

  VZ.uchDerePhysics = { terrain, recordGround, windAt, meadowDeparture, createRun, contactAt, stepRun, comparison, stepSeconds, neutral, courseWeather,
    startRecording, recordStep, finishRecording, recalculate, validateRecording, availableJams, jamModel, jamNames,
    canLoseThrust, thrustLossModel, thrustComparison };
})(globalThis);

