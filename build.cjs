const fs = require("fs");
const path = require("path");
const runtimeAssets = require("./platform/runtime-assets.cjs");

const SITE = __dirname;
const desktopStage = process.argv.includes("--desktop-stage");
const liteArchive = fs.existsSync(path.join(SITE, "SOURCE-REVIEW-MANIFEST.json"));
if (liteArchive && (desktopStage || process.argv.includes("--full"))) {
  throw Error("Полный профиль собирается из отдельного полного комплекта. Для Windows Lite используйте node platform/prepare-desktop-source.cjs.");
}
const sourceOnly = process.argv.includes("--public-source") || liteArchive;
const engineArg = process.argv.find(value => value.startsWith("--local-engines="));
if (engineArg && (!sourceOnly || !engineArg.slice("--local-engines=".length))) {
  throw Error("Укажите --local-engines=КАТАЛОГ для исходной сборки.");
}
if (sourceOnly && desktopStage) throw Error("Исходная сборка запускается в браузере. Для Windows нужен полный комплект.");
const profile = sourceOnly ? require("./platform/source-profile.cjs") : null;
const engines = profile?.selectEngines(engineArg?.slice("--local-engines=".length));
const OUT = sourceOnly ? profile.outputDirectory(SITE, !!engineArg) : path.join(SITE, "index.html");

