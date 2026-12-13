"use client"

import { SubscriptionDetailsButton } from "@clerk/nextjs/experimental"

import { Button } from "@/components/ui/button"

export function ManageSubscriptionButton() {
  return (
    <SubscriptionDetailsButton>
      <Button variant="outline" size="sm">
        Manage subscription
      </Button>
    </SubscriptionDetailsButton>
  )
}
