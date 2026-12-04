/**
 * Share and Copy link on an open design (gh-40 Req 1–6, *Timing*, *Paths*, *Where the rules meet*).
 *
 * The real `DesignView`, as `DesignView.rename.test.tsx` renders it: it owns the title, the design
 * query and the notices. Messaging and Auth are stubbed at the network edge; the socket is the
 * fake, which this file plays the server of (`onEmit` answers `send_message`).
 *
 * **Clocks.** A test that pins a duration sets everything up with real timers and `userEvent`
 * (which waits on `setTimeout`), then fakes only `setTimeout` and `clearTimeout`, and from there
 * uses `fireEvent` and `advanceTimersByTimeAsync` inside `act` — the way `MessageItem.test.tsx`
 * pins its two seconds. The fake socket's ack timeout is a `setTimeout` too, so the five seconds
 * of a lost ack run on the same clock.
 *
 * Queried by role, label and text. The plan's `data-testid`s belong to the BDD suite.
 */

import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { auth, canvas, messaging, requests } from '../../test/api'
import {
  aChannel,
  aDesign,
  aMessage,
  aWorkspaceMember,
  WORKSPACE_ID,
} from '../../test/factories'
import { createTestQueryClient, renderWithProviders } from '../../test/render'
import { FakeSocket } from '../../test/socket'
import { channelKeys } from '../channels/useChannels'
import { DesignView } from './DesignView'
import { designKeys } from './useDesigns'

const ID = '0199a000-0000-7000-8000-0000000000d1'
const DETAIL = '/api/v1/documents/{document_id}' as const
const ADA = 'user-ada'
const GRACE = 'user-grace'
const RUI = 'user-rui'
const GENERAL = 'channel-general'
const DM = 'channel-dm'
const SENT = '0199a000-0000-7000-8000-0000000000e1'
const OTHER_WORKSPACE = '0199a000-0000-7000-8000-0000000000f9'
const DESIGN_URL = () => `${window.location.origin}/d/${ID}`
const TEXT = () => `Homepage ${DESIGN_URL()}`

const general = aChannel({ id: GENERAL, name: 'general', myRole: 'member' })
const random = aChannel({ id: 'channel-random', name: 'random', myRole: null })
const withGrace = aChannel({
  id: DM,
  name: `dm:${ADA}:${GRACE}`,
  kind: 'dm',
  dmPartnerId: GRACE,
  myRole: 'member',
})

type Payload = { channelId: string; body: string }

function connected(): FakeSocket {
  const socket = new FakeSocket('test-token')
  socket.serverConnect()
  return socket
}

/** The server accepts every send and answers with the stored message. */
function acceptSends(socket: FakeSocket) {
  socket.onEmit('send_message', (payload: Payload) => ({
    ok: true,
    data: aMessage({ id: SENT, channelId: payload.channelId, body: payload.body }),
  }))
}

const sends = (socket: FakeSocket) => socket.emitted.filter((e) => e.event === 'send_message')

function deferred<T = void>() {
  let release!: (value: T) => void
  const promise = new Promise<T>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

interface Options {
  socket?: FakeSocket | null
  channels?: () => ReturnType<typeof aChannel>[]
  queryClient?: ReturnType<typeof createTestQueryClient>
}

function renderView({ socket, channels, queryClient }: Options = {}) {
  const fake = socket === undefined ? connected() : socket
  auth.members([
    aWorkspaceMember({ id: ADA, displayName: 'Ada Lovelace' }),
    aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' }),
    aWorkspaceMember({ id: RUI, displayName: 'rui' }),
  ])
  canvas.get(DETAIL, aDesign({ id: ID, name: 'Homepage', ownerId: ADA }))
  messaging.get('/api/v1/channels', () => ({
    items: (channels ?? (() => [general, random, withGrace]))(),
    nextCursor: null,
  }))
  const view = renderWithProviders(
    <DesignView accessToken="test-token" workspaceId={WORKSPACE_ID} userId={ADA} />,
    { route: `/d/${ID}`, path: '/d/:documentId', socket: fake, queryClient },
  )
  // Typed as a socket: the one test that passes `socket: null` never reads `fake`.
  return { ...view, fake: fake as FakeSocket }
}

type User = ReturnType<typeof renderView>['user']

const shareButton = () => screen.findByRole('button', { name: 'Share' })
const sendButton = () => screen.getByRole('button', { name: 'Send' })
const textBox = () => screen.getByLabelText('Message') as HTMLTextAreaElement
const radioNamed = (name: string) => screen.findByRole('radio', { name })
/** A status line that says `text`: other statuses may share the page, so find by what it says. */
const notice = (text: string) =>
  screen.queryAllByRole('status').find((element) => element.textContent?.includes(text))
const alertText = () => screen.queryByRole('alert')?.textContent

async function openDialog(user: User) {
  await user.click(await shareButton())
  return screen.findByRole('dialog', { name: 'Share design' })
}

async function openAndChoose(user: User, channel = '#general') {
  await openDialog(user)
  await user.click(await radioNamed(channel))
}

const fakeClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
const settle = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(0)
  })
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

