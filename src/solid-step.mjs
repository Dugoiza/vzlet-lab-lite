import {cast, deserializeShape, getOC, makeCylinder, measureShapeVolumeProperties, Solid} from 'replicad';

const maxStepBytes = 512 * 1024;
const maxBrepBytes = 256 * 1024;
const axes = ['x', 'y', 'z'];
const mmPerM = 1000;
const minVolumeMm3 = 1e-6;
const boundsToleranceMm = 1e-5;

function bounds(shape) {
  const box = shape.boundingBox;
  try { return box.bounds; } finally { box.delete(); }
}

function requireSolid(shape) {
  const oc = getOC();
  if (!(shape instanceof Solid)) throw Error('STEP должен содержать одно замкнутое твёрдое тело.');
  const analyzer = new oc.BRepCheck_Analyzer(shape.wrapped, true);
  try {
    if (!analyzer.IsValid()) throw Error('Нарушена целостность STEP-тела.');
  } finally { analyzer.delete(); }
  const shells = new oc.TopExp_Explorer(shape.wrapped, oc.TopAbs_ShapeEnum.TopAbs_SHELL);
  try {
    if (!shells.More()) throw Error('В теле отсутствует замкнутая оболочка.');
    while (shells.More()) {
      const shell = shells.Current();
      try {
        if (!oc.BRep_Tool.IsClosed(shell)) throw Error('Оболочка тела не замкнута.');
      } finally { shell.delete(); }
      shells.Next();
    }
  } finally { shells.delete(); }
  const physical = measureShapeVolumeProperties(shape);
  try {
    const volume = physical.volume;
    if (!Number.isFinite(volume) || volume <= minVolumeMm3) throw Error('Тело должно иметь положительный объём.');
    return volume;
  } finally { physical.delete(); }
}

function singleShape(raw) {
  const oc = getOC(), type = oc.TopAbs_ShapeEnum;
  if (raw.IsNull()) throw Error('В STEP отсутствует тело.');
  if (raw.ShapeType() === type.TopAbs_SOLID) return cast(raw);
  if (raw.ShapeType() !== type.TopAbs_COMPOUND) throw Error('STEP должен содержать одно замкнутое твёрдое тело.');
  for (const kind of ['SHELL','FACE','WIRE','EDGE','VERTEX']) {
    const free = new oc.TopExp_Explorer(raw, type['TopAbs_' + kind], type.TopAbs_SOLID);
    try { if (free.More()) throw Error('Найдена дополнительная открытая геометрия.'); }
    finally { free.delete(); }
  }
  const solids = new oc.TopExp_Explorer(raw, type.TopAbs_SOLID);
  try {
    if (!solids.More()) throw Error('В STEP отсутствует тело.');
    const solid = solids.Current();
    try {
      solids.Next();
      if (solids.More()) throw Error('Импортируйте одно тело за раз.');
      return cast(solid);
    } finally { solid.delete(); }
  } finally { solids.delete(); }
}

function checkBrepText(text) {
  if (typeof text !== 'string' || text.length > maxBrepBytes ||
      !/^\s*CASCADE Topology V3, \(c\) Open Cascade\r?\n/.test(text) ||
      /[^\t\r\n -~]/.test(text)) throw Error('Некорректная запись B-Rep или превышен предел 256 КиБ.');
  for (const [, count] of text.matchAll(/^(?:Locations|Curve2ds|Curves|Polygon3D|PolygonOnTriangulations|Surfaces|Triangulations|TShapes)\s+(\d+)\s*$/gm)) {
    if (Number(count) > text.length) throw Error('Повреждены таблицы B-Rep.');
  }
}

