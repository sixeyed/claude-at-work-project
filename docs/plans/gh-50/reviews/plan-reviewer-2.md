# Plan review — gh-50, round 2: approved

All seven round-1 findings are fixed in the plan, and each fix holds up against the code it
leans on. The new decisions 17, 18a and 23a are recorded and defensible, and each has a test
that a wrong build would fail. One new minor wording point is left for the test-writer.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. Renewal racing a demo switch — major | D18a keeps demo calls in the `spending` queue. D17 puts the retry on `renewalTimer` and reads `wsp` when it fires. Three `session.test.ts` tests: both orders on a deferred, plus the cancelled retry | **resolved.** Checked against `session.ts:127-169, 244-257`. `renew()` joins `spending ?? spend(…)`, `changeWorkspace` waits with `while (spending) await spending`, and `adopt` → `scheduleRenewal` clears `renewalTimer`. So a switch after a held renewal is adopted last. A renewal during a held switch joins it, which gives exactly two viewer requests. A successful switch cancels a pending retry. Each test fails the build it names |
| 2. Grantable-role test green at red — major | "passes at red — pins decision 9", with the build it fails | **resolved** |
| 3. Task 13 outside the code-writer's run scope — major | Task 13 neither deploys nor seeds. The first real run goes to the acceptance pass, with what to watch. The conventions check names its files | **resolved.** `rules.py:187-204`: the code-writer has `Bash(scripts/test.sh *)` and `python3 .claude/hooks/checks/conventions.py*`. `scripts/test.sh:30-49` takes several layers in one call. No `$(…)` and no env prefix remains |
| 4. Viewer receiving canvas updates — minor | asserted in `test_a_viewer_joins_and_syncs…` | resolved |
| 5. Idle peers after a silent join — minor | D24a, carried into D58 and the D51 amendment (Task 12), and into the acceptance watch-list | resolved |
| 6. `/auth/callback` in demo mode — minor | D23a: `completeSignIn` awaits `start`, touches no state in demo mode, and `Callback` goes to `/`. Test `callback_in_demo_mode_sends_to_root` | resolved. `App.tsx:86-95` is the only place that sends to `/sign-in`. The demo branch runs before both the `error` and the no-code paths, so it covers both |
| 7. Baseline, no-cookie test, no Dex identity — minor | all three fixed | resolved |

## Findings

### 1. "Holds only its first request" would hold `start()`'s — minor
**Where:** Task 5, `a_switch_requested_during_a_viewer_renewal_lands_in_the_new_workspace` · **Checked:** plan text against the sibling test
`start()` makes the first viewer request, and the next row counts it ("exactly two viewer
requests in all (start, switch)"). Read literally, the handler would hold `start()`'s request
and the session would never get as far as the renewal. The intent is plainly the renewal's
request, the first one after `start` settles. The test-writer should install the holding
handler after `start` resolves, or hold the second request.

## Left for later stages
- **Test-writer:** finding 1 above.
- Everything listed under *Left for later stages* in round 1 still stands:
  - the main pane after a switch;
  - "Demo viewer" in member lists;
  - the typing indicator going with the composer;
  - the dropped BDD scenario (D30) as the most visible departure, for the human;
  - the write scopes reaching this branch from `main` (`f338a78`).

## Checked and sound
- HEAD `10ddcc5` is the plan-writer's round-2 commit. The base `c5a191d` is unchanged.
- The plan is 584 lines without *Review responses*, inside 250–600.
- RED tasks 1–6 come before GREEN tasks 7–13, with the test-reviewer as the gate. *Found while building* is empty. No task commits.
- Task 13 is all within the code-writer's tools: the `scripts/test.sh` layers, the conventions check with named files, and the OpenAPI regeneration through `uv run python -m`.
- The rework changed only the parts the findings named. The rest of the plan was approved as sound in round 1 and was not reviewed again.
