# Mentions are id tokens in the body, stored in Messaging

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

Issue gh-29 lets a person type `@` in any message box, pick someone who can see the channel,
and have that person see a live `@N` pill per channel and a workspace-wide Mentions list, each
mention new until it is read. Three things had to be settled: what a mention *is* in a message,
where "new" lives, and which service does the work. D18 (notification channels in v1) was open;
the issue's answer is in-app only.

Names are not stable — a rename (gh-5) must show everywhere — and Messaging owns no user
records (Conventions §2). "New" cannot be derived from the read marker: a mention removed and
added back must be new again, whatever its earlier state, and a reply's mention is not seen by
reading the channel.

## Decision

A mention is a `<@userId>` token in the message body (a hyphenated UUID, hex in either case);
the server reads only tokens. The SPA shows `@Name` in every box and converts to tokens on send,
and renders tokens as the directory's current name. Messaging keeps a table, `message_mentions`,
one row per (message, person) with its own `seen_at`, written only by `mentions.sync` after every
create, edit and delete on both transports, in the same transaction. Counts ride on the Channel
DTO (`mentionCount`) and `GET /mentions/count`; a `mentions_changed {channelId}` signal to the
person's own room makes the SPA refetch. D18 is settled as in-app only: no Worker handler, and
`jobs:notify` stays unused.

## Consequences

A rename shows in every message at once, and the body stays a plain string that search indexes
raw. Counting per person is an index lookup, and the three seen actions are the only writers of
`seen_at`. Costs: a public channel's mention creates a row for any id, because Messaging cannot
tell a workspace member from a stranger without Auth (D44) — inert, since every read is scoped by
the reader's workspace and visibility. A name typed by hand that matches a member exactly becomes
a mention. Search results do not find a person through a mention, because the index holds the
raw token. Push and email remain future work and would add a Worker handler on top of the table.

## Alternatives Considered

### Names in the body

Readable on the wire, but a rename breaks every old mention and two people can share a display
prefix; the server would have to resolve names, which it cannot.

### A Worker `notify.dispatch` handler

Needs an Auth internal endpoint to resolve recipients and gives no live in-app count; D18's
answer for v1 is in-app only, so it would build push infrastructure nobody asked for.

### Computing "new" from the read marker

Cannot say "new again" after a remove-and-re-add, and would mark a thread reply seen by reading
the channel. A stored `seen_at` can.
