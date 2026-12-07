(function(root){
  "use strict";
  const V=root.VZ,P=V.physics;
  const {v3,add,sub,mul,dot,cross,len}=P;
  const epsilon=1e-7;
  const axes=["x","y","z"];
  const names={building:"постройка",rock:"камень",tree:"дерево",gate:"ворота",fence:"ограждение",pole:"опора",wire:"провод"};
  const lerp=(a,b,t)=>add(a,mul(sub(b,a),t));
  const clamp=t=>Math.min(1,Math.max(0,t));

  function bounds(points,padding=0){
    const min=v3(Infinity,Infinity,Infinity),max=v3(-Infinity,-Infinity,-Infinity);
    for(const p of points)for(const k of axes){
      min[k]=Math.min(min[k],p[k]-padding);max[k]=Math.max(max[k],p[k]+padding);
    }
    return {min,max};
  }

  function overlaps(a,b){
    return axes.every(k=>a.max[k]>=b.min[k]&&a.min[k]<=b.max[k]);
  }

  function edges(t){return [sub(t[1],t[0]),sub(t[2],t[1]),sub(t[0],t[2])];}

  function facePoint(p,triangle,normal){
    const [a,b,c]=triangle,ab=sub(b,a),ac=sub(c,a),ap=sub(p,a);
    const normal2=dot(normal,normal);
    if(!normal2)return null;
    const u=dot(cross(ap,ac),normal)/normal2,v=dot(cross(ab,ap),normal)/normal2;
    return u>=-epsilon&&v>=-epsilon&&u+v<=1+epsilon?add(a,add(mul(ab,u),mul(ac,v))):null;
  }

  function closestSegments(a,b,c,d){
    const u=sub(b,a),v=sub(d,c),r=sub(a,c),us=dot(u,u),vs=dot(v,v);
    const uv=dot(u,v),ur=dot(u,r),vr=dot(v,r),den=us*vs-uv*uv;
    let s=den>us*vs*1e-14?clamp((uv*vr-vs*ur)/den):0;
    const t=vs?clamp((uv*s+vr)/vs):0;
    if(us)s=clamp((uv*t-ur)/us);
    return [lerp(a,b,s),lerp(c,d,t)];
  }

  function witness(a,b,an,bn){
    let point,distance=Infinity;
    function compare(p,q){
      if(!p||!q)return;
      const d=sub(p,q),rr=dot(d,d);
      if(rr<distance){distance=rr;point=q;}
    }
    for(let i=0;i<3;i++){
      const p=a[i],q=b[i],next=(i+1)%3;
      compare(p,facePoint(p,b,bn));compare(facePoint(q,a,an),q);
      for(let j=0;j<3;j++)compare(...closestSegments(p,a[next],b[j],b[(j+1)%3]));
      for(const [start,end,face,normal] of [[p,a[next],b,bn],[q,b[next],a,an]]){
        const s=dot(sub(start,face[0]),normal),e=dot(sub(end,face[0]),normal);
        if(s===e||s*e>0)continue;
        const hit=facePoint(lerp(start,end,s/(s-e)),face,normal);
        if(hit)return hit;
      }
    }
    return point;
  }

  // Each separating axis yields a lower bound on first contact. Recompute
  // the axes after advancing when the three vertices travel at different rates.
  function sweepTriangle(start,end,fixed,limit=1){
    const delta=end.map((p,i)=>sub(p,start[i])),fe=edges(fixed),fn=cross(fe[0],fe[1]);
    if(len(fn)<1e-15)return null;
    let fraction=0;
    for(let iteration=0;fraction<=limit+1e-12&&iteration<64;iteration++){
      const moved=start.map((p,i)=>add(p,mul(delta[i],fraction))),me=edges(moved),mn=cross(me[0],me[1]);
      if(len(mn)<1e-15)return null;
      const directions=[mn,fn,...me.flatMap(a=>fe.map(b=>cross(a,b))),
        ...me.map(e=>cross(mn,e)),...fe.map(e=>cross(fn,e))];
      let advance=0;
      for(const raw of directions){
        const length=len(raw);
        if(length<1e-15)continue;
        const axis=mul(raw,1/length),values=fixed.map(p=>dot(sub(p,fixed[0]),axis));
        const lo=Math.min(...values),hi=Math.max(...values),mobile=moved.map(p=>dot(sub(p,fixed[0]),axis));
        const below=Math.max(...mobile)<lo-epsilon,above=Math.min(...mobile)>hi+epsilon;
        if(!below&&!above)continue;
        const sign=below?1:-1,bound=below?lo:hi;
        let earliest=Infinity;
        for(let i=0;i<3;i++){
          const speed=sign*dot(delta[i],axis);
          if(speed>0)earliest=Math.min(earliest,sign*(bound-mobile[i])/speed);
        }
        advance=Math.max(advance,earliest);
        if(fraction+advance>limit+1e-12)return null;
      }
      if(!advance)return {fraction:Math.min(fraction,limit),point:witness(moved,fixed,mn,fn)};
      fraction+=advance;
    }
    return null;
  }

  function sweep(scenery,airframe,poses,start,end,ignoreContact){
    const candidates=Array.from(scenery.trianglesIn(bounds([start,end],airframe.radius+epsilon)),row=>({...row,box:bounds(row.points)}));
    if(!candidates.length)return null;
    let result=null;
    for(const [index,group] of airframe.pieces.entries()){
      const [before,after]=poses(group,index);
      const groupBox=bounds([...before,...after],epsilon);
      const near=candidates.filter(row=>overlaps(row.box,groupBox)&&!ignoreContact?.(group,row));
      if(!near.length)continue;
      for(const face of group.faces)for(let i=1;i<face.length-1;i++){
        const ids=[face[0],face[i],face[i+1]],a=ids.map(k=>before[k]),b=ids.map(k=>after[k]);
        const box=bounds([...a,...b],epsilon);
        for(const other of near){
          if(!overlaps(box,other.box))continue;
          const hit=sweepTriangle(a,b,other.points,result?.fraction);
          if(hit&&(!result||hit.fraction<result.fraction))result={...hit,part:group.part,wheel:group.wheel,
            obstacle:other.obstacle,terrainSide:other.terrainSide};
        }
      }
    }
    return result;
  }

  const version="uch-dere-solids/1", stoneVersion="uch-dere-solids/2";
  const supports=id=>id===version||id===stoneVersion;
  const stoneId=/^stone\/(?:0|-?[1-9]\d*),(?:0|-?[1-9]\d*)\/(?:[0-9]|[12]\d|3[0-3])(?:\.[0-2])?$/;
  function valid(obstacle,model) {
    if(!obstacle||!Object.hasOwn(names,obstacle.kind)||typeof obstacle.id!=="string"||!obstacle.id.length||obstacle.id.length>160)return false;
    return !obstacle.id.startsWith("stone/") || model===stoneVersion&&obstacle.kind==="rock"&&stoneId.test(obstacle.id);
  }
  const label=obstacle=>names[obstacle?.kind]??"препятствие";
  V.fieldSweep={version,stoneVersion,supports,sweepTriangle,sweep,valid,label};
})(globalThis);
