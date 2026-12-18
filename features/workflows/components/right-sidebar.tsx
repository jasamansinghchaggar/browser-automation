"use client"

import { useId, useRef, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useReactFlow, useStore } from "@xyflow/react"
import { Copy, Lock, MoreHorizontal, Play, Square, Trash2 } from "lucide-react"
import { toast } from "sonner"

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ProBadge } from "@/components/pro-badge"
import { BILLING_PATH, PREMIUM_NODES } from "@/lib/plans"
import {
  cancelWorkflowRunAction,
  copyWorkflowAction,
  deleteWorkflowAction,
  runWorkflowAction,
} from "@/features/workflows/actions"
import { WORKFLOW_COPY_PREFIX } from "@/features/workflows/lib/copy-graph"
import { NodeIcon } from "@/features/workflows/components/node-icon"
import {
  AssistantPanel,
  type AssistantChatController,
} from "@/features/workflows/components/assistant-panel"
import { useLiveRun } from "@/features/workflows/components/workflow-runs-provider"
import { useUpstreamConnections } from "@/features/workflows/hooks/use-upstream-connections"
import {
  fieldError,
  getGraphIssues,
} from "@/features/workflows/lib/validate-graph"
import {
  nodeRegistry,
  type NodeDefinition,
  type NodeType,
  type StepNodeType,
} from "@/features/workflows/nodes/node-registry"

export type EditorTab = "add" | "settings" | "assistant"
const nodeTypes = Object.keys(nodeRegistry) as NodeType[]

function ActionNameField({
  title,
  onRename,
}: {
  title: string
  onRename: (title: string) => void
}) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const name = (draft ?? title).trim()

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (name && name !== title) onRename(name)
        setDraft(null)
      }}
    >
      <Field>
        <FieldLabel htmlFor={id}>Action name</FieldLabel>
        <Input
          id={id}
          value={draft ?? title}
          maxLength={80}
          required
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button
          type="submit"
          size="sm"
          variant="outline"
          className="self-start"
          disabled={!name || name === title}
        >
          Save name
        </Button>
      </Field>
    </form>
  )
}

