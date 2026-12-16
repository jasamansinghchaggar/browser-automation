"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { WorkflowIcon } from "lucide-react"

import { NewWorkflowButton } from "./new-workflow-button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import type { Workflow } from "@/lib/db/schema"

export function WorkflowNav({
  workflows,
}: {
  workflows: Pick<Workflow, "id" | "name">[]
}) {
  const { state, isMobile, setOpenMobile } = useSidebar()
  const pathname = usePathname()
  const closeMobile = () => setOpenMobile(false)
  const allWorkflows = (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton asChild isActive={pathname === "/"}>
          <Link
            href="/"
            onNavigate={closeMobile}
            aria-current={pathname === "/" ? "page" : undefined}
          >
            All workflows
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
  const links = (
    <SidebarMenu>
      {workflows.map(({ id, name }) => {
        const href = `/workflows/${id}`
        const current = pathname === href
        return (
          <SidebarMenuItem key={id}>
            <SidebarMenuButton asChild isActive={current}>
              <Link
                href={href}
                onNavigate={closeMobile}
                aria-current={current ? "page" : undefined}
              >
                <span>{name}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        )
      })}
    </SidebarMenu>
  )

  const content = (
    <div className="flex flex-col gap-3 px-2 py-2">
      <NewWorkflowButton compact onCreated={closeMobile} />
      {links}
    </div>
  )

  return (
    <SidebarGroup role="navigation" aria-label="Workspace workflows">
      {state === "collapsed" && !isMobile ? (
        <Popover>
          <PopoverTrigger asChild>
            <SidebarMenuButton tooltip="Workflows" aria-label="Workflows">
              <WorkflowIcon />
            </SidebarMenuButton>
          </PopoverTrigger>
          <PopoverContent
            side="right"
            align="start"
            className="max-h-[70dvh] overflow-auto overscroll-contain p-2"
          >
            <div className="px-2 pt-2">{allWorkflows}</div>
            {content}
          </PopoverContent>
        </Popover>
      ) : (
        <>
          <div className="px-2 pb-2">{allWorkflows}</div>
          <SidebarGroupLabel>Workflows</SidebarGroupLabel>
          <SidebarGroupContent>{content}</SidebarGroupContent>
        </>
      )}
    </SidebarGroup>
  )
}
