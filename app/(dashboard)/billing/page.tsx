import { auth } from "@clerk/nextjs/server"
import { redirect } from "next/navigation"

import { getEntitlements } from "@/lib/access"
import { getBillingOverview } from "@/lib/billing"
import {
  FREE_PLAN,
  PRO_PLAN,
  isPaidPlanSlug,
  type BillingPlanView,
} from "@/lib/plans"
import { ManageSubscriptionButton } from "@/features/billing/components/manage-subscription-button"
import {
  EnterpriseCard,
  PlanCard,
} from "@/features/billing/components/plan-card"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export default async function BillingPage() {
  const { orgId } = await auth()
  if (!orgId) redirect("/")

  const [{ isDeveloper }, overview] = await Promise.all([
    getEntitlements(),
    getBillingOverview(orgId),
  ])

  const currentPlan =
    overview.plans.find(
      (plan) =>
        overview.currentPlanSlugs.includes(plan.slug) ||
        (overview.currentPlanSlugs.length === 0 && plan.isDefault)
    ) ?? null

  const hasSubscription = overview.currentPlanSlugs.length > 0

  // Clerk is the source of truth for plans that exist. The catalog fills the
  // gaps — a Free tier if Clerk returns no default plan, and the Pro tier until
  // an organization plan with the `pro` slug is created in Clerk Billing — so
  // the pricing grid always shows Free, Pro, and Enterprise.
  const hasFreePlan = overview.plans.some((plan) => plan.isDefault)
  const hasProPlan = overview.plans.some((plan) => isPaidPlanSlug(plan.slug))

  const plans: { plan: BillingPlanView; checkoutAvailable: boolean }[] = [
    ...(hasFreePlan ? [] : [{ plan: FREE_PLAN, checkoutAvailable: false }]),
    ...overview.plans.map((plan) => ({ plan, checkoutAvailable: true })),
    ...(hasProPlan ? [] : [{ plan: PRO_PLAN, checkoutAvailable: false }]),
  ]

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 p-6 md:p-8">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              Billing &amp; plans
            </h1>
            {isDeveloper ? (
              <Badge variant="secondary">Developer access</Badge>
            ) : currentPlan ? (
              <Badge variant="outline">{currentPlan.name} plan</Badge>
            ) : null}
          </div>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Plans apply to this organization. Every member shares the plan and
            its features. Upgrades, invoices, and cancellation are handled by
            Clerk&apos;s secure checkout.
          </p>
        </div>

        {isDeveloper && (
          <Card className="border-primary/30 bg-primary/5">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">
                Developer override active
              </CardTitle>
              <CardDescription>
                Your account has full access to every feature regardless of the
                organization&apos;s plan. Checkout still works, so you can test
                the upgrade flow end to end.
              </CardDescription>
            </CardHeader>
          </Card>
        )}

        {hasSubscription && (
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
              <div className="flex flex-col gap-1">
                <CardTitle className="text-base">
                  Current subscription
                </CardTitle>
                <CardDescription>
                  {currentPlan
                    ? `${currentPlan.name} · ${overview.subscriptionStatus ?? "active"}`
                    : "Active subscription"}
                  {overview.nextPaymentLabel
                    ? ` · next payment ${overview.nextPaymentLabel}`
                    : ""}
                </CardDescription>
              </div>
              <ManageSubscriptionButton />
            </CardHeader>
          </Card>
        )}

        {!overview.billingAvailable && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Self-serve billing isn&apos;t configured
              </CardTitle>
              <CardDescription>
                No organization plans were returned by Clerk. Enable Billing and
                create the Free and Pro plans to make them purchasable here.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Clerk Dashboard → Billing → Plans → Organization tab. A plan
                with the slug <code className="font-mono text-xs">pro</code>{" "}
                enables Pro checkout automatically — no redeploy needed.
              </p>
            </CardContent>
          </Card>
        )}

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {plans.map(({ plan, checkoutAvailable }) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              isCurrent={currentPlan?.id === plan.id}
              isDeveloper={isDeveloper}
              checkoutAvailable={checkoutAvailable}
            />
          ))}
          <EnterpriseCard />
        </div>
      </div>
    </div>
  )
}
