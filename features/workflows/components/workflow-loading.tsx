import Link from "next/link"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"

export function WorkflowLoading({
  connecting = false,
}: {
  connecting?: boolean
}) {
  return (
    <div className="flex size-full min-h-0 flex-col items-center gap-3 overflow-y-auto p-4 text-center">
      <div className="my-auto flex flex-col items-center gap-3">
        <p role="status" className="flex items-center gap-2 font-medium">
          <Spinner aria-hidden="true" />
          {connecting
            ? "Connecting to the workflow editor…"
            : "Loading workflow…"}
        </p>
        <p className="text-sm text-muted-foreground">
          If this takes too long, return to Workflows and reopen it.
        </p>
        <Button variant="outline" asChild>
          <Link href="/">Back to workflows</Link>
        </Button>
      </div>
    </div>
  )
}
