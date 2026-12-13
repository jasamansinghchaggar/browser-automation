"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { PlusIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { createWorkflowAction } from "@/features/workflows/actions"
import { generateSlug } from "@/features/workflows/lib/generate-slug"

export function NewWorkflowButton({
  compact = false,
  onCreated,
}: {
  compact?: boolean
  onCreated?: () => void
}) {
  const router = useRouter()
  const [failed, setFailed] = useState(false)
  const [isPending, startTransition] = useTransition()

  const handleCreateWorkflow = () => {
    setFailed(false)
    startTransition(async () => {
      try {
        const id = await createWorkflowAction(generateSlug())
        onCreated?.()
        router.push(`/workflows/${id}`)
      } catch {
        setFailed(true)
      }
    })
  }

  return (
    <div className="flex flex-col items-start gap-1.5">
      <Button
        onClick={handleCreateWorkflow}
        disabled={isPending}
        variant={compact ? "ghost" : "default"}
        size={compact ? "sm" : "default"}
      >
        {isPending ? <Spinner aria-hidden="true" /> : <PlusIcon />}
        {isPending
          ? "Creating Workflow…"
          : failed
            ? "Retry creating workflow"
            : "New workflow"}
      </Button>
      <span role="status" className="sr-only">
        {isPending ? "Creating Workflow…" : ""}
      </span>
      {failed && (
        <p role="alert" className="text-xs text-destructive">
          Couldn&apos;t create a workflow. Please try again.
        </p>
      )}
    </div>
  )
}
