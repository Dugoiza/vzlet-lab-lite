const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadModules } = require('./load.cjs');

function setup() {
  const { VZ } = loadModules([
    'app-planform',
    'app-equipment-passports',
    'app-part-geometry',
    'app-drive-passports',
    'app-core',
    'app-curriculum',
    'app-workshop-measurements'
  ]);
  return VZ;
}

test('bench comparison computes delta in grams and %, flags overcurrent, and preserves passport immutability', () => {
  const VZ = setup();
  const profile = VZ.drivePassports.get('a2212-13t-1000-1045-v1');
  const snapshotBefore = JSON.stringify(profile);

  const normal = VZ.workshopMeasurements.compareBench(profile, {
    voltageV: 11.1,
    currentA: 12.1,
    thrustG: 790,
    throttlePercent: 100
  });
  assert.equal(normal.refThrustG, 830);
  assert.equal(normal.deltaThrustG, -40);
  assert.ok(Math.abs(normal.deltaThrustPct - (-40 / 830) * 100) < 1e-9);
  assert.equal(normal.overCurrent, false);

  const hot = VZ.workshopMeasurements.compareBench(profile, {
    voltageV: 11.4,
    currentA: 15.6,
    thrustG: 920,
    throttlePercent: 100
  });
  assert.equal(hot.overCurrent, true);
  assert.ok(Math.abs(hot.overCurrentA - 3.0) < 1e-9);
  assert.equal(hot.escRecommendedA, 20);

  const mid = VZ.workshopMeasurements.compareBench(profile, {
    voltageV: 11.1,
    currentA: 4.5,
    thrustG: 340,
    throttlePercent: 50
  });
  assert.equal(mid.refThrustG, 330);
  assert.equal(mid.deltaThrustG, 10);

  const validRecord = VZ.workshopMeasurements.validateBench({
    id: 'bench-1',
    project: 'proj-1',
    date: '2026-12-01T12:00:00Z',
    passportId: profile.id,
    propeller: '10 × 4.5 APC',
    throttlePercent: 100,
    voltageV: 11.1,
    currentA: 12.1,
    thrustG: 790,
    note: 'Замер на кухонных весах'
  });
  assert.equal(validRecord.id, 'bench-1');
  assert.throws(() => VZ.workshopMeasurements.validateBench({ ...validRecord, currentA: 0 }), /недопустимые данные/);
  assert.throws(() => VZ.workshopMeasurements.validateBench({ ...validRecord, passportId: 'missing' }), /недопустимые данные/);

  assert.equal(JSON.stringify(profile), snapshotBefore);
});

test('wing frame and skin calculator responds to model geometry, spar material, skin type, and rib spacing', () => {
  const VZ = setup();
  const model = VZ.core.defaultModel();
  const pineTissue = VZ.workshopMeasurements.estimateWingStructure(model, {
    sparMaterial: 'pine',
    skinType: 'tissue',
    ribStepMm: 80
  });
  const pineFoam = VZ.workshopMeasurements.estimateWingStructure(model, {
    sparMaterial: 'pine',
    skinType: 'foam3',
    ribStepMm: 80
  });
  const balsaTissue = VZ.workshopMeasurements.estimateWingStructure(model, {
    sparMaterial: 'balsa',
    skinType: 'tissue',
    ribStepMm: 50
  });

  assert.ok(pineTissue.spanMm > 0 && pineTissue.areaM2 > 0);
  assert.ok(pineFoam.skinMassG > pineTissue.skinMassG * 5);
  assert.ok(pineFoam.totalWingG > pineTissue.totalWingG);
  assert.ok(balsaTissue.sparMassG < pineTissue.sparMassG);
  assert.ok(balsaTissue.ribCount > pineTissue.ribCount);
  assert.equal(Math.abs(pineTissue.totalWingG - (pineTissue.frameMassG + pineTissue.skinMassG + pineTissue.glueMassG)) < 1e-9, true);

  const biplane = VZ.core.defaultModel();
  biplane.upperWing.installed = true;
  const biplaneEst = VZ.workshopMeasurements.estimateWingStructure(biplane, {
    sparMaterial: 'pine',
    skinType: 'mylar',
    ribStepMm: 70
  });
  assert.ok(biplaneEst.areaM2 > pineTissue.areaM2);
});

