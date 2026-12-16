import { memo } from "react"
import { Handle, Position, type NodeProps } from "@xyflow/react"

import {
  nodeRegistry,
  type NodeDefinition,
  type StepNodeType,
} from "@/features/workflows/nodes/node-registry"
import { useLatestRunSteps } from "@/features/workflows/components/workflow-runs-provider"
import { ProBadge } from "@/components/pro-badge"
import { Spinner } from "@/components/ui/spinner"
import { PREMIUM_NODES } from "@/lib/plans"
import { cn } from "@/lib/utils"

const handleClass =
  "size-8! rounded-full! border-0! bg-transparent! pointer-coarse:size-11! after:pointer-events-none after:absolute after:inset-1/2 after:size-3 after:-translate-1/2 after:rounded-full after:border-2 after:border-background after:bg-foreground"

function StepNodeComponent({ id, data, selected }: NodeProps<StepNodeType>) {
  const { type, kind, title, values } = data
  const def: NodeDefinition = nodeRegistry[type]
  const Icon = def.icon
  const fields = def.fields.filter((field) => values[field.key])

  // Reflect this node's state in the latest run. A node is only "running" while
  // the run is actually live — once it ends, a node left marked running stops
  // spinning rather than hanging forever.
  const { steps, isLive } = useLatestRunSteps()
  const status = steps.find((step) => step.nodeId === id)?.status
  const isRunning = status === "running" && isLive
  const isFailed = status === "failed"

  // A trigger starts the flow and takes no input, so it has no target handle.
  const hasTarget = kind !== "trigger"

  return (
    <div
      className={cn(
        "max-w-80 min-w-50 rounded-(--radius) border-2 border-border bg-card text-card-foreground",
        isRunning && "border-blue-500",
        isFailed && "border-destructive",
        selected && "ring-2 ring-ring ring-offset-2 ring-offset-background"
      )}
    >
      {hasTarget && (
        <Handle
          type="target"
          position={Position.Left}
          aria-label={`Connect into ${title}`}
          className={handleClass}
        />
      )}

      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <div
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-md",
            def.accent
          )}
        >
          {isRunning ? (
            <Spinner className="size-4" />
          ) : (
            <Icon className="size-4" />
          )}
        </div>
        <span className="text-sm font-semibold">{title}</span>
        {PREMIUM_NODES.has(type) && <ProBadge className="ml-auto" />}
        {status === "skipped" && (
          <span className="ml-auto text-xs text-muted-foreground">Skipped</span>
        )}
      </div>

      {fields.length > 0 && (
        <>
          <div className="border-t border-border" />
          <div className="flex flex-col gap-1.5 px-3 py-2.5">
            {fields.map((field) => (
              <div
                key={field.key}
                className="flex items-center justify-between gap-4 text-xs"
              >
                <span className="shrink-0 text-muted-foreground">
                  {field.label}
                </span>
                <span className="truncate font-medium">
                  {values[field.key]}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {def.branches ? (
        <div className="flex flex-col border-t border-border">
          {def.branches.handles.map((branch) => (
            <div
              key={branch.id}
              className="relative flex min-h-8 items-center justify-end pr-4 text-xs"
            >
              {branch.label}
              <Handle
                id={branch.id}
                type="source"
                position={Position.Right}
                aria-label={`Connect from ${title}: ${branch.label}`}
                className={handleClass}
              />
            </div>
          ))}
        </div>
      ) : (
        <Handle
          type="source"
          position={Position.Right}
          aria-label={`Connect from ${title}`}
          className={handleClass}
        />
      )}
    </div>
  )
}

export const StepNode = memo(StepNodeComponent)
