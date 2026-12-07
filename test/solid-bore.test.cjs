const assert = require('node:assert/strict');
const {before,test} = require('node:test');
const {pathToFileURL} = require('node:url');

const part = {profile:[[-.02,-.015],[.02,-.015],[.02,.015],[-.02,.015]],thicknessM:.01,
  holes:[{x:.003,y:-.002,radiusM:.003}]};
let response;
before(async () => {
  global.self = {location:{href:pathToFileURL(require.resolve('replicad-opencascadejs/wasm')).href},
    postMessage:value => {response=value;}};
  await import('../src/app-cad-worker.mjs');
});
async function request(recipe,kind,extra) {
  response = null;
  await self.onmessage({data:{...recipe,kind,id:17,...extra}});
  assert.equal(response?.id,17);
  return response;
}
async function ok(recipe,kind,extra) {
  const result = await request(recipe,kind,extra);
  assert.equal(result.ok,true,result.error);
  return result;
}
const near = (a,b,tol=1e-10) => assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
async function circles(recipe) {
  return (await ok(recipe,'profile-edges')).edges.map(item=>item.edge).filter(edge=>edge.curveType==='CIRCLE');
}
async function resized(recipe,edge,diameterM,extra) {
  const operations = [...recipe.operations||[],{kind:'bore-resize',edge,diameterM}];
  return request({...recipe,operations},'profile-solid',extra);
}

test('split profile and imported STEP rims resize in both directions with exact annular volume',async () => {
  const base = await ok(part,'profile-solid',{exportStep:true});
  const step = await ok({},'step-import',{stepBytes:new TextEncoder().encode(base.stepText).buffer});
  const imported = {sizeM:step.sizeM,holes:[],brep:{text:step.brepText,mirrored:false}};
  for (const source of [part,imported]) {
    const edges = await circles(source);
    assert.ok(edges.length);
    for (const edge of [edges[0],edges.at(-1)]) {
      const {bore} = await ok(source,'profile-bore-info',{edge});
      near(bore.diameterM,.006); near(bore.depthM,.01);
      near(bore.centerM.x,.003); near(bore.centerM.y,-.002); near(Math.abs(bore.direction.z),1);
      for (const diameter of [.004,.009]) {
        const result = await resized(source,edge,diameter);
        assert.equal(result.ok,true,result.error);
        near(result.volumeM3,base.volumeM3+Math.PI*.01*(.003**2-(diameter/2)**2),1e-13);
      }
    }
  }
});

const xyz = (x,y,z) => ({x,y,z});
const drill = (centerM,direction,radiusM,lengthM) => ({kind:'drill',centerM,direction,radiusM,lengthM});

async function stepRecipe(shape) {
  const bytes = new TextEncoder().encode(await shape.blobSTEP().text());
  const step = await ok({},'step-import',{stepBytes:bytes.buffer});
  return {sizeM:step.sizeM,holes:[],brep:{text:step.brepText,mirrored:false}};
}

test('negative-axis drill and rotated STEP keep physical axis, depth and axis offset',async () => {
  const recipe = {...part,holes:[],operations:[drill(xyz(0,.004,.0005),xyz(-1,0,0),.002,.05)]};
  const base = await ok(recipe,'profile-solid');
  const edge = (await circles(recipe))[0];
  const {bore} = await ok(recipe,'profile-bore-info',{edge});
  near(bore.depthM,.04); near(Math.abs(bore.direction.x),1); near(bore.centerM.y,.004); near(bore.centerM.z,.0005);
  const enlarged = await resized(recipe,edge,.006);
  assert.equal(enlarged.ok,true,enlarged.error);
  near(enlarged.volumeM3,base.volumeM3-Math.PI*.04*(.003**2-.002**2),1e-13);

  const {buildOperatedSolid} = await import('../src/solid-operations.mjs');
  const rotated = buildOperatedSolid(recipe).rotate(34,[0,0,0],[0,1,0]);
  try {
    const imported = await stepRecipe(rotated), rim = (await circles(imported))[0];
    const {bore:tilted} = await ok(imported,'profile-bore-info',{edge:rim});
    near(Math.abs(tilted.direction.z),Math.sin(34*Math.PI/180)); near(tilted.depthM,.04);
    const result = await resized(imported,rim,.003);
    assert.equal(result.ok,true,result.error);
    near(result.volumeM3,base.volumeM3+Math.PI*.04*(.002**2-.0015**2),1e-13);
  } finally {rotated.delete();}
});

