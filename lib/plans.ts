// Plan slugs that count as a paid organization plan. Keep this in sync with the
// plans configured in Clerk Billing (Dashboard → Billing → Plans, Organization
// tab). Any plan in this list unlocks Pro features; everything else is Free.
export const PAID_PLAN_SLUGS = ["pro", "business", "scale", "team"] as const

// Where the pricing table lives inside the dashboard.
export const BILLING_PATH = "/billing"

// The paid surface of the product. Anything here is marked with a Pro badge in
// the UI and enforced server-side by `getEntitlements`.
export const PREMIUM_NODES: ReadonlySet<string> = new Set(["agent"])

// Split a comma/semicolon/whitespace separated env var into a normalized set.
export function parseList(value: string | undefined | null): Set<string> {
  if (!value) return new Set()
  return new Set(
    value
      .split(/[\s,;]+/)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  )
}

// The subset of a Clerk user needed to decide developer access. Kept structural
// so this module stays safe to import from both server and client code.
export type DeveloperCandidate =
  | {
      primaryEmailAddress?: { emailAddress: string } | null
      emailAddresses?: { emailAddress: string }[]
      publicMetadata?: Record<string, unknown>
    }
  | null
  | undefined

// A developer gets every feature regardless of the active organization's plan.
// Set either `publicMetadata.developer = true` on the user in Clerk, or list
// their email in DEVELOPER_EMAILS.
export function isDeveloperProfile(
  user: DeveloperCandidate,
  allowedEmails: Set<string>
): boolean {
  if (!user) return false
  if (user.publicMetadata?.developer === true) return true

  const emails = [
    user.primaryEmailAddress?.emailAddress,
    ...(user.emailAddresses?.map((email) => email.emailAddress) ?? []),
  ]
    .filter((email): email is string => Boolean(email))
    .map((email) => email.toLowerCase())

  return emails.some((email) => allowedEmails.has(email))
}

// ---------------------------------------------------------------------------
// Plan catalog
// ---------------------------------------------------------------------------

// The shape the pricing grid renders. A Clerk plan and a catalog plan are
// structurally identical, so the page can mix both without special cases.
export type BillingPlanView = {
  id: string
  slug: string
  name: string
  description: string | null
  isDefault: boolean
  isRecurring: boolean
  publiclyVisible: boolean
  monthlyLabel: string | null
  annualLabel: string | null
  features: string[]
}

export const FREE_PLAN: BillingPlanView = {
  // Catalog ids never collide with Clerk's `cplan_…` ids.
  id: "catalog_free",
  slug: "free",
  name: "Free",
  description: "Build and run browser workflows with your team.",
  isDefault: true,
  isRecurring: true,
  publiclyVisible: false,
  monthlyLabel: "$0",
  annualLabel: null,
  features: [
    "Visual workflow canvas",
    "Real-time collaboration",
    "Browser nodes (act, extract, observe)",
    "Run history and step output",
  ],
}

// The Pro tier. Once an organization plan with the slug `pro` exists in Clerk,
// the billing page uses Clerk's data and checkout instead of this entry.
export const PRO_PLAN: BillingPlanView = {
  id: "catalog_pro",
  slug: "pro",
  name: "Pro",
  description: "For teams that run browser automation every day.",
  isDefault: false,
  isRecurring: true,
  publiclyVisible: false,
  monthlyLabel: "$29",
  annualLabel: "$290",
  features: [
    "Everything in Free",
    "Agent node for autonomous tasks",
    "Session replays for recorded runs",
    "Live view of running sessions",
  ],
}

// True when a Clerk plan carries paid entitlements.
export function isPaidPlanSlug(slug: string): boolean {
  return (PAID_PLAN_SLUGS as readonly string[]).includes(slug)
}
