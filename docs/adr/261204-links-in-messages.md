# Links in messages: a hand-written scanner, router links in place, rows that are not anchors

- **Status:** Accepted
- **Date:** 2026-12-04

## Context

Issue gh-40 lets a person send an open design's link to a channel or DM, and makes every `http(s)` URL
in message text a link — this app's own opening in place, any other in a new tab. Three things had to be
settled: how a body is scanned for URLs, how an in-app link navigates, and what to do with the search and
Mentions rows, which were each one anchor wrapping the whole message — and anchors do not nest.

Nothing is stored: the design link is a plain absolute URL in the body, so it travels, is indexed and is
found by search like any text. Who may open a design is unchanged (D49).

## Decision

**A hand-written scanner, `segmentBody`**, over a linkify library. It cuts code spans first, then
`<@id>` tokens, then finds URLs in what is left. The package has no such library, and the issue's
end-of-URL rules (a trailing mark or an unmatched `)` is text) would have had to override one anyway.

**An in-app link is a router `<Link>`** to the URL's path, search and hash; another origin is an anchor
with `target="_blank" rel="noopener noreferrer"`. react-router already leaves a modified, middle or
`target` click to the browser, so no click handler restates that rule, and "open in new tab" opens this
app at the path.

**Search and Mentions rows become a `<div>`** holding the test hook, whose meta line is the message's
`<Link>`; a plain primary click elsewhere navigates through one rule, `opensRow`: no modifier, not
prevented, not inside an anchor. A middle or modified click on a row's text does nothing; the meta link
is the anchor for that.

## Consequences

Links appear on every path that renders `MessageText` — live, edited, thread replies, search, Mentions —
with no per-path code. Only `http` and `https` ever reach an `href`. The rows lose "the whole row is one
anchor": a middle-click on a row's text no longer opens a tab; the meta line does. The scanner's choices
(URLs end at a glued mention token; a token in backticks is still a chip; two trailing marks both go) are
recorded as assumed in D56 and each is one branch to change. A message that holds a URL to another
workspace's design is a link like any other, and opening it is the 404 view with no name.

## Alternatives Considered

### A linkify library

Less code to write, but its own end-of-URL rules would be overridden for the trailing-mark rules, and a
dependency would carry URL-detection policy (bare domains, `www.`) the issue excludes.

### A hand-written click handler for in-app links

Would restate react-router's modified-click check and drift from it.

### A stretched-link overlay for the rows

Needs layout jsdom lacks to test, and blocks selecting the row's text.
