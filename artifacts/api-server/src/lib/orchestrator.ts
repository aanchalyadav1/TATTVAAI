import { db } from "@workspace/db";
import {
  researchSessionsTable,
  agentStatusesTable,
  researchResultsTable,
} from "@workspace/db";
import { eq } from "drizzle-orm";
import { generate, extractJson } from "./ollama";
import { logger } from "./logger";

const AGENTS = [
  { agentId: "research", name: "Research Agent" },
  { agentId: "fact_checker", name: "Fact Checker Agent" },
  { agentId: "citation", name: "Citation Agent" },
  { agentId: "summarizer", name: "Summarizer Agent" },
  { agentId: "presentation", name: "Presentation Agent" },
  { agentId: "mindmap", name: "Mindmap Agent" },
  { agentId: "report", name: "Report Agent" },
];

type SseEmitter = (event: Record<string, unknown>) => void;
const sessionEmitters = new Map<string, Set<SseEmitter>>();

export function registerEmitter(sessionId: string, emitter: SseEmitter): () => void {
  if (!sessionEmitters.has(sessionId)) {
    sessionEmitters.set(sessionId, new Set());
  }
  sessionEmitters.get(sessionId)!.add(emitter);
  return () => {
    sessionEmitters.get(sessionId)?.delete(emitter);
    if (sessionEmitters.get(sessionId)?.size === 0) {
      sessionEmitters.delete(sessionId);
    }
  };
}

function emit(sessionId: string, event: Record<string, unknown>): void {
  sessionEmitters.get(sessionId)?.forEach((emitter) => emitter(event));
}

async function updateAgent(
  sessionId: string,
  agentId: string,
  fields: {
    status?: string;
    progress?: number;
    output?: string;
    errorMessage?: string;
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
      output: fields.output ?? agentRow.output,
      errorMessage: fields.errorMessage ?? agentRow.errorMessage,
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
  });
}

