/**
 * The rules behind "open this link": which message the URL targets, and what the
 * channel's jump and the thread's jump do next.
 *
 * Pure, so every precedence is provable without a list, a clock or a fetch.
 * `useMessageJump` and `useThreadJump` run them; this file only decides.
 */

import type { Message } from '../../lib/api/messaging'

/** The URL parameter that names the message to jump to. */
export const JUMP_PARAM = 'message'
/** The URL parameter that names the thread panel's root. */
export const THREAD_PARAM = 'thread'
/** How long the target stays highlighted once found. */
export const HIGHLIGHT_MS = 2000

/**
 * What each jump aims at, from the URL. A link to a reply carries both
 * parameters: the *channel* jump goes to the thread's root (the channel's history
 * has no replies in it) and the *thread* jump to the reply. A message alone is a
 * top-level message; a thread alone is not a link to anything.
 */
export function linkTargets(params: URLSearchParams): {
  channel: string | null
  thread: string | null
} {
  const message = params.get(JUMP_PARAM)
  const thread = params.get(THREAD_PARAM)
  if (message === null) return { channel: null, thread: null }
  if (thread === null) return { channel: message, thread: null }
  return { channel: thread, thread: message }
}

export type JumpStep = 'wait' | 'found' | 'load-window' | 'missing' | 'failed'

interface Input {
  target: string
  messages: readonly Message[]
  /** The id the cached history window is centred on, or `null` for history from the present. */
  windowAnchor: string | null
  /** History's `isFetching` — any fetch, a refetch included. */
  fetching: boolean
  /** Why history's last fetch failed: a 404 (no such message) or anything else. */
  failure: 'not-found' | 'other' | null
}

/**
 * Precedence: a failure ends the jump (a 404 is `missing`, the rest `failed`); a
 * fetch in flight makes it wait (a refetch replaces the loaded pages, so looking
 * now would race it); then the target found; then, when no window around the
 * target is loaded yet, ask for one; and a window around the target that does not
 * hold it means the message is gone.
 */
export function nextJumpStep({
  target,
  messages,
  windowAnchor,
  fetching,
  failure,
}: Input): JumpStep {
  if (failure === 'not-found') return 'missing'
  if (failure === 'other') return 'failed'
  if (fetching) return 'wait'
  if (messages.some((message) => message.id === target)) return 'found'
  return windowAnchor === target ? 'missing' : 'load-window'
}

export type ReplyStep = 'wait' | 'found' | 'fetch' | 'missing' | 'failed'

interface ReplyInput {
  target: string
  rootId: string
  replies: readonly Message[]
  hasNextPage: boolean
  fetching: boolean
  failed: boolean
}

/**
 * The thread's side of a reply link. Replies page older with no cap — the thread
 * is one list, so the way to a reply is the pages between — and the root is
 * always on screen, so a link to it is found at once.
 */
export function nextReplyJumpStep({
  target,
  rootId,
  replies,
  hasNextPage,
  fetching,
  failed,
}: ReplyInput): ReplyStep {
  if (failed) return 'failed'
  if (fetching) return 'wait'
  if (target === rootId || replies.some((reply) => reply.id === target)) return 'found'
  return hasNextPage ? 'fetch' : 'missing'
}
