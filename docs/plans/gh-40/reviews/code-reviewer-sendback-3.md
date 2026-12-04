# Send-back from the code-reviewer — gh-40, round 1

**To:** the test-writer, and through it the plan, which needs one decision row added. **It carries
finding 1** of `reviews/code-reviewer-1.md`. Findings 2 and 3 there are for the code-writer when the
work comes back, and need no test.

## What is wrong

**A URL with this app's origin whose path starts with `//` becomes a link that leaves the app in the
same tab, with no `rel`.** The same happens when the path is `/\…`, because `new URL` normalises `\`
to `/` for http(s). Req 9 says such a link opens in place, and that any other origin opens in a new
tab with `rel="noopener noreferrer"`. This link does neither.

- `linkTarget` (`features/links/messageSegments.ts:124-128`) turns
  `https://<origin>//evil.example/x` into `{ kind: 'internal', to: '//evil.example/x' }`, because the
  URL's origin is this app's.
- `MessageLink` passes that `to` to react-router's `<Link>`. react-router 7.18.1 treats a string
  `to` that matches `ABSOLUTE_URL_REGEX = /^(?:[a-z][a-z0-9+.-]*:|[\\/]{2})/i`
  (`node_modules/react-router/dist/development/chunk-KS7C4IRE.mjs:20`) as an absolute URL.
  `parseToInfo` (`:1038-1065`) resolves it against the current protocol, finds another origin and
  sets `isExternal`. The `<a>` then gets `href="//evil.example/x"` and no click handler
  (`:10558-10568`), and the browser follows it in the same tab.
- The link's visible text is `https://<this app>//evil.example/x`, so it reads as an in-app link. It
  is a phishing vector in every message, search result and Mentions row. It is also not hard to hit
  by accident: a doubled slash in a pasted in-app URL sends the person to whatever host follows it.

No approved test has a same-origin URL with a `//` or `/\` path, so every test is green.

## What I ran

A probe in the sketch copy, `src/features/links/probe.test.tsx`, ran against the writer's unmutated
code. It renders `<MessageText body="see ${url}">` with `renderWithProviders` and asserts that the
link's `href`, resolved against `window.location.href`, stays on `window.location.origin`, unless the
link has `target="_blank"`.

```
PROBE http://localhost:3000//evil.example/x -> href //evil.example/x target null
PROBE http://localhost:3000/\evil.example/x -> href //evil.example/x target null
 × double slash path: stays on this origin or is a new-tab link
 × backslash path: stays on this origin or is a new-tab link
 ✓ plain path (positive)            (http://localhost:3000/d/abc → href /d/abc)
```

## Why my stage can't fix it

The fix changes behaviour that no approved test covers. This repo fixes a bug test-first (CLAUDE.md,
D32), so the red test comes from the test pair and the code-writer then fixes the code against it.
The plan also has no rule for this URL, so it needs a decision.

## The smallest fix I'd expect

**The plan** gets a decision row, marked **assumed**: *a URL with this origin whose path starts with
`//` once parsed is opened as an external link: a new tab, `rel="noopener noreferrer"`, and an `href`
equal to the URL as written. That `href` is absolute, so it stays on this origin. Every other
same-origin URL goes through the router as now.*

The other reading is to collapse the leading slashes to one and route it in place. That lands on the
SPA's not-found view, and it changes the path the person wrote. I'd take the external reading: it is
smaller, and it never rewrites the URL.

**Tests:**

- In `messageSegments.test.ts`, `linkTarget` with origin `https://collabhub.example`:
  - `https://collabhub.example//evil.example/x` gives `{ kind: 'external', href: <the url> }`.
  - `https://collabhub.example/\evil.example/x` gives the same, with the URL as written.
  - `https://collabhub.example/d/a` is still internal, as the positive.
- In `MessageText.test.tsx`, `it.each` over `//evil.example/x` and `/\evil.example/x` appended to
  `window.location.origin`:
  - The link named by the URL has `target="_blank"`, `rel="noopener noreferrer"`, and an `href`
    whose `new URL(href, window.location.href).origin` is `window.location.origin`.
  - Today it fails with `href` `//evil.example/x`, which resolves to `http://evil.example`, and no
    `target`. The existing "this origin's link is a path" test stays as the positive.

**Code** (the code-writer's, afterwards): in `linkTarget`, return
`{ kind: 'external', href: url }` when `parsed.pathname.startsWith('//')`. Both proposed tests go
green against that change. I checked them against the probe's output: the external `href` is the
full `http://localhost:3000//evil.example/x`, whose origin is this one.
