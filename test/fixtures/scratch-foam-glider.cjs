module.exports = function scratchFoamGlider(VZ) {
  const model = VZ.studioBlender.createFromTemplate("empty");
  const V = (x = 0, y = 0, z = 0) => ({ x, y, z });
  const box = (id, name, size, position, rotation = V()) => ({
    id, name, size, position, rotation, type: "box", material: "foam", mass: null, color: "#e8dcaa"
  });
  model.name = "Учебный листовой планер";
  model.parts = [
    box("wing-sheet", "Листовое крыло", V(.068, .36, .003), V(.067, 0, .0255)),
    box("fin-sheet", "Листовой киль", V(.028, .022, .003), V(.208, 0, .038), V(Math.PI / 2)),
    box("tail-sheet", "Хвостовая пластина", V(.033, .12, .003), V(.206, 0, .0255)),
    box("spine-sheet", "Продольная пластина", V(.26, .024, .003), V(.110, 0, .012), V(Math.PI / 2))
  ];
  for (const [index, support, point] of [
    [0, "spine-sheet", V(.067, 0, .024)],
    [2, "spine-sheet", V(.206, 0, .024)],
    [1, "tail-sheet", V(.208, 0, .027)]
  ]) {
    model.parts[index] = VZ.partGeometry.joinFace(model.parts[index], model, support, point, V(0, 0, 1));
  }
  return VZ.core.readModel(model);
};
