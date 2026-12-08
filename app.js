/* Sky Voyage - a pirate-adventure weather app for the United States.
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

  // Famous ports always shown on the map.
  const PORTS = [
    { name: "Seattle", state: "WA", lat: 47.61, lon: -122.33 },
    { name: "San Francisco", state: "CA", lat: 37.77, lon: -122.42 },
    { name: "Los Angeles", state: "CA", lat: 34.05, lon: -118.24 },
    { name: "Denver", state: "CO", lat: 39.74, lon: -104.99 },
    { name: "Houston", state: "TX", lat: 29.76, lon: -95.37 },
    { name: "Chicago", state: "IL", lat: 41.88, lon: -87.63 },
    { name: "Miami", state: "FL", lat: 25.76, lon: -80.19 },
    { name: "New York", state: "NY", lat: 40.71, lon: -74.01 },
  ];

  // Rough outline of the lower 48 states (lon, lat), drawn cartoon-style.
  const OUTLINE = [
    [-124.7, 48.4], [-123, 49], [-95.2, 49], [-94.8, 49.4], [-89.6, 48], [-84.8, 46.6], [-82.5, 45.3],
    [-82.4, 43], [-79, 43.3], [-76.4, 44.2], [-75, 45], [-71.5, 45], [-70, 46.7], [-69.2, 47.4],
    [-67.8, 47.1], [-67, 45], [-70.2, 43.6], [-70.6, 42.6], [-69.9, 41.7], [-71.4, 41.4], [-74, 40.6],
    [-74.9, 38.9], [-75.5, 38.4], [-76, 37], [-75.5, 35.3], [-77.9, 33.9], [-79.2, 33.2], [-81, 32],
    [-81.4, 30.7], [-80.1, 27], [-80.4, 25.2], [-81.8, 25.9], [-82.7, 27.8], [-83.2, 29.5],
    [-84.5, 30], [-86.5, 30.4], [-89.6, 30.2], [-89.2, 29.2], [-91.5, 29.5], [-94, 29.6], [-97.2, 27.8],
    [-97.4, 25.9], [-99.5, 27.6], [-101.4, 29.8], [-103.2, 29], [-104.5, 29.8], [-106.5, 31.8],
    [-108.2, 31.3], [-111, 31.3], [-114.8, 32.5], [-117.1, 32.5], [-118.5, 34], [-120.6, 34.6],
    [-122.4, 37.2], [-123.8, 39.8], [-124.2, 42], [-124, 46.3],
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

  function project(lat, lon) {
    // Alaska and Hawaii get little inset islands in the bottom-left corner.
    if (lat > 51 && lon < -129) return { x: 70, y: 470, inset: "AK" };
    if (lat < 23 && lon < -150) return { x: 190, y: 505, inset: "HI" };
    const S = 20;
    return { x: (lon + 126.5) * 0.79 * S + 10, y: (50.8 - lat) * S + 6 };
  }

  const toUnit = (f) => (state.unit === "F" ? Math.round(f) : Math.round(((f - 32) * 5) / 9));
  const deg = (f) => (f == null ? "--" : `${toUnit(f)}°`);
  const tempF = (p) => (p.temperatureUnit === "C" ? (p.temperature * 9) / 5 + 32 : p.temperature);
  const pop = (p) => p?.probabilityOfPrecipitation?.value ?? 0;
  const windMph = (p) => Math.max(0, ...(String(p?.windSpeed || "").match(/\d+/g) || [0]).map(Number));

  function placeLabel(p) { return p.state ? `${p.name}, ${p.state}` : p.name; }
  function placeKey(p) { return `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`; }

  function showToast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => (t.hidden = true), 4500);
  }

  function setLoading(on) { $("loading").hidden = !on; }

  async function getJSON(url, opts = {}) {
    const res = await fetch(url, { headers: { Accept: "application/geo+json, application/json" }, ...opts });
    if (!res.ok) {
      const err = new Error(`Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  // ---------- weather words -> icons, moods, gull lines ----------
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

  const GULL_LINES = {
    sunny: [
      "Clear skies and calm seas, Captain! Perfect day to hunt for treasure!",
      "The sun's shinin' like a chest full o' gold. Full sail ahead!",
    ],
    cloudy: [
      "Clouds are rollin' in, Captain. Nothin' scary, just a gray sail day.",
      "The sky's wearin' its gloomy coat, but the voyage goes on!",
    ],
    rain: [
      "Rain on the horizon! Grab yer slicker and keep the powder dry!",
      "Squawk! The heavens are spittin'. Umbrellas up, crew!",
    ],
    storm: [
      "Storm's brewin', Captain! Batten down the hatches!",
      "Thunder like cannon fire! Best stay in port 'til it passes!",
    ],
    snow: [
      "Ice on the riggin'! Bundle up, or ye'll freeze like a fish stick!",
      "Snow, Captain! Time for cocoa below deck.",
    ],
    fog: [
      "Can't see past the bowsprit! Sail slow and watch for rocks.",
      "Thick fog, Captain. Perfect weather for a sea monster to sneak up...",
    ],
    night: [
      "The stars are out, Captain. Good night for navigatin'!",
      "Moon's up and the sea is quiet. Rest easy, crew.",
    ],
  };
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  function captainsLog(today, now) {
    const tips = [];
    const hi = today?.hi, lo = today?.lo;
    const maxPop = Math.max(pop(today?.dayP), pop(today?.nightP), pop(now));
    const wind = Math.max(windMph(today?.dayP), windMph(now));
    const words = `${today?.dayP?.shortForecast || ""} ${now?.shortForecast || ""}`;
    if (/thunder/i.test(words)) tips.push("Thunderstorms possible. When thunder roars, head indoors!");
    if (maxPop >= 50) tips.push(`${maxPop}% chance of rain. Pack yer umbrella, matey.`);
    else if (maxPop >= 25) tips.push(`A ${maxPop}% chance of showers. Keep a rain jacket handy.`);
    if (/snow/i.test(words)) tips.push("Snow in the forecast. Drive slow and wear yer warmest boots.");
    if (hi != null && hi >= 95) tips.push("Scorchin' heat! Drink plenty o' water and find some shade.");
    else if (hi != null && hi >= 85 && classify(words) === "sunny") tips.push("Hot and sunny. Slather on the sunscreen!");
    else if (classify(words) === "sunny") tips.push("Sunny skies. Sunglasses and sunscreen, Captain!");
    if (lo != null && lo <= 32) tips.push("Freezin' tonight. Bring the plants and pets inside.");
    else if (lo != null && lo <= 45) tips.push("Chilly night ahead. Grab a jacket.");
    if (wind >= 25) tips.push(`Winds up to ${wind} mph! Hold onto yer hat.`);
    if (!tips.length) tips.push("Fair winds today. A fine day for any adventure!");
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
      if (e.status === 404) throw new Error("Arr, that port be outside US waters. Try a US city or ZIP!");
      throw new Error("The National Weather Service didn't answer. Try again in a moment, Captain.");
    }
    const pr = points.properties;
    const [forecast, hourly, alerts] = await Promise.all([
      getJSON(pr.forecast).catch(() => null),
      getJSON(pr.forecastHourly).catch(() => null),
      getJSON(`${NWS}/alerts/active?point=${lat},${lon}`).catch(() => ({ features: [] })),
    ]);
    if (!forecast && !hourly) throw new Error("The forecast scroll got soaked. Try again in a moment, Captain.");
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
  function renderMapBase() {
    const pts = OUTLINE.map(([lon, lat]) => project(lat, lon));
    const d = "M" + pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" L") + " Z";
    const land = $("land");
    land.setAttribute("d", d);
    const beach = land.cloneNode();
    beach.removeAttribute("id");
    beach.setAttribute("class", "land-beach");
    land.parentNode.insertBefore(beach, land);
  }

  function renderIslands() {
    const g = $("islands");
    const all = new Map();
    PORTS.forEach((p) => all.set(placeKey(p), { ...p, kind: "port" }));
    state.favorites.forEach((p) => all.set(placeKey(p), { ...p, kind: "fav" }));
    if (state.place) all.set(placeKey(state.place), { ...state.place, kind: "current" });

    const activeKey = state.place && placeKey(state.place);
    g.innerHTML = "";
    for (const p of all.values()) {
      const { x, y } = project(p.lat, p.lon);
      const isActive = placeKey(p) === activeKey;
      const el = document.createElementNS("http://www.w3.org/2000/svg", "g");
      el.setAttribute("class", `island${isActive ? " active" : ""}`);
      el.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      el.setAttribute("tabindex", "0");
      el.setAttribute("role", "button");
      el.setAttribute("aria-label", `Sail to ${placeLabel(p)}`);
      const flag = p.kind === "fav" || (isActive && isFavorite(p)) ? "💰" : "🌴";
      el.innerHTML = `
        <circle class="base" r="${isActive ? 15 : 11}" />
        <text class="palm" x="-10" y="-6">${flag}</text>
        <text class="label" x="14" y="6">${esc(p.name)}</text>`;
      const go = () => sailTo(p);
      el.addEventListener("click", go);
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
      g.appendChild(el);
    }
  }

  function moveShip(place) {
    const { x, y } = project(place.lat, place.lon);
    // Park the ship just off the island's coast.
    $("ship").setAttribute("style", `transform: translate(${(x - 30).toFixed(1)}px, ${(y + 4).toFixed(1)}px)`);
  }

  function renderBounties(alerts) {
    const box = $("bounties");
    if (!alerts.length) { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false;
    box.innerHTML = alerts.slice(0, 4).map((a) => {
      const p = a.properties;
      const until = p.ends || p.expires;
      const untilTxt = until ? new Date(until).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }) : "";
      return `
        <article class="bounty">
          <p class="wanted">WANTED</p>
          <div class="event">${esc(p.event)}</div>
          <div class="sev">Danger level: ${esc(p.severity || "Unknown")}</div>
          ${untilTxt ? `<div class="until">On the loose until ${esc(untilTxt)}</div>` : ""}
          <details>
            <summary>Read the full notice</summary>
            <p><b>${esc(p.headline || "")}</b></p>
            <p>${esc(p.description || "").replace(/\n/g, "<br>")}</p>
            ${p.instruction ? `<p><b>What to do:</b> ${esc(p.instruction).replace(/\n/g, "<br>")}</p>` : ""}
          </details>
        </article>`;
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
    const hour = new Date().getHours();
    if (mood === "sunny" && (hour >= 17 && hour <= 19)) mood = "sunset";
    document.body.dataset.mood = mood;

    $("now").hidden = false;
    $("placeName").textContent = placeLabel(place);
    $("updated").textContent = data.updated
      ? `Scroll updated ${new Date(data.updated).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}`
      : "";
    $("nowIcon").textContent = icon(now?.shortForecast, isDay);
    $("nowTemp").textContent = now ? deg(tempF(now)) : "--°";
    $("nowDesc").textContent = now?.shortForecast || "";
    $("nowWind").textContent = now?.windSpeed ? `${now.windDirection || ""} ${now.windSpeed}`.trim() : "--";
    const hum = now?.relativeHumidity?.value;
    $("nowHum").textContent = hum != null ? `${Math.round(hum)}%` : "--";
    $("nowPop").textContent = `${pop(now)}%`;
    $("nowHiLo").textContent = today
      ? [today.hi != null ? `H ${deg(today.hi)}` : null, today.lo != null ? `L ${deg(today.lo)}` : null].filter(Boolean).join(" / ")
      : "--";
    $("captainsLog").textContent = captainsLog(today, now);
    $("gullSays").textContent = data.alerts.length
      ? `Squawk! ${data.alerts.length === 1 ? "A bounty notice is" : `${data.alerts.length} bounty notices are`} posted for these waters, Captain! Read 'em careful.`
      : pick(GULL_LINES[mood === "sunset" ? "sunny" : mood]);

    updateFavButton();
    renderBounties(data.alerts);

    // Hourly
    const hours = data.hourly.slice(0, 24);
    $("hourlyCard").hidden = !hours.length;
    $("hourly").innerHTML = hours.map((h, i) => {
      const t = i === 0 ? "Now" : new Date(h.startTime).toLocaleTimeString([], { hour: "numeric" });
      return `<div class="hour">
        <div class="t">${esc(t)}</div>
        <div class="i" title="${esc(h.shortForecast)}">${icon(h.shortForecast, h.isDaytime)}</div>
        <div class="d">${deg(tempF(h))}</div>
        <div class="p">${pop(h) ? `💧${pop(h)}%` : "&nbsp;"}</div>
      </div>`;
    }).join("");

    // Daily
    $("dailyCard").hidden = !days.length;
    $("daily").innerHTML = days.map((d) => {
      const p = d.dayP || d.nightP;
      const rain = Math.max(pop(d.dayP), pop(d.nightP));
      return `<div class="day">
        <div class="name">${esc(d.name)}</div>
        <div class="i">${icon(p.shortForecast, !!d.dayP)}</div>
        <div class="s">${esc(p.shortForecast)}${rain ? `<small>💧 ${rain}% chance</small>` : ""}</div>
        <div class="hl">${d.hi != null ? `<span class="hi">${deg(d.hi)}</span>` : ""}${d.lo != null ? `<span class="lo">${deg(d.lo)}</span>` : ""}</div>
      </div>`;
    }).join("");
  }

  // ---------- favorites ----------
  function isFavorite(p) { return state.favorites.some((f) => placeKey(f) === placeKey(p)); }

  function updateFavButton() {
    const fav = state.place && isFavorite(state.place);
    $("fav").textContent = fav ? "💰 Buried!" : "🗺️ Bury on Map";
    $("fav").title = fav ? "Remove from Treasure Map" : "Add to Treasure Map";
  }

  function toggleFavorite() {
    const p = state.place;
    if (!p) return;
    if (isFavorite(p)) {
      state.favorites = state.favorites.filter((f) => placeKey(f) !== placeKey(p));
    } else {
      state.favorites.push({ name: p.name, state: p.state, lat: p.lat, lon: p.lon });
      showToastGold(`${placeLabel(p)} buried on yer Treasure Map!`);
    }
    save(STORE_FAVS, state.favorites);
    updateFavButton();
    renderFavorites();
    renderIslands();
  }

  function showToastGold(msg) {
    showToast(msg);
    $("toast").style.background = "var(--gold)";
    $("toast").style.color = "var(--ink)";
    setTimeout(() => { $("toast").style.background = ""; $("toast").style.color = ""; }, 4600);
  }

  function renderFavorites() {
    const list = $("favList");
    $("favEmpty").hidden = state.favorites.length > 0;
    list.innerHTML = "";
    state.favorites.forEach((f, i) => {
      const chip = document.createElement("div");
      chip.className = "fav";
      chip.innerHTML = `<button class="go">💰 ${esc(placeLabel(f))}</button><button class="x" aria-label="Remove ${esc(placeLabel(f))}">✖</button>`;
      chip.querySelector(".go").addEventListener("click", () => sailTo(f));
      chip.querySelector(".x").addEventListener("click", () => {
        state.favorites.splice(i, 1);
        save(STORE_FAVS, state.favorites);
        renderFavorites();
        renderIslands();
        updateFavButton();
      });
      list.appendChild(chip);
    });
  }

  // ---------- actions ----------
  async function sailTo(place) {
    setLoading(true);
    $("mapCaption").textContent = `Settin' course for ${placeLabel(place)}...`;
    try {
      const data = await fetchWeather(place);
      state.place = { name: place.name || data.city, state: place.state || data.state, lat: place.lat, lon: place.lon };
      state.data = data;
      save(STORE_LAST, state.place);
      renderIslands();
      moveShip(state.place);
      renderWeather();
      $("mapCaption").textContent = `Anchored at ${placeLabel(state.place)} ⚓`;
    } catch (e) {
      showToast(e.message);
      $("mapCaption").textContent = state.place ? `Anchored at ${placeLabel(state.place)} ⚓` : "Pick a port to begin yer voyage!";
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
      li.textContent = `🏝️ ${placeLabel(r)}`;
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
    try {
      setLoading(true);
      const results = await geocode(q);
      setLoading(false);
      if (!results.length) return showToast("No such port on our charts! Try a US ZIP or \"City, ST\".");
      if (results.length === 1 || q.includes(",") || /^\d{5}/.test(q)) {
        $("suggestions").hidden = true;
        return sailTo(results[0]);
      }
      showSuggestions(results);
    } catch {
      setLoading(false);
      showToast("The lookout couldn't find that. Check yer connection and try again.");
    }
  }

  function onLocate() {
    if (!navigator.geolocation) return showToast("Yer device has no compass (location not supported).");
    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLoading(false);
        sailTo({ name: "", state: "", lat: pos.coords.latitude, lon: pos.coords.longitude });
      },
      () => { setLoading(false); showToast("Couldn't get yer location. Try a ZIP or city instead."); },
      { timeout: 10000, maximumAge: 600000 }
    );
  }

  function onUnit() {
    state.unit = state.unit === "F" ? "C" : "F";
    save(STORE_UNIT, state.unit);
    $("unit").textContent = `°${state.unit}`;
    renderWeather();
  }

  // ---------- boot ----------
  function init() {
    $("unit").textContent = `°${state.unit}`;
    renderMapBase();
    renderIslands();
    renderFavorites();
    $("search").addEventListener("submit", onSearch);
    $("locate").addEventListener("click", onLocate);
    $("unit").addEventListener("click", onUnit);
    $("fav").addEventListener("click", toggleFavorite);
    document.addEventListener("click", (e) => { if (!e.target.closest(".search")) $("suggestions").hidden = true; });

    const last = load(STORE_LAST, null);
    if (last && typeof last.lat === "number") sailTo(last);
    else moveShip({ lat: 36, lon: -123.5 }); // waiting off the west coast
  }

  init();
})();
