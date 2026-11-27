import { useState } from "react";
import {
  AlertCircle,
  ArrowUpDown,
  Building2,
  CheckCircle2,
  Hospital,
  Info,
  Loader2,
  Navigation,
  RefreshCw,
  RotateCcw,
  Route,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";

import {
  ExplainResponse,
  FeatureImpact,
  ImpactLevel,
  SimulationResponse,
} from "../types/civicpulse";

interface ResultsPanelProps {
  simulation: SimulationResponse;
  previousSimulation: SimulationResponse | null;
  explanation: ExplainResponse | null;
  explanationLoading: boolean;
  onRetryExplanation: () => void;
  selectedFeatureId: string | null;
  onSelectFeature: (feature: FeatureImpact) => void;
  onRunAgain: () => void;
  onResetMap: () => void;
  onClosePanel: () => void;
  onOpenAI: () => void;
}

const LEVEL_BADGE: Record<ImpactLevel, string> = {
  very_high: "bg-rose-500/20 text-rose-300 border-rose-500/40",
  high: "bg-amber-500/20 text-amber-300 border-amber-500/40",
  moderate: "bg-cyan-500/20 text-cyan-300 border-cyan-500/40",
  low: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  minimal: "bg-slate-700/50 text-slate-300 border-slate-600",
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
  explanation,
  explanationLoading,
  onRetryExplanation,
  selectedFeatureId,
  onSelectFeature,
  onRunAgain,
  onResetMap,
  onClosePanel,
  onOpenAI,
}: ResultsPanelProps) {
  const [activeTab, setActiveTab] = useState<"guide" | "roads" | "facilities" | "buildings">("guide");
  const { summary, scenario } = simulation;

  const listItems =
    activeTab === "roads"
      ? simulation.road_impacts
      : activeTab === "facilities"
      ? simulation.facility_impacts
      : simulation.building_impacts;

  return (
    <aside className="w-[26rem] max-w-[92vw] bg-slate-900/95 border-l border-slate-800 flex flex-col z-10 shrink-0 overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-slate-800 flex items-start justify-between gap-2">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-cyan-400 font-semibold">
            Simulation Results
          </div>
          <h2 className="text-sm font-semibold text-white capitalize mt-0.5">
            {scenario.rainfall_intensity} rainfall • {scenario.duration_hours}h
            {scenario.simulation_mode === "custom" ? ` • ${scenario.drainage_condition} drainage` : ""}
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Overall severity:{" "}
            <span className="text-amber-300 font-medium">{summary.overall_severity}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={onClosePanel}
          aria-label="Hide results panel"
          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
        >
          <X className="w-4 h-4"/>
        </button>
      </div>

      {previousSimulation && (
        <div className="px-4 py-2 bg-zinc-950 border-b border-zinc-800 flex items-center justify-between text-[11px]">
          <span className="text-zinc-400 flex items-center gap-1.5">
            <ArrowUpDown className="w-3 h-3 text-cyan-400"/>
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

      {/* Scenario Comparison Strip */}
      {previousSimulation && (
        <div className="px-4 py-2 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between text-[11px]">
          <span className="text-slate-400 flex items-center gap-1.5">
            <ArrowUpDown className="w-3 h-3 text-cyan-400"/>
            Comparing vs previous:{" "}
            <strong className="text-slate-200 capitalize">
              {previousSimulation.scenario.rainfall_intensity} ({previousSimulation.scenario.duration_hours}h)
            </strong>
          </span>
          <span className="text-slate-500">
            Peak {summary.peak_impact_score} vs {previousSimulation.summary.peak_impact_score}
          </span>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-3 gap-2 p-3.5 border-b border-slate-800 bg-slate-950/40">
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5">
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <Route className="w-3 h-3 text-amber-400"/>
            Roads
          </div>
          <div className="text-base font-bold text-white mt-1 flex items-baseline gap-1">
            {summary.affected_roads_count}
            <span className="text-[11px] font-normal text-slate-500">/{summary.total_roads_count}</span>
            {previousSimulation && (
              <DeltaBadge current="{summary.affected_roads_count}" previous="{previousSimulation.summary.affected_roads_count}"/>
            )}
          </div>
          <div className="text-[10px] text-slate-400 leading-tight">Potentially affected</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5">
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <Building2 className="w-3 h-3 text-rose-400"/>
            Buildings
          </div>
          <div className="text-base font-bold text-white mt-1 flex items-baseline gap-1">
            {summary.high_impact_buildings_count}
            <span className="text-[11px] font-normal text-slate-500">/{summary.total_buildings_count}</span>
            {previousSimulation && (
              <DeltaBadge current="{summary.high_impact_buildings_count}" previous="{previousSimulation.summary.high_impact_buildings_count}"/>
            )}
          </div>
          <div className="text-[10px] text-slate-400 leading-tight">High-impact zone</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5">
          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <Hospital className="w-3 h-3 text-cyan-400"/>
            Facilities
          </div>
          <div className="text-base font-bold text-white mt-1 flex items-baseline gap-1">
            {summary.affected_facilities_count}
            <span className="text-[11px] font-normal text-slate-500">/{summary.total_facilities_count}</span>
            {previousSimulation && (
              <DeltaBadge current="{summary.affected_facilities_count}" previous="{previousSimulation.summary.affected_facilities_count}"/>
            )}
          </div>
          <div className="text-[10px] text-slate-400 leading-tight">Potentially affected</div>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="grid grid-cols-4 border-b border-slate-800 text-[11px] font-medium">
        {(
          [
            ["guide", "Guide"],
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
                ? "border-cyan-400 text-cyan-300 bg-slate-800/40"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {activeTab === "guide" ? (
          <div className="space-y-3">
            {explanationLoading ? (
              <div className="p-5 rounded-lg bg-slate-950/70 border border-slate-800 flex items-center gap-3 text-xs text-slate-300">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-400 shrink-0"/>
                <span>Generating contextual explanation and preparedness guidance...</span>
              </div>
            ) : explanation ? (
              <>
                {/* Source Badge */}
                <div className="flex items-center justify-between gap-2 text-[11px] px-2.5 py-1.5 rounded-md bg-slate-950 border border-slate-800">
                  <span className="flex items-center gap-1.5 text-slate-300">
                    <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0"/>
                    {explanation.source === "gemini"
                      ? `Gemini Assistant (${explanation.model})`
                      : "Built-in Preparedness Guide (Offline Ready)"}
                  </span>
                  <button
                    type="button"
                    onClick={onRetryExplanation}
                    className="text-cyan-400 hover:text-cyan-300 underline shrink-0"
                  >
                    Refresh
                  </button>
                </div>

                {/* Plain-language Summary */}
                <div className="p-3 rounded-lg bg-slate-950/80 border border-slate-800 space-y-1.5">
                  <h3 className="text-xs font-semibold text-white">Scenario Overview</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {explanation.guide.summary}
                  </p>
                </div>

                {/* Key Observations */}
                <div className="p-3 rounded-lg bg-slate-950/80 border border-slate-800 space-y-2">
                  <h3 className="text-xs font-semibold text-cyan-300">Key Observations</h3>
                  <ul className="space-y-1.5 text-xs text-slate-300">
                    {explanation.guide.key_observations.map((obs, idx) => (
                      <li key={idx} className="flex items-start gap-2 leading-relaxed">
                        <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 mt-1.5 shrink-0" />
                        <span>{obs}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Practical Preparedness Steps */}
                <div className="p-3 rounded-lg bg-emerald-950/20 border border-emerald-500/30 space-y-2">
                  <h3 className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5"/>
                    Preparedness Guide
                  </h3>
                  <ul className="space-y-2 text-xs text-slate-200">
                    {explanation.guide.preparedness_steps.map((step, idx) => (
                      <li key={idx} className="flex items-start gap-2 leading-relaxed">
                        <span className="text-emerald-400 font-semibold shrink-0">{idx + 1}.</span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Limitations */}
                <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-1.5">
                  <h3 className="text-[11px] font-semibold text-amber-300 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5"/>
                    Important Limitations
                  </h3>
                  <ul className="list-disc pl-4 space-y-1 text-[11px] text-amber-200/90">
                    {explanation.guide.limitations.map((lim, idx) => (
                      <li key={idx}>{lim}</li>
                    ))}
                  </ul>
                </div>
              </>
            ) : (
              <div className="p-4 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-300 space-y-2">
                <p>Preparedness guidance could not be loaded.</p>
                <button
                  type="button"
                  onClick={onRetryExplanation}
                  className="px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium"
                >
                  Retry Guide
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-[11px] text-slate-400 px-0.5">
              Click any item to focus the 3D map and inspect its simulated risk.
            </p>

            {listItems.map((item) => {
              const isSelected = selectedFeatureId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectFeature(item)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors space-y-1.5 ${
                    isSelected
                      ? "bg-cyan-950/50 border-cyan-500"
                      : "bg-slate-950/60 border-slate-800 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-white leading-snug">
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

                  <div className="flex items-center gap-1 text-[11px] text-slate-300">
                    {item.flagged ? (
                      <AlertCircle className="w-3 h-3 text-amber-400 shrink-0"/>
                    ) : (
                      <Navigation className="w-3 h-3 text-slate-500 shrink-0"/>
                    )}
                    <span>{item.status_label}</span>
                  </div>

                  <p className="text-[11px] text-slate-400 leading-relaxed">{item.reason}</p>
                </button>
              );
            })}

            <div className="mt-3 p-3 rounded-lg bg-slate-950/70 border border-slate-800 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                <Info className="w-3.5 h-3.5 text-cyan-400"/>
                Simulation Assumptions
              </div>
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-400">
                {simulation.assumptions.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>

      <div className="p-3 border-t border-zinc-800 bg-zinc-950/80 space-y-2">
        <button
          type="button"
          onClick={onOpenAI}
          className="w-full py-2 px-3 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/50 text-cyan-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5"/>
          Explain with AI Assistant
        </button>
        <div className="flex gap-2">
          {/* existing Run again & Reset buttons */}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="p-3 border-t border-slate-800 bg-slate-950/60 flex gap-2">
        <button
          type="button"
          onClick={onRunAgain}
          className="flex-1 py-2 px-3 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5"/>
          Run again
        </button>
        <button
          type="button"
          onClick={onResetMap}
          className="flex-1 py-2 px-3 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5"
        >
          <RotateCcw className="w-3.5 h-3.5"/>
          Reset map
        </button>
      </div>
    </aside>
  );
}