/**
 * The box a text shape is typed into (issue Req 4; plan decisions 21, 22).
 *
 * Nothing is written while typing: the text is local until a **commit** — Enter or blur —
 * which is one write, and Escape cancels. A commit and a cancel both unmount the box, and
 * unmounting a focused element blurs it, so `done` stops that blur committing a second time
 * (or committing what Escape just cancelled).
 */

import { useEffect, useRef, useState } from 'react'

interface Props {
  initial: string
  /** Where it sits over the stage, in screen pixels. */
  left: number
  top: number
  width: number
  onCommit(text: string): void
  onCancel(): void
}

export function TextEditor({ initial, left, top, width, onCommit, onCancel }: Props) {
  const [text, setText] = useState(initial)
  const box = useRef<HTMLTextAreaElement>(null)
  const done = useRef(false)

  // Focus with the caret after the existing text: a browser's own `focus()` leaves it
  // wherever it was, which is the start for a box that was just created.
  useEffect(() => {
    const element = box.current
    if (!element) return
    element.focus()
    element.setSelectionRange(element.value.length, element.value.length)
  }, [])

  const finish = (commit: boolean) => {
    if (done.current) return
    done.current = true
    if (commit) onCommit(text)
    else onCancel()
  }

  return (
    <textarea
      ref={box}
      aria-label="Text"
      value={text}
      rows={1}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(event) => {
        // Enter commits, so text is one line; Escape abandons the edit.
        if (event.key === 'Enter') {
          event.preventDefault()
          finish(true)
        } else if (event.key === 'Escape') {
          event.preventDefault()
          finish(false)
        }
      }}
      style={{ position: 'absolute', left, top, width }}
      className="resize-none rounded-lg border-2 border-ink bg-surface px-2 text-sm text-ink focus-visible:shadow-pop-focus"
    />
  )
}