function findFontsDir() {
  const rel = path.join("node_modules", "@fontsource-variable");
  let dir = SITE;
  for (let i = 0; i < 8; i++) {
    const candidate = path.join(dir, rel);
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

const FONTS = findFontsDir();

// Плейсхолдер в шаблоне → пакет и файл шрифта.
const FONT_FILES = {
  INTER_CYR: ["inter", "inter-cyrillic-wght-normal.woff2"],
  INTER_LAT: ["inter", "inter-latin-wght-normal.woff2"],
  MONO_CYR: ["jetbrains-mono", "jetbrains-mono-cyrillic-wght-normal.woff2"],
  MONO_LAT: ["jetbrains-mono", "jetbrains-mono-latin-wght-normal.woff2"],
};

// Резервные копии тех же шрифтов лежат в репозитории: assets/fonts/*.woff2.
// Без них пересборка на машине без node_modules молча теряла кириллицу
// (файл худел с 408 до 243 КБ, шрифты подменялись системными).
const LOCAL_FONT_DIR = path.join(SITE, "assets", "fonts");
const LOCAL_FONTS = {
  INTER_CYR: "inter-cyrillic.woff2",
  INTER_LAT: "inter-latin.woff2",
  MONO_CYR: "mono-cyrillic.woff2",
  MONO_LAT: "mono-latin.woff2",
};

const b64 = (p) => fs.readFileSync(p).toString("base64");

let html = fs.readFileSync(path.join(SITE, "src/app-shell.html"), "utf8");

// Порядок важен: core → physics → render3d → ui → экраны.
// Новые модули подключаются в конец своего слоя, а не куда попало.
if (sourceOnly) {
  const available = Object.entries({ "Точный CAD": engines.enabled.cad, WebVSP: engines.enabled.webvsp, JSBSim: engines.enabled.jsbsim });
  const status = '<p class="home-context">Исходная сборка</p><p>Доступны конструктор, чертежи, сборка и текстовые уроки.</p>' +
    '<p>Сечения крыльев вычисляются из учебных формул. Каталог реальных профилей, фотографии, видео и 3D-полигон доступны в полном комплекте.</p>' +
    '<ul>' + available.map(([name, ready]) => '<li>' + name + ' · ' + (ready ? 'локальный комплект готов' : 'требуется комплект файлов') + '</li>').join("") +
    '</ul><p><a href="THIRD_PARTY_NOTICES.md">Источники и уведомления</a></p>';
  html = html.replace(/<figure class="home-photo">[\s\S]*?@@HOME_PHOTO@@[\s\S]*?<\/figure>/,
    () => '<aside class="source-preview-status" aria-label="Доступность функций">' + status + '</aside>');
  html = html.replace(/<img\b[^>]*\bsrc="assets\/photos\/[^"]+"[^>]*>/gi, "");
  html = html.replace("<body", '<body data-source-preview="true"');
  html = html.replace(/(<button\b[^>]*\bdata-flow-scope="profile-polar")(?=\s|>)/, "$1 disabled data-requires-full");
  html = html.replace('<option value="profile-polar"', '<option value="profile-polar" disabled data-requires-full');
  html = html.replace("</head>", '<style>.source-preview-status{color:var(--text,#101e30);background:var(--panel,#f6f8fa);padding:1rem;border:1px solid var(--rule,#aebdc7);border-radius:12px}.source-preview-status ul{padding-left:1.2rem}</style></head>');
} else {
  html = html.replace("@@HOME_PHOTO@@", "data:image/webp;base64," + b64(path.join(SITE, "assets/photos/pik-20.webp")));
}
const lucideDirectory = path.join(SITE, "src/vendor/lucide");
const lucideAssets = JSON.parse(fs.readFileSync(path.join(lucideDirectory, "icons.json"), "utf8"));
const lucidePrelude = "globalThis.VZ = globalThis.VZ || {};\n" +
  "globalThis.VZ.lucideAssets = Object.freeze(" + JSON.stringify(lucideAssets) + ");\n";

const eskdDirectory = path.join(SITE, "src/vendor/drawing-font");
const eskdBinary = fs.readFileSync(path.join(eskdDirectory, "GOST2.304-81TypeA-Regular.ttf"));
if (sourceOnly && require("node:crypto").createHash("sha256").update(eskdBinary).digest("hex") !==
    "8cfa1e84e0c51ecbb4b8b4074c419110dc8c0c27bdc11cbee222f2eecfe2eea5") {
  throw Error("Шрифт чертежа не совпадает с закреплённым оригиналом Metrolog 0.7.6.");
}
const eskdFont = {
  data: eskdBinary.toString("base64"),
  notice: fs.readFileSync(path.join(eskdDirectory, "OFL.txt"), "utf8"),
  capRatio: 652 / 1024
};
const scripts = lucidePrelude + "globalThis.VZ.eskdFont = " + JSON.stringify(eskdFont) + ";\n" +
  (sourceOnly
    ? "VZ.sourceProfile = Object.freeze(" + JSON.stringify(engines.enabled) + ");\nVZ.exhibitPhotos = {}; VZ.exhibitThumbnails = {}; VZ.museumData = {};\n"
    : require("./platform/exhibit-photos.cjs")()) + [
  "app-lucide.js",
  "app-planform.js",
  "app-equipment-passports.js",
  "app-wiring.js",
  "app-wiring-routing.js",
  "app-tail-linkage.js",
  "app-ailerons.js",
  "app-gear-retainers.js",
  "app-gear-sockets.js",
  "app-gear-webs.js",
  "app-gear-assembly.js",
  "app-part-geometry.js",
  "app-wing-dependencies.js",
  ...(sourceOnly ? [] : ["app-airfoil-data.js", "app-polar-data.js"]),
  "app-drive-passports.js",
  "app-core.js",
  "app-panel.js",
  "app-lattice-view.js",
  "app-lattice-flow.js",
  "app-physics.js",
  "app-depth-renderer.js",
  "app-render3d.js",
  "app-airframe-advisor.js",
  "app-webvsp.js",
  "app-tigl-exchange.js",
  "app-openvsp-exchange.js",
  "app-museum-data.js",
  "app-aircraft-evolution.js",
  "app-pbr-hangar3d.js",
  "app-aircraft.js",
  "app-library-study-data.js",
  "app-library-mechanisms.js",
  "app-library-training.js",
  "app-library-study-ui.js",
  "app-library-explode.js",
  "app-library.js",
  "app-builder-studio.js",
  "app-drive-passport-ui.js",
  "app-equipment-ui.js",
  "app-wiring-ui.js",
  "app-tail-linkage-ui.js",
  "app-aileron-ui.js",
  "app-gear-ui.js",
  "app-ui.js",
  "app-home.js",
  "app-section-flow.js",
  "app-flow-field.js",
  "app-airflow-volume.js",
  "app-airflow-map.js",
  "app-airflow-section.js",
  "app-airflow-lbm.js",
  "app-airflow-scene.js",
  "app-airflow-controls.js",
  "app-airflow-pro-hud.js",
  "app-drawing.js",
  "app-drawing-cut-ui.js",
  "app-drawing-sections.js",
  "app-flight.js",
  "app-field-ground.js",
  "app-field-airframe.js",
  "app-field-sweep.js",
  "app-field-world.js",
  "app-field-landscape.js",
  "app-field-obstacles.js",
  "app-field-wheel-rock.js",
  "app-uch-dere-physics.js",
  "app-uch-dere-view.js",
  "app-field-jsbsim.js",
  "app-field-controller.js",
  "app-field-control-model.js",
  ...(sourceOnly ? [] : ["app-field-school86.js", "app-field-airfield.js"]),
  "app-uch-dere.js",
  "app-draw.js",
  "app-tunnel-measurements.js",
  "app-tunnel-comparison.js",
  "app-tunnel-measurement-ui.js",
  "app-tube.js",
  "app-whatif.js",
  "app-neuralfoil.js",
  "app-profile-polar.js",
  "app-lattice-lab.js",
  "app-curriculum.js",
  "app-stories-data.js",
  "app-stories.js",
  "app-engine-cutaway.js",
  "app-flight-cinema.js",
  "app-xray-cutaway.js",
  "app-rescue-sim.js",
  "app-lesson-labs.js",
  "app-teacher-deck.js",
  "app-lessons.js",
  "app-paper-planes-data.js",
  "app-paper-planes.js",
  "app-maker-drawing.js",
  "app-editor.js",
  "app-custom-parts.js",
  "app-print-mesh.js",
  "app-cad-bridge.js",
  "app-part-contour.js",
  "app-studio-solid.js",
  "app-studio-parts.js",
  "app-designrc-exchange.js",
  "app-workshop-measurements.js",
  "app-fabrication.js",
  "app-project-views.js",
  "app-print-kit.js",
  "app-workshop.js",
  "app-class.js",
  "app-teacher-video.js",
  "app-project-packet.js",
  "app-platform.js",
  "app-studio-life.js",
  "app-studio-lego.js",
  "app-studio-blender.js",
  "app-wing-shaper.js",
  "app-shapr-flow.js",
  "app-dot-matrix.js",
  "app-mono-experience.js",
  "app-themes.js"
]
  .filter(file => !sourceOnly || file !== "app-museum-data.js")
  .map((f) => "/* ==== " + f + " ==== */\n" + fs.readFileSync(path.join(SITE, "src", f), "utf8"))
  .join("\n\n");

// Шрифты вшиваются в файл: без них офлайн-сборка теряет кириллицу.
// Если пакета нет — не падаем, а честно предупреждаем и оставляем системный шрифт.
let fontCount = 0;
const fontSources = [];
for (const [key, [pkg, file]] of Object.entries(sourceOnly ? {} : FONT_FILES)) {
  const pkgPath = FONTS ? path.join(FONTS, pkg, "files", file) : null;
  const localPath = path.join(LOCAL_FONT_DIR, LOCAL_FONTS[key]);
  const filePath =
    pkgPath && fs.existsSync(pkgPath) ? pkgPath
      : fs.existsSync(localPath) ? localPath
        : null;
  const data = filePath ? b64(filePath) : "";
  if (data) {
    fontCount++;
    fontSources.push(path.basename(path.dirname(path.dirname(path.dirname(filePath)))) + "/" + path.basename(filePath));
  }
  html = html.replace("@@" + key + "@@", data);
}
if (sourceOnly) {
  html = html.replace(/@font-face\s*\{[^}]*@@(?:INTER|MONO)_[A-Z]+@@[^}]*\}/g, "");
} else if (fontCount < Object.keys(FONT_FILES).length) {
  console.warn(
    "WARN: найдено шрифтов " + fontCount + " из " + Object.keys(FONT_FILES).length +
    " — нет ни в node_modules/@fontsource-variable, ни в assets/fonts. " +
    "Кириллица потеряется; восстановите assets/fonts/*.woff2."
  );
} else {
  console.log("fonts:", fontSources.join(", "));
}