/** Under the fake clock: Share, choose `#general`, Send — from the cached list, with no waiting. */
async function shareAgainFake() {
  fireEvent.click(screen.getByRole('button', { name: 'Share' }))
  fireEvent.click(screen.getByRole('radio', { name: '#general' }))
  fireEvent.click(sendButton())
  await settle()
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('Share — the dialog and its list', () => {
  it('Share opens a dialog listing only the channels and DMs I am in', async () => {
    const { user } = renderView()

    const dialog = await openDialog(user)

    expect(await within(dialog).findByRole('radio', { name: 'Grace Hopper' })).toBeInTheDocument()
    expect(within(dialog).getByRole('radio', { name: '#general' })).toBeInTheDocument()
    expect(within(dialog).getAllByRole('radio')).toHaveLength(2)
    expect(within(dialog).queryByRole('radio', { name: '#random' })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('radiogroup', { name: 'Channels' })).toBeInTheDocument()
    expect(screen.getByLabelText('Find a channel')).toHaveFocus()
  })

  it("the dialog never lists another workspace's channels", async () => {
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(channelKeys.list(OTHER_WORKSPACE), {
      items: [aChannel({ id: 'channel-elsewhere', name: 'elsewhere', myRole: 'member' })],
      nextCursor: null,
    })
    const { user } = renderView({ queryClient })

    await openDialog(user)

    expect(await radioNamed('#general')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: '#elsewhere' })).not.toBeInTheDocument()
  })

  it('the channel list is asked for only when the dialog opens', async () => {
    const { user } = renderView()
    await shareButton()
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)))
    const channelGets = () =>
      requests().filter((r) => r.method === 'GET' && r.url.pathname === '/api/v1/channels')
    expect(channelGets()).toHaveLength(0)

    await openDialog(user)
    await radioNamed('#general')

    expect(channelGets().length).toBeGreaterThan(0)
  })

  it('the filter narrows by title, case-insensitively; nothing matches says so', async () => {
    const { user } = renderView()
    await openDialog(user)
    await radioNamed('Grace Hopper')
    const field = screen.getByLabelText('Find a channel')

    await user.type(field, 'GEN')

    expect(screen.getAllByRole('radio')).toHaveLength(1)
    expect(screen.getByRole('radio', { name: '#general' })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Grace Hopper' })).not.toBeInTheDocument()

    await user.clear(field)
    await user.type(field, 'zzz')

    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect(screen.getByText('No channels match.')).toBeInTheDocument()
  })

  it('the text starts as the name and the absolute link', async () => {
    const { user } = renderView()

    await openDialog(user)

    expect(textBox()).toHaveValue(TEXT())
  })

  it('a rename after opening leaves the text alone', async () => {
    const queryClient = createTestQueryClient()
    const { user } = renderView({ queryClient })
    await openDialog(user)

    act(() =>
      queryClient.setQueryData(
        designKeys.detail(WORKSPACE_ID, ID),
        aDesign({ id: ID, name: 'Renamed', ownerId: ADA }),
      ),
    )

    // The rename landed on the page…
    expect(await screen.findByRole('heading', { name: 'Renamed' })).toBeInTheDocument()
    // …and the link in the box still carries the id, with the name it was opened with.
    expect(textBox()).toHaveValue(TEXT())
  })

  it('opening again after a rename starts afresh: the new name, no old draft, no channel chosen', async () => {
    const queryClient = createTestQueryClient()
    const { user } = renderView({ queryClient })
    await openAndChoose(user)
    fireEvent.change(textBox(), { target: { value: 'a draft that must not survive' } })
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    act(() =>
      queryClient.setQueryData(
        designKeys.detail(WORKSPACE_ID, ID),
        aDesign({ id: ID, name: 'Renamed', ownerId: ADA }),
      ),
    )
    expect(await screen.findByRole('heading', { name: 'Renamed' })).toBeInTheDocument()
    await openDialog(user)

    expect(textBox()).toHaveValue(`Renamed ${DESIGN_URL()}`)
    expect(await radioNamed('#general')).not.toBeChecked()
    expect(screen.getByRole('radio', { name: 'Grace Hopper' })).not.toBeChecked()
  })
})

