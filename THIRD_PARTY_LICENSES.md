# Сторонние библиотеки, модели, карты и архивные медиа (THIRD_PARTY_LICENSES)

В этом файле зафиксированы все внешние библиотеки, геоданные, 3D-материалы и архивные фотографии, используемые в «ВЗЛЁТ LAB», вместе с их лицензиями и ограничениями распространения.

## 1. Встроенные библиотеки и алгоритмы

### Three.js (`mrdoob/three.js`)
- **Лицензия:** MIT License
- **Использование:** 3D-полигон «Школа № 86 · Уч-Дере», ангар 3D-разбора эволюции самолётов (1903–2025), WebGL-буфер глубины.
- **Репозиторий:** https://github.com/mrdoob/three.js

### Replicad / OpenCascade.js (`sgenoud/replicad`, `donalffons/opencascade.js`)
- **Лицензия:** MIT (Replicad 1.2.1 и replicad-threejs-helper 1.2.0) / LGPL-2.1-only (replicad-opencascadejs 1.2.1)
- **Использование:** точное B-Rep твердотельное CAD-ядро в WebAssembly (`scripts/build-cad-assets.cjs`, `app-cad-bridge.js`, `app-studio-solid.js`).
- **Репозиторий:** https://github.com/sgenoud/replicad

### Lattice-Boltzmann Simulator (`rafaelanderka/lattice-boltzmann-simulator`)
- **Лицензия:** MIT License — Copyright (c) 2022 SynBIM. [Исходный текст](assets/notices/SynBIM-LBM-LICENSE.txt).
- **Использование:** математическая формулировка Two-Relaxation-Time (TRT) D2Q9 Lattice-Boltzmann и схема столкновений/потока адаптированы в `src/app-airflow-lbm.js` для интерактивной 2D CFD-аэротрубы с дымовой гребёнкой и вихревой дорожкой Кармана. Логотипы SynBIM/EPSRC/UoE не используются.
- **Репозиторий:** https://github.com/rafaelanderka/lattice-boltzmann-simulator

### NeuralFoil (`peterdsharpe/NeuralFoil`)
- **Лицензия:** MIT License, Peter Sharpe. [Исходный текст](assets/vendor/neuralfoil-LICENSE.txt).
- **Состав исходного профиля:** код адаптации с уведомлением MIT. Веса и таблицы поляр входят только в отдельный полный комплект.
- **Использование:** быстрая аппроксимация аэродинамических поляр профилей (`src/app-neuralfoil.js`, `src/app-polar-data.js`).
- **Репозиторий:** https://github.com/peterdsharpe/NeuralFoil

### Aircraft Models (`amvlab/aircraft-models`)
- **Лицензия:** Creative Commons Attribution 4.0 International (CC BY 4.0) — Copyright (c) 2026 amvlab
- **Использование:** модель внешней поверхности Airbus A320 входит в офлайн-ангар.
- **Репозиторий:** https://github.com/amvlab/aircraft-models

## 2. Геоданные и карты

### Учебный аэродром

