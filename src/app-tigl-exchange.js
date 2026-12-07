(function (root) {
  "use strict";
  const V = root.VZ;
  const {core:C} = V;
  const degrees = 180/Math.PI;

  function wings(model) {
    if(model.wing.spanSections)throw Error("Экспорт CPACS поддерживает прямые консоли. Для полной геометрии используйте OBJ.");
    if (model.wing.planform) throw Error("Для CPACS нужна параметрическая форма нижнего крыла.");
    const lower = C.wingGeometry(model);
    const result = [[model.wing,lower]];
    if (model.upperWing?.installed) result.push([model.upperWing,C.upperWingGeometry(model)]);
    for (const [,geometry] of result) {
      if (!geometry.left.reach || Math.abs(geometry.left.reach-geometry.right.reach)>1e-8)
        throw Error("Для CPACS нужны две одинаковые консоли каждого крыла.");
    }
    return result;
  }

  function number(n) {
    if (!Number.isFinite(n)) throw Error("В геометрии крыла есть некорректное число.");
    return Number(n.toPrecision(12)).toString();
  }

  function vector(tag,values,attrs="") {
    return "<"+tag+attrs+">"+values.map((value,i)=>{
      const axis="xyz"[i];
      return "<"+axis+">"+number(value)+"</"+axis+">";
    }).join("")+"</"+tag+">";
  }

  function transform(uid,scale=[1,1,1],rotation=[0,0,0],translation=[0,0,0]) {
    return '<transformation uID="'+uid+'">'+vector("scaling",scale)+vector("rotation",rotation)+
      vector("translation",translation,' refType="absLocal"')+'</transformation>';
  }

  function section(id,label,foil,chord,x,y,z,angle) {
    const position = [x+.25*chord*(1-Math.cos(angle)),y,z+.25*chord*Math.sin(angle)];
    return '<section uID="'+id+'"><name>'+label+'</name>'+
      transform(id+"Transform",[chord,1,chord],[0,angle*degrees,0],position)+
      '<elements><element uID="'+id+'Element"><name>'+label+' profile</name>'+
      '<airfoilUID>'+foil+'</airfoilUID>'+transform(id+"ElementTransform")+
      '</element></elements></section>';
  }

  function profile(foilId,airfoil) {
    const samples = Array.from({length:41},(_,i)=>(1+Math.cos(Math.PI*i/40))/2);
    const points = samples.map(x=>[x,0,V.render3d.airfoilSection(airfoil,x).lower])
      .concat(samples.slice(0,-1).reverse().map(x=>[x,0,V.render3d.airfoilSection(airfoil,x).upper]));
    return '<wingAirfoil uID="'+foilId+'"><name>'+foilId+'</name><pointList>'+
      ["x","y","z"].map((axis,i)=>'<'+axis+' mapType="vector">'+points.map(p=>number(p[i])).join(";")+'</'+axis+'>').join("")+
      '</pointList></wingAirfoil>';
  }

  function build(model) {
    const foils = [];
    const wingData = wings(model).map(([wing,g],i)=>{
      const id="VzletWing"+(i+1),foil=id+"Airfoil",name=i?"Upper wing":"Main wing";
      const root=id+"Root",tip=id+"Tip",z=wing.mountZ||0,span=g.right.reach;
      foils.push(profile(foil,wing.airfoil));
      return '<wing uID="'+id+'" symmetry="x-z-plane"><name>'+name+'</name>'+
        transform(id+"Transform")+'<sections>'+
        section(root,"Root",foil,g.rootChord,g.rootLE.x,0,z,wing.incidence)+
        section(tip,"Tip",foil,g.tipChord,g.tipLE.x,span,z+span*Math.tan(wing.dihedral),wing.incidence+(wing.twist||0))+
        '</sections><segments><segment uID="'+id+'Segment"><name>Root to tip</name>'+
        '<fromElementUID>'+root+'Element</fromElementUID><toElementUID>'+tip+'Element</toElementUID>'+
        '</segment></segments></wing>';
    });
    return '<?xml version="1.0" encoding="UTF-8"?>\n<cpacs><header><name>VZLET LAB wings</name>'+
      '<description>Parametric wing geometry in metres</description><version>1.0</version>'+
      '<versionInfos><versionInfo version="1.0"><cpacsVersion>3.2.0</cpacsVersion>'+
      '<description>VZLET LAB wing exchange</description><timestamp>2026-11-30T00:00:00Z</timestamp>'+
      '<creator>VZLET LAB</creator></versionInfo></versionInfos></header>'+
      '<vehicles><aircraft><model uID="VzletModel"><name>VZLET LAB</name><wings>'+wingData.join("")+
      '</wings></model></aircraft><profiles><wingAirfoils>'+foils.join("")+
      '</wingAirfoils></profiles></vehicles></cpacs>\n';
  }

  function wire() {
    const host=document.getElementById("dr-tigl-mount");
    if(!host||host.dataset.wired)return;
    host.dataset.wired="true";
    const button=document.createElement("button");
    button.className="btn btn-ghost btn-sm";
    button.type="button";
    button.id="dr-export-cpacs";
    button.textContent="Крылья для TiGL · CPACS";
    const status=document.createElement("output");
    status.setAttribute("role","status");
    button.onclick=()=>{
      try {
        const text=build(V.ui.State.model);
        const url=URL.createObjectURL(new Blob([text],{type:"application/xml"}));
        const link=document.createElement("a");
        link.href=url;
        link.download="vzlet-wings.cpacs.xml";
        link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
        status.textContent="Скачан CPACS с параметрическими крыльями.";
      } catch(error) {
        status.textContent=error.message;
      }
    };
    host.append(button,status);
  }

  V.tiglExchange={build,wire};
})(globalThis);
