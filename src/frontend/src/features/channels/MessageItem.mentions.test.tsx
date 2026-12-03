/**
 * A message row and its edit box with mentions (gh-29 Req 1, 2, 5): a token shown as a
 * name, the edit box seeded with `@Name`, the picker's keys in it, and the token back on
 * save. Its own file: it imports the new providers, so a load failure hides no existing
 * `MessageItem` test.
 */

import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { aMessage } from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { MentionChannelContext, MentionDirectoryContext } from '../mentions/MentionContext'
import { MessageItem } from './MessageItem'

const ADA = '0199a000-0000-7000-8000-00000000a001'
const GRACE = '0199a000-0000-7000-8000-00000000a002'
const ALAN = '0199a000-0000-7000-8000-00000000a003'
const STRANGER = '0199a000-0000-7000-8000-00000000a0ff'

const people = [
  { id: ADA, name: 'Ada Lovelace' },
  { id: GRACE, name: 'Grace Hopper' },
  { id: ALAN, name: 'Alan Turing' },
]
const directory = { people, nameOf: (id: string) => people.find((p) => p.id === id)?.name }

function renderItem(body: string) {
  const onEdit = vi.fn()
  const message = aMessage({ authorId: ADA, body })
  const view = renderWithProviders(
    <MentionDirectoryContext.Provider value={directory}>
      <MentionChannelContext.Provider
        value={{ accessToken: 'token', workspaceId: 'ws', channelId: message.channelId, kind: 'public' }}
      >
        <MessageItem
          message={message}
          authorName="Ada Lovelace"
          userId={ADA}
          myRole={null}
          editError={undefined}
          editPending={false}
          onEdit={onEdit}
          onDelete={vi.fn()}
          onToggleReaction={vi.fn()}
        />
      </MentionChannelContext.Provider>
    </MentionDirectoryContext.Provider>,
  )
  return { ...view, onEdit, message }
}

/** One row, rendered by `renderItem` as Ada (the reader) writing `body`. */
const rowFor = (body: string) => {
  const view = renderItem(body)
  const article = screen.getByRole('article')
  return { article, unmount: view.unmount }
}

async function openEditor(user: ReturnType<typeof renderItem>['user']) {
  await user.click(screen.getByRole('button', { name: 'Message actions' }))
  await user.click(screen.getByRole('menuitem', { name: 'Edit' }))
  return screen.getByRole('textbox', { name: 'Edit message' })
}

const list = () => screen.queryByRole('listbox', { name: 'People to mention' })

describe('MessageItem — in Pop (gh-31 Req 6, 11, decisions 16, 18)', () => {
  it('only a message that mentions the reader is a violet-shadowed card', () => {
    // The reader is Ada (`userId` is ADA throughout `renderItem`).
    const mine = rowFor(`<@${ADA}> a word`)
    expect(mine.article).toHaveClass('shadow-pop-accent', 'border-2', 'border-ink', 'rounded-xl', 'bg-surface')
    mine.unmount()

    // A mention of someone else: a mention is there, and it is not the reader's.
    const theirs = rowFor(`<@${GRACE}> a word`)
    expect(screen.getByText('@Grace Hopper')).toBeInTheDocument()
    expect(theirs.article).not.toHaveClass('shadow-pop-accent')
    theirs.unmount()

    const plain = rowFor('a word')
    expect(plain.article).not.toHaveClass('shadow-pop-accent')
  })

  it('shows the author’s initials beside the name', () => {
    const { article } = rowFor('hello')

    const initials = within(article).getByText('AL')
    expect(initials).toHaveAttribute('aria-hidden', 'true')
    // The name is its own element, and is exactly the name.
    expect(within(article).getByText('Ada Lovelace').textContent).toBe('Ada Lovelace')
  })
})

describe('MessageItem — mentions', () => {
  it('renders a token as @name', () => {
    const { container } = renderItem(`<@${GRACE}> can you look?`)

    expect(screen.getByText('@Grace Hopper')).toBeInTheDocument()
    expect(container).not.toHaveTextContent('<@')
  })

  it('the edit box shows @name', async () => {
    const { user } = renderItem(`<@${GRACE}> hi`)

    const box = await openEditor(user)

    expect(box).toHaveValue('@Grace Hopper hi')
  })

  it('Enter picks in the edit box and does not save', async () => {
    const { user, onEdit } = renderItem('hi')
    const box = await openEditor(user)
    await user.type(box, ' @al')
    await screen.findByRole('listbox', { name: 'People to mention' })

    await user.keyboard('{Enter}')

    expect(onEdit).not.toHaveBeenCalled()
    expect(box).toHaveValue('hi @Alan Turing ')
    expect(list()).not.toBeInTheDocument()
  })

  it('Escape in the edit box closes the list and keeps the edit open', async () => {
    const { user, onEdit } = renderItem('hi')
    const box = await openEditor(user)
    await user.type(box, ' @al')
    await screen.findByRole('listbox', { name: 'People to mention' })

    await user.keyboard('{Escape}')

    expect(list()).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Edit message' })).toHaveValue('hi @al')
    expect(onEdit).not.toHaveBeenCalled()

    // A second Escape, with no list to close, cancels the edit as it does today.
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: 'Edit message' })).not.toBeInTheDocument()
    expect(onEdit).not.toHaveBeenCalled()
  })

  it('saving sends the token', async () => {
    const { user, onEdit, message } = renderItem(`<@${GRACE}> hi`)
    const box = await openEditor(user)
    await user.type(box, ' there')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(onEdit).toHaveBeenCalledWith(`<@${GRACE}> hi there`, message.version)
  })

  it('an unknown token survives an edit', async () => {
    const { user, onEdit, message } = renderItem(`<@${STRANGER}> hi`)
    const box = await openEditor(user)
    expect(box).toHaveValue(`<@${STRANGER}> hi`)
    await user.type(box, '!')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(onEdit).toHaveBeenCalledWith(`<@${STRANGER}> hi!`, message.version)
  })
})
