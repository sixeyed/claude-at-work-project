/**
 * Where a workspace switch from a channel page lands (gh-57 Req 2 and 3; plan decision 12): the
 * channel named exactly `general`, else `/`. A pure rule over the list the sidebar already holds.
 */

import { describe, expect, it } from 'vitest'

import { aChannel } from '../../test/factories'
import { landingPath } from './workspaceLanding'

describe('landingPath', () => {
  it('lands on the channel named general, not the first', () => {
    const random = aChannel({ id: 'channel-random', name: 'random' })
    const general = aChannel({ id: 'channel-general', name: 'general' })

    // `random` is first: a "first channel" build lands there.
    expect(landingPath([random, general])).toBe('/c/channel-general')
    // The positive for the order: the same two the other way round give the same answer.
    expect(landingPath([general, random])).toBe('/c/channel-general')
  })

  it('a near name is not general', () => {
    const near = ['General', 'general-chat', 'generally', ' general'].map((name, n) =>
      aChannel({ id: `channel-near-${n}`, name }),
    )

    expect(landingPath(near)).toBe('/')
    // The positive: the exact name among the same near ones is found.
    const exact = aChannel({ id: 'channel-exact', name: 'general' })
    expect(landingPath([...near, exact])).toBe('/c/channel-exact')
  })

  it('an empty list lands on root', () => {
    expect(landingPath([])).toBe('/')
  })
})
