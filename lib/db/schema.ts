import type { Edge } from "@xyflow/react"
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import type { StepNodeType } from "@/features/workflows/nodes/node-registry"
import type { RunStep } from "@/features/workflows/tasks/run-workflow"

// Canonical, server-readable snapshot of the flow. Mirrors React Flow's own
// shape 1:1 so a future executor can read it without remapping. Persisted by the
// Run action; the live editing copy still lives in the Liveblocks room.
export type WorkflowGraph = { nodes: StepNodeType[]; edges: Edge[] }

export const workflows = pgTable("workflows", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: text("org_id").notNull(),
  name: text("name").notNull(),
  graph: jsonb("graph").$type<WorkflowGraph>(),
  // The assistant's running notes on what the user needs this workflow to do.
  assistantBrief: text("assistant_brief"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
})

export type Workflow = typeof workflows.$inferSelect

export type WorkflowAssistantRole = "user" | "assistant"

// One turn in a workflow's assistant thread. Assistant turns may carry the
// graph they proposed so the panel can still preview/apply it after a reload.
export const workflowAssistantMessages = pgTable(
  "workflow_assistant_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => workflows.id, { onDelete: "cascade" }),
    userId: text("user_id"),
    role: text("role").$type<WorkflowAssistantRole>().notNull(),
    content: text("content").notNull(),
    proposedGraph: jsonb("proposed_graph").$type<WorkflowGraph>(),
    issues: jsonb("issues").$type<string[]>(),
    applied: boolean("applied").notNull().default(false),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("workflow_assistant_messages_workflow_created_idx").on(
      table.workflowId,
      table.createdAt
    ),
  ]
)

export type WorkflowAssistantMessage =
  typeof workflowAssistantMessages.$inferSelect

export const workflowCopies = pgTable(
  "workflow_copies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => workflows.id, { onDelete: "cascade" }),
    graph: jsonb("graph").$type<WorkflowGraph>().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("workflow_copies_expires_idx").on(table.expiresAt)]
)

export const workflowSchedules = pgTable(
  "workflow_schedules",
  {
    workflowId: uuid("workflow_id")
      .primaryKey()
      .references(() => workflows.id, { onDelete: "cascade" }),
    orgId: text("org_id").notNull(),
    time: text("time").notNull(),
    timezone: text("timezone").notNull(),
    weekday: integer("weekday"),
    startDate: date("start_date"),
    once: boolean("once").notNull().default(false),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }),
    authorizedBy: text("authorized_by"),
    development: boolean("development"),
    version: uuid("version").notNull().defaultRandom(),
    lastSkippedReason: text("last_skipped_reason"),
  },
  (table) => [index("workflow_schedules_due_idx").on(table.nextRunAt)]
)

export type WorkflowSchedule = typeof workflowSchedules.$inferSelect

export type WorkflowRunStatus =
  "executing" | "completed" | "failed" | "cancelled"

// One row per Trigger.dev run, written by the run task as it progresses. This is
// the durable history the console reads after a run scrolls out of Trigger's
// realtime window — it carries the same step list the live run publishes.
export const workflowRuns = pgTable(
  "workflow_runs",
  {
    // The Trigger.dev run id. Not generated locally so the task can upsert by it.
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => workflows.id, { onDelete: "cascade" }),
    status: text("status").$type<WorkflowRunStatus>().notNull(),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    steps: jsonb("steps").$type<RunStep[]>(),
    browserbaseSessionId: text("browserbase_session_id"),
    error: text("error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    finishedAt: timestamp("finished_at"),
  },
  (table) => [
    index("workflow_runs_workflow_created_idx").on(
      table.workflowId,
      table.createdAt
    ),
    index("workflow_runs_org_session_idx").on(
      table.orgId,
      table.browserbaseSessionId
    ),
  ]
)

export type WorkflowRun = typeof workflowRuns.$inferSelect
