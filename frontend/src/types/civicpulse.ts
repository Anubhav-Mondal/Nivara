export interface TerrainGridData {
  rows: number;
  cols: number;
  width_m: number;
  depth_m: number;
  elevations: number[][];
  min_elevation_m: number;
  max_elevation_m: number;
  source: "open_meteo_dem" | "synthetic_fallback";
}

export interface Building3D {
  id: string;
  name: string;
  building_type: "hospital" | "school" | "shelter" | "commercial" | "utility" | "residential";
  height_m: number;
  base_elevation_m: number;
  footprint: [number, number][];
  center: [number, number];
  source: "osm_live" | "demo_fallback";
}

export interface Road3D {
  id: string;
  name: string;
  road_type: string;
  width_m: number;
  points: [number, number][];
  center: [number, number];
  source: "osm_live" | "demo_fallback";
}

export interface POI3D {
  id: string;
  name: string;
  category: "hospital" | "school" | "shelter" | "utility" | "emergency";
  position: [number, number];
  elevation_m: number;
  note: string;
  source: "osm_live" | "demo_fallback";
}

export interface DataProvenance {
  buildings_source: "osm_live" | "demo_fallback";
  elevation_source: "open_meteo_dem" | "synthetic_fallback";
  texture_source: "osm_tiles" | "generated_fallback";
  warnings: string[];
}

export interface AreaWorldResponse {
  area_id: string;
  name: string;
  is_demo: boolean;
  disclaimer: string;
  center_lat: number;
  center_lng: number;
  bounds: [number, number, number, number];
  texture_url: string;
  terrain: TerrainGridData;
  buildings: Building3D[];
  roads: Road3D[];
  pois: POI3D[];
  provenance: DataProvenance;
}

export interface SearchResultItem {
  display_name: string;
  lat: number;
  lng: number;
  boundingbox?: number[] | null;
}

export interface SearchResponse {
  query: string;
  results: SearchResultItem[];
  source: string;
  note: string;
}

export interface LayerVisibility {
  waterOverlay: boolean;
  osmTexture: boolean;
  buildings3D: boolean;
  roads: boolean;
  pois: boolean;
  wireframe: boolean;
}

export interface InspectedObject {
  kind: "building" | "road" | "poi";
  name: string;
  subtitle: string;
  elevation_m?: number;
  details: string;
  source: string;
}

export interface CachedAreaItem {
  area_id: string;
  name: string;
  lat: number;
  lng: number;
  buildings: number;
  roads: number;
  is_demo: boolean;
}

export type RainfallIntensity = "light" | "moderate" | "heavy" | "extreme";
export type DurationHours = 1 | 3 | 6 | 12;
export type SimulationMode = "demo" | "custom";
export type DrainageCondition = "good" | "normal" | "poor";
export type ImpactLevel = "minimal" | "low" | "moderate" | "high" | "very_high";

export interface SimulationRequest {
  area_id: string;
  rainfall_intensity: RainfallIntensity;
  duration_hours: DurationHours;
  simulation_mode: SimulationMode;
  drainage_condition: DrainageCondition;
}

export interface ScenarioMetadata {
  area_id: string;
  area_name: string;
  rainfall_intensity: RainfallIntensity;
  duration_hours: number;
  simulation_mode: SimulationMode;
  drainage_condition: DrainageCondition;
  is_illustrative: boolean;
}

export interface SimulationSummary {
  affected_roads_count: number;
  total_roads_count: number;
  high_impact_buildings_count: number;
  total_buildings_count: number;
  affected_facilities_count: number;
  total_facilities_count: number;
  overall_severity: string;
  peak_impact_score: number;
}

export interface FeatureImpact {
  id: string;
  name: string;
  feature_type: "road" | "building" | "facility";
  subtype: string;
  impact_score: number;
  impact_level: ImpactLevel;
  flagged: boolean;
  status_label: string;
  reason: string;
  focus_pos: [number, number];
  elevation_m: number;
}

export interface SimulationResponse {
  scenario: ScenarioMetadata;
  summary: SimulationSummary;
  water_scores: number[][];
  road_impacts: FeatureImpact[];
  building_impacts: FeatureImpact[];
  facility_impacts: FeatureImpact[];
  assumptions: string[];
}

export interface CompactAffectedFeature {
  name: string;
  feature_type: "road" | "building" | "facility";
  impact_score: number;
  impact_level: ImpactLevel;
  status_label: string;
  reason: string;
}

export interface ExplainRequest {
  scenario: ScenarioMetadata;
  summary: SimulationSummary;
  top_affected_features: CompactAffectedFeature[];
  assumptions: string[];
}

export interface PreparednessGuide {
  summary: string;
  key_observations: string[];
  preparedness_steps: string[];
  limitations: string[];
}

export interface ExplainResponse {
  source: "gemini" | "fallback";
  model: string | null;
  notice: string;
  guide: PreparednessGuide;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  source?: "gemini" | "fallback";
}

export interface AssistantChatRequest {
  question: string;
  area_name: string;
  elevation_range_m?: string;
  scenario?: ScenarioMetadata | null;
  summary?: SimulationSummary | null;
  top_affected_features: CompactAffectedFeature[];
  history: { role: "user" | "assistant"; content: string }[];
}

export interface AssistantChatResponse {
  source: "gemini" | "fallback";
  model: string | null;
  answer: string;
}