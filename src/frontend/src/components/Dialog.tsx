import {
  createPortal,
} from 'react-dom'
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useId,
  useLayoutEffect,
  useRef,
} from 'react'

import { CloseIcon } from './icons'
import { IconButton } from './IconButton'

interface Props {
  open: boolean
  /** A visible heading, and the dialog's accessible name. */
  title: string
  /** Called on Escape, on a press on the backdrop and on the Close button. */
  onClose: () => void
  /** What takes focus on opening; else the first control inside. */
  initialFocus?: RefObject<HTMLElement | null>
  children: ReactNode
}

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * The modal: a portal into `document.body`, a backdrop, and a card named by its title.
 *
 * It is not `<dialog>.showModal()` — jsdom has none, so no unit test could open it — so what the
 * browser would do for free is done here: focus goes in on opening and back to what had it on
 * closing, Tab wraps at the card's ends, and Escape is the top layer's. Escape stops
 * propagating: React bubbles a portal's events through the React tree, so without it the sidebar
 * drawer behind the dialog would close on the same press. The card is paper, so its focus ring is
 * violet wherever it is mounted, even under the ink sidebar's lime.
 */
export function Dialog({ open, title, onClose, initialFocus, children }: Props) {
  const headingId = useId()
  const card = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!open) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const target =
      initialFocus?.current ?? card.current?.querySelector<HTMLElement>(FOCUSABLE) ?? card.current
    target?.focus()
    return () => opener?.focus()
  }, [open, initialFocus])

  if (!open) return null

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onClose()
      return
    }
    if (event.key !== 'Tab') return

    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (element) => !element.hasAttribute('disabled'),
    )
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (!first || !last) return
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-40 bg-ink/40"
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) onClose()
        }}
      />
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 overflow-y-auto rounded-xl border-2 border-ink bg-surface p-4 shadow-pop-lg focus-on-paper"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id={headingId} className="font-display text-lg font-extrabold text-ink">
            {title}
          </h2>
          <IconButton label="Close" onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </div>
        {children}
      </div>
    </>,
    document.body,
  )
}
