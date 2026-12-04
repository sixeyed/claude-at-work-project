/**
 * A search result shows a mention token as `@name` (gh-29 Req 5). The index holds the raw
 * body, so the token arrives in the hit's text and the page renders it through the
 * directory. Its own file: it imports the new context.
 */

import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { auth, messaging } from '../../test/api'
import {
  aChannel,
  aMessage,
  aMessagePage,
  aWorkspaceMember,
  WORKSPACE_ID,
} from '../../test/factories'
import { renderWithProviders } from '../../test/render'
import { MentionDirectoryContext } from '../mentions/MentionContext'
import { SearchPage } from './SearchPage'

const GRACE = '0199a000-0000-7000-8000-00000000a002'
const GENERAL = aChannel({ id: 'channel-general', name: 'general' })
const people = [{ id: GRACE, name: 'Grace Hopper' }]
const directory = { people, nameOf: (id: string) => people.find((p) => p.id === id)?.name }

describe('SearchPage — mentions', () => {
  it('a result shows @name for a token', async () => {
    messaging.get('/api/v1/channels', { items: [GENERAL], nextCursor: null })
    auth.members([aWorkspaceMember({ id: GRACE, displayName: 'Grace Hopper' })])
    messaging.get(
      '/api/v1/search/messages',
      aMessagePage([
        aMessage({ channelId: GENERAL.id, authorId: GRACE, body: `zeppelin for <@${GRACE}> today` }),
      ]),
    )

    renderWithProviders(
      <MentionDirectoryContext.Provider value={directory}>
        <SearchPage accessToken="token" workspaceId={WORKSPACE_ID} />
      </MentionDirectoryContext.Provider>,
      { route: '/search?q=zeppelin', path: '/search' },
    )

    // The result row: after gh-40 the row is not itself a link, so its text is read from the row.
    const [result] = await within(await screen.findByRole('list', { name: 'Search results' })).findAllByRole(
      'listitem',
    )
    expect(result).toHaveTextContent('zeppelin for @Grace Hopper today')
    expect(result).not.toHaveTextContent('<@')
  })
})
