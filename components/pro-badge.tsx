import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

// Marks a feature that needs the Pro plan. Kept tiny and icon-free so it can sit
// inline next to a label in a sidebar row, a table cell, or a pricing list.
export function ProBadge({ className }: { className?: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "border-primary/40 bg-primary/10 px-1.5 py-0 text-[10px] font-semibold tracking-wide text-primary uppercase",
        className
      )}
    >
      Pro
    </Badge>
  )
}
