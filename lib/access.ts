import "server-only"

import { auth, currentUser } from "@clerk/nextjs/server"
import { cache } from "react"

import { PAID_PLAN_SLUGS, isDeveloperProfile, parseList } from "@/lib/plans"

export type Entitlements = {
  userId: string | null
  orgId: string | null
  isDeveloper: boolean
  isLocal: boolean
  hasPaidPlan: boolean
  isPro: boolean
}

// Server-side entitlement check. Call this from server actions and route
// handlers instead of checking `has({ plan: "pro" })` directly, so developer
// access is honoured everywhere.
export const getEntitlements = cache(async (): Promise<Entitlements> => {
  const { userId, orgId, has } = await auth()

  if (!userId) {
    return {
      userId: null,
      orgId: orgId ?? null,
      isDeveloper: false,
      isLocal: false,
      hasPaidPlan: false,
      isPro: false,
    }
  }

  const user = await currentUser()
  const isDeveloper = isDeveloperProfile(
    user,
    parseList(process.env.DEVELOPER_EMAILS)
  )

  // `has` evaluates the active organization, confirmed by the caller.
  const hasPaidPlan =
    Boolean(orgId) &&
    PAID_PLAN_SLUGS.some((plan) => has({ plan: `org:${plan}` }))

  // Local development always has full access so the product is testable
  // without configuring billing or metadata.
  const isLocal = process.env.NODE_ENV === "development"
  const isPro = isDeveloper || hasPaidPlan || isLocal

  return {
    userId,
    orgId: orgId ?? null,
    isDeveloper,
    isLocal,
    hasPaidPlan,
    isPro,
  }
})