test('refuses tangencies, intersecting neighbors, exterior, open, blind, stepped and chamfered rims',async () => {
  const source = {...part,holes:[{x:0,y:0,radiusM:.002},{x:.008,y:0,radiusM:.002}]};
  const rim = (await circles(source)).find(e=>Math.abs(e.witnessM[2].x)<.003);
  for (const diameter of [.012,.013,.03,0,NaN,.004])
    assert.equal((await resized(source,rim,diameter)).ok,false,'diameter '+diameter);
  const positive = await resized(source,rim,.011);
  assert.equal(positive.ok,true,positive.error);
  const single = {...part,holes:[{x:0,y:0,radiusM:.002}]}, one = (await circles(single))[0];
  assert.equal((await resized(single,one,.03)).ok,false,'external tangent');
  const z = xyz(0,0,1), fromTop = drill(xyz(0,0,.004),z,.006,.006);
  const blind = {...part,holes:[],operations:[fromTop]};
  const stepped = {...single,operations:[fromTop]};
  const open = {...single,operations:[{kind:'split',axis:'x',atM:0,keep:'positive'}]};
  const {makeCylinder} = await import('replicad');
  const cylinder = makeCylinder(3,10);
  let exterior;
  try { exterior = await stepRecipe(cylinder); } finally { cylinder.delete(); }
  const drilled = {...part,holes:[],operations:[drill(xyz(0,0,0),z,.003,.02)]};
  const full = (await circles(drilled))[0];
  const chamfered = {...drilled,operations:[...drilled.operations,{kind:'edge-treatment',mode:'chamfer',sizeM:.0005,edge:full}]};
  for (const [label,recipe] of Object.entries({blind,stepped,open,exterior,chamfered})) {
    const rims = await circles(recipe);
    assert.ok(rims.length,label);
    for (const edge of rims)
      assert.equal((await request(recipe,'profile-bore-info',{edge})).ok,false,label+' '+JSON.stringify(edge.witnessM[0]));
  }
});

test('both narrow rims of eccentric counterbores and rectangular pocket floors refuse inspection and resize',async () => {
  const pocket = {kind:'subtract',tool:{sizeM:xyz(.014,.012,.006),centerM:xyz(.001,0,.004)}};
  const counterbore = drill(xyz(.001,0,.004),xyz(0,0,1),.006,.006);
  for (const operation of [counterbore,pocket]) {
    const recipe = {...part,holes:[{x:0,y:0,radiusM:.002}],operations:[operation]};
    const narrow = (await circles(recipe)).filter(edge=>edge.witnessM.every(p=>Math.abs(Math.hypot(p.x,p.y)-.002)<1e-8));
    assert.deepEqual([...new Set(narrow.map(edge=>Math.round(edge.witnessM[0].z*1000)))].sort((a,b)=>a-b),[-5,1]);
    for (const edge of narrow) {
      assert.equal((await request(recipe,'profile-bore-info',{edge})).ok,false,operation.kind+' inspection');
      assert.equal((await resized(recipe,edge,.005)).ok,false,operation.kind+' resize');
    }
  }
});

test('reports lost cap and chordal wall supports while preserving surviving and unrelated anchors',async () => {
  const edge = (await circles(part))[0], up=xyz(0,0,1), inward=xyz(-1,0,0);
  const anchor = (id,radius,z,normal) => ({id,pointM:xyz(.003+radius,-.002,z),normal});
  const {mesh} = await ok(part,'profile-solid');
  let wall;
  for (let i=0;i<mesh.triangles.length;i+=3) {
    const points = mesh.triangles.slice(i,i+3).map(j=>mesh.vertices.slice(3*j,3*j+3));
    if (!points.every(([x,y]) => Math.abs(Math.hypot(x-.003,y+.002)-.003)<1e-8) ||
        points.every(p=>p[2]===points[0][2])) continue;
    const [a,b,c] = points, u=b.map((v,j)=>v-a[j]), v=c.map((n,j)=>n-a[j]);
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    wall = {id:'old wall',pointM:xyz(...a.map((val,j)=>(val+b[j]+c[j])/3)),
      normal:xyz(...n.map(val=>val/Math.hypot(...n)))};
    break;
  }
  assert.ok(wall,'picked a rendered wall triangle');
  const cap = anchor('removed cap',.0035,.005,up);
  const safe = anchor('supported cap',.008,.005,up);
  const result = await resized(part,edge,.009,{faceAnchors:[cap,wall,safe]});
  assert.equal(result.ok,true,result.error);
  assert.deepEqual(result.movedAnchors,[{id:cap.id,pointM:null},{id:wall.id,pointM:null}]);
  const edit = (diameterM,faceAnchors) => ({previousBoreResize:{kind:'bore-resize',edge,diameterM},faceAnchors});
  const newer = anchor('added after growth',.00399,0,inward);
  const repeated = await resized(part,edge,.01,edit(.008,[newer,wall,safe]));
  assert.equal(repeated.ok,true,repeated.error);
  assert.deepEqual(repeated.movedAnchors,[{id:newer.id,pointM:null}]);
  const infill = anchor('added after shrink',.0024,.005,up);
  const regrown = await resized(part,edge,.007,edit(.004,[infill,safe]));
  assert.equal(regrown.ok,true,regrown.error);
  assert.deepEqual(regrown.movedAnchors,[{id:infill.id,pointM:null}]);
  const same = await resized(part,edge,.004,edit(.004,[infill,safe]));
  assert.equal(same.ok,true,same.error);
  assert.deepEqual(same.movedAnchors,[]);
});
