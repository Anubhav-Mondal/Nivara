"""
Nivara Deterministic Real-Terrain Flood-Impact Engine
---------------------------------------------------------
EDUCATIONAL APPROXIMATION ONLY — NOT A HYDROLOGICAL MODEL.

Assumptions & Limitations:
1. Runs on the loaded neighbourhood's 16x16 elevation grid (real Open-Meteo Copernicus DEM
   when available, or synthetic terrain in offline demo mode).
2. Normalises terrain relief gently for steep mountainous towns so water pools visibly in
   local valleys/depressions within the 700m x 700m tile rather than instantaneously exiting.
3. Simulates 22 deterministic iterative downhill flow steps across 8 neighbours with uniform
   drainage decay, then maps accumulation to a fixed 0–100 relative impact scale.
4. Strictly reproducible and monotonic: Light < Moderate < Heavy < Extreme; longer duration
   never lowers simulated impact under identical settings.
5. Does not model storm drains, river gauges, soil permeability, or real water depth in metres.
"""

from typing import Any, Dict, List, Literal, Tuple
import numpy as np

from schemas import (
    AreaWorldResponse,
    DrainageCondition,
    FeatureImpact,
    ImpactLevel,
    RainfallIntensity,
    ScenarioMetadata,
    SimulationMode,
    SimulationResponse,
    SimulationSummary,
)
from services.osm_service import (
    AREA_ELEV_ARRAY_CACHE,
    _load_from_disk_cache,
    sample_terrain_height,
)

INTENSITY_FACTORS: Dict[RainfallIntensity, float] = {
    "light": 0.35,
    "moderate": 0.68,
    "heavy": 1.05,
    "extreme": 1.50,
}

DURATION_FACTORS: Dict[int, float] = {
    1: 0.55,
    3: 0.85,
    6: 1.15,
    12: 1.45,
}

DRAINAGE_MULTIPLIERS: Dict[DrainageCondition, float] = {
    "good": 1.35,
    "normal": 1.00,
    "poor": 0.65,
}

ROAD_FLAG_THRESHOLD = 45.0
BUILDING_HIGH_IMPACT_THRESHOLD = 65.0
POI_FLAG_THRESHOLD = 45.0


def score_to_level(score: float) -> ImpactLevel:
    if score >= 80.0:
        return "very_high"
    if score >= 65.0:
        return "high"
    if score >= 45.0:
        return "moderate"
    if score >= 20.0:
        return "low"
    return "minimal"


def _simulate_water_grid(
    elevation: np.ndarray,
    intensity: RainfallIntensity,
    duration_hours: int,
    drainage_condition: DrainageCondition = "normal",
) -> np.ndarray:
    """
    Runs a deterministic 22-step downhill runoff & pooling pass over the 16x16 elevation grid.
    Returns a 16x16 array of relative impact scores in [0.0, 100.0].
    """
    rain_input = INTENSITY_FACTORS[intensity] * DURATION_FACTORS[duration_hours]
    drainage_mult = DRAINAGE_MULTIPLIERS[drainage_condition]

    # Relative elevation above lowest point in tile; gently compress extreme mountain relief
    # (>14m span) so local valleys still show coherent pooling within a 700m x 700m box.
    rel_elev = elevation - float(np.min(elevation))
    span = float(np.max(rel_elev))
    if span > 14.0:
        flow_elev = rel_elev * (14.0 / span)
    else:
        flow_elev = rel_elev.copy()

    steps = 22
    rain_per_step = rain_input / steps
    base_drain_per_step = 0.010 * drainage_mult

    rows, cols = flow_elev.shape
    water = np.zeros((rows, cols), dtype=np.float64)

    offsets = [
        (-1, -1), (-1, 0), (-1, 1),
        (0, -1),           (0, 1),
        (1, -1),  (1, 0),  (1, 1),
    ]

    for _ in range(steps):
        water += rain_per_step
        surface = flow_elev + water * 0.70
        delta = np.zeros_like(water)

        for r in range(rows):
            for c in range(cols):
                w = water[r, c]
                if w <= 1e-6:
                    continue

                s_curr = surface[r, c]
                lower_neighbors: List[Tuple[int, int, float]] = []
                total_diff = 0.0
                max_diff = 0.0

                for dr, dc in offsets:
                    nr, nc = r + dr, c + dc
                    if 0 <= nr < rows and 0 <= nc < cols:
                        diff = s_curr - surface[nr, nc]
                        if diff > 0.0:
                            lower_neighbors.append((nr, nc, diff))
                            total_diff += diff
                            if diff > max_diff:
                                max_diff = diff

                if total_diff > 0.0:
                    outflow = min(w * 0.45, max_diff * 0.30)
                    delta[r, c] -= outflow
                    for nr, nc, diff in lower_neighbors:
                        delta[nr, nc] += outflow * (diff / total_diff)

        water = np.maximum(0.0, water + delta)
        water = np.maximum(0.0, water - base_drain_per_step)

    # Fixed-scale exponential curve guarantees strict monotonicity across all scenarios
    scores = 100.0 * (1.0 - np.exp(-water / 1.40))
    return np.round(np.clip(scores, 0.0, 100.0), 1)


