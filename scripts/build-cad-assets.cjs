// RepliCAD is an optional advanced CAD engine. Keep its JS/WASM outside the
// inline index.html so regular lessons and low-power devices do not load it.
const fs=require('node:fs');
const path=require('node:path');
const esbuild=require('esbuild');
const site=path.resolve(__dirname,'..');
const vendor=path.join(site,'assets','vendor');
const licenses=path.join(vendor,'licenses');
fs.mkdirSync(licenses,{recursive:true});
esbuild.buildSync({entryPoints:[path.join(site,'src','app-cad-worker.mjs')],
  outfile:path.join(vendor,'replicad-cad-worker.js'),bundle:true,minify:true,
  format:'esm',platform:'browser',target:'es2022',external:['node:module']});
const packages=[
  ['replicad','replicad-MIT.txt'],
  ['replicad-opencascadejs','replicad-opencascadejs-LGPL-2.1.txt'],
  ['replicad-threejs-helper','replicad-threejs-helper-MIT.txt']
];
for(const [pkg,dest] of packages){
  const dir=path.join(site,'node_modules',pkg);
  fs.copyFileSync(path.join(dir,'LICENSE'),path.join(licenses,dest));
}
const occt=path.join(site,'node_modules','replicad-opencascadejs');
fs.copyFileSync(path.join(occt,'dist','replicad_single.wasm'),path.join(vendor,'replicad_single.wasm'));
console.log('optional CAD worker + WASM + license notices ready');
