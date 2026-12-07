(function (root) {
  "use strict";
  const VZ = root.VZ;
  const standard = {
    fuse: ["01", "Фюзеляж"], wingL: ["02", "Левая консоль"], wingR: ["03", "Правая консоль"],
    upperWingL: ["04", "Верхняя левая консоль"], upperWingR: ["05", "Верхняя правая консоль"],
    htail: ["06", "Стабилизатор"], vtail: ["07", "Киль"], prop: ["08", "Мотор и винт"],
    "prop-battery-estimate": ["09", "Аккумулятор"], gear: ["10", "Шасси"],
    ballast: ["11", "Балласт"], interplaneStruts: ["12", "Межкрыльевые стойки"],
    attachment: ["13", "Импортированная деталь"]
  };
  const tools = {
    paper: ["Линейка", "Ровная поверхность"],
    foam: ["Линейка", "Угольник", "Коврик и нож под присмотром учителя"],
    wood: ["Линейка", "Угольник", "Стапель", "Наждачная бумага", "Инструмент для раскроя дерева под присмотром учителя"]
  };
  const materialNames = {
    paper: "Бумага и рейка", foam: "Пеноматериал", balsa: "Бальза",
    plastic: "Пластик", rubber: "Резина", steel: "Сталь", custom: "Не указан"
  };
  const mm = value => Number((value * 1000).toFixed(3));
  const deg = value => Number((value * 180 / Math.PI).toFixed(2));
  const vector = (v, convert = mm) => ["x", "y", "z"].map(axis => convert(v[axis]));
  const copy = value => JSON.parse(JSON.stringify(value));
  function revisionOf(model) {
    const { eduProjectId, ...design } = model;
    return VZ.workshopMeasurements.revision(model)?.id || VZ.workshopMeasurements.revisionKey(design);
  }
  const positions = model => new Map((model.parts || []).map(part => part.id)
    .sort().map((id, index) => [id, String(21 + index)]));
  const nativeNumber = id => standard[id]?.[0] || "";
  const nameOf = (model, id) => standard[id]?.[1] || (model.parts || []).find(p => p.id === id)?.name || id;

  // The authored folding diagrams apply to their original physical model only.
  function paperPlan(model) {
    if (!model.paperSourceId || model.skin.id !== "paper" || model.paperSourceId === "ring-wing") return null;
    const plane = VZ.paperPlanesData?.find(item => item.id === model.paperSourceId);
    if (!plane?.steps?.length || !VZ.studioBlender) return null;
    const reference = VZ.studioBlender.paperPlaneToModel(plane, {
      gsm: model.paperGsm, paperClip: model.ballast.mass === .0005
    });
    const structure = m => ({
      fuselage: m.fuselage, wing: m.wing, upperWing: m.upperWing, tail: m.tail, prop: m.prop,
      ballast: m.ballast, gear: m.gear, parts: m.parts, attachment: m.attachment, wiring: m.wiring
    });
    const key = VZ.workshopMeasurements.revisionKey;
    return key(structure(reference)) === key(structure(model)) ? plane : null;
  }

  function numberOf(model, id, paper = paperPlan(model)) {
    if (paper && ["fuse", "wingL", "wingR"].includes(id)) return "01";
    return nativeNumber(id) || positions(model).get(id) || "";
  }

  function issue(code, text, resolve) {
    return { code, text, resolve };
  }

  function stockRecipe(part) {
    const medium = { foam: "foam", balsa: "wood" }[part.material];
    if (!medium || !["box", "sketch"].includes(part.type) || part.cad || part.sparPath) return null;
    const { x, y, z } = part.size;
    if (medium === "foam" && z >= Math.min(x, y) / 2) return null;
    const blank = VZ.partGeometry.solidInput(part, [], []);
    return {
      medium, thickness: mm(blank.thicknessM),
      outline: blank.profile.map(([px, py]) => [mm(px), -mm(py)]),
      instruction: medium === "foam"
        ? "Перенесите контур на лист нужной толщины и вырежьте деталь."
        : "Сверьте размеры с листом раскроя. Разметьте заготовку и обработайте кромки."
    };
  }

  function dimensionsOf(part) {
    const cad = VZ.partGeometry.activeCad(part);
    if (!cad) return vector(part.size);
    const limits = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]];
    cad.mesh.vertices.forEach((value, index) => {
      const range = limits[index % 3];
      range[0] = Math.min(range[0], value);
      range[1] = Math.max(range[1], value);
    });
    return limits.map(([low, high]) => mm(high - low));
  }

  function standardParts(m, mass) {
    const C = VZ.core, g = C.wingGeometry(m), f = m.fuselage;
    const result = [];
    function add(id, size, parent = "", medium = materialNames[m.skin.id], quantity = 1) {
      result.push({ id, number: nativeNumber(id), name: nameOf(m, id), size, medium, quantity, parent, issues: [] });
    }
    if (C.hasFuselage(m)) add("fuse", [mm(f.length), mm(f.width), mm(f.height)]);
    function wings(geometry, prefix) {
      for (const [side, suffix] of [["left", "L"], ["right", "R"]]) {
        if (geometry[side]?.area > 0)
          add(prefix + suffix, [mm(geometry[side].reach), mm(geometry.rootChord), mm(geometry.tipChord)], "fuse", materialNames[m.skin.id]);
      }
    }
    wings(g, "wing");
    if (m.upperWing?.installed) wings(C.upperWingGeometry(m), "upperWing");
    if (m.tail.installed) {
      add("htail", [mm(m.tail.hSpan), mm(m.tail.hChord)], "fuse");
      add("vtail", [mm(m.tail.vHeight)], "fuse");
    }
    if (mass?.parts.some(term => term.id === "interplaneStruts" && term.m > 0))
      add("interplaneStruts", [], "wingL", materialNames[m.skin.id]);
    if (m.prop.installed) {
      const profile = VZ.drivePassports?.get(m.prop.passportId);
      add("prop", profile ? [mm(profile.motorDiameter), mm(profile.overallLength), mm(profile.propDiameter)] : [], "fuse", "Силовая установка");
      result.at(-1).motor = {
        name: profile ? VZ.drivePassports.label(profile) : "Ручная настройка",
        thrust: C.propThrust(m.prop, 1),
        x: mm(m.prop.x),
        motorG: mm(profile?.motorKg ?? m.prop.motorMass),
        propeller: profile?.propeller || "Лопастей: " + m.prop.blades,
        source: profile ? "Паспорт · статическая тяга" : "Введено в конструкторе"
      };
      const separate = VZ.drivePassports?.hasBattery(m) || m.parts.some(p => p.catalogId === "battery");
      if (!separate && m.prop.batteryMass > 0) {
        add("prop-battery-estimate", [], "fuse", "АКБ");
        result.at(-1).massNote = "Оценка " + mm(m.prop.batteryMass) + " г";
        result.at(-1).issues.push(issue("battery-placement", "Записана масса АКБ. Деталь и её крепление ещё не заданы.",
          "Добавьте подходящую батарею в модель и проверьте расположение и доступ."));
      }
    }
    if (m.ballast.mass > 0) {
      add("ballast", [], "fuse", "Груз");
      result.at(-1).massNote = "Задано " + mm(m.ballast.mass) + " г · X " + mm(m.ballast.x) + " мм";
    }
    if (m.gear.installed && !VZ.gearAssembly?.active(m)) add("gear", [], "fuse", "Готовый узел");
    if (m.attachment) {
      const limits = ["x","y","z"].map(axis => m.attachment.vertices.map(v => v[axis]));
      add("attachment", limits.map(values => mm(Math.max(...values) - Math.min(...values))), "", "Не указан");
      result.at(-1).name = m.attachment.name || standard.attachment[1];
    }
    for (const row of result) {
      if (["prop-battery-estimate", "ballast"].includes(row.id)) continue;
      if (row.id === "prop" || row.id === "gear") {
        row.issues.push(issue("hardware-mount", "Требуется способ крепления готового узла.",
          "Проверьте крепление в конструкторе и на сухой примерке."));
      } else {
        row.issues.push(issue("missing-stock", "Указана форма модели. Заготовка и её толщина требуют уточнения.",
          "Сделайте нужную заготовку из бруска или плоского эскиза с точными размерами и материалом."));
      }
      if (row.parent) row.issues.push(issue("placement-only", "Есть положение в проекте. Способ соединения ещё нужно задать.",
        "Уточните стык и проверьте прилегание деталей перед фиксацией."));
    }
    return result;
  }

  function relation(part, model) {
    if (part.joint) return { parent: part.joint.parentId, kind: "Соединение деталей",
      offset: vector(part.joint.offset), rotation: vector(part.joint.rotation, deg), anchor: !!part.joint.anchor };
    if (part.mount) {
      const parent = ({ fuselage: "fuse", motorRear: "prop", tail: "htail" })[part.mount.surface] || part.mount.surface;
      const valid = !!VZ.partGeometry.mountPoint(model, part.mount, part);
      return { parent, kind: "Привязка к поверхности", station: part.mount.station, offset: vector(part.mount.offset), valid };
    }
    return { parent: "", kind: "" };
  }

  function sequence(parts, baseId) {
    const byId = new Map(parts.map(row => [row.id, row]));
    const order = [], visited = new Set(), stack = [];
    function visit(row) {
      if (visited.has(row.id)) return;
      const loop = stack.indexOf(row.id);
      if (loop !== -1) {
        for (const id of stack.slice(loop)) byId.get(id).issues.push(issue("cycle", "Соединения образуют цикл.",
          "Разорвите одно соединение и выберите ведущую деталь."));
        return;
      }
      stack.push(row.id);
      if (row.parent) {
        const parent = byId.get(row.parent);
        if (parent && row.valid !== false) visit(parent);
        else row.issues.push(issue("missing-support", "Опора отсутствует.",
          "Поставьте нужную деталь или выберите другую опору в конструкторе."));
      } else if (row.id !== baseId) {
        row.issues.push(issue("isolated", "Деталь стоит отдельно.",
          "Выберите «Привязать к поверхности» или соедините её с ведущей деталью."));
      }
      stack.pop();
      visited.add(row.id);
      order.push(row);
    }
    for (const row of parts) visit(row);
    return order;
  }

  function plan(model) {
    const C = VZ.core, revision = revisionOf(model), paper = paperPlan(model);
    let mass;
    try { mass = C.massProps(model); } catch { mass = null; }
    if (paper) {
      const paperMass = VZ.paperPlanes.calcMass(model.paperGsm, model.ballast.mass > 0);
      return { model, revision, paper, kind: "paper", parts: [{
        id: "fuse", number: "01", name: "Лист А4", size: [210, 297], medium: "Бумага " + (model.paperGsm || 80) + " г/м²",
        quantity: 1, issues: [], parent: ""
      }], mass, paperMass, tools: tools.paper };
    }
    const nums = positions(model), physicalFuselage = C.hasFuselage(model);
    const parts = standardParts(model, mass);
    for (const part of model.parts) {
      const connection = relation(part, model), recipe = stockRecipe(part);
      const row = {
        id: part.id, number: nums.get(part.id), name: part.name, quantity: 1, size: dimensionsOf(part),
        medium: materialNames[part.material] || "Не указан", recipe, issues: [], own: true, ...connection
      };
      const hardware = VZ.equipmentPassports?.get(part.catalogId) || VZ.gearRetainers?.profile(part.catalogId);
      if (hardware) {
        row.medium = "Готовая деталь · " + (hardware.name || part.name);
        row.massNote = part.mass === null ? "" : mm(part.mass) + " г · масса детали в проекте";
      } else if (part.material === "custom") {
        row.issues.push(issue("unknown-material", "Материал не задан.",
          "Выберите материал в инспекторе детали и сверьте размеры заготовки."));
      } else if (!recipe) {
        row.issues.push(issue("unsupported-shape", "Для этой формы нет готового раскроя.",
          "Откройте сечение для проверки размеров. Для раскроя подготовьте плоский эскиз или технологический чертёж."));
      }
      if (part.supportConflict)
        row.issues.push(issue("lost-support", "Ранее заданное крепление потеряно.",
          "Верните крепление в инспекторе или выберите новую опору."));
      if (row.parent && !row.anchor) row.issues.push(issue("check-contact", "Ориентир стыка задан. Проверьте контакт и способ фиксации.",
        "Примерьте детали насухо. При необходимости соедините их по граням."));
      parts.push(row);
    }
    let baseId = "fuse";
    if (!physicalFuselage) {
      // An isolated piece or a second disconnected assembly still needs attention.
      const bases = parts.filter(row => row.own && !row.parent && (parts.length === 1 ||
        parts.some(child => child.parent === row.id && child.valid !== false)));
      baseId = bases.length === 1 ? bases[0].id : null;
      const modelParts = new Map(model.parts.map(part => [part.id, part]));
      const foam = new Set(parts.filter(row => row.recipe?.medium === "foam").map(row => row.id));
      for (const row of parts) {
        if (!row.anchor || !foam.has(row.id) || !foam.has(row.parent)) continue;
        row.foamJoin = VZ.partGeometry.jointFacesTouch(modelParts.get(row.id), modelParts.get(row.parent), model);
        if (!row.foamJoin) row.issues.push(issue("contact-gap", "Грани не соприкасаются у отметки соединения.",
          "Совместите грани детали с опорой и снова проверьте примерку."));
      }
    }
    const steps = sequence(parts, baseId);
    const methods = [...new Set(parts.map(row => row.recipe?.medium).filter(Boolean))];
    const materialTools = [...new Set(["Линейка", "Ровная поверхность", "Весы для замера", ...methods.flatMap(method => tools[method])])];
    if (parts.some(row => row.foamJoin)) materialTools.push("Клей, совместимый с выбранным пеноматериалом");
    const issues = parts.flatMap(row => row.issues.map(problem => ({ ...problem, id: row.id, number: row.number })));
    if (!parts.length) issues.push(issue("empty-project", "В проекте пока нет деталей.",
      "Добавьте заготовку в конструкторе."));
    if (model.paperSourceId) issues.push(issue("no-folds", "К текущей геометрии нет схемы сгибов.",
      "Выберите исходную модель в «Бумажных самолётах» или спроектируйте отдельные плоские детали."));
    return { model, revision, parts, steps, baseId, mass, kind: "assembly", tools: materialTools, issues };
  }

  function cutContours(plan) {
    let x = 0;
    return plan.parts.filter(part => part.recipe).map(part => {
      const outline = part.recipe.outline, left = Math.min(...outline.map(point => point[0]));
      const w = Math.max(...outline.map(point => point[0])) - left;
      const points = outline.map(([px, py]) => [px - left + x, py]);
      x += w + 25;
      return { id: part.id, number: part.number, name: part.name, points };
    });
  }


  const esc = value => VZ.edu.escape(String(value ?? ""));
  const fnum = value => value.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
  const sizes = values => values.length ? values.map(fnum).join(" × ") + " мм" : "Уточнить";
  const marked = row => "№" + row.number + " " + row.name;

  function partTable(parts) {
    return '<div class="fab-scroll"><table><thead><tr><th>№</th><th>Деталь</th><th>Кол.</th><th>Материал</th><th>Размеры</th></tr></thead><tbody>' +
      parts.map(row => '<tr data-fab-part="' + esc(row.id) + '"><th scope="row">' + row.number + '</th><td>' + esc(row.name) +
        (row.massNote ? '<small>' + esc(row.massNote) + '</small>' : '') +
        '</td><td>' + row.quantity + '</td><td>' + esc(row.medium) + '</td><td>' + sizes(row.size) +
        (["wingL","wingR","upperWingL","upperWingR"].includes(row.id) ? '<small>Полуразмах, хорды корня и конца</small>' : '') +
        '</td></tr>').join("") + '</tbody></table></div>';
  }

  function stockDiagram(row) {
    if (!row.recipe) return "";
    const points = row.recipe.outline;
    const xs = points.map(([x])=>x), ys = points.map(([,y])=>y);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    const width = Math.max(...xs)-x0, height = Math.max(...ys)-y0;
    const scale = Math.min(80/width,24/height,1);
    const outline = points.map(([x,y])=>[(5+(x-x0)*scale).toFixed(3),(10+(y-y0)*scale).toFixed(3)].join(",")).join(" ");
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 154 43" class="fab-stock-diagram" role="img" '+
      'data-diagram-stock="' + esc(row.id) + '" aria-label="Контур заготовки №' + esc(row.number) + '">'+
      '<rect x=".4" y=".4" width="153.2" height="42.2" rx="1.5" fill="#fff" stroke="#b7c6cc" stroke-width=".3"/>'+
      '<text x="5" y="6.5" font-family="Arial, sans-serif" font-size="3.6" fill="#183340">Заготовка №'+esc(row.number)+
      '</text><polygon points="'+outline+'" fill="#eaf4ef" stroke="#006e68" stroke-width=".5"/>'+
      '<text x="90" y="16" font-family="Arial, sans-serif" font-size="3.55" fill="#183340">'+fnum(width)+' × '+fnum(height)+
      ' мм</text><text x="90" y="23" font-family="Arial, sans-serif" font-size="3.55" fill="#183340">Толщина '+fnum(row.recipe.thickness)+
      ' мм</text><text x="5" y="39" font-family="Arial, sans-serif" font-size="3.4" fill="#183340">Обзор · размеры для раскроя на листе 1:1</text></svg>';
  }

  function stepsHtml(guide, drawing) {
    if (guide.paper) return '<ol class="fab-steps">' + guide.paper.steps.map((step, i) =>
      '<li data-fab-step="fuse"><strong>№01 · ' + esc(step.title) + '</strong><p>' + esc(step.text) + '</p>' +
      VZ.paperPlanes.stepSvg(guide.paper, i, {}).replace("<svg ", '<svg data-diagram-part="fuse" ') + '</li>').join("") + '</ol>';
    const byId = new Map(guide.parts.map(row => [row.id, row]));
    return '<ol class="fab-steps">' + guide.steps.map(row => {
      const parent = byId.get(row.parent), blocked = row.issues.some(entry => ["cycle","missing-support","lost-support"].includes(entry.code));
      let action = row.recipe ? row.recipe.instruction :
        row.motor ? "Подготовьте выбранный мотор и винт. Части силовой установки проверьте по их паспортам." :
        row.issues.length ? "Уточните заготовку и способ сборки." : "Сверьте положение и параметры в модели.";
      if (row.id === "fuse") action += " На примерке используйте продольную ось корпуса.";
      else if (row.id === guide.baseId && guide.parts.length > 1) action += " Используйте эту деталь как опору при примерке.";
      if (parent && !blocked)
        action += " Примерьте к №" + parent.number + " «" + parent.name + "»" + (row.kind ? " · " + row.kind + "." : " по чертежу.");
      if (!blocked && row.foamJoin)
        action += " После сухой примерки склейте соприкасающиеся грани клеем для выбранного пеноматериала.";
      if (!blocked && row.parent && drawing?.named.get(row.id)?.inside)
        action += " Проверьте доступ к этому узлу до закрытия обшивки.";
      if (blocked) action = "Уточните соединение перед примеркой.";
      const info = row.rotation ? "Смещение в осях опоры " + row.offset.map(fnum).join(" / ") +
        " мм · поворот " + row.rotation.map(fnum).join(" / ") + "°." :
        Number.isFinite(row.station) ? "Позиция по опоре " + fnum(row.station * 100) + "%." : "";
      return '<li data-fab-step="' + esc(row.id) + '"><strong>' + esc(marked(row)) + '</strong><p>' +
        esc(action) + '</p>' + (info ? '<small>' + esc(info) + '</small>' : '') +
        VZ.projectViews.step(guide.model,drawing,blocked?{...row,parent:""}:row) + stockDiagram(row) + '</li>';
    }).join("") + '</ol>';
  }

  function content(guide, print = false) {
    const measured = guide.model.eduProjectId && VZ.workshop?.summary?.(guide.model.eduProjectId).measurements.find(
      record => record.modelKey === VZ.workshopMeasurements.revisionKey(guide.model));
    let drawing = null;
    try { if (!guide.paper) drawing=VZ.projectViews.scene(guide.model); } catch { /* keep the guide for unsupported assembly geometry */ }
    const warnings = guide.issues || [];
    const motor = guide.parts.find(part => part.motor)?.motor;
    const stock = guide.parts.filter(part => part.recipe);
    const mass = guide.paperMass ? guide.paperMass.totalMassG : guide.mass && guide.mass.total * 1000;
    const balance = guide.paper || !guide.mass?.total ? null : guide.mass.cgX * 1000;
    const balanceDatum = VZ.core.hasFuselage(guide.model) ? "от носа" : "по оси X от начала координат";
    const paperClip = guide.paper && guide.model.ballast.mass > 0;
    const head = '<header class="fab-title"><div><h2 id="ws-guide-title">Сборка</h2><p><b>' + esc(guide.model.name) +
      '</b> · ред. <code>' + esc(guide.revision) + '</code></p></div>' +
      (!print ? '<div class="edu-actions"><button type="button" class="btn btn-primary" id="ws-guide-print">Печать / PDF</button>' +
        (guide.paper || stock.length ? '<button type="button" class="btn btn-ghost" id="ws-guide-cut">' +
          (guide.paper ? 'Сгибы · A4 1:1' : 'Раскрой заготовок · A4 1:1') + '</button>' : '') + '</div>' : '') + '</header>';
    const materials = '<h3>Материалы и инструменты</h3><p>' + esc(guide.tools.join(" · ")) +
      (paperClip ? " · Скрепка 0,5 г" : "") + '</p>' +
      (stock.length ? '<ul class="fab-stock">' + stock.map(row => '<li>' + esc(marked(row)) + ' · ' +
        esc(row.medium) + ' · толщина ' + fnum(row.recipe.thickness) + ' мм</li>').join("") + '</ul>' : '');
    const missing = warnings.length ? '<details class="fab-issues" open><summary>Что нужно уточнить · ' + warnings.length +
      '</summary><ul>' + warnings.map(problem => '<li data-fab-issue="' + esc(problem.code) + '"><b>' +
        (problem.number ? "№" + esc(problem.number) + " · " : "") + esc(problem.text) + '</b> ' +
        esc(problem.resolve) + (!print && problem.id ? ' <button type="button" class="btn btn-ghost btn-sm" data-fab-edit="' +
          esc(problem.id) + '">Открыть деталь №' + esc(problem.number) + '</button>' : "") + '</li>').join("") + '</ul></details>' : "";
    const checks = '<h3>Проверка перед испытанием</h3><ul class="fab-checks"><li>' +
      (guide.paper ? "Сравните сгибы и убедитесь, что кромки сходятся." :
        "Выполните сухую примерку и проверьте прилегание деталей.") + '</li>' +
      '<li>Сравните левую и правую стороны с чертежом. Для заданной асимметрии сверьте каждую сторону с её размерами.</li>' +
      '<li>Масса по расчёту ' + (Number.isFinite(mass) ? fnum(mass) + " г" : "требует уточнения") +
      (measured ? " · измерено " + fnum(measured.mass) + " г" : " · измерено ______ г") +
      (Number.isFinite(balance) ? ". Расчётный ЦМ " + balanceDatum + " " + fnum(balance) + " мм" : "") +
      ". Измеренный ЦМ " + balanceDatum + " ______ мм." +
      (guide.paper ? " Сверьте центровку по схеме бумажной модели." : "") + '</li></ul>';
    return head + (warnings.length ? '<p class="fab-status">Есть уточнения перед изготовлением.</p>' :
      '<p class="fab-status">Для этой редакции есть схема изготовления. Проверьте размеры и примерку.</p>') +
      '<h3>Ведомость деталей</h3>' + partTable(guide.parts) + materials +
      (motor ? '<h3>Силовая установка · №08</h3><p>' + esc(motor.name + " · " + motor.propeller) + " · " +
        fnum(motor.thrust) + " Н · " + fnum(motor.motorG) + " г · X " + fnum(motor.x) + " мм · " + esc(motor.source) + '</p>' : '') +
      '<h3>' + (guide.paper ? "Шаги сгиба · №01" : "Порядок сборки") + '</h3>' + stepsHtml(guide,drawing) +
      checks + missing;
  }

  function openPrint(html) {
    const page = root.open("", "_blank");
    if (!page) {
      VZ.ui.toast("Разрешите окно предварительного просмотра.");
      return;
    }
    page.document.write(html);
    page.document.close();
    setTimeout(() => page.print(), 250);
  }

  function guideDocument(guide) {
    const styles = '@page{size:A4;margin:12mm}body{font:10pt sans-serif;color:#17212b;margin:0}h2,h3,p{margin:.4em 0}' +
      'h3{break-after:avoid}table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{padding:4px;border:1px solid #a7b4bd;text-align:left;overflow-wrap:anywhere}' +
      'th:nth-child(1),th:nth-child(3){width:8%}tr,li{break-inside:avoid}thead{display:table-header-group}' +
      'small{display:block}ol,ul{padding-left:5mm}.fab-steps svg{height:38mm;max-width:100%;display:block;margin:1mm 0}' +
      '.fab-steps .fab-step-diagram,.fab-steps .fab-stock-diagram{width:145mm;height:auto}.fab-issues summary{font-weight:bold;break-after:avoid}';
    return '<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Сборка ' + esc(guide.model.name) +
      ' · ' + esc(guide.revision) + '</title><style>' + styles + '</style></head><body data-revision="' + esc(guide.revision) + '">' +
      content(guide, true) + '</body></html>';
  }

  function printCut(guide) {
    if (!guide.paper) {
      const title = guide.model.name + " · раскрой заготовок";
      openPrint(VZ.drawing.buildCutPages(cutContours(guide), title, guide.revision).html);
      return;
    }
    const svg = VZ.paperPlanes.templateSvg(guide.paper, { gsm: guide.model.paperGsm })
      .replace("</svg>", '<text x="11" y="287" font-size="3" data-cut-id="fuse">№01 · ред. ' + esc(guide.revision) + '</text></svg>');
    openPrint('<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Сгибы №01 · ' +
      esc(guide.model.name) + '</title><style>@page{size:A4;margin:0}html,body{margin:0}svg{position:absolute;inset:0;display:block}</style></head>' +
      '<body data-revision="' + esc(guide.revision) + '">' + svg + '</body></html>');
  }

  function panel(host, model) {
    if (!host) return;
    const fresh = () => plan(copy(VZ.ui.State.model));
    host.innerHTML = content(plan(copy(model)));
    host.querySelector("#ws-guide-print").onclick = () => openPrint(guideDocument(fresh()));
    const print = host.querySelector("#ws-guide-cut");
    if (print) print.onclick = () => {
      try { printCut(fresh()); } catch (error) { VZ.ui.toast(error.message); }
    };
    for (const button of host.querySelectorAll("[data-fab-edit]")) {
      button.onclick = () => {
        const id = button.dataset.fabEdit, selection = ({ fuse: "fuselage", interplaneStruts: "upperWing" })[id] || id;
        VZ.ui.State.selection = nativeNumber(id) ? selection : "custom-" + id;
        VZ.ui.go("builder");
        document.getElementById("studio-part")?.focus();
      };
    }
  }

  VZ.fabrication = { revisionOf, numberOf, nameOf, plan: model => plan(copy(model)),
    printable: model => guideDocument(plan(copy(model))), cutContours, panel };
})(globalThis);
