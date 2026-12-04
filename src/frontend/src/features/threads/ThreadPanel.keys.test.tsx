/**
 * Page keys in the thread (gh-41 Req 10; plan decisions 20–23): the Replies log is in the Tab
 * order and takes PageUp, PageDown, Home and End, and the thread composer hands PageUp and
 * PageDown to it — but not Home and End, and not while the mention picker is open.
 *
 * Every element has the layout (client 400, height 2000) from before the render; the log is set
 * to 1000 **after** its replies have shown, since a fresh list pins itself to the bottom as it
 * loads. PageDown from 1000 is 1350, PageUp 650, End 1600.
 */

import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useChatStore } from '../../stores/chat'
import { auth, messaging } from '../../test/api'
import { aMessage, aThreadPage, aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { layoutEveryElement } from '../../test/layout'
import { renderWithProviders } from '../../test/render'
import { FakeSocket } from '../../test/socket'
import { MentionChannelContext, MentionDirectoryContext } from '../mentions/MentionContext'
import { ThreadPanel } from './ThreadPanel'

const CHANNEL = 'channel-general'
const ADA = '0199a000-0000-7000-8000-00000000a001'
const GRACE = '0199a000-0000-7000-8000-00000000a002'
const THREAD = '/api/v1/messages/{message_id}/thread' as const

const root = aMessage({ channelId: CHANNEL, authorId: ADA, body: 'who is on call?', replyCount: 2 })
const first = aMessage({ channelId: CHANNEL, threadRootId: root.id, authorId: GRACE, body: 'first reply' })
const second = aMessage({ channelId: CHANNEL, threadRootId: root.id, authorId: GRACE, body: 'second reply' })

const people = [
  { id: ADA, name: 'Ada Lovelace' },
  { id: GRACE, name: 'Grace Hopper' },
]
const directory = { people, nameOf: (id: string) => people.find((p) => p.id === id)?.name }

async function renderPanel() {
  layoutEveryElement({ clientHeight: 400, scrollHeight: 2000, scrollTop: 0 })
  messaging.get(THREAD, aThreadPage(root, [second, first]))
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
        <ThreadPanel
          accessToken="token"
          workspaceId={WORKSPACE_ID}
          channelId={CHANNEL}
          rootId={root.id}
          userId={ADA}
          myRole={null}
          onClose={() => undefined}
        />
      </MentionChannelContext.Provider>
    </MentionDirectoryContext.Provider>,
    { socket },
  )
  await screen.findByText('second reply')
  const log = screen.getByRole('log', { name: 'Replies' })
  log.scrollTop = 1000
  return { ...view, log }
}

const composer = () => screen.getByRole('textbox', { name: 'Reply' })
const key = (target: Element, name: string, mods: KeyboardEventInit = {}) =>
  fireEvent.keyDown(target, { key: name, ...mods })

describe('ThreadPanel — the replies as a focus target', () => {
  it('the replies are in the Tab order and the panel is still the fallback', async () => {
    const { log } = await renderPanel()
    const panel = screen.getByRole('complementary', { name: 'Thread' })

    expect(log).toHaveAttribute('tabindex', '0')
    expect(panel).toHaveAttribute('data-focus-fallback')
    expect(panel).toHaveAttribute('tabindex', '-1')
  })

  it('page keys scroll the focused replies', async () => {
    const { log } = await renderPanel()
    log.focus()

    key(log, 'PageDown')
    expect(log.scrollTop).toBe(1350)

    key(log, 'End')
    expect(log.scrollTop).toBe(1600)
  })

  it('a page key with a modifier is left alone', async () => {
    const { log } = await renderPanel()

    key(log, 'PageDown', { shiftKey: true })
    expect(log.scrollTop).toBe(1000)

    key(log, 'PageDown')
    expect(log.scrollTop).toBe(1350)
  })
})

describe('ThreadPanel — page keys from the thread composer', () => {
  it('PageUp in the thread composer scrolls the replies; Home stays in the text', async () => {
    const { log } = await renderPanel()
    composer().focus()

    const taken = key(composer(), 'PageUp')
    expect(log.scrollTop).toBe(650)
    expect(taken).toBe(false)

    const left = key(composer(), 'Home')
    expect(log.scrollTop).toBe(650)
    expect(left).toBe(true)
  })

  it('with the picker open in the thread composer its keys win', async () => {
    const { user, log } = await renderPanel()
    await user.type(composer(), '@gr')
    expect(await screen.findByRole('option', { name: 'Grace Hopper' })).toBeInTheDocument()

    key(composer(), 'PageDown')

    expect(log.scrollTop).toBe(1000)
    expect(screen.getByRole('listbox', { name: 'People to mention' })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox', { name: 'People to mention' })).not.toBeInTheDocument()

    key(composer(), 'PageDown')
    expect(log.scrollTop).toBe(1350)
  })
})