// CSS модулей: каждый модуль кладёт свои стили в src/css/<имя>.css,
// чтобы правки в разных модулях не сталкивались в одном файле.
const CSS_DIR = path.join(SITE, "src", "css");
const classroomStyles = ["classroom-themes.css", "classroom-workplaces.css", "classroom-builder.css", "classroom-desktop-surfaces.css", "desktop-shell.css", "unified-workbench.css"];
const previewStyles = new Set(["workbench.css", "style-workbench-controls.css", "zzz-themes.css", "zzzz-mono-retro.css"]);
const moduleCss = fs.existsSync(CSS_DIR)
  ? fs
      .readdirSync(CSS_DIR)
      .filter((f) => f.endsWith(".css") && !previewStyles.has(f))
      .sort((a, b) => {
        const layer = classroomStyles.indexOf(a) - classroomStyles.indexOf(b);
        return layer || (a < b ? -1 : a > b ? 1 : 0);
      })
      .map((f) => "/* ---- " + f + " ---- */\n" + fs.readFileSync(path.join(CSS_DIR, f), "utf8"))
      .join("\n\n")
  : "";

if (moduleCss) {
  html = html.replace("</head>", () => "<style>\n" + moduleCss + "\n</style>\n</head>");
}

let field = "";
if (sourceOnly) {
  for (const [id, asset] of engines.files) {
    field += '<script id="' + id + '" type="application/octet-stream" data-src="' + asset.relative + '"></script>\n';
  }
} else {
const fieldEngine = path.join(SITE, "assets", "vendor", "uch-dere-three.js");
const fieldSky = path.join(SITE, "assets", "field", "kloofendal-sky.hdr");
const terrainMap = path.join(SITE, "assets", "field", "schematic.json");
const makerEngine = fs.readFileSync(path.join(SITE,"assets/vendor/maker.js"),"utf8").replace(/<\/script/gi,"<\\/script");
const aeolusEngine = fs.readFileSync(path.join(SITE,"assets/vendor/aeolus-section.js"),"utf8").replace(/<\/script/gi,"<\\/script");
const toubkalEngine = require("esbuild").buildSync({
  stdin:{ contents:'export {splitLine} from "./SketchEdit2D.mjs";',resolveDir:path.join(SITE,"assets/vendor/toubkal") },
  bundle:true,format:"iife",globalName:"VZToubkal",write:false
}).outputFiles[0].text;
const toubkalLicense = fs.readFileSync(path.join(SITE,"assets/vendor/toubkal/LICENSE.txt"),"utf8");
const engine = fs.readFileSync(fieldEngine, "utf8").replace(/<\/script/gi, "<\\/script");
const license = fs.readFileSync(path.join(SITE, "assets", "vendor", "three-LICENSE.txt"), "utf8");
field = '<script>\n/*\n' + license + '\n*/\n' + engine + '\n</script>\n' +
  '<script>\n'+makerEngine+'\n</script>\n' +
  '<script>\n'+aeolusEngine+'\n</script>\n' +
  '<script>\n/*\n'+toubkalLicense+'\n*/\n'+toubkalEngine+'\n</script>\n';
const map = JSON.parse(fs.readFileSync(terrainMap, "utf8"));
if (map.satellite || map.school || map.vegetation) throw new Error("Use the approved schematic terrain");
field += '<script id="field-school86" type="application/json">' + JSON.stringify(map) + '</script>\n';
field += '<script id="field-sky" type="application/octet-stream">' + b64(fieldSky) + '</script>\n';

const neuralfoilData = fs.readFileSync(path.join(SITE,"assets/vendor/neuralfoil-xsmall.json"),"utf8");
field += '<script id="neuralfoil-data" type="application/json">' + neuralfoilData + '</script>\n';
for (const [id, relative] of Object.entries(runtimeAssets)) {
  field += '<script id="'+id+'" type="application/octet-stream">'+b64(path.join(SITE,relative))+'</script>\n';
}
}
const jsbsimNotices = ["NOTICE.md","LICENSE-MIT.txt","COPYING-LGPL-2.1.txt"]
  .map(file=>fs.readFileSync(path.join(SITE,"assets/vendor/jsbsim",file),"utf8")).join("\n\n");
