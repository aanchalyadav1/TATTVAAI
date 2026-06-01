# Tattva AI

A multi-agent research assistant that converts a user query into comprehensive research outputs including reports, presentations, citations, summaries, and mind maps — powered by Ollama (qwen3:8b), zero external AI dependencies.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/tattva run dev` — run the frontend (port 24973)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string
- Optional env: `OLLAMA_HOST` — Ollama server URL (default: `http://localhost:11434`)
- Optional env: `OLLAMA_MODEL` — model name (default: `qwen3:8b`)

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React + Vite, Tailwind CSS, Framer Motion, shadcn/ui, wouter
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- AI: Ollama (qwen3:8b) — no OpenAI, no API keys needed
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `lib/api-spec/openapi.yaml` — OpenAPI contract (source of truth)
- `lib/db/src/schema/research.ts` — DB schema: sessions, agent_statuses, research_results
- `artifacts/api-server/src/lib/ollama.ts` — Ollama client + `generate()` helper
- `artifacts/api-server/src/lib/orchestrator.ts` — Multi-agent workflow orchestrator + SSE emitter registry
- `artifacts/api-server/src/routes/research.ts` — All research API routes incl. SSE stream endpoint
- `artifacts/tattva/src/` — React frontend (5 pages)

## Architecture decisions

- **Ollama instead of OpenAI**: All 7 agents call `qwen3:8b` via the `ollama` npm package. `OLLAMA_HOST` env var controls the server URL.
- **SSE for real-time progress**: `/api/research/sessions/:id/stream` streams agent status events. Frontend connects with raw `fetch` + `ReadableStream` (not generated hooks). An in-memory emitter registry maps session IDs to connected clients.
- **Sequential agent pipeline**: Research → Fact Checker → Citation → Summarizer → Presentation → Mindmap → Report. Each agent updates its status in the DB and emits SSE events as it goes.
- **Results persisted in JSONB**: Full agent outputs stored as JSONB columns in `research_results` table. Individual result endpoints (`/citations`, `/mindmap`, etc.) read from this single table.
- **Export as JSON data URL**: Export endpoint packages results as base64-encoded JSON data URL (format parameter accepted for future real PDF/PPTX generation).

## Product

- **Landing page** (`/`): Hero with animated tagline, query input that launches research, stats display
- **Workspace** (`/workspace`): Agent Activity Dashboard with 7 animated agent nodes, real-time SSE progress bar, results panel
- **Sessions** (`/sessions`): History of all research sessions with status badges
- **Results** (`/results/:id`): Tabbed view — Summary, Citations, Mindmap, Report, Presentation
- **Export Center** (`/export/:id`): Download research in PDF, PPTX, DOCX, JSON formats

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- `ollama` package uses named export: `import { Ollama } from "ollama"` — NOT `import Ollama from "ollama"` (default import fails with "not a constructor")
- SSE endpoint must not use Orval-generated hooks; use raw `fetch` + `ReadableStream` on the client
- Ollama must be running locally (`ollama serve`) with `qwen3:8b` pulled (`ollama pull qwen3:8b`) for AI features to work

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
