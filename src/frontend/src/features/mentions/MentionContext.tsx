/**
 * What the mention picker and `<MessageText>` read without being passed it (gh-29).
 *
 * **Both have usable defaults**, so a component rendered outside the providers — a thread
 * panel or message row in a test, say — neither throws nor offers people: an empty directory
 * (every token reads `@unknown`) and no channel.
 */

import { createContext } from 'react'

import type { Person } from './mentionTokens'

export interface MentionDirectory {
  /** Everyone in the workspace, for a public channel's picker. */
  people: Person[]
  /** A person's current display name, or `undefined` for an id the directory lacks. */
  nameOf: (userId: string) => string | undefined
}

/** One source of names (doc 02 §3.2.4), provided once in `ChatLayout`, so a rename shows everywhere. */
export const MentionDirectoryContext = createContext<MentionDirectory>({
  people: [],
  nameOf: () => undefined,
})

export interface MentionChannel {
  accessToken: string
  workspaceId: string | null
  channelId: string
  kind: string
}

/** The open channel, provided by `ChannelView`: it decides whom a picker may offer. */
export const MentionChannelContext = createContext<MentionChannel | null>(null)
