import { pgTable, text, integer, timestamp, uuid, jsonb } from "drizzle-orm/pg-core";

export const researchSessionsTable = pgTable("research_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  query: text("query").notNull(),
  status: text("status").notNull().default("pending"),
  overallProgress: integer("overall_progress"),
  resumeCount: integer("resume_count").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at"),
  completedAt: timestamp("completed_at"),
  errorMessage: text("error_message"),
});

export const agentStatusesTable = pgTable("agent_statuses", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id")
    .notNull()
    .references(() => researchSessionsTable.id, { onDelete: "cascade" }),
  agentId: text("agent_id").notNull(),
  name: text("name").notNull(),
  status: text("status").notNull().default("idle"),
  progress: integer("progress"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  errorMessage: text("error_message"),
  output: text("output"),
});

export const researchResultsTable = pgTable("research_results", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id")
    .notNull()
    .references(() => researchSessionsTable.id, { onDelete: "cascade" }),
  summaryJson: jsonb("summary_json"),
  citationsJson: jsonb("citations_json"),
  mindmapJson: jsonb("mindmap_json"),
  reportJson: jsonb("report_json"),
  presentationJson: jsonb("presentation_json"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type ResearchSession = typeof researchSessionsTable.$inferSelect;
export type InsertResearchSession = typeof researchSessionsTable.$inferInsert;
export type AgentStatus = typeof agentStatusesTable.$inferSelect;
export type InsertAgentStatus = typeof agentStatusesTable.$inferInsert;
export type ResearchResult = typeof researchResultsTable.$inferSelect;
export type InsertResearchResult = typeof researchResultsTable.$inferInsert;
