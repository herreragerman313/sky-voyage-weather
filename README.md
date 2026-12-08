# ⛵ Sky Voyage

A fun, pirate-adventure weather app for the United States. Sail your ship across a cartoon map of the US, where every city is an island, and let **Gale the Gull**, your navigator, read the skies for you.

**Live site:** https://herreragerman313.github.io/sky-voyage-weather/

## Features
- 🔍 Search by ZIP code or "City, ST", or use your current location
- 🗺️ Animated cartoon US map: your ship sails to each port you pick
- 🌡️ Current conditions, next 24 hours, and a 7-day forecast
- 🏴‍☠️ Severe weather alerts shown as **WANTED** bounty posters
- 💰 Treasure Map: save favorite cities (stored in your browser)
- 📜 Captain's Log: a daily tip (umbrella, sunscreen, jacket...)
- 🌦️ The whole sky changes with the weather: sun, rain, snow, storms with lightning, fog, night, sunset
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
- `styles.css`: the bright cartoon look and weather animations
- `app.js`: location search, NWS requests, map, and rendering

Sky Voyage is an original fan-made project inspired by classic pirate-adventure energy. It uses no characters, names, or art from any existing series.
