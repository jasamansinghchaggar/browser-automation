import type { WorkflowGraph } from "../../../lib/db/schema"
import type { NodeDefinition } from "../nodes/node-registry"

type Edge = WorkflowGraph["edges"][number]

// A completed unconditional step enables every outgoing connection. A branch
// enables only the connections with the matching source handle.
export function canRunStep(
  incoming: Edge[],
  completed: Map<string, string | null>
) {
  return incoming.some(({ source, sourceHandle }) => {
    const branch = completed.get(source)
    return branch === null || (branch !== undefined && branch === sourceHandle)
  })
}

export function selectBranch(
  branches: NodeDefinition["branches"],
  output: unknown
) {
  if (!branches) return null
  const value =
    output && typeof output === "object"
      ? (output as Record<string, unknown>)[branches.output]
      : undefined
  const branch = branches.handles.find(({ id }) => id === String(value))
  if (!branch) throw new Error("The step did not select a valid branch.")
  return branch.id
}

export function requiredBranches(
  startId: string,
  order: string[],
  edges: Edge[]
) {
  const incoming = new Map<string, Edge[]>()
  for (const edge of edges) {
    const previous = incoming.get(edge.target) ?? []
    previous.push(edge)
    incoming.set(edge.target, previous)
  }
  const byStep = new Map<string, Map<string, string>>()
  byStep.set(startId, new Map())

  for (const nodeId of order) {
    if (nodeId === startId) continue
    const paths = (incoming.get(nodeId) ?? []).flatMap((edge) => {
      const previous = byStep.get(edge.source)
      if (!previous) return []
      const choices = new Map(previous)
      if (edge.sourceHandle) choices.set(edge.source, edge.sourceHandle)
      return [choices]
    })
    // A decision is required only if every path to this step agrees on it.
    const [common, ...alternatives] = paths
    if (!common) continue
    for (const [source, branch] of common) {
      if (alternatives.some((path) => path.get(source) !== branch)) {
        common.delete(source)
      }
    }
    byStep.set(nodeId, common)
  }
  return byStep
}
