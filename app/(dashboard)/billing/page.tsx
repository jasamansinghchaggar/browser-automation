import { auth } from "@clerk/nextjs/server"
import { redirect } from "next/navigation"

import { getEntitlements } from "@/lib/access"
import { getBillingOverview } from "@/lib/billing"
import { FREE_PLAN, PRO_PLAN, isPaidPlanSlug } from "@/lib/plans"
import { ManageSubscriptionButton } from "@/features/billing/components/manage-subscription-button"
import {
  EnterpriseCard,
  PlanCard,
} from "@/features/billing/components/plan-card"

export const metadata = { title: "Billing & plans" }

export default async function BillingPage() {
  const { orgId } = await auth()
  if (!orgId) redirect("/")

  const [{ isDeveloper, isLocal }, overview] = await Promise.all([
    getEntitlements(),
    getBillingOverview(orgId),
  ])
  const { currentPlan } = overview
  const visiblePlans = overview.plans.filter(
    (plan) =>
      plan.isDefault || plan.publiclyVisible || plan.id === currentPlan?.id
  )
  if (currentPlan && !visiblePlans.some((plan) => plan.id === currentPlan.id)) {
    visiblePlans.push(currentPlan)
  }
  const plans = [
    ...(visiblePlans.some((plan) => plan.isDefault) ? [] : [FREE_PLAN]),
    ...visiblePlans,
    ...(visiblePlans.some((plan) => isPaidPlanSlug(plan.slug))
      ? []
      : [PRO_PLAN]),
  ]
  const salesEmail = process.env.ENTERPRISE_CONTACT_EMAIL?.trim()
  const salesContact =
    salesEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(salesEmail)
      ? salesEmail
      : null

  return (
    <div className="h-full overflow-y-auto overscroll-contain">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 sm:p-6 md:p-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            Billing &amp; plans
          </h1>
          <p className="text-sm text-muted-foreground">
            Your organization shares one plan across all its members.
          </p>
        </div>
        <section
          aria-labelledby="subscription-title"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
        >
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id="subscription-title" className="font-medium">
              Organization subscription
            </h2>
            <p className="text-sm text-muted-foreground">
              {currentPlan
                ? `${currentPlan.name} plan`
                : "Subscription details are unavailable right now."}
              {overview.subscriptionStatus && !currentPlan?.isDefault
                ? ` · ${overview.subscriptionStatus.replaceAll("_", " ")}`
                : ""}
              {overview.nextPaymentLabel
                ? ` · next payment ${overview.nextPaymentLabel}`
                : ""}
            </p>
            {(isDeveloper || isLocal) && (
              <p className="text-sm text-muted-foreground">
                {isDeveloper ? "Developer access" : "Local access"} includes
                paid run features for testing.
              </p>
            )}
          </div>
          {overview.subscriptionStatus && !currentPlan?.isDefault && (
            <ManageSubscriptionButton />
          )}
        </section>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {plans.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              isCurrent={currentPlan?.id === plan.id}
            />
          ))}
          <EnterpriseCard contact={salesContact} />
        </div>
      </div>
    </div>
  )
}
