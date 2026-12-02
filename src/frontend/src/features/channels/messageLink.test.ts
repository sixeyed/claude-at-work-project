/**
 * The link to a message (gh-19 Req 1): the format is a contract the assistant will
 * cite sources with, so both shapes are pinned exactly, as literals.
 */

import { describe, expect, it } from 'vitest'

import { absoluteMessageLink, messageLink } from './messageLink'

const CHANNEL = '0199a000-0000-7000-8000-0000000000c1'
const MESSAGE = '0199a000-0000-7000-8000-0000000000a1'
const ROOT = '0199a000-0000-7000-8000-0000000000b1'

describe('messageLink', () => {
  it('a top-level message links to its channel', () => {
    expect(messageLink({ id: MESSAGE, channelId: CHANNEL, threadRootId: null })).toBe(
      `/c/${CHANNEL}?message=${MESSAGE}`,
    )
  })

  it('a reply links through its root', () => {
    expect(messageLink({ id: MESSAGE, channelId: CHANNEL, threadRootId: ROOT })).toBe(
      `/c/${CHANNEL}?thread=${ROOT}&message=${MESSAGE}`,
    )
  })
})

describe('absoluteMessageLink', () => {
  it('the absolute link is the origin and the path, nothing else', () => {
    const top = { id: MESSAGE, channelId: CHANNEL, threadRootId: null }
    const reply = { id: MESSAGE, channelId: CHANNEL, threadRootId: ROOT }

    expect(absoluteMessageLink(top, 'https://pr-19.collabhub.test')).toBe(
      `https://pr-19.collabhub.test/c/${CHANNEL}?message=${MESSAGE}`,
    )
    expect(absoluteMessageLink(reply, 'https://pr-19.collabhub.test')).toBe(
      `https://pr-19.collabhub.test/c/${CHANNEL}?thread=${ROOT}&message=${MESSAGE}`,
    )
  })
})
