/**
 * Typing `@` in the message box (gh-29 Req 1, 2): the picker opens, Enter and Tab pick
 * and never send, Escape closes, and a picked name leaves the box as a `<@id>` token.
 *
 * Its own file: it imports the new mention providers, so a load failure at red hides no
 * existing composer test. The two providers are what `ChatLayout` and `ChannelView` give.
 */

import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useChatStore } from '../../stores/chat'
import { auth } from '../../test/api'
import { aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { FakeSocket } from '../../test/socket'
import { MentionChannelContext, MentionDirectoryContext } from '../mentions/MentionContext'
import { MessageComposer } from './MessageComposer'

const CHANNEL = 'channel-general'
const ADA = '0199a000-0000-7000-8000-00000000a001'
const GRACE = '0199a000-0000-7000-8000-00000000a002'

const people = [
  { id: ADA, name: 'Ada Lovelace' },
  { id: GRACE, name: 'Grace Hopper' },
]
const directory = { people, nameOf: (id: string) => people.find((p) => p.id === id)?.name }

function renderComposer() {
  auth.members([
    aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
    aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
  ])
  useChatStore.getState().setConnectionStatus('connected')
  const socket = new FakeSocket('token')
  const view = renderWithProviders(
    <MentionDirectoryContext.Provider value={directory}>
      <MentionChannelContext.Provider
        value={{ accessToken: 'token', workspaceId: WORKSPACE_ID, channelId: CHANNEL, kind: 'public' }}
      >
        <MessageComposer
          accessToken="token"
          workspaceId={WORKSPACE_ID}
          channelId={CHANNEL}
          channelTitle="#general"
          userId={ADA}
        />
      </MentionChannelContext.Provider>
    </MentionDirectoryContext.Provider>,
    { socket },
  )
  return { ...view, socket, input: screen.getByRole('textbox', { name: 'Message #general' }) }
}

const sends = (socket: FakeSocket) => socket.emitted.filter((e) => e.event === 'send_message')
const picker = () => screen.queryByRole('listbox', { name: 'People to mention' })

describe('MessageComposer — mentions', () => {
  it('@gr lists grace', async () => {
    const { user, input } = renderComposer()

    await user.type(input, '@gr')

    const list = await screen.findByRole('listbox', { name: 'People to mention' })
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['Grace Hopper'])
    expect(within(list).getByRole('option', { name: 'Grace Hopper' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })

  it('shows no list without an @', async () => {
    const { user, input } = renderComposer()

    await user.type(input, '@gr')
    await screen.findByRole('listbox', { name: 'People to mention' })
    await user.clear(input)
    await user.type(input, 'gr')

    expect(picker()).not.toBeInTheDocument()
  })

  it('Enter picks and does not send', async () => {
    const { user, socket, input } = renderComposer()
    await user.type(input, 'hi @gr')
    await screen.findByRole('listbox', { name: 'People to mention' })

    await user.keyboard('{Enter}')

    expect(sends(socket)).toEqual([])
    expect(input).toHaveValue('hi @Grace Hopper ')
    expect(picker()).not.toBeInTheDocument()
  })

  it('Tab picks', async () => {
    const { user, socket, input } = renderComposer()
    await user.type(input, '@gr')
    await screen.findByRole('listbox', { name: 'People to mention' })

    await user.keyboard('{Tab}')

    expect(input).toHaveValue('@Grace Hopper ')
    expect(sends(socket)).toEqual([])
  })

  it('Escape closes then Enter sends', async () => {
    const { user, socket, input } = renderComposer()
    socket.onEmit('send_message', () => new Promise(() => undefined))
    await user.type(input, '@gr')
    await screen.findByRole('listbox', { name: 'People to mention' })

    await user.keyboard('{Escape}')
    expect(picker()).not.toBeInTheDocument()
    expect(sends(socket)).toEqual([])
    await user.keyboard('{Enter}')

    expect(sends(socket)).toEqual([
      { event: 'send_message', args: [{ channelId: CHANNEL, body: '@gr' }] },
    ])
  })

  it('sends the token for a picked name', async () => {
    const { user, socket, input } = renderComposer()
    socket.onEmit('send_message', () => new Promise(() => undefined))
    await user.type(input, '@gr')
    await screen.findByRole('listbox', { name: 'People to mention' })
    await user.keyboard('{Enter}')

    await user.type(input, 'can you look?{Enter}')

    expect(sends(socket)).toEqual([
      { event: 'send_message', args: [{ channelId: CHANNEL, body: `<@${GRACE}> can you look?` }] },
    ])
  })

  it('a refused send puts the @Name text back, not the token', async () => {
    const { user, socket, input } = renderComposer()
    socket.onEmit('send_message', () => ({
      ok: false,
      problem: { status: 400, title: 'Validation error', detail: 'no', errors: { body: ['no'] } },
    }))
    await user.type(input, '@gr')
    await screen.findByRole('listbox', { name: 'People to mention' })
    await user.keyboard('{Enter}')

    await user.type(input, 'hi{Enter}')

    expect(await screen.findByRole('alert')).toHaveTextContent('no')
    expect(sends(socket)).toHaveLength(1)
    expect(input).toHaveValue('@Grace Hopper hi')
  })
})
