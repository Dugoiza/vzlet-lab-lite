import {basicFaceExtrusion, cast, DistanceTool, getOC, HASH_CODE_MAX, iterTopo, makeBox, makeCylinder, makeVertex,
  measureShapeVolumeProperties, Vector, Vertex} from 'replicad';
import {buildStepSolid} from './solid-step.mjs';
import {buildEllipseOperand, buildProfileSolid} from './solid-profile.mjs';
import {boreInfo, circleData, resizeBore} from './solid-bore.mjs';

const axes = ['x', 'y', 'z'];
const planes = ['YZ', 'ZX', 'XY']; // The plane normals point along the positive local axes.
const mmPerM = 1000;
const toleranceMm = 1e-6;
const directions = [[1,0,0],[0,1,0],[0,0,1]];

function boundsMm(shape) {
  const box = shape.boundingBox;
  try { return box.bounds; }
  finally { box.delete(); }
}

function cutPlane(shape, {axis, atM, keep}) {
  const i = axes.indexOf(axis);
  if (i < 0 || !Number.isFinite(atM) || !['positive', 'negative'].includes(keep))
    throw Error('Некорректная плоскость разреза.');
  const [low, high] = boundsMm(shape);
  const atMm = atM * mmPerM;
  if (!(atMm > low[i] + toleranceMm && atMm < high[i] - toleranceMm))
    throw Error('Плоскость разреза должна проходить внутри тела.');
  return shape.cutPlane(planes[i], atMm, keep);
}

function symmetrize(shape, {axis, atM, keep}) {
  const i = axes.indexOf(axis);
  if (i < 0 || !Number.isFinite(atM) || Math.abs(atM) > 2 || !['positive','negative'].includes(keep))
    throw Error('Некорректная плоскость симметрии.');
  const atMm = atM * mmPerM;
  const [low, high] = boundsMm(shape);
  if (atMm < low[i] - toleranceMm || atMm > high[i] + toleranceMm)
    throw Error('Плоскость симметрии должна пересекать тело или совпадать с его гранью.');

  const half = shape.cutPlane(planes[i], atMm, keep);
  if (!half) throw Error('На выбранной стороне плоскости нет материала.');
  let reflected, result;
  try {
    const origin = [0, 0, 0];
    origin[i] = atMm;
    // mirror consumes its receiver. Keep the cut half for the exact face-to-face union.
    reflected = half.clone();
    reflected = reflected.mirror(directions[i], origin);
    result = half.fuse(reflected);
    if (!boundsMm(result).flat().every(n => Math.abs(n) <= 2 * mmPerM + toleranceMm))
      throw Error('Результат симметрии выходит за пределы ±2000 мм.');
    return result;
  } catch (error) {
    result?.delete();
    throw error;
  } finally {
    reflected?.delete();
    half.delete();
  }
}

function makeBlock(tool) {
  const low = [], high = [];
  for (const axis of axes) {
    const size = tool?.sizeM?.[axis], center = tool?.centerM?.[axis];
    if (!(Number.isFinite(size) && size > 0 && Number.isFinite(center) &&
        Math.abs(center) + size / 2 <= 2 + Number.EPSILON))
      throw Error('Проверьте размеры и положение блока-инструмента.');
    low.push((center - size / 2) * mmPerM);
    high.push((center + size / 2) * mmPerM);
  }
  return makeBox(low, high);
}

function drill(shape,{centerM,direction,radiusM,lengthM}) {
  const directionArray=axes.map(axis=>direction?.[axis]);
  if(!directionArray.every(value=>Number.isFinite(value)&&Math.abs(value)<=1)||
    Math.abs(Math.hypot(...directionArray)-1)>1e-8||!(radiusM>=.0002&&radiusM<=.5)||!(lengthM>=.001&&lengthM<=2)||
    !axes.every((axis,i)=>Number.isFinite(centerM?.[axis])&&Math.abs(centerM[axis])+lengthM*Math.abs(directionArray[i])/2+
      radiusM*Math.sqrt(Math.max(0,1-directionArray[i]**2))<=2+1e-10))
    throw Error('Проверьте направление и габариты цилиндрического резца.');
  const start=axes.map((axis,i)=>(centerM[axis]-directionArray[i]*lengthM/2)*mmPerM);
  const tool=makeCylinder(radiusM*mmPerM,lengthM*mmPerM,start,directionArray);
  let result,previous,after;
  try {
    result=shape.cut(tool);
    previous=measureShapeVolumeProperties(shape);
    after=measureShapeVolumeProperties(result);
    if(previous.volume-after.volume<=1e-6)throw Error('Резец не удаляет материал. Проверьте его центр и длину.');
    return result;
  } catch(error){
    result?.delete();throw error;
  } finally {
    after?.delete();previous?.delete();tool.delete();
  }
}

