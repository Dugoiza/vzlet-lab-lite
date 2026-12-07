"use strict";
function plot({rows, summary, method}) {
  const coupled=method==="vortex-surface-balance-v1";
  const labels = coupled?{CL:"Lift coefficient",CDi:"Signed induced drag · model only",Cm:"Pitching moment · station 85"}:
    {CL:"Lift coefficient",CD:"Drag coefficient · partial model",Cm:"Pitching moment · station 85"};
  const panels = Object.keys(labels).map((k,i)=>{
    const data = rows.filter(r=>r.quantity===k);
    const left = 62+310*i, top = 125, bottom = 324, width = 239;
    const bounds = {CL:[-.3,1.5,.3],CD:[0,.16,.04],CDi:[0,.06,.02],Cm:[-.6,.3,.15]}[k];
    const [lo,hi,step] = bounds;
    const values=data.flatMap(r=>[r.measured,r.predicted]).filter(Number.isFinite);
    const min = Math.min(lo,...values);
    const max = Math.max(hi,...values);
    const x = a=>left+(a+4.3)*width/12.6, y = v=>bottom-(v-min)/(max-min)*(bottom-top);
    const grid = [];
    for(let tick=lo;tick<=hi+1e-8;tick+=step) grid.push('<path d="M'+left+' '+y(tick)+'h'+width+'" class="grid"/><text x="'+(left-5)+'" y="'+(y(tick)+4)+'" text-anchor="end">'+(Math.abs(tick)<1e-8?"0":tick.toFixed(2))+'</text>');
    return '<g><text x="'+left+'" y="104" class="h">'+labels[k]+'</text>'+grid.join("")+
      [-4,-2,0,2,4,6,8].map(a=>'<text x="'+x(a)+'" y="344" text-anchor="middle">'+a+'</text>').join("")+
      '<polyline points="'+data.map(r=>x(r.alphaDeg)+','+y(r.predicted)).join(" ")+'" fill="none" stroke="#185c90" stroke-width="2.4"/>'+
      data.filter(r=>Number.isFinite(r.measured)).map(r=>'<circle cx="'+x(r.alphaDeg)+'" cy="'+y(r.measured)+'" r="3.4" fill="white" stroke="#a23b18" stroke-width="1.8"/>').join("")+
      '<text x="'+left+'" y="371">Fuselage angle of attack (°)</text><text x="'+left+'" y="397">'+
      (summary[k]?'RMS residual '+summary[k].rms.toFixed(4):'No measured induced drag')+'</text></g>';
  });
  const description=coupled?"NASA lift and pitching moment compared with coupled vortex loads. Induced drag is a model prediction.":
    "Seven full-scale tunnel readings per coefficient compared with surface forces from the production balance.";
  const legend=coupled?"Coupled vortex surface balance":"Production wing and tail balance";
  const note=coupled?"Diagnostic comparison · physical validation open · Figure 4 reports total airplane drag · experimental uncertainty unavailable":
    "Diagnostic comparison · model minus measured · measured drag includes the full airplane · experimental uncertainty unavailable";
  return '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="451" viewBox="0 0 960 451" role="img" aria-labelledby="title desc"><title id="title">NASA TN D-5700 longitudinal comparison</title><desc id="desc">'+description+'</desc><style>text{font:13px sans-serif;fill:#233347}.h{font:bold 15px sans-serif}.grid{stroke:#d7dde3;stroke-width:1}</style><rect width="960" height="451" fill="white"/><text x="30" y="34" style="font:bold 22px sans-serif">Full-scale light airplane · clean, gear up, propeller removed</text><circle cx="35" cy="59" r="3.4" fill="white" stroke="#a23b18" stroke-width="1.8"/><text x="46" y="64">NASA TN D-5700 · Fig. 4</text><path d="M238 59h26" stroke="#185c90" stroke-width="2.4"/><text x="272" y="64">'+legend+'</text>'+panels.join("")+'<text x="30" y="431">'+note+'</text></svg>\n';
}
module.exports = {plot};
