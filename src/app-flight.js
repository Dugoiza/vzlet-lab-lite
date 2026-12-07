/* ============================================================
   ВЗЛЁТ LAB · ПОЛЁТ: 3D-игра от третьего лица
   ------------------------------------------------------------
   Физика считается в реальном времени: на каждом кадре выполняется
   несколько шагов интегрирования (фиксированный шаг 1/240 с), а
   камера летит за моделью. Это не запись заранее посчитанной
   траектории — самолёт реагирует на рули и ветер прямо сейчас.
   ============================================================ */
(function (root) {
  "use strict";
  const VZ = root.VZ;
  const C = VZ.core, P = VZ.physics, R3 = VZ.render3d;
  const { F, U } = C;
  const S = () => VZ.ui.State;
  const ground = { at: () => 0 };

  const Flight = {
    st: null,
    mesh: null,
    mp: null,
    surfaces: null,
    running: false,
    crashed: false,
    landed: false,
    t: 0,
    keys: {},
    raf: 0,
    last: 0,
    acc: 0,
    started: false,
    best: null,
    trail: [],
    camYaw: 0,

    init() {
      this.wire();
      if (this.running) return;
      document.getElementById("flight-pause").disabled = true;
      document.getElementById("flight-launch").textContent = "Запустить";
      for(const id of ["fl-speed","fl-alt"])document.getElementById(id).disabled=false;
      this.lastInfo = null;
      this.preview();
      this.stats();
      if (window.__VZ_AUTOLAUNCH__) {
        window.__VZ_AUTOLAUNCH__ = false;
        setTimeout(() => { if (S().screen === "flight") this.launch(); }, 350);
      }
    },

    wire() {
      const launch = document.getElementById("flight-launch");
      if (launch.dataset.w) return;
      launch.dataset.w = "1";

      launch.addEventListener("click", () => this.launch());
      document.getElementById("flight-pause").onclick = () => {
        if (!this.running) return;
        this.paused = !this.paused;
        document.getElementById("flight-pause").textContent = this.paused ? "Продолжить" : "Пауза";
      };
      document.getElementById("flight-reset").addEventListener("click", () => this.reset());
      document.getElementById("flight-csv").onclick = () => this.exportCsv();
      document.getElementById("flight-replay").onclick = () => {
        if (this.playing) { this.stopReplay(); return; }
        this.playRecording();
      };
      document.getElementById("flight-frame").oninput = e => {
        this.stopReplay();
        const r = this.result();
        if (r?.telemetry?.[0]?.length >= 10) {
          this.setup(r.project,{legacyStockGear:r.stockGearGeometry!==2});
          this.showFrame(r,Number(e.target.value));
        }
      };

      ["fl-speed", "fl-alt", "fl-wind"].forEach((id) => {
        const el = document.getElementById(id);
        el.addEventListener("input", () => {
          const v = Number(el.value);
          const unit = id === "fl-alt" ? "м" : "м/с";
          document.getElementById(id + "-o").innerHTML = F.d1(v) + "<small>" + unit + "</small>";
          el.style.setProperty("--pct", ((v - Number(el.min)) / (Number(el.max) - Number(el.min))) * 100 + "%");
          if (!this.running) this.preview();
        });
      });

      window.addEventListener("keydown", (e) => {
        if (S().screen !== "flight" || !this.running || e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.("input,select,textarea,[contenteditable=true]")) return;
        const k = e.key.toLowerCase();
        this.keys[k] = true;
        if (["w", "s", "a", "d", "q", "e", " ", "shift"].includes(k)) e.preventDefault();
      });
      window.addEventListener("keyup", (e) => { this.keys[e.key.toLowerCase()] = false; });
      window.addEventListener("blur", () => { this.keys = {}; });

      // кнопки-джойстик для касания
      document.querySelectorAll("[data-ctl]").forEach((b) => {
        const k = b.dataset.ctl;
        const on = (e) => { e.preventDefault(); this.keys[k] = true; b.dataset.on = "1"; };
        const off = () => { this.keys[k] = false; b.dataset.on = ""; };
        b.addEventListener("pointerdown", on);
        b.addEventListener("pointerup", off);
        b.addEventListener("pointerleave", off);
        b.addEventListener("pointercancel", off);
      });
    },

    env() {
      const wind = Number(document.getElementById("fl-wind").value);
      return { rho: C.RHO0, gravity: C.G0, wind: P.v3(wind, 0, 0) };
    },

    setup(m = S().model,{legacyStockGear=false}={}) {
      this.mp = C.massProps(m);
      this.wheelSetup = VZ.gearAssembly?.active(m) ? VZ.gearAssembly.inspect(m,this.mp) : null;
      this.airframe = VZ.fieldAirframe.prepare({model:m,mass:this.mp,wheelSetup:this.wheelSetup},{sweptPropeller:false,legacyStockGear});
      this.mesh = this.airframe.source;
      this.surfaces = P.buildSurfaces(m);
      this.wing = C.wingGeometry(m);
      this.upperWing = m.upperWing?.installed ? C.upperWingGeometry(m) : null;
      this.model = m;
    },

    launch() {
      const issue = P.flightIssue(S().model);
      if (issue) { VZ.ui.toast(issue); return; }
      this.stopReplay();
      this.setup();
      const speed = Number(document.getElementById("fl-speed").value);
      const alt = Number(document.getElementById("fl-alt").value);
      this.st = P.initialState({ speed, alt, pitch: 2 });
      this.t = 0;
      this.maxAlt = alt;
      this.lastInfo = null;
      this.contact = null;
      this.telemetry = [[0,0,0,alt,Math.abs(speed-this.env().wind.x),0,this.st.q.w,this.st.q.x,this.st.q.y,this.st.q.z]];
      this.nextSample = .1;
      this.paused = false;
      document.getElementById("flight-launch").textContent = "Начать заново";
      for(const id of ["fl-speed","fl-alt"])document.getElementById(id).disabled=true;
      document.getElementById("flight-pause").disabled = false;
      document.getElementById("flight-pause").textContent = "Пауза";
      this.running = true;
      document.getElementById("flight-replay-tools").hidden = true;
      this.crashed = false;
      this.landed = false;
      this.trail = [];
      this.acc = 0;
      this.last = performance.now();
      this.keys = {};
      this.stats();

      cancelAnimationFrame(this.raf);
      const loop = (now) => {
        if (S().screen !== "flight") { this.running = false; this.keys = {}; return; }
        const dtReal = Math.min(0.05, (now - this.last) / 1000);
        this.last = now;
        if (this.running && !this.paused) this.stepPhysics(dtReal);
        this.draw();
        this.hud();
        if (this.running) this.raf = requestAnimationFrame(loop);
      };
      this.raf = requestAnimationFrame(loop);
      VZ.ui.toast("Запуск: " + F.d1(speed) + " м/с · высота " + F.int(alt) + " м");
    },

    stepPhysics(dtReal) {
      const fixed = 1 / 240;
      this.acc += dtReal;
      let guard = 0;
      const ctl = this.controls();
      const env = {...this.env(),wing:this.wing,upperWing:this.upperWing};
      while (this.acc >= fixed && guard < 24) {
        const previous = {pos:this.st.pos,q:this.st.q,vel:this.st.vel};
        const info = P.step(this.model, this.mp, this.surfaces, this.st, ctl, fixed, env);
        this.acc -= fixed;
        guard++;
        this.lastInfo = info;
        const hit = this.resolveContact(previous);
        this.t += fixed * (hit?.fraction ?? 1);
        this.st.t = this.t;
        if (hit) {
          info.speed=P.len(P.sub(this.st.vel,env.wind));
          this.contact=hit.contact;
        }
        this.maxAlt = Math.max(this.maxAlt, this.st.pos.z);
        if (this.t + 1e-8 >= this.nextSample || hit) {
          const q = this.st.q;
          this.telemetry.push([this.t,this.st.pos.x,this.st.pos.y,this.st.pos.z,info.speed,this.st.vel.z,q.w,q.x,q.y,q.z]);
          this.nextSample += .1;
        }

        this.trail.push({ x: this.st.pos.x, y: this.st.pos.y, z: this.st.pos.z });
        if (this.trail.length > 420) this.trail.shift();

        if (hit) {
          const {roll,pitch} = P.qToEuler(this.st.q);
          const gear = this.wheelSetup?.roll ?? this.model.gear.installed;
          const validSupport = hit.contact.wheel ? gear : !gear && !this.wheelSetup && hit.contact.part === "fuse";
          const forwardSpeed = Math.hypot(this.st.vel.x,this.st.vel.y);
          this.landed = validSupport && hit.sink < (gear ? 2.9 : 2.25) && forwardSpeed < (gear ? 19 : 15) &&
            Math.abs(roll) < .47 && pitch > -.31 && pitch < .52;
          this.crashed = !this.landed;
          this.running = false;
          this.finish();
          break;
        }
        if (this.t > 90) { this.running = false; this.finish(); break; }
      }
    },

    support(pos,q) {
      if (pos.z > this.airframe.radius) return null;
      return VZ.fieldAirframe.supportAt({airframe:this.airframe,ground},pos,q);
    },

    resolveContact(previous) {
      const {pos,q,vel} = this.st;
      let contact = this.support(pos,q);
      if (!contact || pos.z > contact.height) return null;
      let lo = 0, hi = 1;
      const start = this.support(previous.pos,previous.q);
      if (start && previous.pos.z <= start.height) {
        hi = 0;
        contact = start;
        this.st.pos = {...previous.pos};
        this.st.q = previous.q;
      } else {
        const delta = P.sub(pos,previous.pos);
        for (let step=0;step<16;step++) {
          const fraction = (lo+hi)/2;
          const position = P.add(previous.pos,P.mul(delta,fraction));
          const attitude = P.qNorm({w:previous.q.w+(q.w-previous.q.w)*fraction,
            x:previous.q.x+(q.x-previous.q.x)*fraction,y:previous.q.y+(q.y-previous.q.y)*fraction,z:previous.q.z+(q.z-previous.q.z)*fraction});
          const support = this.support(position,attitude);
          if (!support || position.z > support.height) {lo=fraction;continue;}
          hi=fraction;contact=support;this.st.pos=position;this.st.q=attitude;
        }
      }
      this.st.pos.z = contact.height;
      this.st.vel = P.add(previous.vel,P.mul(P.sub(vel,previous.vel),hi));
      const arm = P.sub(contact.point,this.st.pos);
      const contactVelocity = P.add(this.st.vel,P.cross(P.qRotate(this.st.q,this.st.omega),arm));
      return {contact,fraction:hi,sink:Math.max(0,-contactVelocity.z)};
    },

    controls() {
      if (document.getElementById("fl-mode").value === "glide") return {pitch:0,roll:0,yaw:0,throttle:0};
      const k = this.keys;
      const pitch = (k["w"] ? 1 : 0) - (k["s"] ? 1 : 0);
      const roll = (k["d"] ? 1 : 0) - (k["a"] ? 1 : 0);
      const yaw = (k["e"] ? 1 : 0) - (k["q"] ? 1 : 0);
      const throttle = (k["shift"] ? 1 : 0);
      return { pitch, roll, yaw, throttle };
    },

    finish() {
      document.getElementById("flight-pause").disabled = true;
      document.getElementById("flight-launch").textContent = "Новый полёт";
      for(const id of ["fl-speed","fl-alt"])document.getElementById(id).disabled=false;
      const r = {
        flightTime: this.t,
        distance: Math.hypot(this.st.pos.x, this.st.pos.y),
        maxAlt: this.maxAlt || this.st.pos.z,
        crashed: this.crashed,
        landed: this.landed,
        speed: this.lastInfo ? this.lastInfo.speed : 0,
        contact: this.contact
      };
      r.project = JSON.parse(JSON.stringify(this.model)); r.time = Date.now(); r.telemetry = this.telemetry;
      if(this.model.gear.installed&&this.model.prop.installed&&!this.wheelSetup)r.stockGearGeometry=2;
      const previous = this.result();
      if (previous) r.previous = {name:previous.project?.name || "Предыдущий запуск",distance:previous.distance,flightTime:previous.flightTime,maxAlt:previous.maxAlt};
      S().lastFlight = r;
      try { localStorage.setItem("vzlet_last_flight",JSON.stringify(r)); } catch { VZ.ui.toast("Не удалось сохранить результат полёта"); }
      this.stats();
      document.getElementById("flight-frame").value=r.telemetry.at(-1)[0];
      document.getElementById("flight-time").textContent=F.d1(r.telemetry.at(-1)[0])+" с";
      const note = document.getElementById("flight-note");
      const part = r.contact && VZ.fieldAirframe.label(this.model,r.contact);
      if (this.crashed) {
        note.dataset.tone = "bad";
        note.replaceChildren();
        const dot = document.createElement("span"), message = document.createElement("span");
        dot.className = "dot";
        message.textContent = "Жёсткое касание · " + part + " · " + F.d1(r.speed) + " м/с";
        note.append(dot,message);
      } else if (this.landed) {
        note.dataset.tone = "ok";
        note.innerHTML = '<span class="dot"></span><span><b>Мягкая посадка.</b> В воздухе ' + F.d1(r.flightTime) +
          " с, пройдено " + F.d1(r.distance) + " м. Отличный результат.</span>";
      } else {
        note.dataset.tone = "warn";
        note.innerHTML = '<span class="dot"></span><span><b>Полёт завершён</b> по времени (90 с).</span>';
      }
    },

    reset() {
      this.stopReplay();
      document.getElementById("flight-pause").disabled = true;
      document.getElementById("flight-launch").textContent = "Запустить";
      for(const id of ["fl-speed","fl-alt"])document.getElementById(id).disabled=false;
      cancelAnimationFrame(this.raf);
      this.running = false; this.crashed = false; this.landed = false;
      this.st = null; this.trail = []; this.t = 0;
      this.preview();
      this.stats();
      const note = document.getElementById("flight-note");
      note.dataset.tone = "";
      note.innerHTML = '<span class="dot"></span><span>Запустите, чтобы увидеть полёт.</span>';
    },

    /** Статичный кадр до запуска: модель на земле, камера сзади. */
    preview() {
      this.setup();
      const issue = P.flightIssue(this.model);
      document.getElementById("flight-launch").disabled = !!issue;
      const cv = document.getElementById("flight-canvas");
      if (!cv) return;
      const { ctx, W, H } = VZ.ui.fitCanvas(cv, null);
      if (H < 60) return;
      const alt=Number(document.getElementById("fl-alt").value), speed=Number(document.getElementById("fl-speed").value);
      this.paintScene(ctx,W,H,P.initialState({speed,alt}),false);
      document.getElementById("flight-hud").innerHTML=cell(F.d1(alt)+" м","стартовая высота")+cell(F.d1(speed)+" м/с","скорость запуска");
      ctx.font = '12px "JetBrains M", monospace';
      ctx.fillStyle = "#8494A4";
      ctx.textAlign = "center";
      ctx.fillText(issue || "нажмите «Запустить»", W / 2, H - 70);
      ctx.textAlign = "left";
    },

    draw() {
      const cv = document.getElementById("flight-canvas");
      if (!cv || !this.st) return;
      const { ctx, W, H } = VZ.ui.fitCanvas(cv, null);
      if (H < 60) return;
      this.paintScene(ctx, W, H, this.st, true);
    },

    paintScene(ctx, W, H, st, live) {
      ctx.clearRect(0, 0, W, H);
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#8dbbd2");
      sky.addColorStop(1, "#edf1e9");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      const pos = st.pos;
      const q = st.q;
      const fwd = P.qRotate(q, P.v3(1, 0, 0));
      const up = P.qRotate(q, P.v3(0, 0, 1));
      const contact = live ? this.contact : st.contact;

      // Камера «за хвостом». Расстояние привязано к размаху: иначе
      // модель 0.9 м занимала 20 % кадра и казалась игрушкой.
      const back = 0.95 + this.model.wing.span * 0.52;
      const height = 0.30 + this.model.wing.span * 0.10;
      const eye = {
        x: pos.x - fwd.x * back + up.x * height,
        y: pos.y - fwd.y * back + up.y * height,
        z: Math.max(.25,pos.z - fwd.z * back + up.z * height + 0.2)
      };
      const target = { x: pos.x + fwd.x * 0.6, y: pos.y + fwd.y * 0.6, z: pos.z + fwd.z * 0.6 };
      if (contact) {
        const yaw = P.qToEuler(q).yaw;
        const forward = P.v3(Math.cos(yaw),-Math.sin(yaw),0);
        const side = P.v3(-forward.y,forward.x,0);
        Object.assign(eye,P.add(pos,P.add(P.mul(forward,-back),P.mul(side,back*.36))),{z:pos.z+height+.15});
        Object.assign(target,pos);
      }
      const cam = R3.makeViewCamera(eye, target, 58, W, H);

      // земля
      const horizon = H/2 + cam.f * cam.fwd.z / Math.max(.015,cam.up.z);
      ctx.fillStyle = "#bcc7a4";
      ctx.fillRect(0,horizon,W,H-horizon);
      // Clip world-space ground polygons against the near plane before projection.
      const groundPolygon=(corners,fill)=>{
        const visible=[], depth=p=>(p.x-eye.x)*cam.fwd.x+(p.y-eye.y)*cam.fwd.y-eye.z*cam.fwd.z;
        let a=corners[corners.length-1], da=depth(a);
        for(const b of corners){
          const db=depth(b);
          if((da>.08)!==(db>.08)){
            const f=(.08-da)/(db-da);
            visible.push({x:a.x+f*(b.x-a.x),y:a.y+f*(b.y-a.y),z:0});
          }
          if(db>.08)visible.push(b);
          a=b;da=db;
        }
        if(visible.length<3)return;
        ctx.beginPath();
        visible.forEach((v,i)=>{const p=R3.proj(cam,v,W,H);if(i)ctx.lineTo(p.x,p.y);else ctx.moveTo(p.x,p.y)});
        ctx.closePath();ctx.fillStyle=fill;ctx.fill();
      };
      const groundRect=(x,y,w,h,color)=>groundPolygon([{x,y,z:0},{x:x+w,y,z:0},{x:x+w,y:y+h,z:0},{x,y:y+h,z:0}],color);
      const palette=["#a3b891","#b7c391","#b1bf97","#a4b48c"];
      const tx=Math.floor(pos.x/40),ty=Math.floor(pos.y/35);
      for(let ix=tx-4;ix<=tx+4;ix++)for(let iy=ty-4;iy<=ty+4;iy++){
        groundRect(ix*40,iy*35,40,35,palette[Math.abs(ix*13+iy*7)%4]);
      }
      groundRect(-8,-2.5,76,5,"#777970");
      for(let mark=-6;mark<66;mark+=4)groundRect(mark,-.07,1.9,.14,"#eee9d9");
      // след траектории
      if (live && this.trail.length > 2) {
        ctx.beginPath();
        let started = false;
        this.trail.forEach((p) => {
          const s = R3.proj(cam, p, W, H);
          if (!s) { started = false; return; }
          if (!started) { ctx.moveTo(s.x, s.y); started = true; } else ctx.lineTo(s.x, s.y);
        });
        ctx.strokeStyle = "rgba(25,93,216,0.30)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // тень на земле
      const shadow = R3.proj(cam, { x: pos.x, y: pos.y, z: 0 }, W, H);
      if (shadow) {
        ctx.beginPath();
        ctx.ellipse(shadow.x, shadow.y, 14 + this.model.wing.span * 22, 5 + this.model.wing.span * 6, 0, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(23,33,43,0.07)";
        ctx.fill();
      }

      const world = {verts:this.mesh.verts.map(v=>P.add(pos,P.qRotate(q,this.airframe.toBody(v)))),faces:this.mesh.faces};
      R3.render(ctx, W, H, world, cam, { edges: false, scale: 0.9, skin: this.model.skin?.id });
      const mark = contact && R3.proj(cam,contact.point,W,H);
      if (mark) {
        ctx.beginPath();ctx.arc(mark.x,mark.y,4,0,Math.PI*2);
        ctx.fillStyle="#f2b84b";ctx.fill();
        ctx.strokeStyle="#382c28";ctx.lineWidth=1.5;ctx.stroke();
      }
    },

    hud() {
      const host = document.getElementById("flight-hud");
      if (!host || !this.st) return;
      const v = this.st.vel;
      const q = this.st.q;
      const wind = this.env().wind;
      const relative = {x:v.x-wind.x,y:v.y-wind.y,z:v.z-wind.z};
      const vBody = P.qRotate({ w: q.w, x: -q.x, y: -q.y, z: -q.z }, relative);
      const aoa = Math.atan2(-vBody.z, Math.max(vBody.x, 1e-4)) * U.R2D;
      const sp = Math.hypot(relative.x, relative.y, relative.z);
      host.innerHTML =
        cell(F.d1(this.st.pos.z) + " м", "высота ЦМ") +
        cell(F.d1(sp) + " м/с", "воздушная скорость") +
        cell((v.z >= 0 ? "+" : "") + F.d1(v.z) + " м/с", "вертикальная") +
        cell(F.d1(aoa) + "°", "угол атаки");

      if (sp < 6 && this.running) {
        host.style.background = "#FEF3F0";
      } else {
        host.style.background = "#fff";
      }
    },

    result() {
      if (S().lastFlight) return S().lastFlight;
      try { return JSON.parse(localStorage.getItem("vzlet_last_flight") || "null"); } catch { return null; }
    },

    stopReplay() {
      cancelAnimationFrame(this.replayRaf);this.playing = false;
      document.getElementById("flight-replay").textContent = "Повтор полёта";
    },
    playRecording() {
      const recording = this.result();
      if (this.running || !recording?.project || recording.telemetry?.[0]?.length < 10) return;
      this.setup(recording.project,{legacyStockGear:recording.stockGearGeometry!==2});this.playing=true;
      const last = recording.telemetry.at(-1)[0], slider = document.getElementById("flight-frame");
      const from = Number(slider.value) >= last-.1 ? 0 : Number(slider.value);
      const start=performance.now();
      document.getElementById("flight-replay").textContent = "Пауза повтора";
      const tick = now => {
        if (S().screen !== "flight") {this.stopReplay();return;}
        const t = Math.min(last,from+(now-start)/1000);
        this.showFrame(recording,t);
        if(t < last && this.playing) this.replayRaf=requestAnimationFrame(tick);else this.stopReplay();
      };
      this.replayRaf=requestAnimationFrame(tick);
    },
    showFrame(recording,t) {
      const frames=recording.telemetry;
      const endTime=frames.at(-1)[0],atEnd=t>=endTime-1e-8;
      if(atEnd)t=endTime;
      const index=frames.findIndex(row=>row[0]>=t);
      const b=frames[index<0 ? frames.length-1 : index],a=frames[Math.max(0,index<0 ? frames.length-1 : index-1)];
      const f=b[0]===a[0] ? 0 : (t-a[0])/(b[0]-a[0]), sample=i=>a[i]+(b[i]-a[i])*f;
      const q=P.qNorm({w:sample(6),x:sample(7),y:sample(8),z:sample(9)});
      const pos=P.v3(sample(1),sample(2),sample(3));
      const support=this.support(pos,q);
      const shownPos=support&&pos.z<support.height?{...pos,z:support.height}:pos;
      const {ctx,W,H}=VZ.ui.fitCanvas(document.getElementById("flight-canvas"),null);
      this.paintScene(ctx,W,H,{q,pos:shownPos,contact:atEnd?recording.contact:null},false);
      document.getElementById("flight-frame").value=t;
      document.getElementById("flight-time").textContent=F.d1(t)+" с";
      document.getElementById("flight-hud").innerHTML=cell(F.d1(shownPos.z)+" м","высота ЦМ")+cell(F.d1(sample(4))+" м/с","воздушная скорость");
    },

    exportCsv() {
      const r = this.result();
      if (!r?.telemetry?.length) return;
      const headers = "time_s,x_m,y_m,altitude_m,airspeed_m_s,vertical_speed_m_s";
      const rows = [headers + (r.telemetry[0].length>=10 ? ",qw,qx,qy,qz" : ""),
        ...r.telemetry.map(row => row.map(v => Number(v).toFixed(4)).join(","))];
      const url = URL.createObjectURL(new Blob([rows.join("\r\n")], {type:"text/csv;charset=utf-8"}));
      const link = document.createElement("a"); link.href = url; link.download = "vzlet-flight.csv";
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
    },
    stats() {
      const host = document.getElementById("flight-stats");
      if (!host) return;
      const r = this.running ? null : this.result();
      document.getElementById("flight-csv").hidden = !r?.telemetry?.length;
      document.getElementById("flight-replay-tools").hidden = this.running || !(r?.telemetry?.[0]?.length >= 10);
      if(r?.telemetry?.length) document.getElementById("flight-frame").max = r.telemetry.at(-1)[0];
      if (!r) {
        const m = S().model;
        const issue = P.flightIssue(m);
        if (issue) { host.textContent = issue; return; }
        const st = C.steadyAero(m, 9, 4, C.RHO0);
        host.innerHTML =
          (this.running ? VZ.ui.stat("Испытание", "Идёт") : "") +
          VZ.ui.stat("Скорость сваливания", F.d1(st.vStall) + " м/с") +
          VZ.ui.stat("Качество L/D", F.d1(st.ldMax)) +
          VZ.ui.stat("Масса", F.int(C.massProps(m).total * 1000) + " г") +
          '<div class="hint" style="margin-top:8px">' + (this.running ?
            'Итог текущего запуска появится после касания.' :
            'Держите скорость выше скорости сваливания — иначе модель провалится.') + '</div>';
        return;
      }
      host.innerHTML =
        VZ.ui.stat("В воздухе", F.d1(r.flightTime) + " с") +
        VZ.ui.stat("Пройдено", F.d1(r.distance) + " м") +
        VZ.ui.stat("Максимальная высота", F.d1(r.maxAlt) + " м") +
        VZ.ui.stat("Касание", F.d1(r.speed) + " м/с", r.crashed ? "bad" : "") +
        VZ.ui.stat("Итог", r.crashed ? "жёсткая посадка" : r.landed ? "мягкая посадка" : "по времени", r.crashed ? "bad" : "");
      if(r.contact){
        const row=document.createElement("p");
        row.textContent="Первое касание · "+VZ.fieldAirframe.label(r.project,r.contact);
        host.append(row);
      }
      if (r.previous) {
        const compare = document.createElement("p");
        compare.textContent="Предыдущий запуск · "+r.previous.name+" · "+F.d1(r.previous.distance)+" м за "+F.d1(r.previous.flightTime)+" с. Изменение дальности "+F.d1(r.distance-r.previous.distance)+" м.";
        host.append(compare);
      }
    }
  };

  function cell(v, label) {
    return '<div class="hudcell"><b>' + v + "</b><span>" + label + "</span></div>";
  }

  VZ.flight = Flight;
  VZ.tools = VZ.tools || {};
  VZ.tools.initFlight = () => Flight.init();
})(typeof globalThis !== "undefined" ? globalThis : this);
