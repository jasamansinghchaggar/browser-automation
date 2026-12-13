"use client"

import { CheckoutButton } from "@clerk/nextjs/experimental"
import { Check } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { BillingPlanView } from "@/lib/plans"
import { cn } from "@/lib/utils"
import { ProBadge } from "@/components/pro-badge"

// What each tier unlocks. Clerk plan features are shown when configured; these
// are the fallback so a plan card still explains the product before the feature
// catalog is filled in.
const FREE_PERKS = [
  "Visual workflow canvas",
  "Real-time collaboration",
  "Browser nodes (act, extract, observe)",
  "Run history and step output",
]

const PAID_PERKS = [
  "Everything in Free",
  "Agent node for autonomous tasks",
  "Session replays",
  "Live session view",
]

function perksFor(plan: BillingPlanView) {
  if (plan.features.length > 0) return plan.features
  return plan.isDefault ? FREE_PERKS : PAID_PERKS
}

export function PlanCard({
  plan,
  isCurrent,
  isDeveloper,
  checkoutAvailable = true,
}: {
  plan: BillingPlanView
  isCurrent: boolean
  isDeveloper: boolean
  // False for catalog-only plans (no matching Clerk plan yet): the price and
  // features render, but checkout stays disabled until billing is configured.
  checkoutAvailable?: boolean
}) {
  const isPaid = !plan.isDefault
  const perks = perksFor(plan)

  return (
    <Card
      className={cn(
        "relative flex flex-col",
        isPaid && "border-primary/40 shadow-sm",
        isCurrent && "ring-2 ring-primary/50"
      )}
    >
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            {plan.name}
            {isPaid && <ProBadge />}
          </CardTitle>
          {isCurrent ? (
            <Badge>Current</Badge>
          ) : isDeveloper ? (
            <Badge variant="secondary">Developer</Badge>
          ) : plan.isDefault ? (
            <Badge variant="outline">Free</Badge>
          ) : null}
        </div>
        <CardDescription>
          {plan.description ??
            (plan.isDefault
              ? "Build and run browser workflows with your team."
              : "Unlock the browser features that need more compute.")}
        </CardDescription>
        <div className="flex items-baseline gap-1 pt-2">
          <span className="text-2xl font-semibold tracking-tight">
            {plan.monthlyLabel ?? "Custom"}
          </span>
          {plan.monthlyLabel && (
            <span className="text-xs text-muted-foreground">/ month</span>
          )}
        </div>
        {plan.annualLabel && plan.annualLabel !== plan.monthlyLabel && (
          <p className="text-xs text-muted-foreground">
            or {plan.annualLabel} / year
          </p>
        )}
      </CardHeader>

      <CardContent className="flex-1">
        <ul className="flex flex-col gap-2 text-sm">
          {perks.map((perk) => (
            <li key={perk} className="flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>{perk}</span>
            </li>
          ))}
        </ul>
      </CardContent>

      <CardFooter>
        {isCurrent ? (
          <Button variant="outline" className="w-full" disabled>
            Current plan
          </Button>
        ) : plan.isDefault ? (
          <Button variant="outline" className="w-full" disabled>
            Included
          </Button>
        ) : checkoutAvailable ? (
          <CheckoutButton
            planId={plan.id}
            planPeriod="month"
            for="organization"
            newSubscriptionRedirectUrl="/billing"
          >
            <Button className="w-full">
              {isDeveloper ? "Preview checkout" : "Choose plan"}
            </Button>
          </CheckoutButton>
        ) : (
          <div className="flex w-full flex-col gap-1.5">
            <Button className="w-full" disabled>
              Checkout unavailable
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              {isDeveloper
                ? "Create this plan in Clerk Billing to enable checkout."
                : "This plan isn't available for checkout yet."}
            </p>
          </div>
        )}
      </CardFooter>
    </Card>
  )
}

// A sales-led tier. It isn't a Clerk plan (no checkout), but showing it keeps the
// pricing page honest about the top of the range and gives larger teams a path
// that doesn't require setting up a self-serve plan. Update this address to your
// own sales inbox.
const ENTERPRISE_EMAIL = "sales@example.com"

const ENTERPRISE_PERKS = [
  "Everything in the paid plan",
  "SSO / SAML and SCIM provisioning",
  "Dedicated Browserbase capacity",
  "Priority support and onboarding",
]

export function EnterpriseCard() {
  return (
    <Card className="relative flex flex-col border-dashed">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">Enterprise</CardTitle>
          <Badge variant="outline">Custom</Badge>
        </div>
        <CardDescription>
          For teams running high-volume automation with security and support
          requirements.
        </CardDescription>
        <div className="flex items-baseline gap-1 pt-2">
          <span className="text-2xl font-semibold tracking-tight">
            Let&apos;s talk
          </span>
        </div>
      </CardHeader>

      <CardContent className="flex-1">
        <ul className="flex flex-col gap-2 text-sm">
          {ENTERPRISE_PERKS.map((perk) => (
            <li key={perk} className="flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>{perk}</span>
            </li>
          ))}
        </ul>
      </CardContent>

      <CardFooter>
        <Button variant="outline" className="w-full" asChild>
          <a href={`mailto:${ENTERPRISE_EMAIL}?subject=Enterprise%20plan`}>
            Contact sales
          </a>
        </Button>
      </CardFooter>
    </Card>
  )
}
