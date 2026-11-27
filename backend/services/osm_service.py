"""
Nivara Real-World 3D Map Builder (OSM + Copernicus DEM + Tile Stitcher)
with Persistent Disk Cache for Instant Stage Demos.
"""

import asyncio
import hashlib
import io
import json
import math
import re
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Tuple
import httpx
import numpy as np
from PIL import Image, ImageDraw

from schemas import (
    AreaWorldResponse,
    Building3D,
    DataProvenance,
    POI3D,
    Road3D,
    TerrainGridData,
)

EARTH_RADIUS_M = 6_378_137.0
GRID_ROWS = 16
GRID_COLS = 16
USER_AGENT = "Nivara-Educational-3D-Simulator/2.1 (hackathon-mvp)"

# Persistent disk cache directory: backend/cache/<area_id>/
CACHE_DIR = Path(__file__).resolve().parent.parent / "cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

# In-memory mirrors of disk cache
AREA_WORLD_CACHE: Dict[str, AreaWorldResponse] = {}
AREA_TEXTURE_CACHE: Dict[str, bytes] = {}
AREA_ELEV_ARRAY_CACHE: Dict[str, np.ndarray] = {}


# --- Disk Cache Helpers ---

def _save_to_disk_cache(area_id: str, world: AreaWorldResponse, tex_bytes: bytes, elev_grid: np.ndarray) -> None:
    folder = CACHE_DIR / area_id
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "world.json").write_text(world.model_dump_json(), encoding="utf-8")
    (folder / "texture.png").write_bytes(tex_bytes)
    np.save(folder / "elev.npy", elev_grid)


def _load_from_disk_cache(area_id: str) -> Optional[AreaWorldResponse]:
    if area_id in AREA_WORLD_CACHE and area_id in AREA_TEXTURE_CACHE:
        return AREA_WORLD_CACHE[area_id]

    folder = CACHE_DIR / area_id
    world_file = folder / "world.json"
    tex_file = folder / "texture.png"
    elev_file = folder / "elev.npy"

    if not (world_file.exists() and tex_file.exists() and elev_file.exists()):
        return None

    try:
        world = AreaWorldResponse.model_validate_json(world_file.read_text(encoding="utf-8"))
        AREA_WORLD_CACHE[area_id] = world
        AREA_TEXTURE_CACHE[area_id] = tex_file.read_bytes()
        AREA_ELEV_ARRAY_CACHE[area_id] = np.load(elev_file)
        return world
    except Exception:
        return None


def get_cached_texture_bytes(area_id: str) -> Optional[bytes]:
    if area_id in AREA_TEXTURE_CACHE:
        return AREA_TEXTURE_CACHE[area_id]
    tex_file = CACHE_DIR / area_id / "texture.png"
    if tex_file.exists():
        data = tex_file.read_bytes()
        AREA_TEXTURE_CACHE[area_id] = data
        return data
    return None


def list_cached_areas() -> List[Dict[str, Any]]:
    """Returns metadata for all pre-cached neighbourhoods saved on disk."""
    items: List[Dict[str, Any]] = []
    if not CACHE_DIR.exists():
        return items
    for folder in sorted(CACHE_DIR.iterdir()):
        world_file = folder / "world.json"
        if folder.is_dir() and world_file.exists():
            try:
                raw = json.loads(world_file.read_text(encoding="utf-8"))
                items.append({
                    "area_id": raw["area_id"],
                    "name": raw["name"],
                    "lat": raw["center_lat"],
                    "lng": raw["center_lng"],
                    "buildings": len(raw.get("buildings", [])),
                    "roads": len(raw.get("roads", [])),
                    "is_demo": raw.get("is_demo", False),
                })
            except Exception:
                continue
    return items


# --- Web Mercator Projection Helpers ---

def lng_to_merc_x(lng: float) -> float:
    return EARTH_RADIUS_M * math.radians(lng)


def lat_to_merc_y(lat: float) -> float:
    clamped = max(-85.0, min(85.0, lat))
    return EARTH_RADIUS_M * math.log(math.tan(math.pi / 4.0 + math.radians(clamped) / 2.0))


def merc_x_to_lng(mx: float) -> float:
    return math.degrees(mx / EARTH_RADIUS_M)


