/**
 * The session store is module state, so each test imports a fresh copy.
 * Auth is stubbed at the network edge, exactly as the app calls it.
 */

import { delay, http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { auth, AUTH_URL, requests, server } from '../../test/api'
import type { Profile, TokenPair, Workspace } from './api'

type SessionModule = typeof import('./session')

const HOME = 'workspace-home'
const AWAY = 'workspace-away'
const VERIFIER_KEY = 'collabhub.pkceVerifier'
const RETURN_KEY = 'collabhub.returnTo'

const PROFILE: Profile = {
  id: 'user-ada',
  email: 'ada@collabhub.example',
  displayName: 'Ada Lovelace',
  avatarAsset: null,
}
const WORKSPACES: Workspace[] = [
  { id: HOME, name: 'Home', role: 'owner' },
  { id: AWAY, name: 'Away', role: 'member' },
]

/** An unsigned token carrying a `wsp` claim — the SPA only ever reads it. */
function tokenFor(workspaceId: string, marker = 'a'): string {
  const payload = btoa(JSON.stringify({ wsp: workspaceId, marker }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return `header.${payload}.signature`
}

function pair(workspaceId: string, expiresIn = 900, marker = 'a'): TokenPair {
  return { accessToken: tokenFor(workspaceId, marker), tokenType: 'Bearer', expiresIn }
}

function signedInSession(session: SessionModule) {
  const state = session.snapshot()
  if (state.status !== 'signedIn') throw new Error(`expected signedIn, was ${state.status}`)
  return state.session
}

let session: SessionModule

beforeEach(async () => {
  vi.resetModules()
  session = await import('./session')
  auth.me(PROFILE)
  auth.workspaces(WORKSPACES)
})

afterEach(() => {
  vi.useRealTimers()
  window.sessionStorage.clear()
})

describe('restore', () => {
  it('starts out loading', () => {
    expect(session.snapshot()).toEqual({ status: 'loading' })
  })

  it('resumes a session from the refresh cookie', async () => {
    auth.refresh(pair(HOME))

    await session.restore()

    expect(signedInSession(session)).toEqual({
      accessToken: tokenFor(HOME),
      profile: PROFILE,
      workspaces: WORKSPACES,
      activeWorkspaceId: HOME,
      // gh-50: whether the token's `roles` holds `viewer`; an ordinary token's does not.
      readOnly: false,
    })
  })

  it('treats a refused refresh as a first visit, not an error', async () => {
    auth.problem('post', '/api/v1/auth/refresh', 401, { title: 'Unauthorized' })

    await session.restore()

    expect(session.snapshot()).toEqual({ status: 'signedOut', error: undefined })
  })
})

describe('subscribe', () => {
  it('tells a listener about every change until it unsubscribes', async () => {
    const listener = vi.fn()
    const unsubscribe = session.subscribe(listener)
    auth.problem('post', '/api/v1/auth/refresh', 401, { title: 'Unauthorized' })

    await session.restore()
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
    await session.signOut()
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('completeSignIn', () => {
  it('says why the identity provider refused, and forgets the verifier', async () => {
    window.sessionStorage.setItem(VERIFIER_KEY, 'verifier')

    const completed = await session.completeSignIn(new URLSearchParams('error=access_denied'))

    expect(completed).toBe(false)
    expect(session.snapshot()).toEqual({
      status: 'signedOut',
      error: 'Sign-in was declined at the identity provider.',
    })
    expect(window.sessionStorage.getItem(VERIFIER_KEY)).toBeNull()
  })

  it('names an error code it does not know rather than hiding it', async () => {
    await session.completeSignIn(new URLSearchParams('error=server_error'))

    expect(session.snapshot()).toEqual({
      status: 'signedOut',
      error: 'Sign-in failed (server_error).',
    })
  })

  it('refuses a code that arrived without this tab’s verifier', async () => {
    const completed = await session.completeSignIn(new URLSearchParams('code=abc'))

    expect(completed).toBe(false)
    expect(session.snapshot()).toEqual({
      status: 'signedOut',
      error: 'This sign-in was started in another tab.',
    })
  })

  it('spends the verifier once, clearing it before the exchange', async () => {
    window.sessionStorage.setItem(VERIFIER_KEY, 'the-verifier')
    let storedDuringExchange: string | null = 'not called'
    server.use(
      http.post(`${AUTH_URL}/api/v1/auth/token`, async ({ request }) => {
        storedDuringExchange = window.sessionStorage.getItem(VERIFIER_KEY)
        const body = (await request.json()) as Record<string, string>
        expect(body).toEqual({
          grantType: 'authorization_code',
          code: 'the-code',
          codeVerifier: 'the-verifier',
        })
        return HttpResponse.json(pair(HOME))
      }),
    )

    const completed = await session.completeSignIn(new URLSearchParams('code=the-code'))

    expect(completed).toBe(true)
    expect(storedDuringExchange).toBeNull()
    expect(signedInSession(session).activeWorkspaceId).toBe(HOME)
  })
})

describe('changeWorkspace', () => {
  it('adopts the token for the other workspace', async () => {
    auth.refresh(pair(HOME))
    await session.restore()
    auth.switchWorkspace(pair(AWAY))

    await session.changeWorkspace(AWAY)

    expect(signedInSession(session).activeWorkspaceId).toBe(AWAY)
    expect(requests().find((r) => r.url.pathname.endsWith('/switch-workspace'))?.body).toEqual({
      workspaceId: AWAY,
    })
  })

  it('signs out when the switch is refused', async () => {
    auth.refresh(pair(HOME))
    await session.restore()
    auth.problem('post', '/api/v1/auth/switch-workspace', 404, {
      title: 'Not found',
      detail: 'No such workspace.',
    })

    await session.changeWorkspace('nowhere')

    expect(session.snapshot()).toEqual({ status: 'signedOut', error: 'No such workspace.' })
  })
})

describe('signOut', () => {
  it('revokes the session on the server', async () => {
    auth.refresh(pair(HOME))
    await session.restore()
    auth.logout()

    await session.signOut()

    expect(session.snapshot()).toEqual({ status: 'signedOut', error: undefined })
    expect(requests().some((r) => r.url.pathname === '/api/v1/auth/logout')).toBe(true)
  })

  it('ends the local session even when revocation fails', async () => {
    auth.refresh(pair(HOME))
    await session.restore()
    auth.problem('post', '/api/v1/auth/logout', 500, { title: 'Internal error' })

    await session.signOut()

    expect(session.snapshot()).toEqual({ status: 'signedOut', error: undefined })
  })
})

describe('renewal', () => {
  it('renews a minute before the token expires', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    auth.refresh(pair(HOME, 120, 'first'))
    await session.restore()
    auth.refresh(pair(HOME, 120, 'renewed'))

    await vi.advanceTimersByTimeAsync(59_000)
    expect(signedInSession(session).accessToken).toBe(tokenFor(HOME, 'first'))

    await vi.advanceTimersByTimeAsync(1_000)
    await vi.waitFor(() =>
      expect(signedInSession(session).accessToken).toBe(tokenFor(HOME, 'renewed')),
    )
  })

  // Green at red, by design (gh-57 Req 5 leans on it): a renewal's `adopt` takes the workspace from
  // the token it was answered with, so another tab's switch reaches this one. It fails a
  // `session.ts` that kept the old workspace on renewal.
  it('a renewal answered in another workspace moves the session there', async () => {
    auth.refresh(pair(HOME))
    await session.restore()
    expect(signedInSession(session).activeWorkspaceId).toBe(HOME)
    auth.refresh(pair(AWAY))

    await session.restore()

    expect(signedInSession(session).activeWorkspaceId).toBe(AWAY)
    expect(signedInSession(session).accessToken).toBe(tokenFor(AWAY))
  })

  it('signs out when a renewal is refused, rather than retrying a spent token', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    auth.refresh(pair(HOME, 120))
    await session.restore()
    auth.problem('post', '/api/v1/auth/refresh', 401, { title: 'Unauthorized' })

    await vi.advanceTimersByTimeAsync(60_000)

    await vi.waitFor(() => expect(session.snapshot().status).toBe('signedOut'))
  })
})

describe('concurrent renewal', () => {
  const refreshes = () => requests().filter((r) => r.url.pathname === '/api/v1/auth/refresh')

  it('spends the refresh cookie once when two renewals overlap', async () => {
    // StrictMode runs the startup restore twice, and a timer renewal can fire
    // while a restore is still in flight. Rotation makes the second POST a
    // replay of a spent token, which the server treats as theft and answers by
    // revoking the session — so overlapping callers must share one request.
    auth.refresh(pair(HOME))

    await Promise.all([session.restore(), session.restore()])

    expect(refreshes()).toHaveLength(1)
    expect(signedInSession(session).accessToken).toBe(tokenFor(HOME))
  })

  it('asks again for a renewal that starts after the last one settled', async () => {
    auth.refresh(pair(HOME))

    await session.restore()
    await session.restore()

    expect(refreshes()).toHaveLength(2)
  })

  describe('with a workspace switch', () => {
    // Switching rotates the refresh cookie exactly as renewal does, so a switch
    // and a renewal in flight together are the same replay by another route.

    /** Answers both cookie-spending routes slowly, noting if two were ever open at once. */
    function answerSlowly(): { overlapped: boolean } {
      const seen = { overlapped: false }
      let open = 0
      const answer = (reply: TokenPair) => async () => {
        open += 1
        if (open > 1) seen.overlapped = true
        await delay(20)
        open -= 1
        return HttpResponse.json(reply)
      }
      server.use(
        http.post(`${AUTH_URL}/api/v1/auth/refresh`, answer(pair(HOME))),
        http.post(`${AUTH_URL}/api/v1/auth/switch-workspace`, answer(pair(AWAY))),
      )
      return seen
    }

    beforeEach(async () => {
      auth.refresh(pair(HOME))
      await session.restore()
    })

    it('waits for a renewal in flight before switching', async () => {
      const seen = answerSlowly()

      await Promise.all([session.restore(), session.changeWorkspace(AWAY)])

      expect(seen.overlapped).toBe(false)
      expect(signedInSession(session).activeWorkspaceId).toBe(AWAY)
    })

    it('lets a renewal that starts mid-switch share the switch', async () => {
      const seen = answerSlowly()

      await Promise.all([session.changeWorkspace(AWAY), session.restore()])

      expect(seen.overlapped).toBe(false)
      expect(signedInSession(session).activeWorkspaceId).toBe(AWAY)
    })
  })
})

describe('signIn', () => {
  it('keeps the verifier and sends the browser to Auth with its challenge', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })

    await session.signIn('dex')

    const verifier = window.sessionStorage.getItem(VERIFIER_KEY)
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/)
    const target = new URL(assign.mock.calls[0][0] as string)
    expect(target.pathname).toBe('/api/v1/auth/login/dex')
    expect(target.searchParams.get('codeChallengeMethod')).toBe('S256')
    expect(target.searchParams.get('codeChallenge')).toMatch(/^[A-Za-z0-9_-]{43}$/)
    vi.unstubAllGlobals()
  })

  it('remembers a safe return path, for the callback to go back to', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })

    await session.signIn('dex', '/settings')

    expect(window.sessionStorage.getItem(RETURN_KEY)).toBe('/settings')
    expect(assign).toHaveBeenCalledTimes(1)

    await session.signIn('dex', '/c/abc?message=m1')
    expect(window.sessionStorage.getItem(RETURN_KEY)).toBe('/c/abc?message=m1')
    vi.unstubAllGlobals()
  })

  it.each(['//evil.example', 'https://evil.example', '/\\evil', '/sign-in', '/auth/callback?code=x'])(
    'ignores an unsafe return path (%s) and still signs in',
    async (path) => {
      const assign = vi.fn()
      vi.stubGlobal('location', { ...window.location, assign })

      await session.signIn('dex', path)

      expect(window.sessionStorage.getItem(RETURN_KEY)).toBeNull()
      expect(assign).toHaveBeenCalledTimes(1)
      vi.unstubAllGlobals()
    },
  )

})

