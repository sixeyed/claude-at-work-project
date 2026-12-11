/**
 * The sidebar as Pop draws it (gh-34 Req 1, 3, 6, 7, 8, 12), through the shell the app really
 * mounts: wordmark row, then Mentions, Search and Designs, the Channels and Direct messages
 * sections, and the user panel at the foot.
 *
 * Geometry — the panel really sitting at the viewport's foot, a ring's computed colour — is out of
 * jsdom's reach and is checked on the preview; what is held here is structure, names and classes.
 * Auth and Messaging are stubbed at the network edge, and the socket is the fake.
 */

import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { auth, messaging } from '../../test/api'
import { aChannel, aSession, aWorkspaceMember } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { useChatStore } from '../../stores/chat'
import { ChatLayout } from './ChatLayout'

const GRACE = 'user-grace'
const EMAIL = 'ada@collabhub.example'
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'

const general = aChannel({ name: 'general' })

async function renderShell(route = '/') {
  const current = aSession({
    workspaces: [{ id: aSession().activeWorkspaceId as string, name: 'Analytical Engines', role: 'owner' }],
  })
  const dm = aChannel({
    kind: 'dm',
    name: `dm:${current.profile.id}:${GRACE}`,
    dmPartnerId: GRACE,
  })
  auth.members([
    aWorkspaceMember({ id: current.profile.id, displayName: 'Ada Lovelace' }),
    aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
  ])
  auth.preferences({})
  messaging.get('/api/v1/channels', { items: [general, dm], nextCursor: null })
  const view = renderWithProviders(
    <ChatLayout current={current}>
      <p>content</p>
    </ChatLayout>,
    { route },
  )
  await screen.findByRole('link', { name: 'Grace Hopper' })
  const aside = (await screen.findByRole('link', { name: 'general' })).closest('aside') as HTMLElement
  expect(aside).not.toBeNull()
  return { ...view, aside, current }
}

const follows = (before: HTMLElement, after: HTMLElement) =>
  Boolean(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING)

function rows(aside: HTMLElement) {
  return {
    mentions: within(aside).getByRole('link', { name: /^Mentions/ }),
    search: within(aside).getByRole('link', { name: 'Search' }),
    designs: within(aside).getByRole('link', { name: 'Designs' }),
  }
}

