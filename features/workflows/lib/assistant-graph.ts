import { z } from "zod"

import type { Edge } from "@xyflow/react"

import type { WorkflowGraph } from "@/lib/db/schema"
import { PREMIUM_NODES } from "@/lib/plans"
import {
  nodeRegistry,
  type NodeDefinition,
  type NodeType,
  type StepNodeType,
} from "@/features/workflows/nodes/node-registry"
import { validateGraph } from "./validate-graph"

// The shape the model returns. Everything is required and primitive so the
// generated JSON schema stays compatible with Gemini's structured output.
// `values` is a key/value list rather than an object map because Gemini does
// not support arbitrary additional properties well.
export const candidateNodeSchema = z.object({
  id: z.string(),
  type: z.string(),
  title: z.string(),
  values: z.array(
    z.object({
      key: z.string(),
      value: z.string(),
    })
  ),
})

export const candidateEdgeSchema = z.object({
  source: z.string(),
  target: z.string(),
  sourceHandle: z.string(),
})

export const candidateGraphSchema = z.object({
  nodes: z.array(candidateNodeSchema),
  edges: z.array(candidateEdgeSchema),
})

export type CandidateGraph = z.infer<typeof candidateGraphSchema>

export type AssistantResponse = {
  reply: string
  brief: string
  graph: CandidateGraph
}

// Contract notes that aren't captured by the manifest itself. They tell the
// model how to actually use each step's outputs, which is where generated
// workflows most often go wrong.
const NODE_NOTES: Partial<Record<NodeType, string>> = {
  "open-url":
    "Navigates the browser to the URL. Outputs url (final URL after redirects) and title (page title).",
  act: "Performs ONE concrete browser interaction (click, type, select, scroll, press key). Does not extract data or navigate to a new URL directly — use Open URL for navigation and Extract for reading data. Outputs success, message and current url.",
  extract:
    'Reads data from the current page. STRONGLY prefer setting `fields` to comma-separated names (e.g. "price, product title"). When `fields` is set, outputs are `{{ <id>.extraction.<field_key> }}` where field_key is the field name lowercased with runs of non-alphanumeric characters replaced by "_" (e.g. "product title" -> product_title, "price ($)" -> price). Without `fields`, extraction is ONE unstructured free-text string and cannot be referenced field-by-field.',
  assert:
    "Deterministic guard that fails the whole run when the check is false. Use to require a value before using it; do not use it for branching (use Condition). Outputs passed and value (the checked string).",
  condition:
    'Routes the flow. Operators: equals, not-equals, contains, empty. Comparisons are exact and case-sensitive strings. Outgoing edges must set sourceHandle "true" or "false" (one edge per branch handle). Operator "empty" evaluates true when the value is empty — to test "value exists / is non-empty", use operator "empty" and continue on the "false" branch. There is no numeric comparison, so compare exact strings only. Outputs matched (boolean).',
  observe:
    "Finds candidate elements on the page and returns matches: [{selector, description}]. Use matches[0].selector and matches[0].description. It returns element metadata, not page text or data — use Extract to read content.",
  agent:
    'Autonomous multi-step browser agent for open-ended tasks. Ask for the final deliverable explicitly in `instruction`; the deliverable text is in `output` (use `{{ <id>.output }}` downstream). `message` is only a status summary, and `success`/`completed` are booleans. Use only when the goal cannot be built from deterministic steps.',
  "send-email":
    "Sends an email via Resend. `body` is sent as HTML, so use simple HTML tags (<p>, <br>, <ul><li>) and template references like {{ extract-1.extraction.price }}. Never invent a recipient address; ask the user if it is missing. Outputs id (email id).",
}

// A compact, generated view of the node registry. Keeping this derived from
// nodeRegistry means new step types are automatically available to the model
// without editing the prompt.
export function serializeNodeCatalog({ allowPremium }: { allowPremium: boolean }) {
  return (Object.values(nodeRegistry) as NodeDefinition[])
    .filter((definition) => allowPremium || !PREMIUM_NODES.has(definition.type))
    .map((definition) => ({
      type: definition.type,
      kind: definition.kind,
      label: definition.label,
      fields: definition.fields.map((field) => ({
        key: field.key,
        label: field.label,
        required: field.required === true,
        ...(field.inputType ? { inputType: field.inputType } : {}),
        ...(field.options
          ? { options: field.options.map((option) => option.value) }
          : {}),
        ...(field.multiline ? { multiline: true } : {}),
        ...(field.hint ? { hint: field.hint } : {}),
      })),
      outputs: definition.outputs.map((output) => output.path),
      ...(definition.branches
        ? {
            branches: definition.branches.handles.map((handle) => handle.id),
          }
        : {}),
      ...(NODE_NOTES[definition.type as NodeType]
        ? { notes: NODE_NOTES[definition.type as NodeType] }
        : {}),
    }))
}

