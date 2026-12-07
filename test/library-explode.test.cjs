const {test} = require('node:test');
const assert = require('node:assert/strict');
const THREE = require('three');
const {loadModules} = require('./load.cjs');

const {VZ} = loadModules(['app-library-mechanisms', 'app-library-explode']);
const explode = VZ.libraryExplode;

test('picking uses displaced meshes and preserves an articulated world pose even when drawing throws', () => {
  const scene = new THREE.Scene(), parent = new THREE.Group();
  parent.scale.set(1.2, .7, .9);
  parent.rotation.x = .38;
  scene.add(parent);
  const door = new THREE.Mesh(new THREE.BoxGeometry(.5, 1, .1), new THREE.MeshBasicMaterial());
  door.name = 'door';
  door.position.x = .8;
  parent.add(door);
  const item = {label: 'door', nodes: [door], visible: true};
  const mechanism = VZ.libraryMechanisms.create(THREE, scene, [item], {motions: [{id: 'door', acts: [
    {names: ['door'], pivot: [.6, 0, 0], axis: [0, 1, 0], curve: [[0, 0], [1, 60]]},
  ]}]});
  mechanism.set('door', .55);
  const pose = door.matrixWorld.toArray(), local = door.matrix.toArray(), source = new THREE.Vector3().fromArray(pose, 12);
  const view = new Map([[item, [0, 0, 4]]]);
  const shifted = source.clone().add(new THREE.Vector3(0, 0, 3));
  const ray = new THREE.Raycaster(shifted.clone().add(new THREE.Vector3(0, 5, 0)), new THREE.Vector3(0, -1, 0));
  assert.equal(ray.intersectObject(door).length, 0);
  assert.throws(() => explode.withDisplayOffsets(scene, view, .75, () => {
    assert.equal(ray.intersectObject(door)[0]?.object, door);
    const actual = new THREE.Vector3().fromArray(door.matrixWorld.elements, 12);
    assert.ok(actual.distanceTo(shifted) < 1e-12);
    assert.deepEqual(door.matrix.toArray(), local);
    throw Error('lost viewport');
  }), /lost viewport/);
  assert.equal(scene.matrixWorldAutoUpdate, true);
  assert.deepEqual(door.matrixWorld.toArray(), pose);
  assert.equal(mechanism.value('door'), .55);
  assert.equal(ray.intersectObject(door).length, 0);
});

test('the hatch does not split off from its lock, and software picking and view bounds shift on the same axes', () => {
  const hatch = {visible: true, group: 'Кабина', bounds: [[-.3,.3], [.1,.4], [-.6,-.55]]};
  const lock = {visible: true, group: 'Прочие узлы', bounds: [[.26,.29], [.25,.27], [-.63,-.6]]};
  const shell = {visible: false, group: 'Корпус', bounds: [[-3,3], [-.8,.8], [-.7,.7]]};
  const model = [[-3,3], [-1,1], [-4,4]];
  const motion = {kind: 'access', acts: [{pivot: [-.3,.1,-.6]}], items: [hatch, lock]};
  const layout = explode.layout([hatch, lock, shell], model, {motions: [motion], groups: [{id: 'shell', items: [hatch, shell]}]});
  const shift = layout.get(hatch), original = JSON.stringify(hatch.bounds);
  assert.ok(shift[2] < -1);
  assert.deepEqual(layout.get(lock), shift);
  const frame = explode.frame([hatch, lock, shell], layout, 1);
  assert.ok(frame.extents.length === 16 && frame.mid.z < -1.9 && frame.radius < .5);
  const first = {x: 0, y: .55, z: .3}, last = {x: .28, y: .6, z: .26};
  const cpu = {verts: [first, last], parts: [{item: hatch, first: 0, end: 1}, {item: lock, first: 1, end: 2}]};
  const presented = explode.softwareVertices(cpu, layout, 1);
  assert.deepEqual(presented[0], {x: first.x + shift[0], y: first.y - shift[2], z: first.z + shift[1]});
  assert.equal(explode.softwareVertices(cpu, layout, 0), cpu.verts);
  assert.equal(JSON.stringify(hatch.bounds), original);
  assert.equal(explode.layout([hatch], model).size, 0);
});
