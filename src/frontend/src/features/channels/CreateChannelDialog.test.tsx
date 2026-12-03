/**
 * The new-channel dialog (gh-34 Req 5, decisions 21–25): a **+** beside CHANNELS opens a modal
 * dialog holding the form. The dialog restates none of the naming rules — the server owns them —
 * so what is tested here is that each rule's reason reaches the user under the field, and that a
 * created channel is where the user lands. The rules themselves are unit-tested in Messaging's
 * `test_channel_rules.py`.
 */

import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { Channel } from '../../lib/api/messaging'
import { auth, messaging, requests } from '../../test/api'
import { aChannel, aSession, aWorkspaceMember, WORKSPACE_ID } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { ChatLayout } from './ChatLayout'
import { CreateChannelDialog } from './CreateChannelDialog'

function renderDialog() {
  const onCreated = vi.fn()
  const view = renderWithProviders(
    <CreateChannelDialog accessToken="token" workspaceId={WORKSPACE_ID} onCreated={onCreated} />,
  )
  return { ...view, onCreated }
}

const plus = () => screen.getByRole('button', { name: 'New channel' })
const nameField = () => screen.getByLabelText('Channel name')

type User = ReturnType<typeof renderWithProviders>['user']

async function open(user: User) {
  await user.click(plus())
  return screen.findByRole('dialog', { name: 'New channel' })
}

