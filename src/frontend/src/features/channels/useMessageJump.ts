/**
 * Opening a message link (`/c/:channelId?message=<id>`): load the history
 * *around* the message — however old it is — centre it, highlight it for two
 * seconds, and take the parameter off the URL.
 *
 * **Decide only while history is idle.** `nextJumpStep` answers `wait` whenever a
 * fetch is running, so the jump never looks at pages a refetch is about to
 * replace. A target that is not loaded asks the list for a window around it
 * (`openWindow`) instead of paging back from the present; a window that lacks it
 * means the message is gone, and the list goes back to the present
 * (`returnToPresent`) with a notice.
 *
 * **`jumping` is true in the first render the parameter is present.** On a fresh
 * mount that is the state initialiser; on a list that is already mounted it is
 * the render-time adjustment below (React's "adjusting state when a prop
 * changes"), so the render that commits already holds reads and auto-scroll off —
 * a flag set in an effect would be one committed render late.
 *
 * **Who removes the parameter.** The hook, with `replace`, at each end: found,
 * missing, a failed fetch — and only `?message=`: a reply link's `?thread=` stays
 * for the panel (the thread's own jump reads it, and never touches the URL). A
 * parameter that disappears while the jump is still seeking was removed by
 * navigation, and abandons it; a different id restarts it, so the latest target
 * wins. Leaving the channel unmounts the list, and the cleanups abandon whatever
 * was pending.
 */

import { useEffect, useState, type RefObject } from 'react'
import { useSearchParams } from 'react-router-dom'

import type { Message } from '../../lib/api/messaging'
import { HIGHLIGHT_MS, JUMP_PARAM, linkTargets, nextJumpStep } from './jump'

/** What the jump needs to know about the channel's history. */
export interface JumpHistory {
  messages: readonly Message[]
  /** The message the cached window is centred on; `null` for history from the present. */
  windowAnchor: string | null
  isFetching: boolean
  isError: boolean
  isSuccess: boolean
  /** Why history failed: a 404 means the message is not there. */
  failure: 'not-found' | 'other' | null
  /** Start loading the history around this message, replacing what is cached. */
  openWindow: (id: string) => void
  /** Drop any window and load the latest page again. */
  returnToPresent: () => void
}

export interface Jump {
  /** Seeking or highlighting: reads and auto-scroll are held off. */
  jumping: boolean
  highlightedId: string | null
  /** The message is not in the channel any more: show the notice. */
  missing: boolean
}

type Phase = 'idle' | 'seeking' | 'highlighting'

export function useMessageJump(
  history: JumpHistory,
  scroller: RefObject<HTMLElement | null>,
  onScrolled: () => void,
): Jump {
  const {
    messages,
    windowAnchor,
    isFetching,
    isError,
    isSuccess,
    failure,
    openWindow,
    returnToPresent,
  } = history
  const [params, setParams] = useSearchParams()
  // `?message=` is what the jump owns; what it aims at in the channel is the
  // message itself, or — for a reply link — the thread's root.
  const link = params.get(JUMP_PARAM)
  const aim = linkTargets(params).channel

  const [seenLink, setSeenLink] = useState(link)
  const [target, setTarget] = useState(aim)
  const [phase, setPhase] = useState<Phase>(link === null ? 'idle' : 'seeking')
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)

  if (link !== seenLink) {
    setSeenLink(link)
    if (link !== null) {
      setTarget(aim)
      setPhase('seeking')
      setHighlightedId(null)
      setMissing(false)
    } else if (phase === 'seeking') {
      setTarget(null)
      setPhase('idle')
    }
  }

  useEffect(() => {
    if (phase !== 'seeking' || target === null) return
    // Nothing to decide on until history has either arrived or failed.
    if (!isSuccess && !isError) return

    function removeParam() {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous)
          next.delete(JUMP_PARAM)
          return next
        },
        { replace: true },
      )
    }

    const step = nextJumpStep({ target, messages, windowAnchor, fetching: isFetching, failure })

    switch (step) {
      case 'wait':
        return
      case 'load-window':
        openWindow(target)
        return
      case 'found': {
        const row = Array.from(
          scroller.current?.querySelectorAll<HTMLElement>('[data-message-id]') ?? [],
        ).find((element) => element.dataset.messageId === target)
        row?.scrollIntoView({ block: 'center' })
        onScrolled()
        setHighlightedId(target)
        setPhase('highlighting')
        removeParam()
        return
      }
      case 'missing':
        returnToPresent()
        setMissing(true)
        setPhase('idle')
        removeParam()
        return
      case 'failed':
        setPhase('idle')
        removeParam()
        return
    }
  }, [
    phase,
    target,
    messages,
    windowAnchor,
    isFetching,
    isError,
    isSuccess,
    failure,
    openWindow,
    returnToPresent,
    scroller,
    onScrolled,
    setParams,
  ])

  // The highlight lasts two seconds. A new target moves the phase off
  // `highlighting`, and the cleanup stops the old timer with it.
  useEffect(() => {
    if (phase !== 'highlighting') return
    const timer = setTimeout(() => {
      setHighlightedId(null)
      setPhase('idle')
    }, HIGHLIGHT_MS)
    return () => clearTimeout(timer)
  }, [phase, highlightedId])

  return { jumping: phase !== 'idle', highlightedId, missing }
}
