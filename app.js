import {
  RESORTS,
  REAL_MODELS,
  MODELS,
  WIND_HOLD_MPH,
  WIND_WARN_MPH,
  ftToMeters,
  snowText,
  modelById,
  seriesOf,
  metrics,
  getWeekendInfo,
  sortGlobalResorts,
  buildHeroCards,
  formatRangeOrComparison,
  packHourlyResortItem,
  getHourlyRowsForView,
  getSeasonDateRange,
  packArchiveResortItem,
  snowToneClass,
  formatSnow,
  formatRain,
  formatTemp,
  formatWind,
  windUnitLabel,
  formatElev,
  formatBestDayLabel,
  stateToQueryString,
  parseQueryState,
} from "./forecast-math.js";

const CACHE_KEY = "ne_snow_forecast_cache_v8";
const ARCHIVE_CACHE_KEY = "ne_snow_archive_cache_v1";
const ARCHIVE_TTL_MS = 12 * 3600 * 1000;
const FAV_KEY = "ne_snow_favorites_v1";
const UNITS_KEY = "ne_snow_units_v1";
const THEME_KEY = "ne_snow_theme_v1";
const INSTALL_DISMISSED_KEY = "ne_snow_install_dismissed_v1";
const btnSummit = document.getElementById("btnSummit");
const btnBase = document.getElementById("btnBase");
const searchInput = document.getElementById("searchInput");
const themeBtn = document.getElementById("themeBtn");
const unitsBtn = document.getElementById("unitsBtn");

let savedFavs = [];
try { savedFavs = (JSON.parse(localStorage.getItem(FAV_KEY)) || []).filter((name) => RESORTS.some((r) => r.name === name)); } catch (e) { savedFavs = []; }
let savedUnits = "in";
try { const u = localStorage.getItem(UNITS_KEY); if (u === "metric" || u === "in") savedUnits = u; } catch (e) {}
let savedTheme = "dark";
try { const th = localStorage.getItem(THEME_KEY); if (th === "light" || th === "dark") savedTheme = th; } catch (e) {}
const urlInit = parseQueryState(window.location.search);
const state = {
  elevMode: urlInit.elevMode || "summit",
  model: urlInit.model || "consensus",
  stateFilter: urlInit.stateFilter || "ALL",
  sortBy: urlInit.sortBy || "snow48",
  stormOnly: !!urlInit.stormOnly,
  searchQuery: urlInit.searchQuery || "",
  units: savedUnits,
  theme: savedTheme,
  favorites: new Set(savedFavs),
  openResorts: new Set(urlInit.openResorts || []),
  compare: urlInit.compare || [],
  book: null,
  archive: null,
  lastUpdatedTs: null,
  dataSource: "loading",
  isRefreshing: false
};

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  themeBtn.textContent = state.theme === "light" ? "Dark" : "Light";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", state.theme === "light" ? "#f1f5f9" : "#090d16");
}
function applyUnits() {
  unitsBtn.textContent = state.units === "metric" ? "in / °F" : "cm / °C";
  const stormBtn = document.getElementById("stormFilterBtn");
  if (stormBtn) {
    stormBtn.textContent = state.units === "metric" ? "15+ cm powder day (7d)" : '6"+ powder day (7d)';
  }
}
applyTheme();
applyUnits();

function syncUrl() {
  const qs = stateToQueryString(state);
  const next = qs ? window.location.pathname + "?" + qs : window.location.pathname;
  window.history.replaceState(null, "", next);
}

function syncControlsFromState() {
  btnSummit.classList.toggle("active", state.elevMode === "summit");
  btnBase.classList.toggle("active", state.elevMode === "base");
  const stormBtn = document.getElementById("stormFilterBtn");
  stormBtn.classList.toggle("active", state.stormOnly);
  stormBtn.setAttribute("aria-pressed", state.stormOnly ? "true" : "false");
  searchInput.value = state.searchQuery;
  document.querySelectorAll("#modelPills .chip").forEach((c) => c.classList.toggle("active", c.dataset.model === state.model));
  document.querySelectorAll("#sortPills .chip").forEach((c) => c.classList.toggle("active", c.dataset.sort === state.sortBy));
  document.querySelectorAll("#stateFilters .chip").forEach((c) => c.classList.toggle("active", c.dataset.state === state.stateFilter));
}
syncControlsFromState();

async function fetchWithRetry(url) {
  let last = "network";
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
      last = String(res.status);
      if (res.status !== 429 && res.status < 500) break;
    } catch (e) {
      last = "network";
    }
    await new Promise((r) => setTimeout(r, 800 * (i + 1)));
  }
  throw new Error("Forecast request failed (" + last + ")");
}

