/**
 * The shapes in a doc, as React state that follows it (D24: the `Y.Doc` is the only copy).
 *
 * `useSyncExternalStore` over the doc's `update` event. It needs a **cached snapshot**: the
 * store is read on every render and must return the same array until the doc changes, or
 * React sees a new value each time and re-renders forever. The cache is rebuilt in the
 * subscription's callback, so a read between updates costs nothing.
 */

import { useCallback, useMemo, useSyncExternalStore } from 'react'
import type * as Y from 'yjs'

import { readShapes, type Shape } from './shapes'

export function useShapes(doc: Y.Doc): readonly Shape[] {
  const store = useMemo(() => {
    let snapshot = readShapes(doc)
    return {
      read: () => snapshot,
      refresh: () => {
        snapshot = readShapes(doc)
      },
    }
  }, [doc])

  const subscribe = useCallback(
    (notify: () => void) => {
      const onUpdate = () => {
        store.refresh()
        notify()
      }
      // A change made between the render and this subscription would otherwise be missed.
      store.refresh()
      doc.on('update', onUpdate)
      return () => doc.off('update', onUpdate)
    },
    [doc, store],
  )

  return useSyncExternalStore(subscribe, store.read)
}
