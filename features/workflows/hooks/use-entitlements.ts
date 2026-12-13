"use client"

import { useCallback, useMemo } from "react"
import { useAuth, useUser } from "@clerk/nextjs"
import { useRouter } from "next/navigation"

import {
  BILLING_PATH,
  PAID_PLAN_SLUGS,
  isDeveloperProfile,
  parseList,
} from "@/lib/plans"

export type Entitlements = {
  // Whether Clerk has hydrated the session — `isPro` is not meaningful until
  // this is true, so components should treat `false` as "still loading".
  isLoaded: boolean
  // True for the configured developer account(s), who bypass plan gating.
  isDeveloper: boolean
  // True when the active organization has a paid plan, or the viewer is a
  // developer.
  isPro: boolean
  // Send the user to the pricing page to subscribe / upgrade.
  goToUpgrade: () => void
}

// Tells a component whether the viewer can use Pro features and hands them a
// callback to route to the pricing page. Mirrors lib/access.ts on the server.
export function useEntitlements(): Entitlements {
  const { has, isLoaded } = useAuth()
  const { user } = useUser()
  const router = useRouter()

  const goToUpgrade = useCallback(() => {
    router.push(BILLING_PATH)
  }, [router])

  const isDeveloper = useMemo(
    () =>
      isDeveloperProfile(
        user,
        parseList(process.env.NEXT_PUBLIC_DEVELOPER_EMAILS)
      ),
    [user]
  )

  // `has` is undefined until the session loads; optional-chain and default to
  // false so callers never treat "unknown" as "subscribed".
  const isPro =
    isDeveloper ||
    process.env.NODE_ENV === "development" ||
    PAID_PLAN_SLUGS.some((plan) => has?.({ plan }) ?? false)

  return { isLoaded, isDeveloper, isPro, goToUpgrade }
}
