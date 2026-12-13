import "server-only"

import { auth, currentUser } from "@clerk/nextjs/server"

import { PAID_PLAN_SLUGS, isDeveloperProfile, parseList } from "@/lib/plans"

export type Entitlements = {
  userId: string | null
  orgId: string | null
  isDeveloper: boolean
  isPro: boolean
}

// Server-side entitlement check. Call this from server actions and route
// handlers instead of checking `has({ plan: "pro" })` directly, so developer
// access is honoured everywhere.
export async function getEntitlements(): Promise<Entitlements> {
  const { userId, orgId, has } = await auth()

  if (!userId) {
    return {
      userId: null,
      orgId: orgId ?? null,
      isDeveloper: false,
      isPro: false,
    }
  }

  const user = await currentUser()
  const isDeveloper = isDeveloperProfile(
    user,
    parseList(process.env.DEVELOPER_EMAILS)
  )

  // `has` evaluates the active organization, confirmed by the caller.
  const hasPaidPlan = PAID_PLAN_SLUGS.some((plan) => has({ plan }))

  // Local development always has full access so the product is testable
  // without configuring billing or metadata.
  const isPro =
    isDeveloper || hasPaidPlan || process.env.NODE_ENV === "development"

  return { userId, orgId: orgId ?? null, isDeveloper, isPro }
}