test('drivePassportUI renders compatibility, motor comparison table, and Avito checklist without DOM errors', () => {
  const { VZ } = loadModules([
    'app-planform',
    'app-equipment-passports',
    'app-part-geometry',
    'app-drive-passports',
    'app-core',
    'app-equipment-ui',
    'app-drive-passport-ui'
  ]);
  const model = VZ.core.defaultModel();
  Object.assign(model.prop, { installed: true, passportId: 'a2212-10t-1400-8040-v1' });
  const html = VZ.drivePassportUI.render(model);
  assert.match(html, /Подойдёт ли к моему самолёту\?/);
  assert.match(html, /Сравнить моторы/);
  assert.match(html, /Памятка покупки мотора на Авито/);
  assert.match(html, /data-drive-pick="coreless-8520-1s-65mm-v1"/);

  Object.assign(model.prop, { installed: true, passportId: 'coreless-8520-1s-65mm-v1' });
  const microHtml = VZ.drivePassportUI.render(model);
  assert.match(microHtml, /Зажим Ø8,5 мм/);
  assert.doesNotMatch(microHtml, /data-drive-mount/);

  for (const profile of VZ.drivePassports.profiles) {
    Object.assign(model.prop, { installed: true, passportId: profile.id });
    const rendered = VZ.drivePassportUI.render(model);
    assert.doesNotMatch(rendered, /undefined|NaN/);
    assert.match(rendered, new RegExp(profile.model.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  delete model.prop.passportId;
  const emptyHtml = VZ.drivePassportUI.render(model);
  assert.match(emptyHtml, /Сравнить моторы/);
  assert.match(emptyHtml, /Памятка покупки мотора на Авито/);
  assert.doesNotMatch(emptyHtml, /undefined|NaN/);
});

test('workshop benchPanel and craftPanel render cleanly and store bench records separately in VZ.edu', () => {
  const { VZ } = loadModules([
    'app-planform',
    'app-equipment-passports',
    'app-part-geometry',
    'app-drive-passports',
    'app-core',
    'app-curriculum',
    'app-workshop-measurements',
    'app-workshop'
  ]);
  const storage = new Map();
  const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      get length() { return storage.size; },
      key: i => Array.from(storage.keys())[i] ?? null,
      getItem: k => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: k => storage.delete(k)
    }
  });
  try {
    const model = VZ.core.defaultModel();
    model.eduProjectId = 'proj-bench';
    const profile = VZ.drivePassports.get('a2212-10t-1400-8040-v1');
    const comparison = VZ.workshopMeasurements.compareBench(profile, {
      voltageV: 11.1,
      currentA: 19.2,
      thrustG: 940,
      throttlePercent: 100
    });
    const record = VZ.workshopMeasurements.validateBench({
      id: 'bench-rec-1',
      project: 'proj-bench',
      date: '2026-12-01T15:00:00Z',
      passportId: profile.id,
      propeller: profile.propeller,
      throttlePercent: 100,
      voltageV: 11.1,
      currentA: 19.2,
      thrustG: 940,
      note: 'Тест на стенде',
      comparison
    });
    VZ.edu.write(VZ.workshopMeasurements.benchCollection, record);
    const summary = VZ.workshop.summary('proj-bench');
    assert.equal(summary.motorBench.length, 1);
    assert.equal(summary.motorBench[0].comparison.overCurrent, true);

    let benchHtml = '';
    const stubNode = { querySelector: () => ({}) };
    const benchHost = {
      set innerHTML(v) { benchHtml = v; },
      get innerHTML() { return benchHtml; },
      querySelector: () => stubNode,
      querySelectorAll: () => []
    };
    VZ.workshopMeasurements.benchPanel(benchHost, model, summary.motorBench, () => {});
    assert.match(benchHtml, /Стендовый замер мотора/);
    assert.match(benchHtml, /Превышение паспортного тока/);
    assert.doesNotMatch(benchHtml, /undefined|NaN/);

    let craftHtml = '';
    const craftHost = {
      set innerHTML(v) { craftHtml = v; },
      get innerHTML() { return craftHtml; },
      querySelector: () => null,
      querySelectorAll: () => []
    };
    VZ.workshopMeasurements.craftPanel(craftHost, model);
    assert.match(craftHtml, /Практикум: каркас из реек и обшивка/);
    assert.match(craftHtml, /Калькулятор массы крыла/);
    assert.doesNotMatch(craftHtml, /undefined|NaN/);
  } finally {
    if (prevDescriptor) Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
    else delete globalThis.localStorage;
  }
});