async function fetchAllModels() {
  const lats = RESORTS.map((r) => r.lat);
  const lons = RESORTS.map((r) => r.lon);
  const elevs = RESORTS.map((r) => ftToMeters(r.summit));
  const models = REAL_MODELS.map((m) => m.api).join(",");
  const url = "https://api.open-meteo.com/v1/forecast"
    + "?latitude=" + lats.join(",")
    + "&longitude=" + lons.join(",")
    + "&elevation=" + elevs.join(",")
    + "&hourly=precipitation,temperature_2m,apparent_temperature,wind_speed_10m,wind_gusts_10m,freezing_level_height"
    + "&models=" + models
    + "&temperature_unit=fahrenheit&precipitation_unit=inch&wind_speed_unit=mph"
    + "&timezone=America%2FNew_York&forecast_days=16";
  const data = await fetchWithRetry(url);
  const list = Array.isArray(data) ? data : [data];
  if (list.length !== RESORTS.length) throw new Error("Forecast response did not match the resort list");
  const nowMs = Date.now();
  return RESORTS.map((resort, i) => packHourlyResortItem(list[i], resort, nowMs));
}

function formatClockTime(ts) {
  if (!ts) return "";
  return new Date(ts).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

async function fetchArchiveAll() {
  const { startDate, endDate } = getSeasonDateRange();
  const lats = [];
  const lons = [];
  const elevs = [];
  RESORTS.forEach((r) => {
    lats.push(r.lat, r.lat);
    lons.push(r.lon, r.lon);
    elevs.push(ftToMeters(r.summit), ftToMeters(r.base));
  });
  const url = "https://archive-api.open-meteo.com/v1/archive"
    + "?latitude=" + lats.join(",")
    + "&longitude=" + lons.join(",")
    + "&elevation=" + elevs.join(",")
    + "&start_date=" + startDate
    + "&end_date=" + endDate
    + "&daily=snowfall_sum,rain_sum,temperature_2m_max,temperature_2m_min"
    + "&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=America%2FNew_York";
  const data = await fetchWithRetry(url);
  const list = Array.isArray(data) ? data : [data];
  if (list.length !== RESORTS.length * 2) throw new Error("Archive response did not match resort count");
  return {
    startDate,
    endDate,
    resorts: RESORTS.map((_, i) => packArchiveResortItem(list[i * 2], list[i * 2 + 1])),
  };
}

async function loadArchive(force) {
  const { endDate } = getSeasonDateRange();
  if (!force) {
    try {
      const parsed = JSON.parse(localStorage.getItem(ARCHIVE_CACHE_KEY));
      if (parsed && parsed.data && Array.isArray(parsed.data.resorts) && parsed.data.resorts.length === RESORTS.length) {
        state.archive = parsed.data;
        if (state.book) render();
        if (Date.now() - parsed.ts < ARCHIVE_TTL_MS && parsed.data.endDate === endDate) return;
      }
    } catch (e) { /* ignore bad cache */ }
  }
  try {
    const fetched = await fetchArchiveAll();
    state.archive = fetched;
    localStorage.setItem(ARCHIVE_CACHE_KEY, JSON.stringify({ ts: Date.now(), data: fetched }));
    if (state.book) render();
  } catch (e) { /* keep cached archive or leave null */ }
}

function updateStatusBar() {
  const bar = document.querySelector(".status-bar");
  const statusText = document.getElementById("statusText");
  const badge = document.getElementById("updatedBadge");
  const refreshBtn = document.getElementById("refreshBtn");
  const clock = formatClockTime(state.lastUpdatedTs);

  if (refreshBtn) {
    refreshBtn.disabled = state.isRefreshing;
    refreshBtn.textContent = state.isRefreshing ? "Refreshing…" : "Refresh";
  }
  if (bar) {
    bar.classList.toggle("error", state.dataSource === "error" || state.dataSource === "error-cache");
    bar.classList.toggle("cached", state.dataSource === "cache");
  }
  if (state.isRefreshing) {
    statusText.textContent = "Refreshing 14 resorts…";
    badge.textContent = clock ? "Last fetch " + clock : "";
    return;
  }
  if (state.dataSource === "live") {
    statusText.textContent = "Open-Meteo · 5-model consensus + HRRR";
    badge.textContent = clock ? "Fetched " + clock : "";
  } else if (state.dataSource === "cache") {
    statusText.textContent = "Cached from " + clock + " · switch models offline";
    badge.textContent = "Cached";
  } else if (state.dataSource === "error-cache") {
    statusText.textContent = "Refresh failed — showing cached data from " + clock;
    badge.textContent = "Cached (offline)";
  } else if (state.dataSource === "error") {
    statusText.textContent = "Forecast fetch failed — check connection and retry";
    badge.textContent = "Error";
  } else {
    statusText.textContent = "Loading forecasts…";
    badge.textContent = "";
  }
}

async function loadData(force) {
  if (!force) {
    try {
      const parsed = JSON.parse(localStorage.getItem(CACHE_KEY));
      if (parsed && Array.isArray(parsed.book) && parsed.book.length === RESORTS.length) {
        state.book = parsed.book;
        state.lastUpdatedTs = parsed.ts;
        state.dataSource = "cache";
        updateStatusBar();
        render();
        if (Date.now() - parsed.ts < 1800000) return;
      }
    } catch (e) { /* ignore bad cache */ }
  }
  state.isRefreshing = true;
  updateStatusBar();
  try {
    state.book = await fetchAllModels();
    state.lastUpdatedTs = Date.now();
    state.dataSource = "live";
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: state.lastUpdatedTs, book: state.book }));
  } catch (e) {
    state.dataSource = state.book ? "error-cache" : "error";
  }
  state.isRefreshing = false;
  updateStatusBar();
  if (state.book) render();
}

