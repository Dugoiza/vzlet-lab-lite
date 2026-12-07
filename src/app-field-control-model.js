(function (root) {
  "use strict";
  const V = root.VZ;

  function make() {
    let model = V.core.defaultModel();
    model.name = "Учебный У-83";
    model.skin.id = "foam";
    Object.assign(model.fuselage, {
      width: .087, height: .095, wingStation: .180, tailStation: .521,
      sections: [
        {t: 0, w: .19, h: .19}, {t: .14, w: .85, h: .80},
        {t: .36, w: 1, h: 1}, {t: .70, w: .51, h: .58}, {t: 1, w: .10, h: .12}
      ]
    });
    Object.assign(model.wing, {
      span: .833, rootChord: .172, tipChord: .089, sweep: V.core.D2R,
      dihedral: 2 * V.core.D2R, mountZ: .0418, airfoil: "cambered"
    });
    Object.assign(model.tail, {
      arm: model.fuselage.tailStation - model.fuselage.wingStation,
      hSpan: .267, hChord: .081, vHeight: .099, vChord: .081, mountZ: .012
    });
    Object.assign(model.prop, {
      installed: true, passportId: "tmotor-at2308-1450-apc86-v1",
      batteryAccounting: V.drivePassports.batteryAccounting
    });

    const mounted = (passport, id, xM) =>
      V.partGeometry.preset(passport, model, id, xM / model.fuselage.length);
    model.parts = [
      mounted("tattu-850-3s-xt30-v1", "battery", .170),
      mounted("skywalker-30a-v2-mini-v1", "esc", .102),
      mounted("flysky-fs-ia6b-v1", "receiver", .310)
    ];
    const channels = {};
    for (const [axis, channel, xM, label] of [
      ["roll", 1, .350, "элеронов"], ["pitch", 2, .398, "руля высоты"], ["yaw", 4, .430, "руля направления"]
    ]) {
      const servo = mounted("hitec-hs55-v1", "servo-" + axis, xM);
      servo.name = "Сервопривод " + label + " · HS-55";
      model.parts.push(servo);
      channels[axis] = {partId: servo.id, channel};
    }
    model.wiring = {
      schema: 1, batteryId: "battery", escId: "esc", receiverId: "receiver",
      throttleChannel: 3, channels, open: []
    };
    for (const axis of V.tailLinkage.axes) {
      model = V.tailLinkage.install(model, axis, {
        servoId: channels[axis].partId, armM: .0105, hornM: .012, travelDeg: 20
      }, () => "rod-" + axis);
    }
    const rodIds = V.ailerons.sides.map(side => "rod-aileron-" + side);
    model = V.ailerons.install(model, {...V.ailerons.defaults, servoId: channels.roll.partId}, () => rodIds.shift());
    return V.core.readModel(model);
  }

  V.fieldControlModel = {make};
})(globalThis);
