# Send-back to the test-writer — gh-34, from the code-writer, round 1

Two existing tests in `src/frontend/src/features/search/SearchBox.test.tsx` can't pass against a build
that does what the plan says. The plan has to change too: it says (Task 3, *Deliberately unchanged*)
that this file "still passes untouched", which contradicts decision 18.

## The tests

- `SearchBox › refetches when the same query is submitted again` (line 148)
- `SearchBox filters › resubmitting a filtered search refetches without a new history entry` (line ~265)

Both render `<SearchBox …/>` **and** `<SearchPage …/>` in one tree, to watch the page refetch when the
box resubmits. They find the field with `box = () => screen.getByRole('searchbox', { name: 'Search messages' })`.

## What they print

```
TestingLibraryElementError: Found multiple elements with the role "searchbox" and name "Search messages"
 ❯ box src/features/search/SearchBox.test.tsx:37:26
 ❯ src/features/search/SearchBox.test.tsx:167:21   (and :278:21)
```

## Why no correct build passes them

Decision 18 and Task 8 make `SearchPage` render `SearchBox` itself, in every state (blank, pending,
failed, results). Rendering `SearchPage` therefore always mounts one searchbox, and the test mounts a
second beside it, so `getByRole` is ambiguous in any build that follows the plan. Dropping the box from
`SearchPage` would contradict Req 4 and `SearchPage.test.tsx`, which requires it there. Nothing in the
code stage fixes it. Every other test in the file (17 of 19) passes.

## The smallest fix

In those two tests render only `<SearchPage …/>` (it now holds the box) and keep the rest of the test as it
is: `box()` then finds the page's own field, the assertions on request counts, `location().search` and the
field's value are unchanged. Check: the page's box is keyed on `search:?q=x`, so the value check
`box()).toHaveValue('x')` still holds after the same-URL resubmit. The file's docstring ("The sidebar's
search box") is stale and can be reworded in the same pass. The plan's *Deliberately unchanged* paragraph
and Task 3's "`SearchBox.test.tsx` still passes untouched" need correcting for the plan-writer's record.

## What else ran

Everything else is built and green: full Vitest 1297 passed with only these two failing, typecheck, lint
and build clean, `scripts/test.sh e2e` 34 passed (see the green report). The first `scripts/test.sh lint
unit` run printed 3 failures, the third a test that passed on the immediate rerun (not identified; the
report's committed Unit row shows 3). The send-back changes no code.
