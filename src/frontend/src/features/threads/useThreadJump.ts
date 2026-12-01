/**
 * The thread panel's side of a reply link (`?thread=<root>&message=<reply>`):
 * page the replies back — with no cap — until the reply is loaded, centre it,
 * and highlight it for two seconds.
 *
 * **It never touches the URL.** The channel's jump removes `?message=` when it
 * ends, and this jump may still be paging; so it **captures its target** when the
 * parameter appears (at mount, or on a change) and is not abandoned by the
 * parameter's removal. Neither jump can then race the other off the URL.
 *
 * Only while `?thread=` names *this* root: a `?message=` beside another thread is
 * that thread's.
 */

import { useEffect, useState, type RefObject } from 'react'
import { useSearchParams } from 'react-router-dom'

import type { Message } from '../../lib/api/messaging'
import { HIGHLIGHT_MS, THREAD_PARAM, linkTargets, nextReplyJumpStep } from '../channels/jump'

interface ThreadHistory {
  rootId: string
  /** The thread's replies, oldest first. */
  replies: readonly Message[]
  hasNextPage: boolean
  isFetching: boolean
  isError: boolean
  isSuccess: boolean
  /** Fetch the next older page — only when there is one and nothing is fetching now. */
  loadOlder: () => void
}

type Phase = 'idle' | 'seeking' | 'highlighting'

export function useThreadJump(
  { rootId, replies, hasNextPage, isFetching, isError, isSuccess, loadOlder }: ThreadHistory,
  scroller: RefObject<HTMLElement | null>,
): { highlightedId: string | null; missing: boolean } {
  const [params] = useSearchParams()
  const wanted = params.get(THREAD_PARAM) === rootId ? linkTargets(params).thread : null

  const [seen, setSeen] = useState(wanted)
  const [target, setTarget] = useState(wanted)
  const [phase, setPhase] = useState<Phase>(wanted === null ? 'idle' : 'seeking')
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)

  // React's "adjusting state when a prop changes": the target appears with the
  // parameter and outlives it.
  if (wanted !== seen) {
    setSeen(wanted)
    if (wanted !== null) {
      setTarget(wanted)
      setPhase('seeking')
      setHighlightedId(null)
      setMissing(false)
    }
  }

  useEffect(() => {
    if (phase !== 'seeking' || target === null) return
    // Nothing to decide on until the thread has either arrived or failed.
    if (!isSuccess && !isError) return

    const step = nextReplyJumpStep({
      target,
      rootId,
      replies,
      hasNextPage,
      fetching: isFetching,
      failed: isError,
    })

    switch (step) {
      case 'wait':
        return
      case 'fetch':
        loadOlder()
        return
      case 'found': {
        const row = Array.from(
          scroller.current?.querySelectorAll<HTMLElement>('[data-message-id]') ?? [],
        ).find((element) => element.dataset.messageId === target)
        row?.scrollIntoView({ block: 'center' })
        setHighlightedId(target)
        setPhase('highlighting')
        return
      }
      case 'missing':
        setMissing(true)
        setPhase('idle')
        return
      case 'failed':
        setPhase('idle')
        return
    }
  }, [phase, target, rootId, replies, hasNextPage, isFetching, isError, isSuccess, loadOlder, scroller])

  useEffect(() => {
    if (phase !== 'highlighting') return
    const timer = setTimeout(() => {
      setHighlightedId(null)
      setPhase('idle')
    }, HIGHLIGHT_MS)
    return () => clearTimeout(timer)
  }, [phase, highlightedId])

  return { highlightedId, missing }
}
