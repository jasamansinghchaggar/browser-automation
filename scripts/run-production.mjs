import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { parse } from "dotenv"

const [command, ...args] = process.argv.slice(2)
const productionKeys = {
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_",
  CLERK_SECRET_KEY: "sk_live_",
  TRIGGER_SECRET_KEY: "tr_prod_",
}
const appKeys = [
  ...Object.keys(productionKeys),
  "DATABASE_URL",
  "LIVEBLOCKS_SECRET_KEY",
  "BROWSERBASE_API_KEY",
  "RESEND_API_KEY",
  "RESEND_FROM_EMAIL",
]

if (!["build", "start", "db:migrate"].includes(command)) {
  console.error("Usage: npm run env:prod -- <build|start|db:migrate>")
  process.exit(1)
}

if (!existsSync(".env.prod")) {
  console.error(
    "Create .env.prod from .env.example and add production credentials."
  )
  process.exit(1)
}

const production = parse(readFileSync(".env.prod"))
const migrationKey = production.DATABASE_URL_UNPOOLED?.trim()
  ? "DATABASE_URL_UNPOOLED"
  : "DATABASE_URL"
const required = command === "db:migrate" ? [migrationKey] : appKeys
const missing = required.filter((key) => !production[key]?.trim())
const wrongEnvironment = Object.entries(productionKeys)
  .filter(
    ([key, prefix]) => production[key] && !production[key].startsWith(prefix)
  )
  .map(([key]) => key)

if (missing.length || wrongEnvironment.length) {
  if (missing.length)
    console.error(`Missing in .env.prod: ${missing.join(", ")}`)
  if (wrongEnvironment.length) {
    console.error(
      `Use production credentials in .env.prod: ${wrongEnvironment.join(", ")}`
    )
  }
  process.exit(1)
}

// Empty values prevent Next.js and Drizzle from loading omitted keys from
// local env files. Only .env.prod supplies values for application settings.
const env = { ...process.env }
for (const file of [
  ".env.example",
  ".env",
  ".env.local",
  ".env.production",
  ".env.production.local",
]) {
  if (!existsSync(file)) continue
  for (const key of Object.keys(parse(readFileSync(file)))) env[key] = ""
}
Object.assign(env, production, { NODE_ENV: "production" })

const npm = process.env.npm_execpath
if (!npm) {
  console.error("Run this command through npm run env:prod.")
  process.exit(1)
}

const result = spawnSync(
  process.execPath,
  [npm, "run", command, "--", ...args],
  { env, stdio: "inherit" }
)
if (result.error) console.error(result.error.message)
process.exitCode = result.status ?? 1
