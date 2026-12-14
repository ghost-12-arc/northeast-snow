import assert from "node:assert/strict";
import test from "node:test";
import { archiveUrl } from "./server/weather.js";
import {
  formatElev, formatRain, formatSnow, formatTemp, formatWind,
  getSeasonDateRange, packArchiveDaily, recentSnowfall,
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

test("snowfall history keeps seven calendar dates and separates zero from missing snowfall", () => {
  const archive = packArchiveDaily({
    time: ["2026-10-25", "2026-10-28", "2026-10-29", "2026-10-30"],
    snowfall_sum: [8, 0, null, 2.4],
    temperature_2m_min: [30, 30, 30, 30],
  }, "2026-11-01");
  const history = recentSnowfall(archive.last30Days, Date.parse("2026-11-01T09:00:00Z"));
  assert.equal(history.days.length, 7);
  assert.deepEqual(history.days.slice(0, 4), [
    { date: "2026-10-31", snow: null },
    { date: "2026-10-30", snow: 2.4 },
    { date: "2026-10-29", snow: null },
    { date: "2026-10-28", snow: 0 },
  ]);
  assert.equal(history.count, 3);
  assert.equal(history.total, 10.4);
  assert.equal(archive.seasonTotal, 0);
  const query = archiveUrl(Date.parse("2026-11-01T09:00:00Z")).searchParams;
  assert.equal(query.get("start_date"), "2026-10-25");
  assert.equal(query.get("end_date"), "2026-10-31");
});
