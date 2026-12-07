(function (root) {
  "use strict";

  const VZ = root.VZ;
  const TAU = Math.PI * 2;
  const radiansToDegrees = 180 / Math.PI;
  const ink = "#1c2931";
  const paper = "#fafbf8";
  const scaleColors = [[24, 50, 84], [12, 90, 149], [73, 136, 150], [190, 115, 39], [170, 48, 30]];
  const palette = Array.from({length: 65}, (_, i) => {
    const t = i / 16, k = Math.min(3, Math.floor(t));
    return "rgb(" + scaleColors[k].map((v, j) => Math.round(v + (scaleColors[k + 1][j] - v) * (t - k))).join(",") + ")";
  });

  // z = w + 1/w. Coordinates in the drawing rotate with the free stream.
  // The generating circle and its Kutta circulation match sectionFlow.surface.
  // See NASA Glenn, FoilSim Theory, https://www.grc.nasa.gov/www/k-12/airplane/FoilTheory.pdf
  function create(camber, alpha, thin) {
    const cx = thin ? -0.015 : -0.09, cy = 2 * camber;
    const radius = Math.hypot(1 - cx, cy), radiusSq = radius * radius;
    const trailingAngle = Math.atan2(-cy, 1 - cx);
    const cos = Math.cos(alpha), sin = Math.sin(alpha);
    // The second zero of dW/dw lies at this point relative to the circle centre.
    const sx = -radius * Math.cos(2 * alpha - trailingAngle);
    const sy = -radius * Math.sin(2 * alpha - trailingAngle);
    const rotate = (x, y) => ({x: x * cos + y * sin, y: -x * sin + y * cos});

    function mapped(theta) {
      const wx = cx + radius * Math.cos(theta), wy = cy + radius * Math.sin(theta);
      const q = 1 / (wx * wx + wy * wy);
      return {x: wx * (1 + q), y: wy * (1 - q)};
    }

    function surfaceAt(theta) {
      const p = mapped(theta);
      return rotate(p.x, p.y);
    }

    // Inverse quadratic. Form the larger root without cancellation, obtain the
    // other from their product (=1), then select by the displaced circle.
    function exterior(x, y) {
      const bx = x * cos - y * sin, by = x * sin + y * cos;
      const dx = bx * bx - by * by - 4, dy = 2 * bx * by;
      const mag = Math.hypot(dx, dy);
      let rx = Math.sqrt(Math.max(0, (mag + dx) / 2));
      let ry = Math.sqrt(Math.max(0, (mag - dx) / 2));
      if (dy < 0) ry = -ry;
      if (bx * rx + by * ry < 0) { rx = -rx; ry = -ry; }
      const ax = (bx + rx) / 2, ay = (by + ry) / 2;
      const inv = 1 / (ax * ax + ay * ay);
      const ox = ax * inv, oy = -ay * inv;
      const da = (ax - cx) ** 2 + (ay - cy) ** 2, db = (ox - cx) ** 2 + (oy - cy) ** 2;
      if (Math.max(da, db) < radiusSq - 1e-10) return null;
      return da >= db ? {x: ax, y: ay} : {x: ox, y: oy};
    }

    function velocityAt(x, y) {
      const w = exterior(x, y);
      if (!w) return null;
      const px = w.x - cx, py = w.y - cy, den = px * px + py * py;
      const ax = (w.x * px + w.y * py) / den, ay = (w.y * px - w.x * py) / den;
      const bx = ax * ax - ay * ay, by = 2 * ax * ay;
      // Cancel the common trailing-edge zero analytically before division.
      // In stream coordinates (u-iv)/U = (w/(w-c))² (w-c-s)/(w+1).
      const edge = (w.x + 1) ** 2 + w.y ** 2;
      const tx = ((px - sx) * (w.x + 1) + (py - sy) * w.y) / edge;
      const ty = ((py - sy) * (w.x + 1) - (px - sx) * w.y) / edge;
      const u = bx * tx - by * ty, v = -(bx * ty + by * tx);
      return {u, v, ratio: Math.hypot(u, v)};
    }

    // Reuse the pressure module's body samples and undo its chord normalization.
    const profile = VZ.sectionFlow.surface(camber, alpha, thin);
    let left = 2;
    for (let i = 0; i < profile.length; i++) {
      left = Math.min(left, mapped(trailingAngle + (i + 0.5) * TAU / profile.length).x);
    }
    const outline = [rotate(2, 0), ...profile.map(p => rotate(left + p.x * (2 - left), p.y * (2 - left)))];
    return {exterior, velocityAt, surfaceAt, trailingAngle, radius, outline};
  }

  // RK4 integrates the steady velocity direction by arc length. Central
  // streamlines can end on stagnation points, where direction is undefined.
  function trace(field, x, y, bounds, step) {
    const points = [];
    function direction(px, py) {
      const v = field.velocityAt(px, py);
      return v && v.ratio > 2e-4 ? {x: v.u / v.ratio, y: v.v / v.ratio, speed: v.ratio} : null;
    }
    const maxSteps = Math.ceil((bounds.right - bounds.left + bounds.top - bounds.bottom) * 2 / step);
    for (let i = 0; i < maxSteps; i++) {
      const a = direction(x, y);
      if (!a || x < bounds.left - step || y < bounds.bottom || y > bounds.top) break;
      points.push({x, y, ratio: a.speed});
      if (x >= bounds.right) break;
      const b = direction(x + step * a.x / 2, y + step * a.y / 2);
      if (!b) break;
      const c = direction(x + step * b.x / 2, y + step * b.y / 2);
      if (!c) break;
      const d = direction(x + step * c.x, y + step * c.y);
      if (!d) break;
      const nextX = x + step * (a.x + 2 * b.x + 2 * c.x + d.x) / 6;
      const nextY = y + step * (a.y + 2 * b.y + 2 * c.y + d.y) / 6;
      if (!field.exterior((x + nextX) / 2, (y + nextY) / 2) || Math.hypot(nextX - x, nextY - y) < step * 0.35) break;
      x = nextX; y = nextY;
    }
    return points;
  }

  const label = value => Number(value.toFixed(1)).toLocaleString("ru-RU");
  const color = ratio => palette[Math.max(0, Math.min(64, Math.round(ratio * 32)))];
  let cached;

  function paint(canvas, options) {
    const {ctx, W: w, H: h} = VZ.ui.fitCanvas(canvas, null);
    if (w < 40 || h < 80) return {mode: "empty", description: ""};
    const {camber, alpha, thin, speed, lowDetail, stall} = options;
    const mode = speed <= 0 ? "still" : Math.abs(alpha) >= stall ? "separated" : "attached";
    const description = mode === "attached"
      ? "Потенциальное двумерное обтекание профиля идеальной несжимаемой жидкостью. Цвет — отношение местной скорости к скорости потока. Шкала 0, 0,5, 1, 1,5, 2 и выше."
      : mode === "separated" ? "Достигнут критический угол. Потенциальная модель применима до отрыва. Линии тока и шкала скрыты."
      : "Поток остановлен. Отношение местной скорости к скорости потока не определено.";
    const state = " Угол " + label(alpha * radiansToDegrees) + "°. Поток " + label(speed) + " м/с.";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", description + state);
    canvas.textContent = description + state;
    const margin = w < 400 ? 12 : 20, head = 42, foot = 55;
    const available = Math.max(30, h - head - foot);
    const scale = Math.min(w / 7.15, available / 2.7);
    const centerX = w * 0.48, centerY = head + available / 2;
    const toX = x => centerX + x * scale, toY = y => centerY - y * scale;
    const bounds = {left: -centerX / scale, right: (w - centerX) / scale,
      top: (centerY - head) / scale, bottom: (centerY - head - available) / scale};
    const density = options.density || "normal";
    const key = [w, h, camber, alpha, !!thin, !!lowDetail, mode, density].join("/");
    if (!cached || cached.key !== key) {
      const field = create(camber, alpha, thin), paths = [];
      if (mode === "attached") {
        const targetRows = density === "low" ? 13 : density === "high" ? 37 : 24;
        const rows = lowDetail ? Math.min(15,targetRows) : Math.min(targetRows,Math.max(12,Math.round(available / 9)));
        for (let i = 0; i < rows; i++) {
          const y = bounds.bottom + (i + 0.5) * (bounds.top - bounds.bottom) / rows;
          paths.push(trace(field, bounds.left, y, bounds, lowDetail ? 0.095 : 0.058));
        }
      }
      cached = {key, field, paths};
    }
    cached.projection = {toX,toY,head,available,w,h};
    ctx.globalAlpha = 1; ctx.setLineDash([]);
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = paper; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = ink; ctx.font = "600 15px system-ui,sans-serif";
    ctx.fillText("Поле скоростей", margin, 24);
    ctx.textAlign = "right"; ctx.font = "12px monospace";
    ctx.fillText(label(speed) + " м/с  ·  " + label(alpha * radiansToDegrees) + "°", w - margin, 24);
    ctx.textAlign = "left";
    if (mode === "attached") {
      ctx.fillStyle = "#43545f"; ctx.font = "11px system-ui,sans-serif";
      ctx.fillText("Двумерное сечение · идеальный поток до отрыва", margin, 40, w - 2 * margin);
    }
    ctx.save(); ctx.beginPath(); ctx.rect(0, head, w, available); ctx.clip();
    ctx.fillStyle = "#dce4e4";
    for (let y = head + 4; y < h - foot; y += 24) {
      for (let x = margin; x < w; x += 24) ctx.fillRect(x, y, 1, 1);
    }
    ctx.lineWidth = lowDetail ? 1.45 : 1.3; ctx.lineJoin = "round";
    for (const points of ["particles","smoke"].includes(options.particleStyle) ? [] : cached.paths) {
      let previous = null;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i], stroke = color((a.ratio + b.ratio) / 2);
        if (stroke !== previous) {
          if (previous) ctx.stroke();
          ctx.beginPath(); ctx.moveTo(toX(a.x), toY(a.y)); ctx.strokeStyle = stroke; previous = stroke;
        }
        ctx.lineTo(toX(b.x), toY(b.y));
      }
      if (previous) ctx.stroke();
    }
    ctx.beginPath();
    cached.field.outline.forEach((p, i) => {
      if (i) ctx.lineTo(toX(p.x), toY(p.y));
      else ctx.moveTo(toX(p.x), toY(p.y));
    });
    ctx.closePath(); ctx.fillStyle = "#e0e6e5"; ctx.fill();
    ctx.strokeStyle = ink; ctx.lineWidth = 1.7; ctx.stroke(); ctx.restore();
    ctx.fillStyle = ink;
    if (mode === "attached") {
      const gradient = ctx.createLinearGradient(margin, 0, w - margin, 0);
      scaleColors.forEach((_, i) => gradient.addColorStop(i / 4, color(i / 2)));
      ctx.font = "11px system-ui,sans-serif";
      const absolute = options.quantity === "speed";
      ctx.fillText(absolute ? "Скорость воздуха, м/с" : "Местная скорость / скорость потока", margin, h - 39);
      ctx.fillStyle = gradient; ctx.fillRect(margin, h - 31, w - 2 * margin, 5);
      ctx.fillStyle = ink; ctx.font = "11px monospace";
      [0,.5,1,1.5,2].map((v,i)=>(i===4?"≥":"")+label(absolute?v*speed:v)).forEach((v, i) => {
        ctx.textAlign = i === 0 ? "left" : i === 4 ? "right" : "center";
        ctx.fillText(v, margin + (w - 2 * margin) * i / 4, h - 10);
      });
      ctx.textAlign = "left";
    } else {
      ctx.font = "600 13px system-ui,sans-serif";
      ctx.fillText(mode === "separated" ? "Достигнут критический угол" : "Поток остановлен", margin, h - 33);
      ctx.font = "12px system-ui,sans-serif";
      ctx.fillText(mode === "separated" ? "Потенциальная модель применима до отрыва." : "Для расчёта поля задайте скорость потока.", margin, h - 13, w - 2 * margin);
    }
    return {mode, description: description + state};
  }

  let animationId=0, elapsed=0;
  function stop() { cancelAnimationFrame(animationId);animationId=0; }
  function animate(canvas,options) {
    stop();
    const result=paint(canvas,options);
    if(result.mode!=="attached" || options.particleStyle==="lines")return result;
    const background=document.createElement("canvas");
    background.width=canvas.width;background.height=canvas.height;
    background.getContext("2d").drawImage(canvas,0,0);
    const {toX,toY,w,h,head,available}=cached.projection,ctx=canvas.getContext("2d");
    if(!cached.tracks) cached.tracks=cached.paths.filter(path=>path.length>1).map(path=>{
      const travel=[0];
      for(let i=1;i<path.length;i++){
        const a=path[i-1],b=path[i];
        travel.push(travel[i-1]+Math.hypot(b.x-a.x,b.y-a.y)/Math.max(.03,(a.ratio+b.ratio)/2));
      }
      return {path,travel,end:travel.at(-1)};
    });
    const tracks=cached.tracks, scale=canvas.width/w, chord=Math.max(.01,options.chord||.12);
    const gain=4*options.speed/chord*(options.timeScale||1/80)*(options.rate||1);
    let last=performance.now(), lastPaint=-Infinity;
    function frame(now){
      if(document.hidden || !canvas.isConnected || VZ.ui.State.screen!=="lab") {stop();return;}
      if(!options.paused)elapsed+=Math.min(.08,(now-last)/1000)*gain;
      last=now;
      if(now-lastPaint>= (options.lowDetail?48:24) || options.paused) {
        lastPaint=now;
        ctx.setTransform(scale,0,0,canvas.height/h,0,0);ctx.drawImage(background,0,0,w,h);
        ctx.save();ctx.beginPath();ctx.rect(0,head,w,available);ctx.clip();
        for(const [row,track] of tracks.entries()){
          const {path,travel,end}=track;
          const smoke=options.particleStyle==="smoke";
          const particles=smoke?2:options.lowDetail?3:5;
          for(let i=0;i<particles;i++){
            const t=(elapsed+(i/particles+row*.381966)*end)%end;
            let l=0,r=travel.length-1;
            while(r-l>1){const mid=(l+r)>>1;if(travel[mid]>t)r=mid;else l=mid;}
            const a=path[l],b=path[r],f=(t-travel[l])/(travel[r]-travel[l]||1);
            const x=toX(a.x+(b.x-a.x)*f),y=toY(a.y+(b.y-a.y)*f);
            if(smoke){
              let px=x,py=y,index=l;
              const tail=end*.16, samples=16;
              ctx.lineCap="round";
              for(let j=1;j<=samples;j++){
                const at=t-tail*j/samples;if(at<0)break;
                while(index>0&&travel[index]>at)index--;
                const p=path[index],q=path[index+1],u=(at-travel[index])/(travel[index+1]-travel[index]||1);
                const nx=toX(p.x+(q.x-p.x)*u),ny=toY(p.y+(q.y-p.y)*u);
                const opacity=Math.sin(Math.PI*(j-.5)/samples);
                ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(nx,ny);
                ctx.strokeStyle=color(p.ratio+u*(q.ratio-p.ratio));
                ctx.globalAlpha=.13*opacity;ctx.lineWidth=5*opacity+1;ctx.stroke();
                ctx.globalAlpha=.93*opacity;ctx.lineWidth=1+opacity;ctx.stroke();
                px=nx;py=ny;
              }
              ctx.globalAlpha=1;
            }else{
              ctx.beginPath();ctx.arc(x,y,options.level===1?2.35:1.85,0,TAU);
              ctx.fillStyle=color(a.ratio);ctx.fill();
            }
          }
        }
        ctx.restore();
      }
      if(!options.paused)animationId=requestAnimationFrame(frame);
    }
    frame(last);
    return result;
  }
  VZ.flowField = {create, trace, paint, animate, stop};
})(globalThis);
