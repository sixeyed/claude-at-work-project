/** The unread count pill a sidebar row carries — shared by channels and direct messages. */

import { CountPill } from '../../components/CountPill'
import { badgeLabel, badgeText } from './readState'

export function UnreadBadge({ count }: { count: number }) {
  return (
    <CountPill
      tone="unread"
      data-testid="channel-unread-badge"
      data-count={badgeText(count)}
      aria-label={badgeLabel(count)}
    >
      {badgeText(count)}
    </CountPill>
  )
}
