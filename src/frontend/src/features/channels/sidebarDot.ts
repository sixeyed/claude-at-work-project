/**
 * What the Show sidebar button's dot says (gh-41 Req 6): lime for a new mention, paper for
 * unread, none for nothing. The same rule the sidebar's own badges use, so the dot never claims
 * an unread the sidebar would not show — the channel being read does not count.
 */

export type SidebarDot = 'mention' | 'unread' | null

export function sidebarDot(
  mentionCount: number | undefined,
  channels: readonly { id: string; unreadCount: number }[] | undefined,
  readingChannelId: string | null,
): SidebarDot {
  if ((mentionCount ?? 0) > 0) return 'mention'
  const unread = channels?.some((row) => row.unreadCount > 0 && row.id !== readingChannelId)
  return unread ? 'unread' : null
}

export function showSidebarLabel(dot: SidebarDot): string {
  if (dot === 'mention') return 'Show sidebar, new mentions'
  if (dot === 'unread') return 'Show sidebar, unread messages'
  return 'Show sidebar'
}
