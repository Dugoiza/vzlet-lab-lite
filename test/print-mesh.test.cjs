const assert = require("node:assert/strict");
const {test} = require("node:test");
const {loadModules} = require("./load.cjs");
const {printMesh} = loadModules(["app-print-mesh"]).VZ;

function bracket() {
  const outer = [[0,0], [40,0], [40,24], [0,24]];
  const hole = [[12,8], [28,8], [28,16], [12,16]];
  const vertices = [0, 4].flatMap(z => [...outer, ...hole].flatMap(([x,y]) => [x/1000,y/1000,z/1000]));
  const triangles = [];
  const quad = (a,b,c,d) => triangles.push(a,b,c,a,c,d);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad(i, i+4, j+4, j);
    quad(i+8, j+8, j+12, i+12);
    quad(i, j, j+8, i+8);
    quad(i+4, i+12, j+12, j+4);
  }
  return {vertices, triangles};
}

function localZipParts(bytes) {
  const file = Buffer.from(bytes), parts = {};
  let at = 0;
  while (file.readUInt32LE(at) === 0x04034b50) {
    const size = file.readUInt32LE(at+18), nameLen = file.readUInt16LE(at+26);
    const start = at+30+nameLen+file.readUInt16LE(at+28);
    parts[file.subarray(at+30, at+30+nameLen).toString()] = file.subarray(start, start+size).toString();
    at = start+size;
  }
  assert.equal(file.readUInt32LE(at), 0x02014b50);
  assert.equal(file.readUInt32LE(file.length-22), 0x06054b50);
  return parts;
}

test("millimetre STL and 3MF preserve a 40 × 24 × 4 mm bracket with a through hole", () => {
  const mesh = bracket();
  const stl = Buffer.from(printMesh.toSTL(mesh));
  assert.equal(stl.readUInt32LE(80), 32);
  assert.equal(stl.length, 84+50*32);
  const xyz = [[], [], []];
  for (let off = 84; off < stl.length; off += 50) {
    const normal = [0,1,2].map(k => stl.readFloatLE(off+4*k));
    assert.equal(Math.hypot(...normal), 1);
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3; k++) xyz[k].push(stl.readFloatLE(off+12+12*j+4*k));
  }
  assert.deepEqual(xyz.map(v => Math.max(...v)-Math.min(...v)), [40,24,4]);
  const files = localZipParts(printMesh.to3MF(mesh));
  assert.match(files["_rels/.rels"], /Target="\/3D\/3dmodel.model"/);
  assert.match(files["[Content_Types].xml"], /3dmanufacturing-3dmodel\+xml/);
  const model = files["3D/3dmodel.model"];
  assert.match(model, /unit="millimeter"/);
  assert.equal((model.match(/<vertex /g)||[]).length, 16);
  assert.equal((model.match(/<triangle /g)||[]).length, 32);
  assert.match(model, /<item objectid="1"/);
});

test("welds coincident per-face vertices across cell boundaries", () => {
  const mesh = bracket();
  const split = {vertices: [], triangles: []};
  mesh.triangles.forEach((idx, i) => {
    split.vertices.push(mesh.vertices[idx*3]+(i%2 ? 2e-9 : -2e-9),
      mesh.vertices[idx*3+1], mesh.vertices[idx*3+2]);
    split.triangles.push(i);
  });
  const model = localZipParts(printMesh.to3MF(split))["3D/3dmodel.model"];
  assert.equal((model.match(/<vertex /g)||[]).length, 16);
});

test("blocks open, reversed, repeated, degenerate and invalid triangles in either format", () => {
  for (const write of Object.values(printMesh)) {
    const mesh = bracket();
    const faces = mesh.triangles;
    const withFaces = triangles => () => write({...mesh, triangles});
    assert.throws(withFaces(faces.slice(3)), /открытая граница/);
    assert.throws(withFaces([faces[1],faces[0],...faces.slice(2)]), /несогласованный/);
    assert.throws(withFaces([...faces,...faces.slice(0,3)]), /повторяется/);
    assert.throws(withFaces([0,0,0,...faces]), /вырожденный/);
    assert.throws(withFaces([0,1,20,...faces]), /отсутствующую/);
    assert.throws(() => write({...mesh, vertices: [NaN,...mesh.vertices.slice(1)]}), /Координата/);
    assert.throws(withFaces(faces.slice().reverse()), /внутрь/);
  }
});
