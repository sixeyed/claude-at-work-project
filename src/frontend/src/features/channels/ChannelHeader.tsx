/**
 * The open channel's name, topic and — for an admin — its controls.
 *
 * Extracted from the inline `<header>` `ChannelView` used to carry, because
 * this is where the authority rule becomes visible: **the rename form and the
 * archive button render only when `myRole === 'admin'`.** The server refuses a
 * non-admin write with a 403 regardless, so this is not the guard; it is the
 * reason the Gherkin can assert "a member is not offered the controls" rather
 * than trying to click one that is not there.
 *
 * Archiving asks first, and the wording says what it costs. Every read in the
 * service filters archived channels out, so there is no un-archive and no
 * "archived" view to find it in again — a control that irreversible should not
 * be one click. The confirmation is an inline button rather than
 * `window.confirm`, which would block the page and take the browser tests with
 * it.
 */

import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'

import { Button } from '../../components/Button'
import { ProblemBanner } from '../../components/ProblemBanner'
import { TextField } from '../../components/TextField'
import { ProblemError } from '../../lib/api/client'
import type { Channel } from '../../lib/api/messaging'
import { useReadOnly } from '../../lib/auth/readOnly'
import { isDm } from './directMessages'
import { useArchiveChannel, useRenameChannel } from './useChannels'

interface Props {
  accessToken: string
  workspaceId: string | null
  channel: Channel
  /** The bare name to show: the channel's, or the other person's for a DM. */
  label: string
  /**
   * Below 768px the member panel is closed by default and this opens it. The
   * **Members** button renders when this is given; the view gives it only when
   * narrow, not a DM, and no thread is open.
   */
  onToggleMembers?: () => void
  membersOpen?: boolean
}

export function ChannelHeader({
  accessToken,
  workspaceId,
  channel,
  label,
  onToggleMembers,
  membersOpen = false,
}: Props) {
  const navigate = useNavigate()
  const readOnly = useReadOnly()
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(channel.name)
  const [confirmingArchive, setConfirmingArchive] = useState(false)

  const rename = useRenameChannel(accessToken, workspaceId, channel.id)
  const archive = useArchiveChannel(accessToken, workspaceId, channel.id)

  const dm = isDm(channel)
  // A DM has no controls whatever the role says: the server refuses every one of
  // them (R9), and offering what is refused is a button that only shows an error.
  // Nor has a read-only viewer, even where its channel row says admin: the role is the rule.
  const isAdmin = channel.myRole === 'admin' && !dm && !readOnly
  const problem = rename.error instanceof ProblemError ? rename.error : undefined
  const nameError = problem?.fieldError('name')

  function submitRename(event: FormEvent) {
    event.preventDefault()
    // `version` is the one the cache holds; the server refuses the write with a
    // 409 if the row has moved on since it was read.
    rename.mutate(
      { version: channel.version, name },
      { onSuccess: () => setRenaming(false) },
    )
  }

  return (
    <header className="flex flex-col gap-2 border-b-2 border-ink px-(--gutter) py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2
            data-testid="channel-header-name"
            className="font-display text-heading-xl font-extrabold tracking-[-0.03em] break-words text-ink"
          >
            {!dm && (
              <>
                <span aria-hidden="true" className="opacity-50">
                  #
                </span>{' '}
              </>
            )}
            {label}
          </h2>
          {!dm && channel.topic && <p className="text-sm text-ink-muted">{channel.topic}</p>}
        </div>

        {/* Wraps rather than `shrink-0`: three 44px buttons are wider than a 360px phone's column. */}
        <div className="flex flex-wrap gap-2">
          {onToggleMembers && (
            <Button
              variant="plain"
              data-testid="members-open"
              aria-expanded={membersOpen}
              onClick={onToggleMembers}
            >
              Members
            </Button>
          )}
          {isAdmin && (
            <div data-testid="channel-controls" className="flex flex-wrap gap-2">
              <Button
                variant="plain"
                data-testid="channel-rename-open"
                onClick={() => {
                  setName(channel.name)
                  setRenaming((open) => !open)
                }}
              >
                Rename
              </Button>
              <Button variant="danger" data-testid="channel-archive" onClick={() => setConfirmingArchive(true)}>
                Archive
              </Button>
            </div>
          )}
        </div>
      </div>

      {isAdmin && renaming && (
        <form onSubmit={submitRename} data-testid="channel-rename-form" className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <TextField
              label="Channel name"
              data-testid="channel-rename-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="off"
              className="w-full"
            />
          </div>
          <Button type="submit" data-testid="channel-rename-submit" disabled={rename.isPending}>
            {rename.isPending ? 'Saving…' : 'Save'}
          </Button>
        </form>
      )}

      {nameError && (
        <p data-testid="channel-rename-error" role="alert" className="text-sm text-danger">
          {nameError}
        </p>
      )}
      {!nameError && <ProblemBanner error={rename.error ?? archive.error} />}

      {isAdmin && confirmingArchive && (
        <div data-testid="channel-archive-confirm-panel" className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-ink">
            Archive #{channel.name}? Nobody will be able to open it again.
          </p>
          <Button
            variant="danger"
            data-testid="channel-archive-confirm"
            disabled={archive.isPending}
            onClick={() =>
              archive.mutate(undefined, {
                // The channel this route points at is now invisible to the
                // server, so staying here would render its 404.
                onSuccess: () => navigate('/'),
              })
            }
          >
            {archive.isPending ? 'Archiving…' : 'Archive'}
          </Button>
          <Button variant="plain" data-testid="channel-archive-cancel" onClick={() => setConfirmingArchive(false)}>
            Cancel
          </Button>
        </div>
      )}
    </header>
  )
}
