(function(root){
  "use strict";
  const V=root.VZ, key="vzlet_workbench_layout_v1";
  let api,host,panes,observer,saveTimer,active=false;
  const screen=()=>document.getElementById("scr-builder");
  const suitable=()=>window.innerWidth>=1060;
  const definitions=[["parts","Состав модели"],["model","Модель"],["properties","Свойства"]];

  function standard(){
    api.clear();
    api.addPanel({id:"model",component:"model",title:"Модель",minimumWidth:300,minimumHeight:220});
    api.addPanel({id:"parts",component:"parts",title:"Состав модели",position:{referencePanel:"model",direction:"left"},
      initialWidth:225,minimumWidth:170,minimumHeight:140});
    api.addPanel({id:"properties",component:"properties",title:"Свойства",position:{referencePanel:"model",direction:"right"},
      initialWidth:305,minimumWidth:255,minimumHeight:220});
  }

  function remember(){
    clearTimeout(saveTimer);
    saveTimer=setTimeout(()=>{
      if(!api)return;
      try{localStorage.setItem(key,JSON.stringify(api.toJSON()));}catch{}
    },180);
  }

  function mount(){
    if(api||!screen().classList.contains("on")||!suitable())return;
    const dock=root["dockview-core"];
    if(!dock)return;
    panes=panes||[...screen().children].filter(el=>el.matches(".studio-tree,.studio-work,.inspector"));
    host=document.createElement("div");host.id="studio-dock";screen().append(host);
    const parts=Object.fromEntries(definitions.map(([name],i)=>[name,panes[i]]));
    api=dock.createDockview(host,{
      theme:dock.themeLight,
      disableFloatingGroups:true,
      disablePopoutGroups:true,
      createComponent:({name})=>{
        const element=document.createElement("div");element.className="workbench-pane";element.append(parts[name]);
        return {element,init(){},dispose(){}};
      },
      createTabComponent:()=>{
        const element=document.createElement("span");element.className="workbench-tab";
        return {element,init(params){element.textContent=params.api.title;}};
      }
    });
    let loaded=false;
    try{
      const data=JSON.parse(localStorage.getItem(key));
      if(data && Object.keys(data.panels||{}).sort().join(",")==="model,parts,properties" &&
        Object.values(data.panels).every(p=>definitions.some(([id])=>id===p.id&&id===p.contentComponent))){
        api.fromJSON(data);loaded=true;
      }
    }catch{}
    if(!loaded)standard();
    const actions=document.createElement("div");actions.className="workbench-actions";
    const fit=document.createElement("button");fit.type="button";fit.textContent="Модель ⤢";fit.id="workbench-maximize";
    fit.onclick=()=>{
      const panel=api.getPanel("model");
      if(panel.api.isMaximized())panel.api.exitMaximized();else panel.api.maximize();
      fit.textContent=panel.api.isMaximized()?"Все панели ⤡":"Модель ⤢";
      V.ui.drawBuilder();
    };
    const reset=document.createElement("button");reset.type="button";reset.id="workbench-reset";reset.textContent="Сбросить панели";
    reset.onclick=()=>{standard();fit.textContent="Модель ⤢";remember();V.ui.drawBuilder();};
    actions.append(fit,reset);screen().append(actions);
    api.onDidLayoutChange(remember);
    observer=new ResizeObserver(()=>{
      if(api && screen().classList.contains("on"))api.layout(host.clientWidth,host.clientHeight);
    });
    observer.observe(host);
    screen().classList.add("workbench-on");api.layout(host.clientWidth,host.clientHeight);
    V.ui.drawBuilder();
  }

  function unmount(){
    if(!api)return;
    clearTimeout(saveTimer);
    try{localStorage.setItem(key,JSON.stringify(api.toJSON()));}catch{}
    observer.disconnect();
    screen().append(...panes);
    api.dispose();api=null;host.remove();
    screen().querySelector(".workbench-actions")?.remove();
    screen().classList.remove("workbench-on");
    V.ui.drawBuilder();
  }

  function reconcile(){
    if(suitable() && screen().classList.contains("on"))mount();
    else if(!suitable())unmount();
  }

  function init(){
    if(active)return;active=true;
    window.addEventListener("resize",reconcile);
    new MutationObserver(reconcile).observe(screen(),{attributes:true,attributeFilter:["class"]});
    reconcile();
  }
  V.workbench={get api(){return api;}};
  document.addEventListener("DOMContentLoaded",init);
})(globalThis);
