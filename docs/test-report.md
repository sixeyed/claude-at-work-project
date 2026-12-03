# Test report

Written by `scripts/test.sh` after every layer it runs, so an edit by hand is lost. Revision `50b60bafe051-dirty`.

## Layers

| Layer | Result | Passed | Failed | Skipped | Revision |
|---|---|--:|--:|--:|---|
| Lint | ✅ passed | | | | `50b60bafe051-dirty` |
| Unit | ❌ failed | 2989 | 3 | 0 | `50b60bafe051-dirty` |
| Integration | ⚪ not run | | | | |
| End-to-end | ✅ passed | 34 | 0 | 0 | `50b60bafe051-dirty` |

## Failures

### Unit · frontend · `src/App.narrow.test.tsx::the drawer > creating a channel from + closes the dialog and the drawer, opens the channel, focus on ☰`

```text
expected '/' to be '/c/0199a000-0000-7000-8000-00000000c0…' // Object.is equality
```

### Unit · frontend · `src/features/search/SearchBox.test.tsx::SearchBox > refetches when the same query is submitted again`

```text
Found multiple elements with the role "searchbox" and name "Search messages"  Here are the matching elements:  Ignored nodes: comments, script, style [36m<input[39m   [33mclass[39m=[32m"min-h-11 rounded-lg border-2 bg-surface px-3.5 text-sm text-ink focus-visible:shadow-pop-focus border-ink w-full"[39m   [33mdata-testid[39m=[32m"search-box"[39m   [33mid[39m=[32m"_r_9_"[39m   [33mmaxlength[39m=[32m"200"[39m   [33mname[39m=[32m"q"[39m   [33mplaceholder[39m=[32m"Search messages"[39m   [33mtype[39m=[32m"search"[39m   [33mvalue[39m=[32m"x"[39m [36m/>[39m  Ignored nodes: comments, script, style [36m<input[39m   [33mclass[39m=[32m"min-h-11 rounded-lg border-2 bg-surface px-3.5 text-sm text-ink focus-visible:shadow-pop-focus border-ink w-full"[39m   [33mdata-testid[39m=[32m"search-box"[39m   [33mid[39m=[32m"_r_a_"[39m   [33mmaxlength[39m=[32m"200"[39m   [33mname[39m=[32m"q"[39m   [33mplaceholder[39m=[32m"Search messages"[39m   [33mtype[39m=[32m"search"[39m   [33mvalue[39m=[32m"x"[39m [36m/>[39m  (If this is intentional, then use the `*AllBy*` variant of the query (like `queryAllByText`, `getAllByText`, or `findAllByText`)).  Ignored nodes: comments, script, style [36m<body>[39m   [36m<div>[39m     [36m<form[39m       [33maria-label[39m=[32m"Search messages"[39m       [33mclass[39m=[32m"p-3"[39m       [33mrole[39m=[32m"search"[39m     [36m>[39m       [36m<div[39m         [33mclass[39m=[32m"flex flex-col gap-1"[39m       [36m>[39m         [36m<label[39m           [33mclass[39m=[32m"text-sm font-bold text-ink"[39m           [33mfor[39m=[32m"_r_9_"[39m         [36m>[39m           [0mSearch messages[0m         [36m</label>[39m         [36m<input[39m           [33mclass[39m=[32m"min-h-11 rounded-lg border-2 bg-surface px-3.5 text-sm text-ink focus-visible:shadow-pop-focus border-ink w-full"[39m           [33mdata-testid[39m=[32m"search-box"[39m           [33mid[39m=[32m"_r_9_"[39m           [33mmaxlength[39m=[32m"200"[39m           [33mname[39m=[32m"q"[39m           [33mplaceholder[39m=[32m"Search messages"[39m           [33mtype[39m=[32m"search"[39m           [33mvalue[39m=[32m"x"[39m         [36m/>[39m       [36m</div>[39m     [36m</form>[39m     [36m<div[39m       [33mclass[39m=[32m"flex flex-col gap-3 p-6"[39m     [36m>[39m       [36m<form[39m         [33maria-label[39m=[32m"Search messages"[39m         [33mclass[39m=[32m"p-3"[39m         [33mrole[39m=[32m"search"[39m       [36m>[39m         [36m<div[39m           [33mclass[39m=[32m"flex flex-col gap-1"[39m         [36m>[39m           [36m<label[39m             [33mclass[39m=[32m"text-sm font-bold text-ink"[39m             [33mfor[39m=[32m"_r_a_"[39m           [36m>[39m             [0mSearch messages[0m           [36m</label>[39m           [36m<input[39m             [33mclass[39m=[32m"min-h-11 rounded-lg border-2 bg-surface px-3.5 text-sm text-ink focus-visible:shadow-pop-focus border-ink w-full"[39m             [33mdata-testid[39m=[32m"search-box"[39m             [33mid[39m=[32m"_r_a_"[39m             [33mmaxlength[39m=[32m"200"[39m             [33mname[39m=[32m"q"[39m             [33mplaceholder[39m=[32m"Search messages"[39m             [33mtype[39m=[32m"search"[39m             [33mvalue[39m=[32m"x"[39m           [36m/>[39m         [36m</div>[39m       [36m</form>[39m       [36m<ul[39m         [33maria-label[39m=[32m"Search results"[39m         [33mclass[39m=[32m"flex flex-col"[39m       [36m>[39m         [36m<li>[39m           [36m<a[39m             [33mclass[39m=[32m"flex min-h-11 flex-col gap-0.5 rounded-xl px-3 py-2 hover:bg-surface"[39m             [33mdata-discover[39m=[32m"true"[39m             [33mdata-message-id[39m=[32m"29193f69-735f-4f59-a83c-5a4ebc9469d5"[39m             [33mdata-testid[39m=[32m"search-result"[39m             [33mhref[39m=[32m"/c/channel-general?message=29193f69-735f-4f59-a83c-5a4ebc9469d5"[39m           [36m>[39m             [36m<span[39m               [33mclass[39m=[32m"flex items-baseline gap-2 text-xs text-ink-muted"[39m             [36m>[39m               [36m<span[39m                 [33mclass[39m=[32m"font-bold text-ink"[39m               [36m>[39m                 [0m#general[0m               [36m</span>[39m               [36m<span>[39m                 [0mAda Lovelace[0m               [36m</span>[39m               [36m<time[39m                 [33mdatetime[39m=[32m"2026-09-15T09:00:00Z"[39m               [36m>[39m                 [0mSep 15, 2026, 9:00 AM[0m               [36m</time>[39m             [36m</span>[39m             [36m<p[39m               [33mclass[39m=[32m"text-sm whitespace-pre-wrap text-ink [overflow-wrap:anywhere]"[39m             [36m>[39m               [0ma hit[0m             [36m</p>[39m           [36m</a>[39m         [36m</li>[39m       [36m</ul>[39m     [36m</div>[39m   [36m</div>[39m [36m</body>[39m
```

