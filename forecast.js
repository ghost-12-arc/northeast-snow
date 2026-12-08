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

export function getWeekendInfo(dates) {
  if (!Array.isArray(dates) || !dates.length) {
    return { indices: [], shortRange: "", daysNote: "Fri–Sun", label: "Weekend (Fri–Sun)" };
  }
  const indices = [];
  let started = false;
  for (let i = 0; i < Math.min(dates.length, 8); i++) {
    const dow = new Date(dates[i] + "T12:00:00").getDay();
    if (dow === 5 || dow === 6 || dow === 0) {
      started = true;
      indices.push(i);
    } else if (started) {
      break;
    }
  }
  if (!indices.length) {
    return { indices: [], shortRange: "", daysNote: "Fri–Sun", label: "Weekend (Fri–Sun)" };
  }
  const d0 = new Date(dates[indices[0]] + "T12:00:00");
  const d1 = new Date(dates[indices[indices.length - 1]] + "T12:00:00");
  const m0 = d0.toLocaleDateString("en-US", { month: "short" });
  const m1 = d1.toLocaleDateString("en-US", { month: "short" });
  const day0 = d0.getDate();
  const day1 = d1.getDate();
  const shortRange = indices.length === 1
    ? `${m0} ${day0}`
    : (m0 === m1 ? `${m0} ${day0}–${day1}` : `${m0} ${day0}–${m1} ${day1}`);
  const w0 = d0.toLocaleDateString("en-US", { weekday: "short" });
  const w1 = d1.toLocaleDateString("en-US", { weekday: "short" });
  const daysNote = indices.length === 1 ? w0 : `${w0}–${w1}`;
  return {
    indices,
    shortRange,
    daysNote,
    label: `Weekend ${shortRange} (${daysNote})`,
  };
}

export function weekendSnow(dates, snow) {
  const { indices } = getWeekendInfo(dates);
  if (!indices.length || !snow) return null;
  let total = 0;
  let any = false;
  for (const i of indices) {
    const v = finite(snow[i]);
    if (v == null) continue;
    any = true;
    total += v;
  }
  return any ? round1(total) : null;
}

export function isPowderDay(series, threshold = 6) {
  const snow = (series && series.snow) || [];
  for (let i = 0; i < Math.min(7, snow.length); i++) {
    const v = finite(snow[i]);
    if (v != null && v >= threshold) return true;
  }
  return false;
}

export function getBestDayIn7d(series) {
  const dates = (series && series.dates) || [];
  const snow = (series && series.snow) || [];
  let bestIdx = -1;
  let bestVal = -1;
  for (let i = 0; i < Math.min(7, dates.length, snow.length); i++) {
    const v = finite(snow[i]);
    if (v != null && v > bestVal) {
      bestVal = v;
      bestIdx = i;
    }
  }
  if (bestIdx === -1 || bestVal < 0.5) {
    return { index: -1, date: null, snow: bestVal > 0 ? round1(bestVal) : 0, label: "Quiet next 7d" };
  }
  const dt = dates[bestIdx];
  const d = new Date(dt + "T12:00:00");
  const dayStr = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  return {
    index: bestIdx,
    date: dt,
    snow: round1(bestVal),
    label: `${dayStr} · ${fmt(bestVal)}"`,
  };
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
    powderDay: isPowderDay(series),
    bestDay: getBestDayIn7d(series),
  };
}

export function sortGlobalResorts(rows, sortBy, elevMode = "summit") {
  const val = (item) => {
    if (sortBy === "elev") return elevMode === "summit" ? item.summit : item.base;
    const v = item.m && item.m[sortBy];
    return v == null ? -1 : v;
  };
  return rows.slice().sort((a, b) => {
    const diff = val(b) - val(a);
    if (diff !== 0) return diff;
    const d7 = (b.m?.snow7 ?? -1) - (a.m?.snow7 ?? -1);
    if (d7 !== 0) return d7;
    return b.summit - a.summit;
  });
}

