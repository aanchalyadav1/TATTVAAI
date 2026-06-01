import { useRoute } from "wouter";
import { Layout } from "@/components/layout";
import { useGetResults, useGetSession } from "@workspace/api-client-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Link } from "wouter";
import {
  Download, FileText, BrainCircuit, Quote, Presentation,
  List, Lightbulb, ExternalLink, CheckCircle2, BookOpen, Globe
} from "lucide-react";
import { MindmapViewer } from "@/components/mindmap";

export default function ResultsPage() {
  const [, params] = useRoute("/results/:id");
  const id = params?.id;

  const { data: session } = useGetSession(id || "", { query: { enabled: !!id } });
  const { data: results, isLoading } = useGetResults(id || "", {
    query: { enabled: !!id && session?.status === "completed" },
  });

  if (isLoading) {
    return (
      <Layout>
        <div className="flex-1 flex items-center justify-center">
          <div className="animate-pulse space-y-4 text-center">
            <div className="h-8 w-64 bg-white/10 rounded mx-auto" />
            <div className="h-4 w-48 bg-white/5 rounded mx-auto" />
          </div>
        </div>
      </Layout>
    );
  }

  if (!results) {
    return (
      <Layout>
        <div className="flex-1 flex items-center justify-center text-muted-foreground">
          Results not found or mission incomplete.
        </div>
      </Layout>
    );
  }

  const summary = results.summary as {
    executiveSummary: string;
    keyInsights: string[];
  };

  const citations = (results.citations as Array<{
    id: string;
    title: string;
    url: string;
    authors?: string;
    publishedDate?: string;
    snippet?: string;
    sourceType?: string;
  }>) ?? [];

  const mindmap = results.mindmap as { root: { id: string; label: string; children?: unknown[] } } | null;

  const report = results.report as {
    title: string;
    abstract: string;
    sections: Array<{ heading: string; content: string }>;
    conclusion: string;
    generatedAt?: string;
  } | null;

  const presentation = results.presentation as {
    title: string;
    subtitle?: string;
    slides: Array<{
      slideNumber: number;
      title: string;
      content: string;
      speakerNotes?: string;
      bulletPoints?: string[];
    }>;
  } | null;

  return (
    <Layout>
      <div className="container mx-auto px-4 py-8 max-w-6xl">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-primary mb-2">Research Results</h1>
            <p className="text-xl text-foreground/80">{session?.query}</p>
          </div>
          <Link href={`/export/${id}`}>
            <Button className="gap-2 bg-white text-black hover:bg-white/90">
              <Download className="w-4 h-4" /> Export Package
            </Button>
          </Link>
        </div>

        <Tabs defaultValue="summary" className="w-full">
          <TabsList className="w-full justify-start h-14 bg-card/40 backdrop-blur-md border border-white/5 p-1 rounded-2xl mb-8 flex-wrap gap-1">
            <TabsTrigger value="summary" className="gap-2 rounded-xl data-[state=active]:bg-primary/20 data-[state=active]:text-primary px-5 h-10">
              <List className="w-4 h-4" /> Summary
            </TabsTrigger>
            <TabsTrigger value="findings" className="gap-2 rounded-xl data-[state=active]:bg-primary/20 data-[state=active]:text-primary px-5 h-10">
              <Lightbulb className="w-4 h-4" /> Key Findings
            </TabsTrigger>
            <TabsTrigger value="sources" className="gap-2 rounded-xl data-[state=active]:bg-primary/20 data-[state=active]:text-primary px-5 h-10">
              <Globe className="w-4 h-4" /> Sources
            </TabsTrigger>
            <TabsTrigger value="citations" className="gap-2 rounded-xl data-[state=active]:bg-primary/20 data-[state=active]:text-primary px-5 h-10">
              <Quote className="w-4 h-4" /> Citations
            </TabsTrigger>
            <TabsTrigger value="mindmap" className="gap-2 rounded-xl data-[state=active]:bg-primary/20 data-[state=active]:text-primary px-5 h-10">
              <BrainCircuit className="w-4 h-4" /> Mindmap
            </TabsTrigger>
            <TabsTrigger value="presentation" className="gap-2 rounded-xl data-[state=active]:bg-primary/20 data-[state=active]:text-primary px-5 h-10">
              <Presentation className="w-4 h-4" /> Slides
            </TabsTrigger>
            <TabsTrigger value="report" className="gap-2 rounded-xl data-[state=active]:bg-primary/20 data-[state=active]:text-primary px-5 h-10">
              <FileText className="w-4 h-4" /> Full Report
            </TabsTrigger>
          </TabsList>

          {/* ── Executive Summary ───────────────────────────────────────── */}
          <TabsContent value="summary" className="space-y-6 animate-in fade-in slide-in-from-bottom-4">
            <div className="p-8 rounded-3xl bg-card border border-white/5 shadow-2xl">
              <div className="flex items-center gap-3 mb-6">
                <div className="p-2 rounded-xl bg-primary/10">
                  <BookOpen className="w-5 h-5 text-primary" />
                </div>
                <h2 className="text-2xl font-semibold">Executive Summary</h2>
              </div>
              <p className="text-lg leading-relaxed text-foreground/80 border-l-4 border-primary/40 pl-6">
                {summary?.executiveSummary ?? "Summary being generated…"}
              </p>
            </div>

            {citations.length > 0 && (
              <div className="p-6 rounded-2xl bg-card/60 border border-white/5">
                <h3 className="text-sm font-medium text-muted-foreground mb-3 flex items-center gap-2">
                  <Globe className="w-4 h-4" /> Research sourced from {citations.length} web sources
                </h3>
                <div className="flex flex-wrap gap-2">
                  {citations.slice(0, 6).map((c) => (
                    <a
                      key={c.id}
                      href={c.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-full bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                    >
                      <ExternalLink className="w-3 h-3" />
                      {new URL(c.url).hostname.replace("www.", "")}
                    </a>
                  ))}
                </div>
              </div>
            )}
          </TabsContent>

          {/* ── Key Findings ────────────────────────────────────────────── */}
          <TabsContent value="findings" className="animate-in fade-in slide-in-from-bottom-4">
            <div className="p-8 rounded-3xl bg-card border border-white/5 shadow-2xl">
              <div className="flex items-center gap-3 mb-6">
                <div className="p-2 rounded-xl bg-primary/10">
                  <Lightbulb className="w-5 h-5 text-primary" />
                </div>
                <h2 className="text-2xl font-semibold">Key Findings</h2>
              </div>
              <ul className="space-y-4">
                {(summary?.keyInsights ?? []).map((insight, i) => (
                  <li key={i} className="flex gap-4 p-5 rounded-2xl bg-white/5 border border-white/5 hover:border-primary/20 transition-colors">
                    <div className="w-8 h-8 rounded-full bg-primary/20 text-primary flex items-center justify-center shrink-0 font-mono text-sm font-bold">
                      {i + 1}
                    </div>
                    <span className="leading-relaxed pt-0.5">{insight}</span>
                  </li>
                ))}
                {(!summary?.keyInsights || summary.keyInsights.length === 0) && (
                  <p className="text-muted-foreground">Key findings will appear once research is complete.</p>
                )}
              </ul>
            </div>
          </TabsContent>

          {/* ── Sources (real URLs from Google Search) ──────────────────── */}
          <TabsContent value="sources" className="animate-in fade-in slide-in-from-bottom-4">
            <div className="p-8 rounded-3xl bg-card border border-white/5 shadow-2xl">
              <div className="flex items-center gap-3 mb-6">
                <div className="p-2 rounded-xl bg-primary/10">
                  <Globe className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <h2 className="text-2xl font-semibold">Web Sources</h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    Real URLs discovered via Google Search during research
                  </p>
                </div>
              </div>
              {citations.length > 0 ? (
                <div className="grid gap-4">
                  {citations.map((src, i) => {
                    let hostname = src.url;
                    try { hostname = new URL(src.url).hostname.replace("www.", ""); } catch {}
                    return (
                      <div key={src.id} className="p-5 rounded-2xl bg-white/5 border border-white/5 hover:border-primary/30 transition-all group">
                        <div className="flex items-start gap-4">
                          <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0 font-mono text-sm mt-0.5">
                            {i + 1}
                          </div>
                          <div className="flex-1 min-w-0">
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-lg font-medium text-primary hover:underline flex items-start gap-2 group-hover:text-primary/80"
                            >
                              <span className="flex-1">{src.title}</span>
                              <ExternalLink className="w-4 h-4 shrink-0 mt-1 opacity-60" />
                            </a>
                            <p className="text-xs text-muted-foreground mt-1 mb-2 font-mono">{hostname}</p>
                            {src.snippet && (
                              <p className="text-sm text-foreground/70 leading-relaxed">{src.snippet}</p>
                            )}
                            <div className="flex items-center gap-3 mt-3">
                              {src.sourceType && (
                                <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary capitalize">
                                  {src.sourceType}
                                </span>
                              )}
                              {src.publishedDate && (
                                <span className="text-xs text-muted-foreground">{src.publishedDate}</span>
                              )}
                              {src.authors && (
                                <span className="text-xs text-muted-foreground">{src.authors}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-muted-foreground">No sources found. Research may still be in progress.</p>
              )}
            </div>
          </TabsContent>

          {/* ── Citations ────────────────────────────────────────────────── */}
          <TabsContent value="citations" className="animate-in fade-in slide-in-from-bottom-4">
            <div className="p-8 rounded-3xl bg-card border border-white/5 shadow-2xl">
              <div className="flex items-center gap-3 mb-6">
                <div className="p-2 rounded-xl bg-primary/10">
                  <Quote className="w-5 h-5 text-primary" />
                </div>
                <h2 className="text-2xl font-semibold">Citations</h2>
              </div>
              {citations.length > 0 ? (
                <div className="space-y-4">
                  {citations.map((cit, i) => (
                    <div key={cit.id} className="p-5 rounded-2xl bg-white/5 border border-white/5 font-mono text-sm">
                      <div className="flex gap-3">
                        <span className="text-primary shrink-0">[{i + 1}]</span>
                        <div>
                          <span className="font-semibold text-foreground not-italic">
                            {cit.authors ? `${cit.authors}. ` : ""}
                          </span>
                          <span className="italic text-foreground/80">"{cit.title}." </span>
                          {cit.publishedDate && (
                            <span className="text-muted-foreground">{cit.publishedDate}. </span>
                          )}
                          <a
                            href={cit.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary hover:underline break-all"
                          >
                            {cit.url}
                          </a>
                        </div>
                      </div>
                      {cit.snippet && (
                        <blockquote className="mt-3 border-l-2 border-white/20 pl-4 text-foreground/60 text-xs font-sans not-italic">
                          {cit.snippet}
                        </blockquote>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground">Citations will appear once research is complete.</p>
              )}
            </div>
          </TabsContent>

          {/* ── Mindmap ─────────────────────────────────────────────────── */}
          <TabsContent value="mindmap" className="animate-in fade-in slide-in-from-bottom-4">
            {mindmap ? (
              <div className="p-8 rounded-3xl bg-card border border-white/5 shadow-2xl overflow-hidden min-h-[600px] flex">
                <MindmapViewer data={mindmap} />
              </div>
            ) : (
              <p className="text-muted-foreground p-8">Mindmap not yet available.</p>
            )}
          </TabsContent>

          {/* ── Presentation Slides ─────────────────────────────────────── */}
          <TabsContent value="presentation" className="animate-in fade-in slide-in-from-bottom-4">
            {presentation ? (
              <div className="space-y-8">
                <div className="text-center space-y-2 mb-4">
                  <h2 className="text-3xl font-bold">{presentation.title}</h2>
                  {presentation.subtitle && (
                    <p className="text-xl text-muted-foreground">{presentation.subtitle}</p>
                  )}
                </div>
                <div className="grid md:grid-cols-2 gap-6">
                  {presentation.slides.map((slide) => (
                    <div
                      key={slide.slideNumber}
                      className="aspect-[16/9] bg-gradient-to-br from-card to-card/50 border border-white/10 rounded-2xl p-8 flex flex-col shadow-xl hover:border-primary/30 transition-colors"
                    >
                      <div className="text-sm font-mono text-primary mb-3">Slide {slide.slideNumber}</div>
                      <h3 className="text-xl font-bold mb-3 leading-tight">{slide.title}</h3>
                      <p className="text-muted-foreground flex-1 line-clamp-3 text-sm leading-relaxed">{slide.content}</p>
                      {slide.bulletPoints && slide.bulletPoints.length > 0 && (
                        <ul className="list-disc pl-5 mt-4 space-y-1 text-xs text-foreground/70">
                          {slide.bulletPoints.slice(0, 3).map((bp, i) => <li key={i}>{bp}</li>)}
                          {slide.bulletPoints.length > 3 && <li className="text-muted-foreground">+{slide.bulletPoints.length - 3} more…</li>}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-muted-foreground p-8">Presentation not yet available.</p>
            )}
          </TabsContent>

          {/* ── Full Report ─────────────────────────────────────────────── */}
          <TabsContent value="report" className="animate-in fade-in slide-in-from-bottom-4">
            {report ? (
              <div className="p-8 rounded-3xl bg-card border border-white/5 shadow-2xl space-y-8">
                <div className="text-center border-b border-white/10 pb-8">
                  <div className="inline-flex items-center gap-2 text-primary text-sm mb-4">
                    <CheckCircle2 className="w-4 h-4" /> AI-generated with real web research
                  </div>
                  <h1 className="text-4xl font-bold tracking-tight mb-4">{report.title}</h1>
                  {report.abstract && (
                    <p className="text-xl italic text-muted-foreground max-w-3xl mx-auto">{report.abstract}</p>
                  )}
                  {report.generatedAt && (
                    <p className="text-xs text-muted-foreground mt-4">
                      Generated {new Date(report.generatedAt).toLocaleString()}
                    </p>
                  )}
                </div>
                <div className="max-w-4xl mx-auto space-y-10">
                  {report.sections.map((sec, i) => (
                    <div key={i}>
                      <h2 className="text-2xl font-semibold text-primary mb-3">{sec.heading}</h2>
                      <div className="whitespace-pre-wrap leading-relaxed text-foreground/80 text-base">
                        {sec.content}
                      </div>
                    </div>
                  ))}
                  {report.conclusion && (
                    <div className="mt-12 p-6 rounded-2xl bg-white/5 border border-white/10">
                      <h2 className="text-2xl font-semibold mb-4">Conclusion</h2>
                      <p className="whitespace-pre-wrap leading-relaxed text-foreground/80">{report.conclusion}</p>
                    </div>
                  )}
                </div>
                {citations.length > 0 && (
                  <div className="max-w-4xl mx-auto border-t border-white/10 pt-8">
                    <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
                      <Globe className="w-5 h-5 text-primary" /> References
                    </h2>
                    <ol className="space-y-2 text-sm text-muted-foreground">
                      {citations.map((c, i) => (
                        <li key={c.id} className="flex gap-2">
                          <span className="text-primary font-mono shrink-0">[{i + 1}]</span>
                          <span>
                            {c.authors ? `${c.authors}. ` : ""}
                            <a href={c.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                              {c.title}
                            </a>
                            {c.publishedDate ? ` (${c.publishedDate})` : ""}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-muted-foreground p-8">Full report not yet available.</p>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </Layout>
  );
}
