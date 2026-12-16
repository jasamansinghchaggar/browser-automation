"use client"

import { useState } from "react"
import Link from "next/link"
import { Copy } from "lucide-react"

import { Button } from "@/components/ui/button"
import { BILLING_PATH } from "@/lib/plans"
import { RunDate, runStatus, type ConsoleSelection } from "./logs-panel"
import { NodeIcon } from "./node-icon"
import { SessionReplay } from "./session-replay"
import { useConsoleRuns } from "./workflow-runs-provider"

export function InspectorPanel({
  selection,
  canWatch,
  onViewLogs,
}: {
  selection: ConsoleSelection
  canWatch: boolean
  onViewLogs: () => void
}) {
  const [copyMessage, setCopyMessage] = useState("")
  const runs = useConsoleRuns()
  const run = runs.find((entry) => entry.id === selection.runId)

  if (!run)
    return (
      <p className="p-4 text-sm text-muted-foreground">
        This run is no longer available in history.
      </p>
    )

  if (selection.kind === "replay") {
    if (!canWatch)
      return (
        <p className="p-4 text-sm">
          Session replay requires Pro.{" "}
          <Link className="underline" href={BILLING_PATH}>
            View plans
          </Link>
        </p>
      )
    if (!run.browserbaseSessionId || run.isLive)
      return (
        <p className="p-4 text-sm text-muted-foreground">
          This recording isn’t available.
        </p>
      )
    return (
      <SessionReplay
        key={run.browserbaseSessionId}
        sessionId={run.browserbaseSessionId}
        onViewLogs={onViewLogs}
      />
    )
  }

  if (selection.kind === "run") {
    return (
      <div className="flex flex-col gap-3 p-4 text-sm">
        <h3 className="font-semibold">
          <RunDate date={run.createdAt} />
        </h3>
        <p>Status: {runStatus(run.status)}</p>
        {run.error && (
          <p className="wrap-anywhere text-destructive">{run.error}</p>
        )}
        <h4 className="font-medium">Step log</h4>
        {run.steps.length === 0 ? (
          <p className="text-muted-foreground">
            No step logs are available for this run.
          </p>
        ) : (
          <ol className="ml-5 flex list-decimal flex-col gap-2">
            {run.steps.map((step) => (
              <li key={step.nodeId} className="wrap-anywhere">
                {step.title}:{" "}
                {step.status === "running" && !run.isLive
                  ? "Interrupted"
                  : runStatus(step.status)}
                {step.error && <p className="text-destructive">{step.error}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>
    )
  }

  const step =
    selection.kind === "step"
      ? run.steps.find((entry) => entry.nodeId === selection.nodeId)
      : undefined
  if (!step)
    return (
      <p className="p-4 text-sm text-muted-foreground">
        This step is no longer available.
      </p>
    )
  const output = JSON.stringify(step.output, null, 2)

  return (
    <div className="flex min-w-0 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-2 font-semibold">
          <NodeIcon type={step.type} />
          {step.title}
        </h3>
        {output !== undefined && (
          <Button
            size="sm"
            variant="outline"
            className="pointer-coarse:min-h-11"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(output)
                setCopyMessage("Output copied.")
              } catch {
                setCopyMessage(
                  "Couldn’t copy output. You can select and copy it manually."
                )
              }
            }}
          >
            <Copy /> Copy output
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        Status:{" "}
        {step.status === "running" && !run.isLive
          ? "Interrupted"
          : runStatus(step.status)}
      </p>
      <p
        role="status"
        className={copyMessage ? "text-sm text-muted-foreground" : "sr-only"}
      >
        {copyMessage}
      </p>
      {step.error && (
        <pre className="text-sm wrap-anywhere whitespace-pre-wrap text-destructive">
          {step.error}
        </pre>
      )}
      {output !== undefined ? (
        <pre
          tabIndex={0}
          aria-label="Structured step output"
          className="overflow-x-auto rounded-md bg-muted p-3 text-xs focus-visible:outline-2 focus-visible:outline-ring"
        >
          {output}
        </pre>
      ) : (
        !step.error && (
          <p className="text-sm text-muted-foreground">
            {step.status === "skipped"
              ? "This step was not on the selected branch."
              : step.status === "pending"
                ? "This step hasn’t run yet."
                : step.status === "running" && run.isLive
                  ? "Waiting for this step to finish…"
                  : "This step produced no output."}
          </p>
        )
      )}
    </div>
  )
}