export function readStep(stepBytes) {
  if (!(stepBytes instanceof ArrayBuffer) || !stepBytes.byteLength || stepBytes.byteLength > maxStepBytes)
    throw Error('Выберите STEP-файл размером до 512 КиБ.');
  const text = new TextDecoder().decode(stepBytes);
  if (!/^\s*ISO-10303-21\s*;/i.test(text) || !/\bHEADER\s*;/i.test(text) ||
      !/\bDATA\s*;/i.test(text) || !/END-ISO-10303-21\s*;\s*$/i.test(text) || text.includes('\0'))
    throw Error('Неверный формат STEP (ISO 10303-21).');
  const oc = getOC(), reader = new oc.STEPControl_Reader(), path = '/incoming.step';
  let fileWritten = false;
  try {
    oc.FS.writeFile(path, new Uint8Array(stepBytes));
    fileWritten = true;
    if (reader.ReadFile(path) !== oc.IFSelect_ReturnStatus.IFSelect_RetDone ||
        reader.NbRootsForTransfer() !== 1 || reader.TransferRoots() !== 1 || reader.NbShapes() !== 1)
      throw Error('STEP должен содержать одно читаемое твёрдое тело.');
    const raw = reader.OneShape();
    let shape;
    try { shape = singleShape(raw); } finally { raw.delete(); }
    try {
      requireSolid(shape);
      const [lo, hi] = bounds(shape);
      const sizeM = {};
      axes.forEach((axis,i) => {
        sizeM[axis] = (hi[i] - lo[i]) / mmPerM;
        if (!(sizeM[axis] >= .001 - boundsToleranceMm / mmPerM && sizeM[axis] <= 2 + boundsToleranceMm / mmPerM))
          throw Error('Габариты тела должны быть от 1 до 2000 мм.');
        sizeM[axis] = Math.min(2, Math.max(.001, sizeM[axis]));
      });
      shape = shape.translate(lo.map((v,i) => -(v + hi[i]) / 2));
      const brepText = shape.serialize();
      checkBrepText(brepText);
      return {shape, brepText, sizeM};
    } catch (error) { shape.delete(); throw error; }
  } finally {
    reader.delete();
    if (fileWritten) oc.FS.unlink(path);
  }
}

export function buildStepSolid({brep, sizeM, holes}, budget) {
  checkBrepText(brep?.text);
  budget.brepBytes = (budget.brepBytes || 0) + brep.text.length;
  if (budget.brepBytes > maxStepBytes) throw Error('Общий размер B-Rep превышает 512 КиБ.');
  const factor = brep.scale === undefined ? 1 : brep.scale;
  if (typeof brep.mirrored !== 'boolean' || !Number.isFinite(factor) || factor < .0005 || factor > 2000 ||
      !Array.isArray(holes) || holes.length > 12)
    throw Error('Повреждён рецепт STEP-тела.');
  let shape = deserializeShape(brep.text);
  try {
    if (factor !== 1) shape = shape.scale(factor);
    let volume = requireSolid(shape);
    const [lo, hi] = bounds(shape);
    for (const [i,axis] of axes.entries()) {
      const size = sizeM?.[axis];
      if (!(Number.isFinite(size) && size >= .001 && size <= 2 &&
          Math.abs(size * mmPerM - (hi[i] - lo[i])) <= boundsToleranceMm &&
          Math.abs(hi[i] + lo[i]) <= 2 * boundsToleranceMm)) throw Error('Габариты B-Rep расходятся с рецептом.');
    }
    if (brep.mirrored) shape = shape.mirror('XZ');
    for (const [i,hole] of holes.entries()) {
      if (!hole || ![hole.x,hole.y,hole.radiusM].every(Number.isFinite) ||
          Math.abs(hole.x) > 2 || Math.abs(hole.y) > 2 || hole.radiusM < .0002 || hole.radiusM > .5)
        throw Error('Некорректные размеры отверстия.');
      const drill = makeCylinder(hole.radiusM * mmPerM, hi[2] - lo[2] + 2,
        [hole.x * mmPerM, hole.y * mmPerM, lo[2] - 1]);
      let next;
      try {
        const result = shape.cut(drill);
        try { next = singleShape(result.wrapped); } finally { result.delete(); }
        const remaining = requireSolid(next);
        if (volume - remaining <= Math.max(minVolumeMm3, volume * 1e-12))
          throw Error('Отверстие ' + (i + 1) + ' не удаляет материал.');
        shape.delete();
        shape = next;
        next = null;
        volume = remaining;
      } finally { next?.delete(); drill.delete(); }
    }
    return shape;
  } catch (error) { shape.delete(); throw error; }
}
