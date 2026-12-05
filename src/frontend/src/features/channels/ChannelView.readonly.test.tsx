/**
 * The open channel for a read-only viewer (gh-50 Req 11, decision 20): no composer — its box,
 * its attach control, the thread's reply box — and so no `typing`, which the composer sends.
 *
 * Rendered under `ReadOnlyContext` as `false` and then `true`. Messaging is stubbed at the
 * network edge; the socket is the fake, and the connection is marked up so a composer that
 * *is* shown is enabled.
 */

import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { ReadOnlyContext } from '../../lib/auth/readOnly'
import { useChatStore } from '../../stores/chat'
import { auth, messaging } from '../../test/api'
import {
  aChannel,
  aMessage,
  aMessagePage,
  aThreadPage,
  aWorkspaceMember,
  WORKSPACE_ID,
} from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { FakeSocket } from '../../test/socket'
import { ChannelView } from './ChannelView'

const ADA = 'user-ada'
const GRACE = 'user-grace'
const GENERAL = 'channel-general'

const root = aMessage({
  channelId: GENERAL,
  authorId: GRACE,
  body: 'a message to read',
  replyCount: 1,
  lastReplyAt: '2026-09-15T10:00:00Z',
})
const reply = aMessage({
  channelId: GENERAL,
  threadRootId: root.id,
  authorId: GRACE,
  body: 'a reply to read',
})

beforeEach(() => {
  messaging.get('/api/v1/channels/{channel_id}', aChannel({ id: GENERAL, name: 'general' }))
  messaging.get('/api/v1/channels/{channel_id}/messages', aMessagePage([root]))
  messaging.get('/api/v1/channels/{channel_id}/members', { items: [], nextCursor: null })
  messaging.get('/api/v1/messages/{message_id}/thread', aThreadPage(root, [reply]))
  auth.members([aWorkspaceMember({ id: ADA }), aWorkspaceMember({ id: GRACE })])
  useChatStore.setState({ connectionStatus: 'connected' })
})

function view(readOnly: boolean) {
  return (
    <ReadOnlyContext.Provider value={readOnly}>
      <ChannelView accessToken="token" workspaceId={WORKSPACE_ID} userId={ADA} />
    </ReadOnlyContext.Provider>
  )
}

function connectedSocket() {
  const socket = new FakeSocket('token')
  socket.connected = true
  return socket
}

const typings = (socket: FakeSocket) => socket.emitted.filter((e) => e.event === 'typing')

describe('ChannelView for a read-only viewer', () => {
  it('has no composer: no box, no attach control, and nothing typed is announced', async () => {
    const writer = connectedSocket()
    const first = renderWithProviders(view(false), {
      route: `/c/${GENERAL}`,
      path: '/c/:channelId',
      socket: writer,
    })
    const box = await screen.findByRole('textbox', { name: 'Message #general' })
    expect(screen.queryAllByLabelText('Attach files').length).toBeGreaterThan(0)
    await first.user.type(box, 'h')
    // The positive: a composer that is there says it is typing.
    expect(typings(writer)).toHaveLength(1)
    first.unmount()

    const viewer = connectedSocket()
    renderWithProviders(view(true), {
      route: `/c/${GENERAL}`,
      path: '/c/:channelId',
      socket: viewer,
    })

    // The channel has loaded (its message is on screen), so the absence below is not a blank page.
    expect(await screen.findByText('a message to read')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Message #general' })).not.toBeInTheDocument()
    expect(screen.queryAllByLabelText('Attach files')).toHaveLength(0)
    expect(typings(viewer)).toHaveLength(0)
  })

  it('opens a thread to read, with no reply box', async () => {
    const route = `/c/${GENERAL}?thread=${root.id}`
    const first = renderWithProviders(view(false), {
      route,
      path: '/c/:channelId',
      socket: connectedSocket(),
    })
    expect(await screen.findByRole('textbox', { name: 'Reply' })).toBeInTheDocument()
    first.unmount()

    renderWithProviders(view(true), { route, path: '/c/:channelId', socket: connectedSocket() })

    // The thread's own reply is on screen: the panel opened, and holds no box.
    expect(await screen.findByText('a reply to read')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Reply' })).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Message #general' })).not.toBeInTheDocument()
  })
})
