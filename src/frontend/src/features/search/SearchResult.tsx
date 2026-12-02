/**
 * One search hit: where it was said, who said it, when, and the words.
 *
 * The whole row is a link to the message (`messageLink`, the one place the format
 * is built: `/c/<channel>?message=<id>`) — a real anchor, so a
 * middle-click and a reload both work — and the channel's jump does the rest. The
 * body is a React text child, never markup, and nothing is highlighted in it: the
 * server returns no match offsets. The date format is the browser's locale, with
 * the hour cycle of the user's clock preference (register D28).
 */

import { Link } from 'react-router-dom'

import type { Message } from '../../lib/api/messaging'
import { messageLink } from '../channels/messageLink'
import { MessageText } from '../mentions/MessageText'
import { formatDateTime, useClock } from '../settings/clock'

interface Props {
  message: Message
  /** `#general`, or the other person's name for a DM; `null` while unknown — shown as `#…`. */
  channelTitle: string | null
  authorName: string
}

export function SearchResult({ message, channelTitle, authorName }: Props) {
  const clock = useClock()
  return (
    <Link
      to={messageLink(message)}
      data-testid="search-result"
      data-message-id={message.id}
      className="flex min-h-11 flex-col gap-0.5 rounded-xl px-3 py-2 hover:bg-surface"
    >
      <span className="flex items-baseline gap-2 text-xs text-ink-muted">
        <span className="font-bold text-ink">{channelTitle ?? '#…'}</span>
        <span>{authorName}</span>
        <time dateTime={message.createdAt}>{formatDateTime(message.createdAt, clock)}</time>
        {message.editedAt && <span>(edited)</span>}
      </span>
      <p className="text-sm whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
        <MessageText body={message.body} />
      </p>
    </Link>
  )
}