describe('Share — Send', () => {
  it('Send is disabled with no channel, and with only whitespace, each alone', async () => {
    const { user } = renderView()
    await openDialog(user)
    await radioNamed('#general')

    // Real text, no channel.
    expect(textBox()).toHaveValue(TEXT())
    expect(sendButton()).toBeDisabled()

    // A channel, real text.
    await user.click(screen.getByRole('radio', { name: '#general' }))
    expect(sendButton()).toBeEnabled()

    // A channel, only whitespace.
    fireEvent.change(textBox(), { target: { value: '  \n ' } })
    expect(sendButton()).toBeDisabled()

    // Both again.
    fireEvent.change(textBox(), { target: { value: 'hello' } })
    expect(sendButton()).toBeEnabled()
  })

  it.each(['Control', 'Meta'])('Enter adds a line and sends nothing; %s+Enter sends once', async (modifier) => {
    const { user, fake } = renderView()
    acceptSends(fake)
    await openAndChoose(user)

    await user.type(textBox(), '{Enter}')
    expect(textBox().value).toBe(`${TEXT()}\n`)

    await user.keyboard(`{${modifier}>}{Enter}{/${modifier}}`)

    // One send in all, carrying the line Enter added: the plain Enter sent nothing.
    await vi.waitFor(() => expect(sends(fake)).toHaveLength(1))
    expect(sends(fake)[0].args).toStrictEqual([{ channelId: GENERAL, body: `${TEXT()}\n` }])
  })

  it('@rui is sent as text, untrimmed', async () => {
    const { user, fake } = renderView()
    acceptSends(fake)
    await openAndChoose(user)
    await user.clear(textBox())
    await user.type(textBox(), ' hi @rui there ')

    await user.click(sendButton())

    await vi.waitFor(() => expect(sends(fake)).toHaveLength(1))
    // `rui` is in the directory: a build that encoded mentions would have sent a token.
    expect(sends(fake)[0].args).toStrictEqual([{ channelId: GENERAL, body: ' hi @rui there ' }])
  })

  it('Send posts once, top-level, then closes and shows "Shared to #general" linking to the message', async () => {
    const { user, fake } = renderView()
    acceptSends(fake)
    await openAndChoose(user)

    await user.click(sendButton())

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(sends(fake)).toHaveLength(1)
    // Top-level: the payload has these two keys and no `threadRootId`.
    expect(sends(fake)[0].args).toStrictEqual([{ channelId: GENERAL, body: TEXT() }])
    const shared = notice('Shared to') as HTMLElement
    expect(shared).toHaveTextContent('Shared to #general')
    expect(within(shared).getByRole('link', { name: '#general' })).toHaveAttribute(
      'href',
      `/c/${GENERAL}?message=${SENT}`,
    )
  })

  it("a DM share says the person's name", async () => {
    const { user, fake } = renderView()
    acceptSends(fake)
    await openAndChoose(user, 'Grace Hopper')

    await user.click(sendButton())

    await vi.waitFor(() => expect(notice('Shared to')).toBeDefined())
    expect(notice('Shared to')).toHaveTextContent('Shared to Grace Hopper')
    expect(sends(fake)[0].args).toStrictEqual([{ channelId: DM, body: TEXT() }])
  })

  it('Send is disabled while a send is in flight, so presses in one tick post once, and the dialog stays', async () => {
    const { user, fake } = renderView()
    const held = deferred<unknown>()
    fake.onEmit('send_message', () => held.promise)
    await openAndChoose(user)
    const send = sendButton()
    const box = textBox()

    // Two clicks and a Ctrl+Enter before React has re-rendered: only a flag set before the
    // mutation starts sees the first as in flight.
    act(() => {
      send.click()
      send.click()
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }))
    })

    await vi.waitFor(() => expect(sends(fake)).toHaveLength(1))
    await vi.waitFor(() => expect(send).toBeDisabled())
    // Escape does nothing while it is in flight: a refusal would have nowhere to show.
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.getByRole('dialog', { name: 'Share design' })).toBeInTheDocument()
    // So does the Close button, which shares the dialog's one onClose.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.getByRole('dialog', { name: 'Share design' })).toBeInTheDocument()

    await act(async () => held.release({ ok: true, data: aMessage({ id: SENT, channelId: GENERAL, body: TEXT() }) }))

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(sends(fake)).toHaveLength(1)
  })
})

