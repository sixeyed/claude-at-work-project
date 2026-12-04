/**
 * A design's address (gh-40 Req 3, 6, decision 26): `/d/<id>`, the route `App` already has.
 *
 * Built here and nowhere else, as `messageLink.ts` is for a message: the Designs list opens it
 * through the router, and Share and Copy link put the absolute form in front of other people.
 * No workspace is in it — a token is scoped to one, so the session says which it is read in.
 */

export function designLink(documentId: string): string {
  return `/d/${documentId}`
}

/** The link with this origin in front — what goes in a message or on the clipboard. */
export function absoluteDesignLink(
  documentId: string,
  origin: string = window.location.origin,
): string {
  return `${origin}${designLink(documentId)}`
}