// Picking uses single-precision mesh vertices in metres; OCCT measures in millimetres.
const pickToleranceMm = .0003;
const xyz = value => axes.map(axis => value?.[axis]);
const finitePoint = point => xyz(point).every(Number.isFinite);
const unitNormal = n => finitePoint(n) && Math.abs(Math.hypot(...xyz(n)) - 1) <= 1e-7;
const matchesNormal = (a, b) => Math.hypot(...a.map((v,i) => v - b[i])) <= .0001;

function containsWitness(shape, pointM, distanceTool, tolerance = pickToleranceMm) {
  const vertex = makeVertex(xyz(pointM).map(v => v * mmPerM));
  try { return distanceTool.distanceBetween(shape, vertex) <= tolerance; }
  finally { vertex.delete(); }
}

function matchingPlanarFaces(shape, normal) {
  const faces = shape.faces;
  const matching = [];
  try {
    for (const face of faces) {
      if (face.geomType !== 'PLANE') continue;
      const direction = face.normalAt();
      let n;
      try { n = direction.toTuple().map(v => v / direction.Length); }
      finally { direction.delete(); }
      if (matchesNormal(n, normal)) matching.push({face:face.clone(), n});
    }
    return matching;
  } catch (error) {
    matching.forEach(({face}) => face.delete());
    throw error;
  } finally { faces.forEach(face => face.delete()); }
}

function faceAt(candidates, pointM, distances) {
  const matches = candidates.filter(({face}) => containsWitness(face, pointM, distances));
  if (matches.length > 1) throw Error('В этой точке совпадают несколько плоских граней.');
  if (!matches.length) throw Error('В указанной точке не найдена плоская грань с выбранной нормалью.');
  return matches[0];
}

const edgeToleranceMm = .0001;

function describeEdge(edge) {
  const curve = edge.curve;
  try {
    const witnessM = [0, .25, .5, .75, 1].map(fraction => {
      const point = curve.pointAt(fraction);
      try {
        const [x,y,z] = point.toTuple().map(v => v / mmPerM);
        return {x,y,z};
      } finally { point.delete(); }
    });
    return {curveType:curve.curveType, lengthM:edge.length / mmPerM, witnessM};
  } finally { curve.delete(); }
}

const maxChainEdges = 32;

function indexEdges(edges) {
  if (edges.length > 2048) throw Error('Слишком много рёбер для выбора (предел 2048).');
  const byHash = new Map(edges.map(edge => [edge.hashCode,edge]));
  if (byHash.size !== edges.length) throw Error('Не удалось однозначно определить рёбра модели.');
  return byHash;
}

function edgeRecords(shape, byHash) {
  const faceCount = new Map();
  const faces = shape.faces;
  try {
    for (const face of faces) {
      const boundary = face.edges;
      try {
        for (const e of boundary) {
          const item = byHash.get(e.hashCode);
          if (item?.isSame(e)) faceCount.set(item,(faceCount.get(item) || 0) + 1);
        }
      } finally { boundary.forEach(e => e.delete()); }
    }
  } finally { faces.forEach(face => face.delete()); }
  const {lines,edgeGroups} = shape.meshEdges({tolerance:.02,angularTolerance:.12});
  if (lines.length > 96000) throw Error('Слишком много отрезков для выбора рёбер (предел 16 000).');
  const records = new Map();
  for (const {start,count,edgeId} of edgeGroups) {
    const item = byHash.get(edgeId);
    if (!item) throw Error('Не удалось сопоставить контур с точным ребром.');
    if (faceCount.get(item) !== 2 || !count) continue; // A periodic face's seam has one incident face.
    const edge = describeEdge(item);
    if (edge.lengthM > 0) records.set(item,{edge,segmentsM:lines.slice(start*3,(start+count)*3).map(v => v / mmPerM)});
  }
  return records;
}

export function profileEdges(shape) {
  const edges = shape.edges;
  try { return [...edgeRecords(shape,indexEdges(edges)).values()]; }
  finally { edges.forEach(edge => edge.delete()); }
}