// The graph context sent to the model — without canvas-only noise like
// selection state, dimensions or measured handles.
export function graphForPrompt(graph: WorkflowGraph | null | undefined) {
  if (!graph) return null
  return {
    nodes: graph.nodes.map((node) => ({
      id: node.id,
      type: node.data.type,
      title: node.data.title,
      values: node.data.values,
    })),
    edges: graph.edges.map((edge) => ({
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle ?? null,
    })),
  }
}

const MAX_VALUE_LENGTH = 10_000
const MAX_TITLE_LENGTH = 80

function slugifyNodeId(raw: string, fallback: string) {
  const slug = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return (slug || fallback).slice(0, 60)
}

function edgeKey(edge: Pick<Edge, "source" | "target" | "sourceHandle">) {
  return `${edge.source}->${edge.target}:${edge.sourceHandle ?? ""}`
}

const PLACEHOLDER = /\{\{\s*([^}]+?)\s*\}\}/g

// Mirrors features/workflows/nodes/extract.ts so we can verify references to
// fields that the Extract step will actually produce.
function extractFieldKey(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function availableOutputPaths(node: StepNodeType): string[] {
  if (node.data.type === "extract") {
    const keys = (node.data.values.fields ?? "")
      .split(/[,\n]/)
      .map(extractFieldKey)
      .filter(Boolean)
    return keys.length > 0
      ? ["extraction", ...keys.map((key) => `extraction.${key}`)]
      : ["extraction"]
  }
  const definition: NodeDefinition = nodeRegistry[node.data.type]
  return definition.outputs.map((output) => output.path)
}

function isKnownOutput(node: StepNodeType, outputPath: string) {
  if (node.data.type === "extract") {
    return availableOutputPaths(node).includes(outputPath)
  }
  const definition: NodeDefinition = nodeRegistry[node.data.type]
  return definition.outputs.some((output) => {
    // Registry paths like `matches[0].selector` are valid at any index.
    const pattern = escapeRegExp(output.path).replace(
      /\\\[0\\\]/g,
      "\\[\\d+\\]"
    )
    return new RegExp(`^${pattern}$`).test(outputPath)
  })
}

// Catches broken `{{ nodeId.path }}` references before a proposal is offered.
// Without this, a typo or a reference to a step that hasn't run yet silently
// interpolates to an empty string at run time.
function findReferenceIssues(graph: WorkflowGraph): string[] {
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]))
  const successors = new Map<string, string[]>()
  for (const edge of graph.edges) {
    const targets = successors.get(edge.source) ?? []
    targets.push(edge.target)
    successors.set(edge.source, targets)
  }
  const reachableCache = new Map<string, Set<string>>()
  const reachableFrom = (startId: string) => {
    const cached = reachableCache.get(startId)
    if (cached) return cached
    const seen = new Set<string>()
    const pending = [startId]
    while (pending.length > 0) {
      const id = pending.pop()!
      if (seen.has(id)) continue
      seen.add(id)
      for (const target of successors.get(id) ?? []) pending.push(target)
    }
    reachableCache.set(startId, seen)
    return seen
  }

  const issues: string[] = []
  for (const node of graph.nodes) {
    const definition: NodeDefinition = nodeRegistry[node.data.type]
    for (const field of definition.fields) {
      const value = node.data.values[field.key] ?? ""
      for (const match of value.matchAll(PLACEHOLDER)) {
        const expr = match[1].trim()
        const sourceId = expr.split(/[.[]/, 1)[0]
        const sourceNode = nodeById.get(sourceId)
        if (!sourceNode) {
          issues.push(
            `${node.data.title}: ${field.label} references unknown step "{{ ${expr} }}". Use a step id that exists in the graph.`
          )
          continue
        }
        if (sourceId === node.id) {
          issues.push(
            `${node.data.title}: ${field.label} cannot reference its own output.`
          )
          continue
        }
        if (!reachableFrom(sourceId).has(node.id)) {
          issues.push(
            `${node.data.title}: ${field.label} references "${sourceId}", which does not run before it. Only reference upstream steps.`
          )
          continue
        }
        const rest = expr.slice(sourceId.length)
        const outputPath = rest.startsWith(".") ? rest.slice(1) : rest
        if (!outputPath) {
          issues.push(
            `${node.data.title}: ${field.label} must reference an output path, for example "{{ ${sourceId}.${availableOutputPaths(sourceNode)[0] ?? "url"} }}".`
          )
          continue
        }
        if (!isKnownOutput(sourceNode, outputPath)) {
          const available = availableOutputPaths(sourceNode)
          const hint =
            sourceNode.data.type === "extract"
              ? (sourceNode.data.values.fields ?? "").trim()
                ? ' Check that exact field name is listed in the Extract step\'s "fields" value.'
                : ' List the field names in the Extract step\'s "fields" value first (e.g. "title, url").'
              : ""
          issues.push(
            `${node.data.title}: ${field.label} references unknown output "{{ ${expr} }}". Outputs available on "${sourceNode.data.title}" are: ${available.join(", ")}.${hint}`
          )
        }
      }
    }
  }
  return issues
}

