# Northeast Snow

Mountain snowfall forecasts for 14 ski areas in Vermont, New Hampshire and Maine. The leaderboard compares rolling 24-, 48-, 72-, 120- and 240-hour totals at the summit or base. Open a resort for hourly precipitation, snow line, summit wind, model totals, and optional modeled snowfall history.

[Production site](https://northeast-snow.vercel.app)

## Forecast

| Source | Role |
| --- | --- |
| NOAA NBM CONUS | Bias-corrected baseline with native snowfall and hourly precipitation-type probabilities where available |
| NOAA RRFS CONUS | 3 km guidance for the short range, up to 84 hours from initialization |
| Canadian GEM Seamless | 2.5 km HRDPS where available, followed by regional and global GEM |
| ECMWF IFS HRES | 9 km guidance through day 15 |
| NOAA GFS Seamless | Medium-range blend contributor and the final outlook through day 16 |

Open-Meteo returns separate elevation-adjusted series for summit and base using each ski area's representative map coordinates. These coordinates are resort reference points. Each endpoint's elevation is sent explicitly in meters. Stowe uses the resort's highest skiable elevation and guest services base elevation. Jay Peak uses its current resort-published elevations. See [Stowe mountain information](https://www.stowe.com/the-mountain/about-the-mountain/mountain-info), [Stowe guest services](https://www.stowe.com/explore-the-resort/about-the-resort/guest-services), [Jay Peak mountain statistics](https://jaypeakresort.com/skiing-riding/mountain), and the roster in `resorts.js`.

The blend favors NBM, RRFS, and GEM through 48 hours. IFS and NBM carry more weight after that, with GEM, GFS and any remaining RRFS hours contributing. Starting at day 11 the extended outlook uses IFS and GFS where present. Missing values are left out. Forecast hours use UTC for aggregation and Eastern time for display. Each window starts with the accumulation ending at the next whole hour.

Model spread compares snowfall totals from models covering every hour in the selected window. Partial models are identified on their bars and excluded from the spread. The agreement label is a rule based on the spread, member count and lead time. It has no probability calibration or observational backtest. NBM precipitation-type percentages are the peak available hourly values for that type within the window.

The snow estimate uses liquid-equivalent precipitation, available model snow water equivalent, and local temperature. Cloud and surface conditions can change the snow ratio, especially during mixed precipitation. The snow line uses the native field when available, or an estimate 250 m below the model freezing level. A 40 mph modeled summit gust flags potential wind holds. Lift decisions depend on exposure, wind direction and resort operations.

[Open-Meteo forecast API](https://open-meteo.com/en/docs) · [NOAA model availability](https://open-meteo.com/en/docs/gfs-api) · [GEM](https://open-meteo.com/en/docs/gem-api) · [IFS](https://open-meteo.com/en/docs/ecmwf-api)

## Requests and caching

- `/api/forecast` uses one multi-location request for all 28 elevation points and five models. A 45-minute Vercel CDN cache serves shared results with stale-while-revalidate. Concurrent calls in a warm function share one upstream request.
- The browser reuses a snapshot for 15 minutes and can show a dated cached forecast for up to six hours. The PWA precaches the app shell.
- `/api/archive` runs only when historical snowfall is requested and caches for 12 hours. Its values are modeled reanalysis, with a publication lag.
- Open-Meteo counts locations, variables, models and date range toward quota. Batching reduces HTTP overhead. With one warm cache refreshing every 45 minutes, the nominal forecast volume is about 32 batches per day. Actual usage depends on CDN regions, cold starts, previews and other apps sharing upstream limits. The free endpoint is intended for noncommercial use. Set `OPEN_METEO_API_KEY` in Vercel or the local environment for a commercial Open-Meteo subscription.

## Development

Use Node 22 or newer.

```sh
npm ci
npm run dev
npm run check
npm test
npm run build
```

The development server serves the app and both API endpoints at http://127.0.0.1:8000. Vercel serves the built `dist/` directory and runs the two Node functions from `api/`. There are no runtime npm dependencies.

`forecast.js` defines the model set and transforms Open-Meteo responses. `forecast-math.js` handles formatting and historical aggregates. `server/weather.js` handles provider requests and shared caching. The browser interface lives in `index.html`, `styles.css` and `app.js`.
