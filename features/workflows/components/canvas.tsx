"use client"

import { useState, useSyncExternalStore } from "react"
import { useTheme } from "next-themes"
import {
  Controls,
  ReactFlow,
  ConnectionLineType,
  MarkerType,
  type ColorMode,
  type Connection,
  type Edge,
  NodeTypes,
  Panel,
} from "@xyflow/react"
import { useLiveblocksFlow, Cursors } from "@liveblocks/react-flow"
import { AvatarStack } from "@liveblocks/react-ui"

import { StepNode } from "@/features/workflows/components/step-node"
import {
  nodeRegistry,
  type NodeDefinition,
  type StepNodeType,
} from "@/features/workflows/nodes/node-registry"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"

import "@xyflow/react/dist/style.css"
import "@liveblocks/react-ui/styles.css"
import "@liveblocks/react-flow/styles.css"

const nodeTypes: NodeTypes = { step: StepNode }

const initialNodes: StepNodeType[] = [
  {
    id: "start",
    type: "step",
    position: { x: 0, y: 0 },
    data: { type: "start", kind: "trigger", title: "Start", values: {} },
  },
]

const initialEdges: Edge[] = []

function ConnectSteps({
  nodes,
  edges,
  onConnect,
}: {
  nodes: StepNodeType[]
  edges: Edge[]
  onConnect: (connection: Connection) => void
}) {
  const [open, setOpen] = useState(false)
  const [source, setSource] = useState("")
  const [target, setTarget] = useState("")
  const [branch, setBranch] = useState("true")
  const sourceNode = nodes.find((node) => node.id === source)
  const definition: NodeDefinition | undefined =
    sourceNode && nodeRegistry[sourceNode.data.type]
  const branches = definition?.branches?.handles
  const sourceHandle = branches ? branch : null
  const targets = nodes.filter(
    (node) =>
      node.id !== source &&
      node.data.kind === "action" &&
      !edges.some(
        (edge) =>
          edge.source === source &&
          edge.target === node.id &&
          (edge.sourceHandle ?? null) === sourceHandle
      )
  )
  const valid =
    Boolean(sourceNode) && targets.some((node) => node.id === target)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setSource(
            nodes.find((node) => node.data.kind === "trigger")?.id ?? ""
          )
          setTarget("")
          setBranch("true")
        }
        setOpen(next)
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="pointer-coarse:min-h-11">
          Connect steps
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto motion-reduce:animate-none">
        <DialogHeader className="pr-8">
          <DialogTitle>Connect steps</DialogTitle>
          <DialogDescription>
            Choose two steps to set the order they run in.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (!valid) return
            onConnect({
              source,
              target,
              sourceHandle,
              targetHandle: null,
            })
            setOpen(false)
          }}
        >
          <FieldGroup className="gap-3">
            <Field>
              <FieldLabel htmlFor="connection-source">From step</FieldLabel>
              <NativeSelect
                id="connection-source"
                className="w-full"
                value={source}
                onChange={(event) => {
                  setSource(event.target.value)
                  setTarget("")
                  setBranch("true")
                }}
              >
                <NativeSelectOption value="">Select a step</NativeSelectOption>
                {nodes.map((node) => (
                  <NativeSelectOption key={node.id} value={node.id}>
                    {node.data.title}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            {branches && (
              <Field>
                <FieldLabel htmlFor="connection-branch">
                  When condition is
                </FieldLabel>
                <NativeSelect
                  id="connection-branch"
                  className="w-full"
                  value={branch}
                  onChange={(event) => {
                    setBranch(event.target.value)
                    setTarget("")
                  }}
                >
                  {branches.map(({ id, label }) => (
                    <NativeSelectOption key={id} value={id}>
                      {label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="connection-target">To step</FieldLabel>
              <NativeSelect
                id="connection-target"
                className="w-full"
                value={targets.some((node) => node.id === target) ? target : ""}
                onChange={(event) => setTarget(event.target.value)}
              >
                <NativeSelectOption value="">
                  {targets.length ? "Select a step" : "No available steps"}
                </NativeSelectOption>
                {targets.map((node) => (
                  <NativeSelectOption key={node.id} value={node.id}>
                    {node.data.title}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Button type="submit" disabled={!valid}>
              Connect
            </Button>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const emptySubscribe = () => () => {}

// False during server render and hydration, true after mount. Keeps the
// server and initial client render identical to avoid a hydration mismatch.
function useMounted() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )
}

export function Canvas() {
  const { resolvedTheme } = useTheme()
  const mounted = useMounted()
  const colorMode: ColorMode = mounted
    ? ((resolvedTheme as ColorMode) ?? "light")
    : "light"
  const { nodes, edges, onNodesChange, onEdgesChange, onConnect, onDelete } =
    useLiveblocksFlow({
      suspense: true,
      nodes: { initial: initialNodes },
      edges: { initial: initialEdges },
    })

  return (
    <div className="size-full [&_.react-flow\_\_controls-button]:pointer-coarse:size-11">
      <ReactFlow
        nodeTypes={nodeTypes}
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onDelete={onDelete}
        colorMode={colorMode}
        fitView
        connectionLineType={ConnectionLineType.SmoothStep}
        connectionLineStyle={{ stroke: "var(--foreground)", strokeWidth: 2 }}
        defaultEdgeOptions={{
          type: "smoothstep",
          interactionWidth: 28,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: "var(--foreground)",
          },
        }}
        style={
          {
            "--xy-background-color": "var(--background)",
            "--xy-edge-stroke": "var(--foreground)",
            "--xy-edge-stroke-selected": "var(--primary)",
            "--xy-edge-stroke-width": 2,
            "--xy-connectionline-stroke-width": 2,
          } as React.CSSProperties
        }
        maxZoom={1}
      >
        <Controls />
        <Cursors />
        <Panel position="top-right">
          <AvatarStack />
        </Panel>
        {nodes.length <= 1 && (
          <Panel
            position="top-left"
            className="pointer-events-none max-w-[calc(100%-5rem)]"
          >
            <div className="max-w-64 rounded-md border bg-background p-2 text-xs">
              {nodes.length === 0
                ? "Add Start from Add Steps to begin."
                : "Add an action from Add Steps, then drag from Start’s right handle or use Connect steps."}
            </div>
          </Panel>
        )}
        {nodes.length > 1 &&
          nodes.some((node) => node.data.kind === "action") && (
            <Panel position="bottom-right">
              <ConnectSteps nodes={nodes} edges={edges} onConnect={onConnect} />
            </Panel>
          )}
      </ReactFlow>
    </div>
  )
}
