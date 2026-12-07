(function(root){
  "use strict";
  const VZ=root.VZ;
  // ONERA M6-style scientific CFD Cp palette:
  // deep blue (-1.5) -> vivid cyan (-1.0) -> emerald green (-0.5) -> yellow (0.0) -> orange (+0.5) -> crimson red (+1.0)
  const colors=[[18,56,178],[22,162,224],[52,204,134],[236,224,68],[245,134,42],[198,36,28]];
  const pressureStops=[-1.5,-1,-.5,0,.5,1];
  const contourLevels=[-1.0,-0.75,-0.5,-0.25,0.0,0.25,0.5];
  function scale(value){
    const position=Math.max(0,Math.min(5,(value+1.5)*2));
    const i=Math.min(4,Math.floor(position)),f=position-i;
    return "#"+colors[i].map((n,k)=>Math.round(n+(colors[i+1][k]-n)*f).toString(16).padStart(2,"0")).join("");
  }
  function mix(a,b,f){return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,z:a.z+(b.z-a.z)*f};}
  function unit(v){
    const len=Math.hypot(v.x,v.y,v.z)||1;
    return {x:v.x/len,y:v.y/len,z:v.z/len};
  }
  function mean(points){
    const p={x:0,y:0,z:0};
    for(const q of points){p.x+=q.x;p.y+=q.y;p.z+=q.z;}
    p.x/=points.length;p.y/=points.length;p.z/=points.length;return p;
  }
  function normal(a,b,c){
    const ax=b.x-a.x,ay=b.y-a.y,az=b.z-a.z,bx=c.x-a.x,by=c.y-a.y,bz=c.z-a.z;
    const x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx,len=Math.hypot(x,y,z)||1;
    return {x:x/len,y:y/len,z:z/len};
  }
  function sampleField(p,n,solution,gap){
    for(const distance of [gap,2*gap,4*gap,8*gap]){
      const x=p.x+distance*n.x,y=p.y+distance*n.y,z=p.z+distance*n.z;
      if(solution.inside(x,y,z))continue;
      const velocity=solution.velocityAt(x,y,z);
      const cp=1-velocity.ratio**2;
      return {cp,at:{x,y,z,ratio:velocity.ratio}};
    }
    return null;
  }
  function surface(mesh,solution,model,lite){
    const mapped={verts:[],faces:[]}, totals=new Map(),center=new Map();
    for(const face of mesh.faces){
      if(!totals.has(face.part))totals.set(face.part,new Set());
      for(const i of face.v)totals.get(face.part).add(i);
    }
    for(const [part,indices] of totals)center.set(part,mean([...indices].map(i=>mesh.verts[i])));
    const gap=Math.max(.00015,(VZ.core.wingGeometry(model).mac||model.fuselage.width)*.015);
    const physicalParts=new Set(["wingL","wingR","upperWingL","upperWingR","htail","vtail","fuse"]);

    // Precompute outward face normals and smooth per-(part, vertex, hemisphere) normals
    // so adjacent quads on the same wing surface share identical vertex Cp values.
    const faceNormals=new Array(mesh.faces.length);
    const normalBuckets=new Map();
    for(let fi=0;fi<mesh.faces.length;fi++){
      const face=mesh.faces[fi];
      const points=face.v.map(i=>mesh.verts[i]);
      const n=normal(points[0],points[1],points[2]),middle=mean(points),origin=center.get(face.part);
      if((middle.x-origin.x)*n.x+(middle.y-origin.y)*n.y+(middle.z-origin.z)*n.z<0){n.x*=-1;n.y*=-1;n.z*=-1;}
      faceNormals[fi]=n;
      if(!physicalParts.has(face.part))continue;
      for(const vi of face.v){
        const key=face.part+":"+vi;
        let list=normalBuckets.get(key);
        if(!list){list=[];normalBuckets.set(key,list);}
        let match=null;
        for(const b of list){
          const len=Math.hypot(b.x,b.y,b.z)||1;
          if((b.x*n.x+b.y*n.y+b.z*n.z)/len>0.25){match=b;break;}
        }
        if(match){match.x+=n.x;match.y+=n.y;match.z+=n.z;}
        else list.push({x:n.x,y:n.y,z:n.z});
      }
    }
    function smoothNormal(part,vi,fn){
      const list=normalBuckets.get(part+":"+vi);
      if(!list)return fn;
      let best=fn,bestDot=-2;
      for(const b of list){
        const u=unit(b),d=u.x*fn.x+u.y*fn.y+u.z*fn.z;
        if(d>bestDot){bestDot=d;best=u;}
      }
      return best;
    }

    const vertCache=new Map();
    function mappedVert(p,vn,part,fallbackCp){
      const key=part+"|"+Math.round(p.x*1e5)+","+Math.round(p.y*1e5)+","+Math.round(p.z*1e5)+
        "|"+Math.round(vn.x*16)+","+Math.round(vn.y*16)+","+Math.round(vn.z*16);
      const cached=vertCache.get(key);
      if(cached!==undefined)return cached;
      const sample=sampleField(p,vn,solution,gap);
      const cp=sample?sample.cp:fallbackCp;
      const idx=mapped.verts.push({x:p.x,y:p.y,z:p.z,cp})-1;
      vertCache.set(key,idx);
      return idx;
    }

    for(let fi=0;fi<mesh.faces.length;fi++){
      const face=mesh.faces[fi];
      const points=face.v.map(i=>mesh.verts[i]);
      const physical=physicalParts.has(face.part);
      const n=faceNormals[fi];
      if(!physical){
        const v=points.map(p=>mapped.verts.push(p)-1);
        mapped.faces.push({...face,v});
        continue;
      }
      const cornerNormals=face.v.map(vi=>smoothNormal(face.part,vi,n));
      const div=lite||points.length!==4?1:face.group==="wing"?4:2;
      if(div===1){
        const hit=sampleField(mean(points),n,solution,gap);
        const v=points.map((p,k)=>mappedVert(p,cornerNormals[k],face.part,hit?hit.cp:NaN));
        if(hit){
          for(const vi of v)if(!Number.isFinite(mapped.verts[vi].cp))mapped.verts[vi].cp=hit.cp;
          mapped.faces.push({...face,v,color:scale(hit.cp),scientific:true,cp:hit.cp,at:hit.at,n});
        }else{
          mapped.faces.push({...face,v,color:"#abb3b6"});
        }
        continue;
      }
      const grid=[];
      for(let j=0;j<=div;j++){
        const vj=j/div;
        const pa=mix(points[0],points[3],vj),pb=mix(points[1],points[2],vj);
        const na=mix(cornerNormals[0],cornerNormals[3],vj),nb=mix(cornerNormals[1],cornerNormals[2],vj);
        const row=[];
        for(let i=0;i<=div;i++){
          const ui=i/div;
          row.push(mappedVert(mix(pa,pb,ui),unit(mix(na,nb,ui)),face.part,NaN));
        }
        grid.push(row);
      }
      for(let j=0;j<div;j++){
        for(let i=0;i<div;i++){
          const v=[grid[j][i],grid[j][i+1],grid[j+1][i+1],grid[j+1][i]];
          const p=mean(v.map(k=>mapped.verts[k]));
          const hit=sampleField(p,n,solution,gap);
          if(hit){
            for(const vi of v)if(!Number.isFinite(mapped.verts[vi].cp))mapped.verts[vi].cp=hit.cp;
            mapped.faces.push({...face,v,color:scale(hit.cp),scientific:true,cp:hit.cp,at:hit.at,n});
          }else{
            mapped.faces.push({...face,v,color:"#abb3b6"});
          }
        }
      }
    }
    return mapped;
  }
  function isolines(mesh,levels=contourLevels){
    const segments=[];
    if(!mesh?.faces?.length||!mesh?.verts?.length||!levels?.length)return segments;
    for(const face of mesh.faces){
      if(!face.scientific||!face.v||face.v.length<3)continue;
      const verts=face.v.map(vi=>{
        const pt=mesh.verts[vi];
        return {x:pt.x,y:pt.y,z:pt.z,cp:Number.isFinite(pt.cp)?pt.cp:face.cp};
      });
      const fn=face.n||normal(verts[0],verts[1],verts[2]);
      for(let k=1;k<verts.length-1;k++){
        const v0=verts[0],v1=verts[k],v2=verts[k+1];
        const c0=v0.cp,c1=v1.cp,c2=v2.cp;
        const lo=Math.min(c0,c1,c2),hi=Math.max(c0,c1,c2);
        if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo===hi)continue;
        for(let li=0;li<levels.length;li++){
          const level=levels[li];
          if(level<lo||level>hi)continue;
          let pA=null,pB=null;
          if((c0<level)!==(c1<level)){
            pA=mix(v0,v1,(level-c0)/(c1-c0));
          }
          if((c1<level)!==(c2<level)){
            const pt=mix(v1,v2,(level-c1)/(c2-c1));
            if(!pA)pA=pt;else pB=pt;
          }
          if((c2<level)!==(c0<level)){
            const pt=mix(v2,v0,(level-c2)/(c0-c2));
            if(!pA)pA=pt;else pB=pt;
          }
          if(pA&&pB){
            const d2=(pA.x-pB.x)**2+(pA.y-pB.y)**2+(pA.z-pB.z)**2;
            if(d2>1e-12)segments.push({a:pA,b:pB,level,part:face.part,group:face.group,n:fn});
          }
        }
      }
    }
    return segments;
  }
  function suctionPeak(mesh){
    if(!mesh?.faces?.length||!mesh?.verts?.length)return null;
    let bestUpper=null,bestAny=null;
    for(const face of mesh.faces){
      if(!face.scientific||face.group!=="wing"||!Number.isFinite(face.cp))continue;
      const pts=face.v.map(vi=>mesh.verts[vi]);
      const p=mean(pts);
      const fn=face.n||normal(pts[0],pts[1],pts[2]);
      const cand={x:p.x,y:p.y,z:p.z,cp:face.cp,n:fn,part:face.part};
      if(fn.z>0.15&&(!bestUpper||cand.cp<bestUpper.cp))bestUpper=cand;
      if(!bestAny||cand.cp<bestAny.cp)bestAny=cand;
    }
    return bestUpper||bestAny;
  }
  function slice(mesh,solution,model,station,lite){
    const bounds=VZ.render3d.meshBounds(mesh),L=model.fuselage.length;
    const extent=Math.max(Math.abs(bounds.c.y)+bounds.size.y/2,.01);
    const y=extent*station/100;
    const xmin=-.3*L,xmax=Math.max(L,bounds.c.x+bounds.size.x/2)+.38*L;
    const zmid=model.upperWing?.installed ? ((model.wing.mountZ||0)+(model.upperWing.mountZ||0))*.5 : model.wing.mountZ||0;
    const sliceHalf=model.upperWing?.installed ? Math.abs((model.upperWing.mountZ||0)-(model.wing.mountZ||0))*.6+Math.max(model.wing.rootChord,model.upperWing.rootChord)*.6 : 0;
    const half=Math.max(model.fuselage.height*1.8,L*.21,sliceHalf);
    const nx=lite?28:64,nz=lite?12:28;
    const result={verts:mesh.verts.slice(),faces:mesh.faces.slice()},start=result.verts.length;
    for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++)result.verts.push({x:xmin+(xmax-xmin)*i/nx,y,z:zmid+(j/nz-.5)*2*half});
    for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
      const idx=start+j*(nx+1)+i,v=[idx,idx+1,idx+nx+2,idx+nx+1],p=mean(v.map(k=>result.verts[k]));
      if(solution.inside(p.x,y,p.z))continue;
      const ratio=solution.velocityAt(p.x,y,p.z).ratio;
      const cp=1-ratio*ratio;
      result.faces.push({v,group:"slice",color:scale(cp),scientific:true,cp,at:{...p,ratio}});
    }
    return result;
  }
  VZ.airflowMap={surface,slice,scale,pressureStops,contourLevels,isolines,contourSegments:isolines,suctionPeak};
})(globalThis);
