# Browser Automation

Browser Automation is a collaborative web application for building and running browser workflows. Teams assemble steps on a visual canvas, execute them in managed browser sessions, and inspect each run’s status, outputs, and errors.

![Workflow editor showing connected steps on the canvas](design/canvas-2.png)

## Features

- **Visual workflow editor:** Add, configure, and connect steps using the canvas or the keyboard-accessible connection controls.
- **AI workflow assistant:** Describe what you need in the **Assistant** tab and the assistant asks clarifying questions, proposes a validated workflow graph with a preview, and applies it to the canvas on confirmation. Conversation history and notes are saved per workflow.
- **Real-time collaboration:** Share edits and see teammate presence within a Clerk organization.
- **Background execution:** Trigger.dev runs workflows outside the web request and reports progress to the editor.
- **Run history:** Open a run or step by URL, inspect failures, and copy structured output.
- **Pro features:** Add the Agent step, view active browser sessions, and replay recordings when available.

## Getting Started

### Prerequisites

- Node.js 24 LTS and npm. The local Trigger.dev command uses a POSIX-compatible shell.
- A Clerk application with Organizations enabled.
- A PostgreSQL database. The application uses the Neon serverless driver.
- A Trigger.dev project, a Liveblocks project, and a Browserbase account.
- A Resend API key for the workflow worker.

### Install and Configure

```bash
git clone https://github.com/jasamansinghchaggar/browser-automation.git
cd browser-automation
npm ci
cp .env.example .env.local
```

Use [`.env.example`](.env.example) as the configuration reference. `.env.local` is for development credentials only. Both `.env.local` and `.env.prod` are ignored by Git.

| Setting | Purpose |
| --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clerk authentication and organization access. The sample file includes the application’s sign-in and sign-up routes. |
| `DATABASE_URL` | Application database connection string. |
| `DATABASE_URL_UNPOOLED` | Optional direct connection for migrations. Drizzle falls back to `DATABASE_URL`. |
| `TRIGGER_SECRET_KEY` | Trigger.dev key for the target project and environment. Set the matching project reference in [`trigger.config.ts`](trigger.config.ts). |
| `LIVEBLOCKS_SECRET_KEY` | Server-side authentication for collaborative workflow rooms. |
| `BROWSERBASE_API_KEY` | Managed browser sessions, recordings, and the Browserbase Model Gateway used by Stagehand. |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Email credentials and sender address. To send to recipients other than the Resend account owner, use a sender on a verified domain. If no sender is set, the node uses Resend’s test address. |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Google Generative AI key for the workflow assistant. Without it the assistant returns a not-configured message. |
| `GOOGLE_GENERATIVE_AI_MODEL` | Optional assistant model override. Defaults to `gemini-3.5-flash-lite`. |
| `STAGEHAND_MODEL` | Optional workflow runner model override in `provider/model` format. Defaults to `google/gemini-3.5-flash-lite`. Set on the Trigger.dev worker. |
| `DEVELOPER_EMAILS` | Optional comma-separated list of accounts with developer access. Developer accounts can also be designated with `publicMetadata.developer = true` in Clerk. |
| `ENTERPRISE_CONTACT_EMAIL` | Optional sales address displayed on the Billing page. |

### Initialize the Database and Start the Application

Apply the committed database migrations:

```bash
npm run db:migrate
```

Start the Trigger.dev worker and the Next.js server in separate terminals:

```bash
npm run trigger:dev
```

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), sign in, and select or create an organization. Create a workflow, add an **Open URL** step, enter a URL, connect **Start** to **Open URL**, and select **Run**. Open **Run History** to inspect the result.

## Workflow Steps

| Step | Purpose |
| --- | --- |
| Start | Marks the workflow entry point. |
| Open URL | Navigates to a URL and returns the final URL and page title. |
| Act | Performs a browser action described in natural language. |
| Extract | Reads page data and can return named fields. |
| Assert | Checks a value against a condition and fails the run if the check does not pass. |
| Condition | Compares a value and follows the matching **True** or **False** connections. |
| Observe | Finds browser elements or actions matching an instruction. |
| Agent (Pro) | Executes a multi-step browser task from an instruction. |
| Send Email | Sends an HTML email through Resend and returns the email ID. |

Use **Upstream outputs** in Step Settings to insert a reference such as `{{ nodeId.path }}`. The runner resolves these references from earlier steps before executing the current step.

## Reuse and Schedule Workflows

