const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadModules } = require("./load.cjs");

function loadAll() {
  return loadModules([
    "app-planform",
    "app-core",
    "app-physics",
    "app-part-geometry",
    "app-render3d",
    "app-curriculum",
    "app-stories-data",
    "app-stories",
    "app-lessons"
  ]);
}

test("stories modules load cleanly in Node without DOM", () => {
  const { VZ } = loadAll();
  assert(Array.isArray(VZ.storiesData));
  assert(VZ.storiesData.length >= 4);
  assert.equal(typeof VZ.stories.open, "function");
  assert.equal(typeof VZ.stories.renderNavList, "function");
  assert.equal(typeof VZ.stories.renderView, "function");
  assert.equal(typeof VZ.storiesCore.groundEffectFactor, "function");
  assert.equal(typeof VZ.lessons.assessmentFor, "function");
  assert.equal(typeof VZ.lessons.openStories, "function");
});

test("all four required stories exist with valid structure, chapters, quiz, and HTTPS sources", () => {
  const { VZ } = loadAll();
  const requiredIds = ["tu144-concorde", "an225-mriya", "ekranoplan-km", "wood-fabric-wing"];
  const validScreens = new Set(["home", "hangar", "aircraft", "builder", "draw", "drawing", "lab", "uch-dere", "flight", "breakdown", "workshop", "paper-planes", "lessons", "class"]);

  for (const id of requiredIds) {
    const story = VZ.stories.find(id);
    assert(story, "missing story: " + id);
    assert.equal(story.id, id);
    assert(story.title.length > 5);
    assert(Array.isArray(story.chapters) && story.chapters.length >= 2, id + " chapters");
    assert(Array.isArray(story.myths) && story.myths.length >= 3, id + " myths");
    assert(Array.isArray(story.quiz) && story.quiz.length === 3, id + " quiz length");
    assert(Array.isArray(story.sources) && story.sources.length >= 3, id + " sources");
    assert(story.practice && Array.isArray(story.practice.actions) && story.practice.actions.length >= 1, id + " practice actions");

    for (const action of story.practice.actions) {
      assert(validScreens.has(action.screen), id + " invalid screen: " + action.screen);
    }

    for (const ch of story.chapters) {
      assert(ch.title && ch.text && Array.isArray(ch.facts) && ch.facts.length >= 1, id + " " + ch.id);
      for (const f of ch.facts) {
        assert.match(f.sourceUrl, /^https:\/\//, id + " fact source must be HTTPS: " + f.sourceUrl);
      }
    }

    for (const m of story.myths) {
      assert.equal(typeof m.isFact, "boolean", id + " " + m.id);
      assert(m.explanation.length > 20);
      assert.match(m.sourceUrl, /^https:\/\//, id + " myth source must be HTTPS: " + m.sourceUrl);
    }

    for (const q of story.quiz) {
      assert(Array.isArray(q.options) && q.options.length >= 3, id + " " + q.id);
      assert(Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < q.options.length, id + " " + q.id);
      assert(q.explanation.length > 10, id + " " + q.id);
    }

    for (const src of story.sources) {
      assert.match(src.url, /^https:\/\//, id + " source must be HTTPS: " + src.url);
    }

    for (const lid of story.curriculumLessons) {
      assert(VZ.curriculum.find(lid), id + " unknown curriculum lesson: " + lid);
      const matched = VZ.stories.forLesson(lid);
      assert(matched.some((s) => s.id === id), "forLesson(" + lid + ") should include " + id);
    }
  }
});

test("groundEffectFactor satisfies Wieselsberger/McCormick bounds and strict monotonicity", () => {
  const { VZ } = loadAll();
  const { groundEffectFactor, ekranoplanAero } = VZ.storiesCore;

  assert(Number.isNaN(groundEffectFactor(-1, 37.6)));
  assert(Number.isNaN(groundEffectFactor(3, 0)));
  assert(Number.isNaN(groundEffectFactor(3, -5)));
  assert.equal(groundEffectFactor(0, 37.6), 0);

  // At h = b / 16, 16*h/b = 1 -> k_ge = 1 / 2 = 0.5
  const halfPoint = groundEffectFactor(37.6 / 16, 37.6);
  assert(Math.abs(halfPoint - 0.5) < 1e-12);

  let prevK = -1;
  let prevLd = Infinity;
  for (const h of [0.5, 1, 2, 3, 5, 8, 12, 20, 38, 100]) {
    const k = groundEffectFactor(h, 37.6);
    assert(k > 0 && k < 1, "k_ge out of (0,1) at h=" + h);
    assert(k > prevK, "k_ge not strictly increasing at h=" + h);
    prevK = k;

    const aero = ekranoplanAero(h);
    assert(aero && Number.isFinite(aero.ldGround));
    assert(aero.ldGround > aero.ldFree, "L/D in ground effect must exceed free air at h=" + h);
    assert(aero.ldGround < prevLd, "L/D must decrease as height increases at h=" + h);
    prevLd = aero.ldGround;
  }
});

test("wingStructureMass responds physically to geometry and material choices", () => {
  const { VZ } = loadAll();
  const { wingStructureMass } = VZ.storiesCore;

  const base = wingStructureMass({ spanMm: 900, chordMm: 140, ribCount: 12, frameMaterial: "balsa", skinMaterial: "tissue" });
  const longer = wingStructureMass({ spanMm: 1400, chordMm: 140, ribCount: 12, frameMaterial: "balsa", skinMaterial: "tissue" });
  const pine = wingStructureMass({ spanMm: 900, chordMm: 140, ribCount: 12, frameMaterial: "pine", skinMaterial: "tissue" });
  const foamSheet = wingStructureMass({ spanMm: 900, chordMm: 140, ribCount: 12, frameMaterial: "balsa", skinMaterial: "foam_sheet" });
  const moreRibs = wingStructureMass({ spanMm: 900, chordMm: 140, ribCount: 24, frameMaterial: "balsa", skinMaterial: "tissue" });

  assert(base.totalG > 0 && base.wingLoadingGDm2 > 0);
  assert(longer.totalG > base.totalG);
  assert(pine.totalG > base.totalG);
  assert(foamSheet.skinG > base.skinG);
  assert(moreRibs.ribsG > base.ribsG);
});

test("scaleComparison computes ratios from shared model without crashing", () => {
  const { VZ } = loadAll();
  const { scaleComparison } = VZ.storiesCore;
  const m = VZ.core.defaultModel();
  const c1 = scaleComparison(m);
  assert.equal(c1.aircraft.length, 3);
  assert(c1.mriyaToCessnaSpan > 8 && c1.mriyaToCessnaSpan < 8.2);
  assert(Math.abs(c1.mriyaToStudentSpan - 88.4 / 0.9) < 0.1);

  VZ.core.setWingSpan(m, 1.8);
  const c2 = scaleComparison(m);
  assert(c2.mriyaToStudentSpan < c1.mriyaToStudentSpan);

  const fallback = scaleComparison(null);
  assert.equal(fallback.aircraft.length, 3);
  assert(Number.isFinite(fallback.mriyaToStudentMass));
});

test("supersonicMetrics calculates Mach cone and stagnation temperature accurately", () => {
  const { VZ } = loadAll();
  const { supersonicMetrics } = VZ.storiesCore;
  const sub = supersonicMetrics(0.8);
  assert.equal(sub.machAngleDeg, null);
  assert(sub.stagnationC < 0);

  const m2 = supersonicMetrics(2.0);
  // arcsin(0.5) = 30 deg
  assert(Math.abs(m2.machAngleDeg - 30) < 1e-9);
  // 216.65 * (1 + 0.2 * 4) - 273.15 = 389.97 - 273.15 = 116.82 °C
  assert(Math.abs(m2.stagnationC - 116.82) < 0.01);
});

test("stories progress persists and restores via localStorage", () => {
  const store = new Map();
  const mockLS = {
    get length() { return store.size; },
    key(i) { return Array.from(store.keys())[i] ?? null; },
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); }
  };
  const loaded = loadModules([
    "app-planform",
    "app-core",
    "app-physics",
    "app-part-geometry",
    "app-render3d",
    "app-curriculum",
    "app-stories-data",
    "app-stories",
    "app-lessons"
  ]);
  // Inject localStorage into sandbox globalThis for test
  loaded.sandbox.localStorage = mockLS;
  const { VZ } = loaded;
  VZ.stories.writeProgress("ekranoplan-km", {
    chapterIdx: 1,
    myths: { "km-myth-1": "myth" },
    quiz: { answers: [0, 1, 0], score: 3, total: 3, passed: true }
  });
  const readBack = VZ.stories.readProgress("ekranoplan-km");
  assert.equal(readBack.chapterIdx, 1);
  assert.equal(readBack.myths["km-myth-1"], "myth");
  assert.equal(readBack.quiz.score, 3);
  assert.equal(readBack.quiz.passed, true);
});

