(function(root){
  "use strict";
  const V=root.VZ;
  const axes=["x","y","z"],clearance=.0012,exit=.0026;
  const vector=(x,y,z)=>({x,y,z});
  const sub=(a,b)=>vector(a.x-b.x,a.y-b.y,a.z-b.z);
  const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
  const cross=(a,b)=>vector(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
  const length=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
  const cache=new WeakMap();

  function port(part,end,y,z=0){
    if(!part)return null;
    const box=V.partGeometry.orientedBox(part);
    function point(pad){
      const local=[(box.half[0]+pad)*end,y,z];
      return Object.fromEntries(axes.map((key,i)=>[key,box.center[i]+box.basis.reduce((sum,b,j)=>sum+b[i]*local[j],0)]));
    }
    return {partId:part.id,point:point(0),lead:point(exit)};
  }

  function hitsBounds(a,b,min,max,pad=0){
    let begin=0,end=1;
    for(const axis of axes){
      const lo=min[axis]-pad,hi=max[axis]+pad,d=b[axis]-a[axis];
      if(Math.abs(d)<1e-10){if(a[axis]<lo||a[axis]>hi)return false;continue;}
      const t0=(lo-a[axis])/d,t1=(hi-a[axis])/d;
      begin=Math.max(begin,Math.min(t0,t1));end=Math.min(end,Math.max(t0,t1));
      if(begin>end)return false;
    }
    return true;
  }

  function triangleHit(a,delta,[origin,u,v]){
    const perpendicular=cross(delta,v),det=dot(u,perpendicular);
    if(Math.abs(det)<1e-12)return false;
    const offset=sub(a,origin),s=dot(offset,perpendicular)/det;
    if(s<0||s>1)return false;
    const q=cross(offset,u),t=dot(delta,q)/det;
    if(t<0||s+t>1)return false;
    const onSegment=dot(v,q)/det;
    return onSegment>=0&&onSegment<=1;
  }

  function obstacle(part){
    const G=V.partGeometry;
    if(V.wiring.profile(part)){
      const box=G.orientedBox(part);
      const local=p=>vector(...box.basis.map(b=>b.reduce((sum,n,i)=>sum+n*(p[axes[i]]-box.center[i]),0)));
      return {id:part.id,hits:(a,b)=>hitsBounds(local(a),local(b),vector(...box.half.map(n=>-n)),vector(...box.half),clearance)};
    }
    const {verts,faces}=G.mesh(part,true);
    if(!verts.length)return null;
    const min=vector(Infinity,Infinity,Infinity),max=vector(-Infinity,-Infinity,-Infinity);
    for(const p of verts)for(const axis of axes){min[axis]=Math.min(min[axis],p[axis]);max[axis]=Math.max(max[axis],p[axis]);}
    const triangles=faces.flatMap(({v:[i,...others]})=>others.slice(1).map((k,j)=>[verts[i],sub(verts[others[j]],verts[i]),sub(verts[k],verts[i])]));
    return {id:part.id,hits:(a,b)=>hitsBounds(a,b,min,max)&&triangles.some(triangle=>triangleHit(a,sub(b,a),triangle))};
  }

  function inside(model,a,b){
    const forward=a.x<=b.x,[start,end]=forward?[a,b]:[b,a];
    const rings=V.render3d.fuselageRingsBetween(model,start.x,end.x);
    return rings.length>0&&rings.every((ring,i)=>{
      const t=start.x===end.x?i/(rings.length-1):(ring[0].x-start.x)/(end.x-start.x);
      const y=start.y+(end.y-start.y)*t,z=start.z+(end.z-start.z)*t;
      return ring.every((p,j)=>{
        const q=ring[(j+1)%ring.length],dy=q.y-p.y,dz=q.z-p.z;
        return dy*(z-p.z)-dz*(y-p.y)>=clearance*Math.hypot(dy,dz)-1e-10;
      });
    });
  }

  function lay(model,from,to,obstacles){
    if(!from||!to)return {status:"missing",points:[],lengthM:null};
    const a=from.lead,b=to.lead;
    const railY=model.fuselage.width,railZ=model.fuselage.height;
    const paths=[[]];
    for(const height of [0,.22,-.22,.34,-.34])for(const side of [.22,-.22,0,.34,-.34]){
      const y=side*railY,z=height*railZ;
      paths.push([vector(a.x,y,z),vector(b.x,y,z)]);
      const run=Math.min(.023,Math.abs(a.x-b.x)/4)*Math.sign(b.x-a.x);
      paths.push([vector(a.x+run,y,z),vector(b.x-run,y,z)]);
    }
    const candidates=paths.map(mid=>{
      const points=[from.point,a,...mid,b,to.point].filter((p,i,all)=>!i||length(p,all[i-1])>1e-8);
      return {points,lengthM:points.slice(1).reduce((sum,p,i)=>sum+length(p,points[i]),0)};
    }).sort((a,b)=>a.lengthM-b.lengthM);
    const found=candidates.find(({points})=>points.slice(1).every((q,i)=>{
      const p=points[i];
      return inside(model,p,q)&&!obstacles.some(o=>!(i===0&&o.id===from.partId)&&!(i===points.length-2&&o.id===to.partId)&&o.hits(p,q));
    }));
    return found?{status:"routed",...found}:{status:"review",points:[from.point,a,b,to.point],lengthM:null};
  }

  function routes(model){
    if(!model.wiring)return [];
    if(cache.has(model))return cache.get(model);
    const {battery,esc,receiver,servos,links}=V.wiring.inspect(model);
    const all=V.partGeometry.resolvedParts(model),parts=new Map(all.map(part=>[part.id,part]));
    const resolved=part=>parts.get(part?.id);
    const obstacles=all.map(obstacle).filter(Boolean);
    const receiverPort=channel=>port(resolved(receiver),1,(channel-3.5)*.00254);
    const drive=V.drivePassports.get(model.prop.passportId);
    const motorX=drive?V.drivePassports.rearFace(model.prop,drive)+.005:Math.max(.015,model.prop.x+.013);
    const motorPoint=vector(motorX,.01,.018);
    const motor=model.prop.installed?{point:motorPoint,lead:vector(motorX+exit,motorPoint.y,motorPoint.z)}:null;
    const connections={battery:[port(resolved(battery),-1,0),port(resolved(esc),1,-.004)],
      motor:[port(resolved(esc),-1,0),motor],bec:[port(resolved(esc),1,.004),receiverPort(model.wiring.throttleChannel)]};
    for(const axis of V.wiring.axes)if(model.wiring.channels[axis])
      connections[axis]=[receiverPort(model.wiring.channels[axis].channel),port(resolved(servos[axis]),1,0)];
    const result=links.map(link=>({...link,...lay(model,...connections[link.key],obstacles)}));
    cache.set(model,result);
    return result;
  }

  V.wiringRouting={routes};
})(globalThis);
