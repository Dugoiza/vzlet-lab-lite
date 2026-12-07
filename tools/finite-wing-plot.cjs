function plot({cases, rows}) {
  const panels = cases.map(({alphaDeg,scope,modelCurve},index)=>{
    const data = rows.filter(row=>row.alphaDeg===alphaDeg);
    const total = data.find(row=>row.quantity==="CL");
    const measured = data.filter(row=>row.quantity==="cl");
    const left = 64+index*308, top = 133, width = 245, height = 202;
    const x = eta=>left+width*eta, y = cl=>top+height*(1-cl/1.4);
    const ticksX = [0,.25,.5,.75,1], ticksY = [0,.2,.4,.6,.8,1,1.2,1.4];
    const line = modelCurve.map(p=>x(p.eta).toFixed(2)+","+y(p.cl).toFixed(2)).join(" ");
    return `<g>
      <text x="${left}" y="98" class="title">${alphaDeg}° · ${scope}</text>
      <rect x="${x(.90)}" y="${top}" width="${width*.10}" height="${height}" fill="#eaf0f4"/>
      ${ticksY.map(t=>`<path d="M${left} ${y(t)}h${width}" class="grid"/><text x="${left-8}" y="${y(t)+4}" text-anchor="end">${t.toFixed(1)}</text>`).join("")}
      ${ticksX.map(t=>`<text x="${x(t)}" y="${y(0)+19}" text-anchor="middle">${t}</text>`).join("")}
      <text x="${left}" y="${top-8}">Section cl</text>
      <text x="${x(.5)}" y="${y(0)+39}" text-anchor="middle">Span station y/s</text>
      <polyline points="${line}" fill="none" stroke="#1759a3" stroke-width="2.4"/>
      ${measured.map(row=>`<circle cx="${x(row.eta)}" cy="${y(row.measured)}" r="3.2" fill="#fff" stroke="#943b16" stroke-width="1.7"/>`).join("")}
      <text x="${left}" y="405">Wing CL · measured ${total.measured.toFixed(3)}</text>
      <text x="${left}" y="427">Model ${total.predicted.toFixed(3)} · residual ${total.residual>=0?"+":""}${total.residual.toFixed(3)}</text>
    </g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="950" height="478" viewBox="0 0 950 478" role="img" aria-labelledby="title desc">
  <title id="title">Rectangular wing lift at three angles of attack</title>
  <desc id="desc">NASA TP-3151 measured spanwise section lift and whole-wing lift compared with the tunnel lifting-line model. Grey shading marks the tip region.</desc>
  <style>text{font:13px sans-serif;fill:#233347}.title{font:bold 17px sans-serif}.grid{stroke:#c8d1d8;stroke-width:1}</style>
  <rect width="950" height="478" fill="#fff"/>
  <text x="28" y="35" style="font:bold 23px sans-serif">Rectangular wing · pressure-derived lift</text>
  <circle cx="33" cy="59" r="3.2" fill="#fff" stroke="#943b16" stroke-width="1.7"/><text x="45" y="64">NASA TP-3151</text>
  <path d="M189 59h28" stroke="#1759a3" stroke-width="2.4"/><text x="225" y="64">Lifting line · 15 harmonics</text>
  <rect x="435" y="52" width="21" height="13" fill="#eaf0f4"/><text x="464" y="64">Tip · y/s ≥ 0.90</text>
  ${panels.join("")}
  <text x="28" y="462">Square tip · NACA 0015 · AR 6.6 · experimental Re = 1,000,000 · signed residual = model − measured</text>
</svg>\n`;
}
module.exports = {plot};
