import Link from "next/link"
import { auth } from "@clerk/nextjs/server"
import { formatDistanceToNow } from "date-fns"
import { WorkflowIcon } from "lucide-react"
import { redirect } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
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
import { PasteWorkflowButton } from "@/features/workflows/components/paste-workflow-button"
import { listWorkflows } from "@/features/workflows/data"

export const metadata = { title: "Workflows" }

const PAGE_SIZE = 12

export default async function Page({ searchParams }: PageProps<"/">) {
  const { orgId, orgSlug } = await auth()
  const { page: pageParam } = await searchParams
  const requested = typeof pageParam === "string" ? Number(pageParam) : 1
  const page =
    Number.isInteger(requested) && requested > 0 && requested <= 1000000
      ? requested
      : 1
  const results = orgId
    ? await listWorkflows(orgId, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE)
    : []
  if (page > 1 && results.length === 0) redirect("/")
  const workflows = results.slice(0, PAGE_SIZE)

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6 md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold tracking-tight">Workflows</h1>
            <p className="text-sm text-muted-foreground">
              Build and run browser workflows with your team.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {orgId && (
              <PasteWorkflowButton
                key={orgId}
                orgId={orgId}
                orgSlug={orgSlug}
              />
            )}
            {workflows.length > 0 && <NewWorkflowButton />}
          </div>
        </div>

        {workflows.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <WorkflowIcon />
              </EmptyMedia>
              <EmptyTitle>
                <h2>No workflows yet</h2>
              </EmptyTitle>
              <EmptyDescription>
                Create a workflow, add an action, connect it to Start, then
                select Run. You can inspect every step in run history. Session
                replay is available on Pro.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <NewWorkflowButton />
            </EmptyContent>
          </Empty>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {workflows.map((workflow) => {
              const stepCount =
                workflow.graph?.nodes.filter(
                  (node) => node.data.kind === "action"
                ).length ?? 0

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
                        {workflow.graph
                          ? `${stepCount} ${stepCount === 1 ? "step" : "steps"}`
                          : "Not run yet"}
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
                </Card>
              )
            })}
          </div>
        )}
        {(page > 1 || results.length > PAGE_SIZE) && (
          <nav
            aria-label="Workflow pages"
            className="flex flex-wrap items-center gap-3"
          >
            {page > 1 && (
              <Button variant="outline" asChild>
                <Link href={page === 2 ? "/" : `/?page=${page - 1}`}>
                  Previous
                </Link>
              </Button>
            )}
            <span className="text-sm text-muted-foreground">Page {page}</span>
            {results.length > PAGE_SIZE && (
              <Button variant="outline" asChild>
                <Link href={`/?page=${page + 1}`}>Next</Link>
              </Button>
            )}
          </nav>
        )}
      </div>
    </div>
  )
}
