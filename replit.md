# Tattva AI

A multi-agent research assistant that converts a user query into comprehensive research outputs — powered by **Gemini 2.5 Flash** with **real Google Search grounding**. Zero Ollama, zero local LLM requirement.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/tattva run dev` — run the frontend
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)

## Required Environment Variables

| Variable | Description |
|---|---|
| `DATABASE_URL` | Postgres connection string (auto-provided by Replit DB) |
| `GEMINI_API_KEY` | Google Gemini API key — powers all 7 agents |

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React + Vite, Tailwind CSS, Framer Motion, shadcn/ui, wouter
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- AI: Google Gemini 2.5 Flash (`@google/genai`) with Google Search grounding
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `lib/api-spec/openapi.yaml` — OpenAPI contract (source of truth)
- `lib/db/src/schema/research.ts` — DB schema: sessions, agent_statuses, research_results
- `artifacts/api-server/src/lib/gemini.ts` — Gemini client + `generate()` + `researchWithGrounding()`
- `artifacts/api-server/src/lib/orchestrator.ts` — Multi-agent workflow orchestrator + SSE emitter registry
- `artifacts/api-server/src/routes/research.ts` — All research API routes incl. SSE stream endpoint
- `artifacts/tattva/src/` — React frontend (5 pages)

## Architecture decisions

- **Gemini 2.5 Flash**: All 7 agents call `gemini-2.5-flash` via `@google/genai`. `GEMINI_API_KEY` env var is required.
- **Google Search Grounding (Research Agent)**: The Research Agent uses Gemini's built-in `googleSearch` tool, which returns real URLs with snippets from the live web. These `groundingChunks` (title + URI + snippet) are extracted and passed directly to the Citation Agent.
- **SSE for real-time progress**: `/api/research/sessions/:id/stream` streams agent status events. Frontend connects with raw `fetch` + `ReadableStream` (not Orval-generated hooks). An in-memory emitter registry maps session IDs to connected clients.
- **Sequential agent pipeline**: Research (grounded) → Fact Checker → Citation (real URLs) → Summarizer → Presentation → Mindmap → Report. Each agent updates its status in the DB and emits SSE events as it goes.
- **Results persisted in JSONB**: Full agent outputs stored as JSONB columns in `research_results` table.
- **Export as JSON data URL**: Export endpoint packages results as base64-encoded JSON data URL (format parameter accepted for future real PDF/PPTX generation).

## Product — 5 pages

- **Landing page** (`/`): Hero with animated tagline, query input that launches research, stats display
- **Workspace** (`/workspace`): Agent Activity Dashboard with 7 animated agent nodes, real-time SSE progress bar, results panel
- **Sessions** (`/sessions`): History of all research sessions with status badges
- **Results** (`/results/:id`): Tabbed view — Executive Summary, Key Findings, Sources (real URLs), Citations, Mindmap, Presentation Slides, Full Report
- **Export Center** (`/export/:id`): Download research in PDF, PPTX, DOCX, JSON formats

## Deployment on Replit

1. **Database**: Replit auto-provisions PostgreSQL. `DATABASE_URL` is set automatically.
2. **Secrets**: Add `GEMINI_API_KEY` in Replit Secrets (already done if you see the app working).
3. **Push DB schema**: Run `pnpm --filter @workspace/db run push` once in the Shell to create tables.
4. **Deploy**: Click the **Deploy** button in Replit. The app will be live at your `.replit.app` domain.
   - The API server serves `/api/*`
   - The React frontend serves `/`
   - Both are routed through Replit's built-in reverse proxy — no extra config needed.

## Running Independently (ZIP export)

To run this project outside Replit:

```bash
# 1. Install pnpm
npm install -g pnpm

# 2. Install dependencies
pnpm install

# 3. Set environment variables
export DATABASE_URL="postgresql://user:pass@host:5432/dbname"
export GEMINI_API_KEY="your-gemini-api-key"

# 4. Push DB schema
pnpm --filter @workspace/db run push

# 5. Start API server (terminal 1)
pnpm --filter @workspace/api-server run dev

# 6. Start frontend (terminal 2)
pnpm --filter @workspace/tattva run dev
```

The frontend will be at `http://localhost:24973` and the API at `http://localhost:8080`.

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- `@google/genai` uses `ai.models.generateContent()` — not `ai.generateContent()` directly
- Google Search grounding requires `tools: [{ googleSearch: {} }]` in the config — it returns `groundingMetadata.groundingChunks` with real URLs
- SSE endpoint must not use Orval-generated hooks; use raw `fetch` + `ReadableStream` on the client
- `thinkingConfig: { thinkingBudget: 0 }` disables chain-of-thought to reduce latency and token costs

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
