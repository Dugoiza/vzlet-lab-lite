(function (root) {
  "use strict";
  const labels = {pitch: "Тангаж", roll: "Крен", yaw: "Руль направления", throttle: "Газ"};
  const standard = {pitch: 3, roll: 2, yaw: 0, throttle: -1};
  const channels = Object.keys(labels);
  const deadZone = 0.06;

  function create() {
    const byId = name => document.getElementById("field-pad-" + name);
    const device = byId("device"), status = byId("status");
    const calibrate = byId("calibrate"), enable = byId("enable");
    let selected = null, layout = {}, ranges = null, sampling = false, enabled = false;
    let signature, devices = [], unavailable = false;

    function suspend(reason) {
      if (!selected || (!enabled && !sampling)) return;
      enabled = false;
      if (sampling) ranges = null;
      sampling = false;
      enable.disabled = !ranges;
      enable.textContent = "Включить управление";
      calibrate.textContent = "Калибровать";
      status.textContent = reason || "Управление выключено. Верните ручки в нейтраль и газ на минимум.";
    }

    function configure(pad) {
      suspend();
      selected = pad ? { index: pad.index, id: pad.id, count: pad.axes.length } : null;
      layout = {};
      ranges = null;
      enable.disabled = true;
      byId("settings").hidden = !pad;
      const container = byId("axes");
      container.replaceChildren();
      if (!pad) return;
      for (const channel of channels) {
        const row = document.createElement("div");
        row.className = "field field-split";
        const label = document.createElement("label");
        label.append(labels[channel]);
        const axis = document.createElement("select");
        axis.id = "field-pad-axis-" + channel;
        axis.add(new Option("Не назначена", "-1"));
        pad.axes.forEach((_, i) => axis.add(new Option("Ось " + (i + 1), String(i))));
        axis.value = String(pad.mapping === "standard" && standard[channel] < pad.axes.length ? standard[channel] : -1);
        label.append(axis);
        const reverseLabel = document.createElement("label");
        const reverse = document.createElement("input");
        reverse.type = "checkbox";
        reverse.checked = channel === "pitch" && pad.mapping === "standard";
        reverse.setAttribute("aria-label", labels[channel] + " — инверсия");
        reverseLabel.append(reverse, " Инверсия");
        layout[channel] = {axis, reverse};
        row.append(label, reverseLabel);
        container.append(row);
      }
      status.textContent = "Назначьте оси и откалибруйте ход ручек.";
    }

    function refresh() {
      let pads = [];
      try {
        unavailable = !navigator.getGamepads;
        if (!unavailable) pads = Array.from(navigator.getGamepads()).filter(p => p && p.connected);
      } catch { unavailable = true; }
      devices = pads;
      const key = JSON.stringify([unavailable, ...pads.map(p => [p.index, p.id, p.axes.length])]);
      if (key !== signature) {
        signature = key;
        device.replaceChildren(new Option("Клавиатура и касание", ""),
          ...pads.map(p => new Option(p.id + " · №" + (p.index + 1), String(p.index))));
        if (selected && !current()) {
          configure(null);
          status.textContent = "Связь с пультом потеряна. После подключения выберите устройство заново.";
        } else if (!selected) {
          status.textContent = unavailable ? "Браузер не предоставляет доступ к геймпадам." :
            pads.length ? "Выберите устройство." : "Ожидание устройства.";
        }
        device.value = selected ? String(selected.index) : "";
      }
    }
    function current() {
      return selected && devices.find(p => p.index === selected.index && p.id === selected.id && p.axes.length === selected.count);
    }
    function capture(pad) {
      for (const r of Object.values(ranges)) {
        const value = pad.axes[r.axis];
        if (!Number.isFinite(value)) continue;
        r.low = Math.min(r.low, value);
        r.high = Math.max(r.high, value);
      }
    }
    function read(pad) {
      const result = {};
      for (const [name, r] of Object.entries(ranges)) {
        const delta = pad.axes[r.axis] - r.zero;
        if (!Number.isFinite(delta)) return null;
        const span = delta > 0 ? r.high - r.zero : r.zero - r.low;
        const value = span > 0.05 ? Math.min(1, Math.abs(delta) / span) : 0;
        let out = Math.sign(delta) * Math.max(0, (value - deadZone) / (1 - deadZone));
        if (r.reverse) out *= -1;
        result[name] = Math.round(1000 * (name === "throttle" ? Math.max(0, out) : out)) / 1000;
      }
      return result;
    }
    device.onchange = () => {
      configure(devices.find(p => String(p.index) === device.value));
      if (!selected) status.textContent = "Управление с клавиатуры и касанием.";
    };
    byId("axes").onchange = () => {
      suspend();
      ranges = null;
      enable.disabled = true;
      status.textContent = "Назначение изменено. Повторите калибровку.";
    };
    calibrate.onclick = () => {
      refresh();
      const pad = current();
      if (!pad) return;
      if (!sampling) {
        suspend();
        ranges = {};
        enable.disabled = true;
        const used = new Set();
        for (const [name, {axis, reverse}] of Object.entries(layout)) {
          const index = Number(axis.value);
          if (index < 0) continue;
          if (used.has(index)) {
            ranges = null;
            status.textContent = "Назначьте каждой команде отдельную ось.";
            return;
          }
          used.add(index);
          ranges[name] = {axis: index, reverse: reverse.checked, low: Infinity, high: -Infinity};
        }
        if (!used.size) { ranges = null; status.textContent = "Назначьте хотя бы одну ось."; return; }
        sampling = true;
        capture(pad);
        calibrate.textContent = "Сохранить нейтраль";
        status.textContent = "Проведите ручки до упоров, затем отпустите в нейтраль, газ на минимум. Сохраните нейтраль.";
        return;
      }
      capture(pad);
      for (const [name, r] of Object.entries(ranges)) {
        r.zero = pad.axes[r.axis];
        const up = r.high - r.zero, down = r.zero - r.low;
        const ready = name === "throttle" ? (r.reverse ? down : up) > 0.15 : Math.min(up, down) > 0.15;
        if (!ready) {
          status.textContent = labels[name] + " — проверьте полный ход, нейтраль, а для газа также направление оси.";
          return;
        }
      }
      sampling = false;
      enable.disabled = false;
      calibrate.textContent = "Калибровать";
      status.textContent = "Калибровка сохранена для этого подключения.";
    };
    enable.onclick = () => {
      if (enabled) { suspend(); return; }
      refresh();
      if (!current() || !ranges || sampling) return;
      const values = read(current());
      if (!values || Object.values(values).some(v => v !== 0)) {
        status.textContent = "Верните ручки в нейтраль и газ на минимум, затем включите управление.";
        return;
      }
      enabled = true;
      enable.textContent = "Выключить управление";
      status.textContent = "Управление с пульта включено.";
    };
    window.addEventListener("gamepadconnected", refresh);
    window.addEventListener("gamepaddisconnected", e => {
      if (selected?.index === e.gamepad.index) {
        configure(null);
        device.value = "";
        signature = undefined;
        refresh();
        status.textContent = "Пульт отключён. После подключения выберите устройство заново.";
      } else refresh();
    });
    refresh();
    return { suspend, sample(blocked) {
      if (!selected && !document.getElementById("field-controller").open) return null;
      refresh();
      const pad = current();
      if (!pad) return null;
      if (blocked) { suspend(); return null; }
      if (sampling) capture(pad);
      if (!enabled) return null;
      const values = read(pad);
      if (!values) suspend("Ось недоступна. Проверьте подключение пульта.");
      return values;
    }};
  }
  root.VZ.fieldController = {create};
})(globalThis);