describe('takeReturnPath', () => {
  it('gives the stored path once, then /', () => {
    window.sessionStorage.setItem(RETURN_KEY, '/settings')

    expect(session.takeReturnPath()).toBe('/settings')
    expect(window.sessionStorage.getItem(RETURN_KEY)).toBeNull()
    expect(session.takeReturnPath()).toBe('/')
  })

  it('gives / when nothing was remembered', () => {
    expect(session.takeReturnPath()).toBe('/')
  })
})

/*
 * Demo mode (gh-50, Req 10; plan Task 5, decisions 16, 17, 18, 18a).
 *
 * A viewer token is an ordinary access token whose `roles` claim holds `viewer`; it comes
 * from `POST /auth/viewer` and spends no refresh cookie. The timings below are the 60 s
 * renewal margin on a 900 s token (840 000 ms) and the 5 000 ms retry.
 *
 * Fake time is `setTimeout` and `clearTimeout` only, as above. The network is real time, so
 * a boundary is checked by advancing the fake clock and then `pause`/`until` on the *real*
 * one, which moves nothing: `vi.waitFor` would advance the fake clock on each retry, past
 * the instant pinned.
 */

const realSetTimeout = globalThis.setTimeout

/** Real time passing, with the fake clock untouched. */
const pause = (ms: number) => new Promise<void>((resolve) => realSetTimeout(resolve, ms))

