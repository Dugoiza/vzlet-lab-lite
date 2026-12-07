(function(root){
  "use strict";
  const VZ=root.VZ;
  const element=(name,value,cls)=>{
    const node=document.createElement(name);
    if(value!=null)node.textContent=value;
    if(cls)node.className=cls;
    return node;
  };
  const button=(title,action)=>{
    const node=element("button",title);node.type="button";node.onclick=action;return node;
  };
  const link=(title,href,external=false)=>{
    const node=element("a",title);node.href=href;
    if(external){node.target="_blank";node.rel="noopener noreferrer";}
    else node.download="";
    return node;
  };
  const angleFormat=new Intl.NumberFormat("ru-RU",{maximumFractionDigits:1});
  const pinnedSource=(definition,path)=>"https://github.com/"+definition.repository+"/blob/"+definition.commit+"/"+
    path.split("/").map(encodeURIComponent).join("/");

  function registryRows(definition,controller){
    const rows=[["Код узла","Узел","Модификация","Расположение и доступ","Действия","Границы достоверности",
      "Узлы GLB","Источник FlightGear","Каталог производителя","Репозиторий","Ревизия Git","SHA-256 GLB","Лицензия","Авторы"]];
    for(const node of [...controller.motions,...controller.groups]){
      const commands=node.kind==="access"?"Открыть, закрыть, переместить по ходу, изолировать или снять с вида":
        node.kind==="control"?"Отклонить, вернуть в нейтраль, изолировать или снять с вида":
        node.id==="shell"?"Показать полупрозрачно или скрыть":"Изолировать или снять с вида";
      rows.push([node.id,node.label,definition.variant||definition.name,node.description,commands,definition.scope,
        node.items.map(item=>item.label).join(", "),pinnedSource(definition,node.sourcePath),node.document?.url,
        definition.repository,definition.commit,definition.sha256,definition.license,definition.authors.join(", ")]);
    }
    return rows;
  }

  function mount(host,definition,controller,actions){
    host.replaceChildren();host.hidden=!controller?.motions.length;
    if(host.hidden)return null;
    const shell=controller.groups.find(group=>group.id==="shell");
    const groups=controller.groups.filter(group=>group!==shell);
    const lookup=new Map([...controller.motions,...groups].map(entry=>[entry.id,entry]));
    const select=element("select"),label=element("label","Узел для осмотра");
    select.id="library-study-node";label.htmlFor=select.id;
    for(const [title,entries] of [["Подвижные узлы",controller.motions],["Внутри",groups]]){
      if(!entries.length)continue;
      const group=element("optgroup");group.label=title;
      for(const entry of entries)group.append(new Option(entry.label,entry.id));
      select.append(group);
    }
    const controls=element("div",null,"library-study-controls");
    const status=element("p",null,"library-study-error");status.setAttribute("role","status");
    const first=controller.motions[0].id;
    let sync=()=>{},selected;
    const extra=element("div",null,"library-study-actions");
    let seeShell=null;
    if(shell){
      seeShell=button(actions.translucent?"Полупрозрачная обшивка":"Скрыть обшивку",()=>{
        const enabled=actions.shell(shell);seeShell.setAttribute("aria-pressed",String(enabled));sync();
      });
      seeShell.setAttribute("aria-pressed","false");extra.append(seeShell);
    }
    extra.append(button("Сбросить осмотр",()=>{
      actions.reset();select.value=first;show();seeShell?.setAttribute("aria-pressed","false");
    }));
    const sourceDetails=element("details",null,"library-study-sources");
    sourceDetails.append(element("summary","Документация и исходники"));
    sourceDetails.append(element("p",definition.scope,"library-study-note"));
    for(const doc of definition.documents||[])sourceDetails.append(link(doc.label,doc.url,true));
    for(const source of definition.sourceAssets||[])sourceDetails.append(link(source.label,new URL(source.path,document.baseURI)));
    sourceDetails.append(button("Скачать ведомость узлов · CSV",()=>actions.registry(registryRows(definition,controller))));
    host.append(element("h3","Узлы и движения"));
    if(definition.variant)host.append(element("p",definition.variant,"library-study-variant"));
    host.append(label,select,controls,extra,sourceDetails,status);

    function show(){
      actions.stop();status.textContent="";
      selected=lookup.get(select.value);
      const isMotion=!!selected.acts;
      const source=pinnedSource(definition,selected.sourcePath);
      const note=element("p",selected.description,"library-study-note");
      controls.replaceChildren(note,link(isMotion?"Схема движения FlightGear":"Геометрия узла",source,true));
      if(selected.document)controls.append(link(selected.document.label,selected.document.url,true));
      const row=element("div",null,"library-study-actions");
      const visibility=button("",()=>{
        actions.visibility(selected.items,selected.items.every(item=>!item.visible));sync();
      });
      row.append(button("Изолировать",()=>{actions.isolate(selected);sync();}),visibility);
      let range,position,transition;
      if(isMotion){
        const field=element("div",null,"library-study-motion"),rangeLabel=element("label","Положение узла");
        range=element("input");
        Object.assign(range,{id:"library-study-position",type:"range",min:String(selected.min*100),max:String(selected.max*100),step:"1"});
        rangeLabel.htmlFor=range.id;
        position=element("output");position.setAttribute("for",range.id);
        field.append(rangeLabel,position,range);controls.append(field);
        range.oninput=()=>{actions.pose(selected,Number(range.value)/100,false);sync();};
        const access=selected.kind==="access";
        transition=button("",()=>{
          const target=access&&controller.value(selected.id)<(selected.min+selected.max)/2?selected.max:0;
          actions.pose(selected,target,true);sync();
        });
        row.prepend(transition);
        if(access)row.append(button("Учебная копия 1:12",()=>{
          try{actions.copy(selected);}catch(error){status.textContent=error.message;}
        }));
      }
      controls.append(row);
      if(selected.kind==="access")controls.append(element("p","Копия начнётся с контура узла в масштабе 1:12. Текущий проект сохранится в версиях.","library-study-note"));
      sync=()=>{
        const hidden=selected.items.every(item=>!item.visible);
        visibility.textContent=hidden?"Вернуть на вид":"Снять с вида";
        if(!isMotion)return;
        const value=controller.value(selected.id);
        range.value=String(Math.round(value*100));
        const angles=[...new Set(controller.angles(selected.id).map(n=>angleFormat.format(n)))];
        const text=angles.join(" / ")+"°";
        position.textContent=text;range.setAttribute("aria-valuetext",text);
        transition.textContent=selected.kind==="access"?(value<(selected.min+selected.max)/2?"Открыть":"Закрыть"):"В нейтраль";
      };
      if(selected.kind==="access")actions.look(selected);
      sync();
    }
    select.value=first;
    select.onchange=show;
    show();
    return {sync:()=>sync()};
  }

  VZ.libraryStudyUI={mount};
})(globalThis);
