import { comparisonRows, WIND_HOLD_MPH, FORECAST_WINDOWS, WINDOWS, HOUR, MODELS } from "./forecast.js";
import { formatElev, formatSnow, formatTemp, formatWind, windUnitLabel, recentSnowfall } from "./forecast-math.js";
import { RESORTS } from "./resorts.js";

const get = (id) => document.getElementById(id);
const timezone = "America/New_York";
const clock = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", minute: "2-digit" });
const hourLabel = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric" });
const weekday = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short" });
const shortDate = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short", month: "short", day: "numeric" });
const hourOfDay = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", hourCycle: "h23" });
const forecastKey = "ne_snow_forecast_v12";
const archiveKey = "ne_snow_archive_v3";
const archiveMaxAge = 12 * 60 * 60_000;
const maxAge = 6 * 60 * 60_000;
const regionNames = { VT: "Vermont", NH: "New Hampshire", ME: "Maine" };
const conditions = {
  snow: { label: "Snowing" }, mix: { label: "Rain and snow" },
  rain: { label: "Rain" }, ice: { label: "Wintry mix" },
  sun: { label: "Clear" }, moon: { label: "Clear" },
  partly: { label: "Partly cloudy" }, clouds: { label: "Cloudy" },
  dry: { label: "No snow or rain" }, unknown: { label: "Unavailable" },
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
    hours: requested === 120 ? 120 : requested > 120 ? 168 : requested >= 48 ? 72 : requested === 24 ? 24 : legacySort[params.get("sort")] ?? 120,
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
  if (state.hours !== 120) params.set("hours", state.hours);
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

const paths = {
  star: "M12 2.7 15 9l6.9.9-5 4.8 1.2 6.7-6.1-3.3-6.1 3.3 1.2-6.7-5-4.8L9 9Z",
  moon: "M21 14A9.5 9.5 0 0 1 10 3a9.4 9.4 0 1 0 11 11Z",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  snow: "M12 2v20M3.4 7l17.2 10M3.4 17 20.6 7M9 4l3 3 3-3M9 20l3-3 3 3M4 10l4-1-1-4m10 14-1-4 4-1M4 14l4 1-1 4M17 5l-1 4 4 1",
  clouds: "M6 18a4.5 4.5 0 0 1-.2-9A6.2 6.2 0 0 1 18 10a4 4 0 0 1 0 8Z",
  rain: "M6 14a4 4 0 0 1 0-8 6.4 6.4 0 0 1 12 1 3.5 3.5 0 0 1 0 7ZM8 17l-1 3m6-3-1 4m6-4-1 3",
  partly: "M4 9a5 5 0 0 1 9-3M7 2V1m-5 4L1 4m0 8h2M8 20a4 4 0 0 1 0-8 5.5 5.5 0 0 1 11 1 3.5 3.5 0 0 1 0 7Z",
  mix: "M6 14a4 4 0 0 1 0-8 6.4 6.4 0 0 1 12 1 3.5 3.5 0 0 1 0 7ZM8 17l-1 3m6-2h.1m4 2h.1",
};
function glyph(key) {
  const path = paths[key] ?? (key === "ice" ? paths.mix : "M6 12h12");
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
}

function icon(key, accessible = false) {
  const aria = accessible ? `role="img" aria-label="${conditions[key].label}"` : 'aria-hidden="true"';
  return `<span class="weather-icon ${key}" ${aria}>${glyph(key)}</span>`;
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

function snowNumber(report, hours) {
  return forecastAmount(report, hours).replace(" cm", "<small> cm</small>");
}

function renderList() {
  const level = state.level === "base" ? "Base" : "Summit";
  get("total-label").textContent = state.hours === 120 ? "Total" : WINDOWS.find(item => item.hours === state.hours).label;
  get("windows").querySelectorAll("button").forEach((button) => {
    button.setAttribute("aria-pressed", String(Number(button.dataset.hours) === state.hours));
  });
  const list = get("resorts");
  const query = state.query.trim().toLowerCase();
  const matching = RESORTS.filter(({ name, town, state: region }) => {
    const inRegion = state.region === "ALL" || region === state.region || (state.region === "FAV" && state.favorites.has(name));
    return inRegion && [name, town, region, regionNames[region]].join(" ").toLowerCase().includes(query);
  });
  const rows = matching.map((resort) => ({ resort, data: state.book?.resorts[RESORTS.indexOf(resort)] }));
  const rank = (data) => {
    const report = data?.[state.level].windows[state.hours];
    return report?.coverage === state.hours ? report.snow : -1;
  };
  rows.sort((a, b) => rank(b.data) - rank(a.data) || a.resort.name.localeCompare(b.resort.name));
  list.setAttribute("aria-busy", String(!state.book && !forecastUnavailable));
  get("list-caption").textContent = level + " snowfall · " + rows.length + (rows.length === 1 ? " resort" : " resorts");
  // Older offline snapshots only have Eastern calendar days.
  const barsFor = point => point?.nextFive ?? point?.days.slice(0, 5).map(day => day.snow) ?? Array(5).fill(null);
  const peak = Math.max(0.1, ...rows.flatMap(({ data }) => barsFor(data?.[state.level])));
  list.innerHTML = rows.map(({ resort, data }, index) => {
    const point = data?.[state.level];
    const current = weatherNow(point);
    const key = condition(current, Date.now());
    const status = point ? conditions[key].label : forecastUnavailable ? "Unavailable" : "Loading";
    const favorite = state.favorites.has(resort.name);
    const report = point?.windows[state.hours];
    const bars = barsFor(point);
    const description = (point?.nextFive ? "Next five 24-hour totals: " : "Daily snowfall: ") + bars.map(depth).join(", ");
    const loading = !point && !forecastUnavailable;
    return `<article class="resort-row">
      <a data-resort="${resort.name}" href="${routeUrl(resort).replaceAll("&", "&amp;")}">
        <span class="rank">${rank(data) < 0 ? "–" : index + 1}</span>
        <div class="place"><strong>${resort.name}</strong><small class="town">${resort.town}, ${resort.state}</small><small class="state">${regionNames[resort.state]}</small></div>
        <span class="badge ${key}">${icon(key)}${current ? temp(current.temp) + " " : ""}${status}</span>
        <div class="spark" role="img" aria-label="${description}" title="${description}">
          ${bars.map(value => `<i class="${value == null ? "missing" : value === 0 ? "dry" : "snow"}" style="height:${(value ?? 0) / peak * 100}%"></i>`).join("")}
        </div>
        <div class="amount${loading ? " loading" : ""}">
          <strong>${snowNumber(report, state.hours)}</strong>
          <span>${snowRange(report)}</span>
        </div>
      </a>
      <button type="button" data-save="${resort.name}" aria-label="Favorite ${resort.name}" aria-pressed="${favorite}">${glyph("star")}</button>
    </article>`;
  }).join("") || '<p class="empty">' + (state.region === "FAV" && !state.favorites.size ? "Tap the star on a resort to save it here." : "No resorts match your search.") + '</p>';
}

function snowRange(report) {
  if (!report?.range) return "—";
  const [low, high] = report.range;
  // Round inward when conversion could otherwise exceed four inches.
  const shown = state.units === "metric" && high - low > 3.9
    ? [Math.ceil(low * 25.4 - 1e-8), Math.floor(high * 25.4 + 1e-8)].map((value) => value / 25.4)
    : report.range;
  return shown.map(snow).join("–").replace(" cm–", "–").replace('"–', "–");
}

function snowTotals(point) {
  const report = point?.windows[120];
  const loading = !point && !forecastUnavailable;
  const periods = [
    ["Next 24h", forecastAmount(point?.windows[24], 24)],
    ["Next 48h", forecastAmount(point?.windows[48], 48)],
    ["Last 24h", snow(point?.last24)],
  ];
  return `<section class="panel totals">
    <div class="totals-head"><h2>Snow totals</h2>
      <div class="pill elevation" role="group" aria-label="Forecast elevation">
        ${["summit", "base"].map(level => `<button type="button" data-level="${level}" aria-pressed="${state.level === level}">${level}</button>`).join("")}
      </div>
    </div>
    <div class="blend${loading ? " loading" : ""}">
      <div>Next 5 days · Model blend</div>
      <strong>${snowNumber(report, 120)}</strong>
      <p>Range ${snowRange(report)}</p>
    </div>
    <div class="periods">${periods.map(([label, amount]) => `<div>${label}<strong>${amount}</strong></div>`).join("")}</div>
  </section>`;
}

function windLabel(hour, bearing = false) {
  if (hour?.wind == null) return "—";
  const speed = formatWind(hour.wind, state.units);
  if (speed === "0") return "Calm";
  const compass = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const direction = bearing && hour.direction != null ? " " + compass[Math.round(hour.direction / 45) % 8] : "";
  return speed + " " + windUnitLabel(state.units) + direction;
}

function rightNow(point, elevation) {
  const current = weatherNow(point);
  const key = condition(current, Date.now());
  const label = point ? conditions[key].label : forecastUnavailable ? "Forecast unavailable" : "Loading weather…";
  return `<section class="panel now"><h2>Right now</h2>
    <div class="current">${icon(key)}<strong>${temp(current?.temp)}</strong>${label}</div>
    <dl><dt>Wind</dt><dd>${windLabel(current, true)}</dd>
      <dt>Freezing level</dt><dd>${formatElev(current?.freezing, state.units)}</dd>
      <dt>Forecast elevation</dt><dd>${formatElev(elevation, state.units)}</dd></dl>
  </section>`;
}

const calendarDay = new Intl.DateTimeFormat("en-US", { timeZone: timezone, month: "short", day: "numeric" });

function daily(point) {
  const today = shortDate.format(Date.now());
  const days = point?.days.filter(day => day.time >= Date.now() || shortDate.format(day.time) === today);
  const peak = Math.max(0.1, ...(days ?? []).map(day => day.snow ?? 0));
  const heading = days?.length ? days.length + "-day snow" : "Daily snow";
  return `<section class="panel"><h2>${heading}</h2>
    <ul class="strip daily" tabindex="0" aria-label="Daily snowfall, high and low temperatures">
    ${(days?.length ? days : Array(4).fill(null)).map(day => {
      const key = condition(day);
      const phase = { snow: "Snow", rain: "Rain", mix: "Mixed", unknown: "—" }[key] ?? "Dry";
      const name = !day ? "—" : shortDate.format(day.time) === today ? "Today" : weekday.format(day.time);
      return `<li class="phase-${key}"><b>${name}</b><small>${day ? calendarDay.format(day.time) : "—"}</small>
        <div class="day-bar" aria-hidden="true"><i style="height:${day?.snow > 0 ? Math.max(6, day.snow / peak * 100) : 0}%"></i></div>
        <strong>${snow(day?.snow)}<span class="sr-only"> snow</span></strong>
        <span class="phase">${phase}</span>
        <span>${temp(day?.high)} <span class="low">/ ${temp(day?.low)}</span></span></li>`;
    }).join("")}</ul></section>`;
}

function hourly(point) {
  const elapsed = state.book ? Math.max(0, Math.floor((Date.now() / 1000 - state.book.start) / HOUR) + 1) : 0;
  return `<section class="panel"><h2>Hourly</h2>
    <ul class="strip hourly" tabindex="0" aria-label="Next 24 hours, Eastern time">
    ${Array.from({ length: 24 }, (_, i) => {
      const hour = point?.timeline[elapsed + i];
      const time = point ? (state.book.start + (elapsed + i) * HOUR) * 1000 : null;
      return `<li><b>${time ? hourLabel.format(time) : "—"}</b>${icon(condition(hour, time), true)}
        <strong>${snow(hour?.snow)}<span class="sr-only"> snow</span></strong>
        <span>${temp(hour?.temp)}</span><small><span class="sr-only">Wind </span>${windLabel(hour)}</small></li>`;
    }).join("")}</ul></section>`;
}

function modelComparison(data) {
  const rows = comparisonRows(data?.summit.days ?? []);
  const unit = state.units === "metric" ? "cm" : "in";
  const amount = value => snow(value).replace(/( cm|")$/, "");
  const legend = data ? "Today covers the remaining hours. A dash means incomplete or missing data."
    : forecastUnavailable ? "Forecast unavailable." : "Loading model forecasts…";
  return `<section class="panel comparison">
    <h2>Snow by model · ${unit}</h2>
    <p>Summit · ${formatElev(state.resort.summit, state.units)}</p>
    <div class="table-scroll" tabindex="0" role="region" aria-label="Scroll to compare snowfall by model">
      <table>
        <caption class="sr-only">Summit snowfall in ${unit === "cm" ? "centimeters" : "inches"}</caption>
        <thead><tr><th scope="col">Model</th><th scope="col">Today</th>
          ${[1, 2, 3, 4].map(i => `<th scope="col">+${i}</th>`).join("")}
          <th scope="col">5-day total</th></tr></thead>
        <tbody>${rows.map(row => `<tr>
          <th scope="row">${row.label}</th>
          ${[...row.daily, row.total].map(value => `<td>${amount(value)}</td>`).join("")}
        </tr>`).join("")}</tbody>
      </table>
    </div>
    <p role="status">${legend}</p>
    <p class="model-note">Snow forecasts blended from ECMWF, NBM, GFS, ICON, GEM, UKMO and regional high-resolution models, computed at upper-mountain elevation. Amounts are the weighted blend of the models, with a range never wider than 4".</p>
  </section>`;
}

function archiveDetails() {
  const record = state.archive?.resorts.find(({ name }) => name === state.resort?.name)?.[state.level];
  const { days, total, count } = recentSnowfall(record?.last30Days ?? []);
  const loading = state.archiveState === "idle" || state.archiveState === "loading";
  const status = loading ? "Loading snowfall history…" : count < 7
    ? (count ? "Estimate from " + count + " of 7 days" : "Snowfall estimates unavailable") : "Estimated snowfall";
  const peak = Math.max(0.1, ...days.map(day => day.snow ?? 0));
  return `<div class="history-heading"><div><h2>Past 7 days</h2><p role="status">${status}</p></div>
    <div class="history-total"><strong>${depth(total)}</strong>${count > 0 && count < 7 ? "Partial total" : "Total"}</div></div>
    <ul class="history-days">${days.reverse().map(({ date, snow: amount }) => {
      const time = new Date(date + "T12:00:00Z");
      const height = amount > 0 ? Math.max(3, amount / peak * 100) : 0;
      return `<li><strong>${snow(amount).replace(" cm", "")}</strong>
        <div aria-hidden="true"><i style="height:${height}%"></i></div>
        <time datetime="${date}">${weekday.format(time)}<span class="sr-only"> ${calendarDay.format(time)}</span></time></li>`;
    }).join("")}</ul>`;
}

const tabs = [...get("resort-tabs").querySelectorAll('[role="tab"]')];

function selectTab(selected) {
  for (const tab of tabs) {
    const active = tab === selected;
    tab.tabIndex = active ? 0 : -1;
    tab.setAttribute("aria-selected", String(active));
    get(tab.getAttribute("aria-controls")).hidden = !active;
  }
}

for (const tab of tabs) {
  tab.addEventListener("click", () => selectTab(tab));
  tab.addEventListener("keydown", (event) => {
    const index = tabs.indexOf(tab);
    const destinations = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const next = tabs[destinations[event.key]];
    if (!next) return;
    event.preventDefault();
    selectTab(next);
    next.focus();
  });
}

function resortInfo(resort, point) {
  const elevation = feet => formatElev(feet, state.units);
  const level = state.level === "base" ? "Base" : "Summit";
  const { lat, lon } = resort[state.level + "Point"] ?? resort;
  const coordinates = Math.abs(lat).toFixed(4) + "° " + (lat < 0 ? "S" : "N")
    + ", " + Math.abs(lon).toFixed(4) + "° " + (lon < 0 ? "W" : "E");
  const totals = point?.windows[120].totals;
  const models = MODELS.filter(({ id }) => !totals || totals.some(row => row.id === id && row.hours > 0));
  const stats = new URL(resort.statsPath ?? "", resort.website);
  return `<section class="panel mountain">
      <h2>Mountain</h2>
      <dl class="heights">
        <div><dt>Summit</dt><dd>${elevation(resort.summit)}</dd></div>
        <div><dt>Base</dt><dd>${elevation(resort.base)}</dd></div>
        <div><dt>Vertical</dt><dd>${elevation(resort.summit - resort.base)}</dd></div>
      </dl>
      <a href="${stats}" target="_blank" rel="noopener noreferrer">
        <span>${resort.lifts} lifts · ${resort.runs} runs</span> Mountain stats ↗
      </a>
    </section>
    <section class="panel"><h2>Forecast location</h2>
      <dl class="location-facts">
        <dt>Elevation</dt><dd>${level} · ${elevation(resort[state.level])}</dd>
        <dt>Coordinates</dt><dd>${coordinates}</dd>
        <dt>Time zone</dt><dd>Eastern time<br><small>${timezone}</small></dd>
      </dl>
    </section>
    <section class="panel sources"><h2>${totals ? "Models used" : "Forecast models"}</h2>
      <p>${totals ? level + " forecast · Next 5 days" : "Coverage varies by forecast hour."}</p>
      <ul>${models.map(model => `<li>${model.name}${model.label === "UKMO" ? " (UKMO)" : ""}</li>`).join("")}</ul>
    </section>`;
}

function renderDetail() {
  const resort = state.resort;
  const data = state.book?.resorts[RESORTS.indexOf(resort)];
  const point = data?.[state.level];
  const detail = get("detail");
  get("resort-title").textContent = resort.name;
  get("resort-location").textContent = resort.town + ", " + regionNames[resort.state];
  get("resort-summit").textContent = "Summit · " + formatElev(resort.summit, state.units);
  const site = get("resort-site");
  site.hidden = !resort.website;
  if (resort.website) site.href = resort.website;
  else site.removeAttribute("href");
  const scroll = [...detail.querySelectorAll(".strip")].map(strip => strip.scrollLeft);
  const favorite = state.favorites.has(resort.name);
  get("favorite").innerHTML = glyph("star");
  get("favorite").setAttribute("aria-pressed", String(favorite));
  get("back").href = routeUrl(null);
  detail.setAttribute("aria-busy", String(!state.book && !forecastUnavailable));
  const advice = data ? callouts(data, 24) : [];
  const outlook = advice.length ? `<p class="outlook">${advice.join(" · ")}</p>` : "";
  detail.innerHTML = snowTotals(point) + outlook + rightNow(point, resort[state.level]) + daily(point) + hourly(point)
    + '<section class="panel" id="archive-content" aria-label="Past 7 days of snow">' + archiveDetails() + '</section>';
  const models = get("models-panel");
  const offset = models.dataset.resort === resort.name ? models.querySelector(".table-scroll")?.scrollLeft : 0;
  models.dataset.resort = resort.name;
  models.innerHTML = modelComparison(data);
  get("info-panel").innerHTML = resortInfo(resort, point);
  models.querySelector(".table-scroll").scrollLeft = offset ?? 0;
  detail.querySelectorAll(".strip").forEach((strip, i) => { strip.scrollLeft = scroll[i] ?? 0; });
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
  selectTab(tabs[0]);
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
  document.querySelector('meta[name="theme-color"]').content = light ? "#f6f3ed" : "#191617";
  get("units").textContent = metric ? "°C / cm" : "°F / in";
  get("units").setAttribute("aria-label", metric ? "Use Fahrenheit and inches" : "Use Celsius and centimeters");
  get("theme").innerHTML = glyph(light ? "moon" : "sun");
  get("theme").setAttribute("aria-label", light ? "Use dark appearance" : "Use light appearance");
}

function validForecast(book) {
  return Number.isFinite(book?.generatedAt) && Number.isFinite(book.start)
    && Date.now() - book.generatedAt < maxAge && book.resorts?.length === RESORTS.length
    && RESORTS.every(({ name }, i) => name === book.resorts[i]?.name && ["summit", "base"].every((level) => {
      const point = book.resorts[i][level];
      return point && Array.isArray(point.days) && Array.isArray(point.timeline)
        && FORECAST_WINDOWS.every((hours) => point.windows?.[hours]?.totals?.every((total, i) => total.id === MODELS[i]?.id)
          && point.windows[hours].totals.length === MODELS.length);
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
function toggleFavorite(name) {
  if (state.favorites.has(name)) state.favorites.delete(name);
  else state.favorites.add(name);
  save("ne_snow_favorites_v1", [...state.favorites]);
  render();
}
get("favorite").onclick = () => toggleFavorite(state.resort.name);
get("resorts").addEventListener("click", event => {
  const button = event.target.closest("[data-save]");
  if (!button) return;
  const buttons = [...get("resorts").querySelectorAll("[data-save]")];
  const index = buttons.indexOf(button);
  toggleFavorite(button.dataset.save);
  const remaining = get("resorts").querySelectorAll("[data-save]");
  (remaining[Math.min(index, remaining.length - 1)] ?? get("region")).focus({ preventScroll: true });
});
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
  selectTab(tabs[0]);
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