const dayLabel = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", day: "numeric" });
const monthDayLabel = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
const escAttr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const hourLabel = (iso) => {
  const d = new Date(iso);
  return d.toLocaleTimeString("en-US", { hour: "numeric" });
};

function focusResort(name) {
  if (!name) return;
  state.openResorts.add(name);
  syncUrl();
  render();
  const card = document.querySelector('.card[data-name="' + CSS.escape(name) + '"]');
  if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderCompare(allRows, weekendInfo) {
  const panel = document.getElementById("comparePanel");
  const selected = state.compare.map((name) => allRows.find((r) => r.name === name)).filter(Boolean);
  if (!selected.length) {
    panel.hidden = true;
    panel.innerHTML = "";
    return;
  }
  panel.hidden = false;
  if (selected.length === 1) {
    panel.innerHTML = '<div class="compare-head"><h2>Compare Resorts (1/3)</h2><button class="btn-ghost" type="button" id="clearCompareBtn">Clear</button></div>'
      + '<p class="empty" style="margin:0;">Selected <strong>' + selected[0].name + '</strong> — tap "+ Compare" on 1 or 2 more resorts to compare side by side.</p>';
    document.getElementById("clearCompareBtn").onclick = () => { state.compare = []; syncUrl(); render(); };
    return;
  }
  const wkCol = weekendInfo.shortRange ? "Wknd (" + weekendInfo.shortRange + ")" : "Weekend";
  const cols = selected.map((r) => "<th>" + r.name + ' <button type="button" class="compare-btn" data-remove-compare="' + r.name + '">×</button></th>').join("");
  const row = (label, fn) => "<tr><th>" + label + "</th>" + selected.map((r) => "<td>" + fn(r) + "</td>").join("") + "</tr>";
  panel.innerHTML = '<div class="compare-head"><h2>Side-by-Side Compare (' + selected.length + ')</h2><button class="btn-ghost" type="button" id="clearCompareBtn">Clear</button></div>'
    + '<div class="compare-scroll"><table class="compare-table"><thead><tr><th>Metric</th>' + cols + "</tr></thead><tbody>"
    + row("Elevation", (r) => formatElev(r.summit, state.units) + " / " + formatElev(r.base, state.units))
    + row("Next 48h", (r) => '<strong class="' + snowToneClass(r.m.snow48) + '">' + formatSnow(r.m.snow48, state.units) + "</strong>")
    + row(wkCol, (r) => '<strong class="' + snowToneClass(r.m.weekend) + '">' + formatSnow(r.m.weekend, state.units) + "</strong>")
    + row("7-day", (r) => '<strong class="' + snowToneClass(r.m.snow7) + '">' + formatSnow(r.m.snow7, state.units) + "</strong>")
    + row("16-day", (r) => '<strong class="' + snowToneClass(r.m.snow16) + '">' + formatSnow(r.m.snow16, state.units) + "</strong>")
    + row("Best day (7d)", (r) => formatBestDayLabel(r.m.bestDay, state.units))
    + row("Model spread", (r) => formatRangeOrComparison(r.pack, state.model, state.units).text || "—")
    + "</tbody></table></div>";
  document.getElementById("clearCompareBtn").onclick = () => { state.compare = []; syncUrl(); render(); };
  panel.querySelectorAll("[data-remove-compare]").forEach((btn) => {
    btn.onclick = () => {
      state.compare = state.compare.filter((n) => n !== btn.dataset.removeCompare);
      syncUrl();
      render();
    };
  });
}

function render() {
  const listEl = document.getElementById("resortList");
  if (!state.book) return;
  const model = modelById(state.model);
  const q = state.searchQuery.trim().toLowerCase();

  const allRows = RESORTS.map((resort, index) => {
    const bookItem = state.book[index];
    const pack = bookItem[state.elevMode];
    const series = seriesOf(pack, state.model);
    const m = metrics(series);
    const summitSeries = seriesOf(bookItem.summit, state.model);
    const midSeries = seriesOf(bookItem.mid, state.model);
    const baseSeries = seriesOf(bookItem.base, state.model);
    return {
      ...resort,
      index,
      pack,
      series,
      m,
      summitM: metrics(summitSeries),
      midM: metrics(midSeries),
      baseM: metrics(baseSeries),
      isFav: state.favorites.has(resort.name),
    };
  });

  const sampleDates = allRows[0]?.series?.dates || [];
  const weekendInfo = getWeekendInfo(sampleDates);
  const wkSortBtn = document.querySelector('#sortPills [data-sort="weekend"]');
  if (wkSortBtn && weekendInfo.shortRange) {
    wkSortBtn.textContent = "Weekend " + weekendInfo.shortRange;
  }

  const filtered = allRows.filter((item) => {
    if (state.stateFilter === "FAV" && !item.isFav) return false;
    if (state.stateFilter !== "ALL" && state.stateFilter !== "FAV" && item.state !== state.stateFilter) return false;
    if (state.stormOnly && !item.m.powderDay) return false;
    if (q && !item.name.toLowerCase().includes(q) && !item.state.toLowerCase().includes(q)) return false;
    return true;
  });
  const rows = sortGlobalResorts(filtered, state.sortBy, state.elevMode);

  const heroCards = buildHeroCards(rows, weekendInfo, state.units);
  heroCards.forEach((c, idx) => {
    document.getElementById("top" + idx + "Label").textContent = c.label;
    const valEl = document.getElementById("top" + idx + "Val");
    valEl.textContent = c.value;
    valEl.className = "stat-value " + snowToneClass(c.snowVal);
    document.getElementById("top" + idx + "Name").textContent = c.sub;
    const cardEl = document.getElementById("heroCard" + idx);
    cardEl.onclick = c.resortName ? () => focusResort(c.resortName) : null;
  });

  const betsEl = document.getElementById("weekendBets");
  const topWknd = sortGlobalResorts(allRows, "weekend", state.elevMode).slice(0, 3);
  if (topWknd.length) {
    betsEl.hidden = false;
    betsEl.innerHTML = '<div class="weekend-bets-head"><span>Best bets this weekend</span><span>'
      + (weekendInfo.shortRange ? weekendInfo.shortRange + " · sums " + weekendInfo.daysNote : "Sums Fri–Sun")
      + '</span></div><div class="weekend-bets-row">'
      + topWknd.map((r, idx) => '<button type="button" class="bet-pill" data-jump="' + r.name + '"><span>#' + (idx + 1) + " " + r.name + ' <small style="color:var(--muted)">' + r.state + '</small></span><strong class="' + snowToneClass(r.m.weekend) + '">' + formatSnow(r.m.weekend, state.units) + "</strong></button>").join("")
      + "</div>";
    betsEl.querySelectorAll("[data-jump]").forEach((btn) => {
      btn.onclick = () => focusResort(btn.dataset.jump);
    });
  } else {
    betsEl.hidden = true;
  }

  renderCompare(allRows, weekendInfo);

  if (!rows.length) {
    listEl.innerHTML = '<div class="card empty">No resorts match this filter.</div>';
    return;
  }

  const wUnit = windUnitLabel(state.units);
  const powderLabel = state.units === "metric" ? "15+ cm day" : '6"+ day';
  listEl.innerHTML = rows.map((item, idx) => {
    const open = state.openResorts.has(item.name);
    const storm = item.m.powderDay;
    const inCompare = state.compare.includes(item.name);
    const finiteSnow = (item.series.snow || []).filter((v) => v != null);
    const maxS = Math.max.apply(null, finiteSnow.concat([0]));
    const maxScale = maxS > 0 ? maxS : 1;
    const bars = (item.series.snow || []).map((v, di) => {
      const dt = item.series.dates?.[di];
      const lbl = dt ? monthDayLabel(dt) : ("Day " + (di + 1));
      const tip = escAttr(lbl + ": " + (v == null ? "Beyond horizon" : formatSnow(v, state.units)));
      if (v == null) return '<span class="spark-bar" style="height:4px;opacity:0.45" title="' + tip + '" data-spark-tip="' + tip + '"></span>';
      const h = v > 0 ? Math.max(8, Math.round((v / maxScale) * 28)) : 4;
      return '<span class="spark-bar' + (v > 0 ? " has-snow" : "") + '" style="height:' + h + 'px" title="' + tip + '" data-spark-tip="' + tip + '"></span>';
    }).join("");
    const days = (item.series.dates || []).map((dt, i) => {
      const s = item.series.snow[i];
      const r = item.series.rain ? item.series.rain[i] : 0;
      const pt = item.series.precipType ? item.series.precipType[i] : null;
      const hi = item.series.tMax[i];
      const lo = item.series.tMin[i];
      const fLo = item.series.feelsMin ? item.series.feelsMin[i] : null;
      const w = item.series.maxWind ? item.series.maxWind[i] : null;
      const g = item.series.maxGust ? item.series.maxGust[i] : null;
      const beyond = s == null;
      const lowConf = !beyond && i >= 10;
      const isMixOrRain = !beyond && (pt === "mix" || pt === "rain" || (r != null && r >= 0.05));
      const windCls = g != null && g >= WIND_HOLD_MPH ? " hold" : (g != null && g >= WIND_WARN_MPH ? " warn" : "");
      return '<div class="day-cell' + (!beyond && s > 0 ? " snow-day" : "") + (isMixOrRain ? " mix-day" : "") + (lowConf ? " low-conf" : "") + (beyond ? " beyond-horizon" : "") + '">'
        + '<div class="day-name">' + dayLabel(dt) + '</div>'
        + '<div class="day-snow ' + (beyond || s === 0 ? "none" : snowToneClass(s)) + '">' + (beyond ? "Beyond" : formatSnow(s, state.units)) + '</div>'
        + (isMixOrRain && r >= 0.03 ? '<div class="day-rain">' + (pt === "mix" ? "Mix " : "💧") + formatRain(r, state.units) + '</div>' : "")
        + '<div class="day-temp">' + (beyond ? "horizon" : (hi == null || lo == null ? "—" : formatTemp(hi, state.units) + "/" + formatTemp(lo, state.units))) + '</div>'
        + (!beyond && fLo != null ? '<div class="day-temp">FL ' + formatTemp(fLo, state.units) + '</div>' : "")
        + (!beyond && g != null ? '<div class="day-wind' + windCls + '">' + (g >= WIND_HOLD_MPH ? "💨" : "") + formatWind(w, state.units) + "/" + formatWind(g, state.units) + (state.units === "metric" ? "k" : "m") + '</div>' : "")
        + (lowConf ? '<div class="day-conf">Low conf</div>' : "") + "</div>";
    }).join("");
    let hourly = "";
    if (open) {
      const hData = getHourlyRowsForView(state.book[item.index], item, state.elevMode, state.model);
      if (!hData.length) hourly = '<p class="note">Hourly timeline isn’t available for this view.</p>';
      else {
        hourly = '<div class="strip">' + stripHead("Next 48 hours (" + state.elevMode + " · precip · temp/FL · wind)") + '<div class="strip-scroller-wrap"><div class="hourly-scroll">' + hData.map((h) => {
          const beyond = h.snow == null;
          const isMixOrRain = !beyond && (h.type === "mix" || h.type === "rain");
          const icon = h.type === "snow" ? "❄️" : (h.type === "mix" ? "🌨️" : (h.type === "rain" ? "🌧️" : "☁️"));
          const valStr = beyond ? "—" : (h.snow > 0 ? formatSnow(h.snow, state.units) : (h.rain > 0 ? formatRain(h.rain, state.units) : "Dry"));
          const windCls = h.gust != null && h.gust >= WIND_HOLD_MPH ? " hold" : (h.gust != null && h.gust >= WIND_WARN_MPH ? " warn" : "");
          return '<div class="hr-cell' + (!beyond && h.snow > 0 ? " hr-snow" : "") + (isMixOrRain ? " hr-mix" : "") + '">'
            + '<div class="hr-time">' + hourLabel(h.time) + '</div>'
            + '<div class="hr-val' + (beyond || (h.snow === 0 && h.rain === 0) ? " none" : " " + snowToneClass(h.snow)) + '">' + icon + " " + valStr + '</div>'
            + '<div class="hr-sub">' + formatTemp(h.temp, state.units) + (h.feels != null ? " · FL " + formatTemp(h.feels, state.units) : "") + '</div>'
            + '<div class="hr-sub hr-wind' + windCls + '">' + formatWind(h.wind, state.units) + "/" + formatWind(h.gust, state.units) + " " + wUnit + '</div>'
            + "</div>";
        }).join("") + "</div></div></div>";
      }
    }
    const badges = [];
    if (item.summitM.maxGust3 >= WIND_HOLD_MPH) badges.push('<span class="flag-badge flag-wind-hold">💨 Lift-hold risk (' + formatWind(item.summitM.maxGust3, state.units) + " " + wUnit + ' summit)</span>');
    else if (item.summitM.maxGust3 >= WIND_WARN_MPH) badges.push('<span class="flag-badge flag-wind-warn">🌬️ Gusty summit (' + formatWind(item.summitM.maxGust3, state.units) + " " + wUnit + ')</span>');
    if (item.baseM.rain7 >= 0.15 && item.summitM.snow7 >= 1 && item.summitM.rain7 < 0.1) {
      badges.push('<span class="flag-badge flag-mix">💧 Rain at base (' + formatRain(item.baseM.rain7, state.units) + ') / Snow at summit</span>');
    } else if (item.m.rain7 >= 0.2 && item.m.snow7 >= 0.5) {
      badges.push('<span class="flag-badge flag-rain">🌧️ Rain/Mix risk (' + formatRain(item.m.rain7, state.units) + ' rain 7d)</span>');
    } else if (item.m.snow7 >= 2 && item.m.rain7 < 0.05) {
      badges.push('<span class="flag-badge flag-dry">❄️ All-snow next 7d</span>');
    }
    const badgesHtml = badges.length ? '<div class="flags-row">' + badges.join("") + "</div>" : "";

    const midElev = Math.round((item.summit + item.base) / 2);
    const elevBreakdown = '<div class="elev-breakdown">'
      + '<div class="elev-box"><div class="elev-box-head">Summit <span>' + formatElev(item.summit, state.units) + '</span></div><div class="elev-box-vals">48h <strong>' + formatSnow(item.summitM.snow48, state.units) + '</strong> · 7d <strong>' + formatSnow(item.summitM.snow7, state.units) + '</strong> · ' + (item.summitM.rain7 >= 0.05 ? formatRain(item.summitM.rain7, state.units) + ' rain' : 'Dry') + '</div></div>'
      + '<div class="elev-box"><div class="elev-box-head">Mid <span>' + formatElev(midElev, state.units) + '</span></div><div class="elev-box-vals">48h <strong>' + formatSnow(item.midM.snow48, state.units) + '</strong> · 7d <strong>' + formatSnow(item.midM.snow7, state.units) + '</strong> · ' + (item.midM.rain7 >= 0.05 ? formatRain(item.midM.rain7, state.units) + ' rain' : 'Dry') + '</div></div>'
      + '<div class="elev-box"><div class="elev-box-head">Base <span>' + formatElev(item.base, state.units) + '</span></div><div class="elev-box-vals">48h <strong>' + formatSnow(item.baseM.snow48, state.units) + '</strong> · 7d <strong>' + formatSnow(item.baseM.snow7, state.units) + '</strong> · ' + (item.baseM.rain7 >= 0.05 ? formatRain(item.baseM.rain7, state.units) + ' rain' : 'Dry') + '</div></div>'
      + "</div>";

    const archItem = state.archive && state.archive.resorts ? state.archive.resorts[item.index] : null;
    const arch = archItem ? archItem[state.elevMode] : null;
    const histLine = arch
      ? '<div class="history-line">Modeled history (Open-Meteo): 24h <strong>' + formatSnow(arch.last24h, state.units) + '</strong> · 7d <strong>' + formatSnow(arch.last7d, state.units) + '</strong> · Season (Nov 1+) <strong>' + formatSnow(arch.seasonTotal, state.units) + '</strong></div>'
      : "";
    let histDrawer = "";
    if (open && arch) {
      const pastCells = arch.last7Days.map((d) => {
        const hasRain = d.rain >= 0.03;
        return '<div class="day-cell' + (d.snow > 0 ? " snow-day" : "") + (hasRain ? " mix-day" : "") + '">'
          + '<div class="day-name">' + dayLabel(d.date) + '</div>'
          + '<div class="day-snow ' + (d.snow === 0 ? "none" : snowToneClass(d.snow)) + '">' + formatSnow(d.snow, state.units) + '</div>'
          + (hasRain ? '<div class="day-rain">💧' + formatRain(d.rain, state.units) + '</div>' : "")
          + '<div class="day-temp">' + (d.tMax == null || d.tMin == null ? "—" : formatTemp(d.tMax, state.units) + "/" + formatTemp(d.tMin, state.units)) + '</div>'
          + "</div>";
      }).join("");
      const max30 = Math.max.apply(null, arch.last30Days.map((d) => d.snow).concat([1]));
      const first30 = arch.last30Days[0] ? monthDayLabel(arch.last30Days[0].date) : "";
      const last30 = arch.last30Days.length ? monthDayLabel(arch.last30Days[arch.last30Days.length - 1].date) : "";
      const histBars = arch.last30Days.map((d) => {
        const pct = d.snow > 0 ? Math.max(12, Math.round((d.snow / max30) * 100)) : (d.rain >= 0.1 ? 16 : 6);
        const cls = d.snow > 0 ? " has-snow" : (d.rain >= 0.1 ? " has-rain" : "");
        const tip = monthDayLabel(d.date) + ": " + formatSnow(d.snow, state.units) + (d.rain >= 0.03 ? " (" + formatRain(d.rain, state.units) + " rain)" : "");
        const safeTip = escAttr(tip);
        return '<button type="button" class="hist-bar' + cls + '" style="height:' + pct + '%" title="' + safeTip + '" data-hist-tip="' + safeTip + '" aria-label="' + safeTip + '"></button>';
      }).join("");
      histDrawer = '<div class="strip">' + stripHead("Last 7 days — Modeled History (Open-Meteo reanalysis · " + state.elevMode + ")") + '<div class="strip-scroller-wrap"><div class="daily-scroll">' + pastCells + '</div></div></div>'
        + '<div class="hist-chart-box"><div class="hist-chart-head"><div class="drawer-title">Last 30 days — Modeled snowfall (reanalysis)</div><div class="hist-chart-readout" data-hist-readout>Hover/tap bar for day</div></div>'
        + '<div class="hist-bars-wrap"><div class="hist-y-axis"><span>' + formatSnow(max30, state.units) + '</span><span>' + formatSnow(0, state.units) + '</span></div><div class="hist-bars">' + histBars + '</div></div>'
        + '<div class="hist-x-axis"><span>' + first30 + '</span><span>' + last30 + '</span></div></div>';
    }

    const headlineVal = model.shortRangeOnly ? item.m.snow48 : item.m.snow16;
    const lateWarn = !model.shortRangeOnly && item.m.snow16 != null && item.m.snow16 >= 2 && item.m.lateShare > 0.4
      ? '<p class="note warn">' + Math.round(item.m.lateShare * 100) + '% of total is Days 11–16 (low confidence).</p>'
      : "";
    const note = (item.m.snow48 != null && item.m.snow48 >= 4 ? '<p class="note">Solid next-48-hour total.</p>' : (item.m.weekend != null && item.m.weekend >= 6 ? '<p class="note">Strong ' + weekendInfo.daysNote + ' total.</p>' : "")) + lateWarn;
    const elev = state.elevMode === "summit"
      ? "<strong>Summit " + formatElev(item.summit, state.units) + "</strong> · Base " + formatElev(item.base, state.units)
      : "<strong>Base " + formatElev(item.base, state.units) + "</strong> · Summit " + formatElev(item.summit, state.units);
    const rangeInfo = formatRangeOrComparison(item.pack, state.model, state.units);
    const wkPillLabel = weekendInfo.shortRange ? "Wknd (" + weekendInfo.daysNote + ")" : "Wknd";
    const sparkLabel = "max " + formatSnow(maxS, state.units);
    return '<article class="card' + (open ? " open" : "") + (storm ? " storm-alert" : "") + '" data-name="' + item.name + '">'
      + '<div class="card-top"><div><div class="title-row"><span class="rank-badge">#' + (idx + 1) + '</span><button class="fav-btn' + (item.isFav ? " pinned" : "") + '" type="button" data-fav="' + item.name + '" aria-label="' + (item.isFav ? "Unpin " : "Pin ") + item.name + '">' + (item.isFav ? "★" : "☆") + '</button><button class="name-btn" type="button">' + item.name + '</button><span class="state-badge">' + item.state + "</span>" + (storm ? '<span class="storm-pill">' + powderLabel + '</span>' : "") + '<button type="button" class="compare-btn' + (inCompare ? " active" : "") + '" data-compare="' + item.name + '">' + (inCompare ? "✓ Comparing" : "+ Compare") + '</button></div><div class="elev-meta">' + elev + '</div><div class="best-day-line">Best day (7d): ' + formatBestDayLabel(item.m.bestDay, state.units) + "</div>" + histLine + badgesHtml + note + "</div>"
      + '<div class="snow-hero"><div class="snow-total ' + snowToneClass(headlineVal) + '">' + formatSnow(headlineVal, state.units) + "<span>" + model.label + " · " + model.horizon + "</span></div>" + (rangeInfo.text ? '<div class="model-range">' + rangeInfo.text + "</div>" : "") + (rangeInfo.disagree ? '<div class="disagree-pill">Models disagree</div>' : "") + "</div></div>"
      + '<button class="metrics" type="button"><span class="mini-pills"><span class="mini-pill' + (state.sortBy === "snow48" ? " highlight" : "") + '">48h <strong class="' + snowToneClass(item.m.snow48) + '">' + formatSnow(item.m.snow48, state.units) + '</strong></span><span class="mini-pill' + (state.sortBy === "weekend" ? " highlight" : "") + '">' + wkPillLabel + ' <strong class="' + snowToneClass(item.m.weekend) + '">' + formatSnow(item.m.weekend, state.units) + '</strong></span><span class="mini-pill' + (state.sortBy === "snow7" ? " highlight" : "") + '">7d <strong class="' + snowToneClass(item.m.snow7) + '">' + formatSnow(item.m.snow7, state.units) + '</strong></span></span><span class="spark-wrap"><span class="spark-head"><span class="spark-readout" data-spark-readout></span><span>' + sparkLabel + '</span></span><span class="sparkline">' + bars + "</span></span></button>"
      + '<div class="daily-drawer">' + elevBreakdown + histDrawer + '<div class="strip">' + stripHead(model.horizon + " daily (temp · FL · wind/gust)") + '<div class="strip-scroller-wrap"><div class="daily-scroll">' + days + "</div></div></div>" + hourly + "</div></article>";
  }).join("");
  bindStrips();
}

function stripHead(label) {
  return '<div class="strip-head"><div class="drawer-title">' + label + '</div><div class="strip-nav"><span class="strip-hint">Scroll</span><button class="scroll-btn" type="button" data-dir="-1" aria-label="Scroll back">‹</button><button class="scroll-btn" type="button" data-dir="1" aria-label="Scroll forward">›</button></div></div>';
}
function bindStrips() {
  document.querySelectorAll(".strip").forEach((strip) => {
    const scroller = strip.querySelector(".daily-scroll, .hourly-scroll");
    const wrap = strip.querySelector(".strip-scroller-wrap");
    const prev = strip.querySelector('[data-dir="-1"]');
    const next = strip.querySelector('[data-dir="1"]');
    if (!scroller || !prev || !next) return;
    const update = () => {
      const max = scroller.scrollWidth - scroller.clientWidth;
      const canLeft = scroller.scrollLeft > 1;
      const canRight = max > 1 && scroller.scrollLeft < max - 1;
      prev.disabled = !canLeft;
      next.disabled = !canRight;
      if (wrap) {
        wrap.classList.toggle("can-left", canLeft);
        wrap.classList.toggle("can-right", canRight);
      }
    };
    const step = () => Math.max(scroller.clientWidth * 0.85, 72);
    prev.onclick = (event) => {
      event.stopPropagation();
      scroller.scrollBy({ left: -step(), behavior: "smooth" });
    };
    next.onclick = (event) => {
      event.stopPropagation();
      scroller.scrollBy({ left: step(), behavior: "smooth" });
    };
    scroller.addEventListener("scroll", update, { passive: true });
    update();
  });
  document.querySelectorAll(".spark-wrap").forEach((wrap) => {
    const readout = wrap.querySelector("[data-spark-readout]");
    if (!readout) return;
    wrap.querySelectorAll(".spark-bar").forEach((bar) => {
      const show = (e) => {
        if (e.type === "click") e.stopPropagation();
        wrap.querySelectorAll(".spark-bar.active").forEach((b) => b.classList.remove("active"));
        bar.classList.add("active");
        readout.textContent = bar.dataset.sparkTip || "";
      };
      bar.onmouseenter = show;
      bar.onclick = show;
    });
  });
  document.querySelectorAll(".hist-chart-box").forEach((box) => {
    const readout = box.querySelector("[data-hist-readout]");
    if (!readout) return;
    box.querySelectorAll(".hist-bar").forEach((bar) => {
      const show = (e) => {
        e.stopPropagation();
        box.querySelectorAll(".hist-bar.active").forEach((b) => b.classList.remove("active"));
        bar.classList.add("active");
        readout.textContent = bar.dataset.histTip || "";
      };
      bar.onmouseenter = show;
      bar.onclick = show;
      bar.onfocus = show;
    });
  });
}

function toggleCompare(name) {
  if (state.compare.includes(name)) {
    state.compare = state.compare.filter((n) => n !== name);
  } else {
    if (state.compare.length >= 3) state.compare = state.compare.slice(1);
    state.compare.push(name);
  }
  syncUrl();
  render();
}
function toggleFav(name) {
  if (state.favorites.has(name)) state.favorites.delete(name);
  else state.favorites.add(name);
  localStorage.setItem(FAV_KEY, JSON.stringify([...state.favorites]));
  render();
}
function toggleCard(name) {
  if (state.openResorts.has(name)) state.openResorts.delete(name);
  else state.openResorts.add(name);
  syncUrl();
  render();
}

document.getElementById("resortList").onclick = (event) => {
  if (event.target.closest(".scroll-btn") || event.target.closest(".strip") || event.target.closest(".hist-chart-box")) return;
  const cmp = event.target.closest("[data-compare]");
  if (cmp) { toggleCompare(cmp.dataset.compare); return; }
  const fav = event.target.closest("[data-fav]");
  if (fav) { toggleFav(fav.dataset.fav); return; }
  const card = event.target.closest("[data-name]");
  if (card) toggleCard(card.dataset.name);
};
searchInput.oninput = (event) => {
  state.searchQuery = event.target.value;
  syncUrl();
  render();
};
document.getElementById("btnSummit").onclick = () => {
  state.elevMode = "summit";
  btnSummit.classList.add("active");
  btnBase.classList.remove("active");
  syncUrl();
  render();
};
document.getElementById("btnBase").onclick = () => {
  state.elevMode = "base";
  btnBase.classList.add("active");
  btnSummit.classList.remove("active");
  syncUrl();
  render();
};
document.getElementById("stormFilterBtn").onclick = (event) => {
  state.stormOnly = !state.stormOnly;
  event.currentTarget.classList.toggle("active", state.stormOnly);
  event.currentTarget.setAttribute("aria-pressed", state.stormOnly ? "true" : "false");
  syncUrl();
  render();
};
document.getElementById("modelPills").onclick = (event) => {
  const button = event.target.closest("[data-model]");
  if (!button) return;
  document.querySelectorAll("#modelPills .chip").forEach((chip) => chip.classList.remove("active"));
  button.classList.add("active");
  state.model = button.dataset.model;
  syncUrl();
  render();
};
document.getElementById("sortPills").onclick = (event) => {
  const button = event.target.closest("[data-sort]");
  if (!button) return;
  document.querySelectorAll("#sortPills .chip").forEach((chip) => chip.classList.remove("active"));
  button.classList.add("active");
  state.sortBy = button.dataset.sort;
  syncUrl();
  render();
};
document.getElementById("stateFilters").onclick = (event) => {
  const button = event.target.closest("[data-state]");
  if (!button) return;
  document.querySelectorAll("#stateFilters .chip").forEach((chip) => chip.classList.remove("active"));
  button.classList.add("active");
  state.stateFilter = button.dataset.state;
  syncUrl();
  render();
};
themeBtn.onclick = () => {
  state.theme = state.theme === "light" ? "dark" : "light";
  localStorage.setItem(THEME_KEY, state.theme);
  applyTheme();
};
unitsBtn.onclick = () => {
  state.units = state.units === "metric" ? "in" : "metric";
  localStorage.setItem(UNITS_KEY, state.units);
  applyUnits();
  render();
};
document.getElementById("refreshBtn").onclick = () => { loadData(true); loadArchive(true); };

// Install hint (beforeinstallprompt or iOS Add to Home Screen)
const installBanner = document.getElementById("installBanner");
const installActionBtn = document.getElementById("installActionBtn");
const installDismissBtn = document.getElementById("installDismissBtn");
let deferredInstallPrompt = null;
const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
let installDismissed = false;
try { installDismissed = localStorage.getItem(INSTALL_DISMISSED_KEY) === "1"; } catch (e) {}
if (!isStandalone && !installDismissed && installBanner) {
  installBanner.hidden = false;
}
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (!isStandalone && !installDismissed && installBanner && installActionBtn) {
    installBanner.hidden = false;
    installActionBtn.hidden = false;
    document.getElementById("installText").textContent = "Install Northeast Snow for one-tap offline lodge access.";
  }
});
if (installActionBtn) {
  installActionBtn.onclick = async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    installBanner.hidden = true;
  };
}
if (installDismissBtn) {
  installDismissBtn.onclick = () => {
    installDismissed = true;
    localStorage.setItem(INSTALL_DISMISSED_KEY, "1");
    installBanner.hidden = true;
  };
}

loadData(false);
loadArchive(false);
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then((reg) => {
        // A new worker activates itself and reloads open pages; also re-check when a tab regains focus.
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") reg.update().catch(() => {});
        });
      })
      .catch(() => {});
  });
}
