import { SignUp } from "@clerk/nextjs"

export const metadata = { title: "Sign up" }

export default function SignUpPage() {
  return (
    <SignUp
      appearance={{
        elements: { rootBox: "max-w-full", cardBox: "max-w-full" },
      }}
    />
  )
}
