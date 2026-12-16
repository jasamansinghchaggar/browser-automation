import type { Node } from "@xyflow/react"
import {
  Bot,
  Eye,
  GitBranch,
  Globe,
  Mail,
  MousePointerClick,
  Pointer,
  ScanText,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react"
import { conditionBranches } from "./condition"

export type StepNodeKind = "trigger" | "action"

// One editable field on a node, rendered as an input in the inspector later.
export type NodeField = {
  key: string
  label: string
  placeholder?: string
  hint?: string
  inputType?: "url" | "email"
  // Render as a multi-line textarea instead of a single-line input.
  multiline?: boolean
  required?: boolean
  // Render a select instead of a text input. The stored value is the option's
  // `value`.
  options?: { label: string; value: string }[]
}

export type NodeOutput = {
  path: string
  label: string
}

// A node type's manifest entry. Add a node by adding an entry to nodeRegistry.
export type NodeDefinition = {
  type: string
  kind: StepNodeKind
  label: string
  icon: LucideIcon
  accent: string // Tailwind classes for the icon chip color
  fields: NodeField[]
  outputs: NodeOutput[]
  branches?: {
    output: string
    handles: readonly { id: string; label: string }[]
  }
}

export const nodeRegistry = {
  start: {
    type: "start",
    kind: "trigger",
    label: "Start",
    icon: MousePointerClick,
    accent: "bg-blue-500 text-white",
    fields: [],
    outputs: [],
  },
  "open-url": {
    type: "open-url",
    kind: "action",
    label: "Open URL",
    icon: Globe,
    accent: "bg-emerald-500 text-white",
    fields: [
      {
        key: "url",
        label: "URL",
        placeholder: "https://youtube.com",
        hint: "Enter a complete URL (for example, https://example.com) or insert an upstream URL.",
        inputType: "url",
        required: true,
      },
    ],
    outputs: [
      { path: "url", label: "URL" },
      { path: "title", label: "Title" },
    ],
  },
  act: {
    type: "act",
    kind: "action",
    label: "Act",
    icon: Pointer,
    accent: "bg-violet-500 text-white",
    fields: [
      {
        key: "instruction",
        label: "Instruction",
        placeholder: "Click the sign in button",
        multiline: true,
        required: true,
      },
    ],
    outputs: [
      { path: "success", label: "Success" },
      { path: "message", label: "Message" },
      { path: "url", label: "URL" },
    ],
  },
  extract: {
    type: "extract",
    kind: "action",
    label: "Extract",
    icon: ScanText,
    accent: "bg-amber-500 text-white",
    fields: [
      {
        key: "instruction",
        label: "Instruction",
        placeholder: "Extract the product price",
        multiline: true,
        required: true,
      },
      {
        key: "fields",
        label: "Fields (optional)",
        placeholder: "price, title, availability",
        hint: "Separate field names with commas.",
      },
    ],
    outputs: [{ path: "extraction", label: "Extraction" }],
  },
  assert: {
    type: "assert",
    kind: "action",
    label: "Assert",
    icon: ShieldCheck,
    accent: "bg-lime-500 text-white",
    fields: [
      {
        key: "value",
        label: "Value",
        placeholder: "{{ extract-1.extraction.price }}",
        hint: "Enter text or insert an upstream output to check.",
        required: true,
      },
      {
        key: "operator",
        label: "Operator",
        placeholder: "Select operator",
        options: [
          { label: "Exists", value: "exists" },
          { label: "Equals", value: "equals" },
          { label: "Does not equal", value: "not-equals" },
          { label: "Contains", value: "contains" },
        ],
      },
      {
        key: "expected",
        label: "Expected",
        placeholder: "99.00",
      },
    ],
    outputs: [
      { path: "passed", label: "Passed" },
      { path: "value", label: "Value" },
    ],
  },
  condition: {
    type: "condition",
    kind: "action",
    label: "Condition",
    icon: GitBranch,
    accent: "bg-indigo-500 text-white",
    branches: { output: "matched", handles: conditionBranches },
    fields: [
      {
        key: "value",
        label: "Value",
        hint: "Enter text or insert an upstream output.",
        required: true,
      },
      {
        key: "operator",
        label: "Operator",
        required: true,
        options: [
          { label: "Equals", value: "equals" },
          { label: "Does not equal", value: "not-equals" },
          { label: "Contains", value: "contains" },
          { label: "Is empty", value: "empty" },
        ],
      },
      {
        key: "expected",
        label: "Expected",
        hint: "Used for comparisons. Leave blank to compare against empty text.",
      },
    ],
    outputs: [{ path: "matched", label: "Matched" }],
  },
  observe: {
    type: "observe",
    kind: "action",
    label: "Observe",
    icon: Eye,
    accent: "bg-sky-500 text-white",
    fields: [
      {
        key: "instruction",
        label: "Instruction",
        placeholder: "Find the sign in button",
        multiline: true,
        required: true,
      },
    ],
    outputs: [
      { path: "matches", label: "Matches" },
      { path: "matches[0].selector", label: "Selector" },
      { path: "matches[0].description", label: "Description" },
    ],
  },
  agent: {
    type: "agent",
    kind: "action",
    label: "Agent",
    icon: Bot,
    accent: "bg-rose-500 text-white",
    fields: [
      {
        key: "instruction",
        label: "Instruction",
        placeholder: "Search for the stock price of NVDA",
        multiline: true,
        required: true,
      },
    ],
    outputs: [
      { path: "success", label: "Success" },
      { path: "message", label: "Message" },
      { path: "completed", label: "Completed" },
      { path: "output", label: "Output" },
    ],
  },
  "send-email": {
    type: "send-email",
    kind: "action",
    label: "Send Email",
    icon: Mail,
    accent: "bg-teal-500 text-white",
    fields: [
      {
        key: "to",
        label: "To",
        placeholder: "person@example.com",
        hint: "Enter one email address or insert an upstream output.",
        inputType: "email",
        required: true,
      },
      {
        key: "subject",
        label: "Subject",
        placeholder: "Hello",
        required: true,
      },
      {
        key: "body",
        label: "Body",
        placeholder: "Write your message…",
        multiline: true,
        required: true,
      },
    ],
    outputs: [{ path: "id", label: "Email ID" }],
  },
} satisfies Record<string, NodeDefinition>

export type NodeType = keyof typeof nodeRegistry

// Plain JSON only (synced through Liveblocks later). type keys into the registry;
// kind and title are denormalized so the server can read them without the registry.
export type StepNodeData = {
  type: NodeType
  kind: StepNodeKind
  title: string
  values: Record<string, string>
  retryFailedActions?: boolean
}

export type StepNodeType = Node<StepNodeData, "step">

export type ActionNodeType = {
  [K in NodeType]: (typeof nodeRegistry)[K]["kind"] extends "action" ? K : never
}[NodeType]
