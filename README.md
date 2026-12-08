# Northeast Snow

Live: https://northeast-snow.vercel.app

A static snowfall forecast dashboard for 14 ski resorts in Vermont, New Hampshire, and Maine. It pulls free data from [Open-Meteo](https://open-meteo.com/), needs no API key, and has no build step.

## Features

- **Resorts:** Stowe, Okemo, Mount Snow, Killington, Sugarbush, Jay Peak (VT); Attitash, Wildcat, Mount Sunapee, Crotched Mountain, Loon (NH); Sunday River, Sugarloaf, Pleasant Mountain (ME).
- **Median consensus:** the headline number is the per-day median of ECMWF IFS, GFS, NBM, and GEM, plus HRRR for the first 48 hours. Each model can also be viewed on its own. GFS is left out of the median on days covered by fewer than three models, so one outlier run can't drag the total up.
- **Elevation-aware modeling:** temperatures are lapse-rate adjusted to summit, mid, and base. Rain versus snow comes from the freezing level (model value, falling back to HRRR, then GFS, then a lapse-rate estimate), and snow is derived from liquid precipitation with a temperature-dependent snow-to-liquid ratio.
- **Wind:** daily and hourly wind and gusts, with a lift-hold flag when summit gusts reach 40 mph.
- **History:** modeled snowfall for the last 24 hours, 7 days, and the season since Nov 1, plus a 7-day table and a 30-day chart from the Open-Meteo archive. These are reanalysis estimates, not resort-reported numbers.
- **Decision tools:** one global ranking across states, best bets for the coming weekend, a best day per resort, search, a powder-day filter, and side-by-side comparison of up to three resorts.
- **Shareable state:** model, elevation, sort, filters, open resorts, and comparison selection are stored in the URL query string.
- **Units and theme:** imperial or metric (in/°F, cm/°C) and dark or light, both remembered in `localStorage`.
- **Offline:** installable as a PWA. A service worker caches the app shell and recent Open-Meteo responses, and the status bar shows when data is cached rather than freshly fetched.

## Project layout

| File | Purpose |
| --- | --- |
| `index.html` | Page markup |
| `styles.css` | Styles and light/dark themes |
| `app.js` | UI state, rendering, data fetching, caching |
| `forecast-math.js` | Pure functions: consensus, subtotals, snow/rain classification, history, formatting |
| `forecast-math.test.js` | Unit tests for `forecast-math.js` |
| `manifest.json` | PWA manifest |
| `sw.js` | Service worker |
| `package.json` | Test and syntax-check scripts (no dependencies) |

## Running locally

Any static file server works:

```sh
npx serve .
# or
python3 -m http.server 8000
```

Then open the printed address. The page fetches live data from Open-Meteo, so it needs a network connection the first time.

## Tests

```sh
npm test       # node --test
npm run check  # node --check app.js forecast-math.js
```

Tests use Node's built-in runner and require Node 20 or newer.

## Deployment

The repository is deployed on Vercel as a static site. The files are served as they are in the repository root.
