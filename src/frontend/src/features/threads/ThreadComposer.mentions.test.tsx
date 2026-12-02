/**
 * Typing `@` in the thread reply box (gh-29 Req 1): the same picker as the channel's box,
 * and the reply leaves as a token. Its own file, as `MessageComposer.mentions.test.tsx`
 * is: it imports the new providers.
 */

import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useChatStore } from '../../stores/chat'
import { auth } from '../../test/api'
import { aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { FakeSocket } from '../../test/socket'
import { MentionChannelContext, MentionDirectoryContext } from '../mentions/MentionContext'
import { ThreadComposer } from './ThreadComposer'

const CHANNEL = 'channel-general'
const ROOT = 'root-a'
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
        <ThreadComposer workspaceId={WORKSPACE_ID} channelId={CHANNEL} rootId={ROOT} userId={ADA} />
      </MentionChannelContext.Provider>
    </MentionDirectoryContext.Provider>,
    { socket },
  )
  return { ...view, socket, box: screen.getByRole('textbox', { name: 'Reply' }) }
}

const sends = (socket: FakeSocket) => socket.emitted.filter((e) => e.event === 'send_message')

describe('ThreadComposer — mentions', () => {
  it('Enter picks and does not send', async () => {
    const { user, socket, box } = renderComposer()
    await user.type(box, 'ok @gr')
    await screen.findByRole('listbox', { name: 'People to mention' })

    await user.keyboard('{Enter}')

    expect(sends(socket)).toEqual([])
    expect(box).toHaveValue('ok @Grace Hopper ')
  })

  it('sends the token', async () => {
    const { user, socket, box } = renderComposer()
    socket.onEmit('send_message', () => new Promise(() => undefined))
    await user.type(box, '@gr')
    await screen.findByRole('listbox', { name: 'People to mention' })
    await user.keyboard('{Enter}')

    await user.type(box, 'thanks{Enter}')

    expect(sends(socket)).toEqual([
      {
        event: 'send_message',
        args: [{ channelId: CHANNEL, body: `<@${GRACE}> thanks`, threadRootId: ROOT }],
      },
    ])
  })
})
