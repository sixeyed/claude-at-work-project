# Test review — gh-52, round 3: approved

Both faults the code-writer sent back are fixed in the tests, and both tests now pass against the built code. Nothing else changed, and no assertion was weakened.

## Responses checked
| Earlier finding | Writer's response | Outcome |
|---|---|---|
| Send-back 1: `test_a_link_to_a_mapped_message_is_its_url_with_the_mapped_id` expected text lacked the "and" from the input | Second fragment is now `" and b …"` | resolved. I read lines 46–63. Both links are still pinned, each to its own id: the unreplayed one maps to itself and the replayed one to `new_id`. A build that rewrote the wrong id or dropped a link still fails. The `str(replayed.id) not in body` guard is kept. |
| Send-back 2: `_demo_builds` counted `docker buildx imagetools inspect` as a build | `startswith("docker build ")` with a trailing space | resolved. I read lines 224–257. `== 1` in the demo preview now counts only the real build. The ordinary preview's `== []` half is kept, and the inspect count stays pinned by `test_deploy_app_checks_the_demo_image_only_in_demo_mode`. |

## What ran
- `uv run pytest tools/seed/tests/unit/test_replay_text.py src/services/testkit/tests/unit/test_demo_scripts.py -q` printed `22 passed`. That is expected, because code now exists and these are send-back fixes.
- I ran no sketch, since the code under test is built. The earlier red walk-throughs are unchanged.
- The report's round-3 Review responses match the two diffs.

## Findings
None.

## Left for later stages
- The viewer test margin (about 1.5 s) from rounds 1 and 2 stands as a timing flake, not a bug.

## Checked and sound
- Only the two test files and the report changed since the send-back. No production, config or docs file was written.
- The trailing-space match can't count `buildx`, and still counts the real `docker build --file …/docker/demo/Dockerfile`.
