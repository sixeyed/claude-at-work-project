/**
 * The results page at `/search?q=…&from=…&in=…&after=…&before=…` (register D52).
 *
 * Everything comes from the URL, so a reload or a shared link searches the same
 * thing. The filters show as removable chips above the results; a `from:`/`in:`
 * token still in `q` — one the box could not resolve — is searched as words and
 * warned about. Results are newest first, as the server serves them; "Load more"
 * follows the cursor until it is null. A failed first fetch shows the problem with
 * a Retry; a failed later page keeps the list and the banner, and clicking Load
 * more again is the retry. A page with neither words nor a filter fetches nothing
 * and says how to search.
 */

import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { Button } from '../../components/Button'
import { ProblemBanner } from '../../components/ProblemBanner'
import { useWorkspaceMembers } from '../channels/useWorkspaceMembers'
import { SearchBox } from './SearchBox'
import { SearchFilterChips } from './SearchFilterChips'
import { SearchResult } from './SearchResult'
import {
  filtersFromParams,
  hasFilters,
  NO_FILTERS,
  searchPath,
  unresolvedWarnings,
} from './searchSyntax'
import { useChannelNames } from './useChannelNames'
import { useSearch } from './useSearch'

interface Props {
  accessToken: string
  workspaceId: string | null
}

export function SearchPage({ accessToken, workspaceId }: Props) {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const q = (params.get('q') ?? '').trim()

  // The workspace the URL's filters were read under. User and channel ids belong to
  // one workspace, so after a switch they are dropped (decision 24): used as
  // `NO_FILTERS` in render, so no request goes out with the old ids, and removed
  // from the URL by the effect below. The new workspace is adopted only once the
  // URL has lost them — adopting in the same step as the navigate would render once
  // with the old URL's filters under the new workspace.
  const [filtersWorkspace, setFiltersWorkspace] = useState(workspaceId)
  const switched = filtersWorkspace !== workspaceId
  const urlFilters = filtersFromParams(params)
  const urlHasFilters = hasFilters(urlFilters)
  const filters = switched ? NO_FILTERS : urlFilters

  useEffect(() => {
    if (!switched) return
    if (urlHasFilters) navigate(searchPath(q, NO_FILTERS), { replace: true })
    else setFiltersWorkspace(workspaceId)
  }, [switched, urlHasFilters, q, workspaceId, navigate])

  const search = useSearch(accessToken, workspaceId, q, filters)
  const results = search.data ?? []
  const directory = useWorkspaceMembers(accessToken, workspaceId)
  const channelTitle = useChannelNames(
    accessToken,
    workspaceId,
    [...results.map((message) => message.channelId), ...filters.in],
    directory.nameFor,
  )

  // `nameFor` is called for an unknown id too, so the directory's one refresh for it runs.
  const personName = (userId: string) => {
    const name = directory.nameFor(userId)
    return directory.members.some((m) => m.user.id === userId) ? name : null
  }

  // The field is on the page in every state — blank, pending, failed, results — so the page
  // never loses the place a search is typed.
  const box = <SearchBox accessToken={accessToken} workspaceId={workspaceId} autoFocus />

  if (q === '' && !hasFilters(filters)) {
    return (
      <div className="flex flex-col gap-3 p-6">
        {box}
        <p className="text-sm text-ink-muted">Type in the search box to find messages.</p>
      </div>
    )
  }

  if (search.isPending) {
    return (
      <div className="flex flex-col gap-3 p-6">
        {box}
        <p className="text-sm text-ink-muted">Searching…</p>
      </div>
    )
  }

  const warnings = unresolvedWarnings(q)
  const header = (
    <>
      <SearchFilterChips
        q={q}
        filters={filters}
        personName={personName}
        directoryLoaded={directory.members.length > 0}
        channelTitle={channelTitle}
        timeZone={Intl.DateTimeFormat().resolvedOptions().timeZone}
      />
      {warnings.length > 0 && (
        <ul aria-label="Search warnings" className="flex flex-col gap-1 text-sm text-ink-muted">
          {warnings.map((warning) => (
            <li key={warning} data-testid="search-warning">
              {warning}
            </li>
          ))}
        </ul>
      )}
    </>
  )

  if (search.data === undefined) {
    return (
      <div className="flex flex-col items-start gap-3 p-6">
        {box}
        {header}
        <ProblemBanner error={search.error} />
        <Button onClick={() => void search.refetch()}>Retry</Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3 p-6">
      {box}
      {header}
      {results.length === 0 ? (
        <p role="status" data-testid="search-empty" className="text-sm text-ink-muted">
          {q === '' ? 'No messages match these filters.' : `No messages match "${q}".`}
        </p>
      ) : (
        <ul aria-label="Search results" className="flex flex-col">
          {results.map((message) => (
            <li key={message.id}>
              <SearchResult
                message={message}
                channelTitle={channelTitle(message.channelId)}
                authorName={directory.nameFor(message.authorId)}
              />
            </li>
          ))}
        </ul>
      )}

      <ProblemBanner error={search.error} />

      {search.hasNextPage && (
        <Button
          variant="plain"
          data-testid="search-load-more"
          disabled={search.isFetchingNextPage}
          onClick={() => void search.fetchNextPage()}
          className="self-start"
        >
          Load more
        </Button>
      )}
    </div>
  )
}
