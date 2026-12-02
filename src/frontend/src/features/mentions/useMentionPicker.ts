/**
 * The `@` picker's state and keys for one text box (gh-29 Req 1).
 *
 * The box owns its text and calls `onCaret` after a change, a key up and a click; the hook
 * reads the caret from the textarea, finds the `@` it is in, and offers the matching people.
 * `onKeyDown` returns `true` when the key was the picker's — arrows, Enter and Tab to pick,
 * Escape to close — and the box then returns before its own Enter rule, so Enter picks and
 * never sends.
 *
 * **Escape closes the list for that `@`.** The keyup that follows it calls `onCaret` again,
 * and a list that reopened there would make Escape do nothing; so the `@` it was pressed in
 * is remembered, and that one stays closed until the `@` is gone. A pick closes it the same
 * way: with `@Grace ` in the box the query `Grace ` would otherwise offer `Grace Hopper`.
 */

import { type KeyboardEvent, type RefObject, useLayoutEffect, useRef, useState } from 'react'

import type { Person } from './mentionTokens'
import { activeMention, matchPeople } from './pickerMatch'
import { useMentionCandidates } from './useMentionCandidates'

export interface MentionPickerState {
  open: boolean
  options: Person[]
  /** Index into `options`. */
  active: number
  /** `true` when the key was the picker's, and the caller returns without acting on it. */
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean
  onCaret: () => void
  pick: (person: Person) => void
}

interface Args {
  value: string
  onChange: (next: string) => void
  textarea: RefObject<HTMLTextAreaElement | null>
}

export function useMentionPicker({ value, onChange, textarea }: Args): MentionPickerState {
  const [caret, setCaret] = useState(0)
  const [dismissedAt, setDismissedAt] = useState<number | null>(null)
  // The active option belongs to the query it was moved under: typing resets it to the first.
  const [nav, setNav] = useState({ query: '', index: 0 })
  const caretAfterPick = useRef<number | null>(null)

  const found = activeMention(value, Math.min(caret, value.length))
  // Derived state, set during render as React documents: the `@` is gone, so forget the close.
  if (found === null && dismissedAt !== null) setDismissedAt(null)
  const mention = found !== null && dismissedAt !== found.start ? found : null

  const candidates = useMentionCandidates(mention !== null)
  const options = mention === null ? [] : matchPeople(mention.query, candidates)
  const open = options.length > 0
  const active = mention !== null && nav.query === mention.query ? Math.min(nav.index, options.length - 1) : 0

  // After a pick the box holds new text; put the caret after what was inserted.
  useLayoutEffect(() => {
    const at = caretAfterPick.current
    if (at === null) return
    caretAfterPick.current = null
    textarea.current?.setSelectionRange(at, at)
  })

  function onCaret() {
    setCaret(textarea.current?.selectionStart ?? value.length)
  }

  function pick(person: Person) {
    if (mention === null) return
    const insert = `@${person.name} `
    const at = mention.start + insert.length
    caretAfterPick.current = at
    setCaret(at)
    setDismissedAt(mention.start)
    onChange(value.slice(0, mention.start) + insert + value.slice(Math.min(caret, value.length)))
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): boolean {
    if (!open || mention === null) return false

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        setNav({ query: mention.query, index: (active + 1) % options.length })
        return true
      case 'ArrowUp':
        event.preventDefault()
        setNav({ query: mention.query, index: (active - 1 + options.length) % options.length })
        return true
      case 'Enter':
        // Shift+Enter is a line break, in this box as in every other.
        if (event.shiftKey) return false
        event.preventDefault()
        pick(options[active])
        return true
      case 'Tab':
        event.preventDefault()
        pick(options[active])
        return true
      case 'Escape':
        event.preventDefault()
        setDismissedAt(mention.start)
        return true
      default:
        return false
    }
  }

  return { open, options, active, onKeyDown, onCaret, pick }
}
