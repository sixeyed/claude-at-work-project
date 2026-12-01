# Test review — gh-18, round 2: approved

Round 1's critical finding is fixed: `collects repeated filters once each` now spells Ada's full display name, which
a correct exact-match build resolves. The second finding was a comment-only fix. Nothing else changed.

## Responses checked
| Earlier finding | Writer's response | Outcome |
|---|---|---|
| 1. `from:@Ada` can never resolve (critical) | Changed to `from:@"Ada Lovelace"`; `@Grace` twice unchanged | resolved |
| 2. Anchor is the request, not the answer (minor) | Comment reworded; sleep carries the answer | resolved (let go as a wording fix) |

## What ran
- `git diff 1e1a6b5 f9b65ec -- src/frontend/src/features/search`: two one-line changes, the `parse(...)` input in
  `searchSyntax.test.ts` line 167 and a comment in `SearchBox.test.tsx` line 404. No other test file changed in the
  round; no production code.
- `npm --prefix src/frontend test -- src/features/search/searchSyntax.test.ts` → fails at `Failed to resolve import
  "./searchSyntax"`, right for every test in the file.
- No new sketch. In round 1 the correct sketch's one red was this test, with `['user-grace']` against
  `['user-grace','user-ada']`. The fixture's only Ada is `Ada Lovelace`, so the quoted exact name resolves and the
  assertion turns green. The change can't reach any other sketch result, so the round-1 sketch results stand.

## Findings
None open.

## Left for later stages
Unchanged from round 1, for the code-writer:
- The box's `key` must follow `location.search`, not `q`, so it clears after a filter-only submit.
- Adopt a new workspace only once the URL has lost its filters, because the plan-literal order fails
  `on a workspace switch…`.
- Decide a refetch from `unresolvedWarnings` minus date warnings, before refetching.

## Checked and sound
- Everything listed in round 1's *Checked and sound* is untouched by the round-2 diff.
- The fixed test pins exact matching without contradicting `matches names exactly, never by prefix`.
