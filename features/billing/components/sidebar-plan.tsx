"use client"

import Link from "next/link"
import { Sparkles } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useSidebar } from "@/components/ui/sidebar"

export function SidebarPlan({
  planName,
  accessLabel,
}: {
  planName: string | null
  accessLabel: string | null
}) {
  const { setOpenMobile } = useSidebar()

  return (
    <div className="m-2 rounded-lg border border-border bg-card p-3 group-data-[collapsible=icon]:hidden">
      <div className="flex items-center gap-2">
        <Sparkles aria-hidden="true" className="size-4 text-primary" />
        <span className="text-sm font-medium">
          {planName ? `${planName} plan` : "Plan unavailable"}
        </span>
      </div>
      {accessLabel && (
        <p className="mt-1 text-xs text-muted-foreground">{accessLabel}</p>
      )}
      <Button size="sm" variant="outline" className="mt-2 w-full" asChild>
        <Link href="/billing" onNavigate={() => setOpenMobile(false)}>
          View billing
        </Link>
      </Button>
    </div>
  )
}
