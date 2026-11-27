import { AlertTriangle, Sparkles, Waves } from "lucide-react";

interface TopBarProps {
  areaName: string;
  isDemo: boolean;
  aiOpen: boolean;
  onToggleAI: () => void;
}

export function TopBar({ areaName, isDemo, aiOpen, onToggleAI }: TopBarProps) {
  return (
    <header className="h-14 bg-zinc-900 border-b border-zinc-800 px-4 flex items-center justify-between gap-4 z-20 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shrink-0">
          <Waves className="w-4 h-4"/>
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-semibold tracking-tight text-zinc-100">Nivara</h1>
            {isDemo && (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                Demo Mode
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-400 truncate">{areaName}</p>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <div className="hidden lg:flex items-center gap-2 text-xs text-zinc-300 bg-zinc-950 border border-zinc-800 px-3 py-1.5 rounded-md">
          <AlertTriangle className="w-3.5 h-3.5 text-cyan-400 shrink-0"/>
          <span>Educational simulation only. Not an official flood forecast or emergency navigation tool.</span>
        </div>

        <button
          type="button"
          onClick={onToggleAI}
          className={`px-3 py-1.5 rounded-md border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
            aiOpen
              ? "bg-cyan-500 border-cyan-400 text-zinc-950"
              : "bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-500/50 text-cyan-300"
          }`}
        >
          <Sparkles className="w-3.5 h-3.5"/>
          AI Assistant
        </button>
      </div>
    </header>
  );
}