/** Wait on the real clock for `check` to hold; fails rather than hangs. */
async function until(check: () => boolean, ms = 3_000): Promise<void> {
  const deadline = Date.now() + ms
  while (!check()) {
    if (Date.now() > deadline) throw new Error('condition never held')
    await pause(10)
  }
}

/** A viewer's token: the same claims as any, with `roles: ['viewer']`. */
function viewerPair(workspaceId: string, expiresIn = 900, marker = 'v'): TokenPair {
  const payload = btoa(JSON.stringify({ wsp: workspaceId, marker, roles: ['viewer'] }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return { accessToken: `header.${payload}.signature`, tokenType: 'Bearer', expiresIn }
}

const viewerCalls = () => requests().filter((r) => r.url.pathname === '/api/v1/auth/viewer')
const refreshCalls = () => requests().filter((r) => r.url.pathname === '/api/v1/auth/refresh')
const viewerBodies = () => viewerCalls().map((r) => r.body)

/** The viewer route answering for whichever workspace it is asked, HOME by default. */
function answerViewers(): void {
  auth.viewer((body) => viewerPair(body.workspaceId ?? HOME))
}

function demoDeploy(): void {
  auth.config({ demoMode: true, cycleId: null })
}

/** One tick of the renewal timer for a 900 s token: 60 s before expiry. */
const RENEWAL_MS = 840_000

describe('demo mode', () => {
  it('start in demo mode takes a viewer token and never refreshes', async () => {
    demoDeploy()
    answerViewers()

    await session.start()

    expect(viewerBodies()).toEqual([{}])
    expect(refreshCalls()).toHaveLength(0)
    const current = signedInSession(session)
    expect(current.readOnly).toBe(true)
    expect(current.activeWorkspaceId).toBe(HOME)
    expect(session.inDemoMode()).toBe(true)
  })

  it('start with demo off restores as today', async () => {
    // The default `GET /auth/config` says `demoMode: false`.
    auth.refresh(pair(HOME))

    await session.start()

    expect(refreshCalls()).toHaveLength(1)
    expect(viewerCalls()).toHaveLength(0)
    expect(signedInSession(session).readOnly).toBe(false)
    expect(session.inDemoMode()).toBe(false)
  })

  it('start falls back to restore when the config cannot be read', async () => {
    // Decision 16: a normal deploy's start must be exactly what it was.
    auth.problem('get', '/api/v1/auth/config', 500, { title: 'Internal error' })
    auth.refresh(pair(HOME))

    await session.start()

    expect(refreshCalls()).toHaveLength(1)
    expect(viewerCalls()).toHaveLength(0)
    expect(signedInSession(session).activeWorkspaceId).toBe(HOME)
    expect(session.inDemoMode()).toBe(false)
  })

  it('a viewer token renews 60s before expiry for the same workspace', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    demoDeploy()
    auth.viewer((body) => viewerPair(body.workspaceId ?? HOME, 900))
    await session.start()
    expect(viewerCalls()).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(RENEWAL_MS - 1)
    await pause(100)
    expect(viewerCalls()).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(2)
    await until(() => viewerCalls().length === 2)
    expect(viewerBodies()[1]).toEqual({ workspaceId: HOME })
    expect(refreshCalls()).toHaveLength(0)
  })

  it('a failed viewer renewal keeps the session and retries after 5000ms', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    demoDeploy()
    answerViewers()
    await session.start()
    const seen: string[] = []
    session.subscribe(() => seen.push(session.snapshot().status))
    auth.problem('post', '/api/v1/auth/viewer', 500, { title: 'Internal error' })

    // Exactly the renewal's due time (the token lives 900 s, renewal 60 s before): the clock
    // stops at 840 000 when the timer fires, so the failure lands at a known fake instant and
    // the retry's 5 000 ms is measured from it. (An extra millisecond here would put the
    // failure at an unknown offset and make the 4 999 step below fire a correct retry early.)
    await vi.advanceTimersByTimeAsync(RENEWAL_MS)
    await until(() => viewerCalls().length === 2)
    await pause(100)
    // Still signed in, on the token it had.
    expect(signedInSession(session).activeWorkspaceId).toBe(HOME)
    answerViewers()

    await vi.advanceTimersByTimeAsync(4_999)
    await pause(100)
    expect(viewerCalls()).toHaveLength(2)

    await vi.advanceTimersByTimeAsync(1)
    await until(() => viewerCalls().length === 3)
    await until(() => seen.length > 0)
    expect(seen).not.toContain('signedOut')
    expect(session.snapshot().status).toBe('signedIn')
    expect(refreshCalls()).toHaveLength(0)
  })

  it('a failed first viewer token stays loading and retries', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    demoDeploy()
    auth.problem('post', '/api/v1/auth/viewer', 500, { title: 'Internal error' })

    void session.start()
    await until(() => viewerCalls().length === 1)
    await pause(100)
    expect(session.snapshot()).toEqual({ status: 'loading' })
    answerViewers()

    await vi.advanceTimersByTimeAsync(4_999)
    await pause(100)
    expect(viewerCalls()).toHaveLength(1)
    expect(session.snapshot().status).toBe('loading')

    await vi.advanceTimersByTimeAsync(2)
    await until(() => session.snapshot().status === 'signedIn')
    expect(signedInSession(session).readOnly).toBe(true)
    expect(refreshCalls()).toHaveLength(0)
  })

  it('switching workspace in demo asks for a viewer token there', async () => {
    demoDeploy()
    answerViewers()
    await session.start()

    await session.changeWorkspace(AWAY)

    expect(viewerBodies()).toEqual([{}, { workspaceId: AWAY }])
    expect(requests().some((r) => r.url.pathname.endsWith('/switch-workspace'))).toBe(false)
    expect(signedInSession(session).activeWorkspaceId).toBe(AWAY)
    expect(signedInSession(session).readOnly).toBe(true)
  })

  it('a refused switch in demo keeps the old session', async () => {
    // Decision 18: signing out is impossible in demo mode.
    demoDeploy()
    answerViewers()
    await session.start()
    auth.problem('post', '/api/v1/auth/viewer', 404, {
      title: 'Not found',
      detail: 'No such workspace.',
    })

    await session.changeWorkspace('nowhere')

    expect(viewerBodies()).toEqual([{}, { workspaceId: 'nowhere' }])
    expect(session.snapshot().status).toBe('signedIn')
    expect(signedInSession(session).activeWorkspaceId).toBe(HOME)
  })

  it('a switch requested during a viewer renewal lands in the new workspace', async () => {
    // Decision 18a, order 1: the switch waits for the renewal in flight and is adopted
    // last. A build that sends it past the renewal adopts AWAY, then HOME when it lands.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    demoDeploy()
    answerViewers()
    await session.start()
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let asked = 0
    // Installed after `start` resolves, so what is held is the renewal's request.
    auth.viewer(async (body) => {
      asked += 1
      const reply = viewerPair(body.workspaceId ?? HOME)
      if (asked === 1) await held
      return reply
    })

    await vi.advanceTimersByTimeAsync(RENEWAL_MS + 1)
    await until(() => viewerCalls().length === 2)
    const switching = session.changeWorkspace(AWAY)
    await pause(100)
    release()
    await switching
    await pause(100)

    expect(viewerBodies()).toEqual([{}, { workspaceId: HOME }, { workspaceId: AWAY }])
    expect(signedInSession(session).activeWorkspaceId).toBe(AWAY)
  })

  it('a renewal firing during a viewer switch joins it', async () => {
    // Decision 18a, order 2: no second request, and the switch's token is the one kept.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    demoDeploy()
    answerViewers()
    await session.start()
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let asked = 0
    auth.viewer(async (body) => {
      asked += 1
      const reply = viewerPair(body.workspaceId ?? HOME)
      if (asked === 1) await held
      return reply
    })
    const switching = session.changeWorkspace(AWAY)
    await until(() => viewerCalls().length === 2)

    await vi.advanceTimersByTimeAsync(RENEWAL_MS + 1)
    await pause(100)
    expect(viewerCalls()).toHaveLength(2)
    release()
    await switching
    await pause(100)

    expect(viewerBodies()).toEqual([{}, { workspaceId: AWAY }])
    expect(signedInSession(session).activeWorkspaceId).toBe(AWAY)
  })

  it('a successful switch cancels a pending retry', async () => {
    // The retry is on the renewal timer, so any `adopt` replaces it; and a retry that
    // captured HOME when scheduled would ask for it again.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    demoDeploy()
    answerViewers()
    await session.start()
    auth.problem('post', '/api/v1/auth/viewer', 500, { title: 'Internal error' })
    await vi.advanceTimersByTimeAsync(RENEWAL_MS + 1)
    await until(() => viewerCalls().length === 2)
    await pause(100)
    answerViewers()

    await vi.advanceTimersByTimeAsync(2_000)
    await session.changeWorkspace(AWAY)
    expect(signedInSession(session).activeWorkspaceId).toBe(AWAY)
    expect(viewerCalls()).toHaveLength(3)

    // Past where the retry was due (5 000 ms after the failure): nothing is sent.
    await vi.advanceTimersByTimeAsync(3_001)
    await pause(100)
    expect(viewerCalls()).toHaveLength(3)

    // The next request is AWAY's renewal, a full 840 000 ms after the switch.
    await vi.advanceTimersByTimeAsync(RENEWAL_MS - 3_001 + 1)
    await until(() => viewerCalls().length === 4)
    expect(viewerBodies()[3]).toEqual({ workspaceId: AWAY })
  })
})