### Unit · frontend · `src/features/search/SearchBox.test.tsx::SearchBox filters > resubmitting a filtered search refetches without a new history entry`

```text
Found multiple elements with the role "searchbox" and name "Search messages"  Here are the matching elements:  Ignored nodes: comments, script, style [36m<input[39m   [33mclass[39m=[32m"min-h-11 rounded-lg border-2 bg-surface px-3.5 text-sm text-ink focus-visible:shadow-pop-focus border-ink w-full"[39m   [33mdata-testid[39m=[32m"search-box"[39m   [33mid[39m=[32m"_r_p_"[39m   [33mmaxlength[39m=[32m"200"[39m   [33mname[39m=[32m"q"[39m   [33mplaceholder[39m=[32m"Search messages"[39m   [33mtype[39m=[32m"search"[39m   [33mvalue[39m=[32m"x"[39m [36m/>[39m  Ignored nodes: comments, script, style [36m<input[39m   [33mclass[39m=[32m"min-h-11 rounded-lg border-2 bg-surface px-3.5 text-sm text-ink focus-visible:shadow-pop-focus border-ink w-full"[39m   [33mdata-testid[39m=[32m"search-box"[39m   [33mid[39m=[32m"_r_q_"[39m   [33mmaxlength[39m=[32m"200"[39m   [33mname[39m=[32m"q"[39m   [33mplaceholder[39m=[32m"Search messages"[39m   [33mtype[39m=[32m"search"[39m   [33mvalue[39m=[32m"x"[39m [36m/>[39m  (If this is intentional, then use the `*AllBy*` variant of the query (like `queryAllByText`, `getAllByText`, or `findAllByText`)).  Ignored nodes: comments, script, style [36m<body>[39m   [36m<div>[39m     [36m<form[39m       [33maria-label[39m=[32m"Search messages"[39m       [33mclass[39m=[32m"p-3"[39m       [33mrole[39m=[32m"search"[39m     [36m>[39m       [36m<div[39m         [33mclass[39m=[32m"flex flex-col gap-1"[39m       [36m>[39m         [36m<label[39m           [33mclass[39m=[32m"text-sm font-bold text-ink"[39m           [33mfor[39m=[32m"_r_p_"[39m         [36m>[39m           [0mSearch messages[0m         [36m</label>[39m         [36m<input[39m           [33mclass[39m=[32m"min-h-11 rounded-lg border-2 bg-surface px-3.5 text-sm text-ink focus-visible:shadow-pop-focus border-ink w-full"[39m           [33mdata-testid[39m=[32m"search-box"[39m           [33mid[39m=[32m"_r_p_"[39m           [33mmaxlength[39m=[32m"200"[39m           [33mname[39m=[32m"q"[39m           [33mplaceholder[39m=[32m"Search messages"[39m           [33mtype[39m=[32m"search"[39m           [33mvalue[39m=[32m"x"[39m         [36m/>[39m       [36m</div>[39m     [36m</form>[39m     [36m<div[39m       [33mclass[39m=[32m"flex flex-col gap-3 p-6"[39m     [36m>[39m       [36m<form[39m         [33maria-label[39m=[32m"Search messages"[39m         [33mclass[39m=[32m"p-3"[39m         [33mrole[39m=[32m"search"[39m       [36m>[39m         [36m<div[39m           [33mclass[39m=[32m"flex flex-col gap-1"[39m         [36m>[39m           [36m<label[39m             [33mclass[39m=[32m"text-sm font-bold text-ink"[39m             [33mfor[39m=[32m"_r_q_"[39m           [36m>[39m             [0mSearch messages[0m           [36m</label>[39m           [36m<input[39m             [33mclass[39m=[32m"min-h-11 rounded-lg border-2 bg-surface px-3.5 text-sm text-ink focus-visible:shadow-pop-focus border-ink w-full"[39m             [33mdata-testid[39m=[32m"search-box"[39m             [33mid[39m=[32m"_r_q_"[39m             [33mmaxlength[39m=[32m"200"[39m             [33mname[39m=[32m"q"[39m             [33mplaceholder[39m=[32m"Search messages"[39m             [33mtype[39m=[32m"search"[39m             [33mvalue[39m=[32m"x"[39m           [36m/>[39m         [36m</div>[39m       [36m</form>[39m       [36m<ul[39m         [33maria-label[39m=[32m"Search filters"[39m         [33mclass[39m=[32m"flex flex-wrap gap-2"[39m       [36m>[39m         [36m<li[39m           [33mclass[39m=[32m"flex items-center gap-1 rounded-full border-2 border-ink bg-surface pl-3 text-xs text-ink"[39m           [33mdata-filter-label[39m=[32m"from: Grace Hopper"[39m           [33mdata-testid[39m=[32m"search-filter"[39m         [36m>[39m           [36m<span>[39m             [0mfrom: Grace Hopper[0m           [36m</span>[39m           [36m<button[39m             [33maria-label[39m=[32m"Remove filter from: Grace Hopper"[39m             [33mclass[39m=[32m"inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg disabled:cursor-not-allowed disabled:opacity-40 bg-surface-sunken text-ink border-2 border-ink hover:bg-surface border-0 bg-transparent"[39m             [33mtype[39m=[32m"button"[39m           [36m>[39m             [36m<svg[39m               [33maria-hidden[39m=[32m"true"[39m               [33mfill[39m=[32m"none"[39m               [33mheight[39m=[32m"20"[39m               [33mstroke[39m=[32m"currentColor"[39m               [33mstroke-linecap[39m=[32m"round"[39m               [33mstroke-linejoin[39m=[32m"round"[39m               [33mstroke-width[39m=[32m"2"[39m               [33mviewBox[39m=[32m"0 0 24 24"[39m               [33mwidth[39m=[32m"20"[39m             [36m>[39m               [36m<path[39m                 [33md[39m=[32m"M6 6l12 12M18 6 6 18"[39m               [36m/>[39m             [36m</svg>[39m           [36m</button>[39m         [36m</li>[39m       [36m</ul>[39m       [36m<ul[39m         [33maria-label[39m=[32m"Search results"[39m         [33mclass[39m=[32m"flex flex-col"[39m       [36m>[39m         [36m<li>[39m           [36m<a[39m             [33mclass[39m=[32m"flex min-h-11 flex-col gap-0.5 rounded-xl px-3 py-2 hover:bg-surface"[39m             [33mdata-discover[39m=[32m"true"[39m             [33mdata-message-id[39m=[32m"8baf9997-0df3-4229-a837-37f332180049"[39m             [33mdata-testid[39m=[32m"search-result"[39m             [33mhref[39m=[32m"/c/channel-general?message=8baf9997-0df3-4229-a837-37f332180049"[39m           [36m>[39m             [36m<span[39m               [33mclass[39m=[32m"flex items-baseline gap-2 text-xs text-ink-muted"[39m             [36m>[39m               [36m<span[39m                 [33mclass[39m=[32m"font-bold text-ink"[39m               [36m>[39m                 [0m#general[0m               [36m</span>[39m               [36m<span>[39m                 [0mGrace Hopper[0m               [36m</span>[39m               [36m<time[39m                 [33mdatetime[39m=[32m"2026-09-15T09:00:00Z"[39m               [36m>[39m                 [0mSep 15, 2026, 9:00 AM[0m               [36m</time>[39m             [36m</span>[39m             [36m<p[39m               [33mclass[39m=[32m"text-sm whitespace-pre-wrap text-ink [overflow-wrap:anywhere]"[39m             [36m>[39m               [0ma hit[0m             [36m</p>[39m           [36m</a>[39m         [36m</li>[39m       [36m</ul>[39m     [36m</div>[39m   [36m</div>[39m [36m</body>[39m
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

### Threads

1 of 1 passed.

| Scenario | Result |
|---|---|
| Grace sees Ada's reply in a thread without reloading | ✅ passed |

## By service

| Service | Unit | Integration |
|---|---|---|
| asset | ✅ 39 passed | — |
| auth | ✅ 116 passed | — |
| canvas | ✅ 72 passed | — |
| messaging | ✅ 230 passed | — |
| other | ✅ 964 passed | — |
| shared | ✅ 107 passed | — |
| testkit | ✅ 146 passed | — |
| worker | ✅ 19 passed | — |
| frontend | ❌ 3 of 1299 failed | — |

## Coverage

Unit tests only.

| Package | Lines | Branches |
|---|---|---|
| asset | `██████░░░░` 66% | `█████░░░░░` 54% |
| auth | `██████░░░░` 62% | `██░░░░░░░░` 23% |
| canvas | `██████░░░░` 62% | `████░░░░░░` 40% |
| contracts | `██████████` 100% | — |
| messaging | `█████░░░░░` 57% | `███░░░░░░░` 36% |
| shared | `█████████░` 90% | `███████░░░` 76% |
| worker | `██████░░░░` 65% | `███░░░░░░░` 30% |
