(function (root) {
  "use strict";
  const VZ = root.VZ;

  let context, runSelect, content, selectedId, savedList, savedKey;
  const format = new Intl.NumberFormat("ru-RU", {maximumSignificantDigits: 7});
  const num = value => format.format(value);
  const api = () => VZ.tunnelMeasurements;
  const currentRun = () => context.runs.find(run => run.id === selectedId);

  function element(tag, text, cls) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function button(text, action) {
    const node = element("button", text, "tm-button");
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }
  function label(text, control) {
    const node = element("label", text, "tm-label");
    node.append(control);
    return node;
  }
  function datum(list, key, value) {
    const pair = element("div");
    pair.append(element("dt", key), element("dd", value));
    list.append(pair);
  }
  function conditions(run) {
    const c = api().conditions(run);
    const block = element("section", null, "tm-conditions");
    const list = element("dl");
    datum(list, "Скорость U", num(c.speedMps) + " м/с");
    datum(list, "Угол атаки α", num(c.alphaDeg) + "°");
    datum(list, "Плотность ρ", num(c.rhoKgM3) + " кг/м³");
    datum(list, "Скольжение β", num(c.betaDeg) + "°");
    for (const [key, name] of [["flap","Закрылки"],["aileron","Элероны"],["elevator","Руль высоты"],["rudder","Руль направления"]]) {
      datum(list, name, num(c.controlsDeg[key]) + "°");
    }
    block.append(element("h3", "Условия записанного опыта"), list);
    const mass = VZ.core.massProps(run.model);
    const reference = [mass.cgX, mass.cgY, mass.cgZ].map(v => num(v * 1000)).join(" / ");
    block.append(element("p", "ЦМ (X / Y / Z), мм: " + reference + ". Оси координат модели направлены к хвосту, вправо и вверх.", "tm-hint"));
    return block;
  }

  function download(report, ext) {
    const isCSV = ext === "csv";
    const body = isCSV ? api().csv(report) : JSON.stringify(report, null, 2);
    const type = isCSV ? "text/csv;charset=utf-8" : "application/json;charset=utf-8";
    const url = URL.createObjectURL(new Blob([body], {type}));
    const link = element("a");
    link.href = url;
    link.download = "vzlet-zamer-" + report.measurement.date + "-" + report.measurement.id + "." + ext;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function renderSaved(run, openId) {
    const key = JSON.stringify(run.measurements);
    if (key === savedKey && !openId) return;
    savedKey = key;
    const open = new Set(Array.from(savedList.querySelectorAll("details[open]"), el => el.dataset.measurement));
    savedList.replaceChildren();
    if (!run.measurements.length) return;
    savedList.append(element("h3", "Протоколы замеров · " + run.measurements.length));
    for (const measurement of [...run.measurements].reverse()) {
      const item = element("details", null, "tm-report");
      item.dataset.measurement = measurement.id;
      item.open = measurement.id === openId || open.has(String(measurement.id));
      item.append(element("summary", measurement.protocol + " · " + measurement.date));
      function showReport() {
        if (!item.open || item.children.length > 1) return;
        const report = api().report(run, measurement);
        for (const row of report.rows.filter(row => row.measured != null || row.id === "inducedDrag")) {
          const entry = element("section", null, "tm-result");
          entry.append(element("h4", row.label + ", " + row.unit));
          const values = element("dl");
          datum(values, "Расчёт", num(row.calculated));
          if (row.id !== "inducedDrag") {
            datum(values, "Ручной замер", num(row.measured));
            datum(values, "Неопределённость ±", row.uncertainty == null ? "не указана" : num(row.uncertainty));
            datum(values, "Замер − расчёт", (row.delta > 0 ? "+" : "") + num(row.delta));
          }
          entry.append(values);
          if (row.id === "inducedDrag") entry.append(element("p", row.axis, "tm-hint"));
          item.append(entry);
        }
        item.append(element("p", "Оценка соответствия требует утверждённых допусков.", "tm-hint"));
        const actions = element("div", null, "tm-downloads");
        actions.append(button("Скачать CSV", () => download(report, "csv")), button("Скачать JSON", () => download(report, "json")));
        item.append(actions);
      }
      item.addEventListener("toggle", showReport);
      showReport();
      savedList.append(item);
    }
  }

  function measurementForm(run) {
    const editor = element("details", null, "tm-editor");
    const form = element("form");
    editor.append(element("summary", "Внести замер вручную"), form);
    const protocol = element("input"), date = element("input");
    Object.assign(protocol, {name:"protocol", type:"text", required:true, maxLength:180, placeholder:"Номер или название"});
    Object.assign(date, {name:"date", type:"date", required:true});
    form.append(label("Протокол испытания", protocol), label("Дата замера", date));

    const grid = element("fieldset", null, "tm-readings");
    grid.append(element("legend", "Показания весов"));
    grid.append(element("p", "Заполните хотя бы одну величину. Если в протоколе указана абсолютная неопределённость, введите её в тех же единицах.", "tm-hint"));
    if (run.balanceSolver === api().vortexMethod) {
      grid.append(element("p", "Весы стенда измеряют суммарное сопротивление. Вихревой расчёт даёт только индуктивное сопротивление.", "tm-hint"));
    }
    const inputs = [];
    for (const field of api().measurableFields(run)) {
      const row = element("details", null, "tm-reading");
      row.open = !inputs.length;
      const cells = element("div", null, "tm-cells");
      const value = element("input"), uncertainty = element("input");
      Object.assign(value, {name:field.id, type:"number", min:"-1000000", max:"1000000", step:"any"});
      Object.assign(uncertainty, {name:field.id + "Uncertainty", type:"number", min:"0", max:"1000000", step:"any"});
      value.setAttribute("aria-label", field.label + ", " + field.unit + ", замер");
      uncertainty.setAttribute("aria-label", field.label + ", " + field.unit + ", абсолютная неопределённость");
      const axis = element("small", field.axis);
      axis.id = "tm-axis-" + field.id;
      value.setAttribute("aria-describedby", axis.id);
      cells.append(axis, label("Замер", value), label("±, если известно", uncertainty));
      row.append(element("summary", field.label + ", " + field.unit), cells);
      grid.append(row);
      inputs.push({field, value, uncertainty});
    }
    const confirmation = element("label", null, "tm-confirm");
    const confirmed = element("input");
    Object.assign(confirmed, {name:"confirmed", type:"checkbox", required:true});
    confirmation.append(confirmed, element("span", "Подтверждаю совпадение условий опыта, направлений осей и точки отсчёта моментов в центре масс."));
    const status = element("p", null, "tm-status");
    status.setAttribute("role", "status");
    const save = element("button", "Сохранить замер", "tm-button tm-save");
    save.type = "submit";
    form.append(grid, confirmation, save, status);
    form.addEventListener("input", () => { status.textContent = ""; });
    form.addEventListener("invalid", event => {
      const reading = event.target.closest(".tm-reading");
      if (reading) reading.open = true;
    }, true);
    form.addEventListener("submit", event => {
      event.preventDefault();
      const readings = {};
      for (const {field, value, uncertainty} of inputs) {
        if (value.value !== "") {
          readings[field.id] = {value:value.valueAsNumber, uncertainty:uncertainty.value === "" ? null : uncertainty.valueAsNumber};
        } else if (uncertainty.value !== "") {
          status.textContent = "Для величины «" + field.label + "» введите показание вместе с неопределённостью.";
          value.closest("details").open = true;
          value.focus();
          return;
        }
      }
      if (!Object.keys(readings).length) {
        status.textContent = "Введите хотя бы одно показание весов.";
        inputs[0].value.closest("details").open = true;
        inputs[0].value.focus();
        return;
      }
      let created;
      try {
        created = context.onAdd(selectedId, {protocol:protocol.value.trim(), date:date.value, confirmed:confirmed.checked, readings});
      } catch (error) {
        status.textContent = error.message;
        return;
      }
      const run = currentRun();
      const measurements = run.measurements.some(m => m.id === created.id) ? run.measurements : [...run.measurements, created];
      renderSaved({...run, measurements}, created.id);
      form.reset();
      editor.open = false;
      savedList.querySelector("details[open] > summary")?.focus();
    });
    return editor;
  }

  function chooseRun(id) {
    selectedId = id;
    runSelect.value = id;
    const run = currentRun();
    const editor = measurementForm(run);
    editor.open = !run.measurements.length;
    savedList = element("div", null, "tm-saved");
    savedKey = null;
    content.replaceChildren(conditions(run), savedList, editor);
    renderSaved(run);
  }
  function update(next) {
    context = next;
    const body = document.getElementById("tunnel-validation-body");
    if (!body) return;
    if (!context.runs.length) {
      selectedId = null;
      runSelect = null;
      body.replaceChildren(element("p", "Запишите опыт на аэродинамических весах, чтобы сопоставить расчёт с показаниями стенда.", "tm-hint"),
        button("Открыть аэродинамические весы", () => context.onStart()));
      return;
    }
    if (!runSelect || !body.contains(runSelect)) {
      runSelect = element("select");
      runSelect.id = "tm-run";
      runSelect.addEventListener("change", () => chooseRun(runSelect.value));
      content = element("div", null, "tm-content");
      body.replaceChildren(label("Записанный опыт", runSelect), content);
      selectedId = null;
    }
    const choices = context.runs.map(run => {
      const time = new Date(run.time).toLocaleString("ru-RU");
      const method = run.balanceSolver === api().vortexMethod ? " · Вихревые весы" : "";
      return new Option(run.model.name + " · " + time + " · " + num(run.speed) + " м/с · " + num(run.angle) + "°" + method, run.id);
    });
    runSelect.replaceChildren(...choices);
    if (!currentRun()) chooseRun(context.runs[0].id);
    else {
      runSelect.value = selectedId;
      renderSaved(currentRun());
    }
  }
  VZ.tunnelMeasurementUI = {update};
})(globalThis);
