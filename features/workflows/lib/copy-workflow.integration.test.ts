import assert from "node:assert/strict"
import { after, before, beforeEach, mock, test } from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { LiveObject } from "@liveblocks/client"
import { Liveblocks, LiveblocksError } from "@liveblocks/node"
import { eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"
import { fileURLToPath } from "node:url"
import * as schema from "../../../lib/db/schema"

const userId = "user_copy_test"
const sourceOrgId = "org_source"
const destinationOrgId = "org_destination"
const graph: schema.WorkflowGraph = { nodes: [], edges: [] }
const postgres = new PGlite()
const db = drizzle(postgres, { schema, casing: "snake_case" })
const liveblocks = new Liveblocks({
  baseUrl: "https://liveblocks.test",
  secret: "sk_test_copy_integration",
})

let actions: typeof import("../actions")
let workflowData: typeof import("../data")
let scheduledEntitlements: typeof import("./scheduled-entitlements")
let orgId: string
let token: string
const memberships = new Set<string>()
const checkedOrganizations: string[] = []
const rooms = new Set<string>()
const roomRequests: string[] = []
let storageFails: boolean
let revalidated: boolean
let isDeveloper: boolean

before(async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(
      new URL("../../../lib/db/migrations", import.meta.url)
    ),
  })

  mock.module(new URL("../../../lib/db/index.ts", import.meta.url).href, {
    namedExports: { db },
  })
  mock.module(new URL("../../../lib/liveblocks.ts", import.meta.url).href, {
    namedExports: { liveblocks },
  })
  mock.module(new URL("../../../lib/access.ts", import.meta.url).href, {
    namedExports: {
      getEntitlements: async () => ({
        userId,
        orgId,
        isDeveloper,
        isPro: isDeveloper,
        isLocal: false,
        hasPaidPlan: false,
      }),
    },
  })
  mock.module("@clerk/nextjs/server", {
    namedExports: {
      auth: async () => ({ userId, orgId }),
      clerkClient: async () => ({
        users: {
          getOrganizationMembershipList: async () => ({
            data: [...memberships].map((id) => ({
              organization: { id, name: "Workspace", slug: id },
            })),
            totalCount: memberships.size,
          }),
        },
        organizations: {
          async getOrganizationMembershipList(query: {
            organizationId: string
            userId: string[]
          }) {
            assert.deepEqual(query.userId, [userId])
            checkedOrganizations.push(query.organizationId)
            return { data: memberships.has(query.organizationId) ? [{}] : [] }
          },
        },
      }),
    },
  })
  mock.module("@clerk/backend", {
    namedExports: {
      createClerkClient: () => ({
        organizations: {
          getOrganizationMembershipList: async ({
            organizationId,
          }: {
            organizationId: string
          }) => ({
            data: memberships.has(organizationId) ? [{}] : [],
          }),
        },
        users: {
          getUser: async () => ({ publicMetadata: { developer: isDeveloper } }),
        },
        billing: {
          getOrganizationBillingSubscription: async () => ({
            subscriptionItems: [],
          }),
        },
      }),
    },
  })
  mock.module("next/cache", {
    namedExports: {
      revalidatePath: () => {
        revalidated = true
      },
    },
  })
  const fetchLiveblocks: typeof fetch = async (input, init) => {
    const url = new URL(String(input))
    assert.equal(url.origin, "https://liveblocks.test")
    const request = `${init?.method} ${url.pathname}`
    roomRequests.push(request)

    if (request === "POST /v2/rooms") {
      const { id, organizationId } = JSON.parse(String(init?.body))
      assert.equal(organizationId, destinationOrgId)
      rooms.add(id)
      return Response.json({ id })
    }
    const [, , , roomId] = url.pathname.split("/")
    assert.ok(rooms.has(roomId))
    if (request === `POST /v2/rooms/${roomId}/storage`) {
      return storageFails
        ? Response.json(
            { message: "Test storage setup failure" },
            { status: 422 }
          )
        : Response.json({})
    }
    if (request === `DELETE /v2/rooms/${roomId}`) {
      rooms.delete(roomId)
      return new Response(null, { status: 204 })
    }
    assert.fail(`Unexpected Liveblocks request: ${request}`)
  }
  mock.method(globalThis, "fetch", fetchLiveblocks)

  actions = await import("../actions")
  workflowData = await import("../data")
  scheduledEntitlements = await import("./scheduled-entitlements")
})

beforeEach(async () => {
  await db.delete(schema.workflows)
  memberships.clear()
  memberships.add(sourceOrgId).add(destinationOrgId)
  checkedOrganizations.length = 0
  rooms.clear()
  roomRequests.length = 0
  storageFails = true
  revalidated = false
  isDeveloper = false

  const [source] = await db
    .insert(schema.workflows)
    .values({ orgId: sourceOrgId, name: "Original" })
    .returning()
  orgId = sourceOrgId
  token = await actions.copyWorkflowAction(source.id, graph)
  orgId = destinationOrgId
})

after(async () => {
  mock.restoreAll()
  await postgres.close()
})

async function assertNoDestinationWorkflow() {
  assert.equal(revalidated, false)
  assert.deepEqual(
    await db
      .select({ orgId: schema.workflows.orgId, name: schema.workflows.name })
      .from(schema.workflows),
    [{ orgId: sourceOrgId, name: "Original" }],
    "The original must remain the only workflow in PostgreSQL"
  )
}

test("an expired copy code creates no destination workflow", async () => {
  await db
    .update(schema.workflowCopies)
    .set({ expiresAt: new Date(0) })
    .where(eq(schema.workflowCopies.id, token))

  const result = await actions.pasteWorkflowAction(token, destinationOrgId)

  assert.match(result.error ?? "", /expired/)
  assert.deepEqual(checkedOrganizations, [])
  assert.deepEqual(roomRequests, [])
  await assertNoDestinationWorkflow()
})

