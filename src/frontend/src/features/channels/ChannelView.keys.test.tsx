/**
 * PageUp and PageDown in the channel composer scroll the message list (gh-41 Req 10; plan
 * decisions 20–22) — through the real channel view, so the list and the composer share the
 * reference the plan gives them.
 *
 * Every element has the layout (client 400, height 2000) from before the render, and each
 * test sets the list to 1000 **after** its rows have shown, because a fresh list pins itself to
 * the bottom as it loads: PageDown from 1000 is 1350, PageUp 650. The list is found as the
 * parent of its rows, so a test fails for the missing behaviour and not a missing role.
 */

import { fireEvent, screen } from '@testing-library/react'
import { Link } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { snapshot } from '../../lib/auth/session'
import { useChatStore } from '../../stores/chat'
import { auth, messaging } from '../../test/api'
import {
  aChannel,
  aMessage,
  aMessagePage,
  aWorkspaceMember,
  WORKSPACE_ID,
} from '../../test/factories'
import { layoutEveryElement } from '../../test/layout'
import { renderWithProviders } from '../../test/render'
import { FakeSocket } from '../../test/socket'
import { MentionDirectoryContext } from '../mentions/MentionContext'
import { ChannelView } from './ChannelView'

vi.mock('../../lib/auth/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/auth/session')>()),
  snapshot: vi.fn(() => ({ status: 'loading' })),
}))

const ADA = '0199a000-0000-7000-8000-00000000a001'
const GRACE = '0199a000-0000-7000-8000-00000000a002'
const GENERAL = 'channel-general'
const RANDOM = 'channel-random'

beforeEach(() => {
  vi.mocked(snapshot).mockReturnValue({ status: 'loading' })
})

const inGeneral = aMessage({ channelId: GENERAL, authorId: GRACE, body: 'general news' })
const inRandom = aMessage({ channelId: RANDOM, authorId: GRACE, body: 'random news' })

const people = [
  { id: ADA, name: 'Ada Lovelace' },
  { id: GRACE, name: 'Grace Hopper' },
]
const directory = { people, nameOf: (id: string) => people.find((p) => p.id === id)?.name }

async function renderChannel() {
  layoutEveryElement({ clientHeight: 400, scrollHeight: 2000, scrollTop: 0 })
  const channels = {
    [GENERAL]: aChannel({ id: GENERAL, name: 'general' }),
    [RANDOM]: aChannel({ id: RANDOM, name: 'random' }),
  }
  messaging.get('/api/v1/channels', { items: Object.values(channels), nextCursor: null })
  messaging.get('/api/v1/channels/{channel_id}', ({ params }) => ({
    ...channels[params.channel_id as keyof typeof channels],
  }))
  messaging.get('/api/v1/channels/{channel_id}/messages', ({ params }) =>
    aMessagePage(params.channel_id === GENERAL ? [inGeneral] : [inRandom]),
  )
  messaging.get('/api/v1/channels/{channel_id}/members', { items: [], nextCursor: null })
  auth.members([
    aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
    aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
  ])
  // The composers are disabled until the socket is up; setup.ts resets the store after each test.
  useChatStore.getState().setConnectionStatus('connected')
  const socket = new FakeSocket('token')
  socket.connected = true
  const view = renderWithProviders(
    <MentionDirectoryContext.Provider value={directory}>
      <Link to={`/c/${RANDOM}`}>Open random</Link>
      <ChannelView accessToken="token" workspaceId={WORKSPACE_ID} userId={ADA} />
    </MentionDirectoryContext.Provider>,
    { route: `/c/${GENERAL}`, path: '/c/:channelId', socket },
  )
  await screen.findByText('general news')
  return view
}

/** The history's scroller — the parent of its rows — set to 1000 now the rows are in. */
function listAt1000() {
  const list = screen.getAllByRole('article')[0].parentElement as HTMLElement
  list.scrollTop = 1000
  return list
}

const composer = (name = 'Message #general') => screen.getByRole('textbox', { name })
const key = (target: Element, name: string) => fireEvent.keyDown(target, { key: name })

describe('ChannelView — page keys from the composer', () => {
  it('PageUp and PageDown in the composer scroll the messages', async () => {
    await renderChannel()
    const list = listAt1000()
    composer().focus()

    const upTaken = key(composer(), 'PageUp')
    expect(list.scrollTop).toBe(650)
    // The key is the list's, so the browser's own caret move is prevented.
    expect(upTaken).toBe(false)

    const downTaken = key(composer(), 'PageDown')
    expect(list.scrollTop).toBe(1000)
    expect(downTaken).toBe(false)
  })

  it('Home and End in the composer stay in the text', async () => {
    await renderChannel()
    const list = listAt1000()
    composer().focus()

    expect(key(composer(), 'Home')).toBe(true)
    expect(key(composer(), 'End')).toBe(true)
    expect(list.scrollTop).toBe(1000)

    // The positive half: the same composer does page with PageUp.
    key(composer(), 'PageUp')
    expect(list.scrollTop).toBe(650)
  })

  it('with the picker open its keys win; closed, the list pages', async () => {
    const { user } = await renderChannel()
    const list = listAt1000()
    await user.type(composer(), '@gr')
    expect(await screen.findByRole('option', { name: 'Grace Hopper' })).toBeInTheDocument()

    key(composer(), 'PageDown')

    expect(list.scrollTop).toBe(1000)
    expect(screen.getByRole('listbox', { name: 'People to mention' })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox', { name: 'People to mention' })).not.toBeInTheDocument()

    key(composer(), 'PageDown')
    expect(list.scrollTop).toBe(1350)
  })

  it('after switching channel the composer pages the new list', async () => {
    const { user } = await renderChannel()
    await user.click(screen.getByRole('link', { name: 'Open random' }))
    await screen.findByText('random news')
    const list = listAt1000()

    const input = composer('Message #random')
    input.focus()
    key(input, 'PageUp')

    // The new channel's list, not the one the first composer was wired to.
    expect(list.scrollTop).toBe(650)
    expect(screen.queryByText('general news')).not.toBeInTheDocument()
  })
})