def merc_y_to_lat(my: float) -> float:
    return math.degrees(2.0 * math.atan(math.exp(my / EARTH_RADIUS_M)) - math.pi / 2.0)


def lnglat_to_tile_xy(lng: float, lat: float, zoom: int) -> Tuple[float, float]:
    n = 2.0 ** zoom
    lat_rad = math.radians(lat)
    tx = (lng + 180.0) / 360.0 * n
    ty = (1.0 - math.log(math.tan(lat_rad) + 1.0 / math.cos(lat_rad)) / math.pi) / 2.0 * n
    return tx, ty


class LocalProjection:
    def __init__(self, center_lat: float, center_lng: float, radius_m: float):
        self.center_lat = center_lat
        self.center_lng = center_lng
        self.cos_lat = math.cos(math.radians(center_lat))

        cx = lng_to_merc_x(center_lng)
        cy = lat_to_merc_y(center_lat)
        half_merc = radius_m / self.cos_lat

        self.min_mx = cx - half_merc
        self.max_mx = cx + half_merc
        self.min_my = cy - half_merc
        self.max_my = cy + half_merc

        self.min_lng = merc_x_to_lng(self.min_mx)
        self.max_lng = merc_x_to_lng(self.max_mx)
        self.min_lat = merc_y_to_lat(self.min_my)
        self.max_lat = merc_y_to_lat(self.max_my)

        self.width_m = round(radius_m * 2.0, 2)
        self.depth_m = round(radius_m * 2.0, 2)

    def to_local(self, lng: float, lat: float) -> Tuple[float, float]:
        mx = lng_to_merc_x(lng)
        my = lat_to_merc_y(lat)
        u = (mx - self.min_mx) / (self.max_mx - self.min_mx)
        v = (my - self.min_my) / (self.max_my - self.min_my)
        x = (u - 0.5) * self.width_m
        z = (0.5 - v) * self.depth_m
        return round(x, 2), round(z, 2)

    def grid_to_lnglat(self, r: int, c: int, rows: int, cols: int) -> Tuple[float, float]:
        u = c / (cols - 1)
        v = 1.0 - (r / (rows - 1))
        mx = self.min_mx + u * (self.max_mx - self.min_mx)
        my = self.min_my + v * (self.max_my - self.min_my)
        return merc_x_to_lng(mx), merc_y_to_lat(my)


def sample_terrain_height(x: float, z: float, elev_grid: np.ndarray, width_m: float, depth_m: float) -> float:
    rows, cols = elev_grid.shape
    u = (x / width_m) + 0.5
    v_south = (z / depth_m) + 0.5
    fc = float(np.clip(u * (cols - 1), 0.0, cols - 1.0001))
    fr = float(np.clip(v_south * (rows - 1), 0.0, rows - 1.0001))

    c0, r0 = int(math.floor(fc)), int(math.floor(fr))
    c1, r1 = min(c0 + 1, cols - 1), min(r0 + 1, rows - 1)
    dc, dr = fc - c0, fr - r0

    h0 = elev_grid[r0, c0] * (1 - dc) + elev_grid[r0, c1] * dc
    h1 = elev_grid[r1, c0] * (1 - dc) + elev_grid[r1, c1] * dc
    return round(float(h0 * (1 - dr) + h1 * dr), 2)


# --- 1. Real Elevation Fetcher (Open-Meteo Copernicus DEM) ---