const lucideNotice = fs.readFileSync(path.join(lucideDirectory, "LICENSE"), "utf8");
field += '<script id="lucide-license" type="text/plain">' + lucideNotice.replace(/<\/script/gi,"<\\/script") + '</script>\n';
field += '<script id="jsbsim-notices" type="text/plain">'+jsbsimNotices.replace(/<\/script/gi,"<\\/script")+'</script>\n';
html = html.replace("</body>", () => field + "<script>\n" + scripts + "\n</script>\n</body>");

// Проверяем склеенные модули до замены предыдущей рабочей сборки.
new Function(scripts);
if (/@@[A-Z_]+@@/.test(html)) throw new Error("В шаблоне остались незаполненные ресурсы");
if (sourceOnly) {
  profile.write(SITE, OUT, html, engines.files, engines.enabled);
  console.log("Исходная сборка · " + path.join(OUT, "index.html"));
} else if (desktopStage) {
  require("./platform/prepare.cjs")(html, { desktop: true });
} else {
  const pending = OUT + "." + process.pid + ".tmp";
  fs.writeFileSync(pending, html, "utf8");
  fs.renameSync(pending, OUT);
  console.log("written", OUT, (fs.statSync(OUT).size / 1024).toFixed(1) + " KB · JS OK");
}
