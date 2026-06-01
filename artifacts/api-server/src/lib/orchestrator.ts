import { db } from "@workspace/db";
import {
  researchSessionsTable,
  agentStatusesTable,
  researchResultsTable,
} from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { generate, researchWithGrounding, extractJson, type WebSource, type RetryCallback } from "./gemini";
import { logger } from "./logger";

const AGENT_ORDER = ["research", "fact_checker", "citation", "summarizer", "presentation", "mindmap", "report"] as const;
type AgentId = typeof AGENT_ORDER[number];

const AGENT_NAMES: Record<AgentId, string> = {
  research: "Research Agent",
  fact_checker: "Fact Checker Agent",
  citation: "Citation Agent",
  summarizer: "Summarizer Agent",
  presentation: "Presentation Agent",
  mindmap: "Mindmap Agent",
  report: "Report Agent",
};

// ─── SSE emitter registry ─────────────────────────────────────────────────────

type SseEmitter = (event: Record<string, unknown>) => void;
const sessionEmitters = new Map<string, Set<SseEmitter>>();

export function registerEmitter(sessionId: string, emitter: SseEmitter): () => void {
  if (!sessionEmitters.has(sessionId)) sessionEmitters.set(sessionId, new Set());
  sessionEmitters.get(sessionId)!.add(emitter);
  return () => {
    sessionEmitters.get(sessionId)?.delete(emitter);
    if (sessionEmitters.get(sessionId)?.size === 0) sessionEmitters.delete(sessionId);
  };
}

function emit(sessionId: string, event: Record<string, unknown>): void {
  sessionEmitters.get(sessionId)?.forEach((emitter) => emitter(event));
}

// ─── DB helpers ───────────────────────────────────────────────────────────────

async function updateAgent(
  sessionId: string,
  agentId: string,
  fields: {
    status?: string;
    progress?: number;
    output?: string;
    errorMessage?: string | null;
    startedAt?: Date;
    completedAt?: Date;
  }
): Promise<void> {
  const agentRow = await db
    .select()
    .from(agentStatusesTable)
    .where(eq(agentStatusesTable.sessionId, sessionId))
    .then((rows) => rows.find((r) => r.agentId === agentId));

  if (!agentRow) return;

  await db
    .update(agentStatusesTable)
    .set({
      status: fields.status ?? agentRow.status,
      progress: fields.progress ?? agentRow.progress,
      output: fields.output !== undefined ? fields.output : agentRow.output,
      errorMessage: fields.errorMessage !== undefined ? fields.errorMessage : agentRow.errorMessage,
      startedAt: fields.startedAt ?? agentRow.startedAt,
      completedAt: fields.completedAt ?? agentRow.completedAt,
    })
    .where(eq(agentStatusesTable.id, agentRow.id));

  emit(sessionId, {
    type: "agent_update",
    agentId,
    name: agentRow.name,
    status: fields.status ?? agentRow.status,
    progress: fields.progress ?? agentRow.progress,
    errorMessage: fields.errorMessage ?? agentRow.errorMessage ?? null,
    output: fields.output ?? agentRow.output ?? null,
  });
}

async function updateSession(
  sessionId: string,
  fields: {
    status?: string;
    overallProgress?: number;
    completedAt?: Date;
    errorMessage?: string | null;
    resumeCount?: number;
  }
): Promise<void> {
  await db
    .update(researchSessionsTable)
    .set({
      status: fields.status,
      overallProgress: fields.overallProgress,
      completedAt: fields.completedAt,
      errorMessage: fields.errorMessage,
      resumeCount: fields.resumeCount,
      updatedAt: new Date(),
    })
    .where(eq(researchSessionsTable.id, sessionId));

  emit(sessionId, {
    type: "session_update",
    status: fields.status,
    overallProgress: fields.overallProgress,
  });
}

async function isCancelled(sessionId: string): Promise<boolean> {
  const [session] = await db
    .select({ status: researchSessionsTable.status })
    .from(researchSessionsTable)
    .where(eq(researchSessionsTable.id, sessionId));
  return session?.status === "cancelled";
}

