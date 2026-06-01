import { useState } from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { useGetStats, useCreateSession } from "@workspace/api-client-react";
import { Search, BrainCircuit, FileText, Presentation, Activity } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Layout } from "@/components/layout";

export default function LandingPage() {
  const [, setLocation] = useLocation();
  const [query, setQuery] = useState("");

  const { data: stats } = useGetStats();
  const createSession = useCreateSession();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;

    createSession.mutate(
      { data: { query } },
      {
        onSuccess: (session) => {
          setLocation(`/workspace?session=${session.id}`);
        },
      }
    );
  };

  return (
    <Layout>
      {/* Gradient background — light only */}
      <div className="pointer-events-none fixed inset-0 -z-10 dark:hidden bg-gradient-to-br from-violet-50 via-white to-purple-50" />

      <div className="flex-1 flex flex-col items-center justify-center p-6 mt-16 max-w-5xl mx-auto w-full">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center space-y-6 w-full"
        >
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary ring-1 ring-primary/20 text-sm font-medium">
            <Activity className="w-4 h-4" />
            <span>Tattva Research Intelligence</span>
          </div>

          <h1 className="text-5xl md:text-6xl lg:text-7xl font-extrabold tracking-tighter leading-tight">
            {/* "Discover the" — dark on light, white on dark */}
            <span className="text-gray-900 dark:text-white">Discover the </span>

            {/* "Essence" — purple gradient with soft glow */}
            <span className="relative inline-block">
              {/* radial glow behind the word, dark-only */}
              <span
                className="pointer-events-none absolute inset-0 -z-10 hidden dark:block rounded-full blur-3xl opacity-40"
                style={{ background: "radial-gradient(ellipse at center, #7c3aed 0%, transparent 70%)" }}
              />
              {/* light-mode glow */}
              <span
                className="pointer-events-none absolute inset-0 -z-10 dark:hidden rounded-full blur-2xl opacity-20"
                style={{ background: "radial-gradient(ellipse at center, #7c3aed 0%, transparent 70%)" }}
              />
              <span className="bg-clip-text text-transparent bg-gradient-to-r from-violet-500 via-purple-500 to-indigo-500">
                Essence
              </span>
            </span>

            {/* " of Knowledge" — dark on light, white/dimmed on dark */}
            <span className="text-gray-800 dark:text-white/80"> of Knowledge</span>
          </h1>

          <p className="text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto leading-relaxed">
            Deploy an elite squadron of 7 specialized AI agents to gather, verify, summarize, and format
            comprehensive research packages on any topic.
          </p>

          <form onSubmit={handleSearch} className="max-w-2xl mx-auto relative group mt-12">
            <div className="absolute inset-0 bg-primary/20 blur-2xl rounded-full opacity-0 group-focus-within:opacity-100 transition-opacity duration-500" />
            <div className="relative flex items-center bg-card/50 backdrop-blur-xl border border-white/10 dark:border-white/10 light:border-gray-200 rounded-2xl shadow-2xl p-2">
              <Search className="w-6 h-6 text-muted-foreground ml-4" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="What would you like to research today?"
                className="border-0 bg-transparent text-lg focus-visible:ring-0 px-4 placeholder:text-muted-foreground/50 h-14"
                disabled={createSession.isPending}
              />
              <Button
                type="submit"
                size="lg"
                className="rounded-xl px-8 h-12 bg-primary hover:bg-primary/90 text-primary-foreground shadow-[0_0_20px_rgba(124,58,237,0.4)]"
                disabled={createSession.isPending || !query.trim()}
              >
                {createSession.isPending ? "Initializing..." : "Research"}
              </Button>
            </div>
          </form>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full mt-24">
          <FeatureCard
            icon={<BrainCircuit />}
            title="7-Agent Pipeline"
            description="From search to fact-checking, citation, and mindmap generation, our agents work in concert."
          />
          <FeatureCard
            icon={<FileText />}
            title="Comprehensive Reports"
            description="Receive executive summaries, full reports, and organized citations."
          />
          <FeatureCard
            icon={<Presentation />}
            title="Ready to Present"
            description="Instantly export your findings to PDF, Word, or PowerPoint presentations."
          />
        </div>

        {stats && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.5 }}
            className="mt-20 flex gap-12 text-center"
          >
            <div>
              <div className="text-4xl font-bold text-primary">{stats.totalSessions}</div>
              <div className="text-sm text-muted-foreground uppercase tracking-wider mt-1">Queries Processed</div>
            </div>
            <div>
              <div className="text-4xl font-bold text-emerald-500">{stats.completedSessions}</div>
              <div className="text-sm text-muted-foreground uppercase tracking-wider mt-1">Successful Missions</div>
            </div>
          </motion.div>
        )}
      </div>
    </Layout>
  );
}

function FeatureCard({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <Card className="bg-card/40 backdrop-blur-sm border-white/5 overflow-hidden group hover:border-primary/30 transition-colors">
      <CardContent className="p-6">
        <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center text-primary mb-4 group-hover:scale-110 transition-transform">
          {icon}
        </div>
        <h3 className="text-lg font-semibold mb-2">{title}</h3>
        <p className="text-muted-foreground text-sm leading-relaxed">{description}</p>
      </CardContent>
    </Card>
  );
}
