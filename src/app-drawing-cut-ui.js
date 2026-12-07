(function (root) {
  "use strict";
  const VZ = root.VZ;
  const el = id => document.getElementById("dr-cut-" + id);
  const { F, U } = VZ.core;
  const mm = metres => Number(U.mm(metres).toFixed(6));

  function csvCell(value) {
    if (typeof value === "number") return String(value);
    const text = String(value ?? "");
    const prefix = /^[\t\r\n]|^\s*[=+@-]/.test(text) ? "'" : "";
    return '"' + prefix + text.replaceAll('"', '""') + '"';
  }

  function download(cut) {
    const rows = [["Редакция", "X разреза, мм", "Поз.", "ID", "Деталь", "Ширина по Y, мм",
      "Высота по Z, мм", "Y мин., мм", "Y макс., мм", "Z мин., мм", "Z макс., мм"]];
    const plane = [cut.revisionId, mm(cut.data.xM)];
    cut.data.parts.forEach((part, index) => {
      const { minY, maxY, minZ, maxZ } = part.bounds;
      rows.push([...plane, part.number || index + 1, part.id, part.name,
        ...[part.widthM, part.heightM, minY, maxY, minZ, maxZ].map(mm)]);
    });
    if (!cut.data.parts.length) rows.push([...plane, "", "", "Детали не пересечены", "", "", "", "", "", ""]);
    const csv = "\ufeff" + rows.map(row => row.map(csvCell).join(";")).join("\r\n") + "\r\n";
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "vzlet-cut-" + cut.revisionId + "-x" + plane[1] + "mm.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function sync(drawing) {
    const cut = drawing.latestCut;
    const picker = el("part");
    if (!picker || !cut) return;
    const labels = cut.choices.map(choice => choice.name + " · " + F.d2(mm(choice.xM)) + " мм");
    const frequencies = new Map();
    for (const label of labels) frequencies.set(label, (frequencies.get(label) || 0) + 1);
    const options = cut.choices.map((choice, index) => {
      const label = labels[index];
      const option = new Option(frequencies.get(label) > 1 ? label + " · " + choice.id : label, choice.id);
      option.title = choice.id;
      return option;
    });
    picker.replaceChildren(new Option("Координату X", ""), ...options);
    picker.value = cut.selectedId ?? "";
    const station = el("station"), range = el("range");
    for (const input of [station, range]) {
      input.min = String(mm(cut.limits.minXM));
      input.max = String(mm(cut.limits.maxXM));
      input.value = String(mm(cut.data.xM));
    }
    const parts = cut.data.parts;
    const preview = el("preview");
    preview.hidden = !parts.length && !cut.data.hull.length;
    preview.innerHTML = cut.previewSvg;
    if (cut.selectedId) {
      for (const shape of preview.querySelectorAll("[data-cut-part-id]")) {
        if (shape.dataset.cutPartId === cut.selectedId) shape.classList.add("dr-cut-selected");
      }
    }
    const summary = parts.length ? "Деталей в разрезе — " + parts.length + ". Ширина × высота, мм"
      : "Здесь нет деталей сборки. Переместите разрез или установите деталь в конструкторе.";
    el("status").textContent = (cut.missingPartId ? "Выбранная деталь больше недоступна. " : "") + summary;
    const items = parts.map(part => {
      const item = document.createElement("li");
      item.dataset.partId = part.id;
      if (part.number) item.value = Number(part.number);
      if (part.id === cut.selectedId) item.setAttribute("aria-current", "true");
      const name = document.createElement("span");
      name.textContent = part.name;
      const size = document.createElement("span");
      size.className = "dr-cut-size";
      size.textContent = F.d2(mm(part.widthM)) + " × " + F.d2(mm(part.heightM));
      const row = document.createElement("div");
      row.append(name, size);
      item.append(row);
      return item;
    });
    el("parts").replaceChildren(...items);
  }

  function wire(drawing) {
    const picker = el("part");
    if (!picker || picker.dataset.w) return;
    picker.dataset.w = "1";
    const station = el("station"), range = el("range");
    function apply(partId, stationM) {
      const current = drawing.cutSelection;
      if (current.partId === partId && current.stationM === stationM) {
        sync(drawing);
        return;
      }
      drawing.cutSelection = { partId, stationM };
      drawing.paint();
    }
    function setStation(input) {
      const value = input.valueAsNumber;
      if (!Number.isFinite(value)) {
        sync(drawing);
        el("status").textContent = "Введите координату в миллиметрах. " + el("status").textContent;
        return;
      }
      const position = Math.max(Number(input.min), Math.min(Number(input.max), value));
      apply(null, U.m(position));
    }
    picker.addEventListener("change", () => {
      const cut = drawing.latestCut;
      const choice = cut.choices.find(option => option.id === picker.value);
      apply(choice?.id ?? null, choice?.xM ?? cut.data.xM);
    });
    station.addEventListener("change", () => setStation(station));
    station.addEventListener("keydown", event => {
      if (event.key === "Enter") {
        event.preventDefault();
        setStation(station);
      }
    });
    range.addEventListener("input", () => { station.value = range.value; });
    range.addEventListener("change", () => setStation(range));
    el("csv").addEventListener("click", () => download(drawing.latestCut));
  }

  VZ.drawingCutUI = { wire, sync };
})(typeof globalThis !== "undefined" ? globalThis : this);
