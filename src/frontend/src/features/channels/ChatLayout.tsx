/**
 * The chat shell: workspace identity and channels on the left, the open channel
 * on the right — and the one live socket the whole app shares.
 *
 * **The socket is mounted here, not in `ChannelView`.** One long-lived
 * connection for the session (doc 06 §5.1): mounting it a level down would tear
 * it down and rebuild it on every navigation between channels, which is a
 * handshake, a JWKS check and a room re-join for something the user experiences
 * as clicking a link. Which channel is open is read from the store — the same
 * value `ChannelView` sets — so the hook follows navigation without owning it.
 */

import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { CloseIcon, MenuIcon, SidebarIcon } from '../../components/icons'
import { IconButton } from '../../components/IconButton'
import { ResizeHandle } from '../../components/ResizeHandle'
import { Wordmark } from '../../components/Wordmark'
import { ReadOnlyContext } from '../../lib/auth/readOnly'
import type { Session } from '../../lib/auth/session'
import { isSidebarChord } from '../../lib/layout/keys'
import { SIDEBAR } from '../../lib/layout/panels'
import { usePanelWidths } from '../../lib/layout/usePanelWidths'
import { useNarrow } from '../../lib/layout/useNarrow'
import { SocketProvider } from '../../lib/realtime/SocketProvider'
import { useChannelSocket } from '../../lib/realtime/useChannelSocket'
import { useAttachmentStore } from '../../stores/attachments'
import { useChatStore } from '../../stores/chat'
import { useLayoutStore } from '../../stores/layout'
import { ClockContext } from '../settings/clock'
import { usePreferences } from '../settings/usePreferences'
import { cancelAll } from '../attachments/uploads'
import { MentionDirectoryContext } from '../mentions/MentionContext'
import { ChannelList } from './ChannelList'
import { CreateChannelDialog } from './CreateChannelDialog'
import { DirectMessageList } from './DirectMessageList'
import { SidebarNav } from './SidebarNav'
import { ShowSidebarButton } from './ShowSidebarButton'
import { SECTION_HEADING } from './sidebarRow'
import { UserPanel } from './UserPanel'
import { useWorkspaceMembers } from './useWorkspaceMembers'
import { WorkspaceSwitcher } from './WorkspaceSwitcher'

interface Props {
  current: Session
  children: ReactNode
}

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'