- Геометрия дорог, лесов, береговой линии и зданий в файле
  [assets/field/schematic.json](assets/field/schematic.json) © OpenStreetMap contributors.
  Эта выборка данных распространяется по [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
  [Условия и атрибуция OpenStreetMap](https://www.openstreetmap.org/copyright).
- Высоты в учебной сцене SRTM 30 м (NASA/USGS через
  [OpenTopoData](https://www.opentopodata.org/datasets/srtm/)). Источник записан в метаданных
  исходной сетки. Не используйте эту сетку для съёмки строительных высот.
- HDRI Kloofendal 48d Partly Cloudy (Pure Sky), Greg Zaal и Jarod Guest,
  [Poly Haven, CC0](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky).
- Числовая поверхность Copernicus DEM GLO-30 относится к отдельному полному комплекту. В Lite тесты используют [синтетическую сетку](test/fixtures/synthetic-heightfield.cjs). Для полного комплекта сохранено уведомление. Produced using Copernicus WorldDEM-30
  © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS
  by the European Union and ESA. All rights reserved.

## 3. Проекты, изученные ТОЛЬКО как инженерные и UX-ориентиры (код НЕ копировался из-за лицензий)

- **Chili3D** (`xiangechen/chili3d`, AGPL-3.0) — ориентир организации CAD-интерфейса (дерево объектов с глазками видимости, матрица трансформаций, чёткая контурная обводка выбранной детали). Код не заимствован.
- **DesignRC** (`barryfx/DesignRC`, GPL-3.0-only) — ориентир концепции «автокаркас крыла: нервюры, лонжерон, фанерные усиления → чертёж 1:1». Модуль `src/app-airframe-advisor.js` написан с нуля.
- **OpenVSP** (`OpenVSP/OpenVSP`, NOSA 1.3) и **JSBSim** (`JSBSim-Team/jsbsim`, LGPL-2.1) — форматы обмена и инженерные контракты (`app-openvsp-exchange.js`, `app-field-jsbsim.js`).
- **FlightGear** (`FlightGear/flightgear`, GPL-2.0) — визуальный ориентир атмосферы, объёмных облаков и полёта над побережьем на полигоне «Школа № 86».

## Архивные фотографии авиации (NASA / Wikimedia Commons)

- `assets/photos/archive/tu144-nasa.webp` — File:Tu-144LL in flight.jpg (Public domain, Jim Ross) · https://commons.wikimedia.org/wiki/File:Tu-144LL_in_flight.jpg
- `assets/photos/archive/concorde.webp` — File:Aerospatiale-British Aerospace Concorde 102, British Airways AN0380582.jpg (GFDL 1.2, Konstantin von Wedelstaedt) · https://commons.wikimedia.org/wiki/File:Aerospatiale-British_Aerospace_Concorde_102,_British_Airways_AN0380582.jpg
- `assets/photos/archive/an225-mriya.webp` — File:Antonov An-225 with Buran at Le Bourget 1989 Manteufel.jpg (GFDL 1.2, Ralf Manteufel) · https://commons.wikimedia.org/wiki/File:Antonov_An-225_with_Buran_at_Le_Bourget_1989_Manteufel.jpg
- `assets/photos/archive/ekranoplan-lun.webp` — File:Экраноплан Лунь, Дербент.jpg (CC BY-SA 4.0, DILIN) · https://commons.wikimedia.org/wiki/File:%D0%AD%D0%BA%D1%80%D0%B0%D0%BD%D0%BE%D0%BF%D0%BB%D0%B0%D0%BD_%D0%9B%D1%83%D0%BD%D1%8C,_%D0%94%D0%B5%D1%80%D0%B1%D0%B5%D0%BD%D1%82.jpg
- `assets/photos/archive/sr71-nasa.webp` — File:Lockheed SR-71 Blackbird.jpg (Public domain, USAF / Judson Brohmer) · https://commons.wikimedia.org/wiki/File:Lockheed_SR-71_Blackbird.jpg
- `assets/photos/archive/mig25.webp` — File:Russian Air Force MiG-25.jpg (GFDL 1.2, Leonid Faerberg (transport-photo.com)) · https://commons.wikimedia.org/wiki/File:Russian_Air_Force_MiG-25.jpg
- `assets/photos/archive/x15-nasa.webp` — File:X-15 in flight.jpg (Public domain, NASA) · https://commons.wikimedia.org/wiki/File:X-15_in_flight.jpg
- `assets/photos/archive/buran.webp` — File:BURAN Cockpit-Instrumente 0, Gesamtansicht.jpg (CC BY-SA 3.0, Claus Ableiter) · https://commons.wikimedia.org/wiki/File:BURAN_Cockpit-Instrumente_0,_Gesamtansicht.jpg
- `assets/photos/archive/hudson-1549.webp` — File:US Airways Flight 1549 (N106US) after crashing into the Hudson River (crop 1).jpg (CC BY 2.0, Greg L) · https://commons.wikimedia.org/wiki/File:US_Airways_Flight_1549_(N106US)_after_crashing_into_the_Hudson_River_(crop_1).jpg
- `assets/photos/archive/tu154-izhma.webp` — File:Alrosa, RA-85684, Tupolev Tu-154M (30182367401).jpg (CC BY-SA 2.0, Anna Zvereva from Tallinn, Estonia) · https://commons.wikimedia.org/wiki/File:Alrosa,_RA-85684,_Tupolev_Tu-154M_(30182367401).jpg
- `assets/photos/archive/gimli-767.webp` — File:8ci - Air Canada Boeing 767-233; C-GAUN@MIA;24.01.1998 (4931709366).jpg (CC BY-SA 2.0, Aero Icarus from Zürich, Switzerland) · https://commons.wikimedia.org/wiki/File:8ci_-_Air_Canada_Boeing_767-233;_C-GAUN@MIA;24.01.1998_(4931709366).jpg
- `assets/photos/archive/dc10-sioux.webp` — File:United Airlines McDonnell Douglas DC-10 at SFO.jpg (CC BY-SA 2.0, Bill Larkins) · https://commons.wikimedia.org/wiki/File:United_Airlines_McDonnell_Douglas_DC-10_at_SFO.jpg
- `assets/photos/archive/gander-atc.webp` — File:Gander International Airport (satellite view).jpg (Public domain, NASA World Wind) · https://commons.wikimedia.org/wiki/File:Gander_International_Airport_(satellite_view).jpg
- `assets/photos/archive/wright-1903.webp` — File:First flight2.jpg (Public domain, John T. Daniels) · https://commons.wikimedia.org/wiki/File:First_flight2.jpg
- `assets/photos/archive/transat-a330.webp` — File:Air Transat Airbus A330-243; C-GITS@FRA;08.08.2010 585dd (4878367835).jpg (CC BY-SA 2.0, Aero Icarus from Zürich, Switzerland) · https://commons.wikimedia.org/wiki/File:Air_Transat_Airbus_A330-243;_C-GITS@FRA;08.08.2010_585dd_(4878367835).jpg
- `assets/photos/archive/eng-cfm56-cutaway.webp` — File:CFM56-5C Mockup Cutaway.jpg (CC BY-SA 3.0, Stahlkocher, перекодировано в WebP) · https://commons.wikimedia.org/wiki/File:CFM56-5C_Mockup_Cutaway.jpg
- `assets/photos/archive/eng-j58-sr71.webp` — File:Pratt & Whitney J58.jpg (CC BY-SA 2.0, Greg Goebel) · https://commons.wikimedia.org/wiki/File:Pratt_%26_Whitney_J58.jpg
- `assets/photos/archive/eng-radial-cutaway.webp` — File:Brotherhood radial engine cutaway.jpg (CC BY 2.0, Chris Allen) · https://commons.wikimedia.org/wiki/File:Brotherhood_radial_engine_cutaway.jpg
- `assets/photos/archive/eng-schlieren-nasa.webp` — File:Shockwave pattern around a T-38C observed with Background-Oriented Schlieren photography (1).jpg (Public domain, NASA &amp; US Air Force: J.T. Heineck / Ed Schairer / Maj. Jonathan Orso / Maj. Jeremy Van) · https://commons.wikimedia.org/wiki/File:Shockwave_pattern_around_a_T-38C_observed_with_Background-Oriented_Schlieren_photography_(1).jpg
- `assets/photos/archive/sat-nyc-hudson.webp` — File:NASA Manhattan.jpg (Public domain, Image courtesy NASA/GSFC/MITI/ERSDAC/JAROS, and U.S./Japan ASTER Science Team) · https://commons.wikimedia.org/wiki/File:NASA_Manhattan.jpg
- `assets/photos/archive/sat-lake-winnipeg.webp` — File:Satellite picture of Lake Winnipeg.jpg (Public domain, Jacques Descloitres, MODIS Rapid Response Team, NASA/GSFC) · https://commons.wikimedia.org/wiki/File:Satellite_picture_of_Lake_Winnipeg.jpg
- `assets/photos/archive/sat-terceira-azores.webp` — File:ISS002-E-5676 - View of the Azores.jpg (Public domain, Earth Science and Remote Sensing Unit, Lyndon B. Johnson Space Center) · https://commons.wikimedia.org/wiki/File:ISS002-E-5676_-_View_of_the_Azores.jpg
- `assets/photos/archive/sat-river-taiga.webp` — File:Pechora.jpg (Public domain, user:Svart) · https://commons.wikimedia.org/wiki/File:Pechora.jpg
- `assets/photos/archive/sat-sioux-missouri.webp` — File:Missouri-river-flood1.jpg (Public domain, NASA images courtesy MODIS Rapid Response Team, Goddard Space Flight Center.) · https://commons.wikimedia.org/wiki/File:Missouri-river-flood1.jpg
- `assets/photos/archive/montgolfier-1783.webp` — File:Mongolfier brothers' hot air balloon from 1783.jpg (Public domain, Historical archive) · https://commons.wikimedia.org/wiki/File:Mongolfier_brothers%27_hot_air_balloon_from_1783.jpg
- `assets/photos/archive/mozhaysky-1882.webp` — File:Mozhaisky-patent-drawing-1881.jpg (Public domain, Alexandr Mozhaisy) · https://commons.wikimedia.org/wiki/File:Mozhaisky-patent-drawing-1881.jpg
- `assets/photos/archive/lilienthal-1895.webp` — File:Otto Lilienthal gliding experiment LCCN2002722087.jpg (Public domain, Miscellaneous Items in High Demand, PPOC, Library of Congress) · https://commons.wikimedia.org/wiki/File:Otto_Lilienthal_gliding_experiment_LCCN2002722087.jpg
- `assets/photos/archive/sikorsky-muromets.webp` — File:Самолет "Илья Муромец".jpg (Public domain, К. К. Арцеулов / архив РГВИА, до 1917 г.) · https://commons.wikimedia.org/wiki/File:%D0%A1%D0%B0%D0%BC%D0%BE%D0%BB%D0%B5%D1%82_%22%D0%98%D0%BB%D1%8C%D1%8F_%D0%9C%D1%83%D1%80%D0%BE%D0%BC%D0%B5%D1%86%22.jpg
- `assets/photos/archive/icarus-flight.webp` — File:Gowy-icaro-prado.jpg (Public domain, After Peter Paul Rubens / Peter Paul Rubens / Jacob Peter Gowy) · https://commons.wikimedia.org/wiki/File:Gowy-icaro-prado.jpg
- `assets/photos/archive/davinci-ornithopter.webp` — File:Design for a Flying Machine.jpg (Public domain, Leonardo da Vinci) · https://commons.wikimedia.org/wiki/File:Design_for_a_Flying_Machine.jpg

## 4. Фотореалистичные 3D PBR-модели, карты материалов и HDRI-окружение (`assets/models/pbr/`)

Все 3D-ассеты, добавленные в производственный режим `PHOTOREALISTIC 3D PRODUCTION MODE`, проверены на совместимость с коммерческим использованием и свободным распространением (`CC0`, `Public Domain`, `Apache-2.0`, `CC BY 4.0`). Модели под лицензиями `GPL-2.0` / `GPL-3.0` (включая ангары FlightGear) в этот каталог **не включаются**.

- **`assets/models/pbr/aircraft_workshop_01_1k.hdr`** — HDRI-окружение авиационной мастерской/ангара.
  - **Автор:** Oliksiy Yakovlyev / Poly Haven
  - **Лицензия:** CC0 1.0 Universal (Public Domain Dedication)
  - **Источник:** https://polyhaven.com/a/aircraft_workshop_01
- **Карты PBR-материалов (`metal_plate`, `plywood`, `fabric_pattern_07` — шероховатость и нормали, вшитые в GLB)**
  - **Авторы:** Rob Tuytel, Charlotte Baglioni / Poly Haven
  - **Лицензия:** CC0 1.0 Universal
  - **Источник:** https://polyhaven.com/textures
- **Cessna 172P в ангаре.** Для показа используется `assets/models/c172p/museum.glb`, адаптация AC3D-модели сообщества FlightGear. Авторство, лицензия GPL и архив исходников находятся [в комплекте модели](assets/models/c172p/ATTRIBUTION.txt).
- **Wright Flyer I в ангаре.** Smithsonian Institution, National Air and Space Museum, CC0 1.0. Адрес музейного объекта, источник загруженного файла и контрольные суммы приведены [в паспорте экспоната](assets/models/pbr/WRIGHT-FLYER-SOURCE.txt).
- **Фотографии экспонатов и изображения каталога.** Для каждого снимка указаны происхождение и условия использования. [Фотографии](assets/photos/exhibits/sources.json) · [Модели на изображениях каталога](assets/photos/catalog/sources.json)
- **Учебный разрез двигателя.** `assets/models/pbr/turbofan-pd14.glb` создан проектом в Blender с использованием текстур Poly Haven CC0 и используется в интерактивном занятии по устройству двигателя.
- **`assets/models/pbr/nasa-ingenuity.glb`** — 11-узловая CAD-сборка марсианского вертолёта NASA Ingenuity.
  - **Автор:** NASA / JPL-Caltech
  - **Лицензия:** Public Domain (US Government Work, 17 U.S.C. § 105)
  - **Источник:** https://science.nasa.gov/3d-resources/ (`NASA-3D-Resources`)
- **`assets/models/pbr/nasa-global-hawk.glb`** — аэродинамическая 3D-модель высотного БПЛА RQ-4 Global Hawk.
  - **Автор:** NASA Armstrong Flight Research Center / NASA 3D Resources
  - **Лицензия:** Public Domain (US Government Work)
  - **Источник:** https://science.nasa.gov/3d-resources/
- **`assets/models/pbr/smithsonian-wright-engine.glb`** — музейный 3D-скан двигателя «Флайера» братьев Райт 1903 года.
  - **Автор:** Smithsonian Institution, National Air and Space Museum (NASM) Digitization Program
  - **Лицензия:** CC0 1.0 Universal (Smithsonian Open Access)
  - **Источник:** https://3d.si.edu/
- **`assets/models/pbr/cesium-twin-prop.glb`** — многоузловая 3D-модель двухмоторного винтового самолёта (`CesiumAir`).
  - **Автор:** Analytical Graphics, Inc. (Cesium) / Khronos glTF Sample Assets
  - **Лицензия:** Apache License 2.0 / CC BY 4.0
  - **Источник:** https://github.com/CesiumGS/cesium / https://github.com/KhronosGroup/glTF-Sample-Assets
- **`assets/models/c172p/compact.glb` (фоновые 3D-самолёты на эшелоне над Уч-Дере и Чёрным морем)**
  - **Источник и лицензия:** FlightGear `c172p` Team — GNU General Public License v2.0 (`assets/models/c172p/ATTRIBUTION.txt`, `assets/models/c172p/LICENSE.txt`).
- **`assets/models/pbr/airbus-a320-shell.glb` и `assets/models/pbr/evtol-shell.glb`** — наружные аэродинамические 3D-модели без логотипов авиакомпаний.
  - **Автор:** AeroMAPS / `amvlab`
  - **Лицензия:** Creative Commons Attribution 4.0 International (CC BY 4.0)
  - **Источник:** https://github.com/amvlab/aircraft-models

### Lucide · значки интерфейса конструктора

- **Источник** — [Lucide 0.544.0](https://github.com/lucide-icons/lucide/tree/ec567e59fc3be92f82bbb4724d6db4a7992a9f4d/icons).
- **Лицензии** — ISC и MIT для значков, созданных на основе Feather. [Оригинальный текст](src/vendor/lucide/LICENSE) включён в автономную сборку.
- Выбранные SVG хранятся в [каталоге значков](src/vendor/lucide/icons.json) с исходной графикой Lucide. При показе добавляются служебные атрибуты доступности и размеры.

### Шрифт чертежей

- GOST 2.304-81 Type A Regular, версия 0.7.6. Оригинальный TrueType встраивается в SVG и используется при печати PDF. [Релиз проекта Metrolog](https://github.com/Metrolog/Font.GOST2.304-81/releases/tag/v0.7.6)
- SIL Open Font License 1.1, Sergey S. Betke. Текст лицензии и авторские сведения сохранены в файле шрифта, автономной сборке и SVG. [Копия лицензии](src/vendor/drawing-font/OFL.txt)

[Дополнительные уведомления и тексты лицензий](assets/notices/THIRD_PARTY_NOTICES.txt).
