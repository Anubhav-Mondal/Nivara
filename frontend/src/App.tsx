import { useCallback, useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import {
  askAssistant,
  buildAreaWorld,
  CachedAreaItem,
  fetchCachedAreas,
  fetchExplanation,
  fetchInitialArea,
  runSimulation,
  searchLocations,
} from "./api/client";
import { AIAssistantDrawer } from "./components/AIAssistantDrawer";
import { ControlPanel } from "./components/ControlPanel";
import { LandingScreen } from "./components/LandingScreen";
import { ResultsPanel } from "./components/ResultsPanel";
import { ThreeWorldCanvas } from "./components/ThreeWorldCanvas";
import { TopBar } from "./components/TopBar";
import {
  AreaWorldResponse,
  ChatMessage,
  CompactAffectedFeature,
  DrainageCondition,
  DurationHours,
  ExplainResponse,
  FeatureImpact,
  InspectedObject,
  LayerVisibility,
  RainfallIntensity,
  SearchResultItem,
  SimulationMode,
  SimulationResponse,
} from "./types/civicpulse";

function extractCompactFeatures(sim: SimulationResponse | null): CompactAffectedFeature[] {
  if (!sim) return [];
  return [
    ...sim.road_impacts.filter((r) => r.flagged).slice(0, 3),
    ...sim.facility_impacts.filter((f) => f.flagged).slice(0, 2),
    ...sim.building_impacts.filter((b) => b.flagged).slice(0, 2),
  ].map((f) => ({
    name: f.name,
    feature_type: f.feature_type,
    impact_score: f.impact_score,
    impact_level: f.impact_level,
    status_label: f.status_label,
    reason: f.reason,
  }));
}

export default function App() {
  const [showLanding, setShowLanding] = useState(true);
  const [world, setWorld] = useState<AreaWorldResponse | null>(null);
  const [cachedAreas, setCachedAreas] = useState<CachedAreaItem[]>([]);
  const [isBuildingWorld, setIsBuildingWorld] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Camera & inspection
  const [is3D, setIs3D] = useState(true);
  const [resetSignal, setResetSignal] = useState(0);
  const [elevationScale, setElevationScale] = useState(2.5);
  const [inspected, setInspected] = useState<InspectedObject | null>(null);

  // Search state
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);

  // Simulation state
  const [intensity, setIntensity] = useState<RainfallIntensity>("heavy");
  const [duration, setDuration] = useState<DurationHours>(3);
  const [mode, setMode] = useState<SimulationMode>("demo");
  const [drainage, setDrainage] = useState<DrainageCondition>("normal");
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulation, setSimulation] = useState<SimulationResponse | null>(null);
  const [previousSimulation, setPreviousSimulation] = useState<SimulationResponse | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [focusedImpact, setFocusedImpact] = useState<FeatureImpact | null>(null);

  // Step 3: Dedicated AI Assistant state
  const [aiOpen, setAiOpen] = useState(false);
  const [explanation, setExplanation] = useState<ExplainResponse | null>(null);
  const [explanationLoading, setExplanationLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);

  const [layers, setLayers] = useState<LayerVisibility>({
    waterOverlay: true,
    osmTexture: true,
    buildings3D: true,
    roads: true,
    pois: true,
    wireframe: false,
  });

  const refreshCacheList = useCallback(() => {
    fetchCachedAreas().then(setCachedAreas).catch(() => {});
  }, []);

  useEffect(() => {
    setIsBuildingWorld(true);
    refreshCacheList();
    fetchInitialArea()
      .then((data) => {
        setWorld(data);
        setErrorBanner(null);
        refreshCacheList();
      })
      .catch((err) => setErrorBanner(err.message))
      .finally(() => setIsBuildingWorld(false));
  }, [refreshCacheList]);

  const requestExplanation = useCallback(async (sim: SimulationResponse) => {
    setExplanationLoading(true);
    try {
      const res = await fetchExplanation({
        scenario: sim.scenario,
        summary: sim.summary,
        top_affected_features: extractCompactFeatures(sim),
        assumptions: sim.assumptions,
      });
      setExplanation(res);
    } catch {
      setExplanation({
        source: "fallback",
        model: null,
        notice: "Explanation service unavailable — showing built-in safety steps.",
        guide: {
          summary: `Simulated ${sim.scenario.rainfall_intensity} (${sim.scenario.duration_hours}h) rainfall resulted in ${sim.summary.overall_severity} severity.`,
          key_observations: [
            `${sim.summary.affected_roads_count}/${sim.summary.total_roads_count} roads flagged as potentially affected.`,
            `${sim.summary.high_impact_buildings_count}/${sim.summary.total_buildings_count} buildings in high-impact zones.`,
          ],
          preparedness_steps: [
            "Keep phones charged and emergency contacts accessible.",
            "Avoid walking or driving through moving or unknown-depth water.",
            "Protect essential medicines and documents above floor level.",
            "Follow official local weather and disaster-management advisories.",
          ],
          limitations: ["Educational simulation only — not an official forecast."],
        },
      });
    } finally {
      setExplanationLoading(false);
    }
  }, []);

  const clearSimulationState = () => {
    setSimulation(null);
    setPreviousSimulation(null);
    setExplanation(null);
    setShowResults(false);
    setFocusedImpact(null);
    setInspected(null);
  };

  const handleToggleLayer = (key: keyof LayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSearch = async (query: string) => {
    setSearchLoading(true);
    setSearchError(null);
    try {
      const res = await searchLocations(query);
      setSearchResults(res.results);
      if (res.results.length === 0) {
        setSearchError("No matching locations found. Try another search or use Offline Demo.");
      }
    } catch (err: any) {
      setSearchResults([]);
      setSearchError(err.message);
    } finally {
      setSearchLoading(false);
    }
  };

  const loadBuiltArea = async (params: {
    lat: number;
    lng: number;
    name: string;
    force_demo?: boolean;
  }) => {
    setSearchResults([]);
    setSearchError(null);
    clearSimulationState();
    setChatMessages([]);
    setIsBuildingWorld(true);
    setErrorBanner(null);
    try {
      const built = await buildAreaWorld({ ...params, radius_m: 350 });
      setWorld(built);
      setResetSignal((n) => n + 1);
      refreshCacheList();
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setIsBuildingWorld(false);
    }
  };

  const handleSelectSearchResult = (item: SearchResultItem) => {
    const shortName = item.display_name.split(",").slice(0, 2).join(", ");
    void loadBuiltArea({ lat: item.lat, lng: item.lng, name: shortName });
  };

  const handleSelectCachedArea = (item: CachedAreaItem) => {
    void loadBuiltArea({ lat: item.lat, lng: item.lng, name: item.name });
  };

  const handleLoadOfflineDemo = () => {
    void loadBuiltArea({
      lat: 22.7518,
      lng: 88.342,
      name: "Riverside Basin (Offline Demo)",
      force_demo: true,
    });
  };

  const handleSimulate = async () => {
    if (!world) return;
    setIsSimulating(true);
    setErrorBanner(null);
    setFocusedImpact(null);
    try {
      const result = await runSimulation({
        area_id: world.area_id,
        rainfall_intensity: intensity,
        duration_hours: duration,
        simulation_mode: mode,
        drainage_condition: drainage,
      });

      if (
        simulation &&
        simulation.scenario.area_id === result.scenario.area_id &&
        (simulation.scenario.rainfall_intensity !== result.scenario.rainfall_intensity ||
          simulation.scenario.duration_hours !== result.scenario.duration_hours ||
          simulation.scenario.drainage_condition !== result.scenario.drainage_condition)
      ) {
        setPreviousSimulation(simulation);
      }

      setSimulation(result);
      setShowResults(true);
      setLayers((prev) => ({ ...prev, waterOverlay: true }));
      void requestExplanation(result);
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setIsSimulating(false);
    }
  };

  const handleSendQuestion = async (question: string) => {
    const userMsg: ChatMessage = { role: "user", content: question };
    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    setChatLoading(true);

    try {
      const res = await askAssistant({
        question,
        area_name: world?.name || "Selected Neighbourhood",
        elevation_range_m: world
          ? `${world.terrain.min_elevation_m}m–${world.terrain.max_elevation_m}m`
          : undefined,
        scenario: simulation?.scenario ?? null,
        summary: simulation?.summary ?? null,
        top_affected_features: extractCompactFeatures(simulation),
        history: chatMessages.map((m) => ({ role: m.role, content: m.content })),
      });
      setChatMessages([
        ...nextHistory,
        { role: "assistant", content: res.answer, source: res.source },
      ]);
    } catch {
      setChatMessages([
        ...nextHistory,
        {
          role: "assistant",
          content:
            "Unable to reach the assistant backend. Remember: Nivara is an educational simulator—always follow official local weather and disaster-management advisories during heavy rainfall.",
          source: "fallback",
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const handleInspect = useCallback((obj: InspectedObject | null) => {
    setInspected(obj);
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col bg-zinc-950 text-zinc-100">
      {showLanding && <LandingScreen onStart={() => setShowLanding(false)} />}

      <TopBar
        areaName={world?.name ?? "Constructing 3D neighbourhood..."}
        isDemo={world?.is_demo ?? false}
        aiOpen={aiOpen}
        onToggleAI={() => setAiOpen((v) => !v)}
      />

      {errorBanner && (
        <div className="bg-rose-950 border-b border-rose-800 px-4 py-2 text-xs text-rose-200 flex items-center justify-between">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-rose-300 hover:text-white underline ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      <main className="flex-1 flex min-h-0 relative">
        <ControlPanel
          world={world}
          cachedAreas={cachedAreas}
          isBuildingWorld={isBuildingWorld}
          layers={layers}
          onToggleLayer={handleToggleLayer}
          is3D={is3D}
          onToggle3D={() => setIs3D((v) => !v)}
          elevationScale={elevationScale}
          onChangeElevationScale={setElevationScale}
          onSelectCachedArea={handleSelectCachedArea}
          onResetView={() => setResetSignal((n) => n + 1)}
          onLoadOfflineDemo={handleLoadOfflineDemo}
          onSearch={handleSearch}
          searchResults={searchResults}
          searchError={searchError}
          searchLoading={searchLoading}
          onSelectSearchResult={handleSelectSearchResult}
          intensity={intensity}
          onChangeIntensity={setIntensity}
          duration={duration}
          onChangeDuration={setDuration}
          mode={mode}
          onChangeMode={setMode}
          drainage={drainage}
          onChangeDrainage={setDrainage}
          onSimulate={handleSimulate}
          onResetSimulation={clearSimulationState}
          isSimulating={isSimulating}
          hasSimulation={Boolean(simulation)}
        />

        <div className="flex-1 relative h-full min-w-0">
          <ThreeWorldCanvas
            world={world}
            simulation={simulation}
            layers={layers}
            is3D={is3D}
            elevationScale={elevationScale}
            resetSignal={resetSignal}
            focusedImpact={focusedImpact}
            onInspect={handleInspect}
          />

          {isBuildingWorld && (
            <div className="absolute inset-0 z-20 bg-zinc-950/75 backdrop-blur-[2px] flex items-center justify-center">
              <div className="bg-zinc-900 border border-zinc-700 rounded-xl px-5 py-4 flex items-center gap-3 shadow-2xl">
                <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
                <div className="text-xs">
                  <div className="font-semibold text-zinc-100">Constructing 3D Neighbourhood...</div>
                  <div className="text-zinc-400">
                    Loading OpenStreetMap footprints, DEM elevation &amp; map texture
                  </div>
                </div>
              </div>
            </div>
          )}

          {inspected && (
            <div className="absolute top-4 right-4 z-20 w-72 bg-zinc-900/95 border border-cyan-500/40 rounded-lg p-3.5 shadow-2xl space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-400">
                    {inspected.subtitle}
                  </div>
                  <div className="text-xs font-semibold text-zinc-100 mt-0.5">{inspected.name}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setInspected(null)}
                  className="text-zinc-400 hover:text-zinc-100 p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-[11px] text-zinc-300 leading-relaxed">{inspected.details}</p>
              <div className="text-[10px] text-zinc-500 pt-1 border-t border-zinc-800">
                Source: {inspected.source}
              </div>
            </div>
          )}

          {simulation && !showResults && !aiOpen && (
            <button
              type="button"
              onClick={() => setShowResults(true)}
              className="absolute bottom-4 right-4 z-20 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-cyan-500/50 text-cyan-300 text-xs font-semibold shadow-xl"
            >
              Show Simulation Results
            </button>
          )}
        </div>

        {simulation && showResults && !aiOpen && (
          <ResultsPanel
            simulation={simulation}
            previousSimulation={previousSimulation}
            selectedFeatureId={focusedImpact?.id ?? null}
            onSelectFeature={setFocusedImpact}
            onRunAgain={handleSimulate}
            onResetMap={clearSimulationState}
            onOpenAI={() => setAiOpen(true)}
            onClosePanel={() => setShowResults(false)}
          />
        )}

        {aiOpen && (
          <AIAssistantDrawer
            world={world}
            simulation={simulation}
            explanation={explanation}
            explanationLoading={explanationLoading}
            onGenerateExplanation={() => {
              if (simulation) void requestExplanation(simulation);
            }}
            messages={chatMessages}
            chatLoading={chatLoading}
            onSendQuestion={handleSendQuestion}
            onClose={() => setAiOpen(false)}
          />
        )}
      </main>
    </div>
  );
}