"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function app() {
  const db = new Map();
  const storage = {
    getItem: (k) => (db.has(k) ? db.get(k) : null),
    setItem: (k, v) => db.set(k, String(v)),
    removeItem: (k) => db.delete(k),
    key: (i) => Array.from(db.keys())[i],
    get length() { return db.size; }
  };
  const ctx = vm.createContext({ localStorage: storage });
  ctx.globalThis = ctx;
  const files = [
    "app-planform",
    "app-core",
    "app-physics",
    "app-part-geometry",
    "app-render3d",
    "app-curriculum",
    "app-stories-data",
    "app-stories",
    "app-xray-cutaway",
    "app-rescue-sim",
    "app-lesson-labs",
    "app-teacher-deck",
    "app-lessons",
    "app-class"
  ];
  for (const name of files) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../src", name + ".js"), "utf8"), ctx);
  }
  return ctx.VZ;
}

test("teacherDeck lists all 170 curriculum lessons, 8 intro workshops, all dossiers, and 6 rescue cases", () => {
  const V = app();
  const decks = V.teacherDeck.listDecks();
  const expectedStories = Array.isArray(V.storiesData) ? V.storiesData.length : 0;
  const expectedRescues = Array.isArray(V.rescueSim?.SCENARIOS) ? V.rescueSim.SCENARIOS.length : 0;
  assert.equal(decks.filter((d) => d.kind === "curriculum").length, 170);
  assert.equal(decks.filter((d) => d.kind === "intro").length, 8);
  assert.equal(decks.filter((d) => d.kind === "story").length, expectedStories);
  assert.equal(decks.filter((d) => d.kind === "rescue").length, expectedRescues);
  assert.equal(expectedStories, 6);
  assert.equal(expectedRescues, 6);
  assert.equal(decks.length, 170 + 8 + expectedStories + expectedRescues);
});

test("every deck builds 7 valid interactive slides with polls and teacher cues", () => {
  const V = app();
  const model = V.core.defaultModel();
  const decks = V.teacherDeck.listDecks();
  for (const meta of decks) {
    const deck = V.teacherDeck.buildDeck(meta.id, model);
    assert.equal(deck.slides.length, 7, meta.id);
    assert.ok(deck.title.length > 0, meta.id);
    assert.ok(deck.poll && deck.poll.options.length >= 2, meta.id);
    assert.ok(!/undefined/.test(deck.poll.prompt), meta.id + " poll prompt undefined");
    for (const slide of deck.slides) {
      assert.ok(slide.navTitle && slide.title && slide.timing && slide.teacherCue, meta.id + ":" + slide.id);
    }
    const theory = deck.slides[1];
    assert.ok(Array.isArray(theory.points) && theory.points.length >= 2, meta.id);
    const practice = deck.slides[4];
    assert.ok(Array.isArray(practice.steps) && practice.steps.length >= 2, meta.id);
    if (meta.kind === "curriculum") {
      assert.ok(deck.assessment && Number.isFinite(deck.assessment.ma) && Number.isFinite(deck.assessment.mb), meta.id);
      assert.ok(deck.assessment.check(String(deck.assessment.expected)), meta.id);
    }
  }
});

test("custom teacher notes persisted in VZ.edu are loaded back into buildDeck", () => {
  const V = app();
  V.edu.write("deckNote", { id: "7-15", text: "Показать сравнение с профилем highlift на доске." });
  const deck = V.teacherDeck.buildDeck("7-15", V.core.defaultModel());
  assert.equal(deck.savedNote, "Показать сравнение с профилем highlift на доске.");
});

test("classroom exposes openPresentations helper alongside existing API", () => {
  const V = app();
  assert.equal(typeof V.classroom.openPresentations, "function");
  assert.equal(typeof V.classroom.openTeacherCourse, "function");
  assert.equal(typeof V.lessons.experimentFor, "function");
  assert.equal(Array.isArray(V.lessons.INTRO_LESSONS), true);
  assert.equal(V.lessons.INTRO_LESSONS.length, 8);
});
