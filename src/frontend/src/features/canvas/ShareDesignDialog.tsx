/**
 * Share an open design to one of the caller's channels or DMs (gh-40 Req 2–5).
 *
 * **The form is mounted only while the dialog is open**, as `CreateChannelDialog`'s is, so the text
 * is seeded once from the design's name when it opens and a rename cannot reach it, and a reopened
 * dialog starts afresh: the current name, no old draft, no channel chosen. The channel list is
 * asked for only there too — the design page is always mounted and its tests stub no channels.
 *
 * **One send at a time.** `inFlight` is a ref set before `mutate`, because two presses in one
 * tick both read `isPending` false. While it is set Escape, Close and the backdrop do nothing, so
 * a refusal always has the dialog to show in (decision 21). A failure keeps the text and the
 * channel, and Send can be pressed again. The text goes as typed — untrimmed, no `<@id>` encoding
 * (decision 22) — as a top-level message.
 */

import { useMutation } from '@tanstack/react-query'
import { useEffect, useRef, useState, type KeyboardEvent, type MutableRefObject, type RefObject } from 'react'

import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { ProblemBanner } from '../../components/ProblemBanner'
import { TextField } from '../../components/TextField'
import type { Message } from '../../lib/api/messaging'
import { useSocket } from '../../lib/realtime/SocketProvider'
import { channelLabel, channelTitle } from '../channels/directMessages'
import { useChannels } from '../channels/useChannels'
import { describeSendError } from '../channels/useMessages'
import { useWorkspaceMembers } from '../channels/useWorkspaceMembers'
import { shareSend, shareTargets, shareText } from './share'

interface Props {
  open: boolean
  accessToken: string
  workspaceId: string | null
  design: { id: string; name: string }
  onClose: () => void
  /** The stored message, and the title of where it went as the person saw it when sending. */
  onShared: (message: Message, title: string) => void
}

export function ShareDesignDialog({ open, onClose, ...rest }: Props) {
  const inFlight = useRef(false)
  const filterField = useRef<HTMLInputElement>(null)

  return (
    <Dialog
      open={open}
      title="Share design"
      onClose={() => {
        if (!inFlight.current) onClose()
      }}
      initialFocus={filterField}
    >
      <ShareForm {...rest} filterField={filterField} inFlight={inFlight} onClose={onClose} />
    </Dialog>
  )
}

interface FormProps extends Omit<Props, 'open'> {
  filterField: RefObject<HTMLInputElement | null>
  inFlight: MutableRefObject<boolean>
}

function ShareForm({
  accessToken,
  workspaceId,
  design,
  filterField,
  inFlight,
  onClose,
  onShared,
}: FormProps) {
  const socket = useSocket()
  const channels = useChannels(accessToken, workspaceId)
  const { nameFor } = useWorkspaceMembers(accessToken, workspaceId)
  const [filter, setFilter] = useState('')
  const [chosenId, setChosenId] = useState<string | null>(null)
  const [text, setText] = useState(() => shareText(design.name, design.id))

  const all = channels.data
  // A refetch that no longer lists the chosen channel drops the choice (decision 19).
  useEffect(() => {
    if (chosenId === null || all === undefined) return
    if (!all.some((channel) => channel.id === chosenId && channel.myRole !== null)) setChosenId(null)
  }, [all, chosenId])

  const targets = all === undefined ? [] : shareTargets(all, filter, chosenId, nameFor)
  const chosen = targets.find((channel) => channel.id === chosenId)

  const send = useMutation({
    mutationFn: (payload: { channelId: string; body: string }) => shareSend(socket, payload),
    // Hook-level, not per `mutate` call: a success closes the dialog and unmounts this form, and
    // TanStack runs a call's callbacks only while the observer is mounted — the flag must clear.
    onSettled: () => {
      inFlight.current = false
    },
  })
  const canSend = chosen !== undefined && text.trim() !== ''

  function submit() {
    if (inFlight.current || !chosen || text.trim() === '') return
    inFlight.current = true
    const title = channelTitle(chosen, nameFor)
    send.mutate(
      { channelId: chosen.id, body: text },
      {
        onSuccess: (message) => {
          inFlight.current = false
          onClose()
          onShared(message, title)
        },
      },
    )
  }

  function onTextKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter is a new line; Ctrl+Enter or Cmd+Enter sends (decision 7).
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      submit()
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
      className="flex flex-col gap-3"
    >
      <TextField
        ref={filterField}
        label="Find a channel"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        autoComplete="off"
        className="w-full"
      />

      <div
        role="radiogroup"
        aria-label="Channels"
        className="flex max-h-48 flex-col overflow-y-auto rounded-lg border-2 border-ink"
      >
        {channels.isPending ? (
          <p className="px-3 py-2 text-sm text-ink-muted">Loading channels…</p>
        ) : all === undefined ? (
          <ProblemBanner error={channels.error} />
        ) : targets.length === 0 ? (
          <p className="px-3 py-2 text-sm text-ink-muted">
            {shareTargets(all, '', null, nameFor).length === 0
              ? "You're not in any channels yet."
              : 'No channels match.'}
          </p>
        ) : (
          targets.map((channel) => (
            <label
              key={channel.id}
              className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm text-ink hover:bg-surface-sunken"
            >
              <input
                type="radio"
                name="share-channel"
                data-testid="share-channel"
                data-channel-name={channelLabel(channel, nameFor)}
                checked={channel.id === chosenId}
                onChange={() => setChosenId(channel.id)}
              />
              {channelTitle(channel, nameFor)}
            </label>
          ))
        )}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="share-message" className="text-sm font-bold text-ink">
          Message
        </label>
        <textarea
          id="share-message"
          data-testid="share-text"
          rows={3}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onTextKeyDown}
          className="rounded-lg border-2 border-ink bg-surface px-3.5 py-2 text-sm text-ink focus-visible:shadow-pop-focus"
        />
      </div>

      {send.error && (
        <p role="alert" className="text-sm text-danger">
          {describeSendError(send.error)}
        </p>
      )}

      <Button type="submit" data-testid="share-send" disabled={!canSend || send.isPending} className="self-end">
        Send
      </Button>
    </form>
  )
}
