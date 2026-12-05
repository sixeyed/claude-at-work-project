/**
 * The three places the sidebar opens besides a channel: Mentions, Search and Designs.
 *
 * Search is a row, not a field: the search box lives at the top of `/search`. Each row is current
 * by `NavLink`'s own rule — the pathname alone — so `/search?q=…` is still Search and `/d/x` is
 * still Designs, and each is styled as a current channel is (`sidebarRow`). A gapless list of 40px
 * rows, which Pop allows.
 */

import { NavLink } from 'react-router-dom'

import { DesignsIcon, SearchIcon } from '../../components/icons'
import { useReadOnly } from '../../lib/auth/readOnly'
import { MentionsLink } from '../mentions/MentionsLink'
import { sidebarRow } from './sidebarRow'

interface Props {
  accessToken: string
  workspaceId: string | null
  /** Called when a row is followed — the narrow shell closes its drawer. */
  onNavigate?: () => void
}

export function SidebarNav({ accessToken, workspaceId, onNavigate }: Props) {
  // A viewer has no mentions to be told about, and its token would only ask for a count of
  // none: the row, and the request behind it, are not there (D58).
  const readOnly = useReadOnly()
  return (
    <ul className="flex flex-col p-2">
      {!readOnly && (
        <li>
          <MentionsLink
            accessToken={accessToken}
            workspaceId={workspaceId}
            onNavigate={onNavigate}
          />
        </li>
      )}
      <li>
        <NavLink
          to="/search"
          data-testid="search-link"
          onClick={onNavigate}
          className={({ isActive }) => sidebarRow(isActive, false)}
        >
          <span className="flex items-center gap-2">
            <SearchIcon />
            <span>Search</span>
          </span>
        </NavLink>
      </li>
      <li>
        <NavLink
          to="/d"
          data-testid="designs-link"
          onClick={onNavigate}
          className={({ isActive }) => sidebarRow(isActive, false)}
        >
          <span className="flex items-center gap-2">
            <DesignsIcon />
            <span>Designs</span>
          </span>
        </NavLink>
      </li>
    </ul>
  )
}