/*
 * `restartViewer` (gh-51 Req 10, plan decision 29): after a new demo cycle the SPA asks for a
 * *bare* viewer token, so it lands in the workspace a bare request lands in, not the one the
 * visitor had switched to. It is queued like a switch in `spending`, and a failure keeps the
 * session. Same fake time and helpers as the demo block above.
 */
describe('restartViewer', () => {
  it('restart_viewer_asks_a_bare_token_and_lands_in_its_workspace', async () => {
    demoDeploy()
    answerViewers()
    await session.start()
    await session.changeWorkspace(AWAY)
    expect(signedInSession(session).activeWorkspaceId).toBe(AWAY)

    await session.restartViewer()

    // `{}`, not `{ workspaceId: AWAY }`: the answer's workspace is the server's default.
    expect(viewerBodies()).toEqual([{}, { workspaceId: AWAY }, {}])
    expect(signedInSession(session).activeWorkspaceId).toBe(HOME)
    expect(signedInSession(session).readOnly).toBe(true)
  })

  it('a_failed_restart_keeps_the_session', async () => {
    demoDeploy()
    answerViewers()
    await session.start()
    await session.changeWorkspace(AWAY)
    const seen: string[] = []
    session.subscribe(() => seen.push(session.snapshot().status))
    auth.problem('post', '/api/v1/auth/viewer', 500, { title: 'Internal error' })

    await session.restartViewer()

    // The positive: the restart did ask, and was refused.
    expect(viewerBodies()).toEqual([{}, { workspaceId: AWAY }, {}])
    expect(session.snapshot().status).toBe('signedIn')
    expect(signedInSession(session).activeWorkspaceId).toBe(AWAY)
    expect(seen).not.toContain('signedOut')
  })

  it('a_restart_waits_for_a_renewal_in_flight', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    demoDeploy()
    answerViewers()
    await session.start()
    await session.changeWorkspace(AWAY)
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let asked = 0
    // Installed after the switch, so what is held is the renewal's request.
    auth.viewer(async (body) => {
      asked += 1
      const reply = viewerPair(body.workspaceId ?? HOME)
      if (asked === 1) await held
      return reply
    })
    await vi.advanceTimersByTimeAsync(RENEWAL_MS + 1)
    await until(() => viewerCalls().length === 3)
    expect(viewerBodies()[2]).toEqual({ workspaceId: AWAY })

    const restarting = session.restartViewer()
    await pause(100)
    // Held behind the renewal: no request of its own yet. A build that does not queue sends it now.
    expect(viewerCalls()).toHaveLength(3)
    release()
    await restarting
    await pause(100)

    expect(viewerBodies()).toEqual([{}, { workspaceId: AWAY }, { workspaceId: AWAY }, {}])
    // The restart is adopted last: a build that overlapped them would end in AWAY.
    expect(signedInSession(session).activeWorkspaceId).toBe(HOME)
  })

  it('a_renewal_firing_during_a_restart_joins_it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    demoDeploy()
    answerViewers()
    await session.start()
    await session.changeWorkspace(AWAY)
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let asked = 0
    auth.viewer(async (body) => {
      asked += 1
      const reply = viewerPair(body.workspaceId ?? HOME)
      if (asked === 1) await held
      return reply
    })
    const restarting = session.restartViewer()
    await until(() => viewerCalls().length === 3)
    expect(viewerBodies()[2]).toEqual({})

    await vi.advanceTimersByTimeAsync(RENEWAL_MS + 1)
    await pause(100)
    // The renewal came due while the restart's request was held, and asked for nothing.
    expect(viewerCalls()).toHaveLength(3)
    release()
    await restarting
    await pause(100)

    expect(viewerBodies()).toEqual([{}, { workspaceId: AWAY }, {}])
    expect(signedInSession(session).activeWorkspaceId).toBe(HOME)
  })

  it('a_restart_with_demo_off_sends_nothing', async () => {
    // The default `GET /auth/config` says `demoMode: false`; the positive is the first test.
    auth.refresh(pair(AWAY))
    await session.start()
    expect(signedInSession(session).activeWorkspaceId).toBe(AWAY)

    await session.restartViewer()

    expect(viewerCalls()).toHaveLength(0)
    expect(refreshCalls()).toHaveLength(1) // `start()`'s own, none from the restart
    expect(signedInSession(session).activeWorkspaceId).toBe(AWAY)
  })
})

