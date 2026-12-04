# Test review — gh-40, round 3: approved

Rework pass for `code-reviewer-sendback-3.md`. The four new tests (two in `messageSegments.test.ts`, two in `MessageText.test.tsx`) fail against the built code for the reason the send-back gives, and go green against the one-line fix the send-back names. Nothing else changed.

## Responses checked
| Earlier finding | Writer's response | Outcome |
|---|---|---|
| Send-back: same-origin URL with `//` or `/\` path leaves the app in place | `linkTarget` it.each (2) + positive `/d/a` kept; `MessageText` it.each (2) asserting `target="_blank"`, `rel`, and that the resolved `href` origin is this origin | Resolved. Cases and assertions match the send-back's list. |
| Plan needs an assumed decision row | Writer notes it can't edit the plan | Open for the plan-writer / code-writer record; not a test matter. Carried below. |

## What ran
- `npm --prefix src/frontend test -- src/features/links/messageSegments.test.ts src/features/mentions/MessageText.test.tsx` (real tree): 48 tests, 4 failed, 44 passed. The failures: `linkTarget` ×2 `expected { kind: 'internal', to: '//evil.example/x' } to deeply equal { kind: 'external', … }`; `MessageText` ×2 `toHaveAttribute("target","_blank") … Received: null`. This matches the report.
- `git diff HEAD --stat`: empty, so the tree is as the last stage committed it.
- Sketch, correct build: in `build/sketch/frontend`, `linkTarget` returns external when `parsed.pathname.startsWith('//')`. The same two files: 48 of 48 pass. So all four new tests can go green with the plan's fix, and the existing "this origin's link is a path" and `/d/a` positives still pass.
- Wrong builds, by reading: today's code (ran, red). Collapse the slashes and route in place: no `target`, so the `MessageText` pair fails, and the `linkTarget` pair fails on `kind`. An external link with `href` rewritten to `//evil…`: the `new URL(href, window.location.href).origin` check fails. External but no `rel`: the `rel` assertion fails. `.clean` run before return.

## Coverage
| Send-back item | Test | Outcome |
|---|---|---|
| `//` path → external, as written | `linkTarget … a doubled slash` | present |
| `/\` path → external, as written | `linkTarget … a slash and a backslash` | present |
| `/d/a` still internal | `…ordinary path is still internal` | present (green by design) |
| Rendered link: new tab, rel, same-origin href, both paths | `MessageText` it.each | present |

## Findings
None.

## Left for later stages
- Plan: the assumed decision row (same-origin URL whose parsed path starts `//` opens external, new tab, `rel="noopener noreferrer"`, `href` as written) still needs adding by the plan-writer, as the send-back asks.
- Code-writer: the fix is `linkTarget`'s `parsed.pathname.startsWith('//')` → `{ kind: 'external', href: url }`. Findings 2 and 3 of `code-reviewer-1.md` are theirs.
- Minor: the `MessageText` test checks the origin of the resolved `href` but not that the href equals the URL as written; the `linkTarget` pair does pin that.

## Checked and sound
- Red for the right reason: the behaviour is missing, not a setup fault; each failure is on the new assertion.
- Existing tests: 44 pre-existing tests in both files still pass; no assertion removed or loosened.
- The report matches the run (4 red, 44 green).