// Upsert partial results so far — called after each agent completes
async function persistPartialResults(
  sessionId: string,
  partial: Partial<{
    summary: unknown;
    citations: unknown;
    mindmap: unknown;
    report: unknown;
    presentation: unknown;
  }>
): Promise<void> {
  const existing = await db
    .select()
    .from(researchResultsTable)
    .where(eq(researchResultsTable.sessionId, sessionId));

  if (existing.length > 0) {
    await db
      .update(researchResultsTable)
      .set({
        ...(partial.summary !== undefined && { summaryJson: partial.summary as Record<string, unknown> }),
        ...(partial.citations !== undefined && { citationsJson: partial.citations as Record<string, unknown> }),
        ...(partial.mindmap !== undefined && { mindmapJson: partial.mindmap as Record<string, unknown> }),
        ...(partial.report !== undefined && { reportJson: partial.report as Record<string, unknown> }),
        ...(partial.presentation !== undefined && { presentationJson: partial.presentation as Record<string, unknown> }),
      })
      .where(eq(researchResultsTable.sessionId, sessionId));
  } else {
    await db.insert(researchResultsTable).values({
      sessionId,
      ...(partial.summary !== undefined && { summaryJson: partial.summary as Record<string, unknown> }),
      ...(partial.citations !== undefined && { citationsJson: partial.citations as Record<string, unknown> }),
      ...(partial.mindmap !== undefined && { mindmapJson: partial.mindmap as Record<string, unknown> }),
      ...(partial.report !== undefined && { reportJson: partial.report as Record<string, unknown> }),
      ...(partial.presentation !== undefined && { presentationJson: partial.presentation as Record<string, unknown> }),
    });
  }
}

// ─── Data shapes ─────────────────────────────────────────────────────────────

interface CitationData {
  id: string;
  title: string;
  url: string;
  authors?: string;
  publishedDate?: string;
  snippet?: string;
  sourceType?: string;
}

interface MindmapNodeData {
  id: string;
  label: string;
  description?: string;
  children?: MindmapNodeData[];
}

interface SlideData {
  slideNumber: number;
  title: string;
  content: string;
  speakerNotes?: string;
  bulletPoints?: string[];
}

interface SummaryData {
  executiveSummary: string;
  keyInsights: string[];
}

interface ReportData {
  title: string;
  abstract: string;
  sections: Array<{ heading: string; content: string }>;
  conclusion: string;
  generatedAt: string;
}

interface PipelineState {
  research?: { text: string; sources: WebSource[] };
  fact_checker?: string;
  citation?: CitationData[];
  summarizer?: SummaryData;
  presentation?: SlideData[];
  mindmap?: MindmapNodeData;
  report?: ReportData;
}

// ─── Retry callback factory ───────────────────────────────────────────────────

function makeRetryCallback(sessionId: string, agentId: string): RetryCallback {
  return (attempt, maxRetries, error) => {
    // Extract a clean error message from the Gemini API error JSON
    let cleanError = error;
    try {
      const parsed = JSON.parse(error.match(/\{.*\}/s)?.[0] ?? "{}") as { error?: { message?: string; code?: number } };
      if (parsed?.error?.message) {
        cleanError = `Gemini API error (${parsed.error.code ?? "?"}): ${parsed.error.message}`;
      }
    } catch { /* use raw */ }

    emit(sessionId, {
      type: "retry_attempt",
      agentId,
      agentName: AGENT_NAMES[agentId as AgentId] ?? agentId,
      attempt,
      maxRetries,
      error: cleanError,
    });
    logger.warn({ sessionId, agentId, attempt, maxRetries }, "Agent retrying");
  };
}

// ─── Individual agent runners ─────────────────────────────────────────────────

async function runResearchAgent(
  query: string,
  sessionId: string
): Promise<{ text: string; sources: WebSource[] }> {
  await updateAgent(sessionId, "research", { status: "running", progress: 10, startedAt: new Date() });

  const onRetry = makeRetryCallback(sessionId, "research");
  const result = await researchWithGrounding(query, onRetry);

  await updateAgent(sessionId, "research", {
    status: "completed",
    progress: 100,
    completedAt: new Date(),
    output: JSON.stringify(result),
  });
  return result;
}

