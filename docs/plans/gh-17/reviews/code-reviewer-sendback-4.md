# Send-back — code-reviewer to the test pair, gh-17

There is one bug with no test, so it gets a red test first (D32). This file carries only finding 1 of
`reviews/code-reviewer-1.md`. The code-writer reads that review for the three minor findings when
the work comes back.

## What is wrong

`canvas.presence.clean_awareness` raises when it should drop. A cursor coordinate that is a JSON
integer too large for a float passes `isinstance(value, int)`. `math.isfinite(value)` then raises
`OverflowError` (`src/services/canvas/canvas/presence.py:36-39`). Python's `json` reads integers of
any size, so any authenticated client can send one. In `awareness_update` the error goes up to
engine.io. Engine.io logs it at ERROR with a traceback, every event (`engineio/async_server.py:521-524`).

Plan decision 9 says a payload is kept only if `x` and `y` are finite numbers, and otherwise
dropped. Decision 10 was written to keep bad events from logging an error each. Req 3 says a payload
of the wrong shape is dropped and nothing is sent back. Nothing is sent back here, but the event is
not *dropped*: it fails.

## What I ran

A unit probe against a copy of the service (`sketch.sh service canvas`, then `sketch.sh pytest`):

```python
from canvas.presence import clean_awareness
assert clean_awareness({"cursor": {"x": 10**400, "y": 0}, "selection": []}) is None
```

```
>       return math.isfinite(value)
E       OverflowError: int too large to convert to float
build/sketch/services/canvas/canvas/presence.py:39: OverflowError
```

The same probe with `x = 10**300` keeps the state, which is correct because it fits in a float.

## Why my stage can't fix it

No approved test sends a coordinate this large. Task 1's parametrized wrong-shape cases are `nan`,
`inf`, a string and `True`. So the fix needs a red test first, and only the test pair may write one.

## The smallest fix

- **Test (test-writer):** in `src/services/canvas/tests/unit/test_presence.py`, add a case to
  `test_a_payload_of_the_wrong_shape_is_dropped`: a cursor whose `x` is `10**400`, with `y` valid
  and the selection valid, so that only this input differs. It should be red with `OverflowError`.
  A positive half is useful too: `x = 10**300` is kept (it passes today, so it guards a fix that
  over-reaches).
- **Code (code-writer, afterwards):** in `_is_coordinate`, catch the overflow:
  `try: return math.isfinite(value)` / `except OverflowError: return False`. Both cases above then
  pass. I checked this in reading, against the probe's two inputs.

No plan change and no decision is needed. This is decision 9 as written.
