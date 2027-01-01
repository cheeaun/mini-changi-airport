# <img src="public/icon.png" width="36" align="left" alt=""> Mini Changi Airport

> Explore Singapore Changi Airport in 3D.

<p align="center">
  <img src="docs/screenshot-outside.jpg" width="48%" alt="Terminal 1, the control tower and Jewel from above">
  <img src="docs/screenshot-jewel.jpg" width="48%" alt="Inside Jewel on level 1, with the Rain Vortex in the centre">
</p>

Walk through all four terminals and Jewel. Ride the Skytrain. Watch aircraft arrive as the sun sets.

The model simulates trains and road traffic. Aircraft positions come from live reports or gate estimates. Do not use it for navigation.

## 📦 Install

Use Node.js 24 or 26, npm and a browser with WebGL 2.

```sh
npm ci
npm run dev
```

Open the local URL that Vite shows. Live aircraft positions and gate estimates need internet access.

## 🧭 Explore

- Drag to move the map. Scroll or pinch to zoom.
- Select a floor to see inside a building.
- Search for **Gate G8**. Select **Start here**. Use the arrow keys to walk.
- Select the clock to change the time of day.

## 🛠️ Development

| Command | Purpose |
| --- | --- |
| `npm run screenshot-readme` | Build the app and update both README screenshots in Chrome. |
| `node scripts/record-video.js --assemble` | Record and assemble the 30 second vertical video in `tmp/video/`. Add `--audio=track.wav` to add a music track. Add `--stills` to save preview frames. |
| `npm test` | Run all offline Node and Chrome checks in parallel. Chrome must be installed. Run `npm test -- --jobs=2` to reduce CPU load. |
| `npm run test:related` | Run the checks that use the changed files. Add `--base main` to compare a branch, or `--list` to show the check names. Use this check during development. |
| `npm run test:live` | Request one live aircraft report from adsb.lol. |
| `npm run test:browser` | Run all Chrome checks with one Vite server and one browser. |
| `npm run test:night:render` | Check night lighting pixels in Chrome. |
| `npm run test:ui` | Check loading, controls, search, share links and level fades in Chrome. |
| `npm run test:interactions:quick` | Build first. Measure the main interactions at noon only. Use this check during development. Run `npm run test:interactions` before commit. |
| `node tests/startup.js` | Build first. Measure five cold loads in Chrome at desktop and phone widths. Add `--night` for 9 pm, `--no-worker` to test the fallback, and `--budget=900` to fail above 900 ms. Add a previous build directory to compare results and screenshots. |
| `node tests/runtime.js` | Build first. Measure idle, drag and first floor open work in Chrome. Add a previous build directory to compare results. |
| `node tests/interactions.js` | Build first. Measure frame pacing and click-to-active time for first and cached level changes, plus indoor and outdoor pan, long pan, rotate, zoom and a combined sequence. Run the test at fixed noon, sunset, midnight and sunrise times. The test uses a fixed clock and UTC time zone. The test fails on slow cached clicks, frame rates below 55 fps, frame gaps above 50 ms, or long tasks. Add `--report` to print the results without the gate. The test reports the first cold level open but does not gate it. |
| `npm run test:map` | Test the map tools with Python and uv. |
| `npm run map -- verify` | Compare the saved map with the model. |

Run `npm run build` to create `dist/`. Run `npm run preview` to build and serve the compressed files on port 7878.

To test on a phone, stop the development server. Run `npm run preview -- --host 0.0.0.0` on a trusted network. Open the network URL that Vite shows. After you edit the source, run `npm run build` again and reload the page.

See the [model notes](docs/model.md) for sources, map updates and [live feed requirements](docs/model.md#flight-data).

## Copyright, licenses and trademarks

Mini Changi Airport is independent of Changi Airport Group, Jewel Changi Airport or the companies shown. All names, logos, liveries and trademarks belong to their respective owners.

The license for the application code does not cover airline artwork, map data or trademarks. Each item keeps its own terms and its owner’s rights. The sections below list the sources and notices.

### Airport and data

- Passenger maps, directories and gate reports from [Changi Airport Group](https://www.changiairport.com/en/by-laws-and-conditions-of-use.html).
- [Jewel Changi Airport](https://www.jewelchangiairport.com/en/conditionaccess.html) website © 2024 Jewel Changi Airport Devt Pte. Ltd.
- [Map data](data/geography.json) © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and aircraft positions from [adsb.lol](https://www.adsb.lol/docs/open-data/api). Both use the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- Lighting data from the Land Transport Authority’s [Lamp Post dataset, October 2026](https://data.gov.sg/datasets/d_ca109de3e83efdd9a10bc5f3dda70a98/view) under the [Singapore Open Data Licence](https://data.gov.sg/open-data-licence).

### Airline artwork

- Tail designs from [airline-tails](https://github.com/abbyfour/airline-tails#license). The [Apache 2.0 license](public/airlines/LICENSE-airline-tails.txt) covers the author’s original work.
- Logos and emblems from [airlines-logo](https://github.com/spydogenesis/airlines-logo#license) and Wikimedia Commons ([Sun PhuQuoc Airways](https://commons.wikimedia.org/wiki/File:Sun_PhuQuoc_Airways_(SPA)_logo.svg) and [UPS](https://commons.wikimedia.org/wiki/File:United_Parcel_Service_logo_2014.svg)).
- [Pelita Air logo on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Pelita_Air_(2022_Logo).png) by PT Pelita Air Service and PT Pertamina ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)).

### Software

- Three.js © 2010–2026 three.js authors (MIT).
- SunCalc © 2014 Vladimir Agafonkin (BSD 2-Clause).
- Vite and Oxfmt (MIT). Playwright (Apache 2.0).
