/**
 * The two rules behind the message list's day dividers (gh-31 Req 5, decision 20): which local
 * day a message belongs to, and what that day is called. Both read the *local* calendar — a
 * message at 23:30 belongs to the day its reader sees on their clock, not the UTC one.
 */

const pad = (value: number) => String(value).padStart(2, '0')

const keyOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

/** The local `YYYY-MM-DD` of a timestamp. */
export function dayKey(iso: string): string {
  return keyOf(new Date(iso))
}

/** "Today", "Yesterday", else the date — with the year only when it is not `now`'s. */
export function dayLabel(iso: string, now: Date): string {
  const date = new Date(iso)
  if (keyOf(date) === keyOf(now)) return 'Today'
  // Calendar arithmetic, not "24 hours ago": a day is 23 or 25 hours long across a clock change.
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (keyOf(date) === keyOf(yesterday)) return 'Yesterday'
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' as const }),
  })
}
