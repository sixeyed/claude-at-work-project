/**
 * Where you type a reply.
 *
 * `MessageComposer`'s twin for a thread, with the same three rules: no
 * client-side length check (the server owns the limit); the draft is cleared at
 * once and put back if the send is refused; and it is disabled, with the reason
 * visible, while the socket is down.
 *
 * **The draft is the thread's, keyed by the root** (`threadDrafts`), apart from
 * the channel's own — so typing here can never become the text in the channel's
 * composer, and each open thread remembers what was half-typed in it (R14).
 *
 * No typing indicator: the issue leaves typing in threads out, and a
 * `typing` event names a channel, not a thread, so it would tell the whole
 * channel someone is typing a message they are not.
 */

import { type FormEvent, type KeyboardEvent, type RefObject, useContext, useRef } from 'react'

import { Button } from '../../components/Button'
import { describeError, ProblemError } from '../../lib/api/client'
import { pageList } from '../../lib/layout/keys'
import { useSocket } from '../../lib/realtime/SocketProvider'
import { useChatStore } from '../../stores/chat'
import { MentionDirectoryContext } from '../mentions/MentionContext'
import { MentionPicker } from '../mentions/MentionPicker'
import { encodeMentions } from '../mentions/mentionTokens'
import { useMentionPicker } from '../mentions/useMentionPicker'
import { useSendReply } from './useThread'

interface Props {
  workspaceId: string | null
  channelId: string
  rootId: string
  userId: string
  /** The replies' scroller, which PageUp and PageDown in the box scroll. */
  pageScroller?: RefObject<HTMLElement | null>
}

export function ThreadComposer({ workspaceId, channelId, rootId, userId, pageScroller }: Props) {
  const draft = useChatStore((state) => state.threadDrafts[rootId] ?? '')
  const setThreadDraft = useChatStore((state) => state.setThreadDraft)
  const clearThreadDraft = useChatStore((state) => state.clearThreadDraft)
  const connectionStatus = useChatStore((state) => state.connectionStatus)

  const textarea = useRef<HTMLTextAreaElement>(null)
  const { people } = useContext(MentionDirectoryContext)
  const mentions = useMentionPicker({
    value: draft,
    onChange: (next) => setThreadDraft(rootId, next),
    textarea,
  })

  const socket = useSocket()
  const send = useSendReply(socket, workspaceId, channelId, rootId, userId)

  const offline = connectionStatus !== 'connected'
  const problem = send.error instanceof ProblemError ? send.error : undefined
  const bodyError = problem?.fieldError('body')
  const otherError = send.error && !bodyError ? describeError(send.error) : undefined

  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (!draft) return

    // Cleared straight away, because the reply is already on screen — and put
    // back if the send is refused, so nothing typed is lost.
    const text = draft
    clearThreadDraft(rootId)
    // The box holds `@Name`; the reply leaves as tokens, and a refusal puts the text back.
    send.mutate(encodeMentions(text, people), { onError: () => setThreadDraft(rootId, text) })
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // The picker's keys first: Enter picks the highlighted person and never sends.
    if (mentions.onKeyDown(event)) return
    // PageUp and PageDown scroll the replies above; Home and End stay in the text.
    if (pageList(event, pageScroller?.current ?? null, mentions.open)) return
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      submit()
    }
  }

  return (
    <form
      onSubmit={submit}
      data-testid="thread-composer"
      className="flex flex-col gap-2 border-t-2 border-ink p-3"
    >
      {/* The box draws the ring, whole, for the textarea that gives its own up (as the channel's
          does) — and for the textarea's focus only, so Send keeps just its own ring. */}
      <div className="relative flex items-end gap-2 rounded-2xl border-2 border-ink bg-surface p-2 shadow-pop-md has-[textarea:focus-visible]:outline-3 has-[textarea:focus-visible]:outline-accent has-[textarea:focus-visible]:outline-offset-2">
        <div className="min-w-0 flex-1">
          {/* No channel title among this composer's props, so the picker has no heading here. */}
          <MentionPicker picker={mentions} />
          <textarea
            ref={textarea}
            data-testid="thread-composer-input"
            value={draft}
            onChange={(event) => {
              setThreadDraft(rootId, event.target.value)
              mentions.onCaret()
            }}
            onKeyDown={onKeyDown}
            onKeyUp={mentions.onCaret}
            onClick={mentions.onCaret}
            rows={2}
            disabled={offline}
            aria-label="Reply"
            placeholder={offline ? 'Reconnecting…' : 'Reply…'}
            className="w-full resize-none bg-transparent px-2 py-2.5 text-sm text-ink focus-visible:outline-none disabled:opacity-60"
          />
        </div>
        <Button type="submit" data-testid="thread-composer-send" disabled={offline}>
          Send reply
        </Button>
      </div>

      {offline && (
        <p className="text-xs text-ink-muted">
          Not connected — replies cannot be sent until the connection is back.
        </p>
      )}

      {(bodyError || otherError) && (
        <p role="alert" className="text-sm text-danger">
          {bodyError ?? otherError}
        </p>
      )}
    </form>
  )
}
