/**
 * The picker's keyboard behaviour (gh-29 Req 1), through a bare textarea harness: the hook
 * is what decides whether a key is the picker's, so the harness only forwards keys and the
 * caret to it and records what its own Enter rule would have done (a send).
 *
 * The composers' wiring (Enter picks and does not send, in each real box) is proven in
 * `MessageComposer.mentions.test.tsx` and its siblings.
 */

import { screen } from '@testing-library/react'
import { useRef, useState } from 'react'
import { describe, expect, it } from 'vitest'

import { renderWithProviders } from '../../test/render'
import { MentionChannelContext, MentionDirectoryContext } from './MentionContext'
import { useMentionPicker } from './useMentionPicker'

const people = [
  { id: 'id-ada', name: 'Ada Lovelace' },
  { id: 'id-grace-h', name: 'Grace Hopper' },
  { id: 'id-grace-m', name: 'Grace Murray' },
  { id: 'id-alan', name: 'Alan Turing' },
]
const directory = { people, nameOf: (id: string) => people.find((p) => p.id === id)?.name }
const channel = { accessToken: 'token', workspaceId: 'ws', channelId: 'c1', kind: 'public' }

function Harness() {
  const [value, setValue] = useState('')
  const [sent, setSent] = useState('')
  const textarea = useRef<HTMLTextAreaElement>(null)
  const picker = useMentionPicker({ value, onChange: setValue, textarea })

  return (
    <>
      <textarea
        ref={textarea}
        aria-label="box"
        value={value}
        onChange={(event) => {
          setValue(event.target.value)
          picker.onCaret()
        }}
        onKeyUp={() => picker.onCaret()}
        onClick={() => picker.onCaret()}
        onKeyDown={(event) => {
          if (picker.onKeyDown(event)) return
          if (event.key === 'Enter') {
            event.preventDefault()
            setSent(value)
          }
        }}
      />
      <ul aria-label="options">
        {picker.open &&
          picker.options.map((option, index) => (
            <li key={option.id} aria-current={index === picker.active}>
              {option.name}
            </li>
          ))}
      </ul>
      <p role="status">{sent}</p>
    </>
  )
}

function renderBox() {
  const view = renderWithProviders(
    <MentionDirectoryContext.Provider value={directory}>
      <MentionChannelContext.Provider value={channel}>
        <Harness />
      </MentionChannelContext.Provider>
    </MentionDirectoryContext.Provider>,
  )
  return { ...view, box: screen.getByRole('textbox', { name: 'box' }) }
}

const options = () => screen.queryAllByRole('listitem').map((li) => li.textContent)
const active = () =>
  screen.getAllByRole('listitem').findIndex((li) => li.getAttribute('aria-current') === 'true')
const sent = () => screen.getByRole('status').textContent

describe('useMentionPicker', () => {
  it('opens on @ with the people who match, the first one active', async () => {
    const { user, box } = renderBox()

    await user.type(box, 'hi @gr')

    expect(options()).toEqual(['Grace Hopper', 'Grace Murray'])
    expect(active()).toBe(0)
  })

  it('arrows move and wrap', async () => {
    const { user, box } = renderBox()
    await user.type(box, '@gr')

    await user.keyboard('{ArrowDown}')
    expect(active()).toBe(1)
    await user.keyboard('{ArrowDown}')
    expect(active()).toBe(0)
    await user.keyboard('{ArrowUp}')
    expect(active()).toBe(1)
  })

  it('Enter inserts @Name and a space, and does not send', async () => {
    const { user, box } = renderBox()
    await user.type(box, 'hi @gr')

    await user.keyboard('{Enter}')

    expect(box).toHaveValue('hi @Grace Hopper ')
    expect(sent()).toBe('')
    expect(options()).toEqual([])
  })

  it('Tab inserts the active option', async () => {
    const { user, box } = renderBox()
    await user.type(box, 'hi @gr')
    await user.keyboard('{ArrowDown}')

    await user.keyboard('{Tab}')

    expect(box).toHaveValue('hi @Grace Murray ')
  })

  it('Escape closes and the next Enter is not handled', async () => {
    const { user, box } = renderBox()
    await user.type(box, '@gr')
    expect(options()).toHaveLength(2)

    await user.keyboard('{Escape}')
    expect(options()).toEqual([])
    expect(box).toHaveValue('@gr')

    await user.keyboard('{Enter}')
    expect(sent()).toBe('@gr')
  })

  it('with no matches nothing is handled', async () => {
    const { user, box } = renderBox()
    await user.type(box, '@zzz')

    await user.keyboard('{Enter}')

    expect(options()).toEqual([])
    expect(sent()).toBe('@zzz')
    expect(box).toHaveValue('@zzz')
  })

  it('a plain Enter with no @ is not handled', async () => {
    const { user, box } = renderBox()
    await user.type(box, 'hello')

    await user.keyboard('{Enter}')

    expect(sent()).toBe('hello')
  })
})
