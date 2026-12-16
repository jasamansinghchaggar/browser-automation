import type { WorkflowGraph } from "../../../lib/db/schema"
import { nodeRegistry, type NodeDefinition } from "../nodes/node-registry"

export const WORKFLOW_COPY_PREFIX = "workflow-copy:"
export const WORKFLOW_ID_PATTERN = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
const credentialParameter =
  /^(?:access[_-]?token|api[_-]?key|auth|authorization|client[_-]?secret|key|password|signature|token)$/i

export function copyGraph(
  graph: WorkflowGraph,
  crossOrganization = false
): WorkflowGraph {
  if (!Array.isArray(graph?.nodes) || !Array.isArray(graph?.edges)) {
    throw new Error("This workflow has an invalid graph.")
  }

  const ids = new Set<string>()
  const nodes = graph.nodes.map((node) => {
    const type = node?.data?.type
    const definition: NodeDefinition | undefined = Object.hasOwn(
      nodeRegistry,
      type
    )
      ? nodeRegistry[type]
      : undefined
    if (
      !definition ||
      typeof node.id !== "string" ||
      !node.id ||
      ids.has(node.id) ||
      !Number.isFinite(node.position?.x) ||
      !Number.isFinite(node.position?.y) ||
      typeof node.data.title !== "string" ||
      !node.data.values ||
      typeof node.data.values !== "object"
    ) {
      throw new Error("This workflow has an invalid step.")
    }
    ids.add(node.id)

    const values = Object.fromEntries(
      definition.fields.flatMap(({ key }) => {
        const value = node.data.values[key]
        if (typeof value !== "string") return []
        if (type === "open-url" && key === "url" && !value.includes("{{")) {
          try {
            const url = new URL(value)
            const credentials = Array.from(url.searchParams.keys()).filter(
              (name) => credentialParameter.test(name)
            )
            if (url.username || url.password || credentials.length > 0) {
              url.username = ""
              url.password = ""
              for (const name of credentials) url.searchParams.delete(name)
              return [[key, url.toString()]]
            }
          } catch {
            // Unfinished URL fields can still be copied.
          }
        }
        if (crossOrganization && type === "send-email" && key === "to")
          return []
        return [[key, value]]
      })
    )

    return {
      id: node.id,
      type: "step" as const,
      position: { x: node.position.x, y: node.position.y },
      data: {
        type,
        title: node.data.title,
        kind: definition.kind,
        values,
        ...(type === "start" && {
          retryFailedActions: node.data.retryFailedActions === true,
        }),
      },
    }
  })

  const edgeIds = new Set<string>()
  const edges = graph.edges.map((edge) => {
    if (
      typeof edge?.id !== "string" ||
      !edge.id ||
      edgeIds.has(edge.id) ||
      !ids.has(edge.source) ||
      !ids.has(edge.target) ||
      (edge.sourceHandle != null && typeof edge.sourceHandle !== "string") ||
      (edge.targetHandle != null && typeof edge.targetHandle !== "string")
    ) {
      throw new Error("This workflow has an invalid connection.")
    }
    edgeIds.add(edge.id)
    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle ?? null,
      targetHandle: edge.targetHandle ?? null,
    }
  })

  return { nodes, edges }
}
