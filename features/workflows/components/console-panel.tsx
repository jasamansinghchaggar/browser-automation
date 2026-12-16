"use client"

import { useEffect, useRef } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { History } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { useIsMobile } from "@/hooks/use-mobile"
import { cn } from "@/lib/utils"
import { InspectorPanel } from "./inspector-panel"
import { LogsPanel, type ConsoleSelection } from "./logs-panel"
import type { ScheduleView } from "./workflow-schedule-button"

export function ConsolePanel({
  canWatch,
  schedule,
}: {
  canWatch: boolean
  schedule: ScheduleView | null
}) {
  const params = useSearchParams()
  const pathname = usePathname()
  const isMobile = useIsMobile()
  const heading = useRef<HTMLHeadingElement>(null)
  const runId = params.get("run")
  const nodeId = params.get("step")
  const open = Boolean(runId) || params.get("history") === "1"
  const selected: ConsoleSelection | null = !runId
    ? null
    : nodeId
      ? { kind: "step", runId, nodeId }
      : params.get("replay") === "1"
        ? { kind: "replay", runId }
        : { kind: "run", runId }

  const hrefFor = (selection: ConsoleSelection | null, showHistory = true) => {
    const next = new URLSearchParams(params)
    for (const key of ["history", "run", "step", "replay"]) next.delete(key)
    if (selection) {
      next.set("run", selection.runId)
      if (selection.kind === "step") next.set("step", selection.nodeId)
      if (selection.kind === "replay") next.set("replay", "1")
    } else if (showHistory) {
      next.set("history", "1")
    }
    const query = next.toString()
    return query ? `${pathname}?${query}` : pathname
  }

  const navigate = (href: string) => {
    if (href !== `${pathname}${window.location.search}`)
      window.history.pushState(null, "", href)
  }

  const selectionKey = selected ? `${selected.kind}:${runId}:${nodeId}` : null
  useEffect(() => {
    if (isMobile && open) heading.current?.focus()
  }, [isMobile, open, selectionKey])

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next) navigate(hrefFor(null))
        else window.history.replaceState(null, "", hrefFor(null, false))
      }}
    >
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" className="pointer-coarse:min-h-11">
          <History /> Run History
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-5xl">
        <SheetHeader className="min-h-14 shrink-0 border-b pr-16">
          <SheetTitle>Run History</SheetTitle>
          <SheetDescription className="sr-only">
            Inspect run status, step output, and session recordings.
          </SheetDescription>
        </SheetHeader>
        <div
          className={cn(
            "grid min-h-0 flex-1",
            selected && "md:grid-cols-[minmax(15rem,1fr)_minmax(0,2fr)]"
          )}
        >
          <section
            className={cn(
              "min-h-0 min-w-0 overflow-y-auto overscroll-contain",
              selected && "hidden md:block"
            )}
          >
            <h2
              ref={!selected ? heading : undefined}
              tabIndex={-1}
              className="border-b px-4 py-2 text-sm font-medium"
            >
              Workflow runs
            </h2>
            <LogsPanel
              selected={selected}
              hrefFor={hrefFor}
              navigate={navigate}
              canWatch={canWatch}
              schedule={schedule}
              onReturnToCanvas={() =>
                window.history.replaceState(null, "", hrefFor(null, false))
              }
            />
          </section>
          {selected && (
            <section className="flex min-h-0 min-w-0 flex-col overflow-y-auto overscroll-contain md:border-l">
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
                <h2 ref={heading} tabIndex={-1} className="text-sm font-medium">
                  {selected.kind === "step"
                    ? "Step details"
                    : selected.kind === "replay"
                      ? "Session replay"
                      : "Run details"}
                </h2>
                <Button
                  variant="ghost"
                  size="sm"
                  className="pointer-coarse:min-h-11"
                  onClick={() => navigate(hrefFor(null))}
                >
                  Back to run list
                </Button>
              </div>
              <InspectorPanel
                key={selectionKey}
                selection={selected}
                canWatch={canWatch}
                onViewLogs={() =>
                  navigate(hrefFor({ kind: "run", runId: selected.runId }))
                }
              />
            </section>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