- Choose **Copy workflow** from the editor’s workflow actions, then **Paste workflow** on **All workflows**. Pick the destination organization in the dialog. The new workflow has its own canvas and history. After copying across organizations, review step settings and re-enter any email recipients.
- Open **Schedule** to choose a start date, time, and time zone, then run once, daily, or weekly. **Save workflow** saves canvas changes without starting a run. Scheduled runs use the last saved graph and appear as **Scheduled** in run history. Times skipped when clocks move forward are skipped; repeated times run once.

## Architecture

Liveblocks synchronizes the React Flow graph and collaborator presence. When a user starts a run, the application validates the graph, stores a snapshot in PostgreSQL, and queues a Trigger.dev task. The task executes steps in dependency order and opens a shared Stagehand session on Browserbase when a browser step requires it. Trigger.dev publishes live progress, and PostgreSQL retains run history. The application serves session replay through a server-side proxy.

| Path | Responsibility |
| --- | --- |
| [`app/`](app/) | Authentication, dashboard, workflow editor, billing, and API routes. |
| [`components/`](components/) | Shared navigation, layout, and UI components. |
| [`features/workflows/`](features/workflows/) | Workflow UI, graph validation, step definitions, and the Trigger.dev runner. |
| [`features/billing/`](features/billing/) | Subscription and pricing interface. |
| [`lib/db/`](lib/db/) | Database client, Drizzle schema, and migrations. |
| [`trigger.config.ts`](trigger.config.ts) | Trigger.dev project, runtime, and task discovery. |

## Billing

Enable Clerk Billing for **Organizations** to offer paid subscriptions. Publish an organization plan with a supported paid slug, such as `pro`, and configure its prices in Clerk. The Billing page offers monthly and annual checkout when both prices are configured for the plan.

The workspace sidebar and Billing page display the organization’s subscription separately from developer or local access. Developer accounts can add Pro steps without a paid organization plan. Other accounts need a paid organization plan to add Pro steps.

## Deployment

The Next.js application and Trigger.dev worker are deployed separately.

1. Import the GitHub repository into Vercel, select the **Next.js** preset and **Node.js 24.x**, and set `main` as the production branch. Add the Clerk, database, Trigger.dev, Liveblocks, Browserbase, Resend, and Google Generative AI settings from `.env.prod` to Vercel’s **Production** environment. Select the deployment domain in Clerk’s production instance and use the keys issued by that instance.
2. Apply the committed Drizzle migrations against the production database. On a host with production variables already set, use `npm run db:migrate`. From a checkout with both environments configured, use `npm run env:prod -- db:migrate`.
3. Set `DATABASE_URL`, `BROWSERBASE_API_KEY`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `CLERK_SECRET_KEY` in Trigger.dev’s **Production** environment. If you use `DEVELOPER_EMAILS`, set the same value on the web app and worker so they agree on developer access. Deploy the worker with `npx trigger.dev@4.9.7 deploy --prod --env-file .env.prod`. Run this separately from the Vercel build.
4. Confirm that the web application’s `TRIGGER_SECRET_KEY` targets the same Trigger.dev project and environment. Add the production origin to Clerk and any provider allowlists used by your deployment.

### Running With Production Credentials Locally

Copy `.env.example` to `.env.prod` and fill in production values, including a sender on a verified Resend domain. Leave `DEVELOPER_EMAILS` empty unless you intend to grant a production override.

```bash
npm run env:prod -- build
npm run env:prod -- start
```

These commands use `.env.prod` for application settings and block fallback to `.env.local`. The hosted Trigger.dev worker gets its variables from the Trigger.dev dashboard, not either local file.

## Development Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Next.js development server. |
| `npm run trigger:dev` | Start the local Trigger.dev worker using `.env.local`. |
| `npm run build` / `npm start` | Build or serve the production application. |
| `npm run typecheck` | Check TypeScript types. |
| `npm test` | Run workflow regression tests. |
| `npm run lint` | Run ESLint. |
| `npm run format` | Format TypeScript and TSX files with Prettier. |
| `npm run db:generate` | Generate a migration after a schema change. |
| `npm run db:migrate` | Apply committed migrations. |
| `npm run db:push` | Synchronize the schema directly for local prototyping. |
| `npm run db:studio` | Open Drizzle Studio. |

## Reference

This project is based on the [Code With Antonio browser automation tutorial](https://www.youtube.com/watch?v=1hnyCQW-B4A).
