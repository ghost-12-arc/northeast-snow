import { ftToMeters, round1 } from "./forecast-math.js";
import { RESORTS } from "./resorts.js";

export const MODELS = [
  { id: "ncep_nbm_conus", name: "NOAA NBM", label: "NBM", weights: [4, 3], nativeSnowfall: true },
  { id: "ncep_rrfs_conus", name: "NOAA RRFS", label: "RRFS", weights: [4, 2], hours: 84 },
  { id: "ncep_hrrr_conus", name: "NOAA HRRR", label: "HRRR", weights: [2, 0], hours: 48 },
  { id: "cmc_gem_seamless", name: "Canadian GEM / HRDPS", label: "GEM", weights: [4, 3] },
  { id: "ecmwf_ifs", name: "ECMWF IFS", label: "ECMWF", weights: [3, 4] },
  { id: "ncep_gfs_global", name: "NOAA GFS", label: "GFS", weights: [2, 3] },
  { id: "icon_global", name: "DWD ICON", label: "ICON", weights: [2, 3] },
  { id: "ukmo_global_deterministic_10km", name: "UK Met Office", label: "UKMO", weights: [2, 3] },
];
export const WINDOWS = [
  { hours: 24, label: "24 hours" },
  { hours: 72, label: "3 days" },
  { hours: 120, label: "5 days" },
  { hours: 168, label: "7 days" },
];
export const HOUR = 3600;
export const FORECAST_WINDOWS = [...WINDOWS.map(({ hours }) => hours), 48];
// Include the UTC hours needed to finish the fifteenth Eastern day.
const FORECAST_DAYS = 16;
const easternDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", dateStyle: "short" });
export const WIND_HOLD_MPH = 40;
export const ELEVATIONS = ["summit", "base"];
export const FIELDS = [
  "temperature_2m", "precipitation", "snowfall", "snowfall_water_equivalent",
  "freezing_level_height", "snowfall_height", "wind_gusts_10m", "wind_speed_10m", "wind_direction_10m",
  "snowfall_probability", "rain_probability", "freezing_rain_probability", "ice_pellets_probability", "cloud_cover",
];

const value = (v) => Number.isFinite(v) ? v : null;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const maxOf = (a, b) => a == null ? b : b == null ? a : Math.max(a, b);
const toInches = (mm) => mm / 25.4;

export function pointsFor(resorts = RESORTS) {
  return resorts.flatMap((resort) => ELEVATIONS.map((level) => {
    const point = resort[level + "Point"] ?? resort;
    return { lat: point.lat, lon: point.lon, elevation: ftToMeters(resort[level]) };
  }));
}

export function forecastUrl(resorts = RESORTS) {
  const points = pointsFor(resorts);
  const params = new URLSearchParams({
    latitude: points.map((point) => point.lat).join(","),
    longitude: points.map((point) => point.lon).join(","),
    elevation: points.map((point) => point.elevation).join(","),
    models: MODELS.map(({ id }) => id).join(","),
    hourly: FIELDS.join(","),
    timezone: "GMT",
    timeformat: "unixtime",
    past_days: "1",
    forecast_days: String(FORECAST_DAYS),
    wind_speed_unit: "mph",
  });
  return new URL("https://api.open-meteo.com/v1/forecast?" + params);
}

export function snowRatio(tempC) {
  if (tempC >= -1) return 7;
  if (tempC >= -4) return 10;
  if (tempC >= -8) return 13;
  if (tempC >= -16) return 16;
  return 12;
}

