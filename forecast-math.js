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
  { id: "hrrr_conus", api: "ncep_hrrr_conus", label: "HRRR", shortLabel: "HRRR", horizon: "48h", days: 2, resolution: "3 km", cycle: "1h", shortRangeOnly: true },
  { id: "ecmwf_ifs", api: "ecmwf_ifs", label: "Euro", shortLabel: "Euro", horizon: "15-day", days: 15, resolution: "9 km", cycle: "6h" },
  { id: "gfs_seamless", api: "gfs_seamless", label: "GFS", shortLabel: "GFS", horizon: "16-day", days: 16, resolution: "13–25 km", cycle: "6h" },
  { id: "nbm_conus", api: "ncep_nbm_conus", label: "NBM", shortLabel: "NBM", horizon: "11-day", days: 11, resolution: "2.5 km", cycle: "1h" },
  { id: "gem_seamless", api: "gem_seamless", label: "GEM", shortLabel: "GEM", horizon: "10-day", days: 10, resolution: "15 km", cycle: "12h" },
];

export const MODELS = [
  { id: "consensus", api: null, label: "Consensus", shortLabel: "Consensus", horizon: "15-day", days: 15 },
  ...REAL_MODELS,
];

export const REAL_MODEL_IDS = REAL_MODELS.map((m) => m.id);
export const LONG_RANGE_MODEL_IDS = REAL_MODELS.filter((m) => !m.shortRangeOnly).map((m) => m.id);
export const LAPSE_F_PER_1000FT = 3.566; // 6.5°C/km standard atmospheric lapse rate
export const WIND_HOLD_MPH = 40;
export const WIND_WARN_MPH = 30;

export function ftToMeters(ft) {
  return Math.round(ft * 0.3048);
}

