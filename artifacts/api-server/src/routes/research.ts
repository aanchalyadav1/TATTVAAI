import { Router, type IRouter } from "express";
import { eq, count, avg, sql } from "drizzle-orm";
import { db } from "@workspace/db";
import {
  researchSessionsTable,
  agentStatusesTable,
  researchResultsTable,
} from "@workspace/db";
import {
  CreateSessionBody,
  GetSessionParams,
  DeleteSessionParams,
  GetAgentStatusesParams,
  GetResultsParams,
  GetCitationsParams,
  GetMindmapParams,
  GetReportParams,
  GetPresentationParams,
  ExportSessionParams,
  ExportSessionBody,
  CancelSessionParams,
  ResumeSessionParams,
} from "@workspace/api-zod";
import { runOrchestrator, resumeOrchestrator, registerEmitter } from "../lib/orchestrator";

const router: IRouter = Router();

// List sessions
router.get("/research/sessions", async (_req, res): Promise<void> => {
  const sessions = await db
    .select()
    .from(researchSessionsTable)
    .orderBy(sql`${researchSessionsTable.createdAt} DESC`);
  res.json(sessions.map(formatSession));
});

// Create session
router.post("/research/sessions", async (req, res): Promise<void> => {
  const parsed = CreateSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [session] = await db
    .insert(researchSessionsTable)
    .values({ query: parsed.data.query, status: "pending" })
    .returning();

  // Start orchestration async (don't await)
  runOrchestrator(session.id, session.query).catch((err) => {
    req.log.error({ err, sessionId: session.id }, "Orchestration error");
  });

  res.status(201).json(formatSession(session));
});

// Get session
router.get("/research/sessions/:id", async (req, res): Promise<void> => {
  const params = GetSessionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [session] = await db
    .select()
    .from(researchSessionsTable)
    .where(eq(researchSessionsTable.id, params.data.id));
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }
  res.json(formatSession(session));
});

// Delete session
router.delete("/research/sessions/:id", async (req, res): Promise<void> => {
  const params = DeleteSessionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [session] = await db
    .delete(researchSessionsTable)
    .where(eq(researchSessionsTable.id, params.data.id))
    .returning();
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }
  res.sendStatus(204);
});

// Get agent statuses
router.get("/research/sessions/:id/agents", async (req, res): Promise<void> => {
  const params = GetAgentStatusesParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [session] = await db
    .select({ id: researchSessionsTable.id })
    .from(researchSessionsTable)
    .where(eq(researchSessionsTable.id, params.data.id));
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }
  const agents = await db
    .select()
    .from(agentStatusesTable)
    .where(eq(agentStatusesTable.sessionId, params.data.id));
  res.json(agents.map(formatAgent));
});

// Get full results
router.get("/research/sessions/:id/results", async (req, res): Promise<void> => {
  const params = GetResultsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [session] = await db
    .select()
    .from(researchSessionsTable)
    .where(eq(researchSessionsTable.id, params.data.id));
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }
  const [result] = await db
    .select()
    .from(researchResultsTable)
    .where(eq(researchResultsTable.sessionId, params.data.id));

  res.json({
    sessionId: params.data.id,
    summary: result?.summaryJson ?? { executiveSummary: "Research in progress...", keyInsights: [] },
    citations: result?.citationsJson ?? [],
    mindmap: result?.mindmapJson ?? { root: { id: "root", label: session.query, children: [] } },
    report: result?.reportJson ?? { title: session.query, abstract: "", sections: [], conclusion: "" },
    presentation: result?.presentationJson ?? { title: session.query, slides: [] },
  });
});

// Get citations
router.get("/research/sessions/:id/citations", async (req, res): Promise<void> => {
  const params = GetCitationsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [result] = await db
    .select()
    .from(researchResultsTable)
    .where(eq(researchResultsTable.sessionId, params.data.id));
  res.json((result?.citationsJson as unknown[]) ?? []);
});

// Get mindmap
router.get("/research/sessions/:id/mindmap", async (req, res): Promise<void> => {
  const params = GetMindmapParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [result] = await db
    .select()
    .from(researchResultsTable)
    .where(eq(researchResultsTable.sessionId, params.data.id));
  const [session] = await db
    .select()
    .from(researchSessionsTable)
    .where(eq(researchSessionsTable.id, params.data.id));
  res.json(result?.mindmapJson ?? { root: { id: "root", label: session?.query ?? "Research", children: [] } });
});

// Get report
router.get("/research/sessions/:id/report", async (req, res): Promise<void> => {
  const params = GetReportParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [result] = await db
    .select()
    .from(researchResultsTable)
    .where(eq(researchResultsTable.sessionId, params.data.id));
  const [session] = await db
    .select()
    .from(researchSessionsTable)
    .where(eq(researchSessionsTable.id, params.data.id));
  res.json(result?.reportJson ?? { title: session?.query ?? "Research Report", abstract: "", sections: [], conclusion: "" });
});

// Get presentation
router.get("/research/sessions/:id/presentation", async (req, res): Promise<void> => {
  const params = GetPresentationParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [result] = await db
    .select()
    .from(researchResultsTable)
    .where(eq(researchResultsTable.sessionId, params.data.id));
  const [session] = await db
    .select()
    .from(researchSessionsTable)
    .where(eq(researchSessionsTable.id, params.data.id));
  res.json(result?.presentationJson ?? { title: session?.query ?? "Research Presentation", slides: [] });
});

