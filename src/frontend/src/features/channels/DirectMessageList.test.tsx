/**
 * The sidebar's *Direct messages* section and its picker (issue 5, R1, R6, R7).
 *
 * The section reads the channel list and the workspace directory itself, shows the
 * `kind: 'dm'` rows named after the other person, and opens one DM from a **+**.
 * Messaging and Auth are stubbed at the network edge, so TanStack and
 * `openapi-fetch` run for real. Real time throughout, as `ChannelList.test.tsx`.
 *
 * Red: `Failed to resolve import "./DirectMessageList"`.
 */

import { act, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { Channel } from '../../lib/api/messaging'
import { auth, messaging, requests } from '../../test/api'
import { avatarTone } from '../../components/avatarTone'
import { aChannel, aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { useChatStore } from '../../stores/chat'
import { DirectMessageList } from './DirectMessageList'
import { channelKeys } from './useChannels'

const ADA = 'user-ada'
const GRACE = 'user-grace'
const ALAN = 'user-alan'
const BARBARA = 'user-barbara'
const OTHER_WORKSPACE = 'workspace-2'

const directory = () =>
  auth.members([
    aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
    aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
    aWorkspaceMember({ id: ALAN, displayName: 'Alan Turing' }),
    aWorkspaceMember({ id: BARBARA, displayName: 'Barbara Liskov' }),
  ])

const dmWith = (partner: string, overrides: Partial<Channel> = {}) =>
  aChannel({ kind: 'dm', name: `dm:${ADA}:${partner}`, dmPartnerId: partner, ...overrides })

function renderSection(workspaceId: string | null = WORKSPACE_ID) {
  return renderWithProviders(
    <DirectMessageList accessToken="token" workspaceId={workspaceId} userId={ADA} />,
  )
}

const region = () => screen.findByRole('region', { name: 'Direct messages' })

describe('DirectMessageList — mention counts (gh-29 Req 6)', () => {
  it('shows @N beside the unread pill', async () => {
    directory()
    messaging.get('/api/v1/channels', {
      items: [dmWith(GRACE, { unreadCount: 3, mentionCount: 2 })],
      nextCursor: null,
    })

    renderSection()

    const row = await screen.findByRole('link', { name: /Grace Hopper/ })
    expect(await within(row).findByLabelText('2 mentions')).toHaveTextContent('@2')
    expect(within(row).getByLabelText('3 unread messages')).toBeInTheDocument()
  })

  it('shows @N with no unread', async () => {
    directory()
    messaging.get('/api/v1/channels', {
      items: [dmWith(GRACE, { unreadCount: 0, mentionCount: 1 })],
      nextCursor: null,
    })

    renderSection()

    expect(await screen.findByLabelText('1 mention')).toBeInTheDocument()
    expect(screen.queryByLabelText(/unread message/)).not.toBeInTheDocument()
  })

  it('hides @N on the one being read, and only that one', async () => {
    directory()
    const reading = dmWith(GRACE, { mentionCount: 2 })
    const other = dmWith(ALAN, { mentionCount: 1 })
    useChatStore.setState({ readingChannelId: reading.id })
    messaging.get('/api/v1/channels', { items: [reading, other], nextCursor: null })

    renderSection()

    expect(await screen.findByLabelText('1 mention')).toBeInTheDocument()
    expect(screen.queryByLabelText('2 mentions')).not.toBeInTheDocument()
  })
})

describe('DirectMessageList — the rows', () => {
  it('lists only the direct messages of a mixed response, named after the partner, in name order', async () => {
    directory()
    messaging.get('/api/v1/channels', {
      items: [
        aChannel({ name: 'general' }),
        dmWith(GRACE),
        aChannel({ name: 'random' }),
        dmWith(ALAN),
      ],
      nextCursor: null,
    })

    renderSection()
    const section = await region()

    // Names arrive from the directory: wait for both, so the stub is not what is read.
    await within(section).findByRole('link', { name: 'Alan Turing' })
    const links = within(section).getAllByRole('link')
    // By accessible name: each row now starts with an aria-hidden avatar, whose initials
    // are in the link's textContent but not in its name (gh-34 Req 6).
    expect(links).toHaveLength(2)
    expect(links[0]).toHaveAccessibleName('Alan Turing')
    expect(links[1]).toHaveAccessibleName('Grace Hopper')
    expect(within(section).queryByText(/dm:/)).not.toBeInTheDocument()
    expect(screen.queryByText('general')).not.toBeInTheDocument()
  })

  it('links each row to its channel', async () => {
    directory()
    const dm = dmWith(GRACE)
    messaging.get('/api/v1/channels', { items: [dm], nextCursor: null })

    renderSection()

    expect(await screen.findByRole('link', { name: 'Grace Hopper' })).toHaveAttribute(
      'href',
      `/c/${dm.id}`,
    )
  })

  it('shows a count pill and a bold name for unread messages, and none for the one being read', async () => {
    directory()
    const reading = dmWith(GRACE, { unreadCount: 3 })
    const unread = dmWith(ALAN, { unreadCount: 2 })
    const quiet = dmWith(BARBARA)
    useChatStore.setState({ readingChannelId: reading.id })
    messaging.get('/api/v1/channels', { items: [reading, unread, quiet], nextCursor: null })

    renderSection()

    // The other DM's badge is the positive half: the list has rendered.
    const pill = await screen.findByLabelText('2 unread messages')
    expect(pill).toHaveTextContent('2')
    expect(screen.queryByLabelText('3 unread messages')).not.toBeInTheDocument()
    expect(screen.getAllByLabelText(/unread message/)).toHaveLength(1)
    const link = screen.getByRole('link', { name: /^Alan Turing/ })
    expect(within(link).getByText('Alan Turing')).toHaveClass('font-semibold')
    expect(
      within(screen.getByRole('link', { name: 'Barbara Liskov' })).getByText('Barbara Liskov'),
    ).not.toHaveClass('font-semibold')
  })
})

describe('DirectMessageList — in Pop (gh-31 Req 6, 8)', () => {
  it('has the same pills and open-row look as channels', async () => {
    directory()
    const open = dmWith(GRACE, { unreadCount: 2, mentionCount: 1 })
    messaging.get('/api/v1/channels', {
      items: [open, dmWith(ALAN)],
      nextCursor: null,
    })

    renderWithProviders(<DirectMessageList accessToken="token" workspaceId={WORKSPACE_ID} userId={ADA} />, {
      route: `/c/${open.id}`,
    })

    const current = await screen.findByRole('link', { name: /Grace Hopper/ })
    const other = await screen.findByRole('link', { name: 'Alan Turing' })
    expect(current).toHaveAttribute('aria-current', 'page')
    expect(current).toHaveClass('bg-surface-sunken', 'text-ink', 'shadow-pop-sm', 'min-h-10')
    expect(other).toHaveClass('text-muted-on-ink', 'min-h-10')
    expect(other).not.toHaveClass('shadow-pop-sm')
    // The pills: the reader's mentions are lime, unread paper — read on the open row's own pills.
    expect(await within(current).findByLabelText('1 mention')).toHaveClass('bg-you')
    expect(within(current).getByLabelText('2 unread messages')).toHaveClass('bg-surface-sunken')
  })

  it('each DM row starts with a 24px avatar of the other person, toned by their id', async () => {
    // Channel ids whose tone differs from the partner's, so a build that hashes the channel id
    // (or the row's name) instead of the person's id gets the wrong colour and fails.
    const idWithOtherToneThan = (partner: string) => {
      const found = ['dm-a', 'dm-b', 'dm-c', 'dm-d', 'dm-e', 'dm-f', 'dm-g', 'dm-h'].find(
        (candidate) => avatarTone(candidate) !== avatarTone(partner),
      )
      expect(found).toBeDefined()
      return found as string
    }
    directory()
    const withGrace = dmWith(GRACE, { id: idWithOtherToneThan(GRACE) })
    const withAlan = dmWith(ALAN, { id: idWithOtherToneThan(ALAN) })
    messaging.get('/api/v1/channels', { items: [withGrace, withAlan], nextCursor: null })

    renderSection()

    for (const [name, partner] of [
      ['Grace Hopper', GRACE],
      ['Alan Turing', ALAN],
    ]) {
      const link = await screen.findByRole('link', { name })
      const avatar = link.firstElementChild as HTMLElement
      expect(avatar).toHaveAttribute('aria-hidden', 'true')
      expect(avatar).toHaveClass('size-6', `bg-avatar-${avatarTone(partner)}`)
      expect(avatar).toHaveTextContent(name.split(' ').map((word) => word[0]).join(''))
    }
  })

  it('the new-DM picker is paper: focus-on-paper', async () => {
    directory()
    messaging.get('/api/v1/channels', { items: [], nextCursor: null })
    const { user } = renderSection()
    await region()

    await user.click(screen.getByRole('button', { name: 'New direct message' }))

    // The picker is a paper island inside the ink sidebar, so its rings stay violet.
    const picker = (await screen.findByRole('button', { name: 'Grace Hopper' })).closest('ul')
    expect(picker).toHaveClass('focus-on-paper')
  })

  it('has no gap between its rows', async () => {
    directory()
    messaging.get('/api/v1/channels', { items: [dmWith(GRACE), dmWith(ALAN)], nextCursor: null })
    renderSection()

    const section = await region()
    await within(section).findByRole('link', { name: 'Alan Turing' })

    // The rows' list: the one that holds the links.
    const list = within(section).getAllByRole('link')[0].closest('ul') as HTMLElement
    expect(list.className).not.toMatch(/(?:^|\s)gap-/)
  })

  it('New direct message is an icon button', async () => {
    directory()
    messaging.get('/api/v1/channels', { items: [], nextCursor: null })
    renderSection()
    await region()

    const button = screen.getByRole('button', { name: 'New direct message' })

    expect(button).toHaveClass('size-11')
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(button.textContent).not.toBe('+')
    expect(button.textContent).toBe('')
  })
})

describe('DirectMessageList — the picker', () => {
  it('lists the other members by display name, without the caller, sorted', async () => {
    directory()
    messaging.get('/api/v1/channels', { items: [], nextCursor: null })
    const { user } = renderSection()
    await region()

    await user.click(screen.getByRole('button', { name: 'New direct message' }))

    const [alan, barbara, grace] = await Promise.all(
      ['Alan Turing', 'Barbara Liskov', 'Grace Hopper'].map((name) => screen.findByText(name)),
    )
    expect(screen.queryByText('Ada Lovelace')).not.toBeInTheDocument()
    const before = (a: HTMLElement, b: HTMLElement) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(before(alan, barbara)).toBe(true)
    expect(before(barbara, grace)).toBe(true)
  })

  it('opens the DM with the person picked and goes to it', async () => {
    directory()
    const dm = dmWith(GRACE)
    messaging.get('/api/v1/channels', { items: [], nextCursor: null })
    messaging.post('/api/v1/channels/dm', dm)
    const { user, location } = renderSection()
    await region()

    await user.click(screen.getByRole('button', { name: 'New direct message' }))
    await user.click(await screen.findByText('Grace Hopper'))

    await vi.waitFor(() => expect(location().pathname).toBe(`/c/${dm.id}`))
    const posts = requests().filter((r) => r.method === 'POST')
    expect(posts.map((r) => [r.url.pathname, r.body])).toEqual([
      ['/api/v1/channels/dm', { userId: GRACE }],
    ])
  })
})

describe('DirectMessageList — a workspace switch while the DM is being opened', () => {
  function holdTheOpen() {
    directory()
    const dm = dmWith(GRACE)
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    messaging.get('/api/v1/channels', { items: [], nextCursor: null })
    messaging.post('/api/v1/channels/dm', async () => {
      await held
      return dm
    })
    return { dm, release: () => act(async () => release()) }
  }

  async function pickGrace(view: ReturnType<typeof renderSection>) {
    await region()
    await view.user.click(screen.getByRole('button', { name: 'New direct message' }))
    await view.user.click(await screen.findByText('Grace Hopper'))
    await vi.waitFor(() => expect(requests().some((r) => r.method === 'POST')).toBe(true))
  }

  it('navigates when the workspace is still the one it started in', async () => {
    const { dm, release } = holdTheOpen()
    const view = renderSection()
    await pickGrace(view)

    await release()

    await vi.waitFor(() => expect(view.location().pathname).toBe(`/c/${dm.id}`))
  })

  it('does not navigate into another workspace, and invalidates only the list it started in', async () => {
    const { release } = holdTheOpen()
    const view = renderSection()
    await pickGrace(view)
    const startedIn = view.location().pathname

    view.rerender(
      <DirectMessageList accessToken="token" workspaceId={OTHER_WORKSPACE} userId={ADA} />,
    )
    await release()

    // Settled: both the hook's and the call's callbacks have run by now.
    await vi.waitFor(() => expect(view.queryClient.isMutating()).toBe(0))
    expect(
      view.queryClient.getQueryState(channelKeys.list(WORKSPACE_ID))?.isInvalidated,
    ).toBe(true)
    expect(view.location().pathname).toBe(startedIn)
  })
})
