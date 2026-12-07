"use strict";

const child = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const profile = require("./source-profile.cjs");

const site = path.resolve(__dirname, "..");
const preview = profile.outputDirectory(site, false);
const target = path.join(site, "release", "source-desktop");
const tested = child.spawnSync(process.execPath, ["build.cjs", "--public-source"], { cwd: site, stdio: "inherit" });
if (tested.error) throw tested.error;
if (tested.status !== 0) process.exit(tested.status || 1);

function findFiles(folder, prefix = "") {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const relative = prefix + entry.name;
    if (entry.isFile()) return [relative];
    if (entry.isDirectory()) return findFiles(path.join(folder, entry.name), relative + "/");
    throw Error("Неподдерживаемый элемент каталога · " + relative);
  });
}

function sameFiles(actual, expected) {
  return JSON.stringify(actual.slice().sort()) === JSON.stringify(expected.slice().sort());
}

const resources = ["index.html", ...profile.baseNotices];
if (!sameFiles(findFiles(preview), resources)) {
  throw Error("В настольную сборку можно перенести только проверенный исходный профиль.");
}
const html = fs.readFileSync(path.join(preview, "index.html"), "utf8");
if (!html.includes('VZ.sourceProfile = Object.freeze({"cad":false,"webvsp":false,"jsbsim":false})') ||
    /<script id="(?:cad-worker|cad-wasm|webvsp-binary|jsbsim-wasm|field-school86-sat-)/i.test(html)) {
  throw Error("Состав встроенных ресурсов настольной сборки отличается от исходного профиля.");
}

const rust = ["Cargo.lock", "build.rs", "src/main.rs", "src/media.rs", "icons/source.ico"];
const frontend = path.join(target, "release", "public-web");
const crate = path.join(target, "src-tauri");
if (fs.existsSync(frontend) && !sameFiles(findFiles(frontend), resources)) {
  throw Error("В каталоге встроенного интерфейса остались непроверенные файлы.");
}
for (const relative of resources) {
  const out = path.join(frontend, relative);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.copyFileSync(path.join(preview, relative), out);
}
for (const relative of rust) {
  const out = path.join(crate, relative);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.copyFileSync(path.join(site, "src-tauri", relative), out);
}

const manifest = fs.readFileSync(path.join(site, "src-tauri", "Cargo.toml"), "utf8");
if (manifest.includes("[[bin]]")) throw Error("Неожиданная конфигурация исходной Rust-сборки.");
fs.writeFileSync(path.join(crate, "Cargo.toml"), manifest + '\n[[bin]]\nname = "vzlet-lab-lite"\npath = "src/main.rs"\n');

const config = JSON.parse(fs.readFileSync(path.join(site, "src-tauri", "tauri.conf.json"), "utf8"));
config.identifier = "org.vzletlab.school.lite";
config.productName = "VZLET LAB Lite";
config.bundle = { ...config.bundle, active: false, icon: ["icons/source.ico"] };
fs.writeFileSync(path.join(crate, "tauri.conf.json"), JSON.stringify(config, null, 2) + "\n");

const hash = data => crypto.createHash("sha256").update(data).digest("hex");
const files = Object.fromEntries(resources.map(relative => {
  const bytes = fs.readFileSync(path.join(frontend, relative));
  return [relative, { bytes: bytes.length, sha256: hash(bytes) }];
}));
const record = { profile: "desktop-source", executable: "vzlet-lab-lite.exe", identifier: config.identifier,
  cargoLockSha256: hash(fs.readFileSync(path.join(crate, "Cargo.lock"))), frontendFiles: files };
fs.writeFileSync(path.join(target, "stage-inventory.json"), JSON.stringify(record, null, 2) + "\n");
console.log("Настольный профиль · " + path.relative(site, crate) + " · ресурсов " + resources.length);
