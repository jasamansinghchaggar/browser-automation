import assert from "node:assert/strict"
import { test } from "node:test"
import toposort from "toposort"
import type { WorkflowGraph } from "../../../lib/db/schema"
import { evaluateCondition } from "../nodes/condition"
import { nodeRegistry, type NodeType } from "../nodes/node-registry"
import { canRunStep, selectBranch } from "./branching"
import { copyGraph } from "./copy-graph"
import { interpolate } from "./interpolate"
import { nextScheduledRun } from "./schedule"
import { validateGraph } from "./validate-graph"

function node(
  id: string,
  type: NodeType,
  values: Record<string, string> = {}
): WorkflowGraph["nodes"][number] {
  return {
    id,
    type: "step",
    position: { x: 25, y: 50 },
    data: { type, kind: nodeRegistry[type].kind, title: id, values },
  }
}

function edge(source: string, target: string, sourceHandle?: string) {
  return {
    id: `${source}-${target}-${sourceHandle ?? ""}`,
    source,
    target,
    sourceHandle,
  }
}

const branchGraph: WorkflowGraph = {
  nodes: [
    node("start", "start"),
    node("condition", "condition", {
      value: "yes",
      operator: "equals",
      expected: "yes",
    }),
    node("match", "assert", { value: "matched" }),
    node("other", "assert", { value: "did not match" }),
    node("shared", "assert", { value: "{{ condition.matched }}" }),
  ],
  edges: [
    edge("start", "condition"),
    edge("condition", "match", "true"),
    edge("condition", "other", "false"),
    edge("match", "shared"),
    edge("other", "shared"),
  ],
}

test("conditions evaluate text and distinguish false from an invalid operator", () => {
  assert.deepEqual(
    evaluateCondition({ value: "200", operator: "equals", expected: "200" }),
    { matched: true }
  )
  assert.deepEqual(
    evaluateCondition({
      value: "200",
      operator: "not-equals",
      expected: "200",
    }),
    { matched: false }
  )
  assert.deepEqual(evaluateCondition({ value: "  ", operator: "empty" }), {
    matched: true,
  })
  assert.deepEqual(
    evaluateCondition({
      value: "workflow",
      operator: "contains",
      expected: "work",
    }),
    { matched: true }
  )
  assert.throws(
    () => evaluateCondition({ operator: "invalid" }),
    /valid condition operator/
  )
})

test("only the selected branch runs and a merge runs once for either outcome", () => {
  assert.deepEqual(validateGraph(branchGraph), [])
  const incoming = Map.groupBy(branchGraph.edges, ({ target }) => target)
  const order = toposort(
    branchGraph.edges.map(({ source, target }) => [source, target])
  )
  for (const [outcome, selected, unselected] of [
    ["true", "match", "other"],
    ["false", "other", "match"],
  ]) {
    const completed = new Map<string, string | null>()
    const skipped: string[] = []
    for (const id of order) {
      if (id !== "start" && !canRunStep(incoming.get(id) ?? [], completed)) {
        skipped.push(id)
        continue
      }
      completed.set(
        id,
        id === "condition"
          ? selectBranch(nodeRegistry.condition.branches, {
              matched: outcome === "true",
            })
          : null
      )
    }
    assert.deepEqual(
      [...completed.keys()],
      ["start", "condition", selected, "shared"]
    )
    assert.deepEqual(skipped, [unselected])
  }
})

test("nested branches stay inactive when their parent is skipped", () => {
  const executed = new Map<string, string | null>([["parent", "false"]])
  assert.equal(canRunStep([edge("parent", "nested", "true")], executed), false)
  assert.equal(
    canRunStep([edge("nested", "nested-child", "false")], executed),
    false
  )
  assert.equal(
    canRunStep([edge("parent", "fallback", "false")], executed),
    true
  )
  assert.equal(canRunStep([edge("parent", "unconnected")], executed), false)
})

test("a branch can end without an edge and bad handles are rejected", () => {
  const graph = {
    nodes: branchGraph.nodes.slice(0, 2),
    edges: branchGraph.edges.slice(0, 1),
  }
  assert.deepEqual(validateGraph(graph), [])
  assert.match(
    validateGraph({
      ...branchGraph,
      edges: branchGraph.edges.map((item) =>
        item.sourceHandle === "true" ? { ...item, sourceHandle: null } : item
      ),
    })[0],
    /valid output/
  )
})

test("a merge cannot reference output from just one optional branch", () => {
  const invalid = {
    ...branchGraph,
    nodes: branchGraph.nodes.map((item) =>
      item.id === "shared"
        ? node("shared", "assert", { value: "{{ match.value }}" })
        : item
    ),
  }
  assert.match(validateGraph(invalid)[0], /may not be available/)
  assert.equal(
    interpolate({
      text: "{{ other.value }}",
      outputs: { other: { value: "ok" } },
    }),
    "ok"
  )
  assert.equal(
    interpolate({
      text: "{{ other.constructor.name }}",
      outputs: { other: {} },
    }),
    ""
  )
})

