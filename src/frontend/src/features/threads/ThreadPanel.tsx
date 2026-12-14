/**
 * A thread, beside the channel: the root, its replies oldest first, a composer.
 *
 * **It never touches the channel's read state** (R13) — no `setReadingChannel`,
 * no `useMarkRead`. A reply is not in the channel's history, so reading one is
 * not reading the channel, and the server refuses a `mark_read` that names one.
 *
 * **What "not there" means.** With no data (the first load: a 404 for an unknown
 * id, a reply's id or a channel the caller cannot see, a 422 for a malformed id,
 * a 5xx alike) the panel says "This thread isn't available." and the channel
 * beside it is unaffected. With data already loaded, a failed background refetch
 * keeps showing the thread — replacing a readable thread over a transient error
 * would be worse than showing it a moment stale. A root that belongs to another
 * channel is the same notice: the thread route knows nothing of the URL's
 * channel, so this is where that is checked.
 *
 * **The replies scroll on their own rules**, the channel list's rules over its
 * own element: older replies are loaded when the reader reaches the top, and the
 * scroll position is held by the height they add; a new reply sticks to the
 * bottom when it is yours, or when the reader was already at the live end —
 * decided before the render that adds it. A reader at the bottom also stays there when a reply,
 * the root or the panel changes height (gh-59, `useStickToBottom`), except while an older page is
 * being anchored. The root sits above the scroller, not
 * in it, so it stays in view.
 *
 * **The replies take focus and page keys** (gh-41, D57): the log is in the Tab order, and PageUp,
 * PageDown, Home and End scroll it from the log or a button in it; the composer pages it with
 * PageUp and PageDown. The panel's width is the right column's, given by `ChannelView`.
 */

import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react'

import { Button } from '../../components/Button'
import { ProblemBanner } from '../../components/ProblemBanner'
import type { Message } from '../../lib/api/messaging'
import { useReadOnly } from '../../lib/auth/readOnly'
import { onListKeyDown } from '../../lib/layout/keys'
import { MessageItem } from '../channels/MessageItem'
import { LOAD_THRESHOLD } from '../channels/MessageList'
import { atLiveEnd, useStickToBottom } from '../channels/useStickToBottom'
import { useWorkspaceMembers } from '../channels/useWorkspaceMembers'
import { useMarkThreadSeen } from '../mentions/useMentions'
import { ThreadComposer } from './ThreadComposer'
import { threadKeys } from './threadCache'
import { useThreadJump } from './useThreadJump'
import { useThread, useThreadActions } from './useThread'

interface Props {
  accessToken: string
  workspaceId: string | null
  channelId: string
  rootId: string
  userId: string
  /** The caller's role in the channel — `admin` may delete anyone's message. */
  myRole: string | null
  onClose: () => void
  /**
   * Below 768px the panel covers the channel instead of sitting beside it. The same
   * element either way, so a rotation never remounts it and its scroll position and
   * reply draft survive; only the class and the close control's name change.
   */
  fullScreen?: boolean
  /** The column's width, px, while it sits beside the channel (wide); unused when covering. */
  width?: number
}

/** Nothing loaded yet — one array, so the layout effect is not re-run each render. */
const NO_REPLIES: Message[] = []