test('all 13 drive passports have monotonic verified curves, valid 3D mount envelopes, and M3/M2 plate rules', () => {
  const VZ = setup();
  const D = VZ.drivePassports;
  assert.equal(D.profiles.length, 13);

  const newIds = [
    'racerstar-br1104-4000-5030-v1',
    'emax-xa2212-980-9060-v1',
    'emax-xa2212-1400-8060-v1',
    'sunnysky-x2212-980-1047-v1',
    'sunnysky-x2212-1400-8040-v1'
  ];
  for (const id of newIds) {
    const p = D.get(id);
    assert.ok(p, `Missing profile ${id}`);
    assert.ok(/^https:\/\//.test(p.source), `Missing HTTPS source on ${id}`);
    assert.ok(p.priceHint && p.cells && p.dataBasis && p.escMinA >= 10);
  }

  for (const p of D.profiles) {
    assert.ok(p.rows.length >= 4, `Too few rows on ${p.id}`);
    for (let i = 1; i < p.rows.length; i++) {
      assert.ok(p.rows[i].percent > p.rows[i - 1].percent, `${p.id} percent not monotonic`);
      assert.ok(p.rows[i].current > p.rows[i - 1].current, `${p.id} current not monotonic`);
      assert.ok(p.rows[i].rpm > p.rows[i - 1].rpm, `${p.id} rpm not monotonic`);
      assert.ok(p.rows[i].thrustGf > p.rows[i - 1].thrustGf, `${p.id} thrust not monotonic`);
    }
    const bodySpanM = p.overallLength / 2 - p.rearMount.rearShaftM - p.rearMount.frontShaftM;
    assert.ok(bodySpanM > 0, `${p.id} 3D motor body span must be positive (${bodySpanM})`);
  }

  const m3Model = VZ.core.defaultModel();
  Object.assign(m3Model.prop, { installed: true, passportId: 'emax-xa2212-980-9060-v1' });
  assert.equal(D.supportsM3Plate(D.get('emax-xa2212-980-9060-v1')), true);
  assert.equal(D.mountPlate(m3Model, 'xa-mount', { width: 36, height: 40, thickness: 3, screws: 3.2, shaft: 6 }).holes.length, 5);

  Object.assign(m3Model.prop, { installed: true, passportId: 'sunnysky-x2212-980-1047-v1' });
  assert.equal(D.supportsM3Plate(D.get('sunnysky-x2212-980-1047-v1')), true);
  assert.equal(D.mountPlate(m3Model, 'ss-mount', { width: 36, height: 40, thickness: 3, screws: 3.2, shaft: 7 }).holes.length, 5);

  const m2Micro = VZ.core.defaultModel();
  Object.assign(m2Micro.prop, { installed: true, passportId: 'racerstar-br1104-4000-5030-v1' });
  assert.equal(D.supportsM3Plate(D.get('racerstar-br1104-4000-5030-v1')), false);
  assert.throws(() => D.mountPlate(m2Micro, 'br1104-mount', { width: 24, height: 24, thickness: 2, screws: 3.2, shaft: 4 }), /M2/);
});

test('drivePassportUI groups all 13 motors into 4 price/purpose tiers in select and comparison table', () => {
  const { VZ } = loadModules([
    'app-planform',
    'app-equipment-passports',
    'app-part-geometry',
    'app-drive-passports',
    'app-core',
    'app-equipment-ui',
    'app-drive-passport-ui'
  ]);
  const model = VZ.core.defaultModel();
  Object.assign(model.prop, { installed: true, passportId: 'emax-xa2212-980-9060-v1' });
  const html = VZ.drivePassportUI.render(model);
  assert.match(html, /Сравнить моторы \(13\)/);
  assert.match(html, /<optgroup label="Бюджет · AliExpress\/Авито">/);
  assert.match(html, /<optgroup label="Средний класс · EMAX\/Turnigy">/);
  assert.match(html, /<optgroup label="Профи · SunnySky\/T-Motor">/);
  assert.match(html, /<optgroup label="Микро · 1S\/2S">/);
  for (const profile of VZ.drivePassports.profiles) {
    assert.match(html, new RegExp(`data-drive-pick="${profile.id}"`));
  }
});

test('BOM calculator separates shared base gear from per-plane kits and scales 1..12 planes cleanly', () => {
  const { VZ } = loadModules([
    'app-planform',
    'app-equipment-passports',
    'app-part-geometry',
    'app-drive-passports',
    'app-core',
    'app-curriculum',
    'app-workshop-measurements',
    'app-workshop'
  ]);
  const model = VZ.core.defaultModel();

  const bom1 = VZ.workshop.calculateKitBom(model, { tierId: 'school-standard', planes: 1 });
  assert.equal(bom1.planeCount, 1);
  assert.equal(bom1.sharedItems[0].qtyNum, 1);
  assert.equal(bom1.sharedTotalRub, 4800 + 2200 + 1600);
  assert.equal(bom1.perPlaneTotalRub, 900 + 650 + 450 + 1150 + 600 + 350);
  assert.equal(bom1.consumablesTotalRub, bom1.perPlaneTotalRub);
  assert.equal(bom1.grandTotalRub, bom1.sharedTotalRub + bom1.perPlaneTotalRub);

  const bom5 = VZ.workshop.calculateKitBom(model, { tierId: 'school-standard', planes: 5 });
  assert.equal(bom5.sharedItems[0].qtyNum, 1);
  assert.equal(bom5.consumablesTotalRub, bom1.perPlaneTotalRub * 5);
  assert.equal(bom5.grandTotalRub, bom5.sharedTotalRub + bom5.consumablesTotalRub);

  const bom8 = VZ.workshop.calculateKitBom(model, { tierId: 'school-standard', planes: 8 });
  assert.equal(bom8.sharedItems[0].qtyNum, 2);
  assert.equal(bom8.sharedTotalRub, 4800 * 2 + 2200 + 1600);
  assert.equal(bom8.consumablesTotalRub, bom1.perPlaneTotalRub * 8);
  assert.equal(bom8.grandTotalRub, bom8.sharedTotalRub + bom8.consumablesTotalRub);

  const bomBudget = VZ.workshop.calculateKitBom(model, {
    tierId: 'school-standard',
    motorId: 'a2212-13t-1000-1045-v1',
    planes: 4
  });
  assert.ok(bomBudget.perPlaneTotalRub < bom1.perPlaneTotalRub);
  assert.throws(() => VZ.workshop.calculateKitBom(model, { tierId: 'unknown-tier' }), /Неизвестный класс/);
});

test('BOM T/W readiness and flight time predictions for EMAX XA2212 980KV', () => {
  const { VZ } = loadModules([
    'app-planform',
    'app-equipment-passports',
    'app-part-geometry',
    'app-drive-passports',
    'app-core',
    'app-curriculum',
    'app-workshop-measurements',
    'app-workshop'
  ]);
  const model = VZ.core.defaultModel();
  // Realistic 450-750 g school trainer airframe dimensions
  model.wing.span = 1.15;
  model.wing.rootChord = 0.19;
  model.wing.tipChord = 0.15;
  model.fuselage.length = 0.78;
  model.fuselage.width = 0.056;
  model.fuselage.height = 0.068;

  const bom = VZ.workshop.calculateKitBom(model, {
    tierId: 'school-standard',
    motorId: 'emax-xa2212-980-9060-v1',
    planes: 4
  });
  assert.equal(bom.profile.id, 'emax-xa2212-980-9060-v1');
  assert.ok(bom.fit.totalMassG >= 450 && bom.fit.totalMassG <= 750, `Expected 450-750g, got ${bom.fit.totalMassG}`);
  assert.ok(bom.fit.twr >= 0.8 && bom.fit.twr <= 1.6, `Expected T/W ~0.8-1.6, got ${bom.fit.twr}`);
  assert.equal(bom.fit.verdict.level, 'ok');
  assert.equal(bom.fit.escRecommendedA, 20);
  assert.ok(Math.abs(bom.cruiseFlightMin - ((1.5 * 0.8) / 7.1) * 60) < 1e-6);
});

test('BOM T/W readiness and flight time predictions for SunnySky X2212 980KV', () => {
  const { VZ } = loadModules([
    'app-planform',
    'app-equipment-passports',
    'app-part-geometry',
    'app-drive-passports',
    'app-core',
    'app-curriculum',
    'app-workshop-measurements',
    'app-workshop'
  ]);
  const model = VZ.core.defaultModel();
  model.wing.span = 1.30;
  model.wing.rootChord = 0.22;
  model.wing.tipChord = 0.17;
  model.fuselage.length = 0.85;
  model.fuselage.width = 0.064;
  model.fuselage.height = 0.076;

  const bom = VZ.workshop.calculateKitBom(model, {
    tierId: 'pro-multiyear',
    motorId: 'sunnysky-x2212-980-1047-v1',
    planes: 3
  });
  assert.equal(bom.profile.id, 'sunnysky-x2212-980-1047-v1');
  assert.ok(bom.fit.totalMassG >= 650 && bom.fit.totalMassG <= 1100, `Expected 650-1100g, got ${bom.fit.totalMassG}`);
  assert.ok(bom.fit.twr >= 0.7 && bom.fit.twr <= 1.5, `Expected T/W ~0.7-1.5, got ${bom.fit.twr}`);
  assert.equal(bom.fit.verdict.level, 'ok');
  assert.equal(bom.fit.escRecommendedA, 25);
  assert.ok(Math.abs(bom.cruiseFlightMin - ((2.2 * 0.8) / 6.2) * 60) < 1e-6);
});

test('BOM T/W readiness and flight time predictions for Racerstar BR1104 4000KV', () => {
  const { VZ } = loadModules([
    'app-planform',
    'app-equipment-passports',
    'app-part-geometry',
    'app-drive-passports',
    'app-core',
    'app-curriculum',
    'app-workshop-measurements',
    'app-workshop'
  ]);
  const model = VZ.core.defaultModel();
  const bom = VZ.workshop.calculateKitBom(model, {
    tierId: 'micro-5-6',
    motorId: 'racerstar-br1104-4000-5030-v1',
    planes: 6
  });
  assert.equal(bom.profile.id, 'racerstar-br1104-4000-5030-v1');
  assert.ok(bom.fit.totalMassG > 150 && bom.fit.totalMassG < 260, `Expected micro range, got ${bom.fit.totalMassG}`);
  assert.ok(bom.fit.twr >= 0.6 && bom.fit.twr <= 1.0, `Expected T/W 0.6-1.0, got ${bom.fit.twr}`);
  assert.equal(bom.fit.verdict.level, 'ok');
  assert.equal(bom.fit.escRecommendedA, 10);
  assert.ok(Math.abs(bom.cruiseFlightMin - ((0.45 * 0.8) / 1.8) * 60) < 1e-6);
});

test('workshop kitPlannerPanel renders tier selector, BOM tables, T/W forecast, and purchase warnings cleanly', () => {
  const { VZ } = loadModules([
    'app-planform',
    'app-equipment-passports',
    'app-part-geometry',
    'app-drive-passports',
    'app-core',
    'app-curriculum',
    'app-workshop-measurements',
    'app-workshop'
  ]);
  const model = VZ.core.defaultModel();
  let kitHtml = '';
  const kitHost = {
    set innerHTML(v) { kitHtml = v; },
    get innerHTML() { return kitHtml; },
    querySelector: () => null,
    querySelectorAll: () => []
  };
  VZ.workshop.kitPlannerPanel(kitHost, model);
  assert.match(kitHtml, /Гид закупки комплекта на конец года \(Авито \/ AliExpress\)/);
  assert.match(kitHtml, /Микро · 5–6 класс/);
  assert.match(kitHtml, /Школьный стандарт/);
  assert.match(kitHtml, /Профи-класс/);
  assert.match(kitHtml, /FlySky FS-i6X/);
  assert.match(kitHtml, /IMAX B6/);
  assert.match(kitHtml, /Критические ошибки закупки, из-за которых сгорают моторы/);
  assert.match(kitHtml, /НИКОГДА не ставьте винт 10×4\.5 на мотор 1400–2200 KV от 3S/);
  assert.doesNotMatch(kitHtml, /undefined|NaN/);
});
