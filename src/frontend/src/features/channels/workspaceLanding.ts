import type { Channel } from '../../lib/api/messaging'

/** The channel a workspace switch lands in: named exactly this, case and all. */
export const LANDING_CHANNEL = 'general'

/**
 * Where a workspace opens: its `general` channel, else `/` (Pick a channel).
 *
 * One rule for the switch landing and for the demo viewer's first-load redirect, so the two
 * cannot drift on what counts as `general`. Not the first channel, not a remembered one.
 */
export function landingPath(channels: readonly Pick<Channel, 'id' | 'name'>[]): string {
  const general = channels.find((channel) => channel.name === LANDING_CHANNEL)
  return general ? `/c/${general.id}` : '/'
}
