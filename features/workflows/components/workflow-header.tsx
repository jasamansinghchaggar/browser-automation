"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import Link from "next/link"
import { ArrowLeft, Pencil } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { renameWorkflowAction } from "@/features/workflows/actions"

export function WorkflowHeader({ id, name }: { id: string; name: string }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(name)
  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()
  const rename = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const restoreFocus = useRef(false)

  useEffect(() => {
    if (editing) {
      input.current?.focus()
      input.current?.select()
    } else if (restoreFocus.current) {
      restoreFocus.current = false
      rename.current?.focus()
    }
  }, [editing])

  const close = () => {
    restoreFocus.current = true
    setEditing(false)
  }

  const save = () => {
    const trimmed = value.trim()
    if (!trimmed) {
      setError("Enter a workflow name.")
      input.current?.focus()
      return
    }
    if (trimmed === name) {
      close()
      return
    }
    startTransition(async () => {
      try {
        await renameWorkflowAction({ id, name: trimmed })
        close()
      } catch {
        setError("Couldn’t rename the workflow. Try saving again.")
        input.current?.focus()
      }
    })
  }

  return (
    <div className="flex min-h-11 shrink-0 items-start gap-1 border-b bg-background px-2 py-1 sm:gap-2">
      <Button
        variant="ghost"
        size="sm"
        className="min-h-9 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        asChild
      >
        <Link href="/" aria-label="Back to workflows">
          <ArrowLeft />
          <span className="hidden sm:inline">Workflows</span>
        </Link>
      </Button>
      <div className="min-w-0 flex-1">
        <h1
          className={
            editing
              ? "sr-only"
              : "flex min-h-9 items-center gap-1 text-base font-semibold"
          }
        >
          <span className="min-w-0 truncate">{name}</span>
          {!editing && (
            <Button
              ref={rename}
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Rename workflow"
              onClick={() => {
                setValue(name)
                setError("")
                setEditing(true)
              }}
            >
              <Pencil />
            </Button>
          )}
        </h1>
        {editing && (
          <form
            className="flex flex-col gap-1"
            onSubmit={(event) => {
              event.preventDefault()
              if (!pending) save()
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && !pending) close()
            }}
          >
            <div className="flex flex-wrap items-center gap-1">
              <label htmlFor="workflow-name" className="sr-only">
                Workflow name
              </label>
              <Input
                id="workflow-name"
                ref={input}
                value={value}
                onChange={(event) => {
                  setValue(event.target.value)
                  setError("")
                }}
                readOnly={pending}
                className="min-w-24 flex-1 text-base sm:max-w-72 sm:text-sm"
                maxLength={80}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "workflow-name-error" : undefined}
              />
              <Button size="sm" type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save"}
              </Button>
              <Button
                size="sm"
                type="button"
                variant="ghost"
                onClick={close}
                disabled={pending}
              >
                Cancel
              </Button>
            </div>
            {error && (
              <p
                id="workflow-name-error"
                role="alert"
                className="text-sm text-destructive"
              >
                {error}
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  )
}
