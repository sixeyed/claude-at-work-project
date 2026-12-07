# Test report

Written by `scripts/test.sh` after every layer it runs, so an edit by hand is lost. Revision `ed847674e56a-dirty`.

## Layers

| Layer | Result | Passed | Failed | Skipped | Revision |
|---|---|--:|--:|--:|---|
| Lint | ✅ passed | | | | `ed847674e56a-dirty` |
| Unit | ❌ failed | 2103 | 2 | 11 | `ed847674e56a-dirty` |
| Integration | ✅ passed | 900 | 0 | 0 | `ed847674e56a-dirty` |
| End-to-end | ✅ passed | 36 | 0 | 0 | `ed847674e56a-dirty` |

## Failures

### Unit · other · `tools.seed.tests.unit.test_replay_text::test_a_link_to_a_mapped_message_is_its_url_with_the_mapped_id`

```text
AssertionError: assert 'a https://de...-538388936f56' == 'a https://de...-538388936f56'
  
  Skipping 97 identical leading characters in diff, use -v to show
  - 648420629 b https://demo.example/c/019edee4-d800-7011-a437-e4d377f4bf4e?message=c1bea606-0bd7-43c8-b69b-538388936f56
  + 648420629 and b https://demo.example/c/019edee4-d800-7011-a437-e4d377f4bf4e?message=c1bea606-0bd7-43c8-b69b-538388936f56
  ?           ++++
```

### Unit · testkit · `src.services.testkit.tests.unit.test_demo_scripts::test_a_demo_preview_installs_both_charts_in_demo_mode_and_seeds_nothing`

```text
AssertionError: assert 2 == 1
 +  where 2 = len(['docker build --file /home/runner/work/claude-at-work-project/caw-gh-52/docker/demo/Dockerfile --tag localhost:5500/c...home/runner/work/claude-at-work-project/caw-gh-52', 'docker buildx imagetools inspect localhost:5500/collabhub/demo:t'])
 +    where ['docker build --file /home/runner/work/claude-at-work-project/caw-gh-52/docker/demo/Dockerfile --tag localhost:5500/c...home/runner/work/claude-at-work-project/caw-gh-52', 'docker buildx imagetools inspect localhost:5500/collabhub/demo:t'] = _demo_builds(['k3d cluster get collabhub', 'k3d cluster start collabhub', 'docker build --file /home/runner/work/claude-at-work-pro...de2dd62dd /home/runner/work/claude-at-work-project/caw-gh-52', 'docker push localhost:5500/collabhub/messaging:t', ...])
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
| asset | ✅ 41 passed | ✅ 36 passed |
| auth | ✅ 125 passed | ✅ 198 passed |
| canvas | ✅ 74 passed | ✅ 77 passed |
| messaging | ✅ 232 passed | ✅ 421 passed |
| other | ❌ 1 of 1281 failed | ✅ 119 passed |
| shared | ✅ 118 passed | ✅ 26 passed |
| testkit | ❌ 1 of 226 failed | ✅ 6 passed |
| worker | ✅ 19 passed | ✅ 17 passed |

## Coverage

Unit tests only.

| Package | Lines | Branches |
|---|---|---|
| asset | `██████░░░░` 66% | `█████░░░░░` 54% |
| auth | `██████░░░░` 62% | `██░░░░░░░░` 24% |
| canvas | `██████░░░░` 62% | `███░░░░░░░` 38% |
| contracts | `██████████` 100% | — |
| messaging | `█████░░░░░` 57% | `███░░░░░░░` 36% |
| shared | `█████████░` 92% | `████████░░` 82% |
| worker | `██████░░░░` 65% | `███░░░░░░░` 30% |
