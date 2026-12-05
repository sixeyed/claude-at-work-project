/**
 * The demo cycle rule (gh-51 Req 10, plan Task 5): a restart is a *different non-null* cycle
 * read while one is held. A first cycle is only recorded, and a null (the key absent, or R1
 * unreachable) changes nothing. Every test needs `./cycle`, so the red for the file is the
 * failed import.
 */

import { describe, expect, it } from 'vitest'

import { nextCycle } from './cycle'

describe('nextCycle', () => {
  it('a_first_cycle_is_recorded_without_a_restart', () => {
    expect(nextCycle(null, 'c1')).toEqual({ held: 'c1', restarted: false })
  })

  it('the_same_cycle_is_nothing', () => {
    expect(nextCycle('c1', 'c1')).toEqual({ held: 'c1', restarted: false })
  })

  it('a_different_cycle_is_a_restart', () => {
    expect(nextCycle('c1', 'c2')).toEqual({ held: 'c2', restarted: true })
  })

  it('null_keeps_the_held_cycle', () => {
    expect(nextCycle('c1', null)).toEqual({ held: 'c1', restarted: false })
  })

  it('null_with_nothing_held_is_nothing', () => {
    expect(nextCycle(null, null)).toEqual({ held: null, restarted: false })
  })
})
