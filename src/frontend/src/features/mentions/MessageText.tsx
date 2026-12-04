/**
 * A message body with its `<@id>` tokens shown as `@Name` (gh-29 Req 5, decision 26).
 *
 * The name is the directory's current one, for every reader, so a rename (gh-5) shows in
 * every message at once; an id the directory lacks reads `@unknown`. Only the mention is an
 * element — the words around it stay plain text children, never markup.
 *
 * Every `http(s)` URL in the text is a link (gh-40, `segmentBody`): this app's own opens in
 * place, any other in a new tab. Backtick code spans keep their URLs as text.
 *
 * In Pop every chip is lime, whoever it names: "the same for every reader". The reader's own
 * mention is set apart by the message row's violet shadow, not by the chip (decision 17).
 */

import { Fragment, useContext } from 'react'

import { MessageLink } from '../links/MessageLink'
import { segmentBody } from '../links/messageSegments'
import { MentionDirectoryContext } from './MentionContext'

export function MessageText({ body }: { body: string }) {
  const { nameOf } = useContext(MentionDirectoryContext)

  return (
    <>
      {segmentBody(body).map((segment, index) =>
        segment.kind === 'text' ? (
          <Fragment key={index}>{segment.text}</Fragment>
        ) : segment.kind === 'link' ? (
          <MessageLink key={index} url={segment.url} />
        ) : (
          <span
            key={index}
            data-mention-id={segment.userId}
            className="rounded-sm bg-you px-1.5 py-px font-bold text-you-ink"
          >
            {`@${nameOf(segment.userId) ?? 'unknown'}`}
          </span>
        ),
      )}
    </>
  )
}
