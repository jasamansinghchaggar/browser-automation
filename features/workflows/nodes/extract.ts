import type { Stagehand } from "@browserbasehq/stagehand"
import { z } from "zod"

// Turn a comma/newline separated field list into a stable object key. Keeps the
// output paths easy to reference as {{ nodeId.extraction.price }}.
function fieldKey(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
}

export async function extract({
  stagehand,
  instruction,
  fields,
}: {
  stagehand: Stagehand
  instruction: string
  fields?: string
}) {
  const keys = (fields ?? "").split(/[,\n]/).map(fieldKey).filter(Boolean)

  // Free-text extraction (the original behavior) when no fields are listed.
  if (keys.length === 0) {
    const { extraction } = await stagehand.extract(instruction)
    return { extraction }
  }

  // A typed object makes downstream asserts and tokens reliable. Unlike the
  // free-text form, this overload returns the parsed object directly, so wrap it
  // under `extraction` to keep one output shape for both modes.
  const shape = Object.fromEntries(
    keys.map((key) => [key, z.string().describe(`Extracted ${key}`)])
  )
  const extraction = await stagehand.extract(instruction, z.object(shape))

  return { extraction }
}
