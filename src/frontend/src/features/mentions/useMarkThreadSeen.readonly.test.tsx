/**
 * `POST /messages/{id}/thread/seen` for a read-only viewer (gh-50 Req 11): never sent.
 *
 * Two probes are mounted in one tree: one under `ReadOnlyContext` `false`, one under `true`.
 * The writer's post is the anchor — once it is recorded, the viewer's, sent in the same commit
 * if it were sent at all, has had its chance — and then a short real wait lets a slower one land.
 */

import { act } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ReadOnlyContext } from '../../lib/auth/readOnly'
import { requests } from '../../test/api'
import { renderWithProviders } from '../../test/render'
import { useMarkThreadSeen } from './useMentions'

const WS = 'workspace-1'
const WRITERS_ROOT = 'message-writers-root'
const VIEWERS_ROOT = 'message-viewers-root'

function Probe({ rootId }: { rootId: string }) {
  useMarkThreadSeen('token', WS, rootId, [], 'user-ada')
  return null
}

const seenPosts = () =>
  requests()
    .filter((r) => r.method === 'POST' && r.url.pathname.endsWith('/thread/seen'))
    .map((r) => r.url.pathname)

describe('useMarkThreadSeen for a read-only viewer', () => {
  it('posts for a reader who may write, and never for a viewer', async () => {
    renderWithProviders(
      <>
        <ReadOnlyContext.Provider value={false}>
          <Probe rootId={WRITERS_ROOT} />
        </ReadOnlyContext.Provider>
        <ReadOnlyContext.Provider value>
          <Probe rootId={VIEWERS_ROOT} />
        </ReadOnlyContext.Provider>
      </>,
    )

    await vi.waitFor(() =>
      expect(seenPosts()).toContain(`/api/v1/messages/${WRITERS_ROOT}/thread/seen`),
    )
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)))

    expect(seenPosts()).toEqual([`/api/v1/messages/${WRITERS_ROOT}/thread/seen`])
  })
})
