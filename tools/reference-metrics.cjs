"use strict";

function metrics(rows) {
  const errors = rows.map(row=>row.predicted-row.measured);
  const mean = values => values.reduce((sum,v)=>sum+v,0)/values.length;
  if(!errors.length||!errors.every(Number.isFinite))throw Error("Invalid comparison values");
  return {count:errors.length,bias:mean(errors),meanAbsolute:mean(errors.map(Math.abs)),
    rms:Math.sqrt(mean(errors.map(e=>e*e))),maxAbsolute:Math.max(...errors.map(Math.abs))};
}

module.exports = { metrics };
