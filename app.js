import { WIND_HOLD_MPH, WINDOWS, HOUR, MODELS } from "./forecast.js";
import { formatSnow, formatTemp, recentSnowfall } from "./forecast-math.js";
import { RESORTS } from "./resorts.js";

const get = (id) => document.getElementById(id);
const timezone = "America/New_York";
const clock = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", minute: "2-digit" });
const hourLabel = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric" });
const weekday = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short" });
const shortDate = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short", month: "short", day: "numeric" });
const hourOfDay = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", hourCycle: "h23" });
const forecastKey = "ne_snow_forecast_v10";
const archiveKey = "ne_snow_archive_v3";
const archiveMaxAge = 12 * 60 * 60_000;
const maxAge = 6 * 60 * 60_000;
const regionNames = { VT: "Vermont", NH: "New Hampshire", ME: "Maine" };
const conditions = {
  snow: { icon: "❄", label: "Snowing" }, mix: { icon: "🌨", label: "Rain and snow" },
  rain: { icon: "🌧", label: "Rain" }, ice: { icon: "🌨", label: "Wintry mix" },
  sun: { icon: "☀", label: "Clear" }, moon: { icon: "☾", label: "Clear" },
  partly: { icon: "⛅", label: "Partly cloudy" }, clouds: { icon: "☁", label: "Cloudy" },
  dry: { icon: "◇", label: "No snow or rain" }, unknown: { icon: "–", label: "Unavailable" },
};

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage is optional. */ }
}

function routeState() {
  const params = new URLSearchParams(location.search);
  const requested = Number(params.get("hours"));
  const legacySort = { snow48: 72, snow7: 168, snow16: 168, weekend: 72 };
  const region = params.get("state");
  const name = params.get("resort") ?? params.get("open")?.split(",").find((item) => RESORTS.some((resort) => resort.name === item));
  return {
    resort: RESORTS.find((resort) => resort.name === name) ?? null,
    level: params.get("elev") === "base" ? "base" : "summit",
    hours: requested >= 120 ? 168 : requested >= 48 ? 72 : requested === 24 ? 24 : legacySort[params.get("sort")] ?? 24,
    region: Object.hasOwn(regionNames, region) || region === "FAV" ? region : "ALL",
    query: params.get("q") ?? "",
  };
}