function resolveEdge(edges, edge, distances) {
  if (typeof edge?.curveType !== 'string' || !Number.isFinite(edge.lengthM) || edge.lengthM <= 0 ||
      !Array.isArray(edge.witnessM) || edge.witnessM.length !== 5 || !Array.from(edge.witnessM).every(finitePoint) ||
      new Set(edge.witnessM.map(p => xyz(p).join(','))).size < 4)
    throw Error('Повреждена геометрическая привязка ребра.');
  const matching = edges.filter(candidate => {
    if (Math.abs(candidate.length - edge.lengthM * mmPerM) > edgeToleranceMm) return false;
    const curve = candidate.curve;
    try { if (curve.curveType !== edge.curveType) return false; } finally { curve.delete(); }
    return edge.witnessM.every(p => containsWitness(candidate, p, distances, edgeToleranceMm));
  });
  if (matching.length !== 1) throw Error('Не удалось однозначно найти выбранное ребро на текущем теле.');
  return matching[0];
}

function pickedCircle(shape, ref) {
  const edges = shape.edges, distances = new DistanceTool();
  try {
    indexEdges(edges);
    return circleData(resolveEdge(edges,ref,distances));
  } finally { edges.forEach(e => e.delete()); distances.delete(); }
}

export function profileBoreInfo(shape, ref) {
  return boreInfo(shape,pickedCircle(shape,ref));
}

function edgeBuilder(shape, mode) {
  const oc = getOC();
  return mode === 'chamfer' ? new oc.BRepFilletAPI_MakeChamfer(shape.wrapped) :
    new oc.BRepFilletAPI_MakeFillet(shape.wrapped,oc.ChFi3d_FilletShape.ChFi3d_Rational);
}

class UnsupportedEdgeContour extends Error {}

function nativeMembers(builder, selected, sizeM, byHash, requireSingle=false) {
  try { builder.Add(sizeM * mmPerM, selected.wrapped); }
  catch (error) {
    if (typeof error !== 'number') throw error;
    throw new UnsupportedEdgeContour('На этом ребре невозможно построить фаску или скругление.');
  }
  const contour = builder.Contour(selected.wrapped);
  if (!contour) throw new UnsupportedEdgeContour('На этом ребре невозможно построить фаску или скругление.');
  const count = builder.NbEdges(contour);
  if (requireSingle && count !== 1)
    throw Error('Касательная цепочка затрагивает соседние рёбра. Выберите отдельное ребро.');
  if (count < 1 || count > maxChainEdges) throw new UnsupportedEdgeContour('Допустимо до 32 рёбер в касательной цепочке.');
  const members = new Set();
  for (let i=1; i<=count; i++) {
    const raw = builder.Edge(contour,i);
    try {
      const member = byHash.get(getOC().ReplicadShapeHasher.HashCode(raw,HASH_CODE_MAX));
      if (!member || !raw.IsSame(member.wrapped) || members.has(member))
        throw Error('Не удалось сопоставить касательную цепочку с рёбрами тела.');
      members.add(member);
    } finally { raw.delete(); }
  }
  if (!members.has(selected)) throw Error('Касательная цепочка не содержит выбранное ребро.');
  return members;
}

export function profileEdgeContours(shape, edge) {
  const edges = shape.edges, distances = new DistanceTool();
  try {
    const byHash = indexEdges(edges), records = edgeRecords(shape,byHash);
    const selected = resolveEdge(edges,edge,distances);
    const contours = {chamfer:null,fillet:null};
    for (const mode of Object.keys(contours)) {
      const builder = edgeBuilder(shape,mode);
      try {
        const members = nativeMembers(builder,selected,.0001,byHash);
        if ([...members].every(member => records.has(member)))
          contours[mode] = Array.from(members,member => records.get(member));
      } catch (error) {
        if (!(error instanceof UnsupportedEdgeContour)) throw error;
      } finally { builder.delete(); }
    }
    return contours;
  } finally { edges.forEach(e => e.delete()); distances.delete(); }
}

