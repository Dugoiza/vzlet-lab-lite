/* OpenVSP 3.57 wing exchange. Distances are in metres. */
(function (root) {
  "use strict";
  const V = root.VZ;
  const degrees = 180 / Math.PI;

  function wingScript(model, w, name, scale) {
    if(w.spanSections)throw Error("Экспорт OpenVSP поддерживает одну прямую секцию на консоль. Для полной геометрии используйте OBJ.");
    if (w.planform) throw Error("Для переноса нужен трапециевидный контур. Произвольный контур сохраните в DXF.");
    const half = w.span / 2;
    const span = half * scale / Math.cos(w.dihedral);
    const shift = half * Math.tan(w.sweep);
    const sweep = Math.atan2(shift, span) * degrees;
    const rootAngle = w.incidence * degrees;
    const tipAngle = rootAngle + (w.twist || 0) * degrees;
    const x = model.fuselage.wingStation + w.xOffset;
    if (![span, sweep, shift, tipAngle, x].every(Number.isFinite) || span < 1e-10 || span > 1e6 ||
        Math.max(Math.abs(x), Math.abs(w.mountZ)) > 1e12 ||
        Math.abs(w.sweep) >= Math.PI / 2 || Math.abs(w.dihedral) >= Math.PI / 2 ||
        Math.abs(sweep) > 89 || Math.max(Math.abs(rootAngle), Math.abs(tipAngle)) > 180 ||
        Math.max(w.rootChord, w.tipChord) > 1e6 || w.tipChord / w.rootChord > 1000)
      throw Error("Размеры или углы крыла выходят за диапазон OpenVSP.");
    const lines = ['    {', '        string w = AddGeom("WING");',
      '        SetGeomName(w, "' + name + ' (metres)");',
      '        SetDriverGroup(w, 1, SPAN_WSECT_DRIVER, ROOTC_WSECT_DRIVER, TIPC_WSECT_DRIVER);'];
    function parm(field, group, value) {
      lines.push('        SetParmVal(w, "' + field + '", "' + group + '", ' + value + ');');
    }
    parm("X_Rel_Location", "XForm", x);
    parm("Z_Rel_Location", "XForm", w.mountZ);
    parm("RotateAirfoilMatchDideralFlag", "WingGeom", 0);
    parm("TwistAllInXZPlaneFlag", "WingGeom", 1);
    parm("RelativeTwistFlag", "WingGeom", 0);
    parm("Span", "XSec_1", span);
    parm("Root_Chord", "XSec_1", w.rootChord);
    parm("Tip_Chord", "XSec_1", w.tipChord);
    parm("Sweep_Location", "XSec_1", 0);
    parm("Sweep", "XSec_1", sweep);
    parm("Dihedral", "XSec_1", w.dihedral * degrees);
    parm("Twist", "XSec_0", rootAngle);
    parm("Twist", "XSec_1", tipAngle);
    lines.push('        Update();', '        array<vec3d> upper, lower;');
    // Cosine spacing resolves the leading edge with the same profile used in 3D.
    for (let i = 0; i <= 64; i++) {
      const u = (1 - Math.cos(Math.PI * i / 64)) / 2;
      const p = V.render3d.airfoilSection(w.airfoil, u);
      lines.push('        upper.insertLast(vec3d(' + u + ', ' + p.upper + ', 0));',
        '        lower.insertLast(vec3d(' + u + ', ' + p.lower + ', 0));');
    }
    lines.push('        string surface = GetXSecSurf(w, 0);',
      '        for (int i = 0; i < 2; i++) {',
      '            ChangeXSecShape(surface, i, XS_FILE_AIRFOIL);',
      '            SetAirfoilPnts(GetXSec(surface, i), upper, lower);',
      '        }', '        Update();', '    }');
    return lines.join("\n");
  }

  function buildScript(raw) {
    const model = V.core.readModel(raw);
    const w = model.wing, u = model.upperWing;
    const surfaces = [];
    if (w.leftInstalled || w.rightInstalled) {
      if (!w.leftInstalled || !w.rightInstalled || w.leftSpanScale !== w.rightSpanScale || w.leftSpanScale <= 0)
        throw Error("Для переноса нужны обе консоли крыла с одинаковым положительным размахом.");
      surfaces.push(wingScript(model, w, "Lower wing", w.leftSpanScale));
    }
    if (u.installed) surfaces.push(wingScript(model, u, "Upper wing", 1));
    if (!surfaces.length) throw Error("Установите крыло для экспорта.");
    return [
      '// VZLET LAB | symmetric wings only | metre coordinates',
      '// Run in a fresh working directory: vspscript -script vzlet-wings.vspscript',
      'void main() {',
      '    if (FindGeoms().length() > 0) { Print("Open an empty project first."); return; }',
      '    string dest = "vzlet-wings.vsp3";', '    file existing;',
      '    if (existing.open(dest, "r") >= 0) { existing.close(); Print("Output already exists. Choose an empty working directory."); return; }',
      '    string vehicle = FindContainer("Vehicle", 0);',
      ...["Measure", "STEPSettings", "IGESSettings", "DXFSettings", "SVGSettings"].map(group =>
        '    SetParmVal(vehicle, "LenUnit", "' + group + '", LEN_M);'),
      ...surfaces, '    if (GetNumTotalErrors() > 0) { Print("OpenVSP reported an error. File not written."); return; }',
      '    WriteVSPFile(dest, SET_ALL);', '}', ''
    ].join("\n");
  }

  function wire() {
    const button = document.getElementById("dr-export-openvsp");
    const status = document.getElementById("dr-openvsp-status");
    if (!button || !status) return;
    button.onclick = () => {
      try {
        const script = buildScript(V.ui.State.model);
        const url = URL.createObjectURL(new Blob([script], {type: "text/plain"}));
        const link = document.createElement("a");
        link.href = url;
        link.download = "vzlet-wings.vspscript";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        status.textContent = "Скрипт крыльев подготовлен для OpenVSP.";
      } catch (error) {
        status.textContent = error.message;
      }
    };
  }

  V.openVspExchange = {buildScript, wire};
})(globalThis);
