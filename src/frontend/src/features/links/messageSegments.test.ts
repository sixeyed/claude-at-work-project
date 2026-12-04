/**
 * Where a message body's links are (gh-40 Req 7, 8, 9; plan decisions 9–12).
 *
 * `segmentBody` is a pure scanner, so every rule is a body in and a segment array out,
 * compared whole. Each "is not a link" case sits in a body that also holds a link the
 * scanner must find, so a scanner that finds nothing at all cannot pass it.
 */

import { describe, expect, it } from 'vitest'

import { linkTarget, segmentBody } from './messageSegments'

const GRACE = '0199a000-0000-7000-8000-00000000a002'

const text = (value: string) => ({ kind: 'text', text: value }) as const
const link = (url: string) => ({ kind: 'link', url }) as const
const mention = (userId: string) => ({ kind: 'mention', userId }) as const

describe('segmentBody', () => {
  it('a body with no URL is one text segment', () => {
    expect(segmentBody('just some words')).toEqual([text('just some words')])
  })

  it('http and https URLs are links, with the text around them kept', () => {
    expect(segmentBody('see http://a.example and https://b.example/x ok')).toEqual([
      text('see '),
      link('http://a.example'),
      text(' and '),
      link('https://b.example/x'),
      text(' ok'),
    ])
  })

  it('an uppercase scheme is a link, shown as written', () => {
    expect(segmentBody('go HTTPS://A.EXAMPLE/x now')).toEqual([
      text('go '),
      link('HTTPS://A.EXAMPLE/x'),
      text(' now'),
    ])
  })

  it('no other scheme is a link, and an https one beside them still is', () => {
    const others = 'javascript:alert(1) data:text/html,x mailto:a@b.example ftp://a.example www.example.com example.com '

    expect(segmentBody(`${others}https://ok.example`)).toEqual([text(others), link('https://ok.example')])
  })

  it('a scheme glued to a word is text, after a bracket it is a link', () => {
    expect(segmentBody('xhttps://a.example')).toEqual([text('xhttps://a.example')])
    expect(segmentBody('(https://a.example)')).toEqual([text('('), link('https://a.example'), text(')')])
  })

  it('a bare scheme is text', () => {
    expect(segmentBody('https://')).toEqual([text('https://')])
    expect(segmentBody('https:// x')).toEqual([text('https:// x')])
  })

  it.each(['.', ',', ';', ':', '!', '?', "'", '"'])(
    'a trailing %s is left out of the link and shown as text',
    (mark) => {
      expect(segmentBody(`see https://a.example/docs${mark} next`)).toEqual([
        text('see '),
        link('https://a.example/docs'),
        text(`${mark} next`),
      ])
    },
  )

  it('marks inside the URL stay', () => {
    expect(segmentBody('https://a.example/a.b,c?d=e:f!g')).toEqual([link('https://a.example/a.b,c?d=e:f!g')])
  })

  it('several trailing marks all go', () => {
    expect(segmentBody('https://a.example/x?!.')).toEqual([link('https://a.example/x'), text('?!.')])
  })

  it('a trailing ) goes unless the URL has a (', () => {
    expect(segmentBody('(see https://a.example/x)')).toEqual([
      text('(see '),
      link('https://a.example/x'),
      text(')'),
    ])
    expect(segmentBody('https://en.wikipedia.org/wiki/Foo_(bar)')).toEqual([
      link('https://en.wikipedia.org/wiki/Foo_(bar)'),
    ])
    expect(segmentBody('https://a.example/x).')).toEqual([link('https://a.example/x'), text(').')])
  })

  it('a URL ends at whitespace: a space, a tab and a newline', () => {
    expect(
      segmentBody('https://a.example/1 https://a.example/2\thttps://a.example/3\nhttps://a.example/4'),
    ).toEqual([
      link('https://a.example/1'),
      text(' '),
      link('https://a.example/2'),
      text('\t'),
      link('https://a.example/3'),
      text('\n'),
      link('https://a.example/4'),
    ])
  })

  it('backticks: a pair on one line and a triple block keep URLs as text, and a URL after them is a link', () => {
    expect(segmentBody('`https://a.example`')).toEqual([text('`https://a.example`')])

    const block = 'before\n```\nhttps://a.example/in\n```\n'
    expect(segmentBody(`${block}https://a.example/out`)).toEqual([text(block), link('https://a.example/out')])

    expect(segmentBody('`https://a.example/in` then https://a.example/out')).toEqual([
      text('`https://a.example/in` then '),
      link('https://a.example/out'),
    ])
  })

  it('an unpaired backtick changes nothing', () => {
    expect(segmentBody('`https://a.example')).toEqual([text('`'), link('https://a.example')])
    // A pair split across a newline is not a pair.
    expect(segmentBody('a `https://a.example/1 b\nc` d')).toEqual([
      text('a `'),
      link('https://a.example/1'),
      text(' b\nc` d'),
    ])
    expect(segmentBody('x ```\nhttps://a.example/1')).toEqual([text('x ```\n'), link('https://a.example/1')])
  })

  it('a mention beside a link', () => {
    expect(segmentBody(`<@${GRACE.toUpperCase()}> see https://a.example`)).toEqual([
      mention(GRACE),
      text(' see '),
      link('https://a.example'),
    ])
  })

  it('a URL ends at a mention token', () => {
    expect(segmentBody(`https://a.example/<@${GRACE}>`)).toEqual([link('https://a.example/'), mention(GRACE)])
  })

  it('a token inside backticks is still a mention, and a URL beside it stays text', () => {
    expect(segmentBody(`\`<@${GRACE}> https://a.example\``)).toEqual([
      text('`'),
      mention(GRACE),
      text(' https://a.example`'),
    ])
  })

  it('text is merged, never empty', () => {
    expect(segmentBody('a `b` c')).toEqual([text('a `b` c')])
    expect(segmentBody('')).toEqual([])
  })
})

describe('linkTarget', () => {
  const origin = 'https://collabhub.example'

  it('this origin is internal, with path, query and hash', () => {
    expect(linkTarget(`${origin}/c/x?message=y#z`, origin)).toEqual({
      kind: 'internal',
      to: '/c/x?message=y#z',
    })
  })

  it('this origin is read from the window when none is given', () => {
    expect(linkTarget(`${window.location.origin}/d/abc`)).toEqual({ kind: 'internal', to: '/d/abc' })
  })

  it.each([
    ['another port', 'https://collabhub.example:8443/d/a'],
    ['another scheme', 'http://collabhub.example/d/a'],
    ['another host', 'https://preview.collabhub.example/d/a'],
  ])('%s is external, kept as written', (_, url) => {
    expect(linkTarget(url, origin)).toEqual({ kind: 'external', href: url })
  })

  // A path that starts `//` (or `/\`, which `new URL` reads the same) would be taken by the
  // router for another host; such a URL is opened as an external link, as written.
  it.each([
    ['a doubled slash', 'https://collabhub.example//evil.example/x'],
    ['a slash and a backslash', 'https://collabhub.example/\\evil.example/x'],
  ])('this origin with %s path is external, kept as written', (_, url) => {
    expect(linkTarget(url, origin)).toEqual({ kind: 'external', href: url })
  })

  it('this origin with an ordinary path is still internal (the positive for the two above)', () => {
    expect(linkTarget('https://collabhub.example/d/a', origin)).toEqual({
      kind: 'internal',
      to: '/d/a',
    })
  })
})
