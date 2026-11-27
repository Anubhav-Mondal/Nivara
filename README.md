<div align="center">
# 🌊 Nivara
 
### 3D Flood Preparedness & Neighbourhood Impact Simulator
 
**Explore your neighbourhood. Prepare for what comes next.**
 
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-3D-000000?logo=threedotjs&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-Frontend-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-CSS-06B6D4?logo=tailwindcss&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.10+-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white)
![NumPy](https://img.shields.io/badge/NumPy-Simulation-013243?logo=numpy&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini-AI_Assistant-8E75B2?logo=googlegemini&logoColor=white)
![OpenStreetMap](https://img.shields.io/badge/Data-OpenStreetMap-7EBC6F?logo=openstreetmap&logoColor=white)
 
</div>
---
 
##  Screenshot
 
<!-- Replace the path below with your screenshot, e.g. docs/screenshot-home.png -->
<p align="center">
  <img src=".github/screeshots/salt-lake-s1.png" alt="Nivara homepage screenshot" width="900" />
</p>
---
 
## About
 
Nivara constructs an interactive **700m × 700m 3D neighbourhood** on demand from real **OpenStreetMap** building footprints, roads, hospitals, and schools, draped over **Copernicus DEM elevation** and exact Mercator-cropped OSM map tiles in **Three.js**.
 
Users configure illustrative rainfall scenarios, run a deterministic NumPy overland-flow simulation, watch 3D flood water pool in low-lying basins, inspect affected corridors, compare scenarios, and ask the built-in **Gemini AI Assistant** for plain-language insights and preparedness guidance.
 
> **Disclaimer:** Educational simulation only. Not an official flood forecast, hydrological model, or emergency navigation tool. Always follow official local weather and disaster-management authorities during real emergencies.
 
## Features
 
- 🏙️ Real 3D neighbourhoods from OSM footprints, roads and points of interest (hospitals, schools, shelters)
- ⛰️ Terrain from Copernicus DEM (via Open-Meteo) with a synthetic offline fallback
- 🗺️ Exact Mercator-cropped OSM map texture on the terrain
- 🌧️ Rainfall scenarios: intensity (light to extreme), duration (1 to 12 h) and drainage condition
- 💧 Animated 3D water surface pooling in low-lying areas
- 🔍 Click-to-focus impact results for roads, buildings and facilities
- 🔁 Scenario comparison
- 🤖 Gemini AI Assistant for preparedness guidance and interactive Q&A, with an offline fallback
- ⚡ Disk-cached presets for instant loading
- 📴 Offline Demo mode when live data sources are unreachable
## Architecture
 
```text
React + TypeScript + Three.js (Frontend)
  ├── Textured 3D terrain mesh + extruded real OSM buildings + 3D water surface
  ├── Rainfall scenario controls, instant cached presets & layer toggles
  ├── Click-to-focus Impact Results & Scenario Comparison
  └── Dedicated Gemini AI Assistant drawer (Preparedness Guide + Interactive Q&A)
        │
        ▼
FastAPI + NumPy + Pillow + Gemini (Backend)
  ├── services/osm_service.py    → Fast Overpass (`out geom;`) + Open-Meteo DEM + tile stitcher + disk cache
  ├── simulation/engine.py       → Deterministic 16×16 NumPy runoff/pooling engine (no LLM math)
  └── services/gemini_service.py → Server-side Gemini explanations & Q&A + offline fallback
```
 
The simulation is fully deterministic and runs in NumPy. The LLM is only used to explain results, never to compute them.
 
## Getting Started
 
### Prerequisites
 
- **Python** 3.10 or newer
- **Node.js** 18 or newer, with npm
- Internet access for live OSM, elevation and map-tile data (not needed for Offline Demo mode)
- A **Gemini API key** for the AI Assistant (optional, the assistant falls back to offline responses without it)
### 1. Backend
 
```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```
 
Create a `.env` file in `backend/`:
 
```env
FRONTEND_ORIGIN=http://localhost:5173
GEMINI_API_KEY=your_key_here
```
 
Start the server:
 
```bash
uvicorn main:app --reload --port 8000
```
 
API docs are available at <http://localhost:8000/docs>.
 
### 2. Frontend
 
In a second terminal:
 
```bash
cd frontend
npm install
npm run dev
```
 
Open <http://localhost:5173>.
 
The frontend calls the API with relative `/api/...` URLs, so `vite.config.ts` must proxy `/api` to the backend:
 
```ts
server: {
  proxy: { "/api": "http://localhost:8000" },
},
```
 
### 3. Faster map loading (optional)
 
Live builds hit Overpass, Open-Meteo and OSM tile servers, which can be slow. To pre-download a few neighbourhoods into the disk cache so they load instantly:
 
```bash
cd backend
python prewarm_cache.py
```
 
This caches these presets:
 
| Preset | Notes |
| --- | --- |
| Serampore, West Bengal | Default startup area |
| Salt Lake Sector I, Kolkata | Flat urban terrain |
| Shimla Mall Road | Hilly relief |
 
The script retries up to 4 times per preset, with a 20 second pause between attempts, until it gets real OSM and DEM data. It can take a few minutes. Run it again if a preset fails.
 
## Project Structure
 
```text
.
├── backend/
│   ├── main.py                  # FastAPI app and routes
│   ├── schemas.py               # Pydantic models
│   ├── prewarm_cache.py         # Pre-download preset neighbourhoods
│   ├── services/
│   │   ├── osm_service.py       # OSM, DEM, tiles and disk cache
│   │   └── gemini_service.py    # Gemini explanations and Q&A
│   └── simulation/
│       └── engine.py            # Deterministic flood-impact engine
└── frontend/
    └── src/
        ├── App.tsx
        ├── api/client.ts
        ├── components/          # ControlPanel, ThreeWorldCanvas, ResultsPanel, ...
        └── types/civicpulse.ts
```
 
## API Overview
 
| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Health check |
| GET | `/api/demo-area` | Default neighbourhood |
| POST | `/api/area/build` | Build a 3D world from lat/lng |
| GET | `/api/area/cached` | List cached areas |
| GET | `/api/area/{area_id}` | Load a cached area |
| GET | `/api/area/{area_id}/texture.png` | Map texture for an area |
| GET | `/api/search?query=` | Geocode via Nominatim |
| POST | `/api/simulate` | Run the flood simulation |
 
## Simulation Notes
 
- Runs on a 16×16 elevation grid for the loaded 700m × 700m tile
- 22 iterative downhill flow steps across 8 neighbours, with a drainage decay
- Scores are relative impact on a 0 to 100 scale, **not** water depth in metres
- Does not model storm drains, river gauges or soil permeability
## Data Sources
 
- [OpenStreetMap](https://www.openstreetmap.org/) via Overpass and Nominatim (© OpenStreetMap contributors)
- [Open-Meteo](https://open-meteo.com/) Elevation API (Copernicus DEM)
- [Google Gemini](https://ai.google.dev/) for the AI Assistant
## Troubleshooting
 
- **Search or build fails:** public Overpass and Nominatim servers rate-limit. Wait a bit, use a cached preset, or click **Offline Demo**.
- **Frontend gets 404 or network errors on `/api/...`:** check the backend is running on port 8000 and the Vite proxy is set.
- **CORS errors:** make sure `FRONTEND_ORIGIN` in `.env` matches the URL you open in the browser.

---
 
