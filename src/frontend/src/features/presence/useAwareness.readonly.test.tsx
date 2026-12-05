/**
 * Presence for a read-only viewer (gh-50 Req 7, 8; plan decisions 5, 24a): the viewer's cursor
 * and selection are never sent — not on joining, not on a move, not as the answer to a
 * `peer_joined` — and it still hears everyone else.
 *
 * `useAwareness` is read through a probe under `ReadOnlyContext`, `false` first, which sends,
 * then `true`. Real time: the first send is immediate, and no heartbeat or throttle window needs
 * to run for what is asserted (a heartbeat is 15 s away, so none can land in these tests).
 */

import { act } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ReadOnlyContext } from '../../lib/auth/readOnly'
import { renderWithProviders } from '../../test/render'
import { asSocket, FakeSocket } from '../../test/socket'
import { PresenceStore } from './presenceStore'
import { useAwareness } from './useAwareness'

const DOC_ID = '0199a000-0000-7000-8000-0000000000d1'

let api: ReturnType<typeof useAwareness>

function Probe({ socket, store }: { socket: FakeSocket; store: PresenceStore }) {
  api = useAwareness(asSocket(socket), DOC_ID, true, store)
  return null
}

function mount(readOnly: boolean) {
  const socket = new FakeSocket('token')
  const store = new PresenceStore()
  const view = renderWithProviders(
    <ReadOnlyContext.Provider value={readOnly}>
      <Probe socket={socket} store={store} />
    </ReadOnlyContext.Provider>,
  )
  const sent = () => socket.emitted.filter((e) => e.event === 'awareness_update')
  return { ...view, socket, store, sent }
}

describe('useAwareness for a read-only viewer', () => {
  it('sends on joining, on a move and on a selection for someone who may', () => {
    const { sent } = mount(false)
    expect(sent()).toHaveLength(1) // the first send, as the join is acknowledged

    act(() => api.moveCursor({ x: 5, y: 6 }))
    act(() => api.select(['shape-one']))

    expect(sent().length).toBeGreaterThanOrEqual(3)
  })

  it('sends nothing, and still stores what a peer says and who joined', () => {
    const { socket, store, sent } = mount(true)

    act(() => api.moveCursor({ x: 5, y: 6 }))
    act(() => api.moveCursor(null))
    act(() => api.select(['shape-one']))
    act(() => socket.serverEmit('peer_joined', { userId: 'user-grace', connectionId: 'g1' }))
    act(() =>
      socket.serverEmit('awareness_update', {
        userId: 'user-grace',
        connectionId: 'g1',
        cursor: { x: 1, y: 2 },
        selection: ['shape-one'],
      }),
    )

    // It hears: Grace is in the store with her cursor…
    expect(store.getSnapshot()).toHaveLength(1)
    expect(store.getSnapshot()[0]).toMatchObject({ userId: 'user-grace', cursor: { x: 1, y: 2 } })
    // …and says nothing — not even the answer a `peer_joined` asks for.
    expect(sent()).toHaveLength(0)
  })
})
