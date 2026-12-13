// A deterministic check that makes browser runs trustworthy. It reads a value
// (usually a {{ nodeId.path }} reference) and fails the step — and therefore the
// run — when the expectation doesn't hold.
export async function assertValue({
  value,
  operator,
  expected,
}: {
  value: string
  operator: string
  expected: string
}) {
  const actual = value ?? ""
  const op = operator || "exists"
  const want = expected ?? ""

  const passed = (() => {
    switch (op) {
      case "equals":
        return actual === want
      case "not-equals":
        return actual !== want
      case "contains":
        return actual.includes(want)
      case "exists":
      default:
        return actual.trim().length > 0
    }
  })()

  if (!passed) {
    const shown = actual.length > 120 ? `${actual.slice(0, 120)}…` : actual
    throw new Error(
      op === "equals" || op === "not-equals"
        ? `Assertion failed: expected ${JSON.stringify(want)} but got ${JSON.stringify(shown)}.`
        : op === "contains"
          ? `Assertion failed: ${JSON.stringify(shown)} does not contain ${JSON.stringify(want)}.`
          : "Assertion failed: the value is empty."
    )
  }

  return { passed: true, value: actual }
}
