"use client"

import { useEffect, useRef, useState } from "react"
import Hls from "hls.js"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"

// How long to wait between polls while Browserbase is still processing the
// recording. The replay lags the session close by a few seconds; this keeps the
// wait responsive without hammering the route.
const POLL_INTERVAL_MS = 2000
const MAX_WAIT_MS = 60_000

type Status = "loading" | "ready" | "error" | "unsupported"

// Plays back a Browserbase session's recording from its session id. The playlist
// is proxied through /api/replays/[sessionId] (which holds the secret key); this
// polls that route until the recording is ready — it lags the session close —
// then feeds the HLS playlist to hls.js.
export function SessionReplay({
  sessionId,
  onViewLogs,
}: {
  sessionId: string
  onViewLogs: () => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState<Status>("loading")
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const url = `/api/replays/${sessionId}`
    const controller = new AbortController()
    const started = Date.now()
    const video = videoRef.current
    let hls: Hls | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const markReady = () => setStatus("ready")
    const markError = () => setStatus("error")

    // Poll until the route stops answering 202 (still processing). A 200 means
    // the playlist exists and we can hand the URL to the player.
    const waitForPlaylist = async () => {
      try {
        const res = await fetch(url, { signal: controller.signal })
        if (controller.signal.aborted) return

        if (res.status === 202 && Date.now() - started < MAX_WAIT_MS) {
          timer = setTimeout(waitForPlaylist, POLL_INTERVAL_MS)
          return
        }
        if (res.status !== 200) {
          markError()
          return
        }

        play()
      } catch {
        if (!controller.signal.aborted) markError()
      }
    }

    // Attach the now-ready playlist to the <video>. Prefer hls.js; fall back to
    // browsers with native HLS (Safari) that can play the manifest directly.
    const play = () => {
      if (!video) return

      if (Hls.isSupported()) {
        hls = new Hls()
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) markError()
        })
        hls.loadSource(url)
        hls.attachMedia(video)
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = url
      } else {
        setStatus("unsupported")
      }
    }

    video?.addEventListener("loadedmetadata", markReady)
    video?.addEventListener("error", markError)
    void waitForPlaylist()

    return () => {
      controller.abort()
      if (timer) clearTimeout(timer)
      video?.removeEventListener("loadedmetadata", markReady)
      video?.removeEventListener("error", markError)
      hls?.destroy()
      video?.removeAttribute("src")
      video?.load()
    }
  }, [sessionId, attempt])

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="relative flex aspect-video w-full items-center justify-center rounded-md bg-black text-white">
        <video
          ref={videoRef}
          controls
          playsInline
          aria-label="Browser session recording"
          className="size-full rounded-md"
          style={{ display: status === "ready" ? "block" : "none" }}
        />
        {status === "loading" && (
          <p role="status" className="flex items-center gap-2 p-3 text-sm">
            <Spinner aria-hidden="true" />
            Preparing recording…
          </p>
        )}
        {(status === "error" || status === "unsupported") && (
          <div className="flex flex-col items-center gap-2 p-3 text-center text-sm">
            <p role="alert">
              {status === "error"
                ? "This recording couldn’t be loaded."
                : "This browser can’t play the recording."}
            </p>
            {status === "error" && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setStatus("loading")
                  setAttempt((previous) => previous + 1)
                }}
              >
                Retry replay
              </Button>
            )}
          </div>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        This recording shows the browser during the run. The text log lists the
        steps and their results.
      </p>
      <Button variant="outline" className="self-start" onClick={onViewLogs}>
        Read the run log
      </Button>
    </div>
  )
}
