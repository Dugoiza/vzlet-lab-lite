/* ============================================================
   ВЗЛЁТ LAB · ЧЕРТЁЖ — настоящий векторный SVG (ГОСТ 2.301 / 2.302 / 2.305 / 2.307)
   ------------------------------------------------------------
   Лист A3, альбомная, 420×297 мм, рамка поля чертежа 20 мм
   слева (подшивка) и по 5 мм с остальных сторон.
   Масштаб выбирается из стандартного ряда ГОСТ 2.302.
   Все виды строятся из одной модели в ОДНОЙ системе координат
   листа, с запасом под размерные линии, разрез, спецификацию
   и основную надпись.

   Компоновка (первый угол, ГОСТ 2.305 — вид сверху над видом
   спереди, вид сбоку справа):
     ┌───────────────────────────┬──────────┐
     │  ВИД СВЕРХУ               │  СБОКУ   │
     │                           ├──────────┤
     │                           │  А–А     │
     ├───────────────────────────┼──────────┤
     │  ВИД СПЕРЕДИ              │  специф. │
     │  [100 мм контроль]        │  штамп   │
     └───────────────────────────┴──────────┘

   Экспорт — тот же SVG, что на экране: это вектор, а не растр.
   ============================================================ */
(function (root) {
  "use strict";
  const VZ = root.VZ;
  const C = VZ.core;
  const { F } = C;
  const S = () => VZ.ui.State;

  const SW = 420, SH = 297; // лист A3, мм
  const GOST_SCALES = [1, 2, 2.5, 4, 5, 10, 15, 20, 25, 40, 50];

  const PALETTE_COLOR = {
    mono: false,
    ink: "#17212B",
    line: "#3C4B59",
    dim: "#475869",
    axis: "#8A99A8",
    rule: "#B8C4D0",
    blue: "#195DD8",
    orange: "#9A430D",
    wingFill: "#EAF0FA",
    upperFill: "#F7F9FC",
    fuseFill: "#D7DFEA",
    tailFill: "#EDF2F9",
    headerFill: "#17212B",
    headerText: "#FFFFFF",
    specHeadFill: "#F2F5F8"
  };

  const PALETTE_MONO = {
    mono: true,
    ink: "#000000",
    line: "#1A1A1A",
    dim: "#262626",
    axis: "#555555",
    rule: "#777777",
    blue: "#000000",
    orange: "#000000",
    wingFill: "#FFFFFF",
    upperFill: "#FFFFFF",
    fuseFill: "#EFEFEF",
    tailFill: "#FAFAFA",
    headerFill: "#FFFFFF",
    headerText: "#000000",
    specHeadFill: "#F2F2F2"
  };

  function getPalette(monochrome) {
    return monochrome ? PALETTE_MONO : PALETTE_COLOR;
  }

  function pickGostScale(minScale) {
    return GOST_SCALES.find((s) => s >= minScale) || Math.ceil(minScale / 10) * 10;
  }

  function partLabelsMap(model, upper) {
    const base = {
      wing: upper ? "Нижнее крыло" : "Крыло",
      upperWing: "Верхнее крыло",
      interplaneStruts: "Межкрыльевые стойки",
      fuse: "Фюзеляж",
      tail: "Оперение",
      prop: "Силовая установка",
      ballast: "Балласт",
      gear: "Шасси",
      attachment: "Импортированная деталь",
      "prop-battery-estimate": "Оценка батареи"
    };
    const parts = new Map((model.parts || []).map((part) => ["custom-" + part.id, part]));
    const motor = model.prop?.passportId ? VZ.drivePassports?.get(model.prop.passportId) : null;
    return { base, parts, motor };
  }

  function partDisplayName(term, model, ctx) {
    const part = ctx.parts.get(term.id);
    if (part?.name) return part.name;
    if (term.id === "prop" && ctx.motor) return VZ.drivePassports.label(ctx.motor);
    return ctx.base[term.id] || term.id;
  }

  function exportMassList() {
    const model = S().model, mass = C.massProps(model);
    const ctx = partLabelsMap(model, false);
    const prefix = [model.name, VZ.workshopMeasurements.revisionKey(model)];
    const rows = [["Проект", "Редакция", "ID", "Деталь", "Паспорт", "Основание массы", "Масса, г", "ЦМ X, мм", "ЦМ Y, мм", "ЦМ Z, мм", "Источник"]];
    for (const term of mass.parts) {
      if (!term.m) continue;
      const part = ctx.parts.get(term.id);
      const equipment = part && (VZ.equipmentPassports?.get(part.catalogId) || VZ.gearRetainers?.profile(part.catalogId));
      const drive = term.id === "prop" && ctx.motor;
      const basis = equipment ? Math.abs(term.m - equipment.massG / 1000) < 1e-10 ? "Паспортная" : "Задана в сборке"
        : drive ? "Паспортная"
        : (part && part.mass !== null) || term.id === "ballast" || term.id === "attachment" ? "Задана в сборке"
        : "Расчётная";
      rows.push([
        ...prefix, term.id, partDisplayName(term, model, ctx),
        equipment?.sku ?? (drive ? ctx.motor.model : ""),
        basis, term.m * 1000, term.x * 1000, (term.y ?? 0) * 1000, (term.z ?? 0) * 1000,
        equipment?.source ?? (drive ? ctx.motor.source : "")
      ]);
    }
    rows.push([...prefix, "total", "Вся сборка", "", "Сумма", mass.total * 1000, mass.cgX * 1000, mass.cgY * 1000, mass.cgZ * 1000, ""]);
    const cell = (value) => typeof value === "number" ? String(value) : '"' + (/^[\t\r\n]|^\s*[=+@-]/.test(value) ? "'" : "") + String(value).replaceAll('"', '""') + '"';
    const csv = "\ufeff" + rows.map((row) => row.map(cell).join(";")).join("\r\n") + "\r\n";
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "vzlet-mass-" + prefix[1] + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function fitText(s, maxChars) {
    const chars = Array.from(String(s ?? ""));
    return chars.length > maxChars ? chars.slice(0, Math.max(1, maxChars - 1)).join("") + "…" : String(s ?? "");
  }
  function txt(x, y, s, size, anchor, color, weight) {
    return '<text x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" font-size="' + (size || 3) +
      '" font-family="JetBrains M, ui-monospace, monospace" fill="' + (color || "#3C4B59") +
      '" text-anchor="' + (anchor || "start") + '"' + (weight ? ' font-weight="' + weight + '"' : "") +
      ' dominant-baseline="middle">' + esc(s) + "</text>";
  }
  function line(x1, y1, x2, y2, w, color, dash) {
    return '<line x1="' + x1.toFixed(2) + '" y1="' + y1.toFixed(2) + '" x2="' + x2.toFixed(2) +
      '" y2="' + y2.toFixed(2) + '" stroke="' + (color || "#17212B") + '" stroke-width="' + (w || 0.35) + '"' +
      (dash ? ' stroke-dasharray="' + dash + '"' : "") + "/>";
  }
  function rect(x, y, w, h, fill, stroke, sw) {
    return '<rect x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + w.toFixed(2) +
      '" height="' + h.toFixed(2) + '" fill="' + (fill || "none") + '" stroke="' + (stroke || "none") +
      '" stroke-width="' + (sw || 0.35) + '"/>';
  }
  function poly(pts, fill, stroke, sw, dash) {
    const d = pts.map((p) => p[0].toFixed(2) + "," + p[1].toFixed(2)).join(" ");
    return '<polygon points="' + d + '" fill="' + (fill || "none") + '" stroke="' + (stroke || "#17212B") +
      '" stroke-width="' + (sw || 0.45) + '" stroke-linejoin="round"' +
      (dash ? ' stroke-dasharray="' + dash + '"' : "") + "/>";
  }

  function wingSideProfile(geometry, wing, X, Y, fill, stroke, dash) {
    const chord = geometry.rootTE.x - geometry.rootLE.x;
    const tilt = Math.sin(wing.incidence || 0) * chord;
    const thickness = Math.max(chord * 0.075, 0.002);
    const z = wing.mountZ || 0;
    return poly([
      [X(geometry.rootLE.x), Y(z + tilt * 0.25)],
      [X(geometry.rootTE.x), Y(z - tilt * 0.75)],
      [X(geometry.rootTE.x), Y(z - tilt * 0.75 - thickness)],
      [X(geometry.rootLE.x), Y(z + tilt * 0.25 - thickness)]
    ], fill, stroke, 0.45, dash);
  }

  function sectionProfiles(wing, g, side, stations) {
    const profile = VZ.render3d.spanProfile(wing.airfoil);
    return stations.flatMap((t) => {
      const s = C.spanSection(wing, g, side, t);
      if (!s) return [];
      const loop = profile.map(([f, height]) => C.spanPoint(s, f, s.chord * height));
      const heights = loop.map((p) => p.z);
      return [{ section: s, loop, high: Math.max(...heights), low: Math.min(...heights) }];
    });
  }

  function sideTipX(panel, fallback) {
    if (!panel?.outline?.length) return fallback;
    let bestY = -1, bestX = fallback;
    for (const p of panel.outline) {
      const ay = Math.abs(p.y);
      if (ay > bestY) { bestY = ay; bestX = p.x; }
    }
    return bestX;
  }

  /** Стрелка размерной линии ГОСТ 2.307: острие в (x,y), направление ang. */
  function arrowHead(x, y, ang, pal) {
    const L = 3.5, W = 0.85;
    const p1 = [x, y];
    const p2 = [x - L * Math.cos(ang) + W * Math.sin(ang), y - L * Math.sin(ang) - W * Math.cos(ang)];
    const p3 = [x - L * Math.cos(ang) - W * Math.sin(ang), y - L * Math.sin(ang) + W * Math.cos(ang)];
    return poly([p1, p2, p3], pal.dim, pal.dim, 0.1);
  }

  function dimLabelWidth(label, fontSize) {
    return Math.max(16, Array.from(String(label)).length * (fontSize * 0.64) + 5);
  }

  /** Горизонтальный размер ГОСТ 2.307 с динамической подложкой (длинный текст не обрезается). */
  function dimH(x1, x2, y, label, pal) {
    const lo = Math.min(x1, x2), hi = Math.max(x1, x2);
    const fs = 3.8;
    const labelW = dimLabelWidth(label, fs);
    let s = line(lo, y, hi, y, 0.28, pal.dim);
    if (hi - lo >= 8) {
      s += arrowHead(lo, y, Math.PI, pal) + arrowHead(hi, y, 0, pal);
    } else {
      s += line(lo - 5, y, hi + 5, y, 0.28, pal.dim);
      s += arrowHead(lo, y, 0, pal) + arrowHead(hi, y, Math.PI, pal);
    }
    const mx = (lo + hi) / 2;
    const textY = y - 2.6;
    s += rect(mx - labelW / 2, textY - 2.3, labelW, 4.6, "#FFFFFF", "none", 0);
    s += txt(mx, textY, label, fs, "middle", pal.ink, 500);
    return s;
  }

  /** Вертикальный размер ГОСТ 2.307 (подпись слева, повёрнута на -90°). */
  function dimV(y1, y2, x, label, pal) {
    const lo = Math.min(y1, y2), hi = Math.max(y1, y2);
    const fs = 3.8;
    const labelW = dimLabelWidth(label, fs);
    let s = line(x, lo, x, hi, 0.28, pal.dim);
    if (hi - lo >= 8) {
      s += arrowHead(x, lo, -Math.PI / 2, pal) + arrowHead(x, hi, Math.PI / 2, pal);
    } else {
      s += line(x, lo - 5, x, hi + 5, 0.28, pal.dim);
      s += arrowHead(x, lo, Math.PI / 2, pal) + arrowHead(x, hi, -Math.PI / 2, pal);
    }
    const my = (lo + hi) / 2;
    s += '<g transform="translate(' + (x - 2.6).toFixed(2) + "," + my.toFixed(2) + ') rotate(-90)">' +
      rect(-labelW / 2, -2.3, labelW, 4.6, "#FFFFFF", "none", 0) +
      txt(0, 0, label, fs, "middle", pal.ink, 500) + "</g>";
    return s;
  }

  /** Выносная линия с выходом за размерную линию на 2.5 мм (ГОСТ 2.307). */
  function extV(x, yObj, yDim, pal) {
    const dir = yDim >= yObj ? 1 : -1;
    return line(x, yObj + dir * 0.8, x, yDim + dir * 2.5, 0.22, pal.dim);
  }
  function extH(y, xObj, xDim, pal) {
    const dir = xDim >= xObj ? 1 : -1;
    return line(xObj + dir * 0.8, y, xDim + dir * 2.5, y, 0.22, pal.dim);
  }

  /** Знак центра масс + высококонтрастная подпись. */
  function cgMarker(x, y, label, pal, dxLabel, dyLabel) {
    const r = 2.0;
    const q1 = "M " + x.toFixed(2) + " " + y.toFixed(2) + " L " + (x + r).toFixed(2) + " " + y.toFixed(2) +
      " A " + r + " " + r + " 0 0 0 " + x.toFixed(2) + " " + (y - r).toFixed(2) + " Z";
    const q3 = "M " + x.toFixed(2) + " " + y.toFixed(2) + " L " + (x - r).toFixed(2) + " " + y.toFixed(2) +
      " A " + r + " " + r + " 0 0 0 " + x.toFixed(2) + " " + (y + r).toFixed(2) + " Z";
    let s = '<g data-cg-marker="true"><title>Центр масс</title>';
    s += line(x - 4.4, y, x + 4.4, y, 0.35, pal.orange);
    s += line(x, y - 4.4, x, y + 4.4, 0.35, pal.orange);
    s += '<circle cx="' + x.toFixed(2) + '" cy="' + y.toFixed(2) + '" r="' + r + '" fill="#FFFFFF" stroke="' + pal.orange + '" stroke-width="0.38"/>';
    s += '<path d="' + q1 + '" fill="' + pal.orange + '"/><path d="' + q3 + '" fill="' + pal.orange + '"/>';
    if (label) {
      const lx = x + (dxLabel ?? 5.2), ly = y + (dyLabel ?? -5.0);
      const anchor = (dxLabel ?? 5.2) >= 0 ? "start" : "end";
      const w = dimLabelWidth(label, 3.4);
      const rx = anchor === "start" ? lx - 1.2 : lx - w + 1.2;
      s += rect(rx, ly - 2.3, w, 4.6, "#FFFFFF", "none", 0);
      s += txt(lx, ly, label, 3.4, anchor, pal.orange, 700);
    }
    return s + "</g>";
  }

  /** Знак метода первого угла проецирования (ГОСТ 2.305 / ISO 128 Method E). */
  function projectionSymbol(cx, cy, pal) {
    const r = 1.4, R = 2.8;
    const coneLeftX = cx - 8.2, coneRightX = cx - 3.2;
    const circX = cx + 3.8;
    let s = '<g data-projection-symbol="gost-2.305"><title>Первый угол проецирования (ГОСТ 2.305)</title>';
    // Осевые линии
    s += line(coneLeftX - 1.8, cy, circX + R + 1.8, cy, 0.2, pal.dim, "3.5 0.9 0.7 0.9");
    s += line(circX, cy - R - 1.3, circX, cy + R + 1.3, 0.2, pal.dim, "3.5 0.9 0.7 0.9");
    // Усечённый конус (меньшее основание слева, большее справа)
    s += poly([
      [coneLeftX, cy - r],
      [coneRightX, cy - R],
      [coneRightX, cy + R],
      [coneLeftX, cy + r]
    ], "none", pal.ink, 0.38);
    // Концентрические окружности справа
    s += '<circle cx="' + circX.toFixed(2) + '" cy="' + cy.toFixed(2) + '" r="' + R + '" fill="none" stroke="' + pal.ink + '" stroke-width="0.38"/>';
    s += '<circle cx="' + circX.toFixed(2) + '" cy="' + cy.toFixed(2) + '" r="' + r + '" fill="none" stroke="' + pal.ink + '" stroke-width="0.38"/>';
    return s + "</g>";
  }

  /* ---------- зоны листа A3 (мм, от левого верхнего угла, ГОСТ 2.301) ---------- */
  const ZONE = {
    frame: { x: 20, y: 5, w: 395, h: 287 }, // 20 мм слева, по 5 мм с остальных сторон
    colX: 258,
    topFrontY: 208,
    top: { cx: 140, cy: 106 },
    side: { cx: 336.5, cy: 71 },
    front: { cx: 140, cy: 242 },
    cut: { x: 258, y: 134, w: 157, h: 64 },
    spec: { x: 258, y: 198, w: 157, h: 42 },
    block: { x: 258, y: 240, w: 157, h: 52 }
  };

  function viewHeader(x, y, title, pal) {
    return txt(x, y, title, 4.2, "start", pal.ink, 700) +
      line(x, y + 3.0, x + Array.from(title).length * 2.75, y + 3.0, 0.45, pal.ink);
  }

  function sectionPath(f, x, y, axis) {
    if (!f.sections) return null;
    const d = axis === "w" ? f.width : f.height;
    const edge = (p, sign) => x(p.t * f.length).toFixed(2) + " " + y(sign * p[axis] * d / 2).toFixed(2);
    return "M " + f.sections.map((p) => edge(p, 1)).join(" L ") + " L " + f.sections.slice().reverse().map((p) => edge(p, -1)).join(" L ") + " Z";
  }

  function attachmentView(part, x, y, axis, pal) {
    if (!part) return "";
    const fill = pal.mono ? "#EAEAEA" : "#eee3d8";
    const stroke = pal.mono ? pal.ink : "#ac7950";
    return part.faces.map((f) => poly(f.map((i) => { const p = part.vertices[i]; return [x(p.x + part.x), y(p[axis])]; }), fill, stroke, 0.16)).join("");
  }

  function customView(items, project, pal, label = false) {
    return items.map(({ part, mesh, number }) => {
      const pts = mesh.verts.map(project), edges = new Map(), surface = [];
      for (const f of mesh.faces) {
        const ring = f.v.map((i) => pts[i]);
        let area = 0;
        for (let j = 0; j < ring.length; j++) {
          const a = ring[j], b = ring[(j + 1) % ring.length];
          area += a[0] * b[1] - a[1] * b[0];
        }
        if (area <= 1e-8) continue;
        surface.push("M" + ring.map((p) => p.map((v) => v.toFixed(3)).join(" ")).join("L") + "Z");
        for (let j = 0; j < f.v.length; j++) {
          const a = f.v[j], b = f.v[(j + 1) % f.v.length], key = a < b ? a + "-" + b : b + "-" + a;
          if (edges.has(key)) edges.delete(key); else edges.set(key, [pts[a], pts[b]]);
        }
      }
      const outline = Array.from(edges.values(), (pair) => "M" + pair.map((p) => p.map((v) => v.toFixed(3)).join(" ")).join("L")).join("");
      const fill = pal.mono ? "#E4E4E4" : part.color;
      const mark = label && number ? txt(...project(part.position), "№" + number, 2.55, "middle", pal.ink, 700) : "";
      return '<g data-part-id="' + esc(part.id) + '" data-part-number="' + esc(number || "") + '"><title>' + esc(part.name) + '</title><path d="' + surface.join("") + '" fill="' + fill +
        '" fill-opacity=".78"/><path d="' + outline + '" fill="none" stroke="' + pal.ink + '" stroke-width=".3"/>' + mark + '</g>';
    }).join("");
  }

  const mm = (valueM) => C.U.mm(valueM);
  const stationLabel = (valueM) => F.d1(mm(valueM));

  function sheetRevision(model) {
    const revisions = VZ.workshopMeasurements;
    return VZ.fabrication?.revisionOf(model) || revisions?.revision(model)?.id || revisions?.revisionKey(model) || "";
  }

  function resolveCut(drawing, model, revisionId) {
    if (!VZ.sections?.prepareAssembly) return null;
    if (!revisionId || drawing.cutCache?.revisionId !== revisionId || drawing.cutCache.model !== model) {
      drawing.cutCache = { model, revisionId, prepared: VZ.sections.prepareAssembly(model) };
    }
    const prepared = drawing.cutCache.prepared;
    const selection = drawing.cutSelection;
    const choice = prepared.choices.find((item) => item.id === selection.partId);
    const missingPartId = choice ? null : selection.partId;
    const previous = selection.partId ? drawing.latestCut?.data.xM : selection.stationM;
    const { minXM, maxXM } = prepared;
    const data = VZ.sections.assemblyAtX(prepared, choice?.xM ?? previous ?? minXM + (maxXM - minXM) * 0.35);
    if (selection.partId && !choice) Object.assign(selection, { partId: null, stationM: data.xM });
    for (const part of data.parts) part.number = VZ.fabrication?.numberOf(model, part.id);
    return {
      data, choices: prepared.choices, selectedId: choice?.id ?? null, revisionId,
      missingPartId, limits: { minXM, maxXM }, physicalFuselage: C.hasFuselage(model)
    };
  }

  function cutMark(x, top, bottom, pal) {
    let mark = line(x, top, x, bottom, 0.24, pal.blue, "5 1 1 1");
    for (const [y, sign] of [[top, 1], [bottom, -1]]) {
      mark += line(x, y, x, y + 3 * sign, 0.65, pal.blue) + line(x + 6, y, x, y, 0.42, pal.blue) +
        poly([[x, y], [x + 2.4, y - 0.8], [x + 2.4, y + 0.8]], pal.blue, pal.blue, 0.1) +
        txt(x + 7.2, y, "А", 3.4, "start", pal.blue, 700);
    }
    return '<g data-cut-mark="A-A"><title>А–А · взгляд к носу</title>' + mark + "</g>";
  }

  function cutPanel(cut, pal) {
    const { data, revisionId } = cut;
    const bounds = data.bounds || { minY: 0, maxY: 0, minZ: 0, maxZ: 0 };
    const widthMm = mm(bounds.maxY - bounds.minY), heightMm = mm(bounds.maxZ - bounds.minZ);
    const fit = Math.min(68 / Math.max(widthMm, 0.01), 36 / Math.max(heightMm, 0.01));
    const ratios = [10, 5, 2.5, 2, 1, 0.5, 0.4, 0.25, 0.2, 0.1, 0.05, 0.02, 0.01];
    const ratio = ratios.find((value) => value <= fit) || 1 / Math.ceil(1 / fit);
    const scale = ratio >= 1 ? ratio + ":1" : "1:" + (1 / ratio);
    const cx = 300, cy = 169;
    const Y = (y) => cx + mm(y - (bounds.maxY + bounds.minY) / 2) * ratio;
    const Z = (z) => cy - mm(z - (bounds.maxZ + bounds.minZ) / 2) * ratio;
    const path = (points, closed) => points.length ? "M" + points.map(([y, z]) =>
      Y(y).toFixed(3) + " " + Z(z).toFixed(3)).join("L") + (closed ? "Z" : "") : "";
    const attr = 'data-assembly-cut="A-A" data-station-mm="' + mm(data.xM) + '" data-revision="' + esc(revisionId) + '"';
    const patternId = "cut-sheet-hatch";
    const c = ZONE.cut;
    const panel = [
      "<g " + attr + "><title>Поперечный разрез сборки А–А</title>",
      '<defs><pattern id="' + patternId + '" patternUnits="userSpaceOnUse" width="2.2" height="2.2"><path d="M-.5 .5L.5 -.5M0 2.2L2.2 0M1.7 2.7L2.7 1.7" fill="none" stroke="' + pal.line + '" stroke-width=".23"/></pattern></defs>',
      line(c.x, c.y, c.x + c.w, c.y, 0.45, pal.ink),
      txt(c.x + 2.5, c.y + 5.5, "А–А", 4.6, "start", pal.ink, 700),
      txt(c.x + 15.5, c.y + 5.5, "Разрез сборки", 3.2, "start", pal.ink, 600),
      txt(c.x + c.w - 2.5, c.y + 5.5, "М " + scale.replace(".", ","), 3.0, "end", pal.ink, 600),
      txt(c.x + 2.5, c.y + 11.2, "X = " + stationLabel(data.xM) + (cut.physicalFuselage ? " мм от носа" : " мм от начала координат"), 2.7, "start", pal.line),
      line(c.x, c.y + c.h - 6.5, c.x + c.w, c.y + c.h - 6.5, 0.22, pal.rule),
      txt(c.x + 2.5, c.y + c.h - 3.2, "Взгляд к носу · +Y вправо · +Z вверх", 2.6, "start", pal.line)
    ];
    if (data.hull.length) panel.push('<path data-cut-hull="" d="' + path(data.hull, true) + '" fill="none" stroke="' + pal.ink + '" stroke-width=".55"/>');
    data.parts.forEach((part, i) => {
      panel.push('<g data-cut-part-id="' + esc(part.id) + '" data-position="' + (part.number || i + 1) + '"><title>' + esc(part.name) + "</title>");
      for (const group of part.groups) {
        const loops = group.loops.map((points) => path(points, true)).join("");
        if (loops) {
          panel.push('<path d="' + loops + '" fill="white" fill-rule="evenodd"/>',
            '<path d="' + loops + '" fill="url(#' + patternId + ')" fill-rule="evenodd"/>');
        }
        const segments = group.segments.map((points) => path(points, false)).join("");
        if (segments) panel.push('<path d="' + segments + '" fill="none" stroke="' + pal.ink + '" stroke-width=".35"/>');
      }
      panel.push("</g>");
    });
    const positions = data.parts.map((part, i) => ({ part, number: part.number || i + 1 }));
    const shown = positions.slice(0, 5);
    const selected = positions.find((row) => row.part.id === cut.selectedId);
    if (selected && !shown.includes(selected)) shown[shown.length - 1] = selected;
    const ordered = shown.map(({ part, number }) => {
      const vertices = part.groups.flatMap((group) => [...group.loops, ...group.segments]).flat();
      const target = vertices.reduce((best, point) => !best || point[0] > best[0] ? point : best, null);
      return { part, number, target };
    }).sort((a, b) => (b.target?.[1] || 0) - (a.target?.[1] || 0));
    panel.push('<g data-cut-annotations="">');
    ordered.forEach(({ part, number, target }, i) => {
      const y = c.y + 18.5 + i * 6.8;
      if (target) panel.push(line(Y(target[0]), Z(target[1]), 342, y, 0.22, pal.line), line(342, y, 345, y, 0.22, pal.line));
      panel.push(txt(347, y, number, 2.9, "start", pal.blue, 700),
        txt(353, y, fitText(part.name, 26), 2.7, "start", pal.ink));
    });
    if (!ordered.length) panel.push(txt(346, cy, "Деталей в сечении нет", 2.8, "start", pal.line));
    if (data.parts.length > 5) panel.push(txt(347, c.y + c.h - 9.8, "Ещё " + (data.parts.length - 5) + " · см. CSV", 2.6, "start", pal.line));
    const svg = panel.join("") + "</g></g>";
    const previewW = Math.max(10, widthMm * ratio * 1.14);
    const previewH = Math.max(8, heightMm * ratio * 1.14);
    const viewBox = [cx - previewW / 2, cy - previewH / 2, previewW, previewH].join(" ");
    return {
      svg,
      previewSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + viewBox + '" role="img" aria-label="Разрез сборки А–А"><style>#dr-cut-preview [data-cut-annotations], #dr-cut-preview text, #dr-cut-preview line {display:none}</style>' +
        svg.replaceAll('id="cut-sheet-hatch"', 'id="cut-preview-hatch"').replaceAll("url(#cut-sheet-hatch)", "url(#cut-preview-hatch)") + "</svg>"
    };
  }

  /** Компактная таблица состава узлов (спецификация: позиция, узел, масса г). */
  function specTable(model, mp, upper, pal) {
    const sp = ZONE.spec;
    const ctx = partLabelsMap(model, !!upper);
    const number = id => VZ.fabrication?.numberOf(model, id);
    const wingNumbers = (geometry,prefix) => [["left","L"],["right","R"]].filter(([k]) => geometry[k]?.reach > 0)
      .map(([,suffix]) => number(prefix + suffix)).filter(Boolean).join("/");
    const active = mp.parts.filter((t) => t.m > 1e-7).map((t) => ({
      name: partDisplayName(t, model, ctx),
      massG: t.m * 1000,
      number: t.id === "wing" ? wingNumbers(C.wingGeometry(model),"wing") :
        t.id === "upperWing" ? wingNumbers(upper,"upperWing") :
        t.id === "tail" ? [number("htail"),number("vtail")].filter(Boolean).join("/") : number(t.id.replace(/^custom-/,""))
    }));
    const maxRows = 5;
    let rows = active;
    if (active.length > maxRows) {
      const rest = active.slice(maxRows - 1);
      const restMass = rest.reduce((sum, r) => sum + r.massG, 0);
      rows = [...active.slice(0, maxRows - 1), { name: "Прочие детали (" + rest.length + " шт.)", massG: restMass, number: "…" }];
    }
    const rowH = 5.0;
    const headH = 6.0;
    const totalY = sp.y + sp.h - 6.0;
    const col1 = sp.x + 12, col2 = sp.x + sp.w - 28;
    const out = ['<g data-spec-table="true"><title>Спецификация состава узлов</title>'];
    out.push(rect(sp.x, sp.y, sp.w, sp.h, "#FFFFFF", pal.ink, 0.45));
    out.push(rect(sp.x, sp.y, sp.w, headH, pal.specHeadFill, pal.ink, 0.35));
    out.push(txt(sp.x + 6, sp.y + headH / 2, "Поз.", 2.6, "middle", pal.ink, 700));
    out.push(txt(col1 + 2.5, sp.y + headH / 2, "Состав узлов (спецификация)", 2.6, "start", pal.ink, 700));
    out.push(txt(sp.x + sp.w - 2.5, sp.y + headH / 2, "Масса, г", 2.6, "end", pal.ink, 700));
    rows.forEach((row, idx) => {
      const y = sp.y + headH + idx * rowH;
      const midY = y + rowH / 2;
      out.push(line(sp.x, y + rowH, sp.x + sp.w, y + rowH, 0.2, pal.rule));
      out.push(txt(sp.x + 6, midY, row.number || String(idx + 1), 2.6, "middle", pal.dim, 600));
      out.push(txt(col1 + 2.5, midY, fitText(row.name, 42), 2.6, "start", pal.ink));
      out.push(txt(sp.x + sp.w - 2.5, midY, F.d1(row.massG), 2.6, "end", pal.ink, 500));
    });
    // Итоговая строка
    out.push(rect(sp.x, totalY, sp.w, 6.0, pal.specHeadFill, "none", 0));
    out.push(line(sp.x, totalY, sp.x + sp.w, totalY, 0.3, pal.ink));
    out.push(txt(col1 + 2.5, totalY + 3.0, "Итого масса сборки", 2.6, "start", pal.ink, 700));
    out.push(txt(sp.x + sp.w - 2.5, totalY + 3.0, F.int(mp.total * 1000) + " г", 2.7, "end", pal.ink, 700));
    // Вертикальные разделители столбцов
    out.push(line(col1, sp.y, col1, totalY, 0.25, pal.ink));
    out.push(line(col2, sp.y, col2, sp.y + sp.h, 0.25, pal.ink));
    out.push("</g>");
    return out.join("");
  }

  /** Основная надпись (штамп) ГОСТ-компоновки с указанием единиц, масштаба и проекции. */
  function titleBlock(m, g, upper, mp, scale, revisionId, pal, assemblySize) {
    const b = ZONE.block;
    const physicalFuselage = C.hasFuselage(m);
    const L = physicalFuselage ? m.fuselage.length : assemblySize.x;
    const left = g.left?.reach || 0, right = g.right?.reach || 0;
    const upperLeft = upper?.left?.reach || 0, upperRight = upper?.right?.reach || 0;
    const spanStr = upper
      ? "Н " + F.mm(left + right) + " / В " + F.mm(upperLeft + upperRight) + " мм"
      : F.mm(left + right) + " мм";
    const totalArea = (g.installedArea || 0) + (upper?.installedArea || 0);
    const customOnly = !physicalFuselage && totalArea === 0;
    const areaStr = F.d3(totalArea) + " м²" + (upper ? " · 2 кр." : " · λ=" + F.d1(g.installedAr || 0));
    const lowerFoil = C.effectiveAirfoil(m.wing).name;
    const upperFoil = upper ? C.effectiveAirfoil(m.upperWing).name : null;
    const foilStr = upperFoil && upperFoil !== lowerFoil ? lowerFoil + " / " + upperFoil : lowerFoil;
    const scaleStr = "1:" + String(scale).replace(".", ",");

    const r1 = b.y + 9;
    const r2 = b.y + 19;
    const r3 = b.y + 29;
    const r4 = b.y + 39;
    const r5 = b.y + b.h;

    const out = ['<g data-title-block="true">'];
    out.push(rect(b.x, b.y, b.w, b.h, "#FFFFFF", pal.ink, 0.6));
    out.push(rect(b.x, b.y, b.w, 9, pal.headerFill, pal.ink, 0.45));
    out.push(txt(b.x + 3, b.y + 4.5, "ВЗЛЁТ LAB · ЧЕРТЁЖ", 3.3, "start", pal.headerText, 700));
    if (revisionId) out.push(txt(b.x + b.w - 3, b.y + 4.5, "Ред. " + revisionId.slice(0, 8), 2.6, "end", pal.headerText, 600));

    // Горизонтальные разделители строк
    for (const ry of [r1, r2, r3, r4]) out.push(line(b.x, ry, b.x + b.w, ry, 0.25, pal.ink));

    // Строка 2: Изделие | Формат / Ед.
    const s2x = b.x + 112;
    out.push(line(s2x, r1, s2x, r2, 0.25, pal.ink));
    out.push(txt(b.x + 3, r1 + 2.6, "Изделие / проект", 2.2, "start", pal.dim));
    out.push(txt(b.x + 3, r1 + 6.7, fitText(m.name, 34), 3.3, "start", pal.ink, 700));
    out.push(txt(s2x + 3, r1 + 2.6, "Формат · Ед.", 2.2, "start", pal.dim));
    out.push(txt(s2x + 3, r1 + 6.7, "A3 · мм", 3.0, "start", pal.ink, 700));

    // Строка 3: Размах | Площадь | Профиль
    const s3x1 = b.x + 50, s3x2 = b.x + 99;
    out.push(line(s3x1, r2, s3x1, r4, 0.25, pal.ink));
    out.push(line(s3x2, r2, s3x2, r4, 0.25, pal.ink));
    out.push(txt(b.x + 3, r2 + 2.6, customOnly ? "Габарит Y" : upper ? "Размах Н / В" : "Размах крыла", 2.2, "start", pal.dim));
    out.push(txt(b.x + 3, r2 + 6.7, customOnly ? F.mm(assemblySize.y) + " мм" : fitText(spanStr, 22), 2.7, "start", pal.ink, 600));
    out.push(txt(s3x1 + 3, r2 + 2.6, "Площадь", 2.2, "start", pal.dim));
    out.push(txt(s3x1 + 3, r2 + 6.7, customOnly ? "—" : fitText(areaStr, 20), 2.7, "start", pal.ink, 600));
    out.push(txt(s3x2 + 3, r2 + 2.6, "Профиль", 2.2, "start", pal.dim));
    out.push(txt(s3x2 + 3, r2 + 6.7, customOnly ? "—" : fitText(foilStr, 26), 2.6, "start", pal.ink, 600));

    // Строка 4: Масса | ЦМ от носа | Длина фюзеляжа
    out.push(txt(b.x + 3, r3 + 2.6, "Масса сборки", 2.2, "start", pal.dim));
    out.push(txt(b.x + 3, r3 + 6.7, F.int(mp.total * 1000) + " г", 2.8, "start", pal.ink, 600));
    out.push(txt(s3x1 + 3, r3 + 2.6, physicalFuselage ? "ЦМ от носа" : "ЦМ от начала X", 2.2, "start", pal.dim));
    out.push(txt(s3x1 + 3, r3 + 6.7, mp.total > 0 ? F.mm(mp.cgX) + " мм" : "—", 2.8, "start", pal.ink, 600));
    out.push(txt(s3x2 + 3, r3 + 2.6, physicalFuselage ? "Длина корпуса" : "Габарит X", 2.2, "start", pal.dim));
    out.push(txt(s3x2 + 3, r3 + 6.7, F.mm(L) + " мм", 2.8, "start", pal.ink, 600));

    // Строка 5: Масштаб | Размеры / ГОСТ | Проекция (1-й угол + знак ГОСТ 2.305)
    const s5x1 = b.x + 42, s5x2 = b.x + 92;
    out.push(line(s5x1, r4, s5x1, r5, 0.25, pal.ink));
    out.push(line(s5x2, r4, s5x2, r5, 0.25, pal.ink));
    out.push(txt(b.x + 3, r4 + 2.8, "Масштаб", 2.2, "start", pal.dim));
    out.push(txt(b.x + 3, r4 + 7.8, scaleStr, 3.6, "start", pal.ink, 700));
    out.push(txt(s5x1 + 3, r4 + 2.8, "Размеры · Стандарт", 2.2, "start", pal.dim));
    out.push(txt(s5x1 + 3, r4 + 7.8, "мм · ГОСТ 2.302", 2.7, "start", pal.ink, 600));
    out.push(txt(s5x2 + 3, r4 + 2.4, "1-й угол · ГОСТ 2.305", 2.1, "start", pal.dim));
    out.push(projectionSymbol(s5x2 + 34, r4 + 7.6, pal));
    out.push("</g>");
    return out.join("");
  }

  // A tile is emitted only when a cut segment crosses its working rectangle.
  // Its extra 4 mm on either side carries the seam and registration marks.
  function touchesTile(contour, x, y, w, h) {
    const last = [x + w, y + h], first = [x, y];
    return contour.some((a, i) => {
      const b = contour[(i + 1) % contour.length];
      let enter = 0, leave = 1;
      for (const axis of [0, 1]) {
        const delta = b[axis] - a[axis];
        if (Math.abs(delta) < 1e-9) {
          if (a[axis] < first[axis] || a[axis] > last[axis]) return false;
          continue;
        }
        const t0 = (first[axis] - a[axis]) / delta;
        const t1 = (last[axis] - a[axis]) / delta;
        enter = Math.max(enter, Math.min(t0, t1));
        leave = Math.min(leave, Math.max(t0, t1));
      }
      return leave - enter > 1e-8;
    });
  }

  function buildCutPages(contours, title, revisionId) {
    if (!contours.length) throw Error("В проекте нет подготовленных контуров раскроя.");
    const points = contours.flatMap(item => item.points);
    const minX = Math.min(...points.map(point => point[0]));
    const minY = Math.min(...points.map(point => point[1]));
    const width = Math.max(...points.map(point => point[0])) - minX;
    const height = Math.max(...points.map(point => point[1])) - minY;
    const tw = 184, th = 240, pad = 4;
    const cols = Math.max(1, Math.ceil(width / tw)), rows = Math.max(1, Math.ceil(height / th));
    const tiles = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = minX + col * tw, y = minY + row * th;
        const visible = contours.filter(item => touchesTile(item.points, x, y, tw, th));
        if (visible.length) tiles.push({ x, y, row, col, visible });
      }
    }

    const rulerSvg =
      '<svg class="pattern-ruler" xmlns="http://www.w3.org/2000/svg" width="116mm" height="10mm" viewBox="0 0 116 10" role="img" aria-label="Контрольный отрезок 100 мм">' +
      '<line x1="6" y1="4.5" x2="106" y2="4.5" stroke="#111" stroke-width="0.45"/>' +
      Array.from({ length: 11 }, (_, i) => {
        const tx = 6 + i * 10, h = i % 5 === 0 ? 2.8 : 1.5;
        return '<line x1="' + tx + '" y1="' + (4.5 - h) + '" x2="' + tx + '" y2="4.5" stroke="#111" stroke-width="0.35"/>';
      }).join("") +
      '<text x="6" y="8.6" font-size="2.7" font-family="monospace" text-anchor="middle" fill="#111">0</text>' +
      '<text x="56" y="8.6" font-size="2.7" font-family="monospace" text-anchor="middle" fill="#111">50</text>' +
      '<text x="106" y="8.6" font-size="2.7" font-family="monospace" text-anchor="middle" fill="#111">100 мм</text></svg>';

    const pages = tiles.map(({ x, y, row, col, visible }, i) => {
      const coord = "Р" + (row + 1) + "-Л" + (col + 1);
      const corners = [[x, y], [x + tw, y], [x, y + th], [x + tw, y + th]];
      const marks = corners.map(([cx, cy]) =>
        '<g data-alignment-mark="corner" stroke="#111" stroke-width="0.35">' +
        '<line x1="' + (cx - 3.5) + '" y1="' + cy + '" x2="' + (cx + 3.5) + '" y2="' + cy + '"/>' +
        '<line x1="' + cx + '" y1="' + (cy - 3.5) + '" x2="' + cx + '" y2="' + (cy + 3.5) + '"/>' +
        '<circle cx="' + cx + '" cy="' + cy + '" r="1.5" fill="none"/></g>'
      ).join("");
      // Include neighbouring geometry inside the overlap, even when its
      // centreline belongs to the next tile.
      const cuts = contours.filter(item => touchesTile(item.points, x - pad, y - pad, tw + pad * 2, th + pad * 2))
        .map(item => '<polygon data-cut-id="' + esc(item.id) + '" data-part-number="' + esc(item.number) + '" points="' +
          item.points.map(point => point.map(value => Number(value.toFixed(6))).join(",")).join(" ") +
          '" fill="none" stroke="#111" stroke-width="0.25"><title>' + esc(item.name) + '</title></polygon>').join("");
      const tileSvg = '<svg class="pattern-tile" width="' + (tw + pad * 2) + 'mm" height="' + (th + pad * 2) +
        'mm" viewBox="' + [x - pad, y - pad, tw + pad * 2, th + pad * 2].join(" ") + '">' +
        '<rect x="' + x + '" y="' + y + '" width="' + tw + '" height="' + th +
        '" fill="none" stroke="#888" stroke-width="0.25" stroke-dasharray="3 1.5"/>' + marks + cuts + "</svg>";
      return '<section data-grid-row="' + (row + 1) + '" data-grid-column="' + (col + 1) +
        '" data-revision="' + esc(revisionId || "") + '"><header><strong>' +
        esc(title.length > 80 ? title.slice(0, 77) + "…" : title) + ' · 1:1</strong><span>' + coord +
        " · лист " + (i + 1) + "/" + tiles.length + " · " + esc(visible.map(item => "№" + item.number).join(", ")) +
        (revisionId ? " · ред. " + esc(revisionId.slice(0, 8)) : "") + "</span></header>" + tileSvg +
        "<footer>Печать 100% · нахлёст 8 мм · совместите кресты в соседних рядах и столбцах" + rulerSvg + "</footer></section>";
    });

    const html = '<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>' + esc(title) +
      '</title><style>@page{size:A4 portrait;margin:8mm}*{box-sizing:border-box}body{margin:0;font:9pt sans-serif;color:#111}' +
      'section{break-after:page}section:last-child{break-after:auto}header{height:12mm;display:flex;flex-direction:column;gap:.4mm;overflow-wrap:anywhere}' +
      'svg{display:block}.pattern-tile{overflow:hidden}footer{font-size:8pt;margin-top:1mm}</style></head><body>' +
      pages.join("") + "</body></html>";
    return { pages, html, cols, rows, width, height, tiles };
  }

  function buildPatternPages(model) {
    const sheet = VZ.makerDrawing.sheet(model, { mode: "blank" });
    const contours = sheet.panels.map(panel => ({
      id: panel.id,
      number: VZ.fabrication?.numberOf(model, panel.id) || ({wingL:"02",wingR:"03",upperWingL:"04",upperWingR:"05"})[panel.id],
      name: panel.layer,
      points: panel.contour.map(([x, y]) => [x, -y])
    }));
    return buildCutPages(contours, model.name + " · контуры крыла", sheetRevision(model));
  }


  const Drawing = {
    view: "all",
    monochrome: false,
    cutSelection: { partId: null, stationM: null },
    latestCut: null,

    init() {
      this.wire();
      this.paint();
    },

    wire() {
      VZ.drawingCutUI?.wire(this);
      const overview = document.getElementById("dr-overview-print");
      if (overview && !overview.dataset.w) {
        overview.dataset.w = "1";
        overview.addEventListener("click", () => this.printOverview());
        document.getElementById("dr-sheet-format")?.addEventListener("change", () => this.paint());
        document.getElementById("dr-overview-hardware")?.addEventListener("change", () => this.paint());
      }
      VZ.openVspExchange?.wire();
      VZ.tiglExchange?.wire();
      const seg = document.getElementById("dr-view");
      if (seg && !seg.dataset.w) {
        seg.dataset.w = "1";
        seg.addEventListener("click", (e) => {
          const b = e.target.closest("[data-dv]");
          if (!b) return;
          seg.querySelectorAll("[data-dv]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
          this.view = b.dataset.dv;
          this.paint();
        });
      }
      const exp = document.getElementById("dr-export");
      if (exp && !exp.dataset.w) {
        exp.dataset.w = "1";
        exp.addEventListener("click", () => this.exportSVG());
      }
      if (exp && !document.getElementById("dr-mono")) {
        const monoBtn = document.createElement("button");
        monoBtn.type = "button";
        monoBtn.className = "btn btn-ghost btn-sm";
        monoBtn.id = "dr-mono";
        monoBtn.setAttribute("aria-pressed", String(!!this.monochrome));
        monoBtn.textContent = "Ч/Б для печати";
        monoBtn.addEventListener("click", () => {
          this.monochrome = !this.monochrome;
          monoBtn.setAttribute("aria-pressed", String(this.monochrome));
          this.paint();
        });
        exp.parentElement?.appendChild(monoBtn);
      }
      const project = document.getElementById("dr-project-download");
      if (project && !project.dataset.w) {
        project.dataset.w = "1";
        project.addEventListener("click", () => VZ.ui.exportProject());
      }
      const massBtn = document.getElementById("dr-mass-list");
      if (massBtn) massBtn.onclick = exportMassList;
      const pr = document.getElementById("dr-print");
      if (pr && !pr.dataset.w) {
        pr.dataset.w = "1";
        pr.addEventListener("click", () => this.printOverview("A3"));
      }
      const section = document.getElementById("dr-section-sheet");
      if (section && !section.dataset.w) {
        section.dataset.w = "1";
        section.addEventListener("click", () => this.print());
      }
    },

    /** Собирает SVG-строку листа A3. Чистая функция от модели и опций. */
    build(options = {}) {
      const monochrome = options.monochrome ?? this.monochrome;
      const pal = getPalette(monochrome);
      const m = S().model;
      const physicalFuselage = C.hasFuselage(m);
      const g = C.wingGeometry(m);
      const upper = m.upperWing?.installed && typeof C.upperWingGeometry === "function" ? C.upperWingGeometry(m) : null;
      const mp = C.massProps(m);
      const left = g.left?.reach || 0, right = g.right?.reach || 0;
      const upperLeft = upper?.left?.reach || 0, upperRight = upper?.right?.reach || 0;
      const half = Math.max(left, right, upperLeft, upperRight);
      const spanLabel = F.mm(left + right) + " мм";
      const upperSpanLabel = upper ? F.mm(upperLeft + upperRight) + " мм" : "";
      const L = m.fuselage.length;
      const custom = (m.parts?.length ? VZ.partGeometry.resolvedParts(m) : []).map((part) =>
        ({ part, number: VZ.fabrication?.numberOf(m, part.id), mesh: VZ.partGeometry.mesh(part) }));

      let minX = 0, maxX = L;
      let maxYExtent = half;
      let minZ = -m.fuselage.height / 2;
      let maxZ = Math.max(m.fuselage.height * 0.45 + (m.tail.installed ? m.tail.vHeight : 0), m.fuselage.height / 2);
      let yCenter = 0;
      if (!physicalFuselage) {
        const {c, size} = VZ.render3d.meshBounds(VZ.render3d.buildMesh(m, {lite:true}));
        minX = c.x - (size?.x || 0)/2;
        maxX = c.x + (size?.x || 0)/2;
        minZ = c.z - (size?.z || 0)/2;
        maxZ = c.z + (size?.z || 0)/2;
        yCenter = c.y;
        maxYExtent = (size?.y || 0)/2;
      }

      const spanViews = m.wing.spanSections ? ["left", "right"].map((side) => ({
        side,
        profiles: g[side].reach ? sectionProfiles(m.wing, g, side, C.spanStations(m.wing, g, side)) : []
      })) : null;

      if (spanViews) {
        for (const { profiles } of spanViews) {
          for (const p of profiles) {
            minZ = Math.min(minZ, p.low);
            maxZ = Math.max(maxZ, p.high);
            for (const v of p.loop) { minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); }
          }
        }
      } else if (g.installedArea > 0) {
        const slope = Math.tan(m.wing.dihedral || 0);
        const z0 = m.wing.mountZ || 0;
        for (const reach of [0, left, right]) {
          const z = z0 + reach * slope;
          minZ = Math.min(minZ, z - g.rootChord * 0.08);
          maxZ = Math.max(maxZ, z + g.rootChord * 0.08);
        }
        minX = Math.min(minX, g.rootLE.x, g.tipLE.x);
        maxX = Math.max(maxX, g.rootTE.x, g.tipTE.x);
      }

      if (upper?.installedArea > 0) {
        const uSlope = Math.tan(m.upperWing.dihedral || 0);
        const uz = m.upperWing.mountZ || 0;
        for (const reach of [0, upperLeft, upperRight]) {
          const z = uz + reach * uSlope;
          minZ = Math.min(minZ, z - upper.rootChord * 0.08);
          maxZ = Math.max(maxZ, z + upper.rootChord * 0.08);
        }
        minX = Math.min(minX, upper.rootLE.x, upper.tipLE.x);
        maxX = Math.max(maxX, upper.rootTE.x, upper.tipTE.x);
      }

      for (const { mesh } of custom) {
        for (const p of mesh.verts) {
          minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
          maxYExtent = Math.max(maxYExtent, Math.abs(p.y - yCenter));
          minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
        }
      }

      const xSpanM = Math.max(physicalFuselage ? L : 0, maxX - minX);
      const zSpanM = Math.max(0.02, maxZ - minZ);
      const frontBudgetH = upper ? 35 : 44;
      const sideBudgetH = 88;
      const minScale = Math.max(
        1,
        maxYExtent * 1000 / 90,
        xSpanM * 1000 / 136,
        zSpanM * 1000 / sideBudgetH,
        zSpanM * 1000 / frontBudgetH
      );
      const scale = pickGostScale(minScale);
      const K = 1000 / scale;

      const only = options.view ?? this.view;
      const revisionId = sheetRevision(m);
      const cut = resolveCut(this, m, revisionId);
      this.latestCut = cut;
      const sectionPanel = cut && cutPanel(cut, pal);
      if (cut) cut.previewSvg = sectionPanel.previewSvg;

      const out = [];
      out.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + SW + " " + SH +
        '" width="420mm" height="297mm" preserveAspectRatio="xMidYMid meet" role="img" data-drawing-revision="' + esc(revisionId) + '"' +
        (monochrome ? ' data-monochrome="true"' : "") +
        ' aria-label="Чертёж модели: вид сверху, сбоку и спереди с размерами">');
      out.push(rect(0, 0, SW, SH, "#FFFFFF", "none", 0));

      // --- Стандартная рамка поля чертежа ГОСТ 2.301 (20 мм слева, по 5 мм с остальных сторон) ---
      out.push('<rect data-gost-frame="2.301" x="' + ZONE.frame.x.toFixed(2) + '" y="' + ZONE.frame.y.toFixed(2) +
        '" width="' + ZONE.frame.w.toFixed(2) + '" height="' + ZONE.frame.h.toFixed(2) +
        '" fill="none" stroke="' + pal.ink + '" stroke-width="0.70"/>');

      // Разделители зон листа
      out.push(line(ZONE.colX, ZONE.frame.y, ZONE.colX, ZONE.frame.y + ZONE.frame.h, 0.3, pal.rule));
      out.push(line(ZONE.frame.x, ZONE.topFrontY, ZONE.colX, ZONE.topFrontY, 0.3, pal.rule));

      const xCenterOffset = ((minX + maxX) / 2) * K;

      /* ================= ВИД СВЕРХУ ================= */
      if (only === "all" || only === "top") {
        const cx = ZONE.top.cx, cy = ZONE.top.cy;
        const X = (x) => cx - xCenterOffset + x * K;
        const Y = (y) => cy + (y - yCenter) * K;

        const rootX = m.fuselage.wingStation + m.wing.xOffset;
        if (spanViews) {
          for (const { profiles } of spanViews) if (profiles.length) {
            const coord = (p, cmp) => [X(cmp(...p.loop.map((v) => v.x))), Y(p.section.y)];
            out.push(poly([...profiles.map((p) => coord(p, Math.min)), ...profiles.slice().reverse().map((p) => coord(p, Math.max))], pal.wingFill, pal.ink, 0.55));
          }
        } else if (g.installedArea > 0 && g.left?.scale === 1 && g.right?.scale === 1) {
          out.push('<path d="' + VZ.planform.svgPath(g.planform, (p) => ({ x: X(p.x / 1000 + rootX), y: Y(p.y / 1000) })) +
            '" fill="' + pal.wingFill + '" stroke="' + pal.ink + '" stroke-width="0.55" stroke-linejoin="round"/>');
        } else {
          for (const side of [g.left, g.right]) {
            if (side?.reach) out.push(poly(side.outline.map((p) => [X(p.x), Y(p.y * side.scale)]), pal.wingFill, pal.ink, 0.55));
          }
        }

        const fw = physicalFuselage ? Math.max(m.fuselage.width * K, 1.2) : 0;
        const nose = X(0), tail = X(L);
        const fPath = "M " + nose.toFixed(2) + " " + Y(0).toFixed(2) +
          " C " + (nose + (tail - nose) * 0.10).toFixed(2) + " " + (Y(0) - fw / 2).toFixed(2) +
          " " + (tail - (tail - nose) * 0.22).toFixed(2) + " " + (Y(0) - fw / 2).toFixed(2) +
          " " + tail.toFixed(2) + " " + Y(0).toFixed(2) +
          " C " + (tail - (tail - nose) * 0.22).toFixed(2) + " " + (Y(0) + fw / 2).toFixed(2) +
          " " + (nose + (tail - nose) * 0.10).toFixed(2) + " " + (Y(0) + fw / 2).toFixed(2) +
          " " + nose.toFixed(2) + " " + Y(0).toFixed(2) + " Z";
        if (physicalFuselage)
          out.push('<path d="' + (sectionPath(m.fuselage, X, Y, "w") || fPath) + '" fill="' + pal.fuseFill + '" stroke="' + pal.ink + '" stroke-width="0.55"/>');

        out.push(attachmentView(m.attachment, X, Y, "y", pal));

        if (m.tail.installed) {
          const tx = X(m.fuselage.tailStation);
          const ts = m.tail.hSpan / 2;
          out.push(poly([
            [tx, Y(0)],
            [X(L - m.tail.hChord), Y(ts)],
            [X(L), Y(ts * 0.84)],
            [X(L), Y(-ts * 0.84)],
            [X(L - m.tail.hChord), Y(-ts)]
          ], pal.tailFill, pal.ink, 0.45));
        }

        if (upper?.installedArea > 0) {
          const upperRootX = m.fuselage.wingStation + m.upperWing.xOffset;
          const uDash = pal.mono ? "5 2" : null;
          out.push('<g data-wing="upper" data-view="top"><title>Верхнее крыло, вид сверху</title>');
          if (upper.left?.scale === 1 && upper.right?.scale === 1) {
            out.push('<path d="' + VZ.planform.svgPath(upper.planform, (p) => ({ x: X(p.x / 1000 + upperRootX), y: Y(p.y / 1000) })) +
              '" fill="' + pal.upperFill + '" fill-opacity=".90" stroke="' + pal.blue + '" stroke-width="0.70" stroke-linejoin="round"' +
              (uDash ? ' stroke-dasharray="' + uDash + '"' : "") + "/>");
          } else {
            for (const side of [upper.left, upper.right]) {
              if (side?.reach) out.push(poly(side.outline.map((p) => [X(p.x), Y(p.y * side.scale)]), pal.upperFill, pal.blue, 0.70, uDash));
            }
          }
          out.push("</g>");
          out.push(txt(Math.min(205, X(upper.tipTE.x) + 4), Math.max(18, Y(-upperRight * 0.78)),
            "ВЕРХНЕЕ КРЫЛО", 2.9, "start", pal.blue, 700));
        }

        out.push(customView(custom, (p) => [X(p.x), Y(p.y)], pal, true));
        if (VZ.fabrication) {
          const mark = (id,x,y) => out.push(txt(X(x),Y(y),"№"+VZ.fabrication.numberOf(m,id),2.55,"middle",pal.ink,700));
          if (physicalFuselage) mark("fuse", L * .26, 0);
          for (const [prefix, geometry] of [["wing",g],["upperWing",upper]]) {
            if (!geometry) continue;
            for (const [side,suffix,sign] of [["left","L",-1],["right","R",1]]) {
              const panel = geometry[side];
              if (panel?.reach > 0) {
                const root = geometry.rootLE.x + geometry.rootChord * .52;
                const tip = geometry.tipLE.x + geometry.tipChord * .52;
                mark(prefix+suffix, (root+tip)/2, panel.reach * sign * .5);
              }
            }
          }
        }
        if (physicalFuselage) out.push(line(X(-L * 0.05), Y(0), X(L * 1.04), Y(0), 0.2, pal.axis, "9 2 1.5 2"));

        const dimX = 36;
        if (left + right > 0) {
          const leftTipX = left > 0 ? sideTipX(g.left, g.tipLE.x) : g.rootLE.x;
          const rightTipX = right > 0 ? sideTipX(g.right, g.tipLE.x) : g.rootLE.x;
          out.push(extH(Y(-left), X(leftTipX), dimX, pal));
          out.push(extH(Y(right), X(rightTipX), dimX, pal));
          out.push(dimV(Y(-left), Y(right), dimX, upper ? "НИЖН. " + spanLabel : spanLabel, pal));
        }
        if (upper?.installedArea > 0) {
          const upperDimX = 244;
          out.push(extH(Y(-upperLeft), X(upper.tipTE.x), upperDimX, pal));
          out.push(extH(Y(upperRight), X(upper.tipTE.x), upperDimX, pal));
          out.push(dimV(Y(-upperLeft), Y(upperRight), upperDimX, "ВЕРХН. " + upperSpanLabel, pal));
        }
        if (xSpanM > 0) {
          const leftX = X(physicalFuselage ? 0 : minX), rightX = X(physicalFuselage ? L : maxX);
          const baseY = physicalFuselage ? Y(0) + fw/2 : Y(yCenter + maxYExtent);
          const topDimY = Math.min(ZONE.topFrontY - 5, Y(physicalFuselage ? half : yCenter + maxYExtent) + 7);
          out.push(extV(leftX, baseY, topDimY, pal));
          out.push(extV(rightX, baseY, topDimY, pal));
          out.push(dimH(leftX, rightX, topDimY, F.mm(physicalFuselage ? L : xSpanM) + " мм", pal));
        }

        // Выноска хорды корня: компактная полка прямо под текстом
        if (!upper && g.installedArea > 0 && g.rootChord > 0) {
          const chordLabel = "хорда корня " + F.mm(g.rootChord) + " мм";
          const startX = X(g.rootLE.x + g.rootChord * 0.25);
          const startY = Y(0) - fw / 2;
          const elbowX = startX - 11;
          const leadY = Math.max(24, startY - Math.min(20, Math.max(12, half * K * 0.22)));
          const shelfW = dimLabelWidth(chordLabel, 3.3);
          const goRight = elbowX - shelfW < dimX + 8;
          const shelfEndX = goRight ? elbowX + shelfW : elbowX - shelfW;
          out.push('<circle cx="' + startX.toFixed(2) + '" cy="' + startY.toFixed(2) + '" r="0.7" fill="' + pal.ink + '"/>');
          out.push(line(startX, startY, elbowX, leadY, 0.24, pal.dim));
          out.push(line(elbowX, leadY, shelfEndX, leadY, 0.24, pal.dim));
          out.push(txt((elbowX + shelfEndX) / 2, leadY - 2.3, chordLabel, 3.3, "middle", pal.ink, 500));
        }

        if (mp.total > 0) out.push(cgMarker(X(mp.cgX), Y(mp.cgY || 0), "ЦМ " + F.mm(mp.cgX) + " мм", pal, 5.5, -5.2));
        if (cut && only === "top") out.push(cutMark(X(cut.data.xM), Y(0) - fw / 2 - 5, Y(0) + fw / 2 + 5, pal));

        out.push(viewHeader(25, 10.0, "ВИД СВЕРХУ", pal));
      }

      /* ================= ВИД СБОКУ ================= */
      if (only === "all" || only === "side") {
        const cx = ZONE.side.cx;
        const fh = m.fuselage.height;
        const minSideZ = minZ, maxSideZ = maxZ;
        const cy = Math.min(
          ZONE.cut.y - 14 + minSideZ * K,
          Math.max(24 + maxSideZ * K, ZONE.side.cy + ((maxSideZ + minSideZ) / 2) * K)
        );
        const X = (x) => cx - xCenterOffset + x * K;
        const Y = (z) => cy - z * K;

        const nose = X(0), tail = X(L);
        const p = "M " + nose.toFixed(2) + " " + Y(0).toFixed(2) +
          " C " + (nose + (tail - nose) * 0.12).toFixed(2) + " " + Y(fh / 2).toFixed(2) +
          " " + (tail - (tail - nose) * 0.30).toFixed(2) + " " + Y(fh * 0.42).toFixed(2) +
          " " + tail.toFixed(2) + " " + Y(fh * 0.16).toFixed(2) +
          " L " + tail.toFixed(2) + " " + Y(-fh * 0.22).toFixed(2) +
          " C " + (tail - (tail - nose) * 0.30).toFixed(2) + " " + Y(-fh * 0.38).toFixed(2) +
          " " + (nose + (tail - nose) * 0.12).toFixed(2) + " " + Y(-fh / 2).toFixed(2) +
          " " + nose.toFixed(2) + " " + Y(0).toFixed(2) + " Z";
        if (physicalFuselage)
          out.push('<path d="' + (sectionPath(m.fuselage, X, Y, "h") || p) + '" fill="' + pal.fuseFill + '" stroke="' + pal.ink + '" stroke-width="0.55"/>');

        out.push(attachmentView(m.attachment, X, Y, "z", pal));

        if (spanViews) {
          for (const { side } of spanViews) {
            const cuts = sectionProfiles(m.wing, g, side, m.wing.spanSections[side].map((row) => row.t));
            out.push('<g data-span-side="' + side + '" data-view="side"><title>Сечения ' + (side === "left" ? "левой" : "правой") + " консоли</title>");
            for (const { loop, section } of cuts) if (section.chord > 1e-8) {
              out.push(poly(loop.map((pt) => [X(pt.x), Y(pt.z)]), "none", side === "left" ? pal.ink : pal.blue, 0.35));
            }
            out.push("</g>");
          }
        } else if (g.installedArea > 0) {
          out.push(wingSideProfile(g, m.wing, X, Y, pal.wingFill, pal.ink));
        }
        if (upper?.installedArea > 0) {
          const uDash = pal.mono ? "5 2" : null;
          out.push('<g data-wing="upper" data-view="side"><title>Верхнее крыло, вид сбоку</title>');
          out.push(wingSideProfile(upper, m.upperWing, X, Y, pal.upperFill, pal.blue, uDash));
          out.push("</g>");
          out.push(txt(Math.min(408, X(upper.rootTE.x) + 3), Y(m.upperWing.mountZ) - 5,
            "ВЕРХНЕЕ", 2.8, "start", pal.blue, 700));
        }

        if (m.tail.installed) {
          const finH = m.tail.vHeight;
          out.push(poly([
            [X(m.fuselage.tailStation), Y(fh * 0.18)],
            [X(L - m.tail.vChord * 0.55), Y(fh * 0.18 + finH)],
            [X(L), Y(fh * 0.10 + finH * 0.34)],
            [X(L), Y(fh * 0.10)]
          ], pal.tailFill, pal.ink, 0.45));
        }

        out.push(customView(custom, (pt) => [X(pt.x), Y(pt.z)], pal));
        if (cut) out.push(cutMark(X(cut.data.xM), Y(maxSideZ) - 4, Y(minSideZ) + 4, pal));

        if (xSpanM > 0) {
          const leftX = X(physicalFuselage ? 0 : minX), rightX = X(physicalFuselage ? L : maxX);
          const dimY = Math.min(ZONE.cut.y - 6, Y(minSideZ) + 10);
          out.push(extV(leftX, Y(minSideZ), dimY, pal));
          out.push(extV(rightX, Y(physicalFuselage ? -fh * 0.22 : minSideZ), dimY, pal));
          out.push(dimH(leftX, rightX, dimY, F.mm(physicalFuselage ? L : xSpanM) + " мм", pal));
        }

        if (mp.total > 0) out.push(cgMarker(X(mp.cgX), Y(mp.cgZ || 0), "ЦМ", pal, 5.0, -5.0));
        out.push(viewHeader(ZONE.colX + 4, 10.0, "ВИД СБОКУ", pal));

        if (upper) {
          out.push(txt(ZONE.colX + 42, 11.0, "Биплан · верхн. крыло" + (pal.mono ? " (штрих)" : " (синее)"), 2.7, "start", pal.blue, 600));
          out.push(txt(ZONE.colX + 42, 16.0, "Хорда Н/В: " + F.mm(g.rootChord) + " / " + F.mm(upper.rootChord) + " мм", 2.7, "start", pal.ink));
        }
      }

      /* ================= ВИД СПЕРЕДИ ================= */
      if (only === "all" || only === "front") {
        const cx = ZONE.front.cx;
        const slope = Math.tan(m.wing.dihedral);
        const lowerZ = m.wing.mountZ || 0;
        const heightAt = (side, t) => spanViews ? C.spanSection(m.wing, g, side, t)?.z ?? lowerZ : lowerZ + g[side].reach * t * slope;
        const upperSlope = upper ? Math.tan(m.upperWing.dihedral) : 0;
        const lowestZ = Math.min(
          minZ, lowerZ, heightAt("left", 1), heightAt("right", 1),
          upper ? m.upperWing.mountZ + upperLeft * upperSlope : 0,
          upper ? m.upperWing.mountZ + upperRight * upperSlope : 0
        );
        const highestFrontZ = Math.max(
          maxZ, lowerZ, heightAt("left", 1), heightAt("right", 1),
          upper ? m.upperWing.mountZ + upperLeft * upperSlope : 0,
          upper ? m.upperWing.mountZ + upperRight * upperSlope : 0
        );
        const maxBottomY = upper ? 257 : 266;
        const cy = Math.min(
          maxBottomY + lowestZ * K,
          Math.max(222 + highestFrontZ * K, 238 + ((highestFrontZ + lowestZ) / 2) * K)
        );
        const X = (y) => cx + (y - yCenter) * K;
        const Y = (z) => cy - z * K;

        if (spanViews) {
          for (const { side, profiles } of spanViews) if (profiles.length) {
            const outline = [...profiles.map((p) => [X(p.section.y), Y(p.high)]), ...profiles.slice().reverse().map((p) => [X(p.section.y), Y(p.low)])];
            out.push('<g data-span-side="' + side + '" data-view="front"><title>Изгиб ' + (side === "left" ? "левой" : "правой") + " консоли</title>");
            out.push(poly(outline, pal.wingFill, pal.ink, 0.5));
            for (const row of m.wing.spanSections[side]) {
              const s = C.spanSection(m.wing, g, side, row.t);
              if (s) out.push('<circle cx="' + X(s.y).toFixed(2) + '" cy="' + Y(s.z).toFixed(2) + '" r=".7" fill="' + pal.blue + '"/>');
            }
            out.push("</g>");
          }
        } else {
          if (left) out.push(line(X(-left), Y(lowerZ + left * slope), X(0), Y(lowerZ), 0.9, pal.ink));
          if (right) out.push(line(X(0), Y(lowerZ), X(right), Y(lowerZ + right * slope), 0.9, pal.ink));
        }
        if (physicalFuselage) out.push('<ellipse cx="' + X(0).toFixed(2) + '" cy="' + Y(0).toFixed(2) +
          '" rx="' + Math.max(m.fuselage.width * K / 2, 0.8).toFixed(2) +
          '" ry="' + Math.max(m.fuselage.height * K / 2, 1).toFixed(2) +
          '" fill="' + pal.fuseFill + '" stroke="' + pal.ink + '" stroke-width="0.5"/>');

        if (upper?.installedArea > 0) {
          const upperZ = m.upperWing.mountZ || 0;
          const uDash = pal.mono ? "5 2" : null;
          out.push('<g data-wing="upper" data-view="front"><title>Верхнее крыло, вид спереди</title>');
          if (upperLeft) out.push(line(X(-upperLeft), Y(upperZ + upperLeft * upperSlope), X(0), Y(upperZ), 0.9, pal.blue, uDash));
          if (upperRight) out.push(line(X(0), Y(upperZ), X(upperRight), Y(upperZ + upperRight * upperSlope), 0.9, pal.blue, uDash));
          for (const sign of [-1, 1]) {
            const reach = Math.min(sign < 0 ? left : right, sign < 0 ? upperLeft : upperRight);
            if (reach <= 0) continue;
            const station = reach * 0.58;
            const side = sign < 0 ? "left" : "right", from = heightAt(side, station / g[side].reach), to = upperZ + station * upperSlope;
            if (to > from + 0.006) out.push(line(X(sign * station), Y(from), X(sign * station), Y(to), 0.3, pal.line));
          }
          out.push("</g>");
        }

        const lowerDimY = Y(lowestZ) + 8;
        if (left + right > 0) {
          out.push(extV(X(-left), Y(heightAt("left", 1)), lowerDimY, pal));
          out.push(extV(X(right), Y(heightAt("right", 1)), lowerDimY, pal));
          out.push(dimH(X(-left), X(right), lowerDimY, upper ? "НИЖН. " + spanLabel : spanLabel, pal));
        }
        if (upper?.installedArea > 0) {
          const upperDimY = lowerDimY + 9;
          out.push(extV(X(-upperLeft), Y(m.upperWing.mountZ + upperLeft * upperSlope), upperDimY, pal));
          out.push(extV(X(upperRight), Y(m.upperWing.mountZ + upperRight * upperSlope), upperDimY, pal));
          out.push(dimH(X(-upperLeft), X(upperRight), upperDimY, "ВЕРХН. " + upperSpanLabel, pal));
        }

        out.push(customView(custom, (p) => [X(p.y), Y(p.z)], pal));
        out.push(viewHeader(25, 214, "ВИД СПЕРЕДИ", pal));
      }

      /* ================= ЛИНИИ ПРОЕКЦИОННОЙ СВЯЗИ ================= */
      if (only === "all") {
        const cx = ZONE.top.cx;
        out.push(line(cx, ZONE.topFrontY + 2, cx, ZONE.front.cy - 18, 0.22, pal.axis, "6 2 1.5 2"));
      }

      /* ================= СПЕЦИФИКАЦИЯ И ОСНОВНАЯ НАДПИСЬ ================= */
      out.push(specTable(m, mp, upper, pal));
      out.push(titleBlock(m, g, upper, mp, scale, revisionId, pal, { x: xSpanM, y: 2 * maxYExtent }));

      /* ================= КОНТРОЛЬНЫЙ ОТРЕЗОК 100 мм ================= */
      const rx = 26, ry = 286;
      out.push('<g data-control-ruler="100mm">');
      out.push(line(rx, ry, rx + 100, ry, 0.55, pal.ink));
      for (let i = 0; i <= 10; i++) {
        const hh = i % 5 === 0 ? 2.6 : 1.3;
        out.push(line(rx + i * 10, ry - hh, rx + i * 10, ry, 0.35, pal.ink));
      }
      out.push(txt(rx, ry - 4.2, "0", 2.5, "middle", pal.ink, 600));
      out.push(txt(rx + 50, ry - 4.2, "50", 2.5, "middle", pal.ink, 600));
      out.push(txt(rx + 100, ry - 4.2, "100 мм", 2.5, "middle", pal.ink, 600));
      out.push(txt(rx + 107, ry - 0.5, "Контрольный отрезок 100 мм · печать 100%", 2.7, "start", pal.dim, 500));
      out.push("</g>");

      if (cut) out.push(sectionPanel.svg);

      out.push("</svg>");
      return out.join("\n");
    },

    paint() {
      const host = document.getElementById("dr-sheet");
      if (!host) return;
      this.build({view:"all"});
      try {
        const {svg,width,height}=this.overviewSheet();
        host.innerHTML=svg;
        const drawing=host.firstElementChild;
        const group=this.view==="all" ? null : drawing.querySelector('[data-overview-view="'+this.view+'"]');
        let aspect=width/height;
        if (group) {
          const box=group.getBBox();
          const x=Math.max(0,box.x-6), y=Math.max(0,box.y-6);
          const w=Math.min(width-x,box.width+12), h=Math.min(height-y,box.height+12);
          Array.from(group.parentNode.children).forEach(node=>{if(node!==group)node.remove();});
          drawing.setAttribute("viewBox",[x,y,w,h].join(" "));
          aspect=w/h;
        }
        host.dataset.sheetFit="";
        host.style.aspectRatio=String(aspect);
        host.style.setProperty("--sheet-aspect",String(aspect));
      } catch (error) {
        host.textContent=error.message;
      }
      VZ.drawingCutUI?.sync(this);
      this.refreshSection?.();
      const cut = document.getElementById("dr-pattern");
      if (cut) {
        cut.onclick = () => this.printPattern();
        const m = S().model, issue = VZ.makerDrawing?.blankIssue(m) || "";
        const area = C.wingGeometry(m).installedArea + (m.upperWing?.installed ? C.upperWingGeometry(m).installedArea : 0);
        cut.disabled = !!issue || !(area > 0);
        const dxf = document.getElementById("dr-export-dxf");
        if (dxf) dxf.disabled = cut.disabled;
        const note = document.getElementById("dr-pattern-note");
        if (note) {
          const stockHint = !C.hasFuselage(m) && area === 0 && m.parts.length
            ? "Раскрой плоских деталей 1:1 доступен в «Мастерская → Сборка»." : "";
          note.textContent = issue || stockHint;
          note.hidden = !note.textContent;
        }
      }
      const zoom = document.getElementById("dr-zoom");
      if (zoom) {
        zoom.onclick = () => {
          const enlarged = host.closest(".sheetwrap").classList.toggle("zoom-sheet");
          zoom.setAttribute("aria-pressed", String(enlarged));
          zoom.textContent = enlarged ? "Весь лист" : "Увеличить лист";
        };
      }
    },

    buildPatternPages(model = S().model) {
      return buildPatternPages(model);
    },

    buildCutPages,

    overviewSheet(format = document.getElementById("dr-sheet-format")?.value || "A4") {
      const showHardware = document.getElementById("dr-overview-hardware")?.checked !== false;
      return VZ.projectViews.page(S().model,showHardware,format);
    },

    printOverview(format) {
      try {
        const { html } = this.overviewSheet(format);
        const preview = window.open("", "_blank");
        if (!preview) { VZ.ui.toast("Разрешите окно предпросмотра печати"); return; }
        preview.document.write(html);
        preview.document.close();
        preview.document.fonts.ready.then(() => preview.print());
      } catch (error) {
        VZ.ui.toast(error.message);
      }
    },

    printPattern() {
      const { html } = buildPatternPages(S().model);
      const w = window.open("", "_blank");
      if (!w) { VZ.ui.toast("Разрешите окно предпросмотра печати"); return; }
      w.document.write(html);
      w.document.close();
      setTimeout(() => w.print(), 250);
    },

    exportSVG() {
      const model = S().model;
      let sheet;
      try { sheet = this.overviewSheet(); }
      catch (error) { VZ.ui.toast(error.message); return; }
      const { svg, format, orientation, revision } = sheet;
      const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = (model.name || "vzlet").replace(/\s+/g, "_") + "_" + revision.slice(0,8) + "_chertezh_" + format + "_" + orientation + ".svg";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      VZ.ui.toast("Чертёж выгружен как векторный SVG");
    },

    sheetName() {
      const model = S().model, revision = sheetRevision(model);
      const station = this.latestCut ? "_X" + Number(mm(this.latestCut.data.xM).toFixed(4)) + "mm" : "";
      const mono = this.monochrome ? "_bw" : "";
      return (model.name || "vzlet").replace(/\s+/g, "_") + (revision ? "_" + revision.slice(0, 8) : "") + station + mono + "_chertezh_A3";
    },

    print() {
      const w = window.open("", "_blank");
      if (!w) { VZ.ui.toast("Разрешите всплывающие окна для печати"); return; }
      const svg = this.build({ view: "all" });
      w.document.write(
        '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(this.sheetName()) + "</title>" +
        '<style>@page{size:A3 landscape;margin:0}html,body{margin:0;padding:0;background:#fff}' +
        "svg{width:420mm;height:297mm;display:block}</style></head><body>" + svg + "</body></html>"
      );
      w.document.close();
      setTimeout(() => { try { w.print(); } catch (e) { /* пользователь закроет */ } }, 400);
    }
  };

  VZ.drawing = Drawing;
})(typeof globalThis !== "undefined" ? globalThis : this);
