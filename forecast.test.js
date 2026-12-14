import assert from "node:assert/strict";
import test from "node:test";
import { FIELDS, HOUR, MODELS, blendHour, forecastUrl, mountainHour, packForecast, pointsFor, summarizeWindow } from "./forecast.js";
import { RESORTS } from "./resorts.js";
import { cachedSource } from "./server/weather.js";

const first = Date.parse("2026-12-13T00:00:00Z") / 1000;
const secondResort = RESORTS.slice(0, 2);

function point(elevation, { cold, limit = 338 } = {}) {
  const stats = {
    temperature_2m: cold ? -9 : 3,
    precipitation: 1.5,
    snowfall: cold ? 1.8 : 0,
    snowfall_water_equivalent: cold ? 1.4 : 0,
    freezing_level_height: 800,
    snowfall_height: 650,
    wind_gusts_10m: cold ? 44 : 20,
    snowfall_probability: cold ? 70 : 10,
    rain_probability: cold ? 20 : 80,
    ice_pellets_probability: 5,
    freezing_rain_probability: 10,
    cloud_cover: 90,
  };
  const hourly = { time: Array.from({ length: 192 }, (_, i) => first + i * HOUR) };
  for (const [i, model] of MODELS.entries()) {
    const modelLength = Math.min([264, 84, 240, 360, 384][i], limit);
    for (const field of FIELDS) hourly[field + "_" + model.id] = hourly.time.map((_, h) => h < modelLength ? stats[field] : null);
  }
  return { elevation, hourly };
}

test("batches every resort summit and base in one ordered URL with explicit meters", () => {
  const url = forecastUrl();
  const params = url.searchParams;
  assert.equal(params.get("models"), MODELS.map(({ id }) => id).join(","));
  assert.equal(params.get("elevation").split(",").length, 28);
  assert.equal(params.get("latitude").split(",").length, 28);
  assert.deepEqual(params.get("elevation").split(",").slice(0, 2), ["1105", "390"]);
  assert.equal(params.get("timeformat"), "unixtime");
  assert.equal(params.get("forecast_days"), "8");
});

test("forecasts independently use base and summit temperatures and winds", () => {
  const results = pointsFor(secondResort).map(({ elevation }, i) => point(elevation, { cold: i % 2 === 0 }));
  const book = packForecast(results, (first + 8.5 * HOUR) * 1000, secondResort);
  assert.equal(book.start, first + 9 * HOUR);
  assert.equal(book.resorts[0].summit.windows[24].coverage, 24);
  assert.ok(book.resorts[0].summit.windows[24].snow > 18);
  assert.equal(book.resorts[0].base.windows[24].snow, 0);
  assert.equal(book.resorts[0].base.windows[24].gust, 20);
  assert.equal(book.resorts[0].summit.windows[24].gust, 44);
  assert.equal(book.resorts[0].base.windows[24].rainChance, 80);
  assert.equal(book.resorts[0].summit.current.temp, 16);
  assert.equal(book.resorts[0].base.timeline[0].temp, 37);
  assert.equal(book.resorts[0].base.timeline[0].rainChance, 80);
  assert.equal(book.resorts[0].base.timeline.length, 30);
  assert.equal(book.resorts[0].summit.windows[168].totals[1].hours, 75);
  assert.equal(book.resorts[0].summit.windows[168].models, 4);
});

test("the seven-day view starts on the local date and keeps rolling totals separate", () => {
  const results = pointsFor(secondResort).map(({ elevation }) => point(elevation, { cold: true }));
  const now = Date.parse("2026-12-13T04:55:00Z");
  const book = packForecast(results, now, secondResort);
  const { days, windows } = book.resorts[0].summit;
  assert.equal(days.length, 7);
  assert.equal(new Date(days[0].time).toISOString(), "2026-12-13T04:59:59.999Z");
  assert.deepEqual([days[0].low, days[0].high], [16, 16]);
  assert.ok(days[0].snow < days[1].snow);
  assert.equal(windows[168].coverage, 168);
});

test("snowfall accounts for native NBM depth and caps warm rain", () => {
  const cold = mountainHour({
    temperature_2m: -7, precipitation: 2, snowfall: 3,
    snowfall_water_equivalent: 2, snowfall_probability: 95, freezing_level_height: 400,
  }, 1200, true);
  assert.equal(cold.snow, 3 / 2.54);
  assert.equal(cold.rain, 0);
  assert.equal(cold.snowChance, 95);

  const warm = mountainHour({ temperature_2m: 3, precipitation: 2, snowfall: 3, snowfall_water_equivalent: 2 }, 500, true);
  assert.equal(warm.snow, 0);
  assert.equal(warm.rain, 2 / 25.4);
  assert.equal(warm.freezing, null);
  assert.equal(mountainHour({ precipitation: 2 }, 500), null);
});

test("regional weights dominate early and GFS remains available for extended trends", () => {
  const samples = [1, 2, 3, 20, 99].map((snow) => ({ snow }));
  assert.equal(blendHour(samples, 0).count, 4);
  assert.ok(blendHour(samples, 0).snow < 6);
  assert.equal(blendHour(samples, 84).count, 4);
  assert.equal(blendHour(samples, 242).snow, (20 * 3 + 99 * 2) / 5);
  assert.equal(blendHour([null, null, null, null, samples[4]], 300).snow, 99);
});

test("spread ignores partial models and compares equal forecast windows", () => {
  const rows = (n, snow) => Array.from({ length: n }, () => ({ snow, rain: 0, swe: 0.02 }));
  const result = summarizeWindow(rows(24, 1), [rows(24, 0.95), rows(24, 1), rows(24, 1.05), rows(4, 0)], 24);
  assert.equal(result.agreement, "High");
  assert.equal(result.models, 3);
  assert.deepEqual(result.spread, [22.8, 25.2]);
  assert.equal(result.totals[3].hours, 4);
  assert.equal(summarizeWindow(rows(24, 0.1), [rows(24, 0.01), rows(24, .6)], 24).agreement, "Low");
  assert.equal(summarizeWindow(rows(15, 0), [rows(24, 0), rows(24, 0)], 24).agreement, "Limited");
  assert.equal(summarizeWindow([], [], 24).snow, null);
});

test("bad upstream grids fail clearly", () => {
  assert.throws(() => packForecast([], first * 1000, secondResort), /location count/);
  const results = pointsFor(secondResort).map(({ elevation }) => point(elevation, { cold: true }));
  results[2].elevation = 10;
  assert.throws(() => packForecast(results, first * 1000, secondResort), /location elevation/);
});

test("warm cache coalesces clients and falls back to stale data at most until the stale limit", async () => {
  let current = 0;
  let calls = 0;
  const cached = cachedSource(async () => {
    calls++;
    if (calls > 1) throw new Error("upstream offline");
    return { generatedAt: current };
  }, 100, 1000, () => current);
  assert.deepEqual(await Promise.all([cached(), cached()]), Array(2).fill({ data: { generatedAt: 0 }, stale: false }));
  assert.equal(calls, 1);
  current = 101;
  assert.equal((await cached()).stale, true);
  await cached();
  assert.equal(calls, 2);
  current = 1001;
  await assert.rejects(cached, /cooling down/);
});
