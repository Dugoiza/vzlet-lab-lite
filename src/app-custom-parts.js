(function (root) {
  "use strict";
  const VZ = root.VZ;
  const shapes = {box:"Брусок", cylinder:"Цилиндр", sphere:"Шар", sketch:"Свой контур"};
  const axes = ["x","y","z"];
  const colors = ["#e47d40","#398c94","#4777b5","#bb8452","#9778b2"];
  const copy = value => JSON.parse(JSON.stringify(value));
  const clamp = (n,min,max) => Math.max(min,Math.min(max,n));
  const round = (n,k=1) => Number(n.toFixed(k));
  const uid = () => "p-" + (root.crypto?.randomUUID?.() || Date.now().toString(36)+"-"+Math.random().toString(36).slice(2));
  const model = () => VZ.ui.State.model;
  const parts = () => model().parts || [];
  const chosen = () => {
    const part=parts().find(p=>p.id===id);
    return part&&VZ.partGeometry.resolvedPart(part,model());
  };
  let dialog, stage, id, draft, sketch, drag, frame, last, observed;
  let yaw=-.67, pitch=.46, zoom=1, focus=false, tool="rotate";
  const q = selector => dialog.querySelector(selector);
  const el = key => q("[data-cp='"+key+"']");
  function say(text) { el("status").textContent=text; }
  function sample(type,n=0) {
    const f=model().fuselage;
    const size=type==="sphere"?{x:.08,y:.08,z:.08}:type==="cylinder"?{x:.08,y:.08,z:.055}:{x:.115,y:.063,z:.041};
    return {id:uid(),type,name:shapes[type]+" "+(n+1),size,position:{x:clamp(f.wingStation*.68+(n%4)*.066,-3,3),y:(Math.floor(n/4)%3)*.064,z:f.height/2+size.z/2},
      rotation:{x:0,y:0,z:0},material:"foam",mass:null,color:colors[n%colors.length]};
  }
  function replace(part) { return parts().map(p=>p.id===part.id?part:p); }
  function effectiveModel() { return draft?{...model(),parts:replace(draft)}:model(); }
  function writeParts(next, selectedId) {
    const previous=model(), candidate=VZ.partGeometry.reconcileSupports(previous,{...previous,parts:next});
    const validated=VZ.partGeometry.validate(candidate.parts);
    if(candidate.prop.passportId!==undefined)VZ.drivePassports.validate(candidate);
    VZ.editor.remember(previous);
    const hadDrive=(previous.parts||[]).some(p=>p.catalogId==="electric-drive");
    const hasDrive=validated.some(p=>p.catalogId==="electric-drive");
    const prop={...previous.prop};
    if(hasDrive&&!hadDrive){
      prop.catalogEngine=!prop.installed;
      prop.installed=true;
    } else if(!hasDrive&&hadDrive&&prop.catalogEngine){
      prop.installed=false;prop.catalogEngine=false;
    }
    VZ.ui.State.model={...previous,parts:validated,prop};
    VZ.ui.State.selection=selectedId?"custom-"+selectedId:"fuselage";
    VZ.ui.touch();
  }
  function commit(next,nextId) {
    try {
      writeParts(next,nextId);
      id=nextId; draft=null;
      VZ.ui.save(); VZ.ui.renderAll();
      refresh();
      return true;
    } catch (e) { say(e.message); return false; }
  }
  function add(type) {
    if(parts().length>=64){say("В модели уже 64 собственные детали.");return;}
    if(type==="sketch"){startSketch(null);return;}
    sketch=null;
    const p=sample(type,parts().length);
    if(commit([...parts(),p],p.id))say("Добавлено · "+p.name);
  }
  function duplicate() {
    const current=chosen(); if(!current)return;
    const p=copy(current); p.id=uid();p.name=current.name.slice(0,71)+" · копия";
    if((p.mount||p.supportConflict?.mount)?.surface==="motorRear"){
      p.mount=null;delete p.supportConflict;
    }
    p.position.y=clamp(p.position.y+(p.position.y>2.92?-.07:.07),-3,3);
    if(commit([...parts(),p],p.id))say("Создана копия.");
  }
  function remove() {
    const next=parts().filter(p=>p.id!==id);
    if(commit(next,next.at(-1)?.id))say("Деталь удалена. Её можно вернуть кнопкой «Отменить».");
  }
  function history(delta) {
    draft=null;sketch=null;
    VZ.editor.stepHistory(delta); VZ.ui.save();
    if(!chosen())id=parts().at(-1)?.id;
    VZ.ui.State.selection=id?"custom-"+id:"fuse";
    refresh(); say(delta<0?"Действие отменено.":"Действие повторено.");
  }
  function select(next) {
    if(!parts().some(p=>p.id===next))return;
    id=next;draft=null;sketch=null;VZ.ui.State.selection="custom-"+id;
    refresh();
  }
  function editValue(current,key,value) {
    const p=copy(current), U=VZ.core.U;
    if(key==="gearDiameterMm"){
      p.size.x=p.size.y=U.m(value);
    }else if(key==="gearBoreMm"){
      p.gearBoreM=U.m(value);
    }else if(key.includes("-")){
      const [prop,axis]=key.split("-");
      if(prop==="size"&&p.type==="brep")throw Error("Габариты заданы телом STEP. Меняйте геометрию в операциях с телом.");
      const old=p[prop][axis];
      p[prop][axis]=prop==="rotation"?U.rad(value):U.m(value);
      if(prop==="position")p.mount=null;
      if(prop==="size"&&p.attachPoints){
        const factor=p[prop][axis]/old;
        for(const point of p.attachPoints)point.position[axis]*=factor;
      }
      if(prop==="size")delete p.cad;
    } else if(key==="mass"){p.mass=U.kg(value);}
    else if(key==="weigh"){p.mass=value?clamp(VZ.partGeometry.properties(p).mass,.00001,5):null;}
    else if(key==="name"){p.name=value.trim();}
    else if(key==="material"){
      if(value==="custom" && p.mass===null)p.mass=clamp(VZ.partGeometry.properties(p).mass,.00001,5);
      p.material=value;
    } else {p[key]=value;}
    if(p.joint && (key.startsWith("position-") || key.startsWith("rotation-")))
      return VZ.partGeometry.jointFromWorld({...p,joint:null},model(),p.joint.parentId,p.joint.anchor);
    VZ.partGeometry.validate(p.joint?[...parts().filter(item=>item.id!==p.id),p]:[p]);
    return p;
  }
  function previewValue(input,save) {
    const current=chosen(); if(!current)return;
    const key=input.dataset.prop;
    if(!input.checkValidity() || (input.type==="number" && !Number.isFinite(input.valueAsNumber))){
      draft=null;drawSoon();if(save){input.reportValidity();say("Проверьте значение поля.");syncFields(current);}return;
    }
    try {
      const p=editValue(current,key,input.type==="number"?input.valueAsNumber:input.type==="checkbox"?input.checked:input.value);
      if(save){if(JSON.stringify(p)!==JSON.stringify(current))commit(replace(p),p.id);else{draft=null;refresh();}}
      else {draft=p;metrics();drawSoon();}
      say("");
    } catch(e){say(e.message);draft=null;drawSoon();if(save)syncFields(current);}
  }
  function syncFields(p) {
    if(!p)return;
    for(const input of dialog.querySelectorAll("[data-prop]")){
      const key=input.dataset.prop;
      if(key.includes("-")){
        const [prop,axis]=key.split("-");
        input.value=round(p[prop][axis]*(prop==="rotation"?180/Math.PI:1000),3);
      } else if(key==="weigh"){input.checked=p.mass!==null;input.disabled=p.material==="custom";}
      else if(key==="mass"){input.disabled=p.mass===null;input.value=round((p.mass??VZ.partGeometry.properties(p).mass)*1000,3);}
      else input.value=p[key];
    }
  }
  function metrics() {
    const p=draft||chosen(),m=VZ.core.massProps(effectiveModel());
    el("total").textContent=round(m.total*1000,1)+" г";
    el("cg").textContent=[m.cgX,m.cgY,m.cgZ].map(v=>round(v*1000)).join(" / ")+" мм";
    if(p){const s=VZ.partGeometry.properties(p);el("weight").textContent=round(s.mass*1000,2)+" г · "+round(s.volume*1e6,2)+" см³";}
  }
  function refresh() {
    const p=chosen();
    if(!p)focus=false;
    const list=el("list");list.replaceChildren();
    if(!parts().length)list.add(new Option("Пока нет деталей",""));
    for(const item of parts())list.add(new Option(item.name,item.id));
    list.value=id||"";list.disabled=!p || !!sketch;
    el("inspect").hidden=!p||!!sketch;
    el("empty").hidden=!!p||!!sketch;
    el("sketchbar").hidden=!sketch;
    el("viewbar").hidden=!!sketch;
    el("view").hidden=!!sketch;
    for(const button of dialog.querySelectorAll("[data-create]"))button.disabled=!!sketch;
    el("sketchhint").hidden=!sketch;
    el("stagehead").textContent=sketch?"Эскиз на плоскости XY":focus&&p?p.name:"Модель в сборе";
    el("actions").hidden=!p||!!sketch;
    el("editshape").hidden=p?.type!=="sketch";
    el("focus").disabled=!p;el("move").disabled=!p;
    el("focus").textContent=focus?"Вся модель":"Крупно деталь";
    el("undo").disabled=!VZ.editor.canUndo()||!!sketch;el("redo").disabled=!VZ.editor.canRedo()||!!sketch;
    el("rotate").setAttribute("aria-pressed",String(tool==="rotate"));
    el("move").setAttribute("aria-pressed",String(tool==="move"));
    if(sketch){el("finish").disabled=sketch.points.length<3;el("removePoint").disabled=!sketch.points.length;}
    syncFields(p);metrics();drawSoon();
  }
  function startSketch(existing) {
    draft=null;
    // Fit the editor view to real millimetre proportions. The sketch stores
    // normalized coordinates, so a thin airfoil otherwise becomes a circle.
    const sx=existing ? .76*Math.min(1,existing.size.x/existing.size.y) : 0;
    const sy=existing ? .76*Math.min(1,existing.size.y/existing.size.x) : 0;
    const start=existing?existing.sketch.map(p=>({x:.5+(p.x-.5)*sx,y:.5+(p.y-.5)*sy})):[];
    sketch={points:start,original:existing};
    say("Ставьте точки по контуру. Точку можно передвинуть.");refresh();
  }
  function finishSketch() {
    if(!sketch || sketch.points.length<3)return;
    const points=sketch.points,old=sketch.original;
    const xx=points.map(p=>p.x),yy=points.map(p=>p.y);
    const x=Math.min(...xx), y=Math.min(...yy), w=Math.max(...xx)-x,h=Math.max(...yy)-y;
    if(w<.005 || h<.005){say("Добавьте точку вне прямой линии.");return;}
    const p=old?copy(old):sample("sketch",parts().length);
    p.sketch=points.map(v=>({x:clamp((v.x-x)/w,0,1),y:clamp((v.y-y)/h,0,1)}));
    delete p.cad;
    if(!old){p.size={x:w*.20,y:h*.20,z:.018};p.position.z=model().fuselage.height/2+.009;}
    const next=old?replace(p):[...parts(),p];
    try{VZ.partGeometry.validate(next);}catch(e){say(e.message);return;}
    sketch=null;
    if(commit(next,p.id))say("Объёмный контур добавлен в модель.");
  }
  function drawSoon(){
    if(!dialog?.open||frame)return;
    frame=requestAnimationFrame(()=>{frame=0;draw();});
  }
  function sketchBox(W,H){const side=Math.max(20,Math.min(W-54,H-34));return {x:(W-side)/2,y:(H-side)/2,side};}
  function drawSketch(ctx,W,H) {
    const b=sketchBox(W,H);
    ctx.fillStyle="#f9fcfa";ctx.fillRect(b.x,b.y,b.side,b.side);ctx.strokeStyle="#c8d6d5";ctx.lineWidth=1;
    for(let i=0;i<=10;i++){const v=b.side*i/10;ctx.beginPath();ctx.moveTo(b.x+v,b.y);ctx.lineTo(b.x+v,b.y+b.side);ctx.moveTo(b.x,b.y+v);ctx.lineTo(b.x+b.side,b.y+v);ctx.stroke();}
    const pts=sketch.points.map(p=>({x:b.x+b.side*p.x,y:b.y+b.side*(1-p.y)}));
    if(pts.length){
      ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
      if(pts.length>=3){ctx.save();ctx.closePath();ctx.fillStyle="rgba(61,137,143,.14)";ctx.fill();ctx.restore();}
      ctx.lineWidth=2;ctx.strokeStyle="#276c76";ctx.stroke();
      pts.forEach((p,i)=>{ctx.beginPath();ctx.arc(p.x,p.y,i===0?5.5:sketch.points.length>24?2.5:5,0,2*Math.PI);ctx.fillStyle=i===0?"#c85c2b":"#286b76";ctx.fill();if(i===0||sketch.points.length<=24){ctx.lineWidth=1.2;ctx.strokeStyle="#fff";ctx.stroke();}});
    }
    ctx.fillStyle="#496176";ctx.font="11px monospace";ctx.fillText("Y",b.x-15,b.y+8);ctx.fillText("X",b.x+b.side+5,b.y+b.side);
    last={W,H,b};
  }
  function draw(){
    if(!dialog.open)return;
    const {ctx,W,H}=VZ.ui.fitCanvas(stage,null);
    ctx.clearRect(0,0,W,H);
    if(sketch){drawSketch(ctx,W,H);return;}
    const R=VZ.render3d,p=draft||chosen();
    const mesh=focus&&p?VZ.partGeometry.mesh(p):R.buildMesh(effectiveModel());
    const cam=drag?.mode==="move"?drag.cam:R.fitCamera(mesh,yaw,pitch,W,H,34,1.32);
    if(drag?.mode!=="move")cam.dist/=zoom;
    R.render(ctx,W,H,mesh,cam,{edges:false});
    if(p&&!focus){
      const selected=mesh.faces.filter(f=>f.part==="custom-"+p.id);
      const vs=Array.from(new Set(selected.flatMap(f=>f.v)),i=>R.project(cam,mesh.verts[i],W,H)).filter(Boolean);
      if(vs.length){
        const xx=vs.map(v=>v.x),yy=vs.map(v=>v.y),left=Math.min(...xx)-4,right=Math.max(...xx)+4,top=Math.min(...yy)-4,bottom=Math.max(...yy)+4;
        const tick=Math.min(9,(right-left)*.23,(bottom-top)*.23);
        ctx.save();ctx.beginPath();
        for(const [x,dx] of [[left,tick],[right,-tick]])for(const [y,dy] of [[top,tick],[bottom,-tick]]){
          ctx.moveTo(x+dx,y);ctx.lineTo(x,y);ctx.lineTo(x,y+dy);
        }
        ctx.lineWidth=3.5;ctx.strokeStyle="rgba(255,255,255,.92)";ctx.stroke();
        ctx.lineWidth=1.5;ctx.strokeStyle="#285f71";ctx.stroke();ctx.restore();
      }
    }
    last={mesh,cam,W,H};
  }
  function point(e){const r=stage.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
  function sketchPoint(pos,b){return {x:clamp((pos.x-b.x)/b.side,0,1),y:clamp(1-(pos.y-b.y)/b.side,0,1)};}
  function hit(pos) {
    if(focus)return id;
    if(!last?.mesh)return;
    const {mesh,cam,W,H}=last;
    const pts=mesh.verts.map(p=>VZ.render3d.project(cam,p,W,H));let best=Infinity,picked;
    for(const face of mesh.faces){
      const a=pts[face.v[0]];if(!a)continue;
      for(let j=1;j<face.v.length-1;j++){
        const b=pts[face.v[j]],c=pts[face.v[j+1]];if(!b||!c)continue;
        const den=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);if(Math.abs(den)<.001)continue;
        const u=((b.y-c.y)*(pos.x-c.x)+(c.x-b.x)*(pos.y-c.y))/den;
        const v=((c.y-a.y)*(pos.x-c.x)+(a.x-c.x)*(pos.y-c.y))/den;
        if(u<0||v<0||u+v>1)continue;
        const depth=1/(u/a.d+v/b.d+(1-u-v)/c.d);
        if(depth<best){best=depth;picked=face.part;}
      }
    }
    return picked?.startsWith("custom-")?picked.slice(7):undefined;
  }
  function down(e){
    if(e.button!==0 || drag || !last)return;
    const pos=point(e);
    if(sketch){
      const b=last.b;if(!b || pos.x<b.x || pos.x>b.x+b.side || pos.y<b.y || pos.y>b.y+b.side)return;
      const v=sketchPoint(pos,b);
      const index=sketch.points.findIndex(p=>Math.hypot(v.x-p.x,v.y-p.y)*b.side<13);
      drag={mode:"sketch",pos,index,b};
    }else{
      const picked=hit(pos);if(picked && picked!==id)select(picked);
      const p=chosen();
      const mode=tool==="move" && p && !focus?"move":"rotate";
      drag={mode,pos,yaw,pitch,p:p&&copy(p),cam:last.cam,H:last.H,W:last.W,picked};
    }
    drag.pointer=e.pointerId;drag.moved=false;stage.setPointerCapture(e.pointerId);
  }
  function move(e){
    if(!drag || e.pointerId!==drag.pointer)return;
    const pos=point(e),dx=pos.x-drag.pos.x,dy=pos.y-drag.pos.y;
    if(Math.hypot(dx,dy)<3&&!drag.moved)return;drag.moved=true;
    if(drag.mode==="sketch"){if(drag.index>=0)sketch.points[drag.index]=sketchPoint(pos,drag.b);}
    else if(drag.mode==="rotate"){yaw=drag.yaw+dx*.009;pitch=clamp(drag.pitch+dy*.009,-1.55,1.55);el("view").value="orbit";}
    else {
      const cam=drag.cam,p=drag.p,projected=VZ.render3d.project(cam,p.position,drag.W,drag.H);
      if(!projected)return;
      const units=projected.d/(drag.H*.5/Math.tan(cam.fov*Math.PI/360));
      const cy=Math.cos(cam.yaw),sy=Math.sin(cam.yaw),sp=Math.sin(cam.pitch),cp=Math.cos(cam.pitch);
      draft=copy(p);draft.mount=null;
      draft.position={x:clamp(p.position.x+(dx*sy-dy*cy*sp)*units,-3,3),y:clamp(p.position.y+(-dx*cy-dy*sy*sp)*units,-3,3),z:clamp(p.position.z-dy*cp*units,-3,3)};
      syncFields(draft);metrics();
    }
    drawSoon();
  }
  function up(e,cancel){
    if(!drag||e.pointerId!==drag.pointer)return;
    const d=drag;drag=null;
    if(stage.hasPointerCapture(e.pointerId))stage.releasePointerCapture(e.pointerId);
    if(cancel){draft=null;refresh();return;}
    if(d.mode==="sketch"){
      if(!d.moved){
        if(d.index===0&&sketch.points.length>=3){finishSketch();return;}
        if(d.index<0&&sketch.points.length<64)sketch.points.push(sketchPoint(point(e),d.b));
      }
      refresh();
    }else if(d.mode==="move"&&draft){commit(replace(draft),id);}
    else drawSoon();
  }
  function fieldSet(key,label,min,max) {
    return '<fieldset><legend>'+label+'</legend><div class="cp-triple">'+axes.map(a=>'<label>'+a.toUpperCase()+'<input aria-label="'+label+' '+a.toUpperCase()+'" data-prop="'+key+'-'+a+'" type="number" required step="any" min="'+min+'" max="'+max+'"></label>').join("")+'</div></fieldset>';
  }
  function button(key,label,extra=""){return '<button type="button" data-cp="'+key+'" '+extra+'>'+label+'</button>';}
  function bind(){
    dialog=document.createElement("dialog");dialog.id="custom-parts";dialog.setAttribute("aria-labelledby","cp-title");
    dialog.innerHTML=[
      '<header class="cp-head"><div><span class="cp-kicker">КОНСТРУКТОР</span><h2 id="cp-title">Мои детали</h2></div>'+button("close","К модели ×")+'</header>',
      '<div class="cp-layout"><section class="cp-left"><div class="cp-palette" role="group" aria-label="Добавить форму">'+Object.entries(shapes).map(([key,t])=>'<button type="button" data-create="'+key+'"><canvas width="96" height="64" aria-hidden="true"></canvas><span>'+t+'</span></button>').join("")+'</div>',
      '<div class="cp-stage"><div class="cp-stagehead"><strong data-cp="stagehead"></strong><select aria-label="Ракурс" data-cp="view"><option value="orbit">Перспектива</option><option value="top">Сверху</option><option value="side">Сбоку</option><option value="front">Спереди</option></select></div><canvas class="cp-canvas" data-cp="canvas" aria-label="Трёхмерная модель и редактор контура"></canvas>',
      '<div class="cp-tools" data-cp="viewbar">'+button("rotate","Вращать")+button("move","Двигать")+button("focus","Крупно деталь")+button("minus","−",'aria-label="Отдалить"')+button("plus","+",'aria-label="Приблизить"')+'</div>',
      '<div class="cp-tools" data-cp="sketchbar" hidden>'+button("removePoint","Убрать точку")+button("cancelSketch","Отмена")+button("finish","Выдавить контур")+'</div></div>',
      '<div class="cp-foot"><span>Масса модели <b data-cp="total"></b></span><span>Центровка X / Y / Z <b data-cp="cg"></b></span></div></section>',
      '<aside class="cp-right"><label class="cp-listlabel">Деталь модели<select data-cp="list"></select></label>',
      '<p data-cp="empty">Выберите форму над моделью или нарисуйте собственный контур.</p><p data-cp="sketchhint" hidden>Касайтесь поля по порядку, чтобы обвести деталь. Замкните контур первой точкой. Вершины можно перетаскивать. Сторона сетки — 200 мм.</p>',
      '<div data-cp="inspect"><div class="cp-name"><label>Название<input required maxlength="80" data-prop="name" type="text"></label><label>Цвет<input type="color" data-prop="color"></label></div>',
      button("editshape","Изменить контур")+fieldSet("size","Размеры, мм",1,2000)+fieldSet("position","Положение, мм",-3000,3000)+fieldSet("rotation","Поворот, °",-360,360),
      '<p class="cp-axes">X — от носа к хвосту, Y — вправо, Z — вверх.</p><div class="cp-weight"><label>Материал<select data-prop="material"><option value="foam">Пенопласт</option><option value="balsa">Бальза</option><option value="plastic">Пластик</option><option value="custom">Свой материал</option></select></label><label>Масса, г<input data-prop="mass" required type="number" step="any" min=".01" max="5000"></label></div>',
      '<label class="cp-check"><input type="checkbox" data-prop="weigh"> Ввести взвешенную массу</label><output data-cp="weight"></output></div>',
      '<div class="cp-actions" data-cp="actions">'+button("duplicate","Дублировать")+button("delete","Удалить")+'</div>',
      '<p class="cp-note">Для сплошной детали масса равна объёму, умноженному на плотность материала. Деталь влияет на центровку и инерцию. Подъёмная сила рассчитывается для штатных крыла и оперения.</p></aside></div>',
      '<footer class="cp-bottom"><div>'+button("undo","Отменить")+button("redo","Повторить")+'</div><span data-cp="status" role="status"></span>'+button("obj","OBJ модели")+'</footer>'
    ].join("");
    document.body.append(dialog); stage=el("canvas");
    const actions={close:()=>dialog.close(), duplicate,delete:remove,undo:()=>history(-1),redo:()=>history(1),obj:()=>VZ.editor.exportObj(),
      rotate:()=>{tool="rotate";refresh();},move:()=>{tool="move";focus=false;refresh();},focus:()=>{focus=!focus;zoom=1;tool="rotate";refresh();},
      plus:()=>adjustZoom(1.17),minus:()=>adjustZoom(1/1.17),editshape:()=>startSketch(chosen()),finish:finishSketch,
      removePoint:()=>{sketch.points.pop();refresh();},cancelSketch:()=>{sketch=null;say("");refresh();}};
    for(const [k,fn] of Object.entries(actions))el(k).addEventListener("click",fn);
    for(const b of dialog.querySelectorAll("[data-create]"))b.onclick=()=>add(b.dataset.create);
    for(const input of dialog.querySelectorAll("[data-prop]")){
      input.addEventListener("input",()=>previewValue(input,false));
      input.addEventListener("change",()=>previewValue(input,true));
      input.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();input.blur();}});
    }
    el("list").onchange=e=>select(e.target.value);
    el("view").onchange=e=>{[yaw,pitch]=({orbit:[-.67,.46],top:[-Math.PI/2,Math.PI/2],side:[-Math.PI/2,0],front:[0,0]})[e.target.value];zoom=1;drawSoon();};
    stage.addEventListener("pointerdown",down);stage.addEventListener("pointermove",move);
    stage.addEventListener("pointerup",e=>up(e,false));stage.addEventListener("pointercancel",e=>up(e,true));
    stage.addEventListener("wheel",e=>{if(!sketch){e.preventDefault();adjustZoom(e.deltaY<0?1.12:1/1.12);}},{passive:false});
    dialog.addEventListener("cancel",e=>{if(sketch){e.preventDefault();sketch=null;refresh();}});
    dialog.addEventListener("close",()=>{draft=null;sketch=null;drag=null;VZ.ui.renderAll();});
    observed=new ResizeObserver(drawSoon);observed.observe(stage);
  }
  function adjustZoom(factor){zoom=clamp(zoom*factor,.55,4);drawSoon();}
  function thumbnails(){
    const R=VZ.render3d;
    for(const b of dialog.querySelectorAll("[data-create]")){
      const type=b.dataset.create,p=sample(type);p.color=type==="sketch"?"#cc784e":"#8297a5";
      if(type==="sketch"){p.sketch=[{x:0,y:0},{x:1,y:0},{x:.75,y:.4},{x:.85,y:1},{x:.25,y:.8}];p.size={x:.1,y:.08,z:.025};}
      const mesh=VZ.partGeometry.mesh(p,true),cv=b.querySelector("canvas"),ctx=cv.getContext("2d");
      ctx.clearRect(0,0,cv.width,cv.height);
      R.render(ctx,cv.width,cv.height,mesh,R.fitCamera(mesh,-.65,.55,cv.width,cv.height,35,1.22),{edges:false});
    }
  }
  function open(partId, editContour=false){
    if(!dialog)bind();
    id=parts().some(p=>p.id===partId)?partId:parts().some(p=>p.id===id)?id:parts().at(-1)?.id;
    draft=null;sketch=null;drag=null;focus=false;zoom=1;tool="rotate";yaw=-.67;pitch=.46;
    el("view").value="orbit";say("");dialog.showModal();thumbnails();
    if(editContour)startSketch(partId?chosen():null);else refresh();
  }
  VZ.customParts={open, sample, editValue, writeParts};
})(globalThis);
