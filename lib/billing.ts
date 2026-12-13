import "server-only"

import { clerkClient } from "@clerk/nextjs/server"

import type { BillingPlanView } from "@/lib/plans"

export type BillingOverview = {
  plans: BillingPlanView[]
  currentPlanSlugs: string[]
  subscriptionStatus: string | null
  nextPaymentLabel: string | null
  // False when the instance has billing disabled or the API is unreachable, so
  // the page can show setup guidance instead of an empty grid.
  billingAvailable: boolean
}

const EMPTY_OVERVIEW: BillingOverview = {
  plans: [],
  currentPlanSlugs: [],
  subscriptionStatus: null,
  nextPaymentLabel: null,
  billingAvailable: false,
}

function moneyLabel(
  money: { amountFormatted: string; currencySymbol: string } | null | undefined
) {
  if (!money) return null
  return `${money.currencySymbol}${money.amountFormatted}`
}

// Reads every organization plan configured in Clerk Billing plus the active
// org's subscription. The page renders this list, so adding a plan in Clerk is
// all it takes for another tier to appear here.
export async function getBillingOverview(
  orgId: string
): Promise<BillingOverview> {
  const client = await clerkClient()

  try {
    const { data: plans } = await client.billing.getPlanList({
      payerType: "org",
      limit: 50,
    })

    const planViews = plans
      .map((plan) => ({
        plan,
        view: {
          id: plan.id,
          slug: plan.slug,
          name: plan.name,
          description: plan.description,
          isDefault: plan.isDefault,
          isRecurring: plan.isRecurring,
          monthlyLabel: moneyLabel(plan.fee),
          annualLabel: moneyLabel(plan.annualFee),
          features: plan.features.map((feature) => feature.name),
        } satisfies BillingPlanView,
      }))
      .sort((a, b) => {
        // Free/default plan first, then cheapest paid plan.
        if (a.plan.isDefault !== b.plan.isDefault) {
          return a.plan.isDefault ? -1 : 1
        }
        return (a.plan.fee?.amount ?? 0) - (b.plan.fee?.amount ?? 0)
      })
      .map(({ view }) => view)

    let currentPlanSlugs: string[] = []
    let subscriptionStatus: string | null = null
    let nextPaymentLabel: string | null = null

    try {
      const subscription =
        await client.billing.getOrganizationBillingSubscription(orgId)

      currentPlanSlugs = subscription.subscriptionItems
        .map((item) => item.plan?.slug)
        .filter((slug): slug is string => Boolean(slug))
      subscriptionStatus = subscription.status
      nextPaymentLabel = subscription.nextPayment
        ? moneyLabel(subscription.nextPayment.amount)
        : null
    } catch {
      // No subscription (free plan) or billing not enabled for this org.
    }

    return {
      plans: planViews,
      currentPlanSlugs,
      subscriptionStatus,
      nextPaymentLabel,
      billingAvailable: planViews.length > 0,
    }
  } catch (error) {
    console.error("Failed to load Clerk billing plans", error)
    return EMPTY_OVERVIEW
  }
}
