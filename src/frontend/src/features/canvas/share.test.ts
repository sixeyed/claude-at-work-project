/**
 * The Share dialog's rules, without the dialog (gh-40 Req 2, 3, 4, 5; plan decisions 17–20).
 *
 * `shareTargets` is a pure function over the channel list the sidebar already loads; it is
 * given a literal name lookup, so nothing here depends on the workspace directory.
 */

import { describe, expect, it } from 'vitest'

import type { Channel } from '../../lib/api/messaging'
import { aChannel, aMessage } from '../../test/factories'
import { asSocket, FakeSocket } from '../../test/socket'
import { shareSend, shareTargets, shareText } from './share'

const names: Record<string, string> = {
  'user-grace': 'Grace Hopper',
  'user-amy': 'Amy Adams',
  'user-zed': 'Zed Zebra',
}
const nameFor = (userId: string) => names[userId] ?? userId

const general = aChannel({ id: 'c-general', name: 'general', myRole: 'admin' })
const random = aChannel({ id: 'c-random', name: 'random', myRole: null })
const secret = aChannel({ id: 'c-secret', name: 'secret', kind: 'private', myRole: 'member' })
const member = aChannel({ id: 'c-member', name: 'product-design', myRole: 'member' })
const dmGrace = aChannel({
  id: 'dm-grace',
  name: 'dm:a:b',
  kind: 'dm',
  dmPartnerId: 'user-grace',
  myRole: 'member',
})

const ids = (channels: Channel[]) => channels.map((c) => c.id)

describe('shareTargets', () => {
  it("lists memberships only: admin, member, a private channel I'm in and a DM, never a public channel with myRole null", () => {
    const all = [general, member, secret, dmGrace, random]

    expect(ids(shareTargets(all, '', null, nameFor))).toEqual([
      'c-general',
      'c-member',
      'c-secret',
      'dm-grace',
    ])

    // Each kind flipped alone: the same list with that one not a member leaves it out.
    for (const channel of [general, member, secret, dmGrace]) {
      const without = all.map((c) => (c.id === channel.id ? { ...c, myRole: null } : c))
      expect(ids(shareTargets(without, '', null, nameFor))).not.toContain(channel.id)
      expect(shareTargets(without, '', null, nameFor)).toHaveLength(3)
    }
  })

  it("lists channels in the order given, then DMs by the partner's name", () => {
    const dmZed = aChannel({ id: 'dm-zed', kind: 'dm', dmPartnerId: 'user-zed', myRole: 'member' })
    const dmAmy = aChannel({ id: 'dm-amy', kind: 'dm', dmPartnerId: 'user-amy', myRole: 'member' })
    const zeta = aChannel({ id: 'c-zeta', name: 'zeta', myRole: 'member' })
    const alpha = aChannel({ id: 'c-alpha', name: 'alpha', myRole: 'member' })

    expect(ids(shareTargets([dmZed, zeta, dmAmy, alpha], '', null, nameFor))).toEqual([
      'c-zeta',
      'c-alpha',
      'dm-amy',
      'dm-zed',
    ])
  })

  it('the filter is a case-insensitive substring of the title', () => {
    const all = [general, member, dmGrace]

    expect(ids(shareTargets(all, 'GEN', null, nameFor))).toEqual(['c-general'])
    expect(ids(shareTargets(all, '#gen', null, nameFor))).toEqual(['c-general'])
    // A substring, not a prefix: it finds the middle of `#product-design`.
    expect(ids(shareTargets(all, 'design', null, nameFor))).toEqual(['c-member'])
    expect(ids(shareTargets(all, 'grace', null, nameFor))).toEqual(['dm-grace'])
    expect(shareTargets(all, 'zzz', null, nameFor)).toEqual([])
  })

  it('the chosen channel stays listed when the filter hides it, and an unchosen one it hides is gone', () => {
    const all = [general, member]

    expect(ids(shareTargets(all, 'gen', null, nameFor))).toEqual(['c-general'])
    expect(ids(shareTargets(all, 'gen', 'c-member', nameFor))).toEqual(['c-general', 'c-member'])
  })

  it('a chosen id the list lacks lists nothing extra, and nor does a channel I am not in', () => {
    const all = [general, random]

    expect(ids(shareTargets(all, '', 'c-missing', nameFor))).toEqual(['c-general'])
    expect(ids(shareTargets(all, '', 'c-random', nameFor))).toEqual(['c-general'])
  })
})

describe('shareText', () => {
  it('is the name, a space, and the absolute link', () => {
    expect(shareText('Homepage', 'abc', 'https://preview.example')).toBe(
      'Homepage https://preview.example/d/abc',
    )
    expect(shareText('Homepage', 'abc')).toBe(`Homepage ${window.location.origin}/d/abc`)
  })
})

describe('shareSend', () => {
  const payload = { channelId: 'c-general', body: 'Homepage https://a.example/d/abc' }

  it('with no socket rejects "Not connected. Try again in a moment."', async () => {
    await expect(shareSend(null, payload)).rejects.toThrow('Not connected. Try again in a moment.')
  })

  it('with a socket that is not connected rejects the same, and emits nothing', async () => {
    const fake = new FakeSocket('t')
    fake.onEmit('send_message', () => ({ ok: true, data: aMessage() }))
    expect(fake.connected).toBe(false)

    await expect(shareSend(asSocket(fake), payload)).rejects.toThrow('Not connected. Try again in a moment.')

    expect(fake.emitted).toEqual([])
  })

  it("on a connected socket emits send_message {channelId, body} and resolves with the ack's message", async () => {
    const message = aMessage({ channelId: 'c-general', body: payload.body })
    const fake = new FakeSocket('t')
    fake.serverConnect()
    fake.onEmit('send_message', () => ({ ok: true, data: message }))

    await expect(shareSend(asSocket(fake), payload)).resolves.toEqual(message)

    expect(fake.emitted).toHaveLength(1)
    expect(fake.emitted[0].event).toBe('send_message')
    // Top level: no `threadRootId` key at all.
    expect(fake.emitted[0].args).toStrictEqual([payload])
  })
})
