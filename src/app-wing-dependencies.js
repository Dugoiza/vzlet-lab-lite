(function (root) {
  "use strict";
  const V = root.VZ;
  const axes = ["x", "y", "z"];
  const changed = (a, b) => Math.abs(a - b) > 1e-10;
  const kindOf = part => V.partGeometry.catalog.find(item => item.id === part.catalogId)?.kind;
  const isWingMount = mount => mount?.surface === "wingL" || mount?.surface === "wingR";
  const sameMount = (a, b) => a.surface === b.surface && a.station === b.station && a.chord === b.chord &&
    axes.every(axis => a.offset[axis] === b.offset[axis]);

  function section(model, mount) {
    const front = V.partGeometry.mountPoint(model, {...mount, chord: 0});
    const back = V.partGeometry.mountPoint(model, {...mount, chord: 1});
    if (!front || !back) return null;
    const g=V.core.wingGeometry(model),side=mount.surface === "wingL" ? "left" : "right",panel=g[side];
    const span=V.core.spanSection(model.wing,g,side,mount.station);
    return {chordM: span?.chord??Math.max(0, back.x - front.x), reachM: panel.reach, airfoil: model.wing.airfoil,
      pitchRad:span?.pitch??((model.wing.incidence || 0) + mount.station * (model.wing.twist || 0))};
  }

  function capture(part, model) {
    if (isWingMount(part.mount) && ["rib", "spar", "aileron"].includes(kindOf(part)))
      return section(model, part.mount) || undefined;
  }

  function resize(part, xFactor, yFactor) {
    if (!changed(xFactor, 1) && !changed(yFactor, 1)) return part;
    const scale = p => ({...p, x: p.x * xFactor, y: p.y * yFactor});
    return {...part, size: scale(part.size), ...(part.attachPoints && {
      attachPoints: part.attachPoints.map(p => ({...p, position: scale(p.position)}))
    })};
  }

  function fit(part, kind, from, to) {
    if (kind === "spar") return resize(part, 1, to.reachM / from.reachM);
    if (kind === "aileron") {
      const flapChordM = chordM => Math.max(.008, chordM * .24);
      return resize(part, flapChordM(to.chordM) / flapChordM(from.chordM), to.reachM / from.reachM);
    }
    if (!(from.chordM > 0 && to.chordM > 0)) throw Error("Нервюре требуется ненулевая местная хорда.");
    const oldProfile = V.partGeometry.profileShape(from.airfoil);
    const newProfile = V.partGeometry.profileShape(to.airfoil);
    const heightM = (profile, chordM) => Math.max(.001, profile.thickness * chordM);
    const next = resize(part, to.chordM / from.chordM,
      heightM(newProfile, to.chordM) / heightM(oldProfile, from.chordM));
    if (from.airfoil === to.airfoil || part.sketch.length !== oldProfile.sketch.length)
      return next;
    const sketch = part.sketch.map((point, i) => ({
      x: point.x, y: newProfile.sketch[i].y + (point.y - oldProfile.sketch[i].y)
    }));
    return sketch.some((p, i) => changed(p.y, part.sketch[i].y)) ? {...next, sketch} : next;
  }

  async function rebuild(previous, candidate, signal) {
    signal?.throwIfAborted();
    const parts = [];
    const previousParts = new Map((previous.parts || []).map(part => [part.id, part]));
    for (const part of candidate.parts || []) {
      const mount = part.mount;
      const kind = kindOf(part);
      if (!isWingMount(mount) || !["rib", "spar", "aileron"].includes(kind)) {
        parts.push(part);
        continue;
      }
      const conflict = previousParts.get(part.id)?.supportConflict;
      const saved = conflict?.wingFrame && sameMount(conflict.mount, mount) ? conflict.wingFrame : null;
      const from = saved || section(previous, mount), to = section(candidate, mount);
      if (!from || !to) {
        parts.push(part);
        continue;
      }
      try {
        let next = fit(part, kind, from, to);
        if (part.cad?.kind === "airfoil-rib" && (next !== part || saved && !V.partGeometry.activeCad(part))) {
          const {holeRadiusM} = part.cad;
          next = {...next};
          delete next.cad;
          const exact = await V.cadBridge.rib(next, holeRadiusM, signal, {preserve: true});
          signal?.throwIfAborted();
          next.cad = exact.cad;
        }
        let pitchDeltaRad=to.pitchRad-from.pitchRad;
        if(kind==="rib"&&candidate.wing.spanSections&&!previous.wing.spanSections){
          const [chord]=V.partGeometry.orientedBox(part).basis;
          pitchDeltaRad=to.pitchRad-Math.atan2(-chord[2],Math.hypot(chord[0],chord[1]));
        }
        if (changed(pitchDeltaRad, 0))
          if(kind!=="spar"||!candidate.wing.spanSections)
            next = {...next, rotation: V.partGeometry.pitchRotation(next.rotation, pitchDeltaRad)};
        if(kind==="spar")next=V.partGeometry.reshapeSpar(next,candidate);
        const resolved = V.partGeometry.resolvedPart(next, candidate);
        if (axes.some(axis => changed(next.position[axis], resolved.position[axis]))) next = resolved;
        if (next !== part) V.partGeometry.validate([next]);
        parts.push(next);
      } catch (error) {
        signal?.throwIfAborted();
        throw Error(part.name + " — " + error.message, {cause: error});
      }
    }
    return parts.some((p, i) => p !== candidate.parts[i]) ? {...candidate, parts} : candidate;
  }

  V.wingDependencies = {capture, rebuild};
})(globalThis);
