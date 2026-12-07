const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const here = __dirname;
const site = path.dirname(here);
const withheldMapAssets = new Set([
  'assets/uch-dere/school86-sat-core.webp',
  'assets/uch-dere/school86-sat-mid.webp',
  'assets/uch-dere/school86-sat-wide.webp',
  'assets/uch-dere/school86-map.json',
  'assets/uch-dere/school86-hero.glb',
  'assets/uch-dere/uch-dere.glb',
  'assets/uch-dere/uch-dere-web.glb',
  'assets/photos/field-preview.webp'
]);

function prepare(html, { desktop = false } = {}) {
  const web = path.join(site, 'release', desktop ? 'public-web' : 'web');
  if (/<script id="field-school86-sat-|World_Imagery\/MapServer\/tile/i.test(html)) {
    throw Error('Публичному пакету нужна схема полигона. Соберите HTML из этой ветки.');
  }
  for (const relative of withheldMapAssets) {
    if (fs.existsSync(path.join(web, relative))) {
      throw Error('В папке сборки остался прежний ресурс карты: ' + relative);
    }
  }
  fs.mkdirSync(web, { recursive: true });
  const sourceHash = crypto.createHash('sha256').update(html).digest('hex');
  if(process.env.VZLET_EXPECT_SHA && sourceHash!==process.env.VZLET_EXPECT_SHA.toLowerCase())
    throw Error('SHA-256 входного HTML не соответствует зафиксированному выпуску.');
  // The portable single-file HTML keeps the embedded scene for file:// use.
  // The web and Tauri package carries the same scene as lazily loaded files, so
  // the opening document does not parse and retain tens of megabytes of base64.
  const fieldAssets = {
    ...require('./runtime-assets.cjs'),
    'field-sky': 'assets/field/kloofendal-sky.hdr'
  };
  for (const [id, relative] of Object.entries(fieldAssets)) {
    if (!fs.existsSync(path.join(site, relative))) throw Error('Отсутствует ресурс сцены: ' + relative);
    const embedded = new RegExp('<script id="' + id + '"[^>]*>[\\s\\S]*?<\\/script>');
    if (!embedded.test(html)) throw Error('Нет встраиваемого ресурса сцены: ' + id);
    html = html.replace(embedded, () => '<script id="' + id + '" type="application/octet-stream" data-src="' + relative + '"></script>');
  }
  // The FlightGear source ZIP is a downloadable license bundle, never needed to
  // render the museum. Keep it inside the portable HTML, but serve it as a local
  // on-demand file in web/Tauri instead of shipping 5 MB of base64 on startup.
  const museumZip = 'assets/models/c172p/source-gpl2.zip';
  if (!fs.existsSync(path.join(site, museumZip))) throw Error('Отсутствует архив исходников музея');
  const museumStart = html.indexOf('root.VZ.museumData=');
  const sourceKey = '"sources":"';
  const sourceStart = html.indexOf(sourceKey, museumStart);
  const payloadStart = sourceStart + sourceKey.length;
  const payloadEnd = html.indexOf('"', payloadStart);
  if (museumStart < 0 || sourceStart < 0 || payloadEnd - payloadStart < 100000)
    throw Error('Не найден архив исходников внутри HTML');
  html = html.slice(0, payloadStart) + html.slice(payloadEnd);
  const catalogueManifest = 'catalog-github/hangar.json';
  const installedCatalogue = fs.existsSync(path.join(web,catalogueManifest));
  if (installedCatalogue) html = html.replace('id="library-installed" type="button" hidden','id="library-installed" type="button"');
  if (!html.includes('vzlet-platform-packets-v1')) {
    html = html.replace('</body>', () => '<script>\n' + fs.readFileSync(path.join(site, 'src', 'app-platform.js'), 'utf8') + '\n</script></body>');
  }
  html = html.replace('</head>', '<meta name="vzlet-source-sha256" content="'+sourceHash+'"><link rel="manifest" href="manifest.webmanifest"><meta name="theme-color" content="#18232b"></head>');
  fs.writeFileSync(path.join(web, 'index.html'), html);
  const resources = ['index.html','manifest.webmanifest','icon-192.png','icon-512.png'];
  // The precise CAD engine must be ready after the first PWA install, even if a
  // learner has not opened the advanced editor before losing connectivity.
  for (const asset of resources.slice(1)) fs.copyFileSync(path.join(here, asset), path.join(web, asset));
  // Carry local lesson packs, figures and clips referenced from the actual build.
  const assetSource = path.join(site,'assets');
  // These resources remain embedded only in the portable single-file source.
  const embeddedFieldAssets = new Set([
    'assets/uch-dere/uch-dere.glb',
    'assets/uch-dere/heightfield.json',
    'assets/vendor/uch-dere-three.js'
  ]);
  function copyAssets(folder) {
    for (const entry of fs.readdirSync(folder,{withFileTypes:true})) {
      const source = path.join(folder,entry.name);
      if (entry.isDirectory()) {copyAssets(source);continue;}
      if (!entry.isFile()) continue;
      const relative = path.relative(site,source).split(path.sep).join('/');
      if (withheldMapAssets.has(relative.toLowerCase())) continue;
      const destination = path.join(web,relative);
      if (embeddedFieldAssets.has(relative)) {
        fs.rmSync(destination, { force: true });
        continue;
      }
      fs.mkdirSync(path.dirname(destination),{recursive:true}); fs.copyFileSync(source,destination);resources.push(relative);
    }
  }
  if (fs.existsSync(assetSource)) copyAssets(assetSource);
  // Remove the retired generated display model from previously prepared packages.
  fs.rmSync(path.join(web, 'assets/models/pbr/cessna-172-skyhawk.glb'), { force: true });
  const onDemand = [];
  if (installedCatalogue) {
    resources.push(catalogueManifest);
    const collection = JSON.parse(fs.readFileSync(path.join(web,catalogueManifest),'utf8'));
    for (const item of collection.aircraft) {
      for (const file of [item.model,item.licenseFile,item.sourceArchive?.path]) {
        if (typeof file !== 'string' || file.split('/').some(part => !part || part==='.' || part==='..' || /[\\:?#%]/.test(part))) continue;
        const candidate = 'catalog-github/' + file;
        if (fs.existsSync(path.join(web,candidate))) onDemand.push(candidate);
      }
    }
  }
  const digest = crypto.createHash('sha256');
  for (const file of resources.sort()) digest.update(file).update('\0').update(fs.readFileSync(path.join(web,file)));
  const template = fs.readFileSync(path.join(here,'sw.js'),'utf8')
    .replace('__MEDIA_RANGE_HELPER__', () => fs.readFileSync(path.join(here,'media-range.js'),'utf8'));
  digest.update(template);
  const hash=digest.digest('hex').slice(0,24);
  const precache = resources;
  fs.writeFileSync(path.join(web,'sw.js'),template.replace('__RELEASE_HASH__',hash)
    .replace('__OFFLINE_ASSETS__',JSON.stringify(precache))
    .replace('__ON_DEMAND_ASSETS__',JSON.stringify(onDemand)));
  console.log('Offline package '+hash+' · '+resources.length+' assets · '+web);
}

module.exports = prepare;
if (require.main === module) {
  prepare(fs.readFileSync(process.env.VZLET_SOURCE_HTML || path.join(site, 'index.html'), 'utf8'));
}
