/**
 * The Designs page's "last updated" text (issue Req 4; plan Decision 16).
 *
 * Elapsed whole minutes, hours and 24-hour days, floored; seven days or more is a
 * date — day and month, with the year when it is not the viewer's current one.
 * `now` is passed in so the function is pure; callers read the clock at render and
 * no timer ticks it, so "just now" stays until something re-renders.
 *
 * The month names are spelled out rather than taken from `Intl`: `en-GB` prints
 * September as "Sept" in current ICU, and the product says "Sep".
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function relativeTime(iso: string, now: Date): string {
  const then = new Date(iso)
  // Negative when this clock is behind the server's: never a negative age.
  const elapsed = now.getTime() - then.getTime()

  if (elapsed < MINUTE) return 'just now'
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`
  if (elapsed < 7 * DAY) {
    const days = Math.floor(elapsed / DAY)
    return days === 1 ? '1 day ago' : `${days} days ago`
  }

  // The local calendar: the year a person sees on their own calendar, not UTC's.
  const date = `${then.getDate()} ${MONTHS[then.getMonth()]}`
  return then.getFullYear() === now.getFullYear() ? date : `${date} ${then.getFullYear()}`
}
