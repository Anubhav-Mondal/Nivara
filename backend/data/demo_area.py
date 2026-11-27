import math
from typing import Any, Dict, List, Tuple
import numpy as np

# Fictional neighbourhood centered near a neutral coordinate for clean map rendering.
# Explicitly marked as synthetic demo data — not real geographic risk data.
DEMO_CENTER = [88.3420, 22.7518]  # [lng, lat]
DEMO_BOUNDS = [88.3360, 22.7475, 88.3480, 22.7565]  # ~1.23 km x 1.00 km
GRID_ROWS = 24
GRID_COLS = 24


def _meters_to_deg(width_m: float, depth_m: float, ref_lat: float) -> Tuple[float, float]:
    """Converts real-world building footprint dimensions (meters) to accurate deg offsets."""
    meters_per_deg_lat = 111_132.0
    meters_per_deg_lng = 111_320.0 * math.cos(math.radians(ref_lat))
    return width_m / meters_per_deg_lng, depth_m / meters_per_deg_lat


def _rect_polygon_meters(cx: float, cy: float, width_m: float, depth_m: float) -> Dict[str, Any]:
    dw, dh = _meters_to_deg(width_m, depth_m, cy)
    hw, hh = dw / 2.0, dh / 2.0
    return {
        "type": "Polygon",
        "coordinates": [[
            [round(cx - hw, 6), round(cy - hh, 6)],
            [round(cx + hw, 6), round(cy - hh, 6)],
            [round(cx + hw, 6), round(cy + hh, 6)],
            [round(cx - hw, 6), round(cy + hh, 6)],
            [round(cx - hw, 6), round(cy - hh, 6)],
        ]],
    }


def generate_synthetic_terrain() -> Tuple[np.ndarray, Dict[str, Any]]:
    """
    Deterministic synthetic elevation grid (in illustrative relative meters).
    Features:
      - Higher northern and eastern ridges (~14m - 18m)
      - A low-lying central-southern basin/drainage trough (~2.5m - 5m)
    Not real elevation data; purely illustrative for educational simulation.
    """
    grid = np.zeros((GRID_ROWS, GRID_COLS), dtype=np.float64)

    for r in range(GRID_ROWS):
        ny = r / (GRID_ROWS - 1)
        for c in range(GRID_COLS):
            nx = c / (GRID_COLS - 1)

            base_slope = 6.0 + 7.5 * ny + 3.5 * nx
            basin_dist_sq = ((nx - 0.45) / 0.28) ** 2 + ((ny - 0.35) / 0.24) ** 2
            basin_dip = -6.5 * math.exp(-basin_dist_sq)
            channel_dip = -2.2 * math.exp(-((ny - 0.28 - 0.08 * math.sin(nx * math.pi)) / 0.10) ** 2)

            elevation = max(1.5, base_slope + basin_dip + channel_dip)
            grid[r, c] = round(elevation, 2)

    meta = {
        "rows": GRID_ROWS,
        "cols": GRID_COLS,
        "bounds": DEMO_BOUNDS,
        "is_synthetic": True,
        "elevation_min_m": float(np.min(grid)),
        "elevation_max_m": float(np.max(grid)),
        "note": "Synthetic relative terrain generated deterministically for demo simulation.",
    }
    return grid, meta


