import { FormEvent, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import {
  AreaWorldResponse,
  ChatMessage,
  ExplainResponse,
  SimulationResponse,
} from "../types/civicpulse";

interface AIAssistantDrawerProps {
  world: AreaWorldResponse | null;
  simulation: SimulationResponse | null;
  explanation: ExplainResponse | null;
  explanationLoading: boolean;
  onGenerateExplanation: () => void;
  messages: ChatMessage[];
  chatLoading: boolean;
  onSendQuestion: (question: string) => Promise<void>;
  onClose: () => void;
}

const QUICK_QUESTIONS = [
  "Why is water pooling in these specific areas?",
  "Which roads and facilities are most affected?",
  "What should residents prepare before heavy rain?",
];

export function AIAssistantDrawer({
  world,
  simulation,
  explanation,
  explanationLoading,
  onGenerateExplanation,
  messages,
  chatLoading,
  onSendQuestion,
  onClose,
}: AIAssistantDrawerProps) {
  const [input, setInput] = useState("");
  const [activeTab, setActiveTab] = useState<"briefing" | "chat">("briefing");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || chatLoading) return;
    setInput("");
    setActiveTab("chat");
    await onSendQuestion(trimmed);
  };

  const handleQuickAsk = async (q: string) => {
    if (chatLoading) return;
    setActiveTab("chat");
    await onSendQuestion(q);
  };

  return (
    <aside className="w-[26rem] max-w-[92vw] bg-zinc-900 border-l border-zinc-800 flex flex-col z-30 shrink-0 overflow-hidden shadow-2xl">
      {/* Header */}
      <div className="p-4 border-b border-zinc-800 flex items-center justify-between gap-2 bg-zinc-950/60">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-md bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
            <Sparkles className="w-4 h-4"/>
          </div>
          <div>
            <h2 className="text-xs font-semibold text-zinc-100">Nivara AI Assistant</h2>
            <p className="text-[10px] text-zinc-400 truncate max-w-[240px]">
              {world?.name || "No neighbourhood loaded"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI Assistant"
          className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100"
        >
          <X className="w-4 h-4"/>
        </button>
      </div>

      {/* Mode Tabs */}
      <div className="grid grid-cols-2 border-b border-zinc-800 text-xs font-medium">
        <button
          type="button"
          onClick={() => setActiveTab("briefing")}
          className={`py-2.5 border-b-2 flex items-center justify-center gap-1.5 transition-colors ${
            activeTab === "briefing"
              ? "border-cyan-400 text-cyan-300 bg-zinc-800/40"
              : "border-transparent text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5"/>
          Preparedness Guide
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("chat")}
          className={`py-2.5 border-b-2 flex items-center justify-center gap-1.5 transition-colors ${
            activeTab === "chat"
              ? "border-cyan-400 text-cyan-300 bg-zinc-800/40"
              : "border-transparent text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5"/>
          Ask AI ({messages.length})
        </button>
      </div>

      {/* Content */}
      {activeTab === "briefing" ? (
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {!simulation ? (
            <div className="p-4 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 space-y-2">
              <p className="font-medium text-zinc-100">Run a rainfall simulation first</p>
              <p className="text-zinc-400 leading-relaxed">
                Select a rainfall intensity and duration in the left panel and click{" "}
                <strong className="text-cyan-300">Simulate rainfall</strong>. The AI Assistant will
                explain the simulated impact and generate tailored preparedness steps.
              </p>
            </div>
          ) : explanationLoading ? (
            <div className="p-5 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center gap-3 text-xs text-zinc-300">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-400 shrink-0"/>
              <span>Analyzing simulation results &amp; preparing guidance...</span>
            </div>
          ) : explanation ? (
            <>
              <div className="flex items-center justify-between gap-2 text-[11px] px-2.5 py-1.5 rounded-md bg-zinc-950 border border-zinc-800">
                <span className="text-zinc-300 truncate">
                  {explanation.source === "gemini"
                    ? `Gemini (${explanation.model})`
                    : "Built-in Offline Guide"}
                </span>
                <button
                  type="button"
                  onClick={onGenerateExplanation}
                  className="text-cyan-400 hover:text-cyan-300 flex items-center gap-1 shrink-0"
                >
                  <RefreshCw className="w-3 h-3"/>
                  Refresh
                </button>
              </div>

              <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 space-y-1.5">
                <h3 className="text-xs font-semibold text-zinc-100">Scenario Overview</h3>
                <p className="text-xs text-zinc-300 leading-relaxed">{explanation.guide.summary}</p>
              </div>

              <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2">
                <h3 className="text-xs font-semibold text-cyan-300">Key Observations</h3>
                <ul className="space-y-1.5 text-xs text-zinc-300">
                  {explanation.guide.key_observations.map((obs, idx) => (
                    <li key={idx} className="flex items-start gap-2 leading-relaxed">
                      <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 mt-1.5 shrink-0" />
                      <span>{obs}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-3 rounded-lg bg-emerald-950/20 border border-emerald-500/30 space-y-2">
                <h3 className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5"/>
                  Practical Preparedness Steps
                </h3>
                <ul className="space-y-2 text-xs text-zinc-200">
                  {explanation.guide.preparedness_steps.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2 leading-relaxed">
                      <span className="text-emerald-400 font-semibold shrink-0">{idx + 1}.</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-1.5">
                <h3 className="text-[11px] font-semibold text-amber-300 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5"/>
                  Limitations
                </h3>
                <ul className="list-disc pl-4 space-y-1 text-[11px] text-amber-200/90">
                  {explanation.guide.limitations.map((lim, idx) => (
                    <li key={idx}>{lim}</li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={onGenerateExplanation}
              className="w-full py-2.5 px-3 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5"/>
              Explain Simulation with Gemini
            </button>
          )}
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {messages.length === 0 && (
              <div className="space-y-2">
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Ask anything about the loaded 3D terrain, affected roads, or flood preparedness:
                </p>
                <div className="space-y-1.5">
                  {QUICK_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleQuickAsk(q)}
                      className="w-full text-left text-[11px] text-cyan-200 bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 hover:border-cyan-500/50 rounded-md px-3 py-2 transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg, i) => (
              <div
                key={i}
                className={`p-3 rounded-lg text-xs leading-relaxed ${
                  msg.role === "user"
                    ? "bg-cyan-600/20 border border-cyan-500/40 text-zinc-100 ml-6"
                    : "bg-zinc-950 border border-zinc-800 text-zinc-200 mr-4"
                }`}
              >
                <div className="text-[10px] font-semibold uppercase tracking-wider mb-1 text-zinc-400">
                  {msg.role === "user"
                    ? "You"
                    : msg.source === "gemini"
                    ? "Nivara AI (Gemini)"
                    : "Nivara AI (Offline Fallback)"}
                </div>
                <div className="whitespace-pre-wrap">{msg.content}</div>
              </div>
            ))}

            {chatLoading && (
              <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-400 flex items-center gap-2 mr-4">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400"/>
                Thinking...
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="p-3 border-t border-zinc-800 bg-zinc-950/80 flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about roads, terrain, or safety..."
              className="flex-1 bg-zinc-900 border border-zinc-700 rounded-md px-2.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-cyan-500"
            />
            <button
              type="submit"
              disabled={chatLoading || !input.trim()}
              className="px-3 py-2 rounded-md bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs flex items-center justify-center"
            >
              <Send className="w-3.5 h-3.5"/>
            </button>
          </form>
        </div>
      )}
    </aside>
  );
}