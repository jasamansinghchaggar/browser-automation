import toposort from "toposort"
import { requiredBranches } from "./branching"
import { referencedNodes } from "./interpolate"

import type { WorkflowGraph } from "@/lib/db/schema"
import {
  nodeRegistry,
  type NodeDefinition,
  type NodeField,
} from "@/features/workflows/nodes/node-registry"

export function fieldError(field: NodeField, value: string) {
  const text = value.trim()
  if (!text) return field.required ? `${field.label} is required.` : undefined
  if (
    field.options &&
    !field.options.some((option) => option.value === value)
  ) {
    return "Choose one of the available options."
  }
  if (/\{\{[^{}]+\}\}/.test(text)) return
  if (field.inputType === "url") {
    try {
      new URL(text)
    } catch {
      return "Enter a complete URL, including the scheme."
    }
  }
  if (field.inputType === "email" && !/^[^\s@]+@[^\s@]+$/.test(text)) {
    return "Enter one email address."
  }
}

export function getGraphIssues({ nodes, edges }: WorkflowGraph) {
  const triggers = nodes.filter((node) => node.data.kind === "trigger")
  const actions = nodes.filter((node) => node.data.kind === "action")
  if (triggers.length !== 1) {
    return [
      {
        message: `A workflow needs exactly one Start trigger (found ${triggers.length}).`,
        nodeId: triggers[1]?.id,
      },
    ]
  }
  const start = triggers[0]
  if (actions.length === 0) {
    return [
      { message: "Add an action and connect it to Start.", nodeId: start.id },
    ]
  }

  const byId = new Map(nodes.map((node) => [node.id, node]))
  const successors = new Map<string, string[]>()
  for (const edge of edges) {
    if (
      !byId.has(edge.source) ||
      !byId.has(edge.target) ||
      edge.target === start.id
    ) {
      return [
        {
          message: "Remove the connection to a missing step or into Start.",
          nodeId: byId.has(edge.source)
            ? edge.source
            : byId.has(edge.target)
              ? edge.target
              : undefined,
        },
      ]
    }
    const targets = successors.get(edge.source) ?? []
    targets.push(edge.target)
    successors.set(edge.source, targets)
    const source = byId.get(edge.source)!
    const definition: NodeDefinition | undefined =
      nodeRegistry[source.data.type]
    if (
      definition?.branches
        ? !definition.branches.handles.some(
            ({ id }) => id === edge.sourceHandle
          )
        : Boolean(edge.sourceHandle)
    ) {
      return [
        {
          message: "Reconnect this edge to a valid output.",
          nodeId: source.id,
        },
      ]
    }
  }
  let order: string[]
  try {
    order = toposort(edges.map((edge) => [edge.source, edge.target]))
  } catch {
    return [
      {
        message: "Remove the loop before running.",
        nodeId: edges.find((edge) =>
          reachableFrom(edge.target, successors).has(edge.source)
        )?.source,
      },
    ]
  }

  const reachable = reachableFrom(start.id, successors)
  const hasBranches = actions.some((node) => {
    const definition: NodeDefinition | undefined = nodeRegistry[node.data.type]
    return definition?.branches
  })
  const branchRequirements = hasBranches
    ? requiredBranches(start.id, order, edges)
    : null
  const reachableWithout = new Map<string, Set<string>>()
  return actions.flatMap((node) => {
    if (!reachable.has(node.id)) {
      return [
        { message: `Connect ${node.data.title} to Start.`, nodeId: node.id },
      ]
    }
    const definition: NodeDefinition | undefined = nodeRegistry[node.data.type]
    if (!definition)
      return [
        {
          message: `${node.data.title} has an unsupported step type.`,
          nodeId: node.id,
        },
      ]
    let guaranteed: Set<string> | undefined
    return definition.fields.flatMap((field) => {
      const error = fieldError(field, node.data.values[field.key] ?? "")
      if (error)
        return [{ message: `${node.data.title}: ${error}`, nodeId: node.id }]
      if (!branchRequirements) return []

      for (const source of referencedNodes(node.data.values[field.key] ?? "")) {
        const upstream =
          source !== node.id && reachableFrom(source, successors).has(node.id)
        if (upstream && !guaranteed) {
          const choices = branchRequirements.get(node.id)
          const active = new Map<string, string[]>()
          for (const edge of edges) {
            if (
              edge.sourceHandle &&
              choices?.get(edge.source) !== edge.sourceHandle
            ) {
              continue
            }
            const targets = active.get(edge.source) ?? []
            targets.push(edge.target)
            active.set(edge.source, targets)
          }
          guaranteed = reachableFrom(start.id, active)
        }
        if (upstream && guaranteed?.has(source)) continue
        if (upstream && !reachableWithout.has(source)) {
          reachableWithout.set(
            source,
            reachableFrom(start.id, successors, source)
          )
        }
        if (upstream && !reachableWithout.get(source)?.has(node.id)) continue
        return [
          {
            message: `${node.data.title}: ${field.label} references an output that may not be available on this path.`,
            nodeId: node.id,
          },
        ]
      }
      return []
    })
  })
}

function reachableFrom(
  startId: string,
  successors: Map<string, string[]>,
  exclude?: string
) {
  const seen = new Set<string>()
  const pending = [startId]
  while (pending.length > 0) {
    const id = pending.pop()!
    if (id === exclude || seen.has(id)) continue
    seen.add(id)
    for (const target of successors.get(id) ?? []) pending.push(target)
  }
  return seen
}

export function validateGraph(graph: WorkflowGraph): string[] {
  return getGraphIssues(graph).map(({ message }) => message)
}