describe('CreateChannelDialog', () => {
  it('shows nothing of the form until + is pressed; then a modal dialog named "New channel" holds Channel visibility and Channel name, with the name focused', async () => {
    const { user } = renderDialog()

    expect(plus()).toHaveAttribute('aria-haspopup', 'dialog')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Channel name')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Channel visibility')).not.toBeInTheDocument()

    const dialog = await open(user)

    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(within(dialog).getByLabelText('Channel visibility')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Channel name')).toBe(nameField())
    expect(nameField()).toHaveFocus()
  })

  it.each([
    ['a blank name', '', 'A channel name is required.'],
    ['a name that is too short', 'ab', 'A channel name must be at least 3 characters.'],
    ['a name over 80 characters', 'a'.repeat(81), 'A channel name must be 80 characters or fewer.'],
    ['a name starting with a digit', '1password', 'A channel name must start with a letter.'],
    ['a name starting with a hyphen', '-general', 'A channel name must start with a letter.'],
    [
      'a name with a space',
      'dev team',
      'A channel name can only use letters, numbers and hyphens.',
    ],
    [
      'a name with an underscore',
      'dev_team',
      'A channel name can only use letters, numbers and hyphens.',
    ],
    [
      'a name with an accent',
      'général',
      'A channel name can only use letters, numbers and hyphens.',
    ],
  ])('shows the server’s reason for %s under the name field', async (_, typed, reason) => {
    messaging.problem('post', '/api/v1/channels', 400, {
      title: 'Validation error',
      detail: reason,
      errors: { name: [reason] },
    })
    const { user, onCreated } = renderDialog()
    await open(user)

    if (typed) await user.type(nameField(), typed)
    await user.click(screen.getByRole('button', { name: 'Create' }))

    const alerts = await screen.findAllByRole('alert')
    expect(alerts).toHaveLength(1)
    expect(alerts[0]).toHaveTextContent(reason)
    // Under the field: it marks the input invalid and is what describes it.
    expect(nameField()).toHaveAttribute('aria-invalid', 'true')
    expect(nameField()).toHaveAccessibleDescription(reason)
    expect(nameField().getAttribute('aria-describedby')).toBe(alerts[0].id)
    // The dialog stays open for another try.
    expect(screen.getByRole('dialog', { name: 'New channel' })).toBeInTheDocument()
    // Sent as typed: the form does not pre-judge a name the server would take.
    expect(requests().map((r) => r.body)).toEqual([{ name: typed, kind: 'public' }])
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('shows a name already in use (409) under the field, not in a banner', async () => {
    const detail = 'A channel with that name already exists in this workspace.'
    messaging.problem('post', '/api/v1/channels', 409, { title: 'Conflict', detail })
    const { user, onCreated } = renderDialog()
    await open(user)

    await user.type(nameField(), 'GENERAL')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await screen.findByText(detail)
    // Exactly one alert: a build that also kept the banner shows two.
    const alerts = screen.getAllByRole('alert')
    expect(alerts).toHaveLength(1)
    expect(alerts[0]).toHaveTextContent(detail)
    expect(nameField()).toHaveAttribute('aria-invalid', 'true')
    expect(nameField().getAttribute('aria-describedby')).toBe(alerts[0].id)
    expect(screen.getByRole('dialog', { name: 'New channel' })).toBeInTheDocument()
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('shows any other problem (500) in the banner, with the field valid', async () => {
    const detail = 'The server could not create the channel.'
    messaging.problem('post', '/api/v1/channels', 500, { title: 'Internal Server Error', detail })
    const { user, onCreated } = renderDialog()
    await open(user)

    await user.type(nameField(), 'general')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    const alerts = await screen.findAllByRole('alert')
    expect(alerts).toHaveLength(1)
    expect(alerts[0]).toHaveTextContent(detail)
    // Not the field's: the input is not marked invalid and the alert does not describe it.
    expect(nameField()).not.toHaveAttribute('aria-invalid')
    expect(nameField().getAttribute('aria-describedby')).toBeNull()
    expect(screen.getByRole('dialog', { name: 'New channel' })).toBeInTheDocument()
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('creating closes the dialog, calls onCreated with the new id, and focus is back on +', async () => {
    const created = aChannel({ name: 'launch-plans' })
    messaging.post('/api/v1/channels', created)
    const { user, onCreated } = renderDialog()
    const opener = plus()
    await open(user)

    await user.type(nameField(), 'launch-plans')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await vi.waitFor(() => expect(onCreated).toHaveBeenCalledWith(created.id))
    expect(onCreated).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(opener).toHaveFocus()
  })

  it('asks for a private channel when one is chosen', async () => {
    const created = aChannel({ name: 'secret-plans', kind: 'private' })
    messaging.post('/api/v1/channels', created)
    const { user, onCreated } = renderDialog()
    await open(user)

    await user.selectOptions(screen.getByLabelText('Channel visibility'), 'private')
    await user.type(nameField(), 'secret-plans')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    await vi.waitFor(() => expect(onCreated).toHaveBeenCalledWith(created.id))
    expect(requests().find((r) => r.method === 'POST')?.body).toEqual({
      name: 'secret-plans',
      kind: 'private',
    })
  })

  it('Escape closes it with focus on +; reopening shows an empty field and no error', async () => {
    messaging.problem('post', '/api/v1/channels', 409, {
      title: 'Conflict',
      detail: 'A channel with that name already exists in this workspace.',
    })
    const { user } = renderDialog()
    const opener = plus()
    await open(user)
    await user.selectOptions(screen.getByLabelText('Channel visibility'), 'private')
    await user.type(nameField(), 'general')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    // The error is there to be dropped: without it "no error after reopening" proves nothing.
    expect(await screen.findByRole('alert')).toBeInTheDocument()

    await user.keyboard('{Escape}')

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(opener).toHaveFocus()

    await open(user)
    expect(nameField()).toHaveValue('')
    expect(nameField()).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    // The kind goes back to public too, as the typed name does.
    expect(screen.getByLabelText('Channel visibility')).toHaveValue('public')
  })
})

describe('creating a channel from the chat shell', () => {
  it.each(['general', 'team-42', 'Design-Review'])(
    'creates "%s" and lands the user in it',
    async (name) => {
      const channels: Channel[] = []
      // The shell also loads the directory for its direct-messages section.
      auth.members([aWorkspaceMember({ displayName: 'Ada Lovelace' })])
      // …and the user's preferences, for the clock.
      auth.preferences({})
      messaging.get('/api/v1/channels', () => ({ items: [...channels], nextCursor: null }))
      messaging.post('/api/v1/channels', ({ body }) => {
        const created = aChannel({ name: body.name, kind: body.kind, myRole: 'admin' })
        channels.push(created)
        return created
      })
      const { user, location } = renderWithProviders(
        <ChatLayout current={aSession()}>
          <p>Pick a channel, or create one.</p>
        </ChatLayout>,
      )

      await user.click(screen.getByRole('button', { name: 'New channel' }))
      await user.type(await screen.findByLabelText('Channel name'), name)
      await user.click(screen.getByRole('button', { name: 'Create' }))

      const link = await screen.findByRole('link', { name })
      await vi.waitFor(() => expect(location().pathname).toBe(`/c/${channels[0].id}`))
      expect(link).toHaveAttribute('href', `/c/${channels[0].id}`)
      // The dialog is gone, and the form with it.
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Channel name')).not.toBeInTheDocument()
      // The sidebar also holds the (empty) direct-messages list, so count the conversation links.
      expect(
        screen.getAllByRole('link').filter((a) => a.getAttribute('href')?.startsWith('/c/')),
      ).toHaveLength(1)
    },
  )
})
