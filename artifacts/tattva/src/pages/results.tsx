import { useRoute } from "wouter";
import { Layout } from "@/components/layout";
import { useGetResults, useGetSession } from "@workspace/api-client-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Link } from "wouter";
import { Download, FileText, BrainCircuit, Quote, Presentation, List } from "lucide-react";
import { MindmapViewer } from "@/components/mindmap";

export default function ResultsPage() {
  const [, params] = useRoute("/results/:id");
  const id = params?.id;

  const { data: session } = useGetSession(id || "", { query: { enabled: !!id } });
  const { data: results, isLoading } = useGetResults(id || "", { query: { enabled: !!id && session?.status === "completed" } });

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
        <div className="flex-1 flex items-center justify-center text-muted-foreground">Results not found or mission incomplete.</div>
      </Layout>
    );
  }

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
          <TabsList className="w-full justify-start h-14 bg-card/40 backdrop-blur-md border border-white/5 p-1 rounded-2xl mb-8 overflow-x-auto overflow-y-hidden">
            <TabsTrigger value="summary" className="gap-2 rounded-xl data-[state=active]:bg-primary/20 data-[state=active]:text-primary px-6 h-full">
              <List className="w-4 h-4" /> Summary
            </TabsTrigger>
            <TabsTrigger value="report" className="gap-2 rounded-xl data-[state=active]:bg-primary/20 data-[state=active]:text-primary px-6 h-full">
              <FileText className="w-4 h-4" /> Report
            </TabsTrigger>
            <TabsTrigger value="mindmap" className="gap-2 rounded-xl data-[state=active]:bg-primary/20 data-[state=active]:text-primary px-6 h-full">
              <BrainCircuit className="w-4 h-4" /> Mindmap
            </TabsTrigger>
            <TabsTrigger value="presentation" className="gap-2 rounded-xl data-[state=active]:bg-primary/20 data-[state=active]:text-primary px-6 h-full">
              <Presentation className="w-4 h-4" /> Slides
            </TabsTrigger>
            <TabsTrigger value="citations" className="gap-2 rounded-xl data-[state=active]:bg-primary/20 data-[state=active]:text-primary px-6 h-full">
              <Quote className="w-4 h-4" /> Sources
            </TabsTrigger>
          </TabsList>

          <TabsContent value="summary" className="space-y-8 animate-in fade-in slide-in-from-bottom-4">
            <div className="p-8 rounded-3xl bg-card border border-white/5 shadow-2xl">
              <h2 className="text-2xl font-semibold mb-4">Executive Summary</h2>
              <p className="text-lg leading-relaxed text-muted-foreground">{results.summary.executiveSummary}</p>
              
              <h3 className="text-xl font-semibold mt-8 mb-4">Key Insights</h3>
              <ul className="space-y-3">
                {results.summary.keyInsights.map((insight, i) => (
                  <li key={i} className="flex gap-4 p-4 rounded-xl bg-white/5 border border-white/5">
                    <div className="w-6 h-6 rounded-full bg-primary/20 text-primary flex items-center justify-center shrink-0 font-mono text-sm">{i+1}</div>
                    <span className="leading-relaxed">{insight}</span>
                  </li>
                ))}
              </ul>
            </div>
          </TabsContent>

          <TabsContent value="report" className="animate-in fade-in slide-in-from-bottom-4">
            {results.report ? (
              <div className="p-8 rounded-3xl bg-card border border-white/5 shadow-2xl space-y-8">
                <div className="text-center border-b border-white/10 pb-8">
                  <h1 className="text-4xl font-bold tracking-tight mb-4">{results.report.title}</h1>
                  {results.report.abstract && <p className="text-xl italic text-muted-foreground max-w-3xl mx-auto">{results.report.abstract}</p>}
                </div>
                <div className="prose prose-invert prose-lg max-w-4xl mx-auto">
                  {results.report.sections.map((sec, i) => (
                    <div key={i} className="mb-10">
                      <h2 className="text-2xl font-semibold text-primary">{sec.heading}</h2>
                      <div className="whitespace-pre-wrap leading-relaxed text-foreground/80">{sec.content}</div>
                    </div>
                  ))}
                  {results.report.conclusion && (
                    <div className="mt-12 p-6 rounded-2xl bg-white/5 border border-white/10">
                      <h2 className="text-2xl font-semibold mb-4">Conclusion</h2>
                      <p className="whitespace-pre-wrap">{results.report.conclusion}</p>
                    </div>
                  )}
                </div>
              </div>
            ) : <p>No report available.</p>}
          </TabsContent>

          <TabsContent value="mindmap" className="animate-in fade-in slide-in-from-bottom-4">
            {results.mindmap ? (
              <div className="p-8 rounded-3xl bg-card border border-white/5 shadow-2xl overflow-hidden min-h-[600px] flex">
                <MindmapViewer data={results.mindmap} />
              </div>
            ) : <p>No mindmap available.</p>}
          </TabsContent>

          <TabsContent value="presentation" className="animate-in fade-in slide-in-from-bottom-4">
            {results.presentation ? (
              <div className="grid gap-8">
                <div className="text-center space-y-2 mb-4">
                  <h2 className="text-3xl font-bold">{results.presentation.title}</h2>
                  {results.presentation.subtitle && <p className="text-xl text-muted-foreground">{results.presentation.subtitle}</p>}
                </div>
                <div className="grid md:grid-cols-2 gap-6">
                  {results.presentation.slides.map((slide) => (
                    <div key={slide.slideNumber} className="aspect-[16/9] bg-gradient-to-br from-card to-card/50 border border-white/10 rounded-2xl p-8 flex flex-col shadow-xl">
                      <div className="text-sm font-mono text-primary mb-4">Slide {slide.slideNumber}</div>
                      <h3 className="text-2xl font-bold mb-4">{slide.title}</h3>
                      <p className="text-muted-foreground flex-1 line-clamp-4">{slide.content}</p>
                      {slide.bulletPoints && slide.bulletPoints.length > 0 && (
                        <ul className="list-disc pl-5 mt-4 space-y-1 text-sm text-foreground/80">
                          {slide.bulletPoints.slice(0, 3).map((bp, i) => <li key={i}>{bp}</li>)}
                          {slide.bulletPoints.length > 3 && <li>...</li>}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : <p>No presentation available.</p>}
          </TabsContent>

          <TabsContent value="citations" className="animate-in fade-in slide-in-from-bottom-4">
            {results.citations ? (
              <div className="grid gap-4">
                {results.citations.map((cit) => (
                  <div key={cit.id} className="p-6 rounded-2xl bg-card border border-white/5 flex flex-col gap-2">
                    <h3 className="text-lg font-medium text-primary"><a href={cit.url} target="_blank" rel="noreferrer" className="hover:underline">{cit.title}</a></h3>
                    <p className="text-sm text-muted-foreground">{cit.authors} • {cit.publishedDate || "Unknown Date"}</p>
                    {cit.snippet && <blockquote className="border-l-2 border-white/20 pl-4 italic text-foreground/80 mt-2">{cit.snippet}</blockquote>}
                  </div>
                ))}
              </div>
            ) : <p>No citations available.</p>}
          </TabsContent>

        </Tabs>
      </div>
    </Layout>
  );
}
