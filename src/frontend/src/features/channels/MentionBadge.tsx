/** The `@N` pill a sidebar row carries for mentions of the reader that are still new. */

import { CountPill } from '../../components/CountPill'
import { badgeText } from './readState'

export function MentionBadge({ count }: { count: number }) {
  return (
    <CountPill
      tone="you"
      data-testid="channel-mention-badge"
      data-count={badgeText(count)}
      aria-label={`${badgeText(count)} mention${count === 1 ? '' : 's'}`}
    >
      {`@${badgeText(count)}`}
    </CountPill>
  )
}
