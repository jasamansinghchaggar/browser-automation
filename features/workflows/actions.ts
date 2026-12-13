"use server"

import { auth } from "@clerk/nextjs/server"
import { runs, tasks } from "@trigger.dev/sdk"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import type { runWorkflowTask } from "@/features/workflows/tasks/run-workflow"

import { getEntitlements } from "@/lib/access"
import { liveblocks } from "@/lib/liveblocks"
import {
  createWorkflow,
  deleteWorkflow,
  finishWorkflowRun,
  saveWorkflowGraph,
  updateWorkflowName,
} from "@/features/workflows/data"
import { WorkflowGraph } from "@/lib/db/schema"

export async function createWorkflowAction(name: string) {
  const { orgId } = await auth()

  if (!orgId) {
    throw new Error("No active organization")
  }

  const workflow = await createWorkflow(orgId, name)

  revalidatePath("/workflows", "layout")
  redirect(`/workflows/${workflow.id}`)
}

export async function deleteWorkflowAction(id: string) {
  const { orgId } = await auth()

  if (!orgId) {
    throw new Error("No active organization")
  }

  const workflow = await deleteWorkflow(orgId, id)

  if (!workflow) {
    throw new Error("Workflow not found")
  }

  // The workflow id doubles as its Liveblocks room id — clean it up too.
  await liveblocks.deleteRoom(id)

  revalidatePath("/workflows", "layout")
  redirect("/")
}

export async function renameWorkflowAction({
  id,
  name,
}: {
  id: string
  name: string
}) {
  const { orgId } = await auth()

  if (!orgId) {
    throw new Error("No active organization")
  }

  const trimmed = name.trim()
  if (!trimmed) {
    throw new Error("Workflow name cannot be empty")
  }
  if (trimmed.length > 80) {
    throw new Error("Workflow name must be 80 characters or fewer")
  }

  const workflow = await updateWorkflowName({ orgId, id, name: trimmed })

  if (!workflow) {
    throw new Error("Workflow not found")
  }

  // The room metadata carries the workflow title for collaborators.
  await liveblocks
    .updateRoom(id, { metadata: { title: trimmed } })
    .catch(() => undefined)

  revalidatePath("/workflows", "layout")
  revalidatePath(`/workflows/${id}`)
}

export async function runWorkflowAction({
  id,
  graph,
}: {
  id: string
  graph: WorkflowGraph
}) {
  const { orgId } = await auth()

  if (!orgId) {
    throw new Error("No active organization")
  }

  const { isPro } = await getEntitlements()

  // The Agent node is a paid feature. Enforce it here rather than in the run
  // task: the action holds the Clerk session, while the Trigger.dev task runs
  // with no auth context. Developer accounts bypass this via getEntitlements.
  const hasAgentNode = graph.nodes.some((node) => node.data.type === "agent")
  if (hasAgentNode && !isPro) {
    throw new Error("The Agent node requires a paid plan.")
  }

  // Validate + persist the graph before spending a run on it.
  await saveWorkflowGraph({ orgId, id, graph })

  const handle = await tasks.trigger<typeof runWorkflowTask>(
    "run-workflow",
    { workflowId: id, orgId },
    { tags: [`workflow:${id}`] }
  )

  return handle
}

export async function cancelWorkflowRunAction(runId: string) {
  const { orgId } = await auth()
  if (!orgId) throw new Error("No active organization")

  await runs.cancel(runId)

  // A cancelled run may never reach the task's failure path, so mark the stored
  // row here. Keep the steps already persisted from the live metadata if any.
  await finishWorkflowRun({ id: runId, status: "cancelled" }).catch(
    () => undefined
  )
}
