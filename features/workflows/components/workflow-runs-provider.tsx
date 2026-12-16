"use client"

import { createContext, useContext, useMemo } from "react"
import { useRealtimeRunsWithTag } from "@trigger.dev/react-hooks"

import type {
  RunStep,
  runWorkflowTask,
} from "@/features/workflows/tasks/run-workflow"

type WorkflowRun = ReturnType<
  typeof useRealtimeRunsWithTag<typeof runWorkflowTask>
>["runs"][number]

// A run loaded from the workflow_runs table on the server and handed to the
// provider as plain JSON. These are the runs that have scrolled out of Trigger's
// realtime window, so they're merged with (and overridden by) the live list.
export type PersistedRun = {
  id: string
  status: string
  createdAt: string
  scheduledFor?: string
  steps: RunStep[] | null
  browserbaseSessionId: string | null
  error: string | null
}

// One run flattened for the console: its identity and status, whether it's still
// live, and its steps with everything each one produced.
export interface ConsoleRun {
  id: string
  status: string
  createdAt: Date
  scheduledFor?: string
  isLive: boolean
  steps: RunStep[]
  error?: string
  // The Browserbase session id to replay, present only once the run has finished.
  browserbaseSessionId?: string
  // The session id while the run is still executing, so the console can open a
  // live view. Replaced by the recording once the run ends.
  liveSessionId?: string
}

interface WorkflowRunsContextValue {
  runs: ConsoleRun[]
  error?: Error
}

const WorkflowRunsContext = createContext<WorkflowRunsContextValue | null>(null)

interface WorkflowRunsProviderProps {
  workflowId: string
  // A Public Access Token scoped to read this workflow's runs, minted on the
  // server (auth.createPublicToken) and handed down as a prop.
  accessToken: string
  // Durable history from the database, newest first.
  initialRuns?: PersistedRun[]
  children: React.ReactNode
}

// A realtime run is still producing steps while it's queued or executing.
function isRunLive(run: WorkflowRun): boolean {
  return run.status === "QUEUED" || run.status === "EXECUTING"
}

// The steps of a realtime run, wherever they live. Prefer the run's final output
// steps (guaranteed once it succeeds) and fall back to the live metadata steps
// the task publishes while it runs — a failed or in-flight run only has the latter.
function stepsForRealtime(run: WorkflowRun): RunStep[] {
  const metadataSteps = run.metadata?.steps as RunStep[] | undefined
  return run.output?.steps ?? metadataSteps ?? []
}

export function WorkflowRunsProvider({
  workflowId,
  accessToken,
  initialRuns = [],
  children,
}: WorkflowRunsProviderProps) {
  const { runs: realtimeRuns, error } = useRealtimeRunsWithTag<
    typeof runWorkflowTask
  >(`workflow:${workflowId}`, { accessToken })

  const value = useMemo<WorkflowRunsContextValue>(() => {
    const byId = new Map<string, ConsoleRun>()

    for (const run of initialRuns) {
      byId.set(run.id, {
        id: run.id,
        status: run.status,
        createdAt: new Date(run.createdAt),
        scheduledFor: run.scheduledFor,
        isLive: false,
        steps: run.steps ?? [],
        error: run.error ?? undefined,
        browserbaseSessionId: run.browserbaseSessionId ?? undefined,
      })
    }

    // Realtime entries are the source of truth while a run is alive, and also
    // carry output metadata the persisted row may not have yet. They overwrite
    // the database copy of the same run id.
    for (const run of realtimeRuns) {
      const isLive = isRunLive(run)
      const stored = byId.get(run.id)
      const steps = stepsForRealtime(run)
      byId.set(run.id, {
        id: run.id,
        status: run.output?.skippedReason ? "cancelled" : run.status,
        createdAt: run.createdAt,
        scheduledFor:
          typeof run.metadata?.scheduledFor === "string"
            ? run.metadata.scheduledFor
            : stored?.scheduledFor,
        isLive,
        steps: steps.length > 0 ? steps : (stored?.steps ?? []),
        error:
          stored?.error ??
          run.output?.skippedReason ??
          run.error?.message ??
          steps.find((step) => step.error)?.error,
        browserbaseSessionId: !isLive
          ? (run.output?.browserbaseSessionId ??
            stored?.browserbaseSessionId ??
            (run.metadata?.browserbaseSessionId as string | undefined))
          : undefined,
        liveSessionId: isLive
          ? (run.metadata?.browserbaseSessionId as string | undefined)
          : undefined,
      })
    }

    return {
      runs: [...byId.values()].sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
      ),
      error,
    }
  }, [initialRuns, realtimeRuns, error])

  return (
    <WorkflowRunsContext.Provider value={value}>
      {children}
    </WorkflowRunsContext.Provider>
  )
}

function useWorkflowRuns() {
  const ctx = useContext(WorkflowRunsContext)
  if (!ctx) {
    throw new Error(
      "useWorkflowRuns must be used within a WorkflowRunsProvider"
    )
  }
  return ctx
}

interface LatestRunSteps {
  steps: RunStep[]
  // True while the latest run is queued or executing — i.e. still producing steps.
  isLive: boolean
}

// The steps of the most recent run, plus whether it's still going.
export function useLatestRunSteps(): LatestRunSteps {
  const { runs } = useWorkflowRuns()

  return useMemo<LatestRunSteps>(() => {
    const latest = runs[0]
    if (!latest) return { steps: [], isLive: false }
    return { steps: latest.steps, isLive: latest.isLive }
  }, [runs])
}

// The run currently in flight, if any — at most one is live at a time. A Stop
// button reads this to know whether there's a run to cancel and, if so, its id.
export function useLiveRun(): ConsoleRun | undefined {
  const { runs } = useWorkflowRuns()
  return useMemo(() => runs.find((run) => run.isLive), [runs])
}

// Every run, newest first, with its steps resolved — the full history the
// console panel below the canvas renders as a list of runs to drill into.
export function useConsoleRuns(): ConsoleRun[] {
  return useWorkflowRuns().runs
}

export function useRunHistoryError() {
  return useWorkflowRuns().error
}
