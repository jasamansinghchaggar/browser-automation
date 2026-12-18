import { setTimeout as delay } from "node:timers/promises"
import toposort from "toposort"
import { logger, metadata, task } from "@trigger.dev/sdk"
import type { DeserializedJson } from "@trigger.dev/core"
import { Stagehand } from "@browserbasehq/stagehand"
import { nodeExecutors } from "@/features/workflows/nodes/node-executors"
import { canRunStep, selectBranch } from "@/features/workflows/lib/branching"
import {
  interpolate,
  type NodeOutputs,
} from "@/features/workflows/lib/interpolate"
import {
  attachRunSession,
  finishWorkflowRun,
  getWorkflow,
  getWorkflowSchedule,
  startWorkflowRun,
} from "@/features/workflows/data"
import {
  nodeRegistry,
  type NodeDefinition,
  type NodeType,
} from "@/features/workflows/nodes/node-registry"
import { scheduleCanRunPremiumSteps } from "@/features/workflows/lib/scheduled-entitlements"
import { PREMIUM_NODES } from "@/lib/plans"

// One entry per node the run will walk, published to the run's metadata under
// "steps" so the canvas — and the run console below it — can watch each node
// move through its lifecycle live and inspect what it produced. The same shape
// is persisted to the workflow_runs table for durable history.
export type RunStep = {
  nodeId: string
  // The node's registry type (for its icon/accent) and title, denormalized so
  // the console can render a step without re-reading the graph.
  type: NodeType
  title: string
  status: "pending" | "running" | "done" | "failed" | "skipped"
  // Wall-clock time the executor took, set once the step leaves "running".
  durationMs?: number
  // Whatever the executor returned, kept for the console's per-step detail view.
  output?: unknown
  // The thrown error's message, set only when status is "failed".
  error?: string
}

