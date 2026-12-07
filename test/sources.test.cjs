/* ============================================================
   ВЗЛЁТ LAB · СТАТИЧЕСКИЕ ПРОВЕРКИ ИСХОДНИКОВ
   Ловят класс ошибок, который не видно до перехода на экран.
   ============================================================ */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { test } = require("node:test");

const SRC = path.join(__dirname, "..", "src");
const read = (f) => fs.readFileSync(path.join(SRC, f), "utf8");
const files = () => fs.readdirSync(SRC).filter((f) => f.endsWith(".js"));

// Общие элементы оформления: живут в интерфейсном слое (app-ui.js),
// вызываются через VZ.ui.
const HELPERS = ["hudCell", "speedColor"];

test("общие функции оформления не вызываются как глобальные из чужих модулей", () => {
  const problems = [];

  for (const f of files()) {
    const src = read(f);
    const lines = src.split("\n");

    for (const name of HELPERS) {
      const declared = new RegExp(
        "(function\\s+" + name + "\\s*\\(|(?:const|let|var)\\s+" + name + "\\s*=)"
      ).test(src);

      lines.forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return; // комментарий
        const call = new RegExp("(?<![.\\w])" + name + "\\s*\\(");
        if (!call.test(line)) return;
        if (new RegExp("(function|const|let|var)\\s+" + name).test(line)) return; // объявление
        if (declared) return; // модуль объявил её сам
        problems.push(f + ":" + (i + 1) + " — " + name + " без объявления");
      });
    }
  }

  assert.deepEqual(problems, [], "обращение к необъявленной функции: " + problems.join("; "));
});

test("каждый модуль собирается внутри IIFE с «use strict»", () => {
  const bad = files().filter((f) => {
    const src = read(f);
    return !/"use strict"/.test(src) || !/\(function\s*\(root\)/.test(src);
  });
  assert.deepEqual(bad, [], "модули без изолирующей обёртки: " + bad.join(", "));
});
