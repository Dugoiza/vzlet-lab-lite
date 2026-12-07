(function(root){
  "use strict";
  const stops=[[0,[27,48,70]],[.5,[36,92,133]],[.85,[70,145,155]],[1,[193,219,215]],[1.15,[236,202,139]],[1.35,[204,124,61]],[1.65,[153,55,42]]];
  function color(ratio){
    if(ratio<=0)return stops[0][1];
    for(let k=1;k<stops.length;k++){
      const [b,c2]=stops[k],[a,c1]=stops[k-1];
      if(ratio<=b){const f=(ratio-a)/(b-a);return c1.map((v,i)=>Math.round(v+(c2[i]-v)*f));}
    }
    return stops[stops.length-1][1];
  }
  const colors=Array.from({length:512},(_,i)=>color(1.65*i/511));
  function create(canvas){
    const ctx=canvas.getContext('2d'),raster=document.createElement('canvas'),rctx=raster.getContext('2d');
    let grid=null,frame=null,image=null,particles=[],lastStep=null;
    function setGrid(value){
      grid=value;frame=null;particles=[];lastStep=null;
      raster.width=value.nx;raster.height=value.ny;image=rctx.createImageData(value.nx,value.ny);
      for(let k=0;k<(value.nx<=128?220:440);k++){
        particles.push({x:1+((k*.61803398875)%1)*(grid.nx-2),y:1+((k*.41421356237)%1)*(grid.ny-2)});
      }
    }
    function velocity(x,y){
      if(!grid||!frame||x<.5||x>grid.nx-1.5||y<.5||y>grid.ny-1.5)return null;
      if(grid.solid[Math.floor(y)*grid.nx+Math.floor(x)])return null;
      const ix=Math.floor(x-.5),iy=Math.floor(y-.5),fx=x-.5-ix,fy=y-.5-iy,k=iy*grid.nx+ix,n=grid.nx;
      const a=(1-fx)*(1-fy),b=fx*(1-fy),c=(1-fx)*fy,d=fx*fy;
      return {x:a*frame.vx[k]+b*frame.vx[k+1]+c*frame.vx[k+n]+d*frame.vx[k+n+1],y:a*frame.vy[k]+b*frame.vy[k+1]+c*frame.vy[k+n]+d*frame.vy[k+n+1]};
    }
    function advance(p,dt){
      const a=velocity(p.x,p.y);if(!a)return false;
      const b=velocity(p.x+.5*a.x*dt,p.y+.5*a.y*dt);if(!b)return false;
      const x=p.x+b.x*dt,y=p.y+b.y*dt;if(!velocity(x,y))return false;p.x=x;p.y=y;return true;
    }
    function paint(redraw=false){
      if(!grid||!frame)return;
      const width=canvas.clientWidth||760,height=canvas.clientHeight||360,dpr=Math.min(devicePixelRatio||1,grid.nx<=128?1:1.75);
      const w=Math.round(width*dpr),h=Math.round(height*dpr);
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.clearRect(0,0,width,height);
      // Letterbox on narrow layouts so profile thickness and alpha retain their physical aspect ratio.
      const scale=Math.min(width/grid.nx,height/grid.ny),ox=(width-grid.nx*scale)/2,oy=(height-grid.ny*scale)/2;
      const screenX=x=>ox+x*scale, screenY=y=>oy+(grid.ny-y)*scale;
      if(!redraw){
        for(let y=0;y<grid.ny;y++)for(let x=0;x<grid.nx;x++){
          const k=y*grid.nx+x,j=((grid.ny-1-y)*grid.nx+x)*4;
          const r=grid.u0?Math.hypot(frame.vx[k],frame.vy[k])/grid.u0:0;
          const value=colors[Math.max(0,Math.min(511,Math.round(r/1.65*511)))];
          image.data[j]=value[0];image.data[j+1]=value[1];image.data[j+2]=value[2];image.data[j+3]=255;
        }
        rctx.putImageData(image,0,0);
      }
      ctx.save();ctx.beginPath();ctx.rect(ox,oy,grid.nx*scale,grid.ny*scale);ctx.clip();
      ctx.imageSmoothingEnabled=true;ctx.drawImage(raster,ox,oy,grid.nx*scale,grid.ny*scale);
      if(grid.u0){
        ctx.lineWidth=.75;ctx.strokeStyle='rgba(249,253,251,.58)';ctx.beginPath();
        for(let row=1;row<27;row++){
          const p={x:1,y:grid.ny*row/27};ctx.moveTo(screenX(p.x),screenY(p.y));
          for(let k=0;k<grid.nx*1.4;k++){
            const v=velocity(p.x,p.y);if(!v)break;const mag=Math.hypot(v.x,v.y);if(mag<.0002||!advance(p,.9/mag))break;
            ctx.lineTo(screenX(p.x),screenY(p.y));
          }
        }
        ctx.stroke();
        const ticks=lastStep===null||redraw?0:Math.max(0,frame.stepCount-lastStep);
        const segments=Math.max(1,Math.ceil(ticks/6)),step=ticks/segments;
        ctx.lineWidth=Math.max(1,scale*.32);ctx.lineCap='round';ctx.strokeStyle='rgba(23,56,64,.72)';ctx.beginPath();
        for(let i=0;i<particles.length;i++){
          const p=particles[i];
          for(let j=0;j<segments;j++)if(!advance(p,step)){p.x=.55;p.y=1+((i*.41421356237+frame.stepCount*.00037)%1)*(grid.ny-2);break;}
          const v=velocity(p.x,p.y);if(!v)continue;
          ctx.moveTo(screenX(p.x-v.x*11),screenY(p.y-v.y*11));ctx.lineTo(screenX(p.x),screenY(p.y));
        }
        ctx.stroke();lastStep=frame.stepCount;
      }
      if(grid.polygon.length){
        ctx.beginPath();grid.polygon.forEach((pt,i)=>i?ctx.lineTo(screenX(pt.x),screenY(pt.y)):ctx.moveTo(screenX(pt.x),screenY(pt.y)));
        ctx.closePath();ctx.fillStyle='#f8faf5';ctx.fill();ctx.strokeStyle='#19373d';ctx.lineWidth=Math.max(1,Math.min(2,scale*.34));ctx.stroke();
      }
      ctx.restore();
    }
    function probe(px,py){
      if(!frame||!grid||!grid.u0)return null;
      const w=canvas.clientWidth,h=canvas.clientHeight,scale=Math.min(w/grid.nx,h/grid.ny);
      const x=(px-(w-grid.nx*scale)/2)/scale,y=grid.ny-(py-(h-grid.ny*scale)/2)/scale,v=velocity(x,y);
      return v?{ratio:grid.u0?Math.hypot(v.x,v.y)/grid.u0:0,xOverC:(x-grid.at.x)/grid.chord+.25,yOverC:(y-grid.at.y)/grid.chord}:null;
    }
    return {setGrid,setFrame(f){frame=f;paint();},redraw(){paint(true);},probe};
  }
  (root.VZ=root.VZ||{}).aeolusView={create};
})(globalThis);