export function ChatLayout({ current, children }: Props) {
  const navigate = useNavigate()
  const { pathname } = useLocation()

  // Below 768px the sidebar is a modal drawer behind ☰ (register D48). The element
  // tree is the same at every width — narrow changes classes, attributes and leaf
  // siblings only — so a rotation re-renders and never remounts the route's content.
  const narrow = useNarrow()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const shown = narrow && drawerOpen
  const sidebarId = useId()
  const channelsHeadingId = useId()
  const sidebar = useRef<HTMLElement>(null)
  const hamburger = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)

  // Crossing to wide drops the open state, so a later return to narrow starts closed.
  // Set during render, the pattern React documents for state derived from a prop.
  if (!narrow && drawerOpen) setDrawerOpen(false)

  // Read by callbacks that outlive the render that made them (a DM that opens after
  // a network round trip) and by the arrival effect, which must not depend on it.
  const narrowRef = useRef(narrow)
  useEffect(() => {
    narrowRef.current = narrow
  })

  // ☰ is inert while the drawer is open, so focus can only go back to it after the
  // commit that removes `inert`: closing asks, an effect on `shown` does it.
  const focusHamburger = useRef(false)

  const openDrawer = useCallback(() => {
    // A "⋯" menu closes on a pointer-down elsewhere, which a keyboard or screen
    // reader activation of ☰ never sends.
    useChatStore.setState({ openMessageMenu: null })
    setDrawerOpen(true)
  }, [])

  // Every close goes through here.
  const closeDrawer = useCallback(() => {
    setDrawerOpen(false)
    if (narrowRef.current) focusHamburger.current = true
  }, [])

  useEffect(() => {
    if (shown) {
      closeButton.current?.focus()
    } else if (focusHamburger.current) {
      focusHamburger.current = false
      // Only if focus was in the sidebar or has already dropped to the body. A close that
      // follows a navigation can find focus already placed — `/search`'s field takes it on
      // arrival, in a child whose effect runs before this one — and ☰ must not take it back.
      const active = document.activeElement
      if (active === document.body || active === null || sidebar.current?.contains(active)) {
        hamburger.current?.focus()
      }
    }
  }, [shown])

  // "/" is Pick a channel: a screen with nothing on it but the drawer, so it opens
  // there whenever the path becomes "/" while narrow — and not on a rotation.
  useEffect(() => {
    if (pathname === '/' && narrowRef.current) setDrawerOpen(true)
  }, [pathname])

  // Wide only (gh-41, D57): the sidebar's width and whether it is hidden. Narrow reads none of
  // it — the stored values are kept and come back on return to wide.
  const widths = usePanelWidths()
  const { sidebarHidden } = widths
  const setLive = useLayoutStore((state) => state.setLive)
  const clearLive = useLayoutStore((state) => state.clearLive)
  const commitWidth = useLayoutStore((state) => state.commitWidth)
  const setSidebarHidden = useLayoutStore((state) => state.setSidebarHidden)
  const hideButton = useRef<HTMLButtonElement>(null)
  const showButton = useRef<HTMLButtonElement>(null)

  // Hide and Show swap places, so focus follows the press — after the commit that renders the
  // other button, as `focusHamburger` does. The chord asks only when focus was in the sidebar.
  const focusAfterToggle = useRef<'show' | 'hide' | null>(null)
  useEffect(() => {
    if (focusAfterToggle.current === 'show' && sidebarHidden) showButton.current?.focus()
    if (focusAfterToggle.current === 'hide' && !sidebarHidden) hideButton.current?.focus()
    focusAfterToggle.current = null
  }, [sidebarHidden])

  // Ctrl/Cmd+\ toggles the sidebar, wide only (decisions 16, 17, 24). Focus moves only when it
  // would otherwise be lost: hiding with focus in the sidebar puts it on Show, and showing with
  // focus on Show (which unmounts) puts it on Hide.
  useEffect(() => {
    if (narrow) return
    function onChord(event: globalThis.KeyboardEvent) {
      if (!isSidebarChord(event)) return
      event.preventDefault()
      const hide = !useLayoutStore.getState().sidebarHidden
      if (hide && sidebar.current?.contains(document.activeElement)) {
        focusAfterToggle.current = 'show'
      } else if (!hide && showButton.current?.contains(document.activeElement)) {
        focusAfterToggle.current = 'hide'
      }
      useLayoutStore.getState().setSidebarHidden(hide)
    }
    window.addEventListener('keydown', onChord)
    return () => window.removeEventListener('keydown', onChord)
  }, [narrow])

  // Crossing to narrow with focus in the sidebar, which has just become a closed
  // drawer: put it on ☰ rather than let it drop to the body. Crossing to wide with the
  // sidebar hidden and the drawer holding focus: put it on Show. Layout effect, so it
  // reads focus before the browser's own fixup of a hidden element.
  //
  // The wide crossing cannot read focus itself: the drawer's Close button is gone in that very
  // commit, so focus has already dropped to the body. The aside's focus and blur events keep a
  // flag instead — set on focus inside it, cleared when focus moves to something outside it
  // (a removed element sends no `relatedTarget`, so its blur leaves the flag set).
  const wasNarrow = useRef(narrow)
  const drawerHeldFocus = useRef(false)
  useLayoutEffect(() => {
    if (narrow && !wasNarrow.current && sidebar.current?.contains(document.activeElement)) {
      hamburger.current?.focus()
    } else if (!narrow && wasNarrow.current && sidebarHidden && drawerHeldFocus.current) {
      showButton.current?.focus()
    }
    wasNarrow.current = narrow
    // A change of `sidebarHidden` alone is not a crossing: `wasNarrow` makes it a no-op.
  }, [narrow, sidebarHidden])
  useLayoutEffect(() => {
    if (!shown) drawerHeldFocus.current = false
  }, [shown])

  function onDrawerKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (!shown) return
    if (event.key === 'Escape') {
      event.preventDefault()
      closeDrawer()
      return
    }
    if (event.key !== 'Tab') return

    // Hold Tab inside the drawer: wrap at either end.
    const controls = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE),
    ).filter((element) => !element.hasAttribute('disabled'))
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (!first || !last) return
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const activeChannelId = useChatStore((state) => state.activeChannelId)

  // A token is scoped to one workspace, so an upload started under the old one
  // must not carry on and a chip from it must not be offered in the new. The
  // cleanup runs when the workspace changes and when the shell goes away
  // (sign-out unmounts it); a reload loses chips by itself, they are in memory.
  // Likewise "the last channel", which Settings offers a way back to: an id from
  // the old workspace would open its 404.
  const workspaceId = current.activeWorkspaceId
  useEffect(
    () => () => {
      cancelAll()
      useAttachmentStore.getState().reset()
      useChatStore.getState().clearLastChannel()
    },
    [workspaceId],
  )

  // The clock preference, offered to every time on screen through a context so a
  // choice re-renders cached messages without refetching them (register D28).
  const preferences = usePreferences(current.accessToken, current.profile.id)

  // Names for every mention token on screen, from the one workspace directory (doc 02
  // §3.2.4), so a rename shows in every message at once. A new object each render on
  // purpose: `lookup` hands the ids it could not name to the directory's tracker from this
  // render's commit, so a stale closure would never ask for the member who just joined.
  const directory = useWorkspaceMembers(current.accessToken, current.activeWorkspaceId)
  const mentionDirectory = {
    people: directory.members.map((member) => ({
      id: member.user.id,
      name: member.user.displayName,
    })),
    nameOf: directory.lookup,
  }

  const socket = useChannelSocket(
    current.accessToken,
    current.activeWorkspaceId,
    activeChannelId,
    // Who "I" am, so a reaction event can tell my own lit state from everyone
    // else's — the count is the channel's, the highlight is one person's.
    current.profile.id,
  )

  return (
    <SocketProvider socket={socket}>
      <ReadOnlyContext.Provider value={current.readOnly}>
      <ClockContext.Provider value={preferences.data?.clock}>
      <MentionDirectoryContext.Provider value={mentionDirectory}>
      <div
        // Wide: the sidebar's width is a runtime value, so it is inline — Tailwind cannot take one.
        style={
          narrow
            ? undefined
            : {
                gridTemplateColumns: sidebarHidden
                  ? 'minmax(0, 1fr)'
                  : `${widths.sidebar}px minmax(0, 1fr)`,
              }
        }
        className={
          narrow
            ? 'grid h-full grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]'
            : 'grid h-full'
        }
      >
        {narrow && (
          <div
            inert={shown}
            className="flex items-center gap-3 border-b-2 border-ink bg-surface px-3 py-2"
          >
            <IconButton
              ref={hamburger}
              label="Open sidebar"
              data-testid="drawer-open"
              aria-expanded={shown}
              aria-controls={sidebarId}
              onClick={openDrawer}
            >
              <MenuIcon />
            </IconButton>
            <Wordmark />
            <span className="font-display text-lg font-extrabold text-ink">CollabHub</span>
          </div>
        )}
        {shown && (
          <button
            type="button"
            tabIndex={-1}
            data-testid="drawer-backdrop"
            aria-label="Dismiss sidebar"
            onClick={closeDrawer}
            className="fixed inset-0 z-20 bg-ink/40"
          />
        )}
        <aside
          ref={sidebar}
          id={sidebarId}
          data-testid="sidebar"
          // Closed is `hidden`, not a class: it takes the drawer's controls out of the
          // tab order and the accessibility tree, and preflight's `[hidden]` is
          // `!important`, so the `flex` below cannot undo it.
          hidden={narrow ? !shown : sidebarHidden}
          role={shown ? 'dialog' : undefined}
          aria-modal={shown ? true : undefined}
          aria-label={shown ? 'Sidebar' : undefined}
          onKeyDown={onDrawerKeyDown}
          onFocus={() => {
            drawerHeldFocus.current = true
          }}
          onBlur={(event) => {
            const to = event.relatedTarget
            if (to instanceof Node && !event.currentTarget.contains(to)) {
              drawerHeldFocus.current = false
            }
          }}
          className={
            // `focus-on-ink`: the rings drawn on the ink are lime (gh-34 decision 12); paper
            // islands inside — the workspace menu, the DM picker, the dialog — restore violet.
            narrow
              ? 'fixed inset-y-0 left-0 z-30 flex w-72 max-w-[85vw] flex-col border-r-2 border-ink bg-ink text-surface-sunken focus-on-ink'
              : 'relative flex flex-col border-r-2 border-ink bg-ink text-surface-sunken focus-on-ink'
          }
        >
          {shown && (
            <IconButton
              ref={closeButton}
              tone="ink"
              label="Close sidebar"
              data-testid="drawer-close"
              onClick={closeDrawer}
              className="self-end"
            >
              <CloseIcon />
            </IconButton>
          )}
          {/* Always rendered, so the switcher stays the aside's first element child wide. */}
          <div className="flex items-start">
            <div className="min-w-0 flex-1">
              <WorkspaceSwitcher current={current} onNavigate={closeDrawer} />
            </div>
            {!narrow && !sidebarHidden && (
              <IconButton
                ref={hideButton}
                tone="ink"
                label="Hide sidebar"
                data-testid="sidebar-hide"
                className="m-2"
                onClick={() => {
                  focusAfterToggle.current = 'show'
                  setSidebarHidden(true)
                }}
              >
                <SidebarIcon />
              </IconButton>
            )}
          </div>

          <nav className="flex-1 overflow-y-auto">
            <SidebarNav
              accessToken={current.accessToken}
              workspaceId={current.activeWorkspaceId}
              onNavigate={closeDrawer}
            />
            <section aria-labelledby={channelsHeadingId} className="p-2">
              <div className="flex items-center justify-between px-2">
                <h3 id={channelsHeadingId} className={SECTION_HEADING}>
                  Channels
                </h3>
                {!current.readOnly && (
                  <CreateChannelDialog
                    accessToken={current.accessToken}
                    workspaceId={current.activeWorkspaceId}
                    onCreated={(channelId) => {
                      navigate(`/c/${channelId}`)
                      closeDrawer()
                    }}
                  />
                )}
              </div>
              <ChannelList
                accessToken={current.accessToken}
                workspaceId={current.activeWorkspaceId}
                onNavigate={closeDrawer}
              />
            </section>
            <DirectMessageList
              accessToken={current.accessToken}
              workspaceId={current.activeWorkspaceId}
              userId={current.profile.id}
              onNavigate={closeDrawer}
            />
          </nav>

          {/* Absolute, and after the nav so the user panel stays the aside's last child. Gone
              while hidden, so the chord mid-drag unmounts it, which cancels the drag (12a). */}
          {!narrow && !sidebarHidden && (
            <ResizeHandle
              label="Resize sidebar"
              data-testid="sidebar-resize"
              value={widths.sidebar}
              min={widths.sidebarReach.min}
              max={widths.sidebarReach.max}
              defaultValue={SIDEBAR.default}
              grows="right"
              onChange={(px) => setLive('sidebar', px)}
              onCommit={(px) => commitWidth('sidebar', px)}
              onCancel={clearLive}
              // The 44px target starts on the sidebar's 2px edge and lies over `<main>`, away
              // from the nav's scrollbar (decision 14).
              className="absolute inset-y-0 left-[calc(100%-2px)] z-10"
            />
          )}

          <UserPanel current={current} onNavigate={closeDrawer} />
        </aside>

        <main
          inert={shown}
          className={
            narrow
              ? 'flex min-h-0 flex-col overflow-y-auto bg-surface-sunken'
              : `relative flex h-full flex-col overflow-y-auto bg-surface-sunken${sidebarHidden ? ' pl-14' : ''}`
          }
        >
          {!narrow && sidebarHidden && (
            <ShowSidebarButton
              accessToken={current.accessToken}
              workspaceId={current.activeWorkspaceId}
              buttonRef={showButton}
              onShow={() => {
                focusAfterToggle.current = 'hide'
                setSidebarHidden(false)
              }}
            />
          )}
          {current.readOnly && (
            // On every screen a viewer can reach, so nobody mistakes the missing controls for a
            // broken app (D58). The data-testid is the smoke pack's.
            <p
              role="status"
              data-testid="demo-banner"
              className="border-b-2 border-ink bg-surface px-(--gutter) py-2 text-sm font-bold text-ink"
            >
              A read-only demo of CollabHub.
            </p>
          )}
          {/* The page takes the height left under the banner, not all of main's: sized to main,
              it would push its own end below the window by the banner's height. */}
          <div className="min-h-0 flex-1">{children}</div>
        </main>
      </div>
      </MentionDirectoryContext.Provider>
      </ClockContext.Provider>
      </ReadOnlyContext.Provider>
    </SocketProvider>
  )
}
