import { auth } from "@clerk/nextjs/server"
import { auth as triggerAuth } from "@trigger.dev/sdk"
import { notFound } from "next/navigation"
import { ReactFlowProvider } from "@xyflow/react"
import { cache } from "react"

import { liveblocks } from "@/lib/liveblocks"
import { getEntitlements } from "@/lib/access"
import {
  getWorkflow,
  getWorkflowSchedule,
  listAssistantMessages,
  listWorkflowRuns,
} from "@/features/workflows/data"
import type { AssistantMessageView } from "@/features/workflows/components/assistant-panel"
import { Room } from "@/features/workflows/components/room"
import { WorkflowShell } from "@/features/workflows/components/workflow-shell"
import { WorkflowHeader } from "@/features/workflows/components/workflow-header"
import { WorkflowRunsProvider } from "@/features/workflows/components/workflow-runs-provider"
import { workflowRoomAccess } from "@/features/workflows/lib/room-access"

const loadWorkflow = cache(async (id: string) => {
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) return null
  const { orgId } = await auth()
  return orgId ? { orgId, workflow: await getWorkflow(orgId, id) } : null
})

export async function generateMetadata({
  params,
}: PageProps<"/workflows/[id]">) {
  const { id } = await params
  const entry = await loadWorkflow(id)
  return { title: entry?.workflow?.name ?? "Workflow not found" }
}

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const entry = await loadWorkflow(id)
  if (!entry?.workflow) notFound()
  const { orgId, workflow } = entry
  const { hasPaidPlan, isDeveloper, isPro } = await getEntitlements()

  // Rooms are private by default under ID-token auth. Grant write access to the
  // owning org, matching the `groupIds: [orgId]` issued by the auth endpoint.
  await liveblocks.getOrCreateRoom(id, workflowRoomAccess(orgId, workflow.name))

  // A read-only token scoped to this workflow's run tag, so the client can
  // subscribe to its runs in realtime. Good for ~an hour of an open canvas.
  const runsToken = await triggerAuth.createPublicToken({
    scopes: {
      read: {
        tags: [`workflow:${id}`],
      },
    },
    expirationTime: "1hr",
  })

  // Durable history, so the console still lists past runs after the realtime
  // window closes. Dates are serialized for the client boundary.
  const [storedRuns, schedule, storedAssistantMessages] = await Promise.all([
    listWorkflowRuns(orgId, id),
    getWorkflowSchedule(orgId, id),
    listAssistantMessages(orgId, id),
  ])
  const assistantMessages: AssistantMessageView[] = storedAssistantMessages.map(
    (message) => ({
      id: message.id,
      role: message.role,
      content: message.content,
      proposedGraph: message.proposedGraph ?? null,
      issues: message.issues ?? null,
      applied: message.applied,
      createdAt: message.createdAt.toISOString(),
    })
  )
  const initialRuns = storedRuns.map((run) => ({
    id: run.id,
    status: run.status,
    createdAt: run.createdAt.toISOString(),
    scheduledFor: run.scheduledFor?.toISOString(),
    steps: run.steps ?? null,
    browserbaseSessionId: run.browserbaseSessionId ?? null,
    error: run.error ?? null,
  }))

  // The canvas and the sidebar's node palette live in separate components, so a
  // single ReactFlowProvider wraps both to give them one shared React Flow store.
  return (
    <div className="flex h-full min-h-0 flex-col">
      <WorkflowHeader key={id} id={id} name={workflow.name} />
      <div className="min-h-0 flex-1">
        <Room roomId={id}>
          <ReactFlowProvider>
            <WorkflowRunsProvider
              workflowId={id}
              accessToken={runsToken}
              initialRuns={initialRuns}
            >
              <WorkflowShell
                key={id}
                workflowId={id}
                workflowName={workflow.name}
                canAddProSteps={hasPaidPlan || isDeveloper}
                canRunPro={isPro}
                hasSavedGraph={workflow.graph !== null}
                assistantMessages={assistantMessages}
                assistantBrief={workflow.assistantBrief ?? ""}
                schedule={
                  schedule
                    ? {
                        time: schedule.time,
                        timezone: schedule.timezone,
                        weekday: schedule.weekday,
                        startDate: schedule.startDate,
                        once: schedule.once,
                        nextRunAt: schedule.nextRunAt?.toISOString() ?? null,
                        lastSkippedReason: schedule.lastSkippedReason,
                      }
                    : null
                }
              />
            </WorkflowRunsProvider>
          </ReactFlowProvider>
        </Room>
      </div>
    </div>
  )
}
