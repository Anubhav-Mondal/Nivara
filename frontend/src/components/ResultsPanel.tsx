import { useState } from "react";
import {
  AlertCircle,
  ArrowUpDown,
  Building2,
  Hospital,
  Info,
  Navigation,
  RefreshCw,
  RotateCcw,
  Route,
  Sparkles,
  X,
} from "lucide-react";
import { FeatureImpact, ImpactLevel, SimulationResponse } from "../types/civicpulse";

interface ResultsPanelProps {
  simulation: SimulationResponse;
  previousSimulation: SimulationResponse | null;
  selectedFeatureId: string | null;
  onSelectFeature: (feature: FeatureImpact) => void;
  onRunAgain: () => void;
  onResetMap: () => void;
  onOpenAI: () => void;
  onClosePanel: () => void;
}

const LEVEL_BADGE: Record<ImpactLevel, string> = {
  very_high: "bg-rose-500/20 text-rose-300 border-rose-500/40",
  high: "bg-amber-500/20 text-amber-300 border-amber-500/40",
  moderate: "bg-cyan-500/20 text-cyan-300 border-cyan-500/40",
  low: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  minimal: "bg-zinc-800 text-zinc-400 border-zinc-700",
};

const LEVEL_LABEL: Record<ImpactLevel, string> = {
  very_high: "Very High",
  high: "High",
  moderate: "Moderate",
  low: "Low",
  minimal: "Minimal",
};

function DeltaBadge({ current, previous }: { current: number; previous: number }) {
  const diff = current - previous;
  if (diff === 0) return null;
  return (
    <span className={`text-[10px] font-medium ml-1 ${diff > 0 ? "text-rose-400" : "text-emerald-400"}`}>
      {diff > 0 ? `+${diff}` : diff}
    </span>
  );
}

