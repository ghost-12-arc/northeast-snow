import { ELEVATIONS, HOUR, MODELS, WIND_HOLD_MPH, WINDOWS } from "./forecast.js";
import { formatElev, formatRain, formatSnow, formatTemp, formatWind, windUnitLabel } from "./forecast-math.js";
import { RESORTS } from "./resorts.js";

const get = (id) => document.getElementById(id);
const nameLookup = new Set(RESORTS.map(({ name }) => name));
const regionNames = { VT: "Vermont", NH: "New Hampshire", ME: "Maine" };
const timezone = "America/New_York";
const clock = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", minute: "2-digit" });
const day = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short", day: "numeric" });
const hour = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric" });
const forecastKey = "ne_snow_forecast_v9";
const archiveKey = "ne_snow_archive_v2";
const forecastMaxAge = 6 * 60 * 60_000;
const favoritesKey = "ne_snow_favorites_v1";
const unitsKey = "ne_snow_units_v1";
const themeKey = "ne_snow_theme_v1";
const search = new URLSearchParams(location.search);

function read(key, fallback = null) {
  try {
    const value = localStorage.getItem(key);
    return value == null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

function save(key, data) {
  try { localStorage.setItem(key, JSON.stringify(data)); } catch { /* Storage is optional. */ }
}

function preference(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw?.replaceAll('"', "");
  } catch {
    return null;
  }
}

function resortNames(value) {
  return [...new Set(String(value ?? "").split(",").filter((name) => nameLookup.has(name)))];
}

const legacyWindows = { snow48: 48, snow7: 120, snow16: 240, weekend: 72 };
const requestedHours = Number(search.get("hours")) || legacyWindows[search.get("sort")];
const state = {
  hours: WINDOWS.some(({ hours }) => hours === requestedHours) ? requestedHours : 48,
  level: ELEVATIONS.includes(search.get("elev")) ? search.get("elev") : "summit",
  region: ["VT", "NH", "ME", "FAV"].includes(search.get("state")) ? search.get("state") : "ALL",
  query: search.get("q") ?? "",
  open: new Set(resortNames(search.get("open"))),
  compare: resortNames(search.get("compare")).slice(0, 3),
  favorites: new Set(resortNames(read(favoritesKey))),
  units: preference(unitsKey) === "metric" ? "metric" : "in",
  theme: preference(themeKey) === "light" ? "light" : "dark",
  book: null,
  archive: null,
  historyOpen: new Set(),
  source: "loading",
};

const snow = (n) => formatSnow(n, state.units);
const rain = (n) => formatRain(n, state.units);
const temp = (n) => formatTemp(n, state.units);
const elev = (n) => formatElev(n, state.units);
const wind = (n) => n == null ? "—" : formatWind(n, state.units) + " " + windUnitLabel(state.units);

function syncUrl() {
  const params = new URLSearchParams();
  if (state.hours !== 48) params.set("hours", String(state.hours));
  if (state.level !== "summit") params.set("elev", state.level);
  if (state.region !== "ALL") params.set("state", state.region);
  if (state.query.trim()) params.set("q", state.query.trim());
  if (state.open.size) params.set("open", [...state.open].join(","));
  if (state.compare.length) params.set("compare", state.compare.join(","));
  history.replaceState(null, "", params.size ? "?" + params + location.hash : location.pathname + location.hash);
}

function applyPreferences() {
  document.documentElement.dataset.theme = state.theme;
  document.querySelector('meta[name="theme-color"]').content = state.theme === "dark" ? "#0a111c" : "#e9f1f7";
  get("theme").textContent = state.theme === "dark" ? "☀" : "☾";
  get("units").textContent = state.units === "metric" ? "°C / cm" : "°F / in";
}

function updateControls() {
  get("windows").querySelectorAll("button").forEach((btn) => btn.setAttribute("aria-pressed", String(Number(btn.dataset.hours) === state.hours)));
  get("levels").querySelectorAll("button").forEach((btn) => btn.setAttribute("aria-pressed", String(btn.dataset.level === state.level)));
  get("summary").textContent = RESORTS.length + " resorts · " + (state.level === "summit" ? "Summit" : "Base") + " snowfall";
}

function agreement(report) {
  return '<span class="agreement ' + report.agreement.toLowerCase() + '"><span class="dot"></span>' + report.agreement + '</span>';
}

function snowQuality(slr) {
  if (slr == null) return "";
  if (slr >= 15) return "Light powder";
  return slr >= 10 ? "Packed powder" : "Wet / heavy";
}

function riskTags(summit, base, selected) {
  const labels = [];
  if (summit.gust >= WIND_HOLD_MPH) labels.push('<span class="tag warm">Wind-hold risk · ' + wind(summit.gust) + '</span>');
  if (base.rain >= 0.1 && summit.snow >= 0.5 && base.rain >= 2 * (summit.rain ?? 0)) {
    labels.push('<span class="tag mix">Rain at base</span>');
  } else if (selected.rain >= 0.1) {
    labels.push('<span class="tag mix">' + (selected.snow >= 0.2 ? "Rain / snow mix" : "Rain risk") + '</span>');
  }
  if (selected.iceChance >= 35) labels.push('<span class="tag warm">Icing signal</span>');
  if (selected.slr != null) labels.push('<span class="tag snow">' + snowQuality(selected.slr) + '</span>');
  return labels.join("");
}

function reportTotal(report) {
  if (report.snow == null) return "—";
  return snow(report.snow) + (report.coverage < state.hours ? " *" : "");
}

function renderHero(rows) {
  const leading = rows.find(({ report }) => report.coverage === state.hours && report.snow >= 0.1);
  const label = '<p class="eyebrow">Best powder bet</p>';
  if (!leading) {
    get("best").innerHTML = label + '<h2>' + (rows.some(({ report }) => report.coverage === state.hours) ? 'No fresh snow signal' : 'No complete forecast') + '</h2>';
    return;
  }
  const { resort, report } = leading;
  const summit = leading.data.summit.windows[state.hours];
  const showWind = summit.gust >= WIND_HOLD_MPH;
  get("best").innerHTML = label + '<div class="pick-main"><div><h2>' + resort.name
    + '</h2><p>' + regionNames[resort.state] + ' · ' + agreement(report) + ' agreement</p></div>'
    + '<strong>' + snow(report.snow) + '</strong></div>'
    + '<button class="pick-link" type="button" data-jump="' + resort.name + '">View forecast <span aria-hidden="true">↗</span></button>'
    + (showWind ? '<span class="pick-risk">Summit wind risk</span>' : '');
}

function renderOutlook(rows) {
  const leader = rows[0];
  const blocks = leader?.data[state.level].outlook.slice(10) ?? [];
  const head = '<h2>Extended outlook</h2><p class="muted">Lower confidence · Days 11–16</p>';
  if (!blocks.length) {
    get("outlook").innerHTML = head + '<p class="muted">No extended forecast available.</p>';
    return;
  }
  get("outlook").innerHTML = head + '<p class="outlook-name">' + leader.resort.name + ' · ' + state.level + '</p>'
    + '<ul class="outlook-list">' + blocks.map((block, idx) => '<li><span>'
      + day.format((state.book.start + (idx + 10) * 24 * HOUR) * 1000)
      + '</span><strong>' + snow(block.snow) + (block.snow != null && block.hours < 24 ? ' <small>partial</small>' : '') + '</strong></li>').join("") + '</ul>';
}

function modelChart(report) {
  const maximum = Math.max(0.1, ...report.totals.map(({ snow }) => snow ?? 0));
  return '<section class="detail-section"><h4>Model snowfall totals</h4><ul class="model-bars">'
    + MODELS.map((model, i) => {
      const total = report.totals[i];
      const partial = total.hours > 0 && total.hours < state.hours;
      return '<li><span>' + model.name + '<small>' + model.resolution + '</small></span>'
        + '<span class="model-track" aria-hidden="true"><i class="' + (partial ? "partial" : "") + '" style="--value:'
        + ((total.snow ?? 0) / maximum * 100) + '%"></i></span>'
        + '<span><strong>' + snow(total.snow) + '</strong>' + (partial ? '<small>' + total.hours + '/' + state.hours + 'h</small>' : '') + '</span></li>';
    }).join("") + '</ul>'
    + (report.spread ? '<p class="muted">Full-window spread ' + report.spread.map(snow).join('–') + ' · ' + report.models + ' models</p>'
      : '<p class="muted">Too few models cover the full window to calculate a spread.</p>')
    + '</section>';
}

function freezingChart(resort, timeline) {
  const wet = timeline.find((row) => row?.[5] != null && (row[0] > 0 || row[1] > 0));
  const point = wet ?? timeline.find((row) => row?.[5] != null);
  if (!point) return '<section class="detail-section"><h4>Rain–snow line</h4><p class="muted">Vertical profile unavailable.</p></section>';
  const index = timeline.indexOf(point);
  const [, , , , freezing, snowline] = point;
  const scaleMin = Math.min(0, snowline);
  const max = Math.max(resort.summit, freezing ?? 0, snowline) + 400;
  const position = (value) => (value - scaleMin) / (max - scaleMin) * 100;
  const markers = [
    ['Base', resort.base, ''], ['Summit', resort.summit, ''],
    ['Snow line', snowline, 'snow-marker'], ['Freezing level', freezing, 'freeze-marker'],
  ].filter(([, value]) => value != null);
  return '<section class="detail-section"><h4>Rain–snow line</h4><p class="muted">'
    + (wet ? "First precipitation signal" : "First available profile") + " · "
    + hour.format((state.book.start + index * HOUR) * 1000) + ' ET</p><ul class="elev-profile" aria-label="Elevations above sea level">'
    + markers.map(([label, value, cls]) => '<li><span>' + label + '</span><span class="profile-track"><i class="'
      + cls + '" style="--position:' + position(value) + '%"></i></span><strong>' + elev(value) + '</strong></li>').join("")
    + '</ul></section>';
}

function hourlyTimeline(timeline) {
  const limit = state.hours === 24 ? 24 : 48;
  const rows = timeline.slice(0, limit);
  const maxSnow = Math.max(0.1, ...rows.map((row) => row?.[0] ?? 0));
  const cells = rows.map((row, i) => {
    const time = (state.book.start + i * HOUR) * 1000;
    const [depth, liquid, degrees, gust] = row ?? [];
    const wet = liquid >= 0.01;
    const snowy = depth >= 0.01;
    const type = !row ? "No data" : snowy && wet ? "Mix" : snowy ? "Snow" : wet ? "Rain" : "Dry";
    const label = hour.format(time);
    return '<li class="' + (wet ? "wet" : snowy ? "snowy" : "") + '">'
      + '<span>' + (i === 0 || label === "12 AM" ? day.format(time) + ' · ' : '') + label + '</span>'
      + '<span class="hour-track" aria-hidden="true"><i style="--value:' + (depth ?? 0) / maxSnow * 100 + '%"></i></span>'
      + '<strong>' + (snowy ? snow(depth) : wet ? rain(liquid) : type) + '</strong>'
      + (snowy && wet ? '<small>Mix · ' + rain(liquid) + '</small>' : '')
      + '<small>' + temp(degrees) + ' · ' + wind(gust) + '</small></li>';
  }).join("");
  return '<section class="detail-section hour-section"><h4>Next ' + limit + ' hours</h4>'
    + '<p class="muted">Eastern time · Snow or rain, temperature and gusts</p>'
    + '<ul class="hourly" tabindex="0" aria-label="Hourly forecast, scroll for more hours">' + cells + '</ul></section>';
}

function historySection(resort) {
  const isOpen = state.historyOpen.has(resort.name);
  const record = state.archive?.resorts.find(({ name }) => name === resort.name)?.[state.level];
  const body = !isOpen ? '' : record?.last7Days.length ? '<div class="history-totals">'
    + '<p>Latest modeled day <strong>' + snow(record.last24h) + '</strong></p>'
    + '<p>Last 7 modeled days <strong>' + snow(record.last7d) + '</strong></p>'
    + '<p>Since Nov 1 <strong>' + snow(record.seasonTotal) + '</strong></p></div>'
    + '<p class="muted">Open-Meteo reanalysis through ' + record.last7Days.at(-1).date + '.</p>'
    : '<p class="muted">' + (state.archive ? 'Modeled snowfall history is unavailable.' : 'Loading modeled snowfall…') + '</p>';
  return '<section class="detail-section history-section"><button type="button" class="quiet" data-history="' + resort.name
    + '" aria-expanded="' + isOpen + '">' + (isOpen ? 'Hide' : 'Show') + ' modeled snowfall history</button>' + body + '</section>';
}

function renderDetails(row) {
  const { resort, data, report } = row;
  const levels = get("levels").innerHTML;
  const chances = [ ["Snow", report.snowChance], ["Rain", report.rainChance], ["Ice type", report.iceChance] ].filter(([, chance]) => chance != null);
  return '<div class="detail-header"><h3>' + resort.name + ' forecast</h3><div class="segmented" role="group" aria-label="Resort forecast elevation">'
    + levels + '</div></div><div class="point-values">'
    + ELEVATIONS.map((level) => '<div><span>' + level + ' · ' + elev(resort[level]) + '</span><strong>' + reportTotal(data[level].windows[state.hours]) + '</strong></div>').join("")
    + '<div><span>Fresh snow ratio</span><strong>' + (report.slr == null ? '—' : report.slr + ':1') + '</strong></div>'
    + '<div><span>Peak summit gust</span><strong>' + wind(data.summit.windows[state.hours].gust) + '</strong></div></div>'
    + (chances.length ? '<p class="probabilities">Peak hourly NBM probabilities · ' + chances.map(([name, chance]) => name + ' ' + chance + '%').join(' · ') + '</p>' : '')
    + '<div class="detail-grid">' + modelChart(report) + freezingChart(resort, data[state.level].timeline) + '</div>'
    + hourlyTimeline(data[state.level].timeline) + historySection(resort);
}

function renderResort(row, index) {
  const { resort, data, report } = row;
  const { name } = resort;
  const open = state.open.has(name);
  const id = 'details-' + row.index;
  const fav = state.favorites.has(name);
  const compare = state.compare.includes(name);
  const tags = riskTags(data.summit.windows[state.hours], data.base.windows[state.hours], report);
  return '<article id="resort-' + row.index + '" class="resort-card ' + (open ? 'open' : '') + '"><div class="resort-row">'
    + '<div class="mountain"><span class="rank">' + (index + 1) + '</span><div><h3><button type="button" class="resort-name" data-open="' + name
    + '" aria-controls="' + id + '" aria-expanded="' + open + '">' + name + '<span aria-hidden="true">⌄</span></button></h3><p>'
    + regionNames[resort.state] + ' · ' + elev(resort[state.level]) + '</p></div></div>'
    + '<div class="resort-agreement">' + agreement(report)
    + (report.spread ? '<small>' + report.spread.map(snow).join('–') + '</small>' : '') + '</div>'
    + '<div class="resort-total"><strong>' + reportTotal(report) + '</strong><small>' + (report.coverage && report.coverage < state.hours ? report.coverage + 'h available' : '') + '</small></div></div>'
    + '<div class="resort-tools"><div class="tags">' + tags + '</div><div class="row-actions">'
    + '<button class="action" type="button" data-fav="' + name + '" aria-pressed="' + fav + '" aria-label="Favorite ' + name + '" title="Favorite">' + (fav ? '★' : '☆') + '</button>'
    + '<button class="action" type="button" data-compare="' + name + '" aria-pressed="' + compare + '" aria-label="Compare ' + name + '"' + (!compare && state.compare.length >= 3 ? ' disabled' : '') + '>' + (compare ? '✓ Compare' : '+ Compare') + '</button></div></div>'
    + '<div class="details" id="' + id + '"' + (open ? '' : ' hidden') + '>' + (open ? renderDetails(row) : '') + '</div></article>';
}

function renderComparison(rows) {
  const selected = state.compare.map((name) => rows.find((row) => row.resort.name === name)).filter(Boolean);
  get("compare").hidden = !selected.length;
  get("compare").innerHTML = '<h2>Compare resorts</h2><p class="muted">' + state.level + ' · ' + state.hours + ' forecast hours</p>'
    + selected.map(({ resort, report }) => '<div class="comparison"><button type="button" class="text-button" data-jump="' + resort.name
      + '">' + resort.name + '</button><strong>' + reportTotal(report) + '</strong><button type="button" class="action" data-compare="'
      + resort.name + '" aria-label="Remove ' + resort.name + ' from comparison">×</button></div>').join("");
}

function render() {
  updateControls();
  if (!state.book) return;
  const all = RESORTS.map((resort, index) => ({
    resort, index, data: state.book.resorts[index], report: state.book.resorts[index][state.level].windows[state.hours],
  }));
  const ranked = all.filter(({ resort }) => {
    const query = state.query.trim().toLowerCase();
    const matchesRegion = state.region === "ALL" || state.region === resort.state || (state.region === "FAV" && state.favorites.has(resort.name));
    return matchesRegion && (resort.name + " " + regionNames[resort.state] + " " + resort.state).toLowerCase().includes(query);
  }).sort((a, b) => Number(b.report.coverage === state.hours) - Number(a.report.coverage === state.hours)
    || (b.report.snow ?? -1) - (a.report.snow ?? -1) || a.resort.name.localeCompare(b.resort.name));
  const focus = document.activeElement;
  const priorCard = focus?.closest(".resort-card")?.id;
  const sortBy = ['open', 'compare', 'fav', 'history', 'level'].find((key) => focus?.dataset?.[key]);
  const scrolls = new Map([...document.querySelectorAll('.hourly')].map((list) => [list.closest('.resort-card').id, list.scrollLeft]));
  const list = get("resorts");
  list.setAttribute("aria-busy", "false");
  list.innerHTML = ranked.length ? ranked.map(renderResort).join("") : '<p class="empty">No resorts match these filters.</p>';
  renderHero(ranked);
  renderOutlook(ranked);
  renderComparison(all);
  for (const [id, scroll] of scrolls) {
    const timeline = get(id)?.querySelector(".hourly");
    if (timeline) timeline.scrollLeft = scroll;
  }
  if (priorCard && sortBy) {
    const replacement = [...(get(priorCard)?.querySelectorAll("button") ?? [])]
      .find((button) => button.dataset[sortBy] === focus.dataset[sortBy]);
    replacement?.focus({ preventScroll: true });
  }
}

function change() {
  syncUrl();
  render();
}

function jumpToResort(name) {
  const index = RESORTS.findIndex((resort) => resort.name === name);
  if (index < 0) return;
  if (!get("resort-" + index)) {
    state.query = "";
    state.region = "ALL";
    get("query").value = "";
    get("region").value = "ALL";
  }
  state.open.add(name);
  change();
  const card = get("resort-" + index);
  card?.querySelector(".resort-name").focus({ preventScroll: true });
  card?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
}

function setStatus(message) {
  get("status").textContent = message;
}

function validForecast(data) {
  return Number.isFinite(data?.generatedAt) && Number.isFinite(data.start)
    && data.resorts?.length === RESORTS.length
    && RESORTS.every(({ name }, i) => name === data.resorts[i]?.name
      && ELEVATIONS.every((level) => WINDOWS.every(({ hours }) => data.resorts[i][level]?.windows?.[hours])));
}

function useForecast(data, message) {
  state.book = data;
  setStatus(message + " · " + clock.format(data.generatedAt) + " ET");
  render();
}

async function getWeather(path) {
  const response = await fetch("./api/" + path, { signal: AbortSignal.timeout(29_000) });
  if (!response.ok) throw new Error("Weather request failed");
  return response.json();
}

async function loadForecast(force = false) {
  const refresh = get("refresh");
  if (refresh.disabled) return;
  const cached = read(forecastKey);
  if (!state.book && validForecast(cached) && Date.now() - cached.generatedAt < forecastMaxAge) {
    useForecast(cached, "Cached forecast");
  }
  if (!force && state.book && !state.book.stale && Date.now() - state.book.generatedAt < 15 * 60_000) return;
  refresh.disabled = true;
  if (!state.book) {
    setStatus("Loading forecast");
    get("resorts").setAttribute("aria-busy", "true");
  }
  try {
    const data = await getWeather("forecast");
    if (!validForecast(data) || Date.now() - data.generatedAt >= forecastMaxAge) throw new Error("Expired forecast");
    save(forecastKey, data);
    useForecast(data, data.stale ? "Cached forecast" : "Fetched");
  } catch {
    if (state.book && Date.now() - state.book.generatedAt < forecastMaxAge) {
      setStatus("Refresh unavailable · cached " + clock.format(state.book.generatedAt) + " ET");
    } else {
      state.book = null;
      get("resorts").setAttribute("aria-busy", "false");
      get("resorts").innerHTML = '<p class="empty">Forecast unavailable. Use Refresh to try again.</p>';
      get("best").innerHTML = '<p class="eyebrow">Best powder bet</p><h2>Forecast unavailable</h2>';
      renderOutlook([]);
      renderComparison([]);
      setStatus("Forecast unavailable");
    }
  } finally {
    refresh.disabled = false;
  }
}

let archiveRequest;
function loadArchive() {
  if (archiveRequest || state.archive) return;
  const cached = read(archiveKey);
  if (Array.isArray(cached?.resorts) && Date.now() - cached.generatedAt < 12 * 60 * 60_000) {
    state.archive = cached;
    render();
    return;
  }
  archiveRequest = getWeather("archive").then((archive) => {
    if (!Array.isArray(archive?.resorts)) throw new Error("Invalid archive");
    state.archive = archive;
    save(archiveKey, archive);
  }).catch(() => { state.archive = { resorts: [] }; }).finally(() => {
    archiveRequest = null;
    render();
  });
}

get("windows").innerHTML = WINDOWS.map(({ hours, label }) => '<button type="button" data-hours="' + hours + '">' + label + '</button>').join("");
get("query").value = state.query;
get("region").value = state.region;
get("query").addEventListener("input", (event) => { state.query = event.target.value; change(); });
get("region").addEventListener("change", (event) => { state.region = event.target.value; change(); });
get("units").onclick = () => {
  state.units = state.units === "metric" ? "in" : "metric";
  save(unitsKey, state.units);
  applyPreferences();
  render();
};
get("theme").onclick = () => {
  state.theme = state.theme === "light" ? "dark" : "light";
  save(themeKey, state.theme);
  applyPreferences();
};
get("refresh").onclick = () => loadForecast(true);
document.querySelector("main").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const { level, hours, open, jump, fav, compare, history: past } = button.dataset;
  if (jump) { jumpToResort(jump); return; }
  if (level) state.level = level;
  else if (hours) state.hours = Number(hours);
  else if (open) {
    if (state.open.has(open)) state.open.delete(open);
    else state.open.add(open);
  } else if (fav) {
    if (state.favorites.has(fav)) state.favorites.delete(fav);
    else state.favorites.add(fav);
    save(favoritesKey, [...state.favorites]);
  } else if (compare) {
    if (state.compare.includes(compare)) state.compare = state.compare.filter((name) => name !== compare);
    else if (state.compare.length < 3) state.compare.push(compare);
  } else if (past) {
    if (state.historyOpen.has(past)) state.historyOpen.delete(past);
    else { state.historyOpen.add(past); loadArchive(); }
  } else return;
  change();
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  get("install").hidden = false;
  get("install").onclick = async () => {
    await event.prompt();
    get("install").hidden = true;
  };
});
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(() => {});
  }, { once: true });
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) loadForecast();
});
applyPreferences();
updateControls();
loadForecast();
