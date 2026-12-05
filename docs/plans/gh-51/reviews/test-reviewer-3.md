# Test review — gh-51, round 3: approved

This round gates the code-writer's send-back. The send-back named two faults, both in tests, and both are fixed in the two changed files. Nothing else changed in a test.

## Responses checked
| Send-back item | Fix | Outcome |
|---|---|---|
| 1 Fake `kubectl` mis-parses the secret key (`test_seed_script.py`) | `last=${@: -1}`, then the prefix and suffix are stripped from `last` only (lines 26–28). | Resolved. The fake now answers `AK`, `SK` and the DSN, as the send-back's proposed fix did. The assertions are untouched. |
| 2 `planted` assumed an empty shared bucket (`test_reset.py`) | `planted` lists and deletes every key before its two `put_object` calls (lines ~221–224). | Resolved. The pre-reset equality holds in any order. The post-reset `== []` assertions are untouched, so a build that doesn't empty the bucket still fails them. |

## What ran
- `uv run pytest src/services/testkit/tests/unit/test_seed_script.py src/services/testkit/tests/unit/test_demo_scripts.py -q`: 25 passed. These tests pass against the built code, which is correct now that code exists.
- `git diff HEAD~1 --stat` shows the test changes are only the two files and the red report. Nothing outside the tests changed.
- I did not run `test_reset.py`. It needs the containers and the shared-bucket ordering the code stage reproduced, and the fix is a plain delete loop. I read it and judged it sound.
- No sketch was run, because nothing the change reaches needs one.

## Findings
None.

## Left for later stages
- Delete `tools/seed/tests/integration/test_zz_probe.py`. It is still there, holds only a docstring, and is not in the plan's file map. The runner or a person removes it.
- The fix for the shared bucket touches only `planted`. A different test that asserts a whole-bucket listing without `planted` would still depend on session order. I found none.

## Checked and sound
- Both fixes change the fixture or fake only. No assertion on the behaviour was weakened.
- The fake `kubectl` still returns a distinct value per key, so a build that read the wrong secret or key still fails.
