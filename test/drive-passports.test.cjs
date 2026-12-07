const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadModules } = require('./load.cjs');

const { VZ } = loadModules(['app-planform', 'app-part-geometry', 'app-drive-passports', 'app-core', 'app-physics', 'app-render3d']);
const { core: C, physics: P, partGeometry: G } = VZ;
const at2308 = 'tmotor-at2308-1450-apc86-v1';
const at2312 = 'tmotor-at2312-1150-apc96-v1';
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`);

function thrustInStep(model, throttle) {
  const state = P.initialState({ speed: 8, alt: 25, pitch: 0 });
  return P.step(model, C.massProps(model), P.buildSurfaces(model), state, { pitch: 0, roll: 0, yaw: 0, throttle }, 1 / 240, {}).thrust;
}

test('the transverse flange uses crossed screw centers and a separate shaft bore', () => {
  const model = C.defaultModel();
  const D = VZ.drivePassports;
  Object.assign(model.prop, { installed: true, passportId: at2308 });
  const stock = { width: 36, height: 40, thickness: 3, screws: 3.2, shaft: 8 };
  const { part, holes } = D.mountPlate(model, 'mount-test', stock);
  assert.equal(JSON.stringify(holes), JSON.stringify([
    { x: -.008, y: 0, radiusM: .0016 }, { x: .008, y: 0, radiusM: .0016 },
    { x: 0, y: -.0095, radiusM: .0016 }, { x: 0, y: .0095, radiusM: .0016 }, { x: 0, y: 0, radiusM: .004 }
  ]));
  near(part.position.x - .0015, .04825);
  G.validate([part]);
  assert.throws(() => D.mountPlate(model, 'mount-test', { ...stock, width: 19 }), /на край/);
  assert.throws(() => D.mountPlate(model, 'mount-test', { ...stock, shaft: 13 }), /пересекаются/);
  assert.throws(() => D.mountPlate(model, 'mount-test', { ...stock, shaft: 4 }), /вал/);
});

test('mount contact follows compatible drives, stock thickness and explicit restoration after removal', () => {
  const baseline = C.defaultModel();
  Object.assign(baseline.prop, { installed: true, passportId: at2308 });
  const { part } = VZ.drivePassports.mountPlate(baseline, 'mount-test', { width: 36, height: 40, thickness: 3, screws: 3.2, shaft: 8 });
  baseline.parts.push(part);
  const moved = C.readModel(JSON.parse(JSON.stringify(baseline)));
  moved.prop.x += .031;
  moved.prop.passportId = at2312;
  moved.parts[0].size.z = .005;
  const attached = G.resolvedPart(moved.parts[0], moved);
  near(attached.position.x - attached.size.z / 2, .08125);
  const off = G.reconcileSupports(moved, { ...moved, prop: { ...moved.prop, installed: false } });
  const free = off.parts[0];
  assert.equal(free.supportConflict.kind, 'mount-lost');
  near(free.position.x, attached.position.x);
  assert.throws(() => G.restoreMount(free, off), /установите/);
  const reinstalled = { ...off, prop: { ...off.prop, installed: true, x: .05 } };
  near(G.resolvedPart(free, reinstalled).position.x, attached.position.x);
  near(G.restoreMount(free, reinstalled).position.x - .0025, .07025);
});

test('the shared flight step consumes measured throttle knots, interpolation and motor-off state', () => {
  const model = C.defaultModel();
  Object.assign(model.prop, { installed: true, maxThrust: 1.8, passportId: at2308 });
  near(thrustInStep(model, .5), 3.63826715);
  near(thrustInStep(model, .525), 3.87362675);
  near(thrustInStep(model, .2), 1.44157755);
  near(thrustInStep(model, 1), 8.50236555);
  model.prop.passportId = at2312;
  near(thrustInStep(model, .5), 4.0991797);
  near(thrustInStep(model, .55), 4.6483521);
  near(thrustInStep(model, 1), 10.09104285);
  model.prop.installed = false;
  near(thrustInStep(model, 1), 0);
  model.prop.installed = true;
  delete model.prop.passportId;
  near(thrustInStep(model, .5), .9);
});

test('a placed battery replaces the estimate and contributes its own mass and station to the centre of gravity', () => {
  const model = C.defaultModel();
  const baseline = C.massProps(model);
  Object.assign(model.prop, { installed: true, passportId: at2308, batteryMass: .085, batteryStation: .4 });
  let result = C.massProps(model);
  near(result.total, baseline.total + .047 + .085);
  near(result.cgX * result.total, baseline.cgX * baseline.total + .047 * .03 + .085 * (.62 * .4));
  const battery = G.preset('battery', model, 'battery-test');
  battery.mass = .05;
  battery.mount.station = .3;
  model.parts.push(battery);
  result = C.massProps(C.readModel(JSON.parse(JSON.stringify(model))));
  near(result.total, baseline.total + .047 + .05);
  near(result.cgX * result.total, baseline.cgX * baseline.total + .047 * .03 + .05 * (.62 * .3));
  model.prop.passportId = at2312;
  near(C.massProps(model).total, baseline.total + .06 + .05);
  model.prop.installed = false;
  near(C.massProps(model).total, baseline.total + .05);
  model.prop.installed = true;
  delete model.prop.passportId;
  near(C.massProps(model).total, baseline.total + .028 + .085 + .05);
  model.prop.batteryAccounting = 'installed-first-v1';
  near(C.massProps(model).total, baseline.total + .028 + .05);
});

test('the drawing uses the published motor envelope and rotor radius, and import rejects a duplicate propeller', () => {
  const model = C.defaultModel();
  Object.assign(model.prop, { installed: true, passportId: at2312, blades: 5 });
  const mesh = VZ.render3d.buildMesh(model);
  const motor = mesh.faces.filter(face => face.group === 'motor').flatMap(face => face.v.map(i => mesh.verts[i]));
  const rotor = mesh.faces.filter(face => face.group === 'prop').flatMap(face => face.v.map(i => mesh.verts[i]));
  near(Math.max(...motor.map(p => p.x)) - Math.min(...motor.map(p => p.x)), .0445);
  near(Math.max(...motor.map(p => Math.hypot(p.y, p.z))) * 2, .0284);
  const extent = Math.max(...rotor.map(p => Math.hypot(p.y, p.z)));
  assert.ok(extent >= .1143 && extent < .11434);
  model.parts.push(G.preset('propeller', model, 'duplicate-propeller'));
  assert.throws(() => C.readModel(model), /отдельный винт/);
  model.parts = [];
  model.prop.passportId = 'unverified';
  assert.throws(() => C.readModel(model), /Неизвестный паспорт/);
});

test('all 6 Avito-accessible motors expose real sources, rear mounts, and M3 vs non-M3 plate behavior', () => {
  const D = VZ.drivePassports;
  const expectedIds = [
    'a2212-13t-1000-1045-v1',
    'a2212-10t-1400-8040-v1',
    'a2212-6t-2200-6040-v1',
    'emax-mt1806-2280-6040-v1',
    'coreless-8520-1s-65mm-v1',
    'turnigy-d2826-10-1400-8040-v1'
  ];
  for (const id of expectedIds) {
    const p = D.get(id);
    assert.ok(p, `Missing profile ${id}`);
    assert.ok(/^https:\/\//.test(p.source), `Missing HTTPS source on ${id}`);
    assert.ok(p.rows.length >= 5, `Insufficient bench rows on ${id}`);
    assert.ok(p.escMinA > 0 && p.cells && p.dataBasis && p.priceHint);
  }
  const m3Model = C.defaultModel();
  Object.assign(m3Model.prop, { installed: true, passportId: 'a2212-13t-1000-1045-v1' });
  const m3Mount = D.mountPlate(m3Model, 'a2212-mount', { width: 36, height: 40, thickness: 3, screws: 3.2, shaft: 7 });
  assert.equal(m3Mount.holes.length, 5);
  assert.equal(D.supportsM3Plate(D.get('a2212-13t-1000-1045-v1')), true);

  const m2Model = C.defaultModel();
  Object.assign(m2Model.prop, { installed: true, passportId: 'emax-mt1806-2280-6040-v1' });
  assert.equal(D.supportsM3Plate(D.get('emax-mt1806-2280-6040-v1')), false);
  assert.throws(() => D.mountPlate(m2Model, 'm2-mount', { width: 30, height: 30, thickness: 3, screws: 3.2, shaft: 5 }), /M2/);

  const microModel = C.defaultModel();
  Object.assign(microModel.prop, { installed: true, passportId: 'coreless-8520-1s-65mm-v1' });
  assert.equal(D.supportsM3Plate(D.get('coreless-8520-1s-65mm-v1')), false);
  assert.throws(() => D.mountPlate(microModel, 'micro-mount', { width: 30, height: 30, thickness: 3, screws: 3.2, shaft: 5 }), /зажим/i);
});

test('compatibility computes real T/W from model mass, ESC 1.25x margin, and 80%-discharge flight times', () => {
  const D = VZ.drivePassports;
  const model = C.defaultModel();
  Object.assign(model.prop, { installed: true, passportId: 'a2212-10t-1400-8040-v1' });
  const totalMassKg = C.massProps(model).total;
  const fit = D.compatibility(D.get('a2212-10t-1400-8040-v1'), totalMassKg, 1000);
  const expectedTwr = D.staticThrust(D.get('a2212-10t-1400-8040-v1'), 1) / (totalMassKg * 9.80665);
  near(fit.twr, expectedTwr);
  assert.equal(fit.escCalcA, Math.ceil(16.4 * 1.25));
  assert.equal(fit.escRecommendedA, 30);
  near(fit.flightMin50, (0.8 / 5.6) * 60);
  near(fit.flightMin100, (0.8 / 16.4) * 60);

  const microFit = D.compatibility(D.get('coreless-8520-1s-65mm-v1'), 0.6, 500);
  assert.equal(microFit.verdict.level, 'bad');
  assert.ok(microFit.twr < 0.35);
});
