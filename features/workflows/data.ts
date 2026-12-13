import { and, desc, eq } from "drizzle-orm"

import { db } from "@/lib/db"
import {
  WorkflowGraph,
  WorkflowRunStatus,
  workflowRuns,
  workflows,
} from "@/lib/db/schema"
import { validateGraph } from "@/features/workflows/lib/validate-graph"
import type { RunStep } from "@/features/workflows/tasks/run-workflow"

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
  await db
    .update(workflows)
    .set({ graph, updatedAt: new Date() })
    .where(and(eq(workflows.id, id), eq(workflows.orgId, orgId)))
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

export async function createWorkflow(orgId: string, name: string) {
  const [workflow] = await db
    .insert(workflows)
    .values({ orgId, name })
    .returning()

  return workflow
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
}: {
  id: string
  orgId: string
  workflowId: string
}) {
  await db
    .insert(workflowRuns)
    .values({ id, orgId, workflowId, status: "executing" })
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