export function metersToFt(m) {
  return m * 3.28084;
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

export function tempAtElevation(summitTempF, summitFt, targetFt) {
  if (summitTempF == null || !Number.isFinite(summitTempF)) return null;
  return summitTempF + ((summitFt - targetFt) / 1000) * LAPSE_F_PER_1000FT;
}

export function getFreezingLevelFt({ modelFzlM, hrrrFzlM, gfsFzlM, summitTempF, summitFt }) {
  const fzlM = finite(modelFzlM) ?? finite(hrrrFzlM) ?? finite(gfsFzlM);
  if (fzlM != null) return metersToFt(fzlM);
  const t = finite(summitTempF);
  if (t == null) return null;
  return summitFt + ((t - 32) / LAPSE_F_PER_1000FT) * 1000;
}

export function snowRatioForTemp(tempF) {
  if (tempF >= 30) return 8;
  if (tempF >= 25) return 10;
  if (tempF >= 20) return 12;
  if (tempF >= 12) return 15;
  return 18;
}

export function classifyPrecipHour({ precipIn, tempF, elevFt, freezingLevelFt }) {
  const p = finite(precipIn);
  const t = finite(tempF);
  if (p == null || p <= 0) return { snowIn: 0, rainIn: 0, type: "dry" };
  if (t == null) return { snowIn: 0, rainIn: 0, type: "dry" };

  const fzlFt = finite(freezingLevelFt);
  const snowLineFt = fzlFt != null ? fzlFt - 800 : null;

  if (t > 35 || (snowLineFt != null && elevFt < snowLineFt - 500)) {
    return { snowIn: 0, rainIn: p, type: "rain" };
  }

  if (t > 32 || (snowLineFt != null && elevFt < snowLineFt)) {
    const tempFrac = t <= 32 ? 1 : (t >= 35 ? 0 : (35 - t) / 3);
    const elevFrac = snowLineFt == null || elevFt >= snowLineFt
      ? 1
      : (elevFt <= snowLineFt - 500 ? 0 : (elevFt - (snowLineFt - 500)) / 500);
    const snowFrac = Math.max(0, Math.min(1, Math.min(tempFrac, elevFrac)));
    const snowIn = p * snowFrac * 8;
    const rainIn = p * (1 - snowFrac);
    return {
      snowIn,
      rainIn,
      type: snowFrac > 0.05 ? "mix" : "rain",
    };
  }

  const slr = snowRatioForTemp(t);
  return {
    snowIn: p * slr,
    rainIn: 0,
    type: "snow",
  };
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

export function computeSubtotals(dates, snow) {
  const arr = Array.isArray(snow) ? snow : [];
  const weekendInfo = getWeekendInfo(dates || []);
  const sumIndices = (indices) => {
    let total = 0;
    let any = false;
    for (const i of indices) {
      const v = finite(arr[i]);
      if (v == null) continue;
      any = true;
      total += v;
    }
    return any ? round1(total) : null;
  };
  const range = (start, end) => {
    const out = [];
    for (let i = start; i < Math.min(end, arr.length); i++) out.push(i);
    return out;
  };
  return {
    snow48: sumIndices(range(0, 2)),
    weekend: weekendInfo.indices.length ? sumIndices(weekendInfo.indices) : null,
    snow7: sumIndices(range(0, 7)),
    snow16: sumIndices(range(0, 16)),
  };
}

export function weekendSnow(dates, snow) {
  return computeSubtotals(dates, snow).weekend;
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

function dayPrecipType(snow, rain) {
  if (snow == null && rain == null) return null;
  const s = snow || 0;
  const r = rain || 0;
  if (s >= 0.1 && r >= 0.05) return "mix";
  if (s >= 0.1) return "snow";
  if (r >= 0.03) return "rain";
  return "dry";
}

export function computeConsensusSeries(pack, modelIds = REAL_MODEL_IDS) {
  if (!pack) {
    return {
      dates: [], snow: [], rain: [], precipType: [],
      tMax: [], tMin: [], feelsMax: [], feelsMin: [],
      maxWind: [], maxGust: [], modelCount: [], min: [], max: [],
    };
  }
  let dates = [];
  for (const id of modelIds) {
    if (pack[id] && Array.isArray(pack[id].dates) && pack[id].dates.length > dates.length) {
      dates = pack[id].dates;
    }
  }
  const len = dates.length;
  const snow = [];
  const rain = [];
  const precipType = [];
  const tMax = [];
  const tMin = [];
  const feelsMax = [];
  const feelsMin = [];
  const maxWind = [];
  const maxGust = [];
  const modelCount = [];
  const min = [];
  const max = [];

  for (let i = 0; i < len; i++) {
    // Option A: collect models covering day i; exclude gfs_seamless when <3 models cover day i
    let coveringIds = modelIds.filter((id) => finite(pack[id]?.snow?.[i]) != null);
    if (coveringIds.length < 3 && coveringIds.includes("gfs_seamless")) {
      coveringIds = coveringIds.filter((id) => id !== "gfs_seamless");
    }

    const daySnow = [];
    const dayRain = [];
    const dayMax = [];
    const dayMin = [];
    const dayFMax = [];
    const dayFMin = [];
    const dayWind = [];
    const dayGust = [];
    for (const id of coveringIds) {
      const s = pack[id];
      if (!s) continue;
      const sv = finite(s.snow?.[i]);
      if (sv != null) daySnow.push(sv);
      const rv = finite(s.rain?.[i]);
      if (rv != null) dayRain.push(rv);
      const hx = finite(s.tMax?.[i]);
      if (hx != null) dayMax.push(hx);
      const hn = finite(s.tMin?.[i]);
      if (hn != null) dayMin.push(hn);
      const fx = finite(s.feelsMax?.[i]);
      if (fx != null) dayFMax.push(fx);
      const fn = finite(s.feelsMin?.[i]);
      if (fn != null) dayFMin.push(fn);
      const wv = finite(s.maxWind?.[i]);
      if (wv != null) dayWind.push(wv);
      const gv = finite(s.maxGust?.[i]);
      if (gv != null) dayGust.push(gv);
    }
    const medSnow = median(daySnow);
    const medRain = median(dayRain);
    const sOut = medSnow == null ? null : round1(medSnow);
    const rOut = medRain == null ? null : round2(medRain);
    snow.push(sOut);
    rain.push(rOut);
    precipType.push(dayPrecipType(sOut, rOut));
    const medMax = median(dayMax);
    const medMin = median(dayMin);
    const medFMax = median(dayFMax);
    const medFMin = median(dayFMin);
    const medWind = median(dayWind);
    const medGust = median(dayGust);
    tMax.push(medMax == null ? null : Math.round(medMax));
    tMin.push(medMin == null ? null : Math.round(medMin));
    feelsMax.push(medFMax == null ? null : Math.round(medFMax));
    feelsMin.push(medFMin == null ? null : Math.round(medFMin));
    maxWind.push(medWind == null ? null : Math.round(medWind));
    maxGust.push(medGust == null ? null : Math.round(medGust));
    modelCount.push(daySnow.length);
    min.push(daySnow.length ? round1(Math.min(...daySnow)) : null);
    max.push(daySnow.length ? round1(Math.max(...daySnow)) : null);
  }
  return {
    dates, snow, rain, precipType,
    tMax, tMin, feelsMax, feelsMin,
    maxWind, maxGust, modelCount, min, max,
  };
}

export function seriesOf(pack, modelId) {
  if (modelId === "consensus") return computeConsensusSeries(pack);
  return pack && pack[modelId]
    ? pack[modelId]
    : { dates: [], snow: [], rain: [], precipType: [], tMax: [], tMin: [], feelsMax: [], feelsMin: [], maxWind: [], maxGust: [] };
}

export function metrics(series) {
  const dates = series.dates || [];
  const snow = series.snow || [];
  const rain = series.rain || [];
  const gusts = series.maxGust || [];
  const sub = computeSubtotals(dates, snow);
  const lateSnow = snow.length > 10 ? sumSnow(snow.slice(10), 6) : null;
  const lateShare = sub.snow16 && sub.snow16 > 0 && lateSnow != null ? lateSnow / sub.snow16 : 0;
  const rain7Vals = rain.slice(0, 7).map(finite).filter((v) => v != null);
  const rain7 = rain7Vals.length ? round2(rain7Vals.reduce((a, b) => a + b, 0)) : 0;
  const gust3Vals = gusts.slice(0, 3).map(finite).filter((v) => v != null);
  const maxGust3 = gust3Vals.length ? Math.max(...gust3Vals) : 0;
  return {
    snow48: sub.snow48,
    snow7: sub.snow7,
    snow16: sub.snow16,
    weekend: sub.weekend,
    lateSnow,
    lateShare,
    rain7,
    maxGust3,
    powderDay: isPowderDay(series),
    bestDay: getBestDayIn7d(series),
  };
}

export function computeModelAgreement(pack, modelIds = LONG_RANGE_MODEL_IDS) {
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

export function formatRangeOrComparison(pack, selectedModelId, unitSystem = "in") {
  if (selectedModelId === "consensus") {
    const ag = computeModelAgreement(pack);
    if (ag.count < 2) return { text: "", disagree: false };
    return {
      text: `${formatSnow(ag.min, unitSystem)}–${formatSnow(ag.max, unitSystem)} across ${ag.count} models`,
      disagree: ag.disagree,
    };
  }
  const model = modelById(selectedModelId);
  const consensusSeries = computeConsensusSeries(pack);
  if (model.shortRangeOnly) {
    const cons48 = sumSnow(consensusSeries.snow, 2);
    return {
      text: cons48 == null ? model.shortLabel : `${model.shortLabel} (48h) · Consensus 48h ${formatSnow(cons48, unitSystem)}`,
      disagree: false,
    };
  }
  const consensusTotal = sumSnow(consensusSeries.snow, 16);
  if (consensusTotal == null) return { text: model.shortLabel, disagree: false };
  return {
    text: `${model.shortLabel} · Consensus ${formatSnow(consensusTotal, unitSystem)}`,
    disagree: false,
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

export function buildHeroCards(rows, weekendInfo, unitSystem = "in") {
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
        label: "All-window leader (7d)",
        value: formatSnow(l7.m.snow7, unitSystem),
        sub: `${l7.name} · ${formatSnow(l48.m.snow48, unitSystem)} 48h · ${formatSnow(lWk.m.weekend, unitSystem)} wknd`,
        resortName: l7.name,
        snowVal: l7.m.snow7,
      },
      {
        label: `#2 ${weekendInfo?.shortRange ? "Wknd " + weekendInfo.shortRange : "Weekend"}`,
        value: formatSnow(secondWk.m.weekend, unitSystem),
        sub: `${secondWk.name} (${secondWk.state})`,
        resortName: secondWk.name,
        snowVal: secondWk.m.weekend,
      },
      {
        label: "#3 Next 7-day",
        value: formatSnow(third7.m.snow7, unitSystem),
        sub: `${third7.name} (${third7.state})`,
        resortName: third7.name,
        snowVal: third7.m.snow7,
      },
    ];
  }

  return [
    { label: "Next 48h leader", value: formatSnow(l48.m.snow48, unitSystem), sub: `${l48.name} (${l48.state})`, resortName: l48.name, snowVal: l48.m.snow48 },
    { label: wkLabel, value: formatSnow(lWk.m.weekend, unitSystem), sub: `${lWk.name} (${lWk.state})`, resortName: lWk.name, snowVal: lWk.m.weekend },
    { label: "7-day leader", value: formatSnow(l7.m.snow7, unitSystem), sub: `${l7.name} (${l7.state})`, resortName: l7.name, snowVal: l7.m.snow7 },
  ];
}

export function packHourlyResortItem(item, resort, nowMs = Date.now()) {
  const hourly = (item && item.hourly) || {};
  const times = hourly.time || [];
  const dates = [];
  const dateIndexMap = new Map();
  const hourDateIdx = [];

  for (let i = 0; i < times.length; i++) {
    const d = times[i].slice(0, 10);
    if (!dateIndexMap.has(d)) {
      dateIndexMap.set(d, dates.length);
      dates.push(d);
    }
    hourDateIdx.push(dateIndexMap.get(d));
  }

  const midFt = Math.round((resort.summit + resort.base) / 2);
  const elevDefs = [
    { key: "summit", ft: resort.summit },
    { key: "mid", ft: midFt },
    { key: "base", ft: resort.base },
  ];

  const hrrrFzlArr = hourly.freezing_level_height_ncep_hrrr_conus || [];
  const gfsFzlArr = hourly.freezing_level_height_gfs_seamless || [];

  const result = { summit: {}, mid: {}, base: {}, hourly48: {} };

  // Start of current local hour window for the 48h hourly strip
  const nowDate = new Date(nowMs);
  const startHourMs = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate(), nowDate.getHours()).getTime();
  const h48Indices = [];
  for (let i = 0; i < times.length && h48Indices.length < 48; i++) {
    if (new Date(times[i]).getTime() >= startHourMs) {
      h48Indices.push(i);
    }
  }

  for (const model of REAL_MODELS) {
    const pArr = hourly["precipitation_" + model.api] || [];
    const tArr = hourly["temperature_2m_" + model.api] || [];
    const fArr = hourly["apparent_temperature_" + model.api] || [];
    const wArr = hourly["wind_speed_10m_" + model.api] || [];
    const gArr = hourly["wind_gusts_10m_" + model.api] || [];
    const fzlArr = hourly["freezing_level_height_" + model.api] || [];

    // Count valid hours per day so partial tail days beyond model horizon are null
    const dayValidCounts = new Array(dates.length).fill(0);
    for (let i = 0; i < times.length; i++) {
      if (finite(pArr[i]) != null && finite(tArr[i]) != null) {
        dayValidCounts[hourDateIdx[i]]++;
      }
    }

    for (const elev of elevDefs) {
      const len = dates.length;
      const snowAcc = new Array(len).fill(0);
      const rainAcc = new Array(len).fill(0);
      const tMaxAcc = new Array(len).fill(-Infinity);
      const tMinAcc = new Array(len).fill(Infinity);
      const fMaxAcc = new Array(len).fill(-Infinity);
      const fMinAcc = new Array(len).fill(Infinity);
      const wMaxAcc = new Array(len).fill(-Infinity);
      const gMaxAcc = new Array(len).fill(-Infinity);

      for (let i = 0; i < times.length; i++) {
        const di = hourDateIdx[i];
        if (dayValidCounts[di] < 20) continue;
        const p = finite(pArr[i]);
        const summitT = finite(tArr[i]);
        if (p == null || summitT == null) continue;

        const elevT = tempAtElevation(summitT, resort.summit, elev.ft);
        const summitF = finite(fArr[i]);
        const elevF = summitF != null ? tempAtElevation(summitF, resort.summit, elev.ft) : elevT;
        const fzlFt = getFreezingLevelFt({
          modelFzlM: fzlArr[i],
          hrrrFzlM: hrrrFzlArr[i],
          gfsFzlM: gfsFzlArr[i],
          summitTempF: summitT,
          summitFt: resort.summit,
        });
        const classified = classifyPrecipHour({
          precipIn: p,
          tempF: elevT,
          elevFt: elev.ft,
          freezingLevelFt: fzlFt,
        });
        snowAcc[di] += classified.snowIn;
        rainAcc[di] += classified.rainIn;
        if (elevT > tMaxAcc[di]) tMaxAcc[di] = elevT;
        if (elevT < tMinAcc[di]) tMinAcc[di] = elevT;
        if (elevF > fMaxAcc[di]) fMaxAcc[di] = elevF;
        if (elevF < fMinAcc[di]) fMinAcc[di] = elevF;
        const w = finite(wArr[i]);
        if (w != null && w > wMaxAcc[di]) wMaxAcc[di] = w;
        const g = finite(gArr[i]);
        if (g != null && g > gMaxAcc[di]) gMaxAcc[di] = g;
      }

      const snow = [];
      const rain = [];
      const precipType = [];
      const tMax = [];
      const tMin = [];
      const feelsMax = [];
      const feelsMin = [];
      const maxWind = [];
      const maxGust = [];

      for (let di = 0; di < len; di++) {
        if (dayValidCounts[di] < 20) {
          snow.push(null);
          rain.push(null);
          precipType.push(null);
          tMax.push(null);
          tMin.push(null);
          feelsMax.push(null);
          feelsMin.push(null);
          maxWind.push(null);
          maxGust.push(null);
        } else {
          const s = round1(snowAcc[di]);
          const r = round2(rainAcc[di]);
          snow.push(s);
          rain.push(r);
          precipType.push(dayPrecipType(s, r));
          tMax.push(Number.isFinite(tMaxAcc[di]) ? Math.round(tMaxAcc[di]) : null);
          tMin.push(Number.isFinite(tMinAcc[di]) ? Math.round(tMinAcc[di]) : null);
          feelsMax.push(Number.isFinite(fMaxAcc[di]) ? Math.round(fMaxAcc[di]) : null);
          feelsMin.push(Number.isFinite(fMinAcc[di]) ? Math.round(fMinAcc[di]) : null);
          maxWind.push(Number.isFinite(wMaxAcc[di]) ? Math.round(wMaxAcc[di]) : null);
          maxGust.push(Number.isFinite(gMaxAcc[di]) ? Math.round(gMaxAcc[di]) : null);
        }
      }

      result[elev.key][model.id] = {
        dates,
        snow,
        rain,
        precipType,
        tMax,
        tMin,
        feelsMax,
        feelsMin,
        maxWind,
        maxGust,
      };
    }

    // Store compact next-48h summit snapshot per model
    result.hourly48[model.id] = h48Indices.map((i) => {
      const p = finite(pArr[i]);
      const t = finite(tArr[i]);
      const f = finite(fArr[i]);
      const w = finite(wArr[i]);
      const g = finite(gArr[i]);
      const fzlFt = getFreezingLevelFt({
        modelFzlM: fzlArr[i],
        hrrrFzlM: hrrrFzlArr[i],
        gfsFzlM: gfsFzlArr[i],
        summitTempF: t,
        summitFt: resort.summit,
      });
      return {
        t: times[i],
        p: p == null ? null : round2(p),
        temp: t == null ? null : round1(t),
        feels: f == null ? null : round1(f),
        wind: w == null ? null : Math.round(w),
        gust: g == null ? null : Math.round(g),
        fzl: fzlFt == null ? null : Math.round(fzlFt),
      };
    });
  }

  return result;
}

export function getHourlyRowsForView(resortBook, resort, elevMode, modelId) {
  const h48 = resortBook && resortBook.hourly48;
  if (!h48) return [];
  const targetFt = elevMode === "base"
    ? resort.base
    : (elevMode === "mid" ? Math.round((resort.summit + resort.base) / 2) : resort.summit);

  const evalRow = (raw) => {
    if (!raw || raw.p == null || raw.temp == null) return null;
    const elevT = tempAtElevation(raw.temp, resort.summit, targetFt);
    const elevF = raw.feels != null ? tempAtElevation(raw.feels, resort.summit, targetFt) : elevT;
    const classified = classifyPrecipHour({
      precipIn: raw.p,
      tempF: elevT,
      elevFt: targetFt,
      freezingLevelFt: raw.fzl,
    });
    return {
      time: raw.t,
      snow: round1(classified.snowIn),
      rain: round2(classified.rainIn),
      type: classified.type,
      temp: Math.round(elevT),
      feels: Math.round(elevF),
      wind: raw.wind,
      gust: raw.gust,
    };
  };

  if (modelId !== "consensus") {
    const arr = h48[modelId] || [];
    return arr.map((raw) => evalRow(raw) || {
      time: raw?.t || "", snow: null, rain: null, type: null, temp: null, feels: null, wind: null, gust: null,
    });
  }

  const baseArr = h48.gfs_seamless || h48.ecmwf_ifs || [];
  return baseArr.map((ref, idx) => {
    const rows = REAL_MODEL_IDS.map((id) => evalRow(h48[id]?.[idx])).filter(Boolean);
    if (!rows.length) {
      return { time: ref.t, snow: null, rain: null, type: null, temp: null, feels: null, wind: null, gust: null };
    }
    const medSnow = round1(median(rows.map((r) => r.snow)));
    const medRain = round2(median(rows.map((r) => r.rain)));
    const type = medSnow >= 0.05 && medRain >= 0.02 ? "mix" : (medSnow >= 0.05 ? "snow" : (medRain >= 0.02 ? "rain" : "dry"));
    const winds = rows.map((r) => r.wind).filter((v) => v != null);
    const gusts = rows.map((r) => r.gust).filter((v) => v != null);
    return {
      time: ref.t,
      snow: medSnow,
      rain: medRain,
      type,
      temp: Math.round(median(rows.map((r) => r.temp))),
      feels: Math.round(median(rows.map((r) => r.feels))),
      wind: winds.length ? Math.round(median(winds)) : null,
      gust: gusts.length ? Math.round(median(gusts)) : null,
    };
  });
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

export function getSeasonDateRange(nowMs = Date.now()) {
  const todayStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(nowMs));
  const [yearStr, monthStr] = todayStr.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const seasonYear = month >= 11 ? year : year - 1;
  const startDate = `${seasonYear}-11-01`;

  // Yesterday in America/New_York
  const yesterday = new Date(todayStr + "T12:00:00");
  yesterday.setDate(yesterday.getDate() - 1);
  const endDate = yesterday.toISOString().slice(0, 10);
  return {
    startDate,
    endDate: endDate < startDate ? startDate : endDate,
  };
}

export function packArchiveDaily(daily) {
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
      snow: s == null ? 0 : round1(s),
      rain: r == null ? 0 : round2(r),
      tMax: hi == null ? null : Math.round(hi),
      tMin: lo == null ? null : Math.round(lo),
    });
  }

  const last24h = rows.length ? rows[rows.length - 1].snow : 0;
  const last7Days = rows.slice(-7);
  const last7d = round1(last7Days.reduce((acc, d) => acc + d.snow, 0));
  const seasonTotal = round1(rows.reduce((acc, d) => acc + d.snow, 0));
  const last30Days = rows.slice(-30).map((d) => ({ date: d.date, snow: d.snow, rain: d.rain }));

  return {
    last24h,
    last7d,
    seasonTotal,
    last7Days,
    last30Days,
  };
}

export function packArchiveResortItem(summitItem, baseItem) {
  return {
    summit: packArchiveDaily(summitItem && summitItem.daily),
    base: packArchiveDaily(baseItem && baseItem.daily),
  };
}

export function snowToneClass(inches) {
  const v = finite(inches);
  if (v == null || v <= 0) return "tone-zero";
  if (v < 3) return "tone-light";
  if (v < 6) return "tone-mod";
  if (v < 12) return "tone-heavy";
  return "tone-epic";
}

export function formatSnow(inches, unitSystem = "in") {
  const v = finite(inches);
  if (v == null) return "—";
  if (unitSystem === "metric") {
    const cm = round1(v * 2.54);
    return (Number.isInteger(cm) ? String(cm) : cm.toFixed(1)) + " cm";
  }
  return snowText(v);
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

export function formatBestDayLabel(bestDay, unitSystem = "in") {
  if (!bestDay || bestDay.index === -1 || !bestDay.date) return "Quiet next 7d";
  const d = new Date(bestDay.date + "T12:00:00");
  const dayStr = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  return `${dayStr} · ${formatSnow(bestDay.snow, unitSystem)}`;
}
