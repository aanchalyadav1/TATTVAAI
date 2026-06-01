import { useEffect, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { Layout } from "@/components/layout";
import { useCreateSession, useGetSession, useGetAgentStatuses, useResumeSession, getGetSessionQueryKey, getGetAgentStatusesQueryKey, getListSessionsQueryKey } from "@workspace/api-client-react";
import { AgentDashboard } from "@/components/agent-dashboard";
import { useSessionStream } from "@/hooks/use-session-stream";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, ArrowRight, Loader2, RefreshCw, AlertCircle } from "lucide-react";
import { AgentStatus } from "@workspace/api-client-react/src/generated/api.schemas";
import { useQueryClient } from "@tanstack/react-query";

export default function WorkspacePage() {
  const searchParams = new URLSearchParams(useSearch());
  const sessionId = searchParams.get("session");
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();

  const [query, setQuery] = useState("");
  const createSession = useCreateSession();
  const resumeSession = useResumeSession();

  // Poll session data
  const { data: session, refetch: refetchSession } = useGetSession(sessionId || "", {
    query: {
      enabled: !!sessionId,
      refetchInterval: (data) => (data?.state?.data?.status === "running" ? 2000 : false),
      queryKey: getGetSessionQueryKey(sessionId || "")
    }
  });

  // Get initial agent statuses
  const { data: initialAgents, refetch: refetchAgents } = useGetAgentStatuses(sessionId || "", {
    query: { enabled: !!sessionId, queryKey: getGetAgentStatusesQueryKey(sessionId || "") }
  });

  // Real-time stream — connect when running; also reconnect after resume
  const isRunning = session?.status === "running";
  const { agents: streamedAgents, session: streamedSession, isDone, sessionError, retryInfo } = useSessionStream(
    isRunning ? sessionId : null
  );

  // Invalidate queries when done so UI reflects final status
  useEffect(() => {
    if (isDone && sessionId) {
      queryClient.invalidateQueries({ queryKey: getGetSessionQueryKey(sessionId) });
      queryClient.invalidateQueries({ queryKey: getGetAgentStatusesQueryKey(sessionId) });
    }
  }, [isDone, sessionId, queryClient]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;

    createSession.mutate(
      { data: { query } },
      {
        onSuccess: (newSession) => {
          setLocation(`/workspace?session=${newSession.id}`);
          setQuery("");
        }
      }
    );
  };

  const handleResume = () => {
    if (!sessionId) return;
    resumeSession.mutate(
      { id: sessionId },
      {
        onSuccess: () => {
          refetchSession();
          refetchAgents();
        }
      }
    );
  };

  // Merge initial agents with streamed updates
  const mergedAgents: AgentStatus[] = (initialAgents || []).map(agent => {
    const streamUpdate = streamedAgents[agent.agentId];
    if (streamUpdate) {
      return {
        ...agent,
        status: streamUpdate.status,
        progress: streamUpdate.progress,
        errorMessage: streamUpdate.errorMessage ?? agent.errorMessage,
      };
    }
    return agent;
  });

  const displayProgress = streamedSession?.progress ?? session?.overallProgress ?? 0;
  const isCompleted = session?.status === "completed" || isDone;
  const isFailed = session?.status === "failed" && !isRunning;
  const displayError = sessionError ?? (isFailed ? session?.errorMessage : null);

  return (
    <Layout>
      <div className="flex-1 container mx-auto px-4 py-8 max-w-5xl flex flex-col">
        {!sessionId ? (
          <div className="flex-1 flex flex-col items-center justify-center">
            <h2 className="text-3xl font-bold mb-8 tracking-tight">Start a new research mission</h2>
            <form onSubmit={handleSearch} className="w-full max-w-2xl relative">
              <div className="relative flex items-center bg-card/50 backdrop-blur-xl border border-white/10 rounded-2xl shadow-xl p-2">
                <Search className="w-5 h-5 text-muted-foreground ml-4" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Enter topic..."
                  className="border-0 bg-transparent focus-visible:ring-0 px-4 h-12"
                  disabled={createSession.isPending}
                />
                <Button
                  type="submit"
                  className="rounded-xl px-6 h-10"
                  disabled={createSession.isPending || !query.trim()}
                >
                  {createSession.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Deploy Agents"}
                </Button>
              </div>
            </form>
          </div>
        ) : (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="bg-card/30 backdrop-blur-md border border-white/5 rounded-2xl p-6">
              <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-widest mb-2">Active Query</h2>
              <p className="text-xl font-medium">{session?.query || "Loading..."}</p>
              {session?.resumeCount != null && session.resumeCount > 0 && (
                <p className="text-xs text-muted-foreground mt-1">Resumed {session.resumeCount}× from checkpoint</p>
              )}
            </div>

            {/* Failure banner */}
            {isFailed && displayError && (
              <div className="flex items-start gap-3 bg-red-500/10 border border-red-500/20 rounded-2xl p-4">
                <AlertCircle className="w-5 h-5 text-red-400 mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-red-400 mb-1">Research failed</p>
                  <p className="text-sm text-red-400/70 break-words">{displayError}</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="shrink-0 border-red-500/30 text-red-400 hover:bg-red-500/10 hover:text-red-300"
                  onClick={handleResume}
                  disabled={resumeSession.isPending}
                >
                  {resumeSession.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <RefreshCw className="w-4 h-4 mr-1.5" />
                      Resume Research
                    </>
                  )}
                </Button>
              </div>
            )}

            {/* Failure banner without error message */}
            {isFailed && !displayError && (
              <div className="flex items-center justify-between gap-3 bg-red-500/10 border border-red-500/20 rounded-2xl p-4">
                <div className="flex items-center gap-3">
                  <AlertCircle className="w-5 h-5 text-red-400" />
                  <p className="text-sm font-medium text-red-400">Research failed — resume from last checkpoint</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="shrink-0 border-red-500/30 text-red-400 hover:bg-red-500/10 hover:text-red-300"
                  onClick={handleResume}
                  disabled={resumeSession.isPending}
                >
                  {resumeSession.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <RefreshCw className="w-4 h-4 mr-1.5" />
                      Resume Research
                    </>
                  )}
                </Button>
              </div>
            )}

            <AgentDashboard
              agents={mergedAgents}
              sessionProgress={displayProgress}
              retryInfo={retryInfo}
            />

            {isCompleted && (
              <div className="flex justify-center mt-12 animate-in fade-in slide-in-from-bottom-8 delay-500">
                <Button
                  size="lg"
                  className="rounded-full px-8 h-14 bg-primary text-primary-foreground text-lg shadow-[0_0_30px_rgba(var(--primary),0.3)] hover:scale-105 transition-transform"
                  onClick={() => setLocation(`/results/${sessionId}`)}
                >
                  View Research Results <ArrowRight className="ml-2 w-5 h-5" />
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}
