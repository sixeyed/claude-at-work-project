/**
 * A message body with its tokens shown as names (gh-29 Req 5, decision 26): `@` plus the
 * directory's current name, styled, for every reader; `@unknown` for an id the directory
 * lacks. The span's `data-mention-id` is the hook the plan names; no test id is read.
 */

import { act, fireEvent, render, screen } from '@testing-library/react'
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

/*
 * Links (gh-40 Req 7, 9). Rendered with the providers: an internal link is a router `<Link>`.
 * What is and isn't a link is `messageSegments.test.ts`'s; this is how one renders and what a
 * click does. The origin of every same-origin URL is read from the window, never a literal.
 */
describe('links', () => {
  const OTHER_ORIGIN = 'https://example.com'
  const DESIGN = '0199a000-0000-7000-8000-0000000000d1'
  const internal = () => `${window.location.origin}/d/${DESIGN}`

  it('a URL is a link named by it, and the full stop after it is text', () => {
    const { container } = renderWithProviders(<MessageText body="see https://example.com/docs." />)

    const link = screen.getByRole('link', { name: 'https://example.com/docs' })
    expect(link).toHaveTextContent(/^https:\/\/example\.com\/docs$/)
    expect(container).toHaveTextContent('see https://example.com/docs.')
  })

  it('another origin opens in a new tab', () => {
    renderWithProviders(<MessageText body={`go ${OTHER_ORIGIN}/x now`} />)

    const link = screen.getByRole('link', { name: `${OTHER_ORIGIN}/x` })
    expect(link).toHaveAttribute('href', `${OTHER_ORIGIN}/x`)
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it("this origin's link is a path, and a plain click navigates in place", async () => {
    const { user, location } = renderWithProviders(<MessageText body={`open ${internal()}`} />)

    const link = screen.getByRole('link', { name: internal() })
    expect(link).toHaveAttribute('href', `/d/${DESIGN}`)
    expect(link).not.toHaveAttribute('target')
    expect(location().pathname).toBe('/')

    await user.click(link)

    expect(location().pathname).toBe(`/d/${DESIGN}`)
  })

  it.each(['//evil.example/x', '/\\evil.example/x'])(
    "this origin's URL whose path is %s opens in a new tab and never leaves the app in place",
    (path) => {
      const url = `${window.location.origin}${path}`
      renderWithProviders(<MessageText body={`see ${url}`} />)

      const link = screen.getByRole('link', { name: url })
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      // Resolved as the browser would, the href stays on this origin: not `//evil.example/x`.
      expect(new URL(link.getAttribute('href') ?? '', window.location.href).origin).toBe(
        window.location.origin,
      )
    },
  )

  it.each([{ ctrlKey: true }, { metaKey: true }, { button: 1 }])(
    'a ctrl-, cmd- or middle-click is left to the browser: %o',
    (init) => {
      const { location } = renderWithProviders(<MessageText body={`open ${internal()}`} />)

      const notPrevented = fireEvent.click(screen.getByRole('link', { name: internal() }), init)

      // The plain click above navigates; these must not, and must not be swallowed.
      expect(notPrevented).toBe(true)
      expect(location().pathname).toBe('/')
    },
  )

  it('a mention chip and a link side by side', () => {
    const { container } = renderWithProviders(
      <MentionDirectoryContext.Provider value={directory}>
        <MessageText body={`<@${GRACE}> ${OTHER_ORIGIN}/x`} />
      </MentionDirectoryContext.Provider>,
    )

    expect(mentionOf(container, GRACE)).toHaveTextContent('@Grace Hopper')
    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(screen.getByRole('link')).toHaveTextContent(`${OTHER_ORIGIN}/x`)
  })

  it('backticks and other schemes stay text in the rendering', () => {
    const body = '`https://a.example` javascript:alert(1) www.example.com https://ok.example'
    const { container } = renderWithProviders(<MessageText body={body} />)

    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'https://ok.example' })).toBeInTheDocument()
    expect(container).toHaveTextContent(body)
  })
})
