import { useEffect, useLayoutEffect } from 'react'
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'

import { Button } from './components/Button'
import { WarningIcon } from './components/icons'
import { Wordmark } from './components/Wordmark'
import { DesignsPage } from './features/canvas/DesignsPage'
import { DesignView } from './features/canvas/DesignView'
import { ChannelView } from './features/channels/ChannelView'
import { ChatLayout } from './features/channels/ChatLayout'
import { useChannels } from './features/channels/useChannels'
import { WorkspaceLanding } from './features/channels/SwitchLanding'
import { useSwitchedAway } from './features/channels/useSwitchedAway'
import { landingPath } from './features/channels/workspaceLanding'
import { DemoRestartedNotice } from './features/demo/DemoRestartedNotice'
import { useDemoCycle } from './features/demo/useDemoCycle'
import { MentionsPage } from './features/mentions/MentionsPage'
import { SearchPage } from './features/search/SearchPage'
import { SettingsPage } from './features/settings/SettingsPage'
import * as session from './lib/auth/session'
import { useSession } from './lib/auth/useSession'
import { useNarrow } from './lib/layout/useNarrow'

/**
 * Routes and the guard that decides which of them a visitor may see.
 *
 * The guard is one component rather than a check repeated in each page: a
 * signed-out user reaching a channel by pasting its URL has to land on sign-in,
 * and that has to be true for every protected route including the ones a later
 * slice adds.
 */

/** The route a redirect to sign-in carried in its state, if it carried one. */
function returnTarget(routerState: unknown): string | undefined {
  if (typeof routerState !== 'object' || routerState === null || !('from' in routerState)) return
  return typeof routerState.from === 'string' ? routerState.from : undefined
}

function SignIn() {
  const state = useSession()
  const from = returnTarget(useLocation().state)

  // Without this the sign-in form paints for one frame while the session is
  // still restoring from the refresh cookie, and a returning user sees a flash
  // of "sign in" before being redirected home.
  if (state.status === 'loading') return <Loading />
  if (state.status === 'signedIn') return <Navigate to="/" replace />

  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col justify-center p-(--gutter)">
      <div className="flex flex-col gap-4 rounded-xl border-2 border-ink bg-surface p-8 shadow-pop-lg">
        <div className="flex items-center gap-3">
          <Wordmark />
          <h1 className="font-display text-heading-xl font-extrabold tracking-[-0.03em] text-ink">CollabHub</h1>
        </div>
        <p className="text-ink-muted">Sign in with your CollabHub account.</p>
        {state.status === 'signedOut' && state.error && (
          // Pop's error look, as `ProblemBanner`: an outline and an icon, never a fill alone.
          <p
            data-testid="sign-in-error"
            role="alert"
            className="flex items-start gap-2 rounded-lg border-2 border-danger bg-surface px-3 py-2 text-sm text-danger"
          >
            <WarningIcon />
            <span>{state.error}</span>
          </p>
        )}
        <Button data-testid="sign-in" onClick={() => void session.signIn('dex', from)}>
          Sign in
        </Button>
      </div>
    </main>
  )
}

/**
 * Where the Auth service sends the browser once identity is established.
 *
 * The code in the query string is spent exactly once. React's StrictMode runs
 * effects twice in development, so the guard against a second exchange lives in
 * the store (it clears the verifier before spending it) rather than here — an
 * effect cleanup would not be enough.
 */
function Callback() {
  const [query] = useSearchParams()
  const navigate = useNavigate()

  useEffect(() => {
    void session.completeSignIn(query).then((signedIn) => {
      // Back to the route the visitor first asked for, if they were sent here from one.
      // In the demo there is no sign-in to return to: the viewer's session stands, and `/`
      // takes it to `#general` (decision 23a).
      const failed = session.inDemoMode() ? '/' : '/sign-in'
      navigate(signedIn ? session.takeReturnPath() : failed, { replace: true })
    })
  }, [query, navigate])

  return <Loading label="Signing you in…" />
}

function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <p data-testid="app-loading" className="p-8 font-bold text-ink-muted">
      {label}
    </p>
  )
}

/** Renders the chat shell for a signed-in user, or sends them to sign in. */
function Protected({ children }: { children: React.ReactNode }) {
  const state = useSession()
  const location = useLocation()

  if (state.status === 'loading') return <Loading />
  // Remember where they were going: the sign-in page hands it to `signIn`, and the
  // callback sends them back to it.
  if (state.status === 'signedOut') {
    return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search }} />
  }

  return <ChatLayout current={state.session}>{children}</ChatLayout>
}

/**
 * `/`: Pick a channel — except for a viewer, who is taken to `#general` (decision 19), the
 * channel the demo opens in. The first page of the channel list is the one the sidebar
 * already holds, so this costs no request. None named `general` is left on Pick a channel.
 */
