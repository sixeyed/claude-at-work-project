/** The `@N` pill a sidebar row carries for mentions of the reader that are still new. */

import { badgeText } from './readState'

export function MentionBadge({ count }: { count: number }) {
  return (
    <span
      data-testid="channel-mention-badge"
      data-count={badgeText(count)}
      aria-label={`${badgeText(count)} mention${count === 1 ? '' : 's'}`}
      className="rounded-full bg-accent px-1.5 text-xs font-semibold text-accent-ink"
    >
      {`@${badgeText(count)}`}
    </span>
  )
}
