/**
 * Загрузчик модулей для тестов.
 *
 * Модули приложения — IIFE, которые вешают себя на globalThis.VZ и не
 * используют DOM при объявлении. Поэтому их можно прогнать в Node,
 * подставив собственный globalThis: тесты гоняют то же ядро, что и сайт,
 * а не копию формул.
 */
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "..", "src");

/**
 * @param {string[]} names имена модулей без .js в порядке подключения
 * @returns {{VZ: object, sandbox: object}}
 */
function loadModules(names) {
  const sandbox = {};
  sandbox.globalThis = sandbox;
  if (names.includes("app-lucide")) {
    sandbox.VZ = { lucideAssets: require("../src/vendor/lucide/icons.json") };
  }
  for (const name of names) {
    const file = path.join(SRC, name + ".js");
    const code = fs.readFileSync(file, "utf8");
    // Изолированная область: каждый вызов получает свой VZ.
    new Function("globalThis", code).call(sandbox, sandbox);
  }
  return { VZ: sandbox.VZ || {}, sandbox };
}

module.exports = { loadModules, SRC };
