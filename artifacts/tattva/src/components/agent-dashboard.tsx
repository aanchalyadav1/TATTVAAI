import { AgentStatus, AgentStatusStatus } from "@workspace/api-client-react/src/generated/api.schemas";
import { motion } from "framer-motion";
import { CheckCircle2, CircleDashed, Loader2, XCircle, AlertCircle } from "lucide-react";
import { Progress } from "./ui/progress";

interface AgentDashboardProps {
  agents: AgentStatus[];
  sessionProgress: number;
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

export function AgentDashboard({ agents, sessionProgress }: AgentDashboardProps) {
  // Sort agents according to expected order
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
          <AgentCard key={agent.agentId} agent={agent} index={i} />
        ))}
      </div>
    </div>
  );
}

function AgentCard({ agent, index }: { agent: AgentStatus; index: number }) {
  const isRunning = agent.status === "running";
  const isCompleted = agent.status === "completed";
  const isFailed = agent.status === "failed";
  const isSkipped = agent.status === "skipped";
  const isIdle = agent.status === "idle";

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.1 }}
      className={`relative p-5 rounded-2xl border bg-card/40 backdrop-blur-sm overflow-hidden group ${
        isRunning ? "border-primary/50 shadow-[0_0_30px_rgba(var(--primary),0.15)]" : "border-white/5"
      }`}
    >
      {isRunning && (
        <div className="absolute inset-0 bg-primary/5 animate-pulse" />
      )}
      
      <div className="relative z-10 flex flex-col h-full space-y-4">
        <div className="flex items-start justify-between">
          <div className="p-2 rounded-xl bg-white/5 border border-white/10">
            {isRunning ? (
              <Loader2 className="w-5 h-5 text-primary animate-spin" />
            ) : isCompleted ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-500" />
            ) : isFailed ? (
              <XCircle className="w-5 h-5 text-destructive" />
            ) : isSkipped ? (
              <AlertCircle className="w-5 h-5 text-muted-foreground" />
            ) : (
              <CircleDashed className="w-5 h-5 text-muted-foreground/50" />
            )}
          </div>
          <span className={`text-xs font-mono uppercase tracking-wider px-2 py-1 rounded-md ${
            isRunning ? "bg-primary/20 text-primary border border-primary/30" :
            isCompleted ? "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20" :
            isFailed ? "bg-destructive/10 text-destructive border border-destructive/20" :
            "bg-white/5 text-muted-foreground border border-white/10"
          }`}>
            {agent.status}
          </span>
        </div>

        <div className="space-y-1">
          <h3 className="font-semibold text-foreground tracking-tight">{agent.name}</h3>
          <p className="text-xs text-muted-foreground line-clamp-2 min-h-[32px]">
            {agent.output || (isRunning ? "Processing query data..." : "Waiting for dependencies...")}
          </p>
        </div>

        <div className="mt-auto pt-2">
          {isRunning && (
            <div className="flex items-center gap-3">
              <Progress value={agent.progress || 0} className="h-1" />
              <span className="text-xs text-primary font-mono">{Math.round(agent.progress || 0)}%</span>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
