/**
 * One search hit: where it was said, who said it, when, and the words.
 *
 * The row is no longer one anchor, because a URL in the text is an anchor and anchors do not
 * nest (gh-40 decision 14). Its meta line is the link to the message (`messageLink`, the one
 * place the format is built: `/c/<channel>?message=<id>`) — a real anchor, so a middle-click
 * and a reload both work — and a plain click anywhere else on the row follows it too, through
 * `opensRow`; the channel's jump does the rest. The
 * body is a React text child, never markup, and nothing is highlighted in it: the
 * server returns no match offsets. The date format is the browser's locale, with
 * the hour cycle of the user's clock preference (register D28).
 */

import { Link, useNavigate } from 'react-router-dom'

import type { Message } from '../../lib/api/messaging'
import { messageLink } from '../channels/messageLink'
import { opensRow } from '../links/rowClick'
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
  const navigate = useNavigate()
  const to = messageLink(message)
  return (
    // A click on a plain part of the row opens the message (`opensRow`); the meta line is the
    // real anchor. A keyboard user reaches the message by that link, so the row needs no role.
    <div
      data-testid="search-result"
      data-message-id={message.id}
      onClick={(event) => {
        if (opensRow(event)) navigate(to)
      }}
      className="flex min-h-11 cursor-pointer flex-col gap-0.5 rounded-xl px-3 py-2 hover:bg-surface"
    >
      <Link to={to} className="flex items-baseline gap-2 text-xs text-ink-muted">
        <span className="font-bold text-ink">{channelTitle ?? '#…'}</span>
        <span>{authorName}</span>
        <time dateTime={message.createdAt}>{formatDateTime(message.createdAt, clock)}</time>
        {message.editedAt && <span>(edited)</span>}
      </Link>
      <p className="text-sm whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
        <MessageText body={message.body} />
      </p>
    </div>
  )
}
