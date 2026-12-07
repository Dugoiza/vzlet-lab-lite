/* ============================================================
   ВЗЛЁТ LAB · РАЗБОР: ЧТО БУДЕТ, ЕСЛИ УБРАТЬ
   ============================================================ */
(function (root) {
  "use strict";
  const VZ = root.VZ;
  const C = VZ.core, P = VZ.physics, R3 = VZ.render3d;
  const { F, U } = C;

  const W = () => VZ.ui;
  const S = () => VZ.ui.State;

  /* ==========================================================
     4. РАЗБОР: что будет, если убрать
     ========================================================== */
  const Breakdown = {
    active: null, result: null, base: null, baseline: null,

    init() {
      // Запоминаем исходную сборку при входе: «с деталями» должно значить
      // «как было», а не «всё принудительно включено». Раньше мотор и груз
      // добавлялись в базу, и сравнение было нечестным.
      if (!this.baseline) this.baseline = JSON.parse(JSON.stringify(S().model));
      this.list();
      this.wire();
      // Сразу показываем сравнение «как есть» — пустой экран не объясняет,
      // что произойдёт. Пользователь сразу видит две траектории.
      if (!this.result) this.run();
      else this.paint();
    },

    list() {
      const host = document.getElementById("bd-list");
      if (!host) return;
      const m = S().model;
      const items = [
        { id: "wingL", name: "Левое крыло", on: m.wing.leftInstalled, hint: "пропадёт половина подъёмной силы" },
        { id: "wingR", name: "Правое крыло", on: m.wing.rightInstalled, hint: "модель начнёт валиться набок" },
        { id: "tail", name: "Оперение", on: m.tail.installed, hint: "потеря устойчивости по тангажу" },
        { id: "prop", name: "Мотор", on: m.prop.installed, hint: "исчезнет тяга, но останется масса", optional: true },
        { id: "ballast", name: "Груз", on: m.ballast.mass > 0, hint: "сдвинется центровка", optional: true }
      ];
      host.innerHTML = '<div class="panel-h" style="padding:0 0 8px;border:0"><b>Снимите деталь</b></div>' +
        items.map((it) =>
          '<div class="bd-row" data-part="' + it.id + '">' +
          '<span class="bdi">' + VZ.ui.icon(it.on ? "layers" : "grid", 15) + "</span>" +
          '<span class="bdn"><b style="font-size:12.5px;font-weight:550">' + it.name + "</b>" +
          '<span style="display:block;font-size:11px;color:var(--ink-3)">' + it.hint + "</span></span>" +
          '<button class="tgl' + (it.on ? "" : " danger") + '" aria-pressed="' + !it.on + '" data-flip="' + it.id + '"></button>' +
          "</div>"
        ).join("");
      // Кликабельна вся строка, а не только переключатель: строка выглядит
      // нажимаемой (курсор-указатель), и промах по кнопке раньше просто
      // ничего не делал.
      host.querySelectorAll(".bd-row").forEach((row) => {
        row.addEventListener("click",async()=>{
          const b = row.querySelector("[data-flip]");
          if (!b) return;
          const id = b.dataset.flip;
          const base=S().model,m2=structuredClone(base);
          if (id === "wingL") m2.wing.leftInstalled = !m2.wing.leftInstalled;
          if (id === "wingR") m2.wing.rightInstalled = !m2.wing.rightInstalled;
          if (id === "tail") m2.tail.installed = !m2.tail.installed;
          if (id === "prop") m2.prop.installed = !m2.prop.installed;
          if (id === "ballast") m2.ballast.mass = m2.ballast.mass > 0 ? 0 : 0.05;
          try{
            if(!await VZ.ui.applyAssembly(base,m2))return;
            this.list();this.paint();
          }catch(error){VZ.ui.toast(error.message);}
        });
      });
    },

    wire() {
      const run = document.getElementById("bd-run");
      const restore = document.getElementById("bd-restore");
      if (run.dataset.w) return;
      run.dataset.w = "1";
      run.addEventListener("click", () => this.run());
      restore.addEventListener("click",async()=>{
        if (this.baseline) {
          const base=S().model,cur=structuredClone(base);
          cur.wing.leftInstalled = this.baseline.wing.leftInstalled;
          cur.wing.rightInstalled = this.baseline.wing.rightInstalled;
          cur.tail.installed = this.baseline.tail.installed;
          cur.prop.installed = this.baseline.prop.installed;
          cur.ballast.mass = this.baseline.ballast.mass;
          try{if(!await VZ.ui.applyAssembly(base,cur))return;}
          catch(error){VZ.ui.toast(error.message);return;}
        }
        this.list();this.run();
        VZ.ui.toast("Сборка восстановлена");
      });
    },

    run() {
      const m = S().model;
      const issue = P.flightIssue(m) || P.flightIssue(this.baseline || m);
      if (issue) {
        this.result = this.base = null;
        document.getElementById("bd-hint").textContent = issue;
        document.getElementById("bd-hud").replaceChildren();
        this.paint();
        return;
      }
      const opts = { speed: 9, alt: 12, duration: 20, dt: 1 / 240, env: { rho: C.RHO0, gravity: C.G0, wind: P.v3(0, 0, 0) } };
      const res = P.simulate(m, opts);

      // Базовая модель — исходная сборка этого проекта (снимок при входе).
      const baseModel = JSON.parse(JSON.stringify(this.baseline || m));
      const base = P.simulate(baseModel, opts);

      this.result = res; this.base = base;
      S().lastBreakdown = res;

      const dTime = res.flightTime - base.flightTime;
      document.getElementById("bd-hud").innerHTML =
        W().hudCell(F.d1(base.flightTime) + " с", "с деталями") +
        W().hudCell(F.d1(res.flightTime) + " с", "без детали") +
        W().hudCell((dTime >= 0 ? "+" : "") + F.d1(dTime) + " с", "разница") +
        W().hudCell(F.d1(res.maxSpeed) + " м/с", "макс. скорость");

      const hint = document.getElementById("bd-hint");
      if (Math.abs(dTime) < 0.6) {
        hint.textContent = "Почти без разницы — эта деталь мало влияет на короткий полёт.";
      } else if (dTime < 0) {
        hint.textContent = "Без этой детали полёт короче на " + F.d1(-dTime) + " с. Проверьте график: где именно теряется высота.";
      } else {
        hint.textContent = "Стало легче — полёт длиннее на " + F.d1(dTime) + " с. Но проверьте управляемость.";
      }
      this.paint();
    },

    paint() {
      const cv = document.getElementById("bd-canvas");
      if (!cv) return;
      const { ctx, W: w, H: h } = VZ.ui.fitCanvas(cv, null);
      if (h < 60) return;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
      if (S().grid) {
        ctx.fillStyle = "#E7EDF4";
        for (let y = 12; y < h; y += 24) for (let x = 12; x < w; x += 24) {
          ctx.beginPath(); ctx.arc(x, y, 0.85, 0, Math.PI * 2); ctx.fill();
        }
      }

      const res = this.result, base = this.base;
      if (!res) {
        ctx.font = '12px "JetBrains M", monospace'; ctx.fillStyle = "#8494A4";
        ctx.textAlign = "center";
        ctx.fillText("нажмите «Проверить»", w / 2, h / 2);
        ctx.textAlign = "left";
        return;
      }

      // Что именно снято — крупной строкой сверху
      const off = [];
      const mm = S().model;
      const bl = this.baseline || mm;
      if (bl.wing.leftInstalled && !mm.wing.leftInstalled) off.push("левое крыло");
      if (bl.wing.rightInstalled && !mm.wing.rightInstalled) off.push("правое крыло");
      if (bl.tail.installed && !mm.tail.installed) off.push("оперение");
      if (bl.prop.installed && !mm.prop.installed) off.push("мотор");
      if (bl.ballast.mass > 0 && mm.ballast.mass <= 0) off.push("груз");
      ctx.font = '600 13px "Inter V", sans-serif';
      ctx.fillStyle = off.length ? "#C2410C" : "#17845B";
      ctx.fillText(off.length ? "Снято: " + off.join(", ") : "Все детали на месте — сравнение с самим собой", 16, 20);

      const padL = 54, padR = 24, padT = 46, padB = 54;
      let maxX = 1, maxZ = 1;
      [res, base].forEach((r) => r.log.forEach((l) => { maxX = Math.max(maxX, l.x); maxZ = Math.max(maxZ, l.z); }));
      const kx = (w - padL - padR) / Math.max(maxX, 1);
      const kz = (h - padT - padB) / Math.max(maxZ * 1.15, 1);
      const px = (x) => padL + x * kx;
      const py = (z) => h - padB - z * kz;

      ctx.strokeStyle = "#C6D2DE"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(padL, py(0)); ctx.lineTo(w - padR, py(0)); ctx.stroke();

      // базовая — серая
      ctx.beginPath();
      base.log.forEach((l, i) => (i ? ctx.lineTo(px(l.x), py(l.z)) : ctx.moveTo(px(l.x), py(l.z))));
      ctx.strokeStyle = "#B8C6D6"; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.stroke();
      ctx.setLineDash([]);

      // изменённая — синяя
      ctx.beginPath();
      res.log.forEach((l, i) => (i ? ctx.lineTo(px(l.x), py(l.z)) : ctx.moveTo(px(l.x), py(l.z))));
      ctx.strokeStyle = "#195DD8"; ctx.lineWidth = 2.4; ctx.stroke();

      // легенда
      ctx.font = '11px "JetBrains M", monospace';
      ctx.fillStyle = "#8494A4";
      ctx.fillText("— с деталями", padL + 6, padT);
      ctx.fillStyle = "#195DD8";
      ctx.fillText("— без детали", padL + 6, padT + 16);
      ctx.fillStyle = "#8494A4";
      ctx.fillText("высота, м", 6, padT + 34);
      ctx.fillText("дальность, м", w - 110, h - 20);
    }
  };

  VZ.tools = VZ.tools || {};
  VZ.tools.initBreakdown = () => Breakdown.init();

})(typeof globalThis !== "undefined" ? globalThis : this);