describe('updateProfile', () => {
  const RENAMED: Profile = { ...PROFILE, displayName: 'Ada New' }

  it('replaces the signed-in profile and tells listeners', async () => {
    auth.refresh(pair(HOME))
    await session.restore()
    const listener = vi.fn()
    session.subscribe(listener)

    session.updateProfile(RENAMED)

    const current = signedInSession(session)
    expect(current.profile).toEqual(RENAMED)
    expect(current.accessToken).toBe(tokenFor(HOME))
    expect(current.workspaces).toEqual(WORKSPACES)
    expect(current.activeWorkspaceId).toBe(HOME)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('does nothing when signed out, or for another user', async () => {
    const listener = vi.fn()
    session.subscribe(listener)

    session.updateProfile(RENAMED)
    expect(session.snapshot()).toEqual({ status: 'loading' })

    auth.refresh(pair(HOME))
    await session.restore()
    listener.mockClear()
    session.updateProfile({ ...RENAMED, id: 'user-grace', displayName: 'Gracie' })

    expect(signedInSession(session).profile).toEqual(PROFILE)
    expect(listener).not.toHaveBeenCalled()
  })

  it('outlives a switch whose profile read began before it', async () => {
    auth.refresh(pair(HOME))
    await session.restore()
    auth.switchWorkspace(pair(AWAY))
    let release!: (profile: Profile) => void
    const held = new Promise<Profile>((resolve) => {
      release = resolve
    })
    auth.meBy(() => held)
    const reads = () =>
      requests().filter((r) => r.method === 'GET' && r.url.pathname === '/api/v1/users/me').length
    const before = reads()

    const switching = session.changeWorkspace(AWAY)
    await vi.waitFor(() => expect(reads()).toBe(before + 1))
    session.updateProfile(RENAMED)
    release(PROFILE)
    await switching

    // The read was answered before the rename and says "Ada Lovelace".
    const current = signedInSession(session)
    expect(current.activeWorkspaceId).toBe(AWAY)
    expect(current.profile.displayName).toBe('Ada New')
  })

  it('does not freeze the name: a switch whose read begins after it adopts the server’s', async () => {
    auth.refresh(pair(HOME))
    await session.restore()
    session.updateProfile(RENAMED)
    auth.switchWorkspace(pair(AWAY))
    auth.me({ ...PROFILE, displayName: 'Ada Newer' })

    await session.changeWorkspace(AWAY)

    const current = signedInSession(session)
    expect(current.activeWorkspaceId).toBe(AWAY)
    expect(current.profile.displayName).toBe('Ada Newer')
  })
})