const storedFavorites = read("ne_snow_favorites_v1", []);
const state = {
  ...routeState(),
  units: read("ne_snow_units_v1", "in") === "metric" ? "metric" : "in",
  theme: read("ne_snow_theme_v1", "dark") === "light" ? "light" : "dark",
  favorites: new Set(Array.isArray(storedFavorites) ? storedFavorites : []),
  book: null,
  archive: null,
  archiveState: "idle",
};
const snow = (amount) => formatSnow(amount, state.units);
const depth = (amount) => snow(amount).replace(/"$/, " in");
const temp = (degrees) => formatTemp(degrees, state.units);
const weatherNow = (point) => {
  if (!point) return null;
  const index = Math.floor((Date.now() / 1000 - state.book.start) / HOUR);
  return index < 0 ? point.current : point.timeline[index] ?? null;
};

function routeUrl(resort = state.resort) {
  const params = new URLSearchParams();
  if (resort) params.set("resort", resort.name);
  if (state.hours !== 24) params.set("hours", state.hours);
  if (state.level === "base") params.set("elev", "base");
  if (state.region !== "ALL") params.set("state", state.region);
  if (state.query.trim()) params.set("q", state.query.trim());
  return location.pathname + (params.size ? "?" + params : "");
}

function condition(point, time) {
  if (!point || (point.snow == null && point.rain == null && point.cloud == null)) return "unknown";
  if (point.snow >= 0.05 && point.rain >= 0.01) return "mix";
  if (point.snow >= 0.05) return "snow";
  if (point.rain >= 0.01 && point.iceChance >= 35) return "ice";
  if (point.rain >= 0.01) return "rain";
  if (point.cloud == null) return "dry";
  if (point.cloud >= 70) return "clouds";
  const localHour = time == null ? 12 : Number(hourOfDay.format(time));
  if (localHour < 7 || localHour >= 17) return point.cloud >= 30 ? "clouds" : "moon";
  return point.cloud >= 30 ? "partly" : "sun";
}

function icon(key, accessible = false) {
  const { icon: symbol, label } = conditions[key];
  const aria = accessible ? ' role="img" aria-label="' + label + '"' : ' aria-hidden="true"';
  return '<span class="weather-icon ' + key + '"' + aria + '>' + symbol + '</span>';
}

function callouts(data, hours) {
  const summit = data.summit.windows[hours];
  const base = data.base.windows[hours];
  const report = data[state.level].windows[hours];
  const messages = [];
  if (report.snow >= 1 && report.slr >= 13 && report.rain < 0.1) messages.push("Powder expected");
  else if (report.snow >= 0.5 && report.slr != null && report.slr < 10) messages.push("Wet snow expected");
  if (base.rain >= 0.1 && (base.rainChance >= 40 || summit.snow >= 0.5)) messages.push("Rain risk at base");
  if (summit.gust >= WIND_HOLD_MPH) messages.push("High wind · Lift holds possible");
  return messages;
}

function forecastAmount(report, hours) {
  return report?.coverage === hours ? snow(report.snow) : "—";
}

function renderList() {
  get("list-caption").textContent = (state.level === "base" ? "Base" : "Summit") + " snowfall · most snow first";
  get("windows").querySelectorAll("button").forEach((button) => {
    button.setAttribute("aria-pressed", String(Number(button.dataset.hours) === state.hours));
  });
  const list = get("resorts");
  const query = state.query.trim().toLowerCase();
  const matching = RESORTS.filter(({ name, state: region }) => {
    const inRegion = state.region === "ALL" || region === state.region || (state.region === "FAV" && state.favorites.has(name));
    return inRegion && (name + " " + regionNames[region]).toLowerCase().includes(query);
  });
  const rows = matching.map((resort) => ({ resort, data: state.book?.resorts[RESORTS.indexOf(resort)] }));
  const rank = (data) => {
    const report = data?.[state.level].windows[state.hours];
    return report?.coverage === state.hours ? report.snow : -1;
  };
  rows.sort((a, b) => rank(b.data) - rank(a.data) || a.resort.name.localeCompare(b.resort.name));
  list.setAttribute("aria-busy", String(!state.book && !forecastUnavailable));
  list.innerHTML = rows.map(({ resort, data }) => {
    const point = data?.[state.level];
    const current = weatherNow(point);
    const key = condition(current, Date.now());
    const precipitationNow = ["snow", "mix", "rain", "ice"].includes(key);
    const status = point ? (precipitationNow ? conditions[key].label : callouts(data, 24)[0] ?? conditions[key].label)
      : forecastUnavailable ? "Forecast unavailable" : "Loading weather";
    return '<a class="resort-card" data-resort="' + resort.name + '" href="' + routeUrl(resort).replaceAll("&", "&amp;") + '">'
      + '<div class="card-place"><strong>' + resort.name + '</strong><span>' + status + '</span></div>'
      + '<div class="card-weather' + (!point && !forecastUnavailable ? ' loading' : '') + '">' + icon(key) + '<strong>' + temp(current?.temp) + '</strong></div>'
      + '<div class="card-snow">' + WINDOWS.map(({ hours, label }) => '<span' + (hours === state.hours ? ' class="selected"' : '') + '>'
        + '<small>' + label + '</small><strong>' + forecastAmount(point?.windows[hours], hours) + '</strong></span>').join("") + '</div></a>';
  }).join("") || '<p class="empty">' + (state.region === "FAV" && !state.favorites.size ? "No favorites yet. Open a resort to save it." : "No resorts match your search.") + '</p>';
}

function chance(hour) {
  const percentages = [
    [hour?.snowChance, "snow"], [hour?.rainChance, "rain"], [hour?.iceChance, "wintry mix"],
  ].filter(([value]) => value > 0);
  return percentages.map(([value, type]) => '<small>' + Math.round(value) + "% " + type + '</small>').join("");
}

function hourly(point) {
  const elapsed = state.book ? Math.max(0, Math.floor((Date.now() / 1000 - state.book.start) / HOUR) + 1) : 0;
  const hours = Array.from({ length: 24 }, (_, i) => point?.timeline[elapsed + i]);
  return '<section class="panel hourly-panel"><h2>Hourly forecast</h2><ul class="hourly" tabindex="0" aria-label="Next 24 hours, Eastern time">'
    + hours.map((hour, i) => {
      const time = state.book ? (state.book.start + (elapsed + i) * HOUR) * 1000 : null;
      return '<li><span>' + (time ? hourLabel.format(time) : "—") + '</span>'
        + icon(condition(hour, time), true) + '<strong>' + temp(hour?.temp) + '</strong><span class="chances">' + chance(hour) + '</span></li>';
    }).join("") + '</ul></section>';
}

function weekly(point) {
  const days = Array.from({ length: 7 }, (_, i) => point?.days[i]);
  const lows = days.flatMap((day) => day?.low == null ? [] : [day.low]);
  const highs = days.flatMap((day) => day?.high == null ? [] : [day.high]);
  const min = lows.length ? Math.min(...lows) : 0;
  const span = highs.length ? Math.max(1, Math.max(...highs) - min) : 1;
  const percent = (value) => (value - min) / span * 100;
  return '<section class="panel weekly-panel"><h2>7-day snowfall forecast</h2>'
    + '<div class="weekly-labels" aria-hidden="true"><span>Day</span><span>Snow</span><span>Low / high</span></div><ul class="weekly">'
    + days.map((day, i) => {
      const range = day?.low == null ? "" : '<i style="--start:' + percent(day.low) + '%;--end:' + (100 - percent(day.high)) + '%"></i>';
      return '<li><strong>' + (i === 0 ? "Today" : day ? weekday.format(day.time) : "—") + '</strong>'
        + icon(condition(day), true) + '<strong class="daily-snow">' + depth(day?.snow) + '<span class="sr-only"> of snow</span></strong>'
        + '<span class="low">' + temp(day?.low) + '</span><span class="temperature-bar" aria-hidden="true">' + range + '</span><span>' + temp(day?.high) + '</span></li>';
    }).join("") + '</ul></section>';
}

function technicalDetails(data) {
  const report = data?.[state.level].windows[state.hours];
  const label = WINDOWS.find(({ hours }) => hours === state.hours).label;
  if (!report) return '<p>Forecast details are unavailable.</p>';
  return '<p><strong>' + report.agreement + ' model agreement</strong> · next ' + label + '</p>'
    + '<p>Agreement describes how closely forecasts line up for the same hours.</p>'
    + '<ul class="model-list">' + MODELS.map((model, i) => {
      const total = report.totals[i];
      return '<li><span>' + model.name + '</span><strong>' + snow(total.snow)
        + (total.hours > 0 && total.hours < state.hours ? ' <small>(' + total.hours + 'h only)</small>' : "") + '</strong></li>';
    }).join("") + '</ul>';
}

function archiveDetails() {
  const record = state.archive?.resorts.find(({ name }) => name === state.resort?.name)?.[state.level];
  const { days, total, count } = recentSnowfall(record?.last30Days ?? []);
  const loading = state.archiveState === "idle" || state.archiveState === "loading";
  const status = loading ? "Loading snowfall history…" : count < 7
    ? (count ? "Estimate from " + count + " of 7 days" : "Snowfall estimates unavailable") : "Estimated snowfall";
  return '<div class="history-heading"><div><h2>Past 7 days of snow</h2><p role="status">' + status + '</p></div>'
    + '<div class="history-total"><strong>' + depth(total) + '</strong><span>' + (count > 0 && count < 7 ? "partial total" : "total") + '</span></div></div>'
    + '<ul class="history-days">' + days.map(({ date, snow }) => '<li><span>'
      + shortDate.format(new Date(date + "T12:00:00Z")) + '</span><strong>' + depth(snow)
      + '<span class="sr-only"> of snow</span></strong></li>').join("") + '</ul>';
}

function renderDetail() {
  const resort = state.resort;
  const data = state.book?.resorts[RESORTS.indexOf(resort)];
  const point = data?.[state.level];
  const current = weatherNow(point);
  const key = condition(current, Date.now());
  const detail = get("detail");
  const drawerOpen = detail.querySelector("#forecast-details")?.open ?? false;
  const scroll = detail.querySelector(".hourly")?.scrollLeft ?? 0;
  const favorite = state.favorites.has(resort.name);
  get("favorite").textContent = favorite ? "★ Saved" : "☆ Save";
  get("favorite").setAttribute("aria-pressed", String(favorite));
  get("back").href = routeUrl(null);
  detail.setAttribute("aria-busy", String(!state.book && !forecastUnavailable));
  detail.innerHTML = '<div class="resort-hero"><h1 id="resort-title" tabindex="-1">' + resort.name + '</h1>'
    + '<div class="current' + (!point && !forecastUnavailable ? ' loading' : '') + '">' + icon(key) + '<strong>' + temp(current?.temp) + '</strong></div>'
    + '<p>' + (point ? conditions[key].label : forecastUnavailable ? "Forecast unavailable" : "Loading weather…") + '</p>'
    + '<div class="pill elevation" role="group" aria-label="Resort elevation">'
    + ['summit', 'base'].map((level) => '<button type="button" data-level="' + level + '" aria-pressed="' + (state.level === level) + '">' + level + '</button>').join("") + '</div></div>'
    + '<ul class="callouts">' + (data ? callouts(data, 24).map((label) => '<li>' + label + '</li>').join("") : '') + '</ul>'
    + weekly(point) + '<section class="panel history-panel" id="archive-content" aria-label="Past 7 days of snow">' + archiveDetails() + '</section>'
    + hourly(point)
    + '<details class="panel drawer" id="forecast-details"' + (drawerOpen ? " open" : "") + '><summary>Forecast details</summary><div class="drawer-body">'
    + technicalDetails(data) + '</div></details>';
  detail.querySelector(".hourly").scrollLeft = scroll;
  if (state.archiveState === "idle") loadArchive();
}

function render() {
  const active = document.activeElement;
  get("resort-list").hidden = !!state.resort;
  get("resort-view").hidden = !state.resort;
  if (state.resort) {
    renderDetail();
    if (active?.dataset?.level) document.querySelector('[data-level="' + active.dataset.level + '"]')?.focus({ preventScroll: true });
  } else {
    renderList();
    if (active?.dataset?.resort) [...get("resorts").querySelectorAll("a")].find((link) => link.dataset.resort === active.dataset.resort)?.focus({ preventScroll: true });
  }
}

function navigate(resort) {
  if (state.resort === resort) return;
  state.resort = resort;
  get("detail").replaceChildren();
  history.pushState(null, "", routeUrl());
  render();
  get(resort ? "resort-title" : "list-title").focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function applyPreferences() {
  const metric = state.units === "metric";
  const light = state.theme === "light";
  document.documentElement.dataset.theme = state.theme;
  document.querySelector('meta[name="theme-color"]').content = light ? "#e8eff8" : "#101c2e";
  get("units").textContent = metric ? "°C / cm" : "°F / in";
  get("units").setAttribute("aria-label", metric ? "Use Fahrenheit and inches" : "Use Celsius and centimeters");
  get("theme").textContent = light ? "☾" : "☀";
  get("theme").setAttribute("aria-label", light ? "Use dark appearance" : "Use light appearance");
}

function validForecast(book) {
  return Number.isFinite(book?.generatedAt) && Number.isFinite(book.start)
    && Date.now() - book.generatedAt < maxAge && book.resorts?.length === RESORTS.length
    && RESORTS.every(({ name }, i) => name === book.resorts[i]?.name && ["summit", "base"].every((level) => {
      const point = book.resorts[i][level];
      return point && Array.isArray(point.days) && Array.isArray(point.timeline)
        && WINDOWS.every(({ hours }) => point.windows?.[hours]);
    }));
}

function useForecast(book) {
  state.book = book;
  get("status").textContent = (book.stale ? "Saved forecast · " : "Updated ") + clock.format(book.generatedAt) + " ET";
  render();
}

async function weather(path) {
  const response = await fetch("./api/" + path, { signal: AbortSignal.timeout(29_000) });
  if (!response.ok) throw new Error("Weather request failed");
  return response.json();
}

let forecastUnavailable = false;
async function loadForecast() {
  const refresh = get("refresh");
  if (refresh.disabled) return;
  refresh.disabled = true;
  try {
    const book = await weather("forecast");
    if (!validForecast(book)) throw new Error("Invalid forecast");
    forecastUnavailable = false;
    save(forecastKey, book);
    useForecast(book);
  } catch {
    if (validForecast(state.book)) useForecast({ ...state.book, stale: true });
    else {
      forecastUnavailable = true;
      state.book = null;
      get("status").textContent = "Forecast unavailable. Try refreshing.";
      render();
    }
  } finally {
    refresh.disabled = false;
  }
}

async function loadArchive() {
  if (!state.resort || state.archiveState === "loading") return;
  const cache = state.archive ?? read(archiveKey, null);
  if (cache?.resorts?.length === RESORTS.length && Date.now() - cache.generatedAt < archiveMaxAge) {
    state.archive = cache;
    state.archiveState = "loaded";
    get("archive-content").innerHTML = archiveDetails();
    return;
  }
  state.archiveState = "loading";
  get("archive-content").innerHTML = archiveDetails();
  try {
    const archive = await weather("archive");
    if (archive?.resorts?.length !== RESORTS.length) throw new Error("Invalid snowfall history");
    state.archive = archive;
    save(archiveKey, archive);
  } catch {
    state.archive = null;
  } finally {
    state.archiveState = state.archive ? "loaded" : "unavailable";
    if (get("archive-content")) get("archive-content").innerHTML = archiveDetails();
  }
}

function updateListFilters() {
  get("query").value = state.query;
  get("region").value = state.region;
}

get("windows").innerHTML = WINDOWS.map(({ hours, label }) => '<button type="button" data-hours="' + hours + '">' + label + '</button>').join("");
get("query").addEventListener("input", (event) => {
  state.query = event.target.value;
  history.replaceState(null, "", routeUrl());
  renderList();
});
get("region").addEventListener("change", (event) => {
  state.region = event.target.value;
  history.replaceState(null, "", routeUrl());
  renderList();
});
get("units").onclick = () => {
  state.units = state.units === "metric" ? "in" : "metric";
  save("ne_snow_units_v1", state.units);
  applyPreferences();
  render();
};
get("theme").onclick = () => {
  state.theme = state.theme === "light" ? "dark" : "light";
  save("ne_snow_theme_v1", state.theme);
  applyPreferences();
};
get("refresh").onclick = () => {
  loadForecast();
  if (state.resort) loadArchive();
};
get("favorite").onclick = () => {
  const { name } = state.resort;
  if (state.favorites.has(name)) state.favorites.delete(name);
  else state.favorites.add(name);
  save("ne_snow_favorites_v1", [...state.favorites]);
  renderDetail();
};
document.addEventListener("click", (event) => {
  const link = event.target.closest("a[data-resort], #back, #home-link");
  if (link && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
    if (link.id !== "home-link" || state.resort) {
      event.preventDefault();
      navigate(RESORTS.find(({ name }) => name === link.dataset.resort) ?? null);
    }
    return;
  }
  const button = event.target.closest("button[data-hours], button[data-level]");
  if (!button) return;
  if (button.dataset.level) state.level = button.dataset.level;
  else state.hours = Number(button.dataset.hours);
  history.replaceState(null, "", routeUrl());
  render();
});
window.addEventListener("popstate", () => {
  Object.assign(state, routeState());
  get("detail").replaceChildren();
  updateListFilters();
  render();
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
  if (!document.hidden && (!state.book || Date.now() - state.book.generatedAt > 120 * 60_000)) loadForecast();
});
applyPreferences();
updateListFilters();
const cached = read(forecastKey, null);
if (validForecast(cached)) useForecast(cached);
else render();
loadForecast();