function treatEdge(shape, {mode,sizeM,edge,chain}) {
  if (!['chamfer','fillet'].includes(mode) || !Number.isFinite(sizeM) || sizeM < .0001 || sizeM > 2)
    throw Error('Размер фаски или радиус скругления должен быть от 0,1 до 2000 мм.');
  if (chain !== undefined && (!Array.isArray(chain) || chain.length < 2 || chain.length > maxChainEdges))
    throw Error('Касательная цепочка должна содержать от 2 до 32 рёбер.');
  const edges = shape.edges, distances = new DistanceTool();
  let builder, raw, result, before, after;
  try {
    const byHash = indexEdges(edges), selected = resolveEdge(edges,edge,distances);
    builder = edgeBuilder(shape,mode);
    const members = nativeMembers(builder,selected,sizeM,byHash,chain === undefined);
    if (chain !== undefined) {
      if (chain.length !== members.size) throw Error('Состав касательной цепочки изменился.');
      for (const ref of chain) {
        if (!members.delete(resolveEdge(edges,ref,distances))) throw Error('Состав касательной цепочки изменился.');
      }
    }
    try {
      raw = builder.Shape();
      if (!builder.IsDone() || raw.IsNull()) throw Error();
      result = cast(raw);
    } catch { throw Error('Не удалось обработать ребро. Уменьшите размер фаски или радиус скругления.'); }
    before = measureShapeVolumeProperties(shape);
    after = measureShapeVolumeProperties(result);
    if (!(Math.abs(after.volume - before.volume) > Math.max(1e-9, before.volume * Number.EPSILON * 16)))
      throw Error('Обработка ребра не изменяет объём тела.');
    if (!boundsMm(result).flat().every(n => Math.abs(n) <= 2 * mmPerM + toleranceMm))
      throw Error('Результат обработки выходит за пределы ±2000 мм.');
    return result;
  } catch (error) { result?.delete(); throw error; }
  finally {
    after?.delete(); before?.delete(); raw?.delete(); builder?.delete();
    edges.forEach(e => e.delete()); distances.delete();
  }
}

function reportLostEdgeAnchors(prefix, result, operation, previous, anchors, movedAnchors) {
  if (!Array.isArray(anchors) || anchors.length > 64) throw Error('Допустимо до 64 точек крепления.');
  if (!anchors.length) return;
  let committed;
  const distances = new DistanceTool();
  try {
    if (previous !== undefined) {
      const edge = operation.edge, old = previous?.edge;
      if (previous?.kind !== 'edge-treatment' || old?.curveType !== edge.curveType ||
          old.lengthM !== edge.lengthM || !Array.isArray(old.witnessM) || old.witnessM.length !== 5 ||
          !edge.witnessM.every((p,i) => axes.every(axis => p[axis] === old.witnessM[i]?.[axis])))
        throw Error('Предыдущая обработка относится к другому ребру.');
      committed = treatEdge(prefix, previous);
      validateResult(committed);
    }
    for (const anchor of anchors) {
      if (!finitePoint(anchor?.pointM) || !unitNormal(anchor.normal)) continue;
      const supported = solid => {
        const faces = matchingPlanarFaces(solid, xyz(anchor.normal));
        try { return faces.some(({face}) => containsWitness(face, anchor.pointM, distances)); }
        finally { faces.forEach(({face}) => face.delete()); }
      };
      if (supported(committed || prefix) && !supported(result)) movedAnchors.push({id:anchor.id,pointM:null});
    }
  } finally { committed?.delete(); distances.delete(); }
}

function offsetFace(shape, {pointM, normal, distanceM}, anchors, movedAnchors) {
  if (!finitePoint(pointM) || !unitNormal(normal) || !Number.isFinite(distanceM) ||
      Math.abs(distanceM) < .0001 || Math.abs(distanceM) > 2)
    throw Error('Проверьте точку, направление и расстояние смещения грани.');
  if (anchors !== undefined && (!Array.isArray(anchors) || anchors.length > 64))
    throw Error('Допустимо до 64 точек крепления.');
  const distances = new DistanceTool();
  let sourceFaces = [], destinationFaces = [], extrusion, prism, result, before, after;
  try {
    sourceFaces = matchingPlanarFaces(shape, xyz(normal));
    const source = faceAt(sourceFaces, pointM, distances);
    const translated = p => Object.fromEntries(axes.map((axis,i) => [axis, p[axis] + source.n[i]*distanceM]));
    extrusion = new Vector(source.n.map(v => v * distanceM * mmPerM));
    prism = basicFaceExtrusion(source.face, extrusion);
    result = distanceM > 0 ? shape.fuse(prism) : shape.cut(prism);
    before = measureShapeVolumeProperties(shape);
    after = measureShapeVolumeProperties(result);
    if (!((after.volume - before.volume) * Math.sign(distanceM) > 1e-6))
      throw Error('Смещение грани не изменяет объём тела.');
    if (!boundsMm(result).flat().every(n => Math.abs(n) <= 2 * mmPerM + toleranceMm))
      throw Error('Результат смещения выходит за пределы ±2000 мм.');
    destinationFaces = matchingPlanarFaces(result, source.n);
    faceAt(destinationFaces, translated(pointM), distances);
    for (const anchor of anchors || []) {
      if (!finitePoint(anchor?.pointM) || !unitNormal(anchor.normal) ||
          !matchesNormal(source.n, xyz(anchor.normal)) || !containsWitness(source.face, anchor.pointM, distances)) continue;
      const moved = translated(anchor.pointM);
      const exists = destinationFaces.some(({face}) => containsWitness(face, moved, distances));
      movedAnchors.push({id:anchor.id, pointM:exists ? moved : null});
    }
    return result;
  } catch (error) {
    result?.delete();
    throw error;
  } finally {
    destinationFaces.forEach(({face}) => face.delete());
    sourceFaces.forEach(({face}) => face.delete());
    after?.delete(); before?.delete(); prism?.delete();
    extrusion?.delete(); distances.delete();
  }
}