test("steps on the same branch can reference earlier outputs in a fan-out", () => {
  const graph: WorkflowGraph = {
    nodes: [
      ...branchGraph.nodes.slice(0, 3),
      node("followup", "assert", { value: "{{ match.value }}" }),
    ],
    edges: [
      ...branchGraph.edges.slice(0, 2),
      edge("condition", "followup", "true"),
      edge("match", "followup"),
    ],
  }
  assert.deepEqual(validateGraph(graph), [])
})

test("legacy linear steps and unconditional fan-out still run", () => {
  const legacy: WorkflowGraph = {
    nodes: [
      node("start", "start"),
      node("one", "assert", { value: "yes" }),
      node("two", "assert", { value: "yes" }),
    ],
    edges: [edge("start", "one"), edge("start", "two"), edge("one", "two")],
  }
  assert.deepEqual(validateGraph(legacy), [])
  const completed = new Map<string, string | null>([["start", null]])
  assert.equal(canRunStep([legacy.edges[0]], completed), true)
  completed.set("one", null)
  assert.equal(canRunStep(legacy.edges.slice(1), completed), true)
})

test("workflow copies keep the draft and graph references without collaboration state", () => {
  const draft: WorkflowGraph = {
    nodes: [
      { ...node("start", "start"), selected: true },
      node("mail", "send-email", {
        to: "team@example.com",
        subject: "{{ start.value }}",
      }),
      node("open", "open-url", {
        url: "https://user:pass@example.com/path?token=secret&view=compact",
      }),
    ],
    edges: [{ ...edge("start", "mail"), selected: true }],
  }
  assert.notDeepEqual(validateGraph(draft), [])
  const same = copyGraph(draft)
  const cross = copyGraph(draft, true)
  assert.equal(same.nodes[1].data.values.to, "team@example.com")
  assert.equal(cross.nodes[1].data.values.to, undefined)
  assert.equal(cross.nodes[1].data.values.subject, "{{ start.value }}")
  assert.equal(
    cross.nodes[2].data.values.url,
    "https://example.com/path?view=compact"
  )
  assert.deepEqual(cross.nodes[0].position, draft.nodes[0].position)
  assert.equal(cross.edges[0].target, "mail")
  assert.equal(cross.edges[0].selected, undefined)
  assert.equal(cross.nodes[0].selected, undefined)
  cross.nodes[1].data.values.subject = "changed"
  assert.equal(draft.nodes[1].data.values.subject, "{{ start.value }}")
  assert.throws(
    () => copyGraph({ ...draft, edges: [edge("start", "missing")] }),
    /invalid connection/
  )
})

test("daily and weekly schedules honor the named time zone", () => {
  const after = new Date("2026-01-02T17:00:00Z")
  assert.equal(
    nextScheduledRun(
      { time: "09:00", timezone: "Asia/Kolkata", weekday: null },
      after
    ).toISOString(),
    "2026-01-03T03:30:00.000Z"
  )
  assert.equal(
    nextScheduledRun(
      { time: "09:00", timezone: "UTC", weekday: 1 },
      after
    ).toISOString(),
    "2026-01-05T09:00:00.000Z"
  )
  assert.throws(() =>
    nextScheduledRun({ time: "24:00", timezone: "UTC", weekday: null }, after)
  )
  assert.throws(() =>
    nextScheduledRun(
      { time: "09:00", timezone: "Wrong/Zone", weekday: null },
      after
    )
  )
})

test("DST gaps are skipped and repeated times use only the first instant", () => {
  const timezone = "America/New_York"
  assert.equal(
    nextScheduledRun(
      { time: "02:30", timezone, weekday: 0 },
      new Date("2026-03-08T00:00:00Z")
    ).toISOString(),
    "2026-03-15T06:30:00.000Z"
  )
  assert.equal(
    nextScheduledRun(
      { time: "01:30", timezone, weekday: null },
      new Date("2026-11-01T00:00:00Z")
    ).toISOString(),
    "2026-11-01T05:30:00.000Z"
  )
  assert.equal(
    nextScheduledRun(
      { time: "01:30", timezone, weekday: null },
      new Date("2026-11-01T05:31:00Z")
    ).toISOString(),
    "2026-11-02T06:30:00.000Z"
  )
})

test("the first run respects a future start date in the schedule time zone", () => {
  const settings = {
    startDate: "2026-09-21",
    time: "09:00",
    timezone: "Asia/Kolkata",
    weekday: 1,
  }
  assert.equal(
    nextScheduledRun(settings, new Date("2026-01-02T17:00:00Z")).toISOString(),
    "2026-09-21T03:30:00.000Z"
  )
})

test("one-time schedules never roll forward past their chosen date", () => {
  const settings = {
    startDate: "2026-01-03",
    time: "09:00",
    timezone: "Asia/Kolkata",
    weekday: null,
    once: true,
  }
  const due = nextScheduledRun(settings, new Date("2026-01-02T17:00:00Z"))
  assert.equal(due.toISOString(), "2026-01-03T03:30:00.000Z")
  assert.throws(() => nextScheduledRun(settings, due), /future date and time/)
  assert.throws(
    () =>
      nextScheduledRun(
        { ...settings, startDate: "2026-02-31" },
        new Date("2026-01-02T17:00:00Z")
      ),
    /valid date/
  )
})
