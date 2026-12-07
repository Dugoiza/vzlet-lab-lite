const test = require("node:test");
const assert = require("node:assert/strict");
for (const file of ["planform", "core", "physics", "render3d", "designrc-exchange"])
  require("../src/app-" + file + ".js");
const {core, designrc} = globalThis.VZ;

test("DesignRC half-panel reconstructs projected span, sweep, twist and mirrored dihedral", () => {
  const m = core.defaultModel();
  Object.assign(m.wing, {leftSpanScale: .8, rightSpanScale: .8, twist: core.U.rad(3)});
  const before = JSON.stringify(m);
  const {project, profileName} = designrc.files(m);
  assert.equal(JSON.stringify(m), before);
  assert.equal(project.format, "DesignRC");
  assert.equal(project.version, 1);
  assert.equal(project.globalUnit, 0);
  assert.equal(project.panels.length, 1);
  const [p] = project.panels;
  assert.ok(Math.abs(2 * p.panelSpan * Math.cos(core.U.rad(p.dihedral / 2)) - 720) < 1e-8);
  assert.ok(Math.abs(p.sweep - 450 * Math.tan(core.U.rad(3))) < 1e-7);
  assert.ok(Math.abs(p.rootChord - 120) < 1e-7);
  assert.ok(Math.abs(p.tipChord - 78) < 1e-7);
  assert.equal(p.dihedral, 10);
  assert.ok(Math.abs(p.twist + 3) < 1e-10);
  assert.equal(p.rootAirfoilPath, profileName);
  assert.equal(p.tipAirfoilPath, profileName);
});

test("Selig DAT contours match both surfaces of each supported workshop profile", () => {
  for (const airfoil of Object.keys(core.AIRFOILS)) {
    const m = core.defaultModel();
    m.wing.airfoil = airfoil;
    const lines = designrc.files(m).profileText.trim().split("\n");
    assert.equal(lines.shift(), "VZLET " + airfoil);
    const points = lines.map(line => line.split(" ").map(Number));
    const nose = points.findIndex(([x]) => x === 0);
    assert.ok(nose > 0);
    assert.equal(points[0][0], 1);
    assert.equal(points.at(-1)[0], 1);
    points.forEach(([x, y], i) => {
      if (i) assert.ok(i <= nose ? points[i-1][0] > x : points[i-1][0] < x);
      const section = VZ.render3d.airfoilSection(airfoil, x);
      assert.ok(Math.abs(y - (i <= nose ? section.upper : section.lower)) < 1e-8);
    });
  }
});

test("ineligible geometries cannot be silently exported as a symmetric trapezoid", () => {
  for (const edit of [
    m => { m.wing.planform = core.planformOf(m.wing); },
    m => { m.upperWing.installed = true; },
    m => { m.wing.leftInstalled = false; },
    m => { m.wing.rightSpanScale = .9; },
    m => { m.wing.dihedral = core.U.rad(23); }
  ]) {
    const m = core.defaultModel();
    edit(m);
    assert.ok(designrc.unavailable(m));
    assert.throws(() => designrc.files(m));
  }
});
