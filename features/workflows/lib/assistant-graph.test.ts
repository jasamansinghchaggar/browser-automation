import assert from "node:assert/strict"
import { test } from "node:test"
import type { WorkflowGraph } from "../../../lib/db/schema"
import {
  candidateGraphSchema,
  diffGraphs,
  normalizeProposedGraph,
  serializeNodeCatalog,
  type CandidateGraph,
} from "./assistant-graph"

function candidate(
  overrides: Partial<CandidateGraph> = {}
): CandidateGraph {
  return {
    nodes: [
      {
        id: "start",
        type: "start",
        title: "Start",
        values: [],
      },
      {
        id: "open-url",
        type: "open-url",
        title: "Open site",
        values: [{ key: "url", value: "https://example.com" }],
      },
    ],
    edges: [{ source: "start", target: "open-url", sourceHandle: "" }],
    ...overrides,
  }
}

test("node catalog hides premium nodes unless allowed", () => {
  const free = serializeNodeCatalog({ allowPremium: false })
  const pro = serializeNodeCatalog({ allowPremium: true })
  assert.ok(!free.some((node) => node.type === "agent"))
  assert.ok(pro.some((node) => node.type === "agent"))
  const condition = pro.find((node) => node.type === "condition")
  assert.deepEqual(condition?.branches, ["true", "false"])
})

test("normalizes a valid candidate into a runnable graph", () => {
  const { graph, issues } = normalizeProposedGraph(candidate())
  assert.deepEqual(issues, [])
  assert.equal(graph.nodes.length, 2)
  assert.equal(graph.nodes[1].data.kind, "action")
  assert.equal(graph.nodes[1].data.values.url, "https://example.com")
  assert.equal(graph.edges[0].sourceHandle, null)
  // Auto-layout puts the second step to the right of Start.
  assert.ok(graph.nodes[1].position.x > graph.nodes[0].position.x)
  // The schema the model is given matches structured output.
  assert.equal(candidateGraphSchema.safeParse(candidate()).success, true)
})

test("reports unknown node types and missing edge targets", () => {
  const { issues } = normalizeProposedGraph(
    candidate({
      nodes: [
        ...candidate().nodes,
        { id: "hack", type: "run-script", title: "Hack", values: [] },
      ],
      edges: [{ source: "start", target: "ghost", sourceHandle: "" }],
    })
  )
  assert.ok(issues.some((issue) => issue.includes("Unknown step type")))
  assert.ok(issues.some((issue) => issue.includes("missing step")))
})

test("validates branch handles against the registry", () => {
  const { issues } = normalizeProposedGraph(
    candidate({
      nodes: [
        { id: "start", type: "start", title: "Start", values: [] },
        {
          id: "condition",
          type: "condition",
          title: "Check",
          values: [
            { key: "value", value: "yes" },
            { key: "operator", value: "equals" },
            { key: "expected", value: "yes" },
          ],
        },
        {
          id: "mail",
          type: "send-email",
          title: "Email",
          values: [
            { key: "to", value: "a@b.com" },
            { key: "subject", value: "Hi" },
            { key: "body", value: "Hello" },
          ],
        },
      ],
      edges: [
        { source: "start", target: "condition", sourceHandle: "" },
        { source: "condition", target: "mail", sourceHandle: "maybe" },
      ],
    })
  )
  assert.ok(issues.some((issue) => issue.includes('has no branch "maybe"')))
})

test("keeps existing positions and values for unchanged steps", () => {
  const existing: WorkflowGraph = {
    nodes: [
      {
        id: "start",
        type: "step",
        position: { x: 10, y: 20 },
        data: { type: "start", kind: "trigger", title: "Start", values: {} },
      },
      {
        id: "open-url",
        type: "step",
        position: { x: 400, y: 120 },
        data: {
          type: "open-url",
          kind: "action",
          title: "Open site",
          values: { url: "https://old.example.com" },
        },
      },
    ],
    edges: [
      {
        id: "start-open-url-next",
        source: "start",
        target: "open-url",
        sourceHandle: null,
        targetHandle: null,
      },
    ],
  }
  const { graph, issues } = normalizeProposedGraph(
    candidate({
      nodes: [
        { id: "start", type: "start", title: "Start", values: [] },
        {
          id: "open-url",
          type: "open-url",
          title: "Open site",
          values: [],
        },
      ],
    }),
    existing
  )
  assert.deepEqual(issues, [])
  assert.deepEqual(graph.nodes[0].position, { x: 10, y: 20 })
  assert.deepEqual(graph.nodes[1].position, { x: 400, y: 120 })
  assert.equal(graph.nodes[1].data.values.url, "https://old.example.com")
})