function placeOperand({body, positionM, rotationRad}, depth, budget) {
  const origin = [0,0,0];
  if (!axes.every(axis => Number.isFinite(rotationRad?.[axis]) && Math.abs(rotationRad[axis]) <= Math.PI &&
      Number.isFinite(positionM?.[axis]) && Math.abs(positionM[axis]) <= 4))
    throw Error('Некорректное положение детали-инструмента.');
  let shape = buildOperatedSolid(body, depth + 1, budget);
  try {
    for (const [index, axis] of axes.entries()) {
      const angle = rotationRad[axis];
      if (Math.abs(angle) > 1e-14) shape = shape.rotate(angle * 180 / Math.PI, origin, directions[index]);
    }
    shape = shape.translate(axes.map(axis => positionM[axis] * mmPerM));
    if (!boundsMm(shape).flat().every(n => Math.abs(n) <= 2 * mmPerM + toleranceMm))
      throw Error('Деталь-инструмент выходит за пределы ±2000 мм в координатах основы.');
    return shape;
  } catch (error) {
    shape.delete();
    throw error;
  }
}

function combine(shape, {kind, tool}, depth, budget) {
  const operand = tool?.body ? placeOperand(tool, depth, budget) : makeBlock(tool);
  try {
    if (kind === 'union') return shape.fuse(operand);
    if (kind === 'subtract') return shape.cut(operand);
    if (kind === 'intersect') return shape.intersect(operand);
    throw Error('Неизвестная булева операция.');
  } finally { operand.delete(); }
}

function validateResult(shape) {
  if (!shape) throw Error('Получено пустое тело.');
  const solids = shape.solids;
  try {
    if (!solids.length) throw Error('Результат пуст или не имеет объёма.');
    if (solids.length !== 1) throw Error('Получены раздельные тела. Должна остаться одна связная деталь.');
  } finally { solids.forEach(solid => solid.delete()); }
  const check = new (getOC()).BRepCheck_Analyzer(shape.wrapped, true);
  try {
    if (!check.IsValid()) throw Error('Нарушена целостность поверхности тела.');
  } finally { check.delete(); }
  const props = measureShapeVolumeProperties(shape);
  try {
    if (!(Number.isFinite(props.volume) && props.volume > 0)) throw Error('Результат не имеет объёма.');
    return props.volume;
  } finally { props.delete(); }
}

const comparePoint = (a,b) => a.x-b.x || a.y-b.y || a.z-b.z;

function solidAtPoint(solids, pointM, distances) {
  if (!finitePoint(pointM)) throw Error('Повреждена точка выбора фрагмента.');
  const vertex = makeVertex(xyz(pointM).map(v => v * mmPerM));
  try {
    const matches = solids.filter(solid => distances.distanceBetween(solid, vertex) <= toleranceMm);
    return matches.length === 1 ? matches[0] : null;
  } finally { vertex.delete(); }
}

function fragmentWitness(solid, solids, plane, distances) {
  const points = Array.from(iterTopo(solid.wrapped, 'vertex'), raw => {
    const vertex = new Vertex(raw);
    try {
      const [x,y,z] = vertex.asTuple().map(v => v / mmPerM);
      return {x,y,z};
    } finally { vertex.delete(); }
  });
  // A cap vertex is also usable if it identifies just this solid on its side.
  const onPlane = p => Math.abs(p[plane.axis] - plane.atM) <= toleranceMm / mmPerM;
  points.sort((a,b) => Number(onPlane(a))-Number(onPlane(b)) || comparePoint(a,b));
  const point = points.find(p => solidAtPoint(solids,p,distances) === solid);
  if (!point) throw Error('Не удалось однозначно определить фрагмент по точке.');
  return point;
}

