import { auth } from "@clerk/nextjs/server"

import { getEntitlements } from "@/lib/access"
import { browserbase } from "@/lib/browserbase"
import { getRunBySession } from "@/features/workflows/data"

// Returns the Browserbase live-view URLs for a running session. The secret API
// key never leaves the server; the client only receives short-lived debugger
// URLs. Auth checks mirror the replay route: active org, paid plan, and a run
// that belongs to that org.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { userId, orgId } = await auth()
  if (!userId || !orgId) {
    return new Response("Unauthorized", { status: 401 })
  }

  const { sessionId } = await params
  const { isPro } = await getEntitlements()

  if (!isPro) {
    return new Response("A paid plan is required", { status: 403 })
  }

  const run = await getRunBySession(orgId, sessionId)
  if (!run) {
    return new Response("Session not found", { status: 404 })
  }

  try {
    const urls = await browserbase.sessions.debug(sessionId)

    return Response.json({
      debuggerUrl: urls.debuggerUrl,
      debuggerFullscreenUrl: urls.debuggerFullscreenUrl,
    })
  } catch {
    // The session has ended or Browserbase hasn't registered it yet — nothing to
    // watch. 409 tells the console to show "run finished" rather than an error.
    return new Response("Session is not live", { status: 409 })
  }
}
