# Test review — gh-50, round 2: approved

Both round-1 findings are fixed. The retry test now measures the 5 000 ms from a known fake instant. `deploy.sh`'s use of the demo helpers is now driven through the real script, and the new tests fail at red on the missing behaviour, not on the harness.

## Responses checked

| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. 5 000 ms retry test unpassable (critical) | Advances exactly `RENEWAL_MS`, so the failure lands at fake 840 000 and the retry is due at 845 000. Then 4 999 (nothing) and 1 (the retry). | **Resolved**, read at `session.test.ts:484-514`. The renewal timer starts at fake 0, because `start()` resolves before any advance. The waits use `realSetTimeout`, which the fake clock leaves alone, so nothing moves the clock between the failure and the 4 999 step. A retry shorter than 5 000 ms fires in the 4 999 step. A longer one misses the final 1 ms. It was not re-sketched, and my round-1 sketch passed the equivalent 4 998/3 split, so it is reasoned. |
| 2. `deploy.sh` wiring untested (major) | Four tests run the real `scripts/deploy.sh` with fake `helm`, `kubectl`, `docker`, `curl` and `k3d`, a trimmed `cloudflared`, and a fake `SEED_SH`. | **Resolved**, see *What ran*. |
| 3. Seed loader tests unrun (minor) | Left for the code-writer. | Accepted. |
| 4. Existing `session` test changed (note) | None needed. | Accepted. |

## What ran

- `uv run pytest src/services/testkit/tests/unit/test_demo_scripts.py` → 17 failed, 1 passed. The pass is the by-design ordinary-preview test.
- The four new deploy tests, run alone → 3 failed, 1 passed. The failures:
  - `deploy.sh app`: `assert '--set demo.enabled=true' in 'helm … upgrade --install collabhub …'`.
  - Bad `DEMO_MODE=yes`: `assert 0 != 0`. The script installs today and exits 0.
  - `preview up` with `DEMO_MODE=1`: the same missing-flag assertion, after the real `preview up` ran to completion through the fake tunnel.
- The by-design pass shows the harness drives `preview up` to exit 0. It records the app release and no seed call. That is the positive for the "does not seed" half, so a build that seeds without `DEMO_MODE` fails it.
- The `SEED_SH` override name matches the plan (plan line 336), so the code-writer's `preview_seed_demo` will pick up the fake.
- `git status`: clean, since the runner commits after each stage. No sketch was needed, so there is nothing to clean.
- Not re-run in this round: Vitest, integration and the other Python files. Round 1 ran them, and this round's changes touch only `session.test.ts` and `test_demo_scripts.py`.

## Coverage

Unchanged from round 1, plus: `deploy.sh app` sets the flag (`DEMO_MODE=1`) and not without it; bad value refused before install; `preview up` installs, then seeds once with `--demo --force`; an ordinary preview does not seed.

## Findings

None open.

## Left for later stages

- **Code-writer:** run the four `tools/seed` loader tests once the loader is built. They are unverified at red, and `seed` isn't importable here.
- **Code-writer:** the new deploy tests use the real `scripts/deploy.sh` with `PATH` set to fakes. The script's own tools (`git`, `sed`, `awk`, `ps`, `nohup`, and so on) are symlinked in. If the build uses another coreutil in `cmd_app` or `preview up`, a test fails with `command not found`. That is a test-fixture gap to report, not a reason to bend the build.
- **Minor, from round 1:** no test for `/auth/viewer` with no viewer user row or a malformed body (decision 12), and none for `leave_channel` as a viewer.
- **Code-writer:** the walks will demand `require_writer` on every non-GET `require_user` route. The three socket negatives sleep 0.5 s so that events from two connections arrive in order. Keep the sleeps.

## Checked and sound

- All round-1 "Checked and sound" items stand. Nothing outside `session.test.ts`, `test_demo_scripts.py` and the red report changed.
- No production code, config or docs were written.
- The retry test still fails at red with `session.start is not a function`, so it runs its body only once the code exists, as with the other 11 session tests.
