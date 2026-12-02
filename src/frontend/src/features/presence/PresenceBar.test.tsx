/**
 * Who is here, in the design's header (issue Req 12, 13; plan decisions 23, 24, 25).
 *
 * `PresenceBar` reads a `PresenceStore` and names people from the workspace directory. It is
 * queried by role and name: the list is "People here"; each person is a list item named by
 * their display name (yours, "… (you)"); the overflow is the one item named "N more".
 * Colours are literals: `user-grace` hashes to `#f59f00` and `user-alan` to `#ae3ec9`.
 */

import { act, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { auth } from '../../test/api'
import { aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { PresenceBar } from './PresenceBar'
import { PresenceStore } from './presenceStore'

const ADA = 'user-ada'
const GRACE = 'user-grace'
const ALAN = 'user-alan'

const store = new PresenceStore()

afterEach(() => store.clear())

function members(extra: { id: string; displayName: string }[] = []) {
  auth.members([
    aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
    aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
    aWorkspaceMember({ id: ALAN, displayName: 'Alan Turing' }),
    ...extra.map((member) => aWorkspaceMember(member)),
  ])
}

function renderBar(presence = store) {
  return renderWithProviders(
    <PresenceBar store={presence} selfId={ADA} accessToken="token" workspaceId={WORKSPACE_ID} />,
  )
}

const list = () => screen.getByRole('list', { name: 'People here' })
const isOverflow = (label: string | null) => / more$/.test(label ?? '')
const labels = () =>
  within(list())
    .getAllByRole('listitem')
    .map((item) => item.getAttribute('aria-label'))
const people = () => labels().filter((label) => !isOverflow(label))
const join = (userId: string, connectionId: string) =>
  act(() => store.joined({ userId, connectionId }))

describe('the header strip', () => {
  it('shows only you when alone', async () => {
    members()
    renderBar()

    expect(await screen.findByRole('listitem', { name: 'Ada Lovelace (you)' })).toBeInTheDocument()
    expect(people()).toEqual(['Ada Lovelace (you)'])
  })

  it('lists you first, then the others as they arrived, even when a later one is heard again', async () => {
    members()
    renderBar()
    await screen.findByRole('listitem', { name: 'Ada Lovelace (you)' })

    join(GRACE, 'g1')
    join(ALAN, 'n1')
    act(() =>
      store.heard({ userId: ALAN, connectionId: 'n1', cursor: { x: 1, y: 1 }, selection: [] }),
    )

    expect(await screen.findByRole('listitem', { name: 'Alan Turing' })).toBeInTheDocument()
    expect(people()).toEqual(['Ada Lovelace (you)', 'Grace Hopper', 'Alan Turing'])
  })

  it('shows a person with two connections once, until the last one closes', async () => {
    members()
    renderBar()
    join(GRACE, 'g1')
    join(GRACE, 'g2')
    expect(await screen.findByRole('listitem', { name: 'Grace Hopper' })).toBeInTheDocument()
    expect(people()).toEqual(['Ada Lovelace (you)', 'Grace Hopper'])

    act(() => store.left('g1'))
    expect(people()).toEqual(['Ada Lovelace (you)', 'Grace Hopper'])
    act(() => store.left('g2'))

    expect(people()).toEqual(['Ada Lovelace (you)'])
  })

  it('shows your own other tab as you, once', async () => {
    members()
    renderBar()
    join(ADA, 'a2')

    expect(await screen.findByRole('listitem', { name: 'Ada Lovelace (you)' })).toBeInTheDocument()
    expect(people()).toEqual(['Ada Lovelace (you)'])
  })

  it('names a person with the display name as the tooltip and the initials as the text', async () => {
    members()
    renderBar()
    join(GRACE, 'g1')

    const grace = await screen.findByRole('listitem', { name: 'Grace Hopper' })

    expect(grace).toHaveAttribute('title', 'Grace Hopper')
    expect(grace).toHaveTextContent('GH')
    expect(screen.getByRole('listitem', { name: 'Ada Lovelace (you)' })).toHaveTextContent('AL')
  })

  it('colours each person by their id', async () => {
    members()
    renderBar()
    join(GRACE, 'g1')
    join(ALAN, 'n1')

    expect(await screen.findByRole('listitem', { name: 'Grace Hopper' })).toHaveStyle({
      backgroundColor: '#f59f00',
    })
    expect(screen.getByRole('listitem', { name: 'Alan Turing' })).toHaveStyle({
      backgroundColor: '#ae3ec9',
    })
  })

  it('initials are legible on their colour (gh-31 decision 21)', async () => {
    members()
    renderBar()
    join(GRACE, 'g1')
    join(ALAN, 'n1')

    // Grace's amber is light: ink on it. Alan's purple is dark: white on it. One of each, so
    // neither constant text colour passes; the backgrounds are the colours they always were.
    const grace = await screen.findByRole('listitem', { name: 'Grace Hopper' })
    const alan = screen.getByRole('listitem', { name: 'Alan Turing' })
    expect(grace).toHaveStyle({ backgroundColor: '#f59f00', color: '#121212' })
    expect(alan).toHaveStyle({ backgroundColor: '#ae3ec9', color: '#ffffff' })
  })

  it('shows five people with no overflow', async () => {
    const others = ['p1', 'p2'].map((id) => ({ id: `user-${id}`, displayName: `Person ${id}` }))
    members(others)
    renderBar()
    join(GRACE, 'g1')
    join(ALAN, 'n1')
    for (const [index, other] of others.entries()) join(other.id, `c${index}`)

    expect(await screen.findByRole('listitem', { name: 'Person p2' })).toBeInTheDocument()
    expect(people()).toHaveLength(5)
    expect(labels().some(isOverflow)).toBe(false)
  })

  it('shows five of seven people, and "2 more" for the rest', async () => {
    const others = ['p1', 'p2', 'p3', 'p4'].map((id) => ({
      id: `user-${id}`,
      displayName: `Person ${id}`,
    }))
    members(others)
    renderBar()
    join(GRACE, 'g1')
    join(ALAN, 'n1')
    for (const [index, other] of others.entries()) join(other.id, `c${index}`)

    // Names come from the directory: wait for one before reading the strip.
    await screen.findByRole('listitem', { name: 'Person p2' })
    const more = await screen.findByRole('listitem', { name: '2 more' })

    expect(more).toHaveTextContent('+2')
    expect(people()).toEqual([
      'Ada Lovelace (you)',
      'Grace Hopper',
      'Alan Turing',
      'Person p1',
      'Person p2',
    ])
  })
})
