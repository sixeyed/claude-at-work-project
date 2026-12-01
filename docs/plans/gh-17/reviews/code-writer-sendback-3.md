# Send-back — code-writer to the test pair, gh-17

One test helper is wrong in a way no build can fix: `tests/bdd/pages/chat_page.py` defines `_chip` twice, so the journey `presence.feature` can never pass. Everything else is built and green.

## What is wrong

`ChatPage._chip` is defined at `:304` (the selection chip, new in this issue) and again at `:657` (the reaction chip, existing). Python keeps the later one. So `has_selection_chip` (`:311-312`) and `lacks_presence_of` (`:331`) call the reaction version:

```python
def _chip(self, text, emoji):  # :657, the one that wins
    return self._item_for(text).locator(f"[data-testid='reaction-chip'][data-emoji='{emoji}']")
```

It looks for a message item with the text "Rectangle" and a reaction chip. Neither exists in a design. The check waits its 5 s and returns False.

## What I ran

`scripts/test.sh e2e` (whole layer): 30 passed, 1 failed:

```
AssertionError: no chip for 'grace' on 'Rectangle'
```

The chip is in the DOM. With a throwaway console and DOM dump patched in (in `build/sketch/`, not committed), Ada's layers panel, read right after the failed step, held:

```html
<span role="img" aria-label="grace has Rectangle selected" title="grace" data-testid="selection-chip"
      data-shape-id="01a2321b-a73a-722a-b95c-3b9a75d285af" data-user-id="…">G</span>
```

The same locator built by hand (`[data-testid="selection-chip"][data-shape-id="…"][title="grace"]`) had count 1 and `expect(...).to_be_visible()` passed at once. The page object's own call to `self._chip(label, name)` still failed after 5.0 s. The avatar in the header (`design-presence`, title "grace") was also present.

Nothing in the code can fix it. The code renders exactly what the plan's markup says, and the cursor and the avatar steps already pass.

## The smallest fix

In `tests/bdd/pages/chat_page.py`, rename the new method to `_selection_chip` and its two callers. Leave the reaction `_chip` at `:657` alone:

- `:304` `def _chip(self, label, name)` → `def _selection_chip(self, label, name)`
- `:312` `self._chip(label, name)` → `self._selection_chip(label, name)` (in `has_selection_chip`)
- `:331` `self._chip(label, name)` → `self._selection_chip(label, name)` (in `lacks_presence_of`)

I checked that these three renames are enough. I applied them in memory only (a `conftest.py` in `build/sketch/` that rebinds the three methods, loaded by passing that directory to `scripts/test.sh e2e -- -k presence build/sketch`). The whole scenario then passed, `1 passed`, through the last step, `Then Ada no longer sees Grace in the design`.

## Left in place

All Canvas code, the SPA, the record and the verification are done. The tree is not rebuilt by this send-back. After the fix, rerun `scripts/test.sh e2e` as a whole layer.

A second thing for the test pair's review, not a fault: the journey's last step asserts the avatar and chip are gone within the default 5 s expect timeout. That passed in the patched run, so `peer_left` on leaving the design works through a real browser.