export function mountainHour(fields, elevationM, nativeSnowfall = false) {
  const temp = value(fields.temperature_2m);
  const liquid = value(fields.precipitation);
  if (temp == null || liquid == null || liquid < 0) return null;

  const freezingLevel = value(fields.freezing_level_height);
  const snowline = value(fields.snowfall_height) ?? (freezingLevel == null ? null : freezingLevel - 250);
  const nativeDepth = nativeSnowfall ? value(fields.snowfall) : null;
  const nativeSwe = value(fields.snowfall_water_equivalent);
  const temperatureFraction = clamp((2 - temp) / 3, 0, 1);
  const lineFraction = snowline == null ? temperatureFraction : clamp((elevationM - snowline + 125) / 250, 0, 1);
  // A cold surface beneath a high snow line can signal warm air aloft.
  const phase = Math.min(temperatureFraction, lineFraction);
  const modelFraction = nativeSwe == null || liquid === 0 ? phase : clamp(nativeSwe / liquid, 0, 1);
  const snowFraction = phase === 0 ? 0 : phase === 1 && modelFraction === 1 ? 1 : (phase + modelFraction) / 2;
  const solid = liquid * snowFraction;
  const slr = nativeDepth > 0 && nativeSwe > 0.1 ? clamp(nativeDepth * 10 / nativeSwe, 4, 25) : snowRatio(temp);
  // Keep the native NBM depth when its phase matches the local point.
  const snow = nativeDepth != null && ((nativeSwe > 0 && Math.abs(solid - nativeSwe) <= 0.05)
    || (nativeDepth === 0 && solid === 0))
    ? nativeDepth / 2.54
    : toInches(solid) * slr;

  return {
    snow,
    rain: toInches(liquid - solid),
    swe: toInches(solid),
    temp: temp * 1.8 + 32,
    wind: value(fields.wind_speed_10m),
    direction: value(fields.wind_direction_10m),
    gust: value(fields.wind_gusts_10m),
    cloud: value(fields.cloud_cover),
    freezing: freezingLevel == null ? null : freezingLevel / 0.3048,
    snowline: snowline == null ? null : snowline / 0.3048,
    snowChance: nativeSnowfall ? value(fields.snowfall_probability) : null,
    rainChance: nativeSnowfall ? value(fields.rain_probability) : null,
    iceChance: nativeSnowfall ? maxOf(value(fields.ice_pellets_probability), value(fields.freezing_rain_probability)) : null,
  };
}

export function modelWeight(model, hour) {
  if (hour >= (model.hours ?? Infinity)) return 0;
  return model.weights[hour < 48 ? 0 : 1];
}

