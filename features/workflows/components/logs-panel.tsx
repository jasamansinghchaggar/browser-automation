"use client"

import { useState } from "react"
import Link from "next/link"
import prettyMilliseconds from "pretty-ms"
import { Lock, MonitorPlay, Radio } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { ProBadge } from "@/components/pro-badge"
import { BILLING_PATH } from "@/lib/plans"
import { cn } from "@/lib/utils"
import { NodeIcon } from "./node-icon"
import { useConsoleRuns, useRunHistoryError } from "./workflow-runs-provider"

export type ConsoleSelection =
  | { kind: "run" | "replay"; runId: string }
  | { kind: "step"; runId: string; nodeId: string }

export function runStatus(status: string) {
  return status
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^\w/, (letter) => letter.toUpperCase())
}

export function RunDate({ date }: { date: Date }) {
  return (
    <time dateTime={date.toISOString()}>
      {date.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })}
    </time>
  )
}

function LiveSessionRow({
  sessionId,
  canWatch,
}: {
  sessionId: string
  canWatch: boolean
}) {
  const [isOpening, setIsOpening] = useState(false)

  const openLiveView = async () => {
    setIsOpening(true)
    try {
      const response = await fetch(`/api/sessions/${sessionId}/debug`)
      if (response.status === 409) {
        toast.error("This session just finished.")
        return
      }
      if (!response.ok) throw new Error("Live view unavailable")
      const { debuggerFullscreenUrl } = (await response.json()) as {
        debuggerFullscreenUrl?: string
      }
      if (!debuggerFullscreenUrl) throw new Error("Live view unavailable")
      window.open(debuggerFullscreenUrl, "_blank", "noopener,noreferrer")
    } catch {
      toast.error("Couldn’t open the live session.")
    } finally {
      setIsOpening(false)
    }
  }

  return canWatch ? (
    <Button
      size="sm"
      variant="ghost"
      className="justify-start pointer-coarse:min-h-11"
      onClick={openLiveView}
      disabled={isOpening}
    >
      <Radio /> {isOpening ? "Opening live view…" : "Watch live (new tab)"}{" "}
      <ProBadge />
    </Button>
  ) : (
    <Button
      size="sm"
      variant="ghost"
      className="justify-start pointer-coarse:min-h-11"
      asChild
    >
      <Link href={BILLING_PATH}>
        <Lock /> Live view requires Pro
      </Link>
    </Button>
  )
}

export function LogsPanel({
  selected,
  hrefFor,
  navigate,
  canWatch,
  onReturnToCanvas,
}: {
  selected: ConsoleSelection | null
  hrefFor: (selection: ConsoleSelection) => string
  navigate: (href: string) => void
  canWatch: boolean
  onReturnToCanvas: () => void
}) {
  const runs = useConsoleRuns()
  const historyError = useRunHistoryError()

  const row = (
    selection: ConsoleSelection,
    children: React.ReactNode,
    className?: string
  ) => {
    const current =
      selected?.kind === selection.kind &&
      selected.runId === selection.runId &&
      (selection.kind !== "step" ||
        (selected.kind === "step" && selected.nodeId === selection.nodeId))
    const href = hrefFor(selection)
    return (
      <Link
        href={href}
        onNavigate={(event) => {
          event.preventDefault()
          navigate(href)
        }}
        aria-current={current ? "true" : undefined}
        className={cn(
          "flex min-h-9 items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11",
          current && "bg-accent",
          className
        )}
      >
        {children}
      </Link>
    )
  }

  return (
    <div className="flex flex-col gap-3 p-3">
      {historyError && (
        <p role="status" className="text-sm text-muted-foreground">
          Live updates are unavailable. Saved runs are shown below.
        </p>
      )}
      {runs.length === 0 && (
        <>
          <p className="text-sm text-muted-foreground">
            No runs to show yet. Connect and configure your steps, then select
            Run on the canvas.
          </p>
          <Button
            className="self-start"
            variant="outline"
            onClick={onReturnToCanvas}
          >
            Back to canvas
          </Button>
        </>
      )}
      {runs.map((run) => (
        <article
          key={run.id}
          className="flex flex-col gap-1 rounded-lg border p-2"
        >
          {row(
            { kind: "run", runId: run.id },
            <>
              <span className="font-medium">
                <RunDate date={run.createdAt} />
              </span>
              <span className="ml-auto text-xs text-muted-foreground">
                {runStatus(run.status)}
              </span>
            </>,
            "flex-wrap"
          )}
          {run.error && (
            <p className="px-2 text-sm wrap-anywhere text-destructive">
              {run.error}
            </p>
          )}
          <ul className="flex flex-col gap-0.5">
            {run.steps.map((step) => (
              <li key={step.nodeId}>
                {row(
                  { kind: "step", runId: run.id, nodeId: step.nodeId },
                  <>
                    <NodeIcon
                      type={step.type}
                      running={step.status === "running" && run.isLive}
                    />
                    <span className="min-w-0 flex-1 wrap-anywhere">
                      {step.title}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 text-xs text-muted-foreground",
                        step.status === "failed" && "text-destructive"
                      )}
                    >
                      {step.status === "running" && !run.isLive
                        ? "Interrupted"
                        : runStatus(step.status)}
                      {step.durationMs != null &&
                        ` · ${prettyMilliseconds(step.durationMs)}`}
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
          {run.isLive && run.liveSessionId && (
            <LiveSessionRow sessionId={run.liveSessionId} canWatch={canWatch} />
          )}
          {run.browserbaseSessionId &&
            !run.isLive &&
            (canWatch ? (
              row(
                { kind: "replay", runId: run.id },
                <>
                  <MonitorPlay aria-hidden="true" className="size-4" /> Session
                  replay <ProBadge />
                </>
              )
            ) : (
              <Button
                size="sm"
                variant="ghost"
                className="justify-start pointer-coarse:min-h-11"
                asChild
              >
                <Link href={BILLING_PATH}>
                  <Lock /> Session replay requires Pro
                </Link>
              </Button>
            ))}
        </article>
      ))}
    </div>
  )
}
