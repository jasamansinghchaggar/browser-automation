"use client"

import { useState } from "react"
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
import { ProBadge } from "@/components/pro-badge"
import {
  FREE_PLAN,
  PRO_PLAN,
  isPaidPlanSlug,
  type BillingPlanView,
} from "@/lib/plans"
import { cn } from "@/lib/utils"

function PricingCard({
  title,
  description,
  price,
  perks = [],
  isCurrent,
  showPro,
  children,
}: {
  title: string
  description: string
  price: React.ReactNode
  perks?: string[]
  isCurrent?: boolean
  showPro?: boolean
  children: React.ReactNode
}) {
  return (
    <Card
      className={cn(
        "md:row-span-5 md:grid md:grid-rows-subgrid",
        isCurrent && "ring-primary"
      )}
    >
      <CardHeader className="md:row-span-3 md:has-data-[slot=card-description]:grid-rows-subgrid">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <CardTitle>
            <h2>{title}</h2>
          </CardTitle>
          {isCurrent && <Badge>Current Plan</Badge>}
        </div>
        <CardDescription>{description}</CardDescription>
        <div>{price}</div>
      </CardHeader>
      <CardContent className="flex-1">
        {perks.length > 0 && (
          <ul className="flex flex-col gap-2">
            {perks.map((perk) => (
              <li key={perk} className="flex items-start gap-2">
                <Check
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-primary"
                />
                <span>{perk}</span>
                {showPro && perk !== "Everything in Free" && (
                  <ProBadge className="ml-auto shrink-0" />
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <CardFooter className="items-end">{children}</CardFooter>
    </Card>
  )
}

export function PlanCard({
  plan,
  isCurrent,
}: {
  plan: BillingPlanView
  isCurrent: boolean
}) {
  const [period, setPeriod] = useState<"month" | "annual">("month")
  const supportsAnnual = plan.isRecurring && Boolean(plan.annualLabel)
  const supportsMonthly = Boolean(plan.monthlyLabel)
  const checkoutPeriod =
    supportsMonthly && (!supportsAnnual || period === "month")
      ? "month"
      : "annual"
  const checkoutAvailable =
    plan.publiclyVisible && (supportsMonthly || supportsAnnual)
  const showPro = isPaidPlanSlug(plan.slug)
  const fallback = plan.isDefault ? FREE_PLAN : PRO_PLAN
  const perks =
    plan.features.length > 0
      ? plan.features
      : plan.isDefault || showPro
        ? fallback.features
        : []

  return (
    <PricingCard
      title={plan.name}
      description={
        plan.description ??
        (plan.isDefault || showPro ? (fallback.description ?? "") : "")
      }
      price={
        <>
          <p className="text-2xl font-semibold">
            {plan.monthlyLabel ?? plan.annualLabel ?? "Custom"}
            {plan.isRecurring && (supportsMonthly || supportsAnnual) && (
              <span className="ml-1 text-xs font-normal text-muted-foreground">
                / {supportsMonthly ? "month" : "year"}
              </span>
            )}
          </p>
          {supportsMonthly && supportsAnnual && (
            <p className="text-xs text-muted-foreground">
              or {plan.annualLabel} / year
            </p>
          )}
        </>
      }
      perks={perks}
      showPro={showPro}
      isCurrent={isCurrent}
    >
      {isCurrent || plan.isDefault ? (
        <p className="text-sm text-muted-foreground">
          {plan.isDefault
            ? "Included with your workspace"
            : "Manage in Organization subscription above."}
        </p>
      ) : checkoutAvailable ? (
        <div className="flex w-full flex-col gap-2">
          {supportsMonthly && supportsAnnual && (
            <label className="flex flex-col gap-1 text-sm">
              Billing period
              <select
                className="min-h-10 rounded-md border bg-background px-2 focus-visible:outline-2 focus-visible:outline-ring"
                value={period}
                onChange={(event) =>
                  setPeriod(
                    event.target.value === "annual" ? "annual" : "month"
                  )
                }
              >
                <option value="month">Monthly ({plan.monthlyLabel})</option>
                <option value="annual">Annual ({plan.annualLabel})</option>
              </select>
            </label>
          )}
          <CheckoutButton
            planId={plan.id}
            planPeriod={checkoutPeriod}
            for="organization"
            newSubscriptionRedirectUrl="/billing"
          >
            <Button className="w-full">Choose {plan.name}</Button>
          </CheckoutButton>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Online checkout for {plan.name} is unavailable right now.
        </p>
      )}
    </PricingCard>
  )
}

export function EnterpriseCard({ contact }: { contact: string | null }) {
  return (
    <PricingCard
      title="Enterprise"
      description="Ask us about your team’s workflow requirements."
      price={<p className="text-2xl font-semibold">Custom</p>}
    >
      {contact ? (
        <Button variant="outline" className="w-full" asChild>
          <a href={`mailto:${contact}?subject=Enterprise%20plan`}>
            Contact sales
          </a>
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">
          Enterprise inquiries are currently unavailable.
        </p>
      )}
    </PricingCard>
  )
}