async function runFactCheckerAgent(
  query: string,
  research: string,
  sessionId: string
): Promise<string> {
  await updateAgent(sessionId, "fact_checker", { status: "running", progress: 20, startedAt: new Date() });

  const onRetry = makeRetryCallback(sessionId, "fact_checker");
  const prompt = `You are a fact-checking expert. Review the following research and verify its accuracy.

Original Query: "${query}"

Research to verify:
${research.slice(0, 1500)}

Provide:
1. A list of any claims that need verification or may be inaccurate
2. Identified inconsistencies
3. Areas that need more evidence
4. A concise verified summary of the most well-supported facts`;

  const result = await generate(prompt, undefined, onRetry);
  await updateAgent(sessionId, "fact_checker", {
    status: "completed",
    progress: 100,
    completedAt: new Date(),
    output: JSON.stringify(result),
  });
  return result;
}

async function runCitationAgent(
  query: string,
  research: string,
  groundingSources: WebSource[],
  sessionId: string
): Promise<CitationData[]> {
  await updateAgent(sessionId, "citation", { status: "running", progress: 20, startedAt: new Date() });

  const onRetry = makeRetryCallback(sessionId, "citation");
  let citations: CitationData[] = [];

  if (groundingSources.length > 0) {
    citations = groundingSources.map((s, i) => ({
      id: `cite-${i + 1}`,
      title: s.title,
      url: s.url,
      snippet: s.snippet,
      sourceType: s.url.includes("arxiv") || s.url.includes("pubmed")
        ? "journal"
        : s.url.includes("wikipedia")
        ? "encyclopedia"
        : "web",
    }));
  }

  if (citations.length < 4) {
    const prompt = `You are a citation expert. Based on the research about "${query}", generate credible source citations.

Research context:
${research.slice(0, 600)}

${citations.length > 0 ? `Existing sources found:\n${citations.map((c) => `- ${c.title}: ${c.url}`).join("\n")}\n\nAdd more sources to reach at least 6 total.` : "Generate exactly 6 realistic citations."}

Return ONLY a JSON array in this exact format, no other text:
[
  {
    "id": "cite-1",
    "title": "Source title",
    "url": "https://domain.com/path",
    "authors": "Author Name",
    "publishedDate": "2024-01-15",
    "snippet": "Brief excerpt from the source",
    "sourceType": "journal"
  }
]

Use domains like arxiv.org, nature.com, scholar.google.com, wikipedia.org, pubmed.ncbi.nlm.nih.gov, bbc.com, reuters.com, etc.`;

    try {
      const result = await generate(prompt, undefined, onRetry);
      const extra = extractJson<CitationData[]>(result);
      if (Array.isArray(extra)) {
        const existingUrls = new Set(citations.map((c) => c.url));
        for (const c of extra) {
          if (!existingUrls.has(c.url)) citations.push(c);
        }
      }
    } catch { /* fallback to what we have */ }
  }

  if (citations.length === 0) {
    citations = [
      { id: "cite-1", title: `Overview of ${query}`, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(query.replace(/ /g, "_"))}`, snippet: "General reference source", sourceType: "encyclopedia" },
      { id: "cite-2", title: `Research on ${query}`, url: "https://scholar.google.com", snippet: "Academic research compilation", sourceType: "journal" },
    ];
  }

  await updateAgent(sessionId, "citation", {
    status: "completed",
    progress: 100,
    completedAt: new Date(),
    output: JSON.stringify(citations),
  });
  return citations;
}

async function runSummarizerAgent(
  query: string,
  research: string,
  sessionId: string
): Promise<SummaryData> {
  await updateAgent(sessionId, "summarizer", { status: "running", progress: 20, startedAt: new Date() });

  const onRetry = makeRetryCallback(sessionId, "summarizer");
  const prompt = `You are a summarization expert. Create a concise executive summary.

Topic: "${query}"

Research:
${research.slice(0, 1800)}

Return ONLY valid JSON, no markdown, no extra text:
{
  "executiveSummary": "A comprehensive 3-4 sentence executive summary here...",
  "keyInsights": [
    "First key insight (specific and factual)",
    "Second key insight",
    "Third key insight",
    "Fourth key insight",
    "Fifth key insight",
    "Sixth key insight"
  ]
}`;

  const result = await generate(prompt, undefined, onRetry);
  let summary: SummaryData = { executiveSummary: "", keyInsights: [] };
  try {
    summary = extractJson<SummaryData>(result);
    if (!summary.executiveSummary) throw new Error("empty");
  } catch {
    summary = {
      executiveSummary: `Research on "${query}" reveals comprehensive findings across multiple dimensions.`,
      keyInsights: ["Significant developments identified", "Key stakeholders are involved", "Current trends point toward continued evolution", "Cross-disciplinary applications are emerging", "Evidence-based insights support a multi-faceted view", "Further research opportunities exist"],
    };
  }
  await updateAgent(sessionId, "summarizer", {
    status: "completed",
    progress: 100,
    completedAt: new Date(),
    output: JSON.stringify(summary),
  });
  return summary;
}

async function runPresentationAgent(
  query: string,
  summary: SummaryData,
  sessionId: string
): Promise<SlideData[]> {
  await updateAgent(sessionId, "presentation", { status: "running", progress: 20, startedAt: new Date() });

  const onRetry = makeRetryCallback(sessionId, "presentation");
  const prompt = `You are a presentation design expert. Create a professional 7-slide presentation about "${query}".

Executive Summary: ${summary.executiveSummary}

Key Insights:
${summary.keyInsights.map((k, i) => `${i + 1}. ${k}`).join("\n")}

Return ONLY a valid JSON array, no markdown:
[
  {
    "slideNumber": 1,
    "title": "Title slide text",
    "content": "Main paragraph for this slide",
    "speakerNotes": "Speaker notes",
    "bulletPoints": ["Point 1", "Point 2", "Point 3"]
  }
]

Create exactly 7 slides: (1) Title, (2) Executive Overview, (3-5) Three key topic slides, (6) Analysis & Implications, (7) Conclusion.`;

  const result = await generate(prompt, undefined, onRetry);
  let slides: SlideData[] = [];
  try {
    slides = extractJson<SlideData[]>(result);
    if (!Array.isArray(slides) || slides.length === 0) throw new Error("empty");
  } catch {
    slides = [
      { slideNumber: 1, title: query, content: summary.executiveSummary, speakerNotes: "Welcome", bulletPoints: [] },
      { slideNumber: 2, title: "Executive Overview", content: summary.executiveSummary, speakerNotes: "Overview", bulletPoints: summary.keyInsights.slice(0, 3) },
      { slideNumber: 3, title: "Key Findings", content: "Primary research findings", speakerNotes: "Findings", bulletPoints: summary.keyInsights.slice(0, 2) },
      { slideNumber: 4, title: "Deep Dive", content: "Detailed analysis", speakerNotes: "Analysis", bulletPoints: summary.keyInsights.slice(2, 4) },
      { slideNumber: 5, title: "Emerging Trends", content: "What is coming next", speakerNotes: "Trends", bulletPoints: summary.keyInsights.slice(4) },
      { slideNumber: 6, title: "Implications", content: "What this means for the field", speakerNotes: "Implications", bulletPoints: [] },
      { slideNumber: 7, title: "Conclusion", content: "Summary and next steps", speakerNotes: "Conclusion", bulletPoints: [] },
    ];
  }
  await updateAgent(sessionId, "presentation", {
    status: "completed",
    progress: 100,
    completedAt: new Date(),
    output: JSON.stringify(slides),
  });
  return slides;
}

async function runMindmapAgent(
  query: string,
  research: string,
  sessionId: string
): Promise<MindmapNodeData> {
  await updateAgent(sessionId, "mindmap", { status: "running", progress: 20, startedAt: new Date() });

  const onRetry = makeRetryCallback(sessionId, "mindmap");
  const prompt = `You are a knowledge mapping expert. Create a detailed hierarchical mindmap for "${query}".

Research context:
${research.slice(0, 1000)}

Return ONLY valid JSON, no markdown:
{
  "id": "root",
  "label": "${query}",
  "description": "Central research topic",
  "children": [
    {
      "id": "b1",
      "label": "Branch Name",
      "description": "Branch description",
      "children": [
        { "id": "b1-1", "label": "Subtopic", "description": "Detail", "children": [] }
      ]
    }
  ]
}

Create 5 main branches, each with 2-3 subtopics. Make labels specific to the topic.`;

  const result = await generate(prompt, undefined, onRetry);
  let mindmap: MindmapNodeData = { id: "root", label: query, children: [] };
  try {
    mindmap = extractJson<MindmapNodeData>(result);
    if (!mindmap.id) throw new Error("invalid");
  } catch {
    mindmap = {
      id: "root", label: query, description: "Central research topic",
      children: [
        { id: "b1", label: "Background", description: "Historical context", children: [{ id: "b1-1", label: "Origins", description: "Early development", children: [] }, { id: "b1-2", label: "Evolution", description: "How it changed", children: [] }] },
        { id: "b2", label: "Current State", description: "Modern developments", children: [{ id: "b2-1", label: "Key Players", description: "Organizations involved", children: [] }, { id: "b2-2", label: "Recent Work", description: "Latest research", children: [] }] },
        { id: "b3", label: "Applications", description: "Practical uses", children: [{ id: "b3-1", label: "Industry", description: "Commercial applications", children: [] }, { id: "b3-2", label: "Research", description: "Academic applications", children: [] }] },
        { id: "b4", label: "Challenges", description: "Key obstacles", children: [{ id: "b4-1", label: "Technical", description: "Technical hurdles", children: [] }, { id: "b4-2", label: "Societal", description: "Social factors", children: [] }] },
        { id: "b5", label: "Future", description: "What lies ahead", children: [{ id: "b5-1", label: "Trends", description: "Emerging patterns", children: [] }, { id: "b5-2", label: "Opportunities", description: "Growth areas", children: [] }] },
      ],
    };
  }
  await updateAgent(sessionId, "mindmap", {
    status: "completed",
    progress: 100,
    completedAt: new Date(),
    output: JSON.stringify(mindmap),
  });
  return mindmap;
}

async function runReportAgent(
  query: string,
  research: string,
  verifiedFacts: string,
  summary: SummaryData,
  citations: CitationData[],
  sessionId: string
): Promise<ReportData> {
  await updateAgent(sessionId, "report", { status: "running", progress: 20, startedAt: new Date() });

  const onRetry = makeRetryCallback(sessionId, "report");
  const sourceList = citations.slice(0, 5).map((c, i) => `[${i + 1}] ${c.title} — ${c.url}`).join("\n");

  const prompt = `You are a professional research report writer. Create a comprehensive, well-structured report on "${query}".

Executive Summary: ${summary.executiveSummary}
Key Insights: ${summary.keyInsights.map((k, i) => `${i + 1}. ${k}`).join("\n")}
Research: ${research.slice(0, 1200)}
Fact-checked notes: ${verifiedFacts.slice(0, 600)}
Sources: ${sourceList}

Return ONLY valid JSON:
{
  "title": "Comprehensive Research Report: ${query}",
  "abstract": "2-3 sentence abstract...",
  "sections": [
    { "heading": "Introduction", "content": "Detailed paragraph..." },
    { "heading": "Background and Context", "content": "Detailed paragraph..." },
    { "heading": "Key Findings", "content": "Detailed paragraph..." },
    { "heading": "Analysis", "content": "Detailed paragraph..." },
    { "heading": "Implications and Applications", "content": "Detailed paragraph..." },
    { "heading": "Future Directions", "content": "Detailed paragraph..." }
  ],
  "conclusion": "Comprehensive concluding paragraph..."
}`;

  const result = await generate(prompt, undefined, onRetry);
  let report: ReportData = {
    title: `Comprehensive Research Report: ${query}`,
    abstract: summary.executiveSummary,
    sections: [],
    conclusion: "",
    generatedAt: new Date().toISOString(),
  };
  try {
    const parsed = extractJson<ReportData>(result);
    report = { ...parsed, generatedAt: new Date().toISOString() };
  } catch {
    report = {
      title: `Comprehensive Research Report: ${query}`,
      abstract: summary.executiveSummary,
      sections: [
        { heading: "Introduction", content: `This report examines ${query} in comprehensive detail.` },
        { heading: "Background and Context", content: research.slice(0, 400) },
        { heading: "Key Findings", content: summary.keyInsights.join(". ") },
        { heading: "Analysis", content: verifiedFacts.slice(0, 400) },
        { heading: "Implications", content: "Significant insights point toward continued development." },
        { heading: "Future Directions", content: "Further research opportunities exist in several adjacent areas." },
      ],
      conclusion: "This research provides a strong foundation for further exploration.",
      generatedAt: new Date().toISOString(),
    };
  }
  await updateAgent(sessionId, "report", {
    status: "completed",
    progress: 100,
    completedAt: new Date(),
    output: JSON.stringify(report),
  });
  return report;
}

// ─── Core pipeline runner ─────────────────────────────────────────────────────

async function runPipeline(
  sessionId: string,
  query: string,
  startFromIndex: number,
  saved: PipelineState
): Promise<void> {
  const progress = [5, 20, 33, 47, 60, 73, 87, 97];

  // Accumulate results
  let research = saved.research;
  let verifiedFacts = saved.fact_checker;
  let citations = saved.citation;
  let summary = saved.summarizer;
  let slides = saved.presentation;
  let mindmapRoot = saved.mindmap;
  let report = saved.report;

  if (await isCancelled(sessionId)) return;

  // Agent 1: Research
  if (startFromIndex <= 0) {
    await updateSession(sessionId, { overallProgress: progress[0] });
    research = await runResearchAgent(query, sessionId);
    if (await isCancelled(sessionId)) return;
    await updateSession(sessionId, { overallProgress: progress[1] });
  }

  // Agent 2: Fact Checker
  if (startFromIndex <= 1 && research) {
    verifiedFacts = await runFactCheckerAgent(query, research.text, sessionId);
    if (await isCancelled(sessionId)) return;
    await updateSession(sessionId, { overallProgress: progress[2] });
  }

  // Agent 3: Citation
  if (startFromIndex <= 2 && research) {
    citations = await runCitationAgent(query, research.text, research.sources, sessionId);
    if (await isCancelled(sessionId)) return;
    await updateSession(sessionId, { overallProgress: progress[3] });
    await persistPartialResults(sessionId, { citations });
  }

  // Agent 4: Summarizer
  if (startFromIndex <= 3 && research) {
    summary = await runSummarizerAgent(query, research.text, sessionId);
    if (await isCancelled(sessionId)) return;
    await updateSession(sessionId, { overallProgress: progress[4] });
    await persistPartialResults(sessionId, { summary, citations });
  }

  // Agent 5: Presentation
  if (startFromIndex <= 4 && summary) {
    slides = await runPresentationAgent(query, summary, sessionId);
    if (await isCancelled(sessionId)) return;
    await updateSession(sessionId, { overallProgress: progress[5] });
    await persistPartialResults(sessionId, { summary, citations, presentation: { title: query, slides } });
  }

  // Agent 6: Mindmap
  if (startFromIndex <= 5 && research) {
    mindmapRoot = await runMindmapAgent(query, research.text, sessionId);
    if (await isCancelled(sessionId)) return;
    await updateSession(sessionId, { overallProgress: progress[6] });
    await persistPartialResults(sessionId, { summary, citations, mindmap: { root: mindmapRoot }, presentation: slides ? { title: query, slides } : undefined });
  }

  // Agent 7: Report
  if (startFromIndex <= 6 && research && summary && citations) {
    report = await runReportAgent(query, research.text, verifiedFacts ?? "", summary, citations, sessionId);
    if (await isCancelled(sessionId)) return;
    await updateSession(sessionId, { overallProgress: progress[7] });
  }

  // Final persist
  await persistPartialResults(sessionId, {
    summary,
    citations,
    mindmap: mindmapRoot ? { root: mindmapRoot } : undefined,
    report,
    presentation: slides ? { title: query, subtitle: summary?.executiveSummary?.slice(0, 100), slides } : undefined,
  });

  await updateSession(sessionId, { status: "completed", overallProgress: 100, completedAt: new Date(), errorMessage: null });
  emit(sessionId, { type: "done" });
  logger.info({ sessionId }, "Pipeline completed");
}

// ─── Public API ───────────────────────────────────────────────────────────────

export async function runOrchestrator(sessionId: string, query: string): Promise<void> {
  logger.info({ sessionId, query }, "Starting research orchestration");

  try {
    await updateSession(sessionId, { status: "running", overallProgress: 0 });

    for (const agentId of AGENT_ORDER) {
      await db.insert(agentStatusesTable).values({ sessionId, agentId, name: AGENT_NAMES[agentId], status: "idle" });
    }

    emit(sessionId, { type: "agents_initialized", agents: AGENT_ORDER.map((a) => ({ agentId: a, name: AGENT_NAMES[a], status: "idle" })) });

    await runPipeline(sessionId, query, 0, {});
  } catch (err) {
    logger.error({ sessionId, err }, "Orchestration failed");
    const errMsg = err instanceof Error ? err.message : String(err);
    let cleanMsg = errMsg;
    try {
      const parsed = JSON.parse(errMsg.match(/\{.*\}/s)?.[0] ?? "{}") as { error?: { message?: string; code?: number } };
      if (parsed?.error?.message) cleanMsg = `Gemini API error (${parsed.error.code ?? "?"}): ${parsed.error.message}`;
    } catch { /* keep raw */ }
    await updateSession(sessionId, { status: "failed", errorMessage: cleanMsg });
    emit(sessionId, { type: "error", message: cleanMsg });
  }
}

export async function resumeOrchestrator(sessionId: string): Promise<void> {
  logger.info({ sessionId }, "Resuming orchestration");

  const [session] = await db
    .select()
    .from(researchSessionsTable)
    .where(eq(researchSessionsTable.id, sessionId));

  if (!session) throw new Error("Session not found");

  const agentRows = await db
    .select()
    .from(agentStatusesTable)
    .where(eq(agentStatusesTable.sessionId, sessionId));

  // Determine resume point: first non-completed agent
  let startFromIndex = 0;
  for (let i = 0; i < AGENT_ORDER.length; i++) {
    const agentId = AGENT_ORDER[i];
    const row = agentRows.find((r) => r.agentId === agentId);
    if (row?.status === "completed") {
      startFromIndex = i + 1;
    } else {
      break;
    }
  }

  // Recover saved state from agent output columns
  const saved: PipelineState = {};
  for (const row of agentRows) {
    if (row.status !== "completed" || !row.output) continue;
    try {
      switch (row.agentId) {
        case "research": saved.research = JSON.parse(row.output) as { text: string; sources: WebSource[] }; break;
        case "fact_checker": saved.fact_checker = JSON.parse(row.output) as string; break;
        case "citation": saved.citation = JSON.parse(row.output) as CitationData[]; break;
        case "summarizer": saved.summarizer = JSON.parse(row.output) as SummaryData; break;
        case "presentation": saved.presentation = JSON.parse(row.output) as SlideData[]; break;
        case "mindmap": saved.mindmap = JSON.parse(row.output) as MindmapNodeData; break;
        case "report": saved.report = JSON.parse(row.output) as ReportData; break;
      }
    } catch { /* ignore malformed output */ }
  }

  const newResumeCount = (session.resumeCount ?? 0) + 1;

  // Reset session to running
  await updateSession(sessionId, {
    status: "running",
    errorMessage: null,
    overallProgress: Math.round((startFromIndex / AGENT_ORDER.length) * 100),
    resumeCount: newResumeCount,
  });

  // Reset non-completed agents to idle
  for (let i = startFromIndex; i < AGENT_ORDER.length; i++) {
    await db
      .update(agentStatusesTable)
      .set({ status: "idle", errorMessage: null, progress: null, output: null, startedAt: null, completedAt: null })
      .where(and(eq(agentStatusesTable.sessionId, sessionId), eq(agentStatusesTable.agentId, AGENT_ORDER[i])));

    emit(sessionId, {
      type: "agent_update",
      agentId: AGENT_ORDER[i],
      name: AGENT_NAMES[AGENT_ORDER[i]],
      status: "idle",
      progress: null,
    });
  }

  emit(sessionId, { type: "session_resumed", resumeCount: newResumeCount, startFrom: AGENT_ORDER[startFromIndex] });

  try {
    await runPipeline(sessionId, session.query, startFromIndex, saved);
  } catch (err) {
    logger.error({ sessionId, err }, "Resume orchestration failed");
    const errMsg = err instanceof Error ? err.message : String(err);
    let cleanMsg = errMsg;
    try {
      const parsed = JSON.parse(errMsg.match(/\{.*\}/s)?.[0] ?? "{}") as { error?: { message?: string; code?: number } };
      if (parsed?.error?.message) cleanMsg = `Gemini API error (${parsed.error.code ?? "?"}): ${parsed.error.message}`;
    } catch { /* keep raw */ }
    await updateSession(sessionId, { status: "failed", errorMessage: cleanMsg });
    emit(sessionId, { type: "error", message: cleanMsg });
  }
}
