import { auth } from "@clerk/nextjs/server"
import { auth as triggerAuth } from "@trigger.dev/sdk"
import { notFound } from "next/navigation"
import { ReactFlowProvider } from "@xyflow/react"

import { liveblocks } from "@/lib/liveblocks"
import { getWorkflow, listWorkflowRuns } from "@/features/workflows/data"
import { Room } from "@/features/workflows/components/room"
import { WorkflowShell } from "@/features/workflows/components/workflow-shell"
import { WorkflowHeader } from "@/features/workflows/components/workflow-header"
import { WorkflowRunsProvider } from "@/features/workflows/components/workflow-runs-provider"

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const { orgId } = await auth()
  if (!orgId) notFound()

  const workflow = await getWorkflow(orgId, id)
  if (!workflow) notFound()

  // Rooms are private by default under ID-token auth. Grant write access to the
  // owning org, matching the `groupIds: [orgId]` issued by the auth endpoint.
  await liveblocks.getOrCreateRoom(id, {
    organizationId: orgId,
    defaultAccesses: [],
    groupsAccesses: {
      [orgId]: ["room:write"],
    },
    metadata: {
      title: workflow.name,
    },
  })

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
  const storedRuns = await listWorkflowRuns(orgId, id)
  const initialRuns = storedRuns.map((run) => ({
    id: run.id,
    status: run.status,
    createdAt: run.createdAt.toISOString(),
    steps: run.steps ?? null,
    browserbaseSessionId: run.browserbaseSessionId ?? null,
    error: run.error ?? null,
  }))

  // The canvas and the sidebar's node palette live in separate components, so a
  // single ReactFlowProvider wraps both to give them one shared React Flow store.
  return (
    <div className="flex h-full min-h-0 flex-col">
      <WorkflowHeader id={id} name={workflow.name} />
      <div className="min-h-0 flex-1">
        <Room roomId={id}>
          <ReactFlowProvider>
            <WorkflowRunsProvider
              workflowId={id}
              accessToken={runsToken}
              initialRuns={initialRuns}
            >
              <WorkflowShell workflowId={id} />
            </WorkflowRunsProvider>
          </ReactFlowProvider>
        </Room>
      </div>
    </div>
  )
}
