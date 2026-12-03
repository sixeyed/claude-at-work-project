/**
 * The search box at the top of `/search` (the sidebar has a Search row that opens that page).
 * Enter turns the typed text into `/search?q=…&from=…&in=…`
 * (register D52), from any route; a blank box submits nothing — unless the page
 * already holds filters, when it searches those alone.
 *
 * **Names are resolved here**, on submit, against the directory and the channel
 * list the shell already caches (`searchSyntax`), because `/search` reads
 * everything from the URL and a rewrite after the first fetch would send the raw
 * text first. A `from:`/`in:` token the cache cannot resolve — the query has no data
 * yet, or the name is newer than the cache — refetches **both** once, joining a
 * fetch already in flight and swallowing a failure (decision 29), and is parsed
 * again; only what still misses stays in the words, with its warning. Text with no
 * such miss navigates synchronously. A submit still waiting when the workspace
 * changes goes nowhere: its ids belong to the old one.
 *
 * On `/search` the filters already in the URL are kept and the new ones added
 * (decision 18); from any other route a submit starts fresh. The box remounts when
 * the route's query string changes (`key`), with `defaultValue`, so it shows only
 * the words — the chips carry the filters — without an effect copying the URL into
 * state. Submitting the search already on screen invalidates it, so it refetches,
 * and navigates nowhere: a duplicate history entry would make Back a no-op once.
 */

import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, type FormEvent } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'

import { TextField } from '../../components/TextField'
import type { ChannelPage } from '../../lib/api/messaging'
import type { WorkspaceMember } from '../../lib/auth/api'
import { channelKeys, useChannels } from '../channels/useChannels'
import { directoryKeys, useWorkspaceMembers } from '../channels/useWorkspaceMembers'
import {
  filtersFromParams,
  hasFilters,
  hasUnresolvedLookups,
  mergeFilters,
  parseSearchText,
  searchPath,
} from './searchSyntax'
import { searchKeys } from './useSearch'

/** The longest query Messaging accepts. */
const MAX_QUERY_LENGTH = 200

interface Props {
  accessToken: string
  workspaceId: string | null
  /**
   * Called on every non-blank submit, whether it navigates or only refetches: the
   * narrow shell closes its drawer either way, and a location listener would miss
   * the second.
   */
  onNavigate?: () => void
  /**
   * Focus the field when it mounts. It remounts whenever the query string changes (`key`
   * below), so it takes focus again after a submit and after a filter chip is removed —
   * where the chip's own button would otherwise leave focus on the body.
   */
  autoFocus?: boolean
}

export function SearchBox({ accessToken, workspaceId, onNavigate, autoFocus }: Props) {
  const { pathname, search } = useLocation()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  // Keep both lookups in the cache the submit reads.
  useWorkspaceMembers(accessToken, workspaceId)
  useChannels(accessToken, workspaceId)

  const onSearchPage = pathname === '/search'
  const current = onSearchPage ? (params.get('q') ?? '') : ''

  // What a submit that waited should compare against: the workspace and URL as they
  // are when it resumes, not as they were when it started.
  const latest = useRef({ workspaceId, onSearchPage, search })
  useEffect(() => {
    latest.current = { workspaceId, onSearchPage, search }
  })

  function parse(text: string) {
    return parseSearchText(text, {
      members: queryClient.getQueryData<WorkspaceMember[]>(directoryKeys.members(workspaceId)) ?? [],
      channels: queryClient.getQueryData<ChannelPage>(channelKeys.list(workspaceId))?.items ?? [],
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
  }

  function finish({ q, filters: typed }: ReturnType<typeof parse>) {
    const now = latest.current
    const params = new URLSearchParams(now.search)
    const kept = now.onSearchPage ? filtersFromParams(params) : null
    const filters = kept === null ? typed : mergeFilters(kept, typed)
    if (q === '' && !hasFilters(filters)) return

    void queryClient.invalidateQueries({ queryKey: searchKeys.results(workspaceId, q, filters) })
    const onScreen = now.onSearchPage
      ? searchPath((params.get('q') ?? '').trim(), filtersFromParams(params))
      : null
    const target = searchPath(q, filters)
    if (target !== onScreen) {
      navigate(target)
      // A second submit that joined the same wait resumes before any commit: it must
      // compare against where this one went, or it adds a second history entry.
      latest.current = {
        ...now,
        onSearchPage: true,
        search: target.slice('/search'.length),
      }
    }
    onNavigate?.()
  }

  async function lookUpAgain(text: string) {
    const startedIn = workspaceId
    await Promise.all(
      [directoryKeys.members(workspaceId), channelKeys.list(workspaceId)].map((queryKey) =>
        queryClient.refetchQueries({ queryKey, exact: true }, { cancelRefetch: false }),
      ),
    )
    if (latest.current.workspaceId !== startedIn) return
    finish(parse(text))
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const typed = new FormData(event.currentTarget).get('q')
    const text = typeof typed === 'string' ? typed.trim() : ''

    const parsed = parse(text)
    if (hasUnresolvedLookups(parsed.q)) void lookUpAgain(text)
    else finish(parsed)
  }

  return (
    <form role="search" aria-label="Search messages" onSubmit={submit} className="p-3">
      <TextField
        key={onSearchPage ? `search:${search}` : 'other'}
        type="search"
        name="q"
        label="Search messages"
        placeholder="Search messages"
        autoFocus={autoFocus}
        maxLength={MAX_QUERY_LENGTH}
        defaultValue={current}
        data-testid="search-box"
        className="w-full"
      />
    </form>
  )
}
