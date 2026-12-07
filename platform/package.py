"""Archive the prepared browser kit and native binaries, optionally with fixed WebView2."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
release = root / "release"
web = release / "public-web"
parser = argparse.ArgumentParser()
parser.add_argument("--runtime", type=Path, help="Extracted official Microsoft Fixed Version Runtime directory")
parser.add_argument("--desktop", action="store_true", help="Package the already compiled native executable")
parser.add_argument("--browser-only", action="store_true", help="Refresh only the browser ZIP and the checksums")
parser.add_argument("--hash-only", action="store_true", help="Refresh the manifest after the source archive is complete")
args = parser.parse_args()
if args.hash_only and (args.runtime or args.desktop):
    parser.error("--hash-only cannot be combined with archive creation")
if args.browser_only and (args.runtime or args.desktop or args.hash_only):
    parser.error("--browser-only cannot be combined with native packaging or --hash-only")
if args.runtime and not (args.runtime / "msedgewebview2.exe").is_file():
    parser.error("--runtime must contain msedgewebview2.exe")
if not args.hash_only:
    if not (web / "index.html").is_file():
        parser.error("Prepare the public stage with node build.cjs --desktop-stage")
    map_dir = web / "assets/uch-dere"
    if any(map_dir.glob("school86-sat-*.webp")) or (map_dir / "school86-map.json").is_file():
        parser.error("The public stage contains legacy map files")
    offline = root / "index.html"
    if not offline.is_file():
        parser.error("Build offline.html from this branch with node build.cjs")
    if b'<script id="field-school86-sat-' in offline.read_bytes():
        parser.error("The offline page contains legacy map images")

def folder_contents(archive, source, prefix=""):
    for file in sorted(source.rglob("*")):
        if file.is_file():
            archive.write(file, prefix + file.relative_to(source).as_posix())

notice_files = (
    'THIRD_PARTY_NOTICES.txt',
    'GNU-GPL-3.0.txt',
    'GNU-FDL-1.2.txt',
    'SynBIM-LBM-LICENSE.txt',
    'ODbL-1.0.txt',
)

def include_notices(archive):
    for name in notice_files:
        archive.write(web / 'assets' / 'notices' / name, 'notices/' + name)

def package(name, writer):
    destination = release / name
    pending = destination.with_suffix(".zip.part")
    with ZipFile(pending,"w",ZIP_DEFLATED,compresslevel=3,allowZip64=True) as archive:
        writer(archive)
    pending.replace(destination)
    print(f"{destination} · {destination.stat().st_size:,} bytes", flush=True)

def browser(archive):
    include_notices(archive)
    folder_contents(archive, web)
    archive.write(root / "index.html", "offline.html")
    archive.writestr("Как открыть.txt", "Распакуйте весь архив и откройте offline.html в современном браузере. Он содержит сцену полигона и движки для работы без сервера. Полный проект можно скачать в Ангаре через «Перенос проекта». Для установки PWA раздайте папку с localhost или HTTPS, откройте index.html и дождитесь готовности офлайн-копии.\n")

if not args.hash_only:
    package("VZLET-LAB-web.zip", browser)

def server(archive):
    include_notices(archive)
    folder_contents(archive, web, "release/web/")
    archive.write(root / "server" / "server.cjs", "server/server.cjs")
    archive.write(root / "server" / "vzlet-lab.service", "server/vzlet-lab.service")
    archive.write(root / "platform" / "media-range.js", "platform/media-range.js")
    archive.write(root / "platform" / "README.md", "README.md")
    archive.writestr("Как открыть.txt", "Распакуйте весь архив. Нужен Node.js начиная с 22.13. Откройте терминал в распакованной папке, запустите node server/server.cjs и откройте http://127.0.0.1:4876 . Остановка — Ctrl+C. Инструкция по использованию отдельного школьного HTTPS-адреса находится в README.md.\n")

if not args.hash_only and not args.browser_only:
    package("VZLET-LAB-server.zip", server)
if args.desktop or args.runtime:
    target = Path(os.environ.get("CARGO_TARGET_DIR", root / "src-tauri" / "target")).resolve()
    native = target / "release" / "vzlet-lab.exe"
    if not native.is_file():
        parser.error(f"Native executable missing: {native}")
    windows = release / "windows"
    windows.mkdir(exist_ok=True)
    desktop = windows / "VZLET-LAB.exe"
    shutil.copyfile(native,desktop)
    product=json.loads((root/"src-tauri/tauri.conf.json").read_text(encoding="utf-8"))
    installer=native.parent/"bundle"/"nsis"/f"{product['productName']}_{product['version']}_x64-setup.exe"
    if installer.is_file():
        shutil.copyfile(installer, windows / installer.name)
    def portable(archive):
        include_notices(archive)
        archive.write(desktop,"VZLET-LAB.exe")
        archive.writestr("portable.marker","VZLET LAB · portable profile\n")
        folder_contents(archive,web,"browser/")
        instructions = "Распакуйте весь архив в отдельную папку на USB-накопителе. Дважды нажмите VZLET-LAB.exe. Проекты и настройки сохраняются рядом в Profile. На защищённом от записи носителе выберите папку для данных. Закройте приложение перед извлечением флешки. Для обмена между устройствами откройте «Перенос проекта» в Ангаре. Вариант для браузера открывается через browser/index.html.\n"
        if args.runtime:
            folder_contents(archive,args.runtime,"WebView2/")
            instructions+="\nВерсия WebView2 включена в папку WebView2. На Windows 10 для фиксированной среды 120+ требуется NTFS. Владелец распакованной папки может открыть в ней командную строку и выдать компонентам среды права чтения и запуска:\n\nicacls \"WebView2\" /grant \"*S-1-15-2-2:(OI)(CI)(RX)\"\nicacls \"WebView2\" /grant \"*S-1-15-2-1:(OI)(CI)(RX)\"\n\nЕсли права менять нельзя или флешка использует FAT/exFAT, откройте browser/index.html. Ещё один вариант — скопировать комплект в доступную вам локальную папку NTFS. Запускайте EXE с локального диска или USB. Официальная инструкция: https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution#distribute-your-app-and-the-webview2-runtime-as-a-single-fixed-version-package\n"
        else:
            instructions+="\nДля запуска EXE нужен установленный WebView2 x64. Браузерная версия работает с обычным браузером.\n"
        archive.writestr("Как открыть.txt",instructions)
    package("VZLET-LAB-usb-x64.zip" if args.runtime else "VZLET-LAB-usb-lite-x64.zip", portable)

files = sorted(release.glob("*.zip"))+sorted((release/"windows").glob("*.exe"))
values={}
for file in files:
    with file.open("rb") as source:
        values[file.relative_to(release).as_posix()]=hashlib.file_digest(source,"sha256").hexdigest()
manifest=release/"SHA256.json"
pending_manifest=manifest.with_suffix(".json.part")
with pending_manifest.open("w",encoding="utf-8") as out:
    json.dump(values,out,indent=2)
pending_manifest.replace(manifest)
