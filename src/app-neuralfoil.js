/* NeuralFoil xsmall, MIT, Peter Sharpe. Upstream 987794104fd07fc279971451ce642e9b92b93b08.
   JavaScript adaptation of the pinned upstream inference. See assets/vendor/neuralfoil-LICENSE.txt. */
(function(root){
  "use strict";
  const VZ = root.VZ;
  function fromWeights(model) {
    const N_BL = model.n_bl;

    const swish = (x) => x / (1 + Math.exp(-x));
    const sigmoid = (x) => 0.5 * (1 + Math.tanh(x / 2));
    const D2R = Math.PI / 180;

    function net(x) {
      // x: Float64Array(nIn) -> Float64Array(nOut)
      let h = x;
      for (let L = 0; L < model.layers.length; L++) {
        const { W, b } = model.layers[L];
        const out = new Float64Array(b.length);
        for (let i = 0; i < W.length; i++) {
          const row = W[i];
          let s = b[i];
          for (let j = 0; j < row.length; j++) s += row[j] * h[j];
          out[i] = L === model.layers.length - 1 ? s : swish(s);
        }
        h = out;
      }
      return h;
    }

    function mahalanobis(x) {
      const m = model.mean_inputs_scaled;
      const IC = model.inv_cov_inputs_scaled;
      const n = x.length;
      const xm = new Float64Array(n);
      for (let i = 0; i < n; i++) xm[i] = x[i] - m[i];
      let s = 0;
      for (let i = 0; i < n; i++) {
        let a = 0;
        for (let j = 0; j < n; j++) a += IC[i][j] * xm[j];
        s += a * xm[i];
      }
      return s;
    }

    function buildInput(k, alpha, Re, nCrit = 9, xtrU = 1, xtrL = 1) {
      const a = alpha * D2R;
      const c = Math.cos(a);
      return Float64Array.from([
        ...k.upper_weights, ...k.lower_weights,
        k.leading_edge_weight, k.TE_thickness * 50,
        Math.sin(2 * a), c, 1 - c * c,
        (Math.log(Re) - 12.5) / 3.5,
        (nCrit - 9) / 4.5,
        xtrU, xtrL,
      ]);
    }

    function getAero(k, alpha, Re) {
      const x = buildInput(k, alpha, Re);
      const y = net(x);
      y[0] -= mahalanobis(x) / (2 * 25);

      const xf = Float64Array.from(x);
      for (let i = 0; i < 8; i++) { xf[i] = -x[8 + i]; xf[8 + i] = -x[i]; }
      xf[16] = -x[16];
      xf[18] = -x[18];
      xf[23] = x[24];
      xf[24] = x[23];

      const yf = net(xf);
      yf[0] -= mahalanobis(xf) / (2 * 25);

      const yu = Float64Array.from(yf);
      yu[1] = -yf[1];
      yu[3] = -yf[3];
      yu[4] = yf[5];
      yu[5] = yf[4];
      const N = N_BL;
      for (let i = 0; i < N * 2; i++) yu[6 + i] = yf[6 + N * 3 + i];
      for (let i = 0; i < N * 2; i++) yu[6 + N * 3 + i] = yf[6 + i];
      for (let i = 0; i < N; i++) {
        yu[6 + N * 2 + i] = -yf[6 + N * 5 + i];
        yu[6 + N * 5 + i] = -yf[6 + N * 2 + i];
      }

      const f = new Float64Array(y.length);
      for (let i = 0; i < y.length; i++) f[i] = (y[i] + yu[i]) / 2;
      f[0] = sigmoid(f[0]);
      f[4] = Math.min(1, Math.max(0, f[4]));
      f[5] = Math.min(1, Math.max(0, f[5]));

      return {
        analysis_confidence: f[0],
        CL: f[1] / 2,
        CD: Math.exp((f[2] - 2) * 2),
        CM: f[3] / 20,
        Top_Xtr: f[4],
        Bot_Xtr: f[5],
      };
    }
    return getAero;
  }
  let model, infer;
  function evaluate(run){
    if(run.model.wing.spanSections)return {reason:"NeuralFoil считает одно сечение. Для разных углов по размаху откройте расчёт самолёта."};
    if(!infer){
      try {
        model=JSON.parse(root.document.getElementById("neuralfoil-data").textContent);
        if(!model.layers?.length || !model.sections)throw new Error("Invalid NeuralFoil data");
      } catch {
        return {reason:"Данные NeuralFoil недоступны в этой сборке."};
      }
      infer=fromWeights(model);
    }
    const wing=VZ.core.wingGeometry(run.model);
    const station=.35;
    const chord=wing.rootChord+(wing.tipChord-wing.rootChord)*station;
    const alphaOffset=VZ.core.U.deg(run.model.wing.incidence+station*(run.model.wing.twist||0));
    // Standard sea-level dynamic viscosity, in Pa·s. Density follows the current setup.
    const re=run.rho*run.speed*chord/1.81e-5;
    const section=model.sections[run.model.wing.airfoil];
    if(run.model.wing.planform)
      return {reason:"Для крыла со свободным контуром пока доступна учебная аэродинамика. Поляра NeuralFoil требует профильной консоли."};
    if(!section || !wing.installedArea || !Number.isFinite(re) || re<=0)
      return {reason:"Для расчёта нужен установленный профильный модуль крыла."};
    const point=alpha=>{
      const value=infer(section,alpha+alphaOffset,re);
      return {alpha,...value,valid:value.analysis_confidence>=.65 && Number.isFinite(value.CL) && Number.isFinite(value.CD) && Number.isFinite(value.CM)};
    };
    return {re,chord,alphaOffset,selected:point(run.angle),
      points:Array.from({length:61},(_,i)=>point(-8+i/2))};
  }
  VZ.neuralfoil={fromWeights,evaluate};
})(globalThis);
