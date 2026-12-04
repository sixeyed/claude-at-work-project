/**
 * **Show sidebar**, at the top-left of the page while the sidebar is hidden (gh-41 Req 5, 6),
 * with a dot for what the hidden sidebar would tell you: lime for a new mention, paper for unread.
 *
 * It reads the sidebar's own queries — the same keys, so no second fetch — and the same
 * `readingChannelId` the rows use (decision 18), through `sidebarDot`. The dot carries a 2px ink
 * ring, which is what makes the paper dot show on the paper button.
 */

import type { Ref } from 'react'

import { SidebarIcon } from '../../components/icons'
import { IconButton } from '../../components/IconButton'
import { useChatStore } from '../../stores/chat'
import { useMentionCount } from '../mentions/useMentions'
import { sidebarDot, showSidebarLabel } from './sidebarDot'
import { useChannels } from './useChannels'

interface Props {
  accessToken: string
  workspaceId: string | null
  onShow: () => void
  buttonRef?: Ref<HTMLButtonElement>
}

export function ShowSidebarButton({ accessToken, workspaceId, onShow, buttonRef }: Props) {
  const mentions = useMentionCount(accessToken, workspaceId)
  const channels = useChannels(accessToken, workspaceId)
  const readingChannelId = useChatStore((state) => state.readingChannelId)
  const dot = sidebarDot(mentions.data, channels.data, readingChannelId)

  return (
    <IconButton
      ref={buttonRef}
      label={showSidebarLabel(dot)}
      data-testid="sidebar-show"
      onClick={onShow}
      // Fixed, not absolute in `<main>`: a page that scrolls inside `<main>` keeps the button in view.
      className="fixed top-2 left-2 z-10"
    >
      <SidebarIcon />
      {dot && (
        <span
          aria-hidden="true"
          data-dot={dot}
          className={`absolute -top-1 -right-1 size-3 rounded-full border-2 border-ink ${
            dot === 'mention' ? 'bg-you' : 'bg-surface-sunken'
          }`}
        />
      )}
    </IconButton>
  )
}
