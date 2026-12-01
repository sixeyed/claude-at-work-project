/**
 * Renaming a design by clicking its title (issue Req 6 and 7; plan Decisions 14, 15).
 *
 * The SPA does not judge a name: whatever is typed goes to the server as typed, and
 * the server's `errors.name` is what is shown. The title changes when the response
 * arrives, never before. Queried by role, label and text.
 */

import { act, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { auth, canvas, requests } from '../../test/api'
import { aDesign, aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { DesignView } from './DesignView'

const ID = '0199a000-0000-7000-8000-0000000000d1'
const DETAIL = '/api/v1/documents/{document_id}' as const
const SAVED = 'Untitled design'

function deferred<T = void>() {
  let release!: (value: T) => void
  const promise = new Promise<T>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

const patches = () => requests().filter((r) => r.method === 'PATCH')
const sent = () => patches().map((r) => (r.body as { name: string }).name)
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 25)))

function renderView() {
  auth.members([aWorkspaceMember({ id: 'user-ada', displayName: 'Ada Lovelace' })])
  canvas.get(DETAIL, aDesign({ id: ID, name: SAVED }))
  return renderWithProviders(
    <DesignView accessToken="test-token" workspaceId={WORKSPACE_ID} userId="user-ada" />,
    {
      route: `/d/${ID}`,
      path: '/d/:documentId',
    },
  )
}

type User = ReturnType<typeof renderView>['user']

/** Click the title, and return the input that replaces it. */
async function openEditor(user: User) {
  await user.click(await screen.findByRole('button', { name: SAVED }))
  return screen.findByRole('textbox', { name: 'Design name' })
}

async function typeName(user: User, name: string) {
  const input = await openEditor(user)
  await user.clear(input)
  await user.type(input, name)
  return input
}

/** A server that accepts the name as it would: trimmed. */
function acceptingServer() {
  canvas.patch(DETAIL, async ({ request }) => {
    const { name } = (await request.json()) as { name: string }
    return aDesign({ id: ID, name: name.trim() })
  })
}

describe('renaming a design', () => {
  it('clicking the title opens the input with the name', async () => {
    const { user } = renderView()

    const input = await openEditor(user)

    expect(input).toHaveValue(SAVED)
    expect(patches()).toHaveLength(0)
  })

  it('Enter saves, and the title changes only when the response arrives', async () => {
    const held = deferred<ReturnType<typeof aDesign>>()
    canvas.patch(DETAIL, () => held.promise)
    const { user } = renderView()
    const input = await typeName(user, 'Homepage')

    await user.keyboard('{Enter}')
    await waitFor(() => expect(patches()).toHaveLength(1))

    // The title's own control: an optimistic build closes the editor and shows this button.
    // (Not the heading — a heading holding the input takes its value as its name.)
    expect(screen.queryByRole('button', { name: 'Homepage' })).not.toBeInTheDocument()
    expect(input).toBeInTheDocument()
    expect(input).toHaveAttribute('readonly')
    expect(input).toHaveValue('Homepage')
    expect(sent()).toEqual(['Homepage'])

    await act(async () => held.release(aDesign({ id: ID, name: 'Homepage' })))

    expect(await screen.findByRole('heading', { name: 'Homepage' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Design name' })).not.toBeInTheDocument()
  })

  it('blur saves', async () => {
    acceptingServer()
    const { user } = renderView()
    await typeName(user, 'Homepage')

    await user.click(document.body)

    expect(await screen.findByRole('heading', { name: 'Homepage' })).toBeInTheDocument()
    expect(sent()).toEqual(['Homepage'])
  })

  it('Enter then blur sends one request', async () => {
    const held = deferred<ReturnType<typeof aDesign>>()
    canvas.patch(DETAIL, () => held.promise)
    const { user } = renderView()
    await typeName(user, 'Homepage')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(patches()).toHaveLength(1))

    // The blur that follows an Enter, while the save is still in flight.
    await user.click(document.body)
    await settle()
    await act(async () => held.release(aDesign({ id: ID, name: 'Homepage' })))
    await screen.findByRole('heading', { name: 'Homepage' })
    await settle()

    expect(patches()).toHaveLength(1)
  })

  it('Escape cancels and sends nothing', async () => {
    acceptingServer()
    const { user } = renderView()
    await typeName(user, 'Draft')

    await user.keyboard('{Escape}')

    expect(await screen.findByRole('heading', { name: SAVED })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Design name' })).not.toBeInTheDocument()
    // The input going away, and a click elsewhere, must not save what was cancelled.
    await user.click(document.body)
    await settle()
    expect(patches()).toHaveLength(0)
    expect(screen.getByRole('heading', { name: SAVED })).toBeInTheDocument()
  })

  it('an unchanged name sends nothing', async () => {
    acceptingServer()
    const { user } = renderView()
    await openEditor(user)

    await user.keyboard('{Enter}')

    expect(await screen.findByRole('heading', { name: SAVED })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Design name' })).not.toBeInTheDocument()
    await settle()
    expect(patches()).toHaveLength(0)
  })

  it.each([
    ['blank', '   '],
    ['101 characters', 'a'.repeat(101)],
    ['padded but otherwise unchanged', ` ${SAVED}`],
  ])('the typed text goes to the server as typed: %s', async (_, typed) => {
    // A refusal for all three, so the request is the only thing under test.
    canvas.problem('patch', DETAIL, 400, {
      title: 'Validation',
      detail: 'One or more validation errors occurred.',
      errors: { name: ['Refused.'] },
    })
    const { user } = renderView()
    await typeName(user, typed)

    await user.keyboard('{Enter}')

    await waitFor(() => expect(patches()).toHaveLength(1))
    expect(sent()).toEqual([typed])
  })

  it('a refused name keeps the input open with the error beneath and the saved name unchanged', async () => {
    canvas.problem('patch', DETAIL, 400, {
      title: 'Validation',
      detail: 'One or more validation errors occurred.',
      errors: { name: ['A design needs a name.'] },
    })
    const { user } = renderView()
    const input = await typeName(user, '   ')

    await user.keyboard('{Enter}')

    expect(await screen.findByText('A design needs a name.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Design name' })).toBe(input)
    expect(input).toHaveValue('   ')
    expect(input).not.toHaveAttribute('readonly')

    await user.keyboard('{Escape}')

    expect(await screen.findByRole('heading', { name: SAVED })).toBeInTheDocument()
    expect(screen.queryByText('A design needs a name.')).not.toBeInTheDocument()
  })

  it('any other failure puts the old name back and shows the problem', async () => {
    canvas.problem('patch', DETAIL, 500, { title: 'Internal', detail: 'The canvas is unavailable.' })
    const { user } = renderView()
    await typeName(user, 'Homepage')

    await user.keyboard('{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent('The canvas is unavailable.')
    expect(screen.getByRole('heading', { name: SAVED })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Design name' })).not.toBeInTheDocument()
  })
})
