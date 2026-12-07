import {DistanceTool, getOC, localGC, makeCylinder, measureShapeVolumeProperties} from 'replicad';

const mmPerM = 1000, tolMm = 1e-5;
const dot = (a,b) => a.reduce((sum,x,i) => sum+x*b[i],0);
const sub = (a,b) => a.map((x,i) => x-b[i]);
const along = (p,d,t) => p.map((x,i) => x+d[i]*t);
const norm = p => Math.hypot(...p);
const tuple = p => [p.X(),p.Y(),p.Z()];
const record = ([x,y,z]) => ({x,y,z});
const invalid = () => Error('Выберите обод прямого сквозного цилиндрического отверстия между двумя плоскими гранями.');

function axisData(surface) {
  const [r,free] = localGC();
  try {
    const axis = r(surface.Axis());
    return {origin:tuple(r(axis.Location())), dir:tuple(r(axis.Direction())), radius:surface.Radius()};
  } finally { free(); }
}

export function circleData(edge) {
  const [r,free] = localGC(), oc = getOC();
  try {
    const curve = r(new oc.BRepAdaptor_Curve(edge.wrapped));
    if (curve.GetType() !== oc.GeomAbs_CurveType.GeomAbs_Circle) return null;
    return axisData(r(curve.Circle()));
  } finally { free(); }
}

function coaxial(a,b) {
  const offset = sub(a.origin,b.origin);
  return Math.abs(dot(a.dir,b.dir)) > 1-1e-12 &&
    norm(along(offset,b.dir,-dot(offset,b.dir))) < tolMm;
}

function sameRim(a,b) {
  return a && b && Math.abs(a.radius-b.radius)<tolMm && norm(sub(a.origin,b.origin))<tolMm && coaxial(a,b);
}

function extendsPastCap(face,origin,outward,r) {
  // Rotate around the rim centre so the cap plane has constant Z. RepliCAD's
  // boundingBox uses OCCT AddOptimal on the trimmed B-Rep without triangulation.
  const sign = outward[2] < 0 ? -1 : 1;
  const transverse = Math.hypot(outward[0],outward[1]);
  let aligned = face;
  if (transverse>1e-12) {
    const axis = [sign*outward[1]/transverse,-sign*outward[0]/transverse,0];
    const angleDeg = Math.atan2(transverse,Math.abs(outward[2]))*180/Math.PI;
    aligned = r(face.clone().rotate(angleDeg,origin,axis));
  }
  const [low,high] = r(aligned.boundingBox).bounds;
  return sign*((sign>0 ? high : low)[2]-origin[2]) > tolMm;
}

// Inspect a unified copy. A STEP cylinder and its circular trims may be split
// into several analytic patches even though the original picked arc is unique.
function inspect(shape, picked, r) {
  const unified = r(shape.simplify()), faces = unified.faces.map(r);
  const boundary = new Map(faces.map(f => [f,f.edges.map(r)]));
  const selected = [];
  for (const face of faces) {
    if (face.geomType !== 'CYLINDRE') continue;
    const cylinder = axisData(r(r(face.surface).wrapped.Cylinder()));
    if (!coaxial(cylinder,picked) || Math.abs(cylinder.radius-picked.radius)>tolMm) continue;
    const rims = [];
    for (const edge of boundary.get(face)) {
      if (getOC().BRep_Tool.IsClosed(edge.wrapped,face.wrapped)) continue;
      rims.push({edge,circle:circleData(edge)});
    }
    if (!rims.some(({circle}) => sameRim(circle,picked))) continue;
    if (rims.length !== 2 || !rims.every(({edge,circle}) => circle && coaxial(circle,cylinder) &&
        Math.abs(circle.radius-cylinder.radius)<tolMm && Math.abs(edge.length-2*Math.PI*circle.radius)<tolMm)) throw invalid();
    const wallPoint = r(face.pointOnSurface(.5,.5)).toTuple();
    const wallNormal = r(face.normalAt()).toTuple();
    if (dot(sub(wallPoint,cylinder.origin),wallNormal) >= 0) throw invalid();
    const start = rims[0].circle.origin, end = rims[1].circle.origin;
    const span = sub(end,start), depth = norm(span);
    if (depth < tolMm) throw invalid();
    const dir = span.map(v => v/depth);
    const caps = rims.map(({edge,circle},i) => {
      const adjacent = faces.filter(other => other !== face && boundary.get(other).some(e => e.isSame(edge)));
      const cap = adjacent[0];
      if (adjacent.length !== 1 || cap.geomType !== 'PLANE') throw invalid();
      const outward = r(r(cap.normalAt()).normalized()).toTuple();
      if (dot(outward,dir)*(i ? 1 : -1) < 1-1e-10) throw invalid();
      const outer = r(cap.clone().outerWire()), outerEdges = outer.edges.map(r);
      if (outerEdges.some(e => e.isSame(edge))) throw invalid();
      // A pocket floor can surround the narrow rim irrespective of the pocket
      // outline. Its outer wire meets a wall that continues beyond the cap.
      for (const neighbor of faces) {
        if (neighbor===cap || !boundary.get(neighbor).some(e => outerEdges.some(outerEdge => e.isSame(outerEdge)))) continue;
        if (extendsPastCap(neighbor,circle.origin,outward,r)) throw invalid();
      }
      return cap;
    });
    if (caps[0]===caps[1]) throw invalid();
    selected.push({radius:cylinder.radius,start,dir,depth,wall:face,caps,faces,boundary,rims});
  }
  if (selected.length !== 1) throw invalid();
  return selected[0];
}

