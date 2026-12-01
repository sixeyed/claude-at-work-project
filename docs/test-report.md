# Test report

Written by `scripts/test.sh` after every layer it runs, so an edit by hand is lost. Revision `4ccd64f3c975-dirty`.

## Layers

| Layer | Result | Passed | Failed | Skipped | Revision |
|---|---|--:|--:|--:|---|
| Lint | ✅ passed | | | | `4ccd64f3c975-dirty` |
| Unit | ✅ passed | 2521 | 0 | 0 | `4ccd64f3c975-dirty` |
| Integration | ✅ passed | 703 | 0 | 0 | `4ccd64f3c975-dirty` |
| End-to-end | ❌ failed | 30 | 1 | 0 | `4ccd64f3c975-dirty` |

## Failures

### End-to-end · Seeing each other in a design · Ada sees where Grace points and what she selects, and sees her go

```text
AssertionError: no chip for 'grace' on 'Rectangle'
assert False
 +  where False = has_selection_chip('Rectangle', 'grace')
 +    where has_selection_chip = <bdd.pages.chat_page.ChatPage object at 0x727258038aa0>.has_selection_chip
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

### Seeing each other in a design

0 of 1 passed, 1 failed.

| Scenario | Result |
|---|---|
| Ada sees where Grace points and what she selects, and sees her go | ❌ failed |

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
| canvas | ✅ 69 passed | ✅ 70 passed |
| messaging | ✅ 136 passed | ✅ 325 passed |
| other | ✅ 943 passed | ✅ 54 passed |
| shared | ✅ 107 passed | ✅ 26 passed |
| testkit | ✅ 137 passed | ✅ 6 passed |
| worker | ✅ 19 passed | ✅ 17 passed |
| frontend | ✅ 955 passed | — |

## Coverage

Unit tests only.

| Package | Lines | Branches |
|---|---|---|
| asset | `██████░░░░` 66% | `█████░░░░░` 54% |
| auth | `██████░░░░` 61% | `██░░░░░░░░` 23% |
| canvas | `██████░░░░` 62% | `████░░░░░░` 40% |
| contracts | `██████████` 100% | — |
| messaging | `█████░░░░░` 56% | `███░░░░░░░` 31% |
| shared | `█████████░` 90% | `███████░░░` 76% |
| worker | `██████░░░░` 65% | `███░░░░░░░` 30% |
| frontend | `█████████░` 94% | `████████░░` 87% |