describe('ChatLayout — the sidebar’s order', () => {
  it('holds, in document order: the wordmark row, Mentions, Search, Designs, the Channels heading and its +, the channel, the Direct messages heading, the DM, then the user panel', async () => {
    const { aside } = await renderShell()

    const first = aside.firstElementChild as HTMLElement
    expect(within(first).getByText('Analytical Engines')).toBeInTheDocument()
    const { mentions, search, designs } = rows(aside)
    const channels = within(aside).getByRole('heading', { name: 'Channels' })
    const plus = within(aside).getByRole('button', { name: 'New channel' })
    const channel = within(aside).getByRole('link', { name: 'general' })
    const dmHeading = within(aside).getByRole('heading', { name: 'Direct messages' })
    const dm = within(aside).getByRole('link', { name: 'Grace Hopper' })
    const panel = within(aside).getByRole('region', { name: 'Your account' })

    const inOrder = [first, mentions, search, designs, channels, plus, channel, dmHeading, dm, panel]
    inOrder.slice(1).forEach((element, at) => {
      expect(follows(inOrder[at], element), `element ${at + 1} follows element ${at}`).toBe(true)
    })
    // The first row is the wordmark's, not one of the three below it.
    expect(first).not.toContainElement(mentions)
  })

  it('has nothing else in it: no searchbox, textbox or combobox inside the aside; pressing + opens the channel form outside it', async () => {
    const { aside, user } = await renderShell()

    expect(within(aside).queryByRole('searchbox')).not.toBeInTheDocument()
    expect(within(aside).queryByRole('textbox')).not.toBeInTheDocument()
    expect(within(aside).queryByRole('combobox')).not.toBeInTheDocument()

    // The positive half: the form is a real one, and it is not in the sidebar.
    await user.click(within(aside).getByRole('button', { name: 'New channel' }))
    const field = await screen.findByLabelText('Channel name')
    expect(aside).not.toContainElement(field)
    expect(within(aside).queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('has the user panel as the aside’s last element child', async () => {
    const { aside } = await renderShell()

    const panel = within(aside).getByRole('region', { name: 'Your account' })

    expect(aside.lastElementChild).toBe(panel)
  })
})

describe('ChatLayout — the Mentions, Search and Designs rows', () => {
  it('each starts with an aria-hidden svg', async () => {
    const { aside } = await renderShell()

    for (const link of Object.values(rows(aside))) {
      const svg = link.querySelector('svg')
      expect(svg, link.textContent ?? '').not.toBeNull()
      expect(svg).toHaveAttribute('aria-hidden', 'true')
      expect(link.firstElementChild?.contains(svg)).toBe(true)
    }
    expect(rows(aside).search).toHaveAttribute('href', '/search')
    expect(rows(aside).designs).toHaveAttribute('href', '/d')
  })

  it.each([
    ['/mentions', 'mentions'],
    ['/search', 'search'],
    ['/search?q=launch', 'search'],
    ['/d', 'designs'],
    ['/d/doc-1', 'designs'],
  ] as const)('on %s its row is current — aria-current="page", bg-surface-sunken text-ink shadow-pop-sm — and the other two rows are not', async (route, which) => {
    const { aside } = await renderShell(route)
    const all = rows(aside)

    for (const [name, link] of Object.entries(all)) {
      if (name === which) {
        expect(link).toHaveAttribute('aria-current', 'page')
        expect(link).toHaveClass('bg-surface-sunken', 'text-ink', 'shadow-pop-sm')
      } else {
        expect(link).not.toHaveAttribute('aria-current')
        expect(link).not.toHaveClass('bg-surface-sunken')
        expect(link).not.toHaveClass('shadow-pop-sm')
      }
    }
  })

  it('on a channel none of the three rows is current', async () => {
    const { aside } = await renderShell(`/c/${general.id}`)

    // The positive half: the channel's own row is the current one.
    expect(within(aside).getByRole('link', { name: 'general' })).toHaveAttribute('aria-current', 'page')
    for (const link of Object.values(rows(aside))) {
      expect(link).not.toHaveAttribute('aria-current')
      expect(link).not.toHaveClass('shadow-pop-sm')
    }
  })
})

describe('ChatLayout — headings', () => {
  it('Channels and Direct messages are label headings: Pop’s 12px bold uppercase muted-on-ink', async () => {
    const { aside } = await renderShell()

    for (const name of ['Channels', 'Direct messages']) {
      const heading = within(aside).getByRole('heading', { name, level: 3 })
      expect(heading).toHaveClass(
        'text-xs',
        'font-bold',
        'uppercase',
        'tracking-[0.12em]',
        'text-muted-on-ink',
      )
    }
  })
})

describe('ChatLayout — the user panel', () => {
  it('is a 28px avatar, the name linking to /settings, the email, a Settings button, and Sign out as its last control', async () => {
    const { aside } = await renderShell()
    const panel = within(aside).getByRole('region', { name: 'Your account' })

    const avatar = panel.querySelector('span[aria-hidden="true"].size-7')
    expect(avatar).not.toBeNull()
    expect(within(panel).getByRole('link', { name: 'Ada Lovelace' })).toHaveAttribute('href', '/settings')
    expect(within(panel).getByText(EMAIL)).toBeVisible()
    expect(within(panel).getByRole('button', { name: 'Settings' })).toBeInTheDocument()
    const controls = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE))
    expect(controls.length).toBeGreaterThan(2)
    expect(controls[controls.length - 1]).toBe(within(panel).getByRole('button', { name: 'Sign out' }))
  })

  it('ends with the version this SPA was built as — in Vitest, which sets none, “dev”', async () => {
    const { aside } = await renderShell()
    const panel = within(aside).getByRole('region', { name: 'Your account' })

    expect(within(panel).getByText('CollabHub dev')).toBeInTheDocument()
  })

  it('Settings goes to /settings', async () => {
    const { aside, user, location } = await renderShell()
    expect(location().pathname).toBe('/')

    await user.click(within(within(aside).getByRole('region', { name: 'Your account' })).getByRole('button', { name: 'Settings' }))

    expect(location().pathname).toBe('/settings')
  })

  it.each([
    ['connecting', 'Connecting…'],
    ['connected', 'Live'],
    ['disconnected', 'Reconnecting…'],
  ] as const)(
    'with the socket %s the panel reads "%s" to a screen reader: the words are sr-only, under no aria-hidden ancestor, inside an element whose data-status is the status, neither focusable nor a button',
    async (status, words) => {
      const { aside } = await renderShell()
      const panel = within(aside).getByRole('region', { name: 'Your account' })

      act(() => useChatStore.getState().setConnectionStatus(status))

      const text = await within(panel).findByText(words)
      expect(text).toHaveClass('sr-only')
      expect(text.closest('[aria-hidden="true"]')).toBeNull()
      const dot = text.closest('[data-status]') as HTMLElement
      expect(dot).not.toBeNull()
      expect(dot).toHaveAttribute('data-status', status)
      expect(dot).not.toHaveAttribute('tabindex')
      expect(['A', 'BUTTON', 'INPUT']).not.toContain(dot.tagName)
      expect(dot.closest('a, button')).toBeNull()
      // The other statuses' words are not there: the one dot says one thing.
      for (const other of ['Connecting…', 'Live', 'Reconnecting…'].filter((w) => w !== words)) {
        expect(within(panel).queryByText(other)).not.toBeInTheDocument()
      }
    },
  )
})

describe('ChatLayout — rings on ink', () => {
  it('the aside draws lime rings (focus-on-ink) and nothing between it and the user panel sets focus-on-paper', async () => {
    const { aside } = await renderShell()
    const panel = within(aside).getByRole('region', { name: 'Your account' })

    await waitFor(() => expect(aside).toHaveClass('focus-on-ink'))
    // `closest` walks every ancestor up to the root, the aside and what is between included.
    expect(panel.closest('.focus-on-paper')).toBeNull()
    for (const control of Array.from(panel.querySelectorAll(FOCUSABLE))) {
      expect(control.closest('.focus-on-paper')).toBeNull()
    }
  })
})
