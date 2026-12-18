import { auth } from "@clerk/nextjs/server"
import { google } from "@ai-sdk/google"
import { generateObject } from "ai"
import { z } from "zod"

import { getEntitlements } from "@/lib/access"
import type { WorkflowGraph } from "@/lib/db/schema"
import {
  addAssistantMessage,
  getWorkflow,
  listAssistantMessages,
  updateWorkflowBrief,
} from "@/features/workflows/data"
import {
  candidateGraphSchema,
  graphForPrompt,
  normalizeProposedGraph,
  serializeNodeCatalog,
  type CandidateGraph,
} from "@/features/workflows/lib/assistant-graph"
import { WORKFLOW_ID_PATTERN } from "@/features/workflows/lib/copy-graph"

export const maxDuration = 60

// Configurable so a deployment can switch models without a code change.
const MODEL = process.env.GOOGLE_GENERATIVE_AI_MODEL || "gemini-3.5-flash-lite"
const MAX_MESSAGE_LENGTH = 2000
const HISTORY_LIMIT = 16

const assistantResponseSchema = z.object({
  reply: z.string(),
  brief: z.string(),
  graph: candidateGraphSchema,
})

// The client sends the live canvas graph so the assistant edits what the user
// currently sees, not the last saved snapshot in Postgres. Keep only the fields
// the assistant needs and fall back to the saved snapshot if it's malformed.
const liveGraphSchema = z.object({
  nodes: z.array(
    z.object({
      id: z.string(),
      position: z.object({ x: z.number(), y: z.number() }),
      data: z.object({
        type: z.string(),
        title: z.string(),
        values: z.record(z.string(), z.string()),
      }),
    })
  ),
  edges: z.array(
    z.object({
      id: z.string(),
      source: z.string(),
      target: z.string(),
      sourceHandle: z.string().nullish(),
      targetHandle: z.string().nullish(),
    })
  ),
})

function parseLiveGraph(value: unknown): WorkflowGraph | null {
  if (!value) return null
  const parsed = liveGraphSchema.safeParse(value)
  if (!parsed.success) return null
  return {
    nodes: parsed.data.nodes.map((node) => ({
      id: node.id,
      type: "step" as const,
      position: node.position,
      data: {
        type: node.data.type as WorkflowGraph["nodes"][number]["data"]["type"],
        kind: node.data.type === "start" ? "trigger" : "action",
        title: node.data.title,
        values: node.data.values,
      },
    })),
    edges: parsed.data.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle ?? null,
      targetHandle: edge.targetHandle ?? null,
    })),
  }
}

// A simple per-org sliding window so one workspace can't burn through model
// credits. This is best-effort in-memory state — it resets on redeploy, which
// is fine for an abuse guard rather than a billing boundary.
const RATE_WINDOW_MS = 10 * 60_000
const RATE_LIMIT = 20
const recentCalls = new Map<string, number[]>()

function overRateLimit(key: string) {
  const now = Date.now()
  const calls = (recentCalls.get(key) ?? []).filter(
    (time) => now - time < RATE_WINDOW_MS
  )
  if (calls.length >= RATE_LIMIT) {
    recentCalls.set(key, calls)
    return true
  }
  calls.push(now)
  recentCalls.set(key, calls)
  return false
}

