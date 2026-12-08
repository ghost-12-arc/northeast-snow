export const RESORTS = [
  { name: "Stowe", state: "VT", base: 1559, summit: 4395, lat: 44.5303, lon: -72.7814 },
  { name: "Okemo", state: "VT", base: 1144, summit: 3344, lat: 43.4018, lon: -72.717 },
  { name: "Mount Snow", state: "VT", base: 1900, summit: 3600, lat: 42.9602, lon: -72.9204 },
  { name: "Killington", state: "VT", base: 1165, summit: 4241, lat: 43.6045, lon: -72.8201 },
  { name: "Sugarbush", state: "VT", base: 1483, summit: 4083, lat: 44.1358, lon: -72.8944 },
  { name: "Jay Peak", state: "VT", base: 1815, summit: 3968, lat: 44.9379, lon: -72.5045 },
  { name: "Attitash", state: "NH", base: 600, summit: 2350, lat: 44.0828, lon: -71.2294 },
  { name: "Wildcat", state: "NH", base: 1950, summit: 4062, lat: 44.2636, lon: -71.2392 },
  { name: "Mount Sunapee", state: "NH", base: 1230, summit: 2743, lat: 43.3312, lon: -72.0801 },
  { name: "Crotched Mountain", state: "NH", base: 1050, summit: 2066, lat: 42.9984, lon: -71.8737 },
  { name: "Loon", state: "NH", base: 860, summit: 3050, lat: 44.0364, lon: -71.6214 },
  { name: "Sunday River", state: "ME", base: 800, summit: 3150, lat: 44.4734, lon: -70.8569 },
  { name: "Sugarloaf", state: "ME", base: 1417, summit: 4237, lat: 45.0314, lon: -70.3131 },
  { name: "Pleasant Mountain", state: "ME", base: 600, summit: 1900, lat: 44.0589, lon: -70.8161 },
];

export const REAL_MODELS = [
  { id: "ecmwf_ifs", api: "ecmwf_ifs", label: "Euro", shortLabel: "Euro", horizon: "15-day", days: 15, resolution: "9 km", cycle: "6h" },
  { id: "gfs_seamless", api: "gfs_seamless", label: "GFS", shortLabel: "GFS", horizon: "16-day", days: 16, resolution: "13–25 km", cycle: "6h" },
  { id: "nbm_conus", api: "ncep_nbm_conus", label: "NBM", shortLabel: "NBM", horizon: "11-day", days: 11, resolution: "2.5 km", cycle: "1h" },
  { id: "gem_seamless", api: "gem_seamless", label: "GEM", shortLabel: "GEM", horizon: "10-day", days: 10, resolution: "15 km", cycle: "12h" },
];

export const MODELS = [
  { id: "consensus", api: null, label: "Consensus", shortLabel: "Consensus", horizon: "16-day", days: 16 },
  ...REAL_MODELS,
];

export const REAL_MODEL_IDS = REAL_MODELS.map((m) => m.id);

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

export function median(values) {
  const nums = values.map(finite).filter((v) => v != null).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  if (nums.length % 2 === 1) return nums[mid];
  return (nums[mid - 1] + nums[mid]) / 2;
}

export function sumSnow(arr, n) {
  if (!arr) return null;
  const limit = Math.min(n == null ? arr.length : n, arr.length);
  let total = 0;
  let any = false;
  for (let i = 0; i < limit; i++) {
    const v = finite(arr[i]);
    if (v == null) continue;
    any = true;
    total += v;
  }
  return any ? round1(total) : null;
}

export function weekendSnow(dates, snow) {
  let total = 0;
  let started = false;
  let any = false;
  for (let i = 0; i < Math.min(dates.length, 8); i++) {
    const dow = new Date(dates[i] + "T12:00:00").getDay();
    if (dow === 5 || dow === 6 || dow === 0) {
      started = true;
      const v = finite(snow[i]);
      if (v == null) continue;
      any = true;
      total += v;
    } else if (started) {
      break;
    }
  }
  return any ? round1(total) : null;
}

