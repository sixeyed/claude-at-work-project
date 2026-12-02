/**
 * The mention queries' keys, in a module of their own so the channel list's refresh and the
 * socket can name them without importing `useMentions` (which imports `useChannels`).
 * Re-exported from `useMentions`.
 *
 * **The workspace id leads each key**, as everywhere (doc 06 §4). `mentions-count` is a
 * separate first element on purpose: invalidating the list must not reach the count.
 */

export const mentionKeys = {
  list: (workspaceId: string | null) => ['mentions', workspaceId] as const,
  count: (workspaceId: string | null) => ['mentions-count', workspaceId] as const,
}
