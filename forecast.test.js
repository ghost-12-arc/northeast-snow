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
} from "./forecast.js";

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
  assert.equal(consensus.modelCount[13], 2); // only euro & gfs on day 14 (idx 13)
  assert.equal(consensus.snow[13], 2.9); // median(0, 5.8) = 2.9
  assert.equal(consensus.modelCount[15], 1); // only gfs on day 16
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
