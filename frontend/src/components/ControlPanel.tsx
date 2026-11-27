import { FormEvent, useState } from "react";
import {
  Box,
  CloudRain,
  Database,
  Eye,
  Loader2,
  MapPin,
  Mountain,
  Play,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { CachedAreaItem } from "../api/client";
import {
  AreaWorldResponse,
  DrainageCondition,
  DurationHours,
  LayerVisibility,
  RainfallIntensity,
  SearchResultItem,
  SimulationMode,
} from "../types/civicpulse";

interface ControlPanelProps {
  world: AreaWorldResponse | null;
  cachedAreas: CachedAreaItem[];
  onSelectCachedArea: (item: CachedAreaItem) => void;
  isBuildingWorld: boolean;
  layers: LayerVisibility;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  elevationScale: number;
  onChangeElevationScale: (val: number) => void;
  is3D: boolean;
  onToggle3D: () => void;
  onResetView: () => void;
  onLoadOfflineDemo: () => void;
  onSearch: (query: string) => Promise<void>;
  searchResults: SearchResultItem[];
  searchError: string | null;
  searchLoading: boolean;
  onSelectSearchResult: (item: SearchResultItem) => void;
  // Step 2: Rainfall Scenario Controls
  intensity: RainfallIntensity;
  onChangeIntensity: (v: RainfallIntensity) => void;
  duration: DurationHours;
  onChangeDuration: (v: DurationHours) => void;
  mode: SimulationMode;
  onChangeMode: (v: SimulationMode) => void;
  drainage: DrainageCondition;
  onChangeDrainage: (v: DrainageCondition) => void;
  onSimulate: () => void;
  onResetSimulation: () => void;
  isSimulating: boolean;
  hasSimulation: boolean;
}

const INTENSITY_OPTIONS: { value: RainfallIntensity; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "moderate", label: "Moderate" },
  { value: "heavy", label: "Heavy" },
  { value: "extreme", label: "Extreme" },
];

const DURATION_OPTIONS: DurationHours[] = [1, 3, 6, 12];

function getScenarioPreview(
  intensity: RainfallIntensity,
  duration: DurationHours,
  mode: SimulationMode,
  drainage: DrainageCondition
): string {
  const desc: Record<RainfallIntensity, string> = {
    light: "gentle rainfall with minimal surface accumulation",
    moderate: "steady rainfall collecting in lower terrain pockets",
    heavy: "sustained heavy rainfall pooling in low-lying corridors",
    extreme: "intense downpour stressing low-elevation streets and facilities",
  };
  const drainNote = mode === "custom" ? ` Custom drainage: ${drainage}.` : "";
  return `Illustrative scenario: ${desc[intensity]} over ${duration} hour${duration > 1 ? "s" : ""}.${drainNote}`;
}

