import { createClerkClient } from "@clerk/backend"
import { isClerkAPIResponseError } from "@clerk/backend/errors"
import {
  isDeveloperProfile,
  isPaidPlanSlug,
  parseList,
} from "../../../lib/plans"
import type { WorkflowSchedule } from "../../../lib/db/schema"

export async function scheduleCanRunPremiumSteps(
  { orgId, authorizedBy }: Pick<WorkflowSchedule, "orgId" | "authorizedBy">,
  development: boolean
) {
  const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY })
  if (authorizedBy) {
    try {
      const { data: memberships } =
        await clerk.organizations.getOrganizationMembershipList({
          organizationId: orgId,
          userId: [authorizedBy],
          limit: 1,
        })
      if (
        memberships.length > 0 &&
        (development ||
          isDeveloperProfile(
            await clerk.users.getUser(authorizedBy),
            parseList(process.env.DEVELOPER_EMAILS)
          ))
      ) {
        return true
      }
    } catch (error) {
      // A deleted user or organization no longer grants developer access.
      if (!isClerkAPIResponseError(error) || error.status !== 404) throw error
    }
  }

  try {
    const subscription =
      await clerk.billing.getOrganizationBillingSubscription(orgId)
    const now = Date.now()
    return subscription.subscriptionItems.some(
      (item) =>
        item.plan &&
        isPaidPlanSlug(item.plan.slug) &&
        (item.status === "active" ||
          (item.status === "canceled" &&
            item.periodEnd !== null &&
            item.periodEnd > now))
    )
  } catch (error) {
    if (
      isClerkAPIResponseError(error) &&
      (error.status === 404 ||
        error.errors.some(({ code }) => code === "billing_not_enabled"))
    ) {
      return false
    }
    throw error
  }
}
