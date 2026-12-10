/**
 * A fake `ResizeObserver` for jsdom, which has none (gh-59).
 *
 * It never fires on its own — not on `observe` either — so a test decides when a
 * browser would have reported a size change: it changes the geometry (`giveLayout`)
 * and then calls `fireResize()`. `setup.ts` installs it before every file and
 * resets it after every test, so no observer outlives the test that made it.
 *
 * Entries carry `target`, `contentRect` and `borderBoxSize` read from the target's
 * `clientHeight`/`clientWidth`. Code under test must read the geometry it needs
 * from the element, not from an entry: a stub's 0 there is harmless.
 */

import { act } from '@testing-library/react'

class FakeResizeObserver {
  readonly targets = new Set<Element>()
  connected = true

  constructor(private readonly callback: ResizeObserverCallback) {
    observers.add(this)
  }

  observe(target: Element): void {
    this.targets.add(target)
  }

  unobserve(target: Element): void {
    this.targets.delete(target)
  }

  disconnect(): void {
    this.targets.clear()
    this.connected = false
    observers.delete(this)
  }

  fire(only?: Element[]): void {
    const targets = [...this.targets].filter((target) => !only || only.includes(target))
    if (targets.length === 0) return
    const entries = targets.map((target) => {
      const width = (target as HTMLElement).clientWidth ?? 0
      const height = (target as HTMLElement).clientHeight ?? 0
      return {
        target,
        contentRect: { width, height, top: 0, left: 0, right: width, bottom: height, x: 0, y: 0 },
        borderBoxSize: [{ inlineSize: width, blockSize: height }],
        contentBoxSize: [{ inlineSize: width, blockSize: height }],
        devicePixelContentBoxSize: [],
      } as unknown as ResizeObserverEntry
    })
    this.callback(entries, this as unknown as ResizeObserver)
  }
}

const observers = new Set<FakeResizeObserver>()

/** Puts the fake on globalThis.ResizeObserver (and window.ResizeObserver). Idempotent. */
export function installResizeObserver(): void {
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    writable: true,
    value: FakeResizeObserver,
  })
}

/** Every element observed by a connected observer, in observation order, without duplicates. */
export function resizeObserved(): Element[] {
  const seen = new Set<Element>()
  for (const observer of observers) for (const target of observer.targets) seen.add(target)
  return [...seen]
}

/**
 * Calls, inside act(), each connected observer's callback once with an entry
 * `{ target }` per target it observes — or only those in `targets`, when given.
 * Fires nothing for an observer with no matching target.
 */
export function fireResize(targets?: Element[]): void {
  act(() => {
    for (const observer of [...observers]) observer.fire(targets)
  })
}

/** Disconnects and forgets every observer; called after each test by setup.ts. */
export function resetResizeObservers(): void {
  for (const observer of [...observers]) observer.disconnect()
  observers.clear()
}