test("paste creates a workflow in the selected organization before switching", async (t) => {
  storageFails = false
  orgId = sourceOrgId
  assert.deepEqual(await actions.listWorkflowCopyDestinations(), {
    organizations: [
      { id: sourceOrgId, label: `Workspace (${sourceOrgId})` },
      { id: destinationOrgId, label: `Workspace (${destinationOrgId})` },
    ],
    nextOffset: null,
  })
  const root = new LiveObject({})
  const mutateStorage: typeof liveblocks.mutateStorage = async (
    _roomId,
    callback
  ) => {
    await callback({ root })
  }
  t.mock.method(liveblocks, "mutateStorage", mutateStorage)
  const [source] = await db.select().from(schema.workflows)
  const draft: schema.WorkflowGraph = {
    nodes: [
      {
        id: "email",
        type: "step",
        position: { x: 0, y: 0 },
        data: {
          type: "send-email",
          kind: "action",
          title: "Send email",
          values: { to: "team@example.com", subject: "Hello" },
        },
      },
    ],
    edges: [],
  }
  const code = await actions.copyWorkflowAction(source.id, draft)
  const result = await actions.pasteWorkflowAction(code, destinationOrgId)

  assert.ok(result.id)
  const [copy] = await db
    .select()
    .from(schema.workflows)
    .where(eq(schema.workflows.id, result.id))
  assert.equal(copy.orgId, destinationOrgId)
  assert.equal(checkedOrganizations.length, 2)
  assert.equal(revalidated, true)
  assert.match(JSON.stringify(root.toJSON()), /"subject":"Hello"/)
  assert.doesNotMatch(JSON.stringify(root.toJSON()), /team@example.com/)
})

test("developers can schedule a workflow with a paid step on a free workspace", async () => {
  orgId = sourceOrgId
  const [source] = await db.select().from(schema.workflows)
  const paidGraph: schema.WorkflowGraph = {
    nodes: [
      {
        id: "start",
        type: "step",
        position: { x: 0, y: 0 },
        data: {
          type: "start",
          kind: "trigger",
          title: "Start",
          values: {},
        },
      },
      {
        id: "agent",
        type: "step",
        position: { x: 0, y: 100 },
        data: {
          type: "agent",
          kind: "action",
          title: "Agent",
          values: { instruction: "Read the page title." },
        },
      },
    ],
    edges: [{ id: "start-agent", source: "start", target: "agent" }],
  }
  assert.match(
    (await actions.saveScheduledGraphAction(source.id, paidGraph)).error ?? "",
    /requires Pro/
  )
  isDeveloper = true
  assert.equal(
    (await actions.saveScheduledGraphAction(source.id, paidGraph)).saved,
    true
  )
  const result = await actions.updateWorkflowScheduleAction(source.id, {
    startDate: "2099-01-01",
    time: "09:00",
    timezone: "UTC",
    weekday: null,
    once: true,
  })
  assert.equal(result.schedule?.nextRunAt, "2099-01-01T09:00:00.000Z")
  const [schedule] = await db.select().from(schema.workflowSchedules)
  assert.equal(schedule.authorizedBy, userId)
  const { scheduleCanRunPremiumSteps } = scheduledEntitlements
  assert.equal(await scheduleCanRunPremiumSteps(schedule, false), true)
  isDeveloper = false
  assert.equal(await scheduleCanRunPremiumSteps(schedule, false), false)
  assert.equal(await scheduleCanRunPremiumSteps(schedule, true), true)
  memberships.delete(sourceOrgId)
  assert.equal(await scheduleCanRunPremiumSteps(schedule, true), false)

  const cutoff = new Date("2099-01-01T09:01:00Z")
  const development = schedule.development ?? false
  assert.equal(
    (await workflowData.listDueWorkflowSchedules(cutoff, development)).length,
    1
  )
  assert.equal(
    (await workflowData.listDueWorkflowSchedules(cutoff, !development)).length,
    0
  )
  await workflowData.advanceWorkflowSchedule(schedule, null, null)
  assert.equal(
    (await workflowData.listDueWorkflowSchedules(cutoff, development)).length,
    0
  )
  const finished = await workflowData.getWorkflowSchedule(
    sourceOrgId,
    source.id
  )
  assert.equal(finished?.nextRunAt, null)
  assert.equal(finished?.version, schedule.version)
})

test("revoking source access after copying creates no destination workflow", async () => {
  memberships.delete(sourceOrgId)

  const result = await actions.pasteWorkflowAction(token, destinationOrgId)

  assert.match(result.error ?? "", /no longer have access/)
  assert.deepEqual(checkedOrganizations.sort(), [destinationOrgId, sourceOrgId])
  assert.deepEqual(roomRequests, [])
  await assertNoDestinationWorkflow()
})

test("failed Liveblocks storage setup cleans up the room and creates no destination workflow", async () => {
  await assert.rejects(
    actions.pasteWorkflowAction(token, destinationOrgId),
    (error) => error instanceof LiveblocksError && error.status === 422
  )

  assert.deepEqual(checkedOrganizations.sort(), [destinationOrgId, sourceOrgId])
  assert.equal(roomRequests[0], "POST /v2/rooms")
  assert.match(roomRequests[1], /^POST \/v2\/rooms\/[^/]+\/storage$/)
  assert.equal(
    roomRequests[2],
    roomRequests[1].replace("POST", "DELETE").replace("/storage", "")
  )
  assert.equal(roomRequests.length, 3)
  assert.equal(rooms.size, 0)
  await assertNoDestinationWorkflow()
})
