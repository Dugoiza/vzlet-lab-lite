const fs = require("node:fs");
const path = require("node:path");
const site = path.resolve(__dirname, "..");
const photos = require("../assets/photos/exhibits/sources.json");
const archive = require("../assets/photos/archive/manifest.json");

for (const [id, slug, caption] of [
  ["wright-1903", "wright-1903", "Wright Flyer в Китти-Хок, 17 декабря 1903 года"],
  ["tu144-1968", "tu144-nasa", "Летающая лаборатория Ту-144ЛЛ"],
  ["an225-1988", "an225-mriya", "Ан-225 с «Бураном», Ле-Бурже, 1989 год"],
  ["sr71", "sr71-nasa", "Lockheed SR-71 Blackbird"],
  ["mig25", "mig25", "МиГ-25"],
  ["a320-hudson", "hudson-1549", "Рейс US Airways 1549 на Гудзоне"],
  ["tu154-izhma", "tu154-izhma", "Ту-154М RA-85684"]
]) {
  const entry = archive.find(item => item.slug === slug);
  photos[id] = { src: entry.file, artist: entry.artist, license: entry.license, source: entry.pageUrl, caption };
}

module.exports = function exhibitPhotoScript() {
  const offline = Object.fromEntries(Object.entries(photos).map(([id, photo]) =>
    [id, "data:image/webp;base64," + fs.readFileSync(path.join(site, photo.src)).toString("base64")]));
  const thumbnails = Object.fromEntries(require("../assets/photos/catalog/sources.json").map(item => {
    const src = "assets/photos/catalog/" + item.file;
    return [src, "data:image/webp;base64," + fs.readFileSync(path.join(site, src)).toString("base64")];
  }));
  return 'globalThis.VZ = globalThis.VZ || {};\nVZ.exhibitPhotos = ' + JSON.stringify(photos) +
    ';\nif (location.protocol === "file:") { const embedded = ' + JSON.stringify(offline) +
    '; for (const id of Object.keys(embedded)) VZ.exhibitPhotos[id].src = embedded[id]; VZ.exhibitThumbnails = ' + JSON.stringify(thumbnails) + '; }\n';
};