export function ThreadPanel({
  accessToken,
  workspaceId,
  channelId,
  rootId,
  userId,
  myRole,
  onClose,
  fullScreen = false,
  width,
}: Props) {
  // A viewer reads a thread and never replies in one (D58).
  const readOnly = useReadOnly()
  const scroller = useRef<HTMLDivElement>(null)
  const heightBeforePrepend = useRef<number | null>(null)
  const wasAtBottom = useRef(true)
  const previousCount = useRef(0)

  const directory = useWorkspaceMembers(accessToken, workspaceId)
  const thread = useThread(accessToken, workspaceId, channelId, rootId)
  const { edit, remove, toggleReaction } = useThreadActions(
    accessToken,
    workspaceId,
    channelId,
    rootId,
    userId,
  )

  const root = thread.data?.root
  const replies = thread.data?.replies ?? NO_REPLIES
  // Opening a thread is what sees a mention in its replies; again for one that arrives
  // while it is open (gh-29, decision 16).
  useMarkThreadSeen(accessToken, workspaceId, rootId, replies, userId)
  const foreign = root !== undefined && root.channelId !== channelId
  const unavailable = foreign || (thread.isError && root === undefined)
  const showing = root !== undefined && !foreign

  const newest = replies.at(-1)

  // A reader at the bottom stays there when a reply, the root or the panel changes
  // height — except while an older page is being anchored.
  const { settle } = useStickToBottom(scroller, {
    wasAtBottom,
    suspended: () => heightBeforePrepend.current !== null,
  })

  // Anchor on a prepend, and stick to the bottom for your own reply, or for
  // someone else's when you were at the live end.
  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return

    const before = heightBeforePrepend.current
    if (before !== null && element.scrollHeight !== before) {
      element.scrollTop += element.scrollHeight - before
      heightBeforePrepend.current = null
      previousCount.current = replies.length
    } else {
      const grew = replies.length > previousCount.current
      previousCount.current = replies.length
      if (grew && (wasAtBottom.current || newest?.authorId === userId)) {
        element.scrollTop = element.scrollHeight
      }
    }
    // Measure what this layout left, and record its height for the observer.
    settle()
  }, [replies.length, newest?.authorId, userId, showing, settle])

  // Declared after the anchor effect, which consumes the anchor in the commit a
  // page lands in: whenever no page fetch is running, none is waiting to be
  // anchored. A page cancelled by a refetch, or one that failed, lands nothing,
  // and would otherwise leave the anchor set and growth held off.
  const { fetchNextPage, hasNextPage, isFetchingNextPage } = thread
  useLayoutEffect(() => {
    if (!isFetchingNextPage) heightBeforePrepend.current = null
  }, [isFetchingNextPage])

  /**
   * Fetch the next older page, holding the view where it was — for a scroll to the
   * top and for a link's jump paging back to a reply alike. Never cancels a fetch
   * in flight, and sets no anchor when one is running (a refetch): the page
   * fetch would only join it and land nothing to anchor against.
   */
  const queryClient = useQueryClient()
  const threadKey = useMemo(
    () => threadKeys.detail(workspaceId, channelId, rootId),
    [workspaceId, channelId, rootId],
  )
  const loadOlder = useCallback(() => {
    if (queryClient.isFetching({ queryKey: threadKey, exact: true }) > 0) return
    const element = scroller.current
    // Remember where the content started so the prepend can be undone.
    if (element) heightBeforePrepend.current = element.scrollHeight
    void fetchNextPage({ cancelRefetch: false })
  }, [fetchNextPage, queryClient, threadKey])

  // A reply link: page back to the reply and highlight it (decision 21: the URL is
  // the channel's to tidy, never this jump's).
  const jump = useThreadJump(
    {
      rootId,
      replies,
      hasNextPage,
      isFetching: thread.isFetching,
      isError: thread.isError,
      isSuccess: thread.isSuccess,
      loadOlder,
    },
    scroller,
  )

  function onScroll() {
    const element = scroller.current
    if (!element) return

    wasAtBottom.current = atLiveEnd(element)
    if (element.scrollTop < LOAD_THRESHOLD && hasNextPage && !thread.isFetchingNextPage) {
      loadOlder()
    }
  }

  function row(message: Message) {
    return (
      <MessageItem
        key={message.id}
        message={message}
        highlighted={message.id === jump.highlightedId}
        authorName={directory.nameFor(message.authorId)}
        userId={userId}
        myRole={myRole}
        editError={edit.variables?.messageId === message.id ? edit.error : undefined}
        editPending={edit.isPending && edit.variables?.messageId === message.id}
        onEdit={(body, version) => edit.mutate({ messageId: message.id, body, version })}
        onDelete={() => remove.mutate(message.id)}
        onToggleReaction={(emoji) => toggleReaction.mutate({ message, emoji })}
      />
    )
  }

  return (
    <aside
      aria-label="Thread"
      data-testid="thread-panel"
      // Where focus goes when the row holding it goes away (a live delete).
      data-focus-fallback
      tabIndex={-1}
      style={fullScreen || width === undefined ? undefined : { width }}
      className={
        fullScreen
          ? 'absolute inset-0 z-10 flex w-full flex-col bg-surface'
          : 'flex shrink-0 flex-col border-l-2 border-ink'
      }
    >
      <header className="flex items-center justify-between gap-2 border-b-2 border-ink px-4 py-3">
        <h2 className="font-display text-heading font-extrabold text-ink">Thread</h2>
        <Button variant="plain" data-testid="thread-close" onClick={onClose}>
          {fullScreen ? 'Back to channel' : 'Close thread'}
        </Button>
      </header>

      {unavailable ? (
        <p data-testid="thread-unavailable" className="p-4 text-sm text-ink-muted">
          This thread isn&apos;t available.
        </p>
      ) : !showing ? (
        <p className="p-4 text-sm text-ink-muted">Loading thread…</p>
      ) : (
        <>
          <div className="relative max-h-48 shrink-0 overflow-y-auto border-b-2 border-ink">{row(root)}</div>

          {jump.missing && (
            <p role="status" className="border-b-2 border-ink px-4 py-2 text-xs text-ink-muted">
              That message isn&apos;t here any more.
            </p>
          )}

          <div
            ref={scroller}
            onScroll={onScroll}
            onKeyDown={onListKeyDown}
            role="log"
            aria-label="Replies"
            tabIndex={0}
            // `relative`, as in MessageList: it clips the reactions' absolute sr-only labels.
            className="relative min-h-0 flex-1 overflow-y-auto"
          >
            {thread.isFetchingNextPage && (
              <p className="p-2 text-center text-xs text-ink-muted">Loading older replies…</p>
            )}
            {replies.map(row)}
            <ProblemBanner error={remove.error} />
          </div>

          {!readOnly && (
            <ThreadComposer
              workspaceId={workspaceId}
              channelId={channelId}
              rootId={rootId}
              userId={userId}
              pageScroller={scroller}
            />
          )}
        </>
      )}
    </aside>
  )
}
