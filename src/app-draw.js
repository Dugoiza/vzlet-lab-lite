/* ============================================================
   ВЗЛЁТ LAB · РИСОВАНИЕ КРЫЛА (редактор контура)

   Контур хранится узлами с ручками Безье. Узел — точка на обводе
   крыла, ручки — касательные, которые задают кривизну сегмента.

   Главное правило модуля: экран ничего не считает сам. Площадь,
   САХ, размах и проверки берутся из VZ.planform — того же кода,
   которым пользуется физика. Иначе редактор показывал бы одно,
   а модель летала бы по другому.
   ============================================================ */
(function (root) {
  "use strict";
  const VZ = root.VZ;
  const C = VZ.core;
  const PF = VZ.planform;
  const { F } = C;

  const W = () => VZ.ui;
  const S = () => VZ.ui.State;

  const HISTORY_MAX = 30;
  const GRID_MM = 10;
  const HIT_NODE = 12;   // радиус захвата узла, px
  const HIT_HANDLE = 10; // радиус захвата ручки, px

  /* ==========================================================
     СОСТОЯНИЕ
     ========================================================== */
  const Draw = {
    pf: null,        // рабочий контур, мм
    sel: -1,         // выбранный узел
    drag: null,      // {kind, index, which, from}
    hover: -1,
    guide: null,     // {kind:'x'|'y'|'axis'|'node', x, y}
    stack: [],
    future: [],
    mode: "nodes",
    freePts: [],
    snaps: { grid: true, axis: true, nodes: true, sym: true },
    viewMode: "half",
    view: { k: 1, ox: 0, oy: 0 },
    wired: false,
    freehand: false,

    /* ---------------- загрузка ---------------- */
    load() {
      const m = S().model;
      if(this.pf&&m===this.sourceModel)return;
      this.sourceModel=m;
      if (m.wing.planform && Array.isArray(m.wing.planform.nodes)) {
        this.pf = PF.clone(m.wing.planform);
      } else {
        this.pf = C.planformOf(m.wing);
      }
      this.sel = -1;
      this.viewMode = this.pf.symmetric ? "half" : "full";
      this.snaps.sym = !!this.pf.symmetric;
      document.getElementById("scr-draw")?.classList.remove("preview-mode");
      const previewButton = document.getElementById("draw-mobile-preview");
      if (previewButton) { previewButton.textContent = "3D"; previewButton.setAttribute("aria-pressed", "false"); }
      this.guide = null;
      this.stack.length=0;
      this.future.length=0;
      this.appliedSignature=JSON.stringify(this.pf);
      this.draftModel=null;
    },

    trapezoid() {
      const w = S().model.wing;
      return PF.fromTrapezoid({
        halfSpan: (w.span / 2) * 1000,
        rootChord: w.rootChord * 1000,
        tipChord: w.tipChord * 1000,
        sweep: (w.sweep * 180) / Math.PI
      });
    },

    /* ---------------- история ---------------- */
    snapshot() {
      return { pf: PF.clone(this.pf), sel: this.sel };
    },
    push() {
      this.stack.push(this.snapshot());
      if (this.stack.length > HISTORY_MAX) this.stack.shift();
      this.future.length = 0;
      this.syncHistoryButtons();
    },
    undo() {
      if (!this.stack.length) return this.flash("Отменять нечего — это начало истории.", "warn");
      this.future.push(this.snapshot());
      const s = this.stack.pop();
      this.pf = s.pf;
      this.sel = Math.min(s.sel, this.pf.nodes.length - 1);
      this.after();
    },
    redo() {
      if (!this.future.length) return this.flash("Повторять нечего.", "warn");
      this.stack.push(this.snapshot());
      const s = this.future.pop();
      this.pf = s.pf;
      this.sel = Math.min(s.sel, this.pf.nodes.length - 1);
      this.after();
    },
    syncHistoryButtons() {
      const u = document.getElementById("draw-undo");
      const r = document.getElementById("draw-redo");
      if (u) u.disabled = this.stack.length === 0;
      if (r) r.disabled = this.future.length === 0;
    },

    /* ==========================================================
       КООРДИНАТЫ
       ========================================================== */
    viewport() {
      const cv = document.getElementById("draw-canvas");
      const r = cv.getBoundingClientRect();
      const W_ = Math.max(80, r.width);
      const H_ = Math.max(80, r.height);
      const pts = PF.flatten(this.pf);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of pts) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      if (!isFinite(minX)) { minX = 0; maxX = 120; minY = -450; maxY = 450; }
      // Размах лежит слева направо. На симметричной модели одна консоль
      // занимает всю рабочую ширину; масштаб X/Y остаётся одинаковым.
      const half = this.viewMode === "half" && this.pf.symmetric && maxY > 0;
      if (half) minY = 0;
      const padX = Math.min(50, W_ * .12), padY = Math.min(58, H_ * .14);
      const spanMm = Math.max(40, maxY - minY);
      const chordMm = Math.max(40, maxX - minX);
      const k = Math.min((W_ - padX * 2) / spanMm, (H_ - padY * 2) / chordMm);
      const ox = (W_ - spanMm * k) / 2 - minY * k;
      const oy = (H_ - chordMm * k) / 2 - minX * k;
      this.view = { k, ox, oy, w: W_, h: H_, half };
      return this.view;
    },

    toScreen(p) {
      const v = this.view;
      return { x: v.ox + p.y * v.k, y: v.oy + p.x * v.k };
    },
    toWorld(p) {
      const v = this.view;
      return { x: (p.y - v.oy) / v.k, y: (p.x - v.ox) / v.k };
    },

    /* ==========================================================
       РИСОВАНИЕ
       ========================================================== */
    paint() {
      const cv = document.getElementById("draw-canvas");
      if (!cv) return;
      const { ctx, W: cw, H: ch } = W().fitCanvas(cv);
      // Не пересчитываем масштаб под курсором во время перетаскивания:
      // иначе каждый сдвиг меняет обратное преобразование и узел «уплывает».
      if (!this.drag && !this.freehand) this.viewport();
      const v = this.view, k = v.k;

      ctx.clearRect(0, 0, cw, ch);

      // --- сетка 10 мм (прореживается, если шаг мельче 4 px)
      let step = GRID_MM;
      while (step * k < 4) step *= 2;
      ctx.save();
      ctx.strokeStyle = "#EAF0F6";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x < cw; x += step * k) { ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, ch); }
      for (let y = 0; y < ch; y += step * k) { ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(cw, Math.round(y) + 0.5); }
      ctx.stroke();

      // --- ось симметрии
      const axisX = this.toScreen({ x: 0, y: 0 }).x;
      ctx.setLineDash([7, 5]);
      ctx.strokeStyle = "#9DBBE8";
      ctx.beginPath();
      ctx.moveTo(axisX, 0);
      ctx.lineTo(axisX, ch);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#7C93AC";
      ctx.font = "11px " + "JetBrains Mono, ui-monospace, monospace";
      ctx.fillText(v.half ? "ОСЬ · ЗЕРКАЛЬНО" : "ОСЬ", axisX + 7, ch - 74);
      const bar = Math.min(100, Math.floor((cw / 4) / (k * 10)) * 10);
      if (bar > 0) {
        const x = cw - 26 - bar * k, y = ch - 65;
        ctx.strokeStyle = "#587082"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + bar * k, y);
        ctx.moveTo(x, y - 3); ctx.lineTo(x, y + 3);
        ctx.moveTo(x + bar * k, y - 3); ctx.lineTo(x + bar * k, y + 3); ctx.stroke();
        ctx.fillText(bar + " мм", x, y - 7);
      }
      ctx.restore();

      if (v.half) {
        ctx.save(); ctx.beginPath(); ctx.rect(axisX - 1, 0, cw - axisX + 1, ch); ctx.clip();
      }

      // --- контур
      const bad = PF.findSelfIntersection(PF.flatten(this.pf));
      ctx.save();
      ctx.beginPath();
      this.tracePath(ctx);
      ctx.closePath();
      ctx.fillStyle = bad ? "rgba(179,38,30,.06)" : "rgba(25,93,216,.07)";
      ctx.fill();
      ctx.strokeStyle = bad ? "#B3261E" : "#195DD8";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      // --- хорды: корневая и концевая
      const s = PF.summary(this.pf);
      if (s) {
        ctx.save();
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = "rgba(23,33,43,.28)";
        ctx.lineWidth = 1;
        const cRoot = PF.chordAt(PF.flatten(this.pf), 0);
        const yTip = s.yMax / PF.MM;
        const cTip = PF.chordAt(PF.flatten(this.pf), yTip - Math.max(0.5, Math.abs(yTip) * 0.002));
        for (const c of [cRoot, cTip]) {
          if (!c) continue;
          const a = this.toScreen({ x: c[0], y: 0 });
          const b = this.toScreen({ x: c[1], y: 0 });
          void a; void b;
        }
        ctx.restore();
      }

      // --- ручки выбранного узла
      const node = this.pf.nodes[this.sel];
      if (node) {
        const c = this.toScreen(node);
        for (const which of ["in", "out"]) {
          const h = which === "in" ? PF.nodeIn(node) : PF.nodeOut(node);
          if (Math.abs(h.x - node.x) < 1e-6 && Math.abs(h.y - node.y) < 1e-6) continue;
          const hs = this.toScreen(h);
          ctx.save();
          ctx.strokeStyle = "#7FA6DE";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(c.x, c.y);
          ctx.lineTo(hs.x, hs.y);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(hs.x, hs.y, 4, 0, Math.PI * 2);
          ctx.fillStyle = "#fff";
          ctx.fill();
          ctx.strokeStyle = "#195DD8";
          ctx.stroke();
          ctx.restore();
        }
      }

      // --- узлы
      this.pf.nodes.forEach((n, i) => {
        const p = this.toScreen(n);
        const isSel = i === this.sel;
        ctx.save();
        ctx.lineWidth = isSel ? 2 : 1.4;
        ctx.strokeStyle = isSel ? "#195DD8" : "#274057";
        ctx.fillStyle = isSel ? "#195DD8" : "#fff";
        const r = isSel ? 5.5 : 4.5;
        ctx.beginPath();
        if (n.type === "corner") {
          ctx.rect(p.x - r, p.y - r, r * 2, r * 2);
        } else if (n.type === "symmetric") {
          ctx.moveTo(p.x, p.y - r * 1.25);
          ctx.lineTo(p.x + r * 1.25, p.y);
          ctx.lineTo(p.x, p.y + r * 1.25);
          ctx.lineTo(p.x - r * 1.25, p.y);
          ctx.closePath();
        } else {
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });

      // --- подсветка привязки
      if (this.guide) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = "#E08A00";
        ctx.lineWidth = 1;
        if (this.guide.kind === "x") {
          ctx.beginPath(); ctx.moveTo(0, this.guide.y); ctx.lineTo(cw, this.guide.y); ctx.stroke();
        } else if (this.guide.kind === "y") {
          ctx.beginPath(); ctx.moveTo(this.guide.x, 0); ctx.lineTo(this.guide.x, ch); ctx.stroke();
        } else if (this.guide.kind === "axis") {
          ctx.setLineDash([]);
          ctx.strokeStyle = "#E08A00";
          ctx.beginPath(); ctx.moveTo(axisX, 0); ctx.lineTo(axisX, ch); ctx.stroke();
        }
        ctx.restore();
      }

      // --- точки самопересечения
      if (bad) {
        ctx.save();
        ctx.fillStyle = "#B3261E";
        const pts = PF.flatten(this.pf);
        for (const idx of bad) {
          const p = this.toScreen(pts[idx]);
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // --- свободная рука в процессе
      if (this.freehand && this.freePts.length > 1) {
        ctx.save();
        ctx.strokeStyle = "#195DD8";
        ctx.lineWidth = 2;
        ctx.beginPath();
        this.freePts.forEach((p, i) => {
          const q = this.toScreen(p);
          if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
        });
        ctx.stroke();
        ctx.restore();
      }
      if (v.half) ctx.restore();
    },

    /** Обвод по узлам: кубические сегменты между соседними узлами. */
    tracePath(ctx) {
      const nodes = this.pf.nodes;
      if (!nodes.length) return;
      const p0 = this.toScreen(nodes[0]);
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < nodes.length; i++) {
        const a = nodes[i - 1], b = nodes[i];
        const c1 = this.toScreen(PF.nodeOut(a));
        const c2 = this.toScreen(PF.nodeIn(b));
        const p = this.toScreen(b);
        ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p.x, p.y);
      }
      // замыкающий сегмент
      const a = nodes[nodes.length - 1], b = nodes[0];
      if (nodes.length > 2) {
        const c1 = this.toScreen(PF.nodeOut(a));
        const c2 = this.toScreen(PF.nodeIn(b));
        const p = this.toScreen(b);
        ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p.x, p.y);
      }
    },

    /* ==========================================================
       ПАНЕЛЬ
       ========================================================== */
    panel() {
      const host = document.getElementById("draw-points");
      if (host) {
        const rows = this.pf.nodes.map((n, i) => this.view.half && n.y < -0.5 ? "" :
          '<div class="pr" data-i="' + i + '" data-sel="' + (i === this.sel ? 1 : 0) + '">' +
            '<span class="idx">' + (i + 1) + '</span>' +
            '<input type="number" step="1" data-axis="x" value="' + Math.round(n.x) + '" aria-label="X точки ' + (i + 1) + ', мм">' +
            '<input type="number" step="1" data-axis="y" value="' + Math.round(n.y) + '" aria-label="Y точки ' + (i + 1) + ', мм">' +
          '</div>'
        ).join("");
        host.innerHTML =
          '<div class="ph"><span></span><span style="text-align:right">X</span><span style="text-align:right">Y</span></div>' +
          (rows || '<div class="ph"><span></span><span>нет узлов</span><span></span></div>');
      }
      const nt = document.getElementById("draw-nodetype");
      if (nt) {
        const n = this.pf.nodes[this.sel];
        nt.querySelectorAll("[data-type]").forEach((b) => {
          b.setAttribute("aria-pressed", String(!!n && n.type === b.dataset.type));
          b.disabled = !n;
        });
      }
      this.syncHistoryButtons();
      this.syncViewButton();
    },

    syncViewButton() {
      const b = document.getElementById("draw-view-toggle");
      if (!b || !this.pf) return;
      b.disabled = !this.pf.symmetric || this.mode === "free";
      b.textContent = !this.pf.symmetric ? "Асимметрично" : this.viewMode === "half" ? "Всё крыло" : "Одна консоль";
      b.setAttribute("aria-pressed", String(this.viewMode === "full"));
    },

    stats() {
      const host = document.getElementById("draw-stats");
      if (!host) return;
      const st = W().stat;
      const s = PF.summary(this.pf);
      if (!s) { host.innerHTML = ""; return; }
      host.innerHTML =
        st(S().model.upperWing?.installed ? "Площадь нижнего крыла" : "Площадь крыла", F.d3(s.area) + " м²") +
        st("Размах", Math.round(s.span * 1000) + " мм") +
        st("Корневая хорда", Math.round(s.rootChord * 1000) + " мм") +
        st("Концевая хорда", Math.round(s.tipChord * 1000) + " мм") +
        st("САХ", Math.round(s.mac * 1000) + " мм") +
        st("Удлинение", F.d2(s.ar)) +
        st("Стреловидность", F.d1(s.sweep * 180 / Math.PI) + "°") +
        st("Узлов", String(this.pf.nodes.length));
    },

    flash(text, tone) {
      const el = document.getElementById("draw-status");
      if (!el) return;
      el.dataset.tone = tone || "";
      el.innerHTML = '<span class="sig"></span><span></span>';
      el.lastElementChild.textContent=text;
    },

    report() {
      const v = PF.validate(this.pf);
      if(v.ok&&S().model.wing.spanSections){
        const text=C.spanSectionsIssue(this.candidate());
        if(text){v.ok=false;v.errors.push({code:"span-section",text});}
      }
      const bad = PF.findSelfIntersection(PF.flatten(this.pf));
      const el = document.getElementById("draw-status");
      const apply = document.getElementById("draw-apply");
      if (el) {
        el.dataset.tone = v.ok ? "ok" : "bad";
        el.innerHTML = '<span class="sig"></span><span>' +
          (v.ok ? "Контур замкнут, форма применима." : v.errors.map((e) => e.text).join(" ")) +
          "</span>";
      }
      if (apply) apply.disabled = !v.ok;
      if (bad) this.paint();
      return v;
    },

    after() {
      this.paint();
      this.panel();
      this.stats();
      this.updatePreview();
    },

    updatePreview() {
      if(this.applying){W().cancelAssembly();this.applying=null;}
      const validation=this.report();
      this.draftModel=validation.ok?this.candidate():null;
      if(this.isActive()){W().drawBuilder();this.preview();}
    },

    preview() {
      cancelAnimationFrame(this.previewFrame);
      this.previewFrame=requestAnimationFrame(()=>{
        const cv=document.getElementById("draw-preview");
        if(!cv||!this.isActive())return;
        const {ctx,W:width,H:height}=W().fitCanvas(cv),R=VZ.render3d;
        if(width<40||height<40)return;
        const lite=localStorage.getItem("vzlet_low_detail")==="1";
        const model=this.modelPreview();
        const mesh=R.buildMesh(model,{lite});
        const cam=R.fitCamera(mesh,.76,.6,width,height,20,1.12);
        ctx.clearRect(0,0,width,height);
        R.render(ctx,width,height,mesh,cam,{studio:true,skin:model.skin.id,accent:model.skin.accent});
      });
    },

    candidate() {
      const m=S().model;
      if(JSON.stringify(this.pf)===this.appliedSignature)return m;
      const s=PF.summary(this.pf);
      if(!s)return m;
      return {...m,wing:{...m.wing,planform:PF.clone(this.pf),span:s.span,
        rootChord:s.rootChord,tipChord:s.tipChord,sweep:s.sweep}};
    },

    modelPreview(){
      return this.sourceModel===S().model&&this.draftModel||S().model;
    },

    cancelApply(){
      this.applying=null;
      this.report();
      this.flash("Перестройка отменена. Черновик остался в редакторе.","warn");
    },

    /* ==========================================================
       ПРИВЯЗКИ
       ========================================================== */
    snap(world, skip) {
      const k = Math.max(0.05, this.view.k);
      const tol = 9 / k; // 9 px в миллиметрах
      let x = world.x, y = world.y;
      this.guide = null;

      if (this.snaps.nodes) {
        for (let i = 0; i < this.pf.nodes.length; i++) {
          if (i === skip) continue;
          const n = this.pf.nodes[i];
          if (Math.abs(n.x - x) < tol) { x = n.x; this.guide = { kind: "x", y: this.toScreen(n).y }; }
          if (Math.abs(n.y - y) < tol) { y = n.y; this.guide = { kind: "y", x: this.toScreen(n).x }; }
        }
      }
      if (this.snaps.axis && Math.abs(y) < tol) {
        y = 0;
        this.guide = { kind: "axis" };
      }
      if (this.snaps.grid) {
        x = Math.round(x / GRID_MM) * GRID_MM;
        y = Math.round(y / GRID_MM) * GRID_MM;
      }
      return { x: x, y: y };
    },

    /* ==========================================================
       СОБЫТИЯ
       ========================================================== */
    wire() {
      const cv = document.getElementById("draw-canvas");
      if (!cv || this.wired) return;
      this.wired = true;

      const local = (e) => {
        const r = cv.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
      };

      // захват указателя нужен, чтобы тянуть узел за пределами холста; без
      // активного указателя (синтетическое событие, второй палец) он бросает
      const grab = (e) => {
        try { cv.setPointerCapture(e.pointerId); } catch (err) { void err; }
      };

      cv.addEventListener("pointerdown", (e) => {
        const p = local(e);
        if (this.mode === "free") {
          this.push();
          this.freehand = true;
          this.freePts = [this.toWorld(p)];
          this.paint();
          grab(e);
          return;
        }

        // узел важнее ручки: у углового узла ручки нулевые и лежат в самой
        // точке, из-за чего раньше они перехватывали клик и узел не сдвигался
        let best = -1, bd = HIT_NODE;
        this.pf.nodes.forEach((n, i) => {
          const ns = this.toScreen(n);
          const d = Math.hypot(ns.x - p.x, ns.y - p.y);
          if (d < bd) { bd = d; best = i; }
        });
        if (best >= 0) {
          this.sel = best;
          this.push();
          this.drag = { kind: "node", index: best,
            mirror: this.snaps.sym && this.pf.symmetric ? PF.mirrorIndex(this.pf, best) : -1 };
          grab(e);
          this.panel();
          this.paint();
          return;
        }

        // ручки выбранного узла — когда клик мимо узлов
        const node = this.pf.nodes[this.sel];
        if (node) {
          for (const which of ["in", "out"]) {
            const h = which === "in" ? PF.nodeIn(node) : PF.nodeOut(node);
            if (Math.abs(h.x - node.x) < 0.5 && Math.abs(h.y - node.y) < 0.5) continue;
            const hs = this.toScreen(h);
            if (Math.hypot(hs.x - p.x, hs.y - p.y) < HIT_HANDLE) {
              this.push();
              this.drag = { kind: "handle", index: this.sel, which: which };
              grab(e);
              return;
            }
          }
        }
        this.sel = -1;
        this.panel();
        this.paint();
      });

      cv.addEventListener("pointermove", (e) => {
        const p = local(e);
        if (this.freehand) {
          this.freePts.push(this.toWorld(p));
          this.paint();
          return;
        }
        if (!this.drag) return;
        const world = this.toWorld(p);

        if (this.drag.kind === "node") {
          const i = this.drag.index;
          const q = this.snap(world, i);
          const n = this.pf.nodes[i];
          n.x = q.x;
          n.y = q.y;
          PF.normalizeHandles(n, "out");
          // симметрия: зеркальный узел едет вместе с этим
          if (this.snaps.sym && this.pf.symmetric) {
            const j = this.drag.mirror;
            if (j >= 0 && j !== i) {
              const m = this.pf.nodes[j];
              m.x = n.x;
              m.y = -n.y;
              PF.normalizeHandles(m, "out");
            }
          }
          this.after();
          return;
        }

        if (this.drag.kind === "handle") {
          const n = this.pf.nodes[this.drag.index];
          const which = this.drag.which;
          n[which] = { x: world.x - n.x, y: world.y - n.y };
          PF.normalizeHandles(n, which);
          if (this.snaps.sym && this.pf.symmetric) {
            const j = PF.mirrorIndex(this.pf, this.drag.index);
            if (j >= 0 && j !== this.drag.index) {
              const m = this.pf.nodes[j];
              m.in = { x: n.in.x, y: -n.in.y };
              m.out = { x: n.out.x, y: -n.out.y };
            }
          }
          this.after();
        }
        void p;
      });

      const finish = () => {
        const wasDragging = !!this.drag;
        if (this.freehand) {
          this.freehand = false;
          this.applyFreehand();
        }
        this.drag = null;
        this.guide = null;
        if (wasDragging) this.after();
      };
      cv.addEventListener("pointerup", finish);
      cv.addEventListener("pointercancel", finish);

      // двойной клик по сегменту вставляет узел
      cv.addEventListener("dblclick", (e) => {
        if (this.mode !== "nodes") return;
        const p = local(e);
        const at = this.hitSegment(p);
        if (!at) return;
        this.push();
        const { i, t } = at;
        const a = this.pf.nodes[i];
        const b = this.pf.nodes[(i + 1) % this.pf.nodes.length];
        const pt = PF.cubic({ x: a.x, y: a.y }, PF.nodeOut(a), PF.nodeIn(b), { x: b.x, y: b.y }, t);
        // касательная в точке вставки — по направлению соседних ручек
        const d1 = { x: PF.nodeOut(a).x - a.x, y: PF.nodeOut(a).y - a.y };
        const d2 = { x: b.x - PF.nodeIn(b).x, y: b.y - PF.nodeIn(b).y };
        const tan = { x: (d1.x + d2.x) / 2, y: (d1.y + d2.y) / 2 };
        const len = Math.hypot(tan.x, tan.y) || 1;
        const node = PF.makeNode(pt.x, pt.y, "smooth",
          (-tan.x / len) * 20, (-tan.y / len) * 20,
          (tan.x / len) * 20, (tan.y / len) * 20);
        this.pf.nodes.splice(i + 1, 0, node);
        this.sel = i + 1;
        this.after();
      });

      // правый клик по узлу — удалить
      cv.addEventListener("contextmenu", (e) => {
        const p = local(e);
        let best = -1, bd = HIT_NODE;
        this.pf.nodes.forEach((n, i) => {
          const ns = this.toScreen(n);
          const d = Math.hypot(ns.x - p.x, ns.y - p.y);
          if (d < bd) { bd = d; best = i; }
        });
        if (best < 0) return;
        e.preventDefault();
        this.removeNode(best);
      });

      // клавиатура
      document.addEventListener("keydown", (e) => {
        if (!this.isActive()) return;
        const tag = (e.target && e.target.tagName) || "";
        if (tag === "INPUT" || tag === "TEXTAREA") return;

        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
          e.preventDefault();
          if (e.shiftKey) this.redo(); else this.undo();
          return;
        }
        if (e.key === "Delete" || e.key === "Backspace") {
          if (this.sel >= 0) { e.preventDefault(); this.removeNode(this.sel); }
          return;
        }
        if (e.key === "Escape") { this.sel = -1; this.after(); return; }
        if (e.key.startsWith("Arrow") && this.sel >= 0) {
          e.preventDefault();
          const d = e.shiftKey ? 10 : 1;
          const n = this.pf.nodes[this.sel];
          const mirror = this.snaps.sym && this.pf.symmetric ? PF.mirrorIndex(this.pf, this.sel) : -1;
          this.push();
          if (e.key === "ArrowLeft") n.x -= d;
          if (e.key === "ArrowRight") n.x += d;
          if (e.key === "ArrowUp") n.y += d;
          if (e.key === "ArrowDown") n.y -= d;
          if (this.snaps.sym && this.pf.symmetric) {
            const j = mirror;
            if (j >= 0 && j !== this.sel) {
              const m = this.pf.nodes[j];
              m.x = n.x; m.y = -n.y;
            }
          }
          this.after();
        }
      });

      // кнопки
      const $ = (id) => document.getElementById(id);
      $("draw-undo").addEventListener("click", () => this.undo());
      $("draw-redo").addEventListener("click", () => this.redo());
      $("draw-view-toggle").addEventListener("click", () => {
        if (!this.pf.symmetric) return;
        this.viewMode = this.viewMode === "half" ? "full" : "half";
        if (this.viewMode === "half" && this.pf.nodes[this.sel]?.y < 0) this.sel = -1;
        this.after();
      });
      $("draw-mobile-preview").addEventListener("click", () => {
        const screen = $("scr-draw");
        const showing = screen.classList.toggle("preview-mode");
        $("draw-mobile-preview").textContent = showing ? "Контур" : "3D";
        $("draw-mobile-preview").setAttribute("aria-pressed", String(showing));
        requestAnimationFrame(() => { if (showing) this.preview(); else this.paint(); });
      });
      $("draw-reset").addEventListener("click", () => {
        this.push();
        this.pf = this.trapezoid();
        this.sel = -1;
        this.after();
      });
      $("draw-apply").addEventListener("click",async()=>{if(await this.apply())W().go("builder");});
      $("draw-flight").addEventListener("click",async()=>{if(await this.apply())W().go("uch-dere");});

      $("draw-mode").addEventListener("click", (e) => {
        const b = e.target.closest("[data-mode]");
        if (!b) return;
        this.mode = b.dataset.mode;
        if (this.mode === "free") this.viewMode = "full";
        this.after();
        document.querySelectorAll("#draw-mode [data-mode]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        const hint = document.getElementById("draw-hint");
        if (hint) {
          hint.textContent = this.mode === "free"
            ? "Обведите крыло от руки — контур упростится до узлов и его можно будет править."
            : "Тяните узел — форма пересчитывается. Отменить и Повторить — сверху; удаление — в строке точки.";
        }
      });

      $("draw-nodetype").addEventListener("click", (e) => {
        const b = e.target.closest("[data-type]");
        if (!b || this.sel < 0) return;
        this.push();
        const n = this.pf.nodes[this.sel];
        n.type = b.dataset.type;
        if (n.type !== "corner" && !n.in.x && !n.in.y && !n.out.x && !n.out.y) {
          // у прямого узла ручек нет — заводим их вдоль хорды
          const nx = this.pf.nodes[(this.sel + 1) % this.pf.nodes.length];
          const pv = this.pf.nodes[(this.sel + this.pf.nodes.length - 1) % this.pf.nodes.length];
          const dir = { x: (nx.x - pv.x) / 2, y: (nx.y - pv.y) / 2 };
          const l = Math.hypot(dir.x, dir.y) || 1;
          n.out = { x: (dir.x / l) * 24, y: (dir.y / l) * 24 };
          n.in = { x: (-dir.x / l) * 24, y: (-dir.y / l) * 24 };
        }
        PF.normalizeHandles(n, "out");
        this.after();
      });

      $("draw-snaps").addEventListener("change", (e) => {
        const key = e.target.dataset.snap;
        if (!key) return;
        this.snaps[key] = e.target.checked;
        if (key === "sym") {
          this.pf.symmetric = e.target.checked;
          if (!e.target.checked) this.viewMode = "full";
        }
        this.after();
      });

      $("draw-points").addEventListener("input", (e) => {
        const inp = e.target.closest("input[data-axis]");
        if (!inp) return;
        const row = inp.closest(".pr");
        const i = Number(row.dataset.i);
        const axis = inp.dataset.axis;
        const val = Number(inp.value);
        if (inp.value==="" || !Number.isFinite(val)) return;
        const n = this.pf.nodes[i];
        if (!n) return;
        n[axis] = val;
        if (this.snaps.sym && this.pf.symmetric) {
          const j = this.editingNode === i ? this.editingMirror : -1;
          if (j >= 0 && j !== i) {
            const m = this.pf.nodes[j];
            m.x = n.x;
            m.y = -n.y;
          }
        }
        this.paint();
        this.stats();
        this.updatePreview();
      });
      $("draw-points").addEventListener("change", () => this.after());
      $("draw-points").addEventListener("focusin", (e) => {
        const row = e.target.closest(".pr");
        if (!row) return;
        this.sel = Number(row.dataset.i);
        this.editingNode = this.sel;
        this.editingMirror = this.snaps.sym && this.pf.symmetric ? PF.mirrorIndex(this.pf, this.sel) : -1;
        this.push();
        this.paint();
      });

      window.addEventListener("resize", () => { if (this.isActive()) this.paint(); });
    },

    isActive() {
      const scr = document.getElementById("scr-draw");
      return !!scr && scr.classList.contains("on");
    },

    hitSegment(p) {
      // ближайшая точка на контуре: перебираем сегменты и параметр
      const nodes = this.pf.nodes;
      let best = null;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        const b = nodes[(i + 1) % nodes.length];
        const p0 = { x: a.x, y: a.y }, c1 = PF.nodeOut(a), c2 = PF.nodeIn(b), p1 = { x: b.x, y: b.y };
        for (let s = 1; s < 24; s++) {
          const t = s / 24;
          const q = PF.cubic(p0, c1, c2, p1, t);
          const qs = this.toScreen(q);
          const d = Math.hypot(qs.x - p.x, qs.y - p.y);
          if (!best || d < best.d) best = { i: i, t: t, d: d };
        }
      }
      return best && best.d < 14 ? best : null;
    },

    removeNode(i) {
      if (this.pf.nodes.length <= 3) {
        return this.flash("Нужно минимум три узла — иначе у крыла не останется площади.", "warn");
      }
      this.push();
      this.pf.nodes.splice(i, 1);
      this.sel = Math.min(this.sel, this.pf.nodes.length - 1);
      this.after();
    },

    /* ---------------- свободная рука ---------------- */
    applyFreehand() {
      const raw = this.freePts.slice();
      this.freePts = [];
      if (raw.length < 8) { this.freehand = false; this.after(); return; }

      // упрощение Дугласа—Пекера: оставляем только то, что задаёт форму
      const simp = simplify(raw, 5);
      // штрих почти всегда возвращается к началу: точка замыкания дала бы
      // нулевой сегмент, а он читается как самопересечение
      while (simp.length > 3) {
        const a = simp[0], b = simp[simp.length - 1];
        if (Math.hypot(a.x - b.x, a.y - b.y) > 6) break;
        simp.pop();
      }
      if (simp.length < 3) { this.flash("Слишком короткий штрих — обведите крыло целиком.", "warn"); this.paint(); return; }

      const nodes = simp.map((p, i) => {
        const nx = simp[(i + 1) % simp.length];
        const pv = simp[(i + simp.length - 1) % simp.length];
        const dir = { x: (nx.x - pv.x) / 2, y: (nx.y - pv.y) / 2 };
        const l = Math.hypot(dir.x, dir.y) || 1;
        // длина ручки — треть короткого участка: постоянные 18 мм на частых
        // точках ложились петлёй и контур пересекал сам себя
        const near = Math.min(
          Math.hypot(nx.x - p.x, nx.y - p.y),
          Math.hypot(p.x - pv.x, p.y - pv.y)
        );
        const len = Math.max(2, Math.min(30, near / 3));
        return PF.makeNode(p.x, p.y, "smooth",
          (-dir.x / l) * len, (-dir.y / l) * len,
          (dir.x / l) * len, (dir.y / l) * len);
      });
      this.pf.nodes = nodes;
      this.sel = -1;
      this.after();
    },

    /* ---------------- применение ---------------- */
    async apply() {
      if(this.applying)return false;
      const v = PF.validate(this.pf);
      if (!v.ok) {
        this.flash(v.errors.map((e) => e.text).join(" "), "bad");
        const apply = document.getElementById("draw-apply");
        if (apply) apply.disabled = true;
        return false;
      }
      const model=this.candidate();
      if(model===S().model)return true;
      const ticket=this.applying={};
      const button=document.getElementById("draw-apply");
      button.disabled=true;
      this.flash("Перестраиваем зависимые детали…","warn");
      try{
        if(!await W().applyAssembly(S().model,model)||this.applying!==ticket)return false;
        this.sourceModel=S().model;
        this.appliedSignature=JSON.stringify(this.pf);
        this.draftModel=null;
        this.flash("Форма и зависимые детали сохранены.","ok");
        W().toast("Форма крыла обновлена во всём проекте");
        return true;
      }catch(error){
        if(this.applying===ticket)this.flash(error.message,"bad");
        return false;
      }finally{
        if(this.applying===ticket){this.applying=null;button.disabled=false;}
      }
    },

    init() {
      // на повторный вход не перетираем несохранённую работу: контур живёт
      // в редакторе, пока его не применили или не сбросили
      if (!this.pf) this.load();
      this.initialized = true;
      this.wire();
      const sym = document.getElementById("draw-snaps");
      if (sym) {
        const box = sym.querySelector('[data-snap="sym"]');
        if (box) box.checked = this.snaps.sym;
      }
      this.after();
    }
  };

  /* Упрощение ломаной: убираем точки, которые не меняют форму заметно. */
  // Дуглас—Пекер: точку выбрасываем, только если она ближе eps к хорде
  // между удержанными соседями, иначе округлый штрих превращался в пилу
  function simplify(pts, eps) {
    if (pts.length < 3) return pts.slice();
    const keep = new Array(pts.length).fill(false);
    keep[0] = keep[pts.length - 1] = true;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const span = stack.pop();
      const a = span[0], b = span[1];
      let far = -1, fd = eps;
      for (let i = a + 1; i < b; i++) {
        const d = distToSegment(pts[i], pts[a], pts[b]);
        if (d > fd) { fd = d; far = i; }
      }
      if (far > 0) {
        keep[far] = true;
        stack.push([a, far], [far, b]);
      }
    }
    return pts.filter((p, i) => keep[i]);
  }

  function distToSegment(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const L = dx * dx + dy * dy;
    if (L < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
    let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / L;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }

  VZ.tools.initDraw = () => Draw.init();
  VZ.draw = Draw;

})(typeof globalThis !== "undefined" ? globalThis : this);
