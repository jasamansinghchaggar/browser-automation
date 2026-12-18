"use client"

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import {
  LiveMap,
  LiveObject,
  type JsonObject,
  type LsonObject,
} from "@liveblocks/client"
import { useMutation } from "@liveblocks/react"
import {
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useStore,
  type Edge,
  type NodeProps,
} from "@xyflow/react"
import { Bot, Eye, Send, Sparkles } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { ProBadge } from "@/components/pro-badge"
import { markAssistantMessageAppliedAction } from "@/features/workflows/actions"
import { NodeIcon } from "@/features/workflows/components/node-icon"
import {
  diffGraphs,
  type GraphDiff,
} from "@/features/workflows/lib/assistant-graph"
import type { WorkflowGraph } from "@/lib/db/schema"
import { PREMIUM_NODES } from "@/lib/plans"
import { cn } from "@/lib/utils"
import {
  nodeRegistry,
  type NodeDefinition,
  type StepNodeType,
} from "@/features/workflows/nodes/node-registry"

export type AssistantMessageView = {
  id: string
  role: "user" | "assistant"
  content: string
  proposedGraph: WorkflowGraph | null
  issues: string[] | null
  applied: boolean
  createdAt: string
}

const NODE_SYNC_CONFIG = {
  selected: false,
  dragging: false,
  measured: false,
  resizing: false,
  position: "atomic",
  sourcePosition: "atomic",
  targetPosition: "atomic",
  extent: "atomic",
  origin: "atomic",
  handles: "atomic",
} as const

const EDGE_SYNC_CONFIG = {
  selected: false,
  markerStart: "atomic",
  markerEnd: "atomic",
  label: "atomic",
  labelBgPadding: "atomic",
} as const

const previewNodeTypes = { step: PreviewStepNode }
const hiddenHandle =
  "!size-1 !min-w-0 !min-h-0 !border-0 !bg-transparent !opacity-0 !pointer-events-none"

function PreviewStepNode({ data }: NodeProps<StepNodeType>) {
  const definition: NodeDefinition = nodeRegistry[data.type]
  const fields = definition.fields
    .filter((field) => data.values[field.key])
    .slice(0, 3)
  return (
    <div className="min-w-40 max-w-64 rounded-lg border-2 border-border bg-card px-3 py-2 text-card-foreground shadow-sm">
      <Handle type="target" position={Position.Left} className={hiddenHandle} />
      <div className="flex items-center gap-2">
        <NodeIcon type={data.type} />
        <span className="truncate text-xs font-semibold">{data.title}</span>
        {PREMIUM_NODES.has(data.type) && <ProBadge className="ml-auto" />}
      </div>
      {fields.length > 0 && (
        <div className="mt-1.5 flex flex-col gap-1 border-t border-border pt-1.5">
          {fields.map((field) => (
            <div
              key={field.key}
              className="flex justify-between gap-2 text-[11px]"
            >
              <span className="shrink-0 text-muted-foreground">
                {field.label}
              </span>
              <span className="truncate">{data.values[field.key]}</span>
            </div>
          ))}
        </div>
      )}
      {definition.branches ? (
        definition.branches.handles.map((branch) => (
          <Handle
            key={branch.id}
            id={branch.id}
            type="source"
            position={Position.Right}
            className={hiddenHandle}
          />
        ))
      ) : (
        <Handle
          type="source"
          position={Position.Right}
          className={hiddenHandle}
        />
      )}
    </div>
  )
}

