/**
 * The Mentions list at `/mentions` (gh-29 Req 7, 8): every mention of the reader in a channel
 * they can see now, newest message first as the server sends it, each with where it was
 * said, who said it, when, the words, and **New** while it is new.
 *
 * Each entry's meta line is a link to the message (`messageLink`, the one place the format is
 * built), so a middle-click and a reload both work, and a plain click elsewhere on the entry
 * follows it too; following it posts that mention's "seen". The entry is not itself an anchor,
 * because a URL in its text is one (gh-40). A
 * refused post — the mention was edited away after the list loaded — does not stop the
 * navigation: the message is still there to land on. Older mentions come by **Load older**.
 */

import { Link, useNavigate } from 'react-router-dom'

import { Button } from '../../components/Button'
import { ProblemBanner } from '../../components/ProblemBanner'
import type { Mention } from '../../lib/api/messaging'
import { messageLink } from '../channels/messageLink'
import { useWorkspaceMembers } from '../channels/useWorkspaceMembers'
import { opensRow } from '../links/rowClick'
import { useChannelNames } from '../search/useChannelNames'
import { formatDateTime, useClock } from '../settings/clock'
import { MessageText } from './MessageText'
import { useMarkMentionSeen, useMentionList } from './useMentions'

interface Props {
  accessToken: string
  workspaceId: string | null
}

interface RowProps {
  item: Mention
  /** `#general`, or the other person's name for a DM; `#…` while unknown. */
  title: string
  author: string
  /** Called when the row or its meta link is followed — never for a URL in the text. */
  onOpen: () => void
}

/**
 * One mention: a `<div>` holding the testid, not an anchor (gh-40 decision 14), because a URL
 * in the text is one. Its meta line is the message's `<Link>`; a plain click elsewhere on the
 * row follows it too (`opensRow`). Both post "seen" once: a click on the meta link reaches the
 * row with an `<a>` in its path, so only the link's own handler fires. A click on a URL in the
 * text is the URL's, and posts nothing (decision 16).
 */
function MentionRow({ item, title, author, onOpen }: RowProps) {
  const clock = useClock()
  const navigate = useNavigate()
  const to = messageLink({
    id: item.messageId,
    channelId: item.channelId,
    threadRootId: item.threadRootId,
  })
  return (
    <div
      data-testid="mention-entry"
      data-new={item.isNew ? 'true' : 'false'}
      onClick={(event) => {
        if (!opensRow(event)) return
        onOpen()
        navigate(to)
      }}
      className="flex min-h-11 cursor-pointer flex-col gap-0.5 rounded-xl px-3 py-2 hover:bg-surface"
    >
      <Link to={to} onClick={onOpen} className="flex items-baseline gap-2 text-xs text-ink-muted">
        <span className="font-medium text-ink">{title}</span>
        <span>{author}</span>
        <time dateTime={item.createdAt}>{formatDateTime(item.createdAt, clock)}</time>
        {item.editedAt && <span>(edited)</span>}
        {item.isNew && <span className="rounded-sm bg-you px-1.5 font-bold text-you-ink">New</span>}
      </Link>
      <p className="text-sm whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
        <MessageText body={item.body} />
      </p>
    </div>
  )
}

export function MentionsPage({ accessToken, workspaceId }: Props) {
  const list = useMentionList(accessToken, workspaceId)
  const directory = useWorkspaceMembers(accessToken, workspaceId)
  const markSeen = useMarkMentionSeen(accessToken, workspaceId)

  const items = list.data?.pages.flatMap((page) => page.items) ?? []
  const channelTitle = useChannelNames(
    accessToken,
    workspaceId,
    items.map((item) => item.channelId),
    directory.nameFor,
  )

  return (
    <div className="flex flex-col gap-3 p-(--gutter)">
      <h1 className="font-display text-heading font-extrabold text-ink">Mentions</h1>

      {list.isPending ? (
        <p className="text-sm text-ink-muted">Loading mentions…</p>
      ) : list.data === undefined ? (
        <div className="flex flex-col items-start gap-3">
          <ProblemBanner error={list.error} />
          <Button onClick={() => void list.refetch()}>Retry</Button>
        </div>
      ) : items.length === 0 ? (
        <p role="status" className="text-sm text-ink-muted">
          Nobody has mentioned you yet.
        </p>
      ) : (
        <ul aria-label="Mentions" className="flex flex-col">
          {items.map((item) => (
            <li key={item.messageId}>
              <MentionRow
                item={item}
                title={channelTitle(item.channelId) ?? '#…'}
                author={directory.nameFor(item.authorId)}
                onOpen={() => markSeen.mutate(item.messageId)}
              />
            </li>
          ))}
        </ul>
      )}

      {list.data !== undefined && <ProblemBanner error={list.error} />}

      {list.hasNextPage && (
        <Button
          variant="plain"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
          className="self-start"
        >
          Load older
        </Button>
      )}
    </div>
  )
}