function layoutPositions(
  nodes: StepNodeType[],
  edges: WorkflowGraph["edges"],
  fixedPositions: Map<string, { x: number; y: number }>
) {
  const level = new Map<string, number>()
  for (const node of nodes) level.set(node.id, 0)

  // Longest-path layering, capped at N passes so cycles can't loop forever.
  for (let pass = 0; pass < nodes.length; pass++) {
    let changed = false
    for (const edge of edges) {
      const sourceLevel = level.get(edge.source)
      const targetLevel = level.get(edge.target)
      if (sourceLevel === undefined || targetLevel === undefined) continue
      const next = Math.min(sourceLevel + 1, nodes.length - 1)
      if (next > targetLevel) {
        level.set(edge.target, next)
        changed = true
      }
    }
    if (!changed) break
  }

  const rows = new Map<number, number>()
  const occupied = Array.from(fixedPositions.values())
  return nodes.map((node) => {
    const fixed = fixedPositions.get(node.id)
    if (fixed) return { ...fixed }
    const column = level.get(node.id) ?? 0
    let row = rows.get(column) ?? 0
    let position = { x: column * 340, y: row * 180 }
    while (
      occupied.some(
        (other) =>
          Math.abs(other.x - position.x) < 120 &&
          Math.abs(other.y - position.y) < 60
      )
    ) {
      row++
      position = { x: column * 340, y: row * 180 }
    }
    rows.set(column, row + 1)
    occupied.push(position)
    return position
  })
}

export type NormalizeResult = { graph: WorkflowGraph; issues: string[] }

