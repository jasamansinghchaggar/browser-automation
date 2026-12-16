import type { WorkflowSchedule } from "../../../lib/db/schema"

export type ScheduleSettings = Pick<
  WorkflowSchedule,
  "time" | "timezone" | "weekday"
> &
  Partial<Pick<WorkflowSchedule, "startDate" | "once">>

const minute = 60_000
const day = 24 * 60 * minute

function wallTime(format: Intl.DateTimeFormat, date: Date) {
  const parts = Object.fromEntries(
    format.formatToParts(date).map(({ type, value }) => [type, Number(value)])
  )
  return Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute
  )
}

export function scheduleDateInZone(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date)
  const part = (type: string) =>
    parts.find((entry) => entry.type === type)?.value
  return `${part("year")}-${part("month")}-${part("day")}`
}

export function nextScheduledRun(settings: ScheduleSettings, after: Date) {
  const { time, timezone, weekday, startDate, once = false } = settings
  const start = startDate ? Date.parse(`${startDate}T00:00:00Z`) : null
  if (
    typeof time !== "string" ||
    !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) ||
    typeof timezone !== "string" ||
    !timezone ||
    /^[+-]/.test(timezone) ||
    (weekday !== null &&
      (!Number.isInteger(weekday) || weekday < 0 || weekday > 6)) ||
    typeof once !== "boolean" ||
    (once && (start === null || weekday !== null)) ||
    (start !== null &&
      (!Number.isFinite(start) ||
        new Date(start).toISOString().slice(0, 10) !== startDate))
  ) {
    throw new Error("Enter a valid date, time, time zone, and repeat option.")
  }

  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  })
  const localDay = Math.floor(wallTime(format, after) / day) * day
  const firstDay = Math.max(localDay, start ?? localDay)
  const [hour, minutes] = time.split(":").map(Number)

  // Try the offsets around each local date. A spring-forward gap has no
  // matching instant; a repeated fall-back time uses only its first instant.
  for (let offset = 0; offset <= (once ? 0 : 14); offset++) {
    const date = firstDay + offset * day
    if (once && date !== start) break
    if (weekday !== null && new Date(date).getUTCDay() !== weekday) continue
    const wall = date + (hour * 60 + minutes) * minute
    const candidates = [wall - day, wall, wall + day].map((sample) => {
      const timezoneOffset = wallTime(format, new Date(sample)) - sample
      return wall - timezoneOffset
    })
    const first = Math.min(
      ...candidates.filter(
        (candidate) => wallTime(format, new Date(candidate)) === wall
      )
    )
    if (Number.isFinite(first) && first > after.getTime())
      return new Date(first)
  }
  if (once) throw new Error("Choose a future date and time for a one-time run.")
  throw new Error("No upcoming run could be calculated.")
}
