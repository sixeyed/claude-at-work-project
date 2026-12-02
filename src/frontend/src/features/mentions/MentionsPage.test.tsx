/**
 * The Mentions list at `/mentions` (gh-29 Req 7, 8): newest first as the server sends it,
 * each entry a link to the message that also posts the click's "seen", older ones by a
 * **Load older** button. Messaging and Auth are stubbed at the network edge.
 */

import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { auth, messaging, requests } from '../../test/api'
import {
  aChannel,
  aMention,
  aMentionPage,
  aWorkspaceMember,
  WORKSPACE_ID,
} from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { MentionDirectoryContext } from './MentionContext'
import { MentionsPage } from './MentionsPage'

const GENERAL = '0199a000-0000-7000-8000-0000000000c1'
const GRACE = '0199a000-0000-7000-8000-00000000a002'
const LIST = '/api/v1/mentions' as const
const SEEN = '/api/v1/mentions/{message_id}/seen' as const

const people = [{ id: GRACE, name: 'Grace Hopper' }]
const directory = { people, nameOf: (id: string) => people.find((p) => p.id === id)?.name }

const newer = aMention({
  messageId: '0199a000-0000-7000-8000-0000000000b2',
  channelId: GENERAL,
  authorId: GRACE,
  body: 'can you look?',
  createdAt: '2026-09-15T10:00:00Z',
  isNew: true,
})
const older = aMention({
  messageId: '0199a000-0000-7000-8000-0000000000b1',
  channelId: GENERAL,
  authorId: GRACE,
  body: 'an older one',
  createdAt: '2026-09-14T10:00:00Z',
  isNew: false,
})

function renderPage() {
  messaging.get('/api/v1/channels', {
    items: [aChannel({ id: GENERAL, name: 'general' })],
    nextCursor: null,
  })
  auth.members([aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' })])
  return renderWithProviders(
    <MentionDirectoryContext.Provider value={directory}>
      <MentionsPage accessToken="token" workspaceId={WORKSPACE_ID} />
    </MentionDirectoryContext.Provider>,
    { route: '/mentions', path: '/mentions' },
  )
}

const entries = () => screen.findAllByRole('link')
const listGets = () => requests().filter((r) => r.method === 'GET' && r.url.pathname === LIST)
const seenPosts = () => requests().filter((r) => r.method === 'POST' && r.url.pathname.endsWith('/seen'))

describe('MentionsPage', () => {
  it('lists newest first with channel, author, time, text and New', async () => {
    messaging.get(LIST, aMentionPage([newer, older]))

    renderPage()

    const [first, second] = await entries()
    expect(first).toHaveTextContent('can you look?')
    expect(second).toHaveTextContent('an older one')
    await within(first).findByText(/general/)
    await within(first).findByText('Grace Hopper')
    expect(first.querySelector('time')).toHaveAttribute('dateTime', newer.createdAt)
    // The marker is the new one's alone, and the seen one stays listed without it.
    expect(within(first).getByText('New')).toBeInTheDocument()
    expect(within(second).queryByText('New')).not.toBeInTheDocument()
  })

  it('a new mention’s marker is lime (gh-31 Req 6)', async () => {
    messaging.get(LIST, aMentionPage([newer, older]))

    renderPage()

    const [first] = await entries()
    expect(within(first).getByText('New')).toHaveClass('bg-you')
    expect(within(first).getByText('New')).not.toHaveClass('bg-accent')
  })

  it('says when nobody has mentioned you', async () => {
    messaging.get(LIST, aMentionPage([]))

    renderPage()

    expect(await screen.findByText('Nobody has mentioned you yet.')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('Load older fetches the cursor, and goes when there is no more', async () => {
    messaging.get(LIST, ({ request }) =>
      new URL(request.url).searchParams.get('cursor') === 'cursor-1'
        ? aMentionPage([older])
        : aMentionPage([newer], 'cursor-1'),
    )
    const { user } = renderPage()
    await entries()
    expect(screen.queryByText('an older one')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Load older' }))

    expect(await screen.findByText('an older one')).toBeInTheDocument()
    expect(listGets().map((r) => r.url.searchParams.get('cursor'))).toEqual([null, 'cursor-1'])
    expect(screen.getByText('can you look?')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load older' })).not.toBeInTheDocument()
  })

  it('clicking posts seen and goes to the message link', async () => {
    messaging.get(LIST, aMentionPage([newer]))
    messaging.noContent('post', SEEN)
    const { user, location } = renderPage()

    await user.click((await entries())[0])

    await vi.waitFor(() => expect(location().pathname).toBe(`/c/${GENERAL}`))
    expect(location().search).toBe(`?message=${newer.messageId}`)
    expect(seenPosts().map((r) => r.url.pathname)).toEqual([
      `/api/v1/mentions/${newer.messageId}/seen`,
    ])
  })

  it('a reply links through its thread', async () => {
    const reply = aMention({
      messageId: '0199a000-0000-7000-8000-0000000000b3',
      channelId: GENERAL,
      threadRootId: '0199a000-0000-7000-8000-0000000000b0',
      authorId: GRACE,
      body: 'in a thread',
    })
    messaging.get(LIST, aMentionPage([reply]))
    messaging.noContent('post', SEEN)
    const { user, location } = renderPage()

    await user.click((await entries())[0])

    await vi.waitFor(() => expect(location().pathname).toBe(`/c/${GENERAL}`))
    expect(location().search).toBe(`?thread=${reply.threadRootId}&message=${reply.messageId}`)
  })

  it('still goes to the message when the mention is gone by the time it is clicked', async () => {
    // An edit or a delete removed the row after the list loaded: the post is a 404.
    messaging.get(LIST, aMentionPage([newer]))
    messaging.problem('post', SEEN, 404, { title: 'Not found', detail: 'No such mention.' })
    const { user, location } = renderPage()

    await user.click((await entries())[0])

    await vi.waitFor(() => expect(location().pathname).toBe(`/c/${GENERAL}`))
    expect(seenPosts()).toHaveLength(1)
  })
})
