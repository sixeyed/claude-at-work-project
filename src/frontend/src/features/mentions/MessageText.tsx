/**
 * A message body with its `<@id>` tokens shown as `@Name` (gh-29 Req 5, decision 26).
 *
 * The name is the directory's current one, for every reader, so a rename (gh-5) shows in
 * every message at once; an id the directory lacks reads `@unknown`. Only the mention is an
 * element — the words around it stay plain text children, never markup.
 */

import { Fragment, useContext } from 'react'

import { MentionDirectoryContext } from './MentionContext'
import { splitMentions } from './mentionTokens'

export function MessageText({ body }: { body: string }) {
  const { nameOf } = useContext(MentionDirectoryContext)

  return (
    <>
      {splitMentions(body).map((segment, index) =>
        segment.kind === 'text' ? (
          <Fragment key={index}>{segment.text}</Fragment>
        ) : (
          <span
            key={index}
            data-mention-id={segment.userId}
            className="rounded bg-accent/15 px-0.5 font-medium text-accent"
          >
            {`@${nameOf(segment.userId) ?? 'unknown'}`}
          </span>
        ),
      )}
    </>
  )
}
