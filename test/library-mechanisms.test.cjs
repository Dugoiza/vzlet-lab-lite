const {test} = require("node:test");
const assert = require("node:assert/strict");
const THREE = require("three");
const {loadModules} = require("./load.cjs");
const {VZ} = loadModules(["app-library-mechanisms"]);
const T = {Vector3: THREE.Vector3}; // The browser bundle exports a subset of Three.

function mesh(parent, name, x, y = 0) {
  const node = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  node.name = name;
  node.position.set(x, y, 0);
  parent.add(node);
  return node;
}
const item = (...nodes) => ({label: "display label", nodes, visible: true});
const act = (names, options = {}) => ({
  names, pivot: [0, 0, 0], axis: [0, 0, 1], curve: [[0, 0], [1, 90]], ...options
});
const motion = (id, ...acts) => ({id, label: id, kind: "control", acts, sourcePath: "model.xml"});
const world = node => node.matrixWorld.toArray();
function vectorNear(actual, expected) {
  assert.ok(actual.distanceTo(expected) < 1e-9, `${actual.toArray()} ≠ ${expected.toArray()}`);
}

test("GLB-space hinge rotates all primitive vertices under a scaled parent and resets exactly", () => {
  const scene = new THREE.Scene(), mount = new THREE.Group(), hinge = new THREE.Group();
  scene.add(mount);
  mount.scale.set(2, 0.75, 1.5);
  mount.position.set(2, -4, 5);
  mount.rotation.set(-0.3, 0.6, -0.1);
  mount.add(hinge);
  hinge.userData.sourceName = "Exterior.Door";
  const first = mesh(hinge, "panel", 2), second = mesh(hinge, "handle", 3);
  const other = mesh(mount, "static", 2, 1);
  const door = item(first, second), fixed = item(other);
  scene.updateMatrixWorld(true);
  const vertex = new THREE.Vector3(0.3, 0.1, -0.2);
  const initial = [first, second].map(node => vertex.clone().applyMatrix4(node.matrixWorld));
  const pivot = new THREE.Vector3(1, 2, -3), axis = new THREE.Vector3(0, 1, 1).normalize();
  const rest = [first, second, other].map(world);
  const controller = VZ.libraryMechanisms.create(T, scene, [door, fixed], {
    motions: [motion("open", act(["Exterior.Door", "handle"], {
      pivot: pivot.toArray(), axis: axis.toArray(), curve: [[0, 0], [0.5, 20], [1, 80]]
    }))], groups: [{id: "door", names: ["Exterior.Door"]}]
  });
  assert.deepEqual(controller.groups[0].items, [door]);
  assert.deepEqual(controller.motions[0].items, [door]);
  assert.deepEqual(controller.set("open", 0.75), [door]);
  assert.deepEqual(controller.angles("open"), [50]);
  for (const [i, node] of [first, second].entries()) {
    const expected = initial[i].clone().sub(pivot).applyAxisAngle(axis, 50 * Math.PI / 180).add(pivot);
    vectorNear(vertex.clone().applyMatrix4(node.matrixWorld), expected);
  }
  assert.deepEqual(world(other), rest[2]);
  assert.deepEqual(controller.set("open", 0.75), []);
  assert.deepEqual(controller.reset(), [door]);
  assert.deepEqual([first, second, other].map(world), rest);
  assert.equal(hinge.matrixAutoUpdate, true);
  assert.deepEqual(controller.reset(), []);
});

test("nested actuators follow their carrier, share a target in source order, and clamp signed inputs", () => {
  const scene = new THREE.Scene();
  const carrier = mesh(scene, "carrier", 0), flap = mesh(carrier, "flap", 2), fin = mesh(scene, "fin", 1);
  const wingItem = item(carrier), flapItem = item(flap), finItem = item(fin);
  const motions = [
    motion("fold", act(["carrier"])), motion("flap", act(["flap"], {
      pivot: [1, 0, 0], axis: [0, 1, 0], curve: [[-1, -90], [0, 0], [1, 90]]
    })), motion("roll", act(["flap"], {axis: [1, 0, 0]})), motion("fin", act(["fin"]))
  ];
  const controller = VZ.libraryMechanisms.create(T, scene, [wingItem, flapItem, finItem], {motions});
  assert.equal(controller.motions[1].min, -1);
  assert.equal(controller.motions[1].max, 1);
  assert.deepEqual(controller.set("fold", 2), [wingItem, flapItem]);
  assert.deepEqual(controller.set("flap", -2), [flapItem]);
  assert.equal(controller.value("flap"), -1);
  assert.deepEqual(controller.angles("flap"), [-90]);
  vectorNear(flap.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0, 1, 1));
  controller.set("roll", 1);
  controller.set("fin", 1);
  const expected = world(flap);
  const finPose = world(fin);
  vectorNear(flap.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(1, 1, 0));
  controller.set("flap", 0);
  controller.set("roll", 0);
  controller.set("roll", 1);
  controller.set("flap", -1);
  assert.deepEqual(world(flap), expected);
  assert.deepEqual(world(fin), finPose);
  assert.deepEqual(controller.reset(), [wingItem, flapItem, finItem]);
  assert.equal(controller.value("fold"), 0);
});

test("unresolved, duplicate or partially named selectors do not expose a partial motion or group", () => {
  const scene = new THREE.Scene();
  const items = [item(mesh(scene, "distinct.panel", 1)), item(mesh(scene, "repeated", 2)), item(mesh(scene, "repeated", 3))];
  const controller = VZ.libraryMechanisms.create(T, scene, items, {
    motions: [
      motion("partial", act(["distinct"])), motion("ambiguous", act(["repeated"])),
      motion("incomplete", act(["distinct.panel"]), act(["absent"])),
      motion("bad-axis", act(["distinct.panel"], {axis: [0, 0, 0]})),
      motion("bad-curve", act(["distinct.panel"], {curve: [[0, 0], [0, 45]]})),
      motion("valid", act(["distinct.panel"]))
    ],
    groups: [{id: "partial", names: ["distinct.panel", "absent"]}, {id: "ambiguous", names: ["repeated"]},
      {id: "valid", names: ["distinct.panel"]}]
  });
  assert.deepEqual(controller.motions.map(entry => entry.id), ["valid"]);
  assert.deepEqual(controller.groups.map(entry => entry.id), ["valid"]);
  assert.deepEqual(controller.set("incomplete", 1), []);
  assert.deepEqual(controller.set("valid", NaN), []);
  assert.equal(controller.value("valid"), 0);
});
