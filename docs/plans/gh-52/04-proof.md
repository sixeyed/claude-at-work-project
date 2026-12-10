# gh-52 — acceptance proof: accepted

## Summary
- A demo-mode deploy now comes alive: the new `demo` component resets the demo, then replays the seed corpus through the services' own APIs as the team. The viewer, who can only read, watches it happen.
- On the preview the read-only viewer saw new messages arrive in `#general` with no reload, a reply land in a thread under its root, reactions appear on messages posted after the test began, and a message whose `<@id>` mention is shown as `@Ada Brennan`.
- A new design appeared in the Designs list and, once opened, gained shapes one by one with its owner's named cursor ("Asha Menon", "Cora Nakamura").
- `POST /api/v1/internal/demo/act-as` is not routed from the public origin (the standard pack's check, named for it, passes). R1 timeouts, the `act-as` route and the chart are held by the branch's own unit and integration tests.

## Try it
- On GitHub, the PR's own preview: its origin is in the preview comment on the PR, and it stays up until the PR is approved or closed. Sign in as ada@collabhub.example (grace@collabhub.example too) with the preview password, which goes to the delivery's Slack thread — `collabhub` where Slack isn't set up. **A demo preview has no sign-in:** it opens as the read-only viewer on `#general`.
- Locally: `BRANCH=feature/gh-52 DEMO_MODE=1 scripts/deploy.sh preview up`, then `preview url`; `preview down` when you're done. Give it two minutes, then watch `#general`.

## Acceptance criteria
| # | Criterion | Proven by | Result | Screenshot |
|---|---|---|---|---|
| 1 | Within two minutes the viewer watching `#general` sees new messages without reloading, timed "just now" | `test_new_messages_arrive_in_general_without_reload` — ids recorded before waiting, a new one must appear, page never reloaded, its `datetime` is after the test began and under a minute old | **proven** | [link](../../../build/acceptance/feature/screenshots/test-new-messages-arrive-in-general-without-reload-chromium-new-message-in-general.png) |
| 2a | Within ten minutes a reply arrives in a thread under its root | `test_a_reply_arrives_in_a_thread_under_its_root` — a root whose `lastReplyAt` is after the test began; thread summary, panel's newest reply is after the start | **proven** | [link](../../../build/acceptance/feature/screenshots/test-a-reply-arrives-in-a-thread-under-its-root-chromium-reply-in-thread.png) |
| 2b | …a reaction is added to a message after it appeared | `test_a_reaction_is_added_after_a_message_appeared` — a message created after the test began carries a reaction chip (reactions are posted 5–90 s after their message) | **proven** | [link](../../../build/acceptance/feature/screenshots/test-a-reaction-is-added-after-a-message-appeared-chromium-reaction-chip.png) |
| 2c | …a message arrives with a mention rendered as a name | `test_a_mention_is_rendered_as_a_name` — a message created after the test began; its `[data-mention-id]` reads `@<name>`, not `@unknown`, and no `<@` is in the body | **proven** | [link](../../../build/acceptance/feature/screenshots/test-a-mention-is-rendered-as-a-name-chromium-mention-as-name.png) |
| 3 | Within ten minutes a design appears in Designs; opened, it gains shapes one by one with its owner's named cursor | `test_a_design_appears_and_is_drawn_with_its_owners_cursor` — names recorded before waiting, a new one must appear, ≥3 distinct layer counts seen, a `remote-cursor` with a name | **proven** | [link](../../../build/acceptance/feature/screenshots/test-a-design-appears-and-is-drawn-with-its-owners-cursor-chromium-design-drawn-2-shapes.png) |
| 4 | `scripts/smoke.sh` passes; its `/api/v1/internal/` check covers `act-as` | standard pack, incl. `test_the_internal_api_is_not_routed` and `test_act_as_is_not_routed` | **proven** | — |
| — | Req 1–3, 12 (internal: `act-as` refusals, `demo` client, tokens in-cluster) | `src/services/auth/tests/…/test_act_as.py` (integration, unit), chart render tests, `tools/seed/tests/unit/test_replay_*` | internal | — |
| — | Req 15 (R1 never hangs a request, every mode) | `test_r1_silent.py` in auth, messaging, canvas and asset integration tests; auth `test_r1_unreachable.py` | internal | — |

Every browser test records what exists *before* it waits (message ids, design names, a start instant) and accepts only what is new after it, so on `main`, where a demo preview stays still, each would time out.

## Preview
- Branch `feature/gh-52`, commit `543e12a` (the proof and `build/` are the only things written since), preview `preview-feature-gh-52`, up at https://feature-gh-52-collabhub.claude-at-work.com (gone by the time you read this).
- Deploy outcome: up, per `build/acceptance/preview-up.log`; `/api/v1/auth/config` answered `demoMode: true` and `cycleId` set (`test_a_demo_deploy_has_a_cycle` passed).
- Origin checks: `/.well-known/jwks.json` published; `/api/v1/internal/channels` and `/api/v1/internal/demo/act-as` both answer the SPA's HTML, not a service.

## Standard smoke pack
6 passed, 4 skipped (the sign-in-based ones, skipped by design in demo mode: the app loads signed-out, Ada signs in, a message survives a reload, an image round-trips). Run twice (step 3 and beside the feature pack): same result.

## Feature smoke pack
11 passed, 4 skipped (the same four) in the final run. The first run of the feature pack had three failures that were my test's fault, not the feature's: the reply test looked for a `threadRootId` on top-level messages (replies are shown by the root's `lastReplyAt`), and the reaction and mention tests looked for the row without scrolling the virtualised list. I fixed the tests and reran. The reaction and mention it found in the first run were real messages posted after the test began.
- **#1** opens `#general` as the viewer, records message ids, waits ≤2 min for a new one, never reloads. Passed.
- **#2** one 10-minute poll of every channel via the viewer's API for a reply, a reacted-to message and a mention posted after the start; each is then opened in the UI. All three passed.
- **#3** opens Designs, records names, reloads until a new one appears, opens it and watches layers and cursors. Passed.

## Screenshots
**1. New message in `#general` with no reload** — the live `#general` the test was watching (the new row is not singled out: the test asserts it by id and time, and the SPA shows a clock time, not the words "just now"):

![new message in general](../../../build/acceptance/feature/screenshots/test-new-messages-arrive-in-general-without-reload-chromium-new-message-in-general.png)

**2a. A reply in a thread under its root** — `#architecture`, root with "16 replies · last reply 06:19 AM", panel showing replies at 06:18–06:19:

![reply in thread](../../../build/acceptance/feature/screenshots/test-a-reply-arrives-in-a-thread-under-its-root-chromium-reply-in-thread.png)

**2b. A reaction on a message posted after the test began** — `#frontend`:

![reaction chip](../../../build/acceptance/feature/screenshots/test-a-reaction-is-added-after-a-message-appeared-chromium-reaction-chip.png)

**2c. A mention rendered as a name** — Asha Menon's message: "Morning @Ada Brennan.":

![mention as name](../../../build/acceptance/feature/screenshots/test-a-mention-is-rendered-as-a-name-chromium-mention-as-name.png)

**3. A design being drawn with its owner's named cursor** — "Sidebar — Pop", Cora Nakamura's cursor over the shapes, two layers so far, "Connected":

![design drawn](../../../build/acceptance/feature/screenshots/test-a-design-appears-and-is-drawn-with-its-owners-cursor-chromium-design-drawn-2-shapes.png)

Also from the first run, the same kind of design earlier in its drawing (one shape, Asha Menon's cursor): `../../../build/acceptance/feature/screenshots/test-a-design-appears-and-is-drawn-with-its-owners-cursor-chromium-design-with-cursor.png`.

## For the human
- **Assumed decisions** (plan decision table, built as assumed): 12 `act-as` refusals are one 404 `No such member.`; 15 the `act-as` log fields; 17 the `demo` client's secret is a required value, not generated (the issue said "generated like the others'", which are required values in this chart); 19 `preview up` no longer runs its own reset (the component does); 20 `components.demo.enabled` defaults to true; 22 no Service for `/status`, reach it with `kubectl port-forward deploy/collabhub-demo 8000`; 23 egress list adds DNS; 24 the image build; 25 pace; 26 designs; 27 one reaction per person per emoji; 28 retrying, 29 end of cycle, 30 a failed reset retried every 30 s; 31 tokens; 32 status; 33 config; 35 authors who can't post are logged as a count, not filtered; 37 a write whose outcome is unknown (timeout, 5xx) is **not** retried, a departure from the issue's "retry 3 times", to avoid duplicates; 38 an unmapped link shows the target's channel name; 39 a failed drawing step abandons the drawing. The plan has 22 in all; read them in the plan.
- **Departures** (green report, *Found while building*): a 401 is handled inside `ApiWriter`; `APP_ORIGIN` is required; `seed_package` split from `seed.sh`; quiet socket loggers; liveness probe only (no readiness).
- **Record contradictions:** none found. The green report claims integration 900 and e2e passed at an earlier tree, with only unit tests changed since — consistent with the code review.
- **Code review, minor, open:** (1) register D58 still lists `app`, `up` and `preview up` as the commands that carry `DEMO_MODE`, not `infra`; D60 doesn't mention it either, so `DEMO_MODE=1 deploy.sh app` alone gives no `demo` client and no Secret. (2) A `join` cancelled after the socket connects but before it is recorded leaks the client (cannot happen in practice). (3) `seed replay` exits 0 if the status server can't bind. (4) `httpx` logs every request at INFO, about one line a second.
- **Unpinned by any test** (code review): the writer's failure paths (Auth down, 401, Canvas unreachable — probed once by hand, all passed); `draw`'s `leave` in `finally` (surviving mutant M2); `run_forever` surviving a cycle that raises (M6); `join` closing an earlier client; the quiet Socket.IO loggers below default level.
- **Left to watch** (code review, green report): the demo pod's memory against its 512Mi limit; the Worker's indexing lag at about one message a second; `docker/demo/Dockerfile` and `scripts/build.sh demo` were never built by the writer or the code reviewer — the preview did build and deploy it, which is the first proof the image builds. The pace line (`replaying N messages over 6 h`) and the unpostable count are in the demo pod's log; I could not read it from here.
- **Rough edge:** the SPA shows messages' times as clock times ("06:17 AM"), never "just now", so criterion 1's "timed just now" is proven by the message's `datetime` being a few seconds old, not by a label. Designs do show "just now" for their creation.
- **Rough edge:** the unread badges grow through the cycle (`general` reached 99+ during the run); the issue says the reset puts them back.
- **Environment:** the first feature run took 14 minutes, the final one 9, because each waits on a live replay. A `delivery` rerun on a fresh preview should leave more than ten minutes for the replay to show a reply.
- Not checked here: the "Reset mid-drawing" and "Pod restart mid-cycle" paths (visitor's restart notice) — they need a person to restart the pod, and I may not touch the preview.

## The run
- 01 plan-writer done — 149 turns, opus: plan with 18 assumed decisions; corrected the issue (a silent R1 costs about 5 s, not forever).
- 02 plan-reviewer changes_requested — 1 critical (factory-bot can post in `#general`), 3 major.
- 03 plan-writer done — all four answered; 21 assumed decisions.
- 04 plan-reviewer approved — round 2, 2 minor.
- 05 test-writer done — 107 new tests, all red for the planned reason.
- 06 test-reviewer changes_requested — 1 major (retry delays unpinned), 2 minor.
- 07 test-writer done — added the default-timings test.
- 08 test-reviewer approved — round 2.
- 09 code-writer send_back — two tests no correct build could pass.
- 10 test-writer done — both fixed.
- 11 test-reviewer approved.
- 12 code-writer done — lint and unit green; integration 900 and e2e passed earlier.
- 13 code-reviewer approved — 0 critical, 0 major, 4 minor; 2 of 6 mutants survived.