export function fmt(v) {
  if (v == null || !Number.isFinite(v)) return null;
  const n = round1(v);
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function snowText(v) {
  const s = fmt(v);
  return s == null ? "—" : s + '"';
}

export function modelById(id) {
  return MODELS.find((m) => m.id === id) || MODELS[0];
}

export function computeConsensusSeries(pack, modelIds = REAL_MODEL_IDS) {
  if (!pack) return { dates: [], snow: [], tMax: [], tMin: [], modelCount: [], min: [], max: [] };
  let dates = [];
  for (const id of modelIds) {
    if (pack[id] && Array.isArray(pack[id].dates) && pack[id].dates.length > dates.length) {
      dates = pack[id].dates;
    }
  }
  const len = dates.length;
  const snow = [];
  const tMax = [];
  const tMin = [];
  const modelCount = [];
  const min = [];
  const max = [];

  for (let i = 0; i < len; i++) {
    const daySnow = [];
    const dayMax = [];
    const dayMin = [];
    for (const id of modelIds) {
      const s = pack[id];
      if (!s) continue;
      const sv = finite(s.snow?.[i]);
      if (sv != null) daySnow.push(sv);
      const hx = finite(s.tMax?.[i]);
      if (hx != null) dayMax.push(hx);
      const hn = finite(s.tMin?.[i]);
      if (hn != null) dayMin.push(hn);
    }
    const medSnow = median(daySnow);
    const medMax = median(dayMax);
    const medMin = median(dayMin);
    snow.push(medSnow == null ? null : round1(medSnow));
    tMax.push(medMax == null ? null : Math.round(medMax));
    tMin.push(medMin == null ? null : Math.round(medMin));
    modelCount.push(daySnow.length);
    min.push(daySnow.length ? round1(Math.min(...daySnow)) : null);
    max.push(daySnow.length ? round1(Math.max(...daySnow)) : null);
  }
  return { dates, snow, tMax, tMin, modelCount, min, max };
}

export function seriesOf(pack, modelId) {
  if (modelId === "consensus") return computeConsensusSeries(pack);
  return pack && pack[modelId] ? pack[modelId] : { dates: [], snow: [], tMax: [], tMin: [] };
}

export function metrics(series) {
  const dates = series.dates || [];
  const snow = series.snow || [];
  const snow16 = sumSnow(snow, 16);
  const lateSnow = snow.length > 10 ? sumSnow(snow.slice(10), 6) : null;
  const lateShare = snow16 && snow16 > 0 && lateSnow != null ? lateSnow / snow16 : 0;
  return {
    snow48: sumSnow(snow, 2),
    snow7: sumSnow(snow, 7),
    snow16,
    weekend: weekendSnow(dates, snow),
    lateSnow,
    lateShare,
  };
}

export function computeModelAgreement(pack, modelIds = REAL_MODEL_IDS) {
  const totals = [];
  for (const id of modelIds) {
    const t = sumSnow(pack?.[id]?.snow, 16);
    if (t != null) totals.push({ id, total: t });
  }
  if (totals.length < 2) {
    return { min: totals[0]?.total ?? null, max: totals[0]?.total ?? null, count: totals.length, disagree: false, totals };
  }
  const vals = totals.map((t) => t.total);
  const min = round1(Math.min(...vals));
  const max = round1(Math.max(...vals));
  const disagree = max > 2 * Math.max(min, 0.5) && (max - min) >= 2;
  return { min, max, count: totals.length, disagree, totals };
}

export function formatRangeOrComparison(pack, selectedModelId) {
  if (selectedModelId === "consensus") {
    const ag = computeModelAgreement(pack);
    if (ag.count < 2) return { text: "", disagree: false };
    return {
      text: `${fmt(ag.min)}"–${fmt(ag.max)}" across ${ag.count} models`,
      disagree: ag.disagree,
    };
  }
  const model = modelById(selectedModelId);
  const consensusTotal = sumSnow(computeConsensusSeries(pack).snow, 16);
  if (consensusTotal == null) return { text: model.shortLabel, disagree: false };
  return {
    text: `${model.shortLabel} · Consensus ${fmt(consensusTotal)}"`,
    disagree: false,
  };
}

export function packPoint(item) {
  const daily = (item && item.daily) || {};
  const dates = daily.time || [];
  const packed = {};
  REAL_MODELS.forEach((model) => {
    const snow = daily["snowfall_sum_" + model.api] || [];
    const tMax = daily["temperature_2m_max_" + model.api] || [];
    const tMin = daily["temperature_2m_min_" + model.api] || [];
    packed[model.id] = {
      dates,
      snow: snow.map(finite),
      tMax: tMax.map((v) => { const n = finite(v); return n == null ? null : Math.round(n); }),
      tMin: tMin.map((v) => { const n = finite(v); return n == null ? null : Math.round(n); }),
    };
  });
  return packed;
}
