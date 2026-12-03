/**
 * A message body with its tokens shown as names (gh-29 Req 5, decision 26): `@` plus the
 * directory's current name, styled, for every reader; `@unknown` for an id the directory
 * lacks. The span's `data-mention-id` is the hook the plan names; no test id is read.
 */

import { act, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { auth } from '../../test/api'
import { aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { createTestQueryClient, renderWithProviders } from '../../test/render'
import { directoryKeys, useWorkspaceMembers } from '../channels/useWorkspaceMembers'
import { MentionDirectoryContext } from './MentionContext'
import { MessageText } from './MessageText'

const GRACE = '0199a000-0000-7000-8000-00000000a002'
const STRANGER = '0199a000-0000-7000-8000-00000000a0ff'

const people = [{ id: GRACE, name: 'Grace Hopper' }]
const directory = { people, nameOf: (id: string) => people.find((p) => p.id === id)?.name }

const mentionOf = (container: HTMLElement, id: string) =>
  container.querySelector<HTMLElement>(`[data-mention-id="${id}"]`)

describe('MessageText', () => {
  it('shows a known person by name', () => {
    const { container } = render(
      <MentionDirectoryContext.Provider value={directory}>
        <MessageText body={`hi <@${GRACE}>, can you look?`} />
      </MentionDirectoryContext.Provider>,
    )

    expect(mentionOf(container, GRACE)).toHaveTextContent('@Grace Hopper')
    expect(container).toHaveTextContent('hi @Grace Hopper, can you look?')
    expect(container).not.toHaveTextContent('<@')
  })

  it('shows @unknown for an id the directory lacks', () => {
    const { container } = render(
      <MentionDirectoryContext.Provider value={directory}>
        <MessageText body={`<@${STRANGER}> and <@${GRACE}>`} />
      </MentionDirectoryContext.Provider>,
    )

    expect(mentionOf(container, STRANGER)).toHaveTextContent('@unknown')
    // The known one beside it, so "@unknown" is not what every token shows.
    expect(mentionOf(container, GRACE)).toHaveTextContent('@Grace Hopper')
  })

  it('styles a mention that is not the reader, and leaves the words around it plain', () => {
    const { container } = render(
      <MentionDirectoryContext.Provider value={directory}>
        <MessageText body={`plain <@${GRACE}> plain`} />
      </MentionDirectoryContext.Provider>,
    )

    const mention = mentionOf(container, GRACE) as HTMLElement
    expect(mention.className).not.toBe('')
    // Only the mention is an element of its own: the text is not wrapped as one.
    expect(container.querySelectorAll('[data-mention-id]')).toHaveLength(1)
    expect(container.textContent).toBe('plain @Grace Hopper plain')
  })

  it('every mention is a lime chip, whoever it names (gh-31 decision 17)', () => {
    const { container } = render(
      <MentionDirectoryContext.Provider value={directory}>
        <MessageText body={`<@${GRACE}> and <@${STRANGER}>`} />
      </MentionDirectoryContext.Provider>,
    )

    for (const id of [GRACE, STRANGER]) {
      const chip = mentionOf(container, id) as HTMLElement
      expect(chip).toHaveClass('bg-you', 'text-you-ink', 'font-bold', 'rounded-sm')
      expect(chip).not.toHaveClass('bg-accent/15')
    }
  })

  it('an uppercase id is the same person', () => {
    const { container } = render(
      <MentionDirectoryContext.Provider value={directory}>
        <MessageText body={`<@${GRACE.toUpperCase()}>`} />
      </MentionDirectoryContext.Provider>,
    )

    expect(container).toHaveTextContent('@Grace Hopper')
  })

  it('follows a rename: a directory refetch changes the name shown', async () => {
    const queryClient = createTestQueryClient()
    let calls = 0
    auth.membersBy(() => {
      calls += 1
      return [aWorkspaceMember({ id: GRACE, displayName: calls === 1 ? 'Grace Hopper' : 'Grace Murray Hopper' })]
    })

    function Shell() {
      const members = useWorkspaceMembers('token', WORKSPACE_ID).members
      const people = members.map((m) => ({ id: m.user.id, name: m.user.displayName }))
      return (
        <MentionDirectoryContext.Provider
          value={{ people, nameOf: (id) => people.find((p) => p.id === id)?.name }}
        >
          <MessageText body={`<@${GRACE}>`} />
        </MentionDirectoryContext.Provider>
      )
    }
    renderWithProviders(<Shell />, { queryClient })
    expect(await screen.findByText('@Grace Hopper')).toBeInTheDocument()

    await act(() => queryClient.invalidateQueries({ queryKey: directoryKeys.members(WORKSPACE_ID) }))

    expect(await screen.findByText('@Grace Murray Hopper')).toBeInTheDocument()
    expect(screen.queryByText('@Grace Hopper')).not.toBeInTheDocument()
  })
})
