/**
 * The list the `@` picker shows (gh-29 Req 1): a listbox of people above the box it belongs
 * to — the parent is `relative`. The keyboard stays in the textarea, so the options never take
 * focus; a press on one picks it without moving focus (`onMouseDown`, not `onClick`).
 */

import type { MentionPickerState } from './useMentionPicker'

export function MentionPicker({ picker }: { picker: MentionPickerState }) {
  if (!picker.open) return null

  return (
    <ul
      role="listbox"
      aria-label="People to mention"
      data-testid="mention-picker"
      className="absolute bottom-full left-0 z-20 mb-1 max-h-60 w-64 overflow-y-auto rounded border border-border bg-surface p-1 shadow-lg"
    >
      {picker.options.map((person, index) => (
        <li
          key={person.id}
          role="option"
          aria-selected={index === picker.active}
          data-testid="mention-option"
          data-user-name={person.name}
          onMouseDown={(event) => {
            event.preventDefault()
            picker.pick(person)
          }}
          className={`cursor-pointer rounded px-2 py-1 text-sm text-ink ${index === picker.active ? 'bg-accent text-accent-ink' : 'hover:bg-surface-sunken'}`}
        >
          {person.name}
        </li>
      ))}
    </ul>
  )
}
