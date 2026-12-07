const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { loadModules } = require("./load.cjs");

const GOST_SCALES = new Set(["1", "2", "2,5", "4", "5", "10", "15", "20", "25", "40", "50"]);

function setupRuntime() {
  const ctx = loadModules([
    "app-planform",
    "app-part-geometry",
    "app-drive-passports",
    "app-equipment-passports",
    "app-core",
    "app-physics",
    "app-render3d",
    "app-drawing-sections",
    "app-workshop-measurements",
    "app-drawing"
  ]);
  const runtime = vm.createContext({ VZ: ctx.VZ, Math, Number, String, Array, Object, Map, Set, RegExp, Error, JSON, URL, Blob });
  for (const file of ["assets/vendor/maker.js", "src/app-maker-drawing.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), runtime, { filename: file });
  }
  runtime.VZ.edu = { projectId: () => "test-project" };
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "src/app-workshop.js"), "utf8"), runtime, { filename: "src/app-workshop.js" });
  return runtime.VZ;
}

function makePoisk(VZ) {
  return VZ.core.defaultModel();
}

function makeBiplane(VZ) {
  const m = VZ.core.defaultModel();
  m.name = "Биплан «Стриж»";
  m.fuselage.length = 0.68;
  m.fuselage.tailStation = 0.61;
  m.wing.span = 0.82;
  m.wing.rootChord = 0.12;
  m.wing.tipChord = 0.085;
  m.wing.dihedral = 3 * VZ.core.U.D2R;
  m.wing.airfoil = "cambered";
  m.upperWing = {
    ...m.upperWing,
    installed: true,
    span: 0.86,
    rootChord: 0.125,
    tipChord: 0.09,
    xOffset: -0.018,
    mountZ: 0.115,
    incidence: 2 * VZ.core.U.D2R,
    dihedral: 2 * VZ.core.U.D2R,
    airfoil: "cambered"
  };
  m.prop.installed = true;
  m.prop.maxThrust = 1.7;
  m.gear.installed = true;
  return VZ.core.readModel(m);
}

function makeComplexWing(VZ) {
  const m = VZ.core.defaultModel();
  const node = VZ.planform.makeNode;
  m.name = "Крыло сложной формы";
  m.wing.mountZ = 0.026;
  m.wing.incidence = 0.02;
  m.wing.planform = {
    unit: "mm",
    closed: true,
    symmetric: false,
    nodes: [
      node(0, 0),
      node(24, 300),
      node(73, 440, "smooth", -30, 0, 27, 0),
      node(142, 310),
      node(190, 0),
      node(124, -260),
      node(62, -335, "smooth", 28, 0, -22, 0),
      node(17, -250)
    ]
  };
  m.wing.spanSections = {
    left: [{ t: 0, riseM: 0, twist: 0 }, { t: 1, riseM: -0.009, twist: -0.04 }],
    right: [
      { t: 0, riseM: 0, twist: 0 },
      { t: 0.47, riseM: 0.038, twist: 0.085 },
      { t: 1, riseM: 0.004, twist: -0.035 }
    ]
  };
  return VZ.core.readModel(m);
}

function makeAssemblyWithCut(VZ) {
  const m = VZ.core.defaultModel();
  m.name = "Сборка с деталями (Cessna-компоновка)";
  m.wing.mountZ = 0.022;
  m.gear.installed = true;
  m.prop.installed = true;
  const frame = VZ.partGeometry.preset("frame", m, "frame-1");
  const battery = VZ.partGeometry.preset("battery", m, "battery-1");
  const rib = VZ.partGeometry.preset("rib-left", m, "rib-1");
  m.parts = [frame, battery, rib];
  return VZ.core.readModel(m);
}

