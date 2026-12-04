/**
 * Where you type, and where you attach.
 *
 * The server owns the rules and this does not restate them. **No client-side
 * length check and no `maxlength`**, deliberately: a second copy of a limit is
 * a copy that drifts from the one guarding the database, and pre-validating
 * here would mean the over-long send never leaves the browser — so there would
 * be nothing to roll back and no error to render, which is exactly the
 * behaviour the slice exists to build. `CreateChannelDialog` made the same call
 * for channel names. (The *file* rules are different: they are checked here too,
 * before an upload starts, so the person reads which one refused — see
 * `attachments/rules.ts`.)
 *
 * **Sending goes over the socket, and renders before the server confirms.** The
 * message appears greyed the instant enter is pressed and settles when the ack
 * lands; a refusal takes it back out and puts the words — and the files — back in
 * this box (`useSendMessage`). `POST /channels/{id}/messages` stays alive as the
 * documented REST fallback — moving the composer off it does not delete the route.
 *
 * **Files are attached by the paperclip, a drop or a paste**, each becoming a chip
 * that uploads straight to storage while the person keeps typing. Send waits for
 * every chip to be `ready`, and for there to be no more than ten; a message may be
 * only files. Chips are client state, keyed by channel, so switching channels
 * loses neither text nor files.
 *
 * **The composer is disabled while the socket is down**, with the reason
 * visible. `emit` on a closed socket does not fail, it buffers, and the callback
 * never fires — so a dead input that says why beats a live one that silently
 * swallows what you type. There is no offline queue: it would need ordering,
 * durable storage and dedupe against a write with no idempotency key.
 *
 * Half-typed text is client state by definition, so it lives in Zustand and
 * survives switching channels and coming back. So does a refused send's error,
 * which is per channel: it belongs to the composer it came from.
 *
 * Enter sends and Shift+Enter breaks a line, which is what people expect from a
 * chat box and is why this is a `textarea`.
 */

