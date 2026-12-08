import test from "node:test";
import assert from "node:assert/strict";
import {
  median,
  computeConsensusSeries,
  computeModelAgreement,
  formatRangeOrComparison,
  metrics,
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
