# northeast-snow

16-day base and summit snow estimates for 23 Northeast ski resorts. Built so I wouldn't have to pay for OpenSnow just to check mountain-specific snow totals.

## What it does

- Pulls 16-day daily snowfall (`snowfall_sum`) and high/low temperatures (`temperature_2m_max`, `temperature_2m_min`) in Fahrenheit and inches (`America/New_York`)
- Separates forecasts by each resort's **base** and **summit** elevation
- Works as an installable PWA (`manifest.json`, `sw.js`) on mobile and desktop
- Plain static HTML/JS (`index.html`), hosted on Cloudflare Pages

## Data source

All forecasts come from the free [Open-Meteo Weather Forecast API](https://open-meteo.com/) (`GET https://api.open-meteo.com/v1/forecast`), which requires no API key.

- **Elevation downscaling:** All 23 resorts are queried in two batched requests (one for base elevations, one for summit elevations) using each mountain's coordinates and elevation in meters so temperature and snowfall adjust for altitude.
- **Models:** Uses Open-Meteo's `best_match` blend, combining NOAA North American models (HRRR, RRFS, NBM, GFS) with global models (ECMWF IFS, DWD ICON).
