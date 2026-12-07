function plot(report) {
  const palette={external:"#26785e",production:"#1e50a0",measured:"#a24218"};
  const content=[];
  const add=s=>content.push(s);
  const text=(x,y,value,cls="",anchor="start")=>add('<text x="'+x+'" y="'+y+'" class="'+cls+'" text-anchor="'+anchor+'">'+value+'</text>');
  const line=(x1,y1,x2,y2,color)=>add('<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+color+'"/>');
  const curve=(points,color,dash)=>add('<polyline points="'+points.map(p=>p.map(v=>v.toFixed(2)).join(",")).join(" ")+'" fill="none" stroke="'+color+'" stroke-width="2.4" '+(dash?'stroke-dasharray="5 4"':'')+'/>');
  text(30,36,"Rectangular wing · spanwise lift","title");
  text(30,60,"NACA 0015 symmetric mean surface   /   AR 6.6   /   uniform strips   /   freestream-aligned wake");
  const legend=(x,color,label,dash=false)=>{curve([[x,89],[x+29,89]],color,dash);text(x+37,94,label);};
  legend(30,palette.production,"Production · 6 strips/side");legend(275,palette.external,"AeroSandbox · 6 × 1",true);
  add('<circle cx="510" cy="89" r="3.6" fill="white" stroke="'+palette.measured+'" stroke-width="2"/>');text(521,94,"NASA TP-3151 · pressure measurements");
  for(const [index,angle] of [4,8,12].entries()) {
    const left=58+index*321,top=148,w=255,h=208;
    const x=eta=>left+w*eta,y=cl=>top+h*(1-cl/1.4);
    text(left,129,angle+"° · "+(angle===12?"extension":"primary"),"subtitle");
    for(const cl of [0,.35,.7,1.05,1.4]) {line(left,y(cl),left+w,y(cl),"#d4dde3");text(left-7,y(cl)+4,cl.toFixed(2),"small","end");}
    for(const eta of [0,.25,.5,.75,1]) text(x(eta),top+h+19,eta,"small","middle");
    text(x(.5),top+h+40,"Semispan station y/s","","middle");
    const run=report.runs.find(r=>r.alphaDeg===angle&&r.spanPerSide===6);
    const num=report.numerical.find(r=>r.alphaDeg===angle&&r.spanPerSide===6);
    for(const [key,color,dash] of [["predicted",palette.production,false],["measured",palette.external,true]]) {
      const pts=[];
      run.strips.forEach((s,i)=>{if(s.yM>0)pts.push([x(2*s.loM/report.model.span),y(num.strips[i][key])],[x(2*s.hiM/report.model.span),y(num.strips[i][key])]);});
      curve(pts,color,dash);
    }
    const rows=report.physical.filter(r=>r.alphaDeg===angle&&r.spanPerSide===6);
    for(const row of rows.filter(r=>r.quantity==="cl")) {
      add('<circle cx="'+x(row.eta)+'" cy="'+y(row.measured)+'" r="3.6" fill="white" stroke="'+palette.measured+'" stroke-width="1.8"/>');
    }
    text(left,427,"Wing CL   "+run.clGamma.toFixed(3)+" production");
    text(left,449,num.externalCL.toFixed(3)+" external   /   "+rows[0].measured.toFixed(3)+" NASA");
  }
  add('<text transform="translate(14 258) rotate(-90)" text-anchor="middle">Section lift coefficient cl</text>');
  text(30,483,"Section cl is constant within each strip. The outermost cell extends to the tip. Experimental Re = 1,000,000.");
  return '<svg xmlns="http://www.w3.org/2000/svg" width="990" height="502" viewBox="0 0 990 502" role="img" aria-labelledby="title"><title id="title">Production and AeroSandbox spanwise section lift versus NASA TP-3151</title><style>text{font:14px sans-serif;fill:#273849}.title{font:bold 25px sans-serif}.subtitle{font:bold 17px sans-serif}.small{font:12px sans-serif}</style><rect width="990" height="502" fill="white"/>'+content.join("\n")+'</svg>\n';
}
module.exports={plot};