def _describe_reason(
    kind: str,
    score: float,
    elev_m: float,
    min_elev: float,
    max_elev: float,
    intensity: str,
    duration: int,
) -> str:
    span = max(0.5, max_elev - min_elev)
    rel_pct = (elev_m - min_elev) / span

    if rel_pct <= 0.30:
        terrain_desc = f"low-lying terrain ({elev_m:.1f}m, lowest 30% of area)"
    elif rel_pct <= 0.65:
        terrain_desc = f"mid-elevation slope ({elev_m:.1f}m) receiving uphill runoff"
    else:
        terrain_desc = f"higher ground ({elev_m:.1f}m) with faster runoff shedding"

    if score >= 80.0:
        return f"Very high simulated pooling ({score}/100) on {terrain_desc} under {intensity} {duration}h rain."
    if score >= 65.0:
        return f"High simulated accumulation ({score}/100) on {terrain_desc} during {intensity} {duration}h rain."
    if score >= 45.0:
        return f"Moderate simulated runoff ({score}/100) on {terrain_desc}; potentially affected in this simulation."
    return f"Lower relative impact ({score}/100) on {terrain_desc} for this {kind}."


def run_flood_simulation(
    area_id: str,
    rainfall_intensity: RainfallIntensity,
    duration_hours: int,
    simulation_mode: SimulationMode = "demo",
    drainage_condition: DrainageCondition = "normal",
) -> SimulationResponse:
    world: AreaWorldResponse | None = _load_from_disk_cache(area_id)
    if world is None:
        raise ValueError(f"Area '{area_id}' is not loaded. Build or select a neighbourhood first.")

    elev_grid = AREA_ELEV_ARRAY_CACHE.get(area_id)
    if elev_grid is None:
        elev_grid = np.array(world.terrain.elevations, dtype=np.float64)

    effective_drainage: DrainageCondition = drainage_condition if simulation_mode == "custom" else "normal"
    score_grid = _simulate_water_grid(
        elevation=elev_grid,
        intensity=rainfall_intensity,
        duration_hours=duration_hours,
        drainage_condition=effective_drainage,
    )

    width_m = world.terrain.width_m
    depth_m = world.terrain.depth_m
    min_elev = world.terrain.min_elevation_m
    max_elev = world.terrain.max_elevation_m

    # 1. Score Roads (sample along polyline segments)
    road_impacts: List[FeatureImpact] = []
    for road in world.roads:
        if not road.points:
            continue
        samples: List[Tuple[float, float, List[float]]] = []
        for i in range(len(road.points)):
            x, z = road.points[i]
            sc = sample_terrain_height(x, z, score_grid, width_m, depth_m)
            el = sample_terrain_height(x, z, elev_grid, width_m, depth_m)
            samples.append((sc, el, [x, z]))
            if i + 1 < len(road.points):
                mx = (x + road.points[i + 1][0]) * 0.5
                mz = (z + road.points[i + 1][1]) * 0.5
                samples.append((
                    sample_terrain_height(mx, mz, score_grid, width_m, depth_m),
                    sample_terrain_height(mx, mz, elev_grid, width_m, depth_m),
                    [round(mx, 2), round(mz, 2)],
                ))

        peak = max(samples, key=lambda s: s[0])
        mean_sc = float(np.mean([s[0] for s in samples]))
        combined = round(0.75 * peak[0] + 0.25 * mean_sc, 1)
        level = score_to_level(combined)
        flagged = combined >= ROAD_FLAG_THRESHOLD

        road_impacts.append(
            FeatureImpact(
                id=road.id,
                name=road.name,
                feature_type="road",
                subtype=road.road_type,
                impact_score=combined,
                impact_level=level,
                flagged=flagged,
                status_label="Potentially affected in this simulation" if flagged else "Lower simulated impact",
                reason=_describe_reason("road", combined, peak[1], min_elev, max_elev, rainfall_intensity, duration_hours),
                focus_pos=peak[2],
                elevation_m=peak[1],
            )
        )

    # 2. Score Buildings
    building_impacts: List[FeatureImpact] = []
    for b in world.buildings:
        cx, cz = b.center
        sc_center = sample_terrain_height(cx, cz, score_grid, width_m, depth_m)
        corner_scores = [sc_center]
        for px, pz in b.footprint[:6]:
            corner_scores.append(sample_terrain_height(px, pz, score_grid, width_m, depth_m))

        score = round(float(max(corner_scores)), 1)
        level = score_to_level(score)
        flagged = score >= BUILDING_HIGH_IMPACT_THRESHOLD

        building_impacts.append(
            FeatureImpact(
                id=b.id,
                name=b.name,
                feature_type="building",
                subtype=b.building_type,
                impact_score=score,
                impact_level=level,
                flagged=flagged,
                status_label="In high-impact simulated zone" if flagged else "Lower simulated impact",
                reason=_describe_reason("building", score, b.base_elevation_m, min_elev, max_elev, rainfall_intensity, duration_hours),
                focus_pos=[cx, cz],
                elevation_m=b.base_elevation_m,
            )
        )

    # 3. Score Facilities / POIs (include small surrounding access radius)
    poi_impacts: List[FeatureImpact] = []
    for p in world.pois:
        px, pz = p.position
        local_samples = [
            sample_terrain_height(px, pz, score_grid, width_m, depth_m),
            sample_terrain_height(px + 22, pz, score_grid, width_m, depth_m),
            sample_terrain_height(px - 22, pz, score_grid, width_m, depth_m),
            sample_terrain_height(px, pz + 22, score_grid, width_m, depth_m),
            sample_terrain_height(px, pz - 22, score_grid, width_m, depth_m),
        ]
        score = round(0.65 * local_samples[0] + 0.35 * max(local_samples), 1)
        level = score_to_level(score)
        flagged = score >= POI_FLAG_THRESHOLD

        poi_impacts.append(
            FeatureImpact(
                id=p.id,
                name=p.name,
                feature_type="facility",
                subtype=p.category,
                impact_score=score,
                impact_level=level,
                flagged=flagged,
                status_label="Potentially affected in this simulation" if flagged else "Lower simulated impact",
                reason=_describe_reason("facility", score, p.elevation_m, min_elev, max_elev, rainfall_intensity, duration_hours),
                focus_pos=[px, pz],
                elevation_m=p.elevation_m,
            )
        )

    road_impacts.sort(key=lambda x: x.impact_score, reverse=True)
    building_impacts.sort(key=lambda x: x.impact_score, reverse=True)
    poi_impacts.sort(key=lambda x: x.impact_score, reverse=True)

    affected_roads = sum(1 for r in road_impacts if r.flagged)
    high_buildings = sum(1 for b in building_impacts if b.flagged)
    affected_pois = sum(1 for p in poi_impacts if p.flagged)

    peak_score = float(np.max(score_grid))
    top_q_mean = float(np.mean(np.sort(score_grid.flatten())[-max(1, score_grid.size // 4) :]))

    if top_q_mean >= 74.0 or peak_score >= 92.0:
        overall_severity = "Very High (Simulated)"
    elif top_q_mean >= 52.0 or peak_score >= 72.0:
        overall_severity = "High (Simulated)"
    elif top_q_mean >= 30.0 or peak_score >= 48.0:
        overall_severity = "Moderate (Simulated)"
    else:
        overall_severity = "Low (Simulated)"

    elev_label = (
        "Copernicus DEM ground elevation"
        if world.provenance.elevation_source == "open_meteo_dem"
        else "synthetic demo terrain"
    )

    return SimulationResponse(
        scenario=ScenarioMetadata(
            area_id=area_id,
            area_name=world.name,
            rainfall_intensity=rainfall_intensity,
            duration_hours=duration_hours,
            simulation_mode=simulation_mode,
            drainage_condition=effective_drainage,
            is_illustrative=True,
        ),
        summary=SimulationSummary(
            affected_roads_count=affected_roads,
            total_roads_count=len(road_impacts),
            high_impact_buildings_count=high_buildings,
            total_buildings_count=len(building_impacts),
            affected_facilities_count=affected_pois,
            total_facilities_count=len(poi_impacts),
            overall_severity=overall_severity,
            peak_impact_score=peak_score,
        ),
        water_scores=score_grid.tolist(),
        road_impacts=road_impacts,
        building_impacts=building_impacts,
        facility_impacts=poi_impacts,
        assumptions=[
            f"Educational simulation only — computed deterministically over a 16×16 {elev_label} grid.",
            "Impact scores (0–100) represent relative simulated pooling, not real-world water depth in metres.",
            "Roads marked 'potentially affected' reflect simulated accumulation thresholds, not verified closures.",
            f"Scenario inputs: {rainfall_intensity.title()} intensity, {duration_hours}h duration, {effective_drainage} drainage assumption.",
        ],
    )