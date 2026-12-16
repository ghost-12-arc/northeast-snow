import { forecastUrl, packForecast, pointsFor } from "../forecast.js";
import { getSeasonDateRange, packArchiveResortItem, recentSnowfall } from "../forecast-math.js";
import { RESORTS } from "../resorts.js";

const MINUTE = 60_000;

export async function fetchWeather(url) {
  if (process.env.OPEN_METEO_API_KEY) {
    url.hostname = "customer-" + url.hostname;
    url.searchParams.set("apikey", process.env.OPEN_METEO_API_KEY);
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(18_000) });
  if (!response.ok) throw new Error("Weather provider returned " + response.status);
  return response.json();
}

export function archiveUrl(nowMs = Date.now()) {
  const { startDate } = getSeasonDateRange(nowMs);
  const { days } = recentSnowfall([], nowMs);
  const points = pointsFor();
  const params = new URLSearchParams({
    latitude: points.map(({ lat }) => lat).join(","),
    longitude: points.map(({ lon }) => lon).join(","),
    elevation: points.map(({ elevation }) => elevation).join(","),
    start_date: startDate < days[6].date ? startDate : days[6].date,
    end_date: days[0].date,
    daily: "snowfall_sum,rain_sum,temperature_2m_max,temperature_2m_min",
    timezone: "America/New_York",
    temperature_unit: "fahrenheit",
    precipitation_unit: "inch",
  });
  return new URL("https://archive-api.open-meteo.com/v1/archive?" + params);
}

async function loadArchive() {
  const now = Date.now();
  const { startDate } = getSeasonDateRange(now);
  const locations = await fetchWeather(archiveUrl(now));
  if (!Array.isArray(locations) || locations.length !== RESORTS.length * 2) {
    throw new Error("Open-Meteo archive location count changed");
  }
  return {
    generatedAt: now,
    resorts: RESORTS.map(({ name }, i) => {
      const { summit, base } = packArchiveResortItem(locations[i * 2], locations[i * 2 + 1], startDate);
      return {
        name,
        summit: { ...summit, past7Days: recentSnowfall(summit.last30Days, now) },
        base: { ...base, past7Days: recentSnowfall(base.last30Days, now) },
      };
    }),
  };
}

export function cachedSource(load, ttl, staleLimit, now = Date.now) {
  let snapshot;
  let pending;
  let refreshedAt = 0;
  let retryAt = 0;
  return async function get() {
    if (snapshot && now() - refreshedAt < ttl) return { data: snapshot, stale: false };
    if (now() < retryAt) {
      if (snapshot && now() - refreshedAt <= staleLimit) return { data: snapshot, stale: true };
      throw new Error("Weather provider is cooling down");
    }
    if (!pending) {
      pending = Promise.resolve().then(load).then((result) => {
        snapshot = result;
        refreshedAt = now();
        return { data: result, stale: false };
      }).catch((error) => {
        retryAt = now() + MINUTE;
        if (snapshot && now() - refreshedAt <= staleLimit) return { data: snapshot, stale: true };
        throw error;
      }).finally(() => { pending = undefined; });
    }
    return pending;
  };
}

export function weatherHandler(load, freshMinutes, staleMinutes) {
  const source = cachedSource(load, freshMinutes * MINUTE, staleMinutes * MINUTE);
  return async function handle(request, response) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.setHeader("Allow", "GET, HEAD");
      response.writeHead(405).end();
      return;
    }
    // Keep query-string variants from creating new CDN cache keys.
    if (request.url.includes("?")) {
      response.setHeader("Location", request.url.split("?")[0]);
      response.writeHead(308).end();
      return;
    }
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    try {
      const { data, stale } = await source();
      response.setHeader("Cache-Control", "public, max-age=60");
      const age = Math.max(0, (Date.now() - data.generatedAt) / 1000);
      const fresh = Math.max(0, freshMinutes * 60 - Math.ceil(age));
      const revalidate = stale ? 0 : Math.min(staleMinutes * 60, freshMinutes * 60);
      response.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=" + fresh + ", stale-while-revalidate=" + revalidate);
      response.end(request.method === "HEAD" ? undefined : JSON.stringify({ ...data, stale }));
    } catch {
      response.setHeader("Cache-Control", "no-store");
      response.setHeader("Retry-After", "60");
      response.writeHead(503).end(request.method === "HEAD" ? undefined : JSON.stringify({ error: "Weather data is temporarily unavailable." }));
    }
  };
}

export const forecastHandler = weatherHandler(async () => packForecast(await fetchWeather(forecastUrl())), 120, 360);
export const archiveHandler = weatherHandler(loadArchive, 720, 2880);
