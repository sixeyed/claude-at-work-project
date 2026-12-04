/**
 * Links in message text on the paths a message reaches the screen by (gh-40 Req 7, 9, *Paths*):
 * a live message, an edit that adds a URL, a thread reply, and a link to another message.
 *
 * The real tree: the signed-in shell `ChatLayout.attachments.test.tsx` builds, with
 * `ChannelView` at `/c/:channelId` inside it. The shell owns the one live socket, so events
 * come from `latestSocket()` once it is connected and has joined. Messaging and Auth are
 * stubbed at the network edge. Real time, with `fireEvent`-free `userEvent` only where a
 * click must go through the router.
 */

import { act, screen, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Profile, TokenPair, Workspace } from '../../lib/auth/api'
import * as session from '../../lib/auth/session'
import { useSession } from '../../lib/auth/useSession'
import { auth, messaging } from '../../test/api'
import {
  aChannel,
  aMessage,
  aMessagePage,
  aThreadPage,
  aWorkspaceMember,
  messageIdAt,
} from '../../test/factories'
import { stubScrollIntoView } from '../../test/layout'
import { renderWithProviders } from '../../test/render'
import { latestSocket } from '../../test/socket'
import { ChannelView } from './ChannelView'
import { ChatLayout } from './ChatLayout'

const HOME = '0199a000-0000-7000-8000-0000000000a1'
const ADA = 'user-ada'
const GRACE = 'user-grace'
const GENERAL = 'channel-general'
const OTHER = 'channel-other'
const HISTORY = '/api/v1/channels/{channel_id}/messages' as const
const THREAD = '/api/v1/messages/{message_id}/thread' as const

const PROFILE: Profile = {
  id: ADA,
  email: 'ada@collabhub.example',
  displayName: 'Ada Lovelace',
  avatarAsset: null,
}
const WORKSPACES: Workspace[] = [{ id: HOME, name: 'Home', role: 'owner' }]

function tokenFor(workspaceId: string): string {
  const payload = btoa(JSON.stringify({ wsp: workspaceId }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return `header.${payload}.signature`
}
const pair = (workspaceId: string): TokenPair => ({
  accessToken: tokenFor(workspaceId),
  tokenType: 'Bearer',
  expiresIn: 900,
})

function SignedInShell() {
  const state = useSession()
  if (state.status !== 'signedIn') return null
  return (
    <ChatLayout current={state.session}>
      <Routes>
        <Route
          path="/c/:channelId"
          element={
            <ChannelView
              accessToken={state.session.accessToken}
              workspaceId={state.session.activeWorkspaceId}
              userId={state.session.profile.id}
            />
          }
        />
        <Route path="*" element={null} />
      </Routes>
    </ChatLayout>
  )
}

function deferred() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

const root = aMessage({
  id: messageIdAt(10),
  channelId: GENERAL,
  authorId: GRACE,
  body: 'the root',
  replyCount: 1,
  lastReplyAt: '2026-09-15T10:00:00Z',
})

/** Both channels exist; `general`'s history is `history`; `other`'s is empty, or held. */
function serve(history: ReturnType<typeof aMessage>[], holdOther?: Promise<unknown>) {
  messaging.get('/api/v1/channels', {
    items: [aChannel({ id: GENERAL, name: 'general', myRole: 'member' })],
    nextCursor: null,
  })
  messaging.get('/api/v1/channels/{channel_id}', ({ params }) =>
    aChannel({ id: params.channel_id, name: params.channel_id.replace('channel-', ''), myRole: 'member' }),
  )
  messaging.get(HISTORY, async ({ params }) => {
    if (params.channel_id === OTHER) await holdOther
    return aMessagePage(params.channel_id === GENERAL ? [...history].reverse() : [])
  })
  messaging.get('/api/v1/channels/{channel_id}/members', { items: [], nextCursor: null })
  messaging.get(THREAD, aThreadPage(root, []))
  auth.members([aWorkspaceMember({ id: ADA }), aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' })])
}

async function openShell(route = `/c/${GENERAL}`) {
  const view = renderWithProviders(<SignedInShell />, { route })
  await vi.waitFor(() => expect(latestSocket()).toBeDefined())
  const socket = latestSocket()
  socket.onEmit('join_channel', () => ({ ok: true }))
  act(() => socket.serverConnect())
  return { ...view, socket }
}

beforeEach(async () => {
  stubScrollIntoView()
  auth.me(PROFILE)
  auth.workspaces(WORKSPACES)
  auth.preferences({})
  auth.refresh(pair(HOME))
  await session.restore()
})

describe('links in a channel', () => {
  it("a live message's URL is a link as soon as it shows", async () => {
    serve([aMessage({ id: messageIdAt(1), channelId: GENERAL, authorId: GRACE, body: 'first' })])
    const { socket } = await openShell()
    await screen.findByText('first')

    act(() =>
      socket.serverEmit(
        'message_received',
        aMessage({
          id: messageIdAt(2),
          channelId: GENERAL,
          authorId: GRACE,
          body: 'try https://example.com/live now',
        }),
      ),
    )

    await screen.findByText(/try/)
    expect(screen.getByRole('link', { name: 'https://example.com/live' })).toHaveAttribute(
      'href',
      'https://example.com/live',
    )
  })

  it('an edit that adds a URL makes it a link', async () => {
    const message = aMessage({ id: messageIdAt(1), channelId: GENERAL, authorId: GRACE, body: 'see the doc' })
    serve([message])
    const { socket } = await openShell()
    await screen.findByText('see the doc')
    // Before the edit there is nothing to link.
    expect(screen.queryByRole('link', { name: /example\.com/ })).not.toBeInTheDocument()

    act(() =>
      socket.serverEmit('message_edited', {
        ...message,
        body: 'see https://example.com/doc',
        editedAt: '2026-09-15T09:05:00Z',
        version: 1,
      }),
    )

    expect(await screen.findByRole('link', { name: 'https://example.com/doc' })).toBeInTheDocument()
    expect(screen.queryByText('see the doc')).not.toBeInTheDocument()
  })

  it("a thread reply's URL is a link", async () => {
    const reply = aMessage({
      id: messageIdAt(11),
      channelId: GENERAL,
      threadRootId: root.id,
      authorId: GRACE,
      body: 'in the thread https://example.com/reply',
    })
    serve([root])
    messaging.get(THREAD, aThreadPage(root, [reply]))

    await openShell(`/c/${GENERAL}?thread=${root.id}`)

    const panel = await screen.findByRole('complementary', { name: 'Thread' })
    expect(await within(panel).findByText(/in the thread/)).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'https://example.com/reply' })).toBeInTheDocument()
  })

  it('clicking a message link in a message opens that channel at that message', async () => {
    const target = messageIdAt(50)
    const url = `${window.location.origin}/c/${OTHER}?message=${target}`
    // The other channel's history is held, so its jump has not yet consumed `?message=`.
    const hold = deferred()
    serve([aMessage({ id: messageIdAt(1), channelId: GENERAL, authorId: GRACE, body: `look ${url}` })], hold.promise)
    const { user, location } = await openShell()

    const link = await screen.findByRole('link', { name: url })
    expect(link).toHaveAttribute('href', `/c/${OTHER}?message=${target}`)
    await user.click(link)

    // Reached by the router: the same page, now at the other channel, with its message.
    expect(location().pathname).toBe(`/c/${OTHER}`)
    expect(location().search).toBe(`?message=${target}`)
    hold.release()
  })
})
