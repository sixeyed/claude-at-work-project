/**
 * The link to a message (gh-19 Req 1). The format is a contract — people paste
 * these into chats and tickets, and an assistant cites sources with them — so it
 * is built here and nowhere else: Copy link and a search hit both call it.
 *
 * **Relative, with no workspace.** A token is scoped to one workspace, so the
 * session already says which one the link is read in; the path is the channel and
 * the message. A reply links through its root, because it lives in its thread
 * (`?thread=` opens the panel, `?message=` is what to land on).
 */

import type { Message } from '../../lib/api/messaging'

/** How long "Link copied" (or its failure) stays beside the menu button. */
export const COPY_NOTICE_MS = 2000

type Linkable = Pick<Message, 'id' | 'channelId' | 'threadRootId'>

/** `/c/<channel>?message=<id>`, or `/c/<channel>?thread=<root>&message=<id>` for a reply. */
export function messageLink(message: Linkable): string {
  const channel = `/c/${message.channelId}`
  return message.threadRootId === null
    ? `${channel}?message=${message.id}`
    : `${channel}?thread=${message.threadRootId}&message=${message.id}`
}

/** The link with this origin in front — what goes on the clipboard. */
export function absoluteMessageLink(
  message: Linkable,
  origin: string = window.location.origin,
): string {
  return `${origin}${messageLink(message)}`
}
