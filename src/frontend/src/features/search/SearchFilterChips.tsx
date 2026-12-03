/**
 * The filters a search is running with, one removable chip each (register D52).
 *
 * Presentational: `SearchPage` hands it the filters from the URL and the two name
 * lookups it already has. A person the directory does not know is "Unknown person"
 * once the directory has loaded; before that the chip shows `…`, so a slow
 * directory is not reported as a stranger. A channel the reader cannot name — not
 * in their list, or a 404 on its detail — is `#…`, as a result row shows it.
 */

import { useNavigate } from 'react-router-dom'

import { CloseIcon } from '../../components/icons'
import { IconButton } from '../../components/IconButton'
import type { SearchFilters } from '../../lib/api/messaging'
import { formatFilterDate, searchPath } from './searchSyntax'

interface Props {
  q: string
  filters: SearchFilters
  /** The person's display name, or null if the directory does not know them. */
  personName: (userId: string) => string | null
  /** Whether the directory has loaded, so "unknown" is a fact and not a wait. */
  directoryLoaded: boolean
  channelTitle: (channelId: string) => string | null
  timeZone: string
}

interface Chip {
  key: string
  label: string
  without: SearchFilters
}

export function SearchFilterChips({
  q,
  filters,
  personName,
  directoryLoaded,
  channelTitle,
  timeZone,
}: Props) {
  const navigate = useNavigate()

  const chips: Chip[] = [
    ...filters.from.map((id) => ({
      key: `from:${id}`,
      label: `from: ${personName(id) ?? (directoryLoaded ? 'Unknown person' : '…')}`,
      without: { ...filters, from: filters.from.filter((v) => v !== id) },
    })),
    ...filters.in.map((id) => ({
      key: `in:${id}`,
      label: `in: ${channelTitle(id) ?? '#…'}`,
      without: { ...filters, in: filters.in.filter((v) => v !== id) },
    })),
    ...(filters.after === null
      ? []
      : [
          {
            key: 'after',
            label: `after: ${formatFilterDate(filters.after, timeZone)}`,
            without: { ...filters, after: null },
          },
        ]),
    ...(filters.before === null
      ? []
      : [
          {
            key: 'before',
            label: `before: ${formatFilterDate(filters.before, timeZone)}`,
            without: { ...filters, before: null },
          },
        ]),
  ]
  if (chips.length === 0) return null

  return (
    <ul aria-label="Search filters" className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <li
          key={chip.key}
          data-testid="search-filter"
          data-filter-label={chip.label}
          className="flex items-center gap-1 rounded-full border-2 border-ink bg-surface pl-3 text-xs text-ink"
        >
          <span>{chip.label}</span>
          <IconButton
            label={`Remove filter ${chip.label}`}
            onClick={() => navigate(searchPath(q, chip.without))}
            className="border-0 bg-transparent"
          >
            <CloseIcon />
          </IconButton>
        </li>
      ))}
    </ul>
  )
}
