/**
 * `mark_read` for a read-only viewer (gh-50 Req 11, 12; plan decision 26): `request()` emits
 * nothing, and writes nothing locally — the cached marker and the unread count stay what the
 * server said. A viewer's marker is the loader's, and never moves.
 *
 * The hook is read through a probe component under `ReadOnlyContext`: `false` first, which
 * emits and writes, then `true`, which does neither. The session is the real one, still
 * `loading`, which counts as the live workspace.
 */

import { act } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { ChannelPage } from '../../lib/api/messaging'
import { ReadOnlyContext } from '../../lib/auth/readOnly'
import { aChannel, messageIdAt } from '../../test/factories'
import { createTestQueryClient, renderWithProviders } from '../../test/render'
import { asSocket, FakeSocket } from '../../test/socket'
import { channelKeys } from './useChannels'
import { useMarkRead } from './useMarkRead'

const WS = 'workspace-1'
const CHANNEL = 'channel-a'

let request: (messageId: string) => void = () => undefined

function Probe({ socket }: { socket: FakeSocket }) {
  request = useMarkRead(asSocket(socket), WS, CHANNEL).request
  return null
}

function mount(readOnly: boolean) {
  const socket = new FakeSocket('token')
  socket.connected = true
  socket.onEmit('mark_read', () => ({ ok: true }))
  const queryClient = createTestQueryClient()
  queryClient.setQueryData<ChannelPage>(channelKeys.list(WS), {
    items: [aChannel({ id: CHANNEL, unreadCount: 3, lastReadId: messageIdAt(1) })],
    nextCursor: null,
  })
  const view = renderWithProviders(
    <ReadOnlyContext.Provider value={readOnly}>
      <Probe socket={socket} />
    </ReadOnlyContext.Provider>,
    { queryClient },
  )
  const cached = () =>
    queryClient.getQueryData<ChannelPage>(channelKeys.list(WS))?.items.find((c) => c.id === CHANNEL)
  const marks = () => socket.emitted.filter((e) => e.event === 'mark_read')
  return { ...view, socket, cached, marks }
}

describe('useMarkRead for a read-only viewer', () => {
  it('emits and writes for someone who may', () => {
    const { cached, marks } = mount(false)

    act(() => request(messageIdAt(5)))

    expect(marks().map((e) => e.args[0])).toEqual([{ channelId: CHANNEL, messageId: messageIdAt(5) }])
    expect(cached()?.lastReadId).toBe(messageIdAt(5))
    expect(cached()?.unreadCount).toBe(0)
  })

  it('emits nothing and leaves the marker and the count as the server said', () => {
    const { cached, marks } = mount(true)

    act(() => request(messageIdAt(5)))
    act(() => request(messageIdAt(6)))

    expect(marks()).toHaveLength(0)
    expect(cached()?.lastReadId).toBe(messageIdAt(1))
    expect(cached()?.unreadCount).toBe(3)
  })
})