import {
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'

import { Button } from '../../components/Button'
import { PaperclipIcon } from '../../components/icons'
import { IconButton } from '../../components/IconButton'
import * as session from '../../lib/auth/session'
import { pageList } from '../../lib/layout/keys'
import { useSocket } from '../../lib/realtime/SocketProvider'
import { useAttachmentStore } from '../../stores/attachments'
import { useChatStore } from '../../stores/chat'
import { AttachmentChips } from '../attachments/AttachmentChips'
import { ALLOWED_TYPES, MAX_FILES, filesFromPaste } from '../attachments/rules'
import { addFiles } from '../attachments/uploads'
import { MentionDirectoryContext } from '../mentions/MentionContext'
import { MentionPicker } from '../mentions/MentionPicker'
import { encodeMentions } from '../mentions/mentionTokens'
import { useMentionPicker } from '../mentions/useMentionPicker'
import { TypingIndicator } from './TypingIndicator'
import { useSendMessage } from './useMessages'
import { useTyping } from './useTyping'
import { useWorkspaceMembers } from './useWorkspaceMembers'

interface Props {
  accessToken: string
  workspaceId: string | null
  channelId: string
  /** What the box is addressed to: `#general`, or the other person's name for a DM. */
  channelTitle: string
  userId: string
  /** The message list's scroller, which PageUp and PageDown in the box scroll. */
  pageScroller?: RefObject<HTMLElement | null>
}

const NO_CHIPS: never[] = []

export function MessageComposer({
  accessToken,
  workspaceId,
  channelId,
  channelTitle,
  userId,
  pageScroller,
}: Props) {
  const draft = useChatStore((state) => state.drafts[channelId] ?? '')
  const setDraft = useChatStore((state) => state.setDraft)
  const clearDraft = useChatStore((state) => state.clearDraft)
  const connectionStatus = useChatStore((state) => state.connectionStatus)
  const sendError = useChatStore((state) => state.sendErrors[channelId])
  const chips = useAttachmentStore((state) => state.chips[channelId] ?? NO_CHIPS)
  const clearChips = useAttachmentStore((state) => state.clear)

  const socket = useSocket()
  const directory = useWorkspaceMembers(accessToken, workspaceId)
  const { typingUserIds, onKeystroke } = useTyping(socket, channelId, userId)
  const send = useSendMessage(socket, workspaceId, channelId, userId)

  // The latest token, read when each upload step starts: a long upload can
  // outlive the access token it began with — and the composer too, since a
  // channel switch unmounts it while the upload carries on. So the session is
  // asked, not this component's prop; the ref is the fallback for a session that
  // is not signed in (a test, or a sign-out mid-upload, which the 401 then ends).
  const token = useRef(accessToken)
  useEffect(() => {
    token.current = accessToken
  }, [accessToken])
  const picker = useRef<HTMLInputElement>(null)
  // `@` in the box offers people to mention (gh-29). The file input above is `picker`.
  const textarea = useRef<HTMLTextAreaElement>(null)
  const { people } = useContext(MentionDirectoryContext)
  const mentions = useMentionPicker({
    value: draft,
    onChange: (next) => setDraft(channelId, next),
    textarea,
  })
  const [batchError, setBatchError] = useState<string | null>(null)

  const offline = connectionStatus !== 'connected'
  const over = Math.max(0, chips.length - MAX_FILES)
  const filesReady = chips.every((chip) => chip.status === 'ready')
  const hasSomething = draft !== '' || chips.length > 0
  const canSend = !offline && hasSomething && filesReady && over === 0

  function attach(files: File[]) {
    setBatchError(
      addFiles(channelId, files, () => {
        const state = session.snapshot()
        return state.status === 'signedIn' ? state.session.accessToken : token.current
      }),
    )
  }

  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (!canSend) return

    // The draft and the chips are cleared straight away, because the message is
    // already on screen — and put back if the send is refused (`useSendMessage`),
    // so nothing typed or attached is lost.
    // The box holds `@Name`; the server reads tokens. A refused send puts the `@Name`
    // text back (`restoreText`), not the token.
    const body = encodeMentions(draft, people)
    const attachments = chips
    clearDraft(channelId)
    clearChips(channelId)
    send.mutate({ channelId, body, attachments, restoreText: draft })
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // The picker's keys first: Enter picks the highlighted person and never sends.
    if (mentions.onKeyDown(event)) return
    // PageUp and PageDown scroll the messages above; Home and End stay in the text.
    if (pageList(event, pageScroller?.current ?? null, mentions.open)) return
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      submit()
    }
  }

  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = filesFromPaste(event.clipboardData)
    // `null` is "let the browser paste": text, or nothing we would attach.
    if (files === null) return
    event.preventDefault()
    attach(files)
  }

  function onDrop(event: DragEvent<HTMLFormElement>) {
    if (event.dataTransfer.files.length === 0) return
    event.preventDefault()
    attach(Array.from(event.dataTransfer.files))
  }

  return (
    <div className="border-t-2 border-ink bg-surface-sunken">
      <TypingIndicator names={typingUserIds.map((id) => directory.nameFor(id))} />

      <form
        onSubmit={submit}
        onDrop={onDrop}
        // Without this the browser treats a drop on the box as "open this file".
        onDragOver={(event) => event.preventDefault()}
        data-testid="message-composer"
        className="flex flex-col gap-2 px-(--gutter) py-4"
      >
        <AttachmentChips channelId={channelId} chips={chips} />

        {/* The composer's box. The textarea gives its own outline up, so the ring is drawn
            here, whole: three classes, because width alone would be an ink ring at offset 0.
            For the textarea's keyboard focus only — `has-[:focus-visible]` would also draw it
            round the box when the attach or Send button is focused, doubling that button's own. */}
        <div className="relative flex items-end gap-2 rounded-2xl border-2 border-ink bg-surface p-2 shadow-pop-md has-[textarea:focus-visible]:outline-3 has-[textarea:focus-visible]:outline-accent has-[textarea:focus-visible]:outline-offset-2">
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            data-testid="attach-files"
            aria-label="Attach files"
            accept={ALLOWED_TYPES.join(',')}
            onChange={(event) => {
              attach(Array.from(event.target.files ?? []))
              // So choosing the same file again fires `change` again.
              event.target.value = ''
            }}
          />
          <IconButton
            label="Choose files to attach"
            title="Attach files"
            disabled={offline}
            onClick={() => picker.current?.click()}
          >
            <PaperclipIcon />
          </IconButton>
          <div className="min-w-0 flex-1">
            <MentionPicker picker={mentions} heading={`Can see ${channelTitle}`} />
            <textarea
              ref={textarea}
              data-testid="message-composer-input"
              value={draft}
              onChange={(event) => {
                setDraft(channelId, event.target.value)
                onKeystroke()
                mentions.onCaret()
              }}
              onKeyDown={onKeyDown}
              onKeyUp={mentions.onCaret}
              onClick={mentions.onCaret}
              onPaste={onPaste}
              rows={2}
              disabled={offline}
              aria-label={`Message ${channelTitle}`}
              placeholder={offline ? 'Reconnecting…' : `Message ${channelTitle}`}
              className="w-full resize-none bg-transparent px-2 py-2.5 text-sm text-ink focus-visible:outline-none disabled:opacity-60"
            />
          </div>
          <Button type="submit" data-testid="message-composer-send" disabled={!canSend}>
            Send
          </Button>
        </div>

        {offline && (
          <p data-testid="composer-offline" className="text-xs text-ink-muted">
            Not connected — messages cannot be sent until the connection is back.
          </p>
        )}

        {over > 0 && (
          <p className="text-sm text-danger">
            At most {MAX_FILES} files per message — remove {over}.
          </p>
        )}
        {batchError && <p className="text-sm text-danger">{batchError}</p>}

        {sendError && (
          <p data-testid="message-composer-error" role="alert" className="text-sm text-danger">
            {sendError}
          </p>
        )}
      </form>
    </div>
  )
}
