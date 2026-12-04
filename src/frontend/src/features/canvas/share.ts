/**
 * The Share dialog's rules, apart from the dialog (gh-40 Req 2–5; plan decisions 17–20).
 *
 * Pure where it can be: `shareTargets` is a function over the channel list the sidebar already
 * loads, so what the dialog offers is proven without rendering it.
 */

import type { Socket } from 'socket.io-client'

import type { Channel, Message } from '../../lib/api/messaging'
import { channelTitle, sortedDms } from '../channels/directMessages'
import { emitSend } from '../channels/useMessages'
import { absoluteDesignLink } from './designLink'

/** How long "Shared to #general" stays beside the buttons. */
export const SHARE_NOTICE_MS = 5000

/**
 * Where a design can be sent: the channels and DMs the caller is in, narrowed by `filter`.
 *
 * `GET /channels` also returns every public channel the caller never joined, so `myRole` is what
 * says who is a member (decision 17). Channels come in the server's order, then DMs by the
 * partner's name — the sidebar's order. The filter is a case-insensitive substring of the shown
 * title (decision 18). The chosen channel stays listed whatever the filter says, so Send never
 * posts somewhere the person cannot see; a chosen id that is not a membership lists nothing extra
 * (decision 19).
 */
export function shareTargets(
  channels: Channel[],
  filter: string,
  chosenId: string | null,
  nameFor: (userId: string) => string,
): Channel[] {
  const mine = channels.filter((channel) => channel.myRole !== null)
  const ordered = [...mine.filter((channel) => channel.kind !== 'dm'), ...sortedDms(mine, nameFor)]
  const wanted = filter.trim().toLowerCase()
  return ordered.filter(
    (channel) =>
      channel.id === chosenId || channelTitle(channel, nameFor).toLowerCase().includes(wanted),
  )
}

/** What the message box starts with: the design's name, a space, its absolute link (Req 3). */
export function shareText(name: string, documentId: string, origin?: string): string {
  return `${name} ${absoluteDesignLink(documentId, origin)}`
}

/**
 * Send the message over the live socket, as the composer does (`emitSend`), resolving with the
 * stored message.
 *
 * `emitSend` says "Not connected" only for no socket at all; a socket that exists but is down
 * buffers the emit and posts it on reconnect, after the five-second error has invited a retry —
 * so one design would be shared twice. Checked here first, nothing is emitted (decision 20).
 */
export function shareSend(
  socket: Socket | null,
  payload: { channelId: string; body: string },
): Promise<Message> {
  if (!socket?.connected) return Promise.reject(new Error('Not connected. Try again in a moment.'))
  return emitSend(socket, payload)
}
