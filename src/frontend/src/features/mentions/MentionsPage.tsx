/**
 * The Mentions list at `/mentions` (gh-29 Req 7, 8): every mention of the reader in a channel
 * they can see now, newest message first as the server sends it, each with where it was
 * said, who said it, when, the words, and **New** while it is new.
 *
 * Each entry is a link to the message (`messageLink`, the one place the format is built), so
 * a middle-click and a reload both work, and following it posts that mention's "seen". A
 * refused post — the mention was edited away after the list loaded — does not stop the
 * navigation: the message is still there to land on. Older mentions come by **Load older**.
 */

import { Link } from 'react-router-dom'

import { Button } from '../../components/Button'
import { ProblemBanner } from '../../components/ProblemBanner'
import { messageLink } from '../channels/messageLink'
import { useWorkspaceMembers } from '../channels/useWorkspaceMembers'
import { useChannelNames } from '../search/useChannelNames'
import { formatDateTime, useClock } from '../settings/clock'
import { MessageText } from './MessageText'
import { useMarkMentionSeen, useMentionList } from './useMentions'

interface Props {
  accessToken: string
  workspaceId: string | null
}

export function MentionsPage({ accessToken, workspaceId }: Props) {
  const clock = useClock()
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
              <Link
                to={messageLink({
                  id: item.messageId,
                  channelId: item.channelId,
                  threadRootId: item.threadRootId,
                })}
                data-testid="mention-entry"
                data-new={item.isNew ? 'true' : 'false'}
                onClick={() => markSeen.mutate(item.messageId)}
                className="flex min-h-11 flex-col gap-0.5 rounded-xl px-3 py-2 hover:bg-surface"
              >
                <span className="flex items-baseline gap-2 text-xs text-ink-muted">
                  <span className="font-medium text-ink">{channelTitle(item.channelId) ?? '#…'}</span>
                  <span>{directory.nameFor(item.authorId)}</span>
                  <time dateTime={item.createdAt}>{formatDateTime(item.createdAt, clock)}</time>
                  {item.editedAt && <span>(edited)</span>}
                  {item.isNew && (
                    <span className="rounded-sm bg-you px-1.5 font-bold text-you-ink">New</span>
                  )}
                </span>
                <p className="text-sm whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
                  <MessageText body={item.body} />
                </p>
              </Link>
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