function replaySplit(shape, operation) {
  const {fragmentPointM} = operation;
  const half = cutPlane(shape,operation);
  if (fragmentPointM === undefined || !half) return half;
  let solids = [], distances;
  try {
    solids = half.solids;
    distances = new DistanceTool();
    const match = solidAtPoint(solids,fragmentPointM,distances);
    if (!match) throw Error('В указанной точке не найден единственный фрагмент.');
    return match.clone();
  } finally {
    distances?.delete();
    solids.forEach(solid => solid.delete());
    half.delete();
  }
}

function splitFragments(input, {axis, atM}, maxParts, pairOnly) {
  if ((input.operations?.length ?? 0) >= 16) throw Error('История детали может содержать до 16 операций.');
  const i = axes.indexOf(axis);
  if (i < 0 || !Number.isFinite(atM) || Math.abs(atM) > 2) throw Error('Некорректная плоскость разреза.');
  const prefix = buildOperatedSolid(input, 0, {operations:1, points:0});
  let pieces, distances;
  const groups = [], fragments = [];
  try {
    const volume = validateResult(prefix);
    const stationMm = atM * mmPerM;
    const [low, high] = boundsMm(prefix);
    if (!(stationMm > low[i] + toleranceMm && stationMm < high[i] - toleranceMm))
      throw Error('Плоскость разреза должна проходить внутри тела.');
    pieces = prefix.split(planes[i], stationMm);
    if (pieces.on) throw Error('Не удалось разделить тело на две стороны плоскости.');
    for (const keep of ['negative','positive']) {
      const solids = pieces[keep]?.solids ?? [];
      if (!solids.length) throw Error('На одной стороне плоскости нет материала.');
      groups.push({keep,solids});
    }
    const count = groups.reduce((sum, group) => sum + group.solids.length, 0);
    if (count > maxParts) throw Error(pairOnly ?
      'Получены раздельные тела. Должна остаться одна связная деталь.' :
      'После разреза получится ' + count + ' деталей. Доступно мест: ' + maxParts + '.');
    let sum = 0;
    for (const {keep,solids} of groups) {
      const side = [];
      for (const solid of solids) {
        sum += validateResult(solid);
        const piece = {keep, shape:solid};
        if (solids.length > 1) {
          distances ??= new DistanceTool();
          piece.fragmentPointM = fragmentWitness(solid,solids,{axis,atM},distances);
        }
        side.push(piece);
      }
      if (side.length > 1) side.sort((a,b) => comparePoint(a.fragmentPointM,b.fragmentPointM));
      fragments.push(...side);
    }
    if (Math.abs(sum - volume) > volume * 1e-7)
      throw Error('Суммарный объём частей не совпадает с исходным телом.');
    // A pre-existing shoulder may also lie on this plane. Only the new interface
    // appears in both results with the same OCCT face and opposite orientation.
    const faces = pieces.positive.faces;
    try {
      const loops = capLoops(pieces.negative, i, face =>
        faceOnStation(face, i, stationMm) && faces.some(other => face.isSame(other)));
      return {fragments, cutSection:{axis, atM, loops}};
    } finally { faces.forEach(face => face.delete()); }
  } catch (error) {
    for (const {solids} of groups) solids.forEach(solid => solid.delete());
    throw error;
  } finally {
    distances?.delete();
    pieces?.negative?.delete();
    pieces?.positive?.delete();
    pieces?.on?.delete();
    prefix.delete();
  }
}

export function buildSplitPair(input, plane) {
  const {fragments,cutSection} = splitFragments(input,plane,2,true);
  return {negative:fragments[0].shape, positive:fragments[1].shape, cutSection};
}

export function buildSplitFragments(input, plane) {
  if (!Number.isInteger(input.maxParts) || input.maxParts < 2 || input.maxParts > 64)
    throw Error('Допустимое число деталей после разреза — от 2 до 64.');
  return splitFragments(input,plane,input.maxParts,false);
}

