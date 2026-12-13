import { WorkflowIcon } from "lucide-react"

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <main className="flex min-h-dvh flex-col items-center pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))]">
      <div className="my-auto flex w-full flex-col items-center gap-4">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <WorkflowIcon aria-hidden="true" className="size-5" />
          Browser Automation
        </p>
        {children}
      </div>
    </main>
  )
}
