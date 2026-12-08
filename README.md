# ☁️ Sky Voyage

A bright, friendly weather app for the United States with a "floating islands above the clouds" theme. Every city is a sky island, and the whole sky changes with the weather.

**Live site:** https://herreragerman313.github.io/sky-voyage-weather/

## Features
- 🔍 Search by ZIP code or "City, ST", or use your current location
- 🌡️ A big, clear current-conditions card with today's high and low
- 🕊️ Sky report: a one-line summary with the most useful tip for today
- ⚠️ National Weather Service alerts, with full details on tap
- ⏱️ Next 24 hours and a 7-day forecast with temperature range bars
- ☁️ Saved islands: keep favorite cities one tap away (stored in your browser)
- 🌦️ Background sky that matches the weather: sun, clouds, rain, snow, storms, fog, night, sunset
- °F by default with a °C toggle; works on phones

## Data sources (all free, no API keys)
- [National Weather Service API](https://www.weather.gov/documentation/services-web-api) (`api.weather.gov`) for forecasts and alerts
- [Zippopotam.us](https://www.zippopotam.us/) to turn ZIP codes into coordinates
- [Open-Meteo Geocoding](https://open-meteo.com/en/docs/geocoding-api) for city search

## Run it locally
It's plain HTML, CSS and JavaScript, no build step:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Files
- `index.html`: page layout
- `styles.css`: the sky theme, layout, and weather animations
- `app.js`: location search, NWS requests, and rendering

Sky Voyage is an original project. It uses no characters, names, or art from any existing series.
