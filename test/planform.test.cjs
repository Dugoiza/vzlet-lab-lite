/**
 * Проверки геометрии контура крыла.
 *
 * Взяты потому, что от этих чисел зависит всё остальное: масса крыла,
 * площадь для подъёмной силы, САХ для момента тангажа. Ошибка здесь
 * не видна на экране — только в поведении модели.
 */
"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { loadModules } = require("./load.cjs");

const { VZ } = loadModules(["app-planform"]);
const PF = VZ.planform;

const close = (a, b, tol, what) =>
  assert.ok(Math.abs(a - b) <= tol, (what || "число") + ": ожидалось " + b + ", получено " + a);

/* ---------------- трапеция ---------------- */

test("трапеция: площадь совпадает с аналитической", () => {
  const pf = PF.fromTrapezoid({ halfSpan: 450, rootChord: 120, tipChord: 78, sweep: 3 });
  const s = PF.summary(pf);
  // (0.120 + 0.078) / 2 * 0.9 = 0.0891 м²
  close(s.area, 0.0891, 1e-4, "площадь");
  close(s.span, 0.9, 1e-9, "размах");
});

test("трапеция: САХ совпадает с формулой (2/3)(cr + ct − cr·ct/(cr+ct))", () => {
  const cr = 120, ct = 78;
  const pf = PF.fromTrapezoid({ halfSpan: 450, rootChord: cr, tipChord: ct, sweep: 0 });
  const s = PF.summary(pf);
  const macMm = (2 / 3) * (cr + ct - (cr * ct) / (cr + ct));
  close(s.mac, macMm / 1000, 2e-4, "САХ");
});

test("трапеция: стреловидность и хорды читаются обратно", () => {
  const pf = PF.fromTrapezoid({ halfSpan: 450, rootChord: 120, tipChord: 78, sweep: 3 });
  const s = PF.summary(pf);
  close(s.sweep * 180 / Math.PI, 3, 0.05, "стреловидность, град");
  close(s.rootChord, 0.12, 2e-3, "корневая хорда");
  close(s.tipChord, 0.078, 2e-3, "концевая хорда");
});

test("прямоугольное крыло: удлинение = размах² / площадь", () => {
  const pf = PF.fromTrapezoid({ halfSpan: 500, rootChord: 100, tipChord: 100, sweep: 0 });
  const s = PF.summary(pf);
  close(s.area, 0.1, 1e-5, "площадь");
  close(s.ar, 10, 1e-3, "удлинение");
  close(s.mac, 0.1, 1e-6, "САХ");
});

/* ---------------- кривые ---------------- */

test("излом передней кромки добавляет площадь против трапеции", () => {
  const pf = PF.fromTrapezoid({ halfSpan: 400, rootChord: 120, tipChord: 80, sweep: 0 });
  const straight = PF.summary(pf).area;

  // тянем переднюю кромку у корня вперёд ручкой Безье
  pf.nodes[0].type = "symmetric";
  pf.nodes[0].out = { x: -60, y: 0 };
  pf.nodes[0].in = { x: 60, y: 0 };
  const bent = PF.summary(pf).area;

  assert.ok(bent > straight, "крыло с выпуклой передней кромкой должно иметь большую площадь: " + bent + " vs " + straight);
});

test("кривой сегмент разбивается на много точек, прямая — на одну", () => {
  const flat = PF.fromTrapezoid({ halfSpan: 400, rootChord: 120, tipChord: 80, sweep: 0 });
  const flatPts = PF.flatten(flat).length;
  const curved = PF.fromTrapezoid({ halfSpan: 400, rootChord: 120, tipChord: 80, sweep: 0 });
  curved.nodes[1].in = { x: -30, y: -20 };
  const curvedPts = PF.flatten(curved).length;
  assert.equal(flatPts, 6, "прямоугольная трапеция — шесть точек: обе половины");
  assert.ok(curvedPts > flatPts, "кривой контур должен давать больше точек: " + curvedPts);
});

/* ---------------- проверки ---------------- */

