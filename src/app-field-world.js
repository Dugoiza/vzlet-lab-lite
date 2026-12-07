(function (root) {
  "use strict";
  const sampleSpacing = 24;
  const transitionWidth = 800;
  const seaLevel = -125.19734954833984;
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const smooth = n => n * n * (3 - 2 * n);

  function proceduralHeight(x, y) {
    const coast = 0.39*x + 0.55*y + 950 + 380*Math.sin(x/2400) + 230*Math.sin(y/1700);
    if (coast <= 0) return seaLevel;
    const inland = smooth(Math.min(coast/3500, 1));
    const hills = 315 + 100*Math.sin(x/1450)*Math.cos(y/1130) +
      54*Math.sin(x/420 + y/540) + 17*Math.cos(x/173 - y/221);
    return seaLevel + inland*hills;
  }

  function extend(surface) {
    const current = surface.version === "uch-dere-surface/3";
    const previous = current ? {...extend(surface.legacy),legacy:surface} : surface;
    const {bounds} = surface;
    const fans = new Map();
    const step = sampleSpacing;
    function distance(x, y) {
      return Math.hypot(x-clamp(x,bounds.left,bounds.right), y-clamp(y,bounds.bottom,bounds.top));
    }
    function vertexHeight(x, y) {
      if (surface.contains(x,y)) return surface.at(x,y);
      const edgeX = clamp(x,bounds.left,bounds.right), edgeY = clamp(y,bounds.bottom,bounds.top);
      const dx = x-edgeX, dy = y-edgeY, d = Math.hypot(dx,dy);
      const far = proceduralHeight(x, y);
      if (d >= transitionWidth) return far;
      const edge = surface.at(edgeX,edgeY);
      const reach = -Math.expm1(-d/100)*100/d;
      const inside = surface.at(edgeX-dx*reach,edgeY-dy*reach);
      const extended = 2*edge-inside;
      return extended + (far-extended)*smooth(d/transitionWidth);
    }

    // The source GLB has 6 m boundary vertices and a rectangular sea mesh ending at y=-1400.
    // A fan keeps this original edge, including both sides of the water step, on the outside tile.
    function seamFan(x0,y0) {
      const x1=x0+step, y1=y0+step;
      let edge;
      if (y0>=bounds.bottom && y1<=bounds.top) {
        if (x0===bounds.right) edge="west";
        if (x1===bounds.left) edge="east";
      }
      if (x0>=bounds.left && x1<=bounds.right) {
        if (y0===bounds.top) edge="south";
        if (y1===bounds.bottom) edge="north";
      }
      if (!edge) return null;
      const key=x0+","+y0;
      if(fans.has(key))return fans.get(key);
      const vertical=edge==="east"||edge==="west";
      const fixed=vertical?(edge==="west"?x0:x1):(edge==="south"?y0:y1);
      const begin=vertical?y0:x0;
      const height=t=>vertical?surface.at(fixed,t):surface.at(t,fixed);
      const vertices=[];
      function append(t,h) {
        const last=vertices.at(-1);
        if(last && t===(vertical?last.y:last.x) && Math.abs(last.height-h)<1e-7) return;
        vertices.push({x:vertical?fixed:t,y:vertical?t:fixed,height:h});
      }
      function segment(a,b,depth) {
        const mid=(a+b)/2, ha=height(a), hb=height(b), hm=height(mid);
        const q1=height((a+mid)/2), q3=height((mid+b)/2);
        // Interpolate the two one-sided endpoints at the discontinuous perimeter of the sea.
        const left=vertical&&a===-1400&&Math.abs(2*q1-hm-ha)>0.1 ? 2*q1-hm : ha;
        const right=vertical&&b===-1400&&Math.abs(2*q3-hm-hb)>0.1 ? 2*q3-hm : hb;
        if(depth<21 && Math.abs(hm-(left+right)/2)>1e-7) {
          segment(a,mid,depth+1); segment(mid,b,depth+1);
        } else {
          append(a,left); append(b,right);
        }
      }
      const cuts=[begin,begin+6,begin+12,begin+18,begin+step];
      if(vertical&&begin < -1400 && begin+step > -1400)cuts.push(-1400);
      cuts.sort((a,b)=>a-b);
      for(let i=1;i<cuts.length;i++)segment(cuts[i-1],cuts[i],0);
      const fan={edge,vertices};
      fans.set(key,fan);
      return fan;
    }

    function triangleHeight(x, y) {
      const x0=Math.floor(x/step)*step, y0=Math.floor(y/step)*step;
      const u=(x-x0)/step, v=(y-y0)/step, lower=u+v<=1;
      if(u===0&&v===0)return vertexHeight(x0,y0);
      const fan=seamFan(x0,y0);
      if(fan && lower===(fan.edge==="west"||fan.edge==="south")) {
        const vertical=fan.edge==="east"||fan.edge==="west";
        const base=fan.edge==="west"||fan.edge==="south";
        const fraction=vertical?u:v, weight=base?fraction:1-fraction;
        const apexX=x0+(fan.edge==="west"||fan.edge==="north"?step:0);
        const apexY=y0+(fan.edge==="east"||fan.edge==="south"?step:0);
        const apex=vertexHeight(apexX,apexY);
        if(weight>=1)return apex;
        const axis=vertical?"y":"x", apexAlong=vertical?apexY:apexX;
        const t=apexAlong+((vertical?y:x)-apexAlong)/(1-weight);
        const vertices=fan.vertices;
        for(let i=1;i<vertices.length;i++) {
          const a=vertices[i-1], b=vertices[i];
          if(b[axis]===a[axis]||t>b[axis]+1e-8)continue;
          const z=a.height+(b.height-a.height)*clamp((t-a[axis])/(b[axis]-a[axis]),0,1);
          return z+(apex-z)*weight;
        }
      }
      const right=vertexHeight(x0+step,y0), top=vertexHeight(x0,y0+step);
      if(lower) {
        const base=vertexHeight(x0,y0);
        return base+u*(right-base)+v*(top-base);
      }
      const opposite=vertexHeight(x0+step,y0+step);
      return opposite+(1-u)*(top-opposite)+(1-v)*(right-opposite);
    }

    function contactTrianglesIn(left,bottom,right,top){
      if(![left,bottom,right,top].every(Number.isFinite))return [];
      const patches=[...(surface.trianglesIn?.(left,bottom,right,top)??[])];
      const point=(x,y)=>({x,y,z:vertexHeight(x,y)});
      const append=(a,b,c)=>{
        const tri=root.VZ.fieldGround.triangle(a,b,c);
        if(tri&&tri.right>=left&&tri.left<=right&&tri.top>=bottom&&tri.bottom<=top)patches.push(tri);
      };
      for(let x=Math.floor(left/step)*step;x<=right;x+=step)for(let y=Math.floor(bottom/step)*step;y<=top;y+=step){
        if(x>=bounds.left&&x+step<=bounds.right&&y>=bounds.bottom&&y+step<=bounds.top)continue;
        const a=point(x,y),b=point(x+step,y),c=point(x,y+step),d=point(x+step,y+step);
        const fan=seamFan(x,y),lower=fan&&(fan.edge==="west"||fan.edge==="south");
        if(!lower)append(a,b,c);
        if(!fan||lower)append(d,c,b);
        if(fan){
          const apex=fan.edge==="west"||fan.edge==="north"?b:c;
          const edges=fan.vertices.map(({x,y,height:z})=>({x,y,z}));
          for(let i=1;i<edges.length;i++)append(edges[i-1],edges[i],apex);
        }
      }
      return patches;
    }

    const world = {
      ...surface,legacy:previous,sampleSpacing,seamFan,contactTrianglesIn,openWorld:true,
      version:current?"uch-dere-expanse/4":"uch-dere-expanse/3",
      region(x,y) {
        if(surface.contains(x,y))return "survey";
        return distance(x,y)<transitionWidth?"transition":"procedural";
      },
      contains(x,y) { return Number.isFinite(x)&&Number.isFinite(y); },
      at(x,y) { return surface.contains(x,y)?surface.at(x,y):triangleHeight(x,y); }
    };
    return current ? {...world,legacy:world,version:"uch-dere-expanse/5",solidTerrain:true} : world;
  }

  root.VZ.fieldWorld = { extend, seaLevel, transitionWidth };
})(globalThis);
