import { and, asc, desc, eq, gt, isNull, lt, lte, or } from "drizzle-orm"

import { db } from "@/lib/db"
import {
  WorkflowGraph,
  WorkflowRunStatus,
  workflowAssistantMessages,
  workflowCopies,
  workflowRuns,
  type WorkflowAssistantRole,
  type WorkflowSchedule,
  workflowSchedules,
  workflows,
} from "@/lib/db/schema"
import { validateGraph } from "@/features/workflows/lib/validate-graph"
import type { RunStep } from "@/features/workflows/tasks/run-workflow"
import type { ScheduleSettings } from "./lib/schedule"

export async function saveWorkflowGraph({
  orgId,
  id,
  graph,
}: {
  orgId: string
  id: string
  graph: WorkflowGraph
}) {
  const problems = validateGraph(graph)
  if (problems.length > 0) throw new Error(problems.join(" "))
  const [saved] = await db
    .update(workflows)
    .set({ graph, updatedAt: new Date() })
    .where(and(eq(workflows.id, id), eq(workflows.orgId, orgId)))
    .returning({ id: workflows.id })
  if (!saved) throw new Error("Workflow not found.")
}

export function listWorkflows(orgId: string, limit: number, offset = 0) {
  return db
    .select()
    .from(workflows)
    .where(eq(workflows.orgId, orgId))
    .orderBy(desc(workflows.createdAt), desc(workflows.id))
    .limit(limit)
    .offset(offset)
}

export async function getWorkflow(orgId: string, id: string) {
  const [workflow] = await db
    .select()
    .from(workflows)
    .where(and(eq(workflows.id, id), eq(workflows.orgId, orgId)))

  return workflow
}

export async function createWorkflow(orgId: string, name: string, id?: string) {
  const [workflow] = await db
    .insert(workflows)
    .values({ id, orgId, name })
    .returning()

  return workflow
}

export async function storeWorkflowCopy(
  userId: string,
  workflowId: string,
  graph: WorkflowGraph
) {
  const now = new Date()
  const [copy] = await db
    .insert(workflowCopies)
    .values({
      userId,
      workflowId,
      graph,
      expiresAt: new Date(now.getTime() + 30 * 60_000),
    })
    .returning({ id: workflowCopies.id })
  return copy.id
}

export async function deleteExpiredWorkflowCopies(now: Date) {
  await db.delete(workflowCopies).where(lt(workflowCopies.expiresAt, now))
}

export async function getWorkflowCopy(userId: string, id: string) {
  const [copy] = await db
    .select({
      graph: workflowCopies.graph,
      sourceOrgId: workflows.orgId,
      name: workflows.name,
    })
    .from(workflowCopies)
    .innerJoin(workflows, eq(workflows.id, workflowCopies.workflowId))
    .where(
      and(
        eq(workflowCopies.id, id),
        eq(workflowCopies.userId, userId),
        gt(workflowCopies.expiresAt, new Date())
      )
    )
  return copy
}

export async function updateWorkflowName({
  orgId,
  id,
  name,
}: {
  orgId: string
  id: string
  name: string
}) {
  const [workflow] = await db
    .update(workflows)
    .set({ name, updatedAt: new Date() })
    .where(and(eq(workflows.id, id), eq(workflows.orgId, orgId)))
    .returning()

  return workflow
}

export async function deleteWorkflow(orgId: string, id: string) {
  const [workflow] = await db
    .delete(workflows)
    .where(and(eq(workflows.id, id), eq(workflows.orgId, orgId)))
    .returning()

  return workflow
}

export async function getWorkflowSchedule(orgId: string, workflowId: string) {
  const [schedule] = await db
    .select()
    .from(workflowSchedules)
    .where(
      and(
        eq(workflowSchedules.orgId, orgId),
        eq(workflowSchedules.workflowId, workflowId)
      )
    )
  return schedule
}

export async function setWorkflowSchedule(
  orgId: string,
  workflowId: string,
  settings: ScheduleSettings,
  nextRunAt: Date,
  authorization: Pick<WorkflowSchedule, "authorizedBy" | "development">
) {
  const values = {
    ...settings,
    ...authorization,
    nextRunAt,
    version: crypto.randomUUID(),
    lastSkippedReason: null,
  }
  await db
    .insert(workflowSchedules)
    .values({ orgId, workflowId, ...values })
    .onConflictDoUpdate({
      target: workflowSchedules.workflowId,
      set: values,
      setWhere: eq(workflowSchedules.orgId, orgId),
    })
}

export async function disableWorkflowSchedule(
  orgId: string,
  workflowId: string
) {
  await db
    .delete(workflowSchedules)
    .where(
      and(
        eq(workflowSchedules.orgId, orgId),
        eq(workflowSchedules.workflowId, workflowId)
      )
    )
}

