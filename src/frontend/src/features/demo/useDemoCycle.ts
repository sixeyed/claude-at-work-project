import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import * as api from '../../lib/auth/api'
import * as session from '../../lib/auth/session'
import { useSession } from '../../lib/auth/useSession'
import { nextCycle } from './cycle'

/** How often a viewer's browser asks which cycle the demo is on. */
const POLL_MS = 60_000

/**
 * Watches the demo's cycle while this browser holds a viewer session (D59), and starts again
 * when a reset has begun a new one.
 *
 * The config is a query, so TanStack owns the polling — in the background too, so a hidden tab
 * notices within a minute. The held cycle is client state in a ref (D24). On a different
 * non-null cycle it: takes a fresh *bare* viewer token (so it lands where a bare request lands,
 * not in whichever workspace the visitor had switched to), resets every query, goes to `/` and
 * raises `restarted` until `dismiss()`.
 *
 * The reset is not awaited before navigating: an awaited one would refetch the old route's
 * queries first — a design the reset deleted answers 404 — before leaving it.
 */
export function useDemoCycle(): { restarted: boolean; dismiss: () => void } {
  const state = useSession()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const held = useRef<string | null>(null)
  const [restarted, setRestarted] = useState(false)

  const config = useQuery({
    queryKey: ['auth', 'config'],
    queryFn: () => api.config(),
    enabled: state.status === 'signedIn' && state.session.readOnly,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: true,
  })

  const { data, dataUpdatedAt } = config
  useEffect(() => {
    if (data === undefined) return
    const next = nextCycle(held.current, data.cycleId)
    // Before anything is awaited, so a second read during the restart is not a second restart.
    held.current = next.held
    if (!next.restarted) return
    setRestarted(true)
    void (async () => {
      await session.restartViewer()
      void queryClient.resetQueries()
      navigate('/', { replace: true })
    })()
  }, [data, dataUpdatedAt, queryClient, navigate])

  const dismiss = useCallback(() => setRestarted(false), [])
  return { restarted, dismiss }
}
