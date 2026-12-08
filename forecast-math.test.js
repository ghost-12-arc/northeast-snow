import test from "node:test";
import assert from "node:assert/strict";
import {
  median,
  computeConsensusSeries,
  computeModelAgreement,
  formatRangeOrComparison,
  metrics,
  getWeekendInfo,
  isPowderDay,
  getBestDayIn7d,
  sortGlobalResorts,
  buildHeroCards,
  stateToQueryString,
  parseQueryState,
  tempAtElevation,
  getFreezingLevelFt,
  snowRatioForTemp,
  classifyPrecipHour,
  packHourlyResortItem,
  getHourlyRowsForView,
  computeSubtotals,
  getSeasonDateRange,
  packArchiveDaily,
  packArchiveResortItem,
  snowToneClass,
  formatSnow,
  formatRain,
  formatTemp,
  formatWind,
  formatElev,
  formatBestDayLabel,
  WIND_HOLD_MPH,
} from "./forecast-math.js";

function makeDates(n = 16) {
  const out = [];
  const base = new Date("2026-12-08T12:00:00");
  for (let i = 0; i < n; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

test("median handles odd, even, and null values", () => {
  assert.equal(median([3, 18.5, 5.3, 3.1]), 4.2);
  assert.equal(median([1, 2, 100]), 2);
  assert.equal(median([null, 4, null, 8, 6]), 6);
  assert.equal(median([null, null]), null);
});

test("computeConsensusSeries uses per-day median and resists single outlier model", () => {
  const dates = makeDates(16);
  const pack = {
    ecmwf_ifs: { dates, snow: [0.1, 0.8, 0, ...Array(12).fill(0), null], tMax: Array(16).fill(30), tMin: Array(16).fill(20) },
    gfs_seamless: { dates, snow: [0.4, 2.9, 0, ...Array(10).fill(0), 5.8, 3.1, 0.2], tMax: Array(16).fill(32), tMin: Array(16).fill(22) },
    nbm_conus: { dates, snow: [0.3, 1.3, 0, ...Array(8).fill(0), ...Array(5).fill(null)], tMax: Array(16).fill(31), tMin: Array(16).fill(21) },
    gem_seamless: { dates, snow: [0.0, 0.8, 0, ...Array(7).fill(0), ...Array(6).fill(null)], tMax: Array(16).fill(33), tMin: Array(16).fill(23) },
  };
  const consensus = computeConsensusSeries(pack);
  assert.equal(consensus.snow[0], 0.2); // median(0.0, 0.1, 0.3, 0.4) = 0.2
  assert.equal(consensus.snow[1], 1.1); // median(0.8, 0.8, 1.3, 2.9) = 1.05 -> 1.1
  assert.equal(consensus.modelCount[1], 4);
  // Option A: on day 14 (idx 13), only euro & gfs cover (<3 models), so gfs is excluded -> euro only (0)
  assert.equal(consensus.modelCount[13], 1);
  assert.equal(consensus.snow[13], 0);
  // Day 16 (idx 15) only gfs covers (<3 models) -> excluded -> null (beyond consensus horizon)
  assert.equal(consensus.modelCount[15], 0);
  assert.equal(consensus.snow[15], null);
});

test("computeSubtotals and metrics match exact sum of visible daily values", () => {
  const dates = makeDates(16);
  const dailySnow = [1.2, 2.4, 0.0, 3.1, 1.9, 0.5, 0.2, 1.1, 0.0, 0.4, 0.8, 0.0, 0.3, null, null, null];
  const m = metrics({ dates, snow: dailySnow });
  const manualSum = (indices) => {
    const vals = indices.map((i) => dailySnow[i]).filter((v) => v != null);
    return Math.round(vals.reduce((a, b) => a + b, 0) * 10) / 10;
  };
  assert.equal(m.snow48, manualSum([0, 1]));
  assert.equal(m.weekend, manualSum(getWeekendInfo(dates).indices));
  assert.equal(m.snow7, manualSum([0, 1, 2, 3, 4, 5, 6]));
  assert.equal(m.snow16, manualSum(dailySnow.map((_, i) => i)));
});

test("computeModelAgreement flags strong divergence (>2x and >=2 in)", () => {
  const dates = makeDates(16);
  const packDiverge = {
    ecmwf_ifs: { dates, snow: [3.0, ...Array(15).fill(0)] },
    gfs_seamless: { dates, snow: [18.5, ...Array(15).fill(0)] },
    nbm_conus: { dates, snow: [5.3, ...Array(15).fill(0)] },
    gem_seamless: { dates, snow: [3.1, ...Array(15).fill(0)] },
  };
  const ag1 = computeModelAgreement(packDiverge);
  assert.equal(ag1.min, 3.0);
  assert.equal(ag1.max, 18.5);
  assert.equal(ag1.disagree, true);

  const packAgree = {
    ecmwf_ifs: { dates, snow: [4.0, ...Array(15).fill(0)] },
    gfs_seamless: { dates, snow: [5.2, ...Array(15).fill(0)] },
    nbm_conus: { dates, snow: [4.5, ...Array(15).fill(0)] },
    gem_seamless: { dates, snow: [4.8, ...Array(15).fill(0)] },
  };
  const ag2 = computeModelAgreement(packAgree);
  assert.equal(ag2.disagree, false);
});

test("formatRangeOrComparison updates when single model is selected", () => {
  const dates = makeDates(16);
  const pack = {
    ecmwf_ifs: { dates, snow: [3.0, ...Array(15).fill(0)] },
    gfs_seamless: { dates, snow: [18.5, ...Array(15).fill(0)] },
    nbm_conus: { dates, snow: [5.3, ...Array(15).fill(0)] },
    gem_seamless: { dates, snow: [3.1, ...Array(15).fill(0)] },
  };
  const consLabel = formatRangeOrComparison(pack, "consensus");
  assert.match(consLabel.text, /3"–18\.5" across 4 models/);
  assert.equal(consLabel.disagree, true);

  const euroLabel = formatRangeOrComparison(pack, "ecmwf_ifs");
  assert.doesNotMatch(euroLabel.text, /18\.5/);
  assert.match(euroLabel.text, /Euro · Consensus 4\.2"/);
  assert.equal(euroLabel.disagree, false);
});

test("metrics calculates lateShare for days 11-16", () => {
  const dates = makeDates(16);
  const snow = [...Array(10).fill(0.5), 4.0, 5.0, 0, 0, 0, 0];
  const m = metrics({ dates, snow });
  assert.equal(m.snow16, 14.0);
  assert.equal(m.lateSnow, 9.0);
  assert.ok(m.lateShare > 0.6);
});

test("getWeekendInfo returns exact dates and Fri-Sun range", () => {
  const dates = makeDates(16); // starts Tue 2026-12-08 -> Fri Dec 11 - Sun Dec 13
  const info = getWeekendInfo(dates);
  assert.deepEqual(info.indices, [3, 4, 5]);
  assert.equal(info.shortRange, "Dec 11–13");
  assert.equal(info.daysNote, "Fri–Sun");
  assert.equal(info.label, "Weekend Dec 11–13 (Fri–Sun)");
});

test("sortGlobalResorts ranks across state boundaries", () => {
  const rows = [
    { name: "Stowe", state: "VT", summit: 4395, base: 1559, m: { snow7: 1.5, snow48: 0.5, weekend: 0.5, snow16: 2 } },
    { name: "Sugarloaf", state: "ME", summit: 4237, base: 1417, m: { snow7: 7.2, snow48: 3.1, weekend: 4.0, snow16: 9 } },
    { name: "Wildcat", state: "NH", summit: 4062, base: 1950, m: { snow7: 4.0, snow48: 1.2, weekend: 2.0, snow16: 5 } },
  ];
  const sorted = sortGlobalResorts(rows, "snow7");
  assert.deepEqual(sorted.map((r) => r.name), ["Sugarloaf", "Wildcat", "Stowe"]);
});

test("buildHeroCards deduplicates when one resort sweeps all three windows", () => {
  const rows = [
    { name: "Stowe", state: "VT", summit: 4395, m: { snow48: 4.0, weekend: 5.0, snow7: 9.0 } },
    { name: "Jay Peak", state: "VT", summit: 3968, m: { snow48: 2.0, weekend: 3.5, snow7: 6.0 } },
    { name: "Sugarloaf", state: "ME", summit: 4237, m: { snow48: 1.5, weekend: 2.5, snow7: 5.0 } },
  ];
  const cards = buildHeroCards(rows, { shortRange: "Dec 11–13", daysNote: "Fri–Sun", label: "Weekend Dec 11–13 (Fri–Sun)" });
  assert.match(cards[0].sub, /Stowe/);
  assert.match(cards[1].sub, /Jay Peak/);
  assert.match(cards[2].sub, /Sugarloaf/);
  assert.notEqual(cards[0].resortName, cards[1].resortName);
  assert.notEqual(cards[1].resortName, cards[2].resortName);
});

test("isPowderDay and getBestDayIn7d evaluate days 0-6 only", () => {
  const dates = makeDates(16);
  const snowLateOnly = [0.2, 0.3, 0.1, 0, 0, 0, 0, ...Array(9).fill(8.0)];
  assert.equal(isPowderDay({ dates, snow: snowLateOnly }), false);
  assert.equal(getBestDayIn7d({ dates, snow: snowLateOnly }).label, "Quiet next 7d");

  const snowPow = [0.5, 6.4, 1.0, 0, 0, 0, 0, ...Array(9).fill(0)];
  assert.equal(isPowderDay({ dates, snow: snowPow }), true);
  const best = getBestDayIn7d({ dates, snow: snowPow });
  assert.equal(best.index, 1);
  assert.equal(best.snow, 6.4);
  assert.match(best.label, /6\.4"/);
});

test("URL query state roundtrips view options, open resorts, and compare selection", () => {
  const qs = stateToQueryString({
    model: "ecmwf_ifs",
    elevMode: "base",
    sortBy: "weekend",
    stateFilter: "VT",
    stormOnly: true,
    searchQuery: "jay",
    openResorts: new Set(["Stowe", "Jay Peak"]),
    compare: ["Stowe", "Sugarloaf"],
  });
  const parsed = parseQueryState("?" + qs);
  assert.equal(parsed.model, "ecmwf_ifs");
  assert.equal(parsed.elevMode, "base");
  assert.equal(parsed.sortBy, "weekend");
  assert.equal(parsed.stateFilter, "VT");
  assert.equal(parsed.stormOnly, true);
  assert.equal(parsed.searchQuery, "jay");
  assert.deepEqual(parsed.openResorts, ["Stowe", "Jay Peak"]);
  assert.deepEqual(parsed.compare, ["Stowe", "Sugarloaf"]);
});

test("snowRatioForTemp and classifyPrecipHour respect elevation rain/snow line", () => {
  assert.equal(snowRatioForTemp(31), 8);
  assert.equal(snowRatioForTemp(27), 10);
  assert.equal(snowRatioForTemp(22), 12);
  assert.equal(snowRatioForTemp(15), 15);
  assert.equal(snowRatioForTemp(8), 18);

  // Summit at 4,395 ft (28F) gets 10:1 snow while Base at 1,559 ft (38F) gets rain when freezing level is 3,400 ft
  const summitTemp = 28;
  const baseTemp = tempAtElevation(summitTemp, 4395, 1559);
  assert.ok(baseTemp > 37);
  const fzlFt = 3400; // snow line = 2,600 ft
  const summitRes = classifyPrecipHour({ precipIn: 0.5, tempF: summitTemp, elevFt: 4395, freezingLevelFt: fzlFt });
  const baseRes = classifyPrecipHour({ precipIn: 0.5, tempF: baseTemp, elevFt: 1559, freezingLevelFt: fzlFt });
  assert.equal(summitRes.type, "snow");
  assert.equal(summitRes.snowIn, 5.0);
  assert.equal(summitRes.rainIn, 0);
  assert.equal(baseRes.type, "rain");
  assert.equal(baseRes.snowIn, 0);
  assert.equal(baseRes.rainIn, 0.5);

  // Mid-mountain in mix zone (33F, near snow line)
  const midRes = classifyPrecipHour({ precipIn: 0.5, tempF: 33.5, elevFt: 2400, freezingLevelFt: fzlFt });
  assert.equal(midRes.type, "mix");
  assert.ok(midRes.snowIn > 0 && midRes.rainIn > 0);
});

test("getFreezingLevelFt falls back cleanly HRRR -> GFS -> lapse rate", () => {
  assert.equal(Math.round(getFreezingLevelFt({ modelFzlM: 1000, hrrrFzlM: 900, gfsFzlM: 800, summitTempF: 20, summitFt: 4000 })), 3281);
  assert.equal(Math.round(getFreezingLevelFt({ modelFzlM: null, hrrrFzlM: 900, gfsFzlM: 800, summitTempF: 20, summitFt: 4000 })), 2953);
  assert.equal(Math.round(getFreezingLevelFt({ modelFzlM: null, hrrrFzlM: null, gfsFzlM: 800, summitTempF: 20, summitFt: 4000 })), 2625);
  const lapseFzl = getFreezingLevelFt({ modelFzlM: null, hrrrFzlM: null, gfsFzlM: null, summitTempF: 28.434, summitFt: 4000 });
  assert.ok(Math.abs(lapseFzl - 3000) < 20);
});

test("packHourlyResortItem includes HRRR in days 0-1, aggregates summit/mid/base, and preserves wind/feels", () => {
  const times = [];
  for (let d = 0; d < 3; d++) {
    for (let h = 0; h < 24; h++) {
      const dd = String(8 + d).padStart(2, "0");
      const hh = String(h).padStart(2, "0");
      times.push(`2026-12-${dd}T${hh}:00`);
    }
  }
  const n = times.length;
  // Day 0: warm base (summit 28F -> base ~38F), Day 1: cold (summit 20F -> base ~30F), Day 2: dry
  const temps = times.map((_, i) => (i < 24 ? 28 : 20));
  const precip = times.map((_, i) => (i === 12 ? 0.5 : (i === 30 ? 0.2 : 0)));
  const gusts = times.map((_, i) => (i === 12 ? 45 : 22));
  const hrrrP = times.map((_, i) => (i < 48 ? precip[i] : null));
  const hrrrT = times.map((_, i) => (i < 48 ? temps[i] : null));

  const item = {
    hourly: {
      time: times,
      precipitation_ncep_hrrr_conus: hrrrP,
      temperature_2m_ncep_hrrr_conus: hrrrT,
      apparent_temperature_ncep_hrrr_conus: hrrrT.map((v) => (v == null ? null : v - 10)),
      wind_speed_10m_ncep_hrrr_conus: times.map((_, i) => (i < 48 ? 25 : null)),
      wind_gusts_10m_ncep_hrrr_conus: times.map((_, i) => (i < 48 ? gusts[i] : null)),
      freezing_level_height_ncep_hrrr_conus: times.map((_, i) => (i < 24 ? 950 : (i < 48 ? 400 : null))),
      precipitation_ecmwf_ifs: precip,
      temperature_2m_ecmwf_ifs: temps,
      apparent_temperature_ecmwf_ifs: temps.map((v) => v - 10),
      wind_speed_10m_ecmwf_ifs: Array(n).fill(25),
      wind_gusts_10m_ecmwf_ifs: gusts,
      precipitation_gfs_seamless: precip,
      temperature_2m_gfs_seamless: temps,
      apparent_temperature_gfs_seamless: temps.map((v) => v - 10),
      wind_speed_10m_gfs_seamless: Array(n).fill(25),
      wind_gusts_10m_gfs_seamless: gusts,
      freezing_level_height_gfs_seamless: times.map((_, i) => (i < 24 ? 950 : 400)),
      precipitation_ncep_nbm_conus: precip,
      temperature_2m_ncep_nbm_conus: temps,
      apparent_temperature_ncep_nbm_conus: temps.map((v) => v - 10),
      wind_speed_10m_ncep_nbm_conus: Array(n).fill(25),
      wind_gusts_10m_ncep_nbm_conus: gusts,
      precipitation_gem_seamless: precip,
      temperature_2m_gem_seamless: temps,
      apparent_temperature_gem_seamless: temps.map((v) => v - 10),
      wind_speed_10m_gem_seamless: Array(n).fill(25),
      wind_gusts_10m_gem_seamless: gusts,
    },
  };
  const stowe = { name: "Stowe", state: "VT", base: 1559, summit: 4395 };
  const nowMs = new Date("2026-12-08T10:00:00").getTime();
  const packed = packHourlyResortItem(item, stowe, nowMs);

  // Day 0: Summit gets 5.0" snow, Base gets 0" snow & 0.5" rain!
  assert.equal(packed.summit.hrrr_conus.snow[0], 5.0);
  assert.equal(packed.base.hrrr_conus.snow[0], 0);
  assert.equal(packed.base.hrrr_conus.rain[0], 0.5);
  assert.equal(packed.base.hrrr_conus.precipType[0], "rain");
  assert.equal(packed.summit.hrrr_conus.maxGust[0], 45);
  assert.ok(packed.summit.hrrr_conus.maxGust[0] >= WIND_HOLD_MPH);
  assert.equal(packed.summit.hrrr_conus.feelsMin[0], 18);
  assert.equal(packed.summit.hrrr_conus.snow[2], null); // HRRR beyond 48h

  const cons = computeConsensusSeries(packed.summit);
  assert.equal(cons.modelCount[0], 5); // Includes HRRR on day 0
  assert.equal(cons.modelCount[2], 4); // Excludes HRRR on day 2

  const hRows = getHourlyRowsForView(packed, stowe, "summit", "consensus");
  assert.equal(hRows.length, 48);
  assert.equal(hRows[2].snow, 5.0);
  assert.equal(hRows[2].gust, 45);
});

test("getSeasonDateRange picks Nov 1 of current ski season through yesterday", () => {
  const dec = getSeasonDateRange(new Date("2026-12-08T16:00:00-05:00").getTime());
  assert.equal(dec.startDate, "2026-11-01");
  assert.equal(dec.endDate, "2026-12-07");

  const feb = getSeasonDateRange(new Date("2027-02-15T10:00:00-05:00").getTime());
  assert.equal(feb.startDate, "2026-11-01");
  assert.equal(feb.endDate, "2027-02-14");
});

test("packArchiveDaily derives 24h, 7d, season, 7-day table, and 30-day chart consistently", () => {
  const time = [];
  const snowfall_sum = [];
  const rain_sum = [];
  const temperature_2m_max = [];
  const temperature_2m_min = [];
  const start = new Date("2026-11-01T12:00:00");
  for (let i = 0; i < 37; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    time.push(d.toISOString().slice(0, 10));
    snowfall_sum.push(i === 36 ? 1.44 : (i >= 30 ? 0.5 : 0.1));
    rain_sum.push(i === 35 ? 0.25 : 0);
    temperature_2m_max.push(32);
    temperature_2m_min.push(20);
  }
  const packed = packArchiveDaily({ time, snowfall_sum, rain_sum, temperature_2m_max, temperature_2m_min });
  assert.equal(packed.last24h, 1.4);
  assert.equal(packed.last7Days.length, 7);
  assert.equal(packed.last30Days.length, 30);
  const manual7 = Math.round(packed.last7Days.reduce((a, r) => a + r.snow, 0) * 10) / 10;
  assert.equal(packed.last7d, manual7);
  assert.equal(packed.seasonTotal, Math.round((30 * 0.1 + 6 * 0.5 + 1.4) * 10) / 10);
});

test("snowToneClass maps snowfall intensity tiers", () => {
  assert.equal(snowToneClass(0), "tone-zero");
  assert.equal(snowToneClass(null), "tone-zero");
  assert.equal(snowToneClass(1.2), "tone-light");
  assert.equal(snowToneClass(4.5), "tone-mod");
  assert.equal(snowToneClass(8.0), "tone-heavy");
  assert.equal(snowToneClass(14.0), "tone-epic");
});

test("metric and imperial formatters convert snow, rain, temp, wind, and elevation", () => {
  assert.equal(formatSnow(2, "in"), '2"');
  assert.equal(formatSnow(2, "metric"), "5.1 cm");
  assert.equal(formatRain(0.5, "in"), '0.5"');
  assert.equal(formatRain(0.5, "metric"), "13 mm");
  assert.equal(formatTemp(32, "in"), "32°");
  assert.equal(formatTemp(32, "metric"), "0°");
  assert.equal(formatWind(40, "in"), "40");
  assert.equal(formatWind(40, "metric"), "64");
  assert.equal(formatElev(4395, "in"), "4,395 ft");
  assert.equal(formatElev(4395, "metric"), "1,340 m");
  assert.equal(formatBestDayLabel({ index: 1, date: "2026-12-09", snow: 2 }, "metric"), "Wed, Dec 9 · 5.1 cm");
});
