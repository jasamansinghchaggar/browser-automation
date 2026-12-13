"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { ArrowLeft, Check, Pencil } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { renameWorkflowAction } from "@/features/workflows/actions"

// The workflow title bar above the canvas: a way back to the dashboard, an
// inline-editable name, and a note that edits sync live to collaborators.
export function WorkflowHeader({ id, name }: { id: string; name: string }) {
  const [isEditing, setIsEditing] = useState(false)
  const [value, setValue] = useState(name)
  const [isPending, startTransition] = useTransition()

  const save = () => {
    const trimmed = value.trim()
    if (!trimmed || trimmed === name) {
      setValue(name)
      setIsEditing(false)
      return
    }

    startTransition(async () => {
      try {
        await renameWorkflowAction({ id, name: trimmed })
        setIsEditing(false)
        toast.success("Workflow renamed")
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Couldn't rename workflow"
        )
        setValue(name)
      }
    })
  }

  return (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border bg-background px-3">
      <Button variant="ghost" size="sm" asChild>
        <Link href="/">
          <ArrowLeft />
          <span className="hidden sm:inline">Dashboard</span>
        </Link>
      </Button>

      {isEditing ? (
        <div className="flex items-center gap-1.5">
          <Input
            autoFocus
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") save()
              if (event.key === "Escape") {
                setValue(name)
                setIsEditing(false)
              }
            }}
            onBlur={save}
            disabled={isPending}
            className="h-8 w-56 text-sm"
            maxLength={80}
          />
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            disabled={isPending}
            onMouseDown={(event) => event.preventDefault()}
            onClick={save}
            aria-label="Save name"
          >
            <Check />
          </Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setIsEditing(true)}
          className="flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium hover:bg-accent"
          title="Rename workflow"
        >
          <span className="truncate">{value}</span>
          <Pencil className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      )}

      <span className="ml-auto hidden text-xs text-muted-foreground sm:inline">
        Edits sync live with your team
      </span>
    </div>
  )
}
