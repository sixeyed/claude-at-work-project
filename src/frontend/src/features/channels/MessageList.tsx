/**
 * A channel's history, oldest at the top, loading more as you scroll back — and,
 * after a message link, a **window** of it that may stop short of the present.
 *
 * Two pieces of scroll behaviour that no design doc specifies and that every
 * chat app needs:
 *
 * **Anchoring on prepend.** Older messages are added *above* what the reader is
 * looking at, and the browser keeps `scrollTop` where it was — so the content
 * under the cursor jumps down by a page every time a page loads. The fix is to
 * record `scrollHeight` before the prepend and add the difference back in a
 * `useLayoutEffect`, before the browser paints. A newer page goes *below* the
 * reader and needs no correction.
 *
 * **Sticking to the bottom, but only if you were there — and only at the
 * present.** A new message should scroll into view for someone watching the live
 * end of a conversation, and must not yank someone who has scrolled up to read
 * something. So the decision is made *before* the render that adds the message,
 * not after. A window short of the present has no live end: it never sticks, and
 * neither does the page that finally reaches the present.
 *
 * **Growth sticks too (gh-59).** A reader at the bottom stays there when a row grows
 * — a reaction, a thread summary, an edit, an image loading, the unread divider —
 * which fires no scroll event: `useStickToBottom` watches the sizes and re-scrolls.
 * It holds off while a jump runs, while the window is detached, and while an older
 * page is being anchored; a reader who has scrolled up is never moved. Every layout
 * this component makes ends in the hook's `settle()`, which measures whether the
 * reader is at the live end rather than assuming it.
 *
 * **Who may cancel whom.** History has four fetchers: the mount and join-ack
 * refetches, `loadOlder` (a scroll to the top) and `loadNewer` (a scroll to the
 * bottom of a window). A page fetch never cancels a refetch — it passes
 * `cancelRefetch: false` and fetches only when nothing is running — and a refetch
 * never cancels a page fetch (`refetchHistory` waits for it). A scroll that finds
 * a refetch running fetches nothing and sets no anchor; the page is fetched when
 * the refetch lands, if the reader is still near that edge, because no further
 * scroll event can fire for someone already there.
 *
 * **Windows.** `anchor` is component state, never a copy of messages (D24): the
 * history query starts from `{ around: anchor }` instead of the present, and a
 * change of window is a `resetQueries` after the render that set it. While the
 * cached window does not reach the present (`hasPreviousPage`) the list is
 * *detached*: Jump to latest shows, nothing is read, and a live message is not
 * added (`upsertMessage` carries that rule). Leaving the channel drops a
 * detached window, so the next visit starts at the newest message (doc 06 §5.2).
 *
 * **The list takes focus and page keys** (gh-41, D57): the scroller is a named region in the Tab
 * order, and PageUp, PageDown, Home and End scroll it from the list or a button in it
 * (`onListKeyDown`). The composer pages it too, through `scrollerRef`, which `ChannelView` holds.
 */

