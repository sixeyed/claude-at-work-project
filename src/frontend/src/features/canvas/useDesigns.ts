/**
 * Server state for designs, owned by TanStack Query (register D24).
 *
 * **The workspace id is part of every key**, second after the resource, as
 * `channelKeys` do: a token is scoped to one workspace, so a cached design list or
 * design belongs to that workspace and no other, and a switch simply reads another
 * entry.
 *
 * Both queries keep the defaults — `staleTime` 0 and `refetchOnWindowFocus`.
 * TanStack listens for `visibilitychange` on `window` and refetches a stale query
 * on it and on mount, which is the whole refresh story: a design list reopened or a
 * tab returned to shows what others did meanwhile. Nothing is pushed.
 */

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import {
  createDesign,
  getDesign,
  listDesigns,
  renameDesign,
  type Design,
} from '../../lib/api/canvas'

export const designKeys = {
  list: (workspaceId: string | null) => ['designs', workspaceId] as const,
  detail: (workspaceId: string | null, documentId: string | undefined) =>
    ['design', workspaceId, documentId] as const,
}

/** The workspace's designs, a page at a time, in the order the server serves them. */
export function useDesignList(accessToken: string, workspaceId: string | null) {
  return useInfiniteQuery({
    queryKey: designKeys.list(workspaceId),
    queryFn: ({ pageParam }) => listDesigns(accessToken, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: Boolean(workspaceId),
  })
}

export function useDesign(
  accessToken: string,
  workspaceId: string | null,
  documentId: string | undefined,
  enabled = true,
) {
  return useQuery({
    queryKey: designKeys.detail(workspaceId, documentId),
    queryFn: () => getDesign(accessToken, documentId as string),
    enabled: enabled && Boolean(workspaceId) && Boolean(documentId),
  })
}

/**
 * Make a design. The 201 seeds the detail cache, so the page it opens has its
 * title at once; the list is invalidated so the new design is first when it is
 * next shown. Cache writes sit in the options, not in a `mutate` callback.
 */
export function useCreateDesign(accessToken: string, workspaceId: string | null) {
  const queryClient = useQueryClient()

  return useMutation<Design, Error, void>({
    mutationFn: () => createDesign(accessToken),
    onSuccess: async (design) => {
      queryClient.setQueryData(designKeys.detail(workspaceId, design.id), design)
      await queryClient.invalidateQueries({ queryKey: designKeys.list(workspaceId) })
    },
  })
}

export interface RenameVariables {
  workspaceId: string | null
  documentId: string
  name: string
}

/**
 * Rename a design. The server's answer is the title: it is written to that
 * design's detail entry, and the list is invalidated because the rename moved it
 * to the top.
 *
 * **The cache writes are in the `useMutation` options, not in `mutate(…,
 * { onSuccess })`.** A per-call callback is dropped once the observer has no
 * listeners (`query-core`'s `mutationObserver.js`), and a rename still in flight
 * when its page is left must land on its own design — which the variables, not the
 * component's props, name.
 */
export function useRenameDesign(accessToken: string) {
  const queryClient = useQueryClient()

  return useMutation<Design, Error, RenameVariables>({
    mutationFn: ({ documentId, name }) => renameDesign(accessToken, documentId, name),
    onSuccess: async (design, { workspaceId, documentId }) => {
      queryClient.setQueryData(designKeys.detail(workspaceId, documentId), design)
      await queryClient.invalidateQueries({ queryKey: designKeys.list(workspaceId) })
    },
  })
}
