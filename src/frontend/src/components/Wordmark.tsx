/**
 * Pop's wordmark tile: a lime "C" turned a little. Decorative and with no text of its own the
 * name beside it already says — `aria-hidden`, and its letter is drawn as an icon.
 */
export function Wordmark() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-8 shrink-0 -rotate-6 items-center justify-center rounded-md border-2 border-ink bg-you text-ink"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round">
        <path d="M18 6.5A8 8 0 1 0 18 17.5" />
      </svg>
    </span>
  )
}