import { useIsMutating, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import {
  Fragment,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useSearchParams } from 'react-router-dom'

import { Button } from '../../components/Button'
import { ProblemBanner } from '../../components/ProblemBanner'
import { ProblemError } from '../../lib/api/client'
import type { HistoryPage, Message } from '../../lib/api/messaging'
import { onListKeyDown } from '../../lib/layout/keys'
import { useSocket } from '../../lib/realtime/SocketProvider'
import { useChatStore } from '../../stores/chat'
import { AttachmentList } from '../attachments/AttachmentList'
import { dayKey, dayLabel } from './dayDivider'
import { linkTargets } from './jump'
import { MessageItem } from './MessageItem'
import { captureFor, findDivider, readTarget, type DividerCapture } from './readState'
import { useMarkRead } from './useMarkRead'
import { usePageAttention } from './usePageAttention'
import { useMessageJump } from './useMessageJump'
import { atLiveEnd, useStickToBottom } from './useStickToBottom'
import {
  messageKeys,
  reachesPresent,
  sendKeys,
  useDeleteMessage,
  useEditMessage,
  useMessages,
  useToggleReaction,
  windowAnchor,
} from './useMessages'
import { useWorkspaceMembers } from './useWorkspaceMembers'

interface Props {
  accessToken: string
  workspaceId: string | null
  channelId: string
  /** The signed-in user, so each row knows whose words it is showing. */
  userId: string
  /** The caller's role in this channel — `admin` may delete anyone's message. */
  myRole: string | null
  /** The channel detail's marker, as `ChannelView` holds it — captured once per visit. */
  lastReadId: string | null
  /** The detail query's `isFetching`: the capture waits for it to settle. */
  channelFetching: boolean
  /** Open a message's thread; absent and the rows offer no thread action. */
  onOpenThread?: (rootId: string) => void
  /** Given the scroller too, so the composer beside the list can page it. */
  scrollerRef?: RefObject<HTMLDivElement | null>
}

export { STICK_THRESHOLD } from './useStickToBottom'
/** Within this many pixels of the top starts fetching the next page back. */
export const LOAD_THRESHOLD = 120

/** Nothing loaded yet — one array, so an effect that depends on it is not re-run each render. */
const NO_MESSAGES: Message[] = []

export function MessageList({
  accessToken,
  workspaceId,
  channelId,
  userId,
  myRole,
  lastReadId,
  channelFetching,
  onOpenThread,
  scrollerRef,
}: Props) {
  const scroller = useRef<HTMLDivElement | null>(null)
  // One callback ref: the list's own, and the one `ChannelView` holds for the composer.
  const setScroller = useCallback(
    (element: HTMLDivElement | null) => {
      scroller.current = element
      if (scrollerRef) scrollerRef.current = element
    },
    [scrollerRef],
  )
  const heightBeforePrepend = useRef<number | null>(null)
  const wasAtBottom = useRef(true)
  const previousCount = useRef(0)
  // Whether the list reached the present *before* the growth being laid out: a
  // page that completes the walk to the present must not stick the reader.
  const reachedPresent = useRef(true)
  const [searchParams] = useSearchParams()
  // Measured, never assumed: a fresh list is not "at the bottom" until its own
  // scroll to the newest message has been measured.
  const [atBottom, setAtBottom] = useState(false)
  const [capture, setCapture] = useState<DividerCapture | null>(null)
  const [pinnedDivider, setPinnedDivider] = useState<string | null>(null)
  // The window: which message history is centred on (`null` is the present), and
  // a counter that says a new window was asked for — the reset runs per request,
  // because asking for the window the options already hold must still restart it.
  const [anchor, setAnchor] = useState<string | null>(() => linkTargets(searchParams).channel)
  const [windowRequest, setWindowRequest] = useState(0)
  // A return to the present is under way: until the error it leaves behind is
  // cleared, a 404 is not the list's to show.
  const [returning, setReturning] = useState(false)
  const anchorNow = useRef(anchor)
  anchorNow.current = anchor

  const socket = useSocket()
  const attending = usePageAttention()
  const { request, connected, flush } = useMarkRead(socket, workspaceId, channelId)
  const setReadingChannel = useChatStore((state) => state.setReadingChannel)
  const queryClient = useQueryClient()
  // Memoised: the key is a dependency of `loadOlder`, which the jump's effect
  // depends on in turn.
  const historyKey = useMemo(
    () => messageKeys.list(workspaceId, channelId),
    [workspaceId, channelId],
  )
  // Asked in the scroll handler and the effects, so read from the cache then.
  const olderWanted = useRef(false)
  const newerWanted = useRef(false)

  const directory = useWorkspaceMembers(accessToken, workspaceId)
  const {
    data,
    isPending,
    isFetching,
    isSuccess,
    isError,
    error,
    hasNextPage,
    hasPreviousPage,
    isFetchingNextPage,
    isFetchingPreviousPage,
    fetchNextPage,
    fetchPreviousPage,
  } = useMessages(accessToken, workspaceId, channelId, anchor)
  // Detached: the window does not reach the present.
  const detached = Boolean(hasPreviousPage)

  // A new window replaces history. Declared after `useMessages` so that React
  // runs it after TanStack has copied the new options (the anchor) to the query:
  // a reset's first page is the options' `initialPageParam`.
  const appliedRequest = useRef(0)
  useEffect(() => {
    if (appliedRequest.current === windowRequest) return
    appliedRequest.current = windowRequest
    void queryClient.resetQueries({ queryKey: historyKey, exact: true })
  }, [windowRequest, queryClient, historyKey])

  const openWindow = useCallback((id: string) => {
    setAnchor(id)
    setWindowRequest((count) => count + 1)
  }, [])
  const returnToPresent = useCallback(() => {
    // The fresh list that replaces this one opens at its newest message, whoever
    // asked (Jump to latest, a send from a window, a link that found nothing).
    wasAtBottom.current = true
    setAnchor(null)
    setReturning(true)
    setWindowRequest((count) => count + 1)
  }, [])
  if (returning && !error) setReturning(false)

  // Leaving the channel drops a detached window (or one still loading): doc 06
  // §5.2 has each channel mount start at its newest message. An attached list is
  // kept, as it always was.
  useEffect(
    () => () => {
      const cached = queryClient.getQueryData<InfiniteData<HistoryPage>>(historyKey)
      if (!reachesPresent(cached) || (cached === undefined && anchorNow.current !== null)) {
        queryClient.removeQueries({ queryKey: historyKey, exact: true })
      }
    },
    [queryClient, historyKey],
  )

  // Sending while detached returns the list to the present first (decision 18):
  // an own message inserted into a window would be out of place, and hiding it
  // until the reader scrolls down would look like it was lost.
  const sending = useIsMutating({ mutationKey: sendKeys.channel(workspaceId, channelId) }) > 0
  useEffect(() => {
    if (sending && detached) returnToPresent()
  }, [sending, detached, returnToPresent])

  // One mutation for the whole list rather than one per row: an edit is a
  // modal act — nobody edits two messages at once — and hanging the hooks off
  // each `MessageItem` would mean a mutation object per rendered message.
  const edit = useEditMessage(accessToken, workspaceId, channelId)
  const remove = useDeleteMessage(accessToken, workspaceId, channelId)
  const toggleReaction = useToggleReaction(accessToken, workspaceId, channelId, userId)

  const messages: Message[] = data ?? NO_MESSAGES

  /**
   * Fetch the next older page, anchored so the prepend keeps the view where it
   * was — for a scroll to the top. Only when there is an older page and nothing is
   * fetching *now* (the cache, not this render's `isFetching`), so there is one
   * fetch at a time whoever asks.
   */
  const loadOlder = useCallback(() => {
    if (!hasNextPage || queryClient.isFetching({ queryKey: historyKey, exact: true }) > 0) return
    const element = scroller.current
    // Remember where the content started so the prepend can be undone.
    if (element) heightBeforePrepend.current = element.scrollHeight
    void fetchNextPage({ cancelRefetch: false })
  }, [hasNextPage, queryClient, historyKey, fetchNextPage])

  /** The next newer page of a window, under the same one-fetch-at-a-time rule. */
  const loadNewer = useCallback(() => {
    if (!hasPreviousPage || queryClient.isFetching({ queryKey: historyKey, exact: true }) > 0) {
      return
    }
    void fetchPreviousPage({ cancelRefetch: false })
  }, [hasPreviousPage, queryClient, historyKey, fetchPreviousPage])

  const onScrolled = useCallback(() => {
    const element = scroller.current
    if (!element) return
    const bottom = atLiveEnd(element)
    wasAtBottom.current = bottom
    setAtBottom(bottom)
  }, [])

  const failure = !error ? null : error instanceof ProblemError && error.status === 404 ? 'not-found' : 'other'
  const jump = useMessageJump(
    {
      messages,
      windowAnchor: windowAnchor(queryClient.getQueryData<InfiniteData<HistoryPage>>(historyKey)),
      isFetching,
      isError,
      isSuccess,
      failure,
      openWindow,
      returnToPresent,
    },
    scroller,
    onScrolled,
  )

  // Read by the resize observer's callback, which outlives the render that made it.
  const seeking = useRef(false)
  seeking.current = jump.jumping || detached
  const { settle } = useStickToBottom(scroller, {
    wasAtBottom,
    suspended: () => seeking.current || heightBeforePrepend.current !== null,
    onMeasured: setAtBottom,
  })

  // A read held by the throttle when a jump starts was earned before it; send it
  // now rather than at the end of its window, which would be a read mid-jump.
  useEffect(() => {
    if (jump.jumping) flush()
  }, [jump.jumping, flush])

  // A refetch that was running when the reader reached an edge: fetch that page
  // now it has landed, if they are still near it.
  useEffect(() => {
    if (isFetching) return
    const element = scroller.current
    if (olderWanted.current) {
      olderWanted.current = false
      if (element && element.scrollTop < LOAD_THRESHOLD) loadOlder()
    }
    if (newerWanted.current) {
      newerWanted.current = false
      if (element && atLiveEnd(element)) loadNewer()
    }
  }, [isFetching, loadOlder, loadNewer])

  // The divider's anchor is taken once per visit (the list is remounted per
  // channel), at the first render where both the detail and the history have
  // settled. A cached channel is refetched on return, so this waits for the
  // refetches and takes today's marker, not the stale cached one.
  useEffect(() => {
    if (capture !== null || channelFetching || !isSuccess || isFetching) return
    setCapture(captureFor(lastReadId, messages))
  }, [capture, channelFetching, isSuccess, isFetching, lastReadId, messages])

  // Once found, the divider's message is pinned for the visit: the marker moves
  // as the user reads, and a deleted message stops qualifying.
  const found = capture ? findDivider(messages, capture, userId, Boolean(hasNextPage)) : null
  useEffect(() => {
    if (pinnedDivider === null && found !== null) setPinnedDivider(found)
  }, [pinnedDivider, found])
  const dividerId = pinnedDivider ?? found

  // Not during a jump: a fresh list is "at the bottom" for a moment, and the
  // open channel usually is, but the reader is about to be moved away from it.
  // And not from a window: its bottom is not the channel's newest message, so
  // nothing there has been read, and the sidebar badge must keep counting.
  const beingRead = attending && atBottom && !jump.jumping && !detached
  useEffect(() => {
    setReadingChannel(beingRead ? channelId : null)
    return () => setReadingChannel(null)
  }, [beingRead, channelId, setReadingChannel])

  // Ask for a read whenever every condition holds, and again when any changes —
  // a new newest message, the connection coming back. The sender decides whether
  // there is anything to send. Not before the capture: the read would move the
  // marker the divider is about to be taken from.
  const target = readTarget(messages)
  useEffect(() => {
    if (beingRead && capture !== null && connected && target !== null) request(target)
  }, [beingRead, capture, connected, target, request])

  function onScroll() {
    const element = scroller.current
    if (!element) return

    const bottom = atLiveEnd(element)
    wasAtBottom.current = bottom
    setAtBottom(bottom)

    if (element.scrollTop < LOAD_THRESHOLD && hasNextPage && !isFetchingNextPage) {
      // A refetch is running: it must not be cancelled, and an anchor set now
      // would be stale when it lands. Remember the wish instead.
      if (queryClient.isFetching({ queryKey: historyKey, exact: true }) > 0) {
        olderWanted.current = true
        return
      }
      loadOlder()
    }

    if (bottom && hasPreviousPage && !isFetchingPreviousPage) {
      if (queryClient.isFetching({ queryKey: historyKey, exact: true }) > 0) {
        newerWanted.current = true
        return
      }
      loadNewer()
    }
  }

  function onJumpToLatest() {
    returnToPresent()
  }

  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) {
      // The scroller is gone (history was reset): what comes next is a fresh list.
      previousCount.current = 0
      return
    }

    const before = heightBeforePrepend.current
    if (before !== null && element.scrollHeight !== before) {
      element.scrollTop += element.scrollHeight - before
      heightBeforePrepend.current = null
      previousCount.current = messages.length
    } else {
      const previous = previousCount.current
      const grew = messages.length > previous
      previousCount.current = messages.length
      // A fresh list still makes its first scroll to the newest message; after
      // that, growth does not pull the reader away from a message being sought,
      // nor from a window that had not reached the present before it grew.
      if (
        grew &&
        wasAtBottom.current &&
        (previous === 0 || (!jump.jumping && reachedPresent.current))
      ) {
        element.scrollTop = element.scrollHeight
      }
    }
    reachedPresent.current = !detached

    // Measure after any programmatic scroll: that is what says whether the
    // reader is, now, at the live end — and record the height just laid out, so
    // the resize observer's notification for this same layout does nothing.
    // `isPending` is a dependency because the scroller does not exist until the
    // history arrives, even when it is empty.
    settle()
  }, [messages.length, isPending, jump.jumping, detached, settle])

  // Declared after the anchor effect, which consumes the anchor in the commit a
  // page lands in: whenever no page fetch is running, none is waiting to be
  // anchored. A page cancelled by a refetch, or one that failed, lands nothing,
  // and would otherwise leave the anchor set and growth held off.
  useLayoutEffect(() => {
    if (!isFetchingNextPage) heightBeforePrepend.current = null
  }, [isFetchingNextPage])

  // A 404 from a window load is the jump's to handle — back to the present, with
  // a notice — and never the list's error (decision 19). Until the reset clears
  // it the list keeps its loading state, so "No such message." never flashes.
  const windowNotFound = failure === 'not-found' && (jump.jumping || returning)

  // The day dividers' "Today" is computed at render: a list left open past midnight keeps
  // it until it next renders (decision 20).
  const now = new Date()

  const notice = jump.missing && (
    <p
      role="status"
      data-testid="jump-notice"
      className="border-b-2 border-ink bg-surface px-4 py-2 text-sm text-ink-muted"
    >
      That message isn&apos;t here any more.
    </p>
  )

  if (isPending || windowNotFound) {
    return (
      <>
        {notice}
        <p data-testid="message-list-loading" className="p-6 text-sm text-ink-muted">
          Loading messages…
        </p>
      </>
    )
  }

  if (error) {
    return (
      <p data-testid="message-list-error" role="alert" className="p-6 text-sm text-danger">
        {error.message}
      </p>
    )
  }

  return (
    <>
      {notice}
      <div
        ref={setScroller}
        onScroll={onScroll}
        onKeyDown={onListKeyDown}
        data-testid="message-list"
        role="region"
        aria-label="Messages"
        // `relative` makes the list the containing block of what it holds: a reaction's
        // sr-only label is `position: absolute`, and without it escapes the list's clipping
        // and stretches the page by the history's height.
        className="relative flex-1 overflow-y-auto px-(--gutter)"
        // Where focus goes when the row holding it goes away (a live delete).
        data-focus-fallback
        tabIndex={0}
      >
        {isFetchingNextPage && (
          <p data-testid="message-list-older" className="p-2 text-center text-xs text-ink-muted">
            Loading older messages…
          </p>
        )}

        {messages.length === 0 ? (
          <p data-testid="message-list-empty" className="p-6 text-sm text-ink-muted">
            Nothing here yet. Say something.
          </p>
        ) : (
          messages.map((message, index) => (
            <Fragment key={message.id}>
              {(index === 0 || dayKey(message.createdAt) !== dayKey(messages[index - 1].createdAt)) && (
                <div
                  role="separator"
                  aria-label={dayLabel(message.createdAt, now)}
                  className="flex items-center gap-3 px-3 py-3"
                >
                  <span aria-hidden="true" className="h-0.5 flex-1 bg-ink" />
                  <span className="rounded-full border-2 border-ink bg-surface px-3 py-0.5 text-xs font-bold text-ink">
                    {dayLabel(message.createdAt, now)}
                  </span>
                  <span aria-hidden="true" className="h-0.5 flex-1 bg-ink" />
                </div>
              )}
              {message.id === dividerId && (
                <div
                  role="separator"
                  aria-label="New messages"
                  data-testid="new-messages-divider"
                  className="flex items-center gap-3 px-3 py-1 text-xs font-bold text-danger"
                >
                  <span aria-hidden="true" className="h-0.5 flex-1 bg-current" />
                  New messages
                  <span aria-hidden="true" className="h-0.5 flex-1 bg-current" />
                </div>
              )}
              <MessageItem
                message={message}
                authorName={directory.nameFor(message.authorId)}
                userId={userId}
                myRole={myRole}
                editError={edit.variables?.messageId === message.id ? edit.error : undefined}
                editPending={edit.isPending && edit.variables?.messageId === message.id}
                onEdit={(body, version) => edit.mutate({ messageId: message.id, body, version })}
                onDelete={() => remove.mutate(message.id)}
                onToggleReaction={(emoji) => toggleReaction.mutate({ message, emoji })}
                onOpenThread={onOpenThread && (() => onOpenThread(message.id))}
                highlighted={message.id === jump.highlightedId}
                attachments={
                  message.attachments.length > 0 ? (
                    <AttachmentList
                      message={message}
                      accessToken={accessToken}
                      workspaceId={workspaceId}
                    />
                  ) : undefined
                }
              />
            </Fragment>
          ))
        )}

        {/* A refused delete has no field to sit against and no editor open to
            show it in, so it belongs here rather than on the row. */}
        <ProblemBanner error={remove.error} />
      </div>
      {detached && (
        <div className="flex justify-center border-t-2 border-ink bg-surface px-4 py-2">
          {/* Plain, not primary: violet is the one primary action, and Send is the chat screen's. */}
          <Button variant="plain" data-testid="jump-to-latest" onClick={onJumpToLatest}>
            Jump to latest
          </Button>
        </div>
      )}
    </>
  )
}
