/* ============================================================
   ВЗЛЁТ LAB · ПЛАН КРЫЛА (геометрия контура)

   Чистый модуль без DOM: из узлов с ручками Безье получает
   замкнутый контур крыла и все величины, которые нужны физике,
   рендеру и чертежу — площадь, размах, САХ, удлинение, стреловидность.

   Раньше крыло описывалось четырьмя числами (размах, две хорды,
   стреловидность), и любая форма сводилась к трапеции. Теперь
   контур — источник правды, а трапеция получается из него.

   Единицы: узлы хранятся в миллиметрах (так удобнее в редакторе),
   наружу все размеры отдаются в метрах — как в остальном ядре.
   ============================================================ */
(function (root) {
  "use strict";
  const VZ = (root.VZ = root.VZ || {});

  const MM = 0.001;
  const PER_SEG = 18; // отсчётов на сегмент Безье
  const CHORD_SLICES = 400;

  /* ---------------- узлы ---------------- */

  /** Узел контура. in/out — смещения ручек относительно узла. */
  function makeNode(x, y, type, inX, inY, outX, outY) {
    return {
      x: x, y: y,
      type: type || "corner",
      in: { x: inX || 0, y: inY || 0 },
      out: { x: outX || 0, y: outY || 0 }
    };
  }

  const nodeIn = (n) => ({ x: n.x + n.in.x, y: n.y + n.in.y });
  const nodeOut = (n) => ({ x: n.x + n.out.x, y: n.y + n.out.y });

  /**
   * Трапеция: половина размаха и хорды в миллиметрах, стреловидность в градусах.
   * Узлы описывают контур целиком — обе половины. Так площадь, САХ и
   * проверки считаются по одному и тому же массиву, без скрытого
   * домножения на два, которое легко забыть.
   */
  function fromTrapezoid(opts) {
    const half = opts.halfSpan;
    const rootC = opts.rootChord;
    const tipC = opts.tipChord;
    const sweep = (opts.sweep || 0) * Math.PI / 180;
    const tipShift = half * Math.tan(sweep);
    return {
      unit: "mm",
      symmetric: true,
      closed: true,
      nodes: [
        makeNode(0, 0, "corner"),                        // передняя кромка у корня
        makeNode(tipShift, half, "corner"),              // передняя кромка, законцовка справа
        makeNode(tipShift + tipC, half, "corner"),       // задняя кромка, законцовка справа
        makeNode(rootC, 0, "corner"),                    // задняя кромка у корня
        makeNode(tipShift + tipC, -half, "corner"),      // задняя кромка, законцовка слева
        makeNode(tipShift, -half, "corner")              // передняя кромка, законцовка слева
      ]
    };
  }

  /**
   * Индекс узла, зеркального данному относительно оси y = 0.
   * Нужен редактору: при включённой симметрии правка одной половины
   * повторяется на другой. Узел на оси — сам себе пара (возвращает i).
   */
  function mirrorIndex(pf, i) {
    const nodes = pf.nodes || [];
    const n = nodes[i];
    if (!n) return -1;
    if (Math.abs(n.y) < 1e-6) return i;
    for (let j = 0; j < nodes.length; j++) {
      if (j === i) continue;
      const m = nodes[j];
      if (Math.abs(m.x - n.x) < 0.5 && Math.abs(m.y + n.y) < 0.5) return j;
    }
    return -1;
  }

  /** Копия контура (глубокая) — для истории отмен. */
  function clone(pf) {
    return JSON.parse(JSON.stringify(pf));
  }

  /* ---------------- кривые ---------------- */

  /** Точка кубической кривой. */
  function cubic(p0, c1, c2, p1, t) {
    const u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return {
      x: a * p0.x + b * c1.x + c * c2.x + d * p1.x,
      y: a * p0.y + b * c1.y + c * c2.y + d * p1.y
    };
  }

  /** Сегмент между двумя узлами: прямая, если ручки нулевые. */
  function segment(a, b, per) {
    const n = per || PER_SEG;
    const p0 = { x: a.x, y: a.y };
    const p1 = { x: b.x, y: b.y };
    const c1 = nodeOut(a);
    const c2 = nodeIn(b);
    // Безье с нулевыми ручками вырождается в прямую — не тратим отсчёты.
    const flat = !a.out.x && !a.out.y && !b.in.x && !b.in.y;
    const count = flat ? 1 : n;
    const out = [];
    for (let i = 0; i < count; i++) out.push(cubic(p0, c1, c2, p1, i / count));
    return out;
  }

  /** Замкнутый контур в виде ломаной (без повтора первой точки). */
  function flatten(pf, per) {
    const nodes = pf.nodes || [];
    if (nodes.length < 2) return [];
    const out = [];
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      const b = nodes[(i + 1) % nodes.length];
      const seg = segment(a, b, per);
      for (const p of seg) out.push(p);
    }
    return out;
  }

  /**
   * Путь для SVG по контуру. map переводит координаты контура в координаты
   * листа — так один и тот же контур попадает и в чертёж, и в редактор.
   */
  function svgPath(pf, map) {
    const nodes = (pf && pf.nodes) || [];
    if (nodes.length < 2) return "";
    const P = (p) => { const q = map(p); return q.x.toFixed(2) + " " + q.y.toFixed(2); };
    let d = "M " + P(nodes[0]);
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1], b = nodes[i];
      d += " C " + P(nodeOut(a)) + " " + P(nodeIn(b)) + " " + P(b);
    }
    const a = nodes[nodes.length - 1], b = nodes[0];
    d += " C " + P(nodeOut(a)) + " " + P(nodeIn(b)) + " " + P(b) + " Z";
    return d;
  }

  /** Площадь многоугольника по формуле шнуровки, мм². */
  function polygonArea(pts) {
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      s += a.x * b.y - b.x * a.y;
    }
    return Math.abs(s) / 2;
  }

  /* ---------------- хорды и сводка ---------------- */

  /** Пересечения контура с горизонталью y: [xLeft, xRight] или null. */
  function chordAt(pts, y) {
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const dy = b.y - a.y;
      if (Math.abs(dy) < 1e-12) {
        if (Math.abs(a.y - y) < 1e-9) { xs.push(a.x, b.x); }
        continue;
      }
      const t = (y - a.y) / dy;
      if (t >= 0 && t <= 1) xs.push(a.x + t * (b.x - a.x));
    }
    if (xs.length < 2) return null;
    return [Math.min.apply(null, xs), Math.max.apply(null, xs)];
  }

  /**
   * Сводка по контуру. Всё в метрах — единицы ядра.
   * mac считается как ∫c²dy / ∫c dy: формула годится для любой формы,
   * а не только для трапеции.
   */
  function summary(pf) {
    const pts = flatten(pf);
    if (pts.length < 3) return null;

    let yMin = Infinity, yMax = -Infinity;
    for (const p of pts) { if (p.y < yMin) yMin = p.y; if (p.y > yMax) yMax = p.y; }
    const heightMm = yMax - yMin;

    const areaMm2 = polygonArea(pts);
    const spanM = heightMm * MM;
    const areaM2 = areaMm2 * MM * MM;

    // Интегралы по высоте контура.
    let intC = 0, intC2 = 0;
    const dy = heightMm / CHORD_SLICES;
    for (let i = 0; i < CHORD_SLICES; i++) {
      const y = yMin + (i + 0.5) * dy;
      const c = chordAt(pts, y);
      if (!c) continue;
      const w = c[1] - c[0];
      intC += w * dy;
      intC2 += w * w * dy;
    }

    const macMm = intC > 1e-9 ? intC2 / intC : 0;
    const ar = areaM2 > 1e-12 ? (spanM * spanM) / areaM2 : NaN;

    // Хорды у корня и у законцовки — по крайним сечениям.
    // Корень — сечение у оси симметрии (y = 0), если крыло её пересекает.
    const rootY = yMin < 0 && yMax > 0 ? 0 : (Math.abs(yMin) < Math.abs(yMax) ? yMin : yMax);
    const tipY = Math.abs(yMax) >= Math.abs(yMin) ? yMax : yMin;
    const inset = Math.max(0.5, heightMm * 0.001);
    const cMid = chordAt(pts, yMin + heightMm * 0.5);
    const cRoot = chordAt(pts, rootY) || chordAt(pts, rootY === yMin ? rootY + inset : rootY - inset);
    const cTip = chordAt(pts, tipY - Math.sign(tipY - rootY || 1) * inset) || chordAt(pts, tipY);

    // Передняя кромка: x при корне и при законцовке. Стреловидность —
    // наклон линии передней кромки, положительная назад.
    const leRoot = cRoot ? cRoot[0] : (cMid ? cMid[0] : 0);
    const leTip = cTip ? cTip[0] : leRoot;
    // Стреловидность — наклон передней кромки от корня к законцовке,
    // поэтому делим на расстояние корень→законцовка, а не на полный размах.
    const leRun = Math.abs(tipY - rootY);
    const sweepRad = leRun > 1e-9 ? Math.atan2(leTip - leRoot, leRun) : 0;

    const half3 = (cRoot && cTip) ? (cRoot[1] - cRoot[0]) : (cMid ? cMid[1] - cMid[0] : 0);

    return {
      // длины в метрах
      span: spanM,
      half: spanM / 2,
      area: areaM2,
      mac: macMm * MM,
      ar: ar,
      sweep: sweepRad,
      rootChord: (cRoot ? cRoot[1] - cRoot[0] : half3) * MM,
      tipChord: (cTip ? cTip[1] - cTip[0] : 0) * MM,
      // контур в метрах для рендера и чертежа
      outline: pts.map((p) => ({ x: p.x * MM, y: p.y * MM })),
      yMin: yMin * MM,
      yMax: yMax * MM,
      leRoot: leRoot * MM,
      leTip: leTip * MM
    };
  }

  /* ---------------- проверки ---------------- */

  function segIntersect(a, b, c, d) {
    const d1 = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const d2 = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x);
    const d3 = (d.x - c.x) * (a.y - c.y) - (d.y - c.y) * (a.x - c.x);
    const d4 = (d.x - c.x) * (b.y - c.y) - (d.y - c.y) * (b.x - c.x);
    return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
  }

  /** Самопересечение контура. Возвращает пару индексов рёбер или null. */
  function findSelfIntersection(pts) {
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue; // соседние через замыкание
        const c = pts[j], d = pts[(j + 1) % n];
        if (segIntersect(a, b, c, d)) return [i, j];
      }
    }
    return null;
  }

  /**
   * Проверка перед применением. Возвращает {ok, errors[{code, text}]}.
   * Тексты — для человека: что случилось, почему, что делать.
   */
  function validate(pf) {
    const errors = [];
    const nodes = (pf && pf.nodes) || [];

    if (nodes.length < 3) {
      errors.push({ code: "nodes", text: "В контуре меньше трёх узлов — крыло не имеет площади. Добавьте узел двойным щелчком по линии." });
      return { ok: false, errors: errors };
    }
    if (!pf.closed) {
      errors.push({ code: "closed", text: "Контур не замкнут: последняя точка не соединена с первой. Замкните контур, иначе неизвестно, что считать крылом." });
    }

    const pts = flatten(pf);
    const area = polygonArea(pts);
    if (area < 50) { // мм²
      errors.push({ code: "area", text: "Площадь почти нулевая (" + Math.round(area) + " мм²). Разведите узлы — такое крыло не создаст подъёмной силы." });
    }

    const self = findSelfIntersection(pts);
    if (self) {
      errors.push({ code: "self", text: "Контур пересекает сам себя — крыло с таким обводом не бывает цельным. Разведите узлы в местах пересечения." });
    }

    const s = summary(pf);
    if (s && s.ar < 1.2) {
      errors.push({ code: "ar", text: "Удлинение " + s.ar.toFixed(2) + " — крыло почти квадратное, сопротивление огромно. Увеличьте размах." });
    }
    return { ok: errors.length === 0, errors: errors };
  }

  /* ---------------- правка узлов ---------------- */

  /** Зеркальная копия узла относительно оси Y (x = ось симметрии по вертикали). */
  function mirrorNode(n, axisY) {
    const y0 = axisY || 0;
    const c = makeNode(n.x, 2 * y0 - n.y, n.type, n.in.x, -n.in.y, n.out.x, -n.out.y);
    return c;
  }

  /** Приведение ручек к типу узла: угол — свободно, гладкий — одна линия, симметричный — равные длины. */
  function normalizeHandles(n, moved) {
    if (n.type === "corner") return n;
    const vOut = { x: n.out.x, y: n.out.y };
    const vIn = { x: n.in.x, y: n.in.y };
    const len = (v) => Math.hypot(v.x, v.y);

    if (n.type === "smooth") {
      // ручки на одной прямой, длины независимы
      const src = moved === "in" ? vIn : vOut;
      const other = moved === "in" ? "out" : "in";
      const l = len(src);
      if (l < 1e-9) return n;
      const dir = { x: -src.x / l, y: -src.y / l };
      const keep = len(n[other]);
      n[other] = { x: dir.x * (keep || l), y: dir.y * (keep || l) };
      return n;
    }
    // symmetric: длины равны, направления противоположны
    const src = moved === "in" ? vIn : vOut;
    const l = len(src);
    if (l < 1e-9) return n;
    const dir = { x: -src.x / l, y: -src.y / l };
    n[moved === "in" ? "out" : "in"] = { x: dir.x * l, y: dir.y * l };
    return n;
  }

  VZ.planform = {
    MM: MM,
    makeNode: makeNode,
    nodeIn: nodeIn,
    nodeOut: nodeOut,
    fromTrapezoid: fromTrapezoid,
    clone: clone,
    cubic: cubic,
    segment: segment,
    flatten: flatten,
    svgPath: svgPath,
    polygonArea: polygonArea,
    chordAt: chordAt,
    summary: summary,
    validate: validate,
    findSelfIntersection: findSelfIntersection,
    mirrorNode: mirrorNode,
    mirrorIndex: mirrorIndex,
    normalizeHandles: normalizeHandles
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
