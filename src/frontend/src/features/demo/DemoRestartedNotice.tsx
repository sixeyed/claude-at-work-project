import { Button } from '../../components/Button'

/**
 * Said once a demo has started again from the beginning (D59), until it is dismissed.
 *
 * Fixed at the top of the viewport and rendered by `App` outside its routes, so it survives
 * the navigation to `#general` that a restart makes. It is a `status`, as the demo banner is.
 */
export function DemoRestartedNotice({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div
      role="status"
      data-testid="demo-restarted"
      className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-3 border-b-2 border-ink bg-surface px-(--gutter) py-2 text-sm font-bold text-ink"
    >
      <span>The demo started again from the beginning.</span>
      <Button variant="plain" onClick={onDismiss}>
        Dismiss
      </Button>
    </div>
  )
}
