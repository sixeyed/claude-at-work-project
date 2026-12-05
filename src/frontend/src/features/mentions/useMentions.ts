/**
 * Server state for mentions, owned by TanStack Query (register D24; gh-29).
 *
 * **The list is never kept** (`gcTime: 0`, decision 22): leaving the page drops it and a
 * return loads from the server, because a kept entry would paint a stale list first — one
 * that still shows a mention the reader has since lost access to. The count polls with the
 * channel list and refetches on a return to the tab (`useChannelListRefresh`). A live
 * `mentions_changed` invalidates all of it (`useChannelSocket`).
 *
 * "Seen" is only ever set by an action the server hears about: a click (`useMarkMentionSeen`),
 * opening a thread (`useMarkThreadSeen`), or a read marker (the server's own rule). Nothing
 * that merely renders a mention marks it.
 */

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'

import {
  listMentions,
  markMentionSeen,
  markThreadSeen,
  mentionCount,
  type Message,
} from '../../lib/api/messaging'
import { useReadOnly } from '../../lib/auth/readOnly'
import { channelKeys, CHANNEL_POLL_MS } from '../channels/useChannels'
import { mentionKeys } from './mentionKeys'
import { mentionsOf } from './mentionTokens'

export { mentionKeys }

export function useMentionList(accessToken: string, workspaceId: string | null) {
  return useInfiniteQuery({
    queryKey: mentionKeys.list(workspaceId),
    queryFn: ({ pageParam }) => listMentions(accessToken, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
  })
}

/**
 * The total of new mentions in every channel the reader can see — from the server, because
 * the sidebar's channel list is only its first page, so a sum of pills is not the total.
 */
export function useMentionCount(accessToken: string, workspaceId: string | null) {
  return useQuery({
    queryKey: mentionKeys.count(workspaceId),
    queryFn: () => mentionCount(accessToken),
    select: (data) => data.newCount,
    refetchInterval: CHANNEL_POLL_MS,
    // Off, because `useChannelListRefresh` answers a return to the tab for this too:
    // TanStack hears `visibilitychange` only, and leaving both on would start it twice.
    refetchOnWindowFocus: false,
  })
}

/** Follow a mention: the server marks it seen, and everything that shows it refetches. */
export function useMarkMentionSeen(accessToken: string, workspaceId: string | null) {
  const queryClient = useQueryClient()

  return useMutation<void, Error, string>({
    mutationFn: (messageId) => markMentionSeen(accessToken, messageId),
    // Settled, not only success: a 404 means an edit or delete removed the mention after
    // the list loaded, and the list is then what is stale.
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: mentionKeys.list(workspaceId) }),
        queryClient.invalidateQueries({ queryKey: mentionKeys.count(workspaceId) }),
        queryClient.invalidateQueries({ queryKey: channelKeys.list(workspaceId) }),
      ])
    },
  })
}

/**
 * Tell the server the reader has a thread open: on mount, and again whenever a loaded reply
 * that mentions them appears or changes while it stays open.
 *
 * A POST, never a GET with a side effect, so a refetch of the thread marks nothing. The
 * second send is the point: someone reading the thread live would otherwise keep a pill
 * for the reply in front of them. The token is read from a ref so a renewal does not post.
 */
export function useMarkThreadSeen(
  accessToken: string,
  workspaceId: string | null,
  rootId: string,
  replies: readonly Message[],
  userId: string,
): void {
  const queryClient = useQueryClient()
  const token = useRef(accessToken)
  token.current = accessToken

  const me = userId.toLowerCase()
  const mentioning = replies
    .filter((reply) => mentionsOf(reply.body).includes(me))
    .map((reply) => `${reply.id}:${reply.version}`)
    .join(',')

  // A viewer has no mentions to see, and the server refuses the write (D58).
  const readOnly = useReadOnly()

  useEffect(() => {
    if (readOnly) return
    void markThreadSeen(token.current, rootId)
      .then(() =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: mentionKeys.list(workspaceId) }),
          queryClient.invalidateQueries({ queryKey: mentionKeys.count(workspaceId) }),
          queryClient.invalidateQueries({ queryKey: channelKeys.list(workspaceId) }),
        ]),
      )
      // Nothing to show for a failed post: the pill stays, and the next open or poll retries.
      .catch(() => undefined)
  }, [queryClient, workspaceId, rootId, mentioning, readOnly])
}