/** Извлекает мировые координаты примитивов внутри заданного фрагмента SVG (с учётом translate+rotate). */
function collectPoints(fragment) {
  const clean = fragment.replace(/<defs>[\s\S]*?<\/defs>/g, "");
  const pts = [];
  function scan(chunk, mapPt) {
    for (const m of chunk.matchAll(/<line\b([^>]+)>/g)) {
      const a = m[1];
      const x1 = Number(a.match(/\bx1="([^"]+)"/)?.[1]);
      const y1 = Number(a.match(/\by1="([^"]+)"/)?.[1]);
      const x2 = Number(a.match(/\bx2="([^"]+)"/)?.[1]);
      const y2 = Number(a.match(/\by2="([^"]+)"/)?.[1]);
      if ([x1, y1, x2, y2].every(Number.isFinite)) pts.push(mapPt(x1, y1), mapPt(x2, y2));
    }
    for (const m of chunk.matchAll(/<rect\b([^>]+)>/g)) {
      const a = m[1];
      const x = Number(a.match(/\bx="([^"]+)"/)?.[1]);
      const y = Number(a.match(/\by="([^"]+)"/)?.[1]);
      const w = Number(a.match(/\bwidth="([^"]+)"/)?.[1]);
      const h = Number(a.match(/\bheight="([^"]+)"/)?.[1]);
      if (x === 0 && y === 0 && w === 420 && h === 297) continue;
      if ([x, y, w, h].every(Number.isFinite)) pts.push(mapPt(x, y), mapPt(x + w, y), mapPt(x, y + h), mapPt(x + w, y + h));
    }
    for (const m of chunk.matchAll(/<polygon\b[^>]*points="([^"]+)"/g)) {
      for (const pair of m[1].trim().split(/\s+/)) {
        const [x, y] = pair.split(",").map(Number);
        if (Number.isFinite(x) && Number.isFinite(y)) pts.push(mapPt(x, y));
      }
    }
    for (const m of chunk.matchAll(/<circle\b([^>]+)>/g)) {
      const a = m[1];
      const cx = Number(a.match(/\bcx="([^"]+)"/)?.[1]);
      const cy = Number(a.match(/\bcy="([^"]+)"/)?.[1]);
      const r = Number(a.match(/\br="([^"]+)"/)?.[1]) || 0;
      if ([cx, cy].every(Number.isFinite)) pts.push(mapPt(cx - r, cy - r), mapPt(cx + r, cy + r));
    }
    for (const m of chunk.matchAll(/<ellipse\b([^>]+)>/g)) {
      const a = m[1];
      const cx = Number(a.match(/\bcx="([^"]+)"/)?.[1]);
      const cy = Number(a.match(/\bcy="([^"]+)"/)?.[1]);
      const rx = Number(a.match(/\brx="([^"]+)"/)?.[1]) || 0;
      const ry = Number(a.match(/\bry="([^"]+)"/)?.[1]) || 0;
      if ([cx, cy].every(Number.isFinite)) pts.push(mapPt(cx - rx, cy - ry), mapPt(cx + rx, cy + ry));
    }
    for (const m of chunk.matchAll(/<text\b([^>]+)>/g)) {
      const a = m[1];
      const x = Number(a.match(/\bx="([^"]+)"/)?.[1]);
      const y = Number(a.match(/\by="([^"]+)"/)?.[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) pts.push(mapPt(x, y));
    }
  }
  const rotatedRe = /<g transform="translate\(([-\d.]+),([-\d.]+)\) rotate\(-90\)">([\s\S]*?)<\/g>/g;
  const remainder = clean.replace(rotatedRe, (_, tx, ty, inner) => {
    const ox = Number(tx), oy = Number(ty);
    scan(inner, (lx, ly) => [ox + ly, oy - lx]);
    return "";
  });
  scan(remainder, (x, y) => [x, y]);
  return pts;
}

function boundsOf(fragment) {
  const pts = collectPoints(fragment);
  assert.ok(pts.length > 0, "Expected geometric primitives in fragment");
  return {
    minX: Math.min(...pts.map(([x]) => x)),
    maxX: Math.max(...pts.map(([x]) => x)),
    minY: Math.min(...pts.map(([, y]) => y)),
    maxY: Math.max(...pts.map(([, y]) => y))
  };
}

function extractGroup(svg, marker) {
  const start = svg.indexOf(marker);
  assert.ok(start >= 0, `Missing group ${marker}`);
  const openEnd = svg.indexOf("<g", start - 80 >= 0 ? start - 80 : 0);
  const gStart = svg.lastIndexOf("<g", start);
  assert.ok(gStart >= 0);
  let depth = 0;
  const tagRe = /<\/?g\b[^>]*>/g;
  tagRe.lastIndex = gStart;
  let match;
  while ((match = tagRe.exec(svg))) {
    if (match[0].startsWith("</g")) {
      depth--;
      if (depth === 0) return svg.slice(gStart, match.index + match[0].length);
    } else if (!match[0].endsWith("/>")) {
      depth++;
    }
  }
  throw new Error(`Unclosed group for ${marker}`);
}

