import { idempotencyKeys, logger, schedules, tasks } from "@trigger.dev/sdk"
import {
  advanceWorkflowSchedule,
  deleteExpiredWorkflowCopies,
  getWorkflow,
  getWorkflowSchedule,
  listDueWorkflowSchedules,
} from "@/features/workflows/data"
import { nextScheduledRun } from "@/features/workflows/lib/schedule"
import { scheduleCanRunPremiumSteps } from "@/features/workflows/lib/scheduled-entitlements"
import { PREMIUM_NODES } from "@/lib/plans"
import type { runWorkflowTask } from "./run-workflow"

export const dispatchWorkflowSchedules = schedules.task({
  id: "dispatch-workflow-schedules",
  cron: { pattern: "* * * * *", window: "0m" },
  maxDuration: 120,
  queue: { concurrencyLimit: 1 },
  run: async ({ timestamp }, { ctx }) => {
    const now = new Date()
    const development = ctx.environment.type === "DEVELOPMENT"
    for (const due of await listDueWorkflowSchedules(now, development)) {
      const { workflowId, orgId, version, nextRunAt } = due
      if (!nextRunAt) continue
      try {
        const workflow = await getWorkflow(orgId, workflowId)
        if (!workflow) continue

        let skipped: string | null = null
        if (now.getTime() - nextRunAt.getTime() > 15 * 60_000) {
          skipped = "The last occurrence was missed by more than 15 minutes."
        } else if (!workflow.graph) {
          skipped = "Save a valid workflow graph to resume scheduled runs."
        } else if (
          workflow.graph.nodes.some((node) =>
            PREMIUM_NODES.has(node.data.type)
          ) &&
          !(await scheduleCanRunPremiumSteps(due, development))
        ) {
          skipped =
            "This schedule no longer has access to the workflow’s paid steps."
        }

        const current = await getWorkflowSchedule(orgId, workflowId)
        if (
          current?.version !== version ||
          current.nextRunAt?.getTime() !== nextRunAt.getTime()
        ) {
          continue
        }
        if (!skipped) {
          const scheduledFor = nextRunAt.toISOString()
          const idempotencyKey = await idempotencyKeys.create(
            ["workflow-schedule", workflowId, scheduledFor],
            { scope: "global" }
          )
          await tasks.trigger<typeof runWorkflowTask>(
            "run-workflow",
            { workflowId, orgId, schedule: { version, scheduledFor } },
            {
              tags: [`workflow:${workflowId}`],
              metadata: { scheduledFor },
              idempotencyKey,
              idempotencyKeyTTL: "1d",
            }
          )
        }

        // Keep the version after a one-time run is queued so the runner can
        // still verify it hasn't been disabled or replaced.
        await advanceWorkflowSchedule(
          due,
          due.once ? null : nextScheduledRun(due, now),
          skipped
        )
      } catch (error) {
        // Leave this occurrence due so the next tick can retry it.
        logger.error("Could not dispatch workflow schedule", {
          workflowId,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }
    if (timestamp.getUTCMinutes() === 0) await deleteExpiredWorkflowCopies(now)
  },
})
