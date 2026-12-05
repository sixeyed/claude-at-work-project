# Test report

Written by `scripts/test.sh` after every layer it runs, so an edit by hand is lost. Revision `fa2d28a73bf5-dirty`.

## Layers

| Layer | Result | Passed | Failed | Skipped | Revision |
|---|---|--:|--:|--:|---|
| Lint | ❌ failed | | | | `fa2d28a73bf5-dirty` |
| Unit | ❌ failed | 2004 | 1 | 11 | `fa2d28a73bf5-dirty` |
| Integration | ❌ failed | 882 | 1 | 0 | `fa2d28a73bf5-dirty` |
| End-to-end | ✅ passed | 36 | 0 | 0 | `fa2d28a73bf5-dirty` |

## Failures

### Unit · testkit · `src.services.testkit.tests.unit.test_seed_script::test_reset_on_k3d_runs_seed_reset_with_every_store`

```text
AssertionError: assert 'value-of---c...RE_ACCESS_KEY' == 'AK'
  
  - AK
  + value-of---context k3d-collabhub -n preview-x get secret collabhub-asset -o OBJECT_STORE_ACCESS_KEY
```

### Integration · other · `tools.seed.tests.integration.test_reset::test_without_demo_mode_nothing_changes_and_with_it_everything_does`

```text
AssertionError: assert ['726a5e2b-22...a56946a', ...] == ['prefix/nest...t', 'top.txt']
  
  At index 0 diff: '726a5e2b-2221-4e19-9e5b-9283872c9233/attachment/04382438-a875-47aa-86b9-579fec73c76a' != 'prefix/nested.txt'
  Left contains 28 more items, first extra item: '7f4b8dab-1c82-452a-9174-5acc23628fe4/attachment/01a247a7-d4fd-770f-9c79-a7fb6fc47f98'
  
  Full diff:
    [
  +     '726a5e2b-2221-4e19-9e5b-9283872c9233/attachment/04382438-a875-47aa-86b9-579fec73c76a',
  +     '79b53618-8dfb-4732-910b-d4e6cd7e9dca/attachment/17e59136-0c11-4ee9-a983-12abfa8a7575',
  +     '7f4b8dab-1c82-452a-9174-5acc23628fe4/attachment/01a247a7-d4fd-770f-9c79-a7fb6fc47f98',
  +     '7f4b8dab-1c82-452a-9174-5acc23628fe4/attachment/01a247a7-d532-705e-bec6-78bb1af664fc',
  +     '7f4b8dab-1c82-452a-9174-5acc23628fe4/attachment/01a247a7-d56e-73f5-97a2-1157216cca99',
  +     '7f4b8dab-1c82-452a-9174-5acc23628fe4/attachment/01a247a7-d5be-7191-966e-14933a56946a',
  +     '7f4b8dab-1c82-452a-9174-5acc23628fe4/attachment/01a247a7-d5e5-77e6-9ad7-8dcbe437ced7',
  +     '7f4b8dab-1c82-452a-9174-5acc23628fe4/attachment/01a247a7-d664-7089-8784-e12218749c1e',
  +     '7f4b8dab-1c82-452a-9174-5acc23628fe4/attachment/01a247a7-d71d-76f8-adb2-05161397d87c',
  +     '7f4b8dab-1c82-452a-9174-5acc23628fe4/attachment/01a247a7-d778-7423-9f85-bd8171d7e8da',
  +     '7f4b8dab-1c82-452a-9174-5acc23628fe4/attachment/01a247a7-d7ef-75c3-a445-f9072404a96f',
  +     '7f4b8dab-1c82-452a-9174-5acc23628fe4/attachment/01a247a7-d837-7031-ab77-6f49344cfcba',
  +     '7f4b8dab-1c82-452a-9174-5acc23628fe4/attachment/01a247a7-d884-7319-b382-4472830f6ef9',
… 18 more lines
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
| other | ✅ 1185 passed, 11 skipped | ❌ 1 of 113 failed |
| shared | ✅ 117 passed | ✅ 26 passed |
| testkit | ❌ 1 of 215 failed | ✅ 6 passed |
| worker | ✅ 19 passed | ✅ 17 passed |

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
