/* Shared opaque-mesh renderer. Both paths consume the same triangles, colours,
   camera coordinates and depth range. Coordinates and dimensions are in SI. */
(function(root){
  "use strict";
  const VZ=root.VZ;
  const prepared=new WeakMap();
  const axes=["x","y","z"];
  const rgb=hex=>[16,8,0].map(shift=>(parseInt(hex.slice(1),16)>>shift)&255);
  const cross2=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);

  // Project onto the face's dominant plane, including vertical end caps.
  function plane(face,vertices){
    const normal={x:0,y:0,z:0};
    let a=vertices[face.at(-1)];
    for(const i of face){
      const b=vertices[i];
      normal.x+=(a.y-b.y)*(a.z+b.z);
      normal.y+=(a.z-b.z)*(a.x+b.x);
      normal.z+=(a.x-b.x)*(a.y+b.y);
      a=b;
    }
    const length=Math.hypot(normal.x,normal.y,normal.z);
    if(!length)return null;
    for(const k of axes)normal[k]/=length;
    return normal;
  }

  function triangulate(indices,vertices,normal){
    if(indices.length===3)return [[0,1,2]];
    const dominant=axes.reduce((a,b)=>Math.abs(normal[a])>Math.abs(normal[b])?a:b);
    const [u,v]=axes.filter(axis=>axis!==dominant);
    const pts=indices.map(i=>({x:vertices[i][u],y:vertices[i][v]}));
    const count=pts.length;
    let turns=0;
    for(let i=0;i<count;i++){
      const turn=Math.sign(cross2(pts[(i+count-1)%count],pts[i],pts[(i+1)%count]));
      if(turn&&turns&&turn!==turns){turns=2;break;}
      if(turn)turns=turn;
    }
    if(turns!==2)return Array.from({length:count-2},(_,i)=>[0,i+1,i+2]);
    const T=root.VZField3D;
    if(T?.ShapeUtils)return T.ShapeUtils.triangulateShape(pts.map(p=>new T.Vector2(p.x,p.y)),[]);
    // Keep the same concave contour when the optional Three bundle is absent.
    let area=0;
    pts.forEach((p,i)=>{const q=pts[(i+1)%count];area+=p.x*q.y-q.x*p.y;});
    const ring=pts.map((_,i)=>i),result=[],sign=Math.sign(area);
    while(ring.length>2){
      const n=ring.length;
      let clipped=false;
      for(let k=0;k<n;k++){
        const a=ring[(k+n-1)%n],b=ring[k],c=ring[(k+1)%n];
        const turn=sign*cross2(pts[a],pts[b],pts[c]);
        if(turn<0)continue;
        if(turn>0&&ring.some(j=>j!==a&&j!==b&&j!==c&&
          sign*cross2(pts[a],pts[b],pts[j])>=0&&sign*cross2(pts[b],pts[c],pts[j])>=0&&sign*cross2(pts[c],pts[a],pts[j])>=0))continue;
        if(turn>0)result.push([a,b,c]);
        ring.splice(k,1);clipped=true;break;
      }
      if(!clipped)break;
    }
    return result;
  }

  function prepare(mesh,palette){
    const cached=prepared.get(mesh);
    if(cached)return cached;
    const triangles=[],unique=new Map(),locations=new Map();
    const welded=mesh.verts.map(p=>{
      const key=p.x+","+p.y+","+p.z;
      if(!locations.has(key))locations.set(key,locations.size);
      return locations.get(key);
    });
    const selected=[],polygons=new Map();
    for(const face of mesh.faces){
      const indices=face.v;
      if(indices.length<3)continue;
      const normal=plane(indices,mesh.verts);
      if(!normal)continue;
      const color=face.color||palette[face.group]||"#DCE4EE";
      const material={normal,face,color:rgb(color)};
      const rank=(face.scientific?"0":"1")+(face.part||"")+"/"+(face.group||"")+"/"+color+
        "/"+Math.sign(normal.x||normal.y||normal.z);
      // Reversing a quad can change its tessellation diagonal. Resolve exact
      // duplicate polygon rings before triangulating, including reindexed OBJ.
      if(indices.length>3){
        const ring=indices.map(i=>welded[i]),n=ring.length,start=ring.indexOf(Math.min(...ring));
        const forward=ring.map((_,i)=>ring[(start+i)%n]).join("/");
        const reverse=ring.map((_,i)=>ring[(start-i+n)%n]).join("/");
        const key=forward<reverse?forward:reverse,previous=polygons.get(key);
        if(previous&&previous.rank<=rank)continue;
        const index=previous?previous.index:selected.length;
        selected[index]={material,rank};polygons.set(key,{index,rank});
      }else selected.push({material,rank});
    }
    for(const {material,rank} of selected){
      const {face,normal}=material,indices=face.v;
      for(const tri of triangulate(indices,mesh.verts,normal)){
        const ids=tri.map(k=>indices[k]);
        const identity=ids.map(i=>welded[i]).sort((a,b)=>a-b).join("/");
        // A scientific sample takes precedence on an exactly coincident model
        // face. With duplicate imported faces, retain a stable material choice.
        const duplicate=unique.get(identity);
        if(duplicate&&duplicate.rank<=rank)continue;
        const edges=tri.map((_,k)=>{
          const dist=Math.abs(tri[(k+1)%3]-tri[(k+2)%3]);
          return dist===1||dist===indices.length-1;
        });
        const index=duplicate?duplicate.index:triangles.length;
        triangles[index]={ids,edges,material};unique.set(identity,{rank,index});
      }
    }
    prepared.set(mesh,triangles);return triangles;
  }

  function cameraSpace(cam,W,H,verts){
    const view=cam.kind==="view";
    const cp=Math.cos(cam.pitch||0),sp=Math.sin(cam.pitch||0),cy=Math.cos(cam.yaw||0),sy=Math.sin(cam.yaw||0);
    const origin=view?cam.eye:cam.target;
    const right=view?cam.right:{x:sy,y:-cy,z:0};
    const up=view?cam.up:{x:cy*sp,y:sy*sp,z:cp};
    const forward=view?cam.fwd:{x:cy*cp,y:sy*cp,z:-sp};
    const focal=view?cam.f:H/(2*Math.tan(cam.fov*Math.PI/360));
    const sx=2*focal/W,syScale=2*focal/H;
    let min=Infinity,max=-Infinity;
    const points=verts.map(p=>{
      const x=p.x-origin.x,y=p.y-origin.y,z=p.z-origin.z;
      const d=x*forward.x+y*forward.y+z*forward.z+(view?0:cam.dist);
      min=Math.min(min,d);max=Math.max(max,d);
      return [(x*right.x+y*right.y+z*right.z)*sx,(x*up.x+y*up.y+z*up.z)*syScale,d];
    });
    const near=Math.max(view?.05:.02,min*.98);
    return {points,near,far:Math.max(near+.001,max*1.02)};
  }

  const defaultLight={x:-.45,y:-.35,z:.82};
  function vertexPaint(mesh,tri,opts){
    const {face,normal,color}=tri.material,light=opts.light||defaultLight;
    const dot=normal.x*light.x+normal.y*light.y+normal.z*light.z;
    const key=dot>=0?.56*dot:.14*Math.abs(dot)+.04;
    const sky=.18*(.5+.5*normal.z);
    const rim=.10*Math.pow(1-Math.min(1,Math.abs(dot)),2);
    const intensity=face.scientific?1:Math.min(1.05,.26+key+sky+rim);
    const selected=!face.scientific&&opts.highlight&&(face.group===opts.highlight||face.part===opts.highlight||
      (opts.highlight==="upperWing"&&face.part?.startsWith("upperWing")));
    const tint=opts.selectionTint||[232,120,50];
    const blend=opts.selectionBlend??(opts.studio?.28:.30);
    const flat=color.map((v,k)=>{
      const kMult=face.scientific?1:Math.min(1.06,.26+key*(k===0?1.02:k===1?1:.96)+sky*(k===0?.94:k===1?.98:1.05)+rim);
      const shaded=Math.min(255,Math.round(v*kMult));
      return selected?Math.min(255,Math.round(shaded*(1-blend)+tint[k]*blend*intensity)):shaded;
    });
    return tri.ids.map(i=>{
      const paint=mesh.verts[i].paint;
      if(!paint||face.scientific)return flat;
      if(!selected)return paint.map(v=>Math.min(255,Math.round(v*255)));
      return paint.map((v,k)=>Math.min(255,Math.round(v*255*(1-blend)+tint[k]*blend*(.45+.55*Math.min(1,v)))));
    });
  }

  let gpu,soft;
  function createGPU(){
    const T=root.VZField3D;
    if(!T?.WebGLRenderer)return null;
    const canvas=root.document.createElement("canvas");
    const context=canvas.getContext("webgl2",{alpha:true,antialias:true,depth:true,premultipliedAlpha:true});
    if(!context)return null;
    const renderer=new T.WebGLRenderer({canvas,context,alpha:true,antialias:true});
    renderer.setClearColor(0,0);
    const uniforms={depthA:{value:0},depthB:{value:0},edgeWidth:{value:0},sheet:{value:null}};
    const material=new T.ShaderMaterial({side:T.DoubleSide,uniforms,
      vertexShader:`attribute vec3 tint; attribute vec3 boundary; attribute vec2 paperUV;
        uniform float depthA,depthB; varying vec3 rgb,edge; varying vec2 uvSheet;
        void main(){gl_Position=vec4(position.xy,depthA*position.z+depthB,position.z);
          rgb=tint;edge=boundary;uvSheet=paperUV;}`,
      fragmentShader:`varying vec3 rgb,edge; varying vec2 uvSheet; uniform float edgeWidth; uniform sampler2D sheet;
        void main(){vec3 dist=edge/max(fwidth(edge),vec3(1e-7));
          float line=edgeWidth>0.?1.-smoothstep(0.,edgeWidth,min(dist.x,min(dist.y,dist.z))):0.;
          vec3 paper=uvSheet.x<0.?vec3(1.):texture2D(sheet,uvSheet).rgb;
          gl_FragColor=vec4(rgb*paper*(1.-.13*line),1.);}`
    });
    const mesh=new T.Mesh(new T.BufferGeometry(),material);
    mesh.frustumCulled=false;
    const scene=new T.Scene();scene.add(mesh);
    return {T,renderer,mesh,scene,camera:new T.PerspectiveCamera(),canvas,uniforms,textures:new Map(),capacity:0};
  }

  function gpuFrame(device,frame,width,height,edgeWidth){
    const {T,renderer,mesh,scene,camera,canvas,uniforms}=device;
    if(renderer.getContext().isContextLost())return null;
    const {triangles,vertices,near,far}=frame,n=triangles.length*3;
    if(n>device.capacity){
      mesh.geometry.dispose();mesh.geometry=new T.BufferGeometry();
      device.capacity=2**Math.ceil(Math.log2(Math.max(3,n)));
      for(const name of ["position","tint","boundary"]){
        mesh.geometry.setAttribute(name,new T.BufferAttribute(new Float32Array(3*device.capacity),3));
      }
      mesh.geometry.setAttribute("paperUV",new T.BufferAttribute(new Float32Array(2*device.capacity),2));
    }
    const attributes=mesh.geometry.attributes;
    let offset=0;
    for(const tri of triangles){
      const colors=vertexPaint(frame.mesh,tri,frame.opts);
      for(let j=0;j<3;j++,offset+=3){
        attributes.position.array.set(vertices[tri.ids[j]],offset);
        const uv=frame.opts.studio&&!tri.material.face.scientific&&frame.mesh.verts[tri.ids[j]].paperUV;
        const texOffset=offset/3*2;
        attributes.paperUV.array[texOffset]=uv?uv[0]:-1;
        attributes.paperUV.array[texOffset+1]=uv?uv[1]:-1;
        for(let k=0;k<3;k++){
          attributes.tint.array[offset+k]=colors[j][k]/255;
          attributes.boundary.array[offset+k]=!tri.edges[k]||tri.material.face.scientific||k===j?1:0;
        }
      }
    }
    for(const a of Object.values(attributes)){a.clearUpdateRanges();a.addUpdateRange(0,n*a.itemSize);a.needsUpdate=true;}
    if(frame.opts.studio){
      const sheet=VZ.render3d.studioSheet(frame.opts.skin);
      if(!device.textures.has(sheet)){
        const texture=new T.DataTexture(sheet.data,sheet.width,sheet.height,T.RGBAFormat);
        texture.minFilter=T.LinearFilter;texture.magFilter=T.LinearFilter;texture.needsUpdate=true;device.textures.set(sheet,texture);
      }
      uniforms.sheet.value=device.textures.get(sheet);
    }
    mesh.geometry.setDrawRange(0,n);
    uniforms.depthA.value=(far+near)/(far-near);
    uniforms.depthB.value=-2*far*near/(far-near);
    uniforms.edgeWidth.value=frame.opts.edges===false?0:edgeWidth;
    if(canvas.width!==width||canvas.height!==height)renderer.setSize(width,height,false);
    renderer.render(scene,camera);return canvas;
  }

  function clipNear(triangle,near){
    if(triangle.every(v=>v[2]>=near))return triangle;
    const out=[];
    let a=triangle.at(-1);
    for(const b of triangle){
      if((b[2]>=near)!==(a[2]>=near)){
        const t=(near-a[2])/(b[2]-a[2]);
        out.push(a.map((n,i)=>n+t*(b[i]-n)));
      }
      if(b[2]>=near)out.push(b);
      a=b;
    }
    return out;
  }

  function rasterTriangle(a,b,c,width,height,depth,pixels,edgeWidth,sheet){
    const area=cross2(a,b,c);
    if(!Number.isFinite(area)||Math.abs(area)<1e-7)return;
    const left=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)-.5)),right=Math.min(width-1,Math.floor(Math.max(a.x,b.x,c.x)-.5));
    const top=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y)-.5)),bottom=Math.min(height-1,Math.floor(Math.max(a.y,b.y,c.y)-.5));
    const ux=(b.y-c.y)/area,uy=(c.x-b.x)/area,vx=(c.y-a.y)/area,vy=(a.x-c.x)/area;
    const invU=1/(Math.abs(ux)+Math.abs(uy)||1),invV=1/(Math.abs(vx)+Math.abs(vy)||1);
    const invW=1/(Math.abs(ux+vx)+Math.abs(uy+vy)||1);
    const flat=a.rgb.every((v,k)=>v===b.rgb[k]&&v===c.rgb[k]);
    for(let y=top;y<=bottom;y++){
      const dx=left+.5-c.x,dy=y+.5-c.y;
      let u=ux*dx+uy*dy,v=vx*dx+vy*dy;
      for(let x=left;x<=right;x++,u+=ux,v+=vx){
        const w=1-u-v;
        if(u< -1e-8||v< -1e-8||w< -1e-8)continue;
        const q=u*a.q+v*b.q+w*c.q,index=y*width+x;
        if(q<=depth[index])continue;
        depth[index]=q;
        const edgeDist=Math.min(a.boundary?u*invU:Infinity,b.boundary?v*invV:Infinity,c.boundary?w*invW:Infinity);
        const shade=edgeWidth&&edgeDist<edgeWidth ? .87+.13*Math.max(0,edgeDist/edgeWidth):1;
        const pixel=index*4;
        let texel=0,fx=0,fy=0;
        const paper=sheet&&a.uv[0]>=0;
        if(paper){
          const tx=(u*a.q*a.uv[0]+v*b.q*b.uv[0]+w*c.q*c.uv[0])/q*sheet.width-.5;
          const ty=(u*a.q*a.uv[1]+v*b.q*b.uv[1]+w*c.q*c.uv[1])/q*sheet.height-.5;
          const x0=Math.max(0,Math.min(sheet.width-2,Math.floor(tx))),y0=Math.max(0,Math.min(sheet.height-2,Math.floor(ty)));
          fx=Math.max(0,Math.min(1,tx-x0));fy=Math.max(0,Math.min(1,ty-y0));texel=4*(y0*sheet.width+x0);
        }
        for(let k=0;k<3;k++){
          let color=shade*(flat?a.rgb[k]:(u*a.q*a.rgb[k]+v*b.q*b.rgb[k]+w*c.q*c.rgb[k])/q);
          if(paper){
            const i=texel+k,j=i+4*sheet.width,d=sheet.data;
            color*=((d[i]*(1-fx)+d[i+4]*fx)*(1-fy)+(d[j]*(1-fx)+d[j+4]*fx)*fy)/255;
          }
          pixels[pixel+k]=color;
        }
        pixels[pixel+3]=255;
      }
    }
  }

  function softwareFrame(frame,width,height,edgeWidth){
    if(!soft){const canvas=root.document.createElement("canvas");soft={canvas,ctx:canvas.getContext("2d")};}
    const {canvas,ctx}=soft;
    if(width!==canvas.width||height!==canvas.height||!soft.image){
      canvas.width=width;canvas.height=height;
      soft.image=ctx.createImageData(width,height);soft.depth=new Float32Array(width*height);
    }
    const image=soft.image,depth=soft.depth;
    const sheet=frame.opts.studio?VZ.render3d.studioSheet(frame.opts.skin):null;
    image.data.fill(0);depth.fill(0);
    for(const tri of frame.triangles){
      const colors=vertexPaint(frame.mesh,tri,frame.opts);
      const vertices=tri.ids.map((id,j)=>[...frame.vertices[id],...colors[j],...(frame.opts.studio&&!tri.material.face.scientific&&frame.mesh.verts[id].paperUV||[-1,-1])]);
      const poly=clipNear(vertices,frame.near);
      const screen=poly.map((p,j)=>({
        x:(1+p[0]/p[2])*width*.5,y:(1-p[1]/p[2])*height*.5,q:1/p[2],rgb:p.slice(3,6),uv:p.slice(6),
        boundary:poly===vertices&&tri.edges[j]&&!tri.material.face.scientific
      }));
      for(let i=2;i<screen.length;i++)rasterTriangle(screen[0],screen[i-1],screen[i],width,height,depth,image.data,edgeWidth,sheet);
    }
    ctx.putImageData(image,0,0);return canvas;
  }

  function draw(ctx,W,H,mesh,cam,opts,palette){
    if(W<=0||H<=0||!mesh.faces.length)return 0;
    const triangles=prepare(mesh,palette);
    if(!triangles.length)return 0;
    const {points,near,far}=cameraSpace(cam,W,H,mesh.verts);
    const frame={mesh,opts,triangles,vertices:points,near,far};
    const transform=ctx.getTransform();
    const ratio=Math.max(.5,Math.min(3,Math.hypot(transform.a,transform.b),Math.hypot(transform.c,transform.d)));
    const edgeWidth=opts.edges===false?0:.65*(opts.scale||1);
    let image;
    if(opts.backend!=="software"){
      if(gpu===undefined){try{gpu=createGPU();}catch{gpu=null;}}
      if(gpu)image=gpuFrame(gpu,frame,Math.max(1,Math.round(W*ratio)),Math.max(1,Math.round(H*ratio)),edgeWidth*ratio);
    }
    if(image)draw.lastBackend="three-webgl2";
    else{
      // Supersample on low-DPI displays. Cap temporary memory on large boards.
      const ss=Math.min(Math.max(1.6,ratio),Math.sqrt(3000000/(W*H)));
      image=softwareFrame(frame,Math.max(1,Math.round(W*ss)),Math.max(1,Math.round(H*ss)),edgeWidth*ss);
      draw.lastBackend="software-z";
    }
    ctx.drawImage(image,0,0,W,H);
    return mesh.faces.length;
  }
  VZ.depthRenderer={draw,triangles:(mesh,palette)=>prepare(mesh,palette||VZ.render3d.PALETTE)};
})(globalThis);
