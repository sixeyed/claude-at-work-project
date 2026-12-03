/**
 * Create a channel: a **+** beside the CHANNELS heading that opens a modal dialog holding the form.
 *
 * The server owns the naming rules and this form does not restate them — a
 * regex here would be a second copy to drift, and the one that matters is the
 * one guarding the database. What the form does do is render what the server
 * says: `errors.name` under the field (doc 06 §7), and so does a 409 on a duplicate
 * name, which is about that field too (gh-34 decision 22). `detail` goes in the
 * banner for anything else.
 *
 * **The form is mounted only while the dialog is open** (decision 25), so closing it drops the
 * typed name, the visibility and any error: a reopened dialog starting with an old error would
 * read as a new failure. A create closes the dialog — focus returns to the **+** — and then
 * `onCreated` navigates.
 */

import { useRef, useState, type FormEvent, type RefObject } from 'react'

import { Button } from '../../components/Button'
import { Dialog } from '../../components/Dialog'
import { PlusIcon } from '../../components/icons'
import { IconButton } from '../../components/IconButton'
import { TextField } from '../../components/TextField'
import { ProblemError } from '../../lib/api/client'
import type { ChannelKind } from '../../lib/api/messaging'
import { useCreateChannel } from './useChannels'

interface Props {
  accessToken: string
  workspaceId: string | null
  onCreated: (channelId: string) => void
}

export function CreateChannelDialog({ accessToken, workspaceId, onCreated }: Props) {
  const [open, setOpen] = useState(false)
  const nameField = useRef<HTMLInputElement>(null)

  return (
    <>
      <IconButton
        tone="ink"
        label="New channel"
        aria-haspopup="dialog"
        data-testid="create-channel-open"
        onClick={() => setOpen(true)}
      >
        <PlusIcon />
      </IconButton>
      <Dialog open={open} title="New channel" onClose={() => setOpen(false)} initialFocus={nameField}>
        <CreateChannelForm
          accessToken={accessToken}
          workspaceId={workspaceId}
          nameField={nameField}
          onCreated={(channelId) => {
            setOpen(false)
            onCreated(channelId)
          }}
        />
      </Dialog>
    </>
  )
}

interface FormProps extends Props {
  nameField: RefObject<HTMLInputElement | null>
}

function CreateChannelForm({ accessToken, workspaceId, nameField, onCreated }: FormProps) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<ChannelKind>('public')
  const create = useCreateChannel(accessToken, workspaceId)

  const problem = create.error instanceof ProblemError ? create.error : undefined
  // A duplicate name is a 409 with no `errors` map, but it is still about the name.
  const nameError = problem?.fieldError('name') ?? (problem?.status === 409 ? problem.message : undefined)
  const bannerError = problem && !nameError ? problem.message : undefined

  function submit(event: FormEvent) {
    event.preventDefault()
    create.mutate({ name, kind }, { onSuccess: (channel) => onCreated(channel.id) })
  }

  return (
    <form onSubmit={submit} data-testid="create-channel-form" className="flex flex-col gap-3">
      {/* The API has taken `private` since the channel table existed; until now
          no browser could ask for one, which made every membership rule
          unreachable from the UI. Public and private only — `dm` is a kind the
          create endpoint refuses (D8b) — a DM is opened from the sidebar's
          Direct messages section, keyed on the pair of people — so offering it
          here would be a dead option. */}
      <select
        data-testid="create-channel-kind"
        aria-label="Channel visibility"
        value={kind}
        onChange={(event) => setKind(event.target.value as ChannelKind)}
        className="min-h-11 rounded-lg border-2 border-ink bg-surface px-2 text-sm text-ink"
      >
        <option value="public">Public — anyone in the workspace</option>
        <option value="private">Private — invited people only</option>
      </select>

      <TextField
        ref={nameField}
        id="channel-name"
        label="Channel name"
        data-testid="create-channel-name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="general"
        autoComplete="off"
        error={nameError}
        errorTestId="create-channel-name-error"
        className="w-full"
      />

      {bannerError && (
        <p
          data-testid="create-channel-error"
          role="alert"
          className="rounded-lg border-2 border-danger bg-surface px-2 py-1 text-sm text-danger"
        >
          {bannerError}
        </p>
      )}

      <Button
        variant="plain"
        type="submit"
        data-testid="create-channel-submit"
        disabled={create.isPending}
        className="self-end"
      >
        {create.isPending ? 'Creating…' : 'Create'}
      </Button>
    </form>
  )
}
