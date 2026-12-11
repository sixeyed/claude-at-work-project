import { describe, expect, it } from 'vitest'

import { appVersionFrom, baseUrlFrom, CANVAS_URL } from './config'

describe('CANVAS_URL', () => {
  it('falls back to the dev address', () => {
    expect(CANVAS_URL).toBe('http://localhost:8003')
  })
})

describe('baseUrlFrom', () => {
  it('falls back to the dev address when the variable was never set', () => {
    expect(baseUrlFrom(undefined, 'http://localhost:8001')).toBe('http://localhost:8001')
  })

  it('keeps an empty value, so every call is relative to the page origin', () => {
    expect(baseUrlFrom('', 'http://localhost:8001')).toBe('')
  })

  it('uses a value that was set', () => {
    expect(baseUrlFrom('http://localhost:8011', 'http://localhost:8001')).toBe(
      'http://localhost:8011',
    )
  })

  it('drops a trailing slash, which would otherwise double up before /api', () => {
    expect(baseUrlFrom('http://auth.example/', 'http://localhost:8001')).toBe('http://auth.example')
  })
})

describe('appVersionFrom', () => {
  it('shows the version the image was built as — a release tag', () => {
    expect(appVersionFrom('v0.3.0')).toBe('v0.3.0')
  })

  it('shows a commit build as built — its short SHA', () => {
    expect(appVersionFrom('6406e26b1a2c-dirty')).toBe('6406e26b1a2c-dirty')
  })

  it('says dev when nothing was set — the dev server, Vitest, a bare docker build', () => {
    expect(appVersionFrom(undefined)).toBe('dev')
    expect(appVersionFrom('')).toBe('dev')
    expect(appVersionFrom('  ')).toBe('dev')
  })
})
