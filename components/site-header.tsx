"use client"

import { useSyncExternalStore } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTheme } from "next-themes"
import { CreditCard, Moon, Sun } from "lucide-react"
import { UserButton } from "@clerk/nextjs"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SidebarTrigger } from "@/components/ui/sidebar"

function sectionLabel(pathname: string) {
  if (pathname === "/") return "Dashboard"
  if (pathname.startsWith("/billing")) return "Billing"
  if (pathname.startsWith("/workflows")) return "Workflow"
  return "Dashboard"
}

const subscribe = () => () => {}

function ThemeToggle() {
  const { setTheme, theme, resolvedTheme } = useTheme()
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  )
  const active = mounted && resolvedTheme === "dark" ? "Dark" : "Light"
  const label = !mounted
    ? "Theme"
    : `Theme: ${theme === "system" ? `System (${active})` : active}`

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} title={label}>
          <Moon className="hidden dark:block" />
          <Sun className="block dark:hidden" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={mounted ? theme : undefined}
          onValueChange={setTheme}
        >
          <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">
            Use system setting
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// The persistent top bar: navigation context on the left, account and billing
// affordances on the right. Every page in the dashboard renders below it.
export function SiteHeader() {
  const pathname = usePathname()

  return (
    <header className="flex min-h-14 shrink-0 items-center gap-1 border-b border-border bg-background px-2 sm:gap-2 sm:px-3">
      <SidebarTrigger />
      <span className="truncate text-sm text-muted-foreground">
        {sectionLabel(pathname)}
      </span>

      <div className="ml-auto flex shrink-0 items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          className="min-h-10 min-w-10 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          asChild
        >
          <Link
            href="/billing"
            aria-label="Billing"
            aria-current={pathname === "/billing" ? "page" : undefined}
          >
            <CreditCard />
            <span className="hidden sm:inline">Billing</span>
          </Link>
        </Button>
        <ThemeToggle />
        <UserButton
          appearance={{
            elements: {
              userButtonTrigger:
                "min-h-10 min-w-10 justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11 pointer-coarse:min-w-11",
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
