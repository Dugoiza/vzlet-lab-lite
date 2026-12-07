(function (root) {
  "use strict";
  const VZ = root.VZ = root.VZ || {};
  const weldMm = 0.00001;
  const encoder = new TextEncoder();

  function prepare(mesh) {
    const raw = mesh?.vertices, indices = mesh?.triangles;
    if (!raw?.length || raw.length % 3 || !indices?.length || indices.length % 3)
      throw new Error("Для печати нужна треугольная сетка.");
    const vertices = [], triangles = [], normals = [], lookup = [], buckets = new Map();
    for (let i = 0; i < raw.length; i += 3) {
      const p = [raw[i], raw[i + 1], raw[i + 2]];
      if (!p.every(Number.isFinite)) throw new Error("Координата вершины не является числом.");
      const mm = p.map(v => Math.fround(v * 1000));
      const cell = mm.map(v => Math.floor(v / weldMm));
      if (!cell.every(Number.isSafeInteger)) throw new Error("Координаты выходят за диапазон экспорта.");
      let id;
      for (let dx = -1; dx <= 1 && id === undefined; dx++)
        for (let dy = -1; dy <= 1 && id === undefined; dy++)
          for (let dz = -1; dz <= 1 && id === undefined; dz++) {
            const key = [cell[0] + dx, cell[1] + dy, cell[2] + dz].join(",");
            id = buckets.get(key)?.find(j => Math.hypot(mm[0] - vertices[j][0],
              mm[1] - vertices[j][1], mm[2] - vertices[j][2]) <= weldMm);
          }
      if (id === undefined) {
        id = vertices.length;
        vertices.push(mm);
        const key = cell.join(",");
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(id);
      }
      lookup.push(id);
    }
    const edges = new Map(), faces = new Set();
    let sixVolume = 0;
    const origin = vertices[lookup[indices[0]]];
    for (let i = 0; i < indices.length; i += 3) {
      const face = [indices[i], indices[i + 1], indices[i + 2]].map(index => {
        if (!Number.isInteger(index) || index < 0 || index >= lookup.length)
          throw new Error("Треугольник ссылается на отсутствующую вершину.");
        return lookup[index];
      });
      const [a, b, c] = face.map(index => vertices[index]);
      const ab = b.map((v, k) => v - a[k]), ac = c.map((v, k) => v - a[k]);
      const cross = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2],
        ab[0] * ac[1] - ab[1] * ac[0]];
      const area2 = Math.hypot(...cross);
      if (area2 <= weldMm * Math.max(Math.hypot(...ab), Math.hypot(...ac), Math.hypot(...b.map((v,k) => v - c[k]))))
        throw new Error("В сетке есть вырожденный треугольник.");
      const signature = face.slice().sort((x, y) => x - y).join(",");
      if (faces.has(signature)) throw new Error("В сетке повторяется треугольник.");
      faces.add(signature);
      for (let j = 0; j < 3; j++) {
        const from = face[j], to = face[(j + 1) % 3];
        const key = Math.min(from, to) + "," + Math.max(from, to);
        const edge = edges.get(key) || {count: 0, winding: 0};
        edge.count++;
        edge.winding += from < to ? 1 : -1;
        edges.set(key, edge);
      }
      sixVolume += cross.reduce((sum, v, k) => sum + v * (a[k] - origin[k]), 0);
      triangles.push(face);
      normals.push(cross.map(v => v / area2));
    }
    for (const edge of edges.values()) {
      if (edge.count === 1) throw new Error("В сетке открытая граница.");
      if (edge.count > 2) throw new Error("К одному ребру примыкает больше двух граней.");
      if (edge.winding) throw new Error("Смежные треугольники имеют несогласованный обход ребра.");
    }
    if (!(sixVolume > 0)) throw new Error("Объём сетки нулевой или поверхность обращена внутрь.");
    return {vertices, triangles, normals};
  }

  function toSTL(mesh) {
    const {vertices, triangles, normals} = prepare(mesh);
    const bytes = new Uint8Array(84 + triangles.length * 50);
    const view = new DataView(bytes.buffer);
    bytes.set(encoder.encode("VZLET LAB; coordinates in millimeters"));
    view.setUint32(80, triangles.length, true);
    triangles.forEach((face, i) => {
      let offset = 84 + i * 50;
      for (const point of [normals[i], ...face.map(j => vertices[j])]) {
        for (const value of point) {
          view.setFloat32(offset, value, true);
          offset += 4;
        }
      }
    });
    return bytes;
  }

  function crc32(bytes) {
    let crc = -1;
    for (const byte of bytes) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return (crc ^ -1) >>> 0;
  }

  function zipStore(files) {
    const entries = files.map(([name, text]) => {
      const content = typeof text === "string" ? encoder.encode(text) : text;
      return {name: encoder.encode(name), content, crc: crc32(content)};
    });
    const centralStart = entries.reduce((n, e) => n + 30 + e.name.length + e.content.length, 0);
    const centralSize = entries.reduce((n, e) => n + 46 + e.name.length, 0);
    if (centralStart + centralSize + 22 > 0xffffffff) throw new Error("Деталь слишком велика для ZIP.");
    const bytes = new Uint8Array(centralStart + centralSize + 22);
    const view = new DataView(bytes.buffer);
    const u16 = (at, value) => view.setUint16(at, value, true);
    const u32 = (at, value) => view.setUint32(at, value, true);
    let local = 0, central = centralStart;
    for (const {name, content, crc} of entries) {
      u32(local, 0x04034b50);
      u16(local + 4, 20);
      u16(local + 12, 0x21);
      u32(local + 14, crc);
      u32(local + 18, content.length);
      u32(local + 22, content.length);
      u16(local + 26, name.length);
      bytes.set(name, local + 30);
      bytes.set(content, local + 30 + name.length);
      u32(central, 0x02014b50);
      u16(central + 4, 20);
      bytes.set(bytes.subarray(local + 4, local + 30), central + 6);
      u32(central + 42, local);
      bytes.set(name, central + 46);
      local += 30 + name.length + content.length;
      central += 46 + name.length;
    }
    u32(central, 0x06054b50);
    u16(central + 8, entries.length);
    u16(central + 10, entries.length);
    u32(central + 12, centralSize);
    u32(central + 16, centralStart);
    return bytes;
  }

  function to3MF(mesh) {
    const {vertices, triangles} = prepare(mesh);
    const points = vertices.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join("");
    const faces = triangles.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join("");
    const model = '<model unit="millimeter" xml:lang="ru-RU" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">' +
      '<resources><object id="1" type="model"><mesh><vertices>' + points + '</vertices><triangles>' +
      faces + '</triangles></mesh></object></resources><build><item objectid="1"/></build></model>';
    const types = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
    const rels = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="model" Target="/3D/3dmodel.model" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
    return zipStore([["[Content_Types].xml", types], ["_rels/.rels", rels], ["3D/3dmodel.model", model]]);
  }

  VZ.zipStore = zipStore;
  VZ.printMesh = {toSTL, to3MF};
})(globalThis);