// The Trigger.dev task the Run button fires. It loads the saved graph, works out
// what order the nodes should run in, and walks them. Each step publishes live
// status/output to run metadata and the finished run is written to the database.
export const runWorkflowTask = task({
  id: "run-workflow",
  // Restarting the task would repeat actions that already succeeded.
  retry: { maxAttempts: 1 },
  run: async (
    {
      workflowId,
      orgId,
      schedule,
    }: {
      workflowId: string
      orgId: string
      schedule?: { version: string; scheduledFor: string }
    },
    { ctx, signal }
  ) => {
    const runId = ctx.run.id
    const workflow = await getWorkflow(orgId, workflowId)
    if (!workflow?.graph) throw new Error(`Workflow ${workflowId} has no graph`)

    const { nodes, edges } = workflow.graph
    if (schedule) {
      await startWorkflowRun({
        id: runId,
        orgId,
        workflowId,
        scheduledFor: new Date(schedule.scheduledFor),
      })
      try {
        const current = await getWorkflowSchedule(orgId, workflowId)
        if (current?.version !== schedule.version) {
          const skippedReason =
            "The schedule was changed or disabled before this run started."
          await finishWorkflowRun({
            id: runId,
            status: "cancelled",
            error: skippedReason,
          })
          return {
            steps: [] as RunStep[],
            browserbaseSessionId: undefined,
            skippedReason,
          }
        }
        if (
          nodes.some((node) => PREMIUM_NODES.has(node.data.type)) &&
          !(await scheduleCanRunPremiumSteps(
            current,
            ctx.environment.type === "DEVELOPMENT"
          ))
        ) {
          throw new Error(
            "This schedule no longer has access to the workflow’s paid steps."
          )
        }
      } catch (error) {
        await finishWorkflowRun({
          id: runId,
          status: "failed",
          error: error instanceof Error ? error.message : String(error),
        })
        throw error
      }
    }
    const retryFailedActions =
      nodes.find((node) => node.data.type === "start")?.data
        .retryFailedActions === true
    const byId = new Map(nodes.map((n) => [n.id, n]))
    const incoming = Map.groupBy(edges, (edge) => edge.target)
    const completed = new Map<string, string | null>()

    // Run only connected nodes — anything touching an edge. Orphans dropped on
    // the canvas are skipped. toposort orders them and throws on a cycle.
    const connected = new Set(edges.flatMap((e) => [e.source, e.target]))
    const order = toposort
      .array(
        nodes.map((n) => n.id),
        edges.map((e) => [e.source, e.target])
      )
      .filter((id) => connected.has(id))

    logger.log(`Running workflow ${workflow.name}`, { steps: order.length })

    // Seed every step as "pending" up front and publish, so the canvas can render
    // the full run as a list of spinners before any node starts. type and title
    // are denormalized from the graph so the console can label each step without
    // it. We mutate these entries in place and re-publish on every status change.
    const steps: RunStep[] = order.map((nodeId) => {
      const node = byId.get(nodeId)!
      return {
        nodeId,
        type: node.data.type,
        title: node.data.title,
        status: "pending",
      }
    })

    // steps carries an arbitrary `output`, which is wider than trigger's
    // DeserializedJson metadata type; the values are JSON at runtime, so cast at
    // this one boundary rather than constraining the shape the console reads.
    const publishSteps = () =>
      metadata.set("steps", steps as unknown as DeserializedJson[])

    // Persist the run immediately so it shows up in history even if the process
    // dies mid-run.
    if (!schedule) await startWorkflowRun({ id: runId, orgId, workflowId })
    publishSteps()

    // The run owns one Browserbase session, opened lazily on the first browser step
    // and reused by every later one, so the recording spans the whole flow. The
    // LLM routes through Browserbase's Model Gateway (BROWSERBASE_API_KEY), so no
    // separate provider key is needed.
    let stagehand: Stagehand | undefined
    // The Browserbase session id, published as soon as the session opens so the
    // console can offer a live view, and returned in the run's output so a panel
    // can fetch the replay once the run finishes and the recording is available.
    let browserbaseSessionId: string | undefined
    const getStagehand = async () => {
      if (stagehand) return stagehand
      const browser = new Stagehand({
        env: "BROWSERBASE",
        apiKey: process.env.BROWSERBASE_API_KEY!,
        model:
          process.env.STAGEHAND_MODEL ||
          "google/gemini-3.5-flash-lite",
        // Pino's logging backend spawns a thread-stream worker (lib/worker.js)
        // that can't be resolved inside trigger.dev's bundled output. Disable it —
        // the option exists for exactly these minimal/bundled environments.
        disablePino: true,
      })
      try {
        await browser.init()
      } catch (error) {
        await browser.close().catch(() => undefined)
        throw error
      }
      stagehand = browser
      browserbaseSessionId = stagehand.browserbaseSessionID
      // Publish + persist the id the moment it exists: the console uses it to
      // open a live view while the run is still executing, and the debug route
      // checks it against the owning org.
      if (browserbaseSessionId) {
        metadata.set("browserbaseSessionId", browserbaseSessionId)
        await attachRunSession({ id: runId, browserbaseSessionId })
      }
      return stagehand
    }

    // Each node's result, keyed by its id, so later nodes can pull from it.
    // Because we walk in dependency order, every id a node references is already
    // populated by the time we run it.
    const outputs: NodeOutputs = {}

    for (let i = 0; i < order.length; i++) {
      const id = order[i]
      const step = steps[i]
      const node = byId.get(id)!
      const definition: NodeDefinition = nodeRegistry[node.data.type]
      if (
        node.data.kind !== "trigger" &&
        !canRunStep(incoming.get(id) ?? [], completed)
      ) {
        step.status = "skipped"
        publishSteps()
        continue
      }
      logger.log(`Running step: ${node.data.title}`)

      // A node with no executor (the start trigger) does no work and produces no
      // output — mark it done rather than leaving it "pending", which reads as
      // skipped forever in the console.
      const executor = nodeExecutors[node.data.type]
      if (!executor) {
        step.status = "done"
        completed.set(id, null)
        publishSteps()
        continue
      }

      // Mark running before the executor and flush immediately: the "done" set
      // below happens before the SDK's next background flush, so without forcing
      // it here the "running" state is overwritten and the canvas never spins.
      step.status = "running"
      publishSteps()
      await metadata.flush()

      // Swap {{ nodeId.path }} placeholders for upstream output before running.
      const values = Object.fromEntries(
        Object.entries(node.data.values).map(([key, text]) => [
          key,
          interpolate({ text, outputs }),
        ])
      )

      // Time the executor so the console can show how long the step took, on
      // both the success and failure paths.
      const startedAt = Date.now()
      try {
        let retryDelayMs = 1000
        while (true) {
          signal.throwIfAborted()
          try {
            const output = await executor({
              values,
              getStagehand,
              runId,
              nodeId: id,
            })
            signal.throwIfAborted()
            if (
              output &&
              typeof output === "object" &&
              (("success" in output && output.success === false) ||
                ("completed" in output && output.completed === false))
            ) {
              const message =
                "message" in output && typeof output.message === "string"
                  ? output.message
                  : ""
              throw new Error(message || `${step.title} did not complete.`)
            }
            completed.set(id, selectBranch(definition.branches, output))
            outputs[id] = output
            step.output = output
            break
          } catch (error) {
            if (!retryFailedActions || signal.aborted) throw error
            logger.warn(`Retrying step: ${step.title}`, {
              nodeId: id,
              retryDelayMs,
              error: error instanceof Error ? error.message : String(error),
            })
            await delay(retryDelayMs, undefined, { signal })
            retryDelayMs = Math.min(retryDelayMs * 2, 30_000)
          }
        }
      } catch (error) {
        if (signal.aborted) {
          await stagehand?.close().catch(() => undefined)
          throw error
        }
        // Flush the "failed" state before the throw unwinds the run: a thrown run
        // returns no output, so this flushed metadata is the only way the canvas
        // ever learns which node failed — and the only place its error survives.
        step.status = "failed"
        step.durationMs = Date.now() - startedAt
        step.error = error instanceof Error ? error.message : String(error)
        publishSteps()
        await metadata.flush()
        await stagehand?.close().catch((closeError) => {
          logger.warn("Failed to close browser session", {
            runId,
            error: String(closeError),
          })
        })

        // Persist the failure, but never mask the original error if the write
        // itself fails.
        try {
          await finishWorkflowRun({
            id: runId,
            status: "failed",
            steps,
            browserbaseSessionId,
            error: step.error,
          })
        } catch (persistError) {
          logger.error("Failed to persist failed run", {
            runId,
            error:
              persistError instanceof Error
                ? persistError.message
                : String(persistError),
          })
        }

        throw error
      }

      step.status = "done"
      step.durationMs = Date.now() - startedAt
      publishSteps()
    }

    await stagehand?.close()

    try {
      await finishWorkflowRun({
        id: runId,
        status: "completed",
        steps,
        browserbaseSessionId,
      })
    } catch (persistError) {
      logger.error("Failed to persist completed run", {
        runId,
        error:
          persistError instanceof Error
            ? persistError.message
            : String(persistError),
      })
    }

    return { steps, browserbaseSessionId }
  },
})
