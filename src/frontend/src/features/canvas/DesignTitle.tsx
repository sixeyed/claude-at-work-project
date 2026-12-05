/**
 * A design's title, renamed in place (issue Req 6 and 7; plan Decisions 14 and 15).
 *
 * Click the title and it becomes an input holding the name. **Enter** and **blur**
 * save, **Escape** cancels. The SPA judges nothing about the name — what is typed,
 * padding included, goes to the server as typed, and what the server refuses with
 * is shown beneath the input — and it compares to the saved name exactly, so only
 * an input that is untouched sends nothing.
 *
 * **Not optimistic:** while the request is out the input stays open and read-only
 * with the typed text, and it closes on the name the server answers with. `readOnly`
 * and not `disabled`, because disabling a focused input can blur it, and a blur
 * saves. A refused name (a 400 with `errors.name`) keeps the input open for another
 * try; any other failure closes it on the saved name and shows the problem.
 *
 * Two things must not save: the blur that follows an Enter (a save is already in
 * flight) and the blur a browser may raise when an input is removed. `open` is a
 * ref, read synchronously, because state would still say "open" in the same tick.
 */

import { useRef, useState } from 'react'

import { ProblemBanner } from '../../components/ProblemBanner'
import { ProblemError } from '../../lib/api/client'
import type { Design } from '../../lib/api/canvas'
import { useReadOnly } from '../../lib/auth/readOnly'
import { useRenameDesign } from './useDesigns'

interface Props {
  accessToken: string
  workspaceId: string | null
  design: Design
}

export function DesignTitle({ accessToken, workspaceId, design }: Props) {
  const rename = useRenameDesign(accessToken)
  const readOnly = useReadOnly()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  // True from opening until the editor closes or a save is under way.
  const open = useRef(false)
  const saving = useRef(false)

  const problem = rename.error instanceof ProblemError ? rename.error : undefined
  const fieldError = editing ? problem?.fieldError('name') : undefined

  function begin() {
    rename.reset()
    setDraft(design.name)
    open.current = true
    saving.current = false
    setEditing(true)
  }

  function close() {
    open.current = false
    saving.current = false
    setEditing(false)
  }

  function cancel() {
    close()
    rename.reset()
  }

  function save() {
    if (!open.current || saving.current) return
    if (draft === design.name) {
      close()
      return
    }
    saving.current = true
    rename.mutate(
      { workspaceId, documentId: design.id, name: draft },
      {
        onSuccess: close,
        onError: (error) => {
          saving.current = false
          // A refused name stays open to be fixed; anything else goes back to the saved name.
          if (!(error instanceof ProblemError && error.fieldError('name'))) close()
        },
      },
    )
  }

  if (readOnly) {
    // A viewer cannot rename (D58): the name is text, not a control that opens an input.
    return <h1 className="font-display text-heading font-extrabold text-ink">{design.name}</h1>
  }

  if (!editing) {
    return (
      <>
        <h1 className="font-display text-heading font-extrabold text-ink">
          <button
            type="button"
            data-testid="design-title"
            onClick={begin}
            className="min-h-11 cursor-pointer rounded-lg px-1 text-left hover:bg-surface"
          >
            {design.name}
          </button>
        </h1>
        <ProblemBanner error={rename.error} />
      </>
    )
  }

  return (
    <div className="flex flex-col gap-1">
      <h1 className="font-display text-heading font-extrabold text-ink">
        <input
          data-testid="design-title-input"
          aria-label="Design name"
          aria-describedby={fieldError ? 'design-title-error' : undefined}
          aria-invalid={fieldError ? true : undefined}
          autoFocus
          readOnly={rename.isPending}
          value={draft}
          autoComplete="off"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={save}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              save()
            } else if (event.key === 'Escape') {
              event.preventDefault()
              cancel()
            }
          }}
          className="min-h-11 w-full rounded-lg border-2 border-ink bg-surface px-3 text-ink focus-visible:shadow-pop-focus"
        />
      </h1>
      {fieldError && (
        <p id="design-title-error" className="text-sm text-danger">
          {fieldError}
        </p>
      )}
    </div>
  )
}
