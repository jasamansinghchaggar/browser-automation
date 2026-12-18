"use server"

import { randomUUID } from "node:crypto"
import { auth, clerkClient } from "@clerk/nextjs/server"
import { mutateFlow } from "@liveblocks/react-flow/node"
import { runs, tasks } from "@trigger.dev/sdk"
import { revalidatePath } from "next/cache"

import type { runWorkflowTask } from "@/features/workflows/tasks/run-workflow"

import { getEntitlements } from "@/lib/access"
import { PREMIUM_NODES } from "@/lib/plans"
import { liveblocks } from "@/lib/liveblocks"
import {
  createWorkflow,
  deleteWorkflow,
  disableWorkflowSchedule,
  finishWorkflowRun,
  getWorkflow,
  getWorkflowCopy,
  markAssistantMessageApplied,
  saveWorkflowGraph,
  setWorkflowSchedule,
  storeWorkflowCopy,
  updateWorkflowName,
} from "@/features/workflows/data"
import { WorkflowGraph } from "@/lib/db/schema"
import { copyGraph, WORKFLOW_ID_PATTERN } from "./lib/copy-graph"
import { workflowRoomAccess } from "./lib/room-access"
import { nextScheduledRun, type ScheduleSettings } from "./lib/schedule"
import { validateGraph } from "./lib/validate-graph"
import type { StepNodeType } from "./nodes/node-registry"

export async function createWorkflowAction(name: string) {
  const { orgId } = await auth()

  if (!orgId) {
    throw new Error("No active organization")
  }

  const workflow = await createWorkflow(orgId, name)

  revalidatePath("/")
  return workflow.id
}

export async function copyWorkflowAction(id: string, graph: WorkflowGraph) {
  const { userId, orgId } = await auth()
  if (
    !userId ||
    !orgId ||
    !WORKFLOW_ID_PATTERN.test(id) ||
    !(await getWorkflow(orgId, id))
  ) {
    throw new Error("Workflow not found.")
  }
  return storeWorkflowCopy(userId, id, copyGraph(graph))
}

export async function listWorkflowCopyDestinations(offset = 0) {
  const { userId } = await auth()
  if (!userId || !Number.isSafeInteger(offset) || offset < 0) {
    throw new Error("Sign in to see your organizations.")
  }
  const clerk = await clerkClient()
  const { data, totalCount } = await clerk.users.getOrganizationMembershipList({
    userId,
    offset,
    limit: 25,
  })
  return {
    organizations: data.map(({ organization: { id, name, slug } }) => ({
      id,
      label: slug ? `${name} (${slug})` : name,
    })),
    nextOffset: offset + data.length < totalCount ? offset + data.length : null,
  }
}

