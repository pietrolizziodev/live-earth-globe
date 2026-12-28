# Third-party notices

The code of this repository is under the MIT licence (`LICENSE`), except for what is listed here.

## Inside the repository

**CesiumJS 1.147.0**, `vendor/cesium/Cesium.js`. Apache License 2.0. Copyright Cesium GS, Inc. and contributors. The file is the one of the npm package, unchanged. Its licence, with the notices of the libraries it contains, is in `vendor/cesium/LICENSE.md`. CesiumJS also ships a public default token for Cesium ion: this globe never uses it, but a secret scanner may point at it (see `.gitleaks.toml`). https://cesium.com/platform/cesiumjs/

**NASA pictures**, `assets/`. Credit: NASA.
- Blue Marble: Next Generation, with topography and bathymetry: https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry
- Black Marble 2016, colours changed: https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps

NASA does not endorse this project.

**Saved records**, `src/snapshot.js` and `scripts/snapshot-data.txt`. U.S. Geological Survey, Earthquake Hazards Program: https://earthquake.usgs.gov/earthquakes/feed/ and NASA EONET: https://eonet.gsfc.nasa.gov/

## Loaded by the browser while the globe is in use

The page writes the credits of what is on screen at the bottom. If you build your own page, use `globe.credits()` and keep them visible: some of these licences require it.

**EOxCloudless 2016**, https://cloudless.eox.at, by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017). CC BY 4.0: https://creativecommons.org/licenses/by/4.0/

**NASA GIBS**, https://www.earthdata.nasa.gov/gibs. We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS).

**Terrain Tiles**, managed by Mapzen, a Linux Foundation project, on AWS Open Data. Sources and exact wording: https://github.com/tilezen/joerd/blob/master/docs/attribution.md
- ArcticDEM terrain data: DEM(s) were created from DigitalGlobe, Inc., imagery and funded under National Science Foundation awards
- Australia terrain data: Commonwealth of Australia (Geoscience Australia)
- Austria terrain data: offene Daten Österreichs, Digitales Geländemodell (DGM) Österreich
- Canada terrain data: contains information licensed under the Open Government Licence, Canada
- Europe terrain data: produced using Copernicus data and information funded by the European Union, EU-DEM layers
- Global ETOPO1 terrain data: U.S. National Oceanic and Atmospheric Administration
- Mexico terrain data: INEGI, Continental relief
- New Zealand terrain data: Land Information New Zealand
- Norway terrain data: Kartverket
- United Kingdom terrain data: Environment Agency
- United States 3DEP (formerly NED), global GMTED2010 and SRTM terrain data: courtesy of the U.S. Geological Survey

**Wikipedia** text, CC BY-SA 4.0, with a link to each article. **Wikimedia Commons** photos, each with its author and licence next to it.

The names of the services belong to their owners. This project is not affiliated with any of them.
