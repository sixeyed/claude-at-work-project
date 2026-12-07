# Plan review — gh-52, round 2: approved

All four round-1 findings are fixed in the plan, and I checked each fix against the repo. The
`unpostable` rule and the integration test's refused message now follow Messaging's visibility
rule. Creates are no longer retried after an unknown outcome. The three guard tests prove their
positive in the same test, and the three silent readings are now decision rows. No critical or
major finding is open. Two minor points are listed below for later stages.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. factory-bot can post in a public channel (critical) | Correction 3 and decision 35 restated as "outside the workspace, or not public and not in `loaded_members`". `test_unpostable_follows_messagings_visibility_rule` flips each input. Task 4's refused message is Ada's in `leads`, and factory-bot's `#general` message is asserted posted | **resolved.** I checked the test bible (`tools/seed/tests/fixtures/story/bible.yaml`): Mira is northwind-only, `leads` is private with petra/rui/asha, `dm-petra-rui` and `dm-ada-tess` exist, and Ada is in `collabhub`. `load.py:143-159` gives Ada `MEMBER`, so `act-as` mints her a token and only the post is refused. Petra is a member of `leads`, so her top-level reply posts |
| 2. A retry after a committed write duplicates it (major) | Decision 37 and correction 6: `post` and `create_design` are not retried on a read-side transport error or a 5xx. Decision 28 lists the idempotent writes. `as_write_failed` is split known/unknown. httpx timeouts are set | **resolved.** `messages.py:378-395` commits, then publishes and enqueues, so a 5xx after the commit is real. Every httpx type the plan names exists in the installed httpx (`_exceptions.py:140-232`). The two writer tests are each other's positive, and the `with_retries` tests cover both `idempotent` values. The departure from Req 12's letter is recorded (correction 6) |
| 3. Three guard tests green at red (major) | Checksum test asserts `checksum mismatch` and builds the matching package in the same test. The disabled-component test renders its positive. `no_other_client` is merged into the client test | **resolved.** `seed.sh:79` says `checksum mismatch for $package`. Both halves are red at red (`unknown component`). The viewer unit test carries its own positive |
| 4. Three readings taken silently (major) | Decisions 27, 38 and 39, each with tests | **resolved.** Decision 27: one reaction per (person, emoji), citing `load.py:221-230`. Decision 38: the target's channel, and a DM becomes `a direct message`. DM channels are stored under `pair_name` (`load.py:182-186`), so the literal is sound. Decision 39: what each skipped drawing write abandons, with three runner tests, and `draw` moved into the runner so it is unit-tested |

Items taken from *Left for later stages*: the literal scope in `test_act_as.py`, `FAKE_SHASUM`,
the per-cycle `Status` reset, the README and `values.yaml` notes, and the late-message test
anchored to a recorded `sleep`. All are present (Tasks 3, 4, 5 and 10).

## Findings

### 1. Over length — minor
**Where:** whole plan · **Checked:** `wc -l` gives 679 lines, and *Review responses* starts at
line 654, so the plan body is about 653 lines.
The workflow's limit is 600. The writer says why: the decisions and tests this review asked
for. The extra length is not padding, so I am not blocking on it.

### 2. A design whose `join` is skipped leaves an empty, named design — minor
**Where:** decision 39 · **Checked:** plan text.
When `create` and `rename` succeed and `join` fails four times, the design stays in Canvas,
named and empty, until the next reset. Decision 39 accepts this ("abandoned"). The README or
D60 text could mention it, but it does not need a change.

## Left for later stages

- Findings 1 and 2 above.
- From round 1, still open: Req 4's extra load. About one message a second keeps `jobs:index`
  fed continuously. The acceptance pass could note the Worker's lag on the preview.
- Test pair: under decision 37 an uncertain create is left out of the map. Its replies then go
  top-level and get no reactions, the same as a skip. Pin that only if the plan's tests already
  reach it. Do not add a timing test for a real read timeout: the plan lists that under *what no
  test covers*.
- Code pair: `join` is idempotent, so it is retried on every failure (decision 28). A retry
  after a half-open socket should not leave two `AsyncClient`s connected. Close any earlier
  client before reconnecting.

## Checked and sound

- The Review responses section answers every round-1 finding, numbered as round 1 numbered them.
- `as_write_failed`'s two tests use httpx's own types with no I/O. `httpx.ReadTimeout("x")` and
  `httpx.Response(503)` both construct without a request.
- `test_replay_writer.py`'s red is `ModuleNotFoundError`, which is right because the whole file
  needs `seed.replay.writer`.
- The new runner tests have positives: the abandoned-create test draws a second design whole,
  and the shape-skip test sends shape 1.
- The file map lists `test_replay_writer.py` in Task 3, in the test-writer's scope. No GREEN
  task writes a test.
- The self-review's requirement map is updated for Req 2 and Req 12.