test("самопересечение ловится", () => {
  const bowtie = {
    closed: true,
    nodes: [
      PF.makeNode(0, 0), PF.makeNode(100, 100),
      PF.makeNode(100, 0), PF.makeNode(0, 100)
    ]
  };
  assert.ok(PF.findSelfIntersection(PF.flatten(bowtie)), "бабочка должна считаться самопересечением");
  const v = PF.validate(bowtie);
  assert.equal(v.ok, false);
  assert.ok(v.errors.some((e) => e.code === "self"), "должна быть ошибка self");
});

test("нормальная трапеция проходит проверку", () => {
  const pf = PF.fromTrapezoid({ halfSpan: 450, rootChord: 120, tipChord: 78, sweep: 3 });
  const v = PF.validate(pf);
  assert.deepEqual(v.errors, []);
  assert.equal(v.ok, true);
});

test("незамкнутый и вырожденный контур отклоняются с объяснением", () => {
  const open = PF.fromTrapezoid({ halfSpan: 450, rootChord: 120, tipChord: 78, sweep: 3 });
  open.closed = false;
  assert.ok(PF.validate(open).errors.some((e) => e.code === "closed"));

  const tiny = { closed: true, nodes: [PF.makeNode(0, 0), PF.makeNode(3, 0), PF.makeNode(0, 3)] };
  assert.ok(PF.validate(tiny).errors.some((e) => e.code === "area"));

  const few = { closed: true, nodes: [PF.makeNode(0, 0), PF.makeNode(100, 0)] };
  assert.ok(PF.validate(few).errors.some((e) => e.code === "nodes"));
});

test("проверка не пропускает квадратное крыло", () => {
  const pf = PF.fromTrapezoid({ halfSpan: 55, rootChord: 100, tipChord: 100, sweep: 0 });
  const v = PF.validate(pf);
  assert.ok(v.errors.some((e) => e.code === "ar"), "удлинение 1.1 должно давать предупреждение");
});

/* ---------------- ручки ---------------- */

test("симметричный узел выравнивает ручки по длине и в противоположные стороны", () => {
  const n = PF.makeNode(0, 0, "symmetric", -10, 5, 10, -5);
  PF.normalizeHandles(n, "out");
  close(Math.hypot(n.out.x, n.out.y), Math.hypot(n.in.x, n.in.y), 1e-9, "длины ручек");
  close(n.out.x * n.in.y - n.out.y * n.in.x, 0, 1e-6, "коллинеарность");
});

test("гладкий узел держит направление, но не длину", () => {
  const n = PF.makeNode(0, 0, "smooth", 0, 0, 10, 0);
  n.in = { x: -20, y: 0 };
  n.out = { x: 30, y: 5 };
  PF.normalizeHandles(n, "out");
  close(n.out.x * n.in.y - n.out.y * n.in.x, 0, 1e-6, "коллинеарность");
  close(Math.hypot(n.in.x, n.in.y), 20, 1e-9, "длина входящей ручки не должна меняться");
});

test("у углового узла ручки не трогаются", () => {
  const n = PF.makeNode(0, 0, "corner", -7, 3, 11, -2);
  PF.normalizeHandles(n, "out");
  assert.deepEqual(n.in, { x: -7, y: 3 });
  assert.deepEqual(n.out, { x: 11, y: -2 });
});

/* ---------------- зеркалирование ---------------- */

test("зеркальный узел отражается по оси и меняет знак ручек", () => {
  const n = PF.makeNode(30, 40, "smooth", -5, 6, 7, -8);
  const m = PF.mirrorNode(n);
  assert.equal(m.x, 30);
  assert.equal(m.y, -40);
  assert.deepEqual(m.in, { x: -5, y: -6 });
  assert.deepEqual(m.out, { x: 7, y: 8 });
});

test("путь для чертежа: замкнут и содержит сегмент на каждый узел", () => {
  const pf = PF.fromTrapezoid({ halfSpan: 450, rootChord: 120, tipChord: 78, sweep: 3 });
  const d = PF.svgPath(pf, (p) => p);
  assert.ok(d.startsWith("M "), "путь начинается с M");
  assert.ok(d.endsWith("Z"), "путь замкнут");
  assert.equal((d.match(/ C /g) || []).length, pf.nodes.length, "по сегменту на узел");
});
