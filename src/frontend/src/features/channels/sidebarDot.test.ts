/**
 * What the Show sidebar button's dot says (gh-41 Req 6): lime for a new mention, paper for
 * unread, none for nothing — and the button's name for each.
 */

import { describe, expect, it } from 'vitest'

import { showSidebarLabel, sidebarDot } from './sidebarDot'

const row = (id: string, unreadCount: number) => ({ id, unreadCount })

describe('sidebarDot', () => {
  it('a new mention is lime, even with unread messages too', () => {
    expect(sidebarDot(1, [row('a', 3)], null)).toBe('mention')
    // The positive half: the same unread row alone is the paper dot.
    expect(sidebarDot(0, [row('a', 3)], null)).toBe('unread')
  })

  it('unread is paper when there are no new mentions', () => {
    expect(sidebarDot(0, [row('a', 0), row('b', 2)], null)).toBe('unread')
    // A DM is a row of the same list: nothing in this rule tells it from a channel.
    expect(sidebarDot(0, [row('dm-1', 1)], null)).toBe('unread')
  })

  it('the channel being read does not count', () => {
    expect(sidebarDot(0, [row('a', 4)], 'a')).toBeNull()
    expect(sidebarDot(0, [row('a', 4), row('b', 1)], 'a')).toBe('unread')
  })

  it('nothing new is no dot, and nothing loaded is no dot', () => {
    expect(sidebarDot(0, [row('a', 0), row('b', 0)], null)).toBeNull()
    expect(sidebarDot(undefined, undefined, null)).toBeNull()
  })

  it('each dot names the button', () => {
    expect(showSidebarLabel(null)).toBe('Show sidebar')
    expect(showSidebarLabel('mention')).toBe('Show sidebar, new mentions')
    expect(showSidebarLabel('unread')).toBe('Show sidebar, unread messages')
  })
})
