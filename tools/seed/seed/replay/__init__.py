"""The demo replay (register D60): the seed corpus after the opening, posted through the services'
own APIs as the people who wrote it, one cycle after another.

`plan` and `text` are pure rules (which messages, when, the bodies, the id map); `runner` orders
the writes, retries them and ends a cycle; `writer` speaks HTTP to Messaging and Canvas and the
`/canvas` socket; `tokens` holds each person's access token; `status` serves `/status`;
`command` is `seed replay`, the `demo` component's entry point.
"""
