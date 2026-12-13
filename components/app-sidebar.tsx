import * as React from "react"
import { OrganizationSwitcher } from "@clerk/nextjs"
import { auth } from "@clerk/nextjs/server"

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from "@/components/ui/sidebar"
import { WorkflowNav } from "@/features/workflows/components/workflow-nav"
import { listWorkflows } from "@/features/workflows/data"
import { SidebarPlan } from "@/features/billing/components/sidebar-plan"
import { getBillingOverview } from "@/lib/billing"
import { getEntitlements } from "@/lib/access"

export async function AppSidebar({
  ...props
}: React.ComponentProps<typeof Sidebar>) {
  const { orgId } = await auth()
  const [workflows, billing, { isDeveloper, isLocal }] = await Promise.all([
    orgId ? listWorkflows(orgId, 15) : [],
    orgId ? getBillingOverview(orgId) : null,
    getEntitlements(),
  ])

  return (
    <Sidebar variant="inset" collapsible="icon" {...props}>
      <SidebarHeader className="flex-row items-center group-data-[collapsible=icon]:justify-center">
        <OrganizationSwitcher
          afterCreateOrganizationUrl="/"
          afterSelectOrganizationUrl="/"
          afterLeaveOrganizationUrl="/"
          hidePersonal
          appearance={{
            elements: {
              rootBox: "min-w-0 group-data-[collapsible=icon]:!hidden",
              organizationSwitcherTrigger: "w-full justify-between",
            },
          }}
        />
      </SidebarHeader>
      <SidebarContent className="min-h-24">
        <WorkflowNav
          workflows={workflows.map(({ id, name }) => ({ id, name }))}
        />
      </SidebarContent>
      <SidebarFooter>
        <SidebarPlan
          planName={billing?.currentPlan?.name ?? null}
          accessLabel={
            isDeveloper ? "Developer access" : isLocal ? "Local access" : null
          }
        />
      </SidebarFooter>
    </Sidebar>
  )
}
