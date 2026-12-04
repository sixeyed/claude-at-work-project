/**
 * A URL in a message (gh-40 Req 7, 9). Its text is always the URL as written.
 *
 * This app's own origin is a router `<Link>`: a plain click navigates in place with no page load,
 * and react-router leaves a modified, middle or `target` click to the browser, so "open in new
 * tab" opens this app at the path. Any other origin is a plain anchor in a new tab; `noopener
 * noreferrer` keeps that page from reaching back. `data-testid` is for the BDD suite.
 */

import { Link } from 'react-router-dom'

import { linkTarget } from './messageSegments'

const CLASS = 'text-accent underline [overflow-wrap:anywhere]'

export function MessageLink({ url }: { url: string }) {
  const target = linkTarget(url)
  return target.kind === 'internal' ? (
    <Link to={target.to} data-testid="message-text-link" className={CLASS}>
      {url}
    </Link>
  ) : (
    <a
      href={target.href}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="message-text-link"
      className={CLASS}
    >
      {url}
    </a>
  )
}