// Export session
router.post("/research/sessions/:id/export", async (req, res): Promise<void> => {
  const params = ExportSessionParams.safeParse(req.params);
  const body = ExportSessionBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "Invalid request" });
    return;
  }

  const [result] = await db
    .select()
    .from(researchResultsTable)
    .where(eq(researchResultsTable.sessionId, params.data.id));

  const format = body.data.format;
  const filename = `tattva-research-${params.data.id.slice(0, 8)}.${format}`;

  // For JSON export, return the actual data as base64
  const data = {
    sessionId: params.data.id,
    summary: result?.summaryJson,
    citations: result?.citationsJson,
    mindmap: result?.mindmapJson,
    report: result?.reportJson,
    presentation: result?.presentationJson,
    exportedAt: new Date().toISOString(),
  };

  const downloadUrl = `data:application/json;base64,${Buffer.from(JSON.stringify(data, null, 2)).toString("base64")}`;

  res.json({
    format,
    downloadUrl,
    filename,
    generatedAt: new Date().toISOString(),
  });
});

// Cancel session
router.post("/research/sessions/:id/cancel", async (req, res): Promise<void> => {
  const params = CancelSessionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [session] = await db
    .update(researchSessionsTable)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(eq(researchSessionsTable.id, params.data.id))
    .returning();
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }
  res.json(formatSession(session));
});

// Resume failed session from last successful agent
router.post("/research/sessions/:id/resume", async (req, res): Promise<void> => {
  const params = ResumeSessionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [session] = await db
    .select()
    .from(researchSessionsTable)
    .where(eq(researchSessionsTable.id, params.data.id));

  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }
  if (session.status !== "failed") {
    res.status(400).json({ error: `Session is not in a failed state (current: ${session.status})` });
    return;
  }

  // Return immediately, resume runs in background
  const updated = await db
    .update(researchSessionsTable)
    .set({ status: "running", updatedAt: new Date() })
    .where(eq(researchSessionsTable.id, params.data.id))
    .returning();

  res.json(formatSession(updated[0]));

  // Fire-and-forget
  resumeOrchestrator(params.data.id).catch((err) => {
    req.log.error({ err, sessionId: params.data.id }, "Resume orchestrator failed");
  });
});

// SSE stream endpoint
router.get("/research/sessions/:id/stream", async (req, res): Promise<void> => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

  const [session] = await db
    .select()
    .from(researchSessionsTable)
    .where(eq(researchSessionsTable.id, id));

  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.flushHeaders();

  // Send current status immediately
  res.write(`data: ${JSON.stringify({ type: "session_update", status: session.status, overallProgress: session.overallProgress })}\n\n`);

  if (session.status === "completed" || session.status === "failed" || session.status === "cancelled") {
    res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
    res.end();
    return;
  }

  const removeEmitter = registerEmitter(id, (event) => {
    try {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
      if (event["type"] === "done" || event["type"] === "error") {
        setTimeout(() => res.end(), 500);
      }
    } catch {
      // client disconnected
    }
  });

  // Heartbeat every 15s
  const heartbeat = setInterval(() => {
    try {
      res.write(`: heartbeat\n\n`);
    } catch {
      clearInterval(heartbeat);
    }
  }, 15000);

  req.on("close", () => {
    clearInterval(heartbeat);
    removeEmitter();
  });
});

// Stats
router.get("/research/stats", async (_req, res): Promise<void> => {
  const [total] = await db.select({ count: count() }).from(researchSessionsTable);
  const [completed] = await db
    .select({ count: count() })
    .from(researchSessionsTable)
    .where(eq(researchSessionsTable.status, "completed"));
  const [failed] = await db
    .select({ count: count() })
    .from(researchSessionsTable)
    .where(eq(researchSessionsTable.status, "failed"));
  const [running] = await db
    .select({ count: count() })
    .from(researchSessionsTable)
    .where(eq(researchSessionsTable.status, "running"));

  const completedSessions = await db
    .select({
      createdAt: researchSessionsTable.createdAt,
      completedAt: researchSessionsTable.completedAt,
    })
    .from(researchSessionsTable)
    .where(eq(researchSessionsTable.status, "completed"));

  const avgMs =
    completedSessions.length > 0
      ? completedSessions.reduce((sum, s) => {
          const diff = s.completedAt ? s.completedAt.getTime() - s.createdAt.getTime() : 0;
          return sum + diff;
        }, 0) / completedSessions.length
      : null;

  res.json({
    totalSessions: total.count,
    completedSessions: completed.count,
    failedSessions: failed.count,
    runningSession: running.count,
    averageCompletionTimeMs: avgMs ? Math.round(avgMs) : null,
  });
});

function formatSession(s: typeof researchSessionsTable.$inferSelect) {
  return {
    id: s.id,
    query: s.query,
    status: s.status,
    overallProgress: s.overallProgress,
    resumeCount: s.resumeCount ?? 0,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt?.toISOString() ?? null,
    completedAt: s.completedAt?.toISOString() ?? null,
    errorMessage: s.errorMessage ?? null,
  };
}

function formatAgent(a: typeof agentStatusesTable.$inferSelect) {
  return {
    agentId: a.agentId,
    name: a.name,
    status: a.status,
    progress: a.progress,
    startedAt: a.startedAt?.toISOString() ?? null,
    completedAt: a.completedAt?.toISOString() ?? null,
    errorMessage: a.errorMessage ?? null,
    output: a.output ?? null,
  };
}

export default router;