function buildSystemPrompt({
  allowPremium,
  graph,
  brief,
}: {
  allowPremium: boolean
  graph: WorkflowGraph | null
  brief: string | null
}) {
  const catalog = serializeNodeCatalog({ allowPremium })
  return `You are the workflow-building assistant inside a browser automation editor. The user describes what they need. You either ask a clarifying question or propose a complete workflow graph for their canvas.

Your goal is a workflow that actually fulfils the user's request end to end: it must produce the intended result (the right data extracted, the right check made, the right email/message delivered), not just visit pages or perform vague actions.

RESPONSE FORMAT:
- Always fill in \`brief\` with a short bullet list (markdown "- " lines) of the user's requirements and notes so far, including answers to your questions. Keep the notes concise and written in the user's language.
- RULE: Return either a proposal or a question, never both.
  - To ask a clarifying question, return graph with empty nodes and edges arrays, and put the question in reply.
  - Otherwise return the complete proposed graph in \`graph\`.
- \`reply\` is a short, friendly message shown in the chat explaining what you did, or asking your clarifying question. When proposing a graph, summarize what the workflow will do in plain language.
- If the user's request is already clear and can be built with the available steps, propose the graph immediately — do not ask unnecessary questions.

HOW TO DESIGN THE WORKFLOW:
1. Start from the end result. Decide what the final step must deliver (for example an email containing specific data, or an assert guarding a value the user cares about). Every step should exist to feed or enable that result.
2. Prefer deterministic steps for deterministic work. Use Agent only when the task is open-ended and cannot be built from Open URL / Act / Extract / Condition / Assert / Send Email (for example "summarize this article" or multi-page research). Simple click/read/send tasks should not use Agent.
3. Browser workflows start with an "open-url" step connected to Start. Never click or extract before the page is open.
4. Choose the right step for each job:
   - "open-url": navigate to a complete URL (with https://). Use it before interacting with or extracting from a new page.
   - "act": perform ONE concrete browser interaction (click, type, select, scroll, press key). Put each distinct interaction in its own Act step. Never use Act to read or extract data — use Extract for that.
   - "extract": read data from the current page. ALWAYS set \`fields\` to comma-separated names for every piece of data you need downstream (for example "title, url, points"). Reference each field as {{ <id>.extraction.<derived_key> }}. Derived keys lowercase the name and replace runs of non-alphanumeric characters with "_" (for example "Product Title" -> product_title, "Price ($)" -> price). Without \`fields\`, the output is one free-text string and cannot be referenced field-by-field.
   - "observe": find candidate selectors/element descriptions for tricky UI targets. It returns element metadata, not page text or content — use Extract to read content.
   - "assert": deterministic guard that fails the whole run when a check is false. Use it to require a value before side effects (for example before Send Email). It does not branch the flow — use Condition for branching.
   - "condition": branch on exact, case-sensitive string comparison (equals, not-equals, contains, empty). Outgoing edges use sourceHandle "true" and "false", one edge per branch. Operator "empty" evaluates true when the value is empty; to test "value exists / is non-empty", use operator "empty" and continue on the "false" branch. There is no numeric or ordering comparison — do not use Condition for "> 10", "less than", "at least", etc.
   - "send-email": deliver the result. \`body\` is HTML: use simple tags (<p>, <br>, <ul><li>, <a href="...">) and include actual outputs (for example {{ extract-1.extraction.title }}) so the email carries the real content. Never leave placeholder text like "[insert title]". Never invent a recipient address; ask the user if it is missing.
   - "agent": autonomous multi-step browser agent for open-ended tasks. Put the exact final deliverable in \`instruction\`. Its useful deliverable is in {{ <id>.output }}; \`message\` is only a status summary. Use {{ <id>.output }} downstream (for example inside the email body).

OUTPUT REFERENCE RULES (critical):
- Reference an upstream step's output with exactly {{ nodeId.outputPath }} (double braces), using the exact node id and an output path listed in NODE CATALOG or the per-step notes.
- Only reference a step that is guaranteed to run before the current step on every path. Never reference a step that runs later, or a step that only runs on a different branch of a Condition. If a Condition splits the flow, each branch can only reference steps guaranteed to have run on that branch.
- For an Extract step with \`fields\`, only {{ nodeId.extraction }} and {{ nodeId.extraction.<field_key> }} exist. Do not reference a field that isn't listed in that step's \`fields\`.
- A misspelled or unresolved reference becomes an empty string at run time and breaks the result. Double-check every node id and output path.

GRAPH RULES:
- Use only node types from NODE CATALOG below, with only their listed fields, outputs and branch handles.
- Exactly one node of type "start" with id "start". Every other node must be reachable from Start and the graph must have no cycles.
- Node ids are lowercase letters, digits and hyphens. When editing the current workflow, reuse existing ids for steps that stay unchanged so output references keep working.
- Put field values in \`values\` as { key, value } pairs with string values. Include every required field with a non-empty value.
- A "condition" node's outgoing edges use sourceHandle "true" or "false" (one edge per branch). For every other step, sourceHandle must be "".
- Each edge is { source, target, sourceHandle }. Chain steps in execution order. Each step normally has one outgoing edge; a Condition splits into its true and false branches, which may end separately or merge later. Never leave disconnected or dead-end steps.
- When editing the current workflow, return the COMPLETE graph, preserving steps, titles and values the user didn't ask to change.
- Fill required fields with sensible values from the user's request. If a required detail is genuinely unknown (for example an email address, target URL, or which site/account to use), ask a clarifying question instead of inventing it.
- Never invent credentials, API keys or secrets.
- New steps are laid out automatically, so positions are not needed.
- Keep the workflow minimal: do not add unnecessary steps, branches or asserts while still fully achieving the goal.
${allowPremium ? "" : "- Premium steps are not available on this workspace's plan and are omitted from the catalog. Do not propose them.\n"}
EXAMPLES:
1) User: "Go to https://news.ycombinator.com and email the top story's title, URL and points to me@example.com"
   Graph: start -> open-url-1 (url "https://news.ycombinator.com") -> extract-1 (instruction "Extract the top story's title, URL and points", fields "title, url, points") -> send-email-1 (to "me@example.com", subject "Top story: {{ extract-1.extraction.title }}", body <p><strong>{{ extract-1.extraction.title }}</strong></p><p>Points: {{ extract-1.extraction.points }}</p><p><a href="{{ extract-1.extraction.url }}">Read the story</a></p>).
2) User: "Open https://example.com, check whether the heading contains Example, and email me the result at me@example.com"
   Graph: start -> open-url-1 -> extract-1 (instruction "Extract the main heading", fields "heading") -> condition-1 (value "{{ extract-1.extraction.heading }}", operator "contains", expected "Example"). condition-1 true edge -> send-email-1 (body "<p>Yes: {{ extract-1.extraction.heading }}</p>"); false edge -> send-email-2 (body "<p>No: {{ extract-1.extraction.heading }}</p>").

NODE CATALOG:
${JSON.stringify(catalog, null, 2)}

CURRENT WORKFLOW GRAPH:
${graph ? JSON.stringify(graphForPrompt(graph), null, 2) : "null (empty canvas with only the initial Start step)"}

CURRENT NOTES:
${brief?.trim() || "(none yet)"}`
}