async def fetch_real_elevation_grid(
    proj: LocalProjection,
) -> Tuple[np.ndarray, Literal["open_meteo_dem", "synthetic_fallback"], Optional[str]]:
    coords: List[Tuple[float, float]] = []
    for r in range(GRID_ROWS):
        for c in range(GRID_COLS):
            lng, lat = proj.grid_to_lnglat(r, c, GRID_ROWS, GRID_COLS)
            coords.append((round(lat, 6), round(lng, 6)))

    chunks = [coords[i : i + 90] for i in range(0, len(coords), 90)]

    async def fetch_chunk(client: httpx.AsyncClient, chunk: List[Tuple[float, float]]) -> List[float]:
        lats = ",".join(str(p[0]) for p in chunk)
        lngs = ",".join(str(p[1]) for p in chunk)
        resp = await client.get(
            "https://api.open-meteo.com/v1/elevation",
            params={"latitude": lats, "longitude": lngs},
        )
        resp.raise_for_status()
        elevs = resp.json().get("elevation")
        if not elevs or len(elevs) != len(chunk):
            raise ValueError("Incomplete elevation response")
        return [float(e) for e in elevs]

    try:
        async with httpx.AsyncClient(timeout=10.0, headers={"User-Agent": USER_AGENT}) as client:
            results = await asyncio.gather(*(fetch_chunk(client, ch) for ch in chunks))
        flat = [val for sublist in results for val in sublist]
        grid = np.array(flat, dtype=np.float64).reshape((GRID_ROWS, GRID_COLS))
        return np.round(grid, 2), "open_meteo_dem", None
    except Exception as exc:
        grid = generate_synthetic_terrain_grid()
        return grid, "synthetic_fallback", f"Live elevation service unavailable ({type(exc).__name__}); using synthetic terrain."


def generate_synthetic_terrain_grid() -> np.ndarray:
    grid = np.zeros((GRID_ROWS, GRID_COLS), dtype=np.float64)
    for r in range(GRID_ROWS):
        ny_north = 1.0 - (r / (GRID_ROWS - 1))
        for c in range(GRID_COLS):
            nx = c / (GRID_COLS - 1)
            slope = 6.0 + 6.5 * ny_north + 2.5 * nx
            basin = -5.8 * math.exp(-(((nx - 0.48) / 0.28) ** 2 + ((ny_north - 0.34) / 0.24) ** 2))
            channel = -1.8 * math.exp(-((ny_north - 0.28 - 0.06 * math.sin(nx * math.pi)) / 0.11) ** 2)
            grid[r, c] = round(max(1.5, slope + basin + channel), 2)
    return grid


# --- 2. Fast OSM Feature Fetcher (`out geom;`) ---

def _parse_height(tags: Dict[str, str], btype: str, seed_id: str) -> float:
    raw_h = tags.get("height") or tags.get("building:height")
    if raw_h:
        match = re.search(r"(\d+(?:\.\d+)?)", str(raw_h))
        if match and 2.5 <= float(match.group(1)) <= 160.0:
            return round(float(match.group(1)), 1)

    raw_lvl = tags.get("building:levels")
    if raw_lvl:
        match = re.search(r"(\d+(?:\.\d+)?)", str(raw_lvl))
        if match and 3.0 <= float(match.group(1)) * 3.3 <= 160.0:
            return round(float(match.group(1)) * 3.3, 1)

    base_by_type = {
        "hospital": 14.0,
        "school": 11.0,
        "shelter": 10.0,
        "commercial": 10.0,
        "utility": 8.0,
        "residential": 7.5,
    }
    h_byte = hashlib.md5(seed_id.encode()).digest()[0]
    return round(base_by_type.get(btype, 8.0) + (h_byte % 5) * 1.1, 1)


def _classify_building(tags: Dict[str, str]) -> Literal["hospital", "school", "shelter", "commercial", "utility", "residential"]:
    amenity = tags.get("amenity", "").lower()
    btag = tags.get("building", "").lower()
    healthcare = tags.get("healthcare", "").lower()
    if amenity in ("hospital", "clinic", "doctors") or btag == "hospital" or healthcare:
        return "hospital"
    if amenity in ("school", "college", "university", "kindergarten") or btag in ("school", "college", "university"):
        return "school"
    if amenity in ("community_centre", "shelter", "social_facility", "place_of_worship", "townhall"):
        return "shelter"
    if btag in ("commercial", "retail", "office", "supermarket", "industrial", "warehouse", "hotel") or tags.get("shop"):
        return "commercial"
    if tags.get("power") or btag in ("service", "transformer_tower") or amenity in ("fire_station", "police"):
        return "utility"
    return "residential"


def _classify_poi(tags: Dict[str, str]) -> Optional[Literal["hospital", "school", "shelter", "utility", "emergency"]]:
    amenity = tags.get("amenity", "").lower()
    healthcare = tags.get("healthcare", "").lower()
    if amenity in ("hospital", "clinic", "doctors") or healthcare in ("hospital", "clinic"):
        return "hospital"
    if amenity in ("school", "college", "university"):
        return "school"
    if amenity in ("community_centre", "shelter", "social_facility"):
        return "shelter"
    if amenity in ("fire_station", "police"):
        return "emergency"
    if tags.get("power") in ("substation", "plant"):
        return "utility"
    return None