export function buildOperatedSolid(input, depth=0, budget={operations:0,points:0}, movedAnchors) {
  const operations = input.operations === undefined ? [] : input.operations;
  if (!Array.isArray(operations) || operations.length > 16)
    throw Error('История детали может содержать до 16 операций.');
  budget.operations += operations.length;
  if (depth > 3 || budget.operations > 64) throw Error('Упростите историю деталей-инструментов.');
  const hasEllipse = input.ellipse !== undefined;
  if (hasEllipse && (!depth || input.profile !== undefined || input.brep !== undefined))
    throw Error('Неоднозначный или неподдерживаемый снимок детали-инструмента.');
  if (depth && !input.brep && !hasEllipse) {
    const {profile,thicknessM,holes} = input;
    if (!Array.isArray(profile) || profile.length < 3 || profile.length > 64 ||
        !profile.every(point => Array.isArray(point) && point.length === 2 &&
          point.every(value => Number.isFinite(value) && Math.abs(value) <= 2)) ||
        !Number.isFinite(thicknessM) || thicknessM < .001 || thicknessM > 2 || !Array.isArray(holes) ||
        holes.length > 12 || !holes.every(h => Number.isFinite(h?.x) && Math.abs(h.x) <= 2 &&
          Number.isFinite(h?.y) && Math.abs(h.y) <= 2 && h.radiusM >= .0002 && h.radiusM <= .5))
      throw Error('Повреждён снимок детали-инструмента.');
    budget.points += profile.length;
    if (budget.points > 512) throw Error('Упростите контуры деталей-инструментов.');
  }
  let shape = hasEllipse ? buildEllipseOperand(input) :
    input.brep ? buildStepSolid(input, budget) : buildProfileSolid(input);
  for (const [i, operation] of operations.entries()) {
    let next;
    try {
      if(operation?.kind==='split')next=replaySplit(shape,operation);
      else if(operation?.kind==='symmetry')next=symmetrize(shape,operation);
      else if(operation?.kind==='drill')next=drill(shape,operation);
      else if(operation?.kind==='bore-resize') {
        const anchors = movedAnchors && depth === 0 && i === operations.length-1 ? input.faceAnchors : undefined;
        const previous = anchors === undefined ? undefined : input.previousBoreResize;
        if (previous !== undefined && (previous?.kind!=='bore-resize' || previous.edge?.curveType!==operation.edge?.curveType ||
            previous.edge?.lengthM!==operation.edge?.lengthM || previous.edge?.witnessM?.length!==5 ||
            !previous.edge.witnessM.every((p,j) => axes.every(axis => p?.[axis]===operation.edge?.witnessM?.[j]?.[axis])) ||
            !Number.isFinite(previous.diameterM))) throw Error('Предыдущая операция относится к другому отверстию.');
        next=resizeBore(shape,pickedCircle(shape,operation.edge),operation.diameterM,anchors,movedAnchors,previous?.diameterM);
      }
      else if(operation?.kind==='face-offset') {
        const anchors = movedAnchors && depth === 0 && i === operations.length-1 ? input.faceAnchors : undefined;
        next=offsetFace(shape,operation,anchors,movedAnchors);
      }
      else if(operation?.kind==='edge-treatment') next=treatEdge(shape,operation);
      else next=combine(shape,operation||{},depth,budget);
      validateResult(next);
      if (operation?.kind==='edge-treatment' && movedAnchors && depth === 0 &&
          i === operations.length-1 && input.faceAnchors !== undefined)
        reportLostEdgeAnchors(shape,next,operation,input.previousEdgeTreatment,input.faceAnchors,movedAnchors);
    } catch (error) {
      next?.delete();
      shape.delete();
      throw Error('Операция ' + (i + 1) + '. ' + (error?.message || 'Ядро CAD отклонило геометрию.'));
    }
    shape.delete();
    shape = next;
  }
  return shape;
}

function near(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) <= toleranceMm;
}

function wireLoop(wire, u, v) {
  // OCCT enumerates edges in topology order, which can reverse adjacent curves.
  const {lines, edgeGroups} = wire.meshEdges({tolerance: .01, angularTolerance: .1});
  const point = i => [lines[3 * i + u], lines[3 * i + v]];
  const pieces = edgeGroups.map(({start, count}) => {
    const points = [point(start)];
    for (let i = 1; i < count; i += 2) points.push(point(start + i));
    return points;
  });
  const loop = pieces.pop() || [];
  while (pieces.length && loop.length) {
    const end = loop[loop.length - 1];
    const i = pieces.findIndex(p => near(end, p[0]) || near(end, p[p.length - 1]));
    if (i < 0) throw Error('Не удалось соединить рёбра сечения.');
    const [piece] = pieces.splice(i, 1);
    if (!near(end, piece[0])) piece.reverse();
    for (const p of piece.slice(1)) loop.push(p);
  }
  if (loop.length < 4 || !near(loop[0], loop[loop.length - 1])) throw Error('Контур сечения разомкнут.');
  return loop.slice(0, -1).map(([x, y]) => [x / mmPerM, y / mmPerM]);
}

