import { AgentStatus, AgentStatusStatus } from "@workspace/api-client-react/src/generated/api.schemas";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, CircleDashed, Loader2, XCircle, AlertCircle, RefreshCw } from "lucide-react";
import { Progress } from "./ui/progress";
import { type RetryInfo } from "@/hooks/use-session-stream";

interface AgentDashboardProps {
  agents: AgentStatus[];
  sessionProgress: number;
  retryInfo?: RetryInfo | null;
}

const AGENT_ORDER = [
  "research",
  "fact_checker",
  "citation",
  "summarizer",
  "presentation",
  "mindmap",
  "report"
];

export function AgentDashboard({ agents, sessionProgress, retryInfo }: AgentDashboardProps) {
  const sortedAgents = [...agents].sort((a, b) => {
    const idxA = AGENT_ORDER.indexOf(a.agentId) !== -1 ? AGENT_ORDER.indexOf(a.agentId) : 99;
    const idxB = AGENT_ORDER.indexOf(b.agentId) !== -1 ? AGENT_ORDER.indexOf(b.agentId) : 99;
    return idxA - idxB;
  });

  return (
    <div className="w-full max-w-5xl mx-auto space-y-8">
      <div className="flex flex-col space-y-2">
        <div className="flex items-center justify-between text-sm font-medium">
          <span className="text-muted-foreground tracking-widest uppercase">Mission Progress</span>
          <span className="text-primary">{Math.round(sessionProgress)}%</span>
        </div>
        <div className="h-1.5 w-full bg-secondary/50 rounded-full overflow-hidden relative">
          <motion.div
            className="absolute top-0 left-0 h-full bg-primary"
            initial={{ width: 0 }}
            animate={{ width: `${sessionProgress}%` }}
            transition={{ ease: "easeOut" }}
          />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,transparent_0%,rgba(255,255,255,0.2)_50%,transparent_100%)] w-1/2 -translate-x-full animate-[shimmer_2s_infinite]" />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {sortedAgents.map((agent, i) => (
          <AgentCard
            key={agent.agentId}
            agent={agent}
            index={i}
            retryInfo={retryInfo != null && retryInfo.agentId === agent.agentId ? retryInfo : null}
          />
        ))}
      </div>
    </div>
  );
}

function statusBorderClass(status: AgentStatusStatus): string {
  switch (status) {
    case "running": return "border-violet-500/50 shadow-[0_0_30px_rgba(139,92,246,0.15)]";
    case "completed": return "border-emerald-500/20";
    case "failed": return "border-red-500/30 shadow-[0_0_20px_rgba(239,68,68,0.1)]";
    default: return "border-white/5";
  }
}

function statusBadgeClass(status: AgentStatusStatus): string {
  switch (status) {
    case "running": return "bg-violet-500/20 text-violet-300 border border-violet-500/30";
    case "completed": return "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20";
    case "failed": return "bg-red-500/10 text-red-400 border border-red-500/20";
    case "skipped": return "bg-white/5 text-muted-foreground border border-white/10";
    default: return "bg-white/5 text-muted-foreground/60 border border-white/5";
  }
}

function AgentCard({ agent, index, retryInfo }: { agent: AgentStatus; index: number; retryInfo: RetryInfo | null }) {
  const isRunning = agent.status === "running";
  const isCompleted = agent.status === "completed";
  const isFailed = agent.status === "failed";
  const isSkipped = agent.status === "skipped";

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.08 }}
      className={`relative p-5 rounded-2xl border bg-card/40 backdrop-blur-sm overflow-hidden ${statusBorderClass(agent.status)}`}
    >
      {isRunning && (
        <div className="absolute inset-0 bg-violet-500/5 animate-pulse" />
      )}
      {isFailed && (
        <div className="absolute inset-0 bg-red-500/5" />
      )}

      <div className="relative z-10 flex flex-col h-full space-y-4">
        <div className="flex items-start justify-between">
          <div className={`p-2 rounded-xl border ${
            isCompleted ? "bg-emerald-500/10 border-emerald-500/20" :
            isRunning ? "bg-violet-500/10 border-violet-500/20" :
            isFailed ? "bg-red-500/10 border-red-500/20" :
            "bg-white/5 border-white/10"
          }`}>
            {isRunning ? (
              <Loader2 className="w-5 h-5 text-violet-400 animate-spin" />
            ) : isCompleted ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            ) : isFailed ? (
              <XCircle className="w-5 h-5 text-red-400" />
            ) : isSkipped ? (
              <AlertCircle className="w-5 h-5 text-muted-foreground" />
            ) : (
              <CircleDashed className="w-5 h-5 text-muted-foreground/40" />
            )}
          </div>
          <span className={`text-xs font-mono uppercase tracking-wider px-2 py-1 rounded-md ${statusBadgeClass(agent.status)}`}>
            {agent.status}
          </span>
        </div>

        <div className="space-y-1.5">
          <h3 className="font-semibold text-foreground tracking-tight">{agent.name}</h3>

          {/* Failure reason */}
          {isFailed && agent.errorMessage && (
            <p className="text-xs text-red-400/80 leading-relaxed line-clamp-3">
              {agent.errorMessage}
            </p>
          )}

          {/* Retry indicator */}
          <AnimatePresence>
            {retryInfo && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="flex items-center gap-1.5 text-xs text-amber-400/80 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2 py-1.5"
              >
                <RefreshCw className="w-3 h-3 shrink-0 animate-spin" />
                <span>Attempt {retryInfo.attempt}/{retryInfo.maxRetries} — retrying…</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Idle/running placeholder */}
          {!isFailed && !retryInfo && (
            <p className="text-xs text-muted-foreground line-clamp-2 min-h-[32px]">
              {isRunning
                ? "Processing query data..."
                : isCompleted
                ? "Complete"
                : "Waiting for dependencies..."}
            </p>
          )}
        </div>

        <div className="mt-auto pt-2">
          {isRunning && (
            <div className="flex items-center gap-3">
              <Progress value={agent.progress || 0} className="h-1" />
              <span className="text-xs text-violet-400 font-mono">{Math.round(agent.progress || 0)}%</span>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