export function ResultsPanel({
  simulation,
  previousSimulation,
  selectedFeatureId,
  onSelectFeature,
  onRunAgain,
  onResetMap,
  onOpenAI,
  onClosePanel,
}: ResultsPanelProps) {
  const [activeTab, setActiveTab] = useState<"roads" | "facilities" | "buildings">("roads");
  const { summary, scenario } = simulation;

  const listItems =
    activeTab === "roads"
      ? simulation.road_impacts.slice(0, 40)
      : activeTab === "facilities"
      ? simulation.facility_impacts
      : simulation.building_impacts.slice(0, 40);

  return (
    <aside className="w-96 max-w-[90vw] bg-zinc-900 border-l border-zinc-800 flex flex-col z-10 shrink-0 overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-zinc-800 flex items-start justify-between gap-2">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-cyan-400 font-semibold">
            Simulation Impact
          </div>
          <h2 className="text-sm font-semibold text-zinc-100 capitalize mt-0.5">
            {scenario.rainfall_intensity} rainfall • {scenario.duration_hours}h
          </h2>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            Severity: <span className="text-cyan-300 font-medium">{summary.overall_severity}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={onClosePanel}
          aria-label="Hide results panel"
          className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scenario Comparison Strip */}
      {previousSimulation && (
        <div className="px-4 py-2 bg-zinc-950 border-b border-zinc-800 flex items-center justify-between text-[11px]">
          <span className="text-zinc-400 flex items-center gap-1.5">
            <ArrowUpDown className="w-3 h-3 text-cyan-400" />
            vs previous{" "}
            <strong className="text-zinc-200 capitalize">
              {previousSimulation.scenario.rainfall_intensity} ({previousSimulation.scenario.duration_hours}h)
            </strong>
          </span>
          <span className="text-zinc-500">
            Peak {summary.peak_impact_score} vs {previousSimulation.summary.peak_impact_score}
          </span>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-3 gap-2 p-3.5 border-b border-zinc-800 bg-zinc-950/60">
        <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-2.5">
          <div className="flex items-center gap-1 text-[10px] text-zinc-400">
            <Route className="w-3 h-3 text-amber-400" />
            Roads
          </div>
          <div className="text-lg font-bold text-zinc-100 mt-1 flex items-baseline">
            {summary.affected_roads_count}
            <span className="text-xs font-normal text-zinc-500">/{summary.total_roads_count}</span>
            {previousSimulation && (
              <DeltaBadge
                current={summary.affected_roads_count}
                previous={previousSimulation.summary.affected_roads_count}
              />
            )}
          </div>
          <div className="text-[10px] text-zinc-400 leading-tight">Potentially affected</div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-2.5">
          <div className="flex items-center gap-1 text-[10px] text-zinc-400">
            <Building2 className="w-3 h-3 text-rose-400" />
            Buildings
          </div>
          <div className="text-lg font-bold text-zinc-100 mt-1 flex items-baseline">
            {summary.high_impact_buildings_count}
            <span className="text-xs font-normal text-zinc-500">/{summary.total_buildings_count}</span>
            {previousSimulation && (
              <DeltaBadge
                current={summary.high_impact_buildings_count}
                previous={previousSimulation.summary.high_impact_buildings_count}
              />
            )}
          </div>
          <div className="text-[10px] text-zinc-400 leading-tight">High-impact zone</div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-2.5">
          <div className="flex items-center gap-1 text-[10px] text-zinc-400">
            <Hospital className="w-3 h-3 text-cyan-400" />
            Facilities
          </div>
          <div className="text-lg font-bold text-zinc-100 mt-1 flex items-baseline">
            {summary.affected_facilities_count}
            <span className="text-xs font-normal text-zinc-500">/{summary.total_facilities_count}</span>
            {previousSimulation && (
              <DeltaBadge
                current={summary.affected_facilities_count}
                previous={previousSimulation.summary.affected_facilities_count}
              />
            )}
          </div>
          <div className="text-[10px] text-zinc-400 leading-tight">Potentially affected</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-zinc-800 text-xs font-medium">
        {(
          [
            ["roads", "Roads"],
            ["facilities", "Facilities"],
            ["buildings", "Buildings"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`py-2.5 border-b-2 transition-colors ${
              activeTab === key
                ? "border-cyan-400 text-cyan-300 bg-zinc-800/50"
                : "border-transparent text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Impact List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        <p className="text-[11px] text-zinc-400 px-1">
          Click any item to glide the 3D camera to that exact feature.
        </p>

        {listItems.length === 0 ? (
          <div className="p-4 text-xs text-zinc-400 bg-zinc-950 border border-zinc-800 rounded-lg">
            No {activeTab} recorded in OpenStreetMap for this 700m × 700m tile.
          </div>
        ) : (
          listItems.map((item) => {
            const isSelected = selectedFeatureId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectFeature(item)}
                className={`w-full text-left p-3 rounded-lg border transition-colors space-y-1.5 ${
                  isSelected
                    ? "bg-cyan-950/40 border-cyan-500"
                    : "bg-zinc-950/70 border-zinc-800 hover:border-zinc-700"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-100 leading-snug">
                    {item.name}
                  </span>
                  <span
                    className={`text-[10px] font-medium px-1.5 py-0.5 rounded border shrink-0 ${
                      LEVEL_BADGE[item.impact_level]
                    }`}
                  >
                    {LEVEL_LABEL[item.impact_level]} ({item.impact_score})
                  </span>
                </div>

                <div className="flex items-center gap-1 text-[11px] text-zinc-300">
                  {item.flagged ? (
                    <AlertCircle className="w-3 h-3 text-amber-400 shrink-0" />
                  ) : (
                    <Navigation className="w-3 h-3 text-zinc-500 shrink-0" />
                  )}
                  <span>{item.status_label}</span>
                </div>

                <p className="text-[11px] text-zinc-400 leading-relaxed">{item.reason}</p>
              </button>
            );
          })
        )}

        <div className="mt-4 p-3 rounded-lg bg-zinc-950 border border-zinc-800 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-300">
            <Info className="w-3.5 h-3.5 text-cyan-400" />
            Simulation Assumptions
          </div>
          <ul className="list-disc pl-4 space-y-1 text-[11px] text-zinc-400">
            {simulation.assumptions.map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="p-3 border-t border-zinc-800 bg-zinc-950/80 space-y-2">
        <button
          type="button"
          onClick={onOpenAI}
          className="w-full py-2 px-3 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/50 text-cyan-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5" />
          Explain with AI Assistant
        </button>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onRunAgain}
            className="flex-1 py-2 px-3 rounded-md bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs font-medium flex items-center justify-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Run again
          </button>
          <button
            type="button"
            onClick={onResetMap}
            className="flex-1 py-2 px-3 rounded-md bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs font-medium flex items-center justify-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </div>
    </aside>
  );
}