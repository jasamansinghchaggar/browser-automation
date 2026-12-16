export function workflowRoomAccess(orgId: string, name: string) {
  return {
    organizationId: orgId,
    defaultAccesses: [],
    groupsAccesses: { [orgId]: ["room:write" as const] },
    metadata: { title: name },
  }
}
