export const conditionBranches = [
  { id: "true", label: "True" },
  { id: "false", label: "False" },
] as const

export function evaluateCondition(values: Record<string, string>) {
  const value = values.value ?? ""
  const expected = values.expected ?? ""

  switch (values.operator) {
    case "equals":
      return { matched: value === expected }
    case "not-equals":
      return { matched: value !== expected }
    case "contains":
      return { matched: value.includes(expected) }
    case "empty":
      return { matched: value.trim() === "" }
    default:
      throw new Error("Select a valid condition operator.")
  }
}
