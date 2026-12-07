(function (root) {
  "use strict";
  const VZ = root.VZ, {U} = VZ.core;

  function unavailable(model) {
    const w = model.wing;
    if(w.spanSections)return "Этот экспорт DesignRC поддерживает одну прямую консоль. Изогнутое крыло можно выгрузить как OBJ.";
    if (model.upperWing?.installed) return "Проект DesignRC поддерживает одно крыло. Для биплана используйте шаблон крыльев.";
    if (w.planform) return "Для рисованного контура используйте шаблон крыла. В DesignRC можно передать параметрическую трапецию.";
    if (!w.leftInstalled || !w.rightInstalled || w.leftSpanScale !== w.rightSpanScale || !(w.rightSpanScale > 0))
      return "Для DesignRC установите обе консоли и задайте им одинаковый полуразмах.";
    if (Math.abs(U.deg(w.dihedral) * 2) > 45 || Math.abs(U.deg(w.twist || 0)) > 45)
      return "Угол между консолями или крутка выходит за диапазон DesignRC (±45°).";
    return "";
  }

  function files(model) {
    const reason = unavailable(model);
    if (reason) throw Error(reason);
    const w = model.wing, halfSpanM = w.span / 2;
    const profileName = "vzlet-" + w.airfoil + ".dat";
    const panel = {
      panelSpan: U.mm(halfSpanM * w.rightSpanScale / Math.cos(w.dihedral)),
      rootChord: U.mm(w.rootChord), tipChord: U.mm(w.tipChord),
      sweep: U.mm(halfSpanM * Math.tan(w.sweep)), dihedral: 2 * U.deg(w.dihedral),
      twist: -U.deg(w.twist || 0),
      rootAirfoilPath: profileName, tipAirfoilPath: profileName,
      spars: []
    };
    const profile = ["VZLET " + w.airfoil];
    // Selig DAT travels from the upper trailing edge around the nose and back.
    for (let i = -48; i <= 48; i++) {
      const x = (1 - Math.cos(i * Math.PI / 48)) / 2;
      const section = VZ.render3d.airfoilSection(w.airfoil, x);
      profile.push(x.toFixed(9) + " " + (i <= 0 ? section.upper : section.lower).toFixed(9));
    }
    return {
      project: {format: "DesignRC", version: 1, globalUnit: 0, panels: [panel]},
      profileName, profileText: profile.join("\n") + "\n"
    };
  }

  VZ.designrc = {unavailable, files};
})(globalThis);
