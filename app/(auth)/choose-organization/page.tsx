import { TaskChooseOrganization } from "@clerk/nextjs"

export const metadata = { title: "Choose an organization" }

export default function ChooseOrganizationPage() {
  return (
    <TaskChooseOrganization
      redirectUrlComplete="/"
      appearance={{
        elements: { rootBox: "max-w-full", cardBox: "max-w-full" },
      }}
    />
  )
}
