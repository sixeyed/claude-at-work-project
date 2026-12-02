/**
 * The list the `@` picker shows (gh-29 Req 1): a listbox of people above the box it belongs
 * to — the parent is `relative`. The keyboard stays in the textarea, so the options never take
 * focus; a press on one picks it without moving focus (`onMouseDown`, not `onClick`).
 *
 * In Pop it is a popover with a heading ("Can see # channel"), 44px rows each with a 28px
 * avatar, and the highlighted row lime with a `Tab` hint (Tab picks). The avatar and the hint
 * are decoration, hidden from assistive tech, so an option's name is still just the person's.
 */

import { Avatar } from '../../components/Avatar'
import { Popover } from '../../components/Popover'
import type { MentionPickerState } from './useMentionPicker'

interface Props {
  picker: MentionPickerState
  /** "Can see #general": who the list is drawn from. Optional — a box with no channel title passes none. */
  heading?: string
}

export function MentionPicker({ picker, heading }: Props) {
  if (!picker.open) return null

  return (
    <Popover className="absolute bottom-full left-0 z-20 mb-2 w-[340px] max-w-[calc(100vw-2rem)] p-1">
      {heading && <p className="px-2 pt-1 pb-1 text-xs font-bold tracking-[0.12em] text-ink-muted uppercase">{heading}</p>}
      <ul
        role="listbox"
        aria-label="People to mention"
        data-testid="mention-picker"
        className="max-h-60 overflow-y-auto"
      >
        {picker.options.map((person, index) => {
          const selected = index === picker.active
          return (
            <li
              key={person.id}
              role="option"
              aria-selected={selected}
              data-testid="mention-option"
              data-user-name={person.name}
              onMouseDown={(event) => {
                event.preventDefault()
                picker.pick(person)
              }}
              className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-ink ${
                selected ? 'bg-you' : 'hover:bg-surface-sunken'
              }`}
            >
              <Avatar userId={person.id} name={person.name} size={28} />
              <span className="flex-1">{person.name}</span>
              {selected && (
                <kbd
                  aria-hidden="true"
                  className="rounded-sm border-2 border-ink bg-surface px-1.5 text-xs font-bold text-ink"
                >
                  Tab
                </kbd>
              )}
            </li>
          )
        })}
      </ul>
    </Popover>
  )
}
