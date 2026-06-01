import { useListSessions, useDeleteSession } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { Link } from "wouter";
import { format } from "date-fns";
import { Trash2, ArrowRight, Activity, CheckCircle2, XCircle, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SessionStatus } from "@workspace/api-client-react/src/generated/api.schemas";
import { useQueryClient } from "@tanstack/react-query";
import { getListSessionsQueryKey } from "@workspace/api-client-react";

export default function SessionsPage() {
  const { data: sessions, isLoading } = useListSessions();
  const deleteSession = useDeleteSession();
  const queryClient = useQueryClient();

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    deleteSession.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListSessionsQueryKey() });
      }
    });
  };

  const getStatusIcon = (status: SessionStatus) => {
    switch(status) {
      case "completed": return <CheckCircle2 className="w-4 h-4 text-emerald-500" />;
      case "running": return <Activity className="w-4 h-4 text-primary animate-pulse" />;
      case "failed": return <XCircle className="w-4 h-4 text-destructive" />;
      default: return <Clock className="w-4 h-4 text-muted-foreground" />;
    }
  };

  return (
    <Layout>
      <div className="container mx-auto px-4 py-8 max-w-5xl">
        <h1 className="text-3xl font-bold tracking-tight mb-8">Mission History</h1>

        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-24 rounded-2xl bg-card/20 animate-pulse" />
            ))}
          </div>
        ) : !sessions?.length ? (
          <div className="text-center py-24 bg-card/20 rounded-3xl border border-white/5">
            <h3 className="text-xl font-medium mb-2">No history found</h3>
            <p className="text-muted-foreground mb-6">Deploy your first agent squadron to get started.</p>
            <Link href="/workspace" className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-8 text-sm font-medium text-primary-foreground">
              New Mission
            </Link>
          </div>
        ) : (
          <div className="grid gap-4">
            {sessions.map(session => (
              <Link key={session.id} href={session.status === "completed" ? `/results/${session.id}` : `/workspace?session=${session.id}`}>
                <Card className="group relative bg-card/40 hover:bg-card/60 border-white/5 hover:border-primary/30 transition-all cursor-pointer overflow-hidden p-6 flex items-center justify-between">
                  <div className="flex flex-col space-y-2 max-w-[70%]">
                    <div className="flex items-center gap-3">
                      <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/5 border border-white/10 text-xs font-mono uppercase">
                        {getStatusIcon(session.status)}
                        {session.status}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {format(new Date(session.createdAt), "MMM d, yyyy • HH:mm")}
                      </span>
                    </div>
                    <h3 className="text-lg font-medium leading-tight line-clamp-1 group-hover:text-primary transition-colors">
                      {session.query}
                    </h3>
                  </div>

                  <div className="flex items-center gap-4">
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      className="opacity-0 group-hover:opacity-100 hover:bg-destructive/20 hover:text-destructive transition-all"
                      onClick={(e) => handleDelete(session.id, e)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                    <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary group-hover:scale-110 group-hover:bg-primary group-hover:text-primary-foreground transition-all">
                      <ArrowRight className="w-5 h-5" />
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
