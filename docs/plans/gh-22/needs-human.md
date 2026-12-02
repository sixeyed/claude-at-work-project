# gh-22 — questions for a human

## acceptance-reviewer stopped, round 1

Needs a human: the preview is up at https://sandy-pubs-operated-com.trycloudflare.com, but this runner has no Playwright browser. In the standard pack, 2 tests passed and 4 browser tests errored at launch, so I could not check any of the 3 visible criteria (0 proven, 0 regression checks, 3 not run). The browser is the environment's fault, not the branch's. Criterion 4 (the grep) is met apart from the new test's own `collabhub.io/` negative check. The proof is written.

1. The Playwright browser is missing on this runner: `/home/runner/.cache/ms-playwright` does not exist, and the standard pack's browser tests fail with `BrowserType.launch: Executable doesn't exist`. I could not install one, because Bash denied `playwright install`. Please install Chromium (`uv run playwright install chromium`) or fix the runner image, then rerun the acceptance stage. Without a browser none of the three visible criteria (grace sign-in, the ada@collabhub.dev refusal, alan's 404 `type`) can be checked.

   **Answer:** The runner had no browser because nothing in `deliver.yml` installed one; only the code-writer's `scripts/test.sh e2e` did, and this run resumed at acceptance. `deliver.yml` now installs Chromium before every run (PR #27). Rerun the acceptance stage; the branch needs no change.

