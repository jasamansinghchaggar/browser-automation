"use client"

import { useState, useTransition } from "react"
import { useReactFlow } from "@xyflow/react"
import { CalendarClock } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import type { WorkflowSchedule } from "@/lib/db/schema"
import {
  saveScheduledGraphAction,
  updateWorkflowScheduleAction,
} from "../actions"
import {
  nextScheduledRun,
  scheduleDateInZone,
  type ScheduleSettings,
} from "../lib/schedule"
import type { StepNodeType } from "../nodes/node-registry"

export type ScheduleView = Pick<WorkflowSchedule, "lastSkippedReason"> &
  ScheduleSettings & {
    nextRunAt: string | null
  }

type Repeat = "once" | "daily" | "weekly"

export function WorkflowScheduleButton({
  workflowId,
  schedule,
  onScheduleChange,
  hasSavedGraph,
}: {
  workflowId: string
  schedule: ScheduleView | null
  onScheduleChange: (schedule: ScheduleView | null) => void
  hasSavedGraph: boolean
}) {
  const { getNodes, getEdges } = useReactFlow<StepNodeType>()
  const [open, setOpen] = useState(false)
  const [time, setTime] = useState("09:00")
  const [timezone, setTimezone] = useState("UTC")
  const [startDate, setStartDate] = useState("")
  const [repeat, setRepeat] = useState<Repeat>("once")
  const [previewAfter, setPreviewAfter] = useState<Date>()
  const [savedGraph, setSavedGraph] = useState(false)
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()
  const start = new Date(`${startDate}T00:00:00Z`)
  const settings = {
    time,
    timezone: timezone.trim(),
    startDate,
    once: repeat === "once",
    weekday: repeat === "weekly" ? start.getUTCDay() : null,
  }
  let preview: string | undefined
  let previewError = ""
  try {
    if (previewAfter && startDate) {
      preview = new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: settings.timezone,
      }).format(nextScheduledRun(settings, previewAfter))
    }
  } catch (error) {
    previewError =
      error instanceof RangeError
        ? "Enter a valid time zone, such as America/New_York."
        : (error as Error).message
  }

  const update = (value: ScheduleSettings | null) => {
    setError("")
    startTransition(async () => {
      try {
        const result = await updateWorkflowScheduleAction(workflowId, value)
        if (result.schedule !== undefined) {
          onScheduleChange(result.schedule)
          setOpen(false)
        } else {
          setError(result.error)
        }
      } catch {
        setError("Couldn’t update the schedule. Try again.")
      }
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        if (next) {
          const now = new Date()
          const zone =
            schedule?.timezone ??
            Intl.DateTimeFormat().resolvedOptions().timeZone
          const defaultStart = new Date(now.getTime() + 15 * 60_000)
          setTime(
            schedule?.time ??
              new Intl.DateTimeFormat("en-GB", {
                timeZone: zone,
                hour: "2-digit",
                minute: "2-digit",
                hourCycle: "h23",
              }).format(defaultStart)
          )
          setTimezone(zone)
          setStartDate(
            schedule?.startDate ??
              scheduleDateInZone(
                schedule?.nextRunAt
                  ? new Date(schedule.nextRunAt)
                  : defaultStart,
                zone
              )
          )
          setRepeat(
            !schedule || schedule.once
              ? "once"
              : schedule.weekday === null
                ? "daily"
                : "weekly"
          )
          setPreviewAfter(now)
          setError("")
          setNotice("")
        }
        setOpen(next)
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <CalendarClock data-icon="inline-start" /> Schedule
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Workflow schedule</DialogTitle>
          <DialogDescription>
            Scheduled runs use the last saved workflow. Use Save workflow to
            include canvas edits without starting a run.
          </DialogDescription>
          {schedule?.nextRunAt && (
            <p className="text-sm text-muted-foreground">
              Currently scheduled for{" "}
              {new Intl.DateTimeFormat(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: schedule.timezone,
              }).format(new Date(schedule.nextRunAt))}{" "}
              ({schedule.timezone}).
            </p>
          )}
          {schedule && !schedule.nextRunAt && (
            <p className="text-sm text-muted-foreground">
              No future runs are scheduled.
            </p>
          )}
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (preview && !pending) update(settings)
          }}
        >
          <FieldGroup className="gap-3">
            <Field>
              <FieldLabel htmlFor="workflow-schedule-date">
                Start date
              </FieldLabel>
              <div className="flex gap-2">
                <Input
                  id="workflow-schedule-date"
                  type="date"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                  disabled={pending}
                  required
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => {
                    const now = new Date()
                    try {
                      setStartDate(scheduleDateInZone(now, settings.timezone))
                      setPreviewAfter(now)
                      setError("")
                    } catch {
                      setError("Enter a valid time zone before choosing Today.")
                    }
                  }}
                >
                  Today
                </Button>
              </div>
            </Field>
            <Field>
              <FieldLabel htmlFor="workflow-schedule-time">
                Start time
              </FieldLabel>
              <Input
                id="workflow-schedule-time"
                type="time"
                value={time}
                onChange={(event) => setTime(event.target.value)}
                disabled={pending}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="workflow-schedule-timezone">
                Time zone
              </FieldLabel>
              <Input
                id="workflow-schedule-timezone"
                placeholder="America/New_York"
                value={timezone}
                onChange={(event) => setTimezone(event.target.value)}
                disabled={pending}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="workflow-schedule-recurrence">
                Repeat
              </FieldLabel>
              <NativeSelect
                id="workflow-schedule-recurrence"
                value={repeat}
                onChange={(event) => setRepeat(event.target.value as Repeat)}
                disabled={pending}
              >
                <NativeSelectOption value="once">
                  Does not repeat
                </NativeSelectOption>
                <NativeSelectOption value="daily">Every day</NativeSelectOption>
                <NativeSelectOption value="weekly">
                  Once a week
                </NativeSelectOption>
              </NativeSelect>
              {repeat === "weekly" &&
                startDate &&
                Number.isFinite(start.getTime()) && (
                  <FieldDescription>
                    Repeats every{" "}
                    {new Intl.DateTimeFormat(undefined, {
                      weekday: "long",
                      timeZone: "UTC",
                    }).format(start)}
                    .
                  </FieldDescription>
                )}
            </Field>
          </FieldGroup>
          <p className="text-sm text-muted-foreground" role="status">
            {preview
              ? `Next run with these settings: ${preview} (${settings.timezone})`
              : previewError ||
                "Choose a start date and time to preview the next run."}
          </p>
          {schedule?.lastSkippedReason && (
            <p className="text-sm text-muted-foreground">
              {schedule.lastSkippedReason}
            </p>
          )}
          {!hasSavedGraph && !savedGraph && (
            <p className="text-sm text-muted-foreground">
              Save the workflow before enabling a schedule.
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            When clocks change, nonexistent times are skipped and repeated times
            run once. Occurrences missed by more than 15 minutes are skipped.
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="text-sm">
              {notice}
            </p>
          )}
          <DialogFooter className="flex-wrap">
            {schedule && (
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={() => update(null)}
              >
                Disable schedule
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                setError("")
                setNotice("")
                startTransition(async () => {
                  try {
                    const result = await saveScheduledGraphAction(workflowId, {
                      nodes: getNodes(),
                      edges: getEdges(),
                    })
                    if (result.error) setError(result.error)
                    else {
                      setSavedGraph(true)
                      setNotice("Workflow saved for future scheduled runs.")
                    }
                  } catch {
                    setError("Couldn’t save the workflow. Try again.")
                  }
                })
              }}
            >
              Save workflow
            </Button>
            <Button
              type="submit"
              disabled={pending || !preview || !(savedGraph || hasSavedGraph)}
            >
              {schedule ? "Save schedule" : "Enable schedule"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
