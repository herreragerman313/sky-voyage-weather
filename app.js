/* Sky Voyage - a sky-island weather app for the United States.
 * Data: National Weather Service (api.weather.gov), Zippopotam.us (ZIP lookup),
 * Open-Meteo geocoding (city search). All free, no API keys.
 */
(() => {
  "use strict";

  const NWS = "https://api.weather.gov";
  const STORE_FAVS = "skyVoyage.favorites";
  const STORE_UNIT = "skyVoyage.unit";
  const STORE_LAST = "skyVoyage.lastPort";

  const STATES = {
    AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado",
    CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia",
    HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky",
    LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
    MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire",
    NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota",
    OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
    SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
    WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico",
  };
  const STATE_ABBR = Object.fromEntries(Object.entries(STATES).map(([k, v]) => [v.toLowerCase(), k]));

  const QUICK_PICKS = [
    { name: "New York", state: "NY", lat: 40.71, lon: -74.01 },
    { name: "Los Angeles", state: "CA", lat: 34.05, lon: -118.24 },
    { name: "Chicago", state: "IL", lat: 41.88, lon: -87.63 },
    { name: "Miami", state: "FL", lat: 25.76, lon: -80.19 },
    { name: "Denver", state: "CO", lat: 39.74, lon: -104.99 },
    { name: "Seattle", state: "WA", lat: 47.61, lon: -122.33 },
  ];

  // ---------- helpers ----------
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const load = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

  const state = {
    unit: load(STORE_UNIT, "F"),
    favorites: load(STORE_FAVS, []),
    place: null,
    data: null,
  };

  const toUnit = (f) => (state.unit === "F" ? Math.round(f) : Math.round(((f - 32) * 5) / 9));
  const deg = (f) => (f == null ? "--" : `${toUnit(f)}°`);
  const cToF = (c) => (c * 9) / 5 + 32;
  const tempF = (p) => (p.temperatureUnit === "C" ? cToF(p.temperature) : p.temperature);
  const pop = (p) => p?.probabilityOfPrecipitation?.value ?? 0;
  const windMph = (p) => Math.max(0, ...(String(p?.windSpeed || "").match(/\d+/g) || [0]).map(Number));
  const placeLabel = (p) => (p.state ? `${p.name}, ${p.state}` : p.name);
  const placeKey = (p) => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;

  function fmtTime(iso, opts) {
    try { return new Date(iso).toLocaleString([], { ...opts, timeZone: state.data?.timeZone }); }
    catch { return new Date(iso).toLocaleString([], opts); }
  }

  function showToast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => (t.hidden = true), 4500);
  }

  const setLoading = (on) => { $("loading").hidden = !on; };

  async function getJSON(url) {
    const res = await fetch(url, { headers: { Accept: "application/geo+json, application/json" } });
    if (!res.ok) {
      const err = new Error(`Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  // ---------- weather words -> icons and moods ----------
  function classify(text, isDay = true) {
    const t = (text || "").toLowerCase();
    if (/thunder|t-storm|tstorm/.test(t)) return "storm";
    if (/snow|flurr|sleet|blizzard|ice|wintry/.test(t)) return "snow";
    if (/rain|shower|drizzle/.test(t)) return "rain";
    if (/fog|haze|smoke|mist/.test(t)) return "fog";
    if (/cloudy|overcast/.test(t) && !/partly|mostly sunny|mostly clear/.test(t)) return isDay ? "cloudy" : "night";
    return isDay ? "sunny" : "night";
  }

  function icon(text, isDay = true) {
    const t = (text || "").toLowerCase();
    if (/thunder|t-storm/.test(t)) return "⛈️";
    if (/snow|flurr|blizzard/.test(t)) return "🌨️";
    if (/sleet|ice|freezing/.test(t)) return "🧊";
    if (/rain|shower|drizzle/.test(t)) return /chance|slight|isolated|scattered/.test(t) ? "🌦️" : "🌧️";
    if (/fog|haze|mist/.test(t)) return "🌫️";
    if (/smoke/.test(t)) return "😶‍🌫️";
    if (/wind|breezy|blustery/.test(t)) return "💨";
    if (/partly|mostly sunny|mostly clear/.test(t)) return isDay ? "⛅" : "☁️";
    if (/cloudy|overcast/.test(t)) return "☁️";
    return isDay ? "☀️" : "🌙";
  }

  // A short, friendly summary with the most useful tip for today.
  function skyReport(today, now, alerts) {
    const tips = [];
    if (alerts.length) tips.push(`${alerts.length === 1 ? "There's a weather alert" : `There are ${alerts.length} weather alerts`} for this area. See the details below.`);
    const hi = today?.hi, lo = today?.lo;
    const maxPop = Math.max(pop(today?.dayP), pop(today?.nightP), pop(now));
    const wind = Math.max(windMph(today?.dayP), windMph(now));
    const words = `${today?.dayP?.shortForecast || ""} ${now?.shortForecast || ""}`;
    if (/thunder/i.test(words)) tips.push("Thunderstorms are possible, so head indoors if you hear thunder.");
    if (maxPop >= 50) tips.push(`${maxPop}% chance of rain today. Bring an umbrella.`);
    else if (maxPop >= 25) tips.push(`A ${maxPop}% chance of showers. A light rain jacket wouldn't hurt.`);
    if (/snow/i.test(words)) tips.push("Snow is in the forecast. Bundle up and travel carefully.");
    if (hi != null && hi >= 95) tips.push("It'll be very hot. Drink plenty of water and find some shade.");
    else if (hi != null && hi >= 82 && classify(words) === "sunny") tips.push("Warm and sunny. Don't forget sunscreen.");
    else if (classify(words) === "sunny" && !tips.length) tips.push("Clear skies all around. A great day to be outside.");
    if (lo != null && lo <= 32) tips.push("Below freezing tonight, so bring pets and plants inside.");
    else if (lo != null && lo <= 45) tips.push("Chilly tonight. Grab a jacket.");
    if (wind >= 25) tips.push(`Gusty winds up to ${wind} mph.`);
    if (!tips.length) tips.push("Calm, easygoing weather today. Smooth sailing through the skies.");
    return tips.slice(0, 2).join(" ");
  }

  // ---------- geocoding ----------
  async function geocode(query) {
    const q = query.trim();
    const zip = q.match(/^(\d{5})(?:-\d{4})?$/);
    if (zip) {
      try {
        const d = await getJSON(`https://api.zippopotam.us/us/${zip[1]}`);
        const p = d.places[0];
        return [{ name: p["place name"], state: p["state abbreviation"], lat: +p.latitude, lon: +p.longitude }];
      } catch (e) {
        if (e.status === 404) return [];
        throw e;
      }
    }
    // "City, ST" or "City, State"
    const [cityRaw, stRaw] = q.split(",").map((s) => s.trim());
    let stFilter = null;
    if (stRaw) {
      const up = stRaw.toUpperCase();
      stFilter = STATES[up] ? up : STATE_ABBR[stRaw.toLowerCase()] || null;
    }
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityRaw)}&count=20&language=en&format=json&countryCode=US`;
    const d = await getJSON(url);
    let results = (d.results || [])
      .filter((r) => r.country_code === "US")
      .map((r) => ({ name: r.name, state: STATE_ABBR[(r.admin1 || "").toLowerCase()] || r.admin1 || "", lat: r.latitude, lon: r.longitude, pop: r.population || 0 }));
    if (stFilter) results = results.filter((r) => r.state === stFilter);
    results.sort((a, b) => b.pop - a.pop);
    return results.slice(0, 6);
  }

  // ---------- NWS weather ----------
  async function fetchWeather(place) {
    const lat = place.lat.toFixed(4), lon = place.lon.toFixed(4);
    let points;
    try {
      points = await getJSON(`${NWS}/points/${lat},${lon}`);
    } catch (e) {
      if (e.status === 404) throw new Error("That spot is outside the US. Try a US city or ZIP code.");
      throw new Error("The National Weather Service did not respond. Please try again in a moment.");
    }
    const pr = points.properties;
    const [forecast, hourly, alerts] = await Promise.all([
      getJSON(pr.forecast).catch(() => null),
      getJSON(pr.forecastHourly).catch(() => null),
      getJSON(`${NWS}/alerts/active?point=${lat},${lon}`).catch(() => ({ features: [] })),
    ]);
    if (!forecast && !hourly) throw new Error("The forecast could not be loaded. Please try again in a moment.");
    const rel = pr.relativeLocation?.properties;
    return {
      city: rel?.city, state: rel?.state, timeZone: pr.timeZone,
      daily: forecast?.properties?.periods || [],
      hourly: hourly?.properties?.periods || [],
      alerts: alerts?.features || [],
      updated: forecast?.properties?.updateTime || forecast?.properties?.updated,
    };
  }

  function groupDays(periods) {
    const days = [];
    for (let i = 0; i < periods.length; i++) {
      const p = periods[i];
      if (p.isDaytime) {
        const n = periods[i + 1] && !periods[i + 1].isDaytime ? periods[i + 1] : null;
        days.push({ name: p.name, dayP: p, nightP: n, hi: tempF(p), lo: n ? tempF(n) : null });
        if (n) i++;
      } else {
        days.push({ name: p.name, dayP: null, nightP: p, hi: null, lo: tempF(p) });
      }
    }
    return days.slice(0, 7);
  }


  // ---------- rendering ----------
  function renderUnit() {
    document.querySelectorAll(".unit-btn").forEach((b) => b.classList.toggle("active", b.dataset.unit === state.unit));
  }

  function renderAlerts(alerts) {
    const box = $("alerts");
    if (!alerts.length) { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false;
    box.innerHTML = alerts.slice(0, 5).map((a) => {
      const p = a.properties;
      const until = p.ends || p.expires;
      const untilTxt = until ? `until ${fmtTime(until, { weekday: "short", hour: "numeric", minute: "2-digit" })}` : "";
      const sev = (p.severity || "").toLowerCase();
      return `
        <details class="alert ${esc(sev)}">
          <summary>
            <span aria-hidden="true">⚠️</span>
            <span class="a-title">${esc(p.event)}</span>
            <span class="a-until">${esc(untilTxt)}</span>
            <span class="a-more">Details ▾</span>
          </summary>
          <div class="a-body">
            ${p.headline ? `<p><b>${esc(p.headline)}</b></p>` : ""}
            <p>${esc(p.description || "").replace(/\n/g, "<br>")}</p>
            ${p.instruction ? `<p><b>What to do:</b> ${esc(p.instruction).replace(/\n/g, "<br>")}</p>` : ""}
          </div>
        </details>`;
    }).join("");
  }

  function renderWeather() {
    const { place, data } = state;
    if (!place || !data) return;
    const now = data.hourly[0] || data.daily[0];
    const days = groupDays(data.daily);
    const today = days[0];
    const isDay = now?.isDaytime ?? true;

    let mood = classify(now?.shortForecast, isDay);
    const localHour = Number(fmtTime(new Date().toISOString(), { hour: "numeric", hour12: false }));
    if (mood === "sunny" && localHour >= 17 && localHour <= 19) mood = "sunset";
    document.body.dataset.mood = mood;

    $("welcome").hidden = true;
    ["hero", "details"].forEach((id) => ($(id).hidden = false));

    $("placeName").textContent = placeLabel(place);
    $("localTime").textContent = fmtTime(new Date().toISOString(), { weekday: "long", hour: "numeric", minute: "2-digit" }) + " local time";
    $("nowIcon").textContent = icon(now?.shortForecast, isDay);
    $("nowTemp").textContent = now ? deg(tempF(now)) : "--°";
    $("nowDesc").textContent = now?.shortForecast || "";
    const hl = [];
    if (today?.hi != null) hl.push(`High <b>${deg(today.hi)}</b>`);
    if (today?.lo != null) hl.push(`Low <b>${deg(today.lo)}</b>`);
    $("nowHiLo").innerHTML = hl.join(" &nbsp;·&nbsp; ");
    $("skyReport").textContent = skyReport(today, now, data.alerts);

    $("nowWind").textContent = now?.windSpeed ? `${now.windSpeed} ${now.windDirection || ""}`.trim() : "--";
    const hum = now?.relativeHumidity?.value;
    $("nowHum").textContent = hum != null ? `${Math.round(hum)}%` : "--";
    $("nowPop").textContent = `${pop(now)}%`;
    const dew = now?.dewpoint?.value;
    $("nowDew").textContent = dew != null ? deg(cToF(dew)) : "--";

    updateFavButton();
    renderAlerts(data.alerts);

    // Hourly
    const hours = data.hourly.slice(0, 24);
    $("hourlyCard").hidden = !hours.length;
    $("hourly").innerHTML = hours.map((h, i) => `
      <div class="hour${i === 0 ? " now-hour" : ""}">
        <span class="h-time">${i === 0 ? "Now" : esc(fmtTime(h.startTime, { hour: "numeric" }))}</span>
        <span class="h-icon" title="${esc(h.shortForecast)}">${icon(h.shortForecast, h.isDaytime)}</span>
        <span class="h-temp">${deg(tempF(h))}</span>
        <span class="h-pop">${pop(h) >= 10 ? `💧${pop(h)}%` : ""}</span>
      </div>`).join("");

    // Daily, with a temperature range bar scaled to the whole week
    const temps = days.flatMap((d) => [d.hi, d.lo]).filter((t) => t != null);
    const wMin = Math.min(...temps), wMax = Math.max(...temps), span = Math.max(1, wMax - wMin);
    $("dailyCard").hidden = !days.length;
    $("daily").innerHTML = days.map((d, i) => {
      const p = d.dayP || d.nightP;
      const rain = Math.max(pop(d.dayP), pop(d.nightP));
      const lo = d.lo ?? d.hi, hi = d.hi ?? d.lo;
      const left = ((lo - wMin) / span) * 100, width = Math.max(4, ((hi - lo) / span) * 100);
      const name = i === 0 && d.dayP ? "Today" : d.name.replace(" Night", "").replace("This Afternoon", "Today");
      return `
        <div class="day">
          <span class="day-name">${esc(name)}</span>
          <span class="day-icon" title="${esc(p.shortForecast)}">${icon(p.shortForecast, !!d.dayP)}</span>
          <span class="day-desc">${esc(p.shortForecast)}</span>
          <span class="day-pop">${rain >= 10 ? `💧${rain}%` : ""}</span>
          <span class="day-lo">${d.lo != null ? deg(d.lo) : "–"}</span>
          <span class="bar"><span style="left:${left.toFixed(1)}%;width:${width.toFixed(1)}%"></span></span>
          <span class="day-hi">${d.hi != null ? deg(d.hi) : "–"}</span>
        </div>`;
    }).join("");
  }

  // ---------- saved places ----------
  const isFavorite = (p) => state.favorites.some((f) => placeKey(f) === placeKey(p));

  function updateFavButton() {
    const fav = state.place && isFavorite(state.place);
    $("fav").textContent = fav ? "★ Saved" : "☆ Save";
    $("fav").setAttribute("aria-pressed", String(!!fav));
  }

  function toggleFavorite() {
    const p = state.place;
    if (!p) return;
    if (isFavorite(p)) state.favorites = state.favorites.filter((f) => placeKey(f) !== placeKey(p));
    else state.favorites.push({ name: p.name, state: p.state, lat: p.lat, lon: p.lon });
    save(STORE_FAVS, state.favorites);
    updateFavButton();
    renderSaved();
  }

  function makeChip(p, onRemove) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.innerHTML = `☁️ ${esc(placeLabel(p))}${onRemove ? ` <span class="x" role="button" aria-label="Remove ${esc(placeLabel(p))}">✕</span>` : ""}`;
    chip.addEventListener("click", (e) => {
      if (e.target.classList.contains("x")) { e.stopPropagation(); onRemove(); return; }
      sailTo(p);
    });
    return chip;
  }

  function renderSaved() {
    $("saved").hidden = state.favorites.length === 0;
    const list = $("savedList");
    list.innerHTML = "";
    state.favorites.forEach((f, i) => list.appendChild(makeChip(f, () => {
      state.favorites.splice(i, 1);
      save(STORE_FAVS, state.favorites);
      renderSaved();
      updateFavButton();
    })));
  }

  // ---------- actions ----------
  async function sailTo(place) {
    setLoading(true);
    try {
      const data = await fetchWeather(place);
      state.place = { name: place.name || data.city, state: place.state || data.state, lat: place.lat, lon: place.lon };
      state.data = data;
      save(STORE_LAST, state.place);
      renderWeather();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      showToast(e.message);
    } finally {
      setLoading(false);
    }
  }

  function showSuggestions(results) {
    const ul = $("suggestions");
    ul.innerHTML = "";
    results.forEach((r) => {
      const li = document.createElement("li");
      li.tabIndex = 0;
      li.textContent = placeLabel(r);
      const choose = () => { ul.hidden = true; $("query").value = placeLabel(r); sailTo(r); };
      li.addEventListener("click", choose);
      li.addEventListener("keydown", (e) => { if (e.key === "Enter") choose(); });
      ul.appendChild(li);
    });
    ul.hidden = results.length === 0;
  }

  async function onSearch(e) {
    e.preventDefault();
    const q = $("query").value.trim();
    if (!q) return;
    setLoading(true);
    try {
      const results = await geocode(q);
      setLoading(false);
      if (!results.length) return showToast("Couldn't find that place. Try a US ZIP code or \"City, ST\".");
      if (results.length === 1 || q.includes(",") || /^\d{5}/.test(q)) {
        $("suggestions").hidden = true;
        return sailTo(results[0]);
      }
      showSuggestions(results);
    } catch {
      setLoading(false);
      showToast("Search isn't responding. Check your connection and try again.");
    }
  }

  function onLocate() {
    if (!navigator.geolocation) return showToast("Location isn't supported on this device.");
    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setLoading(false); sailTo({ name: "", state: "", lat: pos.coords.latitude, lon: pos.coords.longitude }); },
      () => { setLoading(false); showToast("Couldn't get your location. Try a city or ZIP instead."); },
      { timeout: 10000, maximumAge: 600000 }
    );
  }

  // ---------- boot ----------
  function init() {
    renderUnit();
    renderSaved();
    QUICK_PICKS.forEach((p) => $("quickPicks").appendChild(makeChip(p)));
    $("search").addEventListener("submit", onSearch);
    $("locate").addEventListener("click", onLocate);
    $("fav").addEventListener("click", toggleFavorite);
    document.querySelectorAll(".unit-btn").forEach((b) => b.addEventListener("click", () => {
      state.unit = b.dataset.unit;
      save(STORE_UNIT, state.unit);
      renderUnit();
      renderWeather();
    }));
    document.addEventListener("click", (e) => { if (!e.target.closest(".search")) $("suggestions").hidden = true; });

    const last = load(STORE_LAST, null);
    if (last && typeof last.lat === "number") sailTo(last);
  }

  init();
})();
