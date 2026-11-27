import {
  AreaWorldResponse,
  SearchResponse,
  SimulationRequest,
  SimulationResponse,
  AssistantChatRequest,
  AssistantChatResponse,
  ExplainRequest,
  ExplainResponse,
} from "../types/civicpulse";

export async function fetchInitialArea(): Promise<AreaWorldResponse> {
  const res = await fetch("/api/demo-area");
  if (!res.ok) {
    throw new Error(`Failed to load initial 3D neighbourhood (${res.status})`);
  }
  return res.json();
}

export async function buildAreaWorld(params: {
  lat: number;
  lng: number;
  name: string;
  radius_m?: number;
  force_demo?: boolean;
}): Promise<AreaWorldResponse> {
  const res = await fetch("/api/area/build", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      lat: params.lat,
      lng: params.lng,
      name: params.name,
      radius_m: params.radius_m ?? 350,
      force_demo: params.force_demo ?? false,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Failed to construct 3D world (${res.status})`);
  }
  return res.json();
}

export async function searchLocations(query: string): Promise<SearchResponse> {
  const res = await fetch(`/api/search?query=${encodeURIComponent(query)}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Location search unavailable. Use Offline Demo Mode.");
  }
  return res.json();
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

export async function fetchCachedAreas(): Promise<CachedAreaItem[]> {
  const res = await fetch("/api/area/cached");
  if (!res.ok) return [];
  const data = await res.json();
  return data.areas || [];
}

export async function fetchCachedWorld(areaId: string): Promise<AreaWorldResponse> {
  const res = await fetch(`/api/area/${encodeURIComponent(areaId)}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Cached area not found (${res.status})`);
  }
  return res.json();
}

export async function runSimulation(payload: SimulationRequest): Promise<SimulationResponse> {
  const res = await fetch("/api/simulate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Simulation failed (${res.status})`);
  }
  return res.json();
}

export async function fetchExplanation(payload: ExplainRequest): Promise<ExplainResponse> {
  const res = await fetch("/api/explain", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Explanation request failed (${res.status})`);
  }
  return res.json();
}

export async function askAssistant(payload: AssistantChatRequest): Promise<AssistantChatResponse> {
  const res = await fetch("/api/assistant/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Assistant request failed (${res.status})`);
  }
  return res.json();
}