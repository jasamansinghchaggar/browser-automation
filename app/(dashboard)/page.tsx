import Link from "next/link"
import { auth } from "@clerk/nextjs/server"
import { formatDistanceToNow } from "date-fns"
import { ArrowRight, WorkflowIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { NewWorkflowButton } from "@/features/workflows/components/new-workflow-button"
import { listWorkflows } from "@/features/workflows/data"

export default async function Page() {
  const { orgId } = await auth()
  const workflows = orgId ? await listWorkflows(orgId) : []

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6 md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight">Workflows</h1>
            <p className="text-sm text-muted-foreground">
              Browser runbooks your team can build together, run, and replay.
            </p>
          </div>
          <NewWorkflowButton />
        </div>

        {workflows.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <WorkflowIcon />
              </EmptyMedia>
              <EmptyTitle>No workflows yet</EmptyTitle>
              <EmptyDescription>
                Create your first workflow, add browser nodes, and run it to see
                every step and a full session replay.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <NewWorkflowButton />
            </EmptyContent>
          </Empty>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {workflows.map((workflow) => {
              const nodeCount = workflow.graph?.nodes.length ?? 0

              return (
                <Card
                  key={workflow.id}
                  className="group transition-colors hover:border-primary/40"
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex size-9 items-center justify-center rounded-md bg-muted text-muted-foreground">
                        <WorkflowIcon className="size-4" />
                      </span>
                      <Badge variant="outline">
                        {workflow.graph ? `${nodeCount} nodes` : "Draft"}
                      </Badge>
                    </div>
                    <CardTitle className="truncate text-base">
                      <Link
                        href={`/workflows/${workflow.id}`}
                        className="hover:underline"
                      >
                        {workflow.name}
                      </Link>
                    </CardTitle>
                    <CardDescription>
                      Updated{" "}
                      {formatDistanceToNow(workflow.updatedAt, {
                        addSuffix: true,
                      })}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex items-center justify-between gap-2 pt-0">
                    <span className="text-xs text-muted-foreground">
                      Open the canvas to run it
                    </span>
                    <Button variant="ghost" size="sm" asChild>
                      <Link href={`/workflows/${workflow.id}`}>
                        Open
                        <ArrowRight />
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