export function StepSettings({
  node,
  showErrors,
}: {
  node: StepNodeType | undefined
  showErrors: boolean
}) {
  const { updateNodeData } = useReactFlow<StepNodeType>()
  const connections = useUpstreamConnections()
  const [activeFieldKey, setActiveFieldKey] = useState<string | null>(null)
  const id = useId()

  if (!node)
    return (
      <p className="p-3 text-sm text-muted-foreground">
        Select a step on the canvas to edit its settings.
      </p>
    )

  const { type, title, values } = node.data
  const definition: NodeDefinition = nodeRegistry[type]
  const target =
    definition.fields.find(
      (field) => field.key === activeFieldKey && !field.options
    ) ?? definition.fields.find((field) => !field.options)

  const updateValue = (key: string, value: string) => {
    updateNodeData(node.id, (current) => ({
      values: { ...current.data.values, [key]: value },
    }))
  }

  return (
    <div className="flex flex-col gap-4 p-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <NodeIcon type={type} />
        {title}
      </h3>
      {node.data.kind === "action" && (
        <ActionNameField
          key={node.id}
          title={title}
          onRename={(title) => updateNodeData(node.id, { title })}
        />
      )}
      <FieldGroup className="gap-4">
        {type === "start" && (
          <Field orientation="horizontal">
            <Checkbox
              id={`${id}-retry`}
              aria-describedby={`${id}-retry-description`}
              checked={node.data.retryFailedActions === true}
              onCheckedChange={(checked) =>
                updateNodeData(node.id, {
                  retryFailedActions: checked === true,
                })
              }
            />
            <FieldContent>
              <FieldLabel htmlFor={`${id}-retry`}>
                Retry failed actions
              </FieldLabel>
              <FieldDescription id={`${id}-retry-description`}>
                Retry the failed action until it succeeds, you stop the run, or
                the run times out. Leave unchecked to stop at the first failure.
              </FieldDescription>
            </FieldContent>
          </Field>
        )}
        {definition.fields.map((field) => {
          const fieldId = `${id}-${field.key}`
          const value = values[field.key] ?? ""
          const error =
            showErrors || value.trim() ? fieldError(field, value) : undefined
          const hint = field.hint ?? field.placeholder
          const props = {
            id: fieldId,
            value,
            "aria-required": field.required,
            "aria-invalid": Boolean(error),
            "aria-describedby":
              [hint && `${fieldId}-hint`, error && `${fieldId}-error`]
                .filter(Boolean)
                .join(" ") || undefined,
            onFocus: () => {
              if (!field.options) setActiveFieldKey(field.key)
            },
            onChange: (
              event: React.ChangeEvent<
                HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
              >
            ) => updateValue(field.key, event.target.value),
          }

          return (
            <Field
              key={field.key}
              data-invalid={Boolean(error)}
              className="gap-1.5"
            >
              <FieldLabel htmlFor={fieldId}>
                {field.label}
                {field.required && <span aria-hidden="true">*</span>}
              </FieldLabel>
              {field.options ? (
                <NativeSelect {...props} className="w-full">
                  <NativeSelectOption value="">
                    Select an option
                  </NativeSelectOption>
                  {field.options.map((option) => (
                    <NativeSelectOption key={option.value} value={option.value}>
                      {option.label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              ) : field.multiline ? (
                <Textarea {...props} placeholder={field.placeholder} />
              ) : (
                <Input
                  {...props}
                  type={field.inputType ?? "text"}
                  placeholder={field.placeholder}
                />
              )}
              {hint && (
                <FieldDescription id={`${fieldId}-hint`}>
                  {hint}
                </FieldDescription>
              )}
              {error && (
                <FieldError id={`${fieldId}-error`}>{error}</FieldError>
              )}
            </Field>
          )
        })}
      </FieldGroup>
      {target && connections.length > 0 && (
        <section
          aria-labelledby={`${id}-connections`}
          className="flex flex-col gap-2"
        >
          <h3 id={`${id}-connections`} className="text-sm font-medium">
            Upstream outputs
          </h3>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            Insert into: <strong>{target.label}</strong>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {connections.map((connection) => (
              <Button
                key={connection.token}
                type="button"
                size="sm"
                variant="outline"
                className="max-w-full pointer-coarse:min-h-11"
                aria-label={`Insert ${connection.label} into ${target.label}`}
                onClick={() =>
                  updateValue(
                    target.key,
                    (values[target.key] ?? "") + connection.token
                  )
                }
              >
                <NodeIcon type={connection.nodeType} />
                <span className="truncate">{connection.label}</span>
              </Button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

export function StepPalette({
  canAddProSteps,
  onAdded,
}: {
  canAddProSteps: boolean
  onAdded?: () => void
}) {
  const { getNodes, getViewport, addNodes } = useReactFlow<StepNodeType>()
  const width = useStore((state) => state.width)
  const height = useStore((state) => state.height)
  const hasStart = useStore((state) =>
    state.nodes.some((node) => node.data.kind === "trigger")
  )

  const add = (type: NodeType) => {
    if (PREMIUM_NODES.has(type) && !canAddProSteps) return
    const definition = nodeRegistry[type]
    const nodes = getNodes()
    if (
      definition.kind === "trigger" &&
      nodes.some((node) => node.data.kind === "trigger")
    )
      return
    const titles = new Set(
      nodes
        .filter((node) => node.data.type === type)
        .map((node) => node.data.title)
    )
    let number = titles.size + 1
    while (titles.has(`${definition.label} ${number}`)) number++
    const { x, y, zoom } = getViewport()
    addNodes({
      id: crypto.randomUUID(),
      type: "step",
      position: {
        x: (width / 2 - x) / zoom - 100,
        y: (height / 2 - y) / zoom + 55,
      },
      data: {
        type,
        kind: definition.kind,
        title:
          definition.kind === "trigger"
            ? definition.label
            : `${definition.label} ${number}`,
        values: {},
      },
    })
    onAdded?.()
  }

  return (
    <Accordion
      type="multiple"
      defaultValue={["action", "trigger"]}
      className="px-3 py-2"
    >
      {(["action", "trigger"] as const).map((kind) => (
        <AccordionItem key={kind} value={kind}>
          <AccordionTrigger>
            {kind === "action" ? "Actions" : "Triggers"}
          </AccordionTrigger>
          <AccordionContent className="flex flex-col gap-1">
            {nodeTypes
              .filter((type) => nodeRegistry[type].kind === kind)
              .map((type) => {
                const definition = nodeRegistry[type]
                const premium = PREMIUM_NODES.has(type)
                const locked = premium && !canAddProSteps
                const label = (
                  <>
                    <NodeIcon type={type} />
                    {definition.label}
                    {premium && <ProBadge className="ml-auto" />}
                    {locked && <Lock aria-hidden="true" />}
                  </>
                )
                const className =
                  "w-full justify-start gap-2 px-1.5 pointer-coarse:min-h-11"
                return locked ? (
                  <Button
                    key={type}
                    variant="ghost"
                    className={className}
                    asChild
                  >
                    <Link
                      href={BILLING_PATH}
                      aria-label={`${definition.label} requires Pro. View plans.`}
                    >
                      {label}
                    </Link>
                  </Button>
                ) : (
                  <Button
                    key={type}
                    variant="ghost"
                    className={className}
                    disabled={kind === "trigger" && hasStart}
                    onClick={() => add(type)}
                  >
                    {label}
                    {kind === "trigger" && hasStart && (
                      <span className="ml-auto text-xs text-muted-foreground">
                        Already added
                      </span>
                    )}
                  </Button>
                )
              })}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  )
}

export function WorkflowActions({
  workflowId,
  workflowName,
}: {
  workflowId: string
  workflowName: string
}) {
  const router = useRouter()
  const { getNodes, getEdges } = useReactFlow<StepNodeType>()
  const button = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()
  const [copying, startCopy] = useTransition()
  const openingDialog = useRef(false)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={button}
            size="icon"
            variant="ghost"
            aria-label="Workflow actions"
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          onCloseAutoFocus={(event) => {
            if (openingDialog.current) {
              openingDialog.current = false
              event.preventDefault()
            }
          }}
        >
          <DropdownMenuItem
            disabled={copying}
            onSelect={() => {
              startCopy(async () => {
                try {
                  const token = await copyWorkflowAction(workflowId, {
                    nodes: getNodes(),
                    edges: getEdges(),
                  })
                  const code = `${WORKFLOW_COPY_PREFIX}${token}`
                  let copied = false
                  try {
                    localStorage.setItem(WORKFLOW_COPY_PREFIX, code)
                    copied = true
                  } catch {
                    // The clipboard can still work when browser storage is disabled.
                  }
                  try {
                    await navigator.clipboard.writeText(code)
                    copied = true
                  } catch {
                    // Paste workflow can use the copy code stored in this browser.
                  }
                  if (!copied) throw new Error("Clipboard unavailable.")
                  toast.success(
                    "Workflow copied. Open All workflows to paste it."
                  )
                } catch {
                  toast.error("Couldn’t copy the workflow. Try again.")
                }
              })
            }}
          >
            <Copy /> Copy workflow
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => {
              openingDialog.current = true
              setError("")
              setOpen(true)
            }}
          >
            <Trash2 /> Delete workflow
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (!pending) setOpen(next)
        }}
      >
        <AlertDialogContent
          className="max-h-[90dvh] max-w-[calc(100%-2rem)] overflow-y-auto motion-reduce:animate-none"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            button.current?.focus()
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle className="wrap-anywhere">
              Delete “{workflowName}”?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes the workflow and its run history. This
              can’t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => {
                setError("")
                startTransition(async () => {
                  try {
                    await deleteWorkflowAction(workflowId)
                    router.replace("/")
                  } catch {
                    setError("Couldn’t delete this workflow. Try again.")
                  }
                })
              }}
            >
              {pending ? "Deleting…" : "Delete workflow"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

export function RunButton({
  workflowId,
  canRunPro,
  onIssue,
}: {
  workflowId: string
  canRunPro: boolean
  onIssue: (nodeId: string) => void
}) {
  const { getNodes, getEdges } = useReactFlow<StepNodeType>()
  const nodes = useStore((state) => state.nodes) as StepNodeType[]
  const edges = useStore((state) => state.edges)
  const liveRun = useLiveRun()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState("")
  const id = useId()
  const premium =
    !canRunPro && nodes.find((node) => PREMIUM_NODES.has(node.data.type))
  const issue = premium
    ? { nodeId: premium.id, message: `${premium.data.title} requires Pro.` }
    : getGraphIssues({ nodes, edges })[0]
  const affectedNodeId = issue?.nodeId

  const runOrStop = () => {
    setError("")
    startTransition(async () => {
      try {
        if (liveRun) {
          await cancelWorkflowRunAction(liveRun.id)
        } else {
          await runWorkflowAction({
            id: workflowId,
            graph: { nodes: getNodes(), edges: getEdges() },
          })
        }
      } catch {
        setError(
          liveRun
            ? "Couldn’t stop the run. Try again."
            : "Couldn’t start the run. Try again."
        )
      }
    })
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant={liveRun ? "destructive" : "default"}
        disabled={pending || (!liveRun && Boolean(issue))}
        aria-describedby={error || (!liveRun && issue) ? id : undefined}
        onClick={runOrStop}
      >
        {liveRun ? <Square /> : <Play />}
        {pending
          ? liveRun
            ? "Stopping…"
            : "Starting…"
          : liveRun
            ? "Stop"
            : "Run"}
      </Button>
      <div id={id} className="text-xs text-muted-foreground">
        {error ? (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        ) : (
          !liveRun &&
          issue && (
            <>
              {issue.message}{" "}
              {premium ? (
                <Link className="underline" href={BILLING_PATH}>
                  View plans
                </Link>
              ) : (
                affectedNodeId && (
                  <button
                    type="button"
                    className="rounded-sm underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-8"
                    onClick={() => onIssue(affectedNodeId)}
                  >
                    Show step
                  </button>
                )
              )}
            </>
          )
        )}
      </div>
    </div>
  )
}

export function RightSidebar({
  selected,
  tab,
  setTab,
  canAddProSteps,
  showErrors,
  assistantChat,
}: {
  selected: StepNodeType | undefined
  tab: EditorTab
  setTab: (tab: EditorTab) => void
  canAddProSteps: boolean
  showErrors: boolean
  assistantChat: AssistantChatController
}) {
  return (
    <Tabs
      aria-label="Workflow editor tools"
      value={tab}
      onValueChange={(value) =>
        setTab(
          value === "settings" || value === "assistant" ? value : "add"
        )
      }
      className="size-full min-h-0 gap-0"
    >
      <TabsList className="m-2 max-w-[calc(100%-1rem)] shrink-0 overflow-x-auto">
        <TabsTrigger value="add">Add Steps</TabsTrigger>
        <TabsTrigger value="settings" data-step-settings-tab>
          Step Settings
        </TabsTrigger>
        <TabsTrigger value="assistant">Assistant</TabsTrigger>
      </TabsList>
      <TabsContent
        value="add"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <StepPalette canAddProSteps={canAddProSteps} />
      </TabsContent>
      <TabsContent
        value="settings"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <StepSettings
          key={selected?.id}
          node={selected}
          showErrors={showErrors}
        />
      </TabsContent>
      <TabsContent
        value="assistant"
        forceMount
        className="min-h-0 flex-1 overflow-hidden data-[state=inactive]:hidden"
      >
        <AssistantPanel chat={assistantChat} canUsePro={canAddProSteps} />
      </TabsContent>
    </Tabs>
  )
}