export function buildHeroCards(rows, weekendInfo) {
  const wkLabel = weekendInfo && weekendInfo.shortRange
    ? `Weekend ${weekendInfo.shortRange} (${weekendInfo.daysNote})`
    : "Weekend (Fri–Sun)";
  if (!rows.length) {
    return [
      { label: "Next 48h", value: "—", sub: "—" },
      { label: wkLabel, value: "—", sub: "—" },
      { label: "7-day", value: "—", sub: "—" },
    ];
  }
  const by48 = sortGlobalResorts(rows, "snow48");
  const byWk = sortGlobalResorts(rows, "weekend");
  const by7 = sortGlobalResorts(rows, "snow7");
  const l48 = by48[0];
  const lWk = byWk[0];
  const l7 = by7[0];

  if (rows.length >= 3 && l48.name === lWk.name && lWk.name === l7.name) {
    const secondWk = byWk.find((r) => r.name !== l7.name) || byWk[1];
    const third7 = by7.find((r) => r.name !== l7.name && r.name !== secondWk.name) || by7[2];
    return [
      {
        label: `All-window leader (7d)`,
        value: snowText(l7.m.snow7),
        sub: `${l7.name} · ${snowText(l48.m.snow48)} 48h · ${snowText(lWk.m.weekend)} wknd`,
        resortName: l7.name,
      },
      {
        label: `#2 ${weekendInfo?.shortRange ? "Wknd " + weekendInfo.shortRange : "Weekend"}`,
        value: snowText(secondWk.m.weekend),
        sub: `${secondWk.name} (${secondWk.state})`,
        resortName: secondWk.name,
      },
      {
        label: "#3 Next 7-day",
        value: snowText(third7.m.snow7),
        sub: `${third7.name} (${third7.state})`,
        resortName: third7.name,
      },
    ];
  }

  return [
    { label: "Next 48h leader", value: snowText(l48.m.snow48), sub: `${l48.name} (${l48.state})`, resortName: l48.name },
    { label: wkLabel, value: snowText(lWk.m.weekend), sub: `${lWk.name} (${lWk.state})`, resortName: lWk.name },
    { label: "7-day leader", value: snowText(l7.m.snow7), sub: `${l7.name} (${l7.state})`, resortName: l7.name },
  ];
}

export function stateToQueryString(state) {
  const params = new URLSearchParams();
  if (state.model && state.model !== "consensus") params.set("model", state.model);
  if (state.elevMode && state.elevMode !== "summit") params.set("elev", state.elevMode);
  if (state.sortBy && state.sortBy !== "snow48") params.set("sort", state.sortBy);
  if (state.stateFilter && state.stateFilter !== "ALL") params.set("state", state.stateFilter);
  if (state.stormOnly) params.set("powder", "1");
  if (state.searchQuery && state.searchQuery.trim()) params.set("q", state.searchQuery.trim());
  if (state.openResorts && state.openResorts.size) params.set("open", [...state.openResorts].join(","));
  if (state.compare && state.compare.length) params.set("compare", state.compare.join(","));
  return params.toString();
}

export function parseQueryState(search) {
  const params = new URLSearchParams(search || "");
  const validModels = new Set(MODELS.map((m) => m.id));
  const validSorts = new Set(["snow48", "weekend", "snow7", "snow16", "elev"]);
  const validStates = new Set(["ALL", "FAV", "VT", "NH", "ME"]);
  const validResortNames = new Set(RESORTS.map((r) => r.name));

  const out = {};
  const model = params.get("model");
  if (model && validModels.has(model)) out.model = model;
  const elev = params.get("elev");
  if (elev === "summit" || elev === "base") out.elevMode = elev;
  const sort = params.get("sort");
  if (sort && validSorts.has(sort)) out.sortBy = sort;
  const st = params.get("state");
  if (st && validStates.has(st)) out.stateFilter = st;
  if (params.get("powder") === "1") out.stormOnly = true;
  const q = params.get("q");
  if (q != null) out.searchQuery = q;
  const open = params.get("open");
  if (open) {
    out.openResorts = open.split(",").filter((n) => validResortNames.has(n));
  }
  const compare = params.get("compare");
  if (compare) {
    out.compare = compare.split(",").filter((n) => validResortNames.has(n)).slice(0, 3);
  }
  return out;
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
