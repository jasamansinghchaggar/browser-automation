"use client"

import Link from "next/link"
import { Sparkles } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useEntitlements } from "@/features/workflows/hooks/use-entitlements"

// Sidebar footer card that makes the active plan and the upgrade path visible
// from anywhere in the app.
export function SidebarPlan() {
  const { isLoaded, isDeveloper, isPro } = useEntitlements()

  const label = !isLoaded
    ? "Loading plan…"
    : isDeveloper
      ? "Developer access"
      : isPro
        ? "Pro plan"
        : "Free plan"

  return (
    <div className="m-2 rounded-lg border border-border bg-card p-3 group-data-[collapsible=icon]:hidden">
      <div className="flex items-center gap-2">
        <Sparkles className="size-4 text-primary" />
        <span className="text-sm font-medium">{label}</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {isPro
          ? "All browser features are unlocked."
          : "Unlock the Agent node, replays, and live view."}
      </p>
      <Button
        size="sm"
        variant={isPro ? "outline" : "default"}
        className="mt-2 w-full"
        asChild
      >
        <Link href="/billing">{isPro ? "Manage plan" : "Upgrade"}</Link>
      </Button>
    </div>
  )
}
