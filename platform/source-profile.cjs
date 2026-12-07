"use strict";

const fs = require("node:fs");
const crypto = require("node:crypto");
const path = require("node:path");
const runtimePaths = require("./runtime-assets.cjs");

const groups = {
  cad: {
    "cad-worker": "da5b178a3a10dcf25a5fe774390dc0fb7da8eb6712da7717f42452c09c55122b",
    "cad-wasm": "a9335919fa64bfeaee3e241d3139ad134022682429c6688e20d8ca12093d33d9"
  },
  webvsp: {
    "webvsp-module": "7f67adf9d71252e4135ef96298e924740f3398bbc9aadc2552bf988a6602b7f8",
    "webvsp-binary": "65e5aca68bf252beebcd95d2db538b5999284c14588279e64b0e1d2c23c0d10c"
  },
  jsbsim: {
    "jsbsim-sdk": "d54a8be7dcdaec9f4f70aed2580797d67e6e18aff60b1bf5bbfd2df915ac5bc7",
    "jsbsim-engine": "8483fb4521f02b5f702f328db1e06bd7a1fc88033a82cf0b3a6bc9d3c0ca09ee",
    "jsbsim-wasm": "02d34e5ce3592fa503341c5db50dec6ed3f95144ae2875f47fc966f69024d399"
  }
};

function selectEngines(root) {
  const enabled = { cad: false, webvsp: false, jsbsim: false };
  const files = new Map();
  if (!root) return { enabled, files };

  for (const [engine, pins] of Object.entries(groups)) {
    const entries = Object.entries(pins).map(([id, sha256]) => ({
      id, sha256, relative: runtimePaths[id], file: path.join(root, runtimePaths[id])
    }));
    if (!entries.some(entry => fs.existsSync(entry.file))) continue;
    for (const item of entries) {
      if (!fs.existsSync(item.file) || !fs.lstatSync(item.file).isFile()) {
        throw Error("Неполный локальный комплект " + engine + " · " + item.relative);
      }
      const bytes = fs.readFileSync(item.file);
      if (crypto.createHash("sha256").update(bytes).digest("hex") !== item.sha256) {
        throw Error("SHA-256 локального файла не совпадает · " + item.relative);
      }
      files.set(item.id, { relative: item.relative, bytes });
    }
    enabled[engine] = true;
  }
  if (!files.size) throw Error("В указанном каталоге нет закреплённых комплектов движков.");
  return { enabled, files };
}

function outputDirectory(site, withEngines) {
  return path.join(site, "release", withEngines ? "source-preview-local-engines" : "source-preview");
}

const baseNotices = ["THIRD_PARTY_LICENSES.md", "THIRD_PARTY_NOTICES.md", "src/vendor/drawing-font/OFL.txt", "assets/photos/PIK-20-CREDIT.txt",
  "assets/vendor/jsbsim/NOTICE.md", "assets/vendor/jsbsim/LICENSE-MIT.txt",
  "assets/vendor/jsbsim/COPYING-LGPL-2.1.txt", "assets/vendor/neuralfoil-LICENSE.txt",
  "assets/notices/SynBIM-LBM-LICENSE.txt"];

function write(site, output, html, assets, enabled) {
  for (const id of Object.values(groups).flatMap(group => Object.keys(group))) {
    if (!assets.has(id) && fs.existsSync(path.join(output, runtimePaths[id]))) {
      throw Error("В каталоге результата остался модуль другого профиля · " + runtimePaths[id]);
    }
  }
  fs.mkdirSync(output, { recursive: true });
  for (const { relative, bytes } of assets.values()) {
    const out = path.join(output, relative);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, bytes);
  }
  for (const relative of baseNotices) {
    const out = path.join(output, relative);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.copyFileSync(path.join(site, relative), out);
  }
  if (enabled.cad) {
    for (const name of ["replicad-MIT.txt", "replicad-opencascadejs-LGPL-2.1.txt", "replicad-threejs-helper-MIT.txt"]) {
      const relative = "assets/vendor/licenses/" + name;
      const out = path.join(output, relative);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.copyFileSync(path.join(site, relative), out);
    }
  }
  if (enabled.webvsp) {
    for (const name of ["NOTICE.md", "LICENSE-LGPL-3.0.txt"]) {
      const relative = "assets/vendor/webvsp/" + name;
      const out = path.join(output, relative);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.copyFileSync(path.join(site, relative), out);
    }
  }
  const pending = path.join(output, "index." + process.pid + ".tmp");
  fs.writeFileSync(pending, html, "utf8");
  fs.renameSync(pending, path.join(output, "index.html"));
}

module.exports = { selectEngines, outputDirectory, write, baseNotices };