export async function pasteWorkflowAction(token: string, destination: string) {
  const { userId, orgId } = await auth()
  if (
    !userId ||
    !orgId ||
    typeof destination !== "string" ||
    !/^org_[A-Za-z0-9]+$/.test(destination) ||
    !WORKFLOW_ID_PATTERN.test(token)
  ) {
    return {
      error: "Choose a destination organization and enter a valid copy code.",
    }
  }

  const copy = await getWorkflowCopy(userId, token)
  if (!copy)
    return {
      error: "This copy is unavailable or expired. Copy the workflow again.",
    }

  const clerk = await clerkClient()
  const crossOrganization = copy.sourceOrgId !== destination
  const organizations = crossOrganization
    ? [copy.sourceOrgId, destination]
    : [destination]
  const memberships = await Promise.all(
    organizations.map((organizationId) =>
      clerk.organizations.getOrganizationMembershipList({
        organizationId,
        userId: [userId],
        limit: 1,
      })
    )
  )
  if (memberships.some(({ data }) => !data.length)) {
    return { error: "You no longer have access to one of these organizations." }
  }

  const graph = copyGraph(copy.graph, crossOrganization)
  const name = `${copy.name.slice(0, 73)} (copy)`
  const id = randomUUID()
  try {
    // Publish the database row only after the independent room is ready.
    await liveblocks.createRoom(id, workflowRoomAccess(destination, name))
    await liveblocks.initializeStorageDocument(id, {
      liveblocksType: "LiveObject",
      data: {},
    })
    await mutateFlow<StepNodeType, WorkflowGraph["edges"][number]>(
      { client: liveblocks, roomId: id },
      (flow) => {
        flow.addNodes(graph.nodes)
        flow.addEdges(graph.edges)
      }
    )
  } catch (error) {
    await liveblocks.deleteRoom(id).catch(() => undefined)
    throw error
  }
  try {
    await createWorkflow(destination, name, id)
  } catch (error) {
    // A lost database response can follow a successful insert.
    const exists = await getWorkflow(destination, id).then(
      Boolean,
      () => undefined
    )
    if (exists === false) await liveblocks.deleteRoom(id).catch(() => undefined)
    if (!exists) throw error
  }
  revalidatePath("/")
  return { id }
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
  await liveblocks.deleteRoom(id).catch((error) => {
    console.error("Failed to remove workflow room", error)
  })

  revalidatePath("/")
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

export async function saveScheduledGraphAction(
  id: string,
  graph: WorkflowGraph
) {
  const { userId, orgId } = await auth()
  if (!userId || !orgId || !WORKFLOW_ID_PATTERN.test(id)) {
    return { error: "Workflow not found." }
  }
  const [issue] = validateGraph(graph)
  if (issue) return { error: issue }
  if (
    graph.nodes.some((node) => PREMIUM_NODES.has(node.data.type)) &&
    !(await getEntitlements()).isPro
  ) {
    return {
      error: "This workflow contains a step that requires Pro or developer access.",
    }
  }
  await saveWorkflowGraph({ orgId, id, graph })
  return { saved: true }
}

export async function updateWorkflowScheduleAction(
  id: string,
  settings: ScheduleSettings | null
) {
  const { userId, orgId } = await auth()
  if (!userId || !orgId || !WORKFLOW_ID_PATTERN.test(id)) {
    return { error: "Workflow not found." }
  }
  const workflow = await getWorkflow(orgId, id)
  if (!workflow) return { error: "Workflow not found." }
  if (!settings) {
    await disableWorkflowSchedule(orgId, id)
    return { schedule: null }
  }
  if (!workflow.graph)
    return { error: "Save a runnable workflow before enabling its schedule." }
  if (!settings.startDate) return { error: "Choose a start date." }
  // Local and production workers may share a database but run in different
  // Trigger.dev environments.
  const development =
    process.env.TRIGGER_SECRET_KEY?.startsWith("tr_dev_") ?? false
  const { hasPaidPlan, isDeveloper, isLocal } = await getEntitlements()
  const canAuthorize = isDeveloper || (isLocal && development)
  if (
    workflow.graph.nodes.some((node) => PREMIUM_NODES.has(node.data.type)) &&
    !hasPaidPlan &&
    !canAuthorize
  ) {
    return {
      error: "This workflow contains a step that requires Pro or developer access.",
    }
  }

  let nextRunAt: Date
  try {
    nextRunAt = nextScheduledRun(settings, new Date())
  } catch (error) {
    return {
      error:
        error instanceof RangeError
          ? "Enter a valid time zone, such as America/New_York."
          : (error as Error).message,
    }
  }
  const { time, timezone, weekday, startDate = null, once = false } = settings
  const savedSettings = { time, timezone, weekday, startDate, once }
  await setWorkflowSchedule(orgId, id, savedSettings, nextRunAt, {
    authorizedBy: canAuthorize ? userId : null,
    development,
  })
  return {
    schedule: {
      ...savedSettings,
      nextRunAt: nextRunAt.toISOString(),
      lastSkippedReason: null,
    },
  }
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
  if (!isPro && graph.nodes.some((node) => PREMIUM_NODES.has(node.data.type))) {
    throw new Error("This workflow contains a step that requires Pro.")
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

export async function markAssistantMessageAppliedAction(
  workflowId: string,
  messageId: string
) {
  const { orgId } = await auth()
  if (
    !orgId ||
    !WORKFLOW_ID_PATTERN.test(workflowId) ||
    !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(messageId)
  ) {
    return
  }
  if (!(await getWorkflow(orgId, workflowId))) return
  await markAssistantMessageApplied(orgId, messageId)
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
