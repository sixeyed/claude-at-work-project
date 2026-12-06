# Test report

Written by `scripts/test.sh` after every layer it runs, so an edit by hand is lost. Revision `5da0d372b46a`.

## Layers

| Layer | Result | Passed | Failed | Skipped | Revision |
|---|---|--:|--:|--:|---|
| Lint | ❌ failed | | | | ⚠️ `fa2d28a73bf5-dirty` |
| Unit | ✅ passed | 3575 | 0 | 11 | `5da0d372b46a` |
| Integration | ✅ passed | 883 | 0 | 0 | `5da0d372b46a` |
| End-to-end | ✅ passed | 36 | 0 | 0 | ⚠️ `fa2d28a73bf5-dirty` |

> ⚠️ Lint was recorded at another revision.

> ⚠️ End-to-end was recorded at another revision.

## Failures

None.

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

### Mentions

1 of 1 passed.

| Scenario | Result |
|---|---|
| Grace follows Ada's mention to the message | ✅ passed |

### Message actions

1 of 1 passed.

| Scenario | Result |
|---|---|
| On a touch screen, Ada reacts to Grace's message and replies in its thread | ✅ passed |

### Message links

1 of 1 passed.

| Scenario | Result |
|---|---|
| Ada opens a link to a message sixty messages back | ✅ passed |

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

### Resizable, hideable panels

1 of 1 passed.

| Scenario | Result |
|---|---|
| Ada's wider sidebar stays hidden across a reload and comes back at its width | ✅ passed |

### Search

2 of 2 passed.

| Scenario | Result |
|---|---|
| Ada finds a message and opens it in its channel | ✅ passed |
| Ada narrows a search to what Grace said in one channel | ✅ passed |

### Seeing each other in a design

1 of 1 passed.

| Scenario | Result |
|---|---|
| Ada sees where Grace points and what she selects, and sees her go | ✅ passed |

### Sessions

3 of 3 passed.

| Scenario | Result |
|---|---|
| Ada signs out and stays signed out after reloading | ✅ passed |
| Following a channel link without signing in asks for sign-in | ✅ passed |
| Ada switches workspace and leaves the demo channels behind | ✅ passed |

### Sharing a design

1 of 1 passed.

| Scenario | Result |
|---|---|
| Grace opens the design Ada shared to a channel | ✅ passed |

### Threads

1 of 1 passed.

| Scenario | Result |
|---|---|
| Grace sees Ada's reply in a thread without reloading | ✅ passed |

## By service

| Service | Unit | Integration |
|---|---|---|
| asset | ✅ 41 passed | ✅ 35 passed |
| auth | ✅ 122 passed | ✅ 190 passed |
| canvas | ✅ 74 passed | ✅ 76 passed |
| messaging | ✅ 232 passed | ✅ 420 passed |
| other | ✅ 1185 passed, 11 skipped | ✅ 113 passed |
| shared | ✅ 117 passed | ✅ 26 passed |
| testkit | ✅ 215 passed | ✅ 6 passed |
| worker | ✅ 19 passed | ✅ 17 passed |
| frontend | ✅ 1570 passed | — |

## Coverage

Unit tests only.

| Package | Lines | Branches |
|---|---|---|
| asset | `██████░░░░` 66% | `█████░░░░░` 54% |
| auth | `██████░░░░` 62% | `██░░░░░░░░` 23% |
| canvas | `██████░░░░` 62% | `███░░░░░░░` 38% |
| contracts | `██████████` 100% | — |
| messaging | `█████░░░░░` 57% | `███░░░░░░░` 36% |
| shared | `█████████░` 92% | `████████░░` 82% |
| worker | `██████░░░░` 65% | `███░░░░░░░` 30% |
| frontend | `█████████░` 95% | `████████░░` 89% |
