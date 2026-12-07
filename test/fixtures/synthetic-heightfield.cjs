"use strict";

// Invented local coordinates. A flat strip, cross-slope and plateau exercise interpolation.
const minX = -400;
const minY = -400;
const step = 25;
const width = 33;
const height = 33;
const heights = Array.from({ length: width * height }, (_, index) => {
  const x = minX + (index % width) * step;
  const y = minY + Math.floor(index / width) * step;
  return 3 + 0.012 * Math.max(0, Math.abs(y) - 25) + 0.02 * Math.min(125, Math.max(0, x - 100));
});
const course = {
  start: { x: -40, y: 0 },
  target: { x: 20, y: 0 },
  pilot: { x: -27, y: -10 },
  headingDegrees: 0
};
module.exports = { minX, minY, step, width, height, heights, course };