// Average bearings as vectors so winds from 350° and 10° point north.
function windBearing(samples) {
  let x = 0;
  let y = 0;
  for (const { wind, direction, weight } of samples) {
    if (!wind || direction == null) continue;
    const radians = direction * Math.PI / 180;
    x += wind * weight * Math.cos(radians);
    y += wind * weight * Math.sin(radians);
  }
  return Math.hypot(x, y) < 1e-8 ? null : (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

export function blendHour(rows, hour) {
  const samples = rows.flatMap((row, index) => {
    const weight = modelWeight(MODELS[index], hour);
    return row && weight ? [{ ...row, weight }] : [];
  });
  if (!samples.length) return null;
  const mean = (key) => {
    let sum = 0;
    let weights = 0;
    for (const sample of samples) {
      if (sample[key] == null) continue;
      sum += sample[key] * sample.weight;
      weights += sample.weight;
    }
    return weights ? sum / weights : null;
  };
  return {
    snow: mean("snow"), rain: mean("rain"), swe: mean("swe"), temp: mean("temp"),
    wind: mean("wind"), direction: windBearing(samples),
    freezing: mean("freezing"), snowline: mean("snowline"), gust: mean("gust"), cloud: mean("cloud"),
    snowChance: mean("snowChance"), rainChance: mean("rainChance"), iceChance: mean("iceChance"),
    count: samples.length,
  };
}

function total(remaining, hours, key) {
  return remaining.slice(0, hours).reduce((acc, row) => {
    if (row?.[key] == null) return acc;
    return { sum: acc.sum + row[key], count: acc.count + 1 };
  }, { sum: 0, count: 0 });
}

export function summarizeWindow(series, modelSeries, hours) {
  const snow = total(series, hours, "snow");
  const rain = total(series, hours, "rain");
  const swe = total(series, hours, "swe");
  const totals = modelSeries.map((rows) => total(rows, hours, "snow"));
  const full = totals.filter((item) => item.count === hours).map((item) => item.sum);
  const spread = full.length >= 2 ? [Math.min(...full), Math.max(...full)] : null;
  const width = spread ? spread[1] - spread[0] : Infinity;
  const blend = snow.count ? round1(snow.sum) : null;
  let range = null;
  if (spread && snow.count === hours) {
    const lower = Math.max(0, blend - 2);
    range = [
      round1(Math.max(lower, Math.min(blend, spread[0]))),
      round1(Math.min(lower + 4, Math.max(blend, spread[1]))),
    ];
  }
  const relativeWidth = width / Math.max(snow.sum, 1);
  const agreement = !spread || snow.count !== hours ? "Limited"
    : width >= 2 && relativeWidth > 0.85 ? "Low"
    : full.length >= 3 && hours <= 120 && (width <= 1 || relativeWidth <= 0.45) ? "High" : "Medium";
  const phase = series.slice(0, hours).reduce((risk, row) => ({
    gust: maxOf(risk.gust, row?.gust ?? null),
    snowChance: maxOf(risk.snowChance, row?.snowChance ?? null),
    rainChance: maxOf(risk.rainChance, row?.rainChance ?? null),
    iceChance: maxOf(risk.iceChance, row?.iceChance ?? null),
  }), { gust: null, snowChance: null, rainChance: null, iceChance: null });
  const snowy = snow.sum >= 0.2 && swe.sum > 0;
  return {
    snow: blend,
    range,
    coverage: snow.count,
    rain: rain.count ? Math.round(rain.sum * 100) / 100 : null,
    slr: snowy ? round1(snow.sum / swe.sum) : null,
    agreement, spread: spread?.map(round1) ?? null, models: full.length,
    totals: MODELS.map(({ id, name }, i) => ({
      id, name,
      snow: totals[i]?.count ? round1(totals[i].sum) : null,
      hours: totals[i]?.count ?? 0,
    })),
    ...phase,
  };
}

function packHour(row) {
  return row && {
    snow: Math.round(row.snow * 100) / 100,
    rain: Math.round(row.rain * 100) / 100,
    temp: Math.round(row.temp),
    wind: row.wind, direction: row.direction, freezing: row.freezing,
    gust: row.gust == null ? null : Math.round(row.gust),
    cloud: row.cloud,
    snowChance: row.snowChance,
    rainChance: row.rainChance,
    iceChance: row.iceChance,
  };
}

// A partial day of regional guidance cannot be compared with a full day.
function completeSnow(rows, first, end) {
  let sum = 0;
  for (let i = first; i < end; i++) {
    if (rows[i]?.snow == null) return null;
    sum += rows[i].snow;
  }
  return sum;
}

export function comparisonRows(days, now = Date.now()) {
  const today = easternDate.format(now);
  const offset = days.findIndex(day => easternDate.format(day.time) === today);
  const visible = offset < 0 ? [] : days.slice(offset, offset + 5);
  const models = [{ id: "blend", label: "Blend" }, ...MODELS];
  return models.map(({ id, label }) => {
    const daily = Array.from({ length: 5 }, (_, i) => visible[i]?.snowByModel?.[id] ?? null);
    const total = daily.every(Number.isFinite) ? daily.reduce((sum, amount) => sum + amount, 0) : null;
    return { id, label, daily, total };
  });
}

function packDays(series, start, current, models) {
  const days = new Map();
  const temperatures = new Map();
  function addTemperature(time, hour) {
    if (!hour) return;
    const date = easternDate.format(time);
    if (!temperatures.has(date)) temperatures.set(date, []);
    temperatures.get(date).push(hour.temp);
  }
  addTemperature((start - HOUR) * 1000, current);
  series.forEach((hour, i) => {
    const timestamp = (start + i * HOUR) * 1000;
    // A midnight accumulation belongs to the day ending at midnight.
    const time = timestamp - 1;
    const date = easternDate.format(time);
    if (!days.has(date)) days.set(date, { time, hours: [], first: i });
    days.get(date).end = i + 1;
    if (hour) days.get(date).hours.push(hour);
    addTemperature(timestamp, hour);
  });
  const available = [...days].slice(0, 15);
  while (available.length && !available.at(-1)[1].hours.length) available.pop();
  return available.map(([date, { time, hours, first, end }], index) => {
    // A sixth day lets a cached comparison cross Eastern midnight.
    const complete = easternDate.format((start + end * HOUR) * 1000 - 1) !== date;
    let snowByModel;
    if (models && index < 6 && complete) {
      snowByModel = { blend: completeSnow(series, first, end) };
      MODELS.forEach(({ id }, i) => {
        snowByModel[id] = completeSnow(models[i], first, end);
      });
    }
    const temps = temperatures.get(date) ?? [];
    const clouds = hours.map(({ cloud }) => cloud).filter((cloud) => cloud != null);
    return {
      time, snowByModel,
      low: temps.length ? Math.round(Math.min(...temps)) : null,
      high: temps.length ? Math.round(Math.max(...temps)) : null,
      snow: hours.length ? round1(hours.reduce((sum, hour) => sum + hour.snow, 0)) : null,
      rain: hours.length ? Math.round(hours.reduce((sum, hour) => sum + hour.rain, 0) * 100) / 100 : null,
      cloud: clouds.length ? clouds.reduce((sum, cloud) => sum + cloud, 0) / clouds.length : null,
    };
  });
}

function packPoint(item, start, elevationM, summit) {
  const hourly = item.hourly;
  if (!Array.isArray(hourly?.time) || !hourly.time.length || !Number.isFinite(hourly.time[0])) {
    throw new Error("Open-Meteo returned an invalid hourly grid");
  }
  const indices = new Map(hourly.time.map((time, index) => [time, index]));
  const count = Math.ceil((hourly.time.at(-1) + HOUR - start) / HOUR);
  if (count <= 0 || count > FORECAST_DAYS * 24) throw new Error("Hourly grid is outside the forecast horizon");
  const readers = MODELS.map((model) => {
    const fields = FIELDS.map((field) => [field, hourly[field + "_" + model.id]]);
    return (lead) => {
      if (lead >= (model.hours ?? Infinity)) return null;
      const index = indices.get(start + lead * HOUR);
      if (index == null) return null;
      const data = Object.fromEntries(fields.map(([field, values]) => [field, values?.[index]]));
      return mountainHour(data, elevationM, model.nativeSnowfall);
    };
  });
  const allModels = readers.map((read) => Array.from({ length: count }, (_, lead) => read(lead)));
  const series = Array.from({ length: count }, (_, i) => blendHour(allModels.map((rows) => rows[i]), i));
  const past = Array.from({ length: 24 }, (_, i) => blendHour(readers.map((read) => read(i - 24)), 0));
  const current = past.at(-1);
  const recent = total(past, 24, "snow");
  return {
    current: packHour(current),
    // Match the 120-hour total even when a forecast starts halfway through a day.
    nextFive: Array.from({ length: 5 }, (_, day) => completeSnow(series, day * 24, (day + 1) * 24)),
    last24: recent.count === 24 ? round1(recent.sum) : null,
    windows: Object.fromEntries(FORECAST_WINDOWS.map((hours) => [hours, summarizeWindow(series, allModels, hours)])),
    // Keep enough hours for a full strip even when serving a saved snapshot.
    timeline: series.slice(0, 30).map(packHour),
    days: packDays(series, start, current, summit ? allModels : null),
  };
}

export function packForecast(payload, nowMs = Date.now(), resorts = RESORTS) {
  const locations = Array.isArray(payload) ? payload : [payload];
  const points = pointsFor(resorts);
  if (locations.length !== points.length) throw new Error("Open-Meteo location count changed");
  const start = Math.floor(nowMs / (HOUR * 1000)) * HOUR + HOUR;
  const packed = locations.map((item, index) => {
    if (!item || !Number.isFinite(item.elevation) || Math.abs(item.elevation - points[index].elevation) > 2) {
      throw new Error("Open-Meteo returned an unexpected location elevation");
    }
    return packPoint(item, start, points[index].elevation, index % 2 === 0);
  });
  if (packed.every((point) => point.windows[24].coverage === 0)) throw new Error("Open-Meteo returned no near-term forecasts");
  return {
    generatedAt: nowMs, start,
    resorts: resorts.map((resort, index) => ({
      name: resort.name, summit: packed[index * 2], base: packed[index * 2 + 1],
    })),
  };
}
