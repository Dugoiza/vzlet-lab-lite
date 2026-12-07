(function (root) {
  "use strict";
  const VZ = root.VZ = root.VZ || {};

  function sample(curve, input) {
    if (input <= curve[0][0]) return curve[0][1];
    for (let i = 1; i < curve.length; i++) {
      const [end, to] = curve[i];
      if (input <= end) {
        const [start, from] = curve[i - 1];
        return from + (to - from) * (input - start) / (end - start);
      }
    }
    return curve.at(-1)[1];
  }

  function finiteTuple(values, length) {
    return Array.isArray(values) && values.length === length && values.every(Number.isFinite);
  }

  function validCurve(curve) {
    return Array.isArray(curve) && curve.length >= 2 && curve.every((point, i) =>
      finiteTuple(point, 2) && (!i || point[0] > curve[i - 1][0]));
  }

  function indexParts(scene, items) {
    const byName = new Map(), byNode = new Map();
    for (const item of items) {
      for (const mesh of item.nodes) {
        for (let node = mesh; node && node !== scene; node = node.parent) {
          if (!byNode.has(node)) {
            byNode.set(node, new Set());
            const name = node.userData.sourceName || node.name;
            if (name) {
              if (!byName.has(name)) byName.set(name, new Set());
              byName.get(name).add(node);
            }
          }
          byNode.get(node).add(item);
        }
      }
    }
    return names => {
      if (!Array.isArray(names) || !names.length) return null;
      const nodes = new Set(), affected = new Set();
      for (const name of names) {
        const matches = byName.get(name);
        if (matches?.size !== 1) return null;
        const [node] = matches;
        nodes.add(node);
        for (const item of byNode.get(node)) affected.add(item);
      }
      // A listed descendant already inherits the motion of its listed ancestor.
      const roots = [...nodes].filter(node => {
        for (let parent = node.parent; parent; parent = parent.parent) {
          if (nodes.has(parent)) return false;
        }
        return true;
      });
      return {roots, items: items.filter(item => affected.has(item))};
    };
  }

  function create(T, scene, items, definition) {
    scene.updateWorldMatrix(true, true);
    const resolve = indexParts(scene, items);
    const groups = [], motions = [], byId = new Map(), bindings = new Map();
    const worldToModel = scene.matrixWorld.clone().invert();
    for (const group of definition?.groups || []) {
      const match = resolve(group.names);
      if (match) groups.push({...group, items: match.items});
    }
    for (const motion of definition?.motions || []) {
      if (!motion.acts?.length || byId.has(motion.id)) continue;
      const acts = [], affected = new Set();
      for (const act of motion.acts) {
        const match = resolve(act.names);
        if (!match || !finiteTuple(act.pivot, 3) || !finiteTuple(act.axis, 3) || !validCurve(act.curve)) break;
        const axis = new T.Vector3().fromArray(act.axis);
        if (!axis.lengthSq() || !scene.matrixWorld.determinant() ||
            match.roots.some(node => !node.parent?.matrixWorld.determinant())) break;
        for (const item of match.items) affected.add(item);
        acts.push({curve: act.curve, pivot: act.pivot, axis: axis.normalize(), roots: match.roots,
          restAngle: sample(act.curve, 0)});
      }
      if (acts.length !== motion.acts.length) continue;
      const min = Math.min(...acts.map(act => act.curve[0][0]));
      const max = Math.max(...acts.map(act => act.curve.at(-1)[0]));
      if (min > 0 || max < 0) continue;
      const entry = {...motion, min, max, items: items.filter(item => affected.has(item))};
      const state = {entry, acts, input: 0, targets: new Set()};
      motions.push(entry);
      byId.set(motion.id, state);
      for (const act of acts) {
        for (const node of act.roots) {
          if (!bindings.has(node)) {
            const parentInModel = worldToModel.clone().multiply(node.parent.matrixWorld);
            bindings.set(node, {
              node, rest: node.matrix.clone(), autoUpdate: node.matrixAutoUpdate,
              restInModel: parentInModel.clone().multiply(node.matrix), modelToParent: parentInModel.invert(), steps: []
            });
          }
          const binding = bindings.get(node);
          binding.steps.push({state, act});
          state.targets.add(binding);
        }
      }
    }

    const rotation = scene.matrix.clone(), offset = new T.Vector3();
    function pose(targets) {
      for (const {node, rest, autoUpdate, restInModel, modelToParent, steps} of targets) {
        node.matrix.copy(restInModel);
        let moved = false;
        for (const {state, act} of steps) {
          const degrees = sample(act.curve, state.input) - act.restAngle;
          if (!degrees) continue;
          rotation.makeRotationAxis(act.axis, degrees * Math.PI / 180);
          // For pivot p, R(v - p) + p = Rv + (p - Rp).
          offset.fromArray(act.pivot).applyMatrix4(rotation).negate();
          offset.x += act.pivot[0];
          offset.y += act.pivot[1];
          offset.z += act.pivot[2];
          rotation.setPosition(offset);
          node.matrix.premultiply(rotation);
          moved = true;
        }
        if (moved) node.matrix.premultiply(modelToParent);
        else node.matrix.copy(rest);
        // Matrix form preserves shear induced by rotation under a scaled parent.
        node.matrixAutoUpdate = moved ? false : autoUpdate;
        node.matrixWorldNeedsUpdate = true;
      }
      scene.updateMatrixWorld(true);
    }

    return {
      motions, groups,
      value(id) { return byId.get(id)?.input; },
      angles(id) {
        const state = byId.get(id);
        return state?.acts.map(act => sample(act.curve, state.input) - act.restAngle) || [];
      },
      set(id, value) {
        const state = byId.get(id);
        if (!state || !Number.isFinite(value)) return [];
        const next = Math.max(state.entry.min, Math.min(state.entry.max, value));
        if (state.input === next) return [];
        state.input = next;
        pose(state.targets);
        return state.entry.items;
      },
      reset() {
        const targets = new Set(), affected = new Set();
        for (const state of byId.values()) {
          if (state.input === 0) continue;
          state.input = 0;
          for (const binding of state.targets) targets.add(binding);
          for (const item of state.entry.items) affected.add(item);
        }
        if (targets.size) pose(targets);
        return items.filter(item => affected.has(item));
      }
    };
  }

  VZ.libraryMechanisms = {create};
})(globalThis);
