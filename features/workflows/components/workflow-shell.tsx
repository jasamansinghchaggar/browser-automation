"use client"

import { useRef, useState, type ComponentProps } from "react"
import { useReactFlow, useStore } from "@xyflow/react"

import { Button } from "@/components/ui/button"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { useIsMobile } from "@/hooks/use-mobile"
import type { StepNodeType } from "@/features/workflows/nodes/node-registry"

import { Canvas } from "./canvas"
import { ConsolePanel } from "./console-panel"
import {
  AssistantPanel,
  useAssistantChat,
  type AssistantMessageView,
} from "./assistant-panel"
import { WorkflowScheduleButton } from "./workflow-schedule-button"
import {
  RightSidebar,
  RunButton,
  StepPalette,
  StepSettings,
  WorkflowActions,
  type EditorTab,
} from "./right-sidebar"

export function WorkflowShell({
  workflowId,
  workflowName,
  canAddProSteps,
  canRunPro,
  schedule: initialSchedule,
  hasSavedGraph,
  assistantMessages,
  assistantBrief,
}: {
  workflowId: string
  workflowName: string
  canAddProSteps: boolean
  canRunPro: boolean
  schedule: ComponentProps<typeof WorkflowScheduleButton>["schedule"]
  hasSavedGraph: boolean
  assistantMessages: AssistantMessageView[]
  assistantBrief: string
}) {
  const isMobile = useIsMobile()
  const selected = useStore((state) =>
    state.nodes.find((node) => node.selected)
  ) as StepNodeType | undefined
  const { fitView, setNodes } = useReactFlow<StepNodeType>()
  const [tab, setTab] = useState<EditorTab>("add")
  const [selectedId, setSelectedId] = useState(selected?.id)
  const [drawer, setDrawer] = useState<EditorTab | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  const [schedule, setSchedule] = useState(initialSchedule)
  const returnFocus = useRef<HTMLElement | null>(null)
  const assistantChat = useAssistantChat({
    workflowId,
    initialMessages: assistantMessages,
    initialBrief: assistantBrief,
  })

  if (selected?.id !== selectedId) {
    setSelectedId(selected?.id)
    if (selected) setTab("settings")
  }

  const openDrawer = (next: EditorTab) => {
    returnFocus.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    setDrawer(next)
  }

  const showIssue = (nodeId: string) => {
    setShowErrors(true)
    setNodes((nodes) =>
      nodes.map((node) => ({ ...node, selected: node.id === nodeId }))
    )
    void fitView({ nodes: [{ id: nodeId }], maxZoom: 1 })
    setTab("settings")
    if (isMobile) openDrawer("settings")
    else
      document.querySelector<HTMLElement>("[data-step-settings-tab]")?.focus()
  }

  return (
    <div className="flex size-full min-h-64 flex-col">
      <div className="sticky top-0 z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-background px-2 py-1.5">
        <RunButton
          workflowId={workflowId}
          canRunPro={canRunPro}
          onIssue={showIssue}
        />
        <div className="flex flex-wrap items-center gap-1">
          <Button
            variant="outline"
            size="sm"
            className="md:hidden pointer-coarse:min-h-11"
            onClick={() => openDrawer("add")}
          >
            Add Steps
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="md:hidden pointer-coarse:min-h-11"
            onClick={() => openDrawer("settings")}
          >
            Step Settings
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="md:hidden pointer-coarse:min-h-11"
            onClick={() => openDrawer("assistant")}
          >
            Assistant
          </Button>
          <ConsolePanel canWatch={canRunPro} schedule={schedule} />
          <WorkflowScheduleButton
            workflowId={workflowId}
            schedule={schedule}
            onScheduleChange={setSchedule}
            hasSavedGraph={hasSavedGraph}
          />
          <WorkflowActions
            workflowId={workflowId}
            workflowName={workflowName}
          />
        </div>
      </div>
      <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
        <ResizablePanel minSize="12rem">
          <Canvas />
        </ResizablePanel>
        {!isMobile && (
          <>
            <ResizableHandle className="hidden md:flex" />
            <ResizablePanel
              defaultSize="20rem"
              minSize="20rem"
              maxSize="36rem"
              groupResizeBehavior="preserve-pixel-size"
              className="hidden md:block"
            >
              <RightSidebar
                selected={selected}
                tab={tab}
                setTab={setTab}
                canAddProSteps={canAddProSteps}
                showErrors={showErrors}
                assistantChat={assistantChat}
              />
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>
      {isMobile && (
        <Sheet
          open={drawer !== null}
          onOpenChange={(open) => {
            if (!open) setDrawer(null)
          }}
        >
          <SheetContent
            side="bottom"
            className="gap-0 data-[side=bottom]:h-[min(80dvh,36rem)]"
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              returnFocus.current?.focus()
            }}
          >
            <SheetHeader className="min-h-14 shrink-0 border-b pr-16">
              <SheetTitle>
                {drawer === "settings"
                  ? "Step Settings"
                  : drawer === "assistant"
                    ? "Assistant"
                    : "Add Steps"}
              </SheetTitle>
              <SheetDescription className="sr-only">
                {drawer === "settings"
                  ? "Edit the selected workflow step."
                  : drawer === "assistant"
                    ? "Describe the workflow you want the assistant to build."
                    : "Choose a step to add to the canvas."}
              </SheetDescription>
            </SheetHeader>
            <div
              className={
                drawer === "assistant"
                  ? "flex min-h-0 flex-1 flex-col overflow-hidden"
                  : "min-h-0 flex-1 overflow-y-auto overscroll-contain"
              }
            >
              {drawer === "settings" ? (
                <StepSettings
                  key={selected?.id}
                  node={selected}
                  showErrors={showErrors}
                />
              ) : drawer === "assistant" ? (
                <AssistantPanel
                  chat={assistantChat}
                  canUsePro={canAddProSteps}
                />
              ) : (
                <StepPalette
                  canAddProSteps={canAddProSteps}
                  onAdded={() => setDrawer(null)}
                />
              )}
            </div>
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}
