# Test report

Written by `scripts/test.sh` after every layer it runs, so an edit by hand is lost. Revision `a7ceca3d6a59-dirty`.

## Layers

| Layer | Result | Passed | Failed | Skipped | Revision |
|---|---|--:|--:|--:|---|
| Lint | ✅ passed | | | | `a7ceca3d6a59-dirty` |
| Unit | ❌ failed | 2385 | 6 | 0 | `a7ceca3d6a59-dirty` |
| Integration | ✅ passed | 684 | 0 | 0 | `a7ceca3d6a59-dirty` |
| End-to-end | ✅ passed | 30 | 0 | 0 | `a7ceca3d6a59-dirty` |

## Failures

### Unit · frontend · `src/App.designs.test.tsx::the canvas socket > a workspace switch closes it and opens none for the new token`

```text
connectCanvas() has not been called
```

### Unit · frontend · `src/App.designs.test.tsx::the canvas socket > leaving for the list emits leave_document and closes it`

```text
connectCanvas() has not been called
```

### Unit · frontend · `src/App.designs.test.tsx::the canvas socket > opening a design opens one, with the session’s token`

```text
connectCanvas() has not been called
```

### Unit · frontend · `src/App.narrow.test.tsx::the drawer > creating a channel closes it and opens the channel`

```text
expected '/' to be '/c/0199a000-0000-7000-8000-00000000c0…' // Object.is equality
```

### Unit · frontend · `src/features/canvas/canvasSync.test.ts::sending local edits > starts a second window with the next edit: one at 60 ms is sent at 110`

```text
expected [] to deeply equal [ 'b' ]
```

### Unit · frontend · `src/features/canvas/canvasSync.test.ts::the handshake > sends the diff the server lacks`

```text
expected [] to deeply equal [ 'two' ]
```

## Journeys

### Channels

4 of 4 passed.

| Scenario | Result |
|---|---|
| Ada signs in and sees her workspace | ✅ passed |
| Ada creates a public channel and lands in it | ✅ passed |
| A new public channel appears for another member | ✅ passed |
| Ada creates a private channel and only she can see it | ✅ passed |

### CollabHub on a phone

1 of 1 passed.

| Scenario | Result |
|---|---|
| On a phone, Ada picks a channel from the drawer, replies in a thread and goes Back | ✅ passed |

### Designs

1 of 1 passed.

| Scenario | Result |
|---|---|
| Grace opens the design Ada created and renamed | ✅ passed |

### Direct messages

1 of 1 passed.

| Scenario | Result |
|---|---|
| Grace sees the direct message Ada starts, and replies | ✅ passed |

### Display names

1 of 1 passed.

| Scenario | Result |
|---|---|
| Grace sees the name Alan chose on his message | ✅ passed |

### Drawing together on a design

2 of 2 passed.

| Scenario | Result |
|---|---|
| Grace recolours the rectangle Ada draws, and Ada's reload keeps it | ✅ passed |
| The ellipse Grace draws offline reaches Ada when she is back | ✅ passed |

### File attachments

1 of 1 passed.

| Scenario | Result |
|---|---|
| Grace sees the image and the PDF Ada sends | ✅ passed |

### Message actions

1 of 1 passed.

| Scenario | Result |
|---|---|
| On a touch screen, Ada reacts to Grace's message and replies in its thread | ✅ passed |

### Messages

4 of 4 passed.

| Scenario | Result |
|---|---|
| Ada sends a message and sees it in the channel | ✅ passed |
| Grace sees Ada's message after reloading | ✅ passed |
| Ada edits her own message and it shows an edited marker | ✅ passed |
| Ada deletes her own message and a tombstone remains after reload | ✅ passed |

### Permissions

3 of 3 passed.

| Scenario | Result |
|---|---|
| An admin adds a member to a private channel and they can see it | ✅ passed |
| Removing a member revokes their view of the private channel | ✅ passed |
| A non-member cannot open a private channel by its URL | ✅ passed |

### Reactions

1 of 1 passed.

| Scenario | Result |
|---|---|
| Grace sees Ada's reaction without reloading | ✅ passed |

### Read state

1 of 1 passed.

| Scenario | Result |
|---|---|
| Grace's unread count clears once she has read the channel | ✅ passed |

### Real-time delivery

4 of 4 passed.

| Scenario | Result |
|---|---|
| Grace sees Ada's message without reloading | ✅ passed |
| Ada's edit propagates to Grace live | ✅ passed |
| Ada's delete propagates to Grace live | ✅ passed |
| The stream recovers after the connection drops | ✅ passed |

### Search

1 of 1 passed.

| Scenario | Result |
|---|---|
| Ada finds a message and opens it in its channel | ✅ passed |

### Sessions

3 of 3 passed.

| Scenario | Result |
|---|---|
| Ada signs out and stays signed out after reloading | ✅ passed |
| Following a channel link without signing in asks for sign-in | ✅ passed |
| Ada switches workspace and leaves the demo channels behind | ✅ passed |

### Threads

1 of 1 passed.

| Scenario | Result |
|---|---|
| Grace sees Ada's reply in a thread without reloading | ✅ passed |

## By service

| Service | Unit | Integration |
|---|---|---|
| asset | ✅ 39 passed | ✅ 34 passed |
| auth | ✅ 116 passed | ✅ 171 passed |
| canvas | ✅ 37 passed | ✅ 51 passed |
| messaging | ✅ 136 passed | ✅ 325 passed |
| other | ✅ 943 passed | ✅ 54 passed |
| shared | ✅ 107 passed | ✅ 26 passed |
| testkit | ✅ 137 passed | ✅ 6 passed |
| worker | ✅ 19 passed | ✅ 17 passed |
| frontend | ❌ 6 of 857 failed | — |

## Coverage

Unit tests only.

| Package | Lines | Branches |
|---|---|---|
| asset | `██████░░░░` 66% | `█████░░░░░` 54% |
| auth | `██████░░░░` 61% | `██░░░░░░░░` 23% |
| canvas | `██████░░░░` 60% | `██░░░░░░░░` 26% |
| contracts | `██████████` 100% | — |
| messaging | `█████░░░░░` 56% | `███░░░░░░░` 31% |
| shared | `█████████░` 90% | `███████░░░` 76% |
| worker | `██████░░░░` 65% | `███░░░░░░░` 30% |
