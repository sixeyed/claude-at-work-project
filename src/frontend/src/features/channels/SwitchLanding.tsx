import { Navigate } from 'react-router-dom'

import { useChannels } from './useChannels'
import { landingPath } from './workspaceLanding'

/**
 * Replaces the address with the new workspace's landing once its channel list is known.
 *
 * The pane is empty until then, and `/` is not passed through on the way: it would open the
 * phone drawer and remount the shell. A list that fails lands on `/`, where the sidebar shows
 * the error. In production a failing list is retried first, so that wait is the retries'.
 */
export function WorkspaceLanding({
  accessToken,
  workspaceId,
}: {
  accessToken: string
  workspaceId: string | null
}) {
  const channels = useChannels(accessToken, workspaceId)
  if (channels.isPending) return null
  if (channels.isError) return <Navigate to="/" replace />
  return <Navigate to={landingPath(channels.data)} replace />
}