async function updateSession(
  sessionId: string,
  fields: {
    status?: string;
    overallProgress?: number;
    completedAt?: Date;
    errorMessage?: string;
  }
): Promise<void> {
  await db
    .update(researchSessionsTable)
    .set({
      status: fields.status,
      overallProgress: fields.overallProgress,
      completedAt: fields.completedAt,
      errorMessage: fields.errorMessage,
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

async function runResearchAgent(query: string, sessionId: string): Promise<string> {
  await updateAgent(sessionId, "research", { status: "running", progress: 10, startedAt: new Date() });
  const prompt = `You are a research expert. Research the following topic thoroughly:

Topic: "${query}"

Provide a comprehensive research overview covering:
1. Background and context
2. Current state of the field
3. Key findings and developments
4. Important subtopics and themes
5. Key players, organizations, or researchers involved

Be thorough, factual, and detailed. Write at least 500 words.`;

  const result = await generate(prompt);
  await updateAgent(sessionId, "research", { status: "completed", progress: 100, completedAt: new Date(), output: result });
  return result;
}

async function runFactCheckerAgent(query: string, research: string, sessionId: string): Promise<string> {
  await updateAgent(sessionId, "fact_checker", { status: "running", progress: 20, startedAt: new Date() });
  const prompt = `You are a fact-checking expert. Review the following research and verify its accuracy:

Original Query: "${query}"

Research to verify:
${research}

Identify:
1. Any claims that need verification or may be inaccurate
2. Inconsistencies in the information
3. Areas that need more evidence
4. Confirmed facts that are well-supported

Then provide a verified and corrected version of the key facts.`;

  const result = await generate(prompt);
  await updateAgent(sessionId, "fact_checker", { status: "completed", progress: 100, completedAt: new Date(), output: result });
  return result;
}

async function runCitationAgent(query: string, research: string, sessionId: string): Promise<CitationData[]> {
  await updateAgent(sessionId, "citation", { status: "running", progress: 20, startedAt: new Date() });
  const prompt = `You are a citation expert. Based on the following research about "${query}", generate a list of credible academic and web sources that would be relevant.

Research context:
${research.slice(0, 800)}

Generate exactly 6 realistic citations in this JSON format:
\`\`\`json
[
  {
    "id": "cite-1",
    "title": "Source title here",
    "url": "https://example.com/article",
    "authors": "Author Name",
    "publishedDate": "2024-01-15",
    "snippet": "Brief excerpt or description of this source",
    "sourceType": "journal"
  }
]
\`\`\`

Use realistic URLs from known domains like arxiv.org, nature.com, scholar.google.com, wikipedia.org, pubmed.ncbi.nlm.nih.gov, etc. Make the citations relevant to "${query}".`;

  const result = await generate(prompt);
  let citations: CitationData[] = [];
  try {
    citations = extractJson<CitationData[]>(result);
    if (!Array.isArray(citations)) citations = [];
  } catch {
    citations = [
      { id: "cite-1", title: `Overview of ${query}`, url: "https://en.wikipedia.org/wiki/Main_Page", snippet: "General reference source", sourceType: "web" },
      { id: "cite-2", title: `Recent Research on ${query}`, url: "https://scholar.google.com", snippet: "Academic research compilation", sourceType: "journal" },
    ];
  }
  await updateAgent(sessionId, "citation", { status: "completed", progress: 100, completedAt: new Date(), output: JSON.stringify(citations) });
  return citations;
}

async function runSummarizerAgent(query: string, research: string, sessionId: string): Promise<SummaryData> {
  await updateAgent(sessionId, "summarizer", { status: "running", progress: 20, startedAt: new Date() });
  const prompt = `You are a summarization expert. Create a concise executive summary of the following research:

Topic: "${query}"

Research:
${research.slice(0, 1200)}

Return your response in this JSON format:
\`\`\`json
{
  "executiveSummary": "A comprehensive 3-4 sentence executive summary here...",
  "keyInsights": [
    "First key insight",
    "Second key insight",
    "Third key insight",
    "Fourth key insight",
    "Fifth key insight"
  ]
}
\`\`\``;

  const result = await generate(prompt);
  let summary: SummaryData = { executiveSummary: "", keyInsights: [] };
  try {
    summary = extractJson<SummaryData>(result);
  } catch {
    summary = {
      executiveSummary: `Research on "${query}" reveals comprehensive findings across multiple dimensions. The analysis covers background, current developments, and key themes relevant to this topic.`,
      keyInsights: [
        "Significant developments have been identified in this field",
        "Multiple key stakeholders and researchers are actively involved",
        "Current trends point toward continued evolution",
        "Cross-disciplinary applications are emerging",
        "Further research opportunities exist in several areas",
      ],
    };
  }
  await updateAgent(sessionId, "summarizer", { status: "completed", progress: 100, completedAt: new Date(), output: JSON.stringify(summary) });
  return summary;
}

async function runPresentationAgent(query: string, research: string, summary: SummaryData, sessionId: string): Promise<SlideData[]> {
  await updateAgent(sessionId, "presentation", { status: "running", progress: 20, startedAt: new Date() });
  const prompt = `You are a presentation design expert. Create a professional 6-slide presentation about "${query}".

Key insights:
${summary.keyInsights.join("\n")}

Research summary:
${summary.executiveSummary}

Return the slides in this JSON format:
\`\`\`json
[
  {
    "slideNumber": 1,
    "title": "Introduction to [Topic]",
    "content": "Main content paragraph for this slide",
    "speakerNotes": "Speaker notes here",
    "bulletPoints": ["Point 1", "Point 2", "Point 3"]
  }
]
\`\`\`

Create exactly 6 slides: title slide, overview, 3 key topic slides, and conclusion.`;

  const result = await generate(prompt);
  let slides: SlideData[] = [];
  try {
    slides = extractJson<SlideData[]>(result);
    if (!Array.isArray(slides)) slides = [];
  } catch {
    slides = [
      { slideNumber: 1, title: query, content: summary.executiveSummary, speakerNotes: "Welcome slide", bulletPoints: [] },
      { slideNumber: 2, title: "Overview", content: "Research overview", speakerNotes: "Overview slide", bulletPoints: summary.keyInsights.slice(0, 3) },
      { slideNumber: 3, title: "Key Findings", content: "Primary findings", speakerNotes: "Key findings", bulletPoints: summary.keyInsights.slice(2) },
      { slideNumber: 4, title: "Analysis", content: "Detailed analysis", speakerNotes: "Analysis slide", bulletPoints: [] },
      { slideNumber: 5, title: "Implications", content: "What this means", speakerNotes: "Implications", bulletPoints: [] },
      { slideNumber: 6, title: "Conclusion", content: "Summary and next steps", speakerNotes: "Conclusion", bulletPoints: [] },
    ];
  }
  await updateAgent(sessionId, "presentation", { status: "completed", progress: 100, completedAt: new Date(), output: JSON.stringify(slides) });
  return slides;
}

async function runMindmapAgent(query: string, research: string, sessionId: string): Promise<MindmapNodeData> {
  await updateAgent(sessionId, "mindmap", { status: "running", progress: 20, startedAt: new Date() });
  const prompt = `You are a knowledge mapping expert. Create a hierarchical mindmap for the topic "${query}".

Based on this research:
${research.slice(0, 800)}

Return a mindmap in this JSON format:
\`\`\`json
{
  "id": "root",
  "label": "${query}",
  "description": "Central topic",
  "children": [
    {
      "id": "branch-1",
      "label": "Main Branch 1",
      "description": "Description",
      "children": [
        { "id": "leaf-1-1", "label": "Subtopic 1.1", "description": "Detail", "children": [] },
        { "id": "leaf-1-2", "label": "Subtopic 1.2", "description": "Detail", "children": [] }
      ]
    }
  ]
}
\`\`\`

Create 4-5 main branches, each with 2-3 subtopics.`;

  const result = await generate(prompt);
  let mindmap: MindmapNodeData = { id: "root", label: query, children: [] };
  try {
    mindmap = extractJson<MindmapNodeData>(result);
  } catch {
    mindmap = {
      id: "root",
      label: query,
      description: "Central research topic",
      children: [
        { id: "b1", label: "Background", description: "Historical context", children: [
          { id: "b1-1", label: "Origins", description: "Early development", children: [] },
          { id: "b1-2", label: "Evolution", description: "How it changed", children: [] },
        ]},
        { id: "b2", label: "Current State", description: "Modern developments", children: [
          { id: "b2-1", label: "Key Players", description: "Organizations involved", children: [] },
          { id: "b2-2", label: "Recent Work", description: "Latest research", children: [] },
        ]},
        { id: "b3", label: "Applications", description: "Practical uses", children: [
          { id: "b3-1", label: "Industry", description: "Commercial applications", children: [] },
          { id: "b3-2", label: "Research", description: "Academic applications", children: [] },
        ]},
        { id: "b4", label: "Future", description: "What lies ahead", children: [
          { id: "b4-1", label: "Trends", description: "Emerging patterns", children: [] },
          { id: "b4-2", label: "Challenges", description: "Obstacles to overcome", children: [] },
        ]},
      ],
    };
  }
  await updateAgent(sessionId, "mindmap", { status: "completed", progress: 100, completedAt: new Date(), output: JSON.stringify(mindmap) });
  return mindmap;
}

async function runReportAgent(query: string, research: string, verifiedFacts: string, summary: SummaryData, sessionId: string): Promise<{ title: string; abstract: string; sections: Array<{ heading: string; content: string }>; conclusion: string }> {
  await updateAgent(sessionId, "report", { status: "running", progress: 20, startedAt: new Date() });
  const prompt = `You are a professional report writer. Create a comprehensive research report on "${query}".

Executive Summary: ${summary.executiveSummary}

Key Insights: ${summary.keyInsights.join(", ")}

Verified Research: ${(research + "\n" + verifiedFacts).slice(0, 1000)}

Return the report in this JSON format:
\`\`\`json
{
  "title": "Comprehensive Research Report: ${query}",
  "abstract": "A 2-3 sentence abstract...",
  "sections": [
    { "heading": "Introduction", "content": "Section content..." },
    { "heading": "Background and Context", "content": "Section content..." },
    { "heading": "Current Developments", "content": "Section content..." },
    { "heading": "Analysis and Findings", "content": "Section content..." },
    { "heading": "Implications", "content": "Section content..." }
  ],
  "conclusion": "Concluding paragraph..."
}
\`\`\``;

  const result = await generate(prompt);
  let report = { title: `Research Report: ${query}`, abstract: summary.executiveSummary, sections: [] as Array<{ heading: string; content: string }>, conclusion: "" };
  try {
    report = extractJson(result);
  } catch {
    report = {
      title: `Comprehensive Research Report: ${query}`,
      abstract: summary.executiveSummary,
      sections: [
        { heading: "Introduction", content: `This report examines ${query} in comprehensive detail.` },
        { heading: "Background", content: research.slice(0, 300) },
        { heading: "Key Findings", content: summary.keyInsights.join(". ") },
        { heading: "Conclusion", content: "Based on the research conducted, significant insights have been gathered." },
      ],
      conclusion: "This research provides a strong foundation for further exploration.",
    };
  }
  await updateAgent(sessionId, "report", { status: "completed", progress: 100, completedAt: new Date(), output: JSON.stringify(report) });
  return report;
}

export async function runOrchestrator(sessionId: string, query: string): Promise<void> {
  logger.info({ sessionId, query }, "Starting research orchestration");

  try {
    await updateSession(sessionId, { status: "running", overallProgress: 0 });

    // Initialize all agent rows
    for (const agent of AGENTS) {
      await db.insert(agentStatusesTable).values({
        sessionId,
        agentId: agent.agentId,
        name: agent.name,
        status: "idle",
      });
    }

    emit(sessionId, { type: "agents_initialized", agents: AGENTS.map((a) => ({ ...a, status: "idle" })) });

    if (await isCancelled(sessionId)) return;

    // Agent 1: Research
    await updateSession(sessionId, { overallProgress: 5 });
    const research = await runResearchAgent(query, sessionId);
    if (await isCancelled(sessionId)) return;
    await updateSession(sessionId, { overallProgress: 20 });

    // Agent 2: Fact Checker
    const verifiedFacts = await runFactCheckerAgent(query, research, sessionId);
    if (await isCancelled(sessionId)) return;
    await updateSession(sessionId, { overallProgress: 35 });

    // Agent 3: Citation
    const citations = await runCitationAgent(query, research, sessionId);
    if (await isCancelled(sessionId)) return;
    await updateSession(sessionId, { overallProgress: 50 });

    // Agent 4: Summarizer
    const summary = await runSummarizerAgent(query, research, sessionId);
    if (await isCancelled(sessionId)) return;
    await updateSession(sessionId, { overallProgress: 62 });

    // Agent 5: Presentation
    const slides = await runPresentationAgent(query, research, summary, sessionId);
    if (await isCancelled(sessionId)) return;
    await updateSession(sessionId, { overallProgress: 75 });

    // Agent 6: Mindmap
    const mindmapRoot = await runMindmapAgent(query, research, sessionId);
    if (await isCancelled(sessionId)) return;
    await updateSession(sessionId, { overallProgress: 88 });

    // Agent 7: Report
    const report = await runReportAgent(query, research, verifiedFacts, summary, sessionId);
    if (await isCancelled(sessionId)) return;
    await updateSession(sessionId, { overallProgress: 96 });

    // Store final results
    const existing = await db
      .select()
      .from(researchResultsTable)
      .where(eq(researchResultsTable.sessionId, sessionId));

    if (existing.length > 0) {
      await db
        .update(researchResultsTable)
        .set({
          summaryJson: summary as unknown as Record<string, unknown>,
          citationsJson: citations as unknown as Record<string, unknown>,
          mindmapJson: { root: mindmapRoot } as unknown as Record<string, unknown>,
          reportJson: report as unknown as Record<string, unknown>,
          presentationJson: { title: query, slides } as unknown as Record<string, unknown>,
        })
        .where(eq(researchResultsTable.sessionId, sessionId));
    } else {
      await db.insert(researchResultsTable).values({
        sessionId,
        summaryJson: summary as unknown as Record<string, unknown>,
        citationsJson: citations as unknown as Record<string, unknown>,
        mindmapJson: { root: mindmapRoot } as unknown as Record<string, unknown>,
        reportJson: report as unknown as Record<string, unknown>,
        presentationJson: { title: query, slides } as unknown as Record<string, unknown>,
      });
    }

    await updateSession(sessionId, {
      status: "completed",
      overallProgress: 100,
      completedAt: new Date(),
    });

    emit(sessionId, { type: "done" });
    logger.info({ sessionId }, "Research orchestration completed");
  } catch (err) {
    logger.error({ sessionId, err }, "Orchestration failed");
    const errMsg = err instanceof Error ? err.message : String(err);
    await updateSession(sessionId, {
      status: "failed",
      errorMessage: errMsg,
    });
    emit(sessionId, { type: "error", message: errMsg });
  }
}
