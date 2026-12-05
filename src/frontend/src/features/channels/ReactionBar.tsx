/**
 * The chips under a message: one per emoji anyone used, lit when it is yours.
 *
 * Renders nothing at all when nobody has reacted, so an unreacted message looks
 * exactly as it did before this feature existed — a bar of empty outlines under
 * every line of a conversation would be a permanent tax on reading it.
 *
 * `aria-pressed` and not only a colour. "Mine" is a state, and a chip that
 * differs by background alone says nothing to a screen reader and little to
 * anyone who cannot separate those two greys.
 *
 * The counts come from the server on every read and from `reaction_changed`
 * live; nothing here derives one, so two windows cannot disagree about a total.
 */

import type { Reaction } from '../../lib/api/messaging'
import { glyphFor, labelFor } from './reactions'

interface Props {
  reactions: Reaction[]
  onToggle: (emoji: string) => void
  /** The demo's viewer: counts are shown as text and nothing can be toggled. */
  readOnly?: boolean
}

export function ReactionBar({ reactions, onToggle, readOnly = false }: Props) {
  if (reactions.length === 0) return null

  if (readOnly) {
    // What was there stays visible, as text: no chip is a control (D58, decision 22).
    return (
      <div className="mt-1 flex flex-wrap gap-1">
        {reactions.map((reaction) => (
          <span
            key={reaction.emoji}
            data-testid="reaction-chip"
            data-emoji={reaction.emoji}
            data-count={reaction.count}
            className="flex h-8 items-center gap-1 rounded-full border-2 border-ink bg-surface-sunken px-3 text-[13px] font-bold text-ink"
          >
            <span aria-hidden="true">{glyphFor(reaction.emoji)}</span>
            <span className="sr-only">{labelFor(reaction.emoji)}, </span>
            <span>{reaction.count}</span>
          </span>
        ))}
      </div>
    )
  }

  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {reactions.map((reaction) => (
        <button
          key={reaction.emoji}
          type="button"
          data-testid="reaction-chip"
          data-emoji={reaction.emoji}
          data-count={reaction.count}
          aria-pressed={reaction.reacted}
          aria-label={`${labelFor(reaction.emoji)}, ${reaction.count}`}
          onClick={() => onToggle(reaction.emoji)}
          // The button is the 44px hit area, transparent above and below; the drawn pill inside
          // keeps Pop's 32px look (decision 19).
          className="flex min-h-11 cursor-pointer items-center"
        >
          <span
            className={`flex h-8 items-center gap-1 rounded-full border-2 border-ink px-3 text-[13px] font-bold text-ink ${
              reaction.reacted ? 'bg-you' : 'bg-surface-sunken'
            }`}
          >
            <span aria-hidden="true">{glyphFor(reaction.emoji)}</span>
            <span>{reaction.count}</span>
          </span>
        </button>
      ))}
    </div>
  )
}