function Home() {
  const state = useSession()
  const session = state.status === 'signedIn' ? state.session : null
  const channels = useChannels(session?.accessToken ?? '', session?.activeWorkspaceId ?? null)
  if (!session?.readOnly) return <NoChannelSelected />
  if (channels.isPending) return null
  const landing = landingPath(channels.data ?? [])
  return landing === '/' ? <NoChannelSelected /> : <Navigate to={landing} replace />
}

function NoChannelSelected() {
  return (
    <p data-testid="no-channel-selected" className="p-(--gutter) text-sm text-ink-muted">
      Pick a channel, or create one.
    </p>
  )
}

function NotFound() {
  return <p className="p-8 font-display text-heading font-extrabold text-ink">No such page.</p>
}

function ChannelRoute() {
  const state = useSession()
  const switchedAway = useSwitchedAway(
    state.status === 'signedIn' ? state.session.activeWorkspaceId : null,
  )
  if (state.status !== 'signedIn') return null
  // The workspace changed under this address: the channel belongs to the old one, so it is
  // never asked for under the new token. The landing replaces the address.
  if (switchedAway) {
    return (
      <WorkspaceLanding
        accessToken={state.session.accessToken}
        workspaceId={state.session.activeWorkspaceId}
      />
    )
  }
  return (
    <ChannelView
      accessToken={state.session.accessToken}
      workspaceId={state.session.activeWorkspaceId}
      // Who is signed in, so a message row can tell its own words from
      // someone else's. Nothing below this point had any way to know.
      userId={state.session.profile.id}
    />
  )
}

function SearchRoute() {
  const state = useSession()
  if (state.status !== 'signedIn') return null
  return (
    <SearchPage
      accessToken={state.session.accessToken}
      workspaceId={state.session.activeWorkspaceId}
    />
  )
}

function MentionsRoute() {
  const state = useSession()
  if (state.status !== 'signedIn') return null
  // Its entry is hidden for a viewer, so a typed link does not render the page either.
  if (state.session.readOnly) return <Navigate to="/" replace />
  return (
    <MentionsPage
      accessToken={state.session.accessToken}
      workspaceId={state.session.activeWorkspaceId}
    />
  )
}

function DesignsRoute() {
  const state = useSession()
  if (state.status !== 'signedIn') return null
  return (
    <DesignsPage
      accessToken={state.session.accessToken}
      workspaceId={state.session.activeWorkspaceId}
    />
  )
}

function DesignRoute() {
  const state = useSession()
  const { documentId } = useParams()
  if (state.status !== 'signedIn') return null
  return (
    // Keyed by the design, so an open editor never carries from one design to another.
    <DesignView
      key={documentId}
      accessToken={state.session.accessToken}
      workspaceId={state.session.activeWorkspaceId}
      userId={state.session.profile.id}
    />
  )
}

function SettingsRoute() {
  const state = useSession()
  if (state.status !== 'signedIn') return null
  if (state.session.readOnly) return <Navigate to="/" replace />
  return <SettingsPage accessToken={state.session.accessToken} userId={state.session.profile.id} />
}

export function App() {
  // `start()` asks Auth whether this is the demo before anything else, then takes a viewer
  // token or restores a session. A layout effect, not an effect: `Callback` is a child whose
  // passive effect would otherwise run before this one and call `completeSignIn` before the
  // mode is known, and every layout effect runs before any passive one.
  useLayoutEffect(() => {
    void session.start()
  }, [])

  // Pop's phone rules (3px shadows, a smaller heading, 16px gutters) hang on one attribute on
  // <html>, because every surface sits under it — the message menu, which is portalled into
  // <body>, and sign-in included. `useNarrow` stays the only judge of narrow (doc 06 §3); CSS
  // reads what it decided, so the two cannot disagree at 767/768.
  const narrow = useNarrow()
  useEffect(() => {
    const html = document.documentElement
    html.toggleAttribute('data-narrow', narrow)
    return () => html.removeAttribute('data-narrow')
  }, [narrow])

  // Outside `Routes`, so the notice survives the navigation a restart makes.
  const cycle = useDemoCycle()

  return (
    <>
      {cycle.restarted && <DemoRestartedNotice onDismiss={cycle.dismiss} />}
      <AppRoutes />
    </>
  )
}

function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <Protected>
            <Home />
          </Protected>
        }
      />
      <Route
        path="/c/:channelId"
        element={
          <Protected>
            <ChannelRoute />
          </Protected>
        }
      />
      <Route
        path="/search"
        element={
          <Protected>
            <SearchRoute />
          </Protected>
        }
      />
      <Route
        path="/mentions"
        element={
          <Protected>
            <MentionsRoute />
          </Protected>
        }
      />
      <Route
        path="/d"
        element={
          <Protected>
            <DesignsRoute />
          </Protected>
        }
      />
      <Route
        path="/d/:documentId"
        element={
          <Protected>
            <DesignRoute />
          </Protected>
        }
      />
      <Route
        path="/settings"
        element={
          <Protected>
            <SettingsRoute />
          </Protected>
        }
      />
      <Route path="/sign-in" element={<SignIn />} />
      <Route path="/auth/callback" element={<Callback />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
