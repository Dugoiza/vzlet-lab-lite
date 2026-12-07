const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { loadModules } = require("./load.cjs");

// Original icon files from Lucide 0.544.0.
const upstream = {
  "orbit": "e2b8b7d7f82044181860cbc2dab9b7e8d3c4778fbbce9a62f5c4038175f4faf4",
  "focus": "d52fde05ccbd7bf629e05daeb8eadf824c85333aeca78e674db01493bc8b1f10",
  "rotate-cw": "ddcfe6d87240475946935e77411cd4d15a06f3d28a9b921bafed224ebe953668",
  "scaling": "587b5758bfbf2df54bc4701819a58fc63278682760bfb05213f093840ff1cfd5",
  "link-2": "5a17fc2afb01f2889deee2c90c95e37b8eb942f5ffd625b028c87995b46e87ab",
  "scissors": "4c831fc2c903825f68565c28ffab945c34b2c60b6c564e2ae54250e1099fa550",
  "spline": "995d3e71e8c4ebd6aa42ba70d4360e495d7c2ee192dbb6c4348e2cedc8f669ce",
  "undo-2": "efad2edbbd2be6038cc23fd64df2d012fad5cc6460dfbf227cfa3d990e9e897f",
  "redo-2": "4cbd2cdebc70b6b7979c681ed3f313d9cbb102465dcf7d0d2d6a72c937b344bc",
  "save": "ee9d56a7fec4b20dd6689546d41f68219ea8cbd67f99bd17a1bdaff5be6edb53",
  "flask-conical": "a2ce857c159bef4c128a6d9f0b6dcbd6504ecf1a2a670ee220efd14fd032b561"
};

test("constructor glyphs retain the upstream Lucide artwork and are hidden from assistive text", () => {
  const { VZ } = loadModules(["app-lucide"]);
  for (const [name, expected] of Object.entries(upstream)) {
    const raw = VZ.lucideAssets[name];
    assert.equal(createHash("sha256").update(raw).digest("hex"), expected, name);
    const markup = VZ.lucide.svg(name, 18);
    const inner = svg => svg.trim().slice(svg.trim().indexOf(">") + 1);
    assert.equal(inner(markup), inner(raw), name);
    assert.match(markup, /width="18"[^>]*height="18"/);
    assert.match(markup, /aria-hidden="true" focusable="false"/);
  }
  assert.notEqual(VZ.lucide.svg("focus"), VZ.lucide.svg("scaling"));
  assert.notEqual(VZ.lucide.svg("orbit"), VZ.lucide.svg("rotate-cw"));
});