def _road_width(highway: str) -> float:
    return {
        "motorway": 11.0,
        "trunk": 10.0,
        "primary": 8.5,
        "secondary": 7.5,
        "tertiary": 6.5,
        "unclassified": 5.5,
        "residential": 4.8,
        "living_street": 4.0,
        "service": 3.5,
    }.get(highway, 4.5)


async def fetch_osm_features(
    proj: LocalProjection,
    elev_grid: np.ndarray,
) -> Tuple[List[Building3D], List[Road3D], List[POI3D], Optional[str]]:
    s, w, n, e = proj.min_lat, proj.min_lng, proj.max_lat, proj.max_lng
    bbox = f"{s:.6f},{w:.6f},{n:.6f},{e:.6f}"

    # Fast `out geom;` query — avoids slow node-recursion (`>; out skel qt;`)
    query = f"""
    [out:json][timeout:60];
    (
      way["building"]({bbox});
      way["highway"]({bbox});
      node["amenity"~"hospital|clinic|school|college|university|community_centre|shelter|fire_station|police"]({bbox});
      way["amenity"~"hospital|clinic|school|college|university|community_centre|shelter|fire_station|police"]({bbox});
    );
    out geom;
    """

    endpoints = [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.private.coffee/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
        "https://overpass.openstreetmap.fr/api/interpreter",
    ]

    raw_data: Optional[Dict[str, Any]] = None
    last_err = ""
    timeout = httpx.Timeout(75.0, connect=10.0)

    async with httpx.AsyncClient(timeout=timeout, headers={"User-Agent": USER_AGENT}) as client:
        for url in endpoints:
            try:
                resp = await client.post(url, data={"data": query})
                resp.raise_for_status()
                raw_data = resp.json()
                break
            except Exception as exc:
                last_err = f"{type(exc).__name__}"

    if raw_data is None:
        return [], [], [], f"Overpass API unavailable ({last_err})."

    elements = raw_data.get("elements", [])
    half_w = proj.width_m / 2.0
    half_d = proj.depth_m / 2.0

    allowed_highways = {
        "motorway", "trunk", "primary", "secondary", "tertiary",
        "unclassified", "residential", "living_street", "service",
    }

    buildings: List[Building3D] = []
    roads: List[Road3D] = []
    pois: List[POI3D] = []
    seen_poi_keys = set()

    for el in elements:
        etype = el.get("type")
        tags = el.get("tags") or {}

        # 1. Node POIs
        if etype == "node" and "lat" in el and "lon" in el:
            cat = _classify_poi(tags)
            if not cat:
                continue
            x, z = proj.to_local(float(el["lon"]), float(el["lat"]))
            if abs(x) > half_w or abs(z) > half_d:
                continue
            name = tags.get("name") or f"OSM {cat.title()}"
            key = (cat, name.lower(), round(x / 20), round(z / 20))
            if key in seen_poi_keys:
                continue
            seen_poi_keys.add(key)
            elev = sample_terrain_height(x, z, elev_grid, proj.width_m, proj.depth_m)
            pois.append(
                POI3D(
                    id=f"osm-poi-n{el['id']}",
                    name=name,
                    category=cat,
                    position=[x, z],
                    elevation_m=elev,
                    note=f"OpenStreetMap {tags.get('amenity', cat).replace('_', ' ')}",
                    source="osm_live",
                )
            )
            continue

        # 2. Ways with inline `geometry` from `out geom;`
        if etype != "way":
            continue
        geom = el.get("geometry") or []
        if len(geom) < 2:
            continue

        pts = [list(proj.to_local(float(g["lon"]), float(g["lat"]))) for g in geom if "lat" in g and "lon" in g]
        if len(pts) < 2:
            continue

        # Building polygon
        if "building" in tags and len(pts) >= 4:
            cx = float(np.mean([p[0] for p in pts[:-1]]))
            cz = float(np.mean([p[1] for p in pts[:-1]]))
            if abs(cx) > half_w * 0.98 or abs(cz) > half_d * 0.98:
                continue

            clamped_pts = [
                [round(max(-half_w, min(half_w, p[0])), 2), round(max(-half_d, min(half_d, p[1])), 2)]
                for p in pts
            ]
            btype = _classify_building(tags)
            wid = f"osm-bldg-{el['id']}"
            height_m = _parse_height(tags, btype, wid)
            base_elev = sample_terrain_height(cx, cz, elev_grid, proj.width_m, proj.depth_m)
            bname = tags.get("name") or f"{btype.title()} Building #{str(el['id'])[-4:]}"

            buildings.append(
                Building3D(
                    id=wid,
                    name=bname,
                    building_type=btype,
                    height_m=height_m,
                    base_elevation_m=base_elev,
                    footprint=clamped_pts,
                    center=[round(cx, 2), round(cz, 2)],
                    source="osm_live",
                )
            )

            poi_cat = _classify_poi(tags)
            if poi_cat:
                key = (poi_cat, bname.lower(), round(cx / 25), round(cz / 25))
                if key not in seen_poi_keys:
                    seen_poi_keys.add(key)
                    pois.append(
                        POI3D(
                            id=f"osm-poi-w{el['id']}",
                            name=bname,
                            category=poi_cat,
                            position=[round(cx, 2), round(cz, 2)],
                            elevation_m=base_elev,
                            note=f"OpenStreetMap {tags.get('amenity', poi_cat).replace('_', ' ')}",
                            source="osm_live",
                        )
                    )
            continue

        # Amenity campus polygon
        poi_cat = _classify_poi(tags)
        if poi_cat and "highway" not in tags:
            cx = float(np.mean([p[0] for p in pts]))
            cz = float(np.mean([p[1] for p in pts]))
            if abs(cx) <= half_w and abs(cz) <= half_d:
                pname = tags.get("name") or f"OSM {poi_cat.title()}"
                key = (poi_cat, pname.lower(), round(cx / 25), round(cz / 25))
                if key not in seen_poi_keys:
                    seen_poi_keys.add(key)
                    pois.append(
                        POI3D(
                            id=f"osm-poi-a{el['id']}",
                            name=pname,
                            category=poi_cat,
                            position=[round(cx, 2), round(cz, 2)],
                            elevation_m=sample_terrain_height(cx, cz, elev_grid, proj.width_m, proj.depth_m),
                            note=f"OpenStreetMap {tags.get('amenity', poi_cat).replace('_', ' ')} grounds",
                            source="osm_live",
                        )
                    )
            continue

        # Road polyline
        highway = tags.get("highway", "")
        if highway in allowed_highways:
            clipped = [
                [round(max(-half_w, min(half_w, p[0])), 2), round(max(-half_d, min(half_d, p[1])), 2)]
                for p in pts
            ]
            xs = [p[0] for p in clipped]
            zs = [p[1] for p in clipped]
            if max(xs) - min(xs) < 1.5 and max(zs) - min(zs) < 1.5:
                continue

            rname = tags.get("name") or f"{highway.replace('_', ' ').title()} Road"
            roads.append(
                Road3D(
                    id=f"osm-road-{el['id']}",
                    name=rname,
                    road_type=highway,
                    width_m=_road_width(highway),
                    points=clipped,
                    center=clipped[len(clipped) // 2],
                    source="osm_live",
                )
            )

    return buildings[:900], roads[:260], pois, None


# --- 3. Exact Mercator-Cropped OSM Tile Texture Stitcher ---

async def fetch_stitched_osm_texture(
    proj: LocalProjection,
) -> Tuple[Optional[bytes], Literal["osm_tiles", "generated_fallback"]]:
    zoom = 17
    tx_min, ty_north = lnglat_to_tile_xy(proj.min_lng, proj.max_lat, zoom)
    tx_max, ty_south = lnglat_to_tile_xy(proj.max_lng, proj.min_lat, zoom)
    x0, x1 = int(math.floor(tx_min)), int(math.floor(tx_max))
    y0, y1 = int(math.floor(ty_north)), int(math.floor(ty_south))

    if (x1 - x0 + 1) * (y1 - y0 + 1) > 25:
        zoom = 16
        tx_min, ty_north = lnglat_to_tile_xy(proj.min_lng, proj.max_lat, zoom)
        tx_max, ty_south = lnglat_to_tile_xy(proj.max_lng, proj.min_lat, zoom)
        x0, x1 = int(math.floor(tx_min)), int(math.floor(tx_max))
        y0, y1 = int(math.floor(ty_north)), int(math.floor(ty_south))

    tile_coords = [(tx, ty) for tx in range(x0, x1 + 1) for ty in range(y0, y1 + 1)]

    async def download_tile(client: httpx.AsyncClient, tx: int, ty: int) -> Tuple[int, int, Optional[bytes]]:
        try:
            r = await client.get(f"https://tile.openstreetmap.org/{zoom}/{tx}/{ty}.png")
            if r.status_code == 200:
                return tx, ty, r.content
        except Exception:
            pass
        return tx, ty, None

    try:
        async with httpx.AsyncClient(timeout=10.0, headers={"User-Agent": USER_AGENT}) as client:
            tiles = await asyncio.gather(*(download_tile(client, tx, ty) for tx, ty in tile_coords))

        if not any(b is not None for _, _, b in tiles):
            return None, "generated_fallback"

        stitched = Image.new("RGB", ((x1 - x0 + 1) * 256, (y1 - y0 + 1) * 256), (26, 29, 33))
        for tx, ty, data in tiles:
            if data:
                stitched.paste(Image.open(io.BytesIO(data)).convert("RGB"), ((tx - x0) * 256, (ty - y0) * 256))

        cropped = stitched.crop((
            (tx_min - x0) * 256.0,
            (ty_north - y0) * 256.0,
            (tx_max - x0) * 256.0,
            (ty_south - y0) * 256.0,
        )).resize((1024, 1024), Image.Resampling.LANCZOS)

        buf = io.BytesIO()
        cropped.save(buf, format="PNG", optimize=True)
        return buf.getvalue(), "osm_tiles"
    except Exception:
        return None, "generated_fallback"


def render_fallback_texture(
    buildings: List[Building3D],
    roads: List[Road3D],
    width_m: float,
    depth_m: float,
) -> bytes:
    """Neutral charcoal grey raster map PNG for offline fallback."""
    size = 1024
    img = Image.new("RGB", (size, size), (26, 28, 32))
    draw = ImageDraw.Draw(img)

    step = size // 16
    for i in range(0, size, step):
        draw.line([(i, 0), (i, size)], fill=(36, 39, 44), width=1)
        draw.line([(0, i), (size, i)], fill=(36, 39, 44), width=1)

    def to_px(pt: List[float]) -> Tuple[float, float]:
        return ((pt[0] / width_m) + 0.5) * size, ((pt[1] / depth_m) + 0.5) * size

    for r in roads:
        pts = [to_px(p) for p in r.points]
        w_px = max(4, int((r.width_m / width_m) * size))
        draw.line(pts, fill=(68, 73, 82), width=w_px, joint="curve")

    for b in buildings:
        pts = [to_px(p) for p in b.footprint]
        draw.polygon(pts, fill=(46, 50, 56), outline=(86, 94, 104))

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


# --- 4. Self-Consistent Offline Demo Neighbourhood ---

def _build_offline_demo_world(area_id: str, warnings: List[str]) -> AreaWorldResponse:
    proj = LocalProjection(22.7518, 88.3420, 350.0)
    elev_grid = generate_synthetic_terrain_grid()

    road_specs = [
        ("demo-road-basin", "Basin Low Road (Demo)", "primary", 8.0, [[-320, 95], [-110, 95], [110, 105], [320, 90]]),
        ("demo-road-canal", "Old Canal Lane (Demo)", "residential", 5.0, [[-300, 195], [-60, 185], [280, 195]]),
        ("demo-road-central", "Central Connector Ave (Demo)", "primary", 8.0, [[-20, -320], [-20, 0], [-20, 320]]),
        ("demo-road-hosp", "Hospital Access Way (Demo)", "secondary", 6.5, [[-175, -280], [-175, 40], [-175, 290]]),
        ("demo-road-ridge", "North Ridgeway Blvd (Demo)", "primary", 8.0, [[-320, -195], [-20, -195], [320, -195]]),
        ("demo-road-east", "East Market Street (Demo)", "secondary", 6.5, [[165, -290], [165, 20], [165, 290]]),
        ("demo-road-mid", "Midtown Cross Road (Demo)", "secondary", 6.5, [[-310, -45], [-20, -45], [310, -45]]),
    ]
    roads = [
        Road3D(id=rid, name=name, road_type=rtype, width_m=w, points=pts, center=pts[len(pts) // 2], source="demo_fallback")
        for rid, name, rtype, w, pts in road_specs
    ]

    def rect_fp(cx: float, cz: float, w: float, d: float) -> List[List[float]]:
        hw, hd = w / 2.0, d / 2.0
        return [[cx - hw, cz - hd], [cx + hw, cz - hd], [cx + hw, cz + hd], [cx - hw, cz + hd], [cx - hw, cz - hd]]

    bldg_specs = [
        ("demo-b-hosp", "Riverside Community Hospital (Demo)", "hospital", -115, 28, 48, 28, 16.0),
        ("demo-b-school", "Basin Public School (Demo)", "school", 68, 40, 44, 24, 11.5),
        ("demo-b-shelter", "North Ridge Community Shelter (Demo)", "shelter", 230, -240, 38, 24, 10.5),
        ("demo-b-util", "Civic Utility Substation (Demo)", "utility", 225, -95, 28, 20, 8.0),
        ("demo-b-r1", "Canal View Apartments (Demo)", "residential", -115, 145, 32, 20, 11.0),
        ("demo-b-r2", "South Basin Block A (Demo)", "residential", 50, 145, 28, 18, 9.5),
        ("demo-b-r3", "South Basin Block B (Demo)", "residential", 110, 145, 26, 18, 8.5),
        ("demo-b-c1", "Lowland Market Hall (Demo)", "commercial", -65, 55, 30, 20, 9.0),
        ("demo-b-r4", "West Garden Flats (Demo)", "residential", -240, 30, 28, 20, 10.5),
        ("demo-b-c2", "Midtown Plaza (Demo)", "commercial", 75, -110, 36, 22, 13.5),
        ("demo-b-r5", "Eastside Residences (Demo)", "residential", 235, 35, 30, 20, 10.0),
        ("demo-b-r6", "Ridgeway Heights (Demo)", "residential", -110, -245, 34, 20, 14.5),
        ("demo-b-r7", "Northpark Towers (Demo)", "residential", 65, -245, 36, 22, 17.0),
        ("demo-b-r8", "West Ridge Homes (Demo)", "residential", -240, -125, 26, 18, 9.0),
    ]
    buildings = [
        Building3D(
            id=bid, name=name, building_type=btype, height_m=h,
            base_elevation_m=sample_terrain_height(cx, cz, elev_grid, proj.width_m, proj.depth_m),
            footprint=rect_fp(cx, cz, w, d), center=[cx, cz], source="demo_fallback",
        )
        for bid, name, btype, cx, cz, w, d, h in bldg_specs
    ]

    pois = [
        POI3D(id="demo-poi-hosp", name="Riverside Community Hospital", category="hospital", position=[-115, 28],
              elevation_m=sample_terrain_height(-115, 28, elev_grid, proj.width_m, proj.depth_m),
              note="Fictional demo hospital (offline fallback)", source="demo_fallback"),
        POI3D(id="demo-poi-school", name="Basin Public School", category="school", position=[68, 40],
              elevation_m=sample_terrain_height(68, 40, elev_grid, proj.width_m, proj.depth_m),
              note="Fictional demo school (offline fallback)", source="demo_fallback"),
        POI3D(id="demo-poi-shelter", name="North Ridge Community Shelter", category="shelter", position=[230, -240],
              elevation_m=sample_terrain_height(230, -240, elev_grid, proj.width_m, proj.depth_m),
              note="Fictional demo shelter on northern ridge (offline fallback)", source="demo_fallback"),
    ]

    tex_bytes = render_fallback_texture(buildings, roads, proj.width_m, proj.depth_m)
    AREA_TEXTURE_CACHE[area_id] = tex_bytes
    AREA_ELEV_ARRAY_CACHE[area_id] = elev_grid

    world = AreaWorldResponse(
        area_id=area_id,
        name="Riverside Basin (Offline Demo Neighbourhood)",
        is_demo=True,
        disclaimer="Illustrative demo neighbourhood — not real geographic risk data.",
        center_lat=proj.center_lat,
        center_lng=proj.center_lng,
        bounds=[proj.min_lng, proj.min_lat, proj.max_lng, proj.max_lat],
        texture_url=f"/api/area/{area_id}/texture.png",
        terrain=TerrainGridData(
            rows=GRID_ROWS, cols=GRID_COLS, width_m=proj.width_m, depth_m=proj.depth_m,
            elevations=elev_grid.tolist(), min_elevation_m=float(np.min(elev_grid)),
            max_elevation_m=float(np.max(elev_grid)), source="synthetic_fallback",
        ),
        buildings=buildings, roads=roads, pois=pois,
        provenance=DataProvenance(
            buildings_source="demo_fallback", elevation_source="synthetic_fallback",
            texture_source="generated_fallback", warnings=warnings,
        ),
    )
    AREA_WORLD_CACHE[area_id] = world
    return world


# --- 5. Main Orchestrator (Checks Disk Cache First!) ---

async def build_3d_area_world(
    lat: float,
    lng: float,
    name: str,
    radius_m: float = 350.0,
    force_demo: bool = False,
) -> AreaWorldResponse:
    if force_demo:
        return _build_offline_demo_world(
            "demo-offline",
            ["Running in Offline Demo Mode with self-consistent synthetic terrain and sample features."],
        )

    area_id = f"area-{hashlib.md5(f'{lat:.5f},{lng:.5f},{int(radius_m)}'.encode()).hexdigest()[:10]}"

    # 1. Instant load from RAM or persistent disk cache
    cached = _load_from_disk_cache(area_id)
    if cached is not None:
        return cached

    proj = LocalProjection(lat, lng, radius_m)
    warnings: List[str] = []

    (elev_grid, elev_source, elev_warn), (osm_tex_bytes, tex_source) = await asyncio.gather(
        fetch_real_elevation_grid(proj),
        fetch_stitched_osm_texture(proj),
    )
    if elev_warn:
        warnings.append(elev_warn)

    buildings, roads, pois, osm_err = await fetch_osm_features(proj, elev_grid)

    if osm_err and len(buildings) == 0 and len(roads) == 0:
        warnings.append(f"{osm_err} Switched to Offline Demo Neighbourhood.")
        return _build_offline_demo_world("demo-offline", warnings)

    if len(buildings) == 0:
        warnings.append("OpenStreetMap has sparse building footprints in this exact 700m box.")

    if osm_tex_bytes is None:
        osm_tex_bytes = render_fallback_texture(buildings, roads, proj.width_m, proj.depth_m)
        tex_source = "generated_fallback"
        warnings.append("OSM raster tiles unavailable; generated aligned fallback ground texture.")

    world = AreaWorldResponse(
        area_id=area_id,
        name=name,
        is_demo=False,
        disclaimer="Educational 3D map & flood simulation using OpenStreetMap + DEM elevation. Not an official forecast.",
        center_lat=round(lat, 6),
        center_lng=round(lng, 6),
        bounds=[round(proj.min_lng, 6), round(proj.min_lat, 6), round(proj.max_lng, 6), round(proj.max_lat, 6)],
        texture_url=f"/api/area/{area_id}/texture.png",
        terrain=TerrainGridData(
            rows=GRID_ROWS, cols=GRID_COLS, width_m=proj.width_m, depth_m=proj.depth_m,
            elevations=elev_grid.tolist(), min_elevation_m=float(np.min(elev_grid)),
            max_elevation_m=float(np.max(elev_grid)), source=elev_source,
        ),
        buildings=buildings, roads=roads, pois=pois,
        provenance=DataProvenance(
            buildings_source="osm_live", elevation_source=elev_source,
            texture_source=tex_source, warnings=warnings,
        ),
    )

    AREA_WORLD_CACHE[area_id] = world
    AREA_TEXTURE_CACHE[area_id] = osm_tex_bytes
    AREA_ELEV_ARRAY_CACHE[area_id] = elev_grid

    # Persist to disk so stage demos load instantaneously even offline
    _save_to_disk_cache(area_id, world, osm_tex_bytes, elev_grid)
    return world