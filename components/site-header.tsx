"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTheme } from "next-themes"
import { CreditCard, Moon, Sun } from "lucide-react"
import { UserButton } from "@clerk/nextjs"

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"

function sectionLabel(pathname: string) {
  if (pathname === "/") return "Dashboard"
  if (pathname.startsWith("/billing")) return "Billing"
  if (pathname.startsWith("/workflows")) return "Workflow"
  return "Dashboard"
}

// Avoids a hydration mismatch by letting CSS pick the icon from the `.dark`
// class instead of reading the theme during render.
function ThemeToggle() {
  const { setTheme, resolvedTheme } = useTheme()

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle theme"
      title="Toggle theme (D)"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun className="hidden dark:block" />
      <Moon className="block dark:hidden" />
    </Button>
  )
}

// The persistent top bar: navigation context on the left, account and billing
// affordances on the right. Every page in the dashboard renders below it.
export function SiteHeader() {
  const pathname = usePathname()

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background px-3">
      <SidebarTrigger />
      <Separator orientation="vertical" className="h-5" />
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href="/">Workspace</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{sectionLabel(pathname)}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <div className="ml-auto flex items-center gap-1">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/billing">
            <CreditCard />
            <span className="hidden sm:inline">Billing</span>
          </Link>
        </Button>
        <ThemeToggle />
        <UserButton
          appearance={{
            elements: {
              userButtonTrigger: "focus:outline-none",
            },
          }}
        >
          <UserButton.MenuItems>
            <UserButton.Link
              label="Billing & plans"
              labelIcon={<CreditCard className="size-4" />}
              href="/billing"
            />
            <UserButton.Action label="manageAccount" />
          </UserButton.MenuItems>
        </UserButton>
      </div>
    </header>
  )
}
