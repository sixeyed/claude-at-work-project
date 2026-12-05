/**
 * **Share** and **Copy link** on an open design, and their notices (gh-40 Req 1, 4, 6).
 *
 * Copy link writes the absolute link and says "Copied" for `COPY_NOTICE_MS`; a failed write says
 * "Couldn't copy the link." the same way, as a message's Copy link does. A share says "Shared to
 * <where>" for `SHARE_NOTICE_MS`, the place linking to the new message — the title is the one the
 * person saw when they sent. Each notice has its own timer in a ref: a new one restarts it, and
 * leaving the page stops it. The dialog is mounted here, closed, so the channel list is not
 * fetched until it opens.
 */

import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '../../components/Button'
import type { Message } from '../../lib/api/messaging'
import { useReadOnly } from '../../lib/auth/readOnly'
import { COPY_NOTICE_MS, messageLink } from '../channels/messageLink'
import { absoluteDesignLink } from './designLink'
import { SHARE_NOTICE_MS } from './share'
import { ShareDesignDialog } from './ShareDesignDialog'

interface Props {
  accessToken: string
  workspaceId: string | null
  design: { id: string; name: string }
}

export function DesignShareActions({ accessToken, workspaceId, design }: Props) {
  const readOnly = useReadOnly()
  const [open, setOpen] = useState(false)
  const [shared, setShared] = useState<{ to: string; title: string } | null>(null)
  const [copyNotice, setCopyNotice] = useState<string | null>(null)
  const shareTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      clearTimeout(shareTimer.current)
      clearTimeout(copyTimer.current)
    }
  }, [])

  function showShared(message: Message, title: string) {
    if (!mounted.current) return
    clearTimeout(shareTimer.current)
    setShared({ to: messageLink(message), title })
    shareTimer.current = setTimeout(() => setShared(null), SHARE_NOTICE_MS)
  }

  function showCopyNotice(text: string) {
    if (!mounted.current) return
    clearTimeout(copyTimer.current)
    setCopyNotice(text)
    copyTimer.current = setTimeout(() => setCopyNotice(null), COPY_NOTICE_MS)
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(absoluteDesignLink(design.id))
      showCopyNotice('Copied')
    } catch {
      // A denied permission, or no clipboard at all (an insecure context).
      showCopyNotice("Couldn't copy the link.")
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <span role="status" data-testid="share-notice" className="text-sm text-ink-muted">
        {shared && (
          <>
            Shared to{' '}
            <Link to={shared.to} className="font-bold text-accent underline">
              {shared.title}
            </Link>
          </>
        )}
      </span>
      <span role="status" className="text-sm text-ink-muted">
        {copyNotice}
      </span>
      {/* Sharing posts a message, which a viewer cannot (D58); Copy link writes nothing. */}
      {!readOnly && (
        <Button
          variant="plain"
          data-testid="design-share"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          Share
        </Button>
      )}
      <Button variant="plain" data-testid="design-copy-link" onClick={() => void copyLink()}>
        Copy link
      </Button>
      {!readOnly && (
        <ShareDesignDialog
          open={open}
          accessToken={accessToken}
          workspaceId={workspaceId}
          design={design}
          onClose={() => setOpen(false)}
          onShared={showShared}
        />
      )}
    </div>
  )
}
