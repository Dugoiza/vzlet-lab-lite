const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "../src/app-themes.js"), "utf8");

function boot(storage, theme) {
  const documentElement = {dataset:{theme}};
  new Function("globalThis", source)({document:{documentElement},localStorage:storage});
  return documentElement.dataset;
}

test("release migrates legacy appearance without replacing project or classroom settings", () => {
  const entries = new Map([
    ["vzlet_theme","cyanotype"],
    ["vzlet_lab_grade","8"],
    ["vzlet_lab_v2",'{"model":{"name":"Учебный проект"}}']
  ]);
  const storage = {getItem:key=>entries.get(key),setItem:(key,value)=>entries.set(key,value)};
  assert.deepEqual(boot(storage,"cyanotype"),{theme:"bench",classroomStyle:""});
  assert.equal(entries.get("vzlet_theme"),"bench");
  assert.equal(entries.get("vzlet_lab_grade"),"8");
  assert.equal(entries.get("vzlet_lab_v2"),'{"model":{"name":"Учебный проект"}}');
});

test("release applies the workbench even when storage is unavailable", () => {
  const blocked = {getItem(){throw Error("Storage unavailable");}};
  assert.deepEqual(boot(blocked,undefined),{theme:"bench",classroomStyle:""});
});