describe('Share — when the send fails', () => {
  it('no ack within five seconds: the dialog stays, says why, keeps text and channel, and Send is enabled', async () => {
    const { user, fake } = renderView()
    await openAndChoose(user)
    const typed = `${TEXT()} — edited`
    fireEvent.change(textBox(), { target: { value: typed } })
    fakeClock()

    fireEvent.click(sendButton())
    await settle()
    expect(sends(fake)).toHaveLength(1)

    await advance(4999)
    expect(alertText()).toBeUndefined()
    expect(sendButton()).toBeDisabled()

    await advance(1)
    // A few ms more: TanStack delivers a mutation's state to the component through its own
    // setTimeout(0), which under this clock lands just after the ack timer's instant.
    await advance(10)
    expect(alertText()).toBe('The server did not confirm that message — it may still arrive.')
    expect(screen.getByRole('dialog', { name: 'Share design' })).toBeInTheDocument()
    expect(textBox()).toHaveValue(typed)
    expect(screen.getByRole('radio', { name: '#general' })).toBeChecked()
    expect(sendButton()).toBeEnabled()
  })

  it("a refused send shows the server's reason, and keeps the text and the channel", async () => {
    const { user, fake } = renderView()
    fake.onEmit('send_message', () => ({
      ok: false,
      problem: { status: 404, detail: 'No such channel.' },
    }))
    await openAndChoose(user)

    await user.click(sendButton())

    expect(await screen.findByRole('alert')).toHaveTextContent('No such channel.')
    expect(screen.getByRole('dialog', { name: 'Share design' })).toBeInTheDocument()
    expect(textBox()).toHaveValue(TEXT())
    expect(screen.getByRole('radio', { name: '#general' })).toBeChecked()
    expect(sendButton()).toBeEnabled()
  })

  it.each([
    ['a socket that never connected', () => new FakeSocket('test-token')],
    ['no socket', () => null],
  ])('disconnected (%s): "Not connected. Try again in a moment.", nothing emitted, text kept', async (_, make) => {
    const socket = make()
    // A server that would answer, so an emit that is not made is the only reason for no post.
    if (socket) acceptSends(socket)
    const { user } = renderView({ socket })
    await openAndChoose(user)

    await user.click(sendButton())

    expect(await screen.findByRole('alert')).toHaveTextContent('Not connected. Try again in a moment.')
    expect(socket?.emitted ?? []).toEqual([])
    expect(textBox()).toHaveValue(TEXT())
    expect(screen.getByRole('dialog', { name: 'Share design' })).toBeInTheDocument()
  })
})