function GraphPreviewDialog({
  open,
  onOpenChange,
  graph,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  graph: WorkflowGraph
}) {
  const edges = useMemo<Edge[]>(
    () =>
      graph.edges.map((edge) => ({
        ...edge,
        type: "smoothstep",
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: "var(--foreground)",
        },
      })),
    [graph.edges]
  )
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85dvh] flex-col gap-2 sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Workflow preview</DialogTitle>
          <DialogDescription>
            Read-only preview of the proposed workflow. Apply it from the
            assistant panel to edit it on the canvas.
          </DialogDescription>
        </DialogHeader>
        <div className="h-[55dvh] min-h-0 overflow-hidden rounded-lg border">
          <ReactFlowProvider>
            <ReactFlow
              key={`${graph.nodes.length}-${graph.edges.length}`}
              nodeTypes={previewNodeTypes}
              nodes={graph.nodes}
              edges={edges}
              fitView
              fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
              nodesDraggable={false}
              nodesConnectable={false}
              elementsSelectable={false}
              proOptions={{ hideAttribution: true }}
              colorMode="system"
              style={
                {
                  "--xy-background-color": "var(--background)",
                  "--xy-edge-stroke": "var(--foreground)",
                  "--xy-edge-stroke-width": 2,
                } as React.CSSProperties
              }
            />
          </ReactFlowProvider>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function optionLabel(definition: NodeDefinition, key: string, value: string) {
  const field = definition.fields.find((item) => item.key === key)
  return field?.options?.find((option) => option.value === value)?.label ?? value
}

function valueSummary(node: StepNodeType) {
  const definition: NodeDefinition = nodeRegistry[node.data.type]
  return definition.fields
    .filter((field) => node.data.values[field.key])
    .slice(0, 2)
    .map(
      (field) =>
        `${field.label}: ${optionLabel(definition, field.key, node.data.values[field.key])}`
    )
    .join(" · ")
}

