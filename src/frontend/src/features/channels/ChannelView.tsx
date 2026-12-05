/**
 * The open channel: its header, its history, its composer and its members.
 *
 * The composition is the point of this file; everything it renders belongs to a
 * component of its own. What it owns is the one query the others hang off —
 * the channel itself — and the three states that query can be in, including the
 * clean "not found" that a channel id nobody may see has to produce.
 */

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { ResizeHandle } from '../../components/ResizeHandle'
import { getChannel } from '../../lib/api/messaging'
import { useReadOnly } from '../../lib/auth/readOnly'
import { RIGHT } from '../../lib/layout/panels'
import { usePanelWidths } from '../../lib/layout/usePanelWidths'
import { useNarrow } from '../../lib/layout/useNarrow'
import { MentionChannelContext } from '../mentions/MentionContext'
import { ThreadPanel } from '../threads/ThreadPanel'
import { useThreadParam } from '../threads/useThreadParam'
import { ChannelHeader } from './ChannelHeader'
import { MemberPanel } from './MemberPanel'
import { MessageComposer } from './MessageComposer'
import { MessageList } from './MessageList'
import { channelLabel, channelTitle, isDm } from './directMessages'
import { channelKeys } from './useChannels'
import { useWorkspaceMembers } from './useWorkspaceMembers'
import { useChatStore } from '../../stores/chat'
import { useLayoutStore } from '../../stores/layout'

interface Props {
  accessToken: string
  workspaceId: string | null
  userId: string
}

