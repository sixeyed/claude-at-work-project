/**
 * What a message row offers — the one place the `can*` rules live.
 *
 * **Hiding a control is a courtesy, not authorization.** The server decides who
 * may edit and who may delete, and the integration tests are what prove it.
 * What this decides is what to *offer*: an author edits their own words, and an
 * author or a channel admin deletes. Not the other way round — deleting
 * someone's message is moderation, rewriting it under their name is forgery, so
 * no role gets an edit control on somebody else's message.
 */

import type { Message } from '../../lib/api/messaging'
import { isPending } from './useMessages'

export type MessageAction = 'react' | 'reply' | 'link' | 'edit' | 'delete'

export interface Viewer {
  userId: string
  /** The caller's role in this channel — `admin` may delete anyone's message. */
  myRole: string | null
  /** The row can open a thread — `MessageItem` got `onOpenThread`. */
  threads: boolean
  /** The demo's viewer (D58): offered nothing that writes. */
  readOnly?: boolean
}

/**
 * The actions this message allows this viewer, in this order always: react,
 * reply, copy link, edit, delete. A deleted message offers Copy link alone — its
 * link lands on the tombstone — and a pending one offers nothing.
 */
export function offeredActions(message: Message, viewer: Viewer): MessageAction[] {
  // A pending message (the `temp:` id *is* the marker) is not yet something the
  // server knows, so it has no link either.
  if (isPending(message)) return []
  // A tombstone takes no other action, and the server clears the reactions it had.
  if (message.deletedAt !== null) return ['link']

  const isAuthor = message.authorId === viewer.userId
  const actions: MessageAction[] = []
  // A read-only viewer (D58) may not react, edit or delete — whoever wrote the message and
  // whatever its channel role. Reply only opens the thread to read it, and a link writes nothing.
  if (!viewer.readOnly) actions.push('react')
  // Threads are single-level: only a confirmed, live, top-level message takes a
  // reply. The thread *summary* is not held to this — a deleted root keeps its
  // thread, and the summary is the only way back into it.
  if (viewer.threads && message.threadRootId === null) actions.push('reply')
  actions.push('link')
  if (viewer.readOnly) return actions
  if (isAuthor) actions.push('edit')
  if (isAuthor || viewer.myRole === 'admin') actions.push('delete')
  return actions
}
