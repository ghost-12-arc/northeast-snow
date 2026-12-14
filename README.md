# Northeast Snow

A snowfall forecast for 14 ski resorts in Vermont, New Hampshire, and Maine. Resort cards show the current modeled temperature and rolling 24-hour, 3-day, and 7-day snow totals. Select a resort for daily snowfall amounts, the last seven days of estimated snowfall, and hourly weather. Switch between summit and base to see both snowfall views at that elevation. The forecast details drawer has the model breakdown.

[Production site](https://northeast-snow.vercel.app)

## Forecast data

Open-Meteo provides the five model feeds. NOAA NBM, NOAA RRFS, and Canadian GEM carry more weight early. ECMWF IFS, NBM, GEM, and GFS carry the rest of the week as short-range models run out of coverage. Forecasts use separate summit and base requests with the ski area's elevations passed explicitly in meters. The resort coordinates in `resorts.js` are representative map points. See [Stowe mountain information](https://www.stowe.com/the-mountain/about-the-mountain/mountain-info), [Stowe guest services](https://www.stowe.com/explore-the-resort/about-the-resort/guest-services), and [Jay Peak mountain statistics](https://jaypeakresort.com/skiing-riding/mountain).

The blend estimates snowfall from liquid precipitation, local temperature, and available snow-line and snow-water-equivalent data. NBM supplies the precipitation-type chances where available. Current conditions are forecasts for the local hour. The daily view uses Eastern calendar days and shows only the remaining hours for today. The snowfall totals on the resort list use rolling windows starting with the accumulation ending at the next whole hour.

Model agreement compares complete forecasts for the same hours. Agreement labels are heuristic. A modeled summit gust of 40 mph triggers a lift-hold callout. Check the resort's lift report for operating decisions.

[Open-Meteo forecast API](https://open-meteo.com/en/docs) · [NOAA models](https://open-meteo.com/en/docs/gfs-api) · [Canadian GEM](https://open-meteo.com/en/docs/gem-api) · [ECMWF IFS](https://open-meteo.com/en/docs/ecmwf-api)

## Requests and caching

- `/api/forecast` makes one eight-day request for 28 elevation points and five models. Vercel's CDN and the warm function cache share results for up to two hours. Concurrent requests in a warm function share one upstream request. A prior snapshot can bridge an upstream outage for up to six hours.
- Open-Meteo counts coordinates, model choices, requested variables, and date range toward its free quota. A single shared cache refreshing every two hours uses roughly 2,000 weighted forecast calls per day. Cold starts, additional regions, previews, archive usage, and other apps can increase this volume. The free endpoint is for noncommercial use. Set `OPEN_METEO_API_KEY` for a commercial subscription. [Open-Meteo pricing and call accounting](https://open-meteo.com/en/pricing)
- `/api/archive` loads when a resort is opened and caches for 12 hours. History uses modeled reanalysis with a publication lag. Recent missing days are shown as unavailable, and totals from fewer than seven days are labeled as partial.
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
