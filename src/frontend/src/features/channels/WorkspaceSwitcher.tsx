/**
 * The wordmark row at the head of the sidebar, and the menu that switches the active workspace.
 *
 * The row names the current workspace. With one workspace that is all it is — text. With more
 * than one it is a menu button (WAI-ARIA, as `MessageActions`' "⋯" is): the workspaces are listed
 * only once it is pressed, the current one checked. Choosing another is not a UI filter: an
 * access token carries exactly one workspace in its `wsp` claim, so switching exchanges the
 * refresh token for a token scoped to the other one (Conventions §5.4). Everything fetched under
 * the old token belongs to the old workspace, which is why the query keys carry the workspace
 * id — see `useChannels`. Choosing the current one only closes the menu.
 *
 * **Escape is this menu's while it is open.** It handles the key itself and stops it, because
 * React bubbles an event up the component tree and the drawer around the sidebar would otherwise
 * close on the same press (gh-34 decision 11).
 */

import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { CheckIcon, ChevronDownIcon } from '../../components/icons'
import { Popover } from '../../components/Popover'
import { Wordmark } from '../../components/Wordmark'
import * as session from '../../lib/auth/session'
import type { Session } from '../../lib/auth/session'

interface Props {
  current: Session
  /** Called when another workspace is chosen — the narrow shell closes its drawer. */
  onNavigate?: () => void
}

export function WorkspaceSwitcher({ current, onNavigate }: Props) {
  const active = current.workspaces.find((w) => w.id === current.activeWorkspaceId)
  const name = active?.name ?? 'No workspace'
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  // Opening puts focus on the first item, before paint.
  useLayoutEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>('[role="menuitemradio"]')?.focus()
  }, [open])

  // A press anywhere else closes it. Capture, so a handler that stops the event cannot hide it.
  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      const target = event.target
      if (!(target instanceof Node)) return
      if (button.current?.contains(target) || menu.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [open])

  function close() {
    setOpen(false)
    button.current?.focus()
  }

  function choose(workspaceId: string) {
    close()
    if (workspaceId === current.activeWorkspaceId) return
    void session.changeWorkspace(workspaceId)
    onNavigate?.()
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitemradio"]'),
    )
    const at = items.indexOf(document.activeElement as HTMLElement)
    let next: number
    switch (event.key) {
      case 'ArrowDown':
        next = (at + 1) % items.length
        break
      case 'ArrowUp':
        next = (at - 1 + items.length) % items.length
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = items.length - 1
        break
      case 'Tab':
        // Leaving the menu closes it; the browser then moves on from the button.
        close()
        return
      default:
        return
    }
    event.preventDefault()
    items[next]?.focus()
  }

  if (current.workspaces.length <= 1) {
    return (
      <div className="flex items-center gap-2 px-3 py-4">
        <Wordmark />
        <p data-testid="workspace-name" className="font-display text-lg font-extrabold text-surface-sunken">
          {name}
        </p>
      </div>
    )
  }

  return (
    <div className="relative px-3 py-4">
      <button
        ref={button}
        type="button"
        data-testid="workspace-menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg px-1 text-left hover:bg-ink-raised"
      >
        <Wordmark />
        <span
          data-testid="workspace-name"
          className="min-w-0 flex-1 truncate font-display text-lg font-extrabold text-surface-sunken"
        >
          {name}
        </span>
        <span className="text-muted-on-ink">
          <ChevronDownIcon />
        </span>
      </button>

      {open && (
        <Popover
          ref={menu}
          role="menu"
          aria-label="Workspaces"
          data-testid="workspace-switcher"
          onKeyDown={onMenuKeyDown}
          className="absolute inset-x-3 top-full z-10 flex flex-col p-1"
        >
          {current.workspaces.map((workspace) => {
            const checked = workspace.id === current.activeWorkspaceId
            return (
              <button
                key={workspace.id}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                data-testid="workspace-option"
                data-workspace-name={workspace.name}
                onClick={() => choose(workspace.id)}
                className="flex min-h-10 items-center justify-between gap-2 rounded-md px-2 text-left text-sm text-ink hover:bg-surface-sunken"
              >
                {workspace.name}
                {checked && <CheckIcon />}
              </button>
            )
          })}
        </Popover>
      )}
    </div>
  )
}