function emptyGraph(candidate: CandidateGraph) {
  return candidate.nodes.length === 0 && candidate.edges.length === 0
}

function serializeMessage(message: {
  id: string
  role: "user" | "assistant"
  content: string
  proposedGraph: WorkflowGraph | null
  issues: string[] | null
  applied: boolean
  createdAt: Date
}) {
  return {
    id: message.id,
    role: message.role,
    content: message.content,
    proposedGraph: message.proposedGraph,
    issues: message.issues,
    applied: message.applied,
    createdAt: message.createdAt.toISOString(),
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { userId, orgId } = await auth()
  if (!userId || !orgId) {
    return new Response("Unauthorized", { status: 401 })
  }

  const { id } = await params
  if (!WORKFLOW_ID_PATTERN.test(id)) {
    return new Response("Workflow not found", { status: 404 })
  }

  const workflow = await getWorkflow(orgId, id)
  if (!workflow) {
    return new Response("Workflow not found", { status: 404 })
  }

  let message: string
  let liveGraph: WorkflowGraph | null = null
  try {
    const body = (await request.json()) as { message?: unknown; graph?: unknown }
    message = typeof body.message === "string" ? body.message.trim() : ""
    liveGraph = parseLiveGraph(body.graph)
  } catch {
    return new Response("Invalid request body", { status: 400 })
  }
  if (!message || message.length > MAX_MESSAGE_LENGTH) {
    return new Response("Enter a message between 1 and 2000 characters", {
      status: 400,
    })
  }

  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return Response.json(
      { error: "The assistant is not configured on this deployment." },
      { status: 503 }
    )
  }

  if (overRateLimit(orgId)) {
    return Response.json(
      {
        error:
          "The assistant is receiving too many requests. Try again in a few minutes.",
      },
      { status: 429 }
    )
  }

  const { isPro } = await getEntitlements()
  const allowPremium = isPro

  const currentGraph = liveGraph ?? workflow.graph ?? null
  const history = await listAssistantMessages(orgId, id, 100)
  const promptHistory = history.slice(-HISTORY_LIMIT).map((entry) => ({
    role: entry.role,
    content: entry.content,
  }))
  const system = buildSystemPrompt({
    allowPremium,
    graph: currentGraph,
    brief: workflow.assistantBrief ?? null,
  })
  const model = google(MODEL)

  try {
    const first = await generateObject({
      model,
      schema: assistantResponseSchema,
      system,
      messages: [...promptHistory, { role: "user", content: message }],
    })

    let result = first.object
    let proposedGraph: WorkflowGraph | null = null
    let issues: string[] = []

    if (!emptyGraph(result.graph)) {
      let normalized = normalizeProposedGraph(result.graph, currentGraph)
      issues = normalized.issues

      // One repair round: hand the concrete validation problems back to the
      // model and ask for a corrected complete response.
      if (issues.length > 0) {
        const repair = await generateObject({
          model,
          schema: assistantResponseSchema,
          system,
          messages: [
            ...promptHistory,
            { role: "user", content: message },
            { role: "assistant", content: JSON.stringify(result) },
            {
              role: "user",
              content: `Your proposed graph has these validation problems:\n${issues
                .map((issue) => `- ${issue}`)
                .join(
                  "\n"
                )}\nReturn the corrected complete response (keep the same brief and update reply if helpful).`,
            },
          ],
        })
        result = repair.object
        if (!emptyGraph(result.graph)) {
          normalized = normalizeProposedGraph(result.graph, currentGraph)
          issues = normalized.issues
        } else {
          normalized = normalizeProposedGraph(
            { nodes: [], edges: [] },
            currentGraph
          )
          issues = []
        }
      }

      if (issues.length === 0 && normalized.graph.nodes.length > 0) {
        proposedGraph = normalized.graph
      } else if (issues.length > 0) {
        // Don't offer an invalid graph for Apply; show the issues instead.
        proposedGraph = null
      }
    }

    const reply = result.reply.trim() || "I've updated the workflow."
    const brief = result.brief.trim()

    const savedUser = await addAssistantMessage({
      orgId,
      workflowId: id,
      userId,
      role: "user",
      content: message,
    })
    const savedAssistant = await addAssistantMessage({
      orgId,
      workflowId: id,
      userId: null,
      role: "assistant",
      content: reply,
      proposedGraph,
      issues: issues.length > 0 ? issues : null,
    })
    if (brief) await updateWorkflowBrief(orgId, id, brief)

    return Response.json({
      userMessage: serializeMessage(savedUser),
      assistantMessage: serializeMessage(savedAssistant),
      brief: brief || workflow.assistantBrief || "",
    })
  } catch (error) {
    console.error("Assistant request failed", error)
    return Response.json(
      { error: "The assistant couldn't reply. Please try again." },
      { status: 502 }
    )
  }
}
