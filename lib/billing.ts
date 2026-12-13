import "server-only"

import { auth, clerkClient } from "@clerk/nextjs/server"
import { cache } from "react"

import { FREE_PLAN, type BillingPlanView } from "@/lib/plans"

function moneyLabel(
  money: { amountFormatted: string; currencySymbol: string } | null | undefined
) {
  if (!money) return null
  return `${money.currencySymbol}${money.amountFormatted}`
}

export const getBillingOverview = cache(async (orgId: string) => {
  const client = await clerkClient()
  const [catalog, subscription] = await Promise.allSettled([
    client.billing.getPlanList({ payerType: "org", limit: 50 }),
    client.billing.getOrganizationBillingSubscription(orgId),
  ])

  if (catalog.status === "rejected") {
    console.error("Failed to load Clerk billing plans", catalog.reason)
  }
  const plans = catalog.status === "fulfilled" ? catalog.value.data : []
  const toView = (plan: (typeof plans)[number]): BillingPlanView => ({
    id: plan.id,
    slug: plan.slug,
    name: plan.name,
    description: plan.description,
    isDefault: plan.isDefault,
    isRecurring: plan.isRecurring,
    publiclyVisible: plan.publiclyVisible,
    monthlyLabel: moneyLabel(plan.fee),
    annualLabel: moneyLabel(plan.annualFee),
    features: plan.features.map((feature) => feature.name),
  })

  const planViews = [...plans]
    .sort((a, b) => {
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1
      return (a.fee?.amount ?? 0) - (b.fee?.amount ?? 0)
    })
    .map(toView)

  const defaultPlan = planViews.find((plan) => plan.isDefault) ?? FREE_PLAN
  if (subscription.status === "fulfilled") {
    const currentItems = subscription.value.subscriptionItems.filter(
      (item) =>
        item.status === "active" ||
        item.status === "past_due" ||
        (item.status === "canceled" &&
          item.periodEnd !== null &&
          item.periodEnd > Date.now())
    )
    const current =
      currentItems.find((item) => item.plan && !item.plan.isDefault) ??
      currentItems.find((item) => item.plan)
    return {
      plans: planViews,
      currentPlan: current?.plan ? toView(current.plan) : defaultPlan,
      subscriptionStatus: current?.status ?? null,
      nextPaymentLabel: moneyLabel(subscription.value.nextPayment?.amount),
    }
  }

  const error: unknown = subscription.reason
  const noSubscription =
    error instanceof Error && "status" in error && error.status === 404
  const { orgId: activeOrg, has } = await auth()
  const planFromSession =
    activeOrg === orgId
      ? (planViews.find(
          (plan) => !plan.isDefault && has({ plan: `org:${plan.slug}` })
        ) ?? (has({ plan: `org:${defaultPlan.slug}` }) ? defaultPlan : null))
      : null

  return {
    plans: planViews,
    currentPlan: planFromSession ?? (noSubscription ? defaultPlan : null),
    subscriptionStatus: null,
    nextPaymentLabel: null,
  }
})
