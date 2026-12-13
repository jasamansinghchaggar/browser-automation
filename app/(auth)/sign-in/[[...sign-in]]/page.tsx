import { SignIn } from "@clerk/nextjs"

export const metadata = { title: "Sign in" }

export default function SignInPage() {
  return (
    <SignIn
      appearance={{
        elements: { rootBox: "max-w-full", cardBox: "max-w-full" },
      }}
    />
  )
}