// Turns the model's proposal into an actual workflow graph: resolves IDs,
// pulls type/title/kind from the registry, coerces values to strings, lays out
// new nodes, and validates the result with the same checks the Run button uses.
export function normalizeProposedGraph(
  candidate: CandidateGraph,
  existing?: WorkflowGraph | null
): NormalizeResult {
  const issues: string[] = []
  const existingNodes = new Map(
    (existing?.nodes ?? []).map((node) => [node.id, node])
  )
  const fixedPositions = new Map(
    (existing?.nodes ?? []).map((node) => [node.id, node.position])
  )

  const usedIds = new Set<string>()
  const idByRaw = new Map<string, string>()
  const staged: {
    node: StepNodeType
    definition: NodeDefinition
  }[] = []

  for (let index = 0; index < candidate.nodes.length; index++) {
    const rawNode = candidate.nodes[index]
    const type = rawNode.type.trim()
    if (!Object.hasOwn(nodeRegistry, type)) {
      issues.push(`Unknown step type "${rawNode.type}".`)
      continue
    }
    const definition: NodeDefinition = nodeRegistry[type as NodeType]

    const base = slugifyNodeId(rawNode.id, `${type}-${index + 1}`)
    let id = base
    let suffix = 2
    while (usedIds.has(id)) id = `${base}-${suffix++}`
    usedIds.add(id)
    if (rawNode.id && !idByRaw.has(rawNode.id)) idByRaw.set(rawNode.id, id)

    const existingNode = existingNodes.get(id)
    const rawValues = new Map<string, string>()
    for (const pair of rawNode.values) {
      if (pair.key) rawValues.set(pair.key, String(pair.value ?? ""))
    }
    const values: Record<string, string> = {}
    for (const field of definition.fields) {
      const value = rawValues.get(field.key) ?? existingNode?.data.values[field.key]
      if (value !== undefined) {
        values[field.key] = value.slice(0, MAX_VALUE_LENGTH)
      }
    }

    const title =
      rawNode.title.trim().slice(0, MAX_TITLE_LENGTH) ||
      existingNode?.data.title ||
      definition.label

    staged.push({
      definition,
      node: {
        id,
        type: "step",
        position: fixedPositions.get(id) ?? { x: 0, y: 0 },
        data: {
          type: type as NodeType,
          kind: definition.kind,
          title,
          values,
        },
      },
    })
  }

  const nodeById = new Map(staged.map(({ node }) => [node.id, node]))
  const edgeIds = new Set<string>()
  const edges: WorkflowGraph["edges"] = []
  for (const rawEdge of candidate.edges) {
    const source = idByRaw.get(rawEdge.source) ?? rawEdge.source
    const target = idByRaw.get(rawEdge.target) ?? rawEdge.target
    if (!nodeById.has(source) || !nodeById.has(target)) {
      issues.push(
        `Connection from "${rawEdge.source}" to "${rawEdge.target}" refers to a missing step.`
      )
      continue
    }
    const sourceNode = nodeById.get(source)!
    const definition: NodeDefinition = nodeRegistry[sourceNode.data.type]
    const rawHandle = rawEdge.sourceHandle.trim()
    const sourceHandle = rawHandle === "" ? null : rawHandle
    if (definition.branches) {
      if (
        sourceHandle !== null &&
        !definition.branches.handles.some((handle) => handle.id === sourceHandle)
      ) {
        issues.push(
          `"${sourceNode.data.title}" has no branch "${rawHandle}". Use one of: ${definition.branches.handles
            .map((handle) => handle.id)
            .join(", ")}.`
        )
        continue
      }
    } else if (sourceHandle !== null) {
      issues.push(
        `"${sourceNode.data.title}" has no branch "${rawHandle}"; leave sourceHandle empty.`
      )
      continue
    }

    const id = `${source}-${target}-${sourceHandle ?? "next"}`
    if (edgeIds.has(id)) {
      issues.push(
        `Duplicate connection from "${sourceNode.data.title}" to "${nodeById.get(target)!.data.title}".`
      )
      continue
    }
    edgeIds.add(id)
    edges.push({
      id,
      source,
      target,
      sourceHandle,
      targetHandle: null,
    })
  }

  const nodes = staged.map(({ node }) => node)
  const positions = layoutPositions(nodes, edges, fixedPositions)
  nodes.forEach((node, index) => {
    if (!fixedPositions.has(node.id)) node.position = positions[index]
  })

  const graph: WorkflowGraph = { nodes, edges }
  for (const issue of findReferenceIssues(graph)) {
    if (!issues.includes(issue)) issues.push(issue)
  }
  const validationIssues = validateGraph(graph)
  for (const issue of validationIssues) {
    if (!issues.includes(issue)) issues.push(issue)
  }
  return { graph, issues }
}

export type GraphDiff = {
  added: StepNodeType[]
  updated: StepNodeType[]
  removedIds: string[]
  edgesAdded: number
  edgesRemoved: number
}

export function diffGraphs(
  current: WorkflowGraph,
  proposed: WorkflowGraph
): GraphDiff {
  const currentById = new Map(current.nodes.map((node) => [node.id, node]))
  const proposedById = new Map(proposed.nodes.map((node) => [node.id, node]))

  const added = proposed.nodes.filter((node) => !currentById.has(node.id))
  const removedIds = current.nodes
    .filter((node) => !proposedById.has(node.id))
    .map((node) => node.id)
  const updated = proposed.nodes.filter((node) => {
    const before = currentById.get(node.id)
    if (!before) return false
    return (
      before.data.type !== node.data.type ||
      before.data.title !== node.data.title ||
      JSON.stringify(before.data.values) !== JSON.stringify(node.data.values)
    )
  })

  const currentEdges = new Map(current.edges.map((edge) => [edgeKey(edge), edge]))
  const proposedEdges = new Map(
    proposed.edges.map((edge) => [edgeKey(edge), edge])
  )
  let edgesAdded = 0
  let edgesRemoved = 0
  for (const key of proposedEdges.keys()) {
    if (!currentEdges.has(key)) edgesAdded++
  }
  for (const key of currentEdges.keys()) {
    if (!proposedEdges.has(key)) edgesRemoved++
  }

  return { added, updated, removedIds, edgesAdded, edgesRemoved }
}
