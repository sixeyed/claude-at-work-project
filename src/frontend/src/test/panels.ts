/**
 * What the panel tests need of the page's layout memory (gh-41): a tab that "opens now" with a
 * stored layout, storage that refuses, and a look at what was stored.
 *
 * The store reads `localStorage` once, when its module loads, so a test that wants a stored
 * layout writes it and then sets the store to what a fresh load would have read. `setup.ts`
 * clears `localStorage` after every test.
 */

import { onTestFinished, vi } from 'vitest'

import type { StoredLayout } from '../lib/layout/panels'
import { readLayout } from '../lib/layout/panels'
import { useLayoutStore } from '../stores/layout'

const KEY = 'collabhub.layout'

/**
 * This tab opens now: write `stored` (an object, or a raw string for junk) and set the store to
 * what loading it would read. With nothing stored the key is left absent. A drag in progress and
 * the right-column flag start clear, as in a new tab.
 */
export function openTab(stored?: Partial<StoredLayout> | string): void {
  if (stored !== undefined) {
    const raw = typeof stored === 'string' ? stored : JSON.stringify(stored)
    try {
      window.localStorage.setItem(KEY, raw)
    } catch {
      // Storage refused: the tab opens with whatever it can read, as a real one would.
    }
  }
  useLayoutStore.setState({ ...readLayout(), rightColumn: false, live: null })
}

/** Make storage refuse reads, writes or both, as a private window or a sandboxed frame does. */
export function refuseStorage({ read = true, write = true } = {}): void {
  const denied = () => {
    throw new DOMException('denied', 'SecurityError')
  }
  if (read) {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied)
    onTestFinished(() => spy.mockRestore())
  }
  if (write) {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied)
    onTestFinished(() => spy.mockRestore())
  }
}

/** What the page has stored under the layout key, parsed; `null` when nothing is. */
export function storedLayout(): StoredLayout | null {
  const raw = window.localStorage.getItem(KEY)
  return raw === null ? null : (JSON.parse(raw) as StoredLayout)
}