export function ControlPanel({
  world,
  cachedAreas,
  onSelectCachedArea,
  isBuildingWorld,
  layers,
  onToggleLayer,
  elevationScale,
  onChangeElevationScale,
  is3D,
  onToggle3D,
  onResetView,
  onLoadOfflineDemo,
  onSearch,
  searchResults,
  searchError,
  searchLoading,
  onSelectSearchResult,
  intensity,
  onChangeIntensity,
  duration,
  onChangeDuration,
  mode,
  onChangeMode,
  drainage,
  onChangeDrainage,
  onSimulate,
  onResetSimulation,
  isSimulating,
  hasSimulation,
}: ControlPanelProps) {
  const [query, setQuery] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    await onSearch(query.trim());
  };

  return (
    <aside className="w-80 max-w-[86vw] bg-zinc-900 border-r border-zinc-800 p-4 flex flex-col gap-5 overflow-y-auto z-10 shrink-0">
      {/* 1. Rainfall Scenario Simulator */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
            <CloudRain className="w-3.5 h-3.5" />
            1. Rainfall Scenario
          </h2>
          <span className="text-[10px] text-zinc-500">Illustrative</span>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-950 rounded-md border border-zinc-800">
          {(["demo", "custom"] as SimulationMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onChangeMode(m)}
              className={`py-1.5 text-xs font-medium rounded transition-colors ${
                mode === m ? "bg-zinc-800 text-zinc-100" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {m === "demo" ? "Standard" : "Custom drainage"}
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-medium text-zinc-300">Rainfall Intensity</label>
          <div className="grid grid-cols-2 gap-1.5">
            {INTENSITY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeIntensity(opt.value)}
                className={`py-1.5 px-2 rounded-md border text-xs font-medium transition-colors ${
                  intensity === opt.value
                    ? "bg-cyan-500/20 border-cyan-500 text-cyan-200"
                    : "bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-medium text-zinc-300">Rain Duration</label>
          <div className="grid grid-cols-4 gap-1.5">
            {DURATION_OPTIONS.map((hr) => (
              <button
                key={hr}
                type="button"
                onClick={() => onChangeDuration(hr)}
                className={`py-1.5 rounded-md border text-xs font-medium transition-colors ${
                  duration === hr
                    ? "bg-cyan-500/20 border-cyan-500 text-cyan-200"
                    : "bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700"
                }`}
              >
                {hr}h
              </button>
            ))}
          </div>
        </div>

        {mode === "custom" && (
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-zinc-300">Surface Drainage</label>
            <div className="grid grid-cols-3 gap-1.5">
              {(["good", "normal", "poor"] as DrainageCondition[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onChangeDrainage(d)}
                  className={`py-1.5 rounded-md border text-xs capitalize transition-colors ${
                    drainage === d
                      ? "bg-amber-500/20 border-amber-500 text-amber-200"
                      : "bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700"
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
        )}

        <p className="text-[11px] text-zinc-400 bg-zinc-950 border border-zinc-800 rounded-md p-2.5 leading-relaxed">
          {getScenarioPreview(intensity, duration, mode, drainage)}
        </p>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={isSimulating || isBuildingWorld || !world}
            onClick={onSimulate}
            className="flex-1 py-2.5 px-3 rounded-md bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
          >
            {isSimulating ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Simulating...
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                Simulate rainfall
              </>
            )}
          </button>

          {hasSimulation && (
            <button
              type="button"
              onClick={onResetSimulation}
              title="Clear flood simulation"
              className="px-3 py-2.5 rounded-md bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs flex items-center justify-center"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </section>

      {/* 2. Search & Build 3D Neighbourhood */}
      <section className="space-y-2.5 border-t border-zinc-800 pt-4">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          2. Neighbourhood
        </h2>

        <form onSubmit={handleSubmit} className="flex gap-1.5">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search city or address..."
            aria-label="Search neighbourhood or address"
            className="flex-1 bg-zinc-950 border border-zinc-700 rounded-md px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-cyan-500"
          />
          <button
            type="submit"
            disabled={searchLoading || isBuildingWorld}
            className="px-2.5 py-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs flex items-center gap-1 disabled:opacity-50"
          >
            {searchLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
          </button>
        </form>

        {searchError && (
          <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded p-2">
            {searchError}
          </p>
        )}

        {searchResults.length > 0 && (
          <ul className="space-y-1 max-h-40 overflow-y-auto border border-zinc-700 rounded-md p-1 bg-zinc-950">
            {searchResults.map((item, idx) => (
              <li key={idx}>
                <button
                  type="button"
                  disabled={isBuildingWorld}
                  onClick={() => onSelectSearchResult(item)}
                  className="w-full text-left text-[11px] text-zinc-200 hover:bg-cyan-500/15 p-1.5 rounded flex items-start gap-1.5"
                >
                  <MapPin className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
                  <span className="line-clamp-2">{item.display_name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {cachedAreas.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-400">
              Instant Cached Areas (Stage Ready)
            </div>
            <div className="space-y-1">
              {cachedAreas.map((c) => (
                <button
                  key={c.area_id}
                  type="button"
                  disabled={isBuildingWorld}
                  onClick={() => onSelectCachedArea(c)}
                  className="w-full text-left px-2.5 py-1.5 rounded-md bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 hover:border-cyan-500/50 transition-colors flex items-center justify-between gap-2"
                >
                  <span className="text-[11px] text-zinc-200 truncate">{c.name}</span>
                  <span className="text-[10px] text-cyan-400 shrink-0">{c.buildings} bldgs</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          disabled={isBuildingWorld}
          onClick={onLoadOfflineDemo}
          className="w-full py-1.5 px-3 rounded-md bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-300 text-xs font-medium transition-colors"
        >
          Load Offline Demo Neighbourhood
        </button>
      </section>

      {/* 3. Loaded World Stats */}
      {world && (
        <section className="space-y-2 border-t border-zinc-800 pt-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-cyan-400" />
            Terrain &amp; Geometry
          </h2>
          <div className="text-[11px] bg-zinc-950 border border-zinc-800 rounded-md p-2.5 space-y-1 text-zinc-300">
            <div className="flex justify-between">
              <span className="text-zinc-500">Features:</span>
              <span>
                {world.buildings.length} bldgs • {world.roads.length} roads • {world.pois.length} POIs
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Elevation:</span>
              <span className={world.provenance.elevation_source === "open_meteo_dem" ? "text-cyan-400" : "text-amber-300"}>
                {world.terrain.min_elevation_m}m – {world.terrain.max_elevation_m}m (
                {world.provenance.elevation_source === "open_meteo_dem" ? "DEM" : "Synth"})
              </span>
            </div>
          </div>
        </section>
      )}

      {/* 4. Camera, Relief & Layers */}
      <section className="space-y-3 border-t border-zinc-800 pt-4">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggle3D}
            className={`py-1.5 px-2 rounded-md border text-xs font-medium flex items-center justify-center gap-1.5 ${
              is3D
                ? "bg-cyan-500/15 border-cyan-500/50 text-cyan-200"
                : "bg-zinc-800 border-zinc-700 text-zinc-300"
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            {is3D ? "3D Orbit" : "Top-Down"}
          </button>
          <button
            type="button"
            onClick={onResetView}
            className="py-1.5 px-2 rounded-md bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs font-medium flex items-center justify-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset View
          </button>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-zinc-300">
            <span className="flex items-center gap-1">
              <Mountain className="w-3.5 h-3.5 text-cyan-400" />
              Terrain Relief Scale
            </span>
            <span className="font-mono text-cyan-300">{elevationScale.toFixed(1)}×</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={6.0}
            step={0.5}
            value={elevationScale}
            onChange={(e) => onChangeElevationScale(parseFloat(e.target.value))}
            className="w-full accent-cyan-500"
          />
        </div>

        <div className="space-y-1 text-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5 pb-1">
            <Eye className="w-3.5 h-3.5" />
            3D Layers
          </div>
          {(
            [
              ["waterOverlay", "3D Flood Water Overlay"],
              ["osmTexture", "OSM Map Texture"],
              ["buildings3D", "Extruded 3D Buildings"],
              ["roads", "3D Road Network"],
              ["pois", "Hospitals, Schools & Shelters"],
              ["wireframe", "Elevation Grid Wireframe"],
            ] as [keyof LayerVisibility, string][]
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center justify-between py-1 px-2 rounded hover:bg-zinc-800/70 cursor-pointer"
            >
              <span className="text-zinc-300">{label}</span>
              <input
                type="checkbox"
                checked={layers[key]}
                onChange={() => onToggleLayer(key)}
                className="accent-cyan-500 w-3.5 h-3.5"
              />
            </label>
          ))}
        </div>
      </section>

      {/* 5. Flood Impact Legend */}
      <section className="space-y-2 border-t border-zinc-800 pt-4 mt-auto">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Simulated Water Impact
        </h2>
        <div className="grid grid-cols-2 gap-1.5 text-[11px] text-zinc-300">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-sky-400/70 border border-sky-400 inline-block" /> Low
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-cyan-400/80 border border-cyan-300 inline-block" /> Moderate
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-amber-500/85 border border-amber-400 inline-block" /> High
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-rose-600/85 border border-rose-400 inline-block" /> Very High
          </div>
        </div>
      </section>
    </aside>
  );
}