/**
 * Who the picker may offer (gh-29 Req 1, decision 25): the workspace directory for a
 * public channel, the channel's members for a private one or a DM, fetched only once the
 * picker opens.
 */

import { act, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { messaging, requests } from '../../test/api'
import { renderWithProviders } from '../../test/render'
import { MentionChannelContext, MentionDirectoryContext } from './MentionContext'
import { useMentionCandidates } from './useMentionCandidates'

const ADA = '0199a000-0000-7000-8000-00000000a001'
const GRACE = '0199a000-0000-7000-8000-00000000a002'
const ALAN = '0199a000-0000-7000-8000-00000000a003'
const GONE = '0199a000-0000-7000-8000-00000000a0ff'

const people = [
  { id: ADA, name: 'Ada Lovelace' },
  { id: GRACE, name: 'Grace Hopper' },
  { id: ALAN, name: 'Alan Turing' },
]
const directory = { people, nameOf: (id: string) => people.find((p) => p.id === id)?.name }
const MEMBERS = '/api/v1/channels/{channel_id}/members' as const
const memberGets = () =>
  requests().filter((r) => r.method === 'GET' && r.url.pathname.endsWith('/members') && r.url.pathname.includes('/channels/'))
const pause = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)))

function Probe({ enabled }: { enabled: boolean }) {
  return (
    <ul aria-label="candidates">
      {useMentionCandidates(enabled).map((person) => (
        <li key={person.id}>{person.name}</li>
      ))}
    </ul>
  )
}

function ui(kind: string, enabled: boolean) {
  return (
    <MentionDirectoryContext.Provider value={directory}>
      <MentionChannelContext.Provider
        value={{ accessToken: 'token', workspaceId: 'ws', channelId: 'c1', kind }}
      >
        <Probe enabled={enabled} />
      </MentionChannelContext.Provider>
    </MentionDirectoryContext.Provider>
  )
}

const shown = () => screen.queryAllByRole('listitem').map((li) => li.textContent)

function stubMembers() {
  messaging.get(MEMBERS, {
    items: [
      { userId: GRACE, role: 'member', joinedAt: '2026-09-15T09:00:00Z' },
      { userId: GONE, role: 'member', joinedAt: '2026-09-15T09:00:00Z' },
    ],
    nextCursor: null,
  })
}

describe('useMentionCandidates', () => {
  it('public offers the directory, and asks for no members', async () => {
    renderWithProviders(ui('public', true))

    expect(shown()).toEqual(['Ada Lovelace', 'Grace Hopper', 'Alan Turing'])
    await pause()
    expect(memberGets()).toHaveLength(0)
  })

  it.each(['private', 'dm'])('%s offers the members, named from the directory', async (kind) => {
    stubMembers()
    renderWithProviders(ui(kind, true))

    // Grace is a member; the id the directory cannot name is dropped; Ada and Alan are not members.
    await screen.findByText('Grace Hopper')
    expect(shown()).toEqual(['Grace Hopper'])
    expect(memberGets()).toHaveLength(1)
  })

  it('members are not fetched until enabled', async () => {
    stubMembers()
    const view = renderWithProviders(ui('private', false))

    await pause()
    expect(memberGets()).toHaveLength(0)
    expect(shown()).toEqual([])

    view.rerender(ui('private', true))

    expect(await screen.findByText('Grace Hopper')).toBeInTheDocument()
    expect(memberGets()).toHaveLength(1)
  })
})