export function listDueWorkflowSchedules(now: Date, development: boolean) {
  return db
    .select()
    .from(workflowSchedules)
    .where(
      and(
        lte(workflowSchedules.nextRunAt, now),
        or(
          isNull(workflowSchedules.development),
          eq(workflowSchedules.development, development)
        )
      )
    )
    .orderBy(asc(workflowSchedules.nextRunAt))
    .limit(50)
}

export async function advanceWorkflowSchedule(
  schedule: WorkflowSchedule,
  nextRunAt: Date | null,
  lastSkippedReason: string | null
) {
  if (!schedule.nextRunAt) return
  await db
    .update(workflowSchedules)
    .set({ nextRunAt, lastSkippedReason })
    .where(
      and(
        eq(workflowSchedules.workflowId, schedule.workflowId),
        eq(workflowSchedules.version, schedule.version),
        eq(workflowSchedules.nextRunAt, schedule.nextRunAt)
      )
    )
}

// ---------------------------------------------------------------------------
// Run history
// ---------------------------------------------------------------------------

export function listWorkflowRuns(
  orgId: string,
  workflowId: string,
  limit = 50
) {
  return db
    .select()
    .from(workflowRuns)
    .where(
      and(
        eq(workflowRuns.orgId, orgId),
        eq(workflowRuns.workflowId, workflowId)
      )
    )
    .orderBy(desc(workflowRuns.createdAt))
    .limit(limit)
}

// The task upserts on its own run id, so a retry resets the row rather than
// creating a duplicate.
export async function startWorkflowRun({
  id,
  orgId,
  workflowId,
  scheduledFor,
}: {
  id: string
  orgId: string
  workflowId: string
  scheduledFor?: Date
}) {
  await db
    .insert(workflowRuns)
    .values({ id, orgId, workflowId, scheduledFor, status: "executing" })
    .onConflictDoUpdate({
      target: workflowRuns.id,
      set: {
        status: "executing",
        steps: null,
        error: null,
        finishedAt: null,
      },
    })
}

// Called the moment the Browserbase session opens so a live session can be
// authorised against the owning org before the run finishes.
export async function attachRunSession({
  id,
  browserbaseSessionId,
}: {
  id: string
  browserbaseSessionId: string
}) {
  await db
    .update(workflowRuns)
    .set({ browserbaseSessionId })
    .where(eq(workflowRuns.id, id))
}

export async function finishWorkflowRun({
  id,
  status,
  steps,
  browserbaseSessionId,
  error,
}: {
  id: string
  status: WorkflowRunStatus
  steps?: RunStep[]
  browserbaseSessionId?: string
  error?: string
}) {
  await db
    .update(workflowRuns)
    .set({
      status,
      steps,
      browserbaseSessionId,
      error,
      finishedAt: new Date(),
    })
    .where(eq(workflowRuns.id, id))
}

export async function getRunBySession(orgId: string, sessionId: string) {
  const [run] = await db
    .select()
    .from(workflowRuns)
    .where(
      and(
        eq(workflowRuns.orgId, orgId),
        eq(workflowRuns.browserbaseSessionId, sessionId)
      )
    )

  return run
}

// ---------------------------------------------------------------------------
// Assistant thread
// ---------------------------------------------------------------------------

export async function listAssistantMessages(
  orgId: string,
  workflowId: string,
  limit = 100
) {
  // Fetch the newest messages, then flip to chronological order so a long
  // thread still shows the most recent conversation history.
  const rows = await db
    .select()
    .from(workflowAssistantMessages)
    .where(
      and(
        eq(workflowAssistantMessages.orgId, orgId),
        eq(workflowAssistantMessages.workflowId, workflowId)
      )
    )
    .orderBy(
      desc(workflowAssistantMessages.createdAt),
      desc(workflowAssistantMessages.id)
    )
    .limit(limit)
  return rows.reverse()
}

export async function addAssistantMessage({
  orgId,
  workflowId,
  userId,
  role,
  content,
  proposedGraph,
  issues,
}: {
  orgId: string
  workflowId: string
  userId: string | null
  role: WorkflowAssistantRole
  content: string
  proposedGraph?: WorkflowGraph | null
  issues?: string[] | null
}) {
  const [message] = await db
    .insert(workflowAssistantMessages)
    .values({
      orgId,
      workflowId,
      userId,
      role,
      content,
      proposedGraph: proposedGraph ?? null,
      issues: issues ?? null,
    })
    .returning()
  return message
}

export async function markAssistantMessageApplied(
  orgId: string,
  id: string
) {
  const [message] = await db
    .update(workflowAssistantMessages)
    .set({ applied: true })
    .where(
      and(
        eq(workflowAssistantMessages.id, id),
        eq(workflowAssistantMessages.orgId, orgId)
      )
    )
    .returning({ id: workflowAssistantMessages.id })
  return message
}

export async function updateWorkflowBrief(
  orgId: string,
  id: string,
  brief: string
) {
  await db
    .update(workflows)
    .set({ assistantBrief: brief })
    .where(and(eq(workflows.id, id), eq(workflows.orgId, orgId)))
}
