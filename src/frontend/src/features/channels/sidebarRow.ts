/**
 * The classes of a row in the ink sidebar (the three nav rows, channels and direct messages), by
 * state: the open one is paper with ink text and the lime offset, one with unread messages is
 * paper text, a read one is muted on ink. 40px tall, which Pop allows only in a list with no gap.
 */
export function sidebarRow(isActive: boolean, unread: boolean): string {
  const state = isActive
    ? 'bg-surface-sunken text-ink shadow-pop-sm'
    : `hover:bg-ink-raised ${unread ? 'text-surface-sunken' : 'text-muted-on-ink'}`
  return `flex min-h-10 items-center justify-between gap-2 rounded-md px-2 text-sm ${state}`
}

/** A section's label in the sidebar — CHANNELS, DIRECT MESSAGES: 12px bold, uppercase, muted. */
export const SECTION_HEADING = 'text-xs font-bold uppercase tracking-[0.12em] text-muted-on-ink'
