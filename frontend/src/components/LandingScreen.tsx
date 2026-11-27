import { AlertTriangle, ArrowRight, Compass, Layers, ShieldCheck } from "lucide-react";

interface LandingScreenProps {
  onStart: () => void;
}

export function LandingScreen({ onStart }: LandingScreenProps) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="max-w-xl w-full bg-slate-900 border border-slate-800 rounded-xl p-6 md:p-8 shadow-2xl space-y-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-1 rounded-full">
            <Compass className="w-3.5 h-3.5" />
            Interactive Neighbourhood Impact Simulator
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-white">Nivara</h1>
          <p className="text-base text-cyan-200 font-medium">
            Explore your neighbourhood. Prepare for what comes next.
          </p>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">
          Visualise how heavy rainfall could affect streets, buildings, and local facilities in a
          3D neighbourhood map, and review practical flood-preparedness steps.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-300">
          <div className="bg-slate-800/60 border border-slate-700/70 rounded-lg p-3 flex items-start gap-2.5">
            <Layers className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
            <span>3D-extruded demo neighbourhood that works offline out of the box.</span>
          </div>
          <div className="bg-slate-800/60 border border-slate-700/70 rounded-lg p-3 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
            <span>Deterministic impact simulation with transparent assumptions.</span>
          </div>
        </div>

        <div className="flex items-start gap-2.5 text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            <strong>Educational simulation only.</strong> Not an official flood forecast or
            emergency navigation tool.
          </span>
        </div>

        <button
          type="button"
          onClick={onStart}
          className="w-full py-3 px-4 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors focus:outline-none focus:ring-2 focus:ring-cyan-400"
        >
          Explore a neighbourhood
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}