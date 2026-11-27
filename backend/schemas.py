from typing import List, Literal, Optional
from pydantic import BaseModel, Field


class BuildAreaRequest(BaseModel):
    lat: float = Field(..., ge=-85.0, le=85.0)
    lng: float = Field(..., ge=-180.0, le=180.0)
    name: str = Field(default="Selected Neighbourhood", max_length=160)
    radius_m: float = Field(default=350.0, ge=150.0, le=600.0)
    force_demo: bool = Field(default=False)


class TerrainGridData(BaseModel):
    rows: int
    cols: int
    width_m: float
    depth_m: float
    # Row-major: row 0 = North (-Z), row rows-1 = South (+Z); col 0 = West (-X), col cols-1 = East (+X)
    elevations: List[List[float]]
    min_elevation_m: float
    max_elevation_m: float
    source: Literal["open_meteo_dem", "synthetic_fallback"]


class Building3D(BaseModel):
    id: str
    name: str
    building_type: Literal["hospital", "school", "shelter", "commercial", "utility", "residential"]
    height_m: float
    base_elevation_m: float
    # Local meter coordinates in Three.js ground plane: [x, z] (East=+x, South=+z)
    footprint: List[List[float]]
    center: List[float]  # [x, z]
    source: Literal["osm_live", "demo_fallback"]


class Road3D(BaseModel):
    id: str
    name: str
    road_type: str
    width_m: float
    points: List[List[float]]  # [[x, z], ...]
    center: List[float]        # [x, z]
    source: Literal["osm_live", "demo_fallback"]


class POI3D(BaseModel):
    id: str
    name: str
    category: Literal["hospital", "school", "shelter", "utility", "emergency"]
    position: List[float]      # [x, z]
    elevation_m: float
    note: str
    source: Literal["osm_live", "demo_fallback"]


class DataProvenance(BaseModel):
    buildings_source: Literal["osm_live", "demo_fallback"]
    elevation_source: Literal["open_meteo_dem", "synthetic_fallback"]
    texture_source: Literal["osm_tiles", "generated_fallback"]
    warnings: List[str] = Field(default_factory=list)


class AreaWorldResponse(BaseModel):
    area_id: str
    name: str
    is_demo: bool
    disclaimer: str
    center_lat: float
    center_lng: float
    bounds: List[float]  # [min_lng, min_lat, max_lng, max_lat]
    texture_url: str
    terrain: TerrainGridData
    buildings: List[Building3D]
    roads: List[Road3D]
    pois: List[POI3D]
    provenance: DataProvenance


class SearchResultItem(BaseModel):
    display_name: str
    lat: float
    lng: float
    boundingbox: Optional[List[float]] = None


class SearchResponse(BaseModel):
    query: str
    results: List[SearchResultItem]
    source: str
    note: str

# --- Step 2: Real-Terrain Simulation Schemas ---

RainfallIntensity = Literal["light", "moderate", "heavy", "extreme"]
DurationHours = Literal[1, 3, 6, 12]
SimulationMode = Literal["demo", "custom"]
DrainageCondition = Literal["good", "normal", "poor"]
ImpactLevel = Literal["minimal", "low", "moderate", "high", "very_high"]


class SimulationRequest(BaseModel):
    area_id: str
    rainfall_intensity: RainfallIntensity = Field(default="heavy")
    duration_hours: DurationHours = Field(default=3)
    simulation_mode: SimulationMode = Field(default="demo")
    drainage_condition: DrainageCondition = Field(default="normal")


class ScenarioMetadata(BaseModel):
    area_id: str
    area_name: str
    rainfall_intensity: RainfallIntensity
    duration_hours: int
    simulation_mode: SimulationMode
    drainage_condition: DrainageCondition
    is_illustrative: bool = True


class SimulationSummary(BaseModel):
    affected_roads_count: int
    total_roads_count: int
    high_impact_buildings_count: int
    total_buildings_count: int
    affected_facilities_count: int
    total_facilities_count: int
    overall_severity: str
    peak_impact_score: float


class FeatureImpact(BaseModel):
    id: str
    name: str
    feature_type: Literal["road", "building", "facility"]
    subtype: str
    impact_score: float
    impact_level: ImpactLevel
    flagged: bool
    status_label: str
    reason: str
    focus_pos: List[float]  # Three.js local [x, z]
    elevation_m: float


class SimulationResponse(BaseModel):
    scenario: ScenarioMetadata
    summary: SimulationSummary
    water_scores: List[List[float]]  # 16x16 grid of 0..100 relative impact scores
    road_impacts: List[FeatureImpact]
    building_impacts: List[FeatureImpact]
    facility_impacts: List[FeatureImpact]
    assumptions: List[str]

# --- Step 3: Gemini AI Assistant & Preparedness Schemas ---


class CompactAffectedFeature(BaseModel):
    name: str
    feature_type: Literal["road", "building", "facility"]
    impact_score: float
    impact_level: ImpactLevel
    status_label: str
    reason: str


class ExplainRequest(BaseModel):
    scenario: ScenarioMetadata
    summary: SimulationSummary
    top_affected_features: List[CompactAffectedFeature] = Field(default_factory=list)
    assumptions: List[str] = Field(default_factory=list)


class PreparednessGuide(BaseModel):
    summary: str
    key_observations: List[str]
    preparedness_steps: List[str]
    limitations: List[str]


class ExplainResponse(BaseModel):
    source: Literal["gemini", "fallback"]
    model: Optional[str] = None
    notice: str
    guide: PreparednessGuide


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class AssistantChatRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=500)
    area_name: str
    elevation_range_m: Optional[str] = None
    scenario: Optional[ScenarioMetadata] = None
    summary: Optional[SimulationSummary] = None
    top_affected_features: List[CompactAffectedFeature] = Field(default_factory=list)
    history: List[ChatMessage] = Field(default_factory=list)


class AssistantChatResponse(BaseModel):
    source: Literal["gemini", "fallback"]
    model: Optional[str] = None
    answer: str