// Evaluate the analytic support plane. A triangulation's bounding box can
// have a gap larger than the modelling tolerance, especially on STEP faces.
function faceOnStation(face, axisIndex, stationMm) {
  const surface = face.surface;
  try {
    if (surface.surfaceType !== 'PLANE') return false;
    const plane = surface.wrapped.Plane();
    try {
      const {theA, theB, theC, theD} = plane.Coefficients();
      const normal = [theA, theB, theC];
      return normal.every((v, i) => i === axisIndex || Math.abs(v) < 1e-10) &&
        Math.abs(normal[axisIndex] * stationMm + theD) <= toleranceMm;
    } finally { plane.delete(); }
  } finally { surface.delete(); }
}

function capLoops(shape, axisIndex, matchesFace) {
  const projected = [0, 1, 2].filter(i => i !== axisIndex);
  const loops = [], faces = shape.faces;
  try {
    for (const face of faces) {
      if (!matchesFace(face)) continue;
      const wires = face.wires;
      try { for (const wire of wires) loops.push(wireLoop(wire, ...projected)); }
      finally { wires.forEach(wire => wire.delete()); }
    }
  } finally { faces.forEach(face => face.delete()); }
  if (!loops.length) throw Error('У сечения отсутствуют замкнутые контуры.');
  return loops;
}

function closedCircularRims(shape) {
  const edges = shape.edges;
  try {
    return edges.flatMap(edge => {
      const curve = edge.curve;
      try { if (curve.curveType !== "CIRCLE") return []; }
      finally { curve.delete(); }
      const {witnessM, lengthM} = describeEdge(edge);
      const [a,, opposite,, end] = witnessM;
      if (Math.hypot(...axes.map(axis => a[axis] - end[axis])) > toleranceMm / mmPerM) return [];
      const centreM = Object.fromEntries(axes.map(axis => [axis, (a[axis] + opposite[axis]) / 2]));
      return [{centreM, diameterM:lengthM / Math.PI, witnessM:witnessM.slice(0, 4)}];
    });
  } finally { edges.forEach(edge => edge.delete()); }
}

export function planeOperationSection(shape, operation) {
  if (operation?.kind !== 'split' && operation?.kind !== 'symmetry')
    throw Error('Для сечения последней операцией должен быть разрез или симметрия.');
  const {axis, atM} = operation;
  const axisIndex = axes.indexOf(axis), stationMm = atM * mmPerM;
  let half, unified;
  try {
    // Fusion removes the interior seam. Expose its exact cap on the finished solid.
    if (operation.kind === 'symmetry') {
      half = cutPlane(shape, operation);
      if (!half) throw Error('Не удалось построить сечение на плоскости симметрии.');
    }
    // A shoulder on the same plane can leave shared edges between cap faces.
    unified = (half ?? shape).simplify();
    const loops = capLoops(unified, axisIndex, face => faceOnStation(face, axisIndex, stationMm));
    return {axis, atM, loops, ...(half && {rims:closedCircularRims(shape)})};
  } finally {
    unified?.delete();
    half?.delete();
  }
}

export function sectionXY(shape) {
  // Pick a Z station away from face bounds to avoid ambiguous cuts along a face.
  const faces = shape.faces;
  let levels;
  try { levels = faces.flatMap(f => boundsMm(f).map(p => p[2])).sort((a, b) => a - b); }
  finally { faces.forEach(f => f.delete()); }
  let gap = 0, zMm;
  for (let i = 1; i < levels.length; i++) {
    const delta = levels[i] - levels[i - 1];
    if (delta > gap) {
      gap = delta;
      zMm = (levels[i] + levels[i - 1]) / 2;
    }
  }
  if (gap <= 2 * toleranceMm) throw Error('Недостаточная толщина для сечения.');
  const half = shape.cutPlane('XY', zMm, 'negative');
  if (!half) throw Error('Не удалось построить поперечное сечение.');
  try {
    const loops = capLoops(half, 2, face => boundsMm(face).every(p => Math.abs(p[2] - zMm) <= toleranceMm));
    return {zM: zMm / mmPerM, loops};
  }
  finally { half.delete(); }
}