export function ChannelView({ accessToken, workspaceId, userId }: Props) {
  const { channelId } = useParams<{ channelId: string }>()
  const readOnly = useReadOnly()
  const setActiveChannel = useChatStore((state) => state.setActiveChannel)

  useEffect(() => {
    setActiveChannel(channelId ?? null)
    return () => setActiveChannel(null)
  }, [channelId, setActiveChannel])

  const queryClient = useQueryClient()
  // Which thread is open lives in the URL. Switching channel drops it, since
  // the new channel's address carries no `?thread=`.
  const { threadId, openThread, closeThread } = useThreadParam()

  // Below 768px a panel covers the message column instead of sitting beside it
  // (register D48). The element tree is the same at every width: the column stays
  // mounted and laid out under the panel, so its scroll position survives, and a
  // rotation changes classes and attributes only.
  const narrow = useNarrow()
  // The member panel is open for one (channel, thread, width) and no other: changing
  // any of them closes it with no effect to reset it. Crossing to wide forgets it
  // outright — the key alone would reopen it on the way back to narrow.
  const [membersOpenFor, setMembersOpenFor] = useState<string | null>(null)
  const membersKey = `${channelId ?? ''}|${threadId ?? ''}|${narrow}`
  if (!narrow && membersOpenFor !== null) setMembersOpenFor(null)
  const membersOpen = membersOpenFor === membersKey

  // **Back to channel** returns the reader to the channel's composer. The panel is
  // still on screen when the press happens, so the focus waits for the render that
  // removes it (and the `inert` on the column with it).
  const column = useRef<HTMLDivElement>(null)
  const focusComposerOnReturn = useRef(false)
  useEffect(() => {
    if (focusComposerOnReturn.current && !threadId && !membersOpen) {
      focusComposerOnReturn.current = false
      column.current?.querySelector('textarea')?.focus()
    }
  })

  // The right column's width is one saved value for the thread and the members alike (D57).
  // `ChannelView` tells the store whether a right column shows, so the sidebar's fit knows;
  // leaving the channel clears it. Layout effect, so the first paint already has it.
  const widths = usePanelWidths()
  const setRightColumn = useLayoutStore((state) => state.setRightColumn)
  const setLive = useLayoutStore((state) => state.setLive)
  const clearLive = useLayoutStore((state) => state.clearLive)
  const commitWidth = useLayoutStore((state) => state.commitWidth)
  // The message list's scroller, which the composer pages with PageUp and PageDown.
  const listScroller = useRef<HTMLDivElement | null>(null)

  // Opening a channel refetches the list: the sidebar's counts are the
  // server's, and the user has just changed what they are looking at.
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: channelKeys.list(workspaceId) })
  }, [queryClient, workspaceId, channelId])

  // A DM is named after the other person, which only the directory knows.
  const directory = useWorkspaceMembers(accessToken, workspaceId)

  const {
    data: channel,
    isPending,
    isFetching,
    error,
  } = useQuery({
    queryKey: channelKeys.detail(workspaceId, channelId),
    queryFn: () => getChannel(accessToken, channelId as string),
    enabled: Boolean(channelId),
  })

  // A DM has no member list, so its right column is only ever a thread.
  const hasRight = !narrow && channel !== undefined && (threadId !== null || !isDm(channel))
  useLayoutEffect(() => {
    setRightColumn(hasRight)
    return () => setRightColumn(false)
  }, [hasRight, setRightColumn])

  if (isPending) {
    return (
      <p data-testid="channel-loading" className="p-6 text-sm text-ink-muted">
        Loading…
      </p>
    )
  }

  if (error) {
    return (
      <p data-testid="channel-error" role="alert" className="p-6 text-sm text-danger">
        {error.message}
      </p>
    )
  }

  const label = channelLabel(channel, directory.nameFor)
  const dm = isDm(channel)
  // A DM's two members are fixed and are its name; there is nothing to list.
  const canListMembers = !dm && !threadId
  const covered = narrow && (threadId !== null || membersOpen)

  function backToChannel() {
    focusComposerOnReturn.current = true
    if (threadId) closeThread()
    else setMembersOpenFor(null)
  }

  return (
    // The open channel decides whom an `@` picker may offer (gh-29, decision 25), in the
    // message box, the thread box and the edit box alike.
    <MentionChannelContext.Provider
      value={{ accessToken, workspaceId, channelId: channel.id, kind: channel.kind }}
    >
    <section data-testid="channel-view" data-channel-name={label} className="flex h-full flex-col">
      <ChannelHeader
        accessToken={accessToken}
        workspaceId={workspaceId}
        channel={channel}
        label={label}
        onToggleMembers={
          narrow && canListMembers
            ? () => setMembersOpenFor(membersOpen ? null : membersKey)
            : undefined
        }
        membersOpen={membersOpen}
      />

      <div className="relative flex min-h-0 flex-1">
        <div ref={column} inert={covered} className="flex min-w-0 flex-1 flex-col">
          {/* Keyed by channel: every channel is a fresh mount, which starts at
              its newest message, measures the bottom, takes its divider once
              and flushes its pending read as it unmounts. */}
          <MessageList
            key={channel.id}
            accessToken={accessToken}
            workspaceId={workspaceId}
            channelId={channel.id}
            userId={userId}
            myRole={channel.myRole ?? null}
            lastReadId={channel.lastReadId ?? null}
            channelFetching={isFetching}
            onOpenThread={openThread}
            scrollerRef={listScroller}
          />
          {/* Enabled for any channel this view can render: visibility is the
              write test as well as the read one, so someone who can see a
              public channel can talk in it without joining. */}
          {/* Keyed by channel, so a half-finished batch error from one channel
              is not carried into the next. Text, chips and send errors are per
              channel in their stores. A key of its own: the list above is
              keyed by the same id, and siblings must not share one. */}
          {/* A viewer has no composer, and with it no `typing` event: that is sent by the
              composer's own keystrokes (D58, decision 20). */}
          {!readOnly && (
            <MessageComposer
              key={`composer-${channel.id}`}
              accessToken={accessToken}
              workspaceId={workspaceId}
              channelId={channel.id}
              channelTitle={channelTitle(channel, directory.nameFor)}
              userId={userId}
              pageScroller={listScroller}
            />
          )}
        </div>

        {/* A thread takes the members' place: one right-hand column, so the
            channel list never loses width to a third pane. Keyed by the root so
            each thread is a fresh mount with its own scroll position. */}
        {threadId ? (
          <ThreadPanel
            key={threadId}
            accessToken={accessToken}
            workspaceId={workspaceId}
            channelId={channel.id}
            rootId={threadId}
            userId={userId}
            myRole={channel.myRole ?? null}
            // Narrow, the press is **Back to channel**; the browser's Back and the wide
            // **Close thread** go through `closeThread` untouched.
            onClose={narrow ? backToChannel : closeThread}
            fullScreen={narrow}
            width={widths.right}
          />
        ) : (
          canListMembers &&
          (!narrow || membersOpen) && (
            <MemberPanel
              accessToken={accessToken}
              workspaceId={workspaceId}
              channel={channel}
              onBack={narrow ? backToChannel : undefined}
              width={widths.right}
            />
          )
        )}

        {/* One slot for the thread and the members, so a thread swapping for the members never
            remounts the handle or ends a drag in progress. Its 44px target starts on the column's
            2px edge and lies over the column, away from the message list's scrollbar (D57). */}
        {hasRight && (
          <ResizeHandle
            label="Resize panel"
            data-testid="panel-resize"
            value={widths.right}
            min={widths.rightReach.min}
            max={widths.rightReach.max}
            defaultValue={RIGHT.default}
            grows="left"
            onChange={(px) => setLive('right', px)}
            onCommit={(px) => commitWidth('right', px)}
            onCancel={clearLive}
            className="absolute inset-y-0 z-10"
            style={{ right: widths.right - 44 }}
          />
        )}
      </div>
    </section>
    </MentionChannelContext.Provider>
  )
}