def get_demo_area_payload() -> Dict[str, Any]:
    min_lng, min_lat, max_lng, max_lat = DEMO_BOUNDS
    _, terrain_meta = generate_synthetic_terrain()

    boundary = {
        "type": "Feature",
        "id": "demo-boundary",
        "geometry": {
            "type": "Polygon",
            "coordinates": [[
                [min_lng, min_lat],
                [max_lng, min_lat],
                [max_lng, max_lat],
                [min_lng, max_lat],
                [min_lng, min_lat],
            ]],
        },
        "properties": {
            "name": "Riverside Basin Simulation Boundary",
            "is_demo": True,
        },
    }

    roads: List[Dict[str, Any]] = [
        {
            "type": "Feature",
            "id": "road-basin-low",
            "geometry": {
                "type": "LineString",
                "coordinates": [[88.3368, 22.7500], [88.3405, 22.7501], [88.3442, 22.7498], [88.3472, 22.7502]],
            },
            "properties": {"name": "Basin Low Road (Demo)", "road_type": "arterial", "is_demo": True},
        },
        {
            "type": "Feature",
            "id": "road-canal-lane",
            "geometry": {
                "type": "LineString",
                "coordinates": [[88.3372, 22.7486], [88.3412, 22.7488], [88.3455, 22.7486]],
            },
            "properties": {"name": "Old Canal Lane (Demo)", "road_type": "residential", "is_demo": True},
        },
        {
            "type": "Feature",
            "id": "road-central-ave",
            "geometry": {
                "type": "LineString",
                "coordinates": [[88.3415, 22.7480], [88.3415, 22.7518], [88.3415, 22.7556]],
            },
            "properties": {"name": "Central Connector Ave (Demo)", "road_type": "arterial", "is_demo": True},
        },
        {
            "type": "Feature",
            "id": "road-clinic-way",
            "geometry": {
                "type": "LineString",
                "coordinates": [[88.3388, 22.7485], [88.3388, 22.7522], [88.3388, 22.7552]],
            },
            "properties": {"name": "Hospital Access Way (Demo)", "road_type": "collector", "is_demo": True},
        },
        {
            "type": "Feature",
            "id": "road-ridgeway",
            "geometry": {
                "type": "LineString",
                "coordinates": [[88.3368, 22.7544], [88.3415, 22.7544], [88.3470, 22.7544]],
            },
            "properties": {"name": "North Ridgeway Blvd (Demo)", "road_type": "arterial", "is_demo": True},
        },
        {
            "type": "Feature",
            "id": "road-east-market",
            "geometry": {
                "type": "LineString",
                "coordinates": [[88.3448, 22.7484], [88.3448, 22.7520], [88.3448, 22.7555]],
            },
            "properties": {"name": "East Market Street (Demo)", "road_type": "collector", "is_demo": True},
        },
        {
            "type": "Feature",
            "id": "road-midtown-cross",
            "geometry": {
                "type": "LineString",
                "coordinates": [[88.3370, 22.7522], [88.3415, 22.7522], [88.3468, 22.7522]],
            },
            "properties": {"name": "Midtown Cross Road (Demo)", "road_type": "collector", "is_demo": True},
        },
    ]

    # Real-world metric footprints: (id, name, cx, cy, width_m, depth_m, height_m, building_type)
    building_specs = [
        # Key civic & public facilities
        ("bldg-hosp", "Riverside Community Hospital (Demo)", 88.3395, 22.7510, 44, 26, 16, "hospital"),
        ("bldg-school", "Basin Public School (Demo)", 88.3426, 22.7508, 40, 22, 11, "school"),
        ("bldg-shelter", "North Ridge Community Shelter (Demo)", 88.3458, 22.7550, 34, 22, 10, "shelter"),
        ("bldg-com-2", "Civic Utility Substation (Demo)", 88.3456, 22.7529, 26, 18, 8, "utility"),
        # Low-lying southern basin blocks
        ("bldg-res-1", "Canal View Apartments (Demo)", 88.3396, 22.7492, 24, 16, 10, "residential"),
        ("bldg-res-1b", "Canal Terrace Homes (Demo)", 88.3404, 22.7492, 18, 14, 7, "residential"),
        ("bldg-res-2", "South Basin Block A (Demo)", 88.3424, 22.7492, 22, 15, 9, "residential"),
        ("bldg-res-3", "South Basin Block B (Demo)", 88.3435, 22.7492, 20, 14, 8, "residential"),
        ("bldg-res-3b", "Old Canal Row Houses (Demo)", 88.3429, 22.7482, 24, 13, 7, "residential"),
        ("bldg-com-1", "Lowland Market Hall (Demo)", 88.3405, 22.7506, 28, 18, 9, "commercial"),
        # Mid-elevation residential & commercial blocks
        ("bldg-res-4", "West Garden Flats (Demo)", 88.3378, 22.7510, 22, 16, 10, "residential"),
        ("bldg-res-4b", "West Creek Villas (Demo)", 88.3378, 22.7516, 18, 13, 7, "residential"),
        ("bldg-res-5", "Midtown Plaza (Demo)", 88.3428, 22.7528, 30, 20, 13, "commercial"),
        ("bldg-res-5b", "Midtown Court Apts (Demo)", 88.3437, 22.7528, 22, 16, 11, "residential"),
        ("bldg-res-6", "Eastside Residences A (Demo)", 88.3456, 22.7509, 24, 16, 10, "residential"),
        ("bldg-res-6b", "Eastside Residences B (Demo)", 88.3463, 22.7514, 20, 15, 9, "residential"),
        ("bldg-res-9", "West Ridge Homes (Demo)", 88.3379, 22.7533, 20, 14, 8, "residential"),
        ("bldg-res-10", "Central Park Flats (Demo)", 88.3404, 22.7529, 24, 16, 11, "residential"),
        # Higher northern ridge blocks
        ("bldg-res-7", "Ridgeway Heights A (Demo)", 88.3396, 22.7550, 26, 16, 14, "residential"),
        ("bldg-res-7b", "Ridgeway Heights B (Demo)", 88.3405, 22.7550, 22, 15, 12, "residential"),
        ("bldg-res-8", "Northpark Towers (Demo)", 88.3426, 22.7551, 28, 18, 16, "residential"),
        ("bldg-res-8b", "Northpark Annex (Demo)", 88.3436, 22.7550, 20, 14, 11, "residential"),
    ]

    buildings: List[Dict[str, Any]] = [
        {
            "type": "Feature",
            "id": bid,
            "geometry": _rect_polygon_meters(cx, cy, width_m, depth_m),
            "properties": {
                "name": name,
                "height": height_m,
                "footprint_m": f"{width_m}m × {depth_m}m",
                "building_type": btype,
                "is_demo": True,
            },
        }
        for bid, name, cx, cy, width_m, depth_m, height_m, btype in building_specs
    ]

    pois: List[Dict[str, Any]] = [
        {
            "type": "Feature",
            "id": "poi-hospital",
            "geometry": {"type": "Point", "coordinates": [88.3395, 22.7510]},
            "properties": {
                "name": "Riverside Community Hospital",
                "category": "hospital",
                "note": "Fictional demo facility in mid-low elevation zone.",
                "is_demo": True,
            },
        },
        {
            "type": "Feature",
            "id": "poi-school",
            "geometry": {"type": "Point", "coordinates": [88.3426, 22.7508]},
            "properties": {
                "name": "Basin Public School",
                "category": "school",
                "note": "Fictional demo school near central basin.",
                "is_demo": True,
            },
        },
        {
            "type": "Feature",
            "id": "poi-shelter",
            "geometry": {"type": "Point", "coordinates": [88.3458, 22.7550]},
            "properties": {
                "name": "North Ridge Community Shelter",
                "category": "shelter",
                "note": "Fictional demo shelter located on higher northern ridge.",
                "is_demo": True,
            },
        },
        {
            "type": "Feature",
            "id": "poi-utility",
            "geometry": {"type": "Point", "coordinates": [88.3456, 22.7529]},
            "properties": {
                "name": "Civic Utility Substation",
                "category": "utility",
                "note": "Fictional demo power & water utility hub.",
                "is_demo": True,
            },
        },
    ]

    return {
        "area_id": "demo-area",
        "name": "Riverside Basin (Demo Neighbourhood)",
        "is_demo": True,
        "disclaimer": "Illustrative demo neighbourhood — not real geographic risk data.",
        "center": DEMO_CENTER,
        "default_zoom": 15.6,
        "boundary": boundary,
        "roads": {"type": "FeatureCollection", "features": roads},
        "buildings": {"type": "FeatureCollection", "features": buildings},
        "pois": {"type": "FeatureCollection", "features": pois},
        "terrain_meta": terrain_meta,
    }