export function boreInfo(shape, picked) {
  if (!picked) throw invalid();
  const [r,free] = localGC();
  try {
    const {radius,start,dir,depth} = inspect(shape,picked,r);
    return {diameterM:2*radius/mmPerM,depthM:depth/mmPerM,
      centerM:record(along(start,dir,depth/2).map(v => v/mmPerM)),direction:record(dir)};
  } finally { free(); }
}

function requireClearance(bore, growth, distances) {
  const {faces,wall,caps,rims,boundary} = bore;
  for (const face of faces) {
    if (face===wall) continue;
    const capIndex = caps.indexOf(face);
    const obstacles = capIndex < 0 ? [face] : boundary.get(face).filter(e => !e.isSame(rims[capIndex].edge));
    if (obstacles.some(obstacle => distances.distanceBetween(wall,obstacle) <= growth+tolMm))
      throw Error('Новый диаметр касается другого элемента или внешней границы детали.');
  }
}

function lostAnchors(bore, newRadius, anchors, moved) {
  if (!Array.isArray(anchors) || anchors.length > 64) throw Error('Допустимо до 64 точек крепления.');
  const {start,dir,depth,radius} = bore;
  for (const anchor of anchors) {
    const coords = obj => [obj?.x,obj?.y,obj?.z];
    const point = coords(anchor?.pointM).map(v => v*mmPerM), normal = coords(anchor?.normal);
    if (!point.every(Number.isFinite) || !normal.every(Number.isFinite) || Math.abs(norm(normal)-1)>1e-6) continue;
    const delta = sub(point,start), station = dot(delta,dir);
    const radial = along(delta,dir,-station), rho = norm(radial);
    const cap = Math.abs(station)<.0003 && dot(normal,dir)<-1+1e-6 ||
      Math.abs(station-depth)<.0003 && dot(normal,dir)>1-1e-6;
    const removedCap = cap && rho >= radius-.0003 && rho < newRadius-tolMm;
    // The picker lies on a tessellated chord, inside the analytic cylinder.
    const onOldWall = Math.abs(dot(normal,dir))<1e-4 && station >= -.0003 && station <= depth+.0003 && rho <= radius+.0003 &&
      rho >= radius-Math.min(.09,radius*.3) && dot(radial,normal)<-.85*rho;
    if (removedCap || onOldWall) moved.push({id:anchor.id,pointM:null});
  }
}

const validDiameter = diameter => Number.isFinite(diameter) && diameter >= .0004 && diameter <= 1;

export function resizeBore(shape,picked,diameterM,anchors,moved,previousDiameterM) {
  if (!picked) throw invalid();
  if (!validDiameter(diameterM) || previousDiameterM !== undefined && !validDiameter(previousDiameterM))
    throw Error('Диаметр отверстия должен быть от 0,4 до 1000 мм.');
  const [r,free] = localGC();
  let result;
  try {
    const bore = inspect(shape,picked,r), {start,dir,depth,radius} = bore;
    const newRadius = diameterM*mmPerM/2, growth = newRadius-radius;
    if (Math.abs(growth)<tolMm) throw Error('Укажите диаметр, отличающийся от исходного.');
    if (growth>0) requireClearance(bore,growth,r(new DistanceTool()));
    const tool = r(makeCylinder(newRadius,depth,start,dir));
    if (growth>0) result=shape.cut(tool);
    else {
      const stock = r(makeCylinder(radius,depth,start,dir));
      result=shape.fuse(r(stock.cut(tool)));
    }
    const before = r(measureShapeVolumeProperties(shape)).volume;
    const after = r(measureShapeVolumeProperties(result)).volume;
    const expected = -Math.PI*growth*(radius+newRadius)*depth;
    if (Math.abs(after-before-expected)>Math.max(1e-7,Math.abs(expected)*1e-7,before*Number.EPSILON*32))
      throw Error('Изменение отверстия затрагивает соседнюю геометрию.');
    const edited = inspect(result,{...picked,radius:newRadius},r);
    const center = b => along(b.start,b.dir,b.depth/2);
    if (Math.abs(edited.depth-depth)>tolMm || norm(sub(center(edited),center(bore)))>tolMm) throw invalid();
    const priorRadius = previousDiameterM === undefined ? radius : previousDiameterM*mmPerM/2;
    if (anchors !== undefined && Math.abs(priorRadius-newRadius)>tolMm)
      lostAnchors({...bore,radius:priorRadius},newRadius,anchors,moved);
    return result;
  } catch (error) { result?.delete(); throw error; }
  finally { free(); }
}
