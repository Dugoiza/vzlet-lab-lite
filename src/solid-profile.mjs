import {assembleWire, basicFaceExtrusion, draw, drawCircle, makeAx1, makeCircle, makeEllipse,
  makeFace, Vector} from 'replicad';

function ellipseWire([rx, ry], zMm, normal) {
  const center = [0, 0, zMm];
  const edge = rx === ry ? makeCircle(rx * 1000, center, normal) :
    makeEllipse(Math.max(rx, ry) * 1000, Math.min(rx, ry) * 1000, center, normal,
      rx > ry ? [1, 0, 0] : [0, 1, 0]);
  try { return assembleWire([edge]); }
  finally { edge.delete(); }
}

export function buildEllipseOperand({ellipse, thicknessM, holes, operations}) {
  const {outerM, innerM} = ellipse || {};
  const validRadii = pair => Array.isArray(pair) && pair.length === 2 &&
    [pair[0], pair[1]].every(r => Number.isFinite(r) && r >= .0005 && r <= 1);
  if (!validRadii(outerM) || (innerM !== undefined && (!validRadii(innerM) ||
      innerM[0] >= outerM[0] || innerM[1] >= outerM[1])) ||
      !Number.isFinite(thicknessM) || thicknessM < .0001 || thicknessM > 2 ||
      !Array.isArray(holes) || holes.length || !Array.isArray(operations) || operations.length)
    throw Error('Повреждён эллиптический контур детали-инструмента.');

  const height = thicknessM * 1000;
  const outer = ellipseWire(outerM, -height / 2, [0, 0, 1]);
  let inner, face, direction;
  try {
    if (innerM) inner = ellipseWire(innerM, -height / 2, [0, 0, -1]);
    face = makeFace(outer, inner && [inner]);
    direction = new Vector([0, 0, height]);
    return basicFaceExtrusion(face, direction);
  } finally { direction?.delete(); face?.delete(); inner?.delete(); outer.delete(); }
}

function segmentDistance([x, y], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

function containsCircle(profile, {x, y, radiusM}) {
  let inside = false;
  for (let i = 0; i < profile.length; i++) {
    const a = profile[i], b = profile[(i + 1) % profile.length];
    if (segmentDistance([x, y], a, b) <= radiusM + 1e-7) return false;
    if ((a[1] > y) !== (b[1] > y) && x < a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])) {
      inside = !inside;
    }
  }
  return inside;
}

export function buildProfileSolid({profile, thicknessM, holes}) {
  for (const [index, hole] of holes.entries()) {
    if (!containsCircle(profile, hole)) throw new Error('Отверстие ' + (index + 1) + ' выходит за контур детали.');
    if (holes.slice(0, index).some(other =>
      Math.hypot(hole.x - other.x, hole.y - other.y) <= hole.radiusM + other.radiusM + 1e-7)) {
      throw new Error('Отверстие ' + (index + 1) + ' касается или пересекает другое отверстие.');
    }
  }
  const pointsMm = profile.map(([x, y]) => [x * 1000, y * 1000]);
  const pen = draw(pointsMm[0]);
  for (const point of pointsMm.slice(1)) pen.lineTo(point);
  let drawing = pen.close();
  for (const {x, y, radiusM} of holes) {
    drawing = drawing.cut(drawCircle(radiusM * 1000).translate(x * 1000, y * 1000));
  }
  const thicknessMm = thicknessM * 1000;
  return drawing.sketchOnPlane('XY').extrude(thicknessMm).translate([0, 0, -thicknessMm / 2]);
}

export function unitInertiaM2(physical) {
  const center = physical.centerOfMass;
  const about = direction => {
    const axis = makeAx1(center, direction);
    try {
      return physical.wrapped.MomentOfInertia(axis) / physical.volume * 1e-6;
    } finally {
      axis.delete();
    }
  };
  const xx = about([1, 0, 0]), yy = about([0, 1, 0]), zz = about([0, 0, 1]);
  return {xx, yy, zz, xy: about([1, 1, 0]) - (xx + yy) / 2,
    xz: about([1, 0, 1]) - (xx + zz) / 2, yz: about([0, 1, 1]) - (yy + zz) / 2};
}