test("A3 GOST quality: all 4 configurations satisfy GOST 2.301, 2.302, 2.305, 2.307 without zone overlaps", () => {
  const VZ = setupRuntime();
  const configs = [
    ["Поиск", makePoisk(VZ), null],
    ["Биплан", makeBiplane(VZ), null],
    ["Крыло сложной формы", makeComplexWing(VZ), null],
    ["Детали и разрез А–А", makeAssemblyWithCut(VZ), "battery-1"]
  ];

  for (const [label, model, partId] of configs) {
    VZ.ui = { State: { model } };
    VZ.drawing.view = "all";
    VZ.drawing.monochrome = false;
    VZ.drawing.cutSelection = { partId, stationM: null };
    const svg = VZ.drawing.build();

    assert.doesNotMatch(svg, /NaN|Infinity/, `${label}: unexpected NaN/Infinity`);
    assert.match(svg, /viewBox="0 0 420 297"/, `${label}: A3 viewBox`);
    assert.match(svg, /width="420mm" height="297mm"/, `${label}: A3 mm size`);

    // 1. Стандартная рамка ГОСТ 2.301 (20 мм слева, 5 мм сверху/справа/снизу)
    assert.match(svg, /<rect data-gost-frame="2\.301" x="20\.00" y="5\.00" width="395\.00" height="287\.00"/, `${label}: GOST 2.301 frame`);

    // 2. Чёткие заголовки, проекция ГОСТ 2.305, ЦМ, единицы
    for (const h of ["ВИД СВЕРХУ", "ВИД СБОКУ", "ВИД СПЕРЕДИ"]) {
      assert.ok(svg.includes(h), `${label}: missing view header ${h}`);
    }
    assert.match(svg, /data-projection-symbol="gost-2\.305"/, `${label}: GOST 2.305 projection symbol`);
    assert.match(svg, /data-cg-marker="true"/, `${label}: CG marker`);
    assert.ok(svg.includes("мм · ГОСТ 2.302"), `${label}: explicit GOST units`);

    // 3. Масштаб из стандартного ряда ГОСТ 2.302
    const scaleMatch = svg.match(/>1:(\d+(?:,\d+)?)<\/text>/);
    assert.ok(scaleMatch, `${label}: missing scale in title block`);
    assert.ok(GOST_SCALES.has(scaleMatch[1]), `${label}: non-GOST scale 1:${scaleMatch[1]}`);

    // 4. Спецификация, штамп, разрез А–А, контрольный отрезок 100 мм не выходят за рамку и не пересекаются
    const cutGroup = extractGroup(svg, 'data-assembly-cut="A-A"');
    const specGroup = extractGroup(svg, 'data-spec-table="true"');
    const blockGroup = extractGroup(svg, 'data-title-block="true"');
    const rulerGroup = extractGroup(svg, 'data-control-ruler="100mm"');

    assert.ok(specGroup.includes("Состав узлов (спецификация)"), `${label}: spec header`);
    assert.ok(specGroup.includes("Итого масса сборки"), `${label}: spec total`);

    const cutBox = boundsOf(cutGroup);
    const specBox = boundsOf(specGroup);
    const blockBox = boundsOf(blockGroup);
    const rulerBox = boundsOf(rulerGroup);

    assert.ok(cutBox.minX >= 258 && cutBox.maxX <= 415 && cutBox.minY >= 134 && cutBox.maxY <= 198, `${label}: cut bounds ${JSON.stringify(cutBox)}`);
    assert.ok(specBox.minX >= 258 && specBox.maxX <= 415 && specBox.minY >= 198 && specBox.maxY <= 240, `${label}: spec bounds ${JSON.stringify(specBox)}`);
    assert.ok(blockBox.minX >= 258 && blockBox.maxX <= 415 && blockBox.minY >= 240 && blockBox.maxY <= 292, `${label}: block bounds ${JSON.stringify(blockBox)}`);
    assert.ok(rulerBox.minX >= 20 && rulerBox.maxX <= 258 && rulerBox.minY >= 278 && rulerBox.maxY <= 291, `${label}: ruler bounds ${JSON.stringify(rulerBox)}`);

    // Проверка точной длины 100 мм на контрольном отрезке
    const rulerLine = rulerGroup.match(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="\2"/);
    assert.ok(rulerLine, `${label}: ruler line`);
    assert.equal(Number(rulerLine[3]) - Number(rulerLine[1]), 100, `${label}: ruler must be 100 mm`);

    // 5. Все примитивы листа лежат внутри рамки 20..415 × 5..292 (за исключением фона и самой рамки)
    const sheetPrimitives = collectPoints(svg.replace(/<rect x="0\.00" y="0\.00" width="420\.00" height="297\.00"[^>]*\/>/, ""));
    for (const [x, y] of sheetPrimitives) {
      assert.ok(x >= 19.99 && x <= 415.01, `${label}: X=${x} outside GOST frame [20..415]`);
      assert.ok(y >= 4.99 && y <= 292.01, `${label}: Y=${y} outside GOST frame [5..292]`);
    }

    // 6. Верхняя выносная линия вида сверху не пересекает заголовок "ВИД СВЕРХУ" (y <= 13.5, x 25..56)
    const headerCrossLines = [...svg.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"[^>]*stroke-width="0\.22"/g)]
      .filter((m) => Number(m[2]) === Number(m[4]) && Number(m[2]) >= 8 && Number(m[2]) <= 13.5 && Math.min(Number(m[1]), Number(m[3])) <= 56);
    assert.equal(headerCrossLines.length, 0, `${label}: extension line crosses ВИД СВЕРХУ header`);
  }
});

test("Dynamic dimH white backing expands beyond 20 mm for long biplane dimension labels", () => {
  const VZ = setupRuntime();
  const model = makeBiplane(VZ);
  model.upperWing.span = 1.06;
  VZ.ui = { State: { model } };
  VZ.drawing.view = "all";
  const svg = VZ.drawing.build();
  const rects = [...svg.matchAll(/<rect x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="4\.60" fill="#FFFFFF"/g)].map((m) => Number(m[1]));
  assert.ok(rects.some((w) => w > 24), `Expected dynamic dimH backing > 24 mm, got ${JSON.stringify(rects)}`);
  assert.match(svg, /ВЕРХН\. 1\s?060 мм/);
});

test("Monochrome print mode removes chromatic accents from A3 SVG", () => {
  const VZ = setupRuntime();
  const model = makeBiplane(VZ);
  VZ.ui = { State: { model } };
  VZ.drawing.view = "all";
  const monoSvg = VZ.drawing.build({ monochrome: true });
  assert.match(monoSvg, /data-monochrome="true"/);
  assert.doesNotMatch(monoSvg, /#195DD8|#9A430D|#EAF0FA/i);
  assert.doesNotMatch(monoSvg, /NaN|Infinity/);
});

test("A4 pattern sheets have 4 corner alignment crosshairs, R-L coordinates, and 100 mm SVG scale bar", () => {
  const VZ = setupRuntime();
  for (const model of [makePoisk(VZ), makeBiplane(VZ)]) {
    VZ.ui = { State: { model } };
    const { pages, tiles, cols, rows } = VZ.drawing.buildPatternPages(model);
    assert.equal(pages.length, tiles.length);
    assert.ok(pages.length <= cols * rows);
    assert.ok(pages.length >= 2, "Wing 1:1 pattern should tile onto multiple A4 sheets");
    pages.forEach((page, idx) => {
      const { row, col, visible } = tiles[idx];
      const r = row + 1, c = col + 1;
      const prev = tiles[idx - 1];
      assert.ok(!prev || prev.row * cols + prev.col < row * cols + col);
      assert.ok(visible.length);
      assert.equal((page.match(/data-alignment-mark="corner"/g) || []).length, 4, `Page ${idx + 1} needs 4 corner crosshairs`);
      assert.ok(page.includes(`Р${r}-Л${c}`), `Page ${idx + 1} needs coordinate label Р${r}-Л${c}`);
      assert.match(page, /class="pattern-ruler"[^>]*width="116mm"[^>]*viewBox="0 0 116 10"/);
      const rulerLine = page.match(/class="pattern-ruler"[\s\S]*?<line x1="6" y1="4\.5" x2="106" y2="4\.5"/);
      assert.ok(rulerLine, `Page ${idx + 1} needs explicit 100 mm SVG ruler line`);
    });
  }
});
