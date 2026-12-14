export function ftToMeters(ft) {
  return Math.round(ft * 0.3048);
}

export function finite(v) {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function round1(v) {
  return Math.round(v * 10) / 10;
}

export function round2(v) {
  return Math.round(v * 100) / 100;
}

function easternDate(nowMs) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(nowMs));
}

export function getSeasonDateRange(nowMs = Date.now()) {
  const todayStr = easternDate(nowMs);
  const [yearStr, monthStr] = todayStr.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const seasonYear = month >= 11 ? year : year - 1;
  const startDate = `${seasonYear}-11-01`;

  // Yesterday in America/New_York
  const yesterday = new Date(todayStr + "T12:00:00Z");
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const endDate = yesterday.toISOString().slice(0, 10);
  return {
    startDate,
    endDate: endDate < startDate ? startDate : endDate,
  };
}

export function packArchiveDaily(daily, seasonStart) {
  const times = (daily && daily.time) || [];
  const snowArr = (daily && daily.snowfall_sum) || [];
  const rainArr = (daily && daily.rain_sum) || [];
  const tMaxArr = (daily && daily.temperature_2m_max) || [];
  const tMinArr = (daily && daily.temperature_2m_min) || [];

  const rows = [];
  for (let i = 0; i < times.length; i++) {
    const s = finite(snowArr[i]);
    const r = finite(rainArr[i]);
    const hi = finite(tMaxArr[i]);
    const lo = finite(tMinArr[i]);
    if (s == null && hi == null && lo == null) continue;
    rows.push({
      date: times[i],
      snow: s == null ? null : round1(s),
      rain: r == null ? 0 : round2(r),
      tMax: hi == null ? null : Math.round(hi),
      tMin: lo == null ? null : Math.round(lo),
    });
  }

  const last24h = rows.at(-1)?.snow ?? 0;
  const last7Days = rows.slice(-7);
  const last7d = round1(last7Days.reduce((acc, d) => acc + (d.snow ?? 0), 0));
  const seasonTotal = round1(rows.reduce((acc, d) => acc + (!seasonStart || d.date >= seasonStart ? d.snow ?? 0 : 0), 0));
  const last30Days = rows.slice(-30).map((d) => ({ date: d.date, snow: d.snow, rain: d.rain }));

  return {
    last24h,
    last7d,
    seasonTotal,
    last7Days,
    last30Days,
  };
}

export function recentSnowfall(rows, nowMs = Date.now()) {
  const end = Date.parse(easternDate(nowMs) + "T12:00:00Z") - 86_400_000;
  const byDate = new Map(rows.map(({ date, snow }) => [date, snow]));
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(end - i * 86_400_000).toISOString().slice(0, 10);
    return { date, snow: byDate.get(date) ?? null };
  });
  const available = days.filter(({ snow }) => Number.isFinite(snow));
  return {
    days,
    total: available.length ? round1(available.reduce((sum, { snow }) => sum + snow, 0)) : null,
    count: available.length,
  };
}

export function packArchiveResortItem(summitItem, baseItem, seasonStart) {
  return {
    summit: packArchiveDaily(summitItem && summitItem.daily, seasonStart),
    base: packArchiveDaily(baseItem && baseItem.daily, seasonStart),
  };
}

export function formatSnow(inches, unitSystem = "in") {
  const v = finite(inches);
  if (v == null) return "—";
  if (unitSystem === "metric") {
    const cm = round1(v * 2.54);
    return (Number.isInteger(cm) ? String(cm) : cm.toFixed(1)) + " cm";
  }
  return round1(v) + '"';
}

export function formatRain(inches, unitSystem = "in") {
  const v = finite(inches);
  if (v == null) return "—";
  if (unitSystem === "metric") {
    return Math.round(v * 25.4) + " mm";
  }
  const s = v.toFixed(2).replace(/0$/, "");
  return s + '"';
}

export function formatTemp(tempF, unitSystem = "in") {
  const v = finite(tempF);
  if (v == null) return "—";
  if (unitSystem === "metric") {
    return Math.round((v - 32) * (5 / 9)) + "°";
  }
  return Math.round(v) + "°";
}

export function formatWind(mph, unitSystem = "in") {
  const v = finite(mph);
  if (v == null) return "—";
  if (unitSystem === "metric") {
    return String(Math.round(v * 1.60934));
  }
  return String(Math.round(v));
}

export function windUnitLabel(unitSystem = "in") {
  return unitSystem === "metric" ? "km/h" : "mph";
}

export function formatElev(ft, unitSystem = "in") {
  const v = finite(ft);
  if (v == null) return "—";
  if (unitSystem === "metric") {
    return Math.round(v * 0.3048).toLocaleString() + " m";
  }
  return Math.round(v).toLocaleString() + " ft";
}
