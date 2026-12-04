/**
 * The keys of the panels work (gh-41 Req 5, 10): where a page key takes a list, which focus
 * answers it, what a composer hands on, and the sidebar chord.
 *
 * Pure: an event is a plain object, a target a real element in a detached tree.
 */

import { describe, expect, it } from 'vitest'

import { composerPageKey, isSidebarChord, listPageKey, pageTarget } from './keys'

const none = { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }

function event(key: string, target: EventTarget | null, mods: Partial<typeof none> = {}) {
  return { key, ...none, ...mods, target }
}

/** A list with a button, a text field, a menu and a dialog inside it, attached to the document. */
function build() {
  const list = document.createElement('div')
  list.innerHTML = `
    <button id="plain">more</button>
    <textarea id="area"></textarea>
    <input id="field" />
    <div id="editable" contenteditable="true"></div>
    <div role="menu"><button id="inMenu">item</button></div>
    <div role="dialog"><button id="inDialog">ok</button></div>`
  document.body.append(list)
  const get = (id: string) => list.querySelector(`#${id}`) as HTMLElement
  return { list, get, done: () => list.remove() }
}

describe('pageTarget', () => {
  const el = (scrollTop: number) => ({ scrollTop, clientHeight: 400, scrollHeight: 2000 })

  it('pages by seven-eighths and clamps at both ends', () => {
    expect(pageTarget('PageDown', el(0))).toBe(350)
    expect(pageTarget('PageDown', el(1500))).toBe(1600)
    expect(pageTarget('PageUp', el(1000))).toBe(650)
    expect(pageTarget('PageUp', el(100))).toBe(0)
    expect(pageTarget('Home', el(1000))).toBe(0)
    expect(pageTarget('End', el(1000))).toBe(1600)
    expect(pageTarget('ArrowDown', el(1000))).toBeNull()
  })
})

describe('listPageKey', () => {
  it('a list answers page keys from itself and from a button in it', () => {
    const { list, get, done } = build()

    expect(listPageKey(event('PageDown', list))).toBe('PageDown')
    expect(listPageKey(event('Home', get('plain')))).toBe('Home')
    expect(listPageKey(event('ArrowDown', list))).toBeNull()
    done()
  })

  it('a list leaves page keys to a text field, a menu and a dialog', () => {
    const { get, done } = build()

    for (const id of ['area', 'field', 'editable', 'inMenu', 'inDialog']) {
      expect(listPageKey(event('PageDown', get(id))), id).toBeNull()
    }
    // The positive half: the same key from a plain button in the same list is answered.
    expect(listPageKey(event('PageDown', get('plain')))).toBe('PageDown')
    done()
  })

  it('a list ignores a page key with a modifier, each modifier alone', () => {
    const { list, done } = build()

    for (const mod of ['shiftKey', 'ctrlKey', 'altKey', 'metaKey'] as const) {
      expect(listPageKey(event('PageDown', list, { [mod]: true })), mod).toBeNull()
    }
    expect(listPageKey(event('PageDown', list))).toBe('PageDown')
    done()
  })
})

describe('composerPageKey', () => {
  it('a composer pages the list with PageUp and PageDown only, and not while the picker is open', () => {
    const { get, done } = build()
    const typing = get('area')

    expect(composerPageKey(event('PageUp', typing), false)).toBe('PageUp')
    expect(composerPageKey(event('PageDown', typing), false)).toBe('PageDown')
    expect(composerPageKey(event('Home', typing), false)).toBeNull()
    expect(composerPageKey(event('End', typing), false)).toBeNull()
    expect(composerPageKey(event('PageDown', typing), true)).toBeNull()
    done()
  })
})

describe('isSidebarChord', () => {
  it('is backslash with Ctrl or Meta, and nothing else', () => {
    const t = document.body

    expect(isSidebarChord(event('\\', t, { ctrlKey: true }))).toBe(true)
    expect(isSidebarChord(event('\\', t, { metaKey: true }))).toBe(true)
    expect(isSidebarChord(event('\\', t))).toBe(false)
    expect(isSidebarChord(event('\\', t, { ctrlKey: true, altKey: true }))).toBe(false)
    expect(isSidebarChord(event('\\', t, { ctrlKey: true, shiftKey: true }))).toBe(false)
    expect(isSidebarChord(event('|', t, { ctrlKey: true }))).toBe(false)
    expect(isSidebarChord({ ...event('\\', t, { ctrlKey: true }), repeat: true })).toBe(false)
  })
})