test("diff reports added, updated and removed steps", () => {
  const before: WorkflowGraph = {
    nodes: [
      {
        id: "start",
        type: "step",
        position: { x: 0, y: 0 },
        data: { type: "start", kind: "trigger", title: "Start", values: {} },
      },
      {
        id: "open-url",
        type: "step",
        position: { x: 300, y: 0 },
        data: {
          type: "open-url",
          kind: "action",
          title: "Open site",
          values: { url: "https://example.com" },
        },
      },
      {
        id: "extract",
        type: "step",
        position: { x: 600, y: 0 },
        data: {
          type: "extract",
          kind: "action",
          title: "Extract",
          values: { instruction: "price" },
        },
      },
    ],
    edges: [],
  }
  const after = normalizeProposedGraph(
    candidate({
      nodes: [
        { id: "start", type: "start", title: "Start", values: [] },
        {
          id: "open-url",
          type: "open-url",
          title: "Open site",
          values: [{ key: "url", value: "https://new.example.com" }],
        },
        {
          id: "act",
          type: "act",
          title: "Click",
          values: [{ key: "instruction", value: "Click login" }],
        },
      ],
      edges: [
        { source: "start", target: "open-url", sourceHandle: "" },
        { source: "open-url", target: "act", sourceHandle: "" },
      ],
    })
  ).graph
  const diff = diffGraphs(before, after)
  assert.deepEqual(
    diff.added.map((node) => node.id),
    ["act"]
  )
  assert.deepEqual(
    diff.updated.map((node) => node.id),
    ["open-url"]
  )
  assert.deepEqual(diff.removedIds, ["extract"])
  assert.equal(diff.edgesAdded, 2)
})

test("catalog includes per-step usage notes", () => {
  const catalog = serializeNodeCatalog({ allowPremium: true })
  const extract = catalog.find((node) => node.type === "extract")
  assert.match(String(extract?.notes), /fields/)
})

test("accepts references to extracted fields that the step produces", () => {
  const { issues } = normalizeProposedGraph(
    candidate({
      nodes: [
        { id: "start", type: "start", title: "Start", values: [] },
        {
          id: "open-url-1",
          type: "open-url",
          title: "Open site",
          values: [{ key: "url", value: "https://example.com" }],
        },
        {
          id: "extract-1",
          type: "extract",
          title: "Extract product",
          values: [
            { key: "instruction", value: "Extract the product title and price" },
            { key: "fields", value: "Product Title, Price ($)" },
          ],
        },
        {
          id: "send-email-1",
          type: "send-email",
          title: "Email result",
          values: [
            { key: "to", value: "me@example.com" },
            { key: "subject", value: "{{ extract-1.extraction.product_title }}" },
            {
              key: "body",
              value:
                "<p>{{ extract-1.extraction.product_title }} costs {{ extract-1.extraction.price }}</p>",
            },
          ],
        },
      ],
      edges: [
        { source: "start", target: "open-url-1", sourceHandle: "" },
        { source: "open-url-1", target: "extract-1", sourceHandle: "" },
        { source: "extract-1", target: "send-email-1", sourceHandle: "" },
      ],
    })
  )
  assert.deepEqual(issues, [])
})

test("flags unknown node references and missing extract fields", () => {
  const { issues } = normalizeProposedGraph(
    candidate({
      nodes: [
        { id: "start", type: "start", title: "Start", values: [] },
        {
          id: "open-url-1",
          type: "open-url",
          title: "Open site",
          values: [{ key: "url", value: "https://example.com" }],
        },
        {
          id: "extract-1",
          type: "extract",
          title: "Extract product",
          values: [
            { key: "instruction", value: "Extract price" },
            { key: "fields", value: "title" },
          ],
        },
        {
          id: "send-email-1",
          type: "send-email",
          title: "Email result",
          values: [
            { key: "to", value: "me@example.com" },
            { key: "subject", value: "{{ ghost.extraction.title }}" },
            { key: "body", value: "<p>{{ extract-1.extraction.price }}</p>" },
          ],
        },
      ],
      edges: [
        { source: "start", target: "open-url-1", sourceHandle: "" },
        { source: "open-url-1", target: "extract-1", sourceHandle: "" },
        { source: "extract-1", target: "send-email-1", sourceHandle: "" },
      ],
    })
  )
  assert.ok(issues.some((issue) => issue.includes('unknown step "{{ ghost.extraction.title }}"')))
  assert.ok(
    issues.some(
      (issue) =>
        issue.includes("unknown output") &&
        issue.includes("extract-1.extraction.price") &&
        issue.includes('"fields"')
    )
  )
})

test("flags references to a step that does not run first", () => {
  const { issues } = normalizeProposedGraph(
    candidate({
      nodes: [
        { id: "start", type: "start", title: "Start", values: [] },
        {
          id: "open-url-1",
          type: "open-url",
          title: "Open site",
          values: [{ key: "url", value: "{{ extract-1.extraction.title }}" }],
        },
        {
          id: "extract-1",
          type: "extract",
          title: "Extract title",
          values: [
            { key: "instruction", value: "Extract title" },
            { key: "fields", value: "title" },
          ],
        },
      ],
      edges: [
        { source: "start", target: "open-url-1", sourceHandle: "" },
        { source: "open-url-1", target: "extract-1", sourceHandle: "" },
      ],
    })
  )
  assert.ok(
    issues.some(
      (issue) =>
        issue.includes('references "extract-1", which does not run before it')
    )
  )
})