function ProposalCard({
  message,
  currentGraph,
  applying,
  onApply,
}: {
  message: AssistantMessageView
  currentGraph: WorkflowGraph
  applying: boolean
  onApply: () => void
}) {
  const [previewOpen, setPreviewOpen] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const graph = message.proposedGraph!

  const diff: GraphDiff = useMemo(
    () => diffGraphs(currentGraph, graph),
    [currentGraph, graph]
  )
  const addedIds = useMemo(
    () => new Set(diff.added.map((node) => node.id)),
    [diff.added]
  )
  const updatedIds = useMemo(
    () => new Set(diff.updated.map((node) => node.id)),
    [diff.updated]
  )
  const nodeById = useMemo(
    () => new Map(graph.nodes.map((node) => [node.id, node])),
    [graph.nodes]
  )
  const currentById = useMemo(
    () => new Map(currentGraph.nodes.map((node) => [node.id, node])),
    [currentGraph.nodes]
  )
  const removedTitles = diff.removedIds
    .map((id) => currentById.get(id)?.data.title)
    .filter((title): title is string => Boolean(title))

  return (
    <div className="rounded-lg border bg-background p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold">
          <Sparkles className="size-3.5" />
          Proposed workflow
        </span>
        {message.applied ? (
          <Badge variant="secondary">Applied</Badge>
        ) : (
          <span className="text-[11px] text-muted-foreground">
            {graph.nodes.length} step{graph.nodes.length === 1 ? "" : "s"}
          </span>
        )}
      </div>

      {!message.applied && !dismissed && (
        <p className="mt-1 text-[11px] text-muted-foreground">
          Adds {diff.added.length} · Updates {diff.updated.length} · Removes{" "}
          {diff.removedIds.length}
          {diff.edgesAdded + diff.edgesRemoved > 0 &&
            ` · Connections +${diff.edgesAdded}/-${diff.edgesRemoved}`}
        </p>
      )}

      {message.issues && message.issues.length > 0 && (
        <div
          role="alert"
          className="mt-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-destructive"
        >
          <p className="font-medium">The draft isn&apos;t runnable yet:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {message.issues.slice(0, 6).map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      )}

      {!dismissed && (
        <>
          <ul className="mt-2 flex flex-col gap-1.5">
            {graph.nodes.map((node) => {
              const definition: NodeDefinition = nodeRegistry[node.data.type]
              const summary = valueSummary(node)
              return (
                <li
                  key={node.id}
                  className="flex items-start gap-2 rounded-md border bg-card/50 p-1.5"
                >
                  <NodeIcon type={node.data.type} className="size-5" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-xs font-medium">
                        {node.data.title}
                      </span>
                      {addedIds.has(node.id) && (
                        <Badge className="h-4 px-1 text-[10px]">New</Badge>
                      )}
                      {updatedIds.has(node.id) && (
                        <Badge variant="secondary" className="h-4 px-1 text-[10px]">
                          Updated
                        </Badge>
                      )}
                      {PREMIUM_NODES.has(node.data.type) && <ProBadge />}
                    </div>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {definition.label}
                      {summary ? ` · ${summary}` : ""}
                    </p>
                  </div>
                </li>
              )
            })}
          </ul>

          {graph.edges.length > 0 && (
            <div className="mt-2">
              <p className="text-[11px] font-medium text-muted-foreground">
                Connections
              </p>
              <ul className="mt-1 flex flex-col gap-0.5">
                {graph.edges.map((edge) => {
                  const source = nodeById.get(edge.source)
                  const target = nodeById.get(edge.target)
                  if (!source || !target) return null
                  const definition: NodeDefinition = nodeRegistry[source.data.type]
                  const branch = definition.branches?.handles.find(
                    (handle) => handle.id === edge.sourceHandle
                  )
                  return (
                    <li
                      key={edge.id}
                      className="text-[11px] text-muted-foreground"
                    >
                      {source.data.title} &rarr; {target.data.title}
                      {branch ? ` (${branch.label})` : ""}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {removedTitles.length > 0 && (
            <p className="mt-2 text-[11px] text-muted-foreground">
              Removes: {removedTitles.join(", ")}
            </p>
          )}
        </>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {!dismissed ? (
          <>
            <Button
              type="button"
              size="sm"
              disabled={message.applied || applying || Boolean(message.issues?.length)}
              onClick={onApply}
              className="pointer-coarse:min-h-9"
            >
              {applying ? <Spinner className="size-3.5" /> : null}
              {message.applied ? "Applied" : "Apply to canvas"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setPreviewOpen(true)}
              className="pointer-coarse:min-h-9"
            >
              <Eye className="size-3.5" />
              Preview
            </Button>
            {!message.applied && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setDismissed(true)}
                className="pointer-coarse:min-h-9"
              >
                Discard
              </Button>
            )}
          </>
        ) : (
          <span className="text-[11px] text-muted-foreground">
            Draft discarded.
          </span>
        )}
      </div>

      {previewOpen && (
        <GraphPreviewDialog
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          graph={graph}
        />
      )}
    </div>
  )
}

const EXAMPLE_PROMPTS = [
  "Go to news.ycombinator.com and email me the top story",
  "Open example.com and check whether the heading contains \"Example\"",
]

// Chat state lives at the shell level so the conversation stays alive while the
// user switches editor tabs or opens/closes the mobile drawer.
export function useAssistantChat({
  workflowId,
  initialMessages,
  initialBrief,
}: {
  workflowId: string
  initialMessages: AssistantMessageView[]
  initialBrief: string
}) {
  const [messages, setMessages] = useState(initialMessages)
  const [brief, setBrief] = useState(initialBrief)
  const [input, setInput] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [applyingId, setApplyingId] = useState<string | null>(null)
  const { fitView, getNodes, getEdges } = useReactFlow<StepNodeType>()

  const getCurrentGraph = (): WorkflowGraph => ({
    nodes: getNodes() as StepNodeType[],
    edges: getEdges(),
  })

  // Reconcile the proposed graph directly into Liveblocks storage, mirroring
  // how @liveblocks/react-flow writes node/edge changes.
  const applyProposedGraph = useMutation(
    ({ storage }, graph: WorkflowGraph) => {
      const flow = storage.get("flow") as unknown as
        | LiveObject<{
            nodes: LiveMap<string, LiveObject<LsonObject>>
            edges: LiveMap<string, LiveObject<LsonObject>>
          }>
        | undefined
      if (!flow) return
      const nodesMap = flow.get("nodes")
      const edgesMap = flow.get("edges")

      const proposedNodeIds = new Set(graph.nodes.map((node) => node.id))
      for (const id of Array.from(nodesMap.keys())) {
        if (!proposedNodeIds.has(id)) nodesMap.delete(id)
      }
      const proposedEdgeIds = new Set(graph.edges.map((edge) => edge.id))
      for (const id of Array.from(edgesMap.keys())) {
        if (!proposedEdgeIds.has(id)) edgesMap.delete(id)
      }

      for (const node of graph.nodes) {
        const existing = nodesMap.get(node.id)
        const json = node as unknown as JsonObject
        if (existing) existing.reconcile(json, NODE_SYNC_CONFIG)
        else nodesMap.set(node.id, LiveObject.from(json, NODE_SYNC_CONFIG))
      }
      for (const edge of graph.edges) {
        const existing = edgesMap.get(edge.id)
        const json = {
          ...edge,
          sourceHandle: edge.sourceHandle ?? null,
          targetHandle: edge.targetHandle ?? null,
        } as unknown as JsonObject
        if (existing) existing.reconcile(json, EDGE_SYNC_CONFIG)
        else edgesMap.set(edge.id, LiveObject.from(json, EDGE_SYNC_CONFIG))
      }
    },
    []
  )

  const send = async (text: string) => {
    const message = text.trim()
    if (!message || pending) return
    setError(null)
    setPending(true)
    setInput("")
    const tempId = `pending-${crypto.randomUUID()}`
    setMessages((previous) => [
      ...previous,
      {
        id: tempId,
        role: "user",
        content: message,
        proposedGraph: null,
        issues: null,
        applied: false,
        createdAt: new Date().toISOString(),
      },
    ])

    try {
      const response = await fetch(`/api/workflows/${workflowId}/assistant`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, graph: getCurrentGraph() }),
      })
      const data = (await response.json()) as {
        error?: string
        userMessage?: AssistantMessageView
        assistantMessage?: AssistantMessageView
        brief?: string
      }
      if (!response.ok || !data.userMessage || !data.assistantMessage) {
        throw new Error(data.error || "The assistant couldn't reply.")
      }
      setMessages((previous) =>
        previous
          .filter((entry) => entry.id !== tempId)
          .concat([data.userMessage!, data.assistantMessage!])
      )
      if (typeof data.brief === "string") setBrief(data.brief)
    } catch (caught) {
      setMessages((previous) => previous.filter((entry) => entry.id !== tempId))
      setInput(message)
      setError(
        caught instanceof Error
          ? caught.message
          : "The assistant couldn't reply. Please try again."
      )
    } finally {
      setPending(false)
    }
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    void send(input)
  }

  const handleApply = async (message: AssistantMessageView) => {
    if (!message.proposedGraph || message.applied || applyingId) return
    setError(null)
    setApplyingId(message.id)
    try {
      applyProposedGraph(message.proposedGraph)
      setMessages((previous) =>
        previous.map((entry) =>
          entry.id === message.id ? { ...entry, applied: true } : entry
        )
      )
      window.setTimeout(() => {
        void fitView({ padding: 0.2, maxZoom: 1, duration: 300 })
      }, 150)
      await markAssistantMessageAppliedAction(workflowId, message.id)
    } catch {
      setError("Couldn't apply the workflow to the canvas. Please try again.")
    } finally {
      setApplyingId(null)
    }
  }

  return {
    messages,
    brief,
    input,
    setInput,
    pending,
    error,
    applyingId,
    send,
    handleSubmit,
    handleApply,
  }
}

export type AssistantChatController = ReturnType<typeof useAssistantChat>

export function AssistantPanel({
  chat,
  canUsePro,
}: {
  chat: AssistantChatController
  canUsePro: boolean
}) {
  const {
    messages,
    brief,
    input,
    setInput,
    pending,
    error,
    applyingId,
    send,
    handleSubmit,
    handleApply,
  } = chat
  const scrollRef = useRef<HTMLDivElement>(null)
  const currentNodes = useStore((state) => state.nodes) as StepNodeType[]
  const currentEdges = useStore((state) => state.edges)
  const currentGraph: WorkflowGraph = useMemo(
    () => ({ nodes: currentNodes, edges: currentEdges }),
    [currentNodes, currentEdges]
  )

  useEffect(() => {
    const element = scrollRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [messages.length, pending])

  return (
    <div className="flex h-full min-h-0 flex-col">
      {brief.trim() && (
        <div className="shrink-0 border-b px-3 py-2">
          <details open>
            <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">
              Notes from this conversation
            </summary>
            <pre className="mt-1 max-h-28 overflow-y-auto font-sans text-xs whitespace-pre-wrap text-foreground/80">
              {brief.trim()}
            </pre>
          </details>
        </div>
      )}

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3"
      >
        {messages.length === 0 && (
          <div className="flex flex-col gap-3 text-xs text-muted-foreground">
            <p className="flex items-center gap-1.5">
              <Bot className="size-4" />
              Describe what you want to automate and I&apos;ll build it on the
              canvas. I&apos;ll ask questions if I need more detail.
            </p>
            <div className="flex flex-col gap-1.5">
              {EXAMPLE_PROMPTS.map((example) => (
                <button
                  key={example}
                  type="button"
                  className="rounded-md border bg-background px-2 py-1.5 text-left text-xs text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                  onClick={() => void send(example)}
                >
                  {example}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) =>
          message.role === "user" ? (
            <div key={message.id} className="flex justify-end">
              <p className="max-w-[85%] rounded-lg bg-primary px-2.5 py-1.5 text-xs break-words whitespace-pre-wrap text-primary-foreground">
                {message.content}
              </p>
            </div>
          ) : (
            <div key={message.id} className="flex flex-col gap-2">
              <p className="text-xs break-words whitespace-pre-wrap">
                {message.content}
              </p>
              {message.proposedGraph && (
                <ProposalCard
                  message={message}
                  currentGraph={currentGraph}
                  applying={applyingId === message.id}
                  onApply={() => void handleApply(message)}
                />
              )}
              {!message.proposedGraph &&
                message.issues &&
                message.issues.length > 0 && (
                  <div
                    role="alert"
                    className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-destructive"
                  >
                    <p className="font-medium">
                      The draft couldn&apos;t be validated:
                    </p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {message.issues.slice(0, 6).map((issue) => (
                        <li key={issue}>{issue}</li>
                      ))}
                    </ul>
                  </div>
                )}
            </div>
          )
        )}

        {pending && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Spinner className="size-3.5" />
            Thinking…
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t p-2.5"
        aria-label="Message the workflow assistant"
      >
        {!canUsePro && (
          <p className="mb-1.5 text-[11px] text-muted-foreground">
            Premium steps (Agent) require a paid plan.
          </p>
        )}
        {error && (
          <p role="alert" className="mb-1.5 text-xs text-destructive">
            {error}
          </p>
        )}
        <div className="flex items-end gap-1.5">
          <Textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Describe what you want to automate…"
            rows={2}
            maxLength={2000}
            disabled={pending}
            className={cn("min-h-16 resize-none text-xs")}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                (event.metaKey || event.ctrlKey) &&
                !pending
              ) {
                event.preventDefault()
                void send(input)
              }
            }}
          />
          <Button
            type="submit"
            size="icon"
            aria-label="Send message"
            disabled={pending || !input.trim()}
            className="shrink-0 pointer-coarse:size-11"
          >
            {pending ? (
              <Spinner className="size-4" />
            ) : (
              <Send className="size-4" />
            )}
          </Button>
        </div>
        <p className="mt-1 text-[10px] text-muted-foreground">
          Press Ctrl/⌘ + Enter to send.
        </p>
      </form>
    </div>
  )
}
