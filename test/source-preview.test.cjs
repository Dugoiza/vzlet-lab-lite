"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const child = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const profile = require("../platform/source-profile.cjs");

const site = path.resolve(__dirname, "..");

test("the default public profile does not pick up local engine components", () => {
  const assets = profile.selectEngines();
  assert.deepEqual(assets.enabled, { cad: false, webvsp: false, jsbsim: false });
  assert.equal(assets.files.size, 0);
  assert.notEqual(profile.outputDirectory(site, false), profile.outputDirectory(site, true));
});

test("the audited source checkout builds a drawing preview without private assets or npm packages", () => {
  const env = { ...process.env };
  delete env.NODE_PATH;
  const build = child.spawnSync(process.execPath, ["build.cjs", "--public-source"], {
    cwd: site, env, encoding: "utf8", timeout: 20000
  });
  assert.equal(build.status, 0, build.stderr);
  const page = fs.readFileSync(path.join(profile.outputDirectory(site, false), "index.html"), "utf8");
  assert.match(page, /data-source-preview="true"/);
  assert.match(page, /VZ\.sourceProfile = Object\.freeze\(\{"cad":false,"webvsp":false,"jsbsim":false\}\)/);
  assert.doesNotMatch(page, /<figure class="home-photo">|<script id="(?:cad-worker|cad-wasm|webvsp-module|webvsp-binary|jsbsim-sdk|jsbsim-engine|jsbsim-wasm)"/);
  assert.doesNotMatch(page, /@@HOME_PHOTO@@|@@INTER_CYR@@/);
  assert.match(page, /SIL OPEN FONT LICENSE Version 1\.1/);
  assert.doesNotMatch(page, /\/\* ==== app-(?:field-school86|field-airfield|airfoil-data|polar-data)\.js ==== \*\/|<script id="(?:neuralfoil-data|field-school86)"|ул\.\s+[А-ЯЁ][а-яё-]+,\s*\d+/iu);
  assert.match(page, /<option value="profile-polar" disabled data-requires-full/);
  for (const notice of ["assets/vendor/neuralfoil-LICENSE.txt", "assets/notices/SynBIM-LBM-LICENSE.txt"]) {
    const staged = fs.readFileSync(path.join(profile.outputDirectory(site, false), notice));
    assert.deepEqual(staged, fs.readFileSync(path.join(site, notice)));
  }
});
