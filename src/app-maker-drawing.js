(function (root) {
  "use strict";

  // Both wing sets come from the same engineering model as the A3 SVG.
  // This is a 1:1 manufacturing layout: each physical console has a separate
  // closed outline and layer. Dimensions are millimetres.
  function build(maker, geometry, options = {}) {
    const mode = options.mode || "plan";
    if (!["plan", "blank"].includes(mode)) throw Error("Неизвестный вид чертежа");
    const sheet = { units: maker.unitType.Millimeter, models: {} };
    const panels = [];
    const gap = 25;
    const wings = [
      { key: "lower", geometry, dihedral: options.dihedral || 0 },
      ...(options.upperGeometry ? [{ key: "upper", geometry: options.upperGeometry, dihedral: options.upperDihedral || 0 }] : [])
    ];
    let nextRowY = 0;
    const layerOptions = {};
    for (const wing of wings) {
      const cosine = mode === "blank" ? Math.cos(wing.dihedral) : 1;
      if (!Number.isFinite(cosine) || cosine <= 0.1) throw Error("Невозможный угол поперечного V");
      const outlines = {};
      const both = wing.geometry.left?.area > 0 && wing.geometry.right?.area > 0;
      for (const side of ["left", "right"]) {
        const panel = wing.geometry[side];
        if (!panel || panel.scale <= 0 || panel.area <= 0) continue;
        const points = [];
        for (const p of panel.outline) {
          const point = [1000 * p.y * panel.scale / cosine, 1000 * (wing.geometry.rootLE.x - p.x)];
          if (!point.every(Number.isFinite)) throw Error("Контур содержит неверную координату");
          const previous = points.at(-1);
          if (!previous || maker.measure.pointDistance(previous, point) > 0.000001) points.push(point);
        }
        if (points.length > 1 && maker.measure.pointDistance(points[0], points.at(-1)) <= 0.000001) points.pop();
        if (points.length < 3) throw Error("Консоль содержит меньше трёх разных точек");
        const outline = new maker.models.ConnectTheDots(true, points);
        const layer = wing.key === "upper" ? "CUT_UPPER_" + side.toUpperCase() : "CUT_" + side.toUpperCase();
        outline.layer = layer;
        outline.origin = [both ? (side === "left" ? -gap / 2 : gap / 2) : 0, 0];
        outlines[side] = outline;
        layerOptions[layer] = { stroke: wing.key === "upper" ? "#195dd8" : "#2348a0" };
        const id = (wing.key === "upper" ? "upperWing" : "wing") + (side === "left" ? "L" : "R");
        panels.push({ id, wing: wing.key, side, layer, reach: panel.reach * 1000 / cosine,
          area: panel.area * 1e6 / cosine, points: points.length, contour: points });
      }
      if (!Object.keys(outlines).length) continue;
      const bounds = maker.measure.modelExtents({ models: outlines });
      const offsetY = wing.key === "upper" ? nextRowY - bounds.low[1] : 0;
      for (const [side, outline] of Object.entries(outlines)) {
        outline.origin[1] = offsetY;
        sheet.models[wing.key === "upper" ? "upper_" + side : side] = outline;
        const panel = panels.find(item => item.wing === wing.key && item.side === side);
        panel.contour = panel.contour.map(([x, y]) => [x + outline.origin[0], y + offsetY]);
      }
      nextRowY = bounds.high[1] + offsetY + gap;
    }
    if (!panels.length) throw Error("Установите хотя бы одну консоль");
    return {
      model: sheet,
      panels,
      dimensions: maker.measure.modelExtents(sheet),
      svg: maker.exporter.toSVG(sheet, { strokeWidth: "0.25mm", layerOptions }),
      dxf: maker.exporter.toDXF(sheet, {
        units: sheet.units,
        usePOLYLINE: true,
        pointMatchingDistance: 0.00001,
        layerOptions: Object.fromEntries(Object.keys(layerOptions).map(layer => [layer, { color: 7 }]))
      })
    };
  }
  const VZ = root.VZ;
  function blankIssue(project) {
    if ((project.wing.leftInstalled || project.wing.rightInstalled) &&
        (project.wing.spanSections || Math.abs(project.wing.twist || 0) > 1e-8) ||
        project.upperWing?.installed && Math.abs(project.upperWing.twist || 0) > 1e-8) {
      return "Для крыла с круткой или изменяемыми сечениями нужна отдельная развёртка. Используйте чертёж и сечения или верните плоскую консоль.";
    }
    return "";
  }

  function sheet(project, options = {}) {
    if (!root.VZMaker) throw Error("Не удалось загрузить библиотеку чертежей Maker.js");
    const issue = options.mode === "blank" && blankIssue(project);
    if (issue) throw Error(issue);
    return build(root.VZMaker, VZ.core.wingGeometry(project), {
      ...options,
      dihedral: project.wing.dihedral,
      upperGeometry: project.upperWing?.installed && typeof VZ.core.upperWingGeometry === "function"
        ? VZ.core.upperWingGeometry(project) : null,
      upperDihedral: project.upperWing?.dihedral || 0
    });
  }

  function downloadDxf() {
    try {
      const project = VZ.ui.State.model;
      const drawing = sheet(project, { mode: "blank" });
      const link = document.createElement("a");
      const revision = VZ.fabrication?.revisionOf(project) || VZ.workshopMeasurements?.revisionKey(project);
      const marks = drawing.panels.map(panel => panel.layer + "=" + (VZ.fabrication?.numberOf(project, panel.id) || panel.id));
      const comments = (revision ? "999\nVZLET revision " + revision + "\n" : "") + "999\n" + marks.join(", ") + "\n";
      const text = drawing.dxf.replace(/^(0\r?\nSECTION\r?\n2\r?\nHEADER\r?\n)/, "$1" + comments);
      const url = URL.createObjectURL(new Blob([text], { type: "application/dxf" }));
      try {
        link.href = url;
        link.download = (project.upperWing?.installed ? "vzlet-biplane-wings" : "vzlet-wing") + (revision ? "-" + revision : "") + "-mm.dxf";
        link.click();
        VZ.ui.toast("DXF консолей сохранён. Масштаб 1:1, единицы — миллиметры.");
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      }
    } catch (error) {
      VZ.ui.toast(error.message);
      const message = document.getElementById("cad-msg");
      if (message) message.textContent = error.message;
    }
  }

  VZ.makerDrawing = {
    build,
    sheet,
    blankIssue,
    model: (project, options) => sheet(project, options).model,
    svg: (project, options) => sheet(project, options).svg,
    dxf: (project, options) => sheet(project, options).dxf,
    downloadDxf
  };
  function bindButton() {
    const button = document.getElementById("dr-export-dxf");
    if (button) button.onclick = downloadDxf;
  }
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindButton);
    else bindButton();
  }
})(globalThis);