describe('Share — the channel list refetches while the dialog is open', () => {
  const channelGets = () =>
    requests().filter((r) => r.method === 'GET' && r.url.pathname === '/api/v1/channels')

  it('the chosen channel stays chosen when the list refetches with it', async () => {
    const queryClient = createTestQueryClient()
    const { user } = renderView({ queryClient })
    await openAndChoose(user)
    const before = channelGets().length

    await act(() => queryClient.invalidateQueries({ queryKey: channelKeys.list(WORKSPACE_ID) }))

    expect(channelGets().length).toBeGreaterThan(before)
    expect(await radioNamed('#general')).toBeChecked()
    expect(sendButton()).toBeEnabled()
  })

  it('the choice clears when a refetch drops the channel', async () => {
    const queryClient = createTestQueryClient()
    let dropped = false
    const { user } = renderView({
      queryClient,
      channels: () => (dropped ? [random, withGrace] : [general, random, withGrace]),
    })
    await openAndChoose(user)
    expect(await radioNamed('#general')).toBeChecked()
    dropped = true

    await act(() => queryClient.invalidateQueries({ queryKey: channelKeys.list(WORKSPACE_ID) }))

    await vi.waitFor(() => expect(screen.queryByRole('radio', { name: '#general' })).not.toBeInTheDocument())
    // The DM is still listed, and is not what is chosen now.
    expect(screen.getByRole('radio', { name: 'Grace Hopper' })).not.toBeChecked()
    expect(sendButton()).toBeDisabled()
  })
})

describe('Share — the notice', () => {
  it('goes after five seconds', async () => {
    const { user, fake } = renderView()
    acceptSends(fake)
    await openAndChoose(user)
    fakeClock()

    fireEvent.click(sendButton())
    await settle()

    expect(notice('Shared to #general')).toBeDefined()
    await advance(4999)
    expect(notice('Shared to #general')).toBeDefined()
    await advance(1)
    expect(notice('Shared to #general')).toBeUndefined()
  })

  it('a second share restarts the five seconds', async () => {
    const { user, fake } = renderView()
    acceptSends(fake)
    await openAndChoose(user)
    fakeClock()
    fireEvent.click(sendButton())
    await settle()
    await advance(3000)
    expect(notice('Shared to #general')).toBeDefined()

    await shareAgainFake()

    expect(sends(fake)).toHaveLength(2)
    // 4999 after the second share is 7999 after the first: a timer that was kept is long gone.
    await advance(4999)
    expect(notice('Shared to #general')).toBeDefined()
    await advance(1)
    expect(notice('Shared to #general')).toBeUndefined()
  })
})

describe('Copy link', () => {
  const COPIED = 'Copied'

  async function copy() {
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
    // The write is a promise: let it settle without moving the clock.
    await act(() => vi.advanceTimersByTimeAsync(0))
  }

  async function renderCopy() {
    const view = renderView()
    await screen.findByRole('button', { name: 'Copy link' })
    fakeClock()
    return view
  }

  it('writes the absolute link and says "Copied" for two seconds', async () => {
    await renderCopy()
    expect(notice(COPIED)).toBeUndefined()

    await copy()

    expect(await navigator.clipboard.readText()).toBe(DESIGN_URL())
    expect(notice(COPIED)).toBeDefined()
    await advance(1999)
    expect(notice(COPIED)).toBeDefined()
    await advance(1)
    expect(notice(COPIED)).toBeUndefined()
  })

  it('a second copy restarts the two seconds', async () => {
    await renderCopy()
    await copy()
    await advance(1500)
    expect(notice(COPIED)).toBeDefined()

    await copy()

    // 1999 after the second copy, 3499 after the first: a timer that was kept would be gone.
    await advance(1999)
    expect(notice(COPIED)).toBeDefined()
    await advance(1)
    expect(notice(COPIED)).toBeUndefined()
  })

  it('a refused copy says "Couldn\'t copy the link.", for two seconds, and never "Copied"', async () => {
    await renderCopy()
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))

    await copy()

    expect(write).toHaveBeenCalledOnce()
    expect(notice("Couldn't copy the link.")).toBeDefined()
    expect(notice(COPIED)).toBeUndefined()
    await advance(1999)
    expect(notice("Couldn't copy the link.")).toBeDefined()
    await advance(1)
    expect(notice("Couldn't copy the link.")).toBeUndefined()
  })
})
