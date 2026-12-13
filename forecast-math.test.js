import assert from "node:assert/strict";
import test from "node:test";
import {
  formatElev, formatRain, formatSnow, formatTemp, formatWind,
  getSeasonDateRange, packArchiveDaily,
} from "./forecast-math.js";

test("converts display units and preserves unavailable values", () => {
  assert.equal(formatSnow(10, "metric"), "25.4 cm");
  assert.equal(formatSnow(1.2), '1.2"');
  assert.equal(formatSnow(null), "—");
  assert.equal(formatRain(1, "metric"), "25 mm");
  assert.equal(formatTemp(32, "metric"), "0°");
  assert.equal(formatWind(40, "metric"), "64");
  assert.equal(formatElev(1000, "metric"), "305 m");
});

test("archive season boundaries use Eastern dates", () => {
  assert.deepEqual(getSeasonDateRange(Date.parse("2027-01-01T02:00:00Z")), {
    startDate: "2026-11-01", endDate: "2026-12-30",
  });
});

test("archive aggregates dated modeled snowfall", () => {
  const result = packArchiveDaily({
    time: ["2026-11-01", "2026-11-02", "2026-11-03"],
    snowfall_sum: [0.2, 3.6, 4],
  });
  assert.equal(result.last24h, 4);
  assert.equal(result.last7d, 7.8);
  assert.equal(result.seasonTotal, 7.8);
});
