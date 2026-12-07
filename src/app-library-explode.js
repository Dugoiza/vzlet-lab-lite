(function(root){
  "use strict";
  const VZ=root.VZ;
  const zero=[0,0,0];
  const average=([min,max])=>(min+max)/2;

  function layout(items,bounds,study){
    const vectors=new Map();
    if(items.length<2)return vectors;
    const [length,height,span]=bounds.map(([min,max])=>max-min);
    const centre=bounds.map(average),scale=Math.max(length*.28,span*.19,height*.45,.0001);
    const assign=(item,direction)=>{
      if(!vectors.has(item)&&direction.some(n=>n))vectors.set(item,direction.map(n=>n*scale));
    };
    for(const motion of study?.motions||[]){
      if(motion.kind!=="access")continue;
      const side=motion.acts.at(-1).pivot[2]-centre[2];
      const direction=Math.abs(side)>span*.02?[-.16,.23,Math.sign(side)*.96]:[-.48,1.02,.13];
      for(const item of motion.items)assign(item,direction);
    }
    const cabinDirections={shell:[.25,1.16,-.58],panel:[-.85,.33,.62],seats:[-.12,-.17,.86],
      "panel-covers":[-.64,.42,.78],"panel-screws":[-.45,.52,.88],
      "baggage-cabin-seats":[-.12,-.17,.86],pedals:[-.62,-.32,.58],cabin:[.35,-.22,.67],
      "mi-interior":[.52,-.15,.70],"canopy-frames":[-.32,.82,.20]};
    for(const group of study?.groups||[]){
      const direction=cabinDirections[group.id];
      if(direction)for(const item of group.items)assign(item,direction);
    }
    for(const item of items){
      const [x,y,z]=item.bounds.map((range,i)=>average(range)-centre[i]);
      const side=Math.abs(z)>span*.025?Math.sign(z):0,forward=Math.sign(x)||-1;
      let direction;
      switch(item.group){
        case "Крыло": direction=side?[0,.07,side]:[0,.73,0];break;
        case "Оперение": direction=[1,.15,side*.22];break;
        case "Управление": direction=side?[.23,.25,side*.80]:[.9,.34,0];break;
        case "Шасси": direction=[forward*.08,-.78,side*.33];break;
        case "Силовая установка": direction=[forward*.88,-.16,side*.48];break;
        case "Кабина": direction=[-.31,.68,.28];break;
        case "Корпус": continue;
        default: direction=[x/Math.max(length*.5,scale),y/Math.max(height,scale),z/Math.max(span*.5,scale)];
      }
      assign(item,direction);
    }
    if(!vectors.size){
      items.slice(1).forEach((item,i)=>assign(item,[(i%2?1:-1)*.2,.28+(i%4)*.09,(i%2?1:-1)*.37]));
    }
    return vectors;
  }

  function frame(items,vectors,amount){
    if(!amount)return null;
    const bounds=zero.map(()=>[Infinity,-Infinity]),extents=[];
    for(const item of items){
      if(!item.visible)continue;
      const vector=vectors.get(item)||zero;
      const [xs,ys,zs]=item.bounds.map(([min,max],i)=>{
        const shift=vector[i]*amount,lo=min+shift,hi=max+shift;
        bounds[i][0]=Math.min(bounds[i][0],lo);bounds[i][1]=Math.max(bounds[i][1],hi);
        return [lo,hi];
      });
      for(const x of xs)for(const y of ys)for(const z of zs)extents.push({x,y,z});
    }
    if(!extents.length)return null;
    const [x,y,z]=bounds.map(average);
    return {mid:{x,y,z},radius:Math.max(.001,...bounds.map(([min,max])=>max-min))*.5,extents};
  }

  function withDisplayOffsets(scene,vectors,amount,visit){
    if(!amount)return visit();
    scene.updateMatrixWorld(true);
    const automatic=scene.matrixWorldAutoUpdate,rest=[];
    scene.matrixWorldAutoUpdate=false;
    try{
      for(const [item,[x,y,z]] of vectors){
        if(!item.visible)continue;
        for(const mesh of item.nodes){
          const m=mesh.matrixWorld.elements;
          rest.push([m,m[12],m[13],m[14]]);
          m[12]+=x*amount;m[13]+=y*amount;m[14]+=z*amount;
        }
      }
      return visit();
    }finally{
      for(const [m,x,y,z] of rest){m[12]=x;m[13]=y;m[14]=z;}
      scene.matrixWorldAutoUpdate=automatic;
    }
  }

  function softwareVertices(cache,vectors,amount){
    if(!amount)return cache.verts;
    if(cache.exploded?.amount===amount&&cache.exploded.vectors===vectors)return cache.exploded.verts;
    const verts=cache.verts.slice();
    for(const {item,first,end} of cache.parts){
      const v=vectors.get(item);
      if(!v)continue;
      for(let i=first;i<end;i++){
        const p=cache.verts[i];
        verts[i]={x:p.x+v[0]*amount,y:p.y-v[2]*amount,z:p.z+v[1]*amount};
      }
    }
    cache.exploded={amount,vectors,verts};return verts;
  }

  VZ.libraryExplode={layout,frame,withDisplayOffsets,softwareVertices};
})(globalThis);
