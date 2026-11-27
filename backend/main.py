import os
import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from simulation.engine import run_flood_simulation

from schemas import (
    AreaWorldResponse,
    BuildAreaRequest,
    SearchResponse,
    SearchResultItem,
    SimulationRequest,
    SimulationResponse,
    AssistantChatRequest,
    AssistantChatResponse,
    ExplainRequest,
    ExplainResponse
)

from services.osm_service import (
    build_3d_area_world,
    get_cached_texture_bytes,
    list_cached_areas,
    _load_from_disk_cache,
)

from services.gemini_service import answer_assistant_question, generate_explanation

load_dotenv()

app = FastAPI(
    title="Nivara 3D API",
    description="Real OSM + Elevation 3D Neighbourhood Builder & Educational Flood Simulator",
    version="2.0.0",
)

frontend_origin = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[frontend_origin, "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "service": "Nivara 3D API",
        "version": "2.2.0",
        "gemini_configured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
    }


@app.get("/api/demo-area", response_model=AreaWorldResponse)
async def get_demo_area():
    """
    Loads a default real OSM neighbourhood (or falls back cleanly to offline demo).
    """
    return await build_3d_area_world(
        lat=22.7520,
        lng=88.3420,
        name="Serampore Neighbourhood (Live OSM 3D)",
        radius_m=350.0,
        force_demo=False,
    )


@app.post("/api/area/build", response_model=AreaWorldResponse)
async def build_area(payload: BuildAreaRequest):
    """
    Builds a focused ~700m x 700m 3D world from real OpenStreetMap footprints,
    real Copernicus DEM elevation, and exact Mercator-cropped OSM map tiles.
    """
    return await build_3d_area_world(
        lat=payload.lat,
        lng=payload.lng,
        name=payload.name,
        radius_m=payload.radius_m,
        force_demo=payload.force_demo,
    )


@app.get("/api/area/cached")
def get_cached_areas():
    """Lists all neighbourhoods pre-cached on disk for instant stage loading."""
    return {"areas": list_cached_areas()}

@app.get("/api/area/{area_id}", response_model=AreaWorldResponse)
def get_cached_area(area_id: str):
    """Loads an exact cached world by area_id (RAM first, then disk)."""
    world = _load_from_disk_cache(area_id)
    if world is None:
        raise HTTPException(status_code=404, detail="Area not cached. Build it first via search.")
    return world

@app.get("/api/area/{area_id}/texture.png")
def get_area_texture(area_id: str):
    """Serves the Mercator-cropped OSM texture PNG from RAM or disk cache."""
    tex = get_cached_texture_bytes(area_id)
    if not tex:
        raise HTTPException(status_code=404, detail="Area texture not found. Rebuild area first.")
    return Response(content=tex, media_type="image/png", headers={"Cache-Control": "public, max-age=3600"})


@app.get("/api/search", response_model=SearchResponse)
async def search_location(query: str = Query(..., min_length=2, max_length=120)):
    """Geocodes a neighbourhood, city, or address via OpenStreetMap Nominatim."""
    url = "https://nominatim.openstreetmap.org/search"
    params = {"q": query, "format": "json", "limit": 6}
    headers = {"User-Agent": "Nivara-Educational-3D-Simulator/2.0"}

    try:
        async with httpx.AsyncClient(timeout=7.0) as client:
            resp = await client.get(url, params=params, headers=headers)
            resp.raise_for_status()
            raw = resp.json()
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Geocoding service unavailable ({type(exc).__name__}). Use Offline Demo Mode instead.",
        )

    results = []
    for item in raw:
        bbox = item.get("boundingbox")
        parsed_bbox = [float(x) for x in bbox] if bbox and len(bbox) == 4 else None
        results.append(
            SearchResultItem(
                display_name=item.get("display_name", "Unknown location"),
                lat=float(item["lat"]),
                lng=float(item["lon"]),
                boundingbox=parsed_bbox,
            )
        )

    return SearchResponse(
        query=query,
        results=results,
        source="OpenStreetMap Nominatim",
        note="Select any result to construct a 700m × 700m 3D world from real OSM & elevation data.",
    )

@app.post("/api/simulate", response_model=SimulationResponse)
def simulate_flood(payload: SimulationRequest):
    """
    Runs the deterministic NumPy overland-flow simulation on the active 3D neighbourhood's
    real DEM elevation grid (or offline demo terrain).
    """
    try:
        return run_flood_simulation(
            area_id=payload.area_id,
            rainfall_intensity=payload.rainfall_intensity,
            duration_hours=payload.duration_hours,
            simulation_mode=payload.simulation_mode,
            drainage_condition=payload.drainage_condition,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))

@app.post("/api/explain", response_model=ExplainResponse)
def explain_simulation(payload: ExplainRequest):
    """Generates a structured plain-language briefing & preparedness guide via Gemini (or offline fallback)."""
    return generate_explanation(payload)

@app.post("/api/assistant/chat", response_model=AssistantChatResponse)
def chat_with_assistant(payload: AssistantChatRequest):
    """Interactive Q&A grounded in the loaded 3D neighbourhood and simulation summary."""
    return answer_assistant_question(payload)