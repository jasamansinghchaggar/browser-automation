"use client"

import { useState, useTransition } from "react"
import { useClerk, useOrganization } from "@clerk/nextjs"
import { ClipboardPaste } from "lucide-react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { listWorkflowCopyDestinations, pasteWorkflowAction } from "../actions"
import { WORKFLOW_COPY_PREFIX, WORKFLOW_ID_PATTERN } from "../lib/copy-graph"

export function PasteWorkflowButton({
  orgId,
  orgSlug,
}: {
  orgId: string
  orgSlug?: string | null
}) {
  const router = useRouter()
  const { setActive } = useClerk()
  const { organization } = useOrganization()
  const [open, setOpen] = useState(false)
  const [destination, setDestination] = useState(orgId)
  const [options, setOptions] = useState<
    Awaited<ReturnType<typeof listWorkflowCopyDestinations>>["organizations"]
  >([])
  const [nextOffset, setNextOffset] = useState<number | null>(null)
  const [createdId, setCreatedId] = useState<string>()
  const [code, setCode] = useState("")
  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()
  const [loadingDestinations, startLoadingDestinations] = useTransition()
  const token = code.trim().startsWith(WORKFLOW_COPY_PREFIX)
    ? code.trim().slice(WORKFLOW_COPY_PREFIX.length)
    : ""
  const loadDestinations = (offset: number) => {
    startLoadingDestinations(async () => {
      try {
        const { organizations, nextOffset } =
          await listWorkflowCopyDestinations(offset)
        setOptions((previous) =>
          offset === 0 ? organizations : [...previous, ...organizations]
        )
        setNextOffset(nextOffset)
      } catch {
        setError(
          "Couldn’t load your other organizations. Try reopening the dialog."
        )
      }
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        if (next) {
          setError("")
          setDestination(orgId)
          setCreatedId(undefined)
          setOptions([])
          setNextOffset(null)
          loadDestinations(0)
          try {
            setCode(localStorage.getItem(WORKFLOW_COPY_PREFIX) ?? "")
          } catch {
            setCode("")
          }
        }
        setOpen(next)
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">
          <ClipboardPaste data-icon="inline-start" /> Paste workflow
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Paste workflow</DialogTitle>
          <DialogDescription>
            Choose where to create the copy. Review step settings after pasting
            into another organization.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            setError("")
            startTransition(async () => {
              let id = createdId
              try {
                if (!id) {
                  const result = await pasteWorkflowAction(token, destination)
                  if (!result.id) {
                    setError(result.error)
                    return
                  }
                  id = result.id
                  setCreatedId(id)
                }
                const path = `/workflows/${id}`
                if (organization?.id === destination) {
                  setOpen(false)
                  router.push(path)
                  return
                }
                await setActive({
                  organization: destination,
                  navigate: ({ decorateUrl }) => {
                    window.location.assign(decorateUrl(path))
                  },
                })
              } catch {
                setError(
                  id
                    ? "The copy was created, but the workspace didn’t switch. Try opening the copy again."
                    : "Couldn’t paste the workflow. Try again."
                )
              }
            })
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="workflow-copy-destination">
                Destination organization
              </FieldLabel>
              <NativeSelect
                id="workflow-copy-destination"
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
                disabled={pending || !!createdId}
              >
                {!options.some((option) => option.id === orgId) && (
                  <NativeSelectOption value={orgId}>
                    {organization?.id === orgId
                      ? organization.name
                      : (orgSlug ?? orgId)}
                  </NativeSelectOption>
                )}
                {options.map(({ id, label }) => (
                  <NativeSelectOption key={id} value={id}>
                    {label}
                    {id === orgId ? " · current" : ""}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {nextOffset !== null && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="self-start"
                  disabled={pending || loadingDestinations || !!createdId}
                  onClick={() => loadDestinations(nextOffset)}
                >
                  Load more organizations
                </Button>
              )}
            </Field>
            <Field>
              <FieldLabel htmlFor="workflow-copy-code">
                Workflow copy code
              </FieldLabel>
              <Input
                id="workflow-copy-code"
                autoComplete="off"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                disabled={pending || !!createdId}
              />
            </Field>
          </FieldGroup>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="submit"
              disabled={
                pending || (!createdId && !WORKFLOW_ID_PATTERN.test(token))
              }
            >
              {createdId
                ? "Open workflow copy"
                : pending
                  ? "Pasting…"
                  : "Create workflow copy"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
