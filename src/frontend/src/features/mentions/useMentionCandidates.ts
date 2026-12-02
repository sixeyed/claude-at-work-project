/**
 * Who the picker may offer (gh-29 Req 1, decision 25).
 *
 * A public channel offers the workspace directory. A private channel or a DM offers its
 * members — the server decides eligibility anyway, so this only keeps the list honest —
 * named from the directory, with an id the directory cannot name dropped. The members are
 * fetched only once the picker is wanted, and only their first page, as `MemberPanel` reads
 * it; a member past it can still be mentioned by typing their name.
 */

import { useContext } from 'react'

import { useChannelMembers } from '../channels/useMembers'
import { MentionChannelContext, MentionDirectoryContext } from './MentionContext'
import type { Person } from './mentionTokens'

export function useMentionCandidates(enabled: boolean): Person[] {
  const directory = useContext(MentionDirectoryContext)
  const channel = useContext(MentionChannelContext)

  const everyone = channel === null || channel.kind === 'public'
  const members = useChannelMembers(
    channel?.accessToken ?? '',
    channel?.workspaceId ?? null,
    everyone ? undefined : channel.channelId,
    enabled,
  )

  if (everyone) return directory.people
  return (members.data ?? []).flatMap((member) => {
    const name = directory.nameOf(member.userId)
    return name === undefined ? [] : [{ id: member.userId, name }]
  })
}
