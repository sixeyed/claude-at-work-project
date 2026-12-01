# Test review — gh-17, round 3: approved

This round gates the code-writer's send-back: `ChatPage._chip` was defined twice, so the later reaction-chip definition replaced the selection-chip one. The fix is the three renames the send-back named. I found nothing new.

## Responses checked
| Earlier finding | Writer's response | Outcome |
|---|---|---|
| Send-back: duplicate `_chip` in `tests/bdd/pages/chat_page.py` | Renamed the new method to `_selection_chip` and its two callers. | **Resolved.** Grep shows `_selection_chip` defined at :304 and called at :312 (`has_selection_chip`) and :331 (`lacks_presence_of`). The reaction `_chip` is now defined once, at :657, and called only at :643 and :654. |

## What ran
- `Grep _chip|_selection_chip` over `tests/bdd`: the result above.
- `uv run pytest tests/bdd --collect-only -q`: 31 tests collected, no error. The presence scenario is among them.
- `git status --short`: empty, so there are no leftovers.
- No sketch and no Vitest, Python unit or integration rerun. Only `chat_page.py` and the report changed since round 2, and the rename doesn't touch any of those layers.
- The journey can't run here (it needs the Compose test stack). The send-back's patched run passed the whole scenario with these same three renames. The code-writer reruns `scripts/test.sh e2e`.

## Findings
None.

## Left for later stages
- Everything listed in round 2 still stands: cursor colour for the code-reviewer, touch and `pointercancel`, re-render cost, and no `@acked`.
- The send-back's note that the journey's last step relies on the default 5 s expect timeout for `peer_left` passed in the patched run. The acceptance-reviewer should treat it as a possible timing risk.

## Checked and sound
- Round 1 and round 2 conclusions are unchanged. The only test-side change this round is the rename.
