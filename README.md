# Northeast Snow

A snowfall forecast for 14 ski resorts in Vermont, New Hampshire, and Maine. Rank resorts by snowfall over the next 24 hours, 3 days, 5 days (default), or 7 days. The mini charts compare five consecutive 24-hour periods on a shared scale across visible resorts. The total and range follow the selected window. Select a resort for the five-day blend, current conditions, up to 15 days of snowfall, hourly weather, and a seven-day history. The last 24 hours are estimated from the blend over the 24 completed hours at forecast generation. Switch between summit and base to see both snowfall views at that elevation. The Models tab always compares summit snowfall. Its five-day total sums the remaining hours today and the next four Eastern calendar days before rounding. Forecast uses a rolling 120-hour window. A dash indicates incomplete coverage.

Info shows the selected forecast point and the elevation difference between the listed summit and base. Lift and run counts are resort totals, not live operating status. The Mountain stats links point to the source for each resort.

[Production site](https://northeast-snow.vercel.app)

## Forecast data

The blend uses ECMWF IFS, NOAA GFS, DWD ICON, Canadian GEM, and UK Met Office global data. NOAA NBM, RRFS, HRRR, and GEM’s regional data contribute where available. The first 48 hours give more weight to regional guidance. Weights are normalized over the models available for each hour. Forecasts use separate summit and base requests with the ski area's elevations passed explicitly in meters. The resort coordinates in `resorts.js` are representative map points. See [Stowe mountain information](https://www.stowe.com/the-mountain/about-the-mountain/mountain-info), [Stowe guest services](https://www.stowe.com/explore-the-resort/about-the-resort/guest-services), and [Jay Peak mountain statistics](https://jaypeakresort.com/skiing-riding/mountain).

The blend estimates snowfall from liquid precipitation, local temperature, and available snow-line and snow-water-equivalent data. NBM supplies the precipitation-type chances where available. Current conditions are forecasts for the local hour. The daily view uses Eastern calendar days and shows only the remaining hours for today. The snowfall totals on the resort list use rolling windows starting with the accumulation ending at the next whole hour.

The primary snowfall number sums the weighted hourly blend. The displayed range follows the spread of complete model totals around that blend, with a maximum width of four inches. Individual model totals retain their full values and report their coverage. Model agreement uses the uncapped spread. Agreement labels are heuristic. A modeled summit gust of 40 mph triggers a lift-hold callout. Check the resort's lift report for operating decisions.

[Open-Meteo forecast API](https://open-meteo.com/en/docs) · [NOAA models](https://open-meteo.com/en/docs/gfs-api) · [Canadian GEM](https://open-meteo.com/en/docs/gem-api) · [ECMWF IFS](https://open-meteo.com/en/docs/ecmwf-api)

## Requests and caching

- `/api/forecast` makes one request covering the previous day and 16 forecast days for 28 elevation points and eight models. Vercel's CDN and the warm function cache share results for up to two hours. Concurrent requests in a warm function share one upstream request. A prior snapshot can bridge an upstream outage for up to six hours.
- Open-Meteo counts coordinates, model choices, requested variables, and date range toward its free quota. Cold starts, additional regions, previews, archive usage, and other apps can increase this volume. The free endpoint is for noncommercial use. Set `OPEN_METEO_API_KEY` for a commercial subscription. [Open-Meteo pricing and call accounting](https://open-meteo.com/en/pricing)
- `/api/archive` loads when a resort is opened and caches for 12 hours. History uses modeled reanalysis with a publication lag. Each elevation exposes a `past7Days` summary with dates, total, and number of days available. Recent missing days are shown as unavailable, and totals from fewer than seven days are labeled as partial.
- The service worker precaches the app shell, and the browser can display a dated saved forecast while offline.

## Development

Use Node 22 or newer.

```sh
npm ci
npm run dev
npm run check
npm test
npm run build
```

The dev server runs at http://127.0.0.1:8000. Vercel serves the built `dist/` output and the two Node handlers under `api/`. There are no runtime npm dependencies.
