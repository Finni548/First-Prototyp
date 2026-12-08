# MELTLINE – Switzerland's ice is melting

**Team:** Finnja Krämer, Vanessa Mazzolenie
ZHdK, BA, Data Visualisation, Semester 3, 2026

## Description

An interactive data visualisation of glacier loss in Switzerland from 1970 to 2026. Across five layers – map, sun and shade, meltwater, vanished glaciers and ice volume – it shows what it means that the glaciers are melting: how much ice has already disappeared and how much is left. From the map and the ice-volume cube you can open single glaciers and compare years as stacked layers.

## How to view

Static website, no installation needed. Open `index.html` through any web server, for example on Netlify Drop or locally with `python3 -m http.server` inside this folder, then go to http://localhost:8000.

## Data sources

- **GLAMOS – Glacier Monitoring Switzerland:** Swiss-wide mass balance and ice volume (release 2025; the value for 2026 follows the GLAMOS annual report of 1 October 2026: −5.5 % of the volume), length changes, list of vanished glaciers. https://www.glamos.ch
- **Swiss Glacier Inventory (SGI) 1973, 2016 and 2023** (via GLAMOS): glacier outlines and areas, simplified to approx. 25 m.
- **swisstopo DHM25/200** digital height model (Open Data): terrain relief. https://www.swisstopo.admin.ch
- **Swiss border and lakes:** swisstopo via the npm package "swiss-maps".

The ice thickness on the year layers is drawn schematically.

## Libraries and fonts

- **three.js r159** (MIT License), local copy in `js/vendor/three.min.js`. https://threejs.org
- **Montserrat** by Julieta Ulanovsky et al. (SIL Open Font License 1.1), local copy in `fonts/` (files from Fontsource). Licence: `fonts/montserrat-license.txt`.

No other external libraries, no tracking, no API keys.
