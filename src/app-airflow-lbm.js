/* ============================================================
   ВЗЛЁТ LAB · CFD-ТРУБА: ДВУМЕРНЫЙ РЕШАТЕЛЬ НАВЬЕ–СТОКСА (TRT D2Q9)
   Двухрелаксационная решётка Больцмана (Two-Relaxation-Time D2Q9)
   с полушаговым отскоком от профиля крыла (half-way bounce-back),
   24-сопловой дымовой гребёнкой и интерактивной кистью дыма.
   Математика TRT D2Q9 адаптирована из rafaelanderka/lattice-boltzmann-simulator (MIT License).
   Автоматически использует WebGL2 RGBA32F MRT (при наличии аппаратной поддержки)
   либо высокоскоростной детерминированный решатель на Float32Array.
   ============================================================ */
(function (root) {
  "use strict";

  const VZ = root.VZ = root.VZ || {};
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  // D2Q9 lattice directions:
  // 0:(0,0), 1:(+1,0), 2:(0,+1), 3:(-1,0), 4:(0,-1), 5:(+1,+1), 6:(-1,+1), 7:(-1,-1), 8:(+1,-1)
  const CX = new Int8Array([0, 1, 0, -1, 0, 1, -1, -1, 1]);
  const CY = new Int8Array([0, 0, 1, 0, -1, 1, 1, -1, -1]);
  const OPP = new Uint8Array([0, 3, 4, 1, 2, 7, 8, 5, 6]);
  const TRT_MAGIC = 0.25;
  const SMAGORINSKY_CS2 = 0.085 * 0.085;

  const AIRFOIL_PRESETS = {
    flat: { camber: 0.0, thick: 0.024, flat: true, label: "Плоская пластина" },
    classic: { camber: 0.0, thick: 0.12, flat: false, label: "Симметричный" },
    cambered: { camber: 0.045, thick: 0.12, flat: false, label: "Выпуклый несущий" },
    laminar: { camber: 0.022, thick: 0.102, flat: false, laminar: true, label: "Ламинарный" }
  };

  function resolveAirfoilSpec(airfoil) {
    if (Array.isArray(airfoil) && airfoil.length >= 3) {
      const pts = airfoil.map((p) =>
        Array.isArray(p) ? { x: Number(p[0]), z: Number(p[1]) } : { x: Number(p.x), z: Number(p.z ?? p.y ?? 0) }
      ).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.z));
      if (pts.length >= 3) {
        let minX = Infinity, maxX = -Infinity;
        for (const p of pts) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
        }
        const spanX = Math.max(1e-6, maxX - minX);
        const normPts = pts.map((p) => ({ x: (p.x - minX) / spanX, z: p.z / spanX }));
        return { kind: "poly", pts: normPts, label: "Контур сечения", camber: 0, thick: 0.11 };
      }
    }
    const id = typeof airfoil === "string" && Object.hasOwn(AIRFOIL_PRESETS, airfoil) ? airfoil : "classic";
    return { kind: "preset", id, ...AIRFOIL_PRESETS[id] };
  }

  function pointInPolygon(pts, x, z) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x, zi = pts[i].z;
      const xj = pts[j].x, zj = pts[j].z;
      if ((zi > z) !== (zj > z)) {
        const xInt = xi + ((z - zi) * (xj - xi)) / (zj - zi);
        if (x < xInt) inside = !inside;
      }
    }
    return inside;
  }

  function airfoilHalfThickness(spec, u) {
    const uc = clamp(u, 0, 1);
    if (spec.flat) {
      // Watertight thin plate: rounded nose/tail, minimum ~1.2 cells half-thickness
      return 0.016 * Math.pow(Math.sin(Math.PI * Math.pow(uc, 0.42)), 0.65);
    }
    if (spec.laminar) {
      // Aft-peak laminar thickness distribution (maximum thickness around 38% chord)
      return 5 * spec.thick * (
        0.232 * Math.sqrt(uc) +
        0.045 * uc -
        0.515 * uc * uc +
        0.382 * uc * uc * uc -
        0.144 * uc * uc * uc * uc
      );
    }
    // Standard NACA 4-digit thickness distribution
    return 5 * spec.thick * (
      0.2969 * Math.sqrt(uc) -
      0.1260 * uc -
      0.3516 * uc * uc +
      0.2843 * uc * uc * uc -
      0.1015 * uc * uc * uc * uc
    );
  }

  function airfoilCamberLine(spec, u) {
    const uc = clamp(u, 0, 1);
    return 4 * (spec.camber || 0) * uc * (1 - uc);
  }

  function buildOutlinePoints(spec, cx, cy, chord, aoaRad) {
    const cosA = Math.cos(aoaRad);
    const sinA = Math.sin(aoaRad);
    const mapPt = (u, zNorm) => {
      const dx = (u - 0.25) * chord;
      const dz = zNorm * chord;
      return {
        x: cx + dx * cosA + dz * sinA,
        y: cy - dx * sinA + dz * cosA
      };
    };
    if (spec.kind === "poly") {
      return spec.pts.map((p) => mapPt(p.x, p.z));
    }
    const N = 44;
    const upper = [];
    const lower = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      // Cosine clustering for crisp leading-edge curvature
      const u = 0.5 * (1 - Math.cos(Math.PI * t));
      const yt = airfoilHalfThickness(spec, u);
      const yc = airfoilCamberLine(spec, u);
      upper.push(mapPt(u, yc + yt));
      if (i > 0 && i < N) lower.push(mapPt(u, yc - yt));
    }
    lower.reverse();
    return upper.concat(lower);
  }

  function rasterizeWings(nx, ny, spec, aoaDeg, hasUpperWing) {
    const solid = new Uint8Array(nx * ny);
    const chord = Math.max(16, Math.round(nx * 0.26));
    const cx = nx * 0.30;
    const cy = hasUpperWing ? ny * 0.41 : ny * 0.50;
    const aoaRad = (clamp(aoaDeg, -30, 30) * Math.PI) / 180;

    const wings = [{ cx, cy, chord, aoaRad }];
    if (hasUpperWing) {
      const upperChord = Math.max(14, Math.round(chord * 0.88));
      const upperCx = cx - 0.12 * chord;
      const upperCy = clamp(cy + 0.66 * chord, 14, ny - 14);
      wings.push({ cx: upperCx, cy: upperCy, chord: upperChord, aoaRad });
    }

    const outlines = wings.map((w) => buildOutlinePoints(spec, w.cx, w.cy, w.chord, w.aoaRad));

    for (let j = 1; j < ny - 1; j++) {
      for (let i = 2; i < nx - 2; i++) {
        const px = i + 0.5;
        const py = j + 0.5;
        let hit = false;
        for (let wIdx = 0; wIdx < wings.length; wIdx++) {
          const w = wings[wIdx];
          const dx = px - w.cx;
          const dy = py - w.cy;
          const cosA = Math.cos(w.aoaRad);
          const sinA = Math.sin(w.aoaRad);
          const xc = dx * cosA - dy * sinA;
          const yc = dx * sinA + dy * cosA;
          const u = xc / w.chord + 0.25;
          if (u < -0.015 || u > 1.015) continue;
          if (spec.kind === "poly") {
            const zn = yc / w.chord;
            if (pointInPolygon(spec.pts, u, zn)) {
              hit = true;
              break;
            }
          } else {
            const uc = clamp(u, 0, 1);
            const minHalf = spec.flat ? 1.15 : (uc < 0.97 ? 0.8 : 0.55);
            const yt = Math.max(minHalf, airfoilHalfThickness(spec, uc) * w.chord);
            const ym = airfoilCamberLine(spec, uc) * w.chord;
            if (u >= 0 && u <= 1 && Math.abs(yc - ym) <= yt) {
              hit = true;
              break;
            }
          }
        }
        if (hit) solid[j * nx + i] = 1;
      }
    }

    return { solid, wings, outlines, chord };
  }

  function windToLatticeU0(windMs) {
    const v = Number(windMs);
    if (!Number.isFinite(v) || v <= 0) return 0;
    return clamp(0.044 + (clamp(v, 0, 35) / 35) * 0.062, 0.044, 0.106);
  }

  // Detect true hardware WebGL2 float MRT support (excluding software SwiftShader/llvmpipe where CPU Float32Array is faster)
  let cachedWebGL2Cap = null;
  function hasWebGL2Float() {
    if (cachedWebGL2Cap !== null) return cachedWebGL2Cap;
    cachedWebGL2Cap = false;
    if (typeof document === "undefined") return false;
    try {
      const cv = document.createElement("canvas");
      cv.width = 4;
      cv.height = 4;
      const gl = cv.getContext("webgl2", { antialias: false, depth: false, stencil: false });
      if (!gl) return false;
      const extFloat = gl.getExtension("EXT_color_buffer_float");
      if (!extFloat) return false;
      if (gl.getParameter(gl.MAX_COLOR_ATTACHMENTS) < 4 || gl.getParameter(gl.MAX_DRAW_BUFFERS) < 4) return false;
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      if (dbg) {
        const renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "");
        if (/SwiftShader|llvmpipe|Software/i.test(renderer)) return false;
      }
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, 4, 0, gl.RGBA, gl.FLOAT, null);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      cachedWebGL2Cap = ok;
      return ok;
    } catch {
      cachedWebGL2Cap = false;
      return false;
    }
  }

  // WebGL2 TRT D2Q9 MRT GPU backend (adapted from rafaelanderka/lattice-boltzmann-simulator, MIT)
  function createWebGL2Accelerator(nx, ny) {
    if (!hasWebGL2Float()) return null;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = nx;
      canvas.height = ny;
      const gl = canvas.getContext("webgl2", { antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true });
      if (!gl || !gl.getExtension("EXT_color_buffer_float")) return null;

      const vsSrc = `#version 300 es
        in vec2 aPos;
        out vec2 UV;
        void main() {
          UV = aPos * 0.5 + 0.5;
          gl_Position = vec4(aPos, 0.0, 1.0);
        }`;

      const fsCollisionSrc = `#version 300 es
        precision highp float;
        precision highp sampler2D;
        const float TRT0 = 2.0 / 9.0;
        const float TRT14 = 1.0 / 18.0;
        const float TRT58 = 1.0 / 72.0;
        uniform sampler2D uNodeIds;
        uniform sampler2D uFluidData[4];
        uniform float uPlusOmega;
        uniform float uMinusOmega;
        uniform float uU0;
        uniform vec2 uTexelSize;
        in vec2 UV;
        layout(location = 0) out vec4 out0;
        layout(location = 1) out vec4 out1;
        layout(location = 2) out vec4 out2;
        layout(location = 3) out vec4 out3;
        void main() {
          vec4 d0 = texture(uFluidData[0], UV);
          vec4 d1 = texture(uFluidData[1], UV);
          vec4 d2 = texture(uFluidData[2], UV);
          vec4 d3 = texture(uFluidData[3], UV);
          int nodeId = int(texture(uNodeIds, UV).x + 0.5);
          if (nodeId == 1) {
            out0 = vec4(0.0);
            out1 = d1; out2 = d2; out3 = d3;
            return;
          }
          vec2 vel = d0.xy;
          float rho = max(0.4, d1.x);
          float f0 = d1.y, f1 = d1.z, f2 = d1.w;
          float f3 = d2.x, f4 = d2.y, f5 = d2.z, f6 = d2.w;
          float f7 = d3.x, f8 = d3.y;

          float u2 = -3.0 * dot(vel, vel);
          float vxy = vel.x + vel.y;
          float vmxy = -vel.x + vel.y;
          float pEq0 = TRT0 * rho * (2.0 + u2);
          float pEq1 = TRT14 * rho * (2.0 + 9.0 * vel.x * vel.x + u2);
          float pEq2 = TRT14 * rho * (2.0 + 9.0 * vel.y * vel.y + u2);
          float mEq1 = TRT14 * rho * (6.0 * vel.x);
          float mEq2 = TRT14 * rho * (6.0 * vel.y);
          float pEq5 = TRT58 * rho * (2.0 + 9.0 * vxy * vxy + u2);
          float pEq6 = TRT58 * rho * (2.0 + 9.0 * vmxy * vmxy + u2);
          float mEq5 = TRT58 * rho * (6.0 * vxy);
          float mEq6 = TRT58 * rho * (6.0 * vmxy);

          float p1 = 0.5 * (f1 + f3), m1 = 0.5 * (f1 - f3);
          float p2 = 0.5 * (f2 + f4), m2 = 0.5 * (f2 - f4);
          float p5 = 0.5 * (f5 + f7), m5 = 0.5 * (f5 - f7);
          float p6 = 0.5 * (f6 + f8), m6 = 0.5 * (f6 - f8);

          // Non-equilibrium momentum flux tensor for Smagorinsky subgrid stability (matches CPU solver)
          float qxx = 2.0 * (p1 - pEq1) + 2.0 * (p5 - pEq5) + 2.0 * (p6 - pEq6);
          float qyy = 2.0 * (p2 - pEq2) + 2.0 * (p5 - pEq5) + 2.0 * (p6 - pEq6);
          float qxy = 2.0 * (p5 - pEq5) - 2.0 * (p6 - pEq6);
          float piNorm = sqrt(qxx * qxx + qyy * qyy + 2.0 * qxy * qxy);
          float tau0 = 1.0 / uPlusOmega;
          float tauEff = 0.5 * (tau0 + sqrt(tau0 * tau0 + (18.0 * 1.41421356 * 0.0256 * piNorm) / max(0.5, rho)));
          float pOmega = 1.0 / tauEff;
          float mOmega = 1.0 / (0.5 + 0.1875 / max(0.015, tauEff - 0.5));

          // Gentle sponge damping in last 8 columns to suppress outlet reflections
          float xCell = UV.x / uTexelSize.x;
          float sponge = clamp((xCell - (1.0 / uTexelSize.x - 8.0)) / 8.0, 0.0, 1.0);
          float sp2 = sponge * sponge;
          pOmega = mix(pOmega, 1.0, 0.7 * sp2);
          mOmega = mix(mOmega, 1.0, 0.7 * sp2);

          f0 = max(0.0, f0 - pOmega * (f0 - pEq0));
          f1 = max(0.0, f1 - pOmega * (p1 - pEq1) - mOmega * (m1 - mEq1));
          f3 = max(0.0, f3 - pOmega * (p1 - pEq1) + mOmega * (m1 - mEq1));
          f2 = max(0.0, f2 - pOmega * (p2 - pEq2) - mOmega * (m2 - mEq2));
          f4 = max(0.0, f4 - pOmega * (p2 - pEq2) + mOmega * (m2 - mEq2));
          f5 = max(0.0, f5 - pOmega * (p5 - pEq5) - mOmega * (m5 - mEq5));
          f7 = max(0.0, f7 - pOmega * (p5 - pEq5) + mOmega * (m5 - mEq5));
          f6 = max(0.0, f6 - pOmega * (p6 - pEq6) - mOmega * (m6 - mEq6));
          f8 = max(0.0, f8 - pOmega * (p6 - pEq6) + mOmega * (m6 - mEq6));

          out0 = vec4(vel, 0.0, 0.0);
          out1 = vec4(rho, f0, f1, f2);
          out2 = vec4(f3, f4, f5, f6);
          out3 = vec4(f7, f8, 0.0, 0.0);
        }`;

      const fsStreamSrc = `#version 300 es
        precision highp float;
        precision highp sampler2D;
        uniform sampler2D uNodeIds;
        uniform sampler2D uFluidData[4];
        uniform vec2 uTexelSize;
        uniform float uU0;
        in vec2 UV;
        layout(location = 0) out vec4 out0;
        layout(location = 1) out vec4 out1;
        layout(location = 2) out vec4 out2;
        layout(location = 3) out vec4 out3;
        bool isWall(vec2 uv) {
          return uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || int(texture(uNodeIds, uv).x + 0.5) == 1;
        }
        void main() {
          int nodeId = int(texture(uNodeIds, UV).x + 0.5);
          vec4 d1 = texture(uFluidData[1], UV);
          vec4 d2 = texture(uFluidData[2], UV);
          vec4 d3 = texture(uFluidData[3], UV);
          if (nodeId == 1) {
            out0 = vec4(0.0);
            out1 = vec4(1.0, d1.yzw);
            out2 = d2; out3 = d3;
            return;
          }
          float ox = uTexelSize.x, oy = uTexelSize.y;
          vec2 uvL = UV - vec2(ox, 0.0), uvR = UV + vec2(ox, 0.0);
          vec2 uvB = UV - vec2(0.0, oy), uvT = UV + vec2(0.0, oy);
          vec2 uvBL = UV - vec2(ox, oy), uvBR = UV + vec2(ox, -oy);
          vec2 uvTR = UV + vec2(ox, oy), uvTL = UV + vec2(-ox, oy);

          float f0 = d1.y;
          float f1 = isWall(uvL) ? d2.x : texture(uFluidData[1], uvL).z;
          float f2 = uvB.y < 0.0 ? d2.y : (isWall(uvB) ? d2.y : texture(uFluidData[1], uvB).w);
          float f3 = isWall(uvR) ? d1.z : texture(uFluidData[2], uvR).x;
          float f4 = uvT.y > 1.0 ? d1.w : (isWall(uvT) ? d1.w : texture(uFluidData[2], uvT).y);
          float f5 = (uvB.y < 0.0 || isWall(uvBL)) ? d3.x : texture(uFluidData[2], uvBL).z;
          float f6 = (uvB.y < 0.0 || isWall(uvBR)) ? d3.y : texture(uFluidData[2], uvBR).w;
          float f7 = (uvT.y > 1.0 || isWall(uvTR)) ? d2.z : texture(uFluidData[3], uvTR).x;
          float f8 = (uvT.y > 1.0 || isWall(uvTL)) ? d2.w : texture(uFluidData[3], uvTL).y;

          // Free-slip top/bottom walls
          if (UV.y < oy) { f2 = f4; f5 = f8; f6 = f7; }
          if (UV.y > 1.0 - oy) { f4 = f2; f7 = f6; f8 = f5; }

          // Zou-He inlet (left) & fixed-pressure outlet (right)
          if (UV.x < ox) {
            float rhoIn = clamp((f0 + f2 + f4 + 2.0 * (f3 + f6 + f7)) / max(0.5, 1.0 - uU0), 0.75, 1.25);
            f1 = f3 + (2.0 / 3.0) * rhoIn * uU0;
            f5 = f7 - 0.5 * (f2 - f4) + (1.0 / 6.0) * rhoIn * uU0;
            f8 = f6 + 0.5 * (f2 - f4) + (1.0 / 6.0) * rhoIn * uU0;
          } else if (UV.x > 1.0 - ox) {
            float rhoOut = 1.0;
            float uxOut = clamp(-1.0 + (f0 + f2 + f4 + 2.0 * (f1 + f5 + f8)) / rhoOut, -0.25, 0.28);
            f3 = f1 - (2.0 / 3.0) * rhoOut * uxOut;
            f6 = f8 + 0.5 * (f2 - f4) - (1.0 / 6.0) * rhoOut * uxOut;
            f7 = f5 - 0.5 * (f2 - f4) - (1.0 / 6.0) * rhoOut * uxOut;
          }

          float rho = max(0.4, f0 + f1 + f2 + f3 + f4 + f5 + f6 + f7 + f8);
          vec2 vel = vec2(f1 - f3 + f5 - f6 - f7 + f8, f2 - f4 + f5 + f6 - f7 - f8) / rho;
          float spd = length(vel);
          if (spd > 0.35) vel *= 0.35 / spd;

          out0 = vec4(vel, 0.0, 0.0);
          out1 = vec4(rho, f0, f1, f2);
          out2 = vec4(f3, f4, f5, f6);
          out3 = vec4(f7, f8, 0.0, 0.0);
        }`;

      const compile = (type, src) => {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || "shader err");
        return sh;
      };
      const link = (vs, fs) => {
        const p = gl.createProgram();
        gl.attachShader(p, vs);
        gl.attachShader(p, fs);
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "link err");
        return p;
      };

      const vs = compile(gl.VERTEX_SHADER, vsSrc);
      const progCollision = link(vs, compile(gl.FRAGMENT_SHADER, fsCollisionSrc));
      const progStream = link(vs, compile(gl.FRAGMENT_SHADER, fsStreamSrc));

      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      const makeTex = (internalFormat, format, type, data) => {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, nx, ny, 0, format, type, data);
        return t;
      };

      const nodeTex = makeTex(gl.R8, gl.RED, gl.UNSIGNED_BYTE, null);
      const banks = [0, 1].map(() => {
        const textures = [0, 1, 2, 3].map(() => makeTex(gl.RGBA32F, gl.RGBA, gl.FLOAT, null));
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        textures.forEach((tex, idx) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + idx, gl.TEXTURE_2D, tex, 0));
        gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2, gl.COLOR_ATTACHMENT3]);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("FBO incomplete");
        return { textures, fbo };
      });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      let ping = 0;
      const buf0 = new Float32Array(nx * ny * 4);
      const buf1 = new Float32Array(nx * ny * 4);
      const buf2 = new Float32Array(nx * ny * 4);
      const buf3 = new Float32Array(nx * ny * 4);

      function uploadState(solid, ux, uy, rho, f) {
        const nCells = nx * ny;
        const nodeBytes = new Uint8Array(nCells);
        for (let k = 0; k < nCells; k++) {
          nodeBytes[k] = solid[k] ? 1 : 0;
          const k4 = k * 4, k9 = k * 9;
          buf0[k4] = ux[k]; buf0[k4 + 1] = uy[k]; buf0[k4 + 2] = 0; buf0[k4 + 3] = 0;
          buf1[k4] = rho[k]; buf1[k4 + 1] = f[k9]; buf1[k4 + 2] = f[k9 + 1]; buf1[k4 + 3] = f[k9 + 2];
          buf2[k4] = f[k9 + 3]; buf2[k4 + 1] = f[k9 + 4]; buf2[k4 + 2] = f[k9 + 5]; buf2[k4 + 3] = f[k9 + 6];
          buf3[k4] = f[k9 + 7]; buf3[k4 + 1] = f[k9 + 8]; buf3[k4 + 2] = 0; buf3[k4 + 3] = 0;
        }
        gl.bindTexture(gl.TEXTURE_2D, nodeTex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, nx, ny, gl.RED, gl.UNSIGNED_BYTE, nodeBytes);
        const target = banks[ping];
        [buf0, buf1, buf2, buf3].forEach((b, i) => {
          gl.bindTexture(gl.TEXTURE_2D, target.textures[i]);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, nx, ny, gl.RGBA, gl.FLOAT, b);
        });
      }

      function uploadMask(solid) {
        const nCells = nx * ny;
        const nodeBytes = new Uint8Array(nCells);
        for (let k = 0; k < nCells; k++) nodeBytes[k] = solid[k] ? 1 : 0;
        gl.bindTexture(gl.TEXTURE_2D, nodeTex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, nx, ny, gl.RED, gl.UNSIGNED_BYTE, nodeBytes);
      }

      function stepGpu(count, plusOmega, minusOmega, u0) {
        gl.viewport(0, 0, nx, ny);
        gl.bindVertexArray(vao);
        for (let s = 0; s < count; s++) {
          // Collision
          const src = banks[ping];
          const dst = banks[1 - ping];
          gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
          gl.useProgram(progCollision);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, nodeTex);
          gl.uniform1i(gl.getUniformLocation(progCollision, "uNodeIds"), 0);
          for (let i = 0; i < 4; i++) {
            gl.activeTexture(gl.TEXTURE1 + i);
            gl.bindTexture(gl.TEXTURE_2D, src.textures[i]);
            gl.uniform1i(gl.getUniformLocation(progCollision, `uFluidData[${i}]`), 1 + i);
          }
          gl.uniform1f(gl.getUniformLocation(progCollision, "uPlusOmega"), plusOmega);
          gl.uniform1f(gl.getUniformLocation(progCollision, "uMinusOmega"), minusOmega);
          gl.uniform1f(gl.getUniformLocation(progCollision, "uU0"), u0);
          gl.uniform2f(gl.getUniformLocation(progCollision, "uTexelSize"), 1 / nx, 1 / ny);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

          // Streaming
          ping = 1 - ping;
          const srcS = banks[ping];
          const dstS = banks[1 - ping];
          gl.bindFramebuffer(gl.FRAMEBUFFER, dstS.fbo);
          gl.useProgram(progStream);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, nodeTex);
          gl.uniform1i(gl.getUniformLocation(progStream, "uNodeIds"), 0);
          for (let i = 0; i < 4; i++) {
            gl.activeTexture(gl.TEXTURE1 + i);
            gl.bindTexture(gl.TEXTURE_2D, srcS.textures[i]);
            gl.uniform1i(gl.getUniformLocation(progStream, `uFluidData[${i}]`), 1 + i);
          }
          gl.uniform2f(gl.getUniformLocation(progStream, "uTexelSize"), 1 / nx, 1 / ny);
          gl.uniform1f(gl.getUniformLocation(progStream, "uU0"), u0);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          ping = 1 - ping;
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }

      function syncToHost(ux, uy, rho, fOut) {
        const cur = banks[ping];
        gl.bindFramebuffer(gl.FRAMEBUFFER, cur.fbo);
        gl.readBuffer(gl.COLOR_ATTACHMENT0);
        gl.readPixels(0, 0, nx, ny, gl.RGBA, gl.FLOAT, buf0);
        gl.readBuffer(gl.COLOR_ATTACHMENT1);
        gl.readPixels(0, 0, nx, ny, gl.RGBA, gl.FLOAT, buf1);
        if (fOut) {
          gl.readBuffer(gl.COLOR_ATTACHMENT2);
          gl.readPixels(0, 0, nx, ny, gl.RGBA, gl.FLOAT, buf2);
          gl.readBuffer(gl.COLOR_ATTACHMENT3);
          gl.readPixels(0, 0, nx, ny, gl.RGBA, gl.FLOAT, buf3);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        const nCells = nx * ny;
        for (let k = 0; k < nCells; k++) {
          const k4 = k * 4;
          ux[k] = buf0[k4];
          uy[k] = buf0[k4 + 1];
          rho[k] = buf1[k4];
          if (fOut) {
            const k9 = k * 9;
            fOut[k9] = buf1[k4 + 1];
            fOut[k9 + 1] = buf1[k4 + 2];
            fOut[k9 + 2] = buf1[k4 + 3];
            fOut[k9 + 3] = buf2[k4];
            fOut[k9 + 4] = buf2[k4 + 1];
            fOut[k9 + 5] = buf2[k4 + 2];
            fOut[k9 + 6] = buf2[k4 + 3];
            fOut[k9 + 7] = buf3[k4];
            fOut[k9 + 8] = buf3[k4 + 1];
          }
        }
      }

      function dispose() {
        gl.deleteVertexArray(vao);
        gl.deleteBuffer(vbo);
        gl.deleteTexture(nodeTex);
        for (const b of banks) {
          gl.deleteFramebuffer(b.fbo);
          for (const t of b.textures) gl.deleteTexture(t);
        }
        gl.deleteProgram(progCollision);
        gl.deleteProgram(progStream);
      }

      return { uploadState, uploadMask, stepGpu, syncToHost, dispose };
    } catch {
      return null;
    }
  }

  function createSolver(options = {}) {
    const lowDetail = !!options.lowDetail;
    const nx = Math.max(48, Math.round(options.nx || (lowDetail ? 120 : 168)));
    const ny = Math.max(28, Math.round(options.ny || (lowDetail ? 60 : 84)));
    const nCells = nx * ny;

    let currentAirfoil = options.airfoil ?? "classic";
    let currentAoaDeg = Number.isFinite(options.aoaDeg) ? options.aoaDeg : 5;
    let currentWindMs = Number.isFinite(options.windMs) ? Math.max(0, options.windMs) : 12;
    let currentHasUpperWing = !!options.hasUpperWing;

    let spec = resolveAirfoilSpec(currentAirfoil);
    let u0 = windToLatticeU0(currentWindMs);
    // Tuned kinematic viscosity: Re ~ 350-500 so <=10 deg is smooth/laminar and >=13 deg sheds Karman vortices
    const nu = 0.0078;
    const plusOmega = 1 / (3 * nu + 0.5);
    const minusOmega = 1 / (0.5 + TRT_MAGIC / (1 / plusOmega - 0.5));

    const fA = new Float32Array(nCells * 9);
    const fB = new Float32Array(nCells * 9);
    const ux = new Float32Array(nCells);
    const uy = new Float32Array(nCells);
    const rho = new Float32Array(nCells);
    const curl = new Float32Array(nCells);

    // Three scalar dye channels: upper 12 rake streams, lower 12 rake streams, interactive wand dye
    const dyeUpper = new Float32Array(nCells);
    const dyeLower = new Float32Array(nCells);
    const dyeWand = new Float32Array(nCells);
    const dyeTmpA = new Float32Array(nCells);
    const dyeTmpB = new Float32Array(nCells);
    const dyeTmpC = new Float32Array(nCells);
    const dyePredA = new Float32Array(nCells);
    const dyePredB = new Float32Array(nCells);
    const dyePredC = new Float32Array(nCells);

    let geom = rasterizeWings(nx, ny, spec, currentAoaDeg, currentHasUpperWing);
    let solid = geom.solid;
    let stepCount = 0;

    // 24 horizontal smoke nozzles on left inlet
    const nozzleCount = 24;
    const nozzleYs = new Float32Array(nozzleCount);
    for (let k = 0; k < nozzleCount; k++) {
      nozzleYs[k] = 4.5 + ((ny - 9) * k) / (nozzleCount - 1);
    }

    function writeEquilibriumCell(arr, idx9, r, vx, vy) {
      const u2 = -1.5 * (vx * vx + vy * vy);
      const c1 = 3 * vx, c2 = 3 * vy, c5 = 3 * (vx + vy), c6 = 3 * (-vx + vy);
      arr[idx9]     = (4 / 9) * r * (1 + u2);
      arr[idx9 + 1] = (1 / 9) * r * (1 + c1 + 0.5 * c1 * c1 + u2);
      arr[idx9 + 2] = (1 / 9) * r * (1 + c2 + 0.5 * c2 * c2 + u2);
      arr[idx9 + 3] = (1 / 9) * r * (1 - c1 + 0.5 * c1 * c1 + u2);
      arr[idx9 + 4] = (1 / 9) * r * (1 - c2 + 0.5 * c2 * c2 + u2);
      arr[idx9 + 5] = (1 / 36) * r * (1 + c5 + 0.5 * c5 * c5 + u2);
      arr[idx9 + 6] = (1 / 36) * r * (1 + c6 + 0.5 * c6 * c6 + u2);
      arr[idx9 + 7] = (1 / 36) * r * (1 - c5 + 0.5 * c5 * c5 + u2);
      arr[idx9 + 8] = (1 / 36) * r * (1 - c6 + 0.5 * c6 * c6 + u2);
    }

    function initField() {
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const idx = j * nx + i;
          if (solid[idx]) {
            rho[idx] = 1.0;
            ux[idx] = 0;
            uy[idx] = 0;
            writeEquilibriumCell(fA, idx * 9, 1.0, 0, 0);
          } else {
            // Tiny cross-stream perturbation proportional to u0 breaks symmetry only at stall
            const eps = u0 * 1e-4 * Math.sin((j / ny) * Math.PI * 3);
            rho[idx] = 1.0;
            ux[idx] = u0;
            uy[idx] = eps;
            writeEquilibriumCell(fA, idx * 9, 1.0, u0, eps);
          }
        }
      }
      fB.set(fA);
    }

    initField();

    const wantBackend = options.backend || "auto";
    const gpu = wantBackend === "cpu" ? null : createWebGL2Accelerator(nx, ny);
    let gpuDirty = false;
    if (gpu) {
      gpu.uploadState(solid, ux, uy, rho, fA);
    }

    function injectRakeNozzles() {
      if (u0 <= 0) return;
      const splitY = geom.wings[0].cy;
      for (let n = 0; n < nozzleCount; n++) {
        const y0 = nozzleYs[n];
        const jMin = Math.max(2, Math.floor(y0 - 1.1));
        const jMax = Math.min(ny - 3, Math.ceil(y0 + 1.1));
        const isUpper = y0 >= splitY;
        const target = isUpper ? dyeUpper : dyeLower;
        for (let j = jMin; j <= jMax; j++) {
          const profile = Math.exp(-((j - y0) * (j - y0)) / 0.34);
          if (profile < 0.08) continue;
          for (let i = 1; i <= 2; i++) {
            const idx = j * nx + i;
            if (!solid[idx]) target[idx] = Math.max(target[idx], profile);
          }
        }
      }
    }

    function sampleBilinear(field, x, y) {
      const xc = clamp(x, 0, nx - 1.001);
      const yc = clamp(y, 0, ny - 1.001);
      const x0 = xc | 0, y0 = yc | 0;
      const x1 = x0 + 1, y1 = y0 + 1;
      const fx = xc - x0, fy = yc - y0;
      const i00 = y0 * nx + x0, i10 = i00 + 1;
      const i01 = y1 * nx + x0, i11 = i01 + 1;
      const v0 = field[i00] + fx * (field[i10] - field[i00]);
      const v1 = field[i01] + fx * (field[i11] - field[i01]);
      return v0 + fy * (v1 - v0);
    }

    function advectDyeField(src, pred, dst, dt, fade) {
      // Predictor (backward trace)
      for (let j = 0; j < ny; j++) {
        const row = j * nx;
        for (let i = 0; i < nx; i++) {
          const idx = row + i;
          if (solid[idx]) { pred[idx] = 0; continue; }
          pred[idx] = sampleBilinear(src, i - ux[idx] * dt, j - uy[idx] * dt);
        }
      }
      // MacCormack corrector (forward trace error correction + clamping)
      for (let j = 0; j < ny; j++) {
        const row = j * nx;
        for (let i = 0; i < nx; i++) {
          const idx = row + i;
          if (solid[idx] || i === 0) { dst[idx] = 0; continue; }
          const bx = i - ux[idx] * dt;
          const by = j - uy[idx] * dt;
          const xc = clamp(bx, 0, nx - 1.001);
          const yc = clamp(by, 0, ny - 1.001);
          const x0 = xc | 0, y0 = yc | 0;
          const i00 = y0 * nx + x0;
          const s00 = src[i00], s10 = src[i00 + 1], s01 = src[i00 + nx], s11 = src[i00 + nx + 1];
          const lo = Math.min(s00, s10, s01, s11);
          const hi = Math.max(s00, s10, s01, s11);
          const fwd = sampleBilinear(pred, i + ux[idx] * dt, j + uy[idx] * dt);
          const val = pred[idx] + 0.5 * (src[idx] - fwd);
          dst[idx] = clamp(val, lo, hi) * fade;
        }
      }
    }

    function advectAllDyes(dt) {
      injectRakeNozzles();
      const flowDt = dt * 2.5;
      advectDyeField(dyeUpper, dyePredA, dyeTmpA, flowDt, 0.9992);
      advectDyeField(dyeLower, dyePredB, dyeTmpB, flowDt, 0.9992);
      advectDyeField(dyeWand, dyePredC, dyeTmpC, flowDt, 0.9965);
      dyeUpper.set(dyeTmpA);
      dyeLower.set(dyeTmpB);
      dyeWand.set(dyeTmpC);
    }

    function stepCpu(n) {
      for (let s = 0; s < n; s++) {
        // 1. TRT Collision with local Smagorinsky shear regularization & outlet sponge
        for (let j = 0; j < ny; j++) {
          const row = j * nx;
          for (let i = 0; i < nx; i++) {
            const idx = row + i;
            const k = idx * 9;
            if (solid[idx]) continue;

            const r = rho[idx];
            const vx = ux[idx];
            const vy = uy[idx];
            const f0 = fA[k], f1 = fA[k + 1], f2 = fA[k + 2], f3 = fA[k + 3], f4 = fA[k + 4];
            const f5 = fA[k + 5], f6 = fA[k + 6], f7 = fA[k + 7], f8 = fA[k + 8];

            const u2 = -3 * (vx * vx + vy * vy);
            const vxy = vx + vy;
            const vmxy = -vx + vy;
            const r14 = (1 / 18) * r;
            const r58 = (1 / 72) * r;

            const pEq0 = (2 / 9) * r * (2 + u2);
            const pEq1 = r14 * (2 + 9 * vx * vx + u2);
            const pEq2 = r14 * (2 + 9 * vy * vy + u2);
            const mEq1 = r14 * (6 * vx);
            const mEq2 = r14 * (6 * vy);
            const pEq5 = r58 * (2 + 9 * vxy * vxy + u2);
            const pEq6 = r58 * (2 + 9 * vmxy * vmxy + u2);
            const mEq5 = r58 * (6 * vxy);
            const mEq6 = r58 * (6 * vmxy);

            const p1 = 0.5 * (f1 + f3), m1 = 0.5 * (f1 - f3);
            const p2 = 0.5 * (f2 + f4), m2 = 0.5 * (f2 - f4);
            const p5 = 0.5 * (f5 + f7), m5 = 0.5 * (f5 - f7);
            const p6 = 0.5 * (f6 + f8), m6 = 0.5 * (f6 - f8);

            // Non-equilibrium momentum flux tensor for Smagorinsky subgrid stability
            const qxx = 2 * (p1 - pEq1) + 2 * (p5 - pEq5) + 2 * (p6 - pEq6);
            const qyy = 2 * (p2 - pEq2) + 2 * (p5 - pEq5) + 2 * (p6 - pEq6);
            const qxy = 2 * (p5 - pEq5) - 2 * (p6 - pEq6);
            const piNorm = Math.sqrt(qxx * qxx + qyy * qyy + 2 * qxy * qxy);
            const tau0 = 1 / plusOmega;
            const tauEff = 0.5 * (tau0 + Math.sqrt(tau0 * tau0 + (18 * Math.SQRT2 * SMAGORINSKY_CS2 * piNorm) / Math.max(0.5, r)));
            let pOmega = 1 / tauEff;
            let mOmega = 1 / (0.5 + TRT_MAGIC / Math.max(0.015, tauEff - 0.5));

            // Gentle sponge damping in last 8 columns to eliminate outlet pressure reflections
            if (i >= nx - 8) {
              const sp = (i - (nx - 8)) / 8;
              const s2 = sp * sp;
              pOmega = pOmega * (1 - 0.7 * s2) + 1.0 * (0.7 * s2);
              mOmega = mOmega * (1 - 0.7 * s2) + 1.0 * (0.7 * s2);
            }

            fA[k]     = f0 - pOmega * (f0 - pEq0);
            fA[k + 1] = f1 - pOmega * (p1 - pEq1) - mOmega * (m1 - mEq1);
            fA[k + 3] = f3 - pOmega * (p1 - pEq1) + mOmega * (m1 - mEq1);
            fA[k + 2] = f2 - pOmega * (p2 - pEq2) - mOmega * (m2 - mEq2);
            fA[k + 4] = f4 - pOmega * (p2 - pEq2) + mOmega * (m2 - mEq2);
            fA[k + 5] = f5 - pOmega * (p5 - pEq5) - mOmega * (m5 - mEq5);
            fA[k + 7] = f7 - pOmega * (p5 - pEq5) + mOmega * (m5 - mEq5);
            fA[k + 6] = f6 - pOmega * (p6 - pEq6) - mOmega * (m6 - mEq6);
            fA[k + 8] = f8 - pOmega * (p6 - pEq6) + mOmega * (m6 - mEq6);
          }
        }

        // 2. Streaming + Exact Half-Way Bounce-Back on Solid Obstacles + Free-Slip Tunnel Walls
        for (let j = 0; j < ny; j++) {
          const row = j * nx;
          for (let i = 0; i < nx; i++) {
            const idx = row + i;
            const k = idx * 9;
            if (solid[idx]) {
              for (let d = 0; d < 9; d++) fB[k + d] = fA[k + d];
              ux[idx] = 0;
              uy[idx] = 0;
              continue;
            }

            // Pull from neighbors; if neighbor is solid, bounce back own opposite post-collision population
            const iL = Math.max(0, i - 1);
            const iR = Math.min(nx - 1, i + 1);
            const g0 = fA[k];
            const g1 = i > 0 ? (!solid[idx - 1] ? fA[(idx - 1) * 9 + 1] : fA[k + 3]) : fA[k + 1];
            const g2 = j > 0 ? (!solid[idx - nx] ? fA[(idx - nx) * 9 + 2] : fA[k + 4]) : fA[k + 4];
            const g3 = i < nx - 1 ? (!solid[idx + 1] ? fA[(idx + 1) * 9 + 3] : fA[k + 1]) : fA[(row + nx - 2) * 9 + 3];
            const g4 = j < ny - 1 ? (!solid[idx + nx] ? fA[(idx + nx) * 9 + 4] : fA[k + 2]) : fA[k + 2];

            const g5 = (i > 0 && j > 0) ? (!solid[idx - nx - 1] ? fA[(idx - nx - 1) * 9 + 5] : fA[k + 7])
              : (j === 0 ? fA[(row + iL) * 9 + 8] : fA[k + 5]);
            const g6 = (i < nx - 1 && j > 0) ? (!solid[idx - nx + 1] ? fA[(idx - nx + 1) * 9 + 6] : fA[k + 8])
              : (j === 0 ? fA[(row + iR) * 9 + 7] : fA[k + 6]);
            const g7 = (i < nx - 1 && j < ny - 1) ? (!solid[idx + nx + 1] ? fA[(idx + nx + 1) * 9 + 7] : fA[k + 5])
              : (j === ny - 1 ? fA[(row + iR) * 9 + 6] : fA[k + 7]);
            const g8 = (i > 0 && j < ny - 1) ? (!solid[idx + nx - 1] ? fA[(idx + nx - 1) * 9 + 8] : fA[k + 6])
              : (j === ny - 1 ? fA[(row + iL) * 9 + 5] : fA[k + 8]);

            let b0 = g0, b1 = g1, b2 = g2, b3 = g3, b4 = g4, b5 = g5, b6 = g6, b7 = g7, b8 = g8;

            // Left inlet (interior rows): Zou-He Dirichlet velocity (u0, 0)
            if (i === 0 && j > 0 && j < ny - 1) {
              const rIn = clamp((b0 + b2 + b4 + 2 * (b3 + b6 + b7)) / Math.max(0.5, 1 - u0), 0.8, 1.2);
              b1 = b3 + (2 / 3) * rIn * u0;
              b5 = b7 - 0.5 * (b2 - b4) + (1 / 6) * rIn * u0;
              b8 = b6 + 0.5 * (b2 - b4) + (1 / 6) * rIn * u0;
            } else if (i === nx - 1 && j > 0 && j < ny - 1) {
              // Right outlet: zero-gradient convective outflow + gentle reference density relaxation
              const prev = (row + nx - 2) * 9;
              b3 = fA[prev + 3];
              b6 = fA[prev + 6];
              b7 = fA[prev + 7];
            } else if (i === 0) {
              // Inlet corners: equilibrium
              const rEq = 1.0, u2c = -1.5 * u0 * u0, c1c = 3 * u0;
              b0 = (4 / 9) * rEq * (1 + u2c);
              b1 = (1 / 9) * rEq * (1 + c1c + 0.5 * c1c * c1c + u2c);
              b2 = b4 = (1 / 9) * rEq * (1 + u2c);
              b3 = (1 / 9) * rEq * (1 - c1c + 0.5 * c1c * c1c + u2c);
              b5 = b8 = (1 / 36) * rEq * (1 + c1c + 0.5 * c1c * c1c + u2c);
              b6 = b7 = (1 / 36) * rEq * (1 - c1c + 0.5 * c1c * c1c + u2c);
            }

            // Gentle density relaxation in the last 4 outlet columns to keep massSum bounded
            if (i >= nx - 4) {
              const alpha = ((i - (nx - 4)) / 4) * 0.12;
              const rCur = b0 + b1 + b2 + b3 + b4 + b5 + b6 + b7 + b8;
              const invRC = rCur > 1e-6 ? 1 / rCur : 1;
              const vxC = clamp((b1 - b3 + b5 - b6 - b7 + b8) * invRC, -0.25, 0.25);
              const vyC = clamp((b2 - b4 + b5 + b6 - b7 - b8) * invRC, -0.25, 0.25);
              const u2c = -1.5 * (vxC * vxC + vyC * vyC);
              const c1c = 3 * vxC, c2c = 3 * vyC, c5c = 3 * (vxC + vyC), c6c = 3 * (-vxC + vyC);
              b0 += alpha * ((4 / 9) * (1 + u2c) - b0);
              b1 += alpha * ((1 / 9) * (1 + c1c + 0.5 * c1c * c1c + u2c) - b1);
              b2 += alpha * ((1 / 9) * (1 + c2c + 0.5 * c2c * c2c + u2c) - b2);
              b3 += alpha * ((1 / 9) * (1 - c1c + 0.5 * c1c * c1c + u2c) - b3);
              b4 += alpha * ((1 / 9) * (1 - c2c + 0.5 * c2c * c2c + u2c) - b4);
              b5 += alpha * ((1 / 36) * (1 + c5c + 0.5 * c5c * c5c + u2c) - b5);
              b6 += alpha * ((1 / 36) * (1 + c6c + 0.5 * c6c * c6c + u2c) - b6);
              b7 += alpha * ((1 / 36) * (1 - c5c + 0.5 * c5c * c5c + u2c) - b7);
              b8 += alpha * ((1 / 36) * (1 - c6c + 0.5 * c6c * c6c + u2c) - b8);
            }

            fB[k] = b0; fB[k + 1] = b1; fB[k + 2] = b2; fB[k + 3] = b3; fB[k + 4] = b4;
            fB[k + 5] = b5; fB[k + 6] = b6; fB[k + 7] = b7; fB[k + 8] = b8;

            const r = b0 + b1 + b2 + b3 + b4 + b5 + b6 + b7 + b8;
            const invR = r > 1e-6 ? 1 / r : 1;
            let vx = (b1 - b3 + b5 - b6 - b7 + b8) * invR;
            let vy = (b2 - b4 + b5 + b6 - b7 - b8) * invR;
            const spd = Math.hypot(vx, vy);
            if (spd > 0.35) {
              const sc = 0.35 / spd;
              vx *= sc;
              vy *= sc;
            }
            rho[idx] = r;
            ux[idx] = vx;
            uy[idx] = vy;
          }
        }

        // Copy fB -> fA (fast native typed array copy)
        fA.set(fB);
        stepCount++;
      }
    }

    function step(n = 1) {
      const count = Math.max(0, Math.round(n));
      if (count <= 0) return;
      let left = count;
      while (left > 0) {
        const chunk = Math.min(left, 8);
        left -= chunk;
        if (gpu) {
          gpu.stepGpu(chunk, plusOmega, minusOmega, u0);
          stepCount += chunk;
          gpuDirty = true;
          gpu.syncToHost(ux, uy, rho);
          gpuDirty = false;
        } else {
          stepCpu(chunk);
        }
        // CFL-stable sub-stepped dye advection so smoke ribbons span the full tunnel smoothly
        const advSteps = Math.max(1, Math.ceil(chunk / 2));
        const subDt = chunk / advSteps;
        for (let k = 0; k < advSteps; k++) advectAllDyes(subDt);
      }
    }

    let currentAirfoilKey = typeof currentAirfoil === "string" ? currentAirfoil : JSON.stringify(currentAirfoil);

    function setFlow(next = {}) {
      let maskChanged = false;
      if (next.airfoil !== undefined) {
        const nextKey = typeof next.airfoil === "string" ? next.airfoil : JSON.stringify(next.airfoil);
        if (nextKey !== currentAirfoilKey) {
          currentAirfoil = next.airfoil;
          currentAirfoilKey = nextKey;
          spec = resolveAirfoilSpec(currentAirfoil);
          maskChanged = true;
        }
      }
      if (next.aoaDeg !== undefined && Number.isFinite(next.aoaDeg) && Math.abs(next.aoaDeg - currentAoaDeg) > 1e-6) {
        currentAoaDeg = next.aoaDeg;
        maskChanged = true;
      }
      if (next.hasUpperWing !== undefined && !!next.hasUpperWing !== currentHasUpperWing) {
        currentHasUpperWing = !!next.hasUpperWing;
        maskChanged = true;
      }
      if (next.windMs !== undefined && Number.isFinite(next.windMs)) {
        currentWindMs = Math.max(0, next.windMs);
        u0 = windToLatticeU0(currentWindMs);
      }

      if (maskChanged) {
        if (gpu && gpuDirty) {
          gpu.syncToHost(ux, uy, rho, fA);
          gpuDirty = false;
        }
        const prevSolid = solid;
        geom = rasterizeWings(nx, ny, spec, currentAoaDeg, currentHasUpperWing);
        solid = geom.solid;
        for (let idx = 0; idx < nCells; idx++) {
          if (solid[idx]) {
            ux[idx] = 0;
            uy[idx] = 0;
            rho[idx] = 1.0;
            dyeUpper[idx] = 0;
            dyeLower[idx] = 0;
            dyeWand[idx] = 0;
            writeEquilibriumCell(fA, idx * 9, 1.0, 0, 0);
          } else if (prevSolid[idx]) {
            // Uncovered cell smoothly recovers local equilibrium
            const vx = u0 * 0.5;
            ux[idx] = vx;
            uy[idx] = 0;
            rho[idx] = 1.0;
            writeEquilibriumCell(fA, idx * 9, 1.0, vx, 0);
          }
        }
        if (gpu) {
          gpu.uploadState(solid, ux, uy, rho, fA);
        }
      }
    }

    function injectDye(nxNorm, nyNorm, radius = 0.032, amount = 1.2) {
      if (!Number.isFinite(nxNorm) || !Number.isFinite(nyNorm)) return;
      // Canvas normalized coordinates: nyNorm=0 is top (j=ny-1), nyNorm=1 is bottom (j=0)
      const cx = clamp(nxNorm, 0, 1) * (nx - 1);
      const cy = (1 - clamp(nyNorm, 0, 1)) * (ny - 1);
      const radCells = Math.max(1.5, clamp(radius, 0.008, 0.2) * ny);
      const r2 = radCells * radCells;
      const i0 = Math.max(1, Math.floor(cx - radCells * 1.6));
      const i1 = Math.min(nx - 2, Math.ceil(cx + radCells * 1.6));
      const j0 = Math.max(1, Math.floor(cy - radCells * 1.6));
      const j1 = Math.min(ny - 2, Math.ceil(cy + radCells * 1.6));
      const amp = clamp(amount, 0.1, 2.5);
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const idx = j * nx + i;
          if (solid[idx]) continue;
          const d2 = (i - cx) * (i - cx) + (j - cy) * (j - cy);
          if (d2 > r2 * 2.4) continue;
          const g = amp * Math.exp(-d2 / (r2 * 0.75));
          dyeWand[idx] = Math.min(1.5, dyeWand[idx] + g);
        }
      }
    }

    function computeVorticity() {
      for (let j = 1; j < ny - 1; j++) {
        const row = j * nx;
        for (let i = 1; i < nx - 1; i++) {
          const idx = row + i;
          if (solid[idx]) { curl[idx] = 0; continue; }
          const dvdx = 0.5 * (uy[idx + 1] - uy[idx - 1]);
          const dudy = 0.5 * (ux[idx + nx] - ux[idx - nx]);
          curl[idx] = dvdx - dudy;
        }
      }
    }

    function metrics() {
      if (gpu && gpuDirty) {
        gpu.syncToHost(ux, uy, rho);
        gpuDirty = false;
      }
      computeVorticity();
      let speedSum = 0;
      let maxSpeed = 0;
      let maxVorticity = 0;
      let massSum = 0;
      let fluidCells = 0;
      let solidCells = 0;
      let hasNaN = false;

      // Wake box strictly downstream of airfoil trailing edge & upstream of outlet sponge
      const wakeI0 = Math.round(nx * 0.52);
      const wakeI1 = Math.round(nx * 0.88);
      const wakeJ0 = Math.round(ny * 0.14);
      const wakeJ1 = Math.round(ny * 0.86);
      let wakeCount = 0;
      let wakeUySq = 0;
      let wakeVortSq = 0;

      for (let j = 0; j < ny; j++) {
        const row = j * nx;
        for (let i = 0; i < nx; i++) {
          const idx = row + i;
          const r = rho[idx];
          const vx = ux[idx];
          const vy = uy[idx];
          const w = curl[idx];
          if (!Number.isFinite(r) || !Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(w)) {
            hasNaN = true;
            continue;
          }
          if (solid[idx]) {
            solidCells++;
            continue;
          }
          fluidCells++;
          massSum += r;
          const spd = Math.hypot(vx, vy);
          speedSum += spd;
          if (spd > maxSpeed) maxSpeed = spd;
          const absW = Math.abs(w);
          if (absW > maxVorticity) maxVorticity = absW;

          if (i >= wakeI0 && i <= wakeI1 && j >= wakeJ0 && j <= wakeJ1) {
            wakeCount++;
            wakeUySq += vy * vy;
            wakeVortSq += w * w;
          }
        }
      }

      const uRef = Math.max(u0, 1e-4);
      const rmsUy = wakeCount > 0 ? Math.sqrt(wakeUySq / wakeCount) / uRef : 0;
      const rmsVort = wakeCount > 0 ? Math.sqrt(wakeVortSq / wakeCount) / uRef : 0;
      const wakeTurbulence = rmsUy + 0.35 * rmsVort * geom.chord;
      const reynolds = (u0 * geom.chord) / nu;

      return {
        meanSpeed: fluidCells > 0 ? speedSum / fluidCells : 0,
        maxSpeed,
        maxVorticity,
        wakeTurbulence,
        massSum,
        hasNaN,
        fluidCells,
        solidCells,
        stepCount,
        reynolds,
        u0,
        backend: gpu ? "webgl2" : "cpu"
      };
    }

    // Offscreen ImageData surface for crisp bilinear upscaling
    let offCanvas = null;
    let offCtx = null;
    let imgData = null;

    function render(ctx, width, height, mode = "smoke") {
      if (!ctx || width < 2 || height < 2) return;
      if (gpu && gpuDirty) {
        gpu.syncToHost(ux, uy, rho);
        gpuDirty = false;
      }
      const visMode = ["smoke", "vorticity", "pressure", "split"].includes(mode) ? mode : "smoke";
      if (visMode === "vorticity" || visMode === "split") computeVorticity();

      const ownerDoc = ctx.canvas?.ownerDocument || (typeof document !== "undefined" ? document : null);
      if (!offCanvas && ownerDoc) {
        offCanvas = ownerDoc.createElement("canvas");
        offCanvas.width = nx;
        offCanvas.height = ny;
        offCtx = offCanvas.getContext("2d");
        imgData = offCtx.createImageData(nx, ny);
      }

      if (imgData) {
        const px = imgData.data;
        const uRef = Math.max(u0, 0.04);
        const uRef2 = uRef * uRef;
        for (let j = 0; j < ny; j++) {
          // Flip vertically: j = ny-1 (top) -> py row = 0
          const pyRow = (ny - 1 - j) * nx;
          const row = j * nx;
          for (let i = 0; i < nx; i++) {
            const idx = row + i;
            const out4 = (pyRow + i) * 4;
            if (solid[idx]) {
              px[out4] = 28; px[out4 + 1] = 43; px[out4 + 2] = 53; px[out4 + 3] = 255;
              continue;
            }
            // Deep aerospace wind tunnel backdrop
            let r = 13, g = 24, b = 32;

            if (visMode === "vorticity" || visMode === "split") {
              const outFade = i >= nx - 12 ? clamp((nx - 2 - i) / 10, 0, 1) : 1;
              const wallFade = j < 2 || j > ny - 3 ? 0 : 1;
              const w = clamp(curl[idx] / Math.max(0.014, uRef * 0.28), -1, 1) * outFade * wallFade;
              if (w > 0) {
                // Counter-clockwise (+) -> warm amber / coral-magenta
                const t = Math.pow(w, 0.72);
                r += Math.round(215 * t);
                g += Math.round(78 * t);
                b += Math.round(115 * t);
              } else {
                // Clockwise (-) -> deep cobalt / electric cyan
                const t = Math.pow(-w, 0.72);
                r += Math.round(28 * t);
                g += Math.round(145 * t);
                b += Math.round(225 * t);
              }
            }

            if (visMode === "pressure") {
              const spd2 = ux[idx] * ux[idx] + uy[idx] * uy[idx];
              const cp = clamp(1 - spd2 / uRef2, -1.6, 1.0);
              if (cp < 0) {
                // Low pressure / suction (above leading edge): deep electric blue -> cyan
                const t = clamp(-cp / 1.4, 0, 1);
                r = Math.round(18 + 20 * (1 - t));
                g = Math.round(45 + 150 * t);
                b = Math.round(95 + 155 * t);
              } else {
                // High pressure / stagnation: slate -> amber-coral
                const t = clamp(cp, 0, 1);
                r = Math.round(28 + 218 * t);
                g = Math.round(42 + 108 * t * (1 - 0.35 * t));
                b = Math.round(52 + 25 * (1 - t));
              }
            }

            // Overlay smoke filaments in smoke, vorticity (subtle), and split modes
            if (visMode === "smoke" || visMode === "split" || visMode === "vorticity") {
              const smokeWeight = visMode === "vorticity" ? 0.42 : visMode === "split" ? 0.88 : 1.0;
              const du = clamp(dyeUpper[idx], 0, 1.2) * smokeWeight;
              const dl = clamp(dyeLower[idx], 0, 1.2) * smokeWeight;
              const dw = clamp(dyeWand[idx], 0, 1.3);

              // Upper streamlines: bright cyan / ice blue
              r = Math.min(255, r + Math.round(du * 95));
              g = Math.min(255, g + Math.round(du * 215));
              b = Math.min(255, b + Math.round(du * 245));

              // Lower streamlines: emerald-teal / warm gold contrast
              r = Math.min(255, r + Math.round(dl * 145));
              g = Math.min(255, g + Math.round(dl * 210));
              b = Math.min(255, b + Math.round(dl * 115));

              // Interactive mouse wand smoke: luminous rose-gold / white core
              if (dw > 0.01) {
                r = Math.min(255, r + Math.round(dw * 240));
                g = Math.min(255, g + Math.round(dw * 145));
                b = Math.min(255, b + Math.round(dw * 225));
              }
            }

            if (visMode === "pressure") {
              // Subtle wand tracer even in pressure mode
              const dw = clamp(dyeWand[idx], 0, 1.0);
              if (dw > 0.02) {
                r = Math.min(255, r + Math.round(dw * 210));
                g = Math.min(255, g + Math.round(dw * 210));
                b = Math.min(255, b + Math.round(dw * 220));
              }
            }

            px[out4] = r;
            px[out4 + 1] = g;
            px[out4 + 2] = b;
            px[out4 + 3] = 255;
          }
        }
        offCtx.putImageData(imgData, 0, 0);
      }

      ctx.save();
      ctx.fillStyle = "#0d1820";
      ctx.fillRect(0, 0, width, height);

      if (offCanvas) {
        ctx.imageSmoothingEnabled = true;
        if ("imageSmoothingQuality" in ctx) ctx.imageSmoothingQuality = "high";
        ctx.drawImage(offCanvas, 0, 0, width, height);
      }

      // Subtle wind-tunnel reference grid & smoke rake nozzle ticks on left inlet
      const sx = (gx) => (gx / nx) * width;
      const sy = (gy) => (1 - gy / ny) * height;
      ctx.strokeStyle = "rgba(155, 205, 220, 0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = 1; k < 8; k++) {
        const x = (width * k) / 8;
        ctx.moveTo(x, 0); ctx.lineTo(x, height);
      }
      for (let k = 1; k < 4; k++) {
        const y = (height * k) / 4;
        ctx.moveTo(0, y); ctx.lineTo(width, y);
      }
      ctx.stroke();

      // Smoke rake nozzle markers on the left wall
      ctx.fillStyle = "rgba(170, 232, 245, 0.55)";
      for (let k = 0; k < nozzleCount; k++) {
        ctx.fillRect(2, sy(nozzleYs[k]) - 1, 5, 2);
      }

      // Crisp smooth vector airfoil silhouette(s)
      for (const pts of geom.outlines) {
        if (!pts.length) continue;
        ctx.beginPath();
        pts.forEach((p, idx) => {
          const x = sx(p.x), y = sy(p.y);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, sy(geom.wings[0].cy + geom.chord * 0.25), 0, sy(geom.wings[0].cy - geom.chord * 0.25));
        grad.addColorStop(0, "#3b5668");
        grad.addColorStop(0.5, "#233642");
        grad.addColorStop(1, "#15232c");
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = "#d9eef4";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Subtle Cp pressure arrows along main airfoil chord in pressure / split mode
      if (visMode === "pressure" || visMode === "split") {
        const w = geom.wings[0];
        const cosA = Math.cos(w.aoaRad), sinA = Math.sin(w.aoaRad);
        const uRef2 = Math.max(u0, 0.04) ** 2;
        ctx.strokeStyle = "rgba(255, 244, 214, 0.78)";
        ctx.fillStyle = "rgba(255, 244, 214, 0.85)";
        ctx.lineWidth = 1.25;
        for (const uFrac of [0.10, 0.26, 0.46, 0.68, 0.86]) {
          const yt = airfoilHalfThickness(spec, uFrac) * w.chord + 2.2;
          const ym = airfoilCamberLine(spec, uFrac) * w.chord;
          const dx = (uFrac - 0.25) * w.chord;
          const dz = ym + yt;
          const gx = w.cx + dx * cosA + dz * sinA;
          const gy = w.cy - dx * sinA + dz * cosA;
          const gi = clamp(Math.round(gx), 1, nx - 2);
          const gj = clamp(Math.round(gy), 1, ny - 2);
          const idx = gj * nx + gi;
          if (!solid[idx]) {
            const cp = clamp(1 - (ux[idx] * ux[idx] + uy[idx] * uy[idx]) / uRef2, -1.5, 1.0);
            const arrowLen = clamp(-cp, -0.6, 1.4) * 18;
            if (Math.abs(arrowLen) > 3) {
              const px0 = sx(gx), py0 = sy(gy);
              const nxDir = sinA, nyDir = -cosA; // outward upper normal in screen coords
              const px1 = px0 + nxDir * arrowLen, py1 = py0 + nyDir * arrowLen;
              ctx.beginPath();
              ctx.moveTo(px0, py0);
              ctx.lineTo(px1, py1);
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(px1, py1, 1.8, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }

      // Subtle HUD badge
      const reDisplay = Math.round((u0 * geom.chord) / nu);
      const badge = `2D D2Q9 · Re ${reDisplay} · α ${currentAoaDeg.toFixed(1)}° · V ${currentWindMs.toFixed(1)} м/с`;
      ctx.font = '600 11px "JetBrains M", ui-monospace, monospace';
      const tw = ctx.measureText(badge).width;
      ctx.fillStyle = "rgba(12, 22, 29, 0.76)";
      ctx.fillRect(10, 10, tw + 18, 24);
      ctx.strokeStyle = "rgba(133, 195, 207, 0.35)";
      ctx.strokeRect(10, 10, tw + 18, 24);
      ctx.fillStyle = "#cdeaf1";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(badge, 19, 22);

      ctx.restore();
    }

    function probe(nxNorm, nyNorm) {
      if (!Number.isFinite(nxNorm) || !Number.isFinite(nyNorm)) return null;
      if (nxNorm < 0 || nxNorm > 1 || nyNorm < 0 || nyNorm > 1) return null;
      if (gpu && gpuDirty) {
        gpu.syncToHost(ux, uy, rho);
        gpuDirty = false;
      }
      const i = clamp(Math.round(nxNorm * (nx - 1)), 0, nx - 1);
      const j = clamp(Math.round((1 - nyNorm) * (ny - 1)), 0, ny - 1);
      const idx = j * nx + i;
      if (solid[idx]) return null;
      const vx = ux[idx], vy = uy[idx];
      const spd = Math.hypot(vx, vy);
      const uRef = Math.max(u0, 1e-4);
      const ratio = u0 > 0 ? spd / uRef : 0;
      const cp = 1 - ratio * ratio;
      const dvdx = i > 0 && i < nx - 1 ? 0.5 * (uy[idx + 1] - uy[idx - 1]) : 0;
      const dudy = j > 0 && j < ny - 1 ? 0.5 * (ux[idx + nx] - ux[idx - nx]) : 0;
      return { ux: vx, uy: vy, speed: spd, ratio, cp, vorticity: dvdx - dudy };
    }

    function dispose() {
      if (gpu) gpu.dispose();
    }

    return {
      nx,
      ny,
      step,
      setFlow,
      injectDye,
      probe,
      metrics,
      render,
      dispose,
      get solid() { return solid; },
      get ux() { return ux; },
      get uy() { return uy; },
      get backend() { return gpu ? "webgl2" : "cpu"; }
    };
  }

  VZ.airflowLbm = {
    createSolver,
    hasWebGL2Float,
    AIRFOIL_PRESETS